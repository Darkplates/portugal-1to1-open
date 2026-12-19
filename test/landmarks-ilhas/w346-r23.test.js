import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { repaired } from './w346-r24-footings.mjs';
import { rampartSurveys } from '../../client/landmarks/ilhas/rampart-surveys.js';
import { coursedSites, coursedStoneMipmaps } from '../../client/landmarks/ilhas/coursed-stone.js';
import { islandMaterials } from '../../client/landmarks/ilhas/materials.js';
import { srgbToLinear, linearToSrgb } from '../../client/landmarks/stone-texture.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { approachEvidence } from './w346-r23-approaches.mjs';
import { collect, presets } from './w346-r23-counts.mjs';
import { THREE } from './three-fixture.mjs';
import { partsFor } from '../landmarks/elevations.mjs';
import { heightOn } from './evidence.mjs';
import { layouts as early } from '../../client/landmarks/ilhas/survey-layouts.js';
import { layouts as four } from '../../client/landmarks/ilhas/wave4-layouts.js';
import { layouts as eight } from '../../client/landmarks/ilhas/wave8-survey.js';
import { edgeFrame } from '../../client/landmarks/ilhas/civic.js';

const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const baseline = read('./w346-r23-baseline.json');

test('Basalt has staggered joints, lighter lime and a complete linear-light mip chain', () => {
  const levels = coursedStoneMipmaps('basalt');
  assert.equal(levels, coursedStoneMipmaps('basalt'));
  assert.deepEqual(levels.map(({ width, height }) => width === height && width),
    [256, 128, 64, 32, 16, 8, 4, 2, 1]);
  const { data, width } = levels[0];
  const row = y => Array.from({ length: width }, (_, x) => data[(y * width + x) * 4]);
  const average = values => values.reduce((a, b) => a + b, 0) / values.length;
  assert.ok(average(row(0)) - average(row(21)) > 20, 'light mortar in a horizontal bed');
  const heads = row(21).flatMap((v, x) => v > 138 ? [x] : []);
  assert.ok(heads.length >= 5 && heads.length <= 20, 'stone-width heads in one course');
  assert.ok(heads.every(x => row(64)[x] < 139), 'heads terminate at the adjacent course');
  const expected = linearToSrgb(average(Array.from({length: width ** 2},(_,i)=>srgbToLinear(data[i*4]))));
  assert.ok(Math.abs(levels.at(-1).data[0] - expected) < 1);
  assert.notDeepEqual(levels[0].data, coursedStoneMipmaps('cantaria')[0].data);
  assert.ok(average(coursedStoneMipmaps('limewash')[0].data) > average(data) + 60);
});

test('Coursed materials share maps, preserve lighting and project in world metres', () => {
  const TextureTHREE = { ...THREE, DataTexture: class {
    constructor(data, width, height) { this.image = { data, width, height }; }
    dispose() { this.disposed = true; }
  } };
  const uniforms = { uNight: { value: .4 }, uWetness: { value: .7 } };
  const shader = {
    uniforms: {},
    vertexShader: '#include <defaultnormal_vertex>\n#include <project_vertex>\n#include <clipping_planes_vertex>',
    fragmentShader: '#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <emissivemap_fragment>',
  };
  const { basalt } = islandMaterials({THREE:TextureTHREE,uniforms}, ['basalt'], 2, 'fort', {}, 'forte-de-sao-bras');
  const { basalt: repeat } = islandMaterials({THREE:TextureTHREE,uniforms}, ['basalt'], 2, 'fort', {}, 'fortaleza-do-pico');
  assert.equal(basalt.map, repeat.map);
  assert.match(basalt.customProgramCacheKey(), /\|ilhas-coursed-stone-v1$/);
  basalt.onBeforeCompile(shader);
  assert.equal(shader.uniforms.uLandmarkNight, uniforms.uNight);
  assert.equal(shader.uniforms.uIslandWetness, uniforms.uWetness);
  assert.deepEqual(shader.uniforms.uIlhasStoneRepeat.value, { x: 4.7, y: 2.58 });
  assert.match(shader.vertexShader, /instanceMatrix \* landmarkPosition/);
  assert.match(shader.vertexShader, /flat varying vec3 vIlhasStoneProjection/);
  assert.match(shader.vertexShader, /vec2\(stoneNormal.z, -stoneNormal.x\)/);
  assert.match(shader.fragmentShader, /vec3\(0.0, vIlhasStoneProjection.z, vIlhasStoneProjection.z - 1.0\)/);
  assert.match(shader.fragmentShader, /textureGrad\(map, stoneUV, stoneDu, stoneDv\)/);
  assert.match(shader.fragmentShader, /mix\(diffuseColor.rgb \* stone.rgb, dressed, quoin\)/);
  basalt.map.dispose();
  basalt.dispose();
  assert.ok(!repeat.map.disposed);
  repeat.dispose();
  assert.ok(repeat.map.disposed);
});

