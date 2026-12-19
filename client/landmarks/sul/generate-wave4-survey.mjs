import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { openTerrainStore } from '../../../pipeline/dem/terrain-store.js';
import { project, tileOf } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { sampleTerrain } from '../../engine/collision.js';
import { centroid, featurePoints, measure, readNearby } from './survey.mjs';

// Each search seed is [latitude, longitude, named OSM features, search radius].
// The first feature provides the anchor and rotation. Other geometry is stored
// in that frame. A key ending in "Context" marks a building to leave in the bake.
const locations = {
  'castelo-de-evoramonte': [38.77185, -7.71582, {
    main: 'b645954710', townWall: 'l161749926', eastWall: 'l496741112', southWall: 'l496741117',
  }, 420],
  'castelo-de-arraiolos': [38.72564, -7.98800, {
    perimeter: 'l445233842', palace: 'l445233841', keep: 'b777307920', clock: 'b777307915',
    church: 'b445246735',
  }],
  'castelo-de-moura': [38.14332, -7.45158, {
    perimeter: 'l489778509', keep: 'b489778510', clock: 'b1303686031',
    saluquia: 'b1316922165', ruin0: 'b957053024', ruin1: 'b957053025',
    ruin2: 'b957053026', rampart: 'l289526754',
  }],
  'muralhas-e-aqueduto-de-serpa': [37.94410, -7.59950, {
    perimeter: 'b-20803577', beja: 'p4042428526', moura: 'p2934863016',
    palaceContext: 'b672531456', well: 'p13904113943',
  }, 400],
  'castelo-de-santiago-do-cacem': [38.01430, -8.69851, {
    perimeter: 'l1344477990', barbican: 'l808128159', northBarbican: 'l1344477984',
    tower0: 'b1344477979', tower1: 'b1344477980', tower2: 'b1344477981',
    tower3: 'b1344477982', tower4: 'b1344477983', tower5: 'b1344477985',
    tower6: 'b1344477986', tower7: 'b1344477988', tower8: 'b1344477989',
  }],
  'castelo-de-alcacer-do-sal': [38.37256, -8.51406, {
    convent: 'b-7230305', north: 'l142286528', west: 'l142286520', south: 'l142286531',
    east: 'l159141990', upper: 'l1564508267', keep0: 'b1564508269',
    keep1: 'b1564508268', clock: 'b506195759',
  }, 300],
  'fortaleza-de-juromenha': [38.73819, -7.23990, {
    bastions: 'l157290217', medieval: 'l158683994', outer: 'l157291249',
    hornwork: 'l157291553', redoubt: 'l157291551', loretoContext: 'b191814526',
  }, 350],
  'se-de-portalegre': [39.29115, -7.43386, { main: 'b-12538736' }],
  'ermida-de-sao-bras-evora': [38.56495, -7.90715, { main: 'b627027059' }],
  'praca-da-republica-elvas': [38.88052, -7.16364, {
    square: 'a1157887866', art: 'p6966663049', westStairs: 'p6966851033',
    eastStairs: 'p6966559640',
  }],
  'se-de-elvas': [38.88127, -7.16413, { main: 'b-10286403', square: 'a1157887866' }],
  'forte-de-sao-clemente': [37.72275, -8.78297, { main: 'b-10619288', outer: 'a185647131' }],
  'anta-grande-do-zambujeiro': [38.53924, -8.01442, { shelter: 'b488481886', chamber: 'p1587734446' }],
  'muralhas-de-lagos': [37.10000, -8.67300, {
    coast: 'l373791254', south: 'l71505012', inland: 'l92965738', northwest: 'l302921208',
    north: 'l92691910', gate: 'p851554517', palace: 'b92964080', axis: 'l1518713447',
  }, 850],
  'igreja-de-santo-antonio-lagos': [37.09959, -8.67133, {
    marker: 'p1362192983', blockContext: 'b92927262',
  }],
  'mercado-de-escravos-lagos': [37.10062, -8.67121, { main: 'b96585011' }],
  'zona-ribeirinha-de-portimao': [37.13814, -8.53366, {
    garden: 'a99359336', pier: 'a251074987', outerPier: 'a101015626',
    bust: 'p7091824596', fountain: 'p7089609795', basin: 'a218243494',
  }, 330],
  'igreja-matriz-de-portimao': [37.13953, -8.53597, { main: 'b99359322' }],
  'foia': [37.31560, -8.59644, {
    peak: 'p5584331346', marker: 'p3292069419', benchmark: 'p3920881421',
    tower0: 'p14184791618', tower1: 'p14184791616', tower2: 'p14184791615',
    tower3: 'p6317164283', tower4: 'p6317164282',
  }, 310],
  'falesia-do-peneco': [37.08665, -8.25470, {
    promenade: 'l71531120', beach: 'a-22096324', tunnel: 'l126405103',
    lift: 'b1358647321', lookout: 'l153269721',
  }, 550],
  'torre-do-relogio-albufeira': [37.08715, -8.25240, {
    tower: 'p12483961889', main: 'b1349503625', neighbourContext: 'b1349503626',
  }],
  'enseada-do-carvoeiro': [37.09647, -8.47095, {
    beach: 'a129212171', west0: 'b491825395', west1: 'b491825396',
    west2: 'b491825398', west3: 'b1332068836', west4: 'b1332068837',
    west5: 'b1332068838', west6: 'b1332068839', west7: 'b1332068842',
    east0: 'b296318718', east1: 'b296318719', east2: 'b1529212048',
    east3: 'b1529212049', east4: 'b1529212054', east5: 'b1529212055',
    east6: 'b1529212056', east7: 'b1529212057', east8: 'b1529212058',
  }, 260],
  'farol-de-alfanzina': [37.08675, -8.44258, {
    tower: 'p926620981', main: 'b156542521',
  }],
  'igreja-do-carmo-faro': [37.02020, -7.93473, { main: 'b295463814' }],
  'capela-dos-ossos-faro': [37.02038, -7.93480, { main: 'b1270587542' }],
  'porta-nova-faro': [37.01260, -7.93563, {
    gate: 'p446488261', street: 'l1584062534', returnWall: 'l1584062532',
  }],
  'farol-do-cabo-de-santa-maria': [36.97458, -7.86460, {
    tower: 'p1568209292', annex: 'b1117354273',
  }],
  'igreja-matriz-de-cacela-velha': [37.15703, -7.54600, {
    main: 'b132676390', tower: 'b1369706121',
  }],
  'forte-de-cacela-velha': [37.15713, -7.54554, {
    main: 'b132676392', north: 'l1369706117', south: 'l1369706118',
  }],
  'praca-marques-de-pombal-vrsa': [37.19459, -7.41556, {
    square: 'a800869146', church: 'b285873597', townHall: 'b263077464',
    west0: 'b282223541', west1: 'b282223539', south: 'b282320645',
  }],
  'fontes-de-alte': [37.23810, -8.17108, {
    small: 'p1219435441', large: 'p4120857395', smallWater: 'a1067917408', largeWater: 'a1280000994',
  }, 480],
  'largo-da-igreja-de-querenca': [37.19912, -7.98711, {
    main: 'b371937131', cross: 'p11794330448', parish: 'b371937262',
    touristOffice: 'b372005157',
  }],
  'castelo-de-noudar': [38.17790, -7.06280, {
    perimeter: 'l338652992', keep: 'b338652993', inner: 'l489783180', lower: 'l338653001',
    tower0: 'b812748156', tower1: 'b812748157', tower2: 'b812748158', tower3: 'b812748159',
    tower4: 'b812748160', tower5: 'b812748161', tower6: 'b812748162', tower7: 'b812748163',
    tower8: 'b812748164', tower9: 'b812748165', tower10: 'b812748166', tower11: 'b812748167',
  }],
  'castelo-de-viana-do-alentejo': [38.33217, -8.00168, {
    perimeter: 'l115604680', church: 'b116949139', chapel: 'b923157414',
    mercy: 'b1552182344', tower0: 'b1010522466', tower1: 'b1010522467',
    tower2: 'b1010522468', tower3: 'b1010522469', tower4: 'b1010522470',
  }],
  'castelo-de-paderne': [37.15711, -8.20046, {
    perimeter: 'l92442254', albarrana: 'b449383723', eastRuin: 'b449383725', westRuin: 'b449383724',
  }],
  'castelo-de-loule': [37.13963, -8.02394, {
    main: 'b-7233032', gate: 'p9103130522', greens: 'a549926297',
  }],
  'igreja-matriz-de-alvor': [37.13146, -8.59465, { main: 'b1138656030', shrine: 'b1138656029' }],
  'ermida-de-nossa-senhora-de-guadalupe': [37.08368, -8.86477, { main: 'b322219547' }],
  'castelo-de-tavira': [37.12554, -7.65145, {
    perimeter: 'l1347026217', inner: 'l1347026218', albarrana: 'b1347026222',
    southTower: 'b1347026225', westTower: 'b1578263176', northTower: 'b1578263071',
  }],
  'farol-da-ponta-da-piedade': [37.08061, -8.66942, { main: 'b94834690' }],
};

