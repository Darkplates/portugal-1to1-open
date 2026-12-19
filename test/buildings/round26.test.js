import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { buildBuildings } from '../../client/buildings/build.js';
import { facadeReliefDimensions, MAX_RELIEF_TRIANGLES, MAX_RELIEF_VERTICES, RELIEF_BACK, RELIEF_SOLID } from '../../client/buildings/facade-relief.js';
import { facadeBayState, facadeSurfacesGLSL, facadeWeatherProfiles } from '../../client/buildings/facade-surfaces.js';
import { auditThree } from '../../client/render/program-audit.mjs';
import { ARCH, BF, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { building, sizes } from './fixture.js';
import { round26Cameras, surfaceScene } from './round26-scene.mjs';

// The relief cornice pinned here yields to wall trim (wall-trim.js, covered by
// wall-trim.test.js) where the trim claims a wall, so these pins build without it.
globalThis.PORTUGAL_WALL_TRIM = 0;

const opts = { detail:2, quality:'high', infillPlan:[], detailCenter:[6,-8] };
const facade = meshes => meshes.find(mesh=>mesh.key==='bld.facade');
function row(style, extra = {}) {
  const b = building({ style, archetype:ARCH.TERRACED_HOUSE, material:MAT.PLASTER,
    roofShape:ROOF.FLAT, roofHeight:0, groundZ:0, baseZ:0, flags:BF.HAS_SHOPS, height:8, levels:2,
    ring:Float32Array.of(0,0,9,0,9,9,0,9), ...extra });
  return { zone:0, x:0, y:0, level:0, size:512, originX:0, originY:0, buildings:[b], roads:[], points:[] };
}

test('facade materials enable regional paint weathering with depth and footprint fade', async () => {
  const hooks = registerHooks({ resolve(specifier,ctx,next) {
    return specifier === 'three' ? {url:'data:text/javascript,export%20%7B%7D',shortCircuit:true} : next(specifier,ctx);
  } });
  try {
    const {createBuildingMaterials} = await import('../../client/buildings/materials.js');
    const make = settings => createBuildingMaterials({THREE:auditThree,settings});
    const shader = (materials, key) => {
      const source = {vertexShader:'',fragmentShader:'#include <color_fragment>\n#include <emissivemap_fragment>',uniforms:{}};
      materials[key].onBeforeCompile(source);
      return source;
    };
    const materials = make();
    const wall = shader(materials,'bld.facade');
    assert.equal(wall.uniforms.uBldWeather.value,1);
    assert.equal(wall.uniforms.uBldOccupants.value,1);
    const off = shader(make({buildingWeathering:false,buildingOccupants:false}),'bld.facade');
    assert.equal(off.uniforms.uBldWeather.value,0);
    assert.equal(off.uniforms.uBldOccupants.value,0);
    assert.ok(facadeWeatherProfiles[STYLE.LISBOA_ALFAMA_MOURARIA][0] > facadeWeatherProfiles[STYLE.LISBOA_AVENIDAS][0]*2);
    assert.ok(facadeWeatherProfiles[STYLE.PORTO_HISTORIC][2] > facadeWeatherProfiles[STYLE.ALGARVE][2]*2);
    assert.ok(facadeWeatherProfiles[STYLE.ALENTEJO_WHITE][1] > facadeWeatherProfiles[STYLE.ALENTEJO_WHITE][0]*3);
    for (const style of Object.keys(facadeWeatherProfiles))
      assert.match(wall.vertexShader,new RegExp(`if \\(style == ${style}\\) return vec4`));
    assert.match(wall.fragmentShader,/vec4 climate = vBldClimate/);
    assert.match(wall.fragmentShader,/gl_FragCoord\.w/);
    assert.match(wall.fragmentShader,/smoothstep\(\.16, \.69, max\(footprint\.x, footprint\.y\)\)/);
    assert.match(wall.fragmentShader,/mix\(\.30, 1\.20,/);
    assert.match(wall.fragmentShader,/bldDressedStone\(vBldMetres,stoneSize/);
    assert.match(wall.fragmentShader,/totalEmissiveRadiance \+= bld\.emission/);
    const glass = shader(materials,'bld.glass').fragmentShader;
    assert.match(glass,/^#define BLD_CURTAIN/);
    assert.match(facadeSurfacesGLSL.settings,/#ifndef BLD_CURTAIN/);
    assert.match(facadeSurfacesGLSL.occupants,/#ifndef BLD_CURTAIN/);
    assert.doesNotMatch(facadeSurfacesGLSL.occupants+facadeSurfacesGLSL.opening,/result\.(?:glazing|emission)\s*[*+]?=/);
  } finally { hooks.deregister(); }
});

test('Detail 2 has style-sized physical recesses and a projecting cornice with stable window UVs', () => {
  for (const style of [STYLE.LISBOA_BAIXA_CHIADO, STYLE.ALGARVE, STYLE.LISBOA_AVENIDAS]) {
    const tile = row(style);
    const far = buildBuildings(tile,{...opts,detail:1});
    const old = buildBuildings(tile,{...opts,facadeRelief:false});
    const current = buildBuildings(tile,opts);
    assert.deepEqual(buildBuildings(tile,{...opts,detail:1,facadeRelief:false}),far);
    assert.deepEqual(buildBuildings(tile,opts),current);
    assert.deepEqual(current.map(mesh=>mesh.key),old.map(mesh=>mesh.key));
    assert.ok(sizes(current).triangles>sizes(old).triangles);
    const {reveal,cornice} = facadeReliefDimensions(style,ARCH.TERRACED_HOUSE);
    const mesh = facade(current), words = mesh.attrs.aAppearance.array;
    const backing=[], solid=[];
    for (const i of new Set(mesh.indices)) {
      const word = words[i*4];
      if (word & RELIEF_BACK) backing.push(i);
      if (word & RELIEF_SOLID) solid.push(i);
    }
    assert.ok(backing.length>0,style);
    assert.ok(backing.every(i=>Math.abs(mesh.positions[3*i+2]+reveal)<.00001),style);
    assert.ok(backing.every(i=>Math.abs(mesh.positions[3*i]-mesh.uvs[2*i])<.00001 &&
      Math.abs(mesh.positions[3*i+1]-mesh.uvs[2*i+1])<.00001),style);
    assert.ok(backing.some(i=>mesh.uvs[2*i+1]<.3),`${style} shop or door threshold`);
    assert.ok(solid.some(i=>Math.abs(mesh.positions[3*i+2]-cornice)<.00001),style);
    for (const i of mesh.indices) assert.ok(i<mesh.positions.length/3,style);
    assert.deepEqual(buildBuildings(tile,{...opts,detailRadius:1}),buildBuildings(tile,{...opts,detailRadius:1,facadeRelief:false}));
  }
});

test('modern bay choices vary by floor, width and owner with repeatable results', () => {
  const states = (seed,width) => Array.from({length:5},(_,i)=>
    Array.from({length:9},(_,j)=>facadeBayState(seed,j,i+1,width)));
  const a = states(9346,23.18);
  assert.deepEqual(a,states(9346,23.18));
  assert.notDeepEqual(a,states(9347,23.18));
  assert.notDeepEqual(a,states(9346,21.18));
  assert.equal(new Set(a.flat().map(x=>x.kind)).size,45);
  for (const state of a.flat()) assert.ok(state.kind>=0 && state.kind<1 && state.variation>=0 && state.variation<1);
  assert.match(facadeSurfacesGLSL.occupants,/bldFacadeBayState\(vBldIdentity\.z,column,row,wallWidth\)/);
  assert.match(facadeSurfacesGLSL.occupants,/\bblind\b[\s\S]*\blouvers\b[\s\S]*\bcasingAC\b[\s\S]*\blinen\b[\s\S]*\bkick\b/);
});

test('the 15 architect poses retain material batches and fit the Detail 2 cell limits', {
  skip:!existsSync('data/tiles-v10/manifest.json'),
}, t => {
  assert.equal(round26Cameras.length,15);
  for (const camera of round26Cameras) {
    const {e,n,tiles,owner} = surfaceScene(camera);
    const options = {...opts, detailCenter:[e-owner.originX,n-owner.originY], neighbours:tiles.filter(tile=>tile!==owner)};
    const original = buildBuildings(owner,{...options,facadeRelief:false});
    const revised = buildBuildings(owner,options);
    const a=sizes(original), b=sizes(revised);
    assert.deepEqual(revised.map(mesh=>mesh.key),original.map(mesh=>mesh.key),camera.name);
    assert.ok(b.triangles-a.triangles<=MAX_RELIEF_TRIANGLES,camera.name);
    const vertices=((facade(revised)?.positions.length ?? 0)-(facade(original)?.positions.length ?? 0))/3;
    assert.ok(vertices<=MAX_RELIEF_VERTICES,camera.name);
    assert.equal(b.bytes-a.bytes,vertices*74+(b.triangles-a.triangles)*12,camera.name);
    t.diagnostic(JSON.stringify({name:camera.name,before:a,after:b,vertices}));
  }
});
