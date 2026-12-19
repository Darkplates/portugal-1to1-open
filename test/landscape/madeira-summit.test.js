import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { LC, ZONE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { build, MODEL, STRIDE } from '../../client/landscape/build.js';
import { COVER } from '../../client/landscape/biomes.js';
import { madeiraSummitWeight, sampleMadeiraSummit } from '../../client/landscape/madeira-summit.js';

const zone = ZONE.MADEIRA;
const [east, north] = project(zone, -16.9286, 32.7353);
const tileFile = (level, x, y) => new URL(`../../data/tiles-v10/${zone}/${level}/${x}/${y}.bin.gz`, import.meta.url);
const fixture = tileFile(0, ...tileOf(0, east, north));

test('Madeira summit treatment feathers above 1400 m and protects mapped cover and Paul da Serra', () => {
  for (const lc of [LC.DEFAULT, LC.GRASS, LC.SCRUB, LC.ROCK]) {
    assert.equal(madeiraSummitWeight(zone, east, north, 1400, lc), 0);
    assert.ok(madeiraSummitWeight(zone, east, north, 1490, lc) > 0.45);
    assert.equal(madeiraSummitWeight(zone, east, north, 1600, lc), 1);
  }
  for (const lc of [LC.FOREST_MIXED, LC.FOREST_BROADLEAF, LC.ROAD_SURFACE, LC.PLAZA, LC.BUILTUP,
    LC.FARMLAND, LC.WATER]) {
    assert.equal(madeiraSummitWeight(zone, east, north, 1818, lc), 0);
  }
  const [paulE, paulN] = project(zone, -17.089, 32.754);
  assert.equal(madeiraSummitWeight(zone, paulE, paulN, 1540, LC.GRASS), 0);
  assert.equal(madeiraSummitWeight(ZONE.AZORES_C, east, north, 1650, LC.GRASS), 0);
});

test('Pico do Arieiro v10: open summit is mineral-dominant across a one-kilometre square', {
  skip: !existsSync(fixture) && 'v10 Pico do Arieiro tiles are unavailable',
}, t => {
  const data = new Map();
  for (const level of [0, 1, 2]) {
    let high = 0, natural = 0, treated = 0, meanGreen = 0, green = 0, warm = 0, neutral = 0;
    for (let y = north - 496; y < north + 500; y += 8) for (let x = east - 496; x < east + 500; x += 8) {
      const [tx, ty] = tileOf(level, x, y);
      const key = `${level}/${tx}/${ty}`;
      if (!data.has(key)) {
        const path = tileFile(level, tx, ty);
        assert.ok(existsSync(path), key);
        const tile = decodeTile(gunzipSync(readFileSync(path)));
        data.set(key, { tile, entry: build(tile, { quality: 'high' }).data, sample: terrainSampler(tile) });
      }
      const { tile, entry, sample } = data.get(key);
      const u = x - tile.originX, v = y - tile.originY;
      const gradient = [0, 0];
      const h = sample(u, v, gradient);
      if (h <= 1400) continue;
      high++;
      const side = entry.nativeCover?.side ?? entry.side;
      const col = Math.floor(u * side / tile.size), row = Math.floor(v * side / tile.size);
      const i = 4 * (Math.floor(row * entry.side / side) * entry.side + Math.floor(col * entry.side / side));
      const raw = entry.nativeCover?.pixels[row * side + col] ?? entry.mask[i];
      const kind = raw === entry.mask[i] ? entry.mask[i + 1] : entry.nativeCover.kinds[raw];
      const weight = madeiraSummitWeight(zone, x, y, h, raw);
      if (!weight || ![COVER.GRASS, COVER.SCRUB, COVER.ROCK].includes(kind)) continue;
      natural++;
      const slope = 1 - 1 / Math.hypot(1, ...gradient);
      const { plants, color: [r, g, b] } = sampleMadeiraSummit(x, y, h, raw, slope, level ? 2 : 0.1);
      // Conservative coverage proxy: assign all residual old albedo to
      // green and every procedural heath patch to grass.
      const fraction = 1 - weight + weight * plants;
      meanGreen += fraction;
      if (fraction > 0.5 || g > 1.10 * r) green++;
      if (r > 1.45 * g && g > 1.10 * b) warm++;
      if (r < 1.23 * g && b > 0.80 * g && plants < 0.25) neutral++;
      if (weight > 0.75) treated++;
    }
    assert.ok(high > 10000 && natural > high * 0.75);
    assert.ok(treated > natural * 0.82);
    assert.ok(meanGreen / natural < 0.19 && green / natural < 0.18);
    assert.ok(warm > natural * 0.28 && neutral > natural * 0.06);
    const summit = data.get(`${level}/${tileOf(level, east, north).join('/')}`).entry;
    assert.equal(summit.drainage?.side, [65, 33, undefined][level]);
    t.diagnostic(`L${level}: ${natural}/${high} open samples, ${(100 * meanGreen / natural).toFixed(2)}% green equivalent, ${(100 * green / natural).toFixed(2)}% predominantly green, ${(100 * warm / natural).toFixed(1)}% warm, ${(100 * neutral / natural).toFixed(1)}% cool`);
  }
  const centre = data.get(`0/${tileOf(0, east, north).join('/')}`).entry;
  const scrub = centre.groups.find(group => group.model === MODEL.SCRUB)?.values ?? [];
  assert.ok(scrub.length > 12 * STRIDE && scrub.length < 170 * STRIDE);
  for (let i = 0; i < scrub.length; i += STRIDE) {
    if (scrub[i + 7] === 4) assert.ok(scrub[i + 5] < 0.60 && scrub[i + 5] > 0.20);
  }
});
