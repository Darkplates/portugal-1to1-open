// Pure loading-screen progress model: stage shares of the bar, easing that never moves backwards,
// the dismiss condition and the escape delay. No DOM here; client/engine/loading-screen.js draws it.

// Each stage owns a share of the bar. Shares sum to 1; a skipped stage (the benchmark only runs on a
// first visit) simply hands its share over when a later stage is entered.
export const LOADING_STAGES = Object.freeze([
  { id: 'code', label: 'Loading the game code…', weight: 0.12, creepMs: 9_000 },
  { id: 'benchmark', label: 'Choosing graphics settings…', weight: 0.06, creepMs: 1_500 },
  { id: 'modules', label: 'Loading world modules…', weight: 0.2, creepMs: 6_000 },
  { id: 'shaders', label: 'Compiling shaders…', weight: 0.32, creepMs: 25_000 },
  { id: 'map', label: 'Building the map around you…', weight: 0.3, creepMs: 10_000 },
].map(Object.freeze));

export const ESCAPE_AFTER_MS = 20_000;
// Once the ground under the player is on screen, the screen waits for the nearby tiles to be fully built
// (world.stats().startup.nearReady) for at most this long.
export const NEAR_WAIT_CAP_MS = 45_000;
export const FADE_MS = 600;
// Time constant of the displayed bar chasing its target.
export const EASE_MS = 420;
// Without measurable progress a stage creeps towards, but never reaches, this fraction of its share.
export const CREEP_CAP = 0.9;
// Measured progress inside a stage stops short of the stage end until the next stage starts.
export const MEASURE_CAP = 0.97;
// The bar only shows 100% once the world is standing.
export const DISPLAY_CAP = 0.995;

const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));

export function stageIndex(id) {
  return LOADING_STAGES.findIndex(stage => stage.id === id);
}

// Start and end of a stage on the 0..1 bar.
export function stageSpan(id) {
  const index = stageIndex(id);
  if (index < 0) throw new RangeError(`Unknown loading stage: ${id}`);
  const start = LOADING_STAGES.slice(0, index).reduce((sum, stage) => sum + stage.weight, 0);
  return { start, end: start + LOADING_STAGES[index].weight };
}

// The tile under the player is on screen (or is known to be missing, so the HUD can say so), the
// shader warm-up has finished and the tiles around the player are fully built. firstVisible9Ms is
// deliberately not awaited: it can stay null. A startup without the nearReady field is not waited on.
// groundShownAt is the caller's clock time when the ground first appeared; the nearby wait ends
// NEAR_WAIT_CAP_MS after it.
export function loadingReady({ startup, programsPending } = {}, { now, groundShownAt } = {}) {
  if (programsPending || !startup) return false;
  if (startup.groundUnavailable) return true;
  if (startup.firstVisibleL0Ms == null) return false;
  return startup.nearReady !== false || nearWaitExpired(groundShownAt, now);
}

export function nearWaitExpired(groundShownAt, now) {
  return Number.isFinite(groundShownAt) && Number.isFinite(now) && now - groundShownAt >= NEAR_WAIT_CAP_MS;
}

export function escapeAvailable(shownAt, now) {
  return now - shownAt >= ESCAPE_AFTER_MS;
}

// Fraction of the remaining work done, measured against the largest count seen so far (the totals are not
// published, and a re-spawn can restart the count). `seen` is a caller-owned record of those maxima.
function share(left, key, seen) {
  if (!Number.isFinite(left)) return 0;
  seen[key] = Math.max(seen[key] ?? 0, left);
  return seen[key] > 0 ? 1 - left / seen[key] : 0;
}

// Progress inside the map stage, from world.stats().startup.
export function mapFraction(startup, seen = {}) {
  if (!startup) return 0;
  if (startup.firstVisibleL0Ms != null) {
    // The last part of the stage is the nearby tiles' full build.
    if (startup.nearReady !== false || !Number.isFinite(startup.nearIncomplete)) return 1;
    return 0.85 + 0.15 * share(startup.nearIncomplete, 'near', seen);
  }
  const tiles = Math.max(share(startup.pending, 'pending', seen), share(startup.nearbyPending, 'nearby', seen));
  const fraction = 0.6 * tiles;
  return startup.firstL0Ms != null ? Math.max(fraction, 0.75) : fraction;
}

// Progress inside the shader stage, from the program compiler's pending count.
export function shaderFraction(pending, seen = {}) {
  return share(pending, 'programs', seen);
}

export function createLoadingProgress({ now = 0, initial = 0 } = {}) {
  let index = 0, started = now, measured = 0, last = now, done = false;
  let value = clamp(initial, 0, DISPLAY_CAP);

  function target(at) {
    if (done) return 1;
    const stage = LOADING_STAGES[index];
    const { start } = stageSpan(stage.id);
    const creep = CREEP_CAP * (1 - Math.exp(-Math.max(0, at - started) / stage.creepMs));
    return start + stage.weight * Math.max(measured, creep);
  }

  return {
    get stage() { return LOADING_STAGES[index]; },
    get value() { return value; },
    get done() { return done; },
    target,
    // Moves to a later stage; an earlier or unknown stage is ignored, so the bar never goes back.
    enter(id, at = last) {
      const next = stageIndex(id);
      if (next <= index) return false;
      index = next;
      started = at;
      measured = 0;
      return true;
    },
    // Measured progress inside the current stage, 0..1. It only ever grows within a stage.
    measure(fraction) {
      if (Number.isFinite(fraction)) measured = Math.max(measured, clamp(fraction, 0, MEASURE_CAP));
    },
    complete() { done = true; },
    tick(at) {
      const dt = Math.max(0, at - last);
      last = Math.max(last, at);
      const goal = target(at);
      const eased = value + (goal - value) * (1 - Math.exp(-dt / EASE_MS));
      value = Math.max(value, done ? eased : Math.min(eased, DISPLAY_CAP));
      if (done && 1 - value < 0.002) value = 1;
      return value;
    },
  };
}
