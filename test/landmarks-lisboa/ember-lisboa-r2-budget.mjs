// Geographic High levels before the Ember round 2 polish. Each tier
// keeps its previous draw count and at most 125% of its triangles.
export const beforePolish = new Map([
  ['cemiterio-dos-prazeres', [[2805, 8], [1669, 8], [961, 8]]],
  ['igreja-e-miradouro-da-graca', [[6362, 6], [3330, 6], [1190, 6]]],
  ['santuario-da-peninha', [[2588, 4], [1296, 4]]],
  ['igreja-de-sao-roque', [[718, 5], [502, 5], [308, 5]]],
  ['mercado-do-livramento', [[3412, 5], [1122, 5]]],
  ['igreja-de-sao-nicolau-lisboa', [[1664, 4], [534, 4]]],
  ['palacio-fronteira', [[7518, 6], [1940, 4]]],
  ['palacio-de-belem', [[3765, 4], [811, 4]]],
]);

export function polishLimit(id, tier) {
  const baseline = beforePolish.get(id)?.[tier];
  if (baseline) return [Math.floor(baseline[0] * 1.25), baseline[1]];
}
