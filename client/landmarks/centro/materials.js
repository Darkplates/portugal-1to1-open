import { makeMaterials, patchLandmarkFloodlight } from '../materials.js';
import { mipmappedLandmarkTexture, stoneMipmaps } from '../stone-texture.js';
import { centumAshlarMipmaps } from './centum-ashlar.js';
import { tomarPavingMipmaps } from './wave4-sites.js';
import { rossioMuralMipmaps } from './w265-mural.js';

const DEFAULT = ['lioz', 'marble', 'tile', 'dark'];
const TOMAR_SQUARE = 'praca-da-republica-tomar';
const PALETTES = {
  'biblioteca-universidade-aveiro': ['brick','whitewash','concrete','glass'],
  'coliseu-figueirense': ['paleOchrePlaster','whitewash','tile','dark'],
  'pousada-serra-da-estrela': ['paleOchrePlaster','granite','tile','dark'],
  'palacio-da-quinta-da-cardiga': ['whitewash','lioz','tile','dark'],
  'anfiteatro-romano-de-bobadela': ['granite','sandstone','schist','dark'],
  'praca-de-touros-da-nazare': ['whitewash','trackRed','tile','dark'],
  'santa-maria-dos-olivais-tomar': ['sandstone','lioz','tile','dark'],
  'santuario-da-encarnacao-leiria': ['whitewash','lioz','tile','dark'],
  'igreja-matriz-da-golega': ['whitewash','sandstone','tile','dark'],
  'torre-do-relogio-de-almeida': ['granite','lioz','slate','dark'],
  'teatro-aveirense': ['paleOchrePlaster','lioz','tile','dark'],
  'torre-de-anto': ['sandstone','lioz','tile','dark'],
  'se-de-santarem': ['whitewash','lioz','tile','dark'],
  'estacao-de-coimbra-a': ['paleOchrePlaster','lioz','slate','glass'],
  'casa-do-passal': ['whitewash','granite','slate','dark'],
  'mercado-santana-leiria': ['paleOchrePlaster','whitewash','tile','iron'],
  'castelo-de-longroiva': ['granite','sandstone','tile','dark'],
  'casa-museu-egas-moniz': ['whitewash','granite','tile','dark'],
  'torre-do-relogio-da-figueira-da-foz': ['lioz','whitewash','slate','dark'],
  'se-de-castelo-branco': ['whitewash','granite','tile','dark'],
  'hotel-astoria-coimbra': ['paleOchrePlaster','whitewash','slate','glass'],
  'igreja-matriz-de-cortegaca': ['azulejo','granite','tile','dark'],
  'torre-sineira-da-se-de-leiria': ['lioz','granite','slate','dark'],
  'estacao-ferroviaria-de-vilar-formoso': ['whitewash','azulejo','tile','dark'],
  'museu-nacional-ferroviario': ['whitewash','granite','red','glass'],
  'santuario-do-senhor-jesus-da-pedra': ['whitewash','lioz','tile','dark'],
  'santuario-do-senhor-jesus-dos-milagres': ['whitewash','lioz','tile','dark'],
  'mercado-municipal-de-santarem': ['whitewash','azulejo','tile','dark'],
  'castelo-de-rodao': ['schist','granite','schist','dark'],
  'sinagoga-bet-eliahu': ['whitewash','granite','red','iron'],
  'teatro-viriato': ['whitewash','granite','tile','glass'],
  'mosteiro-de-santa-maria-de-seica': ['lioz','marble','tile','dark'],
  'biblioteca-joanina': ['sandstone', 'marble', 'tile', 'dark'],
  'paco-das-escolas': ['whitewash', 'lioz', 'tile', 'dark'],
  'portugal-dos-pequenitos': ['whitewash', 'sandstone', 'tile', 'dark'],
  'ponte-pedro-e-ines': ['white', 'iron', 'paint', 'concrete'],
  'mosteiro-santa-clara-a-velha': ['sandstone', 'lioz', 'tile', 'dark'],
  conimbriga: ['sandstone', 'granite', 'azulejo', 'glass'],
  'castelo-de-montemor-o-velho': ['sandstone', 'lioz', 'tile', 'dark'],
  'se-de-aveiro': ['whitewash', 'lioz', 'tile', 'dark'],
  'aveiro-arte-nova': ['whitewash', 'lioz', 'paint', 'iron'],
  'palheiros-da-costa-nova': ['paint', 'whitewash', 'tile', 'iron'],
  'farol-da-barra': ['whitewash', 'white', 'red', 'glass'],
  'casino-da-figueira-da-foz': ['casinoPanel', 'red', 'iron', 'glass'],
  'castelo-e-muralhas-de-obidos': ['sandstone', 'lioz', 'tile', 'dark'],
  'forte-de-sao-miguel-arcanjo': ['sandstone', 'whitewash', 'red', 'glass'],
  'ascensor-da-nazare': ['whitewash', 'blue', 'tile', 'iron'],
  'castelo-de-leiria': ['sandstone', 'lioz', 'tile', 'dark'],
  'se-de-viseu': ['granite', 'lioz', 'tile', 'dark'],
  'se-da-guarda': ['granite', 'sandstone', 'tile', 'dark'],
  'aldeia-de-monsanto': ['granite', 'lioz', 'tile', 'dark'],
  'castelo-de-monsanto': ['granite', 'sandstone', 'tile', 'dark'],
  'castelo-de-belmonte': ['granite', 'sandstone', 'tile', 'dark'],
  'torre-da-serra-da-estrela': ['granite', 'whitewash', 'slate', 'iron'],
  'jardim-do-paco-episcopal': ['granite', 'lioz', 'hedge', 'glass'],
  'mosteiro-santa-clara-a-nova': ['whitewash', 'lioz', 'tile', 'dark'],
  'antiga-estacao-de-aveiro': ['whitewash', 'azulejo', 'tile', 'dark'],
  'museu-santa-joana': ['whitewash', 'lioz', 'tile', 'dark'],
  'capela-de-sao-goncalinho': ['whitewash', 'lioz', 'azulejo', 'dark'],
  'castelo-de-penela': ['sandstone', 'lioz', 'tile', 'dark'],
  'castelo-de-pombal': ['sandstone', 'lioz', 'tile', 'dark'],
  'castelo-de-linhares-da-beira': ['granite', 'sandstone', 'tile', 'dark'],
  'castelo-de-sortelha': ['granite', 'sandstone', 'tile', 'dark'],
};

