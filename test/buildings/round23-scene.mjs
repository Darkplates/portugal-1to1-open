import { hasReplayControls } from './historical-control.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { buildBuildings } from '../../client/buildings/build.js';
import { DISTRICT, KEEP_COLOUR } from '../../client/buildings/district-finish.js';
import { INLAND_FINISH } from '../../client/buildings/inland-towns.js';
import { VILLA } from '../../client/buildings/north-fabric.js';
import { decodeRegionalRow, regionalFacadeRows, ROW_KIND } from '../../client/buildings/regional-row-finishes.js';
import { renderSettlementBuildings } from '../../client/buildings/settlement-vernacular.js';
import { MAT, STYLE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { round21Hooks, round21URL } from './round22-baseline.mjs';
import { babeStairCamera, cameraCell, geometry, round20Cameras, triangles } from './round22-scene.mjs';

const poses = file => JSON.parse(readFileSync(new URL(file,import.meta.url)));
const round21 = poses('../../tools/qa/cameras/polish-w340-r21.json');
const added = poses('../../tools/qa/cameras/polish-w340-r23.json');
const existing = [...round20Cameras, ...round21, babeStairCamera];
const samples = [
  'braganca-street', 'miranda-do-douro-street', 'chaves-street', 'vila-real-street',
  'braga-street', 'guimaraes-outskirts-street', 'viana-do-castelo-street', 'barcelos-street',
  'fafe-campo-da-feira', 'pacos-de-ferreira-street', 'penafiel-street', 'beja-street', 'evora-street',
  'elvas-street', 'tavira-street', 'faro-street', 'montalegre-street', 'covilha-street',
  'babe-stair', 'guimaraes-oliveira-street',
];
export const round23Cameras = samples.map(name => [...existing, ...added].find(p => p.name === name));

export function round22Control(snapshot) {
  const hooks = round21Hooks(snapshot);
  return {
    buildURL: round21URL('build.js'),
    materialsURL: round21URL('materials.js'),
    deregister: () => hooks.deregister(),
  };
}

const { stone, white, plaster, azulejo } = ROW_KIND;
const masonry = new Set([MAT.GRANITE,MAT.SCHIST,MAT.LIMESTONE,MAT.STONE,MAT.BASALT,MAT.BRICK]);

function nativeFinish(mesh, v, b) {
  const { aAppearance, aFinish, aColor, aSeedGrade } = mesh.attrs;
  const [profile, flags, motif, wall] = aAppearance.array.subarray(v * 4, v * 4 + 4);
  const code = aFinish.array[v], material = code >= 64 ? code & 15 : code;
  const tone = [...aColor.array.subarray(v * 3, v * 3 + 3)];
  const seed = aSeedGrade.array[v * 3] / 65536;
  const marked = decodeRegionalRow(wall,motif);
  if (marked) return { ...marked, tone, marked: true };
  const inland = (motif & INLAND_FINISH) === INLAND_FINISH ? 1 + ((motif >> 6) & 1) + ((motif >> 7) & 2) : 0;
  if (inland === 4) {
    const trim = [3,5,4,6][((motif >> 3) & 1) + ((motif >> 4) & 2)];
    return { kind: white, trim, tone };
  }
  if (b.style === STYLE.EVORA_HISTORIC && motif & DISTRICT && !(motif & KEEP_COLOUR))
    return { kind: white, trim: seed < .74 ? 4 : 5, tone };
  if (code === VILLA) {
    const kind = seed < .45 ? azulejo : plaster;
    return { kind, trim: 0, tone: [Math.floor(seed * 5),0,0] };
  }
  if (material === MAT.AZULEJO || (wall & 7) === 1 || flags & 256)
    return { kind: azulejo, trim: 0, tone };
  if (masonry.has(material)) return { kind: stone, trim: 0, tone };
  if (material === MAT.PLASTER || material === MAT.AUTO) {
    const colour = Math.max(...tone) - Math.min(...tone) >= 50;
    const trim = b.style === STYLE.ALGARVE || b.style === STYLE.ALENTEJO_WHITE || b.style === STYLE.EVORA_HISTORIC
      ? mesh.attrs.aAppearance.array[v*4+1] & 3 : undefined;
    return { kind: colour ? plaster : white, trim, tone, profile };
  }
}

export function renderedFacades(tile, neighbours, build = buildBuildings, opts = {}) {
  const ranges = [];
  const result = geometry(tile,{neighbours,...opts,onGeometry(b,key,start,end) {
    if (key === 'bld.facade') ranges.push({ b, start, end });
  }},build);
  const wall = result.meshes.find(m => m.key === 'bld.facade');
  const paints = new Map();
  for (const { b, start, end } of ranges) {
    const vertices = [...new Set(wall.indices.subarray(start,end))];
    const wide = v => wall.attrs.aWallW.array[v];
    const representative = vertices.reduce((best, v) => wide(v) > wide(best) ? v : best, vertices[0]);
    const paint = nativeFinish(wall, representative, b);
    if (paint) paints.set(b.id, paint);
  }
  return { ...result, paints };
}

export function assertFlatGeometry(before, after, scope) {
  assert.equal(triangles(before), triangles(after), scope);
  assert.equal(before.length, after.length, scope);
  for (let i=0; i<before.length; i++) {
    const expected = before[i], actual = after[i];
    if (expected.key === 'bld.facade') {
      assert.equal(actual.key, expected.key, scope);
      for (const key of ['positions','normals','uvs','indices']) assert.deepEqual(actual[key],expected[key],scope);
      for (const key of Object.keys(expected.attrs).filter(key => key !== 'aColor' && key !== 'aAppearance'))
        assert.deepEqual(actual.attrs[key],expected.attrs[key],scope);
    } else assert.deepEqual(actual, expected, scope);
  }
}

const sameFinish = (a,b) => a && b && a.kind === b.kind && a.trim === b.trim && isDeepStrictEqual(a.tone,b.tone);
function tallies(rows, paints, include) {
  const kinds = [0,0,0,0], trim = [0,0,0,0,0,0,0,0];
  let count = 0, marked = 0;
  for (const row of rows) {
    if (!include(row)) continue;
    const paint = paints.get(row.b.id);
    if (!paint) continue;
    kinds[paint.kind]++;
    if (paint.trim !== undefined) trim[paint.trim]++;
    count++;
    marked += Number(Boolean(paint.marked));
  }
  return { count, kinds, trim, marked };
}

if (import.meta.main && hasReplayControls('W340_ROUND22')) {
  const snapshot = process.env.W340_ROUND22;
  const control = round22Control(snapshot);
  let beforeBuild;
  try { beforeBuild = (await import(control.buildURL)).buildBuildings; }
  finally { control.deregister(); }
  for (const camera of round23Cameras) {
    const {tile,neighbours,cell} = cameraCell(camera);
    const opts = {quality:'high',detail:1};
    const rows = regionalFacadeRows(tile,renderSettlementBuildings(tile,neighbours),opts);
    const entries = [...rows?.lookup.values() ?? []];
    const before = renderedFacades(tile, neighbours, beforeBuild);
    const after = renderedFacades(tile, neighbours);
    assertFlatGeometry(before.meshes,after.meshes,camera.name);
    assert.deepEqual(after.stairs,before.stairs,camera.name);
    const [e,n] = project(tile.zone,camera.lon,camera.lat);
    const near = row => Math.hypot(row.e-e,row.n-n) < 70;
    const pairs = (rows?.adjacent ?? []).map(pair => pair.map(r => r.b.id)).filter(pair =>
      pair.every(id => before.paints.has(id) && after.paints.has(id)));
    const repeats = paints => pairs.filter(([a,b]) => sameFinish(paints.get(a),paints.get(b))).length;
    const changed = entries.filter(row => before.paints.has(row.b.id) && after.paints.has(row.b.id) &&
      !sameFinish(before.paints.get(row.b.id),after.paints.get(row.b.id))).length;
    const mainRow = () => true;
    const nearDesign = entries.filter(near).map(r => [r.b.id,Math.round(r.e-e),Math.round(r.n-n),
      r.b.material,r.b.facadeColor,before.paints.get(r.b.id)?.kind,
      after.paints.get(r.b.id)?.kind,after.paints.get(r.b.id)?.trim]);
    console.log(JSON.stringify({name:camera.name,cell,triangles:triangles(after.meshes),draws:after.meshes.length,
      before:tallies(entries,before.paints,mainRow),after:tallies(entries,after.paints,mainRow),
      inferred:tallies(entries,after.paints,row => after.paints.get(row.b.id)?.marked),
      nearBefore:tallies(entries,before.paints,near),nearAfter:tallies(entries,after.paints,near),
      pairs:pairs.length,repeatsBefore:repeats(before.paints),repeatsAfter:repeats(after.paints),changed,
      ...(process.argv.includes('--owners') && {nearDesign})}));
  }
}
