import type { LiveCommand, LiveSnapshot } from "./poker/live-table";
import { waitForRoomReady } from "./room-ready";

function sameDecision(before: LiveSnapshot, after: LiveSnapshot) {
  return before.status === "playing" && after.status === "playing" &&
    before.game?.phase === "betting" && after.game?.phase === "betting" &&
    before.game.toAct === before.me &&
    before.me === after.me && after.game?.toAct === after.me &&
    before.game?.handNo === after.game?.handNo &&
    before.game?.street === after.game?.street && before.nextAt === after.nextAt;
}

/** Retry a stale snapshot only while the exact same decision is still open. */
export async function sendLiveCommand(
  room: LiveSnapshot,
  command: LiveCommand,
  options: { waitUntilReady?: boolean; signal?: AbortSignal } = {},
) {
  if (options.waitUntilReady) await waitForRoomReady({ signal: options.signal });
  let snapshot = room;
  const path = `/api/live/${encodeURIComponent(room.code)}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(path, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision: snapshot.revision, command }),
        signal: AbortSignal.any([
          ...(options.signal ? [options.signal] : []),
          AbortSignal.timeout(12_000),
        ]),
      });
      if (response.status >= 500) throw new Error("Live backend returned a temporary server error.");
      const data = await response.json() as { room?: LiveSnapshot; error?: string };
      if (attempt === 0 && response.status === 409 && data.room &&
        ((command.type === "act" && sameDecision(room, data.room)) ||
          (command.type === "quit" && data.room.status === "playing" && data.room.me === room.me))) {
        snapshot = data.room;
        continue;
      }
      return { ok: response.ok, ...data };
    } catch {
      // The backend may have committed the move even if its response was lost.
      // Read authoritative state before considering a retry.
      let current: LiveSnapshot | undefined;
      try {
        const response = await fetch(path, {
          cache: "no-store", signal: AbortSignal.any([
            ...(options.signal ? [options.signal] : []),
            AbortSignal.timeout(8_000),
          ]),
        });
        if (response.ok) current = (await response.json() as { room?: LiveSnapshot }).room;
      } catch (recoveryError) {
        if (options.signal?.aborted) throw options.signal.reason ?? recoveryError;
        // Surface a recoverable error if the backend is still unreachable.
      }
      if (!current) return { ok: false, error: "The table could not confirm your move. Check your connection and try again." };
      snapshot = current;
      if (command.type === "act" && !sameDecision(room, current)) {
        return { ok: false, room: current, error: "The table changed while reconnecting. Your latest hand is shown." };
      }
      if (command.type === "quit" && (current.status !== "playing" || current.me !== room.me)) {
        return { ok: false, room: current, error: "The match changed while reconnecting. Your latest table is shown." };
      }
      if (command.type !== "act" && command.type !== "quit") {
        return { ok: false, room: current, error: "The room updated while reconnecting. Your latest table is shown." };
      }
      if (attempt === 1) {
        return { ok: false, room: current, error: "The table is still reconnecting. Your move was not confirmed; try again." };
      }
    }
  }
  return { ok: false, error: "The table is temporarily unavailable. Try again." };
}
