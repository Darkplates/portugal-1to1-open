import { layouts as w346 } from '../../client/landmarks/ilhas/w346-sites.js';
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { indexLandmarks, loadLandmarkSources } from '../../client/engine/landmarks.js';
import { LANDMARKS as NATIONAL } from '../../client/landmarks/registry.js';
import { LANDMARKS, createLandmark, disposeLandmark, madeiraLayouts } from '../../client/landmarks/ilhas/index.js';
import { replacementId } from '../../client/landmarks/ilhas/registry.js';
import { layouts as tier1Layouts } from '../../client/landmarks/ilhas/survey-layouts.js';
import { layouts as tier2Layouts } from '../../client/landmarks/ilhas/wave4-layouts.js';
import { layouts as wave7Layouts } from '../../client/landmarks/ilhas/wave7-survey.js';
import { layouts as wave8Layouts } from '../../client/landmarks/ilhas/wave8-survey.js';
import { layouts as w248Layouts } from '../../client/landmarks/ilhas/w248-layouts.js';
import { layouts as w289Layouts } from '../../client/landmarks/ilhas/w289-layouts.js';
import cable from '../../client/landmarks/ilhas/cable-survey.js';
import plugin from '../../client/landmarks/ilhas/plugin.js';
import { centerOf, features } from '../../client/landmarks/ilhas/survey.mjs';
import { project, tileOf, unproject, zoneForLonLat } from '../../shared/geo.js';
import { local, THREE } from './three-fixture.mjs';
const presets = ['low', 'medium', 'high', 'ultra'];
const sets = new Set(['cable-car', 'thatch', 'lava-pools', 'marina', 'fort-monte-brasil', 'vineyards',
  'faja', 'turbines', 'corvo-caldera', 'sete-lakes', 'portela-mills', 'corvo-mills']);
const layouts = { ...tier1Layouts, ...tier2Layouts, ...wave7Layouts, ...wave8Layouts, ...madeiraLayouts, ...w248Layouts, ...w289Layouts, ...w346 };

function measure(root) {
  const materials = new Set();
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const spans = [];
  let triangles = 0, draws = 0;
  function visit(object, ancestors) {
    object.updateMatrix();
    const matrix = object.matrix.elements;
    // The headless adapter builds yaw matrices. Extruded shells also rotate about X.
    if (!local && object.rotation.x) {
      const c = Math.cos(object.rotation.x), s = Math.sin(object.rotation.x);
      for (let i = 0; i < 12; i += 4) {
        const y = matrix[i + 1], z = matrix[i + 2];
        matrix[i + 1] = y * c - z * s;
        matrix[i + 2] = y * s + z * c;
      }
    }
    const stack = [matrix, ...ancestors];
    if (object.isMesh) {
      draws++;
      const { geometry, material } = object;
      assert.ok(material, object.name || root.name);
      materials.add(material);
      for (const attr of Object.values(geometry.attributes)) assert.ok(attr.array.every(Number.isFinite));
      const count = object.isInstancedMesh ? object.count : 1;
      const positions = geometry.attributes.position;
      const indices = geometry.index?.count ?? positions.count;
      assert.equal(indices % 3, 0);
      triangles += count * indices / 3;
      for (let instance = 0; instance < count; instance++) {
        const transform = object.isInstancedMesh
          ? [object.instanceMatrix.array.subarray(instance * 16, instance * 16 + 16), ...stack] : stack;
        assert.ok(transform.every(matrix => matrix.every(Number.isFinite)));
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < positions.array.length; i += 3) {
          let [x, y, z] = positions.array.subarray(i, i + 3);
          for (const m of transform) {
            [x, y, z] = [
              m[0] * x + m[4] * y + m[8] * z + m[12],
              m[1] * x + m[5] * y + m[9] * z + m[13],
              m[2] * x + m[6] * y + m[10] * z + m[14],
            ];
          }
          min[0] = Math.min(min[0], x);
          min[1] = Math.min(min[1], y);
          min[2] = Math.min(min[2], z);
          max[0] = Math.max(max[0], x);
          max[1] = Math.max(max[1], y);
          max[2] = Math.max(max[2], z);
          lo = Math.min(lo, y);
          hi = Math.max(hi, y);
        }
        spans.push([material.name, lo, hi, transform[0][12], transform[0][14], object.isInstancedMesh]);
      }
    }
    for (const child of object.children) visit(child, stack);
  }
  visit(root, []);
  return { min, max, triangles, materials, draws, spans };
}

