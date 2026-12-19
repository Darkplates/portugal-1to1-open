import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { terrainSampler } from '../../client/ground/terrain.js';
import { COVER } from '../../client/landscape/biomes.js';
import { build, MODEL } from '../../client/landscape/build.js';
import { CEREAL, CEREAL_LEAN, cerealBedDistance, cerealDistanceAt, cerealDrillStrength, cerealGroundCover,
  cerealHeightAt, cerealLayout, cerealMarginWeight, cerealSeason, writeCerealTerrainMargins } from '../../client/landscape/cereal.js';
import { modelData } from '../../client/landscape/models.js';
import { planScatter, QUALITY } from '../../client/landscape/plugin.js';
import { LC } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

const sites = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/land-w40.json', import.meta.url)));
const surveyCameras = ['alentejo-ourique-eye', 'ria-aveiro-sao-jacinto-eye'].map(name => sites.find(shot => shot.name === name));
const cameras = [
  { ...surveyCameras[0], lon: -8.21993, lat: 37.65000 },
  { ...surveyCameras[1], lon: -8.72968, lat: 40.66973 },
];
const catalogue = modelData();
const day = date => (Date.parse(`2026-${date}T11:00Z`) - Date.UTC(2026, 0, 1)) / (365 * 86_400_000);
const filename = (x, y) => new URL(`../../data/tiles-v10/0/0/${x}/${y}.bin.gz`, import.meta.url);
const fract = x => x - Math.floor(x);
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function windowFor(camera) {
  const [e, n] = project(0, camera.lon, camera.lat);
  const [tx, ty] = tileOf(0, e, n);
  const tiles = new Map(), entries = [];
  for (let x = tx - 2; x <= tx + 2; x++) for (let y = ty - 2; y <= ty + 2; y++) {
    const path = filename(x, y);
    if (!existsSync(path)) continue;
    const tile = decodeTile(gunzipSync(readFileSync(path)));
    const { data } = build(tile, { quality: 'high' });
    if (!data) continue;
    entries.push({ ...data, terrain: tile.terrain });
    let margins;
    if (data.cerealMargins) {
      margins = new Uint8Array(4 * data.side ** 2);
      writeCerealTerrainMargins(margins, data);
    }
    tiles.set(`${x}/${y}`, { ...data, margins, sample: terrainSampler(tile) });
  }
  const ground = (east, north) => {
    const tile = tiles.get(tileOf(0, east, north).join('/'));
    if (!tile) return [NaN, COVER.NONE];
    const x = east - tile.originX, y = north - tile.originY;
    const scale = tile.side / tile.size;
    const col = Math.floor(x * scale), row = Math.floor(y * scale);
    const k = 4 * (row * tile.side + col);
    const corner = tile.margins?.subarray(k, k + 4);
    const margin = corner ? cerealMarginWeight(cerealBedDistance(Array.from(corner, d => (d - 128) / 32),
      2 * fract(x * scale) - 1, 2 * fract(y * scale) - 1)) : 1;
    return [tile.sample(x, y), tile.mask[k + 1], margin];
  };
  const h = ground(e, n)[0] + camera.eye;
  const observer = { zone: 0, e, n, h };
  return { entries, observer, ground, plan: planScatter(entries, observer, 'high', catalogue) };
}

// Coverage of the production card mesh at full alpha resolution.
function opaque(u, v, seed, cut, density) {
  const s = u * 22 + seed * 31.7;
  const stem = Math.floor(s);
  const r = fract(stem * 0.618034 + seed * 17.12);
  const tip = 0.64 + 0.35 * r;
  const centre = 0.5 + (r - 0.5) * 0.55 * v;
  const ear = smooth(0.08, 0.14, tip - v) * (1 - smooth(0.25, 0.31, tip - v));
  const leaf = (1 - smooth(0.02, 0.13, Math.abs(fract(v * 3 + r) - 0.33))) * (1 - cut);
  const width = (0.285 + 0.13 * ear + leaf * 0.12) * (1 - cut) + 0.108 * cut;
  return density > 0 && fract(stem * 0.75487766 + seed * 0.435) <= density &&
    v <= tip && Math.abs(fract(s) - Math.max(0.22, Math.min(0.78, centre))) <= width;
}

