// Geographic High counts after the Round 25 geometry repair, before
// the Round 26 architectural polish. Each tier keeps its own draw cap.
export const beforePolish=new Map([
  ['convento-velho-da-arrabida',[[1256,9],[1160,9],[1016,7]]],
  ['convento-da-arrabida',[[3002,8],[1370,7],[770,5]]],
  ['museu-nacional-dos-coches',[[3733,6],[1549,6]]],
  ['pavilhao-carlos-lopes',[[1327,6],[955,6]]],
  ['casino-estoril',[[3222,7],[694,5]]],
  ['casa-das-historias-paula-rego',[[682,6],[190,6]]],
  ['arquivo-nacional-da-torre-do-tombo',[[3479,3],[1967,3],[1455,3]]],
  ['pavilhao-do-conhecimento',[[1991,5],[263,5]]],
]);

export function polishLimit(id,tier) {
  const baseline=beforePolish.get(id)?.[tier];
  if(baseline) return [Math.floor(baseline[0]*1.25),baseline[1]];
}
