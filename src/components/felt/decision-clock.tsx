"use client";
import { useEffect, useState } from "react";
import { HUMAN_TURN_MS } from "@/lib/poker/turn-timing";
import { cn } from "@/lib/utils";

/** Only the clock rerenders each second; cards and action controls stay still. */
export function DecisionClock({ until, serverNow, compact = false }: { until: number | null; serverNow: number; compact?: boolean }) {
  const [seconds, setSeconds] = useState(() => Math.max(0, Math.min(HUMAN_TURN_MS / 1000, Math.ceil(((until ?? serverNow) - serverNow) / 1000))));
  useEffect(() => {
    const remaining = Math.max(0, (until ?? serverNow) - serverNow);
    const started = performance.now();
    const update = () => setSeconds(Math.max(0, Math.min(HUMAN_TURN_MS / 1000, Math.ceil((remaining - (performance.now() - started)) / 1000))));
    update();
    const timer = setInterval(update, 200);
    return () => clearInterval(timer);
  }, [until, serverNow]);
  return <span role="timer" aria-label={`${seconds} seconds remaining`} className={cn("tnum font-mono text-xs", seconds <= 5 ? "text-carmine-deep" : "text-ink-soft", compact && "rounded-full bg-canvas px-2 py-0.5 font-semibold")}>
    {seconds}s{!compact && " remaining"}
  </span>;
}
