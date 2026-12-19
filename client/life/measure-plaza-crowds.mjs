import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { AREA, ROAD } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { insidePolygon } from '../decor/sites.js';
import { ringBounds } from '../ground/water-footprint.js';
import { percentile, withArchivedRevision } from '../../test/shared/paired-timing.mjs';
import { build } from './build.js';
import { crowdWeatherInput, crowdWeatherViews, replayCrowdWeather } from './measure-crowd-weather.mjs';
import { plazaRingArea } from './plaza-crowd.js';
import { intensityAt, plazaBudget, QUALITY } from './simulation.js';

const read = path => JSON.parse(readFileSync(new URL(`../../tools/qa/cameras/${path}.json`, import.meta.url)));
const survey = read('wave30-sky-crowd');
const weatherViews = crowdWeatherViews.filter(view => /^rossio-(dec|jun)-(clear|rain)$/.test(view.name));
const square = (name, lat, lon, yaw) => ({ name, lat, lon, yaw, eye: 1.7, pitch: -.05, date: '2026-05-15', time: 17 });
export const plazaCrowdViews = [survey.find(v => v.name === 'rossio-crowd-close'),
  square('comercio', 38.70774, -9.13669, 0), square('aliados', 41.1480, -8.6110, 0),
  square('comercio-arch', 38.7080, -9.1365, 0),
  { ...square('aliados-arch', 41.1475, -8.6110, 0), time: 13 },
  square('aliados-arch-17', 41.1475, -8.6110, 0),
  square('liberdade', 41.14625, -8.61115, 0), square('viana-republica', 41.69339, -8.82838, 0),
  survey.find(v => v.name === 'porto-santa-catarina-crowd'),
  { ...survey.find(v => v.name === 'porto-santa-catarina-crowd'), name: 'porto-santa-catarina-may',
    date: '2026-05-15', time: 17 }, ...weatherViews,
  square('coimbra-republica', 40.209388, -8.419990, -1.35), square('giraldo', 38.57084, -7.90954, -1.6),
  square('guimaraes-oliveira-eye', 41.442846, -8.292712, .23)];

const distance = (e, n, player) => Math.hypot(e - player.e, n - player.n);
const measures = () => ({ near: 0, mid: 0, far: 0 });
const band = d => d <= 30 ? 'near' : d <= 70 ? 'mid' : 'far';
const laneClass = lane => !lane ? 'lingering' : lane.square ? 'crossing' : lane.plaza ? 'local-area' :
  lane.path.cls >= ROAD.PEDESTRIAN && lane.path.cls <= ROAD.STEPS ? 'footway' : 'sidewalk';

export function inspectPlazaCrowd(life, frame, unobstructed) {
  const { player } = life.ctx;
  const available = {};
  for (const tile of life.simulation.graph.tiles.values()) {
    for (const lane of [...tile.walking, ...(tile.squares ?? []).flatMap(square => square.lanes)]) {
      const { points, length } = lane.path;
      const first = distance(points[0], points[1], player);
      const last = distance(points.at(-3), points.at(-2), player);
      if (Math.min(first, last) > 70 + length / 2) continue;
      const row = available[laneClass(lane)] ??= { lanes: 0, metres: 0 };
      row.lanes++;
      row.metres += Math.round(length);
    }
  }
  const agents = {}, visible = {}, inSight = {}, lods = measures(), seen = new Set(), umbrellas = measures();
  const { walkers } = life.simulation;
  const guests = life.simulation.squareGuests ?? [];
  for (const { lane, at } of walkers) {
    (agents[laneClass(lane)] ??= measures())[band(distance(at.e, at.n, player))]++;
  }
  const models = life.models, put = models.put;
  const classes = new Map(walkers.map(w => [w.seed, laneClass(w.lane)]));
  for (const guest of guests) classes.set(guest.seed, guest.kind);
  models.put = function (model, at, yaw, grade, seed, ...args) {
    const batch = model.startsWith('walker') ? this.batches.get(model) : undefined;
    const drawn = batch?.used ?? 0;
    put.call(this, model, at, yaw, grade, seed, ...args);
    if (!model.startsWith('walker') || this.batches.get(model).used === drawn) return;
    const lod = model.slice(6).toLowerCase();
    lods[lod]++;
    if (seen.has(seed)) return;
    seen.add(seed);
    const range = band(distance(at.e, at.n, player)), kind = classes.get(seed) ?? 'lingering';
    (visible[kind] ??= measures())[range]++;
    if (unobstructed(at, args[6] ? .78 : 1.15)) (inSight[kind] ??= measures())[range]++;
    if (this.batches.get(model).rain.array[drawn * 4]) umbrellas[range]++;
  };
  try { frame(0); } finally { models.put = put; }
  return { available, agents, visible, inSight, lods, umbrellas };
}

