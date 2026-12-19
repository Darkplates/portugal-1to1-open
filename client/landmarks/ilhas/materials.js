import { makeMaterials } from '../materials.js';
import { applyCoursedStone, coursedSites } from './coursed-stone.js';
import { mulberry32 } from '../../../shared/hash.js';
import { facadeFinish } from './facade-finishes.js';

const custom = {
  concrete: { base: 'white', color: 0xaaa79c, flood: 0, roughness: .92 },
  asphalt: { base: 'white', color: 0x484744, flood: 0, roughness: .95 },
  light: { base: 'white', color: 0xe4ddbb, flood: 0, roughness: .35 },
  basalt: { base: 'white', color: 0x686366, texture: 'basalt', flood: 0.13 },
  stairStone: { base: 'white', color: 0xffffff, vertexColors: true, flood: .13, roughness: .88 },
  slipway: { base: 'white', color: 0xb8ab94, flood: 0, roughness: .95 },
  yellow: { base: 'white', color: 0xffc326, flood: 0, roughness: .52 },
  ochre: { base: 'white', color: 0xe9a33e, texture: 'render' },
  thatch: { base: 'white', color: 0xb59758, texture: 'thatch', flood: 0.10, roof: true },
  red: { base: 'white', color: 0xa82d31, texture: 'render' },
  blue: { base: 'white', color: 0x274ba5 },
  ash: { base: 'white', color: 0x8a6e60, texture: 'ash', flood: 0 },
  water: { base: 'glass', color: 0x328e86, texture: 'water', roughness: 0.22, flood: 0.015 },
  ochreWater: { base: 'glass', color: 0xa07336, texture: 'water', roughness: 0.28, flood: 0.015 },
  sinter: { base: 'white', color: 0xffffff, flood: 0 },
  boiling: { base: 'white', color: 0x7d7466, roughness: 0.42, flood: 0 },
  vine: { base: 'white', color: 0x5d7140, texture: 'render', flood: 0.03 },
  murals: { base: 'white', color: 0xffffff, texture: 'murals', flood: 0.15 },
  foam: { base: 'white', color: 0xc3e6e5, roughness: 0.26, flood: 0.015 },
  tuff: { base: 'white', color: 0x9d7d53, texture: 'ash', flood: 0 },
  scrub: { base: 'white', color: 0x66754a, texture: 'ash', flood: 0 },
  blueLake: { base: 'glass', color: 0x496e8c, texture: 'water', roughness: 0.29, flood: 0.009 },
  greenLake: { base: 'glass', color: 0x488570, texture: 'water', roughness: 0.32, flood: 0.009 },
  ruin: { base: 'white', color: 0x9a9990, texture: 'basalt', flood: 0.025 },
  wood: { base: 'tile', color: 0x675041, flood: 0.08, roof: false },
  wicker: { base: 'sandstone', color: 0xbf9a58, flood: 0.08 },
};

function paintMurals(ctx, size) {
  const colors = ['#ede7d2', '#84b6c1', '#c0d0b4', '#f4c679', '#ddd6cc', '#bddae2'];
  const ink = ['#194c73', '#1d5957', '#63342c', '#384469', '#59423b', '#a62c35'];
  for (let i = 0; i < 6; i++) {
    const w = size / 3, h = size / 2, x = i % 3 * w, y = Math.floor(i / 3) * h;
    ctx.fillStyle = '#77736b';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = colors[i];
    ctx.fillRect(x + 2, y + 3, w - 4, h - 6);
    ctx.fillStyle = ink[i];
    ctx.fillRect(x + w * 0.17, y + h * 0.75, w * 0.66, 2.8);
    ctx.fillRect(x + w * 0.2, y + h * 0.21, w * 0.60, 2.4);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.25, y + h * 0.65);
    ctx.lineTo(x + w * 0.52, y + h * 0.30);
    ctx.lineTo(x + w * 0.73, y + h * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(x + w * 0.51, y + h * 0.33, 2.1, h * 0.39);
  }
}

// Original blue-and-white illustration of a flower seller. The border and
// tile grid refer to the market's panel format, with an independent drawing.
function paintMarketPanel(ctx, size) {
  ctx.save();
  ctx.scale(size / 100, size / 100);
  ctx.fillStyle = '#ece9de';
  ctx.fillRect(0, 0, 100, 100);
  const cobalt = '#245487', indigo = '#213c68', pale = '#7394ac';
  const shield = (color, points) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.closePath();
    ctx.fill();
  };
  const oval = (color, x, y, rx, ry) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  ctx.strokeStyle = indigo;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(4, 4, 92, 92);
  ctx.strokeRect(9, 8, 82, 84);
  shield(pale, [[15, 72], [30, 60], [54, 64], [73, 54], [88, 59], [88, 73], [15, 79]]);
  shield(cobalt, [[44, 44], [57, 43], [69, 78], [57, 87], [35, 83], [31, 76]]);
  shield(indigo, [[43, 42], [58, 42], [61, 58], [40, 59]]);
  shield('#d5dfe6', [[49, 55], [59, 57], [62, 79], [54, 83], [46, 79]]);
  for (let i = 0; i < 6; i++) {
    shield(i % 2 ? cobalt : indigo, [[40 + i * 2, 60], [41 + i * 2, 59], [36 + i * 3, 83], [34 + i * 3, 82]]);
  }
  oval(indigo, 49, 32, 8, 11);
  oval('#c6d3db', 52.3, 33.2, 4.7, 5.9);
  shield(cobalt, [[41, 28], [47, 21], [59, 24], [56, 27], [42, 30], [40, 38], [35, 43]]);
  shield('#a9bdcb', [[46, 45], [45, 54], [33, 59], [32, 55], [39, 51], [40, 45]]);
  shield(indigo, [[20, 52], [38, 51], [35, 60], [25, 61]]);
  for (let i = 0; i < 8; i++) {
    const x = 20 + i * 2.43, y = 49 - ((i * 13) % 8) * .66;
    oval(i % 3 ? cobalt : pale, x, y, 2.25, 1.45);
  }
  ctx.fillStyle = 'rgba(86, 108, 130, .20)';
  for (let i = 1; i < 10; i++) ctx.fillRect(0, i * 10, 100, .36);
  for (let i = 1; i < 6; i++) ctx.fillRect(i * 100 / 6, 0, .36, 100);
  ctx.restore();
}

