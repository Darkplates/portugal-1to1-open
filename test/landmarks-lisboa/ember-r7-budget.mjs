// Geographic High levels before the Ember round 7 polish. Each tier
// keeps its previous draw count and at most 125% of its triangles, and
// stays inside its Round 25 ceiling.
export const beforePolish = new Map([
  ['palacio-pimenta', [[4957, 4], [1577, 4]]],
  ['igreja-de-santo-antonio', [[1786, 6], [1178, 6], [488, 6]]],
  ['basilica-da-estrela', [[5804, 10], [2892, 9], [1484, 9]]],
  ['convento-do-carmo', [[10226, 11], [4930, 9]]],
  ['museu-condes-de-castro-guimaraes', [[4775, 9], [3015, 9], [1939, 9]]],
  ['panteao-nacional', [[6740, 7], [3052, 6], [1280, 5]]],
  ['conceicao-velha', [[1358, 5], [1054, 5], [350, 5]]],
  ['teatro-d-maria-ii', [[5195, 10], [2723, 10], [1205, 10]]],
]);

// Round 25 ceilings from w342-r25.test.js budgets for the same tiers.
export const round25Ceilings = new Map([
  ['palacio-pimenta', [[4957, 4], [1577, 4]]],
  ['igreja-de-santo-antonio', [[1786, 6], [1178, 6], [488, 6]]],
  ['basilica-da-estrela', [[5852, 10], [2940, 9], [1524, 9]]],
  ['convento-do-carmo', [[10266, 11], [4970, 9]]],
  ['museu-condes-de-castro-guimaraes', [[4931, 9], [3171, 9], [1993, 9]]],
  ['panteao-nacional', [[6944, 7], [3256, 6], [1280, 5]]],
  ['conceicao-velha', [[1370, 5], [1066, 5], [372, 5]]],
  ['teatro-d-maria-ii', [[5229, 10], [2757, 10], [1253, 10]]],
]);

// Geographic High peak height before the polish (unchanged by this round).
export const basePeak = new Map([
  ['palacio-pimenta', 14],
  ['igreja-de-santo-antonio', 18],
  ['basilica-da-estrela', 58],
  ['convento-do-carmo', 18],
  ['museu-condes-de-castro-guimaraes', 26],
  ['panteao-nacional', 80],
  ['conceicao-velha', 15],
  ['teatro-d-maria-ii', 24],
]);

export function polishLimit(id, tier) {
  const baseline = beforePolish.get(id)?.[tier];
  if (baseline) return [Math.floor(baseline[0] * 1.25), baseline[1]];
}
