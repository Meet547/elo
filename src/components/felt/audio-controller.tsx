"use client";
import { useEffect } from "react";
import { useFelt } from "@/store/game";
import { primeAudio, setMuted } from "@/lib/felt/sound";

/** Unlock sound on every entry route, including direct ranked invite links. */
export function AudioController() {
  const muted = useFelt(state => state.muted);
  useEffect(() => { setMuted(muted); }, [muted]);
  useEffect(() => {
    const prime = () => { try { primeAudio(); } catch { /* Audio must never block a move. */ } };
    window.addEventListener("pointerdown", prime);
    window.addEventListener("keydown", prime);
    return () => { window.removeEventListener("pointerdown", prime); window.removeEventListener("keydown", prime); };
  }, []);
  return null;
}
