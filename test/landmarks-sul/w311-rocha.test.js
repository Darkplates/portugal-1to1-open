import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { Player } from '../../client/engine/player.js';
import { createLandmark, disposeLandmark } from '../../client/landmarks/sul/index.js';
import { fitRochaBeach, mountRochaBeach, rochaBeachGround } from '../../client/landmarks/sul/rocha-beach.js';
import {
  mountRochaGround, rochaId, rochaLocalPoint, rochaMouths, rochaRock, rochaTunnelFloor, rochaZonePoint,
} from '../../client/landmarks/sul/w287-rocha.js';
import { plans } from '../../client/landmarks/sul/w287-plans.js';
import { adapter } from '../landmarks/elevations.mjs';
import { models } from './w287-evidence.mjs';
import { auditCameras, cameraLanding, frameMeshes, rasterRocha, rochaFrameScene } from './w311-frame.mjs';
import { heightProfile, replayRocha, seatRochaReplay } from './w311-replay.mjs';

const cameras = JSON.parse(readFileSync(new URL('./w311-cameras.json', import.meta.url)));
const parts = plans[rochaId].parts;
const eye = rochaTunnelFloor + 1.7;
const pointAtMouth = ({ x, z }, y = eye) => [x, y, z];
const subtract = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];

function firstHit({ positions, indices }, origin, direction, limit) {
  let nearest = limit;
  for (let i = 0; i < (indices?.length ?? positions.length / 3); i += 3) {
    const vertex = j => {
      const start = 3 * (indices?.[i + j] ?? i + j);
      return positions.slice(start, start + 3);
    };
    const a = vertex(0), b = vertex(1), c = vertex(2);
    const span = subtract(b, a), edge = subtract(c, a);
    const normal = cross(direction, edge), det = dot(span, normal);
    if (Math.abs(det) < 1e-8) continue;
    const delta = subtract(origin, a), u = dot(delta, normal) / det;
    if (u < -1e-8 || u > 1 + 1e-8) continue;
    const perpendicular = cross(delta, span), v = dot(direction, perpendicular) / det;
    if (v < -1e-8 || u + v > 1 + 1e-8) continue;
    const distance = dot(edge, perpendicular) / det;
    if (distance > 1e-6 && distance < nearest) nearest = distance;
  }
  return nearest === limit ? Infinity : nearest;
}

function originAndAxis(a, b) {
  const delta = subtract(b, a), length = Math.hypot(...delta);
  return [a, delta.map(value => value / length), length];
}

test('W311 a horizontal ray crosses the entire bore at standing eye height in every tier', () => {
  for (const tier of [0, 1, 2]) {
    const rock = rochaRock(parts, tier);
    for (const height of [rochaTunnelFloor + .15, eye]) {
      const [a, b] = rochaMouths.map(mouth => pointAtMouth(mouth, height));
      assert.equal(firstHit(rock, ...originAndAxis(a, b)), Infinity, `Bore blocked in tier ${tier} at ${height} m`);
    }
  }
});

test('W311 the local beach and bore support a walking player through the mounted ground hook', () => {
  const [a, b] = rochaMouths.map(({ x, z }) => rochaZonePoint(x, z));
  const terrain = { h: 0, water: true };
  const world = { zone: 0, ground: () => terrain, collideCircle: (e, n) => ({ e, n, hit: false }) };
  const yaw = Math.atan2(a[0] - b[0], b[1] - a[1]);
  const player = Object.assign(new Player(), { e: a[0], n: a[1], h: rochaTunnelFloor, yaw, spawning: false });
  const { ground } = rochaRock(parts, 0);
  const restore = mountRochaGround(world, player, () => ground, rochaBeachGround);
  player.keys.add('KeyW');
  for (let i = 0; i < 342; i++) player.update(.1, world);
  assert.ok(Math.hypot(player.e - b[0], player.n - b[1]) < .3, 'Walk reaches the far mouth');
  assert.ok(Math.abs(player.h - rochaTunnelFloor) < .02);
  restore();
  assert.equal(world.ground(...a), terrain);
});

