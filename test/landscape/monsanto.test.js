import assert from 'node:assert/strict';
import test from 'node:test';
import { LC, RF, ROAD, ZONE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { SURVEY } from '../../client/landmarks/centro/survey-index.js';
import { MODEL, MONSANTO_TOR_MODELS, MONSANTO_TOR_NEAR_MODELS, STRIDE, UPLAND_TOR_MODELS,
  build } from '../../client/landscape/build.js';
import { contains } from '../../client/landscape/fields.js';
import { modelData } from '../../client/landscape/models.js';
import { filterMonsantoTors, monsantoTorRadius } from '../../client/landscape/monsanto.js';
import { QUALITY, planScatter } from '../../client/landscape/plugin.js';
import { readTorTiles, TOR_CAMERAS } from '../../client/landscape/tor-audit.mjs';

function readControl(t, site, radius) {
  const [lat, lon, h] = TOR_CAMERAS[site], [e, n] = project(0, lon, lat);
  const observer = { zone: 0, e, n, h };
  try {
    return { observer, tiles: readTorTiles(8, e, n, radius) };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    t.skip(`The ${site} v8 control tiles are unavailable`);
    return {};
  }
}

const segmentDistance = (x, y, a, b, c, d) => {
  const dx = c - a, dy = d - b, length2 = dx * dx + dy * dy;
  const t = length2 ? Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / length2)) : 0;
  return Math.hypot(x - a - t * dx, y - b - t * dy);
};

test('Monsanto v8 has buried jointed granite piles with footprint and carriageway clearance', t => {
  const { observer, tiles } = readControl(t, 'Monsanto', 2);
  if (!tiles) return;
  const entries = tiles.map(tile => build(tile).data);
  const tors = [];
  for (const [j, entry] of entries.entries()) {
    const sample = terrainSampler(tiles[j]);
    const values = entry.groups.find(group => group.model === MODEL.TOR)?.values ?? [];
    for (let i = 0; i < values.length; i += STRIDE) {
      const [x, h, z, , width, height, , type] = values.subarray(i, i + STRIDE);
      tors.push({ e: entry.originX + x, n: entry.originY - z, h, width, height, type,
        buried: (sample(x, -z) - h) / height });
    }
  }
  assert.ok(tors.length >= 900 && tors.length < 1800, String(tors.length));
  const sizes = tors.map(tor => tor.width).sort((a, b) => a - b);
  assert.ok(sizes[0] >= 1 && sizes[0] < 2 && sizes.at(-1) <= 15 && sizes.at(-1) > 14.5);
  const caps = tors.filter(tor => tor.type === 2);
  const ground = tors.filter(tor => tor.type !== 2);
  const primaries = ground.filter(tor => tor.type === 0);
  const primaryWidths = primaries.map(tor => tor.width).sort((a, b) => a - b);
  assert.ok(primaryWidths[Math.floor(primaries.length * 0.50)] > 8);
  assert.ok(primaryWidths[Math.floor(primaries.length * 0.90)] > 12);
  const clustered = primaries.filter(tor => tors.some(other => other.type === 1 &&
    Math.hypot(tor.e - other.e, tor.n - other.n) < 0.52 * (tor.width + other.width)));
  const giants = primaries.filter(tor => tor.height * (0.96 - tor.buried) >= 5 &&
    tor.height * (0.96 - tor.buried) <= 15);
  assert.ok(clustered.length / primaries.length > 0.45);
  assert.ok(giants.length / primaries.length > 0.10);
  assert.ok(ground.every(tor => tor.buried >= 0.229));
  assert.ok(ground.filter(tor => tor.buried > 0.6).length < ground.length * 0.1);
  assert.ok(caps.length > 15 && caps.length < primaries.length / 4);
  for (const cap of caps) {
    assert.ok(tors.some(rock => rock.type === 0 && rock.h < cap.h &&
      Math.hypot(rock.e - cap.e, rock.n - cap.n) < 0.20 * rock.width), 'each upper rock has a supporting base');
  }
  let buildingGap = Infinity, roadGap = Infinity;
  for (const tile of tiles) for (const rock of tors) {
    const x = rock.e - tile.originX, y = rock.n - tile.originY, radius = monsantoTorRadius(rock.width, rock.height);
    if (x < -65 || y < -65 || x > tile.size + 65 || y > tile.size + 65) continue;
    for (const { ring } of tile.buildings) {
      assert.equal(contains([ring], x, y), false);
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        buildingGap = Math.min(buildingGap, segmentDistance(x, y, ring[j], ring[j + 1], ring[i], ring[i + 1]) - radius);
      }
    }
    for (const { cls, flags, width, pts } of tile.roads) {
      if (flags & RF.TUNNEL || cls >= ROAD.RIVER && cls !== ROAD.WALL && cls !== ROAD.CITY_WALL) continue;
      for (let i = 2; i < pts.length; i += 2) {
        const gap = segmentDistance(x, y, pts[i - 2], pts[i - 1], pts[i], pts[i + 1]) - radius - Math.max(1, width) / 2;
        roadGap = Math.min(roadGap, gap);
      }
    }
  }
  assert.ok(buildingGap >= 1.59, String(buildingGap));
  assert.ok(roadGap >= 1.19, String(roadGap));
  const catalogue = modelData();
  for (const id of [...MONSANTO_TOR_MODELS, ...MONSANTO_TOR_NEAR_MODELS]) {
    const shape = catalogue[id];
    for (let i = 0; i < shape.positions.length; i += 3) {
      assert.ok(Math.hypot(shape.positions[i], shape.positions[i + 2]) <= 0.5);
      assert.ok(Math.abs(Math.hypot(...shape.normals.subarray(i, i + 3)) - 1) < 0.0001);
    }
  }
  const profiles = MONSANTO_TOR_MODELS.map(id => catalogue[id].positions.join(','));
  assert.equal(new Set(profiles).size, 3);
  assert.ok(MONSANTO_TOR_MODELS.every(id => catalogue[id].tris === 80));
  for (const preset of Object.keys(QUALITY)) {
    const plan = planScatter(entries, observer, preset, catalogue);
    const counts = MONSANTO_TOR_MODELS.map((id, i) =>
      plan.groups[id].length + plan.groups[MONSANTO_TOR_NEAR_MODELS[i]].length);
    assert.ok(counts.every(count => count > 0));
    assert.ok(plan.triangles <= QUALITY[preset].budget && plan.draws <= Object.keys(MODEL).length);
    t.diagnostic(`${preset}: ${plan.draws} draws, ${plan.triangles} triangles; tor forms ${counts.join('/')}`);
  }
  t.diagnostic(`${tors.length} tors, ${caps.length} upper rocks; ${sizes[0].toFixed(2)}–${sizes.at(-1).toFixed(2)} m wide; minimum building / road gaps ${buildingGap.toFixed(2)} / ${roadGap.toFixed(2)} m`);
  t.diagnostic(`${clustered.length}/${primaries.length} bases in piles, ${giants.length} exposed 5–15 m; burial ${(Math.min(...ground.map(tor => tor.buried)) * 100).toFixed(1)}–${(Math.max(...ground.map(tor => tor.buried)) * 100).toFixed(1)}%; 80 triangles per far rock`);
});

