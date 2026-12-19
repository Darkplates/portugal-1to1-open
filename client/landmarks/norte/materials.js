import { makeMaterials } from '../materials.js';
import { applyCoursedStone, coursedStoneFor } from './coursed-stone.js';
import { hash32, mulberry32 } from '../../../shared/hash.js';
import { acquireLandmarkTexture, mipmappedLandmarkTexture } from '../stone-texture.js';

const custom = {
  greenTile: ['tile', 0x467766],
  schist: ['concrete', 0x997356],
  theatreRose: ['white', 0xd7a39a],
  blue: ['glass', 0x306594], turf: ['white', 0x4e7939],
  damGate: ['iron', 0x525b52], damWater: ['glass', 0x355554],
  carCream: ['white', 0xe7d2a4], carRed: ['red', 0x813e36],
  bridgeGrate: ['cable', 0xc2cbcd],
};
const narrativePanels = new Set([
  'sao-bento', 'capela-das-almas', 'carmo-carmelitas', 'santo-ildefonso', 'estacao-do-pinhao',
]);

function azulejoPicture(THREE, id, seed, size) {
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas')
    : typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(size, size) : null;
  if (!canvas) return null;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(size / 256, size / 256);
  ctx.fillStyle = '#f2eee2';
  ctx.fillRect(0, 0, 256, 256);
  const random = mulberry32(seed);
  ctx.strokeStyle = '#2c5687';
  ctx.lineWidth = 2.4;
  ctx.strokeRect(7, 7, 242, 242);
  ctx.strokeRect(15, 15, 226, 226);
  for (const y of [11, 245]) {
    ctx.fillStyle = '#285783';
    for (let x = 13; x <= 242; x += 8) ctx.fillRect(x, y, 4, 2.4);
  }
  const landscape = id === 'estacao-do-pinhao';
  const skyline = id === 'sao-bento';
  for (let layer = 0; layer < 5; layer++) {
    ctx.beginPath();
    ctx.moveTo(20, 220);
    for (let x = 20; x <= 236; x += 12) {
      ctx.lineTo(x, 115 + layer * 15 + Math.sin(x / (28 + layer * 3) + layer) * 21 - random() * 6);
    }
    ctx.lineTo(236, 220);
    ctx.closePath();
    ctx.fillStyle = ['#d4ddeb', '#bccde0', '#9eb6d1', '#799bc0', '#648bb4'][layer];
    ctx.fill();
    ctx.strokeStyle = '#4c729d';
    ctx.lineWidth = .55;
    ctx.stroke();
  }
  if (skyline) {
    for (const [x, w, h] of [[32, 24, 28], [72, 32, 44], [108, 16, 29], [163, 40, 35]]) {
      ctx.fillStyle = '#e0e5e9';
      ctx.fillRect(x, 145 - h, w, h);
      ctx.strokeStyle = '#2c5687';
      ctx.strokeRect(x, 145 - h, w, h);
      for (let i = 3; i < w; i += 6) ctx.strokeRect(x + i, 150 - h, 2.5, 6);
    }
  }
  for (let i = 0; i < (landscape ? 5 : 12); i++) {
    const x = 31 + random() * 180, y = 172 + random() * 39, height = 13 + random() * 17;
    ctx.fillStyle = i % 3 ? '#254e7c' : '#f1efdf';
    ctx.beginPath();
    ctx.moveTo(x, y - height * .8);
    ctx.quadraticCurveTo(x + height * .58, y - height * .46, x + height * .34, y + 1);
    ctx.lineTo(x - height * .53, y + 1);
    ctx.quadraticCurveTo(x - height * .2, y - height * .4, x, y - height * .8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#234a74';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y - height, height * .12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  if (landscape) {
    ctx.strokeStyle = '#285783';
    for (let i = 0; i < 11; i++) {
      ctx.beginPath();
      ctx.moveTo(29, 151 + i * 4);
      ctx.quadraticCurveTo(104, 170 + i * 3, 224, 135 + i * 5);
      ctx.stroke();
    }
  }
  ctx.lineWidth = .45;
  ctx.strokeStyle = '#a0a9b5';
  for (let p = 16; p < 256; p += 16) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 256);
    ctx.moveTo(0, p);
    ctx.lineTo(256, p);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.name = 'landmark.norte.azulejo.' + id;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function bridgeGrating(THREE) {
  if (!THREE.DataTexture) return null;
  const size = 16, pixels = new Uint8Array(4 * size ** 2);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const bar = x < 5 || y < 5;
    const shade = x === 4 || y === 4 ? 153 : 245;
    pixels.set([shade, shade, shade, bar ? 255 : 0], 4 * (y * size + x));
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.name = 'landmark.norte.bridgeGrate';
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

function copperPatina(THREE, material) {
  material.color = new THREE.Color(0x608779);
  material.metalness = .28;
  material.roughness = .82;
  if (!THREE.DataTexture) return;
  const name = 'landmark.norte.copper-patina';
  const lease = acquireLandmarkTexture(THREE, name, 32, 4, () => {
    const mips = [];
    for (let size = 32; size >= 1; size /= 2) {
      const data = new Uint8Array(size * size * 4);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const u = 2 * Math.PI * (x + .5) / size, v = 2 * Math.PI * (y + .5) / size;
        const shade = 235 + (size >= 4 ? 6 * Math.sin(u + v) + 4 * Math.cos(2 * v - u) : 0);
        const index = 4 * (y * size + x);
        data.set([shade - 6, shade + 5, shade, 255], index);
      }
      mips.push({ data, width: size, height: size });
    }
    return mipmappedLandmarkTexture(THREE, name, mips, 4);
  });
  if (!lease) return;
  material.map = lease.texture;
  const dispose = material.dispose.bind(material);
  material.dispose = () => {
    lease.release();
    dispose();
  };
}

export function norteMaterials(THREE, palette, uniforms, record, detail) {
  const names = palette.map(name => custom[name]?.[0] ?? name);
  const uNight = uniforms?.uNight ?? { value: 0 };
  // A fresh instance is needed for each material even when two use the same W10 template.
  return Object.fromEntries(palette.map((name, index) => {
    const material = makeMaterials(THREE, [names[index]], uNight)[names[index]];
    if (custom[name]) {
      material.name = 'landmark.norte.' + name;
      material.color = new THREE.Color(custom[name][1]);
    }
    if (record.id === 'palacio-de-cristal-porto' && name === 'bronze') {
      copperPatina(THREE, material);
    }
    if (name === 'bridgeGrate') {
      material.map = bridgeGrating(THREE);
      material.side = THREE.DoubleSide ?? 2;
      material.alphaTest = .36;
    }
    if (name === 'azulejo' && narrativePanels.has(record.id)) {
      const picture = azulejoPicture(THREE, record.id, hash32(record.osmIds[0]), detail > 1 ? 512 : 256);
      if (picture) {
        material.map?.dispose();
        material.map = picture;
      }
    }
    if (uniforms?.uWetness && name !== 'turf') {
      const compile = material.onBeforeCompile;
      material.onBeforeCompile = shader => {
        compile(shader);
        shader.uniforms.uLandmarkWetness = uniforms.uWetness;
        shader.fragmentShader = 'uniform float uLandmarkWetness;\n' + shader.fragmentShader.replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\n roughnessFactor *= 1.0 - clamp(uLandmarkWetness, 0.0, 1.0) * 0.29;',
        );
      };
    }
    const masonry = coursedStoneFor(record.id, name);
    if (masonry) applyCoursedStone(THREE, material, masonry);
    return [name, material];
  }));
}