const subtract = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function cardFaces(items, observer, season) {
  const { positions, colors, parts } = catalogue[MODEL.WHEAT_BED];
  return items.filter(item => item.score < 18 ** 2).flatMap(item => {
    const stage = cerealSeason(season, item.values[8]);
    const fade = cerealHeightAt(Math.sqrt(item.score));
    const vertex = i => {
      const x = positions[i], y = positions[i + 1], z = positions[i + 2];
      const margin = cerealMarginWeight(cerealBedDistance(item.margin, x, -z));
      const lean = CEREAL_LEAN * y * margin * (1 - margin), part = parts[i / 3];
      const east = x + (part - 0.5) * lean, north = -z - (fract(part * 3.17) - 0.5) * lean;
      return [item.x - observer.e + east, item.n - observer.n + north,
        item.h - observer.h + y * stage.height * fade * margin + item.eastGrade * east + item.northGrade * north];
    };
    const faces = [];
    for (let i = 0; i < positions.length; i += 9) {
      const a = vertex(i), b = vertex(i + 3), c = vertex(i + 6);
      const ab = subtract(b, a), ac = subtract(c, a);
      const normal = cross(ab, ac), normal2 = dot(normal, normal);
      if (normal2 < 1e-12) continue;
      faces.push({ a, ab, ac, normal, normal2, offset: dot(normal, a), uv: colors.subarray(i, i + 9),
        local: positions.subarray(i, i + 9), margin: item.margin, phase: fract(item.values[8] + parts[i / 3]), cut: stage.cut });
    }
    return faces;
  });
}

function raster(camera, observer, ground, faces, season) {
  const fx = -Math.sin(camera.yaw), fy = Math.cos(camera.yaw);
  let samples = 0, exposed = 0, soil = 0, core = 0, exposedCore = 0;
  const stage = cerealSeason(season);
  for (let y = 0; y < 54; y++) for (let x = 0; x < 128; x++) {
    const side = 1.6 * ((x + 0.5) / 128 - 0.5), drop = -0.07 - (y + 0.5) / 54 * 0.32;
    const direction = [fx + side * fy, fy - side * fx, drop + Math.tan(camera.pitch)];
    const length = Math.hypot(...direction);
    const ray = direction.map(value => value / length);
    let hit, kind, margin;
    for (let d = 0.25; d <= 15; d += 0.25) {
      const [h, cover, groundMargin] = ground(observer.e + d * ray[0], observer.n + d * ray[1]);
      if (observer.h + ray[2] * d > h) continue;
      hit = d;
      kind = cover;
      margin = groundMargin;
      break;
    }
    if (!(hit >= 5) || kind !== COVER.WHEAT) continue;
    samples++;
    const covered = faces.some(({ a, ab, ac, normal, normal2, offset, uv, local, margin, phase, cut }) => {
      const depth = offset / dot(normal, ray);
      if (!(depth > 0.06 && depth < hit)) return false;
      const delta = [depth * ray[0] - a[0], depth * ray[1] - a[1], depth * ray[2] - a[2]];
      const b = dot(cross(delta, ac), normal) / normal2;
      const c = dot(cross(ab, delta), normal) / normal2;
      if (b < 0 || c < 0 || b + c > 1) return false;
      const aWeight = 1 - b - c;
      const mix = (array, k) => aWeight * array[k] + b * array[k + 3] + c * array[k + 6];
      const density = cerealMarginWeight(cerealBedDistance(margin, mix(local, 0), -mix(local, 2)));
      return opaque(mix(uv, 0), mix(uv, 1), phase, cut, density);
    });
    const inCore = margin === 1;
    core += inCore;
    if (!covered) {
      exposed++;
      exposedCore += inCore;
      soil += 1 - cerealGroundCover(stage, margin);
    }
  }
  return { samples, exposed, soil, core, exposedCore };
}

