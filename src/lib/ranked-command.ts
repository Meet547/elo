import type { RankedQueueStatus } from "./poker/ranked-match";
import { waitForRoomReady } from "./room-ready";

export type RankedQueueCommand = "join" | "poll" | "cancel";

const RETRY_DELAYS = [250, 750] as const;

function pause(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
  });
}

/**
 * Queue commands are idempotent. Warm a sleeping free backend before the first
 * state-changing command, then retry ambiguous network/5xx failures so a lost
 * reply can be reconciled from the server's authoritative queue state.
 */
export async function requestRankedQueue(
  command: RankedQueueCommand,
  options: { signal?: AbortSignal; waitUntilReady?: boolean } = {},
): Promise<RankedQueueStatus> {
  const { signal, waitUntilReady = false } = options;
  if (waitUntilReady) await waitForRoomReady({ signal });

  let lastError: unknown;
  for (let attempt = 0; attempt < RETRY_DELAYS.length + 1; attempt++) {
    if (signal?.aborted) throw signal.reason ?? new DOMException("Aborted", "AbortError");
    let response: Response;
    try {
      response = await fetch("/api/ranked", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command }),
        signal: AbortSignal.any([
          ...(signal ? [signal] : []),
          AbortSignal.timeout(12_000),
        ]),
      });
    } catch (error) {
      if (signal?.aborted) throw signal.reason ?? error;
      lastError = error;
      if (attempt === RETRY_DELAYS.length) break;
      await pause(RETRY_DELAYS[attempt], signal);
      continue;
    }

    const data = await response.json().catch(() => null) as RankedQueueStatus | { error?: string } | null;
    if (response.ok && data) return data as RankedQueueStatus;
    const message = data && "error" in data ? data.error : undefined;
    const error = new Error(message ?? "The ranked queue could not confirm your request.");
    if (response.status < 500 || attempt === RETRY_DELAYS.length) throw error;
    lastError = error;
    await pause(RETRY_DELAYS[attempt], signal);
  }

  throw new Error(
    "The ranked queue is reconnecting. Your request may have reached the table; reopen ranked play to safely check your place.",
    { cause: lastError },
  );
}
