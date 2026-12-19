import { project, tileOf } from '../../../shared/geo.js';
import { CLIFF_ROCK, cliffAppearance } from '../../landscape/cliff-lithology.js';
import { plans } from './w287-plans.js';
import { coastalPromontory } from './w234-coast.js';

export const rochaId = 'capela-de-nossa-senhora-da-rocha';
export const rochaPlateau = 26;
const { entry } = plans[rochaId];
const [east, north] = project(0, entry.lon, entry.lat);
const [tx, ty] = tileOf(0, east, north);
const yaw = entry.rotationDeg * Math.PI / 180;
const c = Math.cos(yaw), s = Math.sin(yaw);
const mix = (a, b, t) => a + (b - a) * t;
const clamp = t => Math.max(0, Math.min(1, t));
const smooth = t => { const u = clamp(t); return u * u * (3 - 2 * u); };

export const rochaWestStairs = [[-24, -88, 26.1], [-28, -83, 23.73], [-34, -78, 20.02],
  [-39, -72, 15.01], [-46, -64, 7.24], [-51.5, -54.4, .44]];

function interpolateBank(points, z) {
  const next = points.findIndex(p => p[1] >= z);
  if (next < 0) return points.at(-1)[0];
  const i = Math.max(0, next - 1);
  const [a, b] = [points[i], points[i + 1]];
  const p = points[Math.max(0, i - 1)], q = points[Math.min(points.length - 1, i + 2)];
  const length = b[1] - a[1], t = clamp((z - a[1]) / length);
  const before = (b[0] - p[0]) / (b[1] - p[1]), after = (q[0] - a[0]) / (q[1] - a[1]);
  return mix(a[0], b[0], smooth(t)) +
    length * t * (1 - t) * (before * (1 - t) - after * t);
}

// The profile keeps the mapped toe and models harder beds as projecting ledges.
// Pigments multiply the shared calcarenite material in linear colour space.
const beds = [
  [0, -.18, [.69, .65, .60]], [.055, .60, [.78, .67, .56]],
  [.15, .95, [1.32, 1.22, 1.06]], [.25, -.86, [1.18, .77, .48]],
  [.34, .46, [1.33, 1.12, .80]], [.45, -.38, [1.21, .89, .64]],
  [.54, .58, [1.34, 1.26, 1.07]], [.63, -.65, [1.22, .82, .50]],
  [.74, .41, [1.41, 1.19, .90]], [.84, -.36, [1.43, 1.31, 1.12]],
  [.92, .13, [1.36, 1.29, 1.12]], [1, 0, [1.46, 1.40, 1.25]],
];
const sectionsPerTier = [52, 36, 27];
const selectBeds = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [0, 1, 2, 3, 5, 6, 7, 9, 11],
  [0, 1, 2, 3, 4, 6, 7, 9, 11]];
export const rochaTunnelFloor = 1.17;
// Model-space beach approaches follow the two mapped sand polygons. They
// turn away from the straight bore, which meets both flanks obliquely.
export const rochaMouths = [
  { side: 'west', x: -9.18, z: -34.5, direction: [-1, -.38] },
  { side: 'east', x: 3.12, z: -81, direction: [1, -.66] },
];
const beachTunnel = { mouths: rochaMouths.map(({ z }) => z), halfWidth: 1.65, height: 3.2 };
const shelves = [[.1, 1, .10], [.9, .74, .26], [2.2, .88, .53], [3.8, .67, .75], [5.1, .31, .94]];
const bedProfiles = beds.map(([t, ledge, tint]) => ({
  t, ledge, tint, batter: t ** 1.28, bedding: Math.sin(Math.PI * t),
  recess: Math.max(0, 1 - ((t - .118) / .142) ** 2),
}));

export function rochaLocalPoint(e, n) {
  const de = e - east, dz = north - n;
  return [de * c + dz * s, dz * c - de * s];
}

export function rochaZonePoint(x, z) {
  return [east + x * c - z * s, north - x * s - z * c];
}

function capHeight(z) {
  const beyondTerrace = smooth((Math.abs(z) - 12) / 8);
  return rochaPlateau - 1.65 * smooth((-z - 11) / 51) - 5 * smooth((z - 31) / 21) -
    9 * smooth((z - 45) / 18) + beyondTerrace * .52 * Math.sin(z * .16);
}