test('live Monsanto scatter removes a cap with its obstructed base and keeps the remaining tilts aligned', () => {
  const record = (x, y, role) => [x, 600, -y, 0, 6, 5, 5, role, 0.5, 0];
  const values = Float32Array.of(...record(40, 40, 0), ...record(49, 40, 1), ...record(42, 40, 2), ...record(30, 30, 0));
  const tilts = Float32Array.of(0, 0, 0.1, 0, 0, 0.1, 0.2, 0.2);
  const group = { model: MODEL.TOR, values, tilts };
  const ring = Float32Array.of(36, 36, 41, 36, 41, 43, 36, 43);
  assert.equal(filterMonsantoTors(group, [{ ring }], STRIDE, 512), group);
  const visible = filterMonsantoTors(group, [{ ring, synthetic: true }], STRIDE, 512);
  assert.deepEqual(visible.values, Float32Array.of(...record(49, 40, 1), ...record(30, 30, 0)));
  assert.deepEqual(visible.tilts, Float32Array.of(0.1, 0, 0.2, 0.2));
  assert.equal(group.values.length, 4 * STRIDE);
});

test('Penedono and Sintra continue to use their existing scatter families', t => {
  for (const site of ['Penedono', 'Sintra']) {
    const { observer, tiles } = readControl(t, site, 2);
    if (!tiles) return;
    const entries = tiles.map(tile => build(tile).data).filter(Boolean);
    const plan = planScatter(entries, observer, 'high', modelData());
    for (const model of [...MONSANTO_TOR_MODELS, ...MONSANTO_TOR_NEAR_MODELS]) {
      assert.equal(plan.groups[model].length, 0);
    }
    assert.ok(plan.draws > 0);
    assert.ok(plan.triangles <= QUALITY.high.budget);
  }
});