function cerealFixture({ edge = 8, mapped = false, obstacles = false } = {}) {
  const side = 8, cell = 4, size = side * cell;
  const mask = new Uint8Array(side ** 2 * 4), fieldMap = new Int32Array(side ** 2).fill(-1);
  const blocked = new Uint8Array(side ** 2);
  for (let k = 0; k < blocked.length; k++) {
    if ((k % side + 0.5) * cell < edge) continue;
    mask.set([LC.FARMLAND, COVER.WHEAT, 0, 0], k * 4);
    if (mapped) fieldMap[k] = 0;
  }
  if (obstacles) blocked[4 + 4 * side] = 1;
  const fields = mapped ? [{ kind: COVER.WHEAT, kinds: new Set([COVER.WHEAT]), rings: [
    Float32Array.of(edge, 0, size, 0, size, size, edge, size),
    Float32Array.of(20, 12, 20, 20, 24, 20, 24, 12),
  ] }] : [];
  return { side, size, ...cerealLayout(mask, side, cell, fieldMap, fields, blocked) };
}

test('cereal margins span partial mapped cells, holes and obstacle edges without cutting at tile seams', () => {
  const mapped = cerealFixture({ edge: 9.34, mapped: true, obstacles: true });
  assert.ok(cerealDistanceAt(mapped, 9.45, 10) > 0);
  assert.ok(cerealDistanceAt(mapped, 9.2, 10) < 0);
  assert.ok(cerealDistanceAt(mapped, 22, 16) < 0, 'mapped hole');
  assert.ok(cerealDistanceAt(mapped, 18, 18) < 0, 'blocked cell');
  assert.equal(cerealMarginWeight(cerealDistanceAt(mapped, 31.9, 0.1)), 1, 'clipped edges continue across tiles');
  const spill = cerealFixture({ edge: 10.64, mapped: true });
  assert.ok(cerealDistanceAt(spill, 11, 10) > 0, 'parcel portion outside its raster centre');
});

for (const mapped of [false, true]) test(`wheat height and stem density taper over 1.5 m at ${mapped ? 'mapped' : 'raster'} edges`, t => {
  const edge = mapped ? 9.34 : 8;
  const tile = cerealFixture({ edge, mapped });
  const bins = Array.from({ length: 8 }, (_, bin) => {
    let height = 0, density = 0;
    const count = 256;
    for (let i = 0; i < count; i++) {
      const distance = (bin - 1 + (i + 0.5) / count) * 0.25;
      const weight = cerealMarginWeight(cerealDistanceAt(tile, edge + distance, 10));
      height += weight;
      density += fract(i * 0.75487766) < weight;
    }
    return [height / count, density / count];
  });
  t.diagnostic(`Height/density by 0.25 m bin: ${bins.map(pair => pair.map(value => value.toFixed(3)).join('/')).join(', ')}`);
  assert.ok(bins[0].every(value => value < 0.01));
  assert.ok(bins[7].every(value => value > 0.99));
  for (let i = 1; i < bins.length; i++) for (let j = 0; j < 2; j++) {
    const delta = bins[i][j] - bins[i - 1][j];
    assert.ok(delta >= -0.02 && delta <= 0.30, `bin ${i}, metric ${j}: ${delta}`);
  }
});

test('June drill lines contribute at most 1% albedo contrast and no normal relief', t => {
  // Peak-to-trough direct albedo contrast covers even a perfectly resolved
  // black/white drill mask. The filtered, warped stripe only reduces it.
  // Zero relief also removes the much stronger lighting contrast at grazing angles.
  const june = cerealDrillStrength(cerealSeason(day('06-21')).cover);
  const tillage = cerealDrillStrength(cerealSeason(day('11-15')).cover);
  assert.ok(june.pigment <= 0.01 && june.relief === 0);
  assert.ok(tillage.pigment > june.pigment && tillage.relief > 0);
  t.diagnostic(`Drill peak-to-trough: ${(100 * june.pigment).toFixed(2)}% June albedo, ${june.relief} m relief.`);
});

