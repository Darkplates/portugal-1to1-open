import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from '../bake.mjs';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { VILLA } from '../../client/buildings/north-fabric.js';
import { NORTH_WALL, surveyPlaces } from '../../client/buildings/regional-roofscapes.js';
import { project } from '../../shared/geo.js';
import { MAT } from '../../shared/enums.js';
import { cameraCell, geometry } from './round22-scene.mjs';

const poses = file => JSON.parse(readFileSync(new URL(file,import.meta.url)));
const round21 = poses('../../tools/qa/cameras/polish-w340-r21.json');
const hasTiles = existsSync('data/tiles-v10/manifest.json');
const reviewed = new Set(['braga-street','barcelos-street','ponte-de-lima-street',
  'guimaraes-outskirts-street','penafiel-street','pacos-de-ferreira-street']);

function wallFinishes(tile, neighbours, regionalRoofscapes) {
  const owners = [];
  const {meshes} = geometry(tile,{neighbours,regionalRoofscapes,historicRowFinishes:false,onGeometry(b,key,start,end) {
    if (key==='bld.facade') owners.push({b,start,end});
  }});
  const wall = meshes.find(m=>m.key==='bld.facade');
  const {aAppearance,aColor,aLegacyPaint,aFinish}=wall.attrs;
  return new Map(owners.map(({b,start,end})=>{
    const palette=new Set();
    let granite=false, painted=false, villa=false;
    for (const v of new Set(wall.indices.subarray(start,end))) {
      const shade=aColor.array.subarray(3*v,3*v+3);
      const legacy=aLegacyPaint.array.subarray(3*v,3*v+3);
      const [profile,finish,motif,wallWord]=aAppearance.array.subarray(4*v,4*v+4);
      const code=aFinish.array[v], material=code>=208 ? code&15 : code;
      const axis=wall.normals.subarray(3*v,3*v+3);
      granite ||= Boolean(wallWord&NORTH_WALL);
      villa ||= code===VILLA;
      painted ||= !((motif>>10)===8) && (code===VILLA || material===MAT.PLASTER ||
        material===MAT.AZULEJO || Boolean(wallWord&7) || Boolean(finish&256));
      palette.add([axis,code,shade,legacy,profile,motif,wallWord&7].join('|'));
    }
    return [b.id,{b,palette:[...palette].sort(),granite,painted,villa}];
  }));
}

test('Minho keeps existing render and ceramic finishes per face while retaining granite on lower storeys', {skip:!hasTiles}, t => {
  let restoredVilla=0, protectedOneStorey=0;
  for (const camera of round21.filter(p=>reviewed.has(p.name))) {
    const {tile,neighbours,cell}=cameraCell(camera);
    const before=wallFinishes(tile,neighbours,false);
    const after=wallFinishes(tile,neighbours,true);
    let preserved=0, granite=0, split=0;
    for (const [id,wall] of after) {
      const prior=before.get(id);
      if (!prior) continue;
      granite+=Number(wall.granite);
      if (!prior.painted) {
        split+=Number(wall.granite && wall.painted);
        continue;
      }
      assert.deepEqual(wall.palette,prior.palette,`${camera.name} footprint ${id}`);
      preserved++;
      restoredVilla+=Number(wall.villa && wall.granite);
      if (wall.b.levels===1) {
        assert.equal(wall.granite,false,`${camera.name} single-storey footprint ${id}`);
        protectedOneStorey++;
      }
    }
    assert.ok(preserved>0 && granite>0,camera.name);
    if (['barcelos-street','ponte-de-lima-street','penafiel-street'].includes(camera.name))
      assert.ok(split>0,camera.name+' retains its plastered upper storeys over granite');
    t.diagnostic(`${camera.name} ${cell}, ${preserved} painted facades preserved, ${granite} granite marks, ${split} masonry-to-plaster finishes kept`);
  }
  assert.ok(restoredVilla>0 && protectedOneStorey>0);
});

test('the existing Fafe pose and all eight surrounding cells are outside the Round 21 finish', {skip:!hasTiles}, () => {
  const p=poses('../../tools/qa/cameras/polish-w340-r3.json').find(p=>p.name==='minho-fafe');
  const [e,n]=project(0,p.lon,p.lat);
  assert.ok(surveyPlaces.filter(s=>!s.metro).every(s=>Math.hypot(s.e-e,s.n-n)>s.reach));
  const {tile,neighbours}=cameraCell(p);
  const sources=[tile,...neighbours.map(t=>styleRuralBuildings(t))];
  assert.equal(sources.length,9);
  for (const source of sources) {
    const nearby=sources.filter(t=>t!==source);
    const off=geometry(source,{neighbours:nearby,regionalRoofscapes:false,historicRowFinishes:false});
    const on=geometry(source,{neighbours:nearby,historicRowFinishes:false});
    assert.deepEqual(on,off,`Fafe cell ${source.x}/${source.y}`);
  }
});
