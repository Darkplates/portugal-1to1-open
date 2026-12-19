import { hasReplayControls } from './historical-control.mjs';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { buildBuildings } from '../../client/buildings/build.js';
import {
  ROW_GRANITE_CASING, ROW_MARBLE_CASING,
} from '../../client/buildings/regional-row-finishes.js';
import { PORTO_WALL } from '../../client/buildings/porto.js';
import { ARCH, BF, ROOF, STYLE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { bakeReader } from '../bake.mjs';
import { masterSha, round24Sources } from './round24-scene.mjs';

const root = new URL('../../', import.meta.url);
export const round25Cameras = JSON.parse(readFileSync(new URL('tools/qa/cameras/polish-w340-r25.json', root)));
export const readTile = bakeReader();

export async function round25Builds(snapshot) {
  const control = round24Sources(snapshot, 24);
  try {
    return {
      master: (await import(control.master('build.js'))).buildBuildings,
      R24: (await import(control.previous('build.js'))).buildBuildings,
      R25: buildBuildings,
    };
  } finally { control.deregister(); }
}

export function cameraTiles(pose) {
  const [x,y] = tileOf(0,...project(0,pose.lon,pose.lat));
  const tiles = [];
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    const tile = readTile(0,x+dx,y+dy);
    if (tile) tiles.push(tile);
  }
  return { tiles, cell: `0/${x}/${y}` };
}

const cellName = tile => `${tile.zone}/${tile.x}/${tile.y}`;
const linearByte = value => Math.round(((value / 255 + .055) / 1.055) ** 2.4 * 255);
const miranteDoor = [0x47,0x5c,0x59].map(linearByte);
const packed = (r,g,b) => r << 16 | g << 8 | b;
const linearColour = rgb => packed(...[16,8,0].map(shift => linearByte(rgb >> shift & 255)));
const piercedLimewash = linearColour(0xf1eddf);
const capColours = new Set([0x26508a,0xad4f29,0xe7ddc9].map(linearColour));
const capWidths = [.52,.65,.90];
const domestic = new Set([ARCH.GENERIC, ARCH.HISTORIC_TOWNHOUSE, ARCH.TERRACED_HOUSE,
  ARCH.DETACHED_HOUSE, ARCH.RURAL_HOUSE]);

function isDomesticAlgarve(b) {
  return b.style === STYLE.ALGARVE && !b.userData?.synthetic && domestic.has(b.archetype) &&
    (b.appearanceVariant === 'olhao-terrace' || b.flags & BF.HEIGHT_ESTIMATED && b.levels <= 3);
}

function inStreetView(camera, x, y, z) {
  const horizontal = x * Math.sin(camera.yaw) + z * Math.cos(camera.yaw);
  const right = x * Math.cos(camera.yaw) - z * Math.sin(camera.yaw);
  const up = y * Math.cos(camera.pitch) + horizontal * Math.sin(camera.pitch);
  const depth = -horizontal * Math.cos(camera.pitch) + y * Math.sin(camera.pitch);
  const halfField = Math.tan(67 * Math.PI / 360);
  return depth >= .1 && depth <= 140 && Math.abs(up) <= depth * halfField &&
    Math.abs(right) <= depth * halfField * 16 / 9;
}

function chimneyCap(mesh, first, end, eye) {
  const { indices, colors, positions, normals } = mesh;
  const colourAt = i => packed(colors[i],colors[i+1],colors[i+2]);
  let limewash = 0, cap = false, inView = false;
  for (let i=first; i<end; i+=3) {
    const a=indices[i]*3, b=indices[i+1]*3, c=indices[i+2]*3, rgb=colourAt(a);
    if (rgb === piercedLimewash) limewash++;
    // Both triangles of a square top cap have one of the emitted colours
    // and one of the three cap widths. Parapet limewash alone cannot match.
    if (normals[a+1] < .99 || !capColours.has(rgb) || colourAt(b) !== rgb || colourAt(c) !== rgb) continue;
    const area2 = Math.abs((positions[b]-positions[a])*(positions[c+2]-positions[a+2]) -
      (positions[c]-positions[a])*(positions[b+2]-positions[a+2]));
    if (!capWidths.some(width => Math.abs(width*width-area2) < .002)) continue;
    cap = true;
    if (eye && inStreetView(eye,positions[a]+eye.x,positions[a+1]-eye.h,positions[a+2]+eye.z)) inView = true;
  }
  return { cap:cap && limewash >= 24, inView:inView && limewash >= 24 };
}

