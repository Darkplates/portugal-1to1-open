import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { AREA, LC, PT, ROAD, STYLE, TREE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { defaultTreeSpecies } from '../../shared/regions.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { buildProps } from '../../client/props/build.js';
import { jacarandaBloom, jacarandaCrownPatch } from '../../client/props/jacaranda-bloom.js';
import { jacarandaIds } from '../../client/props/jacaranda-data.js';
import { LISBON_TREE_MIX, lisbonTreeSelector } from '../../client/props/lisbon-trees.js';
import { Mesh } from '../../client/props/mesh.js';
import { TREES } from '../../client/props/trees.js';

const point = (id, x=20, y=20, attr=TREE.BROADLEAF) => ({ id, kind: PT.TREE, attr, x, y, z: 0 });
const allowedRoad = { name:'Avenida Pedro \u00c1lvares Cabral', cls: ROAD.PRIMARY, width: 10, pts: [0,20,200,20] };
const select = (tile, style=STYLE.LISBOA_AVENIDAS) => lisbonTreeSelector({ zone:0, ...tile }, () => style, 0, 0, 512);

test('in Lisbon parks and gardens no untagged tree becomes a jacaranda', () => {
  for (const style of [STYLE.LISBOA_AVENIDAS, STYLE.BELEM]) {
    assert.notEqual(defaultTreeSpecies(style, LC.PARK), TREE.JACARANDA);
    for (const cls of [AREA.PARK, AREA.GARDEN]) {
      const area = { cls, rings: [[1,1,1,50,50,50,50,1,1,1]] };
      const model = select({ roads:[allowedRoad], areas:[area] }, style);
      assert.notEqual(model(point(904)), 'jacaranda');
      assert.notEqual(model(point(904,20,20,TREE.JACARANDA)), 'jacaranda');
    }
    const model = select({ roads:[allowedRoad], landcover:{ n:1, cls:[LC.PARK] } }, style);
    assert.notEqual(model(point(904)), 'jacaranda');
  }
  assert.equal(select({roads:[allowedRoad]})(point(904)), 'jacaranda');
  assert.notEqual(select({roads:[allowedRoad]})(point(904,20,40)), 'jacaranda');
});

test('Avenidas and Belem use a seeded mix of six urban species', () => {
  for (const style of [STYLE.LISBOA_AVENIDAS, STYLE.BELEM]) {
    const model = select({}, style), points = Array.from({length:256}, (_, index) => point(index+1));
    const first = points.map(model);
    assert.deepEqual(new Set(first), new Set(LISBON_TREE_MIX));
    assert.deepEqual(first, points.map(model));
    assert.equal(model(point(904,20,20,TREE.PLANE)), 'plane');
  }
});

test('genus, species, taxon, name and surveyed IDs retain tagged jacarandas in a park', () => {
  const model = select({ landcover:{ n:1, cls:[LC.PARK] } });
  for (const tags of [
    {genus:'Jacaranda'}, {species:'Jacaranda mimosifolia'},
    {taxon:'Jacaranda mimosifolia D.Don'}, {name:'Jacarand\u00e1'},
  ]) assert.equal(model({...point(904), tags}), 'jacaranda');
  const id = jacarandaIds.values().next().value;
  assert.equal(model(point(id)), 'jacaranda');
  assert.equal(model({...point(904), tags:{species:'Ulmus minor'}}), 'broadleaf');
});

test('the live shader has peak bloom on 5 June and green foliage on 15 November', () => {
  const settings = { date: new Date('2026-06-05T11:00:00Z') };
  const shader = { uniforms:{}, vertexShader:'#include <project_vertex>' };
  jacarandaCrownPatch(() => {}, settings)(shader, true);
  assert.equal(shader.uniforms.uJacarandaBloom.value, 1);
  assert.ok(jacarandaBloom(new Date('2026-05-17T11:00:00Z')) > 0);
  assert.ok(jacarandaBloom(new Date('2026-06-28T11:00:00Z')) < 0.3);
  assert.equal(jacarandaBloom(new Date('2026-07-07T11:00:00Z')), 0);
  settings.date.setTime(Date.parse('2026-11-15T11:00:00Z'));
  assert.equal(shader.uniforms.uJacarandaBloom.value, 0);
  assert.match(shader.vertexShader, /step\(0.001, aCrownLight\)/);
  assert.match(shader.vertexShader, /mix\(color.rgb, lilac, petals\)/);
  for (const far of [false, true]) {
    const mesh = new Mesh();
    TREES.jacaranda(mesh, far);
    let leafy = 0;
    for (const [i, mask] of mesh.paint.entries()) if (mask > 0) {
      leafy++;
      assert.ok(mesh.colors[3*i+1] > mesh.colors[3*i+2]);
    }
    assert.ok(leafy > 0);
  }
});

const bakes = ['data/tiles-v10','data/tiles-v11'].filter(p => existsSync(p+'/manifest.json'));
test('real Lisbon park cameras suppress unverified baked purple crowns', { skip:!bakes.length }, context => {
  const cameras = JSON.parse(readFileSync('tools/qa/cameras/greenery-r1.json'));
  for (const path of bakes) {
    const get = tileReader(path);
    for (const camera of cameras.filter(c => c.name.startsWith('lisboa-'))) {
      const [e,n] = project(0,camera.lon,camera.lat);
      const [tx,ty] = tileOf(0,e,n);
      let former = 0, current = 0, tiles = 0;
      for (let x=tx-1;x<=tx+1;x++) for (let y=ty-1;y<=ty+1;y++) {
        const tile = get(0,x,y);
        if (!tile) continue;
        tiles++;
        const inView = (x,y) => Math.hypot(tile.originX+x-e,tile.originY+y-n) <= 150;
        former += tile.points.filter(p => p.kind===PT.TREE && p.attr===TREE.JACARANDA && inView(p.x,p.y)).length;
        for (const {model,matrices} of buildProps(tile).instances) {
          if (model!=='jacaranda') continue;
          for (let i=12;i<matrices.length;i+=16) if (inView(matrices[i],-matrices[i+2])) current++;
        }
      }
      if (!tiles) continue;
      assert.ok(current <= 5, camera.name + ' ' + path + ' ' + current);
      context.diagnostic(`${path} ${camera.name}, within 150 m: ${former} baked jacaranda attrs and ${current} Props jacarandas`);
    }
  }
});
