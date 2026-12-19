import { project, unproject, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { waterSites } from '../../client/decor/water-sites.js';
import { planGatherings } from '../../client/life/gathering-sites.js';
import { createWorld } from '../../tools/qa/pose/world.mjs';
import { bakeReader } from '../bake.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';

const targets = [
  ['quay-peniche', -9.375, 39.3558], ['quay-sesimbra', -9.1135, 38.4362],
  ['quay-olhao', -7.835, 37.0253], ['quay-matosinhos', -8.6947, 41.1831],
  ['quay-camara-de-lobos', -16.9753, 32.6482], ['quay-ponta-delgada', -25.6674, 37.7372],
  ['watch-peniche', -9.375, 39.3558], ['watch-sesimbra', -9.1135, 38.4362],
  ['watch-olhao', -7.835, 37.0253], ['watch-matosinhos', -8.6947, 41.1831],
  ['watch-camara-de-lobos', -16.9753, 32.6482], ['watch-ponta-delgada', -25.6674, 37.7372],
  ['church-querenca', -7.9874, 37.1980], ['church-vila-baleira', -16.3347, 33.0590],
  ['church-se-braga', -8.4271, 41.5498], ['church-misericordia-porto', -8.6153, 41.1433],
  ['church-caminha', -8.8391, 41.8752], ['church-nazare', -9.0759, 39.6054],
  ['church-castelo-de-vide', -7.4556, 39.4160], ['church-marvao', -7.3776, 39.3942],
  ['church-viana', -8.8284, 41.6934], ['church-graca', -9.1308, 38.7186],
  ['church-ponte-de-lima', -8.5844, 41.7675], ['church-guimaraes', -8.2927, 41.4428],
  ['church-evora', -7.9076, 38.5715], ['church-lamego', -7.8079, 41.0962],
  ['church-ponte-da-barca', -8.4192, 41.8077], ['church-arcos', -8.4189, 41.8463],
  ['bus-lisbon', -9.1369, 38.7083], ['bus-porto', -8.6106, 41.1479],
  ['bus-soajo', -8.2625, 41.8737], ['bus-marvao', -7.3776, 39.3942],
  ['bus-pavia', -8.0176, 38.8937], ['bus-mourao', -7.3455, 38.3830],
  ['rail-santa-apolonia', -9.1215, 38.7139], ['rail-malveira', -9.1975, 38.98835],
  ['rail-granja-do-ulmeiro', -8.6397, 40.0543], ['rail-guimaraes', -8.2954, 41.4354],
  ['rail-braco-de-prata', -9.1087, 38.7390], ['rail-campanha', -8.5840, 41.1487],
];
const read = bakeReader(), world = createWorld(read), loaded = new Map();
const filter = process.argv.slice(2);
for (const [name, lon, lat] of targets) {
  if (filter.length && !filter.some(s => name.includes(s))) continue;
  const wanted = name.split('-')[0];
  const zone = zoneForLonLat(lon, lat), [east, north] = project(zone, lon, lat);
  const [col, row] = tileOf(0, east, north);
  const candidates = [];
  for (let x = col - 1; x <= col + 1; x++) for (let y = row - 1; y <= row + 1; y++) {
    const key = [zone, x, y].join('/');
    if (!loaded.has(key)) {
      const tile = read(zone, x, y);
      loaded.set(key, tile && planGatherings(tile, terrainSampler(tile), waterSites(tile)));
    }
    for (const p of loaded.get(key) ?? []) {
      if (p.kind !== wanted) continue;
      const e = p.x + x * 512, n = p.y + y * 512;
      const distance = Math.hypot(e - east, n - north);
      if (distance > (name === 'quay-ponta-delgada' ? 760 :
        wanted === 'quay' || wanted === 'watch' ? 510 : wanted === 'church' ? 200 : 165)) continue;
      const time = wanted === 'church' ? 10.75 : wanted === 'rail' || wanted === 'bus' ? 8.5 : 8;
      const date = wanted === 'church' ? '2026-09-20' : '2026-09-22';
      for (const step of [7.6, 10.5, 6.3]) for (let i = 0; i < 16; i++) {
        const yaw = p.people[0].yaw + Math.PI + Math.PI * i / 8;
        const eyeE = e + Math.sin(yaw) * step, eyeN = n - Math.cos(yaw) * step;
        const ground = world.ground(zone, eyeE, eyeN);
        if (ground.water || Math.abs(ground.h - p.h) > 1.15) continue;
        const [viewLon, viewLat] = unproject(zone, eyeE, eyeN), h = ground.h + 1.63;
        const view = { name, lat: viewLat, lon: viewLon, h, yaw, pitch: Math.atan2(p.h + .83 - h, step),
          time, date, weather: 'clear_nortada', mode: 'fly', wait: 75 };
        if (checkPose(world, view).before.bad) continue;
        if (world.blocked(zone, eyeE, eyeN, h, e - eyeE, n - eyeN, p.h + .86 - h)) continue;
        const visible = p.people.filter(q => !world.blocked(zone, eyeE, eyeN, h,
          x * 512 + q.x - eyeE, y * 512 + q.y - eyeN, q.h + .85 - h)).length;
        if (visible >= 2) candidates.push({ source: p.source, sourceDistance: p.sourceDistance, tile: key, distance, visible, view });
      }
    }
  }
  candidates.sort((a, b) => (wanted === 'quay' ? a.sourceDistance - b.sourceDistance : 0) ||
    b.visible - a.visible || a.distance - b.distance);
  console.log(name, JSON.stringify(candidates.slice(0, 6)));
}
