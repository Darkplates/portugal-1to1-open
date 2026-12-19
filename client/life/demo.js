import { ARCH, AREA, LC, MAT, PT, RF, ROAD, ROOF, STYLE, SURF } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { createPath, createService } from './transit.js';

const SIDEWALKS = RF.SIDEWALK_LEFT | RF.SIDEWALK_RIGHT;
const range = (start, end, step) => Array.from({ length: Math.floor((end - start) / step) + 1 }, (_, i) => start + i * step);

function addRoad(tile, id, horizontal, coordinate, low, high, cls, width, flags = 0, lanes = 2) {
  const values = range(low, high, 8);
  const pts = values.flatMap(p => horizontal ? [p, coordinate] : [coordinate, p]);
  tile.roads.push({ id, cls, flags, width, lanes, layer: 0, name: '', surface: SURF.ASPHALT,
    pts: Float32Array.from(pts), z: new Float32Array(values.length) });
}

export function demoTile(x = 0, y = 0, buildings = true, zone = 0) {
  const tile = emptyTile(zone, 0, x, y);
  tile.landcover.cls.fill(LC.BUILTUP);
  const core = x === 0 && y === 0;
  for (const horizontal of [false, true]) {
    for (const axis of range(64, 448, 64)) {
      const cls = axis === 192 ? ROAD.PRIMARY : axis === 320 ? ROAD.SECONDARY : ROAD.RESIDENTIAL;
      const id = horizontal ? 1_000_000 + y * 1000 + axis : 2_000_000 + x * 1000 + axis;
      const width = cls <= ROAD.SECONDARY ? 9 : 6.6;
      if (core && axis === 256) {
        addRoad(tile, id, horizontal, axis, 0, 192, cls, width, SIDEWALKS);
        addRoad(tile, id, horizontal, axis, 320, 512, cls, width, SIDEWALKS);
      } else {
        const oneWay = axis === 128 || axis === 384;
        addRoad(tile, id, horizontal, axis, 0, 512, cls, width,
          SIDEWALKS | (oneWay ? RF.ONEWAY : 0), oneWay ? 1 : 2);
      }
    }
  }
  for (const xx of [192, 320]) {
    for (const yy of [192, 320]) tile.points.push({ kind: PT.TRAFFIC_SIGNALS, x: xx, y: yy });
  }
  for (const xx of range(65, 449, 32)) {
    for (const yy of range(65, 449, 32)) tile.points.push({ kind: PT.POI_FOOD, x: xx, y: yy });
  }
  if (y === 0) {
    addRoad(tile, 3_000_000, true, 192, 0, 512, ROAD.TRAM, 0.9, 0, 0);
    for (const xx of [96, 238, 416]) tile.points.push({ kind: PT.TRAM_STOP, x: xx, y: 189 });
  }
  if (core) {
    tile.areas.push({ id: 4, cls: AREA.PLAZA, rings: [new Float32Array([198,198,314,198,314,314,198,314]),
      new Float32Array([247,247,247,265,265,265,265,247])], z: 0, name: 'Plaza' });
    addRoad(tile, 4_000_000, true, 217, 192, 320, ROAD.FOOTWAY, 2.8, 0, 0);
    for (let j = 49; j < 79; j++) for (let i = 49; i < 79; i++) tile.landcover.cls[j * 128 + i] = LC.PLAZA;
  }
  if (!buildings) return tile;
  const colors = [0xf8e7c7, 0xe7d7ad, 0xd4a689, 0xe9be84, 0xe7dace, 0xd3dad4];
  for (let yy = 0; yy < 8; yy++) {
    for (let xx = 0; xx < 8; xx++) {
      if (core && xx >= 3 && xx <= 4 && yy >= 3 && yy <= 4) continue;
      for (let i = 0; i < 3; i++) {
        const seed = hash32(x, y, xx, yy, i);
        const a = xx * 64 + 9 + 15 * i, b = yy * 64 + 9 + 12 * (seed % 3);
        if (a < 18 || a > 478 || b < 18 || b > 474) continue;
        const w = 12.5, d = 13 + seed % 9, height = 8.5 + seed % 13;
        const ring = Float32Array.from([a,b,a+w,b,a+w,b+d,a,b+d]);
        tile.buildings.push({ id: seed, seed, ring, holes: [], name: '', archetype: ARCH.POMBALINE_BLOCK,
          style: STYLE.LISBOA_BAIXA_CHIADO, material: MAT.PLASTER, facadeColor: colors[seed % colors.length],
          roofColor: 0xa6573e, roofShape: ROOF.HIPPED, roofDirection: -1, height, minHeight: 0,
          roofHeight: 2, baseZ: 0, groundZ: 0, levels: Math.max(2, Math.floor(height / 3.65)), flags: 0 });
      }
    }
  }
  return tile;
}

export function demoServices() {
  const points = [-480, -330, -150, 0, 180, 238, 416, 600, 830, 990, 1170];
  const a = createPath(new Float64Array(points.flatMap(e => [e, 192.4, 0.055])), [[810, 'West Gate'], [896, 'Plaza'], [1080, 'East Gate']]);
  const b = createPath(new Float64Array([...points].reverse().flatMap(e => [e, 191.6, 0.055])), [[754, 'Plaza']]);
  return [createService({ id: 'Demo 28E', zone: 0, model: 'tram', speed: 7, dwell: 13,
    every: 1.65, hours: [0, 24] }, [a, b])];
}
