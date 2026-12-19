import { writeFile } from 'node:fs/promises';
import { project } from '../../../shared/geo.js';
import { openTerrainStore } from '../../../pipeline/dem/terrain-store.js';
import { centroid, featurePoints, measure, readNearby } from './survey.mjs';
import { RAW_GEOMETRY } from './raw-geometry.js';

// Each tuple is [latitude, longitude, local +X yaw, named feature references].
// The first feature provides the anchor unless an explicit geographic point is supplied.
const locations = {
  'sao-francisco-evora': [38.56889, -7.90853, 79.1, { main: ['b', 162376479], chapel: ['p', 6763794307] }],
  'se-de-evora': [38.57178, -7.90658, 57.6, { main: ['b', -1994209] }],
  'aqueduto-agua-de-prata': [38.578, -7.9155, 0, {
    main: ['w', 352101524], town: ['w', 352101521],
  }, 'box'],
  'fonte-do-giraldo': [38.57105, -7.90968, 0, { main: ['a', 365216250] }],
  'colegio-do-espirito-santo': [38.57327, -7.9047, 0.9, { main: ['b', -2173916], church: ['b', 162378038] }],
  'cromeleque-dos-almendres': [38.55749, -8.061186, -3.35, { main: ['w', 312396995] }],
  'monsaraz': [38.44321, -7.38086, -49, {
    castle: ['l', 135069846], south: ['l', 157691212], bastion: ['l', 157691218],
    east: ['l', 157691216], west: ['l', 722255865], north: ['l', 157691214],
    villageGate: ['p', 10024545501], villageWall: ['l', 322438649],
    mercy: ['b', 135069855],
  }, 'point', 470],
  'castelo-de-marvao': [39.39616, -7.37939, -128.9, {
    enclosure: ['a', 35801342], top: ['a', 35801346], outer: ['l', 35801345],
    cistern: ['a', 494050251], gate: ['a', 494052557], keep: ['p', 1162457198],
  }, 'point'],
  'castelo-de-vide': [39.41776, -7.45786, -49.5, {
    keep: ['b', 706741093], north: ['l', 842113260], east: ['l', 706735765],
    south: ['l', 1232413998], west: ['l', 1232505197], gate: ['b', 1414422017],
  }, 'point'],
  'aqueduto-da-amoreira': [38.8774, -7.176, 0, { main: ['l', 157188610] }, 'point'],
  'forte-da-graca': [38.8949641, -7.1642514, 15.7, { outer: ['a', 157031848], governor: ['b', 315086790] }],
  'forte-de-santa-luzia': [38.8727863, -7.1583133, -13, { outer: ['b', 136929793], earthwork: ['l', 1157657257] }],
  'paco-ducal-vila-vicosa': [38.7829645, -7.4220557, 0.2, { main: ['b', -16084786] }],
  'torre-de-estremoz': [38.8418438, -7.5922449, 23.9, { main: ['b', 643914039] }],
  'torre-de-beja': [38.0173642, -7.8655276, -53.8, { main: ['b', 1220453325] }],
  'castelo-de-mertola': [37.6380457, -7.6645554, -55, { main: ['l', 297538986] }],
  'mesquita-igreja-de-mertola': [37.6384299, -7.6636018, -62.6, { main: ['b', 184618523], tower: ['b', 1358942258] }],
  'barragem-de-alqueva': [38.1977492, -7.4956108, -22.2, {
    main: ['l', 33092732], powerhouse: ['b', 805120230],
    westChute: ['l', 1059222261], eastChute: ['l', 1059222259],
  }, 'point'],
  'castelo-de-sines': [37.955177, -8.8665412, -61, {
    outer: ['a', -10627216], north: ['l', 766581561], east: ['l', 766581566], south: ['l', 187999718],
    keep: ['b', 515195119], museum: ['b', 515182689],
  }],
  'castelo-de-silves': [37.19104, -8.43781, -7.6, { outer: ['l', 55470193], court: ['a', 810164991] }],
  'se-de-silves': [37.1900245, -8.4385517, 85.1, { main: ['b', 92741580] }],
  'ponta-da-piedade': [37.08002, -8.66744, 0, {
    cape: ['p', 14023832377], arch: ['a', 157865071], stack: ['a', 157865086], east: ['a', 157865085],
  }, 'point'],
  'forte-da-ponta-da-bandeira': [37.0990219, -8.6682589, -1, { main: ['b', -3132559] }],
  'fortaleza-de-sagres': [37.0008918, -8.9479987, 32.4, {
    walls: ['b', 1328757662], rose: ['p', 5137672062], museum: ['b', 1254384808],
  }],
  'algar-de-benagil': [37.087203, -8.4237179, 0, {
    eye: ['p', 5099252948], west: ['p', 11137240794], east: ['p', 4462013535],
  }],
  'ponte-antiga-de-tavira': [37.12694, -7.64979, -67.9, { main: ['l', 171894084] }, 'box'],
  'igrejas-do-castelo-de-tavira': [37.12514, -7.65185, 37.2, {
    santaMaria: ['b', 173503052], santiago: ['b', 173503053],
  }, 'box'],
  'se-de-faro': [37.0133329, -7.9346778, 79.2, { main: ['b', 182814167], tower: ['b', 433056356] }],
  'arco-da-vila': [37.0146602, -7.9348223, -17.5, { main: ['b', 1584642625], axis: ['l', 93610222] }],
  'mercados-de-olhao': [37.023721, -7.841005, -2.9, { west: ['b', 100977739], east: ['b', 100977788] }, 'box'],
  'mercado-de-loule': [37.1382484, -8.0223677, -60, { main: ['b', 130586624] }],
  'castelo-de-castro-marim': [37.21865, -7.44112, 18.9, {
    core: ['b', -3843715], outer: ['l', 542036248],
  }, 'point'],
  'castelo-de-alcoutim': [37.4707386, -7.4715648, 2.8, { main: ['l', 340247876] }],
  'ponte-internacional-do-guadiana': [37.23763, -7.420216, -0.2265, {
    deck: ['w', 553240037], west: ['l', 514922414], east: ['l', 105656717],
    westOther: ['l', 270614178], eastOther: ['l', 270614182],
  }, 'box', 700],
  'igreja-da-misericordia-de-tavira': [37.1258857, -7.6507253, -56.2, { main: ['b', 140119745] }],
  'forte-de-sao-sebastiao': [37.2161466, -7.4431172, -11.7, { main: ['b', 113598514] }],
  'templo-romano-de-evora': [38.572632, -7.907103, 59.6, { main: ['b', 92158127] }],
  'farol-do-cabo-de-sao-vicente': [37.022972, -8.996015, -18, {
    tower: ['p', 199182482], compound: ['b', 156529305],
  }],
};

