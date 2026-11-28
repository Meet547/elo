import assert from "node:assert/strict";
import { sendLiveCommand } from "../src/lib/live-command";
import { newRankedTable, publicLiveTable } from "../src/lib/poker/live-table";

const originalFetch = globalThis.fetch;
const players = [{ id: "a", name: "A", rating: 1200 }, { id: "b", name: "B", rating: 1200 }];
const table = newRankedTable(players[0], players[1], Date.now());
const room = publicLiveTable(table, players[table.game!.toAct].id, "ABC123", 4);
const command = { type: "act", action: { type: "raise", to: room.game!.legal!.minRaiseTo } } as const;
try {
  let calls = 0;
  globalThis.fetch = (async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    assert.deepEqual(body.command, command);
    assert.equal(body.revision, calls === 0 ? 4 : 5);
    assert(init?.signal, "moves have a bounded request deadline");
    calls++;
    return calls === 1
      ? Response.json({ room: { ...room, revision: 5 }, error: "The table moved." }, { status: 409 })
      : Response.json({ room: { ...room, revision: 6 } });
  }) as typeof fetch;
  assert.equal((await sendLiveCommand(room, command)).ok, true);
  assert.equal(calls, 2, "stale revision retries the same decision immediately");

  const order:string[]=[];
  globalThis.fetch=(async (url, init) => {
    order.push(String(url));
    if(String(url)==="/api/health")return Response.json({ok:true});
    assert.equal(init?.method,"POST");
    return Response.json({room:{...room,revision:5}});
  }) as typeof fetch;
  assert.equal((await sendLiveCommand(room,command,{waitUntilReady:true})).ok,true);
  assert.deepEqual(order,["/api/health",`/api/live/${room.code}`],"wake a sleeping backend before sending a turn action");

  // If the server committed but the response was lost, read the current
  // snapshot before retrying. The still-open decision can be retried safely.
  calls = 0;
  globalThis.fetch = (async (_url, init) => {
    calls++;
    if (init?.method === "POST" && calls === 1) throw new TypeError("connection reset");
    if (!init?.method) return Response.json({ room });
    return Response.json({ room: { ...room, revision: 5 } });
  }) as typeof fetch;
  assert.equal((await sendLiveCommand(room, command)).ok, true);
  assert.equal(calls, 3, "lost responses refresh state before retrying a live decision");

  // If another server-side transition already consumed the decision, refresh
  // the UI and never replay the command into a later hand or turn.
  calls = 0;
  const advanced = { ...room, revision: 5, game: { ...room.game!, toAct: 1 - room.me } };
  globalThis.fetch = (async (_url, init) => {
    calls++;
    if (init?.method === "POST") throw new TypeError("connection reset");
    return Response.json({ room: advanced });
  }) as typeof fetch;
  const recovered = await sendLiveCommand(room, command);
  assert.equal(recovered.ok, false);
  assert.equal(recovered.room?.revision, 5);
  assert.equal(calls, 2, "a changed turn is refreshed without replay");

  for (const changed of [
    { ...room, nextAt: room.nextAt! + 1000 },
    { ...room, game: { ...room.game!, toAct: 1 - room.me } },
    { ...room, game: { ...room.game!, handNo: room.game!.handNo + 1 } },
    { ...room, game: { ...room.game!, street: "flop" as const } },
  ]) {
    calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      return Response.json({ room: changed }, { status: 409 });
    }) as typeof fetch;
    assert.equal((await sendLiveCommand(room, command)).ok, false);
    assert.equal(calls, 1, "a move must never replay into a different decision");
  }
  calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    return Response.json({ room, error: "Unavailable move" }, { status: 422 });
  }) as typeof fetch;
  assert.equal((await sendLiveCommand(room, command)).ok, false);
  assert.equal(calls, 1, "invalid moves are not retried");
} finally {
  globalThis.fetch = originalFetch;
}
console.log("ALL PASS — ranked move retry, turn identity, bounded requests, and no replay into later turns");
