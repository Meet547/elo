import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const directory = await mkdtemp(join(tmpdir(), 'elo-stress-'));
const backendPort = Number(process.env.STRESS_BACKEND_PORT || 4411);
const frontendPort = Number(process.env.STRESS_FRONTEND_PORT || 4412);
const frontend = `http://127.0.0.1:${frontendPort}`;
const backend = `http://127.0.0.1:${backendPort}`;
const env = {
  ...process.env,
  NODE_ENV: 'production',
  DATABASE_URL: `file:${directory}/stress.db`,
  SESSION_SECRET: 'stress-test-signing-secret-not-a-real-secret',
  BACKEND_PROXY_SECRET: 'stress-test-proxy-secret-not-a-real-secret',
  OLLAMA_API_KEY: 'test-only-no-inference',
  BACKEND_ORIGIN: backend,
  PORT: String(backendPort),
};
const children = [];
let logs = '';
function run(file, args, extra = {}) {
  const child = spawn(process.execPath, [file, ...args], {
    env: { ...env, ...extra }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', chunk => { logs += chunk.toString(); });
  child.stderr.on('data', chunk => { logs += chunk.toString(); });
  children.push(child);
  return child;
}
async function ready(url) {
  const end = Date.now() + 60_000;
  while (Date.now() < end) {
    try { if ((await fetch(url)).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Not ready: ${url}\n${logs}`);
}
async function api(path, { cookie, ...options } = {}) {
  const started = performance.now();
  const response = await fetch(`${frontend}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json', Origin: frontend,
      ...(cookie ? { Cookie: cookie } : {}), ...options.headers,
    },
    signal: options.signal ?? AbortSignal.timeout(12_000),
  });
  let data;
  try { data = await response.json(); }
  catch { throw new Error(`${options.method || 'GET'} ${path}: expected JSON, got HTTP ${response.status}`); }
  return {
    response, data, elapsed: performance.now() - started,
    cookie: response.headers.get('set-cookie')?.split(';')[0],
  };
}
function p95(values) {
  const sorted = values.toSorted((a, b) => a - b);
  return Math.round(sorted[Math.ceil(sorted.length * 0.95) - 1] ?? 0);
}

try {
  const backendProcess = run('scripts/start-backend.mjs', []);
  run(require.resolve('next/dist/bin/next'), ['start', '--hostname', '127.0.0.1', '--port', String(frontendPort)], { PORT: String(frontendPort) });
  await Promise.all([ready(`${backend}/api/health`), ready(frontend)]);

  // Verify every card face and the back are served by the production frontend.
  const ranks = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2'];
  const suits = ['S', 'H', 'D', 'C'];
  const assetPaths = ranks.flatMap(rank => suits.map(suit => `/poker/cards/${rank}${suit}.svg`));
  assetPaths.push('/poker/backs/back_red.svg');
  const assetResults = await Promise.all(assetPaths.map(async path => {
    const response = await fetch(`${frontend}${path}`, { signal: AbortSignal.timeout(8_000) });
    return { path, ok: response.ok && response.headers.get('content-type')?.includes('image/svg+xml') };
  }));
  const badAssets = assetResults.filter(result => !result.ok);
  assert.deepEqual(badAssets, [], `missing/bad card assets: ${badAssets.map(item => item.path).join(', ')}`);
  console.log(`PASS card assets — ${assetResults.length}/${assetResults.length} SVGs served successfully`);

  // Eight profiles form four simultaneous ranked matches.
  const profiles = await Promise.all(Array.from({ length: 8 }, async (_, index) => {
    const result = await api('/api/profile', {
      method: 'POST', body: JSON.stringify({ name: `Stress ${index + 1}` }),
    });
    assert.equal(result.response.status, 200, `profile ${index + 1}: ${JSON.stringify(result.data)}`);
    assert(result.cookie, `profile ${index + 1} has no session cookie`);
    return { cookie: result.cookie, elapsed: result.elapsed };
  }));

  const joins = await Promise.all(profiles.map(async profile => {
    const result = await api('/api/ranked', {
      method: 'POST', cookie: profile.cookie, body: JSON.stringify({ command: 'join' }),
    });
    assert.equal(result.response.status, 200, `ranked join: ${JSON.stringify(result.data)}`);
    return { ...result.data, cookie: profile.cookie, elapsed: result.elapsed };
  }));
  const matched = await Promise.all(profiles.map(async profile => {
    const result = await api('/api/ranked', {
      method: 'POST', cookie: profile.cookie, body: JSON.stringify({ command: 'poll' }),
    });
    assert.equal(result.response.status, 200, `ranked poll: ${JSON.stringify(result.data)}`);
    assert.equal(result.data.status, 'matched', `player was not paired: ${JSON.stringify(result.data)}`);
    return { ...result.data, cookie: profile.cookie, elapsed: result.elapsed };
  }));
  const codes = new Set(matched.map(player => player.code));
  assert.equal(codes.size, 4, 'eight concurrent queue tickets should form four distinct matches');
  console.log(`PASS concurrent matchmaking — 8 players paired into ${codes.size} ranked tables; join p95 ${p95(joins.map(x => x.elapsed))} ms`);

  const snapshots = await Promise.all(matched.map(async player => {
    const result = await api(`/api/live/${player.code}`, { cookie: player.cookie });
    assert.equal(result.response.status, 200, `table snapshot: ${JSON.stringify(result.data)}`);
    const room = result.data.room;
    assert.equal(room.seats[room.me].cards.length, 2, 'each matched player receives their private two-card hand');
    assert(room.seats.every((seat, index) => index === room.me || seat.cards.length === 0), 'opponent cards must stay private before showdown');
    return { room, cookie: player.cookie, elapsed: result.elapsed };
  }));

  // Open several live streams together and verify each sends its initial state.
  const streamResults = await Promise.all([...codes].map(async code => {
    const player = matched.find(entry => entry.code === code);
    const controller = new AbortController();
    const response = await fetch(`${frontend}/api/live/${code}/events`, {
      headers: { Cookie: player.cookie }, signal: controller.signal,
    });
    assert.equal(response.status, 200);
    assert(response.headers.get('content-type')?.includes('text/event-stream'));
    const reader = response.body.getReader();
    const first = await reader.read();
    assert(new TextDecoder().decode(first.value).includes('data:'), 'stream has no initial table snapshot');
    await reader.cancel();
    controller.abort();
    return true;
  }));
  assert.equal(streamResults.length, 4);
  console.log('PASS concurrent live streams — 4/4 SSE connections delivered initial snapshots');

  // Pressure every room with parallel reads, then race duplicate same-revision
  // actions from the current actor. One action must commit and the rest must
  // receive conflicts, never duplicate the move or return server errors.
  const roomGroups = [...new Set(snapshots.map(snapshot => snapshot.room.code))];
  const concurrentReads = await Promise.all(roomGroups.flatMap(code =>
    Array.from({ length: 24 }, async () => {
      const player = matched.find(entry => entry.code === code);
      const result = await api(`/api/live/${code}`, { cookie: player.cookie });
      assert.equal(result.response.status, 200, `parallel table read: HTTP ${result.response.status}`);
      return result.elapsed;
    }),
  ));
  console.log(`PASS parallel room reads — ${concurrentReads.length} reads across ${roomGroups.length} tables; p95 ${p95(concurrentReads)} ms`);

  const actionGroups = await Promise.all(roomGroups.map(async code => {
    const actor = snapshots.find(snapshot => snapshot.room.code === code && snapshot.room.game.toAct === snapshot.room.me);
    assert(actor?.room.game.legal, 'expected an active player with a legal decision');
    const command = { type: 'act', action: { type: 'fold' } };
    const results = await Promise.all(Array.from({ length: 12 }, () => api(`/api/live/${code}`, {
      method: 'POST', cookie: actor.cookie,
      body: JSON.stringify({ revision: actor.room.revision, command }),
    })));
    const counts = results.reduce((acc, result) => {
      acc[result.response.status] = (acc[result.response.status] || 0) + 1;
      return acc;
    }, {});
    assert.equal(counts[200], 1, `one action should commit exactly once: ${JSON.stringify(counts)}`);
    assert.equal(counts[409], 11, `stale duplicates should get conflict responses: ${JSON.stringify(counts)}`);
    assert.equal(counts[503] || 0, 0, `unexpected backend errors under action race: ${JSON.stringify(counts)}`);
    return counts;
  }));
  console.log(`PASS concurrent action races — ${actionGroups.length} rooms, 48 simultaneous submissions; 4 accepted once, 44 safely rejected as stale`);

  backendProcess.kill('SIGTERM');
} catch (error) {
  console.error(logs);
  throw error;
} finally {
  for (const child of children) child.kill('SIGTERM');
  await Promise.all(children.map(child => child.exitCode !== null ? Promise.resolve() : Promise.race([
    new Promise(resolve => child.once('exit', resolve)),
    new Promise(resolve => setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 5_000)),
  ])));
  await rm(directory, { recursive: true, force: true });
}
