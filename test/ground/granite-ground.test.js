import assert from 'node:assert/strict';
import test from 'node:test';
import { AREA, LC, ZONE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { groundNoise } from '../../client/ground/noise.js';
import { hasGraniteTerrainFinish, sampleGraniteGround, sampleGranitePockets } from '../../client/ground/rock-surface.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { groundPaintLayers } from '../../client/ground/texture.js';
import { readCliffTiles } from '../../client/landscape/lithology-audit.mjs';
import { graniteCoverMask } from '../../client/landscape/volcanic-cover.js';
import { build } from '../../client/landscape/build.js';

function coverAt({ side, pixels }, tile, east, north) {
  const [e, n] = [tile.originX + east, tile.originY + north];
  const coord = (value, noise) => Math.min(side - 1, Math.max(0,
    value * side / tile.size - 0.5 + 1.1 * (noise - 0.5)));
  const u = coord(east, groundNoise(e * 0.066, n * 0.066));
  const v = coord(north, groundNoise(e * 0.066 + 21, n * 0.066 + 21));
  const x = Math.floor(u), y = Math.floor(v), s = u - x, t = v - y;
  const a = Math.min(x + 1, side - 1), b = Math.min(y + 1, side - 1);
  const at = (col, row, ch) => pixels[4 * (row * side + col) + ch] / 255;
  const weights = [0, 1, 2, 3].map(ch => (1 - t) * ((1 - s) * at(x, y, ch) + s * at(a, y, ch)) +
    t * ((1 - s) * at(x, b, ch) + s * at(a, b, ch)));
  weights[3] = 1 - weights[3];
  return weights;
}

test('Monsanto rock-to-field coverage crosses the diagonal without raster steps', t => {
  const [e, n] = project(ZONE.MAINLAND, -7.114, 40.039);
  const tile = emptyTile(ZONE.MAINLAND, 0, ...tileOf(0, e, n));
  const { n: side, cls } = tile.landcover;
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    cls[j * side + i] = j < 0.56 * i + 21 ? LC.ROCK : i < side / 2 ? LC.GRASS : LC.FARMLAND;
  }
  const mask = graniteCoverMask(tile.landcover);
  assert.ok(hasGraniteTerrainFinish(tile));
  assert.deepEqual(build(tile).data.graniteCover, mask);
  const edge = [];
  let jump = 0;
  for (let x = 56; x <= 440; x += 2) {
    const centre = 0.56 * x + 84;
    let lo = centre - 18, hi = centre + 18;
    assert.ok(coverAt(mask, tile, x, lo)[1] > 0.99);
    assert.ok(coverAt(mask, tile, x, hi)[1] < 0.01);
    if (x > 280) assert.ok(coverAt(mask, tile, x, hi)[2] > 0.99);
    while (hi - lo > 0.01) {
      const mid = (lo + hi) / 2;
      if (coverAt(mask, tile, x, mid)[1] >= 0.5) lo = mid;
      else hi = mid;
    }
    edge.push((lo + hi) / 2);
    for (let y = centre - 10; y < centre + 10; y += 0.25) {
      const here = coverAt(mask, tile, x, y)[1];
      jump = Math.max(jump, Math.abs(coverAt(mask, tile, x, y + 0.25)[1] - here),
        Math.abs(coverAt(mask, tile, x + 0.25, y)[1] - here));
    }
  }
  let run = 0, longest = 0;
  for (let i = 1; i < edge.length; i++) {
    run = Math.abs(edge[i] - edge[i - 1]) < 0.04 ? run + 2 : 0;
    longest = Math.max(longest, run);
  }
  assert.ok(jump < 0.1 && longest <= 6);
  assert.ok(Math.abs((edge.at(-1) - edge[0]) / 384 - 0.56) < 0.03);
  assert.equal(groundPaintLayers({ ...tile, areas: [{ cls: AREA.ROCK,
    rings: [Float32Array.of(0, 0, 32, 0, 32, 32, 0, 32)] }] }).length, 0);
  t.diagnostic(`Largest 0.25 m cover change ${jump.toFixed(3)}, longest horizontal run ${longest} m`);
});

