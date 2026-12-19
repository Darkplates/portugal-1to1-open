// Waypoints are [longitude, latitude] references for routing on the local OSM extract.
// Departure intervals are representative game timings, in minutes.
const tram = { track: 'tram', model: 'tram', speed: 5.8, dwell: 20, hours: [5.67, 24.33] };
const funicular = { track: 'funicular', model: 'funicular', speed: 1.65, dwell: 0, hours: [7, 23] };
const cp = { track: 'rail', speed: 26, dwell: 30, hours: [5.5, 24] };
const metro = { speed: 13, dwell: 24, hours: [6, 25] };
const martim = [-9.13604, 38.71519], portas = [-9.13052, 38.71235], se = [-9.13396, 38.7101];
const conceicao = [-9.1377, 38.70978], camoes = [-9.1438, 38.71056];
const sodre = [-9.14517, 38.70631], comercio = [-9.13731, 38.70821], praca = [-9.13806, 38.71327];
const praza = [-9.16951, 38.71425], estrela = [-9.16004, 38.71365];
const calvario = [-9.1775, 38.70475], damasio = [-9.15344, 38.70785];
const campanha = [-8.58595, 41.14983], aveiro = [-8.64012, 40.64321], oriente = [-9.0993, 38.76765];
const odivelas = [-9.1732, 38.79333];
const rabelo = { model: 'rabelo', speed: 3.2, dwell: 0, hours: [9, 20], every: 30, water: true };
const ferry = { model: 'ferry', speed: 6, dwell: 45, hours: [5, 26], water: true };
const portoTram = { track: 'tram', model: 'portoTram', speed: 5.2, dwell: 24, hours: [9, 19.6],
  railsOnly: true, switchTracks: [405523514] };
const passeioAlegre = [-8.66771, 41.14772], fluvial = [-8.65375, 41.14850];
const massarelos = [-8.63300, 41.14716], carmo = [-8.61624, 41.14668];

