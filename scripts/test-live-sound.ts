import assert from "node:assert/strict";
import { liveSoundCues } from "../src/lib/poker/live-sound";
import { applyLiveCommand, newRankedTable, publicLiveTable } from "../src/lib/poker/live-table";

const players = [{ id: "a", name: "A", rating: 1200 }, { id: "b", name: "B", rating: 1200 }];
const now = Date.now();
const table = newRankedTable(players[0], players[1], now);
let revision = 0;
let before = publicLiveTable(table, players[table.game!.toAct].id, "ABC123", revision);
assert(liveSoundCues(null, before).includes("shuffle"));
assert.equal(liveSoundCues(null, before).filter(cue => cue === "deal").length, 4, "ranked opening deal should sound all four cards");
assert.deepEqual(liveSoundCues(before, before), [], "duplicate stream snapshots must be silent");
const recovered = {
  ...before,
  revision: before.revision + 1,
  game: { ...before.game!, log: [...before.game!.log, ...Array.from({ length: 6 }, (_, i) => ({
    seq: (before.game!.log.at(-1)?.seq ?? 0) + i + 1,
    kind: "action" as const,
    text: `Player ${i} checks`,
  }))] },
};
assert.equal(liveSoundCues(before, recovered).filter(cue => cue === "check").length, 6, "reconnect should retain all confirmed action cues");
while (table.game!.phase === "betting") {
  const game = table.game!;
  const actor = players[game.toAct];
  const snapshot = publicLiveTable(table, actor.id, "ABC123", revision);
  const action = snapshot.game!.legal!.canCheck ? { type: "check" as const } : { type: "call" as const };
  assert.equal(applyLiveCommand(table, actor, { type: "act", action }, now), null);
  const after = publicLiveTable(table, before.seats[before.me].idx === 0 ? players[0].id : players[1].id, "ABC123", ++revision);
  assert(liveSoundCues(before, after).includes(action.type), `${action.type} sound missing`);
  if (after.game!.board.length > before.game!.board.length) assert(liveSoundCues(before, after).includes("board"));
  assert.deepEqual(liveSoundCues(after, after), []);
  before = after;
}
assert.deepEqual(liveSoundCues(before, { ...before, revision: before.revision - 1 }), [], "out-of-order snapshots stay silent");
console.log("ALL PASS — ranked shuffle, actions, board, turn cues, and duplicate/out-of-order sound suppression");
