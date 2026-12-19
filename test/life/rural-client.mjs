import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { AREA, LC, RF, ROAD } from '../../shared/enums.js';
import { insidePolygon } from '../../client/decor/sites.js';
import { waterSites } from '../../client/decor/water-sites.js';
import { roadClearance } from '../../client/life/civic-sites.js';
import { MODEL, STRIDE } from '../../client/landscape/build.js';
import { BIOME, COVER } from '../../client/landscape/biomes.js';
import { modelData } from '../../client/landscape/models.js';
import { vineyardModel } from '../../client/landscape/vineyard.js';
import { Mesh } from '../../client/props/mesh.js';
import { HERITAGE_MODELS } from '../../client/props/heritage-models.js';
import { MONTADO_MODELS } from '../../client/props/montado.js';
import { MONTADO_TREES } from '../../client/props/trees.js';
import { RURAL_REACH, ruralPose } from '../../client/life/rural-runtime.js';
import { encodePng } from '../../tools/qa/png.mjs';
import { bakeReader } from '../bake.mjs';
import { makeClientProbe, withBundle } from './civic-client.mjs';
import { LINEAR_THREE } from './civic-matrix.mjs';
import { layerFor } from './civic-scene.mjs';

const readTile = bakeReader();
const revision = '701b4ee';
const workerIds = ['decor', 'life', 'landscape'];
const range = 155;
const expected = {
  flock: { sheep: 5, shepherd: 1, dog: 1 }, cork: { 'cork-cutter': 1, 'cork-hauler': 1 },
  vine: { picker: 2 }, tractor: { tractor: 1 }, fountain: { 'water-woman': 1 }, bench: { 'bench-man': 1 },
  dog: { dog: 1 }, chickens: { chicken: 2 }, crossing: { cow: 2, farmer: 1 },
};
const proofPixels = { flock: 100, crossing: 120, cork: 1000, vine: 400, tractor: 3500,
  fountain: 850, bench: 450, chickens: 65, dog: 120 };
const permittedVegetation = new Map([
  [MODEL.VINE, 0x5c6e36], [MODEL.TRELLIS, 0x678639], [MODEL.TERRACE, 0x877b69],
  [MODEL.OAK, 0x69734a], [MODEL.MONTADO_OAK, 0x69734a],
]);
let shapes, vineyardShape, montadoShapes, fountainShapes;
const mesh = m => ({ attributes: { position: { array: m.positions } }, ...(m.indices ? { index: { array: m.indices } } : {}) });

export function readRuralViews() {
  return JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w358-r18.json', import.meta.url), 'utf8'));
}

export function ruralLayer(view, furniture) {
  const civic = layerFor(view, furniture);
  const transform = new Float32Array(16);
  function layer(ctx, draw, matrixPose, input) {
    civic(ctx, draw, matrixPose, input);
    if (!shapes) {
      shapes = modelData().map(mesh);
      vineyardShape = mesh(vineyardModel());
      montadoShapes = MONTADO_MODELS.map((name, i) => {
        const prop = new Mesh();
        MONTADO_TREES[i](prop);
        return [name, prop.toGeometry(LINEAR_THREE)];
      });
      fountainShapes = Object.fromEntries(Object.entries(HERITAGE_MODELS).filter(([name]) => name.startsWith('fountain-'))
        .map(([name, build]) => {
          const prop = new Mesh();
          build(prop, false);
          return [name, prop.toGeometry(LINEAR_THREE)];
        }));
    }
    for (const tile of input.tiles) {
      const base = ctx.origin.local(tile.originX, tile.originY, 0);
      if (view.rural.kind === 'cork') for (const { model, matrices } of tile.instances) {
        const tree = montadoShapes.find(([name]) => name === model.split('@')[0]);
        if (!tree) continue;
        for (let i = 0; i < matrices.length; i += 16) {
          if (Math.hypot(tile.originX + matrices[i + 12] - ctx.player.e,
            tile.originY - matrices[i + 14] - ctx.player.n) <= range)
            draw({ pose: matrixPose(matrices, i, base), geometry: tree[1] });
        }
      }
      if (view.rural.kind === 'fountain') for (const { model, matrices } of tile.instances) {
        const geometry = fountainShapes[model.split('@')[0]];
        if (!geometry) continue;
        for (let i = 0; i < matrices.length; i += 16) {
          const d = Math.hypot(tile.originX + matrices[i + 12] - ctx.player.e, tile.originY - matrices[i + 14] - ctx.player.n);
          if (d < 20) draw({ name: 'mounted-fountain', d, pose: matrixPose(matrices, i, base), geometry });
        }
      }
      const landscape = tile.plugins.landscape;
      for (const { model, values } of landscape?.groups ?? []) {
        const colour = permittedVegetation.get(model);
        if (!colour) continue;
        for (let i = 0; i < values.length; i += STRIDE) {
          const x = values[i], h = values[i + 1], z = values[i + 2], yaw = values[i + 3];
          if (Math.hypot(tile.originX + x - ctx.player.e, tile.originY - z - ctx.player.n) > range) continue;
          const [sx, sy, sz] = values.subarray(i + 4, i + 7);
          const c = Math.cos(yaw), s = Math.sin(yaw);
          transform.set([c * sx, 0, -s * sx, 0, 0, sy, 0, 0, s * sz, 0, c * sz, 0, x, h, z, 1]);
          const mountedModel = model === MODEL.OAK && landscape.biome === BIOME.ALENTEJO ? MODEL.MONTADO_OAK : model;
          const geometry = model === MODEL.VINE && values[i + 7] === COVER.TERRACE ? vineyardShape : shapes[mountedModel];
          draw({ pose: matrixPose(transform, 0, base), geometry, flat: colour });
        }
      }
    }
  }
  return Object.assign(layer, civic, {
    range, threshold: 1, ruralLabels: true,
    inspectFrame(buffers, subjects) {
      civic.inspectFrame(buffers, subjects);
      if (view.rural.kind !== 'tractor') return;
      const { labels, frame } = buffers;
      for (let i = 0; i < labels.length; i++) {
        const subject = subjects[labels[i]];
        if (subject?.name !== 'rural-tractor') continue;
        const colour = frame[i] & 0xffffff;
        if (colour === 0x88715a || colour === 0x8e754e) subject.trailerPixels = (subject.trailerPixels ?? 0) + 1;
        if (colour === 0x6b93a0) subject.cabPixels = (subject.cabPixels ?? 0) + 1;
      }
    },
  });
}