function heightOf(layout, model, stats) {
  const { max, min, spans } = stats;
  const { parts } = layout;
  switch (layout.model ?? model.userData.landmark) {
    case 'miradouro-do-guindaste':
      return max[1] - min[1];
    case 'caldeira-do-faial': {
      const path = parts.tunnel.rings[0];
      const portals = spans.filter(([name, , , , , instanced]) => name.endsWith('.basalt') && !instanced);
      assert.equal(portals.length, 2);
      const portalBases = [path[0][2], path.at(-1)[2]];
      const heights = portals.map(([, , top], i) => top - portalBases[i]);
      assert.ok(Math.abs(heights[0] - heights[1]) < 0.01, 'Portal heights differ');
      return Math.max(...heights);
    }
    case 'farol-da-ribeirinha': {
      const lantern = spans.filter(([name]) => name.endsWith('.red'));
      assert.equal(lantern.length, 1);
      return lantern[0][2] - parts.tower.center[2];
    }
    case 'old-pier':
      return Math.max(...spans.filter(([name]) => name.endsWith('.granite')).map(([, , hi]) => hi));
    case 'lookout':
      return Math.max(...spans.filter(([name]) => name.endsWith('.iron')).map(([, , hi]) => hi));
    case 'algar':
      return Math.max(...spans.filter(([name]) => name.endsWith('.tile')).map(([, , hi]) => hi)) - parts[0].y;
    case 'santa-maria-fort':
      return Math.max(...spans.filter(([name]) => name.endsWith('.tile')).map(([, , hi]) => hi)) -
        parts.find(part => part.role === 'chapel').y;
    case 'portela-mills':
    case 'corvo-mills':
      return max[1] - Math.max(...parts.map(part => part.y));
    case 'sete-lakes':
      return Math.max(...spans.filter(([name]) => name.endsWith('.white')).map(([, lo, hi]) => hi - lo));
    case 'furna': {
      // The shaft shares a basalt mesh with the uphill visitor centre.
      const heights=[];
      for (const mesh of model.levels[0].object.children) {
        if (!mesh.material.name.endsWith('.basalt')) continue;
        const p=mesh.geometry.attributes.position.array;
        for(let i=0;i<p.length;i+=3) if(Math.hypot(p[i],p[i+2])<=4.01) heights.push(p[i+1]);
      }
      return Math.max(...heights)-Math.min(...heights);
    }
    case 'bordoes':
      return Math.max(...spans.filter(([name]) => name.endsWith('.basalt')).map(([, lo, hi]) => hi - lo));
    case 'ferreiro':
    case 'falls':
      return Math.max(...spans.filter(([name]) => name.endsWith('.foam')).map(([, lo, hi]) => hi - lo));
    case 'turbines': {
      const tallest = Math.max(...parts.map(part => part.y + part.height));
      const longest = Math.max(...parts.map(part => part.height));
      return longest + max[1] - tallest;
    }
    case 'faja': {
      // The chapel cross is now batched with the chapel, apart from the houses.
      const heights=[];
      for(const mesh of model.levels[0].object.children) {
        if(!mesh.material.name.endsWith('.basalt')) continue;
        const p=mesh.geometry.attributes.position.array;
        for(let i=0;i<p.length;i+=3) if(Math.hypot(p[i],p[i+2])<=14) heights.push(p[i+1]);
      }
      return Math.max(...heights)-parts[0].y;
    }
    case 'corvo-caldera':
      return Math.max(...spans.filter(([name]) => name.endsWith('.scrub')).map(([, lo, hi]) => hi - lo));
    case 'cable-car':
      return measure(model).max[1]-measure(model).min[1];
    case 'skywalk':
    case 'summit':
    case 'volcano':
      return max[1] - min[1];
    case 'thatch':
      for (const house of model.levels[0].object.children) {
        const top = measure(house).max[1] - house.position.y;
        assert.ok(Math.abs(top - 4.5) <= 0.45);
      }
      return measure(model.levels[0].object.children[0]).max[1] - parts[0].y;
    // The W204 suites measure plume reach and wall height above local ground.
    case 'fumaroles':
    case 'vineyards':
      return undefined;
    case 'sardinha':
      return Math.max(...spans.filter(([name]) => name.endsWith('.tile')).map(([, , hi]) => hi));
    case 'fort-monte-brasil': {
      // The swept wall follows all path grades in a single buffer.
      const highestGrade=Math.max(...parts[1].path.map(p=>p[2]));
      return max[1]-(highestGrade-.6);
    }
    default:
      return max[1];
  }
}