const W237_PALETTES = {
  'castelo-de-almourol': {
    stone: 'granite', trim: 'sandstone', detail: 'dark', rock: 'mourosGranite', leaf: 'hedge', bark: 'timber',
  },
  'palace-hotel-do-bucaco': {
    stone: 'whitewash', trim: 'lioz', roof: 'tile', detail: 'iron', panel: 'azulejo', leaf: 'hedge', bark: 'timber',
  },
  'aldeia-do-piodao': {
    stone: 'schist', trim: 'whitewash', roof: 'slate', detail: 'blue', glazing: 'dark', tile: 'tile',
  },
};

const W265_PALETTES = {
  'pacos-do-concelho-viseu': {
    stone: 'whitewash', trim: 'granite', roof: 'tile', detail: 'iron', joinery: 'windowSash', glazing: 'glass',
  },
  'balcoes-da-praca-rodrigues-lobo': {
    stone: 'sandstone', trim: 'lioz', roof: 'tile', detail: 'iron', joinery: 'windowSash', glazing: 'glass',
    plaster: 'whitewash', ochre: 'paleOchrePlaster',
  },
  'painel-de-azulejos-do-rossio-viseu': { stone: 'granite', trim: 'sandstone' },
  'cais-dos-moliceiros-aveiro': {
    stone: 'canopy', trim: 'whitewash', detail: 'timber', timber: 'timber', paint: 'paint',
  },
  [TOMAR_SQUARE]: { stone: 'lioz', trim: 'lioz', roof: 'tile', detail: 'dark', joinery: 'lioz' },
};

const W288_PALETTES = {
  'torre-de-centum-cellas': { stone: 'centumAshlar', trim: 'granite' },
  'torre-de-dornes': { stone: 'schist', trim: 'lioz', plaster: 'whitewash', roof: 'tile', detail: 'dark' },
};

