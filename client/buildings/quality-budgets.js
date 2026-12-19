import { scale } from '../engine/quality-budgets.js';

// Buildings may exceed the shared starting multiplier to fund an entire
// requested aperture set. Reduced tiers retain the published baseline.
export function scaleBuildingBudget(budgetTable, quality, demand = 0) {
  const baseline = scale(budgetTable, quality);
  return quality === 'high' || quality === 'ultra' ? Math.max(baseline, demand) : baseline;
}
