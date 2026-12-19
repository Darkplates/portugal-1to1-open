// Geographic High levels before the Ember round 3 polish. Each tier
// keeps its previous draw count and at most 125% of its triangles, and
// stays inside its Round 25 ceiling.
export const beforePolish = new Map([
  ['palacio-marques-de-pombal-oeiras', [[4927, 4], [2047, 4]]],
  ['museu-da-carris-nucleo-ii', [[3323, 4], [1087, 4]]],
  ['museu-nacional-do-traje', [[4383, 5], [1565, 4]]],
  ['casa-da-cerca', [[1799, 4], [707, 4]]],
  ['cinema-sao-jorge', [[1450, 5], [322, 5]]],
  ['museu-nacional-de-arte-antiga', [[9013, 4], [2897, 4]]],
  ['palacio-da-ajuda', [[13580, 7], [5650, 7]]],
  ['museu-da-marioneta', [[4882, 4], [876, 4]]],
]);

// Round 25 ceilings from w342-r25.test.js budgets for the same tiers.
export const round25Ceilings = new Map([
  ['palacio-marques-de-pombal-oeiras', [[4933, 4], [2053, 4]]],
  ['museu-da-carris-nucleo-ii', [[3323, 4], [1087, 4]]],
  ['museu-nacional-do-traje', [[4383, 5], [1565, 4]]],
  ['casa-da-cerca', [[1861, 4], [769, 4]]],
  ['cinema-sao-jorge', [[1450, 5], [322, 5]]],
  ['museu-nacional-de-arte-antiga', [[9387, 4], [3271, 4]]],
  ['palacio-da-ajuda', [[13760, 7], [5830, 7]]],
  ['museu-da-marioneta', [[4882, 4], [876, 4]]],
]);

// Geographic High peak height before the polish. The registered height
// is reached exactly except where the surveyed grade offsets the peak
// (traje and marioneta, unchanged by this round).
export const basePeak = new Map([
  ['palacio-marques-de-pombal-oeiras', 17],
  ['museu-da-carris-nucleo-ii', 12],
  ['museu-nacional-do-traje', 14.08],
  ['casa-da-cerca', 13],
  ['cinema-sao-jorge', 21],
  ['museu-nacional-de-arte-antiga', 22],
  ['palacio-da-ajuda', 27],
  ['museu-da-marioneta', 21.24],
]);

export function polishLimit(id, tier) {
  const baseline = beforePolish.get(id)?.[tier];
  if (baseline) return [Math.floor(baseline[0] * 1.25), baseline[1]];
}
