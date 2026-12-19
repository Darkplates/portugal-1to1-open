// Geographic High levels before the Ember round 4 polish. Each tier
// keeps its previous draw count and at most 125% of its triangles, and
// stays inside its Round 25 ceiling.
export const beforePolish = new Map([
  ['palacio-de-sao-bento', [[15994, 10], [7030, 10]]],
  ['convento-do-beato', [[6081, 4], [2073, 4], [619, 4]]],
  ['coliseu-dos-recreios', [[7356, 8], [2406, 7]]],
  ['museu-do-neo-realismo', [[1194, 4], [538, 4]]],
  ['tecnico-pavilhao-central', [[6015, 6], [1899, 4]]],
  ['palacio-foz', [[6228, 4], [2196, 4]]],
  ['teatro-nacional-de-sao-carlos', [[2616, 5], [244, 4]]],
  ['basilica-dos-martires', [[2380, 5], [484, 5]]],
]);

// Round 25 ceilings from w342-r25.test.js budgets for the same tiers.
export const round25Ceilings = new Map([
  ['palacio-de-sao-bento', [[16150, 10], [7190, 10]]],
  ['convento-do-beato', [[6081, 4], [2073, 4], [619, 4]]],
  ['coliseu-dos-recreios', [[7656, 8], [2706, 7]]],
  ['museu-do-neo-realismo', [[1194, 4], [538, 4]]],
  ['tecnico-pavilhao-central', [[6015, 6], [1899, 4]]],
  ['palacio-foz', [[6240, 4], [2208, 4]]],
  ['teatro-nacional-de-sao-carlos', [[2616, 5], [244, 4]]],
  ['basilica-dos-martires', [[2398, 5], [522, 5]]],
]);

// Geographic High peak height before the polish. The registered height
// is reached exactly except where the surveyed grade offsets the peak
// (beato, unchanged by this round).
export const basePeak = new Map([
  ['palacio-de-sao-bento', 31],
  ['convento-do-beato', 20.75],
  ['coliseu-dos-recreios', 29],
  ['museu-do-neo-realismo', 14],
  ['tecnico-pavilhao-central', 14],
  ['palacio-foz', 24],
  ['teatro-nacional-de-sao-carlos', 22],
  ['basilica-dos-martires', 27],
]);

export function polishLimit(id, tier) {
  const baseline = beforePolish.get(id)?.[tier];
  if (baseline) return [Math.floor(baseline[0] * 1.25), baseline[1]];
}
