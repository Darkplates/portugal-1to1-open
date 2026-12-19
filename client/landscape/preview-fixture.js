import { ARCH, AREA, LC, MAT, ROAD, ROOF, STYLE, SURF } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { contains } from './fields.js';

export const PRESETS = Object.freeze({
  DOURO: { label: 'Douro · schist terraces', lon: -7.548, lat: 41.195 },
  MINHO: { label: 'Minho · granite fields', lon: -8.263, lat: 41.875 },
  TRAS_OS_MONTES: { label: 'Trás-os-Montes · almond and chestnut', lon: -6.86, lat: 41.54 },
  BEIRAS: { label: 'Beiras · Serra da Estrela', lon: -7.59, lat: 40.35 },
  RIBATEJO: { label: 'Ribatejo and Oeste · orchards and rice', lon: -8.76, lat: 39.05 },
  ALENTEJO: { label: 'Alentejo · montado and olive groves', lon: -7.53, lat: 38.31 },
  ALGARVE: { label: 'Algarve · barrocal and salt pans', lon: -7.91, lat: 37.03 },
  COAST: { label: 'Centro litoral · pines and eucalyptus', lon: -9.04, lat: 39.77 },
  MADEIRA: { label: 'Madeira · poios and Laurisilva', lon: -17.11, lat: 32.70 },
  AZORES: { label: 'Azores · pastures and cryptomeria', lon: -28.49, lat: 38.50 },
});

export function rectangle(x, y, w, d, degrees = 0) {
  const c = Math.cos(degrees * Math.PI / 180), s = Math.sin(degrees * Math.PI / 180);
  return new Float32Array([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]
    .flatMap(([u, v]) => [x + c * u - s * v, y + s * u + c * v]));
}

function ellipse(x, y, w, d) {
  return new Float32Array(Array.from({ length: 28 }, (_, i) => {
    const phase = i / 28 * Math.PI * 2;
    return [x + w * Math.cos(phase) / 2, y + d * Math.sin(phase) / 2];
  }).flat());
}

const sin = Math.sin;
const exp = Math.exp;
const mound = (x, y, a, b, radius) => exp(-((x - a) ** 2 + (y - b) ** 2) / radius ** 2);

