// Low and Medium use their own baselines. High and Ultra share today's High baseline.
export const QUALITY_BUDGET_MULTIPLIERS = Object.freeze({ low: 1, medium: 1, high: 2, ultra: 4 });

export function scale(budgetTable, quality = 'high') {
  const tier = Object.hasOwn(QUALITY_BUDGET_MULTIPLIERS, quality) ? quality : 'high';
  return budgetTable[tier === 'ultra' ? 'high' : tier] * QUALITY_BUDGET_MULTIPLIERS[tier];
}

export function budgetTiers(budgetTable) {
  return Object.freeze(Object.fromEntries(
    Object.keys(QUALITY_BUDGET_MULTIPLIERS).map(tier => [tier, scale(budgetTable, tier)]),
  ));
}

// Only named geometry fields participate. Keep other tier settings verbatim.
export function scaleProfiles(profiles, fields) {
  const budgets = fields.map(field => [field, budgetTiers({
    low: profiles.low[field], medium: profiles.medium[field], high: profiles.high[field],
  })]);
  return Object.freeze(Object.fromEntries(Object.entries(profiles).map(([tier, profile]) => [
    tier, { ...profile, ...Object.fromEntries(budgets.map(([field, table]) => [field, table[tier]])) },
  ])));
}