test('unique island entries and exact replacement identities', () => {
  assert.equal(Object.keys(tier1Layouts).length, 37);
  assert.ok(Object.keys(tier2Layouts).length >= 40);
  assert.equal(Object.keys(wave7Layouts).length, 12);
  assert.equal(Object.keys(wave8Layouts).length, 12);
  assert.equal(LANDMARKS.length, 199);
  assert.equal(LANDMARKS.length, Object.keys(layouts).length);
  const allIds = new Set(NATIONAL.map(entry => entry.id));
  const uniqueBuildings = new Set();
  for (const entry of LANDMARKS) {
    const { id, name, lat, lon, zone, radius, rotationDeg, mode, heightRef, heightM, match, osmIds, sourceRefs } = entry;
    assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(!allIds.has(id), id);
    allIds.add(id);
    assert.ok(match.names.includes(name));
    assert.ok([1, 2, 3, 4].includes(zone) && zoneForLonLat(lon, lat) === zone);
    assert.ok(Number.isFinite(radius) && radius > 0);
    assert.ok(Number.isFinite(heightM) && heightM > 0);
    assert.ok(Number.isFinite(rotationDeg) && Math.abs(rotationDeg) <= 180);
    assert.ok(['ground', 'sea'].includes(heightRef));
    assert.equal(mode, osmIds.length ? 'replace' : 'structure');
    for (const osmId of osmIds) {
      assert.ok(Number.isSafeInteger(osmId) && !uniqueBuildings.has(osmId));
      assert.ok(sourceRefs.some(([type, id]) => type === 'b' && id === osmId) || entry.reviewedBuildingIds?.includes(osmId));
      assert.equal(replacementId(osmId), id);
      uniqueBuildings.add(osmId);
    }
  }
  assert.equal(replacementId(0), '');
  assert.equal(cable.axis.filter(node => node.kind === 'pylon').length, 11);
  assert.equal(LANDMARKS.filter(entry => entry.zone === 1 && tier1Layouts[entry.id]).length, 17);
});

for (const entry of LANDMARKS) {
  test(entry.id + ' builds in budget at the reference height for all presets', t => {
    const layout = layouts[entry.id];
    const uNight = { value: 0 }, uWetness = { value: 0 };
    const budget = sets.has(layout.model) ? 120_000 : 60_000;
    let previous = 0;
    for (const quality of presets) {
      const start = performance.now();
      const model = createLandmark(entry.id, {
        THREE, settings: { quality, landmarkPreview: true }, uniforms: { uNight, uWetness },
      });
      const ms = performance.now() - start;
      try {
        assert.equal(model.userData.landmark, entry.id);
        assert.equal(model.rotation.y, 0);
        const stats = measure(model.isLOD ? model.levels[0].object : model);
        assert.ok(stats.triangles > 0 && stats.triangles <= budget, `${quality}: ${stats.triangles}`);
        const materialBudget = {
          'misericordia-de-angra': 5,
          'caldeiras-da-lagoa-das-furnas': 5, 'forte-de-nossa-senhora-do-amparo': 5,
          'fabrica-de-cha-gorreana': 6, 'monte-palace': 7,
          'igreja-matriz-da-ribeira-grande': 5,
        }[entry.id] ?? { 'church-monte': 5, 'madeira-harbour': 6 }[layout.model] ?? 4;
        assert.ok(stats.materials.size > 0 && stats.materials.size <= materialBudget);
        assert.ok(stats.triangles >= previous, `${quality}: lower count than previous preset`);
        previous = stats.triangles;
        const height = w248Layouts[entry.id] ? undefined : heightOf(layout, model, stats);
        if (height !== undefined) assert.ok(Math.abs(height / entry.heightM - 1) <= 0.10,
          `${quality}: height ${height.toFixed(2)} m, reference ${entry.heightM} m ±10%`);
        if (layout.model === 'sete-lakes') {
          const surfaces = stats.spans.filter(([name]) => /\.(?:blue|green)Lake$/.test(name));
          assert.equal(surfaces.length, 2);
          assert.ok(surfaces.every(([, lo, hi]) => lo === hi && Math.abs(lo - 0.10) < 0.001));
        }
        if (quality === 'ultra') {
          t.diagnostic(`${stats.triangles} triangles, ${stats.materials.size} materials, ${stats.draws} draws, ${height?.toFixed(2) ?? 'variable'} m, ${ms.toFixed(2)} ms`);
        }
        for (const material of stats.materials) {
          if (layout.model === 'vineyards' ||
              ['landmarks-ilhas.steam', 'landmarks-ilhas.volcanic-rock'].includes(material.name)) continue;
          const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>',
            fragmentShader: '#include <roughnessmap_fragment>\n#include <emissivemap_fragment>' };
          material.onBeforeCompile(shader);
          assert.equal(shader.uniforms.uLandmarkNight, uNight);
          assert.equal(shader.uniforms.uIslandWetness, uWetness);
          assert.match(shader.fragmentShader, /totalEmissiveRadiance (?:\*=|= vec3\(1\.0, 0\.88, 0\.64\) \*) clamp\(uLandmarkNight/);
        }
      } finally {
        disposeLandmark(model);
      }
    }
  });
}

