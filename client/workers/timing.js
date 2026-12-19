// Optional measurements for the streaming harness. Live requests pass no timings.
export function timeStage(timings, phase, run) {
  if (!timings) return run();
  const start = performance.now();
  try { return run(); }
  finally { timings[phase] = (timings[phase] ?? 0) + (performance.now() - start); }
}
