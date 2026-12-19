import { hasReplayControls } from './historical-control.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { buildBuildings } from '../../client/buildings/build.js';
import { MAX_RELIEF_TRIANGLES, MAX_RELIEF_VERTICES, RELIEF_BACK, RELIEF_SOLID } from '../../client/buildings/facade-relief.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { sizes } from './fixture.js';
import { round24Sources } from './round24-scene.mjs';

const root = new URL('../../', import.meta.url);
export const round26Cameras = JSON.parse(readFileSync(new URL('tools/qa/cameras/buildings-surface-r26.json',root)));
let loadTile;
const read = (...coordinates) => (loadTile ??= tileReader('data/tiles-v10'))(...coordinates);

export async function savedBuildings(snapshot) {
  if (!snapshot) return undefined;
  const control = round24Sources(snapshot,25);
  try { return (await import(control.previous('build.js'))).buildBuildings; }
  finally { control.deregister(); }
}

export function surfaceScene(camera) {
  const zone = zoneForLonLat(camera.lon,camera.lat);
  const [e,n] = project(zone,camera.lon,camera.lat);
  const [x,y] = tileOf(0,e,n);
  const tiles = [];
  for (let dx=-1;dx<=1;dx++) for (let dy=-1;dy<=1;dy++) {
    const tile = read(zone,x+dx,y+dy);
    if (tile) tiles.push(tile);
  }
  const owner = tiles.find(tile=>tile.x===x && tile.y===y);
  const ground = terrainSampler(owner)(e-owner.originX,n-owner.originY);
  return { e,n,tiles,owner,pose:{ ...camera,h:camera.h ?? ground+1.77,pitch:camera.pitch ?? .06 } };
}

export function reliefStats(meshes, pose, tile, e, n) {
  const chance = meshes.find(mesh=>mesh.key==='bld.facade');
  if (!chance) return { returns:0,backings:0,nearest:null };
  let returns=0, backings=0, nearest=Infinity;
  const profiles = chance.attrs.aAppearance.array;
  const { indices, positions, normals } = chance;
  for (let i=0; i<indices.length; i+=3) {
    const vertex = indices[i], code = profiles[4*vertex];
    if (code & RELIEF_SOLID) returns++;
    if (!(code & RELIEF_BACK)) continue;
    backings++;
    const [x,y,z] = positions.subarray(3*vertex,3*vertex+3);
    const dx = x+tile.originX-e, dy = y-pose.h, dz = z+n-tile.originY;
    const ahead = -Math.sin(pose.yaw)*dx-Math.cos(pose.yaw)*dz;
    if (ahead>0 && dx*normals[3*vertex]+dz*normals[3*vertex+2]<0)
      nearest = Math.min(nearest,Math.hypot(dx,dy,dz));
  }
  return { returns,backings,nearest:Number.isFinite(nearest) ? Number(nearest.toFixed(2)) : null };
}

if (import.meta.main && hasReplayControls('W340_ROUND25')) {
  const before = await savedBuildings(process.env.W340_ROUND25);
  const world = createWorld(read);
  const output = [];
  for (const camera of round26Cameras) {
    const { pose,e,n,tiles,owner } = surfaceScene(camera);
    const cells = [];
    for (const tile of tiles) {
      const neighbours = tiles.filter(other => other !== tile &&
        Math.abs(other.x-tile.x) <= 1 && Math.abs(other.y-tile.y) <= 1);
      const opts = { quality:'high', level:0, neighbours, infillPlan:[],
        detailCenter:[e-tile.originX,n-tile.originY] };
      const key = `${tile.zone}/${tile.x}/${tile.y}`;
      const original = before(tile,{...opts,detail:2});
      const revised = buildBuildings(tile,{...opts,detail:2});
      const base = sizes(original), result = sizes(revised);
      const oldFacade = original.find(mesh=>mesh.key==='bld.facade');
      const newFacade = revised.find(mesh=>mesh.key==='bld.facade');
      const vertices = ((newFacade?.positions.length ?? 0)-(oldFacade?.positions.length ?? 0))/3;
      assert.deepEqual(revised.map(m=>m.key),original.map(m=>m.key),key);
      assert.deepEqual(revised.filter(m=>m.key!=='bld.facade'),original.filter(m=>m.key!=='bld.facade'),key);
      assert.ok(result.triangles-base.triangles<=MAX_RELIEF_TRIANGLES,key);
      assert.ok(vertices<=MAX_RELIEF_VERTICES,key);
      const near = reliefStats(revised,pose,tile,e,n);
      if (tile===owner) assert.deepEqual(buildBuildings(tile,{...opts,detail:1}),before(tile,{...opts,detail:1}),key);
      cells.push({ key,base,result,vertices,...near });
    }
    const cell = `${owner.zone}/${owner.x}/${owner.y}`;
    const inside = world.blocked(owner.zone,e,n,pose.h,0,0,0,null,true);
    output.push({ name:camera.name,cell,h:pose.h,inside,cells });
    console.log(JSON.stringify({name:camera.name,inside,...cells.find(row=>row.key===cell)}));
  }
  mkdirSync(new URL('r26/',import.meta.url),{recursive:true});
  writeFileSync(new URL('r26/geometry.json',import.meta.url),JSON.stringify(output,null,2)+'\n');
}