test('W311 the local seat uses late Landscape buffers and restores only its own attributes', () => {
  class Attribute {
    constructor(array, itemSize, normalized = false) {
      Object.assign(this, { array, count: array.length / itemSize, normalized });
    }
  }
  class Geometry {
    attributes = {};
    getAttribute(name) { return this.attributes[name]; }
    setAttribute(name, attribute) { this.attributes[name] = attribute; }
    dispose() {}
  }
  const originX = -44 * 512, originY = -558 * 512;
  const tile = { zone: 0, level: 0, size: 512, originX, originY };
  const positions = (h) => new Attribute(Float32Array.from([[8,-83],[9,-84],[9,-83]].flatMap(([x, z]) => {
    const [e, n] = rochaZonePoint(x, z);
    return [e - originX, h, originY - n];
  })), 3);
  const normal = new Attribute(new Float32Array([0,1,0,0,1,0,0,1,0]), 3);
  const make = position => {
    const geometry = new Geometry();
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', normal);
    return geometry;
  };
  const original = positions(5);
  const mesh = { userData: { meshKey: 'gnd.terrain' }, geometry: make(original) };
  const handle = mountRochaBeach({ BufferAttribute: Attribute }, { children: [mesh] }, tile);
  handle.update();
  assert.notEqual(mesh.geometry.getAttribute('position'), original);
  mesh.geometry.setAttribute('position', original);
  handle.update();
  assert.notEqual(mesh.geometry.getAttribute('position'), original, 'Refit a restored source while visible');
  const seabed = positions(3);
  mesh.geometry.setAttribute('position', seabed);
  handle.update();
  const last = mesh.geometry;
  const late = positions(7);
  mesh.geometry = make(late);
  handle.update();
  const fitted = mesh.geometry.getAttribute('position');
  assert.ok(fitted.array[1] < 1.2);
  assert.equal(last.getAttribute('position'), seabed);
  handle.update();
  assert.equal(mesh.geometry.getAttribute('position'), fitted);
  handle.dispose();
  assert.equal(mesh.geometry.getAttribute('position'), late);
  assert.equal(mesh.geometry.getAttribute('normal'), normal);
});

test('W311 both rendered approaches have a level sand floor and four clear eye-level views on v10', async t => {
  const replay = await replayRocha();
  if (!replay) return t.skip('tiles-v10 absent');
  const seated = seatRochaReplay(replay), rock = rochaRock(parts, 0);
  const approachStructures = models(0).parts.filter(({ name }) =>
    name !== 'Surveyed promontory' && name !== 'Rocha tunnel lining')
    .map(({ name, triangles }) => ({ key: name, positions: triangles.flat(2) }));
  const surfaces = [...seated.values()].flatMap(({ tile, surfaces }) =>
    surfaces.filter(({ key }) => !/water|lane|mark/.test(key)).map(mesh => {
      const positions = new Float64Array(mesh.positions.length);
      for (let i = 0; i < positions.length; i += 3) {
        const [x, z] = rochaLocalPoint(tile.originX + mesh.positions[i], tile.originY - mesh.positions[i + 2]);
        positions.set([x, mesh.positions[i + 1], z], i);
      }
      return { positions, indices: mesh.indices, key: mesh.key };
    }));
  const [a, b] = rochaMouths.map(mouth => pointAtMouth(mouth));
  for (const mesh of surfaces) assert.equal(firstHit(mesh, ...originAndAxis(a, b)), Infinity, mesh.key);

  for (const { side, x, z, direction: [dx, dz] } of rochaMouths) {
    const length = Math.hypot(dx, dz), ux = dx / length, uz = dz / length;
    const heights = [];
    for (let d = 0; d <= 42; d += .5) for (const across of [-.8, 0, .8]) {
      const { raw, ...layers } = heightProfile(seated, ...rochaZonePoint(x + d * ux - across * uz, z + d * uz + across * ux));
      const height = Math.max(...Object.values(layers));
      assert.ok(Math.abs(rochaTunnelFloor - height) < .5, `${side} ${d} m, ${across} m: ${height}`);
      heights.push(height);
    }
    t.diagnostic(`${side}: ${heights.length} points at ${Math.min(...heights).toFixed(3)}–${Math.max(...heights).toFixed(3)} m ASL`);
    for (const shot of cameras.filter(({ name }) => name.includes(side))) {
      const [cx, cz] = rochaLocalPoint(...project(0, shot.lon, shot.lat)), origin = [cx, shot.h, cz];
      const [e, n] = project(0, shot.lon, shot.lat);
      const [forwardX, forwardZ] = rochaLocalPoint(e - Math.sin(shot.yaw), n + Math.cos(shot.yaw));
      const direction = [forwardX - cx, 0, forwardZ - cz], distance = Math.hypot(x - cx, z - cz);
      for (const mesh of [rock, ...surfaces, ...approachStructures]) {
        assert.equal(firstHit(mesh, origin, direction, distance + .35), Infinity, `${shot.name}: ${mesh.key ?? 'rock'}`);
      }
      for (const [jambOffset, targetHeight] of [[-2.1, eye], [2.1, eye], [0, 6]]) {
        const hit = firstHit(rock, ...originAndAxis(origin, [x - ux * 3, targetHeight, z - uz * 3 + jambOffset]));
        assert.ok(Number.isFinite(hit), `${shot.name}: the portal needs rock at both jambs and above`);
      }
    }
  }
  const { tile, surfaces: original } = replay.get(-44);
  for (const mesh of original) assert.equal(fitRochaBeach({ ...tile, level: 1 }, mesh.key, mesh.positions), mesh.positions);
});