function siteFeatures(mesh, { building:b, key, first, end }, records, eye) {
  const id = b.id;
  if (!id || !mesh || first === end) return;
  if (key === 'bld.facade') {
    const vertices = mesh.attrs.aAppearance.array;
    for (let i=first; i<end; i+=3) {
      const word = vertices[mesh.indices[i]*4+3];
      if (word & PORTO_WALL.house) continue;
      if (word & ROW_MARBLE_CASING) records.marble.add(id);
      if (word & ROW_GRANITE_CASING) records.granite.add(id);
    }
  }
  if ((key === 'bld.roof.flat' || key === 'bld.roof.tile') && b.style === STYLE.ALGARVE) {
    const { cap,inView } = chimneyCap(mesh,first,end,eye);
    if (cap) records.piercedChimneys.add(id);
    if (inView) records.piercedChimneysInFrustum.add(id);
  }
  if (key !== 'bld.roof.flat' || !isDomesticAlgarve(b) || b.caop?.municipalityCode !== '0810') return;
  records.flat.add(id);
  if (b.roofShape === ROOF.HIPPED) records.flatFromHip.add(id);
  let doorTop = -Infinity, highest = -Infinity;
  for (let i=first; i<end; i++) {
    const at = mesh.indices[i]*3, height = mesh.positions[at+1];
    highest = Math.max(highest,height);
    if (miranteDoor.every((value,c) => mesh.colors[at+c] === value)) doorTop = Math.max(doorTop,height);
  }
  if (Number.isFinite(doorTop)) {
    records.mirantes.add(id);
    if (highest-doorTop > .89) records.upperMirantes.add(id);
  }
}

export function measureBuildingCell(build, tile, neighbours, { features = false, pose, quality = 'high' } = {}) {
  const ranges = [];
  const meshes = build(tile, {
    quality, detail:1, level:0, infillPlan:[], neighbours,
    onGeometry: features ? (building,key,first,end) => ranges.push({ building,key,first,end }) : undefined,
  });
  const draws = meshes.map(mesh => mesh.key).sort();
  const triangles = meshes.reduce((sum,mesh) => sum + mesh.indices.length / 3, 0);
  if (!features) return { triangles, draws };
  const records = Object.fromEntries(['marble','granite','flat','flatFromHip','mirantes','upperMirantes',
    'piercedChimneys','piercedChimneysInFrustum']
    .map(name => [name,new Set()]));
  const eye = pose && (() => {
    const [e,n] = project(tile.zone,pose.lon,pose.lat);
    return { ...pose, x:tile.originX-e, z:n-tile.originY };
  })();
  const groups = new Map(meshes.map(mesh => [mesh.key,mesh]));
  for (const range of ranges) siteFeatures(groups.get(range.key),range,records,eye);
  return { triangles, draws, features:Object.fromEntries(Object.entries(records)
    .map(([name,ids]) => [name,[...ids].sort((a,b) => a-b)])) };
}

if (import.meta.main && hasReplayControls('W340_ROUND24')) {
  const snapshot = process.env.W340_ROUND24;
  const builds = await round25Builds(snapshot);
  const cameras = [];
  for (const pose of round25Cameras) {
    const { tiles, cell } = cameraTiles(pose);
    const cells = {};
    const algarve = ['lagos-street','silves-street','olhao-street','loule-street'].includes(pose.name);
    const olhao = pose.name === 'olhao-street', medium = {};
    const chimneyCandidates = {};
    for (const tile of tiles) {
      const key = cellName(tile), collect = key === cell;
      const neighbours = tiles.filter(other => other !== tile &&
        Math.abs(other.x-tile.x) <= 1 && Math.abs(other.y-tile.y) <= 1);
      cells[key] = Object.fromEntries(Object.entries(builds)
        .map(([tag, build]) => {
          const result = measureBuildingCell(build,tile,neighbours,{
            features:collect || algarve, pose:algarve ? pose : undefined,
          });
          if (algarve) {
            const ids = chimneyCandidates[tag] ??= [];
            ids.push(...result.features.piercedChimneysInFrustum);
          }
          if (!collect) delete result.features;
          return [tag,result];
        }));
      const { R24, R25 } = cells[key];
      assert.deepEqual(R25.draws,R24.draws,`${pose.name}: ${key} draw batches`);
      assert.ok(R25.triangles <= R24.triangles * 1.10,`${pose.name}: ${key} triangle cap`);
      if (olhao) {
        const before = measureBuildingCell(builds.R24,tile,neighbours,{quality:'medium'});
        const after = measureBuildingCell(builds.R25,tile,neighbours,{quality:'medium'});
        assert.deepEqual(after.draws,before.draws,`${key} medium-quality draw batches`);
        assert.ok(after.triangles <= before.triangles * 1.10,`${key} medium-quality triangle cap`);
        medium[key] = { R24:before, R25:after };
      }
    }
    cameras.push({ name:pose.name, cell, cells, ...(olhao && { medium }), ...(algarve && { chimneyCandidates:
      Object.fromEntries(Object.entries(chimneyCandidates).map(([tag,ids]) => [tag,[...new Set(ids)].sort((a,b) => a-b)])),
    }) });
    console.log(JSON.stringify({ pose:pose.name, cell, triangles:Object.values(cells[cell]).map(v => v.triangles),
      draws:Object.values(cells[cell]).map(v => v.draws.length) }));
  }
  const output = new URL('r25/geometry.json', import.meta.url);
  writeFileSync(output, JSON.stringify({ masterSha, cameras },null,2)+'\n');
}
