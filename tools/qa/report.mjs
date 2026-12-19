const shaderWarning = text => /\bX4000\b/i.test(text);

function tileMiss(entry, base) {
  if (entry.source !== 'network' || !/\b404\b/.test(entry.text) || !entry.url) return false;
  try {
    const url = new URL(entry.url);
    return url.origin === new URL(base).origin && /^\/tiles\/\d+\/[0-3]\/-?\d+\/-?\d+\.bin$/.test(url.pathname);
  } catch { return false; }
}

export function consoleEntry({ method, params }, base) {
  if (!params) return null;
  if (method === 'Runtime.consoleAPICalled') {
    const { type, args, stackTrace } = params;
    const text = args.map(arg => String(arg.value ?? arg.description ?? arg.unserializableValue ?? arg.type)).join(' ');
    const { url, lineNumber } = stackTrace?.callFrames?.[0] ?? {};
    return { source: 'console', level: type, text, url, lineNumber,
      error: type === 'error' || type === 'assert' || (type === 'warning' && shaderWarning(text)) };
  }
  if (method === 'Runtime.exceptionThrown') {
    const { text, exception, url, lineNumber } = params.exceptionDetails;
    return { source: 'exception', level: 'error', text: exception?.description ?? text, url, lineNumber, error: true };
  }
  if (method === 'Log.entryAdded') {
    const { source, level, text, url, lineNumber } = params.entry;
    const expected = tileMiss(params.entry, base);
    return { source, level, text, url, lineNumber, expected,
      error: !expected && (level === 'error' || (level === 'warning' && shaderWarning(text))) };
  }
  return null;
}

export function exitCode(pages) {
  if (pages.length !== 2) return 1;
  return Number(pages.some(page => page.failure || page.result?.status !== 'done' ||
    page.result.ok !== true || page.result.issues?.length || page.entries.some(entry => entry.error)));
}

export function scenePerformance(scene) {
  const { bench, renderTimings } = scene;
  const value = input => Number.isFinite(input) && input >= 0 ? input : null;
  const passes = renderTimings?.passes ?? [];
  const gpuMs = renderTimings?.gpuSupported && passes.length &&
    passes.every(pass => value(pass.gpuMs) !== null && pass.samples > 0)
    ? passes.reduce((sum, pass) => sum + pass.gpuMs, 0) : null;
  return {
    cpuMs: value(bench?.cpuMs?.p50), gpuMs,
    draws: value(bench?.draws?.p50),
  };
}

const PERF_LIMITS = {
  cpuMs: { relative: 0.20, absolute: 1 },
  gpuMs: { relative: 0.20, absolute: 1 },
  draws: { relative: 0.10, absolute: 10 },
};

export function performanceWarnings(previous, current) {
  const warnings = [];
  for (const [id, metrics] of Object.entries(current)) {
    for (const [metric, { relative, absolute }] of Object.entries(PERF_LIMITS)) {
      const before = previous[id]?.[metric], after = metrics[metric];
      if (!Number.isFinite(before) || !Number.isFinite(after)) continue;
      if (after - before >= absolute && after > before * (1 + relative)) {
        warnings.push({ kind: 'performance', id, metric, before, after });
      }
    }
  }
  return warnings;
}
