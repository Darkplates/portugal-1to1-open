// Height targets are metres, including local relief for multi-part models.
// Bearings face the front (+Z) clockwise from grid north. A component can
// override the fitted size or base where the extract only has a point or axis.
const b = (id, role, h, facing, options) => ['b', id, role, h, facing, options];
const a = (id, role, h, facing, options) => ['a', id, role, h, facing, options];
const l = (id, role, h, facing, options) => ['l', id, role, h, facing, options];
const p = (id, role, h, facing, options) => ['p', id, role, h, facing, options];

export const WAVE4_CATALOGUE = [
  ['mosteiro-de-alcobaca', 'Mosteiro de Alcobaça', [39.5485, -8.979], 35, 'set', 'limestone', [
    b(1120306742, 'alcobaca-church', 34, 262), b(-15257346, 'alcobaca-front', 16, 261),
    b(1120306743, 'alcobaca-front', 16, 261), b(1120540577, 'cloister', 11, 261),
    b(1120421641, 'cloister', 9, 261), b(1120306744, 'abbey-wing', 15, 261),
    b(1120540578, 'abbey-wing', 16, 261), b(1120540579, 'kitchen', 16, 261),
    p(10247574129, 'chimney', 23, 261), b(1120308229, 'abbey-wing', 12, 261),
    b(1120306746, 'abbey-wing', 14, 261), b(1120306747, 'abbey-wing', 13, 261),
    b(1120306745, 'cloister', 16, 261), b(1120306748, 'abbey-wing', 13, 261),
  ], ['Real Abadia de Santa Maria de Alcobaça']],
  ['igreja-sao-joao-baptista-tomar', 'Igreja de São João Baptista (Tomar)', [39.6037, -8.4145], 34, 'set', 'limestone', [
    b(-18593779, 'tomar-church', 20, 260), b(1353709657, 'tomar-belfry', 34, 260),
  ]],
  ['praca-da-republica-tomar', 'Praça da República (Tomar)', [39.6036, -8.4151], 13, 'set', 'limestone', [
    a(1353712023, 'tomar-square', 0, 85), b(130669186, 'tomar-hall', 12, 80),
    p(2955905420, 'gualdim-pais', 5.4, 80),
  ]],
  ['roda-do-mouchao', 'Roda do Mouchão', [39.60532, -8.41326], 7, 'set', 'timber', [
    p(1839682345, 'water-wheel', 7, 180),
  ], ['Roda Hidráulica do Mouchão']],
  ['castelo-de-ourem', 'Castelo de Ourém', [39.64148, -8.59222], 13, 'set', 'sandstone', [
    b(-9348685, 'reference', 0), b(-9348679, 'masonry', 7), b(-9348680, 'masonry', 7),
    b(-9348681, 'masonry', 7), b(-9348682, 'keep', 12), b(-9348683, 'keep', 12), b(-9348684, 'keep', 12),
  ]],
  ['paco-dos-condes-de-ourem', 'Paço dos Condes de Ourém', [39.64091, -8.59182], 26, 'set', 'brick', [
    b(-9319350, 'ourem-palace', 19, 150), b(-9349555, 'reference', 0), b(-9349624, 'masonry', 5),
    b(-9349495, 'masonry', 6), b(670258328, 'ourem-tower', 18, 150), b(670258329, 'ourem-tower', 15, 150),
  ]],
  ['igreja-da-graca-santarem', 'Igreja da Graça (Santarém)', [39.23477, -8.68018], 24, 'building', 'limestone', [
    b(1340880719, 'graca', 24, 308),
  ]],
  ['portas-do-sol-santarem', 'Muralhas das Portas do Sol', [39.2338, -8.6762], 29, 'set', 'sandstone', [
    a(546547025, 'reference', 0), l(140838607, 'medieval-wall', 6), l(1445646368, 'medieval-wall', 4.5),
    p(4252969592, 'lookout', 1.15, 140),
  ]],
  ['castelo-de-torres-vedras', 'Castelo de Torres Vedras', [39.0946, -9.26138], 20, 'set', 'sandstone', [
    l(150090314, 'medieval-wall', 6), b(150090294, 'santa-maria-castelo', 11, 192),
    b(1504167655, 'simple-belfry', 12, 192),
  ]],
  ['fortaleza-de-peniche', 'Fortaleza de Peniche', [39.3529, -9.3812], 26, 'set', 'sandstone', [
    b(411115922, 'peniche-block', 12, 310), b(411115914, 'reference', 0), b(138744954, 'peniche-block', 7, 325),
    l(411115826, 'bastion', 5.5), l(411115811, 'bastion', 5.5), l(411115954, 'bastion', 5),
    l(411115852, 'bastion', 4), l(411115959, 'bastion', 4), l(411115864, 'round-bastion', 5.5),
    l(411115824, 'masonry-path', 3), l(411115891, 'masonry-path', 2.5), a(411115833, 'ravelin', 4),
    a(411115810, 'ravelin', 3), a(411115855, 'ravelin', 3.2), a(411115874, 'ravelin', 3.2),
    b(1308671532, 'peniche-gate', 7, 313),
  ]],
  ['forte-sao-joao-baptista-berlenga', 'Forte de São João Baptista (Berlenga)', [39.41175, -9.51074], 45, 'set', 'pink-granite', [
    b(-6137288, 'berlenga-fort', 8, 320, { base: 2 }), b(410266730, 'fort-lodging', 7, 320, { base: 3 }),
    l(410271051, 'berlenga-arch', 3), l(441715931, 'island-steps', 3),
    l(441488438, 'berlenga-causeway', 2.1), l(441488432, 'island-steps', 2.1),
    l(441488436, 'berlenga-arch', 3), l(441488434, 'berlenga-causeway', 2.1),
    l(441488439, 'berlenga-arch', 3), l(441488433, 'berlenga-causeway', 2.1),
    l(441488559, 'berlenga-arch', 3), l(1198637256, 'island-steps', 0), l(441500447, 'island-steps', 0),
  ], ['Forte da Berlenga'], 'sea'],
  ['ermida-da-memoria-nazare', 'Ermida da Memória (Nazaré)', [39.60462, -9.07614], 6.4, 'building', 'white', [
    b(151964427, 'ermida', 6.4, 28),
  ]],
  ['miradouro-do-sitio-da-nazare', 'Miradouro do Sítio da Nazaré', [39.6045, -9.07625], 12, 'set', 'sandstone', [
    p(4130550675, 'lookout', 1.15, 160), l(414309033, 'sitio-parapet', 1.1),
    l(412992464, 'sitio-parapet', 1.1), l(412992465, 'sitio-parapet', 1.1),
  ], ['Sítio da Nazaré']],
  ['hospital-termal-caldas', 'Hospital Termal Rainha Dona Leonor', [39.40326, -9.13232], 20, 'set', 'white', [
    b(740935969, 'thermal-hospital', 18, 235), b(420276082, 'populo', 20, 230),
  ], ['Hospital Termal das Caldas da Rainha']],
  ['praca-da-fruta', 'Praça da Fruta', [39.40392, -9.13358], 6, 'set', 'market', [
    a(1083541820, 'fruit-market', 2.65, 140),
  ], ['Praça da República (Caldas da Rainha)']],
  ['se-nova-de-coimbra', 'Sé Nova de Coimbra', [40.2098, -8.42457], 35, 'building', 'limestone', [
    b(-18051083, 'se-nova', 34, 193),
  ]],
  ['arco-de-almedina', 'Arco e Torre de Almedina', [40.20885, -8.42874], 17, 'set', 'sandstone', [
    b(246397825, 'almedina', 14, 304), b(1351037116, 'reference', 0), b(1351037119, 'reference', 0),
    b(779645889, 'almedina-annex', 8, 304), b(1165517467, 'barbaca', 5.8, 270),
  ], ['Torre de Almedina', 'Arco de Almedina']],
  ['jardim-botanico-de-coimbra', 'Estufa e portão do Jardim Botânico de Coimbra', [40.20636, -8.42148], 16, 'set', 'greenhouse', [
    b(174514366, 'greenhouse', 10, 168), p(2891315448, 'garden-gate', 5.2, 102),
  ], ['Estufa Grande', 'Jardim Botânico da Universidade de Coimbra']],
  ['estadio-cidade-de-coimbra', 'Estádio Cidade de Coimbra', [40.2032, -8.40765], 30, 'set', 'stadium', [
    b(-2334826, 'stadium', 30, 180), a(58257175, 'reference', 0), a(-16066239, 'athletics', 0),
    b(1467642875, 'stadium-annex', 12), b(1467642876, 'stadium-annex', 9),
  ]],
  ['mosteiro-de-celas', 'Mosteiro de Celas', [40.21539, -8.4121], 16, 'set', 'white', [
    b(-2690807, 'celas', 12.5, 245), b(1189773760, 'celas-church', 16, 245),
    b(1189773737, 'cloister-gazebo', 7.5, 245),
  ], ['Mosteiro de Santa Maria de Celas']],
  ['capela-da-vista-alegre', 'Capela da Vista Alegre', [40.5890, -8.68416], 21, 'set', 'white', [
    b(179049712, 'vista-chapel', 18, 75), b(1351729750, 'vista-tower', 21, 75), b(1351729749, 'vista-tower', 21, 75),
  ], ['Capela de Nossa Senhora da Penha de França']],
  ['fabrica-da-vista-alegre', 'Fábrica e Museu Vista Alegre', [40.58975, -8.68345], 30, 'set', 'white', [
    b(788668431, 'vista-museum', 13, 170), b(788668448, 'vista-factory', 10, 170),
    b(270569184, 'vista-theatre', 11, 270), b(788668436, 'vista-factory-shop', 8, 170),
  ]],
  ['cais-dos-moliceiros-aveiro', 'Cais dos moliceiros de Aveiro', [40.64143, -8.65375], 4.5, 'set', 'market', [
    a(238371020, 'moliceiro-pier', 2.1, 180), a(1274657983, 'moliceiro-pier', 1.1, 180),
    a(168732718, 'moliceiro-pier', 1.35, 180),
  ], ['Cais de Embarque de Moliceiros'], 'sea'],
  ['pontes-do-forum-aveiro', 'Pontes do Fórum Aveiro', [40.64135, -8.65145], 8.7, 'bridge', 'bridge', [
    l(541858221, 'forum-bridge', 1.05), l(541858224, 'forum-bridge', 1.05),
    l(41398069, 'forum-bridge', 1.05), l(131114448, 'ribbon-bridge', 1.1),
  ], ['Ponte Laços de Amizade']],
  ['fortaleza-de-almeida', 'Fortaleza de Almeida', [40.7258, -6.906], 33, 'set', 'granite', [
    b(414028326, 'almeida-gate', 7, 255), b(414028325, 'almeida-gate', 6.5, 225),
    b(414028323, 'almeida-gate', 7, 135), b(491943195, 'almeida-gate', 5, 25),
    ...[491966855, 491966856, 491966857, 491966858, 491966859, 491966860,
      491966861, 491966862, 491966863, 491966864, 491969060, 1154318797, 1154318798,
      98870552, 1154327696, 98870506, 98870560, 491970379, 98870567, 491970378, 491943200]
      .map(id => l(id, 'almeida-bastion', 5.5)),
  ], ['Praça-Forte de Almeida']],
  ['castelo-rodrigo', 'Aldeia Histórica de Castelo Rodrigo', [40.87716, -6.9643], 28, 'set', 'granite', [
    b(1355092555, 'castelejo-ruin', 9), b(382241298, 'rodrigo-church', 10, 88),
    b(1355092567, 'simple-belfry', 10, 88), b(1355092538, 'round-keep', 7), b(1355092539, 'round-keep', 7),
    p(3995964088, 'pillory', 4.2, 90),
    ...[1355092554, 1355092547, 1355093052, 1355092551, 1355092552, 1355093051].map(id => l(id, 'medieval-wall', 4)),
  ]],
  ['castelo-de-marialva', 'Cidadela de Marialva', [40.91352, -7.23198], 33, 'set', 'granite', [
    l(1434695506, 'medieval-wall', 5.5), l(642578088, 'masonry-path', 5),
    b(642578085, 'keep', 13), b(906523084, 'pinhel-clock', 8), b(906523082, 'keep', 7), b(906523083, 'keep', 7),
    b(642578080, 'municipal-ruin', 7), b(432732767, 'marialva-church', 12, 260), b(642578087, 'roman-chapel', 7, 253),
  ], ['Castelo de Marialva']],
  ['muralhas-e-portas-de-trancoso', 'Muralhas e portas de Trancoso', [40.7787, -7.3486], 26, 'set', 'granite', [
    l(215345544, 'medieval-wall', 5.5), l(338220231, 'medieval-wall', 6),
    l(645325953, 'medieval-wall', 5), l(645325946, 'medieval-wall', 5), l(338218531, 'medieval-wall', 6),
    b(644447427, 'trancoso-keep', 13), b(987634520, 'keep', 8), b(987634522, 'keep', 8),
    b(987634523, 'keep', 8), b(987634521, 'keep', 8), b(987634524, 'keep', 8), b(987634525, 'keep', 8),
    b(1098263760, 'gate-tower', 9), b(1098263759, 'gate-tower', 9),
    p(1119844386, 'trancoso-gate', 8.5, 212, { size: [10, 4] }),
    p(1119844376, 'trancoso-gate', 6, 288, { size: [5.4, 2.7] }),
    p(6058435597, 'trancoso-gate', 5.5, 0, { size: [5, 2.5] }),
    p(2247631539, 'trancoso-gate', 5, 99, { size: [4.6, 2.4] }),
  ], ["Portas d’El Rei", 'Castelo de Trancoso']],
  ['porta-romana-de-idanha-a-velha', 'Porta romana de Idanha-a-Velha', [39.99699, -7.14443], 7.7, 'set', 'granite', [
    p(2291576280, 'roman-gate', 7.3, 5),
  ], ['Porta Norte de Idanha-a-Velha']],
  ['catedral-de-idanha-a-velha', 'Catedral de Idanha-a-Velha', [39.99630, -7.14458], 9.5, 'building', 'granite', [
    b(219921497, 'idanha-cathedral', 9.5, 240),
  ], ['Sé de Idanha-a-Velha']],
  ['santa-maria-maior-covilha', 'Igreja de Santa Maria Maior (Covilhã)', [40.28034, -7.50574], 22, 'building', 'azulejo', [
    b(358205103, 'covilha-tile-church', 22, 111),
  ]],
  ['igreja-matriz-de-seia', 'Igreja Matriz de Seia', [40.42038, -7.70310], 21, 'building', 'white', [
    b(384084806, 'seia', 21, 236),
  ], ['Igreja de Nossa Senhora da Assunção (Seia)']],
  ['chales-das-penhas-douradas', 'Chalés das Penhas Douradas', [40.406, -7.5655], 78, 'set', 'chalet', [
    b(496780722, 'chalet-veranda', 8.5, 154), b(496780724, 'chalet', 9, 170), b(496780725, 'chalet', 6.5, 155),
    b(496780707, 'chalet', 8.2, 110), b(496780708, 'chalet-veranda', 10, 132),
    b(496780717, 'chalet-veranda', 9.5, 155), b(496780703, 'chalet', 8, 130),
    a(263437514, 'fraga', 4.4, 181),
  ], ['Vila Alzira', 'Casa da Fraga']],
  ['castelo-de-porto-de-mos', 'Castelo de Porto de Mós', [39.60347, -8.81869], 23, 'set', 'green-castle', [
    b(-18527729, 'porto-mos', 12, 171), b(1349810967, 'green-spire', 23, 171), b(1349810965, 'green-spire', 23, 171),
    b(1349810966, 'keep', 13, 171), b(1349810968, 'keep', 13, 171),
  ]],
  ['castelo-de-abrantes', 'Castelo de Abrantes', [39.4644, -8.19485], 36, 'set', 'sandstone', [
    l(127654558, 'medieval-wall', 5.5), l(742627797, 'bastion', 3.5),
    b(110703532, 'abrantes-keep', 19), b(110886970, 'santa-maria-castelo', 16, 255),
  ]],
  ['santuario-da-nazare', 'Santuário de Nossa Senhora da Nazaré', [39.60545, -9.07692], 29, 'building', 'white', [
    b(411306655, 'nazare-sanctuary', 29, 100),
  ]],
  ['farol-da-berlenga', 'Farol da Berlenga', [39.4153, -9.50925], 29, 'set', 'lighthouse', [
    p(451977164, 'berlenga-light', 29, 105), b(410267733, 'light-quarters', 6.8, 105),
    b(410267737, 'light-quarters', 4.2, 105),
  ], ['Farol Duque de Bragança']],
  ['mosteiro-de-lorvao', 'Mosteiro de Lorvão', [40.25944, -8.31808], 34, 'set', 'white', [
    b(-13194201, 'lorvao', 34, 165),
  ], ['Mosteiro de Santa Maria de Lorvão']],
  ['castelo-do-sabugal', 'Castelo do Sabugal', [40.35141, -7.09428], 36, 'set', 'granite', [
    b(-10395591, 'sabugal', 9), b(816451096, 'five-corner-keep', 28, 245),
    b(816451094, 'keep', 12), b(816451090, 'keep', 12), b(816451095, 'keep', 12),
    b(816451093, 'keep', 12),
  ], ['Castelo das Cinco Quinas']],
  ['castelo-de-castelo-novo', 'Castelo de Castelo Novo', [40.07796, -7.49627], 13, 'set', 'granite', [
    a(219475402, 'novo-curtain', 4.5), b(219475400, 'novo-keep', 10), b(219475401, 'pinhel-clock', 12),
  ]],
];
