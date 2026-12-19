import { makeMaterials } from '../materials.js';
import { mulberry32 } from '../../../shared/hash.js';
import { applyEvoraAshlar } from './evora-ashlar.js';
import { applyFortMasonry } from './fort-masonry.js';

const REGIONAL = {
  redStone: { base: 'sandstone', color: 0xab5640, texture: 'masonry' },
  brick: { base: 'sandstone', color: 0xa65745, texture: 'brick' },
  schist: { base: 'granite', color: 0x7d7462, texture: 'schist' },
  bridgePaving: { base: 'granite', color: 0xbfb8a6, texture: 'masonry' },
  ochre: { base: 'yellow', color: 0xbf7a3d },
  strata: { base: 'sandstone', color: 0xd5a571, texture: 'strata' },
  coastalStone: { base: 'sandstone', color: 0xdbaa76, texture: 'calcarenite' },
  coastalScrub: { base: 'granite', color: 0x647344 },
  evoraAshlar: { base: 'granite', color: 0xafada7 },
  sand: { base: 'sandstone', color: 0xd6b384, texture: 'sand' },
  water: { base: 'glass', color: 0x557c7e },
  timber: { base: 'tile', color: 0x675147 },
  paleTimber: { base: 'tile', color: 0x917a67 },
  blue: { base: 'white', color: 0x356687 },
  rust: { base: 'iron', color: 0x63362a },
  townOchre: { base: 'lioz', color: 0xe7d2a4 },
  gardenLeaf: { base: 'white', color: 0x5d7141 },
  damArch: { base: 'white', color: 0xc3c4c0, vertexColors: true, illumination: .018 },
  damConcrete: { base: 'white', color: 0xbabbb7, illumination: .018 },
  crestAsphalt: { base: 'dark', color: 0x4d4e4e, illumination: 0 },
  spillwaySteel: { base: 'iron', color: 0x535e60, illumination: 0 },
};

function calcareniteTone(x, y, grain) {
  const joint = 0.63 + 0.37 * Math.cos(x * Math.PI / 16 + 0.34 * Math.sin(y * Math.PI / 64));
  const offset = 1.2 * Math.sin(x * Math.PI / 32) + 1.6 * Math.tanh(3 * Math.cos(x * Math.PI / 64));
  const layer = (y + offset + 128) % 128;
  const seam = Math.max(0, 1 - Math.abs(layer % 16 - 4.5) / 1.6);
  const thin = Math.max(0, 1 - Math.abs(layer % 8 - 1.0) / 0.9);
  return 219 - 32 * seam * joint - 14 * thin +
    13 * Math.sin(layer * Math.PI / 16) - 25 * joint ** 16 + grain * 0.65;
}

