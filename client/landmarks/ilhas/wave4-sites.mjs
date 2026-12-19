const b = (id, role = 'building', height) => ['b', id, role, height];
const p = (id, role = 'point') => ['p', id, role];
const a = (id, role = 'area') => ['a', id, role];
const l = (id, role = 'path') => ['l', id, role];

// Bearings face the public approach clockwise from grid north. Heights are metres
// above each model's reference base. Research distinguishes surveys and estimates.
export const sites = [
  ['camara-municipal-do-funchal', 'Câmara Municipal do Funchal', 1, 'funchal-hall', 21, 220, [b(-8635306)]],
  ['igreja-do-colegio-do-funchal', 'Igreja do Colégio do Funchal', 1, 'colegio', 23, 112, [b(166855654), p(4322888445, 'tower')]],
  ['igreja-do-socorro', 'Igreja do Socorro — Santa Maria Maior', 1, 'socorro', 16, 275, [b(167240961)]],
  ['museu-cr7', 'Museu CR7 e Praça do Mar', 1, 'cr7', 14, 57, [b(-7973588), p(2791668683, 'entrance')]],
  ['estatua-cristiano-ronaldo', 'Estátua de Cristiano Ronaldo', 1, 'statue', 3.4, 300, [p(3242569863)]],
  ['pico-ruivo', 'Pico Ruivo', 1, 'ruivo', 12, 0,
    [p(1832777814), a(346774709, 'platform'), p(6253643915, 'marker'), l(174667098)], { patch: [30, 2] }],
  ['casa-de-abrigo-do-pico-ruivo', 'Casa de Abrigo do Pico Ruivo', 1, 'shelter', 5.3, 184, [b(214474307)]],
  ['eira-do-serrado', 'Miradouro da Eira do Serrado', 1, 'lookout', 1.22, 319, [p(4764637164), l(358989559)]],
  ['cais-da-ponta-do-sol', 'Cais da Ponta do Sol', 1, 'old-pier', 8, 0,
    [p(3458357191), l(138184086, 'arch'), l(373280720, 'edge'), l(373280722, 'edge'), l(370382847, 'tip')], { sea: true }],
  ['igreja-de-sao-bento-ribeira-brava', 'Igreja de São Bento — Ribeira Brava', 1, 'sao-bento', 24, 246, [b(128732567)]],
  ['capelinha-do-calhau', 'Capelinha do Calhau — São Vicente', 1, 'rock-chapel', 5.7, 205, [b(1574427512)]],
  ['seixal-praia-do-porto', 'Praia do Porto de Abrigo do Seixal', 1, 'black-beach', 2.2, 0,
    [a(130906202), p(979713755), p(3792970158)], { sea: true }],
  ['pocas-das-lesmas', 'Poças das Lesmas — Seixal', 1, 'seixal-pools', 5.1, 0, [a(-19727012), l(1517822020)], { sea: true }],
  ['veu-da-noiva', 'Cascata do Véu da Noiva', 1, 'falls', 78, 305, [p(983175006)], { drop: 78, radius: 32 }],
  ['ilheus-da-ribeira-da-janela', 'Ilhéus da Ribeira da Janela', 1, 'stacks', 40, 0, [p(979659443)], { sea: true, radius: 67 }],
  ['vila-baleira-igreja-e-largo', 'Igreja de Nossa Senhora da Piedade e Largo do Pelourinho', 1, 'piedade', 17, 253,
    [b(668358633), a(1216898932, 'square'), a(1431693330, 'garden'), a(1431693329, 'garden'), l(1443020982, 'steps')]],
  ['casa-colombo', 'Casa Colombo — Vila Baleira', 1, 'colombo', 7.3, 104, [b(669489192), p(1361260852)]],
  ['moinhos-da-portela', 'Moinhos da Portela — Porto Santo', 1, 'portela-mills', 7.8, 252,
    [p(1563396602, 'mill'), p(1563396484, 'mill'), p(1563396499, 'mill')]],

  ['lagoas-das-sete-cidades', 'Lagoas Azul e Verde das Sete Cidades', 4, 'sete-lakes', 1.15, 0,
    [l(33462198, 'bridge'), a(-15927834, 'blue-lake'), a(-15927833, 'green-lake')]],
  ['igreja-de-sao-nicolau', 'Igreja de São Nicolau — Sete Cidades', 4, 'sao-nicolau', 17.5, 65, [b(168608089)]],
  ['hotel-monte-palace-sete-cidades', 'Hotel Monte Palace — Sete Cidades', 4, 'monte-ruin', 19, 296, [b(95965888)]],
  ['farol-do-arnel', 'Farol da Ponta do Arnel', 4, 'arnel', 15, 245, [b(599872568), p(598921455, 'tower')]],
  ['ilheu-de-vila-franca', 'Ilhéu de Vila Franca do Campo', 4, 'tuff-islet', 62, 0,
    [p(12207153675), a(1369369911, 'tuff'), a(1369369914, 'tuff'), a(1369369915, 'tuff'),
      a(1319026106, 'lagoon'), p(6254284188, 'summit')], { sea: true, patch: [250, 8] }],
  ['mercado-da-graca', 'Mercado da Graça — Ponta Delgada', 4, 'graca-market', 11, 34, [b(125959638)]],

  ['algar-do-carvao', 'Algar do Carvão — Entrada', 3, 'algar', 5.2, 276,
    [b(449686822), p(512538639, 'entrance'), p(10586474753, 'shaft'), l(449686819)]],
  ['pacos-do-concelho-praia-da-vitoria', 'Paços do Concelho e Praça Francisco Ornelas — Praia da Vitória', 3, 'praia-hall', 15,
    134, [b(195871889), a(169321156, 'square'), l(1209768763, 'steps')]],
  ['igreja-matriz-praia-da-vitoria', 'Igreja Matriz de Santa Cruz — Praia da Vitória', 3, 'praia-matriz', 24, 172, [b(1209745539)]],
  ['palacio-dos-capitaes-generais', 'Palácio dos Capitães-Generais — Angra', 3, 'capitaes', 20, 118, [b(-9495969)]],
  ['misericordia-de-angra', 'Igreja da Misericórdia — Angra', 3, 'angra-misericordia', 25, 167, [b(864657082)]],
  ['peter-cafe-sport', 'Peter Café Sport — Horta', 3, 'peter', 9.5, 95,
    [b(618509639), p(1436642446), b(667562977, 'awning', 2.9)]],
  ['igreja-de-santa-maria-madalena', 'Igreja de Santa Maria Madalena — Pico', 3, 'madalena', 25, 261, [b(171456479)]],
  ['museu-dos-baleeiros', 'Museu dos Baleeiros — Lajes do Pico', 3, 'whalers', 8.6, 301,
    [b(658249823), p(5700270625), b(1546987593, 'shed', 6.2), b(1546987594, 'shed', 6.2)]],
  ['faja-dos-cubres', 'Fajã dos Cubres', 3, 'faja', 11.5, 142, [
    b(482014184, 'chapel'), p(615076547), b(482014179, 'house'), b(1080796539, 'house'), b(1080796540, 'house'),
    b(482014182, 'house'), b(1080796542, 'house'), b(1080796541, 'house'), b(1080796538, 'house'),
    b(1080796543, 'house'), b(482014192, 'house'), b(1075223462, 'house'), b(482014191, 'house'),
    b(1075223463, 'house'), b(482014174, 'house'), l(695498087, 'shore-path'),
  ]],
  ['faja-da-caldeira-de-santo-cristo', 'Fajã da Caldeira de Santo Cristo', 3, 'faja', 11, 303, [
    b(531951091, 'chapel'), p(615076704), a(-7277731, 'lagoon'), b(531951102, 'house'), b(531951098, 'house'),
    b(531951101, 'house'), b(531951081, 'house'), b(531951094, 'house'), b(550868320, 'house'),
    b(531951099, 'house'), b(531951103, 'house'), b(531951100, 'house'), b(531951082, 'house'),
    b(550868319, 'house'), b(531955372, 'house'), b(531951097, 'house'), b(531951092, 'house'),
    b(531951086, 'house'), b(550868317, 'house'), b(531951095, 'house'), b(531951087, 'house'),
    b(531951089, 'house'), b(550868315, 'house'), b(550868316, 'house'), b(550868314, 'house'),
    b(550868312, 'house'), b(550868313, 'house'),
  ]],
  ['furna-do-enxofre', 'Furna do Enxofre — Graciosa', 3, 'furna', 37, 0,
    [p(871969848, 'shaft'), b(73565318, 'visitor', 5.5), l(1075828988)]],
  ['igreja-matriz-santa-cruz-graciosa', 'Igreja Matriz de Santa Cruz da Graciosa', 3, 'graciosa-matriz', 23, 165, [b(332509628)]],

  ['rocha-dos-bordoes', 'Rocha dos Bordões — Flores', 2, 'bordoes', 20, 235, [p(14081430001)],
    { cliff: [160, 20], radius: 87 }],
  ['poco-da-ribeira-do-ferreiro', 'Poço da Ribeira do Ferreiro — Flores', 2, 'ferreiro', 146, 0, [
    a(275541001, 'lagoon'), p(5662036506, 'fall'), p(6672759251, 'fall'), p(6680716046, 'fall'),
    p(6680716135, 'fall'), p(6680716140, 'fall'), p(6680716154, 'fall'), p(6680716219, 'fall'),
    p(6680716220, 'fall'), p(6680716223, 'fall'),
  ], { drop: 146 }],
  ['poco-do-bacalhau', 'Poço do Bacalhau — Flores', 2, 'falls', 90, 280,
    [p(2173931238), a(378126448, 'lagoon')], { drop: 90 }],
  ['vila-do-corvo-matriz', 'Igreja de Nossa Senhora dos Milagres — Vila do Corvo', 2, 'corvo-matriz', 17, 135, [b(173773361)]],
  ['moinhos-do-corvo', 'Moinhos da Ponta Negra — Corvo', 2, 'corvo-mills', 8.5, 223,
    [p(3615285493, 'mill'), p(3614793565, 'mill'), p(3615285494, 'mill')]],
  ['caldeirao-do-corvo', 'Caldeirão do Corvo', 2, 'corvo-caldera', 305, 0,
    [a(-5305819, 'lagoon'), a(173773483, 'lagoon')], { sea: true, patch: [1160, 40] }],

  ['vila-do-porto-matriz', 'Igreja Matriz de Nossa Senhora da Assunção — Vila do Porto', 4, 'santa-maria-matriz', 22, 268, [b(204774942)]],
  ['convento-de-sao-francisco-vila-do-porto', 'Convento de São Francisco — Vila do Porto', 4, 'sao-francisco', 20, 246,
    [b(-12941312), p(4272300791)]],
  ['forte-de-sao-bras-santa-maria', 'Forte de São Brás — Vila do Porto', 4, 'santa-maria-fort', 6.2, 0,
    [p(6254284114), l(944588599, 'wall'), b(195005185, 'chapel', 6.2), p(8841822560, 'memorial')]],
  ['farol-de-goncalo-velho', 'Farol de Gonçalo Velho — Santa Maria', 4, 'goncalo-velho', 14, 116, [b(195005094)]],
];

// Five node markers have a reviewed, nearly coincident building outline in v2.
// The remaining node markers keep their mapped point and a working footprint.
export const imperioFootprints = new Map([
  [2386883562, 1084487880], [2386910980, 922939705], [2386917146, 833230536],
  [6819973385, 853386102], [3679435884, 671153729],
]);

// Survey tags identify the main Vensys rows, repowered west row and Bica da Cana.
export const turbineRotor = new Map([
  ...[1798143877, 1798143879, 1798143883, 3500162199, 3500162201, 3500162219, 3500162230, 3500162243]
    .map(id => [id, [65, 35]]),
  ...[8915869259, 8915869260, 8915869261, 8915869262].map(id => [id, [82, 68]]),
  [6266391064, [80, 45]],
]);