export function instanceCounts(life) {
  const totals = { calls: 0, triangles: 0, instances: 0 };
  const counts = new Map();
  for (const [model, batch] of life.models.batches) {
    if (model === 'walkerShadow' || !batch.mesh.visible || !batch.mesh.count) continue;
    totals.calls++;
    totals.instances += batch.mesh.count;
    totals.triangles += batch.triangles * batch.mesh.count;
    for (let i = 0; i < batch.mesh.count; i++) {
      const m = batch.mesh.instanceMatrix.array.subarray(i * 16, (i + 1) * 16);
      const [e, n] = life.ctx.origin.absolute(m[12], m[13], m[14]);
      const key = [life.ctx.player.zone, Math.floor(e / 512), Math.floor(n / 512)].join('/');
      const tile = counts.get(key) ?? { batches: new Set(), triangles: 0, instances: 0 };
      tile.batches.add(model);
      tile.triangles += batch.triangles;
      tile.instances++;
      counts.set(key, tile);
    }
  }
  const tiles = Object.fromEntries([...counts].map(([key, p]) => [key, { ...p, batches: p.batches.size }]));
  return { totals, tiles };
}

function verifySafety(life, view, payloads, witnesses) {
  const world = new Map(payloads.map(p => [[p.zone, 0, p.originX / 512, p.originY / 512].join('/'), p]));
  const caches = new Map();
  const checkTile = key => {
    if (caches.has(key)) return caches.get(key);
    const [zone, , x, y] = key.split('/').map(Number), p = world.get(key);
    assert.ok(p, key);
    const raw = readTile(zone, x, y);
    const tile = { ...raw, zone, x, y, originX: x * 512, originY: y * 512, size: 512 };
    const roads = tile.roads.map(r => r.flags & RF.BRIDGE ? { ...r, flags: r.flags & ~RF.BRIDGE } : r);
    const use = { tile, payload: p, road: roadClearance(roads, 4.2), water: waterSites(tile) };
    caches.set(key, use);
    return use;
  };
  function footprint(q, x, y) {
    const { tile, payload, road, water } = checkTile(q.tile), { radius } = q.member;
    assert.ok(!road(x, y, radius + .18, true), `${view.name}: ${q.member.role} crossed a carriageway`);
    const { n, cls } = tile.landcover;
    for (const [dx, dy] of [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]]) {
      const e = x + dx, s = y + dy;
      assert.ok(e > 0 && s > 0 && e < 512 && s < 512);
      assert.ok(![LC.SEA, LC.WATER, LC.WETLAND].includes(cls[Math.floor(s * n / 512) * n + Math.floor(e * n / 512)]));
      assert.ok(!Number.isFinite(water?.level(e, s)), `${view.name}: wet footprint`);
      assert.ok(!payload.colliders.some(b => insidePolygon([b.ring, ...(b.holes ?? [])], e, s)),
        `${view.name}: mounted building obstructs the ${q.member.role} footprint`);
      assert.ok(!tile.buildings.some(b => b.ring?.length >= 6 && insidePolygon([b.ring, ...(b.holes ?? [])], e, s)));
      assert.ok(!tile.areas.some(a => [AREA.PARKING, AREA.ROAD_AREA, AREA.WATER].includes(a.cls) && insidePolygon(a.rings, e, s)));
    }
  }
  const reach = life.models.observer ?? life.ctx.player;
  for (const q of witnesses) {
    const { member, site, pose, model, index } = q, { tile, payload } = checkTile(q.tile);
    assert.ok(Math.hypot(pose.e - reach.e, pose.n - reach.n, pose.h - reach.h) <= RURAL_REACH + .001);
    const batch = life.models.batches.get(model);
    assert.ok(batch.mesh.visible && batch.mesh.parent && index < batch.mesh.count);
    const matrix = batch.mesh.instanceMatrix.array.subarray(index * 16, index * 16 + 16);
    const coords = life.ctx.origin.absolute(matrix[12], matrix[13], matrix[14]);
    assert.ok(Math.hypot(coords[0] - pose.e, coords[1] - pose.n, coords[2] - pose.h) < .02);
    if (site.kind === 'bench') {
      footprint(q, site.fixture.x, site.fixture.y);
      for (const width of [-.097, .097]) {
        const x = matrix[12] + width * matrix[0] - .406 * matrix[8];
        const z = matrix[14] + width * matrix[2] - .406 * matrix[10];
        const [e, n] = life.ctx.origin.absolute(x, matrix[13], z);
        assert.ok(Math.hypot(e - tile.originX - site.foot.x, n - tile.originY - site.foot.y) < .12);
        footprint(q, e - tile.originX, n - tile.originY);
      }
    } else footprint(q, pose.e - tile.originX, pose.n - tile.originY);
    // Sample the continuous translation more finely than the worker packing.
    if (member.dx || member.dy) for (let i = 0; i <= 24; i++) {
      footprint(q, member.x + member.dx * i / 24, member.y + member.dy * i / 24);
    }
    if (site.kind === 'tractor' || site.kind === 'crossing') {
      const paths = tile.roads.filter(r => r.id === site.source &&
        (r.cls === ROAD.TRACK || site.kind === 'crossing' && r.cls === ROAD.PATH));
      assert.ok(paths.length);
      if (member.role === 'cow') {
        const crossing = paths.some(({ pts }) => {
          for (let i = 2; i < pts.length; i += 2) {
            const a = pts[i - 2], b = pts[i - 1], dx = pts[i] - a, dy = pts[i + 1] - b;
            const determinant = member.dx * dy - member.dy * dx;
            if (!determinant) continue;
            const t = ((a - member.x) * dy - (b - member.y) * dx) / determinant;
            const u = ((a - member.x) * member.dy - (b - member.y) * member.dx) / determinant;
            if (t > 0 && t < 1 && u >= 0 && u <= 1) return true;
          }
          return false;
        });
        assert.ok(crossing, `${view.name}: a cow's trajectory must cross the mapped lane`);
      }
    }
    if (site.kind === 'vine') {
      for (const [i, rows] of site.rows.entries()) {
        assert.equal(rows.length, 2);
        const p = site.members[i];
        const sides = rows.map(r => (p.x - r.x) * r.dn - (p.y - r.y) * r.de);
        assert.ok(sides[0] * sides[1] * (rows[0].de * rows[1].de + rows[0].dn * rows[1].dn) < 0);
        for (const row of rows) {
          assert.ok(Math.abs((p.x - row.x) * row.dn - (p.y - row.y) * row.de) >= row.halfWidth + .39);
          const values = payload.plugins.landscape.groups.find(g => g.model === row.model)?.values;
          assert.ok(values?.some((x, i) => i % STRIDE === 0 && Math.hypot(x - row.x, values[i + 2] + row.y) < .001));
        }
      }
    }
    if (site.kind === 'cork') {
      const { x, y, name } = site.fixture;
      const cutter = site.members.find(p => p.role === 'cork-cutter');
      const reach = Math.hypot(cutter.x - x, cutter.y - y);
      assert.ok(reach >= .9 && reach < 1.2, `${view.name}: the cork cutter misses the trunk`);
      const hasFixture = name === 'landscape-montado-oak' ?
        payload.plugins.landscape?.groups.some(g => g.model === site.fixture.model &&
          g.values.some((px, i) => i % STRIDE === 0 && Math.hypot(px - x, g.values[i + 2] + y) < .001)) :
        payload.instances.some(b => b.model.split('@')[0] === name &&
          b.matrices.some((px, i) => i % 16 === 12 && Math.hypot(px - x, b.matrices[i + 2] + y) < .001));
      assert.ok(hasFixture, 'Cork harvest must use a cork oak in the worker payload');
    }
    if (site.kind === 'fountain' || site.kind === 'bench') {
      assert.ok(payload.instances.some(b => b.model.split('@')[0] === site.fixture.name &&
        b.matrices.some((x, i) => i % 16 === 12 && Math.hypot(x - site.fixture.x, b.matrices[i + 2] + site.fixture.y) < .001)));
    }
  }
}