function proceduralTexture(THREE, kind, detail) {
  const size = detail < 2 ? 64 : 128;
  const canvas = typeof document === 'undefined'
    ? typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(size, size) : null
    : document.createElement('canvas');
  if (!canvas) return null;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  if (kind === 'murals') {
    paintMurals(ctx, size);
  } else if (kind === 'market-panel') {
    paintMarketPanel(ctx, size);
  } else {
    const random = mulberry32(74931);
    const image = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size, v = y / size, f = i => Math.sin(i * Math.PI * 2);
        const noise = random() - 0.5;
        const seam = f(6 * v + 0.14 * f(u * 3)) > 0.95 || f(5 * u + 0.20 * Math.floor(6 * v)) > 0.98;
        let value = 225 + noise * 26;
        if (kind === 'basalt') value = 200 + noise * 72 + 15 * f(u * 8 + v * 3) - (seam ? 50 : 0);
        if (kind === 'thatch') value = 213 + noise * 48 + 28 * f(u * 30 + v * 2) - (f(v * 7) > 0.95 ? 35 : 0);
        if (kind === 'ash') value = 192 + noise * 55 + 27 * f(v * 3 + u + 0.15 * f(u * 2));
        if (kind === 'water') value = 222 + 16 * f(u * 6 + v * 4 + 0.2 * f(u * 3)) + 7 * f(u * 13);
        const index = 4 * (y * size + x);
        image.data[index] = value;
        image.data[index + 1] = value * (kind === 'ash' ? 0.95 : 1);
        image.data[index + 2] = value * (kind === 'thatch' ? 0.87 : 0.98);
        image.data[index + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.name = 'landmarks-ilhas.' + kind;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = detail > 1 ? 4 : 2;
  return texture;
}

export function islandMaterials(ctx, palette, detail, model, colors = {}, id) {
  const { THREE } = ctx;
  const night = ctx.uniforms?.uNight ?? { value: 0 };
  const wetness = ctx.uniforms?.uWetness ?? { value: 0 };
  return Object.fromEntries(palette.map(name => {
    const aliased = name === 'trim'
      ? model === 'market' ? { base: 'azulejo', color: 0xffffff, texture: 'market-panel' }
        : { base: model === 'theatre' ? 'lioz' : 'granite' }
      : custom[name];
    const spec = aliased ?? { base: name === 'accent' ? 'white' : name };
    const material = makeMaterials(THREE, [spec.base], night, { roof: spec.roof })[spec.base];
    material.name = 'landmarks-ilhas.' + name;
    if (spec.color !== undefined) material.color = new THREE.Color(spec.color);
    if (spec.vertexColors) material.vertexColors = true;
    if (colors[name] !== undefined) material.color = new THREE.Color(colors[name]);
    const stone = coursedSites[id]?.[name];
    if (spec.texture && !stone) {
      material.map?.dispose();
      material.map = proceduralTexture(THREE, spec.texture, detail);
    }
    const facadeMap=facadeFinish(THREE,id,name,detail);
    if (facadeMap) {
      material.map?.dispose();
      material.map=facadeMap;
    }
    if (spec.roughness !== undefined) material.roughness = spec.roughness;
    if (spec.flood !== undefined) material.emissiveIntensity = spec.flood;
    const opacity = name === 'glass' && (model === 'skywalk' || model === 'miradouro-do-guindaste') ? 0.49 : spec.opacity;
    if (opacity !== undefined) {
      material.transparent = true;
      material.opacity = opacity;
      material.depthWrite = false;
    }
    const baseCompile = material.onBeforeCompile;
    material.onBeforeCompile = shader => {
      baseCompile(shader);
      shader.uniforms.uIslandWetness = wetness;
      shader.fragmentShader = 'uniform float uIslandWetness;\n' + shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor *= mix(1.0, 0.63, clamp(uIslandWetness, 0.0, 1.0));',
      );
      if (name === 'light') {
        shader.fragmentShader = shader.fragmentShader.replace(
          'totalEmissiveRadiance *= clamp(uLandmarkNight, 0.0, 1.0);',
          'totalEmissiveRadiance = vec3(1.0, 0.88, 0.64) * clamp(uLandmarkNight, 0.0, 1.0);',
        );
      }
    };
    if (name === 'light') material.customProgramCacheKey = () => 'landmarks-ilhas.runway-light';
    if (stone) applyCoursedStone(THREE, material, stone);
    return [name, material];
  }));
}
