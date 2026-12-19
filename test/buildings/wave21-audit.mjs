import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { ARCH, BF, MAT, RF, ROAD, ROOF, STYLE, enumName } from '../../shared/enums.js';
import { buildingInput } from '../../client/engine/building-input.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { FACADE_DEPTH_BIAS, PROFILES } from '../../client/buildings/appearance.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { PARTY_WALL_SHIFT, PARTY_WALL_STEPS, PORTO_WALL } from '../../client/buildings/porto.js';
import { sizes } from './fixture.js';
import { siteTiles } from './infill-audit.mjs';

export const tour = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/tour-national.json', import.meta.url), 'utf8'));
export const ribeira = tour.find(shot => shot.name === 'ribeira-quay');

export function cameraRay({ yaw, pitch }, x, y, width = 1280, height = 720) {
  const scale = Math.tan(67 * Math.PI / 360);
  const right = ((x + .5) * 2 - width) / height * scale;
  const up = (1 - (y + .5) * 2 / height) * scale;
  const south = up * Math.sin(pitch) - Math.cos(pitch);
  return [right * Math.cos(yaw) + south * Math.sin(yaw),
    up * Math.cos(pitch) + Math.sin(pitch), -right * Math.sin(yaw) + south * Math.cos(yaw)];
}

export function triangleHit(p, a, b, c, o, d) {
  const ex = p[b] - p[a], ey = p[b + 1] - p[a + 1], ez = p[b + 2] - p[a + 2];
  const fx = p[c] - p[a], fy = p[c + 1] - p[a + 1], fz = p[c + 2] - p[a + 2];
  const hx = d[1] * fz - d[2] * fy, hy = d[2] * fx - d[0] * fz, hz = d[0] * fy - d[1] * fx;
  const det = ex * hx + ey * hy + ez * hz;
  if (det <= 1e-8) return;
  const sx = o[0] - p[a], sy = o[1] - p[a + 1], sz = o[2] - p[a + 2];
  const u = (sx * hx + sy * hy + sz * hz) / det;
  if (u < 0 || u > 1) return;
  const qx = sy * ez - sz * ey, qy = sz * ex - sx * ez, qz = sx * ey - sy * ex;
  const v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
  if (v < 0 || u + v > 1) return;
  const depth = (fx * qx + fy * qy + fz * qz) / det;
  if (depth > .1) return { depth, u, v };
}

export function facadeAt(mesh, i, profiles = PROFILES, walls = PORTO_WALL) {
  if (!mesh.attrs?.aAppearance) return { openings: false };
  const { aAppearance, aFloorH, aGroundFloorH, aWallW, aSeedGrade, aRoofline, aFlags, aArch, aFinish } = mesh.attrs;
  const words = aAppearance.array;
  const profile = profiles[words[i * 4]];
  const bits = words[i * 4 + 3];
  const arch = aArch.array[i];
  const width = aWallW.array[i];
  const eave = (aRoofline.array[i] - 16384) * .02;
  return {
    profile: profile.label, finish: enumName(MAT, aFinish.array[i]), bits, flags: aFlags.array[i],
    depthBias: Boolean(bits & FACADE_DEPTH_BIAS), width, floor: aFloorH.array[i], ground: aGroundFloorH.array[i],
    eave, cover: (bits >>> PARTY_WALL_SHIFT) * eave / PARTY_WALL_STEPS,
    grades: [...aSeedGrade.array.subarray(i * 3 + 1, i * 3 + 3)].map(value => (value - 32768) * .01),
    openings: mesh.key === 'bld.glass' ||
      width >= 1.15 && ![ARCH.ROOF_ONLY, ARCH.RUIN, ARCH.FORTIFICATION].includes(arch) &&
      (!(bits & walls.house) || Boolean(bits & walls.frontage)),
  };
}

export function buildWindow(window, shot, { build = buildBuildings, trace = true, ...options } = {}) {
  return window.tiles.map(tile => {
    const ranges = [];
    const opts = { detail: 1, level: 0, quality: 'high', time: shot.time, ...options };
    if (trace) opts.onGeometry = (record, key, start, end) => ranges.push({ record, key, start, end });
    const { ruralTile, buildingOpts } = buildingInput(tile, opts, {}, styleRuralBuildings);
    const meshes = build(ruralTile, buildingOpts);
    const byKey = new Map(meshes.map(mesh => [mesh.key, mesh]));
    return { tile, meshes, ranges, byKey };
  });
}

function boundingRange({ tile, byKey }, { record, key, start, end }, frame) {
  const mesh = byKey.get(key);
  const origin = [frame.e - tile.originX, 0, tile.originY - frame.n];
  const lower = [Infinity, Infinity, Infinity], upper = [-Infinity, -Infinity, -Infinity];
  for (let i = start; i < end; i++) {
    const vertex = mesh.indices[i] * 3;
    for (let axis = 0; axis < 3; axis++) {
      const position = mesh.positions[vertex + axis] - origin[axis];
      lower[axis] = Math.min(lower[axis], position);
      upper[axis] = Math.max(upper[axis], position);
    }
  }
  return { mesh, record, start, end, lower, upper, origin, tile };
}