function capScrub(x, z, across) {
  const shoulder = smooth((Math.abs(x + 1.1) - 1.9) / 3.1);
  const awayFromChapel = smooth((Math.max(Math.abs(x) - 5.2, Math.abs(z + 1) - 13.5)) / 3.2);
  const patch = .46 + .31 * Math.sin(x * .47 + z * .68) + .27 * Math.cos(x * .91 - z * .29);
  return shoulder * awayFromChapel * smooth((patch - .18) / .64) * across;
}

function eastShoulderDrop(x, z) {
  return 1.65 * smooth((x - 4.5) / 2.4) * (1 - smooth((Math.abs(z + 5) - 13) / 8));
}

// A wider interval lets the rock run into the existing rise behind the spur.
// Breakpoints near the tunnel stay explicit even on the lowest tessellation.
function sectionStations(first, last, tier) {
  const { mouths, halfWidth } = beachTunnel;
  const stations = Array.from({ length: sectionsPerTier[tier] + 1 }, (_, i) =>
    mix(first, last, i / sectionsPerTier[tier])).filter(z => mouths.every(centre => Math.abs(z - centre) > halfWidth + .3));
  for (const centre of mouths) {
    for (let i = 0; i <= 6; i++) stations.push(centre + halfWidth * (i / 3 - 1));
  }
  return stations.sort((a, b) => a - b);
}

function triangleHeight(x, z, [ax, ay, az], [bx, by, bz], [cx, cy, cz]) {
  const u = bx - ax, v = bz - az, p = cx - ax, q = cz - az;
  const det = u * q - v * p;
  if (Math.abs(det) < 1e-8) return undefined;
  const l = ((x - ax) * q - (z - az) * p) / det;
  const r = (u * (z - az) - v * (x - ax)) / det;
  if (l < -1e-7 || r < -1e-7 || l + r > 1 + 1e-7) return undefined;
  return ay + l * (by - ay) + r * (cy - ay);
}

