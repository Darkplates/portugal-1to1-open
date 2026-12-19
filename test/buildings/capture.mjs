import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { ARCH, BF, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { project, unproject, tileOf } from '../../shared/geo.js';
import { decodeTile, encodeTile } from '../../shared/tilecodec.js';
import { buildTerrain, terrainSampler } from '../../client/ground/terrain.js';
import { solarPosition } from '../../client/engine/solar.js';
import { bakeCell } from '../../pipeline/bake/cell.js';
import { createFeatureStore, loadDependencies } from '../../pipeline/bake/inputs.js';
import { PATTERNS } from '../../client/decor/azulejo.js';
import { facadePaint } from '../../client/buildings/paint.js';
import { MINHO_TOWN_CENTRES } from '../../shared/style-data.js';
import { building, sizes } from './fixture.js';

// The optional GPU capture writes comparison images. Keep it out of test discovery.
if (process.env.NODE_TEST_CONTEXT) process.exit(0);

const here = fileURLToPath(new URL('.', import.meta.url));
const wave6 = process.argv.includes('--wave6');
const wave8 = process.argv.includes('--wave8');
const wave30 = process.argv.includes('--wave30-paint');
const atlasEnabled = (wave6 || wave8) && !process.argv.includes('--procedural');
const output = join(here, 'evidence', ...(wave8 ? [atlasEnabled ? 'wave8' : 'wave8-procedural'] : wave6 ? ['wave6'] : []));
const root = new URL('../../', import.meta.url);
const baseline = process.argv.slice(2).find(arg => !arg.startsWith('--')) ??
  (wave30 ? 'c858a44' : wave8 ? '78438ca' : wave6 ? 'd1ce5ab' : '70d4497');
const platform = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const width = 960, height = 540;
if (process.platform !== 'win32' || !existsSync(join(platform, 'libEGL.dll'))) {
  console.log('SKIP: the capture needs installed Windows ANGLE libraries');
  process.exit(0);
}
if (!wave30) mkdirSync(output, { recursive: true });
const oldFiles = new Set(['build.js', 'materials.js', 'appearance.js', 'pattern-filter.js', 'polygon.js', 'roofs.js']);
const mockThree = `
export class MeshStandardMaterial { constructor(parameters) { Object.assign(this, parameters); } }
export class Color {
  constructor(rgb) {
    const linear = x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
    [this.r, this.g, this.b] = [16,8,0].map(shift => linear(((rgb >> shift) & 255) / 255));
  }
  multiplyScalar() { return this; }
}
export class DataTexture { constructor(data, width, height) { this.image = { data, width, height }; } }
export class DataArrayTexture { constructor(data, width, height, depth) { this.image = { data, width, height, depth }; } }
`;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'three') return { url: 'data:text/javascript,' + encodeURIComponent(mockThree), shortCircuit: true };
    if (context.parentURL?.endsWith('?baseline') && oldFiles.has(specifier.slice(2))) {
      return next(specifier + '?baseline', context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.endsWith('?baseline')) return next(url, context);
    const path = new URL(url).pathname.split('/').at(-1);
    if (!oldFiles.has(path)) throw new Error('Unknown baseline file ' + path);
    return { format: 'module', shortCircuit: true, source: execFileSync('git',
      ['show', `${baseline}:client/buildings/${path}`], { cwd: fileURLToPath(root), encoding: 'utf8' }) };
  },
});

const services = atlasEnabled ? { azulejo: testAtlas() } : {};
const before = {
  build: (await import('../../client/buildings/build.js?baseline')).buildBuildings,
  materials: (await import('../../client/buildings/materials.js?baseline')).createBuildingMaterials({ services }),
};
const after = {
  build: (await import('../../client/buildings/build.js')).buildBuildings,
  materials: (await import('../../client/buildings/materials.js')).createBuildingMaterials({ services }),
};
const oldMasks = (await import('../../client/buildings/pattern-filter.js?baseline')).patternFilterGLSL;
const newMasks = (await import('../../client/buildings/pattern-filter.js')).patternFilterGLSL;
hooks.deregister();

