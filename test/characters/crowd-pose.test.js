import assert from 'node:assert/strict';
import test from 'node:test';
import { HAIRSTYLES, OUTFITS, WARDROBES } from '../../client/characters/appearance.js';
import { crowdLook, DRESS, SHOE_SHIFT } from '../../client/life/appearance.js';
import { crowdFeet, crowdHipDrop, HIP, STANCE } from '../../client/life/crowd-gait.js';
import { crowdGeometry } from '../../client/life/crowd-geometry.js';
import { THREE } from '../life/three.mjs';
import { compileCrowdPose } from './crowd-pose-cpu.mjs';

const tau = 2 * Math.PI;
const phases = 32;
const walkPhases = 64;
const tallest = 208 / 180;
const lods = ['walkerNear', 'walkerMid'];
const modes = ['walk', 'idle', 'standing', 'sitting'];
const outfitCases = [
  ...OUTFITS.map((outfit, index) => ({ name: outfit.name, outfit, value: { outfit: index } })),
  ...Object.entries(WARDROBES).map(([name, outfit]) => ({ name, outfit, value: { wardrobe: name } })),
].flatMap(({ name, outfit, value }) => outfit.upper === 'jacket'
  ? [[name, value], [name + ' (winter)', { ...value, cold: true }]] : [[name, value]]);

function vertices(lod) {
  const { position, lifePartData } = crowdGeometry(THREE, lod).attributes;
  return Array.from({ length: position.count }, (_, i) => ({
    i, bind: Array.from(position.array.subarray(i * 3, i * 3 + 3)),
    part: Array.from(lifePartData.array.subarray(i * 4, i * 4 + 4)),
  }));
}

function activeFor({ part: [tint, , style] }, hair, shape) {
  if (tint === 3) return style === hair || style === (hair < 4 ? 8 : 9);
  if (tint === 5) return (shape & 8) !== 0;
  if (tint === 16) return (shape & 1024) !== 0;
  if (tint === 17) return (shape & 2) !== 0;
  return true;
}

function pose(look, frame, mode, phase) {
  const feet = new Float32Array(4);
  const cycle = mode === 'walk' ? crowdFeet(phase * tau, look.width, feet) : 0;
  const seed = frame / 16;
  let motion = cycle, bob = 0, time = 0;
  if (mode === 'walk') bob = crowdHipDrop(cycle, feet);
  if (mode === 'idle' || mode === 'standing') {
    motion = -1 - seed;
    if (mode === 'idle') time = phase * (9 - 5 * seed);
  }
  if (mode === 'sitting') {
    motion = -2;
    bob = (.45 + .04 - .022) / look.stature - HIP;
    feet[1] = feet[3] = -.39 / look.width;
  }
  return {
    lifeWalk: [Math.fround(motion), Math.fround(bob), 0],
    lifeLook: [look.packedShape, look.bottom, look.hair, look.packedStyle],
    lifeFeet: feet,
    lifeRain: [0, 0, 0, 0],
    lifeUmbrellaOpen: 0,
    lifeCrowdTime: Math.fround(time),
  };
}

function scaled([x, y, z], width, stature) {
  return [x * width, y * stature, z * width];
}

function record(maximum, value, label) {
  if (value > maximum.value) Object.assign(maximum, { value, label });
}

