import { fileURLToPath } from 'node:url';
import { project, unproject, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { styleAt } from '../../shared/regions.js';
import { insidePolygon } from '../../client/decor/sites.js';
import { waterSites } from '../../client/decor/water-sites.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { build as buildLandscape } from '../../client/landscape/build.js';
import { buildProps } from '../../client/props/build.js';
import { planOutdoorLife } from '../../client/life/outdoor-placement.js';
import { mountRuralLife, ruralPose } from '../../client/life/rural-runtime.js';
import { planRuralLife } from '../../client/life/rural-sites.js';
import { createWorld } from '../../tools/qa/pose/world.mjs';
import { bakeReader } from '../bake.mjs';

const readTile = bakeReader();
const world = createWorld(readTile);
const targets = {
  'evora-flock': ['flock', -7.98566, 38.51435, '2026-06-05', 9, 21],
  'sabugal-flock': ['flock', -7.1032, 40.3426, '2026-05-22', 9.5, 14],
  'montemor-cork': ['cork', -8.1986, 38.6536, '2026-07-14', 9, 10],
  'portel-cork': ['cork', -7.7025, 38.3179, '2026-07-25', 10, 10],
  'pinhao-vindima': ['vine', -7.5520, 41.1912, '2026-09-24', 10, 12],
  'regua-vindima': ['vine', -7.793, 41.1664, '2026-09-24', 10, 13],
  'valenca-vindima': ['vine', -7.543, 41.170, '2026-09-24', 10, 13],
  'moncao-vindima': ['vine', -8.4781, 42.0793, '2026-09-28', 10, 12],
  'pesqueira-tractor': ['tractor', -7.4058, 41.1465, '2026-09-23', 9, 17],
  'melgaco-tractor': ['tractor', -8.2622, 42.1135, '2026-10-02', 10, 17],
  'sistelo-fountain': ['fountain', -8.3787, 41.9714, '2026-05-24', 9, 7],
  'castelo-mendo-fountain': ['fountain', -6.9488, 40.5928, '2026-05-24', 9.5, 7],
  'monsaraz-adro': ['bench', -7.3814, 38.4439, '2026-06-07', 9.5, 8],
  'mourao-adro': ['bench', -7.3422, 38.3827, '2026-06-07', 9, 8],
  'marvao-adro': ['bench', -7.3770, 39.3941, '2026-05-10', 10, 8],
  'piodao-adro': ['bench', -7.8239, 40.2296, '2026-05-10', 8.5, 8],
  'castelo-mendo-dog': ['dog', -6.9488, 40.5928, '2026-04-19', 9, 10],
  'sistelo-dog': ['dog', -8.3787, 41.9714, '2026-04-19', 9.5, 10],
  'linhares-chickens': ['chickens', -7.4614, 40.5436, '2026-05-20', 9, 6],
  'moncao-chickens': ['chickens', -8.4781, 42.0793, '2026-05-20', 9, 6],
  'mourao-chickens': ['chickens', -7.3422, 38.3827, '2026-05-20', 9, 9],
  'sao-miguel-crossing': ['crossing', -25.620, 37.788, '2026-06-16', 8, 17],
  'sete-cidades-crossing': ['crossing', -25.7977, 37.8648, '2026-06-16', 8, 17],
  'terceira-crossing': ['crossing', -27.3179, 38.7463, '2026-06-21', 8, 18],
  'furnas-crossing': ['crossing', -25.31, 37.78, '2026-06-21', 8, 18],
  'biscoitos-crossing': ['crossing', -27.254, 38.796, '2026-06-21', 8, 18],
  'pico-crossing': ['crossing', -28.49, 38.51, '2026-06-21', 8, 18],
};

function findCamera(tile, event, payload, date, time, distance, alternatives) {
  const clock = { time: 8.766666666666667, day: Date.parse(date + 'T00:00:00Z') / 86400000 };
  const poses = event.members.map(member => ruralPose(tile, event, member, clock).pose);
  const mean = name => poses.reduce((sum, p) => sum + p[name], 0) / poses.length;
  const x = mean('e') - tile.originX, y = mean('n') - tile.originY;
  const targetH = mean('h') + (event.kind === 'chickens' ? .26 : event.kind === 'tractor' ? 1.05 : .83);
  const heights = terrainSampler(tile), water = waterSites(tile);
  const blocked = (e, n, h) => tile.buildings.some(b => b.ring?.length >= 6 && h <= b.groundZ + b.height + .3 &&
    insidePolygon([b.ring, ...(b.holes ?? [])], e, n));
  const angles = [...Array(24)].map((_, i) => (i + .3) * Math.PI / 12);
  const candidates = [];
  const trees = [];
  if (event.kind === 'cork') {
    for (const { model, matrices } of payload.instances) {
      if (!model.startsWith('montado-') || model.startsWith('montado-canopy')) continue;
      for (let i = 0; i < matrices.length; i += 16) trees.push([matrices[i + 12], -matrices[i + 14], .31 * matrices[i + 5]]);
    }
    for (const { model, values } of payload.plugins.landscape?.groups ?? []) {
      if (model !== 7 && model !== 48) continue;
      for (let i = 0; i < values.length; i += 10) trees.push([values[i], -values[i + 2], .095 * values[i + 4]]);
    }
  }
  for (const angle of angles) {
    const a = x + Math.cos(angle) * distance, b = y + Math.sin(angle) * distance;
    if (a < 2 || b < 2 || a > 510 || b > 510) continue;
    const h = heights(a, b) + (event.kind === 'flock' || event.kind === 'crossing' ? 2.45 : 1.78);
    if (blocked(a, b, h) || Number.isFinite(water?.level(a, b))) continue;
    let seen = 0, separation = 0;
    for (const [j, p] of poses.entries()) {
      const e = p.e - tile.originX, n = p.n - tile.originY;
      const count = Math.ceil(Math.hypot(e - a, n - b));
      let clear = true;
      for (let i = 1; i < count; i++) {
        const t = i / count, u = a + t * (e - a), v = b + t * (n - b), z = h + t * (p.h + .55 - h);
        if (heights(u, v) > z || blocked(u, v, z)) { clear = false; break; }
        if (event.rows?.some(rows => rows.some(r => {
          const x = u - r.x, y = v - r.y;
          return Math.abs(x * r.de + y * r.dn) < r.halfLength &&
            Math.abs(x * r.dn - y * r.de) < r.halfWidth && z < r.h + 1.4;
        }))) { clear = false; break; }
      }
      const important = ['farmer', 'shepherd', 'dog'].includes(event.members[j].role);
      if (important) {
        const offset = (u, v) => (u - a) * Math.sin(angle) - (v - b) * Math.cos(angle);
        const side = offset(e, n);
        const gap = Math.min(...poses.filter(q => q !== p).map(q =>
          Math.abs(side - offset(q.e - tile.originX, q.n - tile.originY))));
        separation += Math.min(1.75, gap);
      }
      if (clear && trees.length) {
        const dx = e - a, dy = n - b, d2 = dx * dx + dy * dy;
        clear = !trees.some(([u, v, radius]) => {
          const t = ((u - a) * dx + (v - b) * dy) / d2;
          return t > 0 && t < 1 && Math.hypot(u - a - t * dx, v - b - t * dy) < radius + .31;
        });
      }
      if (clear) seen += important ? 2 : 1;
    }
    if (seen < Math.min(2, poses.length)) continue;
    const [lon, lat] = unproject(tile.zone, tile.originX + a, tile.originY + b);
    const [targetLon, targetLat] = unproject(tile.zone, tile.originX + x, tile.originY + y);
    const yaw = Math.atan2(a - x, y - b), pitch = Math.atan2(targetH - h, distance);
    if (world.blocked(tile.zone, tile.originX + a, tile.originY + b, h,
      -8 * Math.cos(pitch) * Math.sin(yaw), 8 * Math.cos(pitch) * Math.cos(yaw), 8 * Math.sin(pitch))) continue;
    const higher = ['vine', 'tractor'].includes(event.kind) ? Math.min(7, h - targetH) * .22 : 0;
    const cutter = event.kind === 'cork' ? event.members[0] : undefined;
    const side = cutter ? Math.abs(Math.cos(angle - Math.atan2(event.fixture.y - cutter.y, event.fixture.x - cutter.x) - Math.PI / 2)) : 0;
    const facing = event.members[0].yaw;
    const angleToFront = Math.sin(angle - facing);
    const quarter = event.kind === 'tractor' ? 1.8 * (1 - Math.abs(angleToFront - .48)) :
      event.kind === 'fountain' ? 1.5 * (1 - Math.abs(angleToFront - .35)) : 0;
    candidates.push({ score: seen + separation * .3 + higher + side + quarter, h, lon, lat, yaw, pitch,
      time, date, mode: 'fly', wait: 50, weather: 'clear_nortada',
      target: { lon: targetLon, lat: targetLat, h: targetH } });
  }
  return candidates.sort((a, b) => b.score - a.score).slice(0, alternatives).map(({ score, ...pose }) => pose);
}

function scan(name, [kind, lon, lat, date, time, distance], radius, alternatives) {
  const zone = zoneForLonLat(lon, lat), [east, north] = project(zone, lon, lat);
  const [col, row] = tileOf(0, east, north), cells = [];
  for (let y = row - radius; y <= row + radius; y++) for (let x = col - radius; x <= col + radius; x++) {
    cells.push({ x, y, d: Math.hypot(x + .5 - east / 512, y + .5 - north / 512) });
  }
  for (const { x, y } of cells.sort((a, b) => a.d - b.d)) {
    const raw = readTile(zone, x, y);
    if (!raw?.terrain || raw.sea) continue;
    const tile = { ...raw, x, y, zone, size: 512, originX: x * 512, originY: y * 512, level: 0 };
    const style = styleAt(zone, tile.originX + 256, tile.originY + 256);
    const heights = terrainSampler(tile), water = waterSites(tile);
    const plan = planRuralLife(tile, style, heights, water);
    if (!plan || !plan.groups.some(p => p.kind === kind) &&
      !(kind === 'vine' && plan.vine.length) && !(kind === 'cork' && plan.oak.length)) continue;
    const realPlan = kind === 'flock' || kind === 'crossing' ?
      planRuralLife(tile, style, heights, water, planOutdoorLife(tile, style, heights, water).herds) : plan;
    const fixtures = ['fountain', 'bench', 'cork'].includes(kind);
    const landscape = ['vine', 'cork'].includes(kind);
    const payload = {
      instances: fixtures ? buildProps(tile, { level: 0, quality: 'high' }).instances : [],
      plugins: { landscape: landscape ? buildLandscape(tile, { level: 0, quality: 'high' }).data : undefined },
    };
    for (const event of mountRuralLife(realPlan, payload).filter(q => q.kind === kind)) {
      const poses = findCamera(tile, event, payload, date, time, distance, alternatives);
      if (poses.length) return poses.map(pose => ({ name, ...pose,
        rural: { kind, id: event.id, tile: [zone, x, y].join('/'), source: event.source } }));
    }
  }
}

if (import.meta.main) {
  const names = process.argv.slice(2).filter(s => !s.startsWith('--'));
  const radius = Number(process.argv.find(s => s.startsWith('--radius='))?.split('=')[1] ?? 2);
  const alternatives = Number(process.argv.find(s => s.startsWith('--alternatives='))?.split('=')[1] ?? 1);
  for (const [name, target] of Object.entries(targets).filter(([name]) => !names.length || names.some(n => name.includes(n)))) {
    const poses = scan(name, target, radius, alternatives);
    console.log(JSON.stringify(alternatives === 1 ? poses?.[0] ?? { name, unavailable: true } : poses ?? []));
  }
}
