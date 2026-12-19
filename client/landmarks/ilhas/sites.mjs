// OSM paths tagged surface=rock above the Pico summit approaches.
export const piquinhoRockPaths = [365823725, 428815373, 1237810722, 1237810723, 1300616507, 1300616508];

// Survey selections. Each reference is [feature type, OSM id, model role, optional front bearing].
// The first reference anchors the root. Tags and footprints are read from W01's extract.
export const sites = [
  ['se-do-funchal', 'Sé do Funchal', 1, 250, 52.6, 'cathedral-funchal', [
    ['b', 110317488, 'main'], ['b', 1469170494, 'nave'], ['b', 1469170495, 'aisle'], ['b', 1469170496, 'aisle'],
    ['b', 1469170491, 'annex'], ['b', 1469170492, 'annex'], ['b', 1469170493, 'annex'], ['b', 1469170497, 'tower'],
  ]],
  ['mercado-dos-lavradores', 'Mercado dos Lavradores', 1, 300, 14, 'market', [['b', -1756819, 'main']]],
  ['igreja-do-monte', 'Igreja do Monte', 1, 190, 22, 'church-monte', [
    ['b', 110395735, 'main'], ['l', 117220999, 'stairs'],
  ]],
  ['teleferico-funchal-monte', 'Teleférico Funchal–Monte', 1, null, 560, 'cable-car', [
    ['b', 110361614, 'lower', 4], ['b', 110391764, 'upper', 184],
  ]],
  ['cabo-girao', 'Cabo Girão', 1, 180, 3.2, 'skywalk', [
    ['a', 985980180, 'main'], ['l', 1124623695, 'approach'],
  ]],
  ['casas-de-santana', 'Casas Típicas de Santana', 1, null, 4.5, 'thatch', [
    ['b', 340569720, 'house', 105], ['b', 340569723, 'house', 110], ['b', 536656764, 'house', 110],
    ['b', 696537482, 'house', 180], ['b', 536506386, 'house', 260],
  ]],
  ['pico-do-arieiro', 'Pico do Arieiro', 1, null, 16, 'radar', [
    ['b', 1081413374, 'main'], ['p', 299984803, 'viewpoint'], ['a', 490921273, 'deck'],
  ]],
  ['piscinas-do-porto-moniz', 'Piscinas Naturais do Porto Moniz', 1, null, 4.2, 'lava-pools', [
    ['a', -15951991, 'pools'], ['a', 782105583, 'perimeter'],
  ]],
  ['fortaleza-de-sao-tiago', 'Fortaleza de São Tiago', 1, null, 15, 'fort-tiago', [
    ['b', 1571749618, 'outline'], ['a', 1571749601, 'battery'], ['a', 1571749602, 'battery'],
    ['a', 1571749606, 'battery'], ['a', 1571749607, 'battery'], ['a', 1571749610, 'battery'],
    ['a', 1571749612, 'battery'], ['a', 1571749614, 'battery'], ['a', 1571749616, 'battery'], ['a', 1571749617, 'battery'],
    ['b', 1571749603, 'turret'], ['b', 1571749604, 'turret'], ['b', 1571749605, 'turret'],
    ['b', 1571749608, 'turret'], ['b', 1571749609, 'turret'], ['b', 1571749611, 'quarters'],
    ['b', 1571749615, 'gate'], ['b', 1571749619, 'quarters'], ['b', 1571749625, 'quarters'],
  ]],
  ['palacio-de-sao-lourenco', 'Palácio de São Lourenço', 1, 180, 17, 'palace-lourenco', [
    ['b', 490985447, 'main'], ['b', 541374455, 'cistern'], ['b', 1571895529, 'bastion'],
    ['b', 1571895531, 'bastion'], ['b', 1571895530, 'turret'],
  ]],
  ['ponta-de-sao-lourenco', 'Ponta de São Lourenço — Casa do Sardinha', 1, 338, 5.2, 'sardinha', [
    ['b', 169877344, 'main'], ['p', 1767751527, 'viewpoint'], ['a', 641874357, 'quay'],
  ]],
  ['cristo-rei-do-garajau', 'Cristo Rei do Garajau', 1, 210, 8, 'cristo', [
    ['p', 286734237, 'main'], ['a', 387037683, 'platform'],
  ]],
  ['farol-da-ponta-do-pargo', 'Farol da Ponta do Pargo', 1, 280, 14, 'pargo', [
    ['b', 127727836, 'main'], ['p', 1413091427, 'tower'],
  ]],
  ['teatro-baltazar-dias', 'Teatro Municipal Baltazar Dias', 1, 150, 16, 'theatre', [['b', 117194832, 'main']]],
  ['monte-palace', 'Monte Palace', 1, 160, 18, 'palace-monte', [['b', 133733714, 'main']]],
  ['aquario-da-madeira', 'Aquário da Madeira', 1, 240, 8, 'aquarium', [['b', 780942118, 'main']]],
  ['igreja-matriz-de-machico', 'Igreja Matriz de Machico', 1, 165, 25, 'church-machico', [['b', 130458881, 'main']]],
  ['portas-da-cidade', 'Portas da Cidade', 4, 150, 10, 'city-gates', [['b', 204772461, 'main']]],
  ['igreja-matriz-de-sao-sebastiao', 'Igreja Matriz de São Sebastião', 4, 200, 30, 'church-sebastiao', [['b', 784011667, 'main']]],
  ['vista-do-rei', 'Miradouro da Vista do Rei', 4, 20, 1.45, 'vista', [
    ['p', 292977203, 'main'], ['a', 1090982872, 'platform'],
  ]],
  ['caldeiras-das-furnas', 'Caldeiras das Furnas', 4, null, 3.3, 'fumaroles', [
    ['a', 306824186, 'main'], ['p', 5260507550, 'large'], ['p', 5258581045, 'vent'], ['p', 5258581050, 'vent'],
    ['p', 293147172, 'dry'], ['p', 5651310928, 'vent'], ['p', 5651310957, 'vent'], ['p', 5260507551, 'vent'],
  ]],
  ['tanque-terra-nostra', 'Tanque Termal do Parque Terra Nostra', 4, null, 1.8, 'thermal-pool', [
    ['a', -3434773, 'pool'], ['a', 256277807, 'island'],
  ]],
  ['miradouro-da-lagoa-do-fogo', 'Miradouro da Lagoa do Fogo', 4, 140, 1.4, 'lagoa-view', [
    ['p', 763260035, 'main'], ['a', 474620682, 'approach'],
  ]],
  ['gruta-do-carvao', 'Gruta do Carvão — Entrada do Paim', 4, 180, 5.0, 'cave', [
    ['b', 306374680, 'main'], ['p', 1827102562, 'entrance'],
  ]],
  ['se-de-angra', 'Sé de Angra do Heroísmo', 3, 5, 33, 'cathedral-angra', [['b', 680979122, 'main']]],
  ['fortaleza-do-monte-brasil', 'Fortaleza de São João Baptista do Monte Brasil', 3, null, 10, 'fort-monte-brasil', [
    ['p', 1828281403, 'main'], ['l', 169221629, 'rampart'],
  ]],
  ['camara-de-angra', 'Paços do Concelho de Angra do Heroísmo', 3, 185, 16, 'town-hall', [
    ['b', 171500769, 'main'], ['p', 8010240677, 'townhall'],
  ]],
  ['marina-da-horta', 'Marina da Horta', 3, null, 3.1, 'marina', [
    ['a', 605374997, 'marina'], ['l', 443285831, 'painted-wall'], ['l', 423392445, 'painted-wall'],
    ['l', 443285829, 'pontoon'], ['l', 443285833, 'pontoon'], ['l', 443285830, 'pontoon'],
  ]],
  ['piquinho', 'Piquinho — Montanha do Pico', 3, null, 0, 'summit', [
    ['p', 1070491938, 'peak'], ['p', 6255638249, 'marker'],
  ]],
  ['currais-da-criacao-velha', 'Currais da Criação Velha', 3, null, 1.25, 'vineyards', [
    ['b', 1525899733, 'nearby-mill'], ['a', 180637141, 'vineyard'], ['l', 35780007, 'track'],
  ]],
  ['farol-dos-capelinhos', 'Farol dos Capelinhos', 3, 85, 20, 'capelinhos-light', [['b', 508697744, 'main']]],
  ['vulcao-dos-capelinhos', 'Vulcão dos Capelinhos', 3, null, 0, 'volcano', [['p', 503415082, 'main']]],
  ['forte-de-sao-bras', 'Forte de São Brás', 4, 345, 10, 'fort-bras', [['b', -12757981, 'main']]],
  ['ermida-da-senhora-da-paz', 'Ermida de Nossa Senhora da Paz', 4, 185, 8, 'chapel-paz', [
    ['b', 631363533, 'main'], ['l', 170974513, 'stairs'],
  ]],
  ['fabrica-de-cha-gorreana', 'Fábrica de Chá Gorreana', 4, 290, 8.5, 'tea-factory', [
    ['b', 175015438, 'main'], ['p', 598955794, 'factory'],
  ]],
  ['moinho-do-frade', 'Moinho do Frade', 3, 225, 11, 'windmill', [['b', 1525899733, 'main']]],
  ['farol-do-albarnaz', 'Farol do Albarnaz', 2, 20, 15, 'albarnaz', [['b', 173692579, 'main']]],
];
