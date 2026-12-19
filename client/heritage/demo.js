import { ARCH, BF, LC, MAT, PT, ROAD, ROOF, STYLE, SURF } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';

const ring = (x, y, w, d) => Float32Array.of(x, y, x + w, y, x + w, y + d, x, y + d);

export function demoTile() {
  const tile = emptyTile(0, 0, 128, -266);
  tile.mock = true;
  tile.landcover.cls.fill(LC.GRASS);
  const building = (id, archetype, shape, height, roofShape, roofHeight, name = '') => ({
    id, archetype, ring: shape, holes: [], height, minHeight: 0, roofShape, roofHeight, roofDirection: -1,
    groundZ: 0, baseZ: 0, style: STYLE.ALENTEJO_WHITE, material: MAT.PLASTER, facadeColor: -1,
    roofColor: -1, levels: 1, flags: BF.HISTORIC, seed: id, landmark: '', name,
  });
  tile.buildings = [
    building(1, ARCH.CHURCH, ring(208, 253, 16, 29), 9, ROOF.GABLED, 2.2, 'Igreja fortificada'),
    building(2, ARCH.CHAPEL, ring(236, 254, 6, 11), 4.5, ROOF.GABLED, 1.1),
    building(3, ARCH.MONASTERY, ring(171, 260, 21, 21), 9.5, ROOF.HIPPED, 1.8),
    building(4, ARCH.FORTIFICATION, ring(252, 268, 14, 14), 6.7, ROOF.FLAT, 0),
  ];
  const line = (id, cls, pts, width) => ({
    id, cls, pts: Float32Array.from(pts), z: new Float32Array(pts.length / 2),
    width, flags: 0, layer: 0, surface: SURF.SETT, lanes: 0, name: '',
  });
  tile.roads = [
    line(5, ROAD.CITY_WALL, [175, 244, 194, 238, 246, 238, 267, 248], 2.5),
    line(6, ROAD.PEDESTRIAN, [218, 210, 218, 238, 218, 246, 198, 246, 170, 246], 4),
  ];
  tile.points = [
    { id: 7, kind: PT.WINDMILL, x: 247, y: 256, z: 0, dir: 155, attr: 0, name: '' },
    { id: 8, x: 226, y: 249, z: 0, tags: { historic: 'pillory' } },
  ];
  return tile;
}