export async function inspectRuralViews(views, { baseline, raster = false, report } = {}) {
  return withBundle(true, async base => {
    const probe = await makeClientProbe(base, LINEAR_THREE, { workerIds, frameLayer: ruralLayer });
    const result = [];
    for (const view of views) {
      let detail;
      const frame = await probe(view, raster && !baseline, ({ life, tiles }) => {
        const metrics = instanceCounts(life);
        if (baseline) {
          detail = { name: view.name, ...metrics };
          return;
        }
        const witnesses = life.rural.witnesses.slice();
        const key = view.rural.tile.replace('/', '/0/');
        const target = witnesses.filter(q => q.tile === key &&
          q.site.id === view.rural.id && q.site.kind === view.rural.kind);
        for (const [role, minimum] of Object.entries(expected[view.rural.kind]))
          assert.ok(target.filter(p => p.member.role === role).length >= minimum, `${view.name} did not submit ${role}. ` +
            JSON.stringify({ key, loaded: [...life.rural.tiles.keys()], target: target.map(q => q.member.role),
              events: life.rural.tiles.get(key)?.events.map(s => [s.kind, s.id]),
              monthDay: life.monthDay, day: life.civilDay, elapsed: life.elapsed, rain: life.weather.rain,
              visibility: life.rural.tiles.get(key)?.events.find(s => s.id === view.rural.id)?.members.map(m =>
                life.visible(ruralPose(life.rural.tiles.get(key), { id: view.rural.id, kind: view.rural.kind }, m,
                  { time: life.elapsed, day: life.civilDay }).pose, m.radius + .9)),
              batches: [...life.models.batches].map(([model, b]) => [model, b.triangles, b.used]),
              published: witnesses.map(q => [q.tile, q.site.kind, q.site.id, q.member.role]) }));
        verifySafety(life, view, tiles, witnesses);
        const triangles = witnesses.reduce((sum, q) => sum + life.models.batches.get(q.model).triangles, 0);
        assert.equal(life.rural.triangles, triangles, 'Outdoor budget must use published instances');
        assert.ok(triangles <= 4700, 'High quality rural cap');
        detail = { name: view.name, ...metrics, ruralTriangles: triangles, nearby: target.map(q => ({
          role: q.member.role, model: q.model, e: q.pose.e, n: q.pose.n, source: q.site.source,
        })) };
      });
      if (raster && !baseline) {
        const seen = detail.nearby.flatMap(p => {
          const threshold = view.rural.kind === 'flock' && p.role === 'dog' ? 45 : proofPixels[view.rural.kind];
          const subject = frame.subjects.find(s => s.name === p.model.split('@')[0] &&
            Math.hypot(s.e - p.e, s.n - p.n) < .06 && s.pixels >= threshold);
          return subject ? [{ ...subject, role: p.role }] : [];
        });
        assert.ok(seen.length >= Math.min(2, detail.nearby.length), view.name + ' not visible at the original transform. ' +
          JSON.stringify(frame.subjects.filter(s => s.name.startsWith('rural-'))));
        const important = view.rural.kind === 'flock' ? ['shepherd', 'dog'] : view.rural.kind === 'crossing' ? ['farmer'] : [];
        for (const role of important) assert.ok(seen.some(p => p.role === role), `${view.name}: ${role} is occluded`);
        if (view.rural.kind === 'tractor') {
          assert.ok(seen[0].cabPixels >= 250 && seen[0].trailerPixels >= 500, `${view.name}: tractor or trailer is occluded`);
        }
        if (view.rural.kind === 'fountain') {
          assert.ok(frame.subjects.some(s => s.name === 'mounted-fountain' && s.pixels >= 1250), `${view.name}: fountain is occluded`);
        }
        detail.seen = seen.map(({ role, pixels, cabPixels, trailerPixels }) => ({ role, pixels, cabPixels, trailerPixels }));
        const dir = new URL('r18/', import.meta.url);
        mkdirSync(dir, { recursive: true });
        writeFileSync(new URL(view.name + '.png', dir), encodePng({ width: 1280, height: 720, rgba: frame.rgba }));
      }
      report?.(detail);
      result.push(detail);
    }
    return result;
  }, { baseRevision: revision, transitSurfaces: true, landscape: true, lifeTree: baseline });
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const baseline = args.find(arg => arg.startsWith('--baseline='))?.slice(11);
  const names = args.filter(arg => !arg.startsWith('--'));
  await inspectRuralViews(readRuralViews().filter(view => !names.length || names.includes(view.name)), {
    baseline, raster: args.includes('--png'), report: q => console.log(JSON.stringify(q)),
  });
}
