import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AREA, BF, LC, ROAD } from '../../shared/enums.js';
import { insidePolygon, makeSites } from '../../client/decor/sites.js';
import { waterSites } from '../../client/decor/water-sites.js';
import { roadClearance } from '../../client/life/civic-sites.js';
import { gatheringWays } from '../../client/life/gathering-ways.js';
import { laneSurface } from '../../client/life/lane-surface.js';
import { encodePng } from '../../tools/qa/png.mjs';
import { bakeReader } from '../bake.mjs';
import { gatheringModel, makeClientProbe, withBundle } from './civic-client.mjs';
import views from '../../tools/qa/cameras/polish-w358-r14.json' with { type: 'json' };

export const initialRevision = '7465e37';
const readTile = bakeReader();
const pedestrianWays = new Set([ROAD.PEDESTRIAN, ROAD.FOOTWAY, ROAD.STEPS, ROAD.PATH]);
const expected = {
  quay: /^civic-dockhand$/,
  watch: /^civic-gather0$/,
  church: /^civic-gather[01]$/,
  bus: /^civic-wait$/,
  rail: /^civic-wait$/,
};

function wayDistance(way, x, y, closed) {
  let minimum = Infinity;
  for (let i = closed ? 0 : 2; i < way.length; i += 2) {
    const j = (i - 2 + way.length) % way.length;
    const dx = way[i] - way[j], dy = way[i + 1] - way[j + 1];
    const square = dx * dx + dy * dy;
    if (!square) continue;
    const t = Math.max(0, Math.min(1, ((x - way[j]) * dx + (y - way[j + 1]) * dy) / square));
    minimum = Math.min(minimum, Math.hypot(x - way[j] - t * dx, y - way[j + 1] - t * dy));
  }
  return minimum;
}

function verifyFloor(group, poses, tile, payload) {
  const col = tile.originX / 512, row = tile.originY / 512;
  const decoded = readTile(tile.zone, col, row);
  const key = [tile.zone, col, row].join('/');
  const ways = gatheringWays[key] ?? [], water = waterSites(decoded), road = roadClearance(decoded.roads);
  const pier = decoded.areas.find(a => a.cls === AREA.PIER && a.id === group.source);
  const mapped = ways.find(([id, kind]) => id === group.source && kind ===
    (group.kind === 'rail' ? 'platform' : 'quay'))?.[2];
  const { n, cls } = decoded.landcover;
  const driving = decoded.areas.filter(a => a.cls === AREA.ROAD_AREA || a.cls === AREA.PARKING);
  const traffic = (x, y) => road(x, y, .34, true) || driving.some(a => insidePolygon(a.rings, x, y));
  const walkableFloor = laneSurface({ ...payload, terrain: undefined });
  const { roadAt } = makeSites(decoded);
  const wet = (x, y) => {
    const cover = cls[Math.floor(y * n / decoded.size) * n + Math.floor(x * n / decoded.size)];
    return cover === LC.WATER || cover === LC.SEA || Number.isFinite(water.level(x, y));
  };
  const sourceDistance = (x, y) => Math.min(mapped ? wayDistance(mapped, x, y, false) : Infinity,
    pier ? wayDistance(pier.rings[0], x, y, true) : Infinity);
  if (group.access) {
    const length = Math.hypot(group.x - group.access.x, group.y - group.access.y);
    assert.ok(length < 34 && sourceDistance(group.access.x, group.access.y) < .001, key);
    const steps = Math.ceil(length / .75);
    let shore = false;
    for (let i = 1; i <= steps; i++) {
      const t = Math.min(i / steps, Math.max(0, length - .02) / length);
      const x = group.x * (1 - t) + group.access.x * t, y = group.y * (1 - t) + group.access.y * t;
      const flooded = wet(x, y);
      assert.ok(!traffic(x, y), `Quay access crosses a road or car park at ${key}`);
      assert.ok(!decoded.buildings.some(b => !(b.flags & BF.UNDERGROUND) && b.minHeight <= 1 &&
        insidePolygon([b.ring, ...(b.holes ?? [])], x, y)), `Quay access crosses a building at ${key}`);
      assert.ok(!(flooded && length * (1 - t) > 3.2 || shore && !flooded), `Quay access crosses a basin at ${key}`);
      shore = flooded;
    }
  } else if (group.kind === 'quay') assert.ok(pier && insidePolygon(pier.rings, group.x, group.y), key);
  const distances = [];
  for (const { x, y, h } of poses) {
    assert.ok(!wet(x, y), key);
    assert.ok(!traffic(x, y), `Transport corridor at ${key}: ${x}/${y}`);
    const lane = walkableFloor?.(tile.originX + x, tile.originY + y, -Infinity) ?? -Infinity;
    if (Math.abs(lane - h) <= .24) {
      // Ground's transferred walkable ranges also contain footways and
      // steps. Require the mapped pedestrian way where those ranges occur.
      const path = roadAt(x, y, 4, r => pedestrianWays.has(r.cls));
      assert.ok(path && path.d2 <= (path.segment.route.width / 2 + .28) ** 2,
        `Unverified mounted road surface at ${key}: ${x}/${y}/${h}`);
    }
    for (const b of decoded.buildings) {
      if (b.flags & BF.UNDERGROUND || !insidePolygon([b.ring, ...(b.holes ?? [])], x, y)) continue;
      assert.ok(b.minHeight > 0 && h + 1.8 < b.baseZ + b.minHeight,
        `Figure at ${key}: ${x}/${y}/${h} overlaps building or roof ${b.id}`);
    }
    if (group.kind === 'rail') assert.ok(mapped && insidePolygon([mapped], x, y), key);
    if (group.kind !== 'quay' && group.kind !== 'watch') continue;
    if (pier && insidePolygon(pier.rings, x, y)) distances.push(0);
    else {
      const shoreline = sourceDistance(x, y);
      assert.ok(shoreline < 34, `Missing quay way association at ${key}: ${group.source}/${shoreline}`);
      distances.push(shoreline);
    }
  }
  return distances.length ? Math.max(...distances) : undefined;
}