const vertexPrefix = `#version 300 es
precision highp float;
#define attribute in
#define varying out
in vec4 clip;
in vec2 uv;
in vec3 color;
out vec3 linearColor;
`;
const fragmentPrefix = `#version 300 es
precision highp float;
precision highp int;
#define varying in
in vec3 linearColor;
out vec4 capture;
`;
const paint = wave30 ? `
  vec3 linear = clamp(diffuseColor, 0.0, 1.0);
  vec3 srgb = mix(12.92 * linear, 1.055 * pow(linear, vec3(1.0/2.4)) - 0.055, step(0.0031308, linear));
  capture = vec4(srgb, 1.0);` :
  'capture=vec4(pow(clamp(diffuseColor * vec3(1.0, 0.96, 0.89), 0.0, 1.0), vec3(1.0/2.2)), 1.0);';
const vertex = 'void main() { #include <begin_vertex>\ngl_Position=clip;\n#include <project_vertex>\nlinearColor=color; }';
const fragment = `void main() { vec3 diffuseColor=linearColor; #include <color_fragment>\n${paint} }`;

function testAtlas() {
  const size = 128, stride = 132, side = 6 * stride;
  const topDown = Buffer.alloc(side ** 2 * 4);
  const patterns = PATTERNS.map((pattern, i) => {
    const x = i % 6 * stride + 2, y = Math.floor(i / 6) * stride + 2;
    for (let row = 0; row < size; row++) {
      for (let column = 0; column < size; column++) {
        const colors = ((row >> 2) + (column >> 2)) % 2 ? [226, 227, 221, 255] : [25 + 2 * i, 57, 110, 255];
        topDown.set(colors, ((y + row) * side + x + column) * 4);
      }
    }
    return { ...pattern, uv: [(x + .5) / side, 1 - (y + size - .5) / side, (x + size - .5) / side, 1 - (y + .5) / side] };
  });
  const bottomUp = Buffer.alloc(topDown.length);
  for (let row = 0; row < side; row++) topDown.copy(bottomUp, (side - 1 - row) * side * 4, row * side * 4, (row + 1) * side * 4);
  const image = { width: side, height: side, getContext: () => ({ getImageData: () => ({ data: topDown }) }) };
  return { texture: { image }, patterns, bottomUp };
}

function prepareAtlas(directory, uniforms) {
  const atlas = services.azulejo;
  const { width, height } = atlas.texture.image;
  const layers = uniforms.uBldCeramicLayers?.value?.image;
  writeFileSync(join(directory, 'atlas.bin'), atlas.bottomUp);
  writeFileSync(join(directory, 'atlas-size.txt'), [width, height, ...(layers ? [layers.width, layers.depth] : [])].join('\n'));
  writeFileSync(join(directory, 'rects.bin'), Buffer.from(uniforms.uBldAtlasRects.value.buffer));
  writeFileSync(join(directory, 'dimensions.bin'), Buffer.from(uniforms.uBldAtlasDimensions.value.buffer));
  if (layers) writeFileSync(join(directory, 'layers.bin'), layers.data);
  else writeFileSync(join(directory, 'averages.bin'), Buffer.from(uniforms.uBldAtlasAverages.value.buffer));
}

