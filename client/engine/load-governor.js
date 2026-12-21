// Keeps the game responsive on a busy or slower machine. It watches the frame time while playing and gives up the
// least visible work first: the size of the crowd and how often the far shadows are redrawn when the processor is the
// limit, the render resolution when the graphics card is.
export const LOAD_LEVELS = Object.freeze({
  crowd: Object.freeze([1, 0.65, 0.4, 0.25]),
  shadowStride: Object.freeze([1, 1.5, 2, 3]),
  scale: Object.freeze([1, 0.85, 0.72, 0.6]),
});
const WINDOW = 45;
// Median times in milliseconds. A frame slower than SLOW sheds work. A frame within SMOOTH (60 per second) whose game
// loop takes less than SPARE for a while takes it back.
const SLOW = 22, SMOOTH = 18, SPARE = 10, CALM_WINDOWS = 12;
// A processor-bound frame spends most of its time in the game loop.
const CPU_SHARE = 0.6;

const median = values => values.sort((a, b) => a - b)[values.length >> 1];

export function createLoadGovernor() {
  const load = { crowd: 1, shadowStride: 1, scale: 1 };
  let cpu = 0, gpu = 0, calm = 0, frames = [], work = [];
  // Longer waits after every step back up that did not hold, so the settings do not swing to and fro.
  let patience = CALM_WINDOWS, raised = false;
  // Frame time before the last cut in resolution. A cut that gains nothing (a browser held at 30 frames a second, for
  // instance) is undone and not tried again.
  let uncut = 0, capped = false;

  function apply() {
    load.crowd = LOAD_LEVELS.crowd[cpu];
    load.shadowStride = LOAD_LEVELS.shadowStride[cpu];
    load.scale = LOAD_LEVELS.scale[gpu];
  }

  return {
    load,
    get level() { return { cpu, gpu }; },
    /** `frameMs` is the time since the last frame and `workMs` the time the game loop took. */
    sample(frameMs, workMs) {
      // A pause (hidden tab, a program that links) says nothing about the steady load.
      if (!(frameMs > 0) || frameMs > 400) return false;
      frames.push(frameMs);
      work.push(workMs);
      if (frames.length < WINDOW) return false;
      const frame = median(frames), busy = median(work);
      frames = [];
      work = [];
      const before = cpu * 4 + gpu;
      if (uncut && frame > 0.93 * uncut) {
        gpu--;
        capped = true;
      }
      uncut = 0;
      if (frame > SLOW) {
        calm = 0;
        if (raised) patience = Math.min(200, patience * 2);
        raised = false;
        const last = LOAD_LEVELS.crowd.length - 1;
        if (busy > CPU_SHARE * frame) cpu = Math.min(last, cpu + 1);
        else if (!capped && gpu < last) {
          gpu++;
          uncut = frame;
        }
      } else if (frame < SMOOTH && busy < SPARE && cpu + gpu > 0) {
        if (++calm >= patience) {
          calm = 0;
          raised = true;
          if (gpu > 0) gpu--;
          else cpu--;
        }
      } else calm = 0;
      if (before === cpu * 4 + gpu) return false;
      apply();
      return true;
    },
    reset() {
      cpu = gpu = calm = 0;
      frames = [];
      work = [];
      patience = CALM_WINDOWS;
      raised = capped = false;
      uncut = 0;
      apply();
    },
  };
}
