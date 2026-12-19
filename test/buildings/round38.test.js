import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARCH, MAT, ROOF } from '../../shared/enums.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { facadeMapsGLSL } from '../../client/buildings/facade-maps.js';
import { compactDayGLSL, compactFacadeRoof, MID_DISTANCE, MID_WALL, midFacadeGLSL,
  midWallKind } from '../../client/buildings/mid-facade.js';
import { building } from './fixture.js';

test('compact walls preserve distinct plaster, stone and tile identity in the existing stream', () => {
  for (const [material,arch,kind] of [
    [MAT.PLASTER,ARCH.HISTORIC_TOWNHOUSE,MID_WALL.plaster],
    [MAT.GRANITE,ARCH.HISTORIC_TOWNHOUSE,MID_WALL.stone],
    [MAT.SCHIST,ARCH.RURAL_HOUSE,MID_WALL.stone],
    [MAT.AZULEJO,ARCH.TERRACED_HOUSE,MID_WALL.tile],
    [MAT.GRANITE,ARCH.MODERN_APARTMENT,MID_WALL.stone],
    [MAT.PLASTER,ARCH.MODERN_APARTMENT,MID_WALL.apartment],
    [MAT.GLASS,ARCH.MODERN_APARTMENT,MID_WALL.none],
  ]) {
    assert.equal(midWallKind(material,arch),kind);
    const record = building({material,archetype:arch,roofShape:ROOF.NONE,height:15.24});
    const wall = buildBuildings({buildings:[record]}, {detail:0}).find(mesh=>mesh.key==='bld.facade.far');
    assert.deepEqual(Object.keys(wall.attrs).sort(),['aBldLightGrid','aBldLightMetres']);
    const roof = wall.attrs.aBldLightGrid.array[2];
    assert.equal(roof>>>13,kind);
    assert.equal(roof&8191,1524);
  }
  const tall=compactFacadeRoof(184,MID_WALL.stone);
  assert.equal(tall>>>13,MID_WALL.stone);
  assert.ok(Math.abs((7200+((tall&8191)-7200)*60)*.01-184) <= .3);
});

test('mid-range colour preserves the base, cornice and stable bay occupancy without a texture read', () => {
  assert.match(midFacadeGLSL,/vec3 plinth = colour\*mix\(\.61,\.78,stone\)/);
  assert.match(midFacadeGLSL,/vec3 crown = min\(colour\*1\.12/);
  assert.match(compactDayGLSL,/bldRoomHash\(cell,seed,width,false\)/);
  assert.match(compactDayGLSL,/fract\(cell\.y\*\.381966\+seed\)/);
  assert.match(compactDayGLSL,/vec3\(\.106,\.182,\.095\),plant\*base\*top\*resolve/);
  assert.doesNotMatch(compactDayGLSL+midFacadeGLSL,/\btexture\w*\s*\(/);
});

test('mid fade and near material endpoints have no step on a 300 metre dolly', t => {
  assert.match(midFacadeGLSL,new RegExp(`smoothstep\\(${MID_DISTANCE.start}\\.0,${MID_DISTANCE.full}\\.0,distance\\)`));
  const smoothstep=(lo,hi,x)=> {
    const p=Math.min(1,Math.max(0,(x-lo)/(hi-lo)));
    return p*p*(3-2*p);
  };
  const mid=distance=>smoothstep(MID_DISTANCE.start,MID_DISTANCE.full,distance);
  assert.equal(mid(0),0);
  assert.equal(mid(300),1);
  let maxStep=0;
  for (let distance=0;distance<300;++distance) {
    const step=mid(distance+1)-mid(distance);
    assert.ok(step>=0 && step<=.032);
    maxStep=Math.max(maxStep,step);
  }
  for (const [lo,hi] of [[13.5,20.5],[14,24],[36,108]]) {
    assert.match(facadeMapsGLSL,new RegExp(`smoothstep\\(${lo}(?:\\.0)?,${hi}(?:\\.0)?,distance\\)`));
    for (const endpoint of [lo,hi]) {
      const near=distance=>1-smoothstep(lo,hi,distance);
      assert.ok(Math.abs(near(endpoint+.01)-near(endpoint-.01))<.00001);
      assert.ok(Math.abs(mid(endpoint+.01)-mid(endpoint-.01))<.001);
    }
  }
  t.diagnostic(`Largest consecutive 1 m mid-range blend delta is ${maxStep.toFixed(5)}`);
});