const terrain = openTerrainStore('data/terrain');
const round = value => Math.round(value * 100) / 100;
const wrap = angle => ((angle + 540) % 360) - 180;
const tiles = new Map();
function surfaceY(x, y) {
  const [tx, ty] = tileOf(0, x, y);
  const key = tx + '/' + ty;
  if (!tiles.has(key)) {
    try {
      tiles.set(key, decodeTile(gunzipSync(readFileSync('data/tiles-v2/0/0/' + key + '.bin.gz'))));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      tiles.set(key, null);
    }
  }
  const tile = tiles.get(key);
  return tile ? sampleTerrain(tile.terrain, tile.size, x - tile.originX, y - tile.originY) :
    terrain.sample(0, x, y, 'open');
}
const data = {};
for (const [id, [lat, lon, references, radius = 220]] of Object.entries(locations)) {
  const wanted = new Map(Object.entries(references).map(([name, reference]) => [reference, name]));
  const selected = new Map();
  for await (const feature of readNearby('data/features-v2', ...project(0, lon, lat), radius)) {
    const name = wanted.get(feature.t + feature.id);
    if (name) selected.set(name, feature);
    if (selected.size === wanted.size) break;
  }
  if (selected.size !== wanted.size) {
    const missing = Object.keys(references).filter(name => !selected.has(name));
    throw new Error(`${id}: unresolved ${missing.map(name => references[name]).join(', ')}`);
  }
  const anchorFeature = selected.get(Object.keys(references)[0]);
  const anchorPoints = featurePoints(anchorFeature);
  const datum = centroid(anchorPoints);
  const bearing = wrap(measure(anchorPoints, { anchor: datum }).yaw);
  const { lat: latitude, lon: longitude, e, n } = measure(anchorPoints, { anchor: datum, axis: bearing });
  const cos = Math.cos(bearing * Math.PI / 180), sin = Math.sin(bearing * Math.PI / 180);
  const y0 = surfaceY(e, n);
  const local = ([x, y]) => [round((x - e) * cos - (y - n) * sin),
    round(-(x - e) * sin - (y - n) * cos), round(surfaceY(x, y) - y0)];
  const parts = {};
  let cover = 0;
  for (const name of Object.keys(references)) {
    const feature = selected.get(name);
    const points = featurePoints(feature);
    const frame = measure(points);
    const rings = (feature.rings ?? [points]).map(ring => ring.map(local));
    const center = local([frame.e, frame.n]);
    const yaw = frame.yaw * Math.PI / 180;
    const midX = (frame.minX + frame.maxX) / 2, midZ = (frame.minZ + frame.maxZ) / 2;
    const box = local([frame.e + midX * Math.cos(yaw) - midZ * Math.sin(yaw),
      frame.n - midX * Math.sin(yaw) - midZ * Math.cos(yaw)]);
    if (!name.endsWith('Context')) {
      for (const [x, z] of rings.flat()) cover = Math.max(cover, Math.hypot(x, z));
    }
    parts[name] = { osm: [feature.t, feature.id], center, box, yaw: round(wrap(frame.yaw - bearing)),
      width: round(frame.width), depth: round(frame.depth), rings };
  }
  data[id] = { lat: +latitude.toFixed(8), lon: +longitude.toFixed(8), yaw: +bearing.toFixed(7),
    elevation: round(y0), radius: Math.ceil(cover + 12), parts };
}
const header = '// OpenStreetMap contributors (ODbL) and Copernicus open-ground elevation samples.\n' +
  '// Generated by generate-wave4-survey.mjs from the v2 national feature extract.\n';
const lines = Object.entries(data).map(([id, row]) => '  ' + JSON.stringify(id) + ': ' + JSON.stringify(row));
const output = header + 'export const WAVE4_SURVEY = {\n' + lines.join(',\n') + ',\n};\n';
if (process.argv.includes('--write')) await writeFile(new URL('./wave4-survey.js', import.meta.url), output);
else process.stdout.write(output);