function sceneRaycaster(window, built, profiles) {
  const ranges = built.flatMap(batch => batch.ranges.map(range => boundingRange(batch, range, window)));
  return (eye, ray, limit = 125000) => {
    let best, upperDepth = limit;
    for (const range of ranges) {
      const { lower, upper, origin, mesh, start, end, record } = range;
      let near = .1, far = upperDepth;
      for (let axis = 0; axis < 3 && near <= far; axis++) {
        const slope = ray[axis], coordinate = eye[axis];
        if (slope === 0) {
          if (coordinate < lower[axis] || coordinate > upper[axis]) far = 0;
          continue;
        }
        const a = ((slope > 0 ? lower : upper)[axis] - coordinate) / slope;
        const b = ((slope > 0 ? upper : lower)[axis] - coordinate) / slope;
        near = Math.max(near, a); far = Math.min(far, b);
      }
      if (near > far) continue;
      const { indices, positions, uvs } = mesh;
      const local = [origin[0] + eye[0], eye[1], origin[2] + eye[2]];
      for (let i = start; i < end; i += 3) {
        const a = indices[i], b = indices[i + 1], c = indices[i + 2];
        const hit = triangleHit(positions, a * 3, b * 3, c * 3, local, ray);
        if (!hit || hit.depth > upperDepth + 1e-5) continue;
        const face = facadeAt(mesh, a, profiles);
        // Same-depth shells prefer the unbiased wall, as the material does.
        if (best && hit.depth >= upperDepth - 1e-5 && (!best.depthBias || face.depthBias)) continue;
        const uv = uvs ? [0, 1].map(k => uvs[a * 2 + k] * (1 - hit.u - hit.v) +
          uvs[b * 2 + k] * hit.u + uvs[c * 2 + k] * hit.v) : null;
        best = { depth: hit.depth, record, tile: range.tile, key: mesh.key, uv,
          run: mesh.attrs?.aAppearance ? Math.floor(a / 4) : i, ...face };
        upperDepth = hit.depth;
      }
    }
    return best;
  };
}

export function pixelHits(window, shot, built, { crop = [900, 210, 1270, 300], step = 3, profiles } = {}) {
  const cast = sceneRaycaster(window, built, profiles);
  const hits = [];
  for (let y = crop[1]; y < crop[3]; y += step) for (let x = crop[0]; x < crop[2]; x += step) {
    const hit = cast([0, shot.h, 0], cameraRay(shot, x, y));
    if (hit) hits.push({ x, y, ...hit });
  }
  return hits;
}

export function hitRecords(hits) {
  const ids = new Map();
  for (const hit of hits) {
    const { record, tile, key, profile, finish, openings, bits, width, eave, cover, grades, uv } = hit;
    let entry = ids.get(record.id);
    if (!entry) {
      entry = {
        id: record.id, name: record.name, tile: [tile.x, tile.y], style: enumName(STYLE, record.style),
        archetype: enumName(ARCH, record.archetype), material: enumName(MAT, record.material), flags: record.flags,
        historic: Boolean(record.flags & BF.HISTORIC), height: record.height, levels: record.levels, ground: record.groundZ,
        minHeight: record.minHeight, roof: enumName(ROOF, record.roofShape), roofHeight: record.roofHeight,
        appearanceCode: record.appearanceCode, footprint: [...record.ring], pixels: 0, parts: {},
      };
      ids.set(record.id, entry);
    }
    entry.pixels++;
    const part = entry.parts[[key, profile, bits, width].join('/')] ??= {
      key, profile, finish, bits, width, openings, eave, cover, grades, pixels: 0, firstPixel: [hit.x, hit.y], firstUv: uv,
    };
    part.pixels++;
  }
  return [...ids.values()].sort((a, b) => b.pixels - a.pixels || a.id - b.id);
}

