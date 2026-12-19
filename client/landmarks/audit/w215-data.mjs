import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { LANDMARKS } from '../registry.js';
import { project, l2CellOf, tileOf } from '../../../shared/geo.js';
import { readRecords } from '../../../pipeline/bake/inputs.js';
import { bounds, polygonMetrics, normalizeRings } from '../../../pipeline/bake/geometry.js';
import { ownerOfBuilding } from '../../../pipeline/bake/features.js';
import { openTerrainStore } from '../../../pipeline/dem/terrain-store.js';
import { sampleTerrain } from '../../engine/collision.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { curtainEdges } from '../mouros-profile.js';

export const w215Sites = {
  'mosteiro-dos-jeronimos': { church: ['b', -11318402], monastery: ['b', -11318401],
    courtBlock: ['b', -11317880] },
  'cristo-rei': { base: ['b', 87891338] },
  'castelo-dos-mouros': {
    curtain: ['l', 169389713], outer: ['l', 199880120], fragmentA: ['l', 1225443482],
    fragmentB: ['l', 1225443483], royal: ['b', 1380449231], keep: ['b', 170825489],
    towerA: ['b', 170825487], towerB: ['b', 1380449229], towerC: ['b', 1380449230],
    cubeloA: ['a', 1380604528], cubeloB: ['a', 1380604529], cubeloC: ['a', 1380604530],
    cubeloD: ['a', 1380604531], cubeloE: ['b', 1380604532], postern: ['p', 12780152863],
    chapel: ['b', 170825486], mainPassage: ['l', 423286836], posternPassage: ['l', 1380472395],
  },
};

const rounded = value => Math.round(value * 1000) / 1000;

export async function readW215Survey(id, featuresDir = 'data/features-v4') {
  const record = LANDMARKS.find(entry => entry.id === id);
  const origin = project(0, record.lon, record.lat);
  const angle = record.rotationDeg * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const toLocal = ([e, n]) => [c * (e - origin[0]) - s * (n - origin[1]),
    -s * (e - origin[0]) - c * (n - origin[1])];
  const toZone = ([x, z]) => [origin[0] + c * x - s * z, origin[1] - s * x - c * z];
  const remaining = new Map(Object.entries(w215Sites[id]).map(([part, ref]) => [ref.join('/'), part]));
  const features = {};
  const bucket = l2CellOf(...origin);
  for await (const source of readRecords(`${featuresDir}/0/${bucket.join('_')}.ndjson.gz`, true, true)) {
    const ref = `${source.t}/${source.id}`;
    const key = remaining.get(ref);
    if (!key) continue;
    remaining.delete(ref);
    const rings = source.rings && normalizeRings(source.rings.map(ring => ring.map(toLocal)));
    const cell = source.t === 'b' ? ownerOfBuilding({ box: bounds(source.rings[0]) }, 2) : null;
    features[key] = { ref, cell, tags: source.tags, rings, line: source.pts?.map(toLocal),
      point: source.t === 'p' ? toLocal([source.x, source.y]) : undefined };
    if (rings) Object.assign(features[key], polygonMetrics(rings));
    if (!remaining.size) break;
  }
  if (remaining.size) throw new Error(`Incomplete ${id} survey: ${[...remaining.keys()]}`);
  return { origin, toLocal, toZone, features };
}

export function bakedGround(tilesDir = 'data/tiles-v10') {
  const tiles = new Map();
  return async (e, n) => {
    const [x, y] = tileOf(0, e, n);
    const path = `${tilesDir}/0/0/${x}/${y}.bin.gz`;
    if (!tiles.has(path)) tiles.set(path, readFile(path).then(bytes => decodeTile(gunzipSync(bytes))));
    const tile = await tiles.get(path);
    return { h: sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY), tile };
  };
}

export function subdivideTrace(line, step) {
  return [line[0], ...line.slice(1).flatMap((b, i) => {
    const a = line[i];
    const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step);
    return Array.from({ length: count }, (_, j) => a.map((v, k) => v + (b[k] - v) * (j + 1) / count));
  })];
}

