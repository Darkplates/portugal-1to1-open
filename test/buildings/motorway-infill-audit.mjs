import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { RF, ROAD } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { planBuildingInfill } from '../../client/buildings/infill.js';
import { sites as villageSites } from './infill-audit.mjs';
import { readUrbanTile } from './urban-audit.mjs';

export const tileset = process.env.PT1TO1_TEST_BUILDING_TILES ?? 'data/tiles-v8';
export const motorwaySites = [
  { name: 'Pombal', lat: 39.911318, lon: -8.684467 },
  { name: 'Vila Franca de Xira', lat: 38.959, lon: -8.989 },
  { name: 'Coimbra', lat: 40.193, lon: -8.421 },
  { name: 'Albergaria', lat: 40.683, lon: -8.497 },
  { name: 'Loulé', lat: 37.125, lon: -8.086 },
];
export const controls = [...villageSites.slice(0, 3), { name: 'Cartaxo', lat: 39.1605, lon: -8.7872 }];

export function readWindow(site, radius, root = tileset) {
  const [e, n] = project(0, site.lon, site.lat);
  const [tx, ty] = tileOf(0, e, n);
  const neighbours = [], tiles = [];
  let centre;
  for (let y = ty - radius - 1; y <= ty + radius + 1; y++) {
    for (let x = tx - radius - 1; x <= tx + radius + 1; x++) {
      const tile = readUrbanTile(root, 0, x, y);
      if (!tile) continue;
      neighbours.push(tile);
      if (Math.abs(x - tx) <= radius && Math.abs(y - ty) <= radius) tiles.push(tile);
      if (x === tx && y === ty) centre = tile;
    }
  }
  return { centre, tiles, neighbours };
}

export function plansIn({ tiles, neighbours }, plan = planBuildingInfill) {
  return tiles.map(tile => ({ tile, houses: plan(tile, { neighbours }) }));
}

export function digestPlans(plans) {
  const hash = createHash('sha256');
  for (const { tile, houses } of plans) {
    hash.update(JSON.stringify([tile.zone, tile.x, tile.y, houses]));
  }
  return hash.digest('hex');
}

// Independent probe for the survey metric. Measure each corner against all nearby
// mainline segments in zone metres, including roads in the surrounding tile ring.
export function roadSurvey(neighbours) {
  const lines = [];
  for (const t of neighbours) for (const road of t.roads) {
    if (![ROAD.MOTORWAY, ROAD.TRUNK].includes(road.cls) || road.flags & (RF.TUNNEL | RF.AREA_EDGE)) continue;
    const motorway = road.cls === ROAD.MOTORWAY;
    const setback = Math.max(motorway ? 50 : 35, road.width / 2 + (motorway ? 20 : 15));
    const { pts } = road;
    for (let i = 0; i + 3 < pts.length; i += 2) {
      lines.push({ ax: t.originX + pts[i], ay: t.originY + pts[i + 1],
        dx: pts[i + 2] - pts[i], dy: pts[i + 3] - pts[i + 1], setback });
    }
  }
  return plans => {
    let houses = 0, within20 = 0, within40 = 0, closest = Infinity, inside = 0;
    for (const { tile, houses: records } of plans) for (const { ring } of records) {
      houses++;
      let nearest = Infinity, conflict = false;
      for (let i = 0; i < ring.length; i += 2) {
        const x = tile.originX + ring[i], y = tile.originY + ring[i + 1];
        for (const { ax, ay, dx, dy, setback } of lines) {
          const vx = x - ax, vy = y - ay;
          if (Math.abs(vx) > Math.max(nearest, setback) + Math.abs(dx) ||
              Math.abs(vy) > Math.max(nearest, setback) + Math.abs(dy)) continue;
          const along = vx * dx + vy * dy, length2 = dx ** 2 + dy ** 2;
          const t = along <= 0 ? 0 : along >= length2 ? 1 : along / length2;
          const distance = Math.hypot(vx - t * dx, vy - t * dy);
          nearest = Math.min(nearest, distance);
          conflict ||= distance < setback;
        }
      }
      closest = Math.min(closest, nearest);
      if (nearest < 20) within20++;
      else if (nearest < 40) within40++;
      if (conflict) inside++;
    }
    return { houses, within20, within40, closest: Number.isFinite(closest) ? +closest.toFixed(2) : null, inside };
  };
}

