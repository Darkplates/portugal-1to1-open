import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from '../bake.mjs';
import { buildBuildings } from '../../client/buildings/build.js';
import { auditVisibleFacades, facadeIds, instrumentFacade, round24Cameras, round24Sources } from './round24-scene.mjs';
import { cameraCell } from './round22-scene.mjs';
import { assertSouthernWhitewash } from './round30-proof.mjs';

const options = { detail:1, quality:'high', infillPlan:[] };

test('all eight street controls use measured absolute heights', () => {
  assert.equal(round24Cameras.length,8);
  assert.equal(new Set(round24Cameras.map(p => p.name)).size,8);
  for (const pose of round24Cameras) {
    assert.ok(Number.isFinite(pose.h), pose.name);
    assert.equal(pose.eye,undefined,pose.name);
  }
});

test('visible facade colour counts share a denominator and separate wall pigment from decoration', () => {
  const ids = new Map([['120/4',1],['240/8',2],['360/12',3],['480/16',4]]);
  const colour0 = [217,204,192], blue = [54,88,152], ochre = [170,109,42];
  function frame(tag, treatments) {
    const colour = [], mask = [];
    for (const [id, base, casing, field] of treatments) {
      for (const [zone, rgb, pixels] of [[1,base,400],[2,casing,260],[3,field,1000]]) {
        for (let i=0;i<pixels;i++) {
          colour.push(...rgb,32);
          mask.push(id,0,zone,32);
        }
      }
    }
    // A non-facade batch can occlude a front. Its RGB does not carry an ID.
    colour.push(99,55,22,96);
    mask.push(4,0,2,96);
    return { tag, colour:Uint8Array.from(colour), mask:Uint8Array.from(mask) };
  }
  const variants = [
    frame('master',[[1,blue,blue,colour0],[2,ochre,ochre,ochre],[3,blue,blue,colour0]]),
    frame('R23',[[1,colour0,colour0,colour0],[2,ochre,ochre,ochre],[3,blue,blue,colour0]]),
    frame('R24',[[1,blue,blue,colour0],[2,ochre,ochre,ochre]]),
  ];
  const audit = auditVisibleFacades(variants,ids);
  assert.equal(audit.denominator,2);
  assert.deepEqual(audit.byVariant,[
    {tag:'master',base:1,frame:1,both:1}, {tag:'R23',base:0,frame:0,both:0}, {tag:'R24',base:1,frame:1,both:1},
  ]);
  assert.deepEqual(auditVisibleFacades(variants,new Map([...ids].reverse())),audit);
  assert.equal(audit.visible[1].variants[2].base,'none','ochre plaster is not an ochre barra');
});

test('nearby visible wall returns have a stable identity within a building', () => {
  const facade = () => ({ key:'bld.facade', positions:new Float32Array(18),
    normals:Float32Array.of(1,0,0,1,0,0,1,0,0,0,0,-1,0,0,-1,0,0,-1),
    indices:Uint32Array.of(0,1,2,3,4,5), attrs:{} });
  const a = facade(), b = facade(), ids = new Map();
  facadeIds([a],[{id:151,first:0,end:6}],ids);
  b.indices.reverse();
  facadeIds([b],[{id:151,first:0,end:6}],ids);
  assert.deepEqual(a.attrs.aAuditOwner,b.attrs.aAuditOwner);
  assert.deepEqual([...a.attrs.aAuditOwner.array],[1,1,1,2,2,2]);
});

test('the replay uses the real opening mask and keeps the normal colour output', () => {
  const shader = {
    vertexShader:'attribute vec3 aLegacyPaint;\nvoid main() { gl_Position=vec4(0.0); }',
    fragmentShader:'  vec3 paint = vBldColor;\n  result.color = mix(mix(paint, surroundStone, casing), shutter);\n' +
      '  colour = vec4(toSRGB(clamp(diffuseColor.rgb * light, 0.0, 1.0)), surfaceID);',
  };
  instrumentFacade(shader);
  assert.match(shader.vertexShader,/flat varying float vAuditOwner/);
  assert.match(shader.vertexShader,/attribute vec4 aLegacyPaint/);
  assert.match(shader.fragmentShader,/casing - aperture > \.59/);
  assert.match(shader.fragmentShader,/colour = vec4\(toSRGB/);
  assert.match(shader.fragmentShader,/if \(uCapturePaneMask > \.5\)/);
});

const snapshot = process.env.W340_ROUND23;
const hasTiles = existsSync('data/tiles-v10/manifest.json');
test('all eight decoded controls retain every Round 23 mesh, including chimney and eave geometry', {
  skip:!snapshot || !hasTiles,
}, async () => {
  const controls = round24Sources(snapshot);
  let base;
  try { base = (await import(controls.round23('build.js'))).buildBuildings; }
  finally { controls.deregister(); }
  for (const pose of round24Cameras) {
    const {tile,neighbours} = cameraCell(pose);
    const opts = { ...options, neighbours };
    const converted=assertSouthernWhitewash(buildBuildings(tile,opts),base(tile,opts),pose.name);
    assert.equal(converted>0, ['porta-nova-faro','tavira-street'].includes(pose.name),pose.name);
  }
});
