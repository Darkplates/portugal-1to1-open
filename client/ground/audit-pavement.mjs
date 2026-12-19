import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { RF } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { BRIDGE_MASK_ATTRIBUTE } from '../landmarks/bridge-decks.js';
import * as candidate from './build.js';
import { pavementSupport } from './pavement-support.js';
import { roadKind } from './styles.js';

const root = new URL('../../', import.meta.url);
const BIN = 8;
const PAVING = new Set(['gnd.asphalt', 'gnd.calcada', 'gnd.sett', 'gnd.dirt']);
export const AUDIT_TOLERANCE = 0.01;

export function cameraFile(name) {
  return JSON.parse(readFileSync(new URL(`tools/qa/cameras/${name}.json`, root), 'utf8'));
}

export function cameraTile({ lat, lon }, edition = 8) {
  const zone = zoneForLonLat(lon, lat);
  const [e, n] = project(zone, lon, lat);
  const [x, y] = tileOf(0, e, n), key = `${zone}/0/${x}/${y}`;
  const file = new URL(`data/tiles-v${edition}/${key}.bin.gz`, root);
  return { key, present: existsSync(file), e, n, load: () => decodeTile(gunzipSync(readFileSync(file))) };
}

// Independent vertical rays through the final Float32 positions. Index both
// the pavement and the rendered terrain, including any shoreline replacement.
export function meshRay(meshes, size) {
  const width = Math.ceil(size / BIN);
  const bins = new Array(width * width);
  for (const { key, positions: p, indices } of meshes) {
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
      const x = p[a], y = -p[a + 2], h = p[a + 1];
      const dx = p[b] - x, dy = -p[b + 2] - y, ex = p[c] - x, ey = -p[c + 2] - y;
      const det = dx * ey - dy * ex;
      if (Math.abs(det) < 1e-8) continue;
      const west = Math.max(0, Math.floor(Math.min(x, p[b], p[c]) / BIN));
      const east = Math.min(width - 1, Math.floor(Math.max(x, p[b], p[c]) / BIN));
      const south = Math.max(0, Math.floor(Math.min(y, -p[b + 2], -p[c + 2]) / BIN));
      const north = Math.min(width - 1, Math.floor(Math.max(y, -p[b + 2], -p[c + 2]) / BIN));
      const face = { key, x, y, h, dx, dy, ex, ey, det, dh: p[b + 1] - h, eh: p[c + 1] - h };
      for (let row = south; row <= north; row++) for (let col = west; col <= east; col++) {
        const index = row * width + col;
        (bins[index] ??= []).push(face);
      }
    }
  }
  return (x, y, hit) => {
    const col = Math.floor(x / BIN), row = Math.floor(y / BIN);
    if (col < 0 || col >= width || row < 0 || row >= width) return -Infinity;
    const bin = bins[row * width + col];
    if (!bin) return -Infinity;
    let top = -Infinity, key;
    for (const f of bin) {
      const px = x - f.x, py = y - f.y;
      const u = (px * f.ey - py * f.ex) / f.det, v = (f.dx * py - f.dy * px) / f.det;
      if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) continue;
      const h = f.h + u * f.dh + v * f.eh;
      if (h > top) { top = h; key = f.key; }
    }
    if (hit) hit.key = key;
    return top;
  };
}

export async function pavementRays(tile, api = candidate, terrainTile = tile) {
  await api.prepareWaterfront(tile);
  const opts = { detail: 1, quality: 'high' };
  const terrain = meshRay(api.buildTerrain(terrainTile, opts).meshes.slice(0, 1), tile.size);
  let supportOpts = opts;
  if (api !== candidate) {
    supportOpts = { ...opts };
    await candidate.prepareWaterfront(tile);
    candidate.buildTerrain(terrainTile, supportOpts);
  }
  const protectedCell = pavementSupport(tile, supportOpts).protectedCell;
  // Grade-controlled bridge decks, dedicated transit beds and mapped
  // underground passages are separate from pavement in contact with land.
  opts.maskedLineIds = new Set((tile.roads ?? []).filter(road => {
    const kind = roadKind(road);
    return kind === 'rail' || kind === 'tram' || road.layer < 0 || road.flags & (RF.BRIDGE | RF.TUNNEL);
  }).map(road => road.id));
  const paving = meshes => meshRay(meshes.filter(mesh => PAVING.has(mesh.key) &&
    !Object.keys(mesh.attrs ?? {}).some(key => key.startsWith(BRIDGE_MASK_ATTRIBUTE))), tile.size);
  return { terrain, protectedCell, roads: paving(api.buildRoads(tile, opts)), areas: paving(api.buildAreas(tile, opts)) };
}