const WAVE4_PALETTES = {
  limestone: ['lioz', 'marble', 'tile', 'dark'],
  white: ['whitewash', 'lioz', 'tile', 'dark'],
  granite: ['granite', 'sandstone', 'tile', 'dark'],
  sandstone: ['sandstone', 'lioz', 'tile', 'dark'],
  'pink-granite': ['pinkGranite', 'granite', 'tile', 'dark'],
  brick: ['sandstone', 'lioz', 'brick', 'dark'],
  timber: ['granite', 'lioz', 'tile', 'timber'],
  market: ['canopy', 'whitewash', 'red', 'timber'],
  greenhouse: ['lioz', 'whitewash', 'iron', 'greenGlass'],
  stadium: ['concrete', 'white', 'pitchGreen', 'trackRed'],
  bridge: ['timber', 'gold', 'red', 'iron'],
  azulejo: ['lioz', 'azulejo', 'tile', 'dark'],
  chalet: ['granite', 'timber', 'slate', 'dark'],
  'green-castle': ['sandstone', 'lioz', 'glazedGreen', 'dark'],
  lighthouse: ['whitewash', 'lioz', 'red', 'glass'],
};

const CUSTOM = {
  summitOchre: { color: 0xe9ad42, flood: 0.1 },
  casinoPanel: { color: 0xe9e5d9, roughness: 0.39, flood: 0.24 },
  whitewash: { color: 0xf0ebdc, texture: 'plaster', flood: 0.26 },
  schist: { color: 0xa18469, texture: 'schist', flood: 0.20 },
  slate: { color: 0x645550, texture: 'schist', flood: 0.065, roof: true },
  blue: { color: 0x254979, flood: 0.13 },
  hedge: { color: 0x415c28, texture: 'plaster', flood: 0.025 },
  'almeida-earth': { color: 0xffffff, vertexColors: true, roughness: 0.97, flood: 0 },
  paint: { color: 0xffffff, vertexColors: true, flood: 0.033 },
  windowSash: { color: 0xe2dacc, roughness: 0.57, flood: 0.12 },
  paleOchrePlaster: { color: 0xe6cfab, texture: 'plaster', flood: 0.23 },
  pinkGranite: { color: 0xb69b87, texture: 'schist', flood: 0.23 },
  centumAshlar: { color: 0xc3b9a5, texture: 'centumAshlar', flood: 0.23 },
  brick: { color: 0x9e4936, texture: 'schist', flood: 0.13, roof: true },
  timber: { color: 0x513b2b, texture: 'wood', flood: 0.054 },
  canopy: { color: 0xd9b7a3, flood: 0.13 },
  greenGlass: { color: 0x698777, roughness: 0.27, flood: 0.16 },
  glazedGreen: { color: 0x28604e, texture: 'schist', roughness: 0.36, flood: 0.08, roof: true },
  pitchGreen: { color: 0x497342, texture: 'plaster', flood: 0.02 },
  trackRed: { color: 0x973b34, texture: 'plaster', flood: 0.05 },
};

function texture(THREE, kind, quality) {
  if (kind === 'centumAshlar') {
    return THREE.DataTexture || THREE.CanvasTexture
      ? mipmappedLandmarkTexture(THREE, 'landmarks-centro.centumAshlar', centumAshlarMipmaps()) : null;
  }
  const size = quality > 1 ? 128 : 64;
  if (kind === 'plaster') return mipmappedLandmarkTexture(THREE, 'landmarks-centro.plaster', stoneMipmaps(kind, size));
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas')
    : typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(size, size) : null;
  if (!canvas) return null;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  let seed = 0x15df20;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const data = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const index = (x + y * size) * 4;
    const band = (y + Math.sin(x / size * Math.PI * 4) * 2.1) / size * 15;
    const base = kind === 'schist'
      ? 177 + 48 * (1 - (band - Math.floor(band))) + 11 * Math.sin((x + y * 0.11) / size * Math.PI * 8)
      : 204 + 27 * Math.sin((x + Math.sin(y / size * 6) * 2.4) / size * Math.PI * 22);
    const gray = base + (random() - 0.5) * (kind === 'schist' ? 42 : 16);
    data.data.set([gray, gray * 0.987, gray * 0.97, 255], index);
  }
  ctx.putImageData(data, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.name = 'landmarks-centro.' + kind;
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = [1, 2, 4, 8][quality];
  return map;
}

