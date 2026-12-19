// Geographic High tiers measured before the Round 28 work.
export const beforePolish=new Map([
  ['palacio-das-necessidades',[[8195,5],[4195,5],[1677,5]]],
  ['mosteiro-de-odivelas',[[16040,5],[7736,5],[2844,5]]],
  ['museu-nacional-de-historia-natural-e-da-ciencia',[[5024,4],[2360,4],[628,4]]],
  ['planetario-de-marinha',[[1450,4],[702,4],[534,4]]],
  ['casino-lisboa',[[5913,4],[3281,4],[1041,4]]],
  ['palacio-do-grilo',[[3434,4],[1866,4],[710,4]]],
  ['gare-maritima-da-rocha-do-conde-de-obidos',[[3703,4],[2239,4],[1207,4]]],
  ['atrium-saldanha',[[13242,4],[6410,4],[2258,4]]],
]);

export function polishLimit(id,tier) {
  const baseline=beforePolish.get(id)?.[tier];
  if(baseline) return [Math.floor(baseline[0]*1.25),baseline[1]];
}