test('Caldeira do Faial adds gallery terrain only in preview mode at every preset', () => {
  const id = 'caldeira-do-faial';
  for (const quality of presets) {
    const preview = createLandmark(id, { THREE, settings: { quality, landmarkPreview: true } });
    const streamed = createLandmark(id, { THREE, settings: { quality } });
    try {
      const terrainCount = root => root.children.filter(child => child.userData.terrainSurface).length;
      assert.equal(terrainCount(preview), 1, quality);
      assert.equal(terrainCount(streamed), 0, quality);
    } finally {
      disposeLandmark(preview);
      disposeLandmark(streamed);
    }
  }
});

test('the engine loads and places the regional registry and the plugin cleans up its service', async () => {
  const sources = await loadLandmarkSources();
  const externalIds = new Set(sources.filter(source => source && source.createLandmark !== createLandmark)
    .flatMap(source => (source.LANDMARKS ?? []).map(entry => entry.id)));
  const { entries, byTile } = indexLandmarks(sources);
  for (const entry of LANDMARKS) {
    assert.ok(!externalIds.has(entry.id), entry.id);
    const anchor = entries.get(entry.id);
    const [x, y] = entry.id === 'baia-de-camara-de-lobos' ? [-33, -44] : tileOf(0, anchor.e, anchor.n);
    assert.ok(byTile.get(`${entry.zone}/0/${x}/${y}`).some(row => row.id === entry.id));
    assert.equal(anchor.create, createLandmark);
  }
  const ctx = { THREE, services: {} };
  plugin.init(ctx);
  assert.equal(ctx.services[plugin.id].entries, LANDMARKS);
  const result = plugin.selftest(ctx);
  assert.ok(result.ok && result.landmarks === LANDMARKS.length && result.samples === 3 && result.triangles > 0);
  plugin.dispose();
  assert.deepEqual(ctx.services, {});
  assert.throws(() => createLandmark('unknown', { THREE }), RangeError);
});

test('procedural canvases paint deterministic pixels and release all owned textures', t => {
  const canvases = [], textures = [];
  const original = Object.getOwnPropertyDescriptor(globalThis, 'OffscreenCanvas');
  class Canvas {
    constructor(width, height) {
      this.width = width;
      this.height = height;
      this.fills = 0;
      canvases.push(this);
    }

    getContext(type) {
      assert.equal(type, '2d');
      return {
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: image => { this.pixels = image.data; },
        createLinearGradient: () => ({ addColorStop() {} }),
        fillRect: () => { this.fills++; },
        fill: () => { this.fills++; },
        save() {}, restore() {}, rotate() {}, translate() {}, scale() {}, strokeRect() {},
        stroke() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, ellipse() {}, arc() {},
        quadraticCurveTo() {},
      };
    }
  }
  class CanvasTexture {
    constructor(canvas) {
      this.image = canvas;
      textures.push(this);
    }

    dispose() { this.disposed = true; }
  }
  Object.defineProperty(globalThis, 'OffscreenCanvas', { value: Canvas, configurable: true });
  const ctx = { THREE: { ...THREE, CanvasTexture }, settings: { quality: 'high' } };
  try {
    for (const { id } of LANDMARKS) disposeLandmark(createLandmark(id, ctx));
  } finally {
    if (original) Object.defineProperty(globalThis, 'OffscreenCanvas', original);
    else delete globalThis.OffscreenCanvas;
  }
  assert.ok(textures.every(texture => texture.disposed));
  assert.ok(canvases.every(canvas => canvas.pixels || canvas.fills));
  const basalts = textures.filter(texture => texture.name.endsWith('.basalt'));
  assert.ok(basalts.length > 10);
  const basalt = basalts[0].image.pixels;
  assert.deepEqual(basalt, basalts.at(-1).image.pixels);
  assert.ok(new Set(basalt).size > 70);
  const murals = textures.find(texture => texture.name.endsWith('.murals'));
  assert.ok(murals?.image.fills > 20);
  t.diagnostic(`${canvases.length} procedural canvases, ${textures.length} disposed textures`);
});

