// Enumerate reproducible approaches to existing surveyed facades.
// The R27 CPU tracer can then select the candidate with the clearest view.
import { getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { project, unproject } from '../../shared/geo.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

const world = createWorld(tileReader('data/tiles-v10'));
const byId = new Map(LANDMARKS.map(row => [row.id, row]));
const radians = degrees => degrees * Math.PI / 180;

function linearFaces(part) {
  const ring = (part.rings ?? part.points)?.[0];
  if (Array.isArray(ring?.[0])) return ring.map((a, i) => [a, ring[(i + 1) % ring.length]]);
  if (part.path?.length > 1) return part.path.slice(1).map(([x, , z], i) => {
    const [u, , v] = part.path[i];
    return [[u, v], [x, z]];
  });
  if (![part.x, part.z, part.w, part.d].every(Number.isFinite)) return [];
  const yaw = radians(part.yaw ?? 0), c = Math.cos(yaw), s = Math.sin(yaw);
  const points = [[-1,-1], [1,-1], [1,1], [-1,1]].map(([u, v]) => {
    const x = u * part.w / 2, z = v * part.d / 2;
    return [part.x + x*c - z*s, part.z + x*s + z*c];
  });
  return points.map((a, i) => [a, points[(i + 1) % points.length]]);
}

function approach(site, partFilter, edgeFilter) {
  const { zone, lon, lat } = site;
  const [e0, n0] = project(zone, lon, lat);
  const yaw = radians(site.rotationDeg ?? 0), c = Math.cos(yaw), s = Math.sin(yaw);
  const plan = ([x, z]) => [e0 + x*c - z*s, n0 - z*c - x*s];
  const relevant = getLandmarkParts(site.id).filter(p => !partFilter || (p.id ?? p.ref) === partFilter);
  const faces = relevant.flatMap(part => linearFaces(part).map(([a, b], i) => ({
    a: plan(a), b: plan(b), height: part.h ?? part.height ?? site.heightM, i,
  }))).filter(({ a, b, i }) => (!Number.isFinite(edgeFilter) || i === edgeFilter) &&
    Math.hypot(a[0] - b[0], a[1] - b[1]) >= 1.5);
  faces.sort((p, q) => Math.hypot(q.a[0]-q.b[0], q.a[1]-q.b[1]) - Math.hypot(p.a[0]-p.b[0], p.a[1]-p.b[1]));
  const cameras = [];
  for (const { a, b, height } of faces.slice(0, 7)) {
    const de = b[0] - a[0], dn = b[1] - a[1], length = Math.hypot(de, dn);
    for (const fraction of [0.5, 0.29, 0.71]) {
      const e = a[0] + fraction*de, n = a[1] + fraction*dn;
      for (const side of [-1, 1]) {
        const ne = side*dn/length, nn = -side*de/length;
        // Aim just in front of the facade so the baked building footprint
        // does not falsely occlude a target on its own wall.
        const x = e + 0.7*ne, y = n + 0.7*nn;
        const [targetLon, targetLat] = unproject(zone, x, y);
        const goal = world.ground(zone, x, y).h + Math.max(1.3, Math.min(7.5, height * .42));
        for (const distance of [25, 33, 18]) for (const shift of [0, -7, 7]) {
          const eyeE = x + distance*ne + shift*de/length;
          const eyeN = y + distance*nn + shift*dn/length;
          const grade = world.ground(zone, eyeE, eyeN);
          if (grade.water) continue;
          const h = Math.round((grade.h + 1.75) * 100) / 100;
          const range = Math.hypot(eyeE-x, eyeN-y, h-goal);
          if (range < 15 || range > 40) continue;
          const [lon, lat] = unproject(zone, eyeE, eyeN);
          const camera = {
            name: site.id + '-candidate-' + cameras.length, lon, lat, h,
            yaw: Math.atan2(eyeE-x, y-eyeN), pitch: Math.atan2(goal-h, Math.hypot(eyeE-x, eyeN-y)),
            time: 15, wait: 50, weather: 'clear_nortada', mode: 'fly', date: '2026-06-21',
            target: { lon: targetLon, lat: targetLat, h: goal },
          };
          if (!checkPose(world, camera).before.bad) cameras.push(camera);
          if (cameras.length >= 24) return cameras;
        }
      }
    }
  }
  return cameras;
}

const result = process.argv.slice(2).flatMap(filter => {
  const [id, ref, edge] = filter.split(':');
  if (!byId.has(id)) throw new Error('Unknown Centro landmark ' + id);
  const part = !ref ? undefined : /^-?\d+$/.test(ref) ? Number(ref) : ref;
  const rows = approach(byId.get(id), part, edge === undefined ? NaN : Number(edge));
  if (!rows.length) throw new Error('No clear approach for ' + filter);
  return rows;
});
console.log(JSON.stringify(result, null, 2));
