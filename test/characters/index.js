import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { buildRoads } from '../../client/ground/roads.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { appearanceForPlayer, decodeAppearance, encodeAppearance, FACE_SHAPES, HAIRSTYLES, OUTFITS,
  normalizeAppearance, seededAppearance } from '../../client/characters/appearance.js';
import { lookAngles, newMotion, playEmote, solveTwoBone, stepMotion } from '../../client/characters/animation.js';
import { buildHumanoid } from '../../client/characters/geometry.js';
import { createGroundProbe, indexWalkSurfaces, raycastDown } from '../../client/characters/ground.js';
import { createHeroCast, HEROES } from '../../client/characters/heroes.js';
import { bakeImpostor, impostorView } from '../../client/characters/impostor.js';
import { Character, selectLod } from '../../client/characters/model.js';
import plugin, { cameraClearance, createCharactersService } from '../../client/characters/plugin.js';
import * as THREE from './three-double.js';
import './wave5.test.js';

const delta = (a, b) => Math.hypot(...a.map((value, i) => value - b[i]));
const close = (actual, expected, tolerance = 1e-6) => {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} ≉ ${expected}`);
};
const settle = (motion, input, frames = 65) => {
  let pose;
  for (let i = 0; i < frames; i++) pose = stepMotion(motion, 1 / 60, input);
  return pose;
};

test('appearance round-trips all 4096 seeds in a bounded canonical hello code', () => {
  const seen = new Set();
  for (let seed = 0; seed < 4096; seed++) {
    const appearance = seededAppearance(seed, seed % OUTFITS.length);
    const code = encodeAppearance(appearance);
    assert.match(code, /^p1[A-Za-z0-9_-]{8}$/);
    assert.deepEqual(decodeAppearance(code), appearance);
    seen.add(code);
  }
  assert.equal(seen.size, 4096);
  const bounds = {
    seed: -1, height: 208, build: 31, age: 31, frame: 15, face: 5, skin: 7, hair: 7, hairColor: 7, outfit: 10,
  };
  assert.deepEqual(decodeAppearance(encodeAppearance(bounds)), normalizeAppearance(bounds));
  assert.equal(normalizeAppearance({ height: NaN }).height, 174);
  for (const invalid of ['', 'p1AAAAAAAA\n', 'p1_______w', 'p1AAAAAAAAA', 'p2AAAAAAAA', 'p1$$$$$$$$', null, { appearance: 4 }]) {
    assert.equal(decodeAppearance(invalid), null);
  }
  assert.deepEqual(appearanceForPlayer('player-1', undefined), appearanceForPlayer('player-1', 'invalid'));
  assert.notDeepEqual(appearanceForPlayer('player-1'), appearanceForPlayer('player-2'));
});

test('all outfit and hairstyle combinations provide finite, weighted and nondegenerate indexed meshes', () => {
  let maxNear = 0, maxMid = 0;
  for (let outfit = 0; outfit < OUTFITS.length; outfit++) {
    for (let hair = 0; hair < HAIRSTYLES.length; hair++) {
      const appearance = {
        ...seededAppearance(149 + outfit, outfit), hair, frame: hair % 2 ? 0 : 15,
        face: (outfit + hair) % FACE_SHAPES.length, height: hair % 2 ? 145 : 208,
        build: hair % 2 ? 0 : 31, age: hair % 2 ? 31 : 0,
      };
      const near = buildHumanoid(appearance), mid = buildHumanoid(appearance, 'mid');
      maxNear = Math.max(maxNear, near.indices.length / 3);
      maxMid = Math.max(maxMid, mid.indices.length / 3);
      assert.ok(near.indices.length / 3 <= 8000);
      assert.ok(mid.indices.length / near.indices.length < 0.53);
      assert.deepEqual(near.bones, mid.bones);
      assert.equal(near.bones.length, 18);
      for (const { positions, indices, colors, skinWeight, skinIndex, bones } of [near, mid]) {
        assert.equal(colors.length, positions.length);
        assert.ok(positions.every(Number.isFinite));
        assert.ok(colors.every(value => value >= 0 && value <= 1));
        assert.equal(skinWeight.length, positions.length / 3 * 4);
        for (let i = 0; i < skinWeight.length; i += 4) {
          close(skinWeight[i] + skinWeight[i + 1] + skinWeight[i + 2] + skinWeight[i + 3], 1);
        }
        assert.ok(skinIndex.every(value => value < bones.length));
        assert.ok(indices.every(value => value < positions.length / 3));
        for (let i = 0; i < indices.length; i += 3) {
          const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
          const u = [positions[b] - positions[a], positions[b + 1] - positions[a + 1], positions[b + 2] - positions[a + 2]];
          const v = [positions[c] - positions[a], positions[c + 1] - positions[a + 1], positions[c + 2] - positions[a + 2]];
          assert.ok(Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) > 1e-10);
        }
      }
    }
  }
  assert.deepEqual(buildHumanoid(seededAppearance(24)), buildHumanoid(seededAppearance(24)));
  console.log(`Geometry variants: 88; maximum near ${maxNear} triangles, maximum mid ${maxMid} triangles`);
});

test('impostor bakes bounded alpha silhouettes from different sides', () => {
  const appearance = seededAppearance(131, 7);
  const source = buildHumanoid(appearance, 'mid');
  const image = bakeImpostor(source, appearance.height / 100);
  assert.equal(image.pixels.byteLength, 32_768);
  const sides = [[], [], [], []];
  for (let i = 0; i < image.pixels.length; i += 4) {
    const x = i / 4 % image.width;
    sides[Math.floor(x / 32)].push(image.pixels[i + 3]);
  }
  for (const side of sides) {
    const opaque = side.filter(a => a === 255).length;
    assert.ok(opaque > 150 && opaque < 700);
  }
  assert.notDeepEqual(sides[0], sides[1]);
  assert.deepEqual([impostorView(0, -1), impostorView(1, 0), impostorView(0, 1), impostorView(-1, 0)], [0, 1, 2, 3]);
  assert.deepEqual(image, bakeImpostor(source, appearance.height / 100));
});

test('continuous gait blends speed and turn, and transitions through jump, fall, land and sit', () => {
  const motion = newMotion();
  const modes = [[0, 'idle'], [1.4, 'walk'], [3.8, 'run'], [6, 'sprint']];
  for (const [speed, label] of modes) assert.equal(settle(motion, { speed }).label, label);
  assert.equal(settle(motion, { speed: 0, turn: 2 }).label, 'turn');
  assert.equal(settle(motion, { grounded: false, verticalSpeed: 3.2 }, 9).label, 'jump');
  assert.equal(settle(motion, { grounded: false, verticalSpeed: -4.7 }, 12).label, 'fall');
  assert.equal(stepMotion(motion, 1 / 60).label, 'land');
  assert.equal(settle(motion, { sit: true }).label, 'sit');
  assert.equal(settle(motion, { speed: NaN }).label, 'idle');
});

test('wave and point have a timed blend, leave the other arm available and return to idle', () => {
  const motion = newMotion();
  assert.equal(playEmote(motion, 'unknown'), false);
  assert.equal(playEmote(motion, 'wave'), true);
  const wave = settle(motion, {}, 30);
  assert.ok(Math.abs(wave.arms[1].spread) > 1.5);
  assert.ok(Math.abs(wave.arms[0].spread) < 0.2);
  settle(motion, {}, 100);
  assert.equal(motion.emote, '');
  assert.equal(playEmote(motion, 'point'), true);
  const point = settle(motion, {}, 24);
  assert.ok(point.arms[1].pitch > 1.35);
  assert.ok(point.arms[1].finger < 0.15);
});

test('head angles clamp and two-bone IK maintains both bone lengths with reach and pole limits', () => {
  const hip = [0.12, 0.89, 0.005], upper = 0.413, lower = 0.413;
  const reachable = [0.13, 0.248, -0.24];
  for (const [target, pole] of [[reachable, undefined], [[0.17, 0.08, -0.4], undefined], [hip, [0, 0, -1]],
    [[0.12, 0.20, 0.005], [0, -1, 0]]]) {
    const { knee, ankle } = solveTwoBone(hip, target, upper, lower, pole);
    close(delta(hip, knee), upper);
    close(delta(knee, ankle), lower);
    if (target === reachable) close(delta(ankle, target), 0);
  }
  const [yaw, pitch] = lookAngles(5, 15, -1);
  close(yaw, -1.02);
  close(pitch, 0.56);
  close(lookAngles(0, 0, -1)[0], 0);
});

function quad(key, x, z, y, slope = 0, extent = 1) {
  return { key, positions: new Float32Array([x, y, z, x, y + slope, z + extent, x + extent, y, z,
    x + extent, y + slope, z + extent]), indices: new Uint16Array([0, 1, 2, 2, 1, 3]) };
}

test('vertical rays recover upward tread and slope contacts, reject walls and other surface types', () => {
  const index = indexWalkSurfaces([
    quad('gnd.sett', -1, -0.5, 0.18), quad('gnd.kerb', -1, -0.5, 0.43),
    quad('gnd.asphalt', 0, -0.5, 0.20, 0.30),
    quad('gnd.water', -1, -0.5, 0.54), quad('bld.walls', -1, -0.5, 0.55),
    { key: 'gnd.sett', positions: new Float32Array([0, 0, 0, 0, 1, 0, 1, 0, 0]), indices: [0, 1, 2] },
  ]);
  close(raycastDown(index, -0.25, 0, 1, 0).y, 0.43);
  close(raycastDown(index, -0.25, 0, 0.25, 0).y, 0.18);
  const slope = raycastDown(index, 0.5, 0, 1, 0);
  close(slope.y, 0.35);
  close(slope.nz, -0.30 / Math.sqrt(1.09));
  assert.equal(raycastDown(index, 33, 22, 1, 0), null);
  assert.equal(raycastDown(index, NaN, 22, 1, 0), null);
});

test('ground probing handles negative tiles, rebasing, removed road surfaces and missing terrain', () => {
  const origin = new FloatingOrigin(-5, -14);
  const world = { ground(e) { return e > 0 ? null : { h: e * 0.2, water: false }; } };
  const ctx = { origin, player: { zone: 0 }, world };
  const probe = createGroundProbe(ctx);
  const mesh = quad('gnd.sett', 506.5, -498.5, -0.72);
  probe.add('0/0/-1/-1', { level: 0, originX: -512, originY: -512, meshes: [mesh] });
  close(probe.sample(0, 0, -1).y, -0.72);
  origin.rebase(-7, -13, true);
  close(probe.sample(2, 1, -1).y, -0.72);
  probe.remove('0/0/-1/-1');
  const heightfield = probe.sample(2, 1, -1);
  close(heightfield.y, -1);
  close(heightfield.nx, -0.2 / Math.sqrt(1.04));
  assert.equal(probe.sample(9, 0, 0), null);
});

test('LOD distances scale by quality and exhibit hysteresis', () => {
  assert.equal(selectLod(20, 'low'), 'mid');
  assert.equal(selectLod(20, 'medium'), 'mid');
  assert.equal(selectLod(20, 'high'), 'near');
  assert.equal(selectLod(38, 'ultra'), 'near');
  assert.equal(selectLod(28, 'high', 'near'), 'near');
  assert.equal(selectLod(28, 'high', 'mid'), 'mid');
  assert.equal(selectLod(84, 'high', 'far'), 'far');
  assert.equal(selectLod(84, 'high', 'mid'), 'mid');
  assert.equal(selectLod(125, 'high', 'mid'), 'far');
});

function boneWorld(bone) {
  if (!bone.parent || !(bone.parent instanceof THREE.Bone)) {
    return { position: new THREE.Vector3().copy(bone.position), rotation: new THREE.Quaternion().copy(bone.quaternion) };
  }
  const { position, rotation } = boneWorld(bone.parent);
  position.add(new THREE.Vector3().copy(bone.position).applyQuaternion(rotation));
  rotation.multiply(bone.quaternion);
  return { position, rotation };
}

test('model applies floor-normal IK to the rig and disposes resources on LOD and appearance changes', () => {
  const character = new Character(THREE, { ...seededAppearance(30), height: 175 });
  const projectedSlope = 0.18;
  const probe = (x, z) => ({ y: 0.27 - z * projectedSlope, nx: 0,
    ny: 1 / Math.sqrt(1 + projectedSlope ** 2), nz: projectedSlope / Math.sqrt(1 + projectedSlope ** 2) });
  character.update(1 / 60, { look: [0.5, 0.8, -1] }, { lod: 'near', probe });
  const near = character.object.children[0];
  const ankle = boneWorld(near.skeleton.bones.find(bone => bone.name === 'footL'));
  close(ankle.position.y, 0.345);
  close(ankle.position.z, 0);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(ankle.rotation);
  close(up.z, projectedSlope / Math.sqrt(1 + projectedSlope ** 2));
  assert.equal(near.skeleton.bones.length, 18);
  character.update(1 / 60, {}, { lod: 'mid' });
  assert.equal(near.skeleton.disposed, true);
  assert.equal(near.geometry.disposed, true);
  const mid = character.object.children[0];
  character.update(1 / 60, {}, { lod: 'far', camera: new THREE.Vector3(1, 0, 0) });
  assert.equal(mid.geometry.disposed, true);
  const far = character.object.children[0];
  close(far.material.map.offset.x, 0.25);
  character.setAppearance({ height: 189 });
  assert.equal(far.material.map.disposed, true);
  assert.equal(character.object.children.length, 0);
  close(character.height, 1.89);
  character.dispose();
  assert.equal(character.material.disposed, true);
});

test('engine-facing plugin runs local, remote and hero actors and clips the third-person camera', () => {
  const scene = new THREE.Group(), camera = new THREE.Group();
  const origin = new FloatingOrigin(-100, 100);
  const player = { zone: 0, e: -100, n: 100, h: 4, yaw: 0, pitch: 0, mode: 'walk', speed: 0 };
  const world = { sampleGround: () => 4, collideCircle: (e, n) => ({ hit: n < 99 }) };
  const services = {};
  const ctx = { THREE, scene, camera, origin, world, player, services, settings: { quality: 'high' } };
  assert.equal(cameraClearance(world, player, 5, 0, 0, 0.5), 1);
  assert.ok(cameraClearance(world, player, 5, 0, 0, 3.4) < 0.31);
  plugin.init(ctx);
  const characters = services.characters;
  const remote = characters.createRemote('A', encodeAppearance({ ...seededAppearance(252), height: 160 }));
  const hero = characters.createNpc(seededAppearance(253, 7));
  hero.setPose({ ...player, e: -95 });
  remote.setPose({ ...player, e: -97 });
  assert.ok(characters.setThirdPerson(true));
  plugin.update(1 / 60, ctx);
  assert.equal(characters.local.object.visible, true);
  assert.ok(camera.position.z > 0.75 && camera.position.z <= 1);
  assert.equal(remote.object.children[0].isSkinnedMesh, true);
  assert.deepEqual(remote.object.position.toArray(), [3, 4, 0]);
  assert.equal(hero.object.visible, true);
  close(remote.height, 1.60);
  remote.setPose({ ...player, zone: 3 });
  plugin.update(1 / 60, ctx);
  assert.equal(remote.object.visible, false);
  assert.equal(characters.setAppearance('bad-code'), false);
  assert.ok(decodeAppearance(characters.appearanceCode));
  assert.ok(plugin.selftest().nearTriangles > 0);
  plugin.dispose();
  assert.equal(scene.children.length, 0);
  assert.equal(services.characters, undefined);
  const standalone = createCharactersService(ctx);
  standalone.dispose();
  assert.throws(() => standalone.createNpc({}), /disposed/);
});

test('a remote crowd receives bounded asset batches without delaying local or higher-detail assets', () => {
  const scene = new THREE.Group(), camera = new THREE.Group();
  const origin = new FloatingOrigin();
  const player = { zone: 0, e: 0, n: 0, h: 0, yaw: 0, pitch: 0, mode: 'walk' };
  const service = createCharactersService({ THREE, scene, camera, origin, player, settings: { quality: 'low' } });
  const remote = Array.from({ length: 10 }, (_, index) => {
    const actor = service.createRemote(index);
    actor.setPose({ ...player, e: index < 5 ? index + 1 : 100 + index });
    return actor;
  });
  const built = list => list.filter(actor => actor.object.children.length).length;
  service.setThirdPerson(true);
  service.update(1 / 60);
  assert.equal(service.local.object.children.length, 1);
  assert.equal(built(remote.slice(0, 5)), 3);
  assert.equal(built(remote.slice(5)), 2);
  service.update(1 / 60);
  service.update(1 / 60);
  assert.equal(built(remote), 10);
  service.dispose();
});

test('authored heroes wait for safe ground, greet on approach and release their assets when the player leaves', () => {
  const [hero] = HEROES;
  const player = { zone: hero.zone, e: hero.e, n: hero.n };
  let dry = false, calls = 0, lastPose, emotes = 0, disposed = 0;
  const world = {
    ground: () => ({ water: !dry, h: 13 }),
    collideCircle: e => ({ hit: e === hero.e }),
  };
  const cast = createHeroCast(world, player, () => {
    calls++;
    return {
      setPose(pose) { lastPose = pose; },
      emote(label) { assert.equal(label, 'wave'); emotes++; },
      dispose() { disposed++; },
    };
  });
  cast.update(1 / 60);
  assert.equal(calls, 0);
  dry = true;
  for (let i = 0; i < 40; i++) cast.update(1 / 60);
  assert.equal(calls, 2);
  assert.equal(emotes, 1);
  assert.equal(lastPose.h, 13);
  player.zone = 2;
  cast.update(1 / 60);
  assert.equal(disposed, 2);
  cast.dispose();
});

test('index rendered roads on a real Lisbon tile when the bake is available', async t => {
  let bytes;
  try { bytes = await readFile(new URL('../../data/tiles-lisbon-flat/0/0/-172/-207.bin.gz', import.meta.url)); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    t.skip('Flat Lisbon bake is unavailable');
    return;
  }
  const tile = decodeTile(gunzipSync(bytes));
  const roads = buildRoads(tile);
  const index = indexWalkSurfaces(roads);
  let hits = 0;
  for (let z = -511; z <= -1; z += 5) {
    for (let x = 1; x <= 511; x += 5) {
      const hit = raycastDown(index, x, z, 180, -10);
      if (hit && Number.isFinite(hit.y) && hit.ny > 0.38) hits++;
    }
  }
  assert.ok(index.size > 200 && hits > 1000, `bins=${index.size}, hits=${hits}`);
  console.log(`Lisbon contacts: ${hits} across 10609 downward rays and ${index.size} occupied bins`);
});
