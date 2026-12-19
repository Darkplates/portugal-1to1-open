import { Session } from 'node:inspector/promises';

export async function sampleAllocations(run, builds = 30) {
  const session = new Session();
  session.connect();
  try {
    await session.post('HeapProfiler.startSampling', {
      samplingInterval: 8192,
      includeObjectsCollectedByMajorGC: true,
      includeObjectsCollectedByMinorGC: true,
    });
    for (let i = 0; i < builds; i++) run();
    const { profile } = await session.post('HeapProfiler.stopSampling');
    let bytes = 0;
    const sites = new Map();
    const files = new Map();
    function visit({ selfSize, callFrame, children }, caller = '') {
      const { functionName, url, lineNumber } = callFrame;
      const frame = `${functionName || '(anonymous)'} ${url.split('/').at(-1)}:${lineNumber + 1}`;
      const label = url || !caller ? frame : `${frame} ← ${caller}`;
      if (selfSize) {
        bytes += selfSize;
        sites.set(label, (sites.get(label) ?? 0) + selfSize);
        const file = (url || caller.split(' ').at(-1) || 'native').split('/').at(-1).split(':')[0];
        files.set(file, (files.get(file) ?? 0) + selfSize);
      }
      for (const child of children) visit(child, url ? frame : caller);
    }
    visit(profile.head);
    return {
      bytesPerBuild: Math.round(bytes / builds),
      files: [...files].sort((a, b) => b[1] - a[1]).slice(0, 10)
        .map(([file, size]) => [file, Math.round(size / builds)]),
      sites: [...sites].sort((a, b) => b[1] - a[1]).slice(0, 10)
        .map(([site, size]) => [site, Math.round(size / builds)]),
    };
  } finally {
    session.disconnect();
  }
}