export function streetFacadeCounts(window, built, profiles, reportBlind = true) {
  const cast = sceneRaycaster(window, built, profiles);
  const seen = new Map();
  for (const tile of window.tiles) {
    const sample = terrainSampler(tile);
    for (const road of tile.roads) {
      if (road.cls < ROAD.PRIMARY || road.cls > ROAD.STEPS || road.flags & RF.TUNNEL) continue;
      for (let i = 2; i < road.pts.length; i += 2) {
        const x = (road.pts[i - 2] + road.pts[i]) * .5, y = (road.pts[i - 1] + road.pts[i + 1]) * .5;
        const dx = road.pts[i] - road.pts[i - 2], dy = road.pts[i + 1] - road.pts[i - 1], len = Math.hypot(dx, dy);
        const e = tile.originX + x - window.e, n = tile.originY + y - window.n;
        if (len < .2 || Math.max(Math.abs(e), Math.abs(n)) > window.radius) continue;
        const ground = sample(x, y);
        for (const h of [1.65, 4.5, 8.5, 12.5]) for (const sign of [-1, 1]) {
          const hit = cast([e, ground + h, -n], [sign * dy / len, 0, sign * dx / len], 26);
          if (hit?.key !== 'bld.facade' || hit.width < 1.15 || hit.depthBias || hit.uv[1] > hit.eave - .35 ||
              hit.uv[1] < Math.max(...hit.grades) + .4 || !(hit.record.flags & BF.HISTORIC) ||
              [ARCH.RUIN, ARCH.FORTIFICATION, ARCH.ROOF_ONLY].includes(hit.record.archetype)) continue;
          const key = [hit.tile.x, hit.tile.y, hit.run].join('/');
          const previous = seen.get(key);
          if (!previous || hit.uv[1] > previous.v) {
            seen.set(key, { id: hit.record.id, road: road.name, v: hit.uv[1], cover: hit.cover, bits: hit.bits,
              grade: ground + h, eave: hit.eave, width: hit.width, profile: hit.profile,
              window: hit.openings && (hit.cover === 0 || hit.uv[1] > hit.cover + .05) });
          }
        }
      }
    }
  }
  const blind = [...seen.values()].filter(result => !result.window);
  return { runs: seen.size, windowless: blind.length, ...(reportBlind && { blind }) };
}

function instrumentBaseline(source) {
  const before = "    startOfHouse = building.userData?.synthetic ? new Map() : undefined;";
  const after = "    if (startOfHouse) {\n      infillId++;";
  if (!source.includes(before) || !source.includes(after)) throw new Error('Unsupported baseline builder');
  return source.replace(before, before + '\n    const priorIndices = opts.onGeometry && new Map([...meshes].map(([key, mesh]) => [key, mesh.indexCount]));')
    .replace(after, `    if (priorIndices) for (const [key, mesh] of meshes) {
      const start = priorIndices.get(key) ?? 0;
      if (mesh.indexCount > start) opts.onGeometry(building, key, start, mesh.indexCount);
    }
${after}`);
}

async function baselineAt(ref) {
  const root = new URL('../../', import.meta.url).href;
  const sources = new Set(['client/buildings/appearance.js', 'client/buildings/build.js', 'client/buildings/porto.js',
    'shared/archetypes.js', 'shared/style-data.js', 'shared/regions.js']);
  const baseline = '?wave21-baseline';
  const hook = registerHooks({
    resolve(specifier, context, next) {
      const resolved = next(specifier, context);
      if (!context.parentURL?.endsWith(baseline) || !sources.has(resolved.url.slice(root.length))) return resolved;
      return { ...resolved, url: resolved.url + baseline };
    },
    load(url, context, next) {
      if (!url.startsWith(root) || !url.endsWith(baseline)) return next(url, context);
      const path = url.slice(root.length, -baseline.length);
      let source = execFileSync('git', ['show', `${ref}:${path}`], { encoding: 'utf8' });
      if (path === 'client/buildings/build.js') source = instrumentBaseline(source);
      return { format: 'module', source, shortCircuit: true };
    },
  });
  try {
    return {
      build: (await import(root + 'client/buildings/build.js' + baseline)).buildBuildings,
      profiles: (await import(root + 'client/buildings/appearance.js' + baseline)).PROFILES,
    };
  } finally { hook.deregister(); }
}

async function compare(ref) {
  const baseline = await baselineAt(ref);
  for (const name of ['ribeira-quay', 'evora', 'rossio-eye', 'monsanto', 'alfama-golden', 'baixa-noon', 'coimbra']) {
    const shot = tour.find(entry => entry.name === name);
    const window = siteTiles(shot);
    if (!window.tiles.length) continue;
    const street = ['ribeira-quay', 'alfama-golden', 'baixa-noon', 'coimbra'].includes(name);
    const before = buildWindow(window, shot, { build: baseline.build, trace: street });
    const after = buildWindow(window, shot, { trace: street });
    const sums = batches => batches.map(({ meshes }) => sizes(meshes)).reduce((acc, s) => ({
      triangles: acc.triangles + s.triangles, groups: acc.groups + s.groups, bytes: acc.bytes + s.bytes,
    }), { triangles: 0, groups: 0, bytes: 0 });
    console.log(JSON.stringify({ name, tiles: window.tiles.length, before: sums(before), after: sums(after),
      identical: isDeepStrictEqual(before.map(batch => batch.meshes), after.map(batch => batch.meshes)),
      ...(street ? { streetBefore: streetFacadeCounts(window, before, baseline.profiles, false),
        streetAfter: streetFacadeCounts(window, after) } : {}) }));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ref = process.argv[3] ?? '5e9cc08';
  if (process.argv[2] === '--compare') await compare(ref);
  else {
    const window = siteTiles(ribeira, 650);
    const baseline = process.argv[2] === '--baseline' ? await baselineAt(ref) : {};
    console.log(JSON.stringify(hitRecords(pixelHits(window, ribeira, buildWindow(window, ribeira, baseline), baseline)), null, 2));
  }
}