function flowDistance2(x, y, flow) {
  let best = Infinity;
  for (let i = 3; i < flow.length; i += 3) {
    const dx = flow[i] - flow[i - 3], dy = flow[i + 1] - flow[i - 2];
    const e = x - flow[i - 3], n = y - flow[i - 2];
    const t = Math.max(0, Math.min(1, (e * dx + n * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, (e - dx * t) ** 2 + (n - dy * t) ** 2);
  }
  return best;
}

export async function plazaReplayInput(view, tileDir, options) {
  const polygons = [];
  const input = await crowdWeatherInput(view, tileDir, { ...options, inspectTile(tile, key) {
    for (const shape of tile.areas) {
      if (shape.cls !== AREA.PLAZA && shape.cls !== AREA.FOOTWAY_AREA) continue;
      const bounds = ringBounds(shape.rings);
      if (!bounds) continue;
      const [outer, ...holes] = shape.rings;
      const area = plazaRingArea(outer) - holes.reduce((sum, ring) => sum + plazaRingArea(ring), 0);
      if (area > 0) polygons.push({ ...bounds, ...shape, area, key, e: tile.originX, n: tile.originY });
    }
  } });
  return { ...input, polygons };
}

export function plazaReport(simulation, polygons, player, selected) {
  const byId = new Map(), within = new Set(selected ?? polygons.filter(piece =>
    Math.hypot(Math.max(piece.west + piece.e - player.e, player.e - piece.e - piece.east, 0),
      Math.max(piece.south + piece.n - player.n, player.n - piece.n - piece.north, 0)) <= 110).map(piece => piece.id));
  const agents = [...simulation.walkers, ...(simulation.squareGuests ?? [])];
  for (const piece of polygons) {
    const { id, name, key, area, west, east, south, north, rings, e, n } = piece;
    if (!within.has(id)) continue;
    const square = simulation.graph.tiles.get(key)?.squares?.find(square => square.osmId === id &&
      square.bounds[0] === west + e && square.bounds[1] === south + n);
    const flows = square?.flows ?? [];
    let samples = 0, covered = 0;
    for (let y = south + 2; y < north; y += 4) for (let x = west + 2; x < east; x += 4) {
      if (!insidePolygon(rings, x, y)) continue;
      samples++;
      if (flows.some(flow => flowDistance2(x, y, flow) <= 100)) covered++;
    }
    if (!byId.has(id)) byId.set(id, { id, name, area: 0, walkable: 0, figures: 0, crossers: 0, guests: 0,
      flows: 0, pieces: [], seen: new Set(), samples: 0, covered: 0 });
    const row = byId.get(id);
    row.area += area;
    row.walkable += square?.walkable ?? 0;
    row.flows += flows.length;
    row.samples += samples;
    row.covered += covered;
    row.pieces.push({ key, area: Math.round(area), flows: flows.length, cover: samples ? +(covered / samples).toFixed(3) : 0 });
    for (const agent of agents) {
      if (row.seen.has(agent)) continue;
      const x = agent.at.e - e, y = agent.at.n - n;
      if (x < west || x > east || y < south || y > north || !insidePolygon(rings, x, y)) continue;
      row.seen.add(agent);
      row.figures++;
      row.crossers += Number(Boolean(agent.lane.square && !agent.kind));
      row.guests += Number(Boolean(agent.kind));
    }
  }
  return [...byId.values()].map(({ samples, covered, seen, ...row }) => ({
    ...row, area: Math.round(row.area), walkable: Math.round(row.walkable),
    density: +(1000 * row.figures / row.area).toFixed(2), cover: samples ? +(covered / samples).toFixed(3) : 0,
  }));
}

function timings(runs) {
  const samples = runs.map(() => ({ wall: [], cpu: [], simulationCpu: [], simulationWall: [] }));
  function paired(frames, steps, wall, cpu) {
    for (let pair = 0; pair < 12; pair++) for (const i of [pair % 2, 1 - pair % 2]) {
      const start = performance.now(), cpuStart = process.threadCpuUsage();
      for (let j = 0; j < frames; j++) steps[i]();
      const { user, system } = process.threadCpuUsage(cpuStart);
      samples[i][wall].push((performance.now() - start) / frames);
      samples[i][cpu].push((user + system) / (1000 * frames));
    }
  }
  paired(120, runs.map(run => run.frame), 'wall', 'cpu');
  const input = runs.map(({ simulation, frame }) => {
    const update = simulation.update;
    let captured;
    simulation.update = function (dt, player, options) {
      captured = { player, options };
      update.call(this, dt, player, options);
    };
    try { frame(); } finally { simulation.update = update; }
    return captured;
  });
  const steps = runs.map(({ simulation }, i) => {
    const { player, options } = input[i];
    return () => {
      options.clock += 1 / 30;
      simulation.update(1 / 30, player, options);
    };
  });
  paired(240, steps, 'simulationWall', 'simulationCpu');
  return samples.map(sample => Object.fromEntries(Object.entries(sample).map(([key, values]) =>
    [key, [.5, .95].map(p => +percentile(values, p).toFixed(3))])));
}

async function main(args) {
  const selected = args.filter(arg => !arg.startsWith('--'));
  const baseline = args.find(arg => arg.startsWith('--baseline='))?.split('=')[1] ?? '743f0fc';
  const preset = args.includes('--low') ? 'low' : 'high';
  const tileDir = args.find(arg => arg.startsWith('--tiles='))?.split('=')[1] ?? 'data/tiles-v10';
  const sites = selected.length ? selected.map(name => plazaCrowdViews.find(view => view.name === name)) : plazaCrowdViews;
  if (sites.includes(undefined)) throw new Error('Unknown plaza camera');

  const compare = async base => {
    const lifeBuilder = base && (await import(new URL('client/life/build.js', base))).build;
    if (args.includes('--worker')) {
      for (const key of ['-171/-208', '-171/-206', '-171/-207', '-79/321']) {
        const bytes = gunzipSync(readFileSync(`${tileDir}/0/0/${key}.bin.gz`));
        const samples = [[], []];
        for (let pair = -5; pair < 20; pair++) for (const i of [pair & 1, 1 - (pair & 1)]) {
          const tile = decodeTile(bytes), start = performance.now();
          (i ? build : lifeBuilder)(tile);
          if (pair >= 0) samples[i].push(performance.now() - start);
        }
        console.log(JSON.stringify({ tile: key, baseline,
          before: [.5, .95].map(p => percentile(samples[0], p)), after: [.5, .95].map(p => percentile(samples[1], p)),
          ratio: percentile(samples[1].map((time, i) => time / samples[0][i]), .5) }));
      }
      return;
    }
    for (const site of sites) {
      const inputOptions = { preset, radius: preset === 'low' ? 400 : 760, includeDecor: true };
      const input = await plazaReplayInput(site, tileDir, inputOptions);
      const previous = base && await plazaReplayInput(site, tileDir, { ...inputOptions, lifeBuilder });
      const hours = args.includes('--survey') ? [3, 9, 13, 17, 21] : [site.time];
      const presets = args.includes('--survey') ? ['clear_nortada', 'atlantic_front'] : [site.weather ?? 'clear_nortada'];
      for (const time of hours) for (const weather of presets) {
        const view = { ...site, time, weather };
        const inspect = source => (life, ...args) => ({ ...inspectPlazaCrowd(life, ...args),
          squares: plazaReport(life.simulation, source.polygons, source.player),
          squareBudgetUsed: life.simulation.walkers.filter(w => w.lane.square).length + (life.simulation.squareGuests?.length ?? 0),
          approachBudgetUsed: life.simulation.walkers.filter(w => w.approach).length });
        const options = { preset, settleSeconds: 40 };
        const before = base && await replayCrowdWeather(view, previous, { ...options, base, inspect: inspect(previous) });
        try {
          const after = await replayCrowdWeather(view, input, { ...options, inspect: inspect(input) });
          try {
            const result = run => ({ ...run.snapshot, rain: run.stats.rain, draws: run.stats.draws,
              triangles: run.stats.triangles, castInSight: run.stats.cast });
            const row = { camera: view.name, preset, time, date: view.date, weather, tiles: after.stats.tiles,
              h: +input.player.h.toFixed(3), squareBudget: plazaBudget(Math.round(QUALITY[preset].walkers *
                intensityAt(time, true)), preset), before: before ? result(before) : undefined, after: result(after) };
            if (before && args.includes('--timings')) row.timing = timings([before, after]);
            console.log(JSON.stringify(row));
          } finally { after.dispose(); }
        } finally { before?.dispose(); }
      }
    }
  };
  if (args.includes('--current')) await compare();
  else await withArchivedRevision(baseline, 'pt-plaza-crowd-', compare);
}

if (import.meta.main) await main(process.argv.slice(2));
