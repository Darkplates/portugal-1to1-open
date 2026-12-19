const site = (id, name, seed, heading, heightM, parts, settings) =>
  ({ id, name, zone: 0, seed, heading, heightM, parts, ...settings });

export const sites = [
  site('convento-da-graca-evora', 'Convento e Igreja da Graça', [38.56954, -7.90747], 277, 19,
    { main: 'b-2174053', church: 'p12173519217' }),
  site('teatro-garcia-de-resende', 'Teatro Garcia de Resende', [38.57276, -7.91330], 75, 17,
    { main: 'b154409866' }),
  site('igreja-de-sao-mamede-evora', 'Igreja de São Mamede', [38.57444, -7.90764], 155, 16,
    { main: 'b162380246' }),
  site('igreja-da-misericordia-evora', 'Igreja da Misericórdia de Évora', [38.57060, -7.90648], 49, 12,
    { main: 'b162376211' }),
  site('igreja-de-santa-maria-beja', 'Igreja de Santa Maria de Beja', [38.01508, -7.86273], 241, 19,
    { main: 'b386015149' }),
  site('teatro-pax-julia', 'Teatro Municipal Pax Julia', [38.01376, -7.86353], 322, 16,
    { main: 'b75252732' }),
  site('castelo-de-sao-joao-do-arade', 'Castelo de São João do Arade', [37.11963, -8.52250], 257, 15,
    { main: 'b163879004' }),
  site('farol-da-ponta-do-altar', 'Farol da Ponta do Altar', [37.10576, -8.51959], 186, 10,
    { main: 'b101015546', light: 'p1568327228', quarters: 'b101015571' }),
  site('igreja-de-sao-lourenco-almancil', 'Igreja de São Lourenço de Almancil', [37.08209, -8.00886], 269, 11,
    { main: 'b630776874' }),
  site('mae-soberana-loule', 'Santuário da Mãe Soberana', [37.14024, -8.03640], 77, 17,
    { main: 'b-12606808' }),
  site('igreja-de-sao-clemente-loule', 'Igreja de São Clemente de Loulé', [37.13741, -8.02353], 191, 23,
    { main: 'b295935570', portal: 'p9103130120', tower: 'p9108031918' }),
  site('castelo-de-aljezur', 'Castelo de Aljezur', [37.31626, -8.80514], 47, 7,
    { main: 'b55708220', cistern: 'b449046705', southTower: 'b449069870' }),
  site('arco-natural-do-camilo', 'Passagem e Leixões do Camilo', [37.08730, -8.66720], 151, 14,
    { main: 'a1253692187', north: 'a157865065', promontory: 'a504708616', tunnel: 'l504708618',
      passage: 'p5012093372' }, { sea: true }),
];

// Keep the published roots for the existing models. These surveys only refresh
// the evidence and local geometry around them.
export const coastSites = [
  site('ponta-da-piedade', 'Arcos da Ponta da Piedade', [37.08002, -8.66744], 180, 22,
    { main: 'a157865071', west: 'a157865086', east: 'a157865085', needle: 'a1253692181' },
    { sea: true, fixedAnchor: [37.08002, -8.66744] }),
  site('praia-da-marinha', 'Praia da Marinha', [37.08911805, -8.41425996], 156, 25,
    { main: 'a1249287159', shore: 'a1249287155', outerRock: 'a-6972402',
      westArch: 'p4648452192', eastArch: 'p11608772986', outerArch: 'p12305489023' },
    { sea: true, fixedAnchor: [37.08911805, -8.41425996] }),
];
