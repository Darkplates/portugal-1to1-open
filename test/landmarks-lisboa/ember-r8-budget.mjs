// Geographic High levels before the Ember round 8 polish. Each tier
// keeps its previous draw count and at most 125% of its triangles, and
// stays inside its Round 25 ceiling.
export const beforePolish = new Map([
  ['farol-da-guia', [[3899, 5], [1545, 5], [725, 4]]],
  ['chalet-da-condessa-d-edla', [[1333, 6], [765, 6], [321, 6]]],
  ['palacio-biester', [[4670, 4], [3694, 4], [1382, 4]]],
  ['palacio-de-seteais', [[5097, 6], [2769, 6], [1437, 6]]],
  ['casa-de-santa-maria-cascais', [[3624, 6], [1976, 6], [930, 6]]],
  ['museu-do-aljube', [[2122, 4], [1242, 4], [362, 4]]],
  ['igreja-da-madalena-lisboa', [[2001, 5], [1249, 5], [577, 5]]],
  ['sinagoga-shaare-tikva', [[3102, 5], [1718, 5], [864, 5]]],
]);

// Round 25 ceilings from w342-r25.test.js budgets for the same tiers.
export const round25Ceilings = new Map([
  ['farol-da-guia', [[3899, 5], [1545, 5], [725, 4]]],
  ['chalet-da-condessa-d-edla', [[1333, 6], [765, 6], [321, 6]]],
  ['palacio-biester', [[4670, 4], [3694, 4], [1382, 4]]],
  ['palacio-de-seteais', [[5119, 6], [2791, 6], [1459, 6]]],
  ['casa-de-santa-maria-cascais', [[3624, 6], [1976, 6], [930, 6]]],
  ['museu-do-aljube', [[2122, 4], [1242, 4], [362, 4]]],
  ['igreja-da-madalena-lisboa', [[2001, 5], [1249, 5], [577, 5]]],
  ['sinagoga-shaare-tikva', [[3102, 5], [1718, 5], [864, 5]]],
]);

// Geographic High peak height before the polish (unchanged by this round).
export const basePeak = new Map([
  ['farol-da-guia', 28],
  ['chalet-da-condessa-d-edla', 11],
  ['palacio-biester', 23],
  ['palacio-de-seteais', 15],
  ['casa-de-santa-maria-cascais', 13],
  ['museu-do-aljube', 17],
  ['igreja-da-madalena-lisboa', 18],
  ['sinagoga-shaare-tikva', 13],
]);

export function polishLimit(id, tier) {
  const baseline = beforePolish.get(id)?.[tier];
  if (baseline) return [Math.floor(baseline[0] * 1.25), baseline[1]];
}