test('W311 batch 48 west landings reproduce the skirt, while exact fly landings show the vault', async t => {
  const scene = await rochaFrameScene();
  if (!scene) return t.skip('tiles-v10 absent');
  const meshes = frameMeshes(scene);
  const west = auditCameras.filter(({ name }) => name.includes('-west-'));
  const [short, long] = west.filter(({ name }) => name.endsWith('-batch48'))
    .map(shot => cameraLanding(shot, false));
  assert.deepEqual([[short.lat, short.lon], [long.lat, long.lon]].map(point => point.map(v => v.toFixed(5))),
    [['37.09649', '-8.38673'], ['37.09654', '-8.38694']]);
  assert.ok(short.shift > 24 && long.shift > 23);
  const opaque = rasterRocha(long, meshes.filter(({ key }) => key !== 'ocean.surface'));
  const skirt = opaque.probe(.4, .83);
  assert.equal(skirt.tile, '0/0/-44/-558');
  assert.equal(skirt.key, 'gnd.terrain');
  for (const [x, , z] of skirt.points) assert.ok(Math.abs(rochaZonePoint(x, z)[0] + 22528) < .01);
  assert.ok(skirt.points.some(([, y]) => y <= -20));
  assert.ok(opaque.visible.some(({ object }) => object.startsWith('landscape.boardwalk')));
  assert.ok(opaque.visible.some(({ object }) => object.startsWith('prop.lamp-modern')));
  assert.ok(opaque.visible.every(({ key }) => !key.startsWith('bld.')));

  for (const shot of west.filter(({ exact }) => exact)) {
    const camera = cameraLanding(shot, true);
    assert.ok(camera.shift < .001);
    const { probe } = rasterRocha(camera, meshes);
    const portal = probe(.5, .5);
    const distance = shot.name.endsWith('12') ? 12 : 40;
    assert.equal(portal.object, 'Rocha tunnel lining');
    assert.ok(portal.depth > distance + .35 && portal.depth < distance + 2);
    assert.ok(portal.points.every(([, y]) => y >= rochaTunnelFloor - .001 && y < 4.38));
    const sand = probe(.4, .83);
    assert.equal(sand.key, 'gnd.sand');
    assert.ok(sand.points.every(([, y]) => Math.abs(y - rochaTunnelFloor) < .05));
  }
  t.diagnostic(`Batch 48 snaps: ${short.shift.toFixed(2)} and ${long.shift.toFixed(2)} m. Grey plane: tile ${skirt.tile}, triangle ${skirt.triangle}`);
});