test('Quoins use interpolated distances on major fort corners', () => {
  for (const id of ['forte-de-sao-bras','palacio-de-sao-lourenco','fortaleza-do-pico',
    'forte-de-nossa-senhora-do-amparo','fortaleza-de-sao-tiago','forte-de-santa-cruz-horta','se-do-funchal']) {
    const model=createLandmark(id,{THREE,settings:{quality:'high'}},0);
    try {
      const corners=[];
      model.traverse(mesh=>{
        const attribute=mesh.geometry?.attributes.islandStoneCorner;
        if(!attribute)return;
        assert.equal(attribute.itemSize,2,id);
        assert.equal(attribute.count,mesh.geometry.attributes.position.count,id);
        for(const v of attribute.array) corners.push(v);
      });
      assert.ok(corners.some(v=>Math.abs(v)<.001) && corners.some(v=>v>1&&v<100),id);
      assert.ok(corners.every(Number.isFinite),id);
    } finally {disposeLandmark(model);}
  }
});

test('Triangle and draw counts do not increase and geometry is repeatable', () => {
  const after = collect(Object.keys(baseline));
  for (const [id, before] of Object.entries(baseline)) {
    for (const quality of presets) {
      for (const [tier, old] of before[quality].entries()) {
        const {triangles,draws,slots,digest}=after[id][quality][tier];
        assert.ok(triangles<=old.triangles && draws<=old.draws,id+' '+quality+' '+tier);
        assert.deepEqual(slots,old.slots,id);
        if (!repaired.includes(id)) {
          assert.equal(digest,old.digest,id+' position stream');
        }
      }
    }
  }
  assert.deepEqual(collect(Object.keys(coursedSites)), Object.fromEntries(
    Object.keys(coursedSites).map(id=>[id,after[id]])));
});

test('Each changed landmark has a street-level view of coursed masonry', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const poses=validateCameras(read('../../tools/qa/cameras/polish-w346-r23.json'),{complete:true});
  assert.deepEqual(poses.map(c=>c.name),Object.keys(coursedSites));
  for(const pose of poses) {
    // The rebased Santa Maria stage remains within the original framing.
    const aim=pose.name==='forte-de-sao-bras-santa-maria'
      ? {...pose,target:{...pose.target,h:pose.target.h+1.91}} : pose;
    const {height,distance,road,clean,proof,wall,targetClear,fraction}=approachEvidence(aim);
    assert.ok(clean && proof && wall && targetClear,pose.name);
    assert.ok(Math.abs(height-1.65)<.002 && distance>=16 && distance<42,pose.name);
    assert.ok(road<1 && fraction>.99 && fraction<1.001,pose.name);
  }
});

test('The three exposed ramparts leave their crenellations on the outer side of a clear walk', () => {
  const cases=[
    ['fortaleza-do-monte-brasil',rampartSurveys['fortaleza-do-monte-brasil'][0].path,1.65,10,1,
      rampartSurveys['fortaleza-do-monte-brasil'][0].path.findIndex(([x,z])=>x===105.35 && z===-36.51)],
    ['forte-de-sao-bras-santa-maria',rampartSurveys['forte-de-sao-bras-santa-maria'][0].path,.575,3.55,-1,0],
  ];
  for (const [id,path,width,height,outer,index] of cases) {
    const model=createLandmark(id,{THREE,settings:{quality:'high'}},0);
    try {
      const parts=partsFor(model,false);
      const normal=(a,b)=>{
        const x=b[0]-a[0],z=b[1]-a[1],d=Math.hypot(x,z);
        return [-z/d,x/d];
      };
      const offset=(i,side)=>{
        const p=path[i];
        const previous=i>0?normal(path[i-1],p):normal(p,path[i+1]);
        const after=i+1<path.length?normal(p,path[i+1]):previous;
        const x=previous[0]+after[0],z=previous[1]+after[1],d=Math.hypot(x,z);
        return [p[0]+side*width*x/d,p[1]+side*width*z/d];
      };
      const [x,z,y]=path[index],[u,v,h]=path[index+1],length=Math.hypot(u-x,v-z);
      const t=.39/Math.max(1,Math.round(length/6)), grade=y+(h-y)*t;
      const hit=side=>{
        const a=offset(index,side), b=offset(index+1,side);
        return heightOn(parts,a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]));
      };
      assert.ok(Math.abs(hit(outer*.51)-(grade+height-.6))<.003,id+' merlon');
      assert.ok(Math.abs(hit(-outer*.51)-(grade+height-1.52))<.003,id+' walk');
    } finally {disposeLandmark(model);}
  }
  const id='forte-de-santa-cruz-horta', ring=eight[id].parts.rampart.rings[0];
  const model=createLandmark(id,{THREE,settings:{quality:'high'}},0);
  try {
    const parts=partsFor(model,false),axis=edgeFrame(ring,12,13);
    const count=Math.floor(axis.w/9.25), u=axis.w*(.5/count-.5);
    const hit=(x,d)=>{
      const [e,,n]=axis.at(x,0,-d);
      return heightOn(parts,e,n);
    };
    assert.ok(Math.abs(hit(u,.12)-1.65)<.002,'seaward merlon');
    assert.ok(Math.abs(hit(u,.92)-1.13)<.002,'landward wall-walk');
    assert.ok(Math.abs(hit(u+.36*axis.w/count,.12)-1.13)<.002,'open embrasure');
  } finally {disposeLandmark(model);}
});
