/**
 * Lightweight structured performance timer for API & DB operations.
 * Never logs credentials, tokens, passwords, or email bodies.
 */
export function startTimer() {
  const start = Date.now();
  return () => Date.now() - start;
}

export function logPerf(scope, metrics = {}) {
  if (process.env.PERF_LOG === "false") return;
  try {
    const safe = { scope, ts: new Date().toISOString(), ...metrics };
    if (process.env.PERF_LOG === "true" || (metrics.totalMs && metrics.totalMs > 1000)) {
      console.info("[MailCompass Perf]", JSON.stringify(safe));
    }
  } catch {
    // Never let logging affect responses
  }
}

export function withServerTiming(response, timings = {}) {
  try {
    const parts = Object.entries(timings)
      .filter(([, v]) => Number.isFinite(v))
      .map(([k, v]) => `${k};dur=${Math.round(v)}`);
    if (parts.length > 0) {
      response.headers.set("Server-Timing", parts.join(", "));
    }
  } catch {
    // ignore
  }
  return response;
}