function texture(THREE, kind) {
  const size = 128;
  const canvas = typeof document === 'undefined' ?
    (typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(size, size) : null) :
    document.createElement('canvas');
  if (!canvas) return null;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const pixels = ctx.createImageData(size, size);
  const random = mulberry32(20261204);
  const courseHeight = kind === 'brick' ? 8 : kind === 'schist' ? 6 : 16;
  const blockWidth = kind === 'brick' ? 24 : kind === 'schist' ? 37 : 43;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const vertical = y + (kind === 'schist' ? 1.15 * Math.cos(x * 0.21) : 0);
      const row = Math.floor(vertical / courseHeight);
      const shift = row * 9;
      const mortar = vertical - row * courseHeight < 0.95 || (x + shift) % blockWidth < 1;
      const grain = (random() - 0.5) * 28;
      const bed = Math.sin(y * Math.PI / 14 + Math.cos(x * Math.PI / 64) * 0.72) +
        0.45 * Math.sin(y * Math.PI / 3.2 + x * 0.1);
      const tone = kind === 'calcarenite' ? calcareniteTone(x, y, grain) : kind === 'strata' ? 209 + 21 * bed + grain :
        kind === 'sand' ? 220 + grain * 1.4 :
          mortar ? 162 + grain : 213 + 18 * Math.sin(row * 2.7 + Math.floor((x + shift) / blockWidth) * 3.1) + grain;
      const index = (y * size + x) * 4;
      pixels.data[index] = tone;
      pixels.data[index + 1] = tone * 0.98;
      pixels.data[index + 2] = tone * (kind === 'strata' || kind === 'calcarenite' ? 0.91 : 0.96);
      pixels.data[index + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.name = 'landmarks-sul.' + kind;
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

const siteTints = {
  'teatro-bernardim-ribeiro': { white: 0xe9ddd2, lioz: 0xc3ac98 },
  'camara-municipal-de-silves': { white: 0xe9d5cb, lioz: 0xcbbba1, dark: 0x303b32 },
  'igreja-matriz-de-albufeira': { white: 0xf0ebdf, lioz: 0xc4b49e },
  'matriz-de-reguengos-de-monsaraz': { white: 0xece1cf, lioz: 0xbfb198 },
  'palacio-fialho': { white: 0xe6d2b3, lioz: 0xd4c0a3, schist: 0x5d6065 },
  'santuario-do-senhor-jesus-da-piedade': { white: 0xf0e6ce, ochre: 0xbf8d4c },
  'palacio-de-dom-manuel': { white: 0xe7d9c2, lioz: 0xc7b293 },
  'estacao-ferroviaria-de-evora': { white: 0xe9e3d6, blue: 0xd3dbdf },
  'cine-teatro-curvo-semedo': { white: 0xf1ead9, ochre: 0xc98e3e },
  'praca-de-touros-de-beja': { white: 0xeee7d7, ochre: 0xc29a46, dark: 0x552d27 },
  'santa-maria-da-devesa': { lioz: 0xaaa49c, dark: 0x382523 },
  'museu-da-tapecaria-de-portalegre': { granite: 0x98938b },
  'se-catedral-de-beja': { white: 0xf0ebdf, lioz: 0xc9b99d, dark: 0x412d27 },
  'matriz-de-santa-barbara-de-nexe': { lioz: 0xc9b398 },
  'sao-sebastiao-de-lagos': { white: 0xeee9db, lioz: 0xc6b69e },
  'matriz-de-olhao': { lioz: 0xbfb5a4, dark: 0x29302a },
  'convento-das-bernardas': { white: 0xe7dec8, lioz: 0xb9a68c },
  'camara-municipal-de-evora': { white: 0xf0e9da, lioz: 0xbfb5a6 },
  'se-de-faro': { lioz: 0xcbb99d },
  'igreja-da-misericordia-evora': { lioz: 0xb8aba0 },
  'se-de-portalegre': { white: 0xece7db, lioz: 0xc0ad95 },
  'convento-da-conceicao-beja': { lioz: 0xd1bc9e },
  'convento-da-graca-evora': { lioz: 0xb6ab98 },
  'sao-francisco-evora': { white: 0xece3d3, lioz: 0xc8b49a },
  'teatro-das-figuras': { white: 0xcbb184, granite: 0xb6a288, glass: 0x53656a },
  'casino-de-troia': { white: 0xddd0ac, glass: 0x586365, dark: 0x514536 },
  'casino-de-monte-gordo': { white: 0xe7ddc6, lioz: 0xc9ae84, glass: 0x477576 },
  'mercado-de-loule': { ochre: 0xa65540 },
  'teatro-garcia-de-resende': { white: 0xe8d9bc, lioz: 0xb2a89a },
  'teatro-pax-julia': { ochre: 0xc5ac87 },
};

export function regionalMaterials(ctx, palette, masonry, id) {
  const { THREE } = ctx;
  const uNight = ctx.uniforms?.uNight ?? { value: 0 };
  return Object.fromEntries(palette.map(name => {
    const region = REGIONAL[name];
    const sienaStone = id === 'teatro-das-figuras' && name === 'white';
    const stationTiles = id === 'estacao-ferroviaria-de-evora' && name === 'blue';
    const base = sienaStone ? 'lioz' : stationTiles ? 'azulejo' : region?.base ?? name;
    const material = makeMaterials(THREE, [base], uNight, { roof: region ? false : undefined })[base];
    if (sienaStone) material.name = 'landmark.white';
    if (region) {
      material.name = 'landmarks-sul.' + name;
      material.color.setHex(region.color);
      material.emissive.setHex(region.color).lerp(new THREE.Color(0xffcf9a), 0.31);
      if (region.vertexColors) material.vertexColors = true;
      if (region.illumination !== undefined) material.emissiveIntensity = region.illumination;
      if (region.texture && !masonry?.[name]) {
        material.map?.dispose();
        material.map = texture(THREE, region.texture);
      }
    }
    if (name === 'evoraAshlar') applyEvoraAshlar(THREE, material);
    if (masonry?.[name]) applyFortMasonry(THREE, material, masonry[name]);
    const tint = siteTints[id]?.[name];
    if (tint !== undefined) {
      material.color.setHex(tint);
      material.emissive.setHex(tint).lerp(new THREE.Color(0xffcf9a), .31);
    }
    if (name === 'strata') {
      material.side = THREE.DoubleSide;
      material.emissiveIntensity = 0.075;
    }
    if (name === 'coastalStone') {
      material.side = THREE.DoubleSide;
      material.vertexColors = true;
      material.roughness = 0.94;
      material.emissiveIntensity = 0.012;
    }
    if (name === 'coastalScrub' || name === 'gardenLeaf') material.emissiveIntensity = 0;
    ctx.services?.sky?.patchMaterial?.(material);
    return [name, material];
  }));
}
