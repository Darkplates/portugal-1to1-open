// Hero detail: a trial mode that spends geometry without a budget on the buildings next to the camera, to
// see how far modelled detail can take the look of a street. It is off unless asked for, so the shipped
// tiers keep their geometry and their budgets:
//   - `?hero=1` in the page URL (the page passes it to the tile workers in their name),
//   - `opts.heroDetail === true` for a direct call to the builders,
//   - `globalThis.PORTUGAL_HERO_DETAIL = 1` in tests and tools.
export function heroDetailEnabled(opts = {}) {
  if (opts.heroDetail === true) return true;
  if (opts.heroDetail === false) return false;
  const flag = globalThis.PORTUGAL_HERO_DETAIL;
  if (flag === 1 || flag === true || flag === '1') return true;
  if (String(globalThis.name ?? '').includes('hero=1')) return true;
  try {
    return new URLSearchParams(globalThis.location?.search ?? '').get('hero') === '1';
  } catch {
    // A sandboxed location is treated as the default.
    return false;
  }
}