test('upland granite requires both an exposed granite region and ground above 1,600 metres', () => {
  const [x, y] = tileOf(0, ...project(ZONE.MAINLAND, -7.58, 40.33));
  const make = (zone, x, y, h, lc = LC.ROCK) => {
    const tile = emptyTile(zone, 0, x, y);
    tile.landcover.cls.fill(lc);
    tile.terrain.heights.fill(h);
    return build(tile).data.groups.filter(group => UPLAND_TOR_MODELS.includes(group.model)).flatMap(group => [...group.values]);
  };
  assert.equal(make(ZONE.MAINLAND, x, y, 1399).length, 0);
  assert.equal(make(ZONE.MAINLAND, x, y, 1599).length, 0);
  assert.equal(make(ZONE.MAINLAND, 0, 0, 1750).length, 0);
  assert.equal(make(ZONE.MAINLAND, x, y, 1750, LC.RESIDENTIAL).length, 0);
  assert.equal(make(ZONE.MADEIRA, x, y, 1750).length, 0);
  const high = make(ZONE.MAINLAND, x, y, 1750);
  assert.ok(high.length > 10 * STRIDE);
  assert.deepEqual(high, make(ZONE.MAINLAND, x, y, 1750));
});

test('Estrela v8 emits compact corestone stacks and whalebacks with Torre, building and road clearance', t => {
  const { observer, tiles } = readControl(t, 'Estrela', 2);
  if (!tiles) return;
  const landmark = SURVEY.find(item => item.id === 'torre-da-serra-da-estrela');
  const [torreE, torreN] = project(ZONE.MAINLAND, landmark.lon, landmark.lat);
  const entries = tiles.map(tile => build(tile).data);
  const rocks = [];
  for (const [j, tile] of tiles.entries()) {
    const sample = terrainSampler(tile);
    for (const { model, values } of entries[j].groups.filter(group => UPLAND_TOR_MODELS.includes(group.model))) {
      for (let i = 0; i < values.length; i += STRIDE) {
        const x = values[i], y = -values[i + 2], width = values[i + 4];
        const rock = { e: tile.originX + x, n: tile.originY + y, width, altitude: sample(x, y), model };
        rocks.push(rock);
        assert.ok(rock.altitude >= 1599.99);
        assert.ok(Math.hypot(rock.e - torreE, rock.n - torreN) - width * 0.73 >= landmark.radius - 0.001);
      }
    }
  }
  const widths = rocks.map(rock => rock.width).sort((a, b) => a - b);
  assert.ok(rocks.length >= 500 && rocks.length <= 2000, String(rocks.length));
  assert.ok(widths[0] >= 3.5 && widths.at(-1) <= 14.2 && widths.at(-1) >= 12);
  assert.ok(widths[Math.floor(widths.length * 0.5)] < 5);
  assert.ok(rocks.filter(rock => rock.model === MODEL.TOR_WHALEBACK).length > 40);
  let buildingGap = Infinity, roadGap = Infinity;
  for (const tile of tiles) for (const rock of rocks) {
    const x = rock.e - tile.originX, y = rock.n - tile.originY, radius = rock.width * 0.73;
    if (x < -65 || y < -65 || x > tile.size + 65 || y > tile.size + 65) continue;
    for (const { ring } of tile.buildings) {
      assert.equal(contains([ring], x, y), false);
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        buildingGap = Math.min(buildingGap, segmentDistance(x, y, ring[j], ring[j + 1], ring[i], ring[i + 1]) - radius);
      }
    }
    for (const { cls, flags, width, pts } of tile.roads) {
      if (flags & RF.TUNNEL || cls >= ROAD.RIVER && cls !== ROAD.WALL && cls !== ROAD.CITY_WALL) continue;
      for (let i = 2; i < pts.length; i += 2) {
        roadGap = Math.min(roadGap, segmentDistance(x, y, pts[i - 2], pts[i - 1], pts[i], pts[i + 1]) -
          radius - Math.max(1, width) / 2);
      }
    }
  }
  assert.ok(Number.isFinite(buildingGap) && buildingGap >= 1.59, String(buildingGap));
  assert.ok(Number.isFinite(roadGap) && roadGap >= 1.19, String(roadGap));
  const catalogue = modelData();
  for (const preset of Object.keys(QUALITY)) {
    const plan = planScatter(entries, observer, preset, catalogue);
    assert.ok(UPLAND_TOR_MODELS.every(model => plan.groups[model].length > 0));
    assert.ok(plan.triangles <= QUALITY[preset].budget);
  }
  t.diagnostic(`${rocks.length} tors; building / road gaps ${buildingGap.toFixed(2)} / ${roadGap.toFixed(2)} m`);
});