function prepare(directory, device, label) {
  mkdirSync(directory);
  const layouts = [['4clip', '3color']];
  writeFileSync(join(directory, 'flat.vert'), vertexPrefix + vertex.replace('#include <begin_vertex>', '').replace('#include <project_vertex>', ''));
  writeFileSync(join(directory, 'flat.frag'), fragmentPrefix + fragment.replace('#include <color_fragment>', ''));
  for (const [name, key] of [['facade', 'bld.facade'], ['glass', 'bld.glass']]) {
    const shader = { vertexShader: vertex, fragmentShader: fragment, uniforms: {} };
    device.materials[key].onBeforeCompile(shader);
    if (atlasEnabled && name === 'facade') prepareAtlas(directory, shader.uniforms);
    if (label === 'flags-probe') {
      const old = `mod(floor(vBldIdentity.w / ${BF.HAS_SHOPS}.0), 2.0)`;
      if (!shader.fragmentShader.includes(old)) throw new Error('Baseline shop-flag expression is missing');
      shader.fragmentShader = shader.fragmentShader.replace(old,
        `float(int(vBldIdentity.w + 0.5) & ${BF.HAS_SHOPS}) / ${BF.HAS_SHOPS}.0`);
    }
    if (label === 'filter-probe') {
      if (!shader.fragmentShader.includes(oldMasks)) throw new Error('Baseline filter is missing');
      shader.fragmentShader = shader.fragmentShader.replace(oldMasks, newMasks);
    }
    if (label === 'grille-only') {
      const grille = 'bldPeriodicLine(u / 0.17, 0.077, footprint.x / 0.17)';
      if (name === 'facade' && !shader.fragmentShader.includes(grille)) throw new Error('Baseline grille is missing');
      shader.fragmentShader = shader.fragmentShader.replace(oldMasks, newMasks)
        .replace(grille, 'bldPeriodicLine(u / 0.17, 0.077, footprint.x / 0.17, 0.25)');
    }
    if (label === 'metadata-probe') {
      const fields = /varying (vec[234] vBld(?!Metres)\w+;)/g;
      shader.vertexShader = shader.vertexShader.replace(fields, 'flat varying $1');
      shader.fragmentShader = shader.fragmentShader.replace(fields, 'flat varying $1');
    }
    const layout = ['4clip', '3color', '2uv'];
    for (const [, type, name] of shader.vertexShader.matchAll(/attribute (float|vec[234]) (\w+);/g)) {
      layout.push((type === 'float' ? '1' : type.at(-1)) + name);
    }
    layouts.push(layout);
    const { data, width } = shader.uniforms.uBldProfiles.value.image;
    writeFileSync(join(directory, 'profile.bin'), Buffer.from(data.buffer));
    writeFileSync(join(directory, 'width.txt'), String(width));
    const vertexSource = label === 'unbiased' ? shader.vertexShader.replace(/gl_Position\.z \+= step[^;]+;/, '') : shader.vertexShader;
    writeFileSync(join(directory, `${name}.vert`), vertexPrefix + vertexSource.replace('#include <begin_vertex>', '')
      .replace('#include <project_vertex>', ''));
    const probe = wave30 ? `
      if (uCapturePaneMask > 0.5) capture = vec4(vec3(step(0.85, bld.glazing)), 1.0);
      else capture.a = 128.0 / 255.0;
    ` : '';
    writeFileSync(join(directory, `${name}.frag`), fragmentPrefix +
      (wave30 ? 'uniform float uCapturePaneMask;\n' : '') + shader.fragmentShader.replace(`${paint} }`, `${paint}${probe} }`).replace(
      '#include <color_fragment>\nBldSurface bld = bldFacade(); diffuseColor.rgb *= bld.color;',
      `BldSurface bld = bldFacade(); diffuseColor = bld.color * linearColor${wave6 || wave8 ? ' + bld.emission' : ''};`));
  }
  if (wave8 || wave30) {
    const shader = {
      vertexShader: `in vec3 worldPosition;
out vec3 vViewPosition;
void main() {
  #include <begin_vertex>
  gl_Position = clip;
  linearColor = color;
  vViewPosition = -worldPosition;
}`,
      fragmentShader: `in vec3 vViewPosition;
void main() {
  vec3 diffuseColor = linearColor;
  vec3 normal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
  #include <color_fragment>
  #include <normal_fragment_maps>
  ${paint}
  ${wave30 ? 'capture.a = 191.0 / 255.0;' : ''}
}`,
      uniforms: {},
    };
    device.materials['bld.roof.tile'].onBeforeCompile(shader);
    layouts.push(['4clip', '3color', '2uv', '3worldPosition', '1aRoofDetail']);
    writeFileSync(join(directory, 'roof.vert'), vertexPrefix + shader.vertexShader.replace('#include <begin_vertex>', ''));
    writeFileSync(join(directory, 'roof.frag'), fragmentPrefix + shader.fragmentShader
      .replace('#include <color_fragment>', '').replace('#include <normal_fragment_maps>', ''));
  }
  writeFileSync(join(directory, 'layouts.txt'), layouts.map(row => row.join(' ')).join('\n'));
  return layouts;
}