const stats = () => ({ probed: 0, exempt: 0, below: 0, worst: null, keys: {} });

export function auditPavement(rays, west, south, east, north, step = 1) {
  const result = { roads: stats(), areas: stats(), top: stats() };
  const road = {}, area = {};
  function record(summary, x, y, d, key, exempt) {
    if (exempt) { summary.exempt++; return; }
    summary.probed++;
    const stats = summary.keys[key] ??= { probed: 0, below: 0, min: Infinity };
    stats.probed++;
    stats.min = Math.min(stats.min, d);
    if (d < -AUDIT_TOLERANCE) { summary.below++; stats.below++; }
    if (!summary.worst || d < summary.worst.d) summary.worst = { x, y, d, key };
  }
  for (let y = south; y <= north; y += step) for (let x = west; x <= east; x += step) {
    const r = rays.roads(x, y, road), a = rays.areas(x, y, area);
    if (!Number.isFinite(Math.max(r, a))) continue;
    const h = rays.terrain(x, y);
    if (!Number.isFinite(h)) continue;
    const exempt = rays.protectedCell?.(x, y);
    if (Number.isFinite(r)) record(result.roads, x, y, r - h, road.key, exempt);
    if (Number.isFinite(a)) record(result.areas, x, y, a - h, area.key, exempt);
    record(result.top, x, y, Math.max(r, a) - h, r >= a ? road.key : area.key, exempt);
  }
  return result;
}

export async function loadBaseline(revision) {
  const flag = '?pavementBaseline';
  const changed = new Set(execFileSync('git', ['diff', '--name-only', revision, '--', 'client/ground'],
    { cwd: root, encoding: 'utf8' }).trim().split(/\r?\n/));
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL?.endsWith(flag) && specifier.startsWith('./') && specifier.endsWith('.js')) {
        return { url: new URL(specifier, context.parentURL).href + flag, shortCircuit: true };
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (url.endsWith(flag)) {
        const path = url.slice(root.href.length, -flag.length);
        if (changed.has(path)) return { format: 'module', shortCircuit: true, source: execFileSync('git',
          ['show', `${revision}:${path}`], { cwd: root, encoding: 'utf8' }) };
      }
      return next(url, context);
    },
  });
  try { return await import('./build.js' + flag); }
  finally { hook.deregister(); }
}

async function main() {
  const [revision] = process.argv.slice(2);
  const variants = revision ? [['before', await loadBaseline(revision)], ['after', candidate]] : [['after', candidate]];
  const surveys = ['wave30-street', 'wave28-street', 'wave29-islands'];
  const street = surveys.flatMap(file => cameraFile(file).map(shot => ({ ...shot, survey: file })));
  const national = [...street, ...['wave25-street', 'wave27-street', 'tour-national'].flatMap(cameraFile)];
  const sites = new Map();
  for (const shot of national) {
    const ref = cameraTile(shot);
    if (!ref.present) continue;
    const site = sites.get(ref.key) ?? { ref, poses: [], name: shot.name };
    if (shot.survey) site.poses.push({ ref, label: `${shot.survey}/${shot.name}` });
    sites.set(ref.key, site);
  }
  const report = { surveyPoses: street.length, uniqueTiles: sites.size, variants: {} };
  for (const [label, api] of variants) {
    const poses = [], tiles = [];
    for (const { ref, poses: sitePoses, name } of sites.values()) {
      const tile = ref.load(), rays = await pavementRays(tile, api);
      tiles.push({ name, tile: ref.key, ...auditPavement(rays, 1, 1, tile.size - 1, tile.size - 1, 2) });
      for (const { ref, label } of sitePoses) {
        const x = ref.e - tile.originX, y = ref.n - tile.originY;
        poses.push({ name: label, tile: ref.key, ...auditPavement(rays, x - 12, y - 12, x + 12, y + 12) });
      }
    }
    report.variants[label] = { poses, tiles };
  }
  console.log(JSON.stringify(report));
  const { poses, tiles } = report.variants.after;
  if (poses.length !== street.length || tiles.length < 60 || [...poses, ...tiles].some(row => row.roads.below || row.areas.below)) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main();
