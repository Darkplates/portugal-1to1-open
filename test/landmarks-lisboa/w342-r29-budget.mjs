// Geographic High levels captured after the Round 28 work.
export const beforePolish = new Map([
  ['teatro-da-trindade',[[3399,4],[2051,4],[911,4]]],
  ['torre-vts-de-alges',[[702,4],[682,4],[322,3]]],
  ['monumental',[[11762,4],[4694,4],[922,4]]],
  ['armazens-do-chiado',[[13631,4],[8287,4],[1777,4]]],
  ['pacos-do-concelho-de-sintra',[[4054,4],[2454,4],[1254,4]]],
  ['mesquita-central-de-lisboa',[[10158,9],[5641,9],[2258,9]]],
  ['infinity',[[13311,4],[7631,4],[1959,4]]],
  ['igreja-da-memoria',[[5077,5],[3009,5],[1703,5]]],
]);

export function polishLimit(id,tier) {
  const baseline=beforePolish.get(id)?.[tier];
  if(baseline) return [Math.floor(baseline[0]*1.25),baseline[1]];
}
