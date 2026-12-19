import { ARCH, AREA, BF, LC, MAT, PT, RF, ROAD, ROOF, STYLE, SURF } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { emptyTile } from '../../shared/tilecodec.js';

const flat = (...values) => new Float32Array(values);
export const rectangle = (x, y, w, h) => flat(x, y, x + w, y, x + w, y + h, x, y + h);

export function makeDemoTile(district) {
  const alley = district === 'alfama';
  const origin = alley ? project(0, -9.131, 38.7117) : project(0, -9.139, 38.7105);
  const tile = emptyTile(0, 0, ...tileOf(0, ...origin));
  const [x0, y0] = [Math.round(origin[0] - tile.originX), Math.round(origin[1] - tile.originY)];
  const x = Math.max(100, Math.min(412, x0)), y = Math.max(105, Math.min(435, y0));
  const half = alley ? 3.8 : 7.6;
  const style = alley ? STYLE.LISBOA_ALFAMA_MOURARIA : STYLE.LISBOA_BAIXA_CHIADO;
  const ground = alley ? 29 : 9;
  const street = alley ? 'Rua de São Miguel' : 'Rua dos Sapateiros';
  tile.terrain.heights.fill(ground);
  tile.landcover.cls.fill(LC.BUILTUP);
  tile.decor = { city: 'Lisboa', parishes: [{ name: 'Santa Maria Maior', rings: [rectangle(0, 0, 512, 512)] }] };
  let id = 100;
  const line = (name, width, cls, pts, flags = 0) => {
    tile.roads.push({ id: ++id, name, width, cls, pts: flat(...pts), surface: SURF.SETT, lanes: 1, layer: 0,
      flags, z: flat(...Array(pts.length / 2).fill(ground)) });
  };
  line(street, alley ? 3.6 : 8.5, ROAD.PEDESTRIAN, [x, y - 32, x, y - 12, x, y + 9, x, y + 34], RF.SIDEWALK_RIGHT);
  line(alley ? 'Beco do Carneiro' : 'Rua de Santa Justa', 5.3, ROAD.RESIDENTIAL, [x - 57, y - 32, x, y - 32, x + 57, y - 32]);
  line(alley ? 'Largo de São Miguel' : 'Rua da Assunção', 4.7, ROAD.RESIDENTIAL, [x - 57, y + 34, x, y + 34, x + 57, y + 34]);
  tile.areas.push({ id: ++id, cls: AREA.PLAZA, rings: [rectangle(x + half + 2, y + 32, 29, 24)], z: ground,
    name: alley ? 'Miradouro de São Miguel' : 'Largo da Baixa' });
  const labelPoints = [
    ['Café da Travessa', { amenity: 'cafe', outdoor_seating: 'yes' }, -1, -25, PT.POI_FOOD],
    ['Pastelaria do Largo', { shop: 'pastry', outdoor_seating: 'yes' }, 1, -14, PT.POI_SHOP],
    ['Florista dos Arcos', { shop: 'florist' }, -1, -13, PT.POI_SHOP],
    ['Farmácia do Bairro', { amenity: 'pharmacy' }, 1, 0, PT.PHARMACY],
    ['Tasca do Mirante', { amenity: 'restaurant', outdoor_seating: 'yes' }, -1, 0, PT.POI_FOOD],
    ['Correios da Praça', { amenity: 'post_office' }, 1, 12, PT.POI_OTHER],
    ['Mercearia do Poial', { shop: 'convenience' }, -1, 13, PT.POI_SHOP],
    ['Talho da Rua Nova', { shop: 'butcher' }, 1, 23, PT.POI_SHOP],
    ['Tabacaria do Rossio', { shop: 'tobacco' }, -1, 25, PT.POI_SHOP],
    ['', { amenity: 'atm' }, 1, -5, PT.ATM],
  ];
  for (const [name, tags, side, offset, kind] of labelPoints) {
    tile.points.push({ id: ++id, kind, name, x: x + side * (half + 1.5), y: y + offset, z: ground, attr: 0, dir: -1, tags });
  }
  tile.points.push({ id: ++id, kind: PT.POI_FOOD, name: 'Quiosque do Largo', x: x + half + 14, y: y + 45, z: ground,
    attr: 0, dir: 180, tags: { amenity: 'cafe', outdoor_seating: 'yes' } });
  tile.points.push({ id: ++id, kind: PT.KIOSK, name: 'Jornais do Largo', x: x + half + 25, y: y + 40, z: ground, attr: 0, dir: 180 });
  tile.points.push({ id: ++id, kind: PT.VIEWPOINT, name: 'Miradouro do Largo', x: x + half + 12, y: y + 52, z: ground, attr: 0, dir: 0 });
  const plaster = [0xeed6aa, 0xe7d2ab, 0xdfbdae, 0xe6dbbc, 0xd1d4b8];
  for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
    const b = side === 1 && i === 1 ? 212 : ++id, width = 8.5 + (i % 3) * .8;
    tile.buildings.push({
      id: b, seed: hash32(b), ring: rectangle(side === 1 ? x + half : x - half - width,
        y - 28.5 + i * 11.6, width, 11.43), holes: [], height: (alley ? 13.5 : 17.3) + (i % 3) * .45,
      baseZ: ground, groundZ: ground, minHeight: 0, levels: 4, roofHeight: alley ? 1.22 : 1.44,
      roofShape: ROOF.HIPPED, roofDirection: -1, style, archetype: alley ? ARCH.HISTORIC_TOWNHOUSE : ARCH.POMBALINE_BLOCK,
      material: alley && i % 3 === 1 ? MAT.AZULEJO : MAT.PLASTER, facadeColor: plaster[(i + Number(side === 1)) % plaster.length],
      roofColor: -1, flags: BF.HAS_SHOPS | BF.HISTORIC, landmark: '', name: '',
    });
  }
  return { tile, x, y, ground, street };
}
