import { ARCH, LC, PLACE, PT, ROAD, STYLE, SURF, TREE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';

export const SCENES = Object.freeze({
  santos: { zone: 0, lon: -9.1288, lat: 38.7115, date: '2026-06-12', hour: 21.5, style: STYLE.LISBOA_ALFAMA_MOURARIA },
  christmas: { zone: 0, lon: -9.13665, lat: 38.70775, date: '2026-12-12', hour: 19, route: 'Rua Augusta', tree: true },
  porto: { zone: 0, lon: -8.61082, lat: 41.14940, date: '2026-12-12', hour: 19, route: 'Avenida dos Aliados', tree: true },
  carnival: { zone: 0, lon: -8.6250, lat: 40.8630, date: '2026-02-17', hour: 20, route: 'Avenida Doutor Francisco Sá Carneiro' },
  bloom: { zone: 0, lon: -9.1554, lat: 38.7215, date: '2026-05-28', hour: 16 },
  village: { zone: 0, lon: -7.8257, lat: 40.2296, date: '2026-12-12', hour: 20, style: STYLE.BEIRA_SCHIST },
  fireworks: { zone: 1, lon: -16.905, lat: 32.659, date: '2027-01-01', hour: 0 },
});

export function makeFixture(id) {
  const site = SCENES[id];
  const [e, n] = project(site.zone, site.lon, site.lat), [tx, ty] = tileOf(0, e, n);
  const tile = emptyTile(site.zone, 0, tx, ty);
  const h = id === 'fireworks' ? 155 : 12;
  tile.terrain.heights.fill(h);
  tile.landcover.cls.fill(LC.PLAZA);
  const x = Math.min(420, Math.max(100, e - tile.originX));
  const y = Math.min(420, Math.max(100, n - tile.originY));
  const box = (id, x0, y0, x1, y1, height = 10) => tile.buildings.push({
    id, ring: Float32Array.of(x0, y0, x1, y0, x1, y1, x0, y1), holes: [], height,
    roofHeight: 1.05, baseZ: h, groundZ: h, minHeight: 0, levels: 3,
    archetype: ARCH.HISTORIC_TOWNHOUSE, style: site.style ?? STYLE.LISBOA_BAIXA_CHIADO,
    facadeColor: -1, roofColor: -1, seed: id * 117_011, flags: 0,
  });
  if (id !== 'fireworks') {
    const axis = x + (site.tree ? (x > 310 ? -22 : 22) : 0);
    for (let k = -4; k <= 4; k++) {
      const yr = y + k * 11;
      if (k !== 0 || id !== 'santos') box(100 + k, axis - 18, yr, axis - 4.25, yr + 11, 9.5 + (k & 1));
      box(200 + k, axis + 4.25, yr, axis + 16, yr + 11, 10.1 + (k & 1));
    }
    tile.roads.push({ id: 304, name: site.route ?? 'Rua do Bairro', width: 5.2, cls: ROAD.LIVING_STREET,
      surface: SURF.CALCADA, flags: 0, pts: Float32Array.of(axis, y - 55, axis, y + 62), z: Float32Array.of(h, h) });
    if (id === 'santos') tile.roads.push({ id: 305, name: 'Largo do Bairro', width: 5, cls: ROAD.PEDESTRIAN,
      surface: SURF.CALCADA, flags: 0, pts: Float32Array.of(x - 40, y - 55, x - 40, y + 52), z: Float32Array.of(h, h) });
  }
  if (id === 'santos' || id === 'bloom') {
    for (let i = 0; i < (id === 'santos' ? 2 : 6); i++) {
      tile.points.push({ kind: PT.TREE, attr: TREE.JACARANDA, id: 400 + i,
        x: x + (i % 2 - .5) * 5.6, y: y + (i - 2) * 8, z: h, dir: -1 });
    }
  }
  if (id === 'village') tile.points.push({ kind: PT.PLACE_LABEL, attr: PLACE.VILLAGE, id: 501, x, y, z: h, name: 'Village' });
  return { tile, e: tile.originX + x, n: tile.originY + y, h };
}