test('cereal relief converges continuously to its terrain shading at High', () => {
  const relief = Array.from({ length: 41 }, (_, i) => cerealHeightAt(20 + i));
  assert.equal(relief[0], 1);
  assert.equal(relief.at(-1), 0);
  assert.ok(relief.slice(1).every((height, i) => height <= relief[i] && relief[i] - height < 0.07));
});

for (const camera of [...surveyCameras, ...cameras]) {
  const [tx, ty] = tileOf(0, ...project(0, camera.lon, camera.lat));
  const replay = cameras.includes(camera);
  test(`High cereal canopy budget at ${camera.name} (${replay ? 'W290 replay' : 'survey'})`, {
    skip: !existsSync(filename(tx, ty)) && 'v10 cereal tile is unavailable',
  }, t => {
    const { entries, plan, observer, ground } = windowFor(camera);
    const beds = plan.groups[MODEL.WHEAT_BED], bales = plan.groups[MODEL.STRAW_BALE];
    const cerealTriangles = beds.length * catalogue[MODEL.WHEAT_BED].tris + bales.length * catalogue[MODEL.STRAW_BALE].tris;
    assert.ok(beds.length > 200 && bales.length > 0);
    assert.ok(cerealTriangles <= QUALITY.high.budget * CEREAL.budgetShare);
    assert.equal(plan.triangles, plan.groups.reduce((sum, group, id) => sum + group.length * catalogue[id].tris, 0));
    assert.ok(plan.triangles <= QUALITY.high.budget);
    for (const { x, n, margin } of beds) {
      if (ground(x, n)[1] !== COVER.WHEAT) assert.ok(Math.max(...margin) > 0 && Math.min(...margin) < CEREAL.margin);
    }
    assert.deepEqual(planScatter(entries.toReversed(), observer, 'high', catalogue).groups[MODEL.WHEAT_BED], beds);
    const june = day('06-21');
    const { soil, samples, exposed, core, exposedCore } = replay ?
      raster(camera, observer, ground, cardFaces(beds, observer, june), june) : {};
    const percent = 100 * soil / samples;
    t.diagnostic(`Eye ${observer.h.toFixed(2)} m ASL; ${beds.length} beds and ${bales.length} bales, ${cerealTriangles} cereal triangles; ` +
      `${plan.triangles} scene triangles in ${plan.draws} draws.` +
      (replay ? ` Bare soil equivalent ${soil.toFixed(2)}/${samples} (${percent.toFixed(2)}%).` +
        ` Ground hits before pigment ${exposed}/${samples}, including ${exposedCore}/${core} well inside the crop.` : ''));
    if (replay) {
      assert.ok(samples > 300 && percent < 15);
      assert.ok(core > 300 && exposedCore / core < 0.15);
    }
    if (camera === cameras[0]) {
      assert.equal(cerealSeason(day('03-21')).gold, 0);
      assert.equal(cerealSeason(day('04-15')).gold, 0);
      assert.ok(cerealSeason(day('04-15')).height > cerealSeason(day('03-21')).height);
      for (const date of ['05-28', '06-21']) {
        const stage = cerealSeason(day(date));
        assert.ok(stage.height > 0.90 && stage.gold > 0.60 && !stage.bales);
      }
      for (const date of ['07-18', '08-15', '09-15']) {
        const stage = cerealSeason(day(date));
        assert.ok(stage.height > 0.12 && stage.height < 0.25 && stage.bales && stage.cut === 1);
      }
      for (const date of ['10-15', '11-15']) {
        const stage = cerealSeason(day(date));
        assert.equal(stage.height, 0);
        assert.equal(stage.cover, 0);
        assert.equal(stage.bales, false);
      }
    }
  });
}