test('W311 north of the east mouth the sand ramp is graded down to the toe of the calcarenite face', async t => {
  const scene = await rochaFrameScene();
  if (!scene) return t.skip('tiles-v10 absent');
  const meshes = frameMeshes(scene);
  for (const shot of auditCameras.filter(({ name }) =>
    name === 'rocha-tunnel-east-out-12-original' || name === 'rocha-tunnel-east-out-40')) {
    const { probe, visible } = rasterRocha(cameraLanding(shot, shot.exact), meshes);
    for (const x of [.75, .9]) {
      const shoulder = probe(x, .35);
      assert.equal(shoulder.key, 'landscape.cliff.calcarenite', shot.name);
      assert.equal(shoulder.tile, '0/0/-44/-558');
    }
    t.diagnostic(`${shot.name}: ${visible.find(({ object }) => object === 'landscape.cliff.calcarenite#0').pixels} calcarenite pixels`);
  }
  const before = await replayRocha(), after = seatRochaReplay(before);
  for (const [x, z] of [[11, -101], [14, -102], [18, -105], [22, -106], [24, -110]]) {
    const p = rochaZonePoint(x, z);
    const original = heightProfile(before, ...p), fitted = heightProfile(after, ...p);
    assert.ok((original['gnd.sand'] ?? original['gnd.terrain']) > 3, `Missing sand climb at ${x}/${z}`);
    assert.ok(Math.abs(Math.max(...Object.entries(fitted).filter(([key]) => key !== 'raw').map(([, h]) => h)) -
      rochaTunnelFloor) < .5, `Sand not seated at ${x}/${z}`);
  }
});

test('W311 the lining is unlit at every tier and is visible through both mouths', async t => {
  for (const tier of [0, 1, 2]) {
    const root = createLandmark(rochaId, { THREE: adapter }, tier);
    try {
      const cliff = root.children.find(child => child.name === 'Surveyed promontory');
      const { geometry } = cliff;
      assert.equal(cliff.material.name, 'landmarks-sul.rocha-cliff');
      const rock = rochaRock(parts, tier);
      const { position, aRochaLining } = geometry.attributes;
      assert.equal(geometry.index.count, rock.indices.length);
      for (let i = 0; i < rock.indices.length; i++) {
        const index = geometry.index.array[i];
        const bore = i >= rock.boreIndexStart && i < rock.boreIndexEnd;
        assert.equal(aRochaLining.array[index], Number(bore));
        if (!bore) assert.equal(index, rock.indices[i]);
        const at = rock.indices[i] * 3;
        assert.deepEqual([position.getX(index), position.getY(index), position.getZ(index)],
          rock.positions.slice(at, at + 3).map(Math.fround));
      }
      const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>',
        fragmentShader: '#include <common>\n#include <opaque_fragment>' };
      cliff.material.onBeforeCompile(shader);
      assert.match(shader.vertexShader, /vRochaLining = aRochaLining/);
      assert.match(shader.fragmentShader, /outgoingLight = mix\(outgoingLight, vec3\(0\.0296, 0\.0242, 0\.0212\), vRochaLining\)/);
      assert.match(cliff.material.customProgramCacheKey(), /\|rocha-lining$/);
    } finally {
      disposeLandmark(root);
    }
  }
  const scene = await rochaFrameScene();
  if (!scene) return t.skip('tiles-v10 absent for the camera replay');
  const meshes = frameMeshes(scene);
  for (const shot of auditCameras.filter(({ exact }) => exact)) {
    const { probe } = rasterRocha(cameraLanding(shot), meshes);
    assert.equal(probe(.5, .5).object, 'Rocha tunnel lining', shot.name);
    if (shot.name === 'rocha-tunnel-east-out-12') {
      assert.equal(probe(.481, .579).object, 'Rocha tunnel lining', 'Batch 50 east interior');
      const swash = probe(.44, .81);
      assert.equal(swash.key, 'gnd.sand');
      assert.ok(swash.points.every(([, y]) => Math.abs(rochaTunnelFloor - y) < .02), 'Sand sits at the floor');
    }
  }
});