export function makePreviewTile(name = 'DOURO', offsetX = 0, offsetY = 0) {
  const { lon, lat } = PRESETS[name] ?? PRESETS.DOURO;
  const zone = zoneForLonLat(lon, lat);
  const [x, y] = tileOf(0, ...project(zone, lon, lat));
  const tile = emptyTile(zone, 0, x + offsetX, y + offsetY);
  const base = [
    [300, 228, 575, 1220, 7, 126, 16, 5, 194, 82],
    [LC.SCRUB, LC.GRASS, LC.SCRUB, LC.SCRUB, LC.GRASS, LC.CORK_OAK,
      LC.SCRUB, LC.SAND, LC.FOREST_BROADLEAF, LC.GRASS],
  ];
  const preset = Math.max(0, Object.keys(PRESETS).indexOf(name));
  const h0 = base[0][preset];
  const height = (x, y) => {
    const wave = 6 * sin((x + offsetX * 512) * 0.017) * sin((y + offsetY * 512) * 0.008);
    if (name === 'DOURO') return h0 + 0.43 * (y - 230) + wave * 2 + 28 * mound(x, y, 390, 390, 150);
    if (name === 'MINHO' && x < 220 && y < 225) {
      const edge = Math.max(0, Math.min(1, (220 - x) / 28, (225 - y) / 28));
      return h0 + wave * (1 - 0.90 * edge);
    }
    if (name === 'MADEIRA') return h0 + 0.49 * (y - 235) + wave * 1.5 + 65 * mound(x, y, 65, 430, 175);
    if (name === 'BEIRAS') return h0 + 0.0039 * (x - 250 + (y - 210) * 0.25) ** 2 + wave + 4 * sin(y * 0.042);
    if (name === 'RIBATEJO') return h0 + 2.4 * mound(x, y, 450, 480, 170) + wave * 0.07;
    if (name === 'ALGARVE') return h0 + 45 * mound(x, y, 430, 324, 127) * Math.max(0, Math.min(1, (y - 186) / 39)) + wave * 0.23;
    if (name === 'COAST') return h0 + 7 * sin(y * 0.058) * mound(x, y, 250, 150, 280) +
      24 * Math.max(0, Math.min(1, (y - 95) / 55)) * mound(x, y, 440, 150, 123) + wave * 0.46;
    if (name === 'AZORES') {
      const r = Math.hypot((x - 369) * 0.96, (y - 320) * 1.09);
      return h0 - 20 * exp(-((r / 77) ** 4)) + 52 * exp(-(((r - 102) / 43) ** 2)) + wave * 0.44;
    }
    return h0 + wave + 24 * mound(x, y, 381, 413, 160) - 13 * mound(x, y, 121, 93, 92);
  };
  const areas = [];
  function add(cls, lc, x, y, w, d, bearing = 0, name = '', holes = [], shape = rectangle) {
    const id = (hash32(zone, tile.x, tile.y) % 50000) * 100 + areas.length + 1;
    const rings = [shape(x, y, w, d, bearing), ...holes];
    areas.push({ id, cls, lc, rings, z: height(x, y), name });
  }
  function line(cls, coords, width, name) {
    const pts = new Float32Array(coords);
    const z = Float32Array.from(pts.filter((_, i) => i % 2 === 0), (x, i) => height(x, pts[i * 2 + 1]));
    tile.roads.push({ id: 40000 + tile.roads.length, cls, pts, z, width, surface: SURF.DIRT, flags: 0, layer: 0, name });
  }
  function house(x, y, name, style) {
    const id = 100000 + tile.buildings.length;
    tile.buildings.push({
      id, ring: rectangle(x, y, 18, 9.5, 21), holes: [], height: 7.1, minHeight: 0, roofHeight: 1.8,
      roofShape: ROOF.GABLED, roofDirection: -1, levels: 2, baseZ: height(x, y) - 2, groundZ: height(x, y),
      archetype: ARCH.RURAL_HOUSE, style, material: MAT.PLASTER, facadeColor: -1, roofColor: 0xa35743,
      seed: hash32(id), flags: 0, landmark: '', name,
    });
  }
  switch (name) {
    case 'DOURO':
      add(AREA.VINEYARD, LC.VINEYARD, 220, 290, 344, 229, -16, 'Vinha', [rectangle(201, 269, 32, 30)]);
      add(AREA.VINEYARD, LC.VINEYARD, 430, 393, 98, 129, 10);
      add(AREA.ORCHARD, LC.ORCHARD, 377, 140, 113, 109, 20, 'Amendoal');
      house(206, 259, 'Quinta da Encosta', STYLE.TRAS_OS_MONTES);
      break;
    case 'MINHO':
      add(AREA.FARMLAND, LC.FARMLAND, 125, 165, 133, 87, 12, 'Milho dos Espigueiros · vinha de enforcado');
      add(AREA.FARMLAND, LC.FARMLAND, 300, 120, 166, 89, -12, 'Milho · ramada');
      add(AREA.VINEYARD, LC.VINEYARD, 300, 253, 207, 80, 16);
      add(AREA.FOREST, LC.FOREST_MIXED, 178, 367, 206, 109, 19, 'Pinhal');
      add(AREA.FOREST, LC.EUCALYPTUS, 395, 400, 137, 113, -9);
      for (const x of [95, 116, 138, 161]) house(x, 109, '', STYLE.MINHO_GRANITE);
      break;
    case 'TRAS_OS_MONTES':
      add(AREA.ORCHARD, LC.ORCHARD, 172, 201, 170, 140, -16, 'Amendoal');
      add(AREA.ORCHARD, LC.ORCHARD, 355, 313, 184, 145, 16, 'Souto de castanheiros');
      add(AREA.GRASS, LC.GRASS, 365, 129, 140, 116, 10);
      break;
    case 'BEIRAS':
      add(AREA.FOREST, LC.FOREST_CONIFER, 113, 308, 143, 232, 15, 'Pinhal');
      add(AREA.FOREST, LC.EUCALYPTUS, 426, 194, 108, 182, -8);
      add(AREA.FOREST, LC.FOREST_MIXED, 422, 400, 111, 121, 11, 'Mata ardida');
      add(AREA.ROCK, LC.ROCK, 337, 382, 72, 196, -20);
      add(AREA.GRASS, LC.GRASS, 240, 230, 73, 198, 15);
      break;
    case 'RIBATEJO':
      add(AREA.FARMLAND, LC.FARMLAND, 158, 195, 207, 132, 12, 'Arroz');
      add(AREA.FARMLAND, LC.FARMLAND, 353, 154, 134, 100, -11, 'Estufas');
      add(AREA.ORCHARD, LC.ORCHARD, 308, 285, 157, 118, 18, 'Pera Rocha');
      add(AREA.VINEYARD, LC.VINEYARD, 187, 395, 199, 98, -12);
      break;
    case 'ALENTEJO':
      add(AREA.FARMLAND, LC.FARMLAND, 289, 137, 224, 120, -12, 'Trigo');
      add(AREA.ORCHARD, LC.OLIVE_GROVE, 160, 338, 172, 142, 14, 'Olival tradicional');
      add(AREA.ORCHARD, LC.OLIVE_GROVE, 371, 330, 198, 142, -13, 'Olival em sebe');
      house(123, 194, 'Monte do Freixo', STYLE.ALENTEJO_WHITE);
      break;
    case 'ALGARVE':
      add(AREA.WETLAND, LC.WETLAND, 125, 118, 216, 112, 6);
      add(AREA.SALT_PAN, LC.SALT_PAN, 178, 132, 85, 68, 6);
      add(AREA.SALT_PAN, LC.SALT_PAN, 88, 123, 81, 68, 6);
      add(AREA.ROCK, LC.ROCK, 420, 230, 167, 127, 6);
      add(AREA.ORCHARD, LC.ORCHARD, 224, 268, 125, 97, 9, 'Alfarrobal');
      add(AREA.ORCHARD, LC.ORCHARD, 414, 338, 135, 118, -14, 'Amendoal');
      add(AREA.ORCHARD, LC.ORCHARD, 230, 403, 144, 99, 14, 'Figueiras');
      add(AREA.ORCHARD, LC.ORCHARD, 82, 317, 106, 125, -10, 'Laranjal');
      add(AREA.SAND, LC.SAND, 257, 39, 512, 57, 0);
      break;
    case 'COAST':
      add(AREA.ROCK, LC.ROCK, 418, 130, 176, 108, 0);
      add(AREA.FOREST, LC.FOREST_CONIFER, 263, 344, 454, 211, 0, 'Pinhal de Leiria');
      add(AREA.FOREST, LC.EUCALYPTUS, 406, 372, 156, 142, 7, 'Eucaliptal');
      add(AREA.BEACH, LC.SAND, 162, 85, 325, 142, 0);
      line(ROAD.FOOTWAY, [66, 75, 120, 84, 162, 98, 197, 117, 256, 124], 1.8, '');
      break;
    case 'MADEIRA':
      add(AREA.ORCHARD, LC.ORCHARD, 267, 213, 230, 168, 13, 'Bananal');
      add(AREA.ORCHARD, LC.ORCHARD, 101, 173, 101, 112, -15, 'Bananeiras');
      add(AREA.VINEYARD, LC.VINEYARD, 407, 309, 122, 94, 8);
      add(AREA.ROCK, LC.ROCK, 415, 412, 153, 117, 12);
      line(ROAD.CANAL, [52, 273, 108, 285, 173, 297, 245, 287, 315, 282, 388, 263, 463, 256], 0.9, 'Levada');
      break;
    case 'AZORES':
      add(AREA.VINEYARD, LC.VINEYARD, 137, 187, 143, 109, 15, 'Currais');
      add(AREA.GRASS, LC.GRASS, 163, 327, 169, 148, -13, 'Pasto');
      add(AREA.GRASS, LC.GRASS, 339, 158, 119, 111, 17, 'Pasto');
      add(AREA.FOREST, LC.FOREST_CONIFER, 410, 418, 150, 128, -15, 'Criptoméria');
      add(AREA.WATER, LC.WATER, 369, 320, 141, 127, 0, 'Lagoa', [], ellipse);
      areas.at(-1).z = h0 - 8;
      break;
  }
  for (let j = 0; j < tile.terrain.n; j++) for (let i = 0; i < tile.terrain.n; i++) {
    tile.terrain.heights[j * tile.terrain.n + i] = height(i * 4, j * 4);
  }
  for (let j = 0; j < tile.landcover.n; j++) for (let i = 0; i < tile.landcover.n; i++) {
    const x = i * 4 + 2, y = j * 4 + 2;
    let lc = base[1][preset];
    if ((name === 'COAST' || name === 'ALGARVE') && y < 49 + 8 * sin(x * 0.012)) lc = LC.SEA;
    else for (const area of areas) if (contains(area.rings, x, y)) lc = area.lc;
    tile.landcover.cls[j * tile.landcover.n + i] = lc;
  }
  if (name === 'COAST' || name === 'ALGARVE') {
    for (let j = 0; j < tile.terrain.n; j++) for (let i = 0; i < tile.terrain.n; i++) {
      const u = Math.max(0, Math.min(1, (j * 4 - 47 - 8 * sin(i * 4 * 0.012)) / 22));
      const index = j * tile.terrain.n + i;
      tile.terrain.heights[index] = tile.terrain.heights[index] * u - 2.5 * (1 - u);
    }
  }
  tile.areas = areas;
  return tile;
}
