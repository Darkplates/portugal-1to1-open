// Geographic High levels before the Ember round 6 polish. Each tier
// keeps its previous draw count and at most 125% of its triangles, and
// stays inside its Round 25 ceiling.
export const beforePolish = new Map([
  ['igreja-de-benfica', [[1871, 6], [765, 6]]],
  ['hotel-palacio-estoril', [[14624, 4], [4944, 4]]],
  ['museu-do-oriente', [[6060, 4], [2768, 4]]],
  ['convento-de-jesus-setubal', [[7159, 6], [1871, 6]]],
  ['estacao-fluvial-sul-e-sueste', [[3670, 8], [1526, 7]]],
  ['museu-nacional-de-etnologia', [[8544, 4], [2674, 3]]],
  ['mercado-de-campo-de-ourique', [[6350, 7], [2458, 7]]],
  ['pacos-do-concelho-lisboa', [[4152, 7], [2424, 7], [1330, 7]]],
]);

// Round 25 ceilings from w342-r25.test.js budgets for the same tiers.
export const round25Ceilings = new Map([
  ['igreja-de-benfica', [[1871, 6], [765, 6]]],
  ['hotel-palacio-estoril', [[14624, 4], [4944, 4]]],
  ['museu-do-oriente', [[6060, 4], [2768, 4]]],
  ['convento-de-jesus-setubal', [[7159, 6], [1871, 6]]],
  ['estacao-fluvial-sul-e-sueste', [[3670, 8], [1526, 7]]],
  ['museu-nacional-de-etnologia', [[8544, 4], [2674, 3]]],
  ['mercado-de-campo-de-ourique', [[6350, 7], [2458, 7]]],
  ['pacos-do-concelho-lisboa', [[4152, 7], [2424, 7], [1330, 7]]],
]);

// Geographic High peak height before the polish (unchanged by this round).
export const basePeak = new Map([
  ['igreja-de-benfica', 15],
  ['hotel-palacio-estoril', 25],
  ['museu-do-oriente', 19],
  ['convento-de-jesus-setubal', 18],
  ['estacao-fluvial-sul-e-sueste', 12],
  ['museu-nacional-de-etnologia', 14.61],
  ['mercado-de-campo-de-ourique', 10],
  ['pacos-do-concelho-lisboa', 27],
]);

export function polishLimit(id, tier) {
  const baseline = beforePolish.get(id)?.[tier];
  if (baseline) return [Math.floor(baseline[0] * 1.25), baseline[1]];
}