const unit = v => { const length = Math.hypot(...v); return v.map(x => x / length); };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function camera(position, target) {
  const forward = unit(target.map((x, i) => x - position[i]));
  const right = unit(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const scale = 1 / Math.tan(51 * Math.PI / 360);
  return (x, y, z) => {
    const d = [x - position[0], y - position[1], z - position[2]];
    const w = dot(d, forward), near = .07, far = 550;
    return [dot(d, right) * scale * height / width, dot(d, up) * scale,
      (w * (far + near) - 2 * far * near) / (far - near), w];
  };
}

function rasterInput(path, scene, layout, build) {
  const clip = camera(scene.position, scene.target);
  const geometry = build(scene.tile, { detail: 1, quality: 'high', ...(wave30 ? { infillPlan: [] } : undefined) });
  const ground = buildTerrain(scene.tile, { detail: 1 }).meshes[0];
  const batches = [ground, ...geometry];
  const header = Buffer.alloc(4);
  header.writeInt32LE(batches.length);
  const chunks = [header];
  for (const mesh of batches) {
    const kind = mesh.key === 'bld.facade' ? 1 : mesh.key === 'bld.glass' ? 2 :
      (wave8 || wave30) && mesh.key === 'bld.roof.tile' ? 3 : 0;
    const stride = layout[kind].reduce((sum, name) => sum + Number(name[0]), 0);
    const vertices = new Float32Array(stride * mesh.indices.length);
    const [, lon, lat] = scene.actual ?? ['fixture', -9.13753, 38.71028];
    const sunlight = solarPosition(lat, lon, scene.dusk ? Date.UTC(2026, 11, 4, 17, 30) : Date.UTC(2026, 5, 14, 13, 30)).direction;
    let offset = 0;
    for (const index of mesh.indices) {
      const read = index * 3;
      vertices.set(clip(...mesh.positions.subarray(read, read + 3)), offset);
      offset += 4;
      const normal = mesh.normals.subarray(read, read + 3);
      const light = scene.dusk ? .52 : .61 + .39 * Math.max(0, dot(normal, sunlight) / (Math.hypot(...normal) || 1));
      const rgb = mesh === ground ? [.32, .29, .24] : kind === 1 || kind === 2 ? [1, 1, 1] :
        Array.from(mesh.colors.subarray(read, read + 3), x => x / 255);
      vertices.set(rgb.map(x => x * light), offset);
      offset += 3;
      if (!kind) continue;
      vertices.set(mesh.uvs.subarray(index * 2, index * 2 + 2), offset);
      offset += 2;
      for (const field of layout[kind].slice(3)) {
        const { itemSize, array } = field === '3worldPosition' ? { itemSize: 3, array: mesh.positions } : mesh.attrs[field.slice(1)];
        vertices.set(array.subarray(index * itemSize, (index + 1) * itemSize), offset);
        offset += itemSize;
      }
    }
    const info = Buffer.alloc(8);
    info.writeInt32LE(kind);
    info.writeInt32LE(mesh.indices.length, 4);
    chunks.push(info, Buffer.from(vertices.buffer));
  }
  writeFileSync(path, Buffer.concat(chunks));
  return sizes(geometry);
}

function fixture(distance) {
  const size = 512;
  const tile = { zone: 0, level: 0, size, buildings: [building({
    id: 8, groundZ: 14, baseZ: 11, height: 13, levels: 3,
    ring: Float32Array.of(95, 250, 288, 250, 288, 263, 95, 263),
    archetype: wave6 || wave8 ? ARCH.HISTORIC_TOWNHOUSE : ARCH.POMBALINE_BLOCK,
    style: wave6 || wave8 ? STYLE.PORTO_HISTORIC : STYLE.LISBOA_BAIXA_CHIADO,
    ...((wave6 || wave8) && { material: MAT.AZULEJO }),
    flags: BF.HAS_SHOPS | BF.HISTORIC, roofShape: ROOF.FLAT, roofHeight: 0,
  })], terrain: { n: 9, heights: Float32Array.from({ length: 81 }, (_, i) => 11 + i % 9 * .92) } };
  const targetX = 268;
  const theta = 82 * Math.PI / 180;
  const x = targetX - distance * Math.sin(theta), z = -250 + distance * Math.cos(theta);
  const ground = terrainSampler(tile);
  return {
    tile, dusk: wave6 || wave8, position: [x, ground(x, -z) + 1.8, z],
    target: [targetX, ground(targetX, 250) + 1.8, -250],
  };
}

function paintStreet(facadeColor) {
  const centre = MINHO_TOWN_CENTRES.find(row => row.name === 'Guimarães');
  const tile = { zone: 0, level: 0, size: 512, originX: centre.e - 245, originY: centre.n - 254,
    buildings: [building({
      id: 8, groundZ: 20, baseZ: 20, height: 15, levels: 4, roofHeight: 2.4, facadeColor,
      ring: Float32Array.of(215, 250, 275, 250, 275, 255, 215, 255),
      style: STYLE.MINHO_GRANITE, material: MAT.PLASTER,
    })], terrain: { n: 2, heights: new Float32Array(4).fill(20) } };
  return { tile, position: [200, 21.7, -248.2], target: [250, 36.2, -248.2] };
}

function measurePaintFixture(directory, label) {
  const image = name => readFileSync(join(directory, `${name}-${label}.rgba`));
  const yellow = image('yellow'), plaster = image('plaster'), panes = image('plaster-pane-mask');
  const linear = byte => {
    const channel = byte / 255;
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  };
  const chroma = rgb => Math.max(...rgb) - Math.min(...rgb);
  const swatch = label === 'before' ? 0xffff00 : facadePaint(0xffff00);
  const paintChroma = chroma([16, 8, 0].map(shift => linear((swatch >> shift) & 255)));
  const metrics = { facadePixels: 0, saturatedPixels: 0, plasterSaturatedPixels: 0, panePixels: 0,
    paneChroma: 0, panePaintChroma: 0, eavePixels: 0, skyPixels: 0, continuousLipSamples: 0, lipSamples: 0 };
  const { position, target } = paintStreet(swatch);
  const clip = camera(position, target);
  const pixel = (x, y, z) => {
    const [u, v, , w] = clip(x, y, z);
    return [(u / w + 1) * width / 2, (v / w + 1) * height / 2];
  };
  const bands = [[32.50, .35], [32.39, .235]].map(([h, depth]) =>
    [[215, -250], [275, -250], [275, -250 + depth], [215, -250 + depth]].map(([x, z]) => pixel(x, h, z)));
  const farWall = [[255, 24], [265, 24], [265, 32], [255, 32]].map(([x, y]) => pixel(x, y, -250));
  const far = { panes: 0, wall: 0, paneLight: 0, wallLight: 0 };
  function inside(polygon, x, y) {
    const signs = polygon.map(([ax, ay], i) => {
      const [bx, by] = polygon[(i + 1) % polygon.length];
      return (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    });
    return signs.every(sign => sign >= 0) || signs.every(sign => sign <= 0);
  }
  function saturated(rgba, offset) {
    const rgb = rgba.subarray(offset, offset + 3);
    return Math.max(...rgb) > 153 && chroma(rgb) > .6 * Math.max(...rgb);
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const offset = (y * width + x) * 4;
    if (yellow[offset + 3] === 128) {
      metrics.facadePixels++;
      if (saturated(yellow, offset)) metrics.saturatedPixels++;
    }
    if (plaster[offset + 3] === 128 && saturated(plaster, offset)) metrics.plasterSaturatedPixels++;
    if (panes[offset] === 255 && panes[offset + 1] === 255 && panes[offset + 2] === 255 && yellow[offset + 3] === 128) {
      const pane = [...yellow.subarray(offset, offset + 3)].map(linear);
      const control = [...plaster.subarray(offset, offset + 3)].map(linear);
      metrics.panePixels++;
      metrics.paneChroma += chroma(pane);
      metrics.panePaintChroma += chroma(pane.map((channel, i) => channel - control[i]));
    }
    if (yellow[offset + 3] === 128 && inside(farWall, x + .5, y + .5)) {
      const light = .2126 * yellow[offset] + .7152 * yellow[offset + 1] + .0722 * yellow[offset + 2];
      if (panes[offset] === 255 && panes[offset + 1] === 255 && panes[offset + 2] === 255) {
        far.panes++;
        far.paneLight += light;
      } else {
        far.wall++;
        far.wallLight += light;
      }
    }
    if (bands.some(band => inside(band, x + .5, y + .5))) {
      metrics.eavePixels++;
      if (yellow[offset + 3] === 255 && yellow[offset] === 186 && yellow[offset + 1] === 207) metrics.skyPixels++;
    }
  }
  for (let x = 215; x <= 260; x += .25) {
    metrics.lipSamples++;
    // Sample across the projected band at the lip, from its outer edge
    // toward the wall. A sample is covered if any of these pixels is roof.
    if ([.35, .30, .25, .20, .15, .10, .05].some(depth => {
      const [u, v] = pixel(x, 32.50, -250 + depth);
      return yellow[(Math.floor(v) * width + Math.floor(u)) * 4 + 3] === 191;
    })) metrics.continuousLipSamples++;
  }
  metrics.paneChroma /= metrics.panePixels * paintChroma;
  metrics.panePaintChroma /= metrics.panePixels * paintChroma;
  const farPaneLuma = far.paneLight / far.panes, farWallLuma = far.wallLight / far.wall;
  console.log(JSON.stringify({ label, ...metrics, farPanes: far.panes, farWallPixels: far.wall, farPaneLuma, farWallLuma }));
  if (!metrics.facadePixels || !metrics.panePixels || !metrics.eavePixels || !far.panes ||
      label === 'after' && (metrics.saturatedPixels || metrics.plasterSaturatedPixels || metrics.paneChroma > .15 ||
      metrics.skyPixels || metrics.continuousLipSamples / metrics.lipSamples < .95 ||
      farWallLuma - farPaneLuma < 6)) process.exitCode = 1;
}

const streets = [
  ['rua-augusta', 'Rua Augusta', 0, -9.13753, 38.71028],
  ['alfama', 'Rua de São Miguel', 0, -9.12893, 38.71104],
  ['ribeira', 'Praça da Ribeira', 0, -8.61342, 41.14048],
  ['monsaraz', 'Rua Direita', 0, -7.3800, 38.4430],
  ['funchal', 'Rua de Santa Maria', 1, -16.90254, 32.64809],
];
const regionalViews = [
  // Name, zone, eye [lat, lon, h], aim [lat, lon, h].
  ['guimaraes', 0, [41.4439473, -8.2927816, 199.09], [41.4440410, -8.2927325, 200.29]],
  ['alfama', 0, [38.7110640, -9.1292280, 20], [38.7110900, -9.1290900, 21]],
  ['evora', 0, [38.5713594, -7.9080294, 308.46], [38.5713360, -7.9081542, 309.66]],
  ['tavira', 0, [37.1253122, -7.6503228, 15.60], [37.1254946, -7.6503129, 17.49]],
  ['funchal', 1, [32.6480844, -16.9025401, 13.89], [32.6480383, -16.9024341, 15.09]],
  ['angra', 3, [38.6536395, -27.2150393, 40.05], [38.6537665, -27.2148490, 41.40]],
  ['rio-de-onor', 0, [41.9400890, -6.6156723, 724], [41.9402750, -6.6158600, 716]],
];
const featured = wave6 || wave8 ? null : createFeatureStore(resolve('data/features-v2'));
const deps = wave6 || wave8 ? null : await loadDependencies({ terrain: resolve('data/terrain') }, () => {});

async function loadTile(zone, x, y) {
  const source = wave8 ? 'tiles-v6' : wave6 ? 'tiles-v3' : 'tiles-v2';
  const path = resolve('data', source, String(zone), '0', String(x), `${y}.bin.gz`);
  if (existsSync(path)) return { tile: decodeTile(gunzipSync(readFileSync(path))), source };
  if (wave6 || wave8) return null;
  const bx = Math.floor(x / 16), by = Math.floor(y / 16);
  if (!existsSync(resolve('data/features-v2', String(zone), `${bx}_${by}.ndjson.gz`)) ||
      !existsSync(resolve('data/terrain', String(zone), `${bx}_${by}.bin`))) return null;
  const job = { zone, bx, by };
  const report = { places: [], classifier: { shared: 0, fallback: 0 } };
  for await (const candidate of bakeCell(job, featured, deps, report)) {
    if (candidate.level === 0 && candidate.x === x && candidate.y === y) {
      return { tile: decodeTile(encodeTile(candidate)), source: 'in-memory features-v2 + terrain' };
    }
  }
  throw new Error(`Missing target tile ${zone}/0/${x}/${y}`);
}

function streetView(street, tile) {
  const [, name, zone, lon, lat] = street;
  const [e, n] = project(zone, lon, lat);
  const localX = e - tile.originX, localY = n - tile.originY;
  let best;
  const prefer = name === 'Praça da Ribeira' ? /Lada|Ribeira|Bainharia/ : null;
  for (const road of tile.roads) {
    if (road.name !== name && !prefer?.test(road.name)) continue;
    for (let i = 0; i + 2 < road.pts.length; i += 2) {
      const ax = road.pts[i], ay = road.pts[i + 1], dx = road.pts[i + 2] - ax, dy = road.pts[i + 3] - ay;
      const l = Math.hypot(dx, dy);
      if (l < .05) continue;
      const t = Math.max(0, Math.min(1, ((localX - ax) * dx + (localY - ay) * dy) / (l * l)));
      const x = ax + dx * t, y = ay + dy * t, d = Math.hypot(x - localX, y - localY);
      if (!best || d < best.d) best = { x, y, d, ux: dx / l, uy: dy / l, name: road.name };
    }
  }
  if (!best) throw new Error(`Named road ${name} missing from target tile`);
  const { x, y, ux, uy } = best;
  const z = terrainSampler(tile)(x, y) + 1.8;
  return { tile: { ...tile, buildings: tile.buildings.filter(b => b.ring.some((value, i) =>
    i % 2 === 0 && Math.hypot(value - x, b.ring[i + 1] - y) < 120)) },
    position: [x, z, -y], target: [x + 12 * ux + 6 * uy, z + .55, -y - 12 * uy + 6 * ux],
    actual: [best.name, ...unproject(zone, tile.originX + x, tile.originY + y)] };
}

function distantView(scene, distance) {
  const [x, y, z] = scene.position;
  const target = [x, y + 5, z];
  return { ...scene, target, position: [x - distance * .8, target[1] + distance * .12, z + distance * Math.sqrt(.3456)] };
}

function coordinates(scene, point) {
  const [x, h, z] = point;
  const { zone, originX, originY } = scene.tile;
  const [lon, lat] = unproject(zone, originX + x, originY - z);
  return [lat, lon, h].map(value => +value.toFixed(7));
}

const scenes = wave30 ? [
  ['yellow', paintStreet(0xffff00)], ['plaster', paintStreet(0xe0d9cc)], ['plaster-pane-mask', paintStreet(0xe0d9cc)],
] : (wave8 ? [8, 20, 50, 150] : wave6 ? [2, 8, 20, 50, 150, 300] : [2, 20, 150]).map(distance =>
  [`${distance}m-grazing${wave6 || wave8 ? '-dusk' : ''}`, fixture(distance)]);
for (const street of streets) {
  if (wave30) break;
  if (wave8 && street[0] !== 'ribeira') continue;
  if (wave6 && !['rua-augusta', 'ribeira', 'funchal'].includes(street[0])) continue;
  const [id, , zone, lon, lat] = street;
  const loaded = await loadTile(zone, ...tileOf(0, ...project(zone, lon, lat)));
  if (!loaded) {
    console.log(`SKIP ${id}: the national tile and inputs for its in-memory bake are absent`);
    continue;
  }
  const { tile, source } = loaded;
  const scene = streetView(street, tile);
  if ((wave6 || wave8) && id === 'ribeira') scene.dusk = true;
  console.log(JSON.stringify({ id, source, actual: scene.actual, buildings: scene.tile.buildings.length }));
  scenes.push([id + (scene.dusk ? '-dusk' : ''), scene]);
  if (!wave6 && !wave8) continue;
  for (const distance of wave8 ? [50] : [50, 150, 300]) {
    const distant = distantView(scene, distance);
    const key = `${id}-${distance}m${distant.dusk ? '-dusk' : ''}`;
    console.log(JSON.stringify({ key, camera: coordinates(distant, distant.position), target: coordinates(distant, distant.target) }));
    scenes.push([key, distant]);
  }
  if (id === 'ribeira') {
    const local = (lat, lon) => {
      const [x, y] = project(zone, lon, lat);
      return [x - tile.originX, y - tile.originY];
    };
    const [x, y] = local(41.1405, -8.6125);
    const [tx, ty] = local(41.1405881713, -8.6124827732);
    const h = terrainSampler(tile)(x, y) + 1.8;
    const close = { ...scene, tile, position: [x, h, -y], target: [tx, wave8 ? h + 1.5 : 11.59, -ty] };
    console.log(JSON.stringify({ key: 'ribeira-reported-dusk', camera: coordinates(close, close.position), target: coordinates(close, close.target) }));
    scenes.push(['ribeira-reported-dusk', close]);
  }
}
if (wave8) for (const [id, zone, eye, aim] of regionalViews) {
  const [e, n] = project(zone, eye[1], eye[0]);
  const loaded = await loadTile(zone, ...tileOf(0, e, n));
  if (!loaded) {
    console.log(`SKIP ${id}: missing national L0 tile`);
    continue;
  }
  const { tile } = loaded;
  const local = ([lat, lon, h]) => {
    const [x, y] = project(zone, lon, lat);
    return [x - tile.originX, h, tile.originY - y];
  };
  scenes.push([id, { tile, position: local(eye), target: local(aim), actual: [id, eye[1], eye[0]] }]);
}

const ps = value => "'" + value.replaceAll("'", "''") + "'";
const work = mkdtempSync(join(here, '.capture-'));
try {
  const versions = wave8 || wave30 ? [['before', before], ['after', after]] :
    wave6 ? [['before', before], ['grille-only', before], ['unbiased', after], ['after', after]] :
    [['before', before], ['flags-probe', before], ['filter-probe', before], ['metadata-probe', before], ['after', after]];
  for (const [label, device] of versions) {
    const directory = join(work, label);
    const layouts = prepare(directory, device, label);
    if (wave30) writeFileSync(join(directory, 'paint-readback.txt'), '');
    for (const [id, scene] of scenes) {
      if (label === 'grille-only' && !['8m-grazing-dusk', '20m-grazing-dusk', 'ribeira-dusk', 'ribeira-reported-dusk'].includes(id)) continue;
      if (label === 'unbiased' && id !== 'ribeira-reported-dusk') continue;
      if (label.endsWith('-probe') && id !== '20m-grazing') continue;
      const path = join(directory, `${id}-${label}.triangles`);
      console.log(JSON.stringify({ id, label, ...rasterInput(path, scene, layouts, device.build) }));
    }
    const command = `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.Drawing; ` +
      `Add-Type -Path ${ps(join(here, 'FacadeCapture.cs'))} -ReferencedAssemblies System.Drawing; ` +
      `[FacadeCapture]::${wave30 ? 'RunPixels' : 'Run'}(${ps(platform)}, ${ps(directory)}, ${ps(wave30 ? directory : output)}, ${width}, ${height})`;
    execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { stdio: 'inherit' });
    if (wave30) measurePaintFixture(directory, label);
  }
} finally {
  for (const directory of readdirSync(work)) {
    const path = join(work, directory);
    for (const file of readdirSync(path)) unlinkSync(join(path, file));
    rmdirSync(path);
  }
  rmdirSync(work);
}
