// Geographic High levels before the Ember round 1 polish. Each tier
// keeps its previous draw count and at most 125% of its triangles.
export const beforePolish = new Map([
  ['torre-da-galp', [[2520, 6], [2184, 6], [696, 6]]],
  ['restaurante-panoramico-de-monsanto', [[2731, 4], [2251, 4], [1291, 4]]],
  ['sheraton-lisboa-hotel-spa', [[13469, 4], [5413, 4], [1277, 4]]],
  ['torre-de-monsanto', [[8217, 4], [3433, 4], [857, 4]]],
  ['fpm41', [[12898, 4], [3826, 4], [820, 4]]],
  ['torre-sao-rafael', [[16196, 4], [7922, 4], [2238, 4]]],
  ['torre-sao-gabriel', [[16196, 4], [7922, 4], [2238, 4]]],
  ['chalet-barros', [[8280, 4], [4816, 4], [2716, 4]]],
]);

export function polishLimit(id, tier) {
  const baseline = beforePolish.get(id)?.[tier];
  if (baseline) return [Math.floor(baseline[0] * 1.25), baseline[1]];
}
