import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { unproject } from '../../shared/geo.js';
import { cleanRing, containsPoint } from '../../client/buildings/polygon.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { townWindow } from './town-centre-audit.mjs';
import { buildWindow, pixelHits } from './wave21-audit.mjs';

export const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/tour-w62.json', import.meta.url)))
  .filter(c => ['c-santarem-centro', 'c-vila-real'].includes(c.name));

export function exteriorShot(shot) {
  const frame = townWindow(shot, 60);
  const built = buildWindow(frame, shot, { neighbours: frame.neighbours });
  const samples = frame.tiles.map(tile => ({ tile, sample: terrainSampler(tile) }));
  function ground(e, n) {
    const { tile, sample } = samples.find(({ tile: t }) =>
      e >= t.originX && e < t.originX + t.size && n >= t.originY && n < t.originY + t.size);
    return sample(e - tile.originX, n - tile.originY);
  }
  const footprints = [];
  for (const { tile, ranges } of built) {
    for (const { key, record } of ranges) {
      if (key !== 'bld.facade' && key !== 'bld.glass') continue;
      const local = ring => cleanRing(ring).map(([x, y]) =>
        [tile.originX - frame.e + x, tile.originY - frame.n + y]);
      footprints.push({ record, ring: local(record.ring), holes: record.holes.map(local) });
    }
  }
  function pose(distance) {
    const x = -distance * Math.sin(shot.yaw), y = distance * Math.cos(shot.yaw);
    const e = frame.e + x, n = frame.n + y;
    const h = ground(e, n) + shot.eye;
    const inside = footprints.filter(({ ring, holes }) =>
      containsPoint(ring, x, y) && !holes.some(hole => containsPoint(hole, x, y)));
    const [lon, lat] = unproject(frame.zone, e, n);
    return { x, y, e, n, distance, inside, camera: { ...shot, lat, lon, h } };
  }
  function hits(p, id) {
    return pixelHits({ ...frame, e: p.e, n: p.n }, p.camera, built,
      { crop: [0, 0, 1280, 720], step: 8 }).filter(hit => hit.record.id === id)
      .reduce((counts, hit) => {
        counts[hit.key] = (counts[hit.key] ?? 0) + 1;
        return counts;
      }, {});
  }
  const origin = pose(0);
  if (!origin.inside.length) return { camera: origin.camera, distance: 0 };
  const id = origin.inside[0].record.id;
  for (let distance = 1; distance <= 48; distance++) {
    const p = pose(distance);
    if (p.inside.length) continue;
    // Leave room around the eye, including perpendicular returns on concave facades.
    if (footprints.some(({ ring }) => ring.some(([ax, ay], i) => {
      const [bx, by] = ring[(i + 1) % ring.length];
      const dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / (dx * dx + dy * dy)));
      return Math.hypot(p.x - ax - t * dx, p.y - ay - t * dy) < shot.clear;
    }))) continue;
    return { id, distance, camera: p.camera, originalH: origin.camera.h,
      before: hits(origin, id), after: hits(p, id) };
  }
  throw new Error('No exterior pose for ' + shot.name);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const results = shots.map(exteriorShot);
  console.log(JSON.stringify(process.argv.includes('--cameras') ? results.map(r => r.camera) : results, null, 2));
}