export async function collectW215Data() {
  const baked = bakedGround();
  const dem = openTerrainStore('data/terrain-v7');
  const data = {};
  for (const id of Object.keys(w215Sites)) {
    const site = await readW215Survey(id);
    const anchor = (await baked(...site.origin)).h;
    const ground = async point => {
      const zone = site.toZone(point);
      return [...point, (await baked(...zone)).h - anchor, dem.sample(0, ...zone) - anchor].map(rounded);
    };
    const parts = {};
    for (const [part, feature] of Object.entries(site.features)) {
      const { ref, rings, centroid, cell, line, point } = feature;
      const { tile } = await baked(...site.toZone(centroid ?? line?.[0] ?? point));
      parts[part] = { ref, rings: rings?.map(ring => ring.map(p => p.map(rounded))),
        centroid: centroid?.map(rounded), cell, height: feature.tags?.height,
        line: line?.map(p => p.map(rounded)), point: point?.map(rounded),
        ground: centroid ? await ground(centroid) : undefined,
        baked: { building: tile.buildings.find(b => b.id === Number(ref.split('/')[1]))?.landmark,
          line: tile.roads.some(r => r.id === Number(ref.split('/')[1])) } };
    }
    data[id] = { anchor: rounded(anchor), parts };
    if (id === 'castelo-dos-mouros') {
      const trace = site.features.curtain.line;
      const closed = Math.hypot(trace[0][0] - trace.at(-1)[0], trace[0][1] - trace.at(-1)[1]) < .001;
      if (!closed) throw new Error('Inner curtain must be a closed circuit');
      const profile = step => {
        const stations = subdivideTrace(trace, step).slice(0, -1).map(point => point.map(rounded));
        return Promise.all(stations.map(async (point, i) => {
          const before = stations[(i + stations.length - 1) % stations.length];
          const next = stations[(i + 1) % stations.length];
          const [left, right] = curtainEdges(before, point, next);
          const [centerGrade, leftGrade, rightGrade] = await Promise.all([point, left, right].map(ground));
          return [...centerGrade, leftGrade[2], rightGrade[2]];
        }));
      };
      data[id].profile = await profile(1);
      data[id].farProfile = await profile(2);
      data[id].boulders = await Promise.all([
        [-50, 23], [-54, 29], [-44, 35], [78, -30], [65, -44], [-61, -46],
      ].map(ground));
      for (const [part, feature] of Object.entries(site.features)) {
        if (feature.rings && part !== 'chapel') {
          parts[part].footing = await Promise.all(parts[part].rings[0].map(ground));
        }
      }
      // These footways use the same nodes as the curtain at their mouths.
      for (const [name, passage] of [['mainGate', 'mainPassage'], ['posternGate', 'posternPassage']]) {
        const crossing = site.features[passage].line.find(p => trace.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < .02));
        if (!crossing) throw new Error(`Missing mapped curtain crossing for ${name}`);
        data[id][name] = await ground(crossing);
      }
    }
    if (id === 'mosteiro-dos-jeronimos') {
      const tower = site.toLocal(project(0, -9.205933, 38.697583));
      data[id].bellTower = await ground(tower);
      for (const key of ['church', 'monastery']) {
        const ring = site.features[key].rings[0];
        data[id].parts[key].footing = await Promise.all(subdivideTrace([...ring, ring[0]], 2)
          .slice(0, -1).map(ground));
      }
    }
    if (id === 'cristo-rei') {
      const base = [[-12.4, -12.4], [12.4, -12.4], [12.4, 12.4], [-12.4, 12.4], [-12.4, -12.4]];
      data[id].plinthFooting = await Promise.all(subdivideTrace(base, 1).slice(0, -1).map(ground));
      data[id].entranceGround = (await ground([0, 15]))[2];
    }
  }
  return data;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = await collectW215Data();
  const jeronimos = data['mosteiro-dos-jeronimos'];
  const cristo = data['cristo-rei'];
  const mouros = data['castelo-dos-mouros'];
  const groundRows = rows => rows.map(([x, z, h]) => [x, z, h]);
  const controls = {
    jeronimosChurch: jeronimos.parts.church.rings[0],
    jeronimosMonastery: jeronimos.parts.monastery.rings,
    jeronimosChurchFooting: groundRows(jeronimos.parts.church.footing),
    jeronimosMonasteryFooting: groundRows(jeronimos.parts.monastery.footing),
    jeronimosBellTower: jeronimos.bellTower.slice(0, 3),
    cristoReiFooting: groundRows(cristo.plinthFooting),
    cristoReiEntranceGround: cristo.entranceGround,
    mourosCurtain: mouros.profile.map(([x, z, h, , left, right]) => [x, z, h, left, right]),
    mourosFarCurtain: mouros.farProfile.map(([x, z, h, , left, right]) => [x, z, h, left, right]),
    mourosMainGate: mouros.mainGate.slice(0, 3),
    mourosPosternGate: mouros.posternGate.slice(0, 3),
    mourosBoulders: groundRows(mouros.boulders),
    mourosTowers: Object.fromEntries(Object.entries(mouros.parts)
      .filter(([name, part]) => part.rings && name !== 'chapel')
      .map(([name, part]) => [name, { ring: part.rings[0], ground: part.ground[2],
        footing: part.footing.map(row => row[2]) }])),
  };
  const output = '// Survey from features-v4, terrain-v7 and tiles-v10. OSM © OpenStreetMap contributors (ODbL).\n' +
    '// Regenerate with node client/landmarks/audit/w215-data.mjs.\n\n' +
    Object.entries(controls).map(([name, value]) => {
      const lines = Array.isArray(value) && value.length > 10
        ? '[\n' + Array.from({ length: Math.ceil(value.length / 6) }, (_, i) =>
          '  ' + value.slice(i * 6, i * 6 + 6).map(row => JSON.stringify(row)).join(', ') + ',').join('\n') + '\n]'
        : JSON.stringify(value);
      return `export const ${name} = ${lines};\n`;
    }).join('\n');
  const target = new URL('../w215-plans.js', import.meta.url);
  if (process.argv.includes('--check')) {
    if (await readFile(target, 'utf8') !== output) throw new Error('W215 survey data are stale');
  } else {
    await writeFile(target, output);
  }
}
