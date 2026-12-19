// Geographic High budgets measured after the Round 26 changes.
export const beforePolish=new Map([
  ['palacio-de-mafra',[[7201,5],[3098,5],[1558,5]]],
  ['praca-do-bocage',[[2599,12],[1429,12]]],
  ['fundacao-champalimaud',[[7643,5],[2795,5]]],
  ['gulbenkian',[[12730,4],[4246,4]]],
  ['pavilhao-de-portugal',[[4478,6],[1882,6]]],
  ['mae-de-agua-das-amoreiras',[[889,3],[459,3]]],
  ['igreja-de-sao-domingos',[[1994,5],[1054,5]]],
  ['estadio-jose-alvalade',[[17760,8],[7124,7]]],
]);

export function polishLimit(id,tier) {
  const baseline=beforePolish.get(id)?.[tier];
  if(baseline) return [Math.floor(baseline[0]*1.25),baseline[1]];
}
