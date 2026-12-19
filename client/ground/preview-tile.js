import { AREA, LC, ROAD, RF, SURF } from '../../shared/enums.js';
import { terrainSampler } from './terrain.js';

function riverY(x) {
  return 89 + 12 * Math.sin(x / 82);
}

function landscape(x, y) {
  const hill = 0.095 * (x - 96) + 35 * Math.exp(-((x - 303) ** 2 + (y - 351) ** 2) / 23000)
    + 4 * Math.sin(x / 29) * Math.sin(y / 39);
  const land = Math.max(0, Math.min(1, (x - 82) / 28));
  const channel = Math.min(1, Math.max(0, (Math.abs(y - riverY(x)) - 10) / 29));
  return x < 82 ? (x - 82) * 0.04 : (0.25 + land * Math.max(0, hill)) * channel + 0.8;
}

export function makePreviewTile() {
  const heights = new Float32Array(129 ** 2);
  const cls = new Uint8Array(128 ** 2);
  for (let y = 0; y < 129; y++) {
    for (let x = 0; x < 129; x++) heights[y * 129 + x] = landscape(4 * x, 4 * y);
  }
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const e = 4 * x + 2;
      const n = 4 * y + 2;
      cls[y * 128 + x] = e < 84 ? LC.SEA : Math.abs(n - riverY(e)) < 10 ? LC.WATER
        : e < 104 ? LC.SAND : n > 450 ? LC.FOREST_MIXED : e > 439 ? LC.GRASS : LC.RESIDENTIAL;
    }
  }
  const tile = {
    v: 1, zone: 0, level: 0, x: -172, y: -207, size: 512, originX: -88064, originY: -105984,
    terrain: { n: 129, heights }, landcover: { n: 128, cls },
    buildings: [], roads: [], areas: [], points: [], blocks: [],
  };
  const heightAt = terrainSampler(tile);
  function road(cls, vertices, width, surface, flags = 0, lanes = 0, deck) {
    const pts = [];
    for (let i = 1; i < vertices.length; i++) {
      const [x0, y0] = vertices[i - 1];
      const [x1, y1] = vertices[i];
      const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 7);
      for (let j = 0; j < steps; j++) pts.push(x0 + (x1 - x0) * j / steps, y0 + (y1 - y0) * j / steps);
    }
    pts.push(...vertices.at(-1));
    const z = Float32Array.from({ length: pts.length / 2 }, (_, i) =>
      deck?.(pts[2 * i], pts[2 * i + 1]) ?? heightAt(pts[2 * i], pts[2 * i + 1]));
    tile.roads.push({ id: 100 + tile.roads.length, cls, pts: new Float32Array(pts), z, width, surface, flags, lanes, layer: 0, name: '' });
  }
  for (const x of [133, 216, 312, 403]) road(ROAD.RESIDENTIAL, [[x, 151], [x, 454]], 6.4, SURF.SETT);
  for (const y of [159, 228, 342, 427]) road(ROAD.RESIDENTIAL, [[112, y], [434, y]], 7, SURF.ASPHALT, 0, 2);
  const approach = heightAt(312, 30);
  const exit = heightAt(312, 151);
  road(ROAD.TERTIARY, [[312, 30], [312, 151]], 10, SURF.ASPHALT, RF.BRIDGE, 2,
    (_x, y) => approach + (exit - approach) * ((y - 30) / 121));
  road(ROAD.STEPS, [[218, 234], [246, 275]], 4, SURF.SETT);
  road(ROAD.TRAM, [[115, 344.6], [301, 344.6], [314.6, 359], [314.6, 447]], 1.435, SURF.SETT);
  road(ROAD.RAIL, [[455, 134], [461, 305], [497, 449]], 1.668, SURF.GRAVEL);
  road(ROAD.RIVER, Array.from({ length: 28 }, (_, i) => [82 + 430 * i / 27, riverY(82 + 430 * i / 27)]),
    21, SURF.UNKNOWN, 0, 0, () => 1.45);
  function area(cls, rings, name = '', z = 0) {
    tile.areas.push({ id: 300 + tile.areas.length, cls, rings: rings.map(ring => new Float32Array(ring)), name, z });
  }
  area(AREA.PLAZA, [[229, 243, 299, 243, 299, 328, 229, 328], [255, 277, 255, 300, 276, 300, 276, 277]], 'Rossio');
  area(AREA.PLAZA, [[148, 236, 206, 236, 206, 275, 148, 275]], 'Praça Luís de Camões');
  area(AREA.FOOTWAY_AREA, [[148, 282, 206, 282, 206, 330, 148, 330]], 'Largo do Chiado');
  area(AREA.PLAZA, [[325, 244, 390, 244, 390, 286, 325, 286]], 'Praça dos Restauradores');
  area(AREA.FOOTWAY_AREA, [[325, 292, 390, 292, 390, 330, 325, 330]], 'Avenida da Liberdade');
  area(AREA.GARDEN, [[255, 277, 276, 277, 276, 300, 255, 300]]);
  area(AREA.PARKING, [[323, 180, 388, 180, 388, 215, 323, 215]]);
  area(AREA.PITCH, [[333, 355, 392, 355, 392, 412, 333, 412]]);
  area(AREA.BEACH, [[85, 178, 107, 178, 105, 381, 85, 381]]);
  area(AREA.SWIMMING_POOL, [[165, 365, 186, 365, 186, 374, 165, 374]], '', heightAt(175, 370) + 0.35);
  return tile;
}