function customMaterial(THREE, name, spec, night, quality) {
  const map = spec.texture ? texture(THREE, spec.texture, quality) : null;
  const material = new THREE.MeshStandardMaterial({
    name: 'landmarks-centro.' + name,
    color: name === 'centumAshlar' && map ? 0xffffff : spec.color,
    map,
    roughness: spec.roughness ?? 0.82,
    vertexColors: spec.vertexColors ?? false,
    emissive: new THREE.Color(spec.color).lerp(new THREE.Color(0xffc991), 0.3),
    emissiveIntensity: spec.flood,
  });
  patchLandmarkFloodlight(material, night, { roof: spec.roof });
  return material;
}

export function centroMaterials(id, ctx, quality, palette) {
  const { THREE } = ctx;
  const night = ctx.uniforms?.uNight ?? { value: 0 };
  const roles = ['stone', 'trim', 'roof', 'detail'];
  const names = WAVE4_PALETTES[palette] ?? PALETTES[id] ?? DEFAULT;
  const finishByRole = W288_PALETTES[id] ?? W265_PALETTES[id] ?? W237_PALETTES[id]
    ?? Object.fromEntries(roles.map((role, i) => [role, names[i]]));
  if (id === 'ermida-da-memoria-nazare') finishByRole.trim='azulejo';
  if (id === 'fortaleza-de-almeida') finishByRole.earth='almeida-earth';
  if (id === 'estadio-cidade-de-coimbra') finishByRole.stone='glass';
  if (id === 'torre-da-serra-da-estrela') finishByRole.roof='summitOchre';
  const finishes = [...new Set(Object.values(finishByRole))];
  const materials = makeMaterials(THREE, finishes.filter(name => !(name in CUSTOM)), night);
  for (const name of finishes) {
    if (name in CUSTOM) materials[name] = customMaterial(THREE, name, CUSTOM[name], night, quality);
    const material = materials[name];
    if (material.map) material.map.anisotropy = material.map.generateMipmaps === false
      ? [2, 4, 8, 8][quality] : [1, 2, 4, 8][quality];
    ctx.services?.sky?.patchMaterial?.(material);
  }
  const result = Object.fromEntries(Object.entries(finishByRole).map(([role, name]) => [role, materials[name]]));
  if (id === 'hospital-termal-caldas') result.stone.color.setHex(0xf0cd88);
  if (id === 'aldeia-do-piodao') result.stone.color.setHex(0x756759);
  if (id === 'painel-de-azulejos-do-rossio-viseu') {
    const map = THREE.DataTexture || THREE.CanvasTexture
      ? mipmappedLandmarkTexture(THREE, 'landmarks-centro.rossio-mural', rossioMuralMipmaps()) : null;
    if (map) map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
    const mural = new THREE.MeshStandardMaterial({ name: 'landmarks-centro.rossio-mural',
      color: map ? 0xffffff : 0xb4a68b, map, roughness: .68 });
    patchLandmarkFloodlight(mural, night);
    ctx.services?.sky?.patchMaterial?.(mural);
    result.mural = mural;
  }
  if (id === TOMAR_SQUARE) {
    result.detail.vertexColors = true;
    const streamedPaving = Number.isFinite(ctx.e) && Number.isFinite(ctx.n);
    const map = THREE.DataTexture || THREE.CanvasTexture
      ? mipmappedLandmarkTexture(THREE, 'landmark.tomar-paving', tomarPavingMipmaps()) : null;
    const paving = new THREE.MeshStandardMaterial({
      name: 'landmark.tomar-paving', color: map ? 0xffffff : 0x241e1a, map,
      roughness: 0.98, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      emissiveIntensity: streamedPaving ? 0 : 0.035,
    });
    paving.userData = { streetSurface: true, streamedPaving };
    patchLandmarkFloodlight(paving, night);
    ctx.services?.sky?.patchMaterial?.(paving);
    result.paving = paving;
  }
  return result;
}
