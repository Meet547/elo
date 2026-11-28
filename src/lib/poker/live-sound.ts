import type { LiveSnapshot } from "./live-table";
export type TableCue = "shuffle" | "deal" | "check" | "fold" | "call" | "raise" | "board" | "win" | "turn";

/** Derive sounds from confirmed events. Repeated SSE snapshots stay silent. */
export function liveSoundCues(previous: LiveSnapshot | null, room: LiveSnapshot): TableCue[] {
  const game = room.game;
  if (!game || (previous && room.revision <= previous.revision)) return [];
  const cues: TableCue[] = [];
  const newHand = !previous?.game || game.handNo !== previous.game.handNo;
  if (newHand && room.status === "playing") {
    cues.push("shuffle");
    // Match practice's audible, round-robin deal. A single generic deal cue
    // made ranked hands sound almost silent beside the practice table.
    for (let card = 0; card < room.seats.length * 2; card++) cues.push("deal");
  }
  if (previous?.game && !newHand) {
    const lastSeq = previous.game.log.at(-1)?.seq ?? 0;
    // Process every newly confirmed action. The old four-event cap silently
    // dropped betting sounds whenever an SSE reconnect skipped snapshots.
    const events = game.log.filter(entry => entry.seq > lastSeq);
    for (const event of events) {
      if (event.kind !== "action") continue;
      if (/ folds$/.test(event.text)) cues.push("fold");
      else if (/ checks$/.test(event.text)) cues.push("check");
      else if (/ calls /.test(event.text)) cues.push("call");
      else if (/raise|bet|all-in/.test(event.text)) cues.push("raise");
    }
    for (let card = previous.game.board.length; card < game.board.length; card++) cues.push("board");
    if (game.awards.length && !previous.game.awards.length && game.awards.some(award => award.seatIdx === room.me)) cues.push("win");
  }
  if (game.legal && (!previous?.game?.legal || newHand || previous.nextAt !== room.nextAt)) cues.push("turn");
  if (room.status === "finished" && previous?.status === "playing" && room.ranked?.quitSeat !== undefined &&
    room.standings.some(seat => seat.idx === room.me && seat.place === 1) && !cues.includes("win")) cues.push("win");
  return cues;
}
