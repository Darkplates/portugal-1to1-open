import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { project } from '../../shared/geo.js';
import { LANDMARKS } from '../../client/landmarks/norte/registry.js';
import { improveCap } from '../../client/landmarks/norte/cap-mesh.js';
import { wallGround } from '../../client/landmarks/norte/wall-ground.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { auditGeometry, auditNorte, auditWallBase } from './w343-r28-audit.mjs';

const json = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const budgets = json('./w343-r28-budgets.json');
const cameras = json('../../tools/qa/cameras/polish-w343-r28.json');
const tiles = 'data/tiles-v11';
const skip = !existsSync(tiles + '/manifest.json') && 'The L0 v11 terrain is not available';

function wall(base) {
  const points = [[0,base,0],[12,base,0],[12,base+3,0],[0,base+3,0]];
  return { material:'granite', points, triangles:[[points[0],points[1],points[2]],[points[0],points[2],points[3]]] };
}

test('geometry audit detects unsupported and buried walls, a height outlier and a long degenerate triangle', () => {
  assert.deepEqual(auditGeometry([wall(-.5)],()=>0,3),{});
  const unsupported = auditGeometry([wall(6)],()=>0,9);
  assert.equal(unsupported.above.worst.metres,6);
  assert.equal(unsupported.span.worst.metres,6);
  assert.equal(auditGeometry([wall(-3)],()=>0,3).below.worst.metres,3);
  assert.equal(auditGeometry([wall(15)],()=>0,7).height.worst.metres,11);
  const thin = [[0,0,0],[85,0,0],[90,0,.01]];
  const result = auditGeometry([{ points:thin, triangles:[thin] }],()=>0,3);
  assert.equal(result.sliver.worst.metres,90);
});

test('wall base audit sees a terrain trough between otherwise supported endpoints', () => {
  const trough = x => -5 * (1 - Math.abs(x-4)/4);
  const result = auditWallBase([0,0,0],[8,0,0],trough);
  assert.equal(result.min,0);
  assert.equal(result.max,5);
  assert.deepEqual(result.at,[4,0,0]);
});

test('cap edge flip keeps the covered polygon and exact triangle count', () => {
  const points = [[0,0],[90,0],[180,.05],[90,50]];
  const plan = [0,1,2,0,2,3];
  const result = improveCap(points,plan);
  assert.equal(result.length,plan.length);
  assert.notDeepEqual(result,plan);
  const area = indices => {
    let total=0;
    for (let i=0; i<indices.length; i+=3) {
      const [[x,z],[a,b],[c,d]]=indices.slice(i,i+3).map(index=>points[index]);
      total+=(a-x)*(d-z)-(b-z)*(c-x);
    }
    return total;
  };
  assert.equal(area(result),area(plan));
  assert.deepEqual(improveCap(points,plan),result);
});

test('wall ground controls use the registered yaw and local datum', { skip }, () => {
  const world = createWorld(tileReader(tiles));
  const site = LANDMARKS.find(record=>record.id==='muralhas-fernandinas');
  const [e,n]=project(0,site.lon,site.lat);
  const datum=72.31, x=11.2, z=-69.1;
  const ground=wallGround(site,datum);
  assert.ok(Math.abs(ground(x,z)+datum-world.ground(0,e-x,n+z).h)<.01);
  assert.equal(wallGround(site,undefined),undefined);
  assert.equal(wallGround(site,datum)(100000,100000),undefined);
});

test('Norte terrain fits preserve all LOD budgets and remove open base gaps from surveyed fortifications', { skip }, () => {
  const world=createWorld(tileReader(tiles));
  const report=auditNorte(world,new Set(Object.keys(budgets)));
  assert.deepEqual(Object.keys(report),Object.keys(budgets));
  for (const [id,levels] of Object.entries(report)) {
    assert.deepEqual(levels.map(({triangles,draws})=>[triangles,draws]),budgets[id],id);
  }
  // The buried uphill market podium retains the surveyed lower storey.
  const buried = new Set(['mercado-ferreira-borges', 'hospital-de-santo-antonio']);
  for (const [id, levels] of Object.entries(report)) {
    for (const { bases } of levels) {
      if (!bases) {
        assert.equal(id, 'castelo-de-algoso');
        continue;
      }
      assert.ok(bases.count > 0, id);
      assert.equal(bases.above, 0, id);
      assert.equal(bases.span, 0, id);
      if (!buried.has(id)) assert.equal(bases.below, 0, id);
    }
  }
  for (const tier of report['forte-de-sao-joao-da-foz']) assert.equal(tier.findings.sliver,undefined);
});

test('each fitted landmark has one absolute-altitude approach camera at 15–40 metres', { skip }, () => {
  const world=createWorld(tileReader(tiles));
  const shots=validateCameras(cameras,{complete:true});
  assert.deepEqual(shots.map(shot=>shot.name),Object.keys(budgets).map(id=>'r28-'+id));
  for (const shot of shots) {
    const [e,n]=project(0,shot.lon,shot.lat);
    const [x,y]=project(0,shot.target.lon,shot.target.lat);
    const distance=Math.hypot(x-e,y-n);
    assert.ok(distance>=15 && distance<=40,shot.name);
    assert.ok(Number.isFinite(shot.h) && shot.eye===undefined,shot.name);
    assert.equal(checkPose(world,shot).before.bad,false,shot.name);
  }
});