export function rochaRock(parts, tier) {
  const coast = parts.coast.rings[0];
  const tip = coast.reduce((best, point, i) => point[1] > coast[best][1] ? i : best, 0);
  const west = [[-26.2, -98], [-25.5, -92], [-27.8, -83], [-17, -63], [-11, -48], [-9, -34],
    ...coast.slice(0, tip + 1)];
  const eastBank = [[-18.2, -98], [-9, -91], [1.7, -86], ...coast.slice(tip).toReversed()];
  const cliff = parts.cliff.rings[0];
  const westCave = (cliff[0][1] + cliff.at(-1)[1]) / 2;
  const first = west[0][1], last = coast[tip][1];
  const stations = sectionStations(first, last, tier), capWidth = [6, 5, 4][tier];
  const positions = [], uvs = [], colors = [], indices = [], crest = [], banks = [], tunnel = [[], []];
  const { mouths, halfWidth, height } = beachTunnel;
  const floor = rochaTunnelFloor;
  function triangle(a, b, c) {
    if (a !== b && b !== c && a !== c) indices.push(a, b, c);
  }
  function quad(a, b, c, d) {
    triangle(a, b, c);
    triangle(a, c, d);
  }
  function vertex(x, y, z, pigment, shade = 1) {
    const index = positions.length / 3;
    positions.push(x, y, z);
    cliffAppearance(CLIFF_ROCK.CALCARENITE, east + x * c - z * s, y, -north + x * s + z * c, uvs, colors);
    const stain = .32 * smooth((Math.cos(z * .77 + x * .26 + y * .065) - .55) / .40) *
      smooth((y - 4) / 5) * smooth((26 - y) / 6);
    const mottling = (.97 + .065 * Math.cos(z * .47 - x * .83 + y * .13)) * shade;
    colors[3 * index] *= pigment[0] * mottling * (1 - stain * .37);
    colors[3 * index + 1] *= pigment[1] * mottling * (1 - stain * .82);
    colors[3 * index + 2] *= pigment[2] * mottling * (1 - stain);
    return index;
  }
  const point = k => positions.slice(3 * k, 3 * k + 3);
  for (const [i, z] of stations.entries()) {
    const left = interpolateBank(west, z), right = interpolateBank(eastBank, z);
    const tipRow = i === stations.length - 1;
    const width = tipRow ? 0 : Math.max(.22, right - left);
    const neck = smooth((z - first) / 13);
    const narrow = Math.min(1, width / 14);
    const toe = mix(20.8, -1.32, neck);
    const landwardBatter = smooth((z + 82) / 16);
    const chapel = 1 - smooth((Math.abs(z + 1) - 13) / 8);
    const nose = smooth((z - 20) / 34);
    const shoulderScale = smooth((z + 89) / 14) * narrow;
    const stratumRipple = .19 * Math.cos(z * .43);
    const top = capHeight(z);
    const section = [];
    for (const sign of [-1, 1]) {
      if (tipRow && sign === 1) {
        section.push(section[0]);
        continue;
      }
      const bank = sign < 0 ? 0 : 1, centre = mouths[bank];
      const onTunnel = Math.abs(z - centre) <= halfWidth + 1e-8;
      const portalT = clamp((z - centre + halfWidth) / (2 * halfWidth));
      const arch = portalT > 1e-8 && portalT < 1 - 1e-8 ? height * Math.sin(Math.PI * portalT) ** .55 : 0;
      const scallop = narrow * neck * (.67 * Math.sin(z * .39 + sign) + .36 * Math.cos(z * .81 - sign));
      const base = (sign < 0 ? left : right) + scallop;
      const batter = Math.min(width * .36, (sign < 0 ? 2.45 : 4.2) +
        (1 - chapel) * (1.45 * Math.cos(z * .19 + sign) + 1.5 * nose)) * landwardBatter;
      const idealRim = base - sign * batter;
      const rim = sign * mix(sign * idealRim, Math.max(sign * idealRim, 5.3), chapel);
      const shoulder = shoulderScale * (1 - (sign < 0 ? .86 : .43) * chapel) *
        (3.15 + 1.25 * Math.sin(z * .21 + sign) + .48 * Math.cos(z * .64 - sign));
      const edgeHeight = Math.min(rochaPlateau, top - shoulder - eastShoulderDrop(rim, z));
      const stratumWarp = neck * (.47 * Math.sin(z * .14 + sign * .85) + stratumRipple +
        (rochaPlateau - edgeHeight) * .19);
      const recess = sign < 0 ? 5.8 * Math.exp(-(((z - westCave) / 7.8) ** 4)) :
        6.1 * Math.exp(-(((z + 14) / 7.1) ** 4)) + 4.2 * Math.exp(-(((z - 42) / 6.1) ** 4));
      const vertical = [];
      for (const j of selectBeds[tier]) {
        const profile = bedProfiles[j], { t, ledge, tint } = profile;
        const cave = recess * profile.recess;
        const fissure = (.92 * Math.sin(z * .43 + sign + t * 5.2) +
          .49 * Math.sin(z * .92 - 3.2 * t)) * profile.bedding;
        const offset = Math.min(width * .43, batter * profile.batter +
          (ledge + cave + fissure) * narrow * neck);
        let x = t === 1 ? rim : base - sign * offset;
        const y = mix(toe, edgeHeight, t) + profile.bedding * stratumWarp;
        if (sign < 0 && !onTunnel && y < floor + height + 2 && z > -51 && z < centre) {
          // A low west ledge folded back into the oblique bore immediately
          // behind its threshold. Keep the exposed bed outside the vault.
          const across = (z - mouths[0]) / (mouths[1] - mouths[0]);
          const axisX = mix(rochaMouths[0].x, rochaMouths[1].x, across);
          x = Math.min(x, axisX - .85);
        }
        if (onTunnel && j === 2 && arch === 0) {
          vertical.push(vertical[1]);
        } else {
          const portalY = j === 1 ? floor : floor + arch;
          vertical.push(vertex(x, onTunnel && (j === 1 || j === 2) ? portalY : y, z, tint,
            1 - .61 * smooth(cave / 5.6)));
        }
      }
      if (onTunnel) tunnel[bank].push([vertical[1], vertical[2]]);
      section.push({ vertical, rim, edgeHeight, onTunnel });
    }
    banks.push(section);
    const westEdge = section[0].vertical.at(-1), eastEdge = section[1].vertical.at(-1);
    const across = [westEdge];
    const eastTop = section[1].edgeHeight + eastShoulderDrop(section[1].rim, z);
    const terraceLength = 1 - smooth((Math.abs(z + .4) - 12) / 4.5);
    const unevenScale = .33 * narrow * smooth((Math.abs(z) - 14) / 12);
    const approachScale = .72 * (1 - smooth(Math.abs(z + 23) / 12));
    for (let j = 1; j < capWidth; j++) {
      if (tipRow) {
        across.push(westEdge);
        continue;
      }
      const u = j / capWidth;
      const x = mix(section[0].rim, section[1].rim, u);
      const crown = Math.sin(Math.PI * u) ** .65;
      const terrace = (1 - smooth((Math.abs(x + .1) - 4.8) / 1.9)) * terraceLength;
      const crossSlope = mix(section[0].edgeHeight, eastTop, u);
      const uneven = Math.sin(x * .74 + z * .33) * unevenScale;
      const dome = mix(crossSlope, top + uneven, crown) - eastShoulderDrop(x, z);
      const approach = (1 - smooth((Math.abs(x + .1) - .8) / 2.5)) * approachScale;
      const y = mix(Math.min(rochaPlateau, dome + approach), rochaPlateau, terrace);
      const scrub = capScrub(x, z, .6 + .4 * crown);
      across.push(vertex(x, y, z, [1.43 - .85 * scrub, 1.35 - .37 * scrub, 1.13 - .70 * scrub]));
    }
    across.push(eastEdge);
    crest.push(across);
    if (i === 0) continue;
    const previous = crest[i - 1];
    for (const [bank, { vertical, onTunnel }] of section.entries()) {
      const { vertical: old, onTunnel: oldPortal } = banks[i - 1][bank];
      for (let j = 1; j < vertical.length; j++) {
        if (j === 2 && onTunnel && oldPortal) continue;
        if (bank === 0) quad(old[j - 1], vertical[j - 1], vertical[j], old[j]);
        else quad(old[j - 1], old[j], vertical[j], vertical[j - 1]);
      }
    }
    for (let j = 0; j < capWidth; j++) quad(previous[j], across[j], across[j + 1], previous[j + 1]);
  }

  const boreIndexStart = indices.length;
  // Shared portal indices seal the floor and vault to the layered cliff.
  // The straight bore keeps the centreline clear at standing height.
  const passage = tunnel[0].map((west, station) => {
    const east = tunnel[1][station];
    const lower = point(west[0]), upper = point(east[0]);
    // Keep the west reveal close to the threshold.
    const inside = [.022, .5, .88].map((u, i) => {
      const darkness = [.20, .09, .20][i];
      const x = mix(lower[0], upper[0], u);
      const z = mix(lower[2], upper[2], u);
      const bottom = vertex(x, floor, z, beds[1][2], darkness);
      const y = mix(point(west[1])[1], point(east[1])[1], u);
      return [bottom, y === floor ? bottom : vertex(x, y, z, beds[2][2], darkness)];
    });
    return [west, ...inside, east];
  });
  for (let i = 1; i < passage.length; i++) {
    for (let j = 1; j < passage[i].length; j++) {
      const a = passage[i - 1][j - 1], b = passage[i - 1][j];
      const c = passage[i][j], d = passage[i][j - 1];
      quad(a[0], d[0], c[0], b[0]);
      quad(a[1], b[1], c[1], d[1]);
    }
  }
  const boreIndexEnd = indices.length;
  const headlandVertexCount = positions.length / 3;
  addStack(coast[tip][0] - 3.4, last + 5.5, 2.1, 2.2, 5.4, .4);
  addStack(coast[tip][0] + .7, last + 10.1, 1.5, 1.25, 2.9, 1.8);

  function addStack(x, z, width, depth, height, phase) {
    const count = [10, 8, 6][tier];
    const rings = shelves.map(([offset, scale, t]) => Array.from({ length: count }, (_, i) => {
      const a = 2 * Math.PI * i / count;
      const uneven = 1 + .19 * Math.cos(3 * a + phase) + .08 * Math.sin(2 * a - offset);
      return vertex(x + width * Math.cos(a) * scale * uneven + .34 * t,
        mix(-1.3, height, t) + .18 * Math.sin(a * 2 + phase) * t,
        z + depth * Math.sin(a) * scale * uneven, beds[Math.round(t * 11)][2]);
    }));
    const top = vertex(x + .42, height, z + .17, beds[11][2]);
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count;
      for (let j = 1; j < rings.length; j++) quad(rings[j - 1][i], rings[j][i], rings[j][next], rings[j - 1][next]);
      triangle(rings.at(-1)[i], top, rings.at(-1)[next]);
    }
  }

  const stationAt = z => {
    const next = stations.findIndex(value => value > z);
    return next < 1 ? stations.length - 2 : next - 1;
  };
  const ground = (x, z) => {
    if (x < -32 || x > 21 || z < first || z >= last) return undefined;
    const i = stationAt(z), a = crest[i], b = crest[i + 1];
    for (let j = 0; j < capWidth; j++) {
      const y = triangleHeight(x, z, point(a[j]), point(b[j]), point(b[j + 1])) ??
        triangleHeight(x, z, point(a[j]), point(b[j + 1]), point(a[j + 1]));
      if (y !== undefined) return y;
    }
  };
  const outline = [...crest.map(row => point(row[0])), ...crest.slice(0, -1).reverse().map(row => point(row[capWidth]))]
    .map(([x, , z]) => [x, z]);

  // Keep the W287 stair elevations and seat their alignment into the new face.
  function eastFace(row, height) {
    const top = row.findIndex(k => positions[3 * k + 1] >= height);
    if (top < 1) return point(top === 0 ? row[0] : row.at(-1))[0];
    const [x, y] = point(row[top - 1]), [u, v] = point(row[top]);
    return mix(x, u, (height - y) / (v - y));
  }
  const eastStairs = Array.from({ length: 10 }, (_, i) => {
    const t = i / 9, z = mix(-52, -78, t), h = mix(23.75, .7, t);
    const j = stationAt(z), blend = (z - stations[j]) / (stations[j + 1] - stations[j]);
    const x = mix(eastFace(banks[j][1].vertical, h), eastFace(banks[j + 1][1].vertical, h), blend);
    return [x - .30, z, h];
  });
  return { positions, indices, uvs, colors, ground, outline, eastStairs, headlandVertexCount,
    boreIndexStart, boreIndexEnd };
}

