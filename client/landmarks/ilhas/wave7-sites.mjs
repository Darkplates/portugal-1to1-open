// Ranked by recognisability within the new island selection.
const row = (id, name, zone, seed, heading, heightM, parts, settings = {}) =>
  ({ id, name, zone, seed, heading, heightM, parts, ...settings });

export const sites = [
  row('carros-de-cesto-do-monte', 'Carros de Cesto do Monte', 1, [32.67543, -16.90260], 260, 0.756, {
    main: 'p4811367697', ticket: 'p8602246913', descent: 'l488851705',
  }),
  row('levada-das-25-fontes', 'Levada das 25 Fontes — Lagoa', 1, [32.76564, -17.12513], 228, 24, {
    main: 'p333732579', path: 'l132042177',
  }),
  row('miradouro-do-guindaste', 'Miradouro do Guindaste', 1, [32.79425, -16.84936], 163, 3.0, {
    main: 'p11339482091', deckWest: 'l1222604387', deckEast: 'l1222604388',
  }, { replaceLines: true }),
  row('miradouro-dos-balcoes', 'Miradouro dos Balcões', 1, [32.74159, -16.89032], 148, 1.2, {
    main: 'p1072900591', approach: 'l23056874',
  }),
  row('caldeira-velha', 'Caldeira Velha', 4, [37.78158, -25.49957], 310, 9, {
    main: 'a1186992129', waterfall: 'p763214070', lowerPool: 'a204640845',
  }),
  row('ilheus-dos-mosteiros', 'Ilhéus dos Mosteiros', 4, [37.88920, -25.83093], 68, 34, {
    main: 'l238997836', west: 'l128037211', south: 'l238997865', east: 'l238997858',
  }, { sea: true }),
  row('ponta-da-ferraria', 'Ponta da Ferraria — Piscina Natural', 4, [37.85828, -25.85233], 54, 3.0, {
    main: 'a-14508484', spa: 'p4672157126',
  }, { sea: true }),
  row('caldeira-do-faial', 'Caldeira do Faial — Miradouro e Túnel', 3, [38.58069, -28.70656], 145, 2.9, {
    main: 'p1123717809', tunnel: 'l96982083', rim: 'l277805740',
  }, { terrainPatch: [120, 10] }),
  row('ponte-dos-oito-arcos', 'Ponte dos Oito Arcos', 4, [37.82335, -25.52177], 342, 9.75, {
    main: 'l51301544',
  }, { bridge: true, replaceLines: true }),
  row('igreja-de-sao-miguel-arcanjo', 'Igreja de São Miguel Arcanjo — Vila Franca do Campo', 4,
    [37.71593, -25.43627], 236, 21, { main: 'b172088962' }),
  row('farol-da-ribeirinha', 'Farol da Ribeirinha — Ruínas', 3, [38.59564, -28.60281], 224, 5, {
    main: 'b682314593', tower: 'p512579283',
  }),
  row('farol-do-ilheu-de-cima', 'Farol do Ilhéu de Cima', 1, [33.05468, -16.27915], 239, 15, {
    main: 'b1244587284', northWing: 'b194852065', southWing: 'b1244587281',
    eastWing: 'b1244587282', marker: 'p1356617456',
  }),
];
