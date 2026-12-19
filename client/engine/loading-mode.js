// While the loading screen hides the view, the main thread is spent on admitting the world rather than
// on drawing and simulating a scene nobody can see. Pure decisions only; client/main.js applies them.
// The mode never applies to the QA modes (manual=1, selftest=1), whose loading screen is inert.

// Admission budget per animation frame while loading, against 3 ms and 3 tiles in normal play
// (client/engine/world.js ADMISSION_BUDGET_MS and ADMISSIONS_PER_FRAME).
export const LOADING_ADMISSION_BUDGET_MS = 14;
export const LOADING_ADMISSIONS_PER_FRAME = 12;
// While loading, the full frame (simulation, plugins, rendering) runs at most this often. The frames in
// between only stream the world. Real frames keep shader warm-up, the draw gate and every render pass
// exercised, so the first visible frame after the reveal does not hitch.
export const LOADING_FRAME_INTERVAL_MS = 250;

export function loadingModeActive({ manual = false, loadingActive = false } = {}) {
  return !manual && Boolean(loadingActive);
}

// Arguments for World.update after (e, n, time, now). Undefined keeps World's defaults.
export function admissionBudget({ manual = false, loading = false } = {}) {
  if (manual) return { budgetMs: Infinity, limit: undefined };
  if (loading) return { budgetMs: LOADING_ADMISSION_BUDGET_MS, limit: LOADING_ADMISSIONS_PER_FRAME };
  return { budgetMs: undefined, limit: undefined };
}

// Whether this animation frame should run the full frame. Outside loading mode, always.
export function fullFrameDue({ loading = false, now, lastFullFrameAt } = {}) {
  if (!loading || !Number.isFinite(lastFullFrameAt)) return true;
  return now - lastFullFrameAt >= LOADING_FRAME_INTERVAL_MS;
}