export function addRochaRock(g, tier) {
  const mesh = rochaRock(plans[rochaId].parts, tier);
  coastalPromontory(g, mesh);
  g.group.userData.rochaGround = mesh.ground;
  // Wind-pruned clusters on the cap shoulders leave the adro and path open.
  const count = [49, 34, 21][tier];
  for (let i = 0; i < count; i++) {
    const z = -60 + i * 106 / count;
    const x = -1.1 + (i % 2 ? 1 : -1) * (2.8 + (i * .618 % 1) * 6.4);
    if (capScrub(x, z, 1) < .58) continue;
    const y = mesh.ground(x, z);
    if (y === undefined) continue;
    const width = .30 + .55 * (.5 + .5 * Math.sin(i * 4.22));
    g.ball('coastalScrub', x, y + .09, z, width, width * .36, width * .83);
  }
  return mesh;
}

export function isRochaTile(tile) {
  return tile.zone === 0 && tile.level === 0 && tile.x === tx && tile.y === ty;
}

export function mountRochaGround(world, player, activeGround, beachGround) {
  if (typeof world?.ground !== 'function') return () => {};
  const original = world.ground, own = Object.getOwnPropertyDescriptor(world, 'ground');
  const ground = function (e, n) {
    const terrain = original.call(this, e, n), sample = activeGround();
    if (!sample || this.zone !== 0 || !terrain || !Number.isFinite(player?.h) ||
        Math.abs(e - east) > 80 || Math.abs(n - north) > 150) return terrain;
    const [x, z] = rochaLocalPoint(e, n);
    if (player.mode === 'walk' && player.h < rochaTunnelFloor + 2.3) {
      const beach = beachGround?.(x, z, terrain);
      if (beach) return beach;
    }
    const h = sample(x, z);
    if (h !== undefined && player.h >= h - 2.3 && (terrain.water || h > terrain.h)) {
      return { h, water: false };
    }
    // Keep a walker on the crest at the unsupported cliff edge. The lower
    // beach still uses its baked support when approached at beach height.
    if (player.mode === 'walk' && player.h > 16 && player.h - terrain.h > 3) {
      const at = sample((player.e - east) * c + (north - player.n) * s,
        (north - player.n) * c - (player.e - east) * s);
      if (at !== undefined && Math.abs(at - player.h) < 2.3) return { ...terrain, water: true };
    }
    return terrain;
  };
  world.ground = ground;
  return () => {
    if (world.ground !== ground) return;
    if (own) Object.defineProperty(world, 'ground', own);
    else delete world.ground;
  };
}
