import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createPlaceSearch, placeFilters } from '../../server/places.mjs';
import { tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildingColliders, CollisionWorld } from '../engine/collision.js';
import { tileKey } from '../engine/lod.js';
import { FloatingOrigin } from '../engine/origin.js';
import * as THREE from '../../test/characters/three-double.js';
import { build } from './build.js';
import { CAST_SITES } from './cast-sites.js';
import { encounterDefinition } from './encounters.js';
import { Character } from './model.js';
import { createCharactersService } from './plugin.js';
import { appearanceForLook } from './population.js';
import { buildSceneProps } from './scene-props.js';

const root = new URL('../../', import.meta.url);
const characters = new URL('./', import.meta.url);
const reference = process.argv[2] ?? 'bd6de69';

// Load the earlier character modules without checking out files or changing the workspace.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const result = next(specifier, context);
    if (context.parentURL?.endsWith('?baseline') && result.url.startsWith(characters.href)) result.url += '?baseline';
    return result;
  },
  load(url, context, next) {
    if (!url.startsWith(characters.href) || !url.endsWith('?baseline')) return next(url, context);
    const path = url.slice(root.href.length, -'?baseline'.length);
    const source = execFileSync('git', ['show', `${reference}:${path}`], { cwd: fileURLToPath(root), encoding: 'utf8' });
    return { format: 'module', source, shortCircuit: true };
  },
});
const baseline = (await import('./plugin.js?baseline')).createCharactersService;
hooks.deregister();

const directory = new URL('../../data/tiles-v2/', import.meta.url);
const index = createPlaceSearch([JSON.parse(readFileSync(new URL('places.json', directory)))]);
const date = new Date('2026-12-04T14:00:00Z');
const quality = 'high';
const quantile = (values, n) => Number(values.toSorted((a, b) => a - b)[Math.ceil(values.length * n) - 1].toFixed(4));
const stats = values => ({ p50ms: quantile(values, 0.5), p95ms: quantile(values, 0.95) });
const rows = [];

function readTiles(zone, e, n) {
  const [tx, ty] = tileOf(0, e, n);
  const tiles = [];
  for (let x = tx - 1; x <= tx + 1; x++) for (let y = ty - 1; y <= ty + 1; y++) {
    let bytes;
    try { bytes = readFileSync(new URL(`${zone}/0/${x}/${y}.bin.gz`, directory)); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    const tile = decodeTile(gunzipSync(bytes));
    tiles.push({ ...tile, key: tileKey(zone, 0, x, y), colliders: buildingColliders(tile), plugins: { characters: build(tile).data } });
  }
  return tiles;
}

for (const name of ['camoes-chestnuts', 'rossio-shoeshine', 'santa-luzia-guitar', 'monsaraz-cards']) {
  const { zone, e, n } = CAST_SITES.find(site => site.id === name);
  const tiles = readTiles(zone, e, n), collision = new CollisionWorld();
  for (const tile of tiles) collision.add(tile);
  const ground = (e, n) => collision.ground(zone, e, n);
  const h = ground(e, n)?.h ?? 0;
  for (const [variant, init] of [['baseline', baseline], ['wave5', createCharactersService]]) {
    const scene = new THREE.Group(), camera = new THREE.Group();
    const origin = new FloatingOrigin(e, n);
    const player = { zone, e, n, h, yaw: 0, mode: 'walk' };
    const world = { ground, sampleGround: (e, n) => ground(e, n)?.h,
      collideCircle: (e, n, ...rest) => collision.collide(zone, e, n, ...rest) };
    const service = init({ THREE, scene, camera, world, player, origin, settings: { date, quality },
      characterPlaceFetch: async url => ({ ok: true, json: () => {
        const params = new URL(url, 'http://localhost').searchParams;
        return index.search('', Number(params.get('limit')), placeFilters(params));
      } }),
    });
    for (const tile of tiles) service.addTile(tile.key, tile);
    camera.position.set(0, h + 1.7, 3.2);
    const update = () => service.update(1 / 60);
    update();
    await new Promise(resolve => setImmediate(resolve));
    for (let i = 0; i < 180; i++) update();
    const times = [];
    for (let i = 0; i < 720; i++) {
      const start = performance.now();
      update();
      times.push(performance.now() - start);
    }
    rows.push({ name, variant, characters: scene.children.filter(object => object.children.some(mesh =>
      mesh.isSprite || mesh.isSkinnedMesh)).length, ...stats(times), ...service.populationStats?.() });
    service.dispose();
  }
}
console.log(date.toISOString(), quality, reference);
console.table(rows);

const roles = ['chestnuts', 'newspaper', 'varina', 'cards', 'nets', 'shoeshine', 'guitar', 'cafe'];
const cost = [];
for (const role of roles) {
  const { members, activity, handheld } = encounterDefinition(role);
  const member = members[0];
  const appearance = { ...appearanceForLook(372, member.look ?? 'commuter-warm'), handheld };
  const prop = buildSceneProps(role, members.filter(member => member.sit));
  const propBytes = prop.positions.byteLength * 2 + prop.colors.byteLength + prop.indices.byteLength;
  const row = { role, persons: members.length, propTriangles: prop.indices.length / 3,
    propBytes: propBytes + (role === 'chestnuts' ? 192 : 0) };
  for (const lod of ['near', 'mid', 'far']) {
    const times = [];
    for (let i = 0; i < 120; i++) {
      const actor = new Character(THREE, appearance);
      const start = performance.now();
      actor.update(1 / 60, { activity, sit: member.sit }, { lod });
      if (i >= 20) times.push(performance.now() - start);
      if (i === 119) {
        row[lod] = `${actor.renderCost.triangles} / ${actor.renderCost.bufferBytes} / ${stats(times).p50ms}`;
      }
      actor.dispose();
    }
  }
  cost.push(row);
}
console.log('Per-person LOD columns: triangles / buffer bytes / cold build p50 ms');
console.table(cost);