test('crowd poses keep hands, motion and bounds within their limits for every outfit, frame and hairstyle', t => {
  const compile = compileCrowdPose();
  const maxima = Object.fromEntries(['reach', 'step', 'swing', 'radius', 'forearm'].map(key => [key, { value: 0 }]));
  let poses = 0, evaluated = 0, vertexEvaluations = 0;
  for (const lod of lods) {
    const mesh = vertices(lod);
    for (let frame = 0; frame < 16; frame++) for (let hair = 0; hair < HAIRSTYLES.length; hair++) {
      const checked = new Set();
      for (const [outfit, value] of outfitCases) {
        const look = crowdLook({ ...value, frame, hair, build: 31, height: 145 });
        poses += walkPhases + (modes.length - 1) * phases;
        // Swatches, shoe colours, and dress trim change only the fragment colour.
        const shape = look.shape & ~(3 * SHOE_SHIFT | DRESS);
        if (checked.has(shape)) continue;
        checked.add(shape);
        const active = mesh.filter(vertex => activeFor(vertex, hair, shape));
        const collapsed = compile(pose(look, frame, 'standing', 0));
        for (const vertex of mesh) {
          if (activeFor(vertex, hair, shape)) continue;
          assert.deepEqual(collapsed(vertex.bind.slice(), vertex.part), [0, 0, 0]);
        }
        for (const mode of modes) {
          let previous;
          // Static standing and seated inputs have exactly the same pose at all phases.
          const samples = mode === 'walk' ? walkPhases : mode === 'idle' ? phases : 1;
          for (let sample = 0; sample < samples + Number(mode === 'walk'); sample++) {
            const phase = sample % samples / samples;
            const instance = pose(look, frame, mode, phase);
            const deform = compile(instance);
            const label = `${lod}, ${outfit}, frame ${frame}, hair ${hair}, ${mode} phase ${phase}`;
            const shoulders = [-3, 3].map(joint => {
              const vertex = active.find(({ part }) => part[0] === -2 && part[1] === joint);
              const [, , x, y] = vertex.part;
              if (mode === 'walk') {
                const elbow = scaled(deform([Math.sign(joint) * .210, 1.17, .015], vertex.part), look.width, look.stature);
                const wrist = scaled(deform([Math.sign(joint) * .215, 1.009, .004], vertex.part), look.width, look.stature);
                const angle = Math.atan2(Math.hypot(wrist[0] - elbow[0], wrist[2] - elbow[2]), elbow[1] - wrist[1]);
                record(maxima.forearm, angle * 180 / Math.PI, label + `, arm ${joint}`);
              }
              return scaled(deform([x, y, 0], [4, joint, x, y]), look.width, look.stature);
            });
            const pelvis = scaled(deform([0, HIP, 0], [0, 0, 0, 0]), look.width, look.stature);
            let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
            const current = [];
            for (const { i, bind, part } of active) {
              const v = scaled(deform(bind.slice(), part), look.width, look.stature);
              current[i] = v;
              const [x, y, z] = v;
              if (!Number.isFinite(x + y + z)) assert.fail(`${label}: non-finite vertex ${i}`);
              if (x === 0 && y === 0 && z === 0) assert.fail(`${label}: visible vertex ${i} collapsed`);
              const [tint, joint] = part;
              if (tint === -2) {
                const shoulder = shoulders[Number(joint > 0)];
                record(maxima.reach, Math.hypot(x - shoulder[0], y - shoulder[1], z - shoulder[2]) / look.stature, label);
              }
              if (previous) {
                const before = previous[i];
                const delta = Math.hypot(x - before[0], (y - before[1]) * tallest / look.stature, z - before[2]);
                const lastPhase = (sample - 1) / samples;
                const offset = joint < 0 ? 0 : .5;
                const swinging = mode === 'walk' && [1, 2].includes(Math.abs(joint)) &&
                  ((phase + offset) % 1 > STANCE || (lastPhase + offset) % 1 > STANCE);
                const maximum = swinging ? maxima.swing : maxima.step;
                if (delta > maximum.value) record(maximum, delta, label + `, vertex ${i} tint ${tint} joint ${joint}`);
              }
              minX = Math.min(minX, x - pelvis[0]);
              maxX = Math.max(maxX, x - pelvis[0]);
              minZ = Math.min(minZ, z - pelvis[2]);
              maxZ = Math.max(maxZ, z - pelvis[2]);
            }
            record(maxima.radius, Math.hypot(Math.max(-minX, maxX), Math.max(-minZ, maxZ)), label);
            previous = current;
            evaluated++;
            vertexEvaluations += active.length;
          }
        }
      }
    }
  }
  for (const [name, { value, label }] of Object.entries(maxima)) {
    t.diagnostic(`${name}: ${value.toFixed(5)} ${name === 'forearm' ? 'degrees from vertical' : 'm'} (${label})`);
  }
  t.diagnostic(`${outfitCases.length} outfit variants × 16 frames × 8 hairstyles × (${walkPhases} walk + ${phases} each idle, standing, sitting) × 2 LODs = ${poses} samples, ${evaluated} evaluated poses including walk wrap, ${vertexEvaluations} active vertex evaluations`);
  for (const [name, limit] of Object.entries({ reach: .80, step: .05, swing: .12, radius: .90, forearm: 55 })) {
    const { value, label } = maxima[name];
    assert.ok(value <= limit, `${label}: ${name} = ${value} exceeds ${limit}`);
  }
});
