// Geographic High levels before the Ember round 5 polish. Each tier
// keeps its previous draw count and at most 125% of its triangles, and
// stays inside its Round 25 ceiling.
export const beforePolish = new Map([
  ['museu-do-fado', [[2782, 5], [1084, 4]]],
  ['museu-nacional-do-azulejo', [[6350, 4], [2452, 4]]],
  ['museu-militar-de-lisboa', [[8158, 5], [3876, 4]]],
  ['aquario-vasco-da-gama', [[3781, 4], [2623, 4]]],
  ['mercado-da-ribeira', [[12094, 8], [3798, 7]]],
  ['gare-maritima-de-alcantara', [[4590, 3], [1876, 3]]],
  ['se-de-setubal', [[2599, 5], [1535, 5], [799, 5]]],
  ['central-tejo', [[10602, 9], [3658, 9]]],
]);

// Round 25 ceilings from w342-r25.test.js budgets for the same tiers.
export const round25Ceilings = new Map([
  ['museu-do-fado', [[2782, 5], [1084, 4]]],
  ['museu-nacional-do-azulejo', [[6422, 4], [2524, 4]]],
  ['museu-militar-de-lisboa', [[8158, 5], [3876, 4]]],
  ['aquario-vasco-da-gama', [[3781, 4], [2623, 4]]],
  ['mercado-da-ribeira', [[12094, 8], [3798, 7]]],
  ['gare-maritima-de-alcantara', [[4590, 3], [1876, 3]]],
  ['se-de-setubal', [[2599, 5], [1535, 5], [799, 5]]],
  ['central-tejo', [[10602, 9], [3658, 9]]],
]);

// Geographic High peak height before the polish (unchanged by this round).
export const basePeak = new Map([
  ['museu-do-fado', 13],
  ['museu-nacional-do-azulejo', 17],
  ['museu-militar-de-lisboa', 14],
  ['aquario-vasco-da-gama', 16],
  ['mercado-da-ribeira', 22],
  ['gare-maritima-de-alcantara', 18],
  ['se-de-setubal', 21],
  ['central-tejo', 37],
]);

export function polishLimit(id, tier) {
  const baseline = beforePolish.get(id)?.[tier];
  if (baseline) return [Math.floor(baseline[0] * 1.25), baseline[1]];
}