export const routeSpecs = [
  { ...tram, id: '28E', every: 9, path: [martim, [-9.13536,38.72206], [-9.13127,38.72265],
    [-9.12986,38.71726], [-9.12974,38.71306], portas, se, conceicao, [-9.14045,38.70802],
    camoes, [-9.14951,38.71099], [-9.15263,38.71089], estrela, praza] },
  { ...tram, id: '12E', every: 20, loop: true, path: [martim, [-9.13515,38.71674], [-9.13302,38.71609],
    [-9.13207,38.71549], portas, se, [-9.13595,38.70992], praca, martim] },
  { ...tram, id: '15E', model: 'articulated', speed: 9, every: 10, path: [comercio, sodre,
    [-9.16257,38.70359], calvario, [-9.18697,38.69839], [-9.20399,38.69760], [-9.23199,38.69923]] },
  { ...tram, id: '18E', every: 30, path: [sodre, [-9.16257,38.70359], calvario,
    [-9.18226,38.70606], [-9.19084,38.70371], [-9.19647,38.70492], [-9.20314,38.70971]] },
  { ...tram, id: '24E', every: 15, path: [camoes, [-9.14344,38.71358], [-9.14741,38.71590],
    [-9.15522,38.72030], [-9.15654,38.72156], [-9.15978,38.72412], [-9.16154,38.72726]] },
  { ...tram, id: '25E', every: 16, path: [comercio, damasio, [-9.15786,38.70668],
    [-9.16233,38.70954], [-9.16201,38.71034], praza] },
  { ...funicular, id: 'Gloria', name: 'Elevador da Glória', every: 12, path: [[-9.14270,38.71615],[-9.14396,38.71416]] },
  { ...funicular, id: 'Bica', name: 'Elevador da Bica', every: 15, path: [[-9.14668,38.70880],[-9.14580,38.71076]] },
  { ...funicular, id: 'Lavra', name: 'Elevador do Lavra', every: 15, path: [[-9.14182,38.71784],[-9.14017,38.71864]] },
  { ...cp, id: 'Alfa-Norte', model: 'alfa', speed: 44, every: 120, dwell: 50,
    path: [[-9.12247,38.71342], oriente, [-8.47375,39.46165], [-8.44138,40.22578], aveiro, campanha] },
  { ...cp, id: 'Alfa-Sul', model: 'alfa', speed: 43, every: 250, dwell: 50,
    path: [oriente, [-9.1499,38.74638], [-9.16387,38.67351], [-8.91348,38.6306],
      [-8.55453,38.18179], [-8.25691,37.16787], [-7.93976,37.01834]] },
  { ...cp, id: 'CP-Cascais', model: 'emuLisbon', speed: 17, every: 18,
    path: [[-9.14581,38.70607], [-9.23532,38.69778], [-9.30966,38.69239], [-9.41783,38.7008]] },
  { ...cp, id: 'CP-Sintra', model: 'emuLisbon', speed: 18, every: 18,
    path: [[-9.14071,38.71597], [-9.18476,38.73836], [-9.29865,38.75610], [-9.38613,38.79915]] },
  { ...cp, id: 'CP-Azambuja', model: 'emuLisbon', speed: 21, every: 30,
    path: [[-9.12247,38.71342], oriente, [-9.03586,38.89095], [-8.86239,39.06666]] },
  { ...cp, id: 'CP-Porto-Aveiro', model: 'emuPorto', every: 32, speed: 22,
    path: [[-8.61042,41.14561], campanha, [-8.61914,41.13326], [-8.64468,41.00706], aveiro] },
  { ...cp, id: 'CP-Porto-Braga', model: 'emuPorto', every: 35, speed: 22,
    path: [[-8.61042,41.14561], campanha, [-8.552,41.2134], [-8.54502,41.4569], [-8.43594,41.54912]] },
  { ...cp, id: 'CP-Douro', model: 'diesel', speed: 15, every: 120,
    path: [campanha, [-8.552,41.2134], [-8.13680,41.18097], [-7.7825,41.15787], [-7.54177,41.19082], [-7.12436,41.13035]] },
  { ...cp, id: 'CP-Oeste', model: 'diesel', speed: 17, every: 120,
    path: [[-9.17191,38.73283], [-9.29547,38.87056], [-9.14569,39.40796], [-8.80178,39.94816], [-8.81550,40.01626]] },
  { ...cp, id: 'CP-Algarve-Oeste', model: 'diesel', speed: 17, every: 110,
    path: [[-7.93976,37.01834], [-8.25691,37.16787], [-8.53215,37.13934], [-8.67191,37.10748]] },
  { ...cp, id: 'CP-Algarve-Este', model: 'diesel', speed: 17, every: 100,
    path: [[-7.93976,37.01834], [-7.65396,37.12027], [-7.42428,37.20038]] },
  { ...cp, id: 'CP-Vouga', track: 'narrow_gauge', model: 'diesel', speed: 12, every: 110,
    path: [aveiro, [-8.44827,40.57752], [-8.45272,40.67216]] },
  { ...metro, id: 'Porto-D', track: 'light_rail', model: 'metroPorto', every: 9,
    path: [[-8.60227,41.18323], [-8.61020,41.14950], [-8.60951,41.14019], [-8.60614,41.12182], [-8.5864,41.1018]] },
  { ...metro, id: 'Porto-A', track: 'light_rail', model: 'metroPorto', every: 14,
    path: [[-8.58466,41.16103], [-8.60996,41.15266], [-8.63001,41.16111], [-8.65074,41.18406], [-8.69243,41.18716]] },
  { ...metro, id: 'Lisbon-Amarela', track: 'subway', model: 'metroLisbon', name: 'Linha Amarela', every: 8,
    path: [[-9.16077,38.75962], [-9.15484,38.76270], [-9.17203,38.7894], odivelas] },
  { ...metro, id: 'Lisbon-Verde', track: 'subway', model: 'metroLisbon', name: 'Linha Verde', every: 8,
    path: [[-9.16390,38.75948], [-9.15449,38.76144], [-9.15325,38.76184]] },
  { ...ferry, id: 'Cacilhas', every: 16, path: [[-9.1455,38.7043], [-9.1465,38.6986], [-9.14751,38.6916], [-9.14734,38.6884]] },
  { ...ferry, id: 'Trafaria', every: 45, portCalls: [2], speed: 5.3, path: [[-9.1984,38.69449],
    [-9.2018,38.6870], [-9.20693,38.67815], [-9.2133,38.6835], [-9.22933,38.6781], [-9.23088,38.67487]] },
  { ...ferry, id: 'Barreiro', every: 23, model: 'catamaran', speed: 10,
    path: [[-9.13325,38.70613], [-9.1205,38.6938], [-9.1032,38.6752], [-9.094,38.6583], [-9.094,38.6555],
      [-9.0907,38.65555], [-9.084,38.6541], [-9.0814,38.65145], [-9.079,38.65145]] },
  { ...ferry, id: 'Seixal', every: 35, model: 'catamaran', speed: 9,
    path: [[-9.1445,38.70461], [-9.1279,38.68841], [-9.11949,38.6692], [-9.1072,38.65688], [-9.09555,38.64789]] },
  { ...rabelo, id: 'Douro-Rabelo', path: [[-8.6170,41.1395], [-8.6147,41.1397],
    [-8.61085,41.13948], [-8.6092,41.13995], [-8.6059,41.1404], [-8.6026,41.14085], [-8.59985,41.1413]] },
  { ...rabelo, id: 'Aveiro-Moliceiro', model: 'moliceiro', speed: 1.65, every: 12, waterWays: [1274657995, 1274657996],
    path: [[-8.65269,40.64129], [-8.66344,40.64629]] },
  { ...portoTram, id: 'Porto-Tram-1', every: 20,
    path: [[-8.61617, 41.14057], [-8.62202, 41.14389], massarelos, fluvial, passeioAlegre] },
  { ...portoTram, id: 'Porto-Tram-18', every: 30, hours: [9.75, 18.9],
    path: [passeioAlegre, fluvial, massarelos, [-8.62866, 41.14560], [-8.62071, 41.14601], carmo] },
  { ...portoTram, id: 'Porto-Tram-22', every: 30, hours: [9.25, 19.75], loop: true,
    path: [carmo, [-8.61504, 41.14557], [-8.60734, 41.14542], [-8.60686, 41.14691],
      [-8.61072, 41.14782], [-8.61467, 41.14766], carmo] },
];
