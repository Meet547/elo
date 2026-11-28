/** Poll only a safe GET while a free host wakes; never replay profile creation. */
export async function waitForRoomReady(options: { timeoutMs?: number; requestTimeoutMs?: number; pauseMs?: number; signal?: AbortSignal } = {}) {
  const deadline = Date.now() + (options.timeoutMs ?? 120_000);
  while (Date.now() < deadline) {
    if (options.signal?.aborted) throw options.signal.reason ?? new DOMException("Aborted", "AbortError");
    try {
      const response = await fetch('/api/health', {
        cache: 'no-store', signal: AbortSignal.any([
          ...(options.signal ? [options.signal] : []),
          AbortSignal.timeout(Math.max(1, Math.min(options.requestTimeoutMs ?? 8_000, deadline - Date.now()))),
        ]),
      });
      const data = await response.json().catch(() => null);
      if (response.ok && data?.ok === true) return;
      if (response.status === 503 && data?.error === 'Backend is not configured.') {
        throw new Error('The room connection has not been configured. Please contact the site owner.');
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes('has not been configured')) throw error;
      if (options.signal?.aborted) throw options.signal.reason ?? error;
      // Network errors, host-generated HTML and temporary 5xx responses can recover.
    }
    const remaining = deadline - Date.now();
    if (remaining > 0) {
      await new Promise<void>((resolve, reject) => {
        const abort = () => {
          clearTimeout(timer);
          reject(options.signal?.reason ?? new DOMException("Aborted", "AbortError"));
        };
        const timer = setTimeout(() => {
          options.signal?.removeEventListener("abort", abort);
          resolve();
        }, Math.min(options.pauseMs ?? 2_000, remaining));
        options.signal?.addEventListener("abort", abort, { once: true });
        if (options.signal?.aborted) abort();
      });
    }
  }
  throw new Error('The room is taking longer to wake up. Please try again in a minute.');
}