function inspectLocalGroups(life, view, payloads) {
  const { player, origin } = life.ctx, kind = view.name.split('-')[0];
  const poseModel = kind === 'bus' || kind === 'rail' ? /^civic-(?:wait|gather0)$/ : expected[kind];
  const groups = [...life.civic.tiles.values()].flatMap(tile => {
    if (tile.zone !== player.zone) return [];
    return (tile.groups ?? []).filter(g => g.kind === kind &&
      Math.hypot(tile.originX + g.x - player.e, tile.originY + g.y - player.n) < 14).map(g => ({ tile, g }));
  });
  const submitted = new Map();
  let people = 0;
  for (const [name, batch] of life.models.batches) {
    if (!poseModel.test(name.split('@')[0])) continue;
    for (let i = 0; i < batch.mesh.count; i++) {
      const m = batch.mesh.instanceMatrix.array, j = i * 16;
      const [e, n, h] = origin.absolute(m[j + 12], m[j + 13], m[j + 14]);
      for (const group of groups) {
        const { tile, g } = group;
        const person = g.people.find(p => Math.hypot(tile.originX + p.x - e, tile.originY + p.y - n, p.h - h) < .016);
        if (!person) continue;
        if (!submitted.has(group)) submitted.set(group, []);
        submitted.get(group).push(person);
        people++;
        break;
      }
    }
  }
  const sources = [...new Set([...submitted.keys()].map(({ g }) => g.source))];
  const distances = [];
  for (const [{ g, tile }, poses] of submitted) {
    if (g.kind === 'quay') poses.push(g);
    if (g.rail) poses.push(g.rail);
    const payload = payloads.find(p => p.zone === tile.zone && p.originX === tile.originX && p.originY === tile.originY);
    assert.ok(payload, `Missing mounted tile at ${view.name}`);
    const distance = verifyFloor(g, poses, tile, payload);
    if (!Number.isFinite(distance)) continue;
    assert.ok(distance <= g.sourceDistance + .001, `${view.name} inaccurate worker source distance`);
    distances.push(distance);
  }
  return { people, sources, distances };
}

export async function gatheringProof(probe, view) {
  let positions;
  const result = await probe(view, true, ({ life, tiles }) => { positions = inspectLocalGroups(life, view, tiles); });
  const kind = view.name.split('-')[0];
  const hits = result.subjects.filter(s => gatheringModel.test(s.name));
  assert.ok(positions.people >= 2,
    `${view.name} has no local ${kind} group: ${JSON.stringify({ positions, hits: hits.slice(0, 9) })}`);
  assert.ok(hits.some(p => expected[kind].test(p.name) && p.d < 14 && p.pixels >= 260),
    `${view.name} subject absent after depth test: ${JSON.stringify(hits.slice(0, 9))}`);
  if (kind === 'quay' || kind === 'watch') {
    assert.ok(positions.distances.length && Math.max(...positions.distances) < 34, view.name);
    if (kind === 'quay') assert.ok(hits.some(p => p.name === 'civic-quay-kit' && p.d < 14 && p.pixels >= 100), view.name);
    else assert.ok(hits.some(p => p.name === 'civic-quay-rail' && p.d < 14 && p.pixels >= 80), view.name);
  }
  assert.ok(result.triangleClaim <= 10400 && result.gatheringTriangles > 0);
  assert.ok(result.gatheringCalls <= 12, `Too many shared gathering batches at ${view.name}`);
  return { ...result, positions, hits };
}

if (import.meta.main) {
  const names = process.argv.slice(2).filter(s => !s.startsWith('--'));
  const selected = views.filter(view => !names.length || names.includes(view.name));
  await withBundle(true, async base => {
    const probe = await makeClientProbe(base);
    const errors = [];
    for (const view of selected) {
      try {
        const { rgba, positions, gatheringCalls, gatheringTriangles, triangleClaim, civicCalls, hits } = await gatheringProof(probe, view);
        console.log(view.name, positions.people, `${gatheringCalls}/${gatheringTriangles}`, `${civicCalls}/${triangleClaim}`,
          positions.sources.join(','), positions.distances.map(d => d.toFixed(2)).join(',') || '-',
          hits.slice(0, 9).map(p => `${p.name}/${p.d}/${p.pixels}`).join(' '));
        if (process.argv.includes('--png')) {
          const dir = new URL('r14/', import.meta.url);
          mkdirSync(dir, { recursive: true });
          writeFileSync(new URL(view.name + '.png', dir), encodePng({ width: 1280, height: 720, rgba }));
        }
      } catch (error) {
        console.error(view.name, error.message);
        errors.push(error);
      }
    }
    if (errors.length) throw new AggregateError(errors, `${errors.length} scene checks failed`);
  }, { baseRevision: initialRevision });
}