test('v8 granite rock cells contain slabs, grus and vegetated joints at Monsanto and Estrela', t => {
  const regional = [];
  for (const [site, lat, lon] of [['Monsanto', 40.039, -7.115], ['Estrela', 40.323, -7.608]]) {
    const tiles = readCliffTiles(8, lat, lon, 0);
    if (!tiles.length) return t.skip(`The ${site} v8 fixture is unavailable`);
    let cells = 0, slabs = 0, plants = 0, relief = 0, natural = 0, naturalSlabs = 0, naturalPlants = 0;
    for (const tile of tiles) {
      const { graniteCover: mask } = build(tile).data, sample = terrainSampler(tile), gradient = [];
      const { cls, n } = tile.landcover;
      for (let i = 0; i < cls.length; i++) {
        if (![LC.ROCK, LC.GRASS, LC.SCRUB, LC.DEFAULT].includes(cls[i])) continue;
        const x = (i % n + 0.5) * tile.size / n, y = (Math.floor(i / n) + 0.5) * tile.size / n;
        const h = sample(x, y, gradient);
        const slope = 1 - 1 / Math.hypot(1, ...gradient);
        const { rock, vegetation, weight, bump } = sampleGraniteGround({ zone: tile.zone,
          e: tile.originX + x, n: tile.originY + y, h, slope, cover: coverAt(mask, tile, x, y) });
        if (weight < 0.95) continue;
        natural++;
        naturalSlabs += Number(rock >= 0.65);
        naturalPlants += Number(vegetation >= 0.35);
        if (cls[i] !== LC.ROCK) continue;
        cells++;
        slabs += Number(rock >= 0.65);
        plants += Number(vegetation >= 0.35);
        relief += Math.abs(bump);
      }
    }
    t.diagnostic(`${site}: ${cells} mapped rock cells, ${(100 * slabs / cells).toFixed(1)}% slab, ${(100 * plants / cells).toFixed(1)}% vegetation, ${(100 * (cells - slabs - plants) / cells).toFixed(1)}% mixed or grus`);
    t.diagnostic(`${site}: ${natural} eligible natural cells, ${(100 * naturalSlabs / natural).toFixed(1)}% slab, ${(100 * naturalPlants / natural).toFixed(1)}% vegetation`);
    regional.push({ slabs: naturalSlabs / natural, plants: naturalPlants / natural });
    assert.ok(cells > 3000 && slabs / cells > 0.20 && plants / cells > 0.17 && plants / cells < 0.70);
    assert.ok((cells - slabs - plants) / cells > 0.06, 'grus or a mixed finish between slabs and vegetation');
    assert.ok(relief / cells > 0.004);
  }
  assert.ok(regional[0].plants > 0.50 && regional[0].slabs >= 0.12 && regional[0].slabs <= 0.23);
  assert.ok(regional[1].slabs >= 0.26 && regional[1].slabs <= 0.40);
  assert.deepEqual([...graniteCoverMask({ n: 1, cls: Uint8Array.of(LC.WATER) }).pixels], [0, 0, 255, 255]);
});

test('granite fracture sets have straight centrelines, interrupted runs and variable widths', t => {
  const slopes = [[0.838, 0.546], [-0.454, 0.891]];
  const gap = Math.acos(slopes[0][0] * slopes[1][0] + slopes[0][1] * slopes[1][1]) * 180 / Math.PI;
  assert.ok(gap > 80 && gap < 92);
  for (const [axis, [dx, dy]] of slopes.entries()) {
    const spacing = axis ? 36 : 27, norm = dx * dx + dy * dy;
    const widths = [];
    let peakDrift = 0, absent = 0, lines = 0;
    const row = Math.floor((86960 * dx + 41415 * dy) / spacing);
    for (let r = row - 2; r <= row + 2; r++) {
      const centres = [];
      for (let v = 0; v < 150; v++) {
        let min = Infinity, max = -Infinity;
        for (let u = 0; u < spacing * 20; u++) {
          const across = r * spacing + u / 20;
          const { joints } = sampleGranitePockets((dx * across - dy * v) / norm,
            (dy * across + dx * v) / norm);
          if (joints[axis] < 0.30) continue;
          min = Math.min(min, u / 20);
          max = Math.max(max, u / 20);
        }
        lines++;
        if (!Number.isFinite(min)) absent++;
        else {
          widths.push(max - min);
          centres.push((min + max) / 2);
        }
      }
      if (centres.length) peakDrift = Math.max(peakDrift, Math.max(...centres) - Math.min(...centres));
    }
    widths.sort((a, b) => a - b);
    const p10 = widths[Math.floor(widths.length * 0.10)], p90 = widths[Math.floor(widths.length * 0.90)];
    t.diagnostic(`Set ${axis + 1}: ${p10.toFixed(2)}–${p90.toFixed(2)} m p10–p90 width, centre drift ≤ ${peakDrift.toFixed(2)} m over 150 m, ${(100 * absent / lines).toFixed(0)}% gaps`);
    assert.ok(peakDrift <= 0.16 && p90 - p10 > 0.5 && absent / lines > 0.10 && absent / lines < 0.80);
  }
});

test('granite retains soil in concavities and around grounded tors, with a neutral planar control', () => {
  const landcover = { n: 32, cls: new Uint8Array(32 ** 2).fill(LC.ROCK) }, size = 128;
  const from = (mask, x, y) => 255 - mask.pixels[(y * mask.side + x) * 4 + 3];
  const plane = (x, y) => 700 + 0.13 * x - 0.09 * y;
  assert.equal(from(graniteCoverMask(landcover, size, plane), 8, 8), 0);
  const bowl = (x, y) => plane(x, y) + (0.008 * ((x - 68) ** 2 + (y - 68) ** 2));
  assert.ok(from(graniteCoverMask(landcover, size, bowl), 8, 8) > 120);
  const record = Float32Array.of(68, 710, -68, 0, 12, 9, 10, 0, 0, 0);
  assert.ok(from(graniteCoverMask(landcover, size, plane, record, record.length), 8, 8) > 180);
  record[7] = 2;
  assert.equal(from(graniteCoverMask(landcover, size, plane, record, record.length), 8, 8), 0);
  const point = { zone: ZONE.MAINLAND, e: 86965, n: 41419, h: 700, footprint: 0.3, cover: [0.2, 0.7, 0] };
  const gentle = sampleGraniteGround({ ...point, slope: 0.03 });
  const steep = sampleGraniteGround({ ...point, slope: 0.29 });
  const retained = sampleGraniteGround({ ...point, cover: [0.2, 0.7, 0, 0.85], slope: 0.03 });
  assert.ok(steep.rock > gentle.rock && gentle.rock > retained.rock && retained.vegetation > gentle.vegetation);
});
