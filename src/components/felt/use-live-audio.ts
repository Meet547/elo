"use client";
import { useEffect, useRef } from "react";
import type { LiveSnapshot } from "@/lib/poker/live-table";
import { liveSoundCues, type TableCue } from "@/lib/poker/live-sound";
import { playCardFlick, playCheck, playChip, playFlip, playFold, playRaise, playShuffle, playSweep, playTick, playWin, playYourTurn } from "@/lib/felt/sound";

const sounds: Record<TableCue, () => void> = {
  shuffle: playShuffle, deal: playCardFlick, check: playCheck, fold: playFold,
  call: playChip, raise: playRaise, board: () => { playSweep(); playCardFlick(); playFlip(); }, win: playWin, turn: playYourTurn,
};
const safe = (sound: () => void) => { try { sound(); } catch { /* Optional audio cannot interrupt gameplay. */ } };

export function useLiveAudio(room: LiveSnapshot | null) {
  const previous = useRef<LiveSnapshot | null>(null);
  const tickKey = useRef("");
  const foleyTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => foleyTimers.current.forEach(clearTimeout), []);
  useEffect(() => {
    if (!room) return;
    const cues = liveSoundCues(previous.current, room);
    previous.current = room;
    if (document.visibilityState === "visible") {
      let deal = 0;
      for (const cue of cues) {
        if (cue === "deal") {
          // Mirror practice's stereo round-robin card flicks around the table.
          const index = deal++;
          const pan = [-0.68, 0.68, 0.56, -0.56][index % 4];
          const timer = setTimeout(() => {
            foleyTimers.current = foleyTimers.current.filter(item => item !== timer);
            if (document.visibilityState === "visible") safe(() => playCardFlick(pan));
          }, 60 + index * 75);
          foleyTimers.current.push(timer);
        } else safe(sounds[cue]);
      }
    }
  }, [room]);
  useEffect(() => {
    if (!room?.game?.legal || !room.nextAt || room.status !== "playing") return;
    const offset = room.serverNow ? room.serverNow - Date.now() : 0;
    const timer = setInterval(() => {
      const seconds = Math.ceil((room.nextAt! - Date.now() - offset) / 1000);
      const key = `${room.nextAt}:${seconds}`;
      if (seconds > 0 && seconds <= 5 && tickKey.current !== key && document.visibilityState === "visible") {
        tickKey.current = key; safe(() => playTick(seconds <= 3));
      }
    }, 200);
    return () => clearInterval(timer);
  }, [room]);
}
