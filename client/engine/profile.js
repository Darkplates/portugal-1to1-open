import { timingSummary } from './bench.js';

// CDP accounts for time outside these app-level scopes, including V8 GC.
export function createFrameProfile(clock = () => performance.now()) {
  let samples, sample, previous;
  return {
    start() {
      samples = [];
      sample = previous = undefined;
    },
    stop() {
      const frames = samples ?? [];
      const phases = {};
      for (const { timings } of frames) {
        for (const [phase, ms] of Object.entries(timings)) (phases[phase] ??= []).push(ms);
      }
      samples = sample = previous = undefined;
      const frameMs = frames.flatMap(frame => frame.frameMs === undefined ? [] : [frame.frameMs]);
      return {
        frames: frames.length,
        cpuMs: timingSummary(frames.map(frame => frame.cpuMs)),
        frameMs: timingSummary(frameMs),
        over50Ms: frameMs.filter(ms => ms > 50).length,
        phases: Object.fromEntries(Object.entries(phases).map(([phase, values]) => [
          phase, { frames: values.length, ...timingSummary(values) },
        ])),
        samples: frames,
      };
    },
    begin(timestamp) {
      if (!samples || samples.length >= 10_000) return;
      sample = { started: clock(), frameMs: previous === undefined ? undefined : timestamp - previous, timings: {} };
      previous = timestamp;
    },
    end() {
      if (!sample) return;
      const { started, ...frame } = sample;
      samples.push({ ...frame, cpuMs: clock() - started });
      sample = undefined;
    },
    mark() { return sample ? clock() : undefined; },
    record(phase, start, nestedMs = 0) {
      if (!sample || start === undefined) return 0;
      const ms = clock() - start;
      sample.timings[phase] = (sample.timings[phase] ?? 0) + Math.max(0, ms - nestedMs);
      return ms;
    },
  };
}
