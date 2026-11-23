import type { LiveCommand, LiveSnapshot } from "./poker/live-table";

function sameDecision(before: LiveSnapshot, after: LiveSnapshot) {
  return before.status === "playing" && after.status === "playing" &&
    before.game?.phase === "betting" && after.game?.phase === "betting" &&
    before.game.toAct === before.me &&
    before.me === after.me && after.game?.toAct === after.me &&
    before.game?.handNo === after.game?.handNo &&
    before.game?.street === after.game?.street && before.nextAt === after.nextAt;
}

/** Retry a stale snapshot only while the exact same decision is still open. */
export async function sendLiveCommand(room: LiveSnapshot, command: LiveCommand) {
  const signal = AbortSignal.timeout(6_000);
  let snapshot = room;
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`/api/live/${encodeURIComponent(room.code)}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revision: snapshot.revision, command }), signal,
    });
    const data = await response.json() as { room?: LiveSnapshot; error?: string };
    if (attempt === 0 && response.status === 409 && data.room &&
      ((command.type === "act" && sameDecision(room, data.room)) ||
        (command.type === "quit" && data.room.status === "playing" && data.room.me === room.me))) {
      snapshot = data.room;
      continue;
    }
    return { ok: response.ok, ...data };
  }
}