const round = value => Math.round(value * 100) / 100;
const terrain = openTerrainStore('data/terrain');
const data = {};
for (const [id, [lat, lon, yaw, references, origin, searchRadius = 390]] of Object.entries(locations)) {
  const fallback = project(0, lon, lat);
  const wanted = new Map(Object.entries(references).filter(([, [kind]]) => kind !== 'w')
    .map(([name, [kind, osmId]]) => [kind + ':' + osmId, name]));
  const selected = new Map();
  if (wanted.size) {
    for await (const feature of readNearby('data/features', ...fallback, searchRadius)) {
      const name = wanted.get(feature.t + ':' + feature.id);
      if (name) selected.set(name, feature);
      if (selected.size === wanted.size) break;
    }
    if (selected.size !== wanted.size) throw new Error('Unresolved survey feature for ' + id);
  }
  for (const [name, [kind, id]] of Object.entries(references)) {
    if (kind === 'w') selected.set(name, { t: kind, id, pts: RAW_GEOMETRY[id] });
  }
  const points = Array.from(selected.values()).flatMap(featurePoints);
  const config = { axis: yaw, anchor: fallback };
  let anchor = fallback;
  if (origin === 'box') {
    const b = measure(points, config);
    const angle = yaw * Math.PI / 180;
    const x = (b.minX + b.maxX) / 2, z = (b.minZ + b.maxZ) / 2;
    anchor = [fallback[0] + x * Math.cos(angle) - z * Math.sin(angle),
      fallback[1] - x * Math.sin(angle) - z * Math.cos(angle)];
  } else if (points.length && origin !== 'point') {
    anchor = centroid(featurePoints(selected.get(Object.keys(references)[0])));
  }
  config.anchor = anchor;
  const m = measure(points.length ? points : [anchor], config);
  const y0 = terrain.sample(0, ...anchor, 'open');
  const angle = yaw * Math.PI / 180;
  const parts = {};
  for (const name of Object.keys(references)) {
    const feature = selected.get(name);
    parts[name] = {
      osm: [feature.t, feature.id],
      rings: (feature.rings ?? [featurePoints(feature)]).map(ring => ring.map(([e, n]) => [
        round((e - m.e) * Math.cos(angle) - (n - m.n) * Math.sin(angle)),
        round(-(e - m.e) * Math.sin(angle) - (n - m.n) * Math.cos(angle)),
        round(terrain.sample(0, e, n, 'open') - y0),
      ])),
    };
  }
  data[id] = { lat: +m.lat.toFixed(8), lon: +m.lon.toFixed(8), yaw, elevation: round(y0),
    width: round(m.width), depth: round(m.depth), parts };
}
const header = '// OSM contributor geometry (ODbL) and relative Copernicus DTM samples.\n' +
  '// Generated by generate-survey.mjs from the local feature and terrain stores.\n';
const lines = Object.entries(data).map(([id, row]) => '  ' + JSON.stringify(id) + ': ' + JSON.stringify(row));
const output = header + 'export const SURVEY = {\n' + lines.join(',\n') + ',\n};\n';
if (process.argv.includes('--write')) await writeFile(new URL('./survey-data.js', import.meta.url), output);
else process.stdout.write(output);
