import { ARCH, AREA, LC, PT, ROAD, SURF } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';

export const DEMO_TILE = [0, -171, -207];
export const DEMO_START = [318, 278];
const rect = (x, y, w, h) => Float32Array.of(x, y, x + w, y, x + w, y + h, x, y + h);

export function demoTile() {
  const [zone, x, y] = DEMO_TILE;
  const tile = emptyTile(zone, 0, x, y);
  const { n, cls } = tile.landcover;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const e = i * tile.size / n, north = j * tile.size / n;
      cls[j * n + i] = north < 164 ? LC.SEA
        : north < 206 ? LC.SAND
          : e < 190 && north > 338 && north < 422 ? LC.WATER
            : e > 251 && north < 400 ? (e < 346 && north > 258 && north < 301 ? LC.PLAZA : LC.RESIDENTIAL)
              : north > 415 ? LC.FOREST_MIXED : LC.GRASS;
    }
  }
  let id = 100;
  const road = (surface, width, cls, ...pts) => tile.roads.push({
    id: ++id, cls, pts: Float32Array.from(pts), z: new Float32Array(pts.length / 2),
    width, surface, flags: 0,
  });
  road(SURF.ASPHALT, 12, ROAD.PRIMARY, 0, 223, 256, 223, 512, 223);
  road(SURF.SETT, 6, ROAD.RESIDENTIAL, 273, 223, 273, 500);
  road(SURF.CALCADA, 5, ROAD.PEDESTRIAN, 274, 280, 505, 280);
  road(SURF.SETT, 5, ROAD.RESIDENTIAL, 400, 231, 400, 453);
  road(SURF.SETT, 3.2, ROAD.TRAM, 280, 238, 349, 238, 389, 258, 401, 283, 401, 448);
  const area = (cls, ring) => tile.areas.push({ id: ++id, cls, rings: [ring], z: 0 });
  area(AREA.PLAZA, rect(279, 257, 65, 45));
  area(AREA.PIER, rect(442, 122, 18, 83));
  area(AREA.MARINA, rect(393, 106, 49, 56));
  const building = (x, y, w, d, height, archetype = ARCH.HISTORIC_TOWNHOUSE) => tile.buildings.push({
    id: ++id, ring: rect(x, y, w, d), holes: [], height, archetype, groundZ: 0, baseZ: 0, flags: 0,
  });
  building(333, 319, 34, 31, 24, ARCH.CHURCH);
  building(440, 363, 15, 19, 10, ARCH.CHAPEL);
  for (const [x, y, w, d, h] of [
    [288, 312, 28, 24, 11], [283, 238, 38, 13, 14], [337, 252, 37, 17, 15],
    [352, 289, 22, 16, 13], [378, 290, 16, 20, 12], [378, 321, 16, 30, 10],
    [408, 297, 18, 25, 16], [432, 297, 18, 23, 12], [408, 331, 42, 17, 14],
    [282, 350, 40, 20, 13], [284, 380, 46, 22, 11], [351, 372, 33, 22, 12],
  ]) building(x, y, w, d, h);
  tile.points.push(
    { id: ++id, kind: PT.POI_FOOD, x: 362, y: 295, z: 0 },
    { id: ++id, kind: PT.TRAM_STOP, x: 400, y: 280, z: 0 },
  );
  return tile;
}