async function loadBaseline(ref) {
  const files = new Set(['./infill.js', './urban-infill.js', './infill-clearance.js']);
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL?.endsWith('?baseline') && files.has(specifier)) {
        return { url: new URL(specifier, context.parentURL).href + '?baseline', shortCircuit: true };
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (!url.endsWith('?baseline')) return next(url, context);
      const file = new URL(url).pathname.split('/').at(-1);
      const source = execFileSync('git', ['show', ref + ':client/buildings/' + file], { encoding: 'utf8' });
      return { format: 'module', source, shortCircuit: true };
    },
  });
  try {
    return (await import('../../client/buildings/infill.js?baseline')).planBuildingInfill;
  } finally {
    hooks.deregister();
  }
}

function benchmark(tile, options, baseline) {
  const plans = [baseline, planBuildingInfill], wall = [[], []], cpu = [[], []], ratios = [], cpuRatios = [];
  const runs = 24, builds = 16;
  const percentile = (values, q) => +[...values].sort((a, b) => a - b)[Math.ceil(values.length * q) - 1].toFixed(4);
  for (let round = -8; round < runs; round++) {
    const times = [], thread = [];
    for (const i of round % 2 ? [1, 0] : [0, 1]) {
      const start = performance.now(), usage = process.threadCpuUsage();
      for (let build = 0; build < builds; build++) plans[i](tile, options);
      times[i] = (performance.now() - start) / builds;
      const { user, system } = process.threadCpuUsage(usage);
      thread[i] = (user + system) / (1000 * builds);
    }
    if (round < 0) continue;
    for (const i of [0, 1]) {
      wall[i].push(times[i]);
      cpu[i].push(thread[i]);
    }
    ratios.push(times[1] / times[0]);
    if (thread[0]) cpuRatios.push(thread[1] / thread[0]);
  }
  return { tile: [tile.x, tile.y], runs, builds, wallP50: wall.map(a => percentile(a, .5)),
    wallP95: wall.map(a => percentile(a, .95)), wallPairedRatio: percentile(ratios, .5),
    cpuP50: cpu.map(a => percentile(a, .5)), cpuP95: cpu.map(a => percentile(a, .95)),
    cpuPairedRatio: percentile(cpuRatios, .5) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href && !process.env.NODE_TEST_CONTEXT) {
  const ref = process.argv[2] ?? 'f434bc5';
  const root = process.argv[3] ?? tileset;
  const baseline = await loadBaseline(ref);
  for (const site of motorwaySites) {
    const window = readWindow(site, 2, root);
    const reference = plansIn(window, baseline), current = plansIn(window);
    for (const [i, { houses }] of current.entries()) {
      const kept = new Set(houses.map(house => house.id));
      assert.deepEqual(houses, reference[i].houses.filter(house => kept.has(house.id)), site.name);
    }
    const survey = roadSurvey(window.neighbours);
    const ownTile = window.tiles.map(tile => ({ tile, houses: planBuildingInfill(tile) }));
    let wall;
    if (process.argv.includes('--timing') && motorwaySites.indexOf(site) < 2) {
      const active = reference.find(({ tile, houses }) => tile === window.centre && houses.length) ??
        reference.reduce((a, b) => b.houses.length > a.houses.length ? b : a);
      wall = benchmark(active.tile, { neighbours: window.neighbours }, baseline);
    }
    console.log(JSON.stringify({ site: site.name, before: survey(reference), after: survey(current),
      ownerOnly: survey(ownTile), wall }));
  }
  for (const site of controls) {
    const window = readWindow(site, 1, root);
    const reference = plansIn(window, baseline), current = plansIn(window);
    console.log(JSON.stringify({ control: site.name, before: digestPlans(reference), after: digestPlans(current),
      ...roadSurvey(window.neighbours)(current) }));
  }
}
