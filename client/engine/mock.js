import { ARCH, LC, MAT, PT, PLACE, RF, ROAD, ROOF, STYLE, SURF, TILE_SIZE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';

export const START = Object.freeze({ lat: 38.7107, lon: -9.1432, name: 'Praça Luís de Camões' });
export const MOCK_PLACES = Object.freeze([
  START,
  { lat: 38.7139, lon: -9.1395, name: 'Lisbon · Rossio' },
  { lat: 38.6916, lon: -9.2122, name: 'Belém' },
  { lat: 41.1456, lon: -8.611, name: 'Porto' },
  { lat: 37.0194, lon: -7.9304, name: 'Faro' },
  { lat: 32.65, lon: -16.91, name: 'Funchal' },
  { lat: 37.74, lon: -25.67, name: 'Ponta Delgada' },
]);

const anchors = new Map([
  [0, project(0, START.lon, START.lat)],
  [1, project(1, -16.91, 32.65)],
  [4, project(4, -25.67, 37.74)],
]);
const STREET = 72;
const FACADES = [0xe3c68f, 0xebd2b3, 0xd6ac91, 0xb9c3aa, 0xe9ddd0, 0xdfb2a1];
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

function coast(x, y) {
  return x + 880 - 170 * Math.sin(y / 850) - 320 * Math.sin(y / 5_000);
}

function ground(x, y) {
  const land = coast(x, y);
  if (land <= 0) return 0;
  const hills = 30 + 22 * Math.sin(x / 420 + y / 610) + 10 * Math.sin(y / 360) +
    16 * (1 + Math.cos(x / 1_500 - y / 2_100));
  return Math.min(land / 260, 1) * hills;
}

export function makeMockTile(zone, level, x, y) {
  const size = TILE_SIZE[level];
  const originX = x * size, originY = y * size;
  const [anchorE, anchorN] = anchors.get(zone) ?? [0, 0];
  const startX = originX - anchorE, startY = originY - anchorN;
  if (startX + size < -1_370) return null;
  const n = 129, step = size / (n - 1);
  const heights = new Float32Array(n * n);
  const cls = new Uint8Array((n - 1) ** 2);
  const tile = {
    v: 1, zone, level, x, y, size, originX, originY,
    terrain: { n, heights }, landcover: { n: n - 1, cls },
    buildings: [], roads: [], areas: [], points: [], blocks: [],
  };
  let land = false;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const e = startX + i * step, north = startY + j * step;
      heights[j * n + i] = ground(e, north);
      if (i === n - 1 || j === n - 1) continue;
      const a = e + step / 2, b = north + step / 2;
      const onLand = coast(a, b) > 0;
      land ||= onLand || heights[j * n + i] > 0;
      const inCity = Math.hypot(a, b) < 1_700 && coast(a, b) > 120;
      cls[j * (n - 1) + i] = onLand ? (inCity ? LC.BUILTUP : coast(a, b) < 70 ? LC.SAND : LC.GRASS) : LC.SEA;
    }
  }
  land ||= heights.some(height => height > 0);
  if (!land) return null;

  if (level <= 1) {
    for (let by = Math.floor(startY / STREET); by <= Math.floor((startY + size) / STREET); by++) {
      for (let bx = Math.floor(startX / STREET); bx <= Math.floor((startX + size) / STREET); bx++) {
        for (let slot = 0; slot < 4; slot++) {
          const e = bx * STREET + 18 + (slot % 2) * 32;
          const north = by * STREET + 18 + Math.floor(slot / 2) * 32;
          if (e < startX || e >= startX + size || north < startY || north >= startY + size ||
              coast(e, north) < 135 || Math.hypot(e, north) > 1_650 || Math.hypot(e, north) < 40) continue;
          const seed = hash32(zone, bx, by, slot);
          if (seed % 11 === 0) continue;
          const a = e - startX, b = north - startY;
          const w = 17 + (seed % 12), d = 16 + ((seed >>> 8) % 12), levels = 2 + ((seed >>> 16) % 4);
          const baseZ = Math.min(ground(e - w / 2, north - d / 2), ground(e + w / 2, north - d / 2),
            ground(e - w / 2, north + d / 2), ground(e + w / 2, north + d / 2));
          tile.buildings.push({
            id: seed, seed, ring: new Float32Array([
              a - w / 2, b - d / 2, a + w / 2, b - d / 2,
              a + w / 2, b + d / 2, a - w / 2, b + d / 2,
            ]),
            holes: [], height: levels * 3.2 + 1.8, minHeight: 0, roofHeight: 1.8, roofShape: ROOF.HIPPED,
            roofDirection: -1, levels, baseZ, groundZ: ground(e, north), archetype: ARCH.POMBALINE_BLOCK,
            style: STYLE.LISBOA_BAIXA_CHIADO, material: MAT.PLASTER, facadeColor: FACADES[seed % FACADES.length],
            roofColor: 0x9b543e, flags: 0, landmark: '', name: '',
          });
        }
      }
    }
  }

  if (level === 0) {
    addRoads(tile, startX, startY, false);
    addRoads(tile, startY, startX, true);
    if (zone === 0 && startX <= 0 && startX + size > 0 && startY <= 0 && startY + size > 0) {
      tile.points.push({ id: 1, kind: PT.PLACE_LABEL, x: -startX, y: -startY, z: ground(0, 0), dir: -1, attr: PLACE.SQUARE, name: START.name });
    }
  }

  if (level === 2) {
    addRoads(tile, startX, startY, false, 6);
    addRoads(tile, startY, startX, true, 6);
    for (let e = Math.ceil(Math.max(-1_500, startX) / 96) * 96; e < Math.min(startX + size, 1_500); e += 96) {
      for (let north = Math.ceil(Math.max(-1_500, startY) / 96) * 96; north < Math.min(startY + size, 1_500); north += 96) {
        if (coast(e, north) > 150 && Math.hypot(e, north) < 1_500) {
          tile.blocks.push({ x: e - startX, y: north - startY, w: 60, d: 60, h: 12, style: STYLE.LISBOA_BAIXA_CHIADO });
        }
      }
    }
  }
  return tile;
}

function addRoads(tile, startAcross, startAlong, vertical, stride = 1) {
  const spacing = STREET * stride;
  for (let index = Math.ceil(startAcross / spacing); index * spacing < startAcross + tile.size; index++) {
    const across = index * spacing;
    if (Math.abs(across) > 1_600) continue;
    const min = Math.max(startAlong, -1_600), max = Math.min(startAlong + tile.size, 1_600);
    let points = [], elevations = [];
    const finish = () => {
      if (elevations.length > 1) {
        tile.roads.push({ id: hash32(index * stride, vertical ? 1 : 0), cls: stride === 1 ? ROAD.RESIDENTIAL : ROAD.PRIMARY, pts: new Float32Array(points),
          z: new Float32Array(elevations), width: 7, lanes: 2, surface: SURF.SETT, flags: RF.SIDEWALK_LEFT | RF.SIDEWALK_RIGHT,
          layer: 0, name: '' });
      }
      points = [];
      elevations = [];
    };
    for (let along = min; along <= max; along = clamp(along + 8, min, max)) {
      const e = vertical ? across : along, n = vertical ? along : across;
      if (coast(e, n) > 100) {
        const a = across - startAcross, b = along - startAlong;
        points.push(...(vertical ? [a, b] : [b, a]));
        elevations.push(ground(e, n));
      } else {
        finish();
      }
      if (along === max) break;
    }
    finish();
  }
}