async function verifySurvey(t, directory, survey) {
  const root = new URL(`../../data/${directory}/`, import.meta.url);
  for (const zone of [1, 2, 3, 4]) {
    try {
      await access(new URL(zone + '/', root));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      t.skip(directory + ' is missing one or more island zones');
      return;
    }
  }
  let total = 0, widestError = 0, outlineError = 0, vertices = 0;
  const turbineIds = new Set(), imperioIds = new Set();
  for (const zone of [1, 2, 3, 4]) {
    const region = LANDMARKS.filter(entry => entry.zone === zone && survey[entry.id]);
    const pending = new Set(region.flatMap(entry => entry.sourceRefs.map(row => row.join(':'))));
    const refs = new Map();
    for await (const record of features(zone, undefined, root)) {
      const key = record.t + ':' + record.id;
      if (pending.delete(key)) refs.set(key, record);
      if (directory === 'features-v2') {
        const [e, n] = centerOf(record);
        const [lon, lat] = unproject(zone, e, n);
        const { tags } = record;
        if (zone === 1 && record.t === 'p' && tags.power === 'generator' &&
            lat > 32.72 && lat < 32.8 && lon > -17.145 && lon < -17.044) {
          turbineIds.add(record.id);
        }
        if (zone === 3 && ['p', 'b', 'a'].includes(record.t) && !tags.highway &&
            lat >= 38.62 && lat <= 38.83 && lon >= -27.43 && lon <= -27.03) {
          const name = (tags.name ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
          if (tags.ref === 'imperios' || /^(imperio(?: |$)|casa do (?:divino )?espirito santo)/.test(name)) {
            imperioIds.add(record.id);
          }
        }
      } else if (!pending.size) {
        break;
      }
    }
    assert.deepEqual([...pending], [], 'Missing OSM records in zone ' + zone);
    for (const entry of region) {
      const center = centerOf(refs.get(entry.sourceRefs[0].join(':')));
      const p = project(zone, entry.lon, entry.lat);
      const distance = Math.hypot(center[0] - p[0], center[1] - p[1]);
      assert.ok(distance < 0.001, entry.id);
      widestError = Math.max(widestError, distance);
      const angle = entry.rotationDeg * Math.PI / 180;
      const c = Math.cos(angle), s = Math.sin(angle);
      for (const [partIndex, ref] of entry.sourceRefs.entries()) {
        const source = refs.get(ref.join(':'));
        const surveyed = survey[entry.id].parts[partIndex];
        const sourcePaths = source.rings ?? (directory === 'features-v2'
          ? source.pts ? [source.pts] : [[[source.x, source.y]]]
          : []);
        const surveyedPaths = surveyed.rings ?? (surveyed.path ? [surveyed.path] : [[[surveyed.x, surveyed.z]]]);
        for (const [ringIndex, ring] of sourcePaths.entries()) {
          for (const [vertex, [e, n]] of ring.entries()) {
            const [x, z] = surveyedPaths[ringIndex][vertex];
            const restored = [center[0] + x * c - z * s, center[1] - x * s - z * c];
            const error = Math.hypot(restored[0] - e, restored[1] - n);
            assert.ok(error < 0.008, entry.id + ': offset vertex');
            outlineError = Math.max(outlineError, error);
            vertices++;
          }
        }
      }
    }
    total += refs.size;
  }
  if (directory === 'features-v2') {
    const mapped = Object.values(tier2Layouts);
    const turbines = mapped.filter(row => row.model === 'turbines').flatMap(row => row.parts.map(part => part.id));
    const imperios = new Set(mapped.filter(row => row.model === 'imperio').flatMap(row => row.parts.map(part => part.id)));
    assert.ok(turbineIds.size >= 50);
    assert.equal(turbines.length, turbineIds.size);
    assert.deepEqual(new Set(turbines), turbineIds);
    assert.ok(imperioIds.size >= 25);
    for (const id of imperioIds) assert.ok(imperios.has(id), 'Missing Terceira império ' + id);
    t.diagnostic(`${turbineIds.size} turbine points and ${imperioIds.size} império features represented`);
  }
  t.diagnostic(`${total} distinct features across four zones, maximum anchor round-off ${(widestError * 1000).toFixed(3)} mm, ${vertices} outline vertices within ${(outlineError * 1000).toFixed(2)} mm`);
}

test('features contains all Tier 1 placements and replacement outlines', t => verifySurvey(t, 'features', tier1Layouts));
test('features-v2 contains all Tier 2 placements and replacement outlines', t => verifySurvey(t, 'features-v2', tier2Layouts));
