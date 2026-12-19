import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { ARCH, STYLE } from '../../shared/enums.js';
import * as glazing from '../../client/buildings/glazing.js';
import { auditThree, standardShader } from '../../client/render/program-audit.mjs';

const threeHook = registerHooks({resolve(specifier, context, next) {
  return specifier === 'three' ? {url: 'data:text/javascript,export%20%7B%7D', shortCircuit: true} : next(specifier, context);
}});
const {createBuildingMaterials} = await import('../../client/buildings/materials.js');
threeHook.deregister();
const renderer = {capabilities: {getMaxAnisotropy: () => 16}};

function facade(quality, key = 'bld.facade') {
  const {[key]: material} = createBuildingMaterials({THREE: auditThree, settings: {quality}, renderer});
  const shader = standardShader();
  material.onBeforeCompile(shader);
  return {material, shader};
}

// Keeps only the lines a GLSL preprocessor would keep for the given defines.
// Understands #ifdef, #ifndef, #else and #endif on the names it is told about,
// and an #if that opens with defined( NAME ) && for a name that is off; every
// other conditional counts as taken on both sides.
function active(source, defined) {
  const stack = [];
  const kept = [];
  for (const line of source.split('\n')) {
    const directive = line.match(/^\s*#\s*(ifdef|ifndef|if|elif|else|endif)\b\s*(\w+)?/);
    if (!directive) {
      if (stack.every(frame => frame.live)) kept.push(line);
      continue;
    }
    const [, kind, name] = directive;
    if (kind === 'ifdef' || kind === 'ifndef') {
      const known = name in defined;
      stack.push({known, live: known ? defined[name] === (kind === 'ifdef') : true});
    } else if (kind === 'if') {
      const lead = line.match(/#\s*if\s+defined\s*\(\s*(\w+)\s*\)\s*(?:&&|$)/)?.[1];
      const off = lead in defined && !defined[lead];
      stack.push({known: off, live: !off});
    }
    else if (kind === 'else') { const top = stack.at(-1); if (top.known) top.live = !top.live; }
    else if (kind === 'endif') stack.pop();
  }
  assert.equal(stack.length, 0, 'unbalanced preprocessor conditionals');
  return kept.join('\n');
}

test('only High and Ultra compile the glazing tier, and Low and Medium keep none of its code live', () => {
  for (const quality of ['low', 'medium', 'high', 'ultra']) {
    const {material, shader} = facade(quality);
    const rich = quality === 'high' || quality === 'ultra';
    const define = /^#define BLD_GLAZING$/m;
    assert.equal(define.test(shader.fragmentShader), rich, quality);
    assert.equal(define.test(shader.vertexShader), rich, quality);
    assert.equal(/:glazing/.test(material.customProgramCacheKey()), rich, quality);
    // The wall program never takes the curtain walls' mirror coat.
    assert.doesNotMatch(shader.fragmentShader, /^#define BLD_CURTAIN_MIRROR$/m, quality);
    const fragment = active(shader.fragmentShader, {BLD_GLAZING: rich, BLD_CURTAIN_MIRROR: false});
    const vertex = active(shader.vertexShader, {BLD_GLAZING: rich});
    // Every fragment name the tier introduces starts with bldGlaze, uBldGlaze or
    // dress; the vertex stage only feeds it the eye and the wall normal.
    assert.equal(/\bu?[bB]ldGlaze\w*|\bdress[A-Z]\w*/.test(fragment), rich, `${quality} fragment`);
    assert.equal(/\bvBld(?:Eye|Out)\b/.test(fragment), rich, `${quality} fragment varyings`);
    assert.equal(/\bvBld(?:Eye|Out)\b/.test(vertex), rich, `${quality} vertex`);
  }
});

test('glazing shader text declares no name that GLSL ES 3.00 reserves or that hides a builtin', () => {
  const reserved = new Set(`active asm attribute cast class common default double dvec2 dvec3 dvec4 enum extern
    external filter fixed fvec2 fvec3 fvec4 goto half hvec2 hvec3 hvec4 iimage2D image2D inline input interface
    long namespace noinline output packed partition public resource sample sampler1D short sizeof static superp
    switch template this typedef union unsigned using varying volatile`.split(/\s+/));
  const builtins = new Set(`abs acos all any asin atan ceil clamp cos cross degrees determinant distance dot equal
    exp exp2 faceforward floor fract inverse inversesqrt length log log2 matrixCompMult max min mix mod modf
    normalize not outerProduct pow radians reflect refract round sign sin sinh smoothstep sqrt step tan tanh
    texture transpose trunc`.split(/\s+/));
  const dress = glazing.glazingDress({ARCH, STYLE, RELIEF_BACK: 16384});
  const sources = {
    glazingVertexPars: glazing.glazingVertexPars, glazingVertex: glazing.glazingVertex,
    glazingFunctions: glazing.glazingFunctions, glazingNormal: glazing.glazingNormal,
    glazingDress: dress, glazingCover: glazing.glazingCover, glazingWeight: glazing.glazingWeight,
    glazingNight: glazing.glazingNight, glazingFront: glazing.glazingFront, glazingRoughness: glazing.glazingRoughness,
    glazingSurface: glazing.glazingSurface('w', ''), glazingReflection: glazing.glazingReflection('w'),
    glazingOpaque: glazing.glazingOpaque('w'),
  };
  const declaration = /\b(?:(?:const|in|out|inout|uniform|flat)\s+)*(?:float|int|bool|uint|[biu]?vec[234]|mat[234]|sampler\w+)\s+(\w+)(?:\s*,\s*(\w+))*/g;
  let seen = 0;
  for (const [label, source] of Object.entries(sources)) {
    assert.equal(typeof source, 'string', label);
    const code = source.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const match of code.matchAll(declaration)) {
      // A declaration list: split it again so every declared name is checked.
      const names = match[0].replace(/^.*?(?:float|int|bool|uint|[biu]?vec[234]|mat[234]|sampler\w+)\s+/, '').split(/\s*,\s*/);
      for (const name of names) {
        seen++;
        assert.ok(!reserved.has(name), `${label} declares the reserved word "${name}"`);
        assert.ok(!builtins.has(name), `${label} declares "${name}", which hides a builtin`);
      }
    }
  }
  assert.ok(seen > 200, `expected to scan the tier's declarations, saw ${seen}`);
});

test('street doors and shopfronts belong to the glazing tier and leave the wall program untouched otherwise', () => {
  const dress = glazing.glazingDress({ARCH, STYLE, RELIEF_BACK: 16384});
  for (const name of ['bldGlazeDoor', 'bldGlazeShop', 'bldGlazeStore', 'bldGlazeShopTone']) {
    assert.match(glazing.glazingFunctions, new RegExp(`\\b${name}\\s*\\(`), name);
  }
  assert.match(dress, /\bbldGlazeDoor\s*\(/);
  assert.match(dress, /\bbldGlazeStore\s*\(/);
  // The sign board is drawn once, by the tier, and only over a shop.
  assert.equal(dress.match(/\bif \(signBoard\)/g)?.length, 1);
  const {shader} = facade('high');
  const live = active(shader.fragmentShader, {BLD_GLAZING: true});
  assert.match(live, /bool signBoard = shop && !arcade/);
  assert.doesNotMatch(live, /paint = mix\(paint, frame \* 0\.72, fascia\)/);
  const plain = active(facade('medium').shader.fragmentShader, {BLD_GLAZING: false});
  assert.match(plain, /paint = mix\(paint, frame \* 0\.72, fascia\)/);
  assert.doesNotMatch(plain, /signBoard/);
});

test('a pane marks itself for the reflections pass after the opaque output, on the glazing tier only', async () => {
  const {GLASS_MIRROR} = await import('../../client/render/gloss.js');
  assert.equal(glazing.GLAZING_F0, GLASS_MIRROR.f0);
  assert.equal(glazing.GLAZING_ROUGHNESS, GLASS_MIRROR.roughness);
  const marker = /gl_FragColor\.a = -1\.0 - clamp\(bldMirrored, 0\.0, 1\.0\);/;
  for (const quality of ['low', 'medium', 'high', 'ultra']) {
    const rich = quality === 'high' || quality === 'ultra';
    const source = facade(quality).shader.fragmentShader;
    const live = active(source, {BLD_GLAZING: rich});
    assert.equal(marker.test(live), rich, quality);
    if (!rich) continue;
    // The marker must follow the opaque output (which writes the roughness ramp into alpha) and only run for a
    // pixel that is mostly glass, while the scene is drawn for a frame that will trace reflections.
    assert.ok(source.indexOf('#include <opaque_fragment>') < source.search(marker), quality);
    assert.match(live, /if \(uSsrOn > 0\.5 && clamp\(bld\.glazing, 0\.0, 1\.0\) > 0\.5\)/);
    assert.match(live, /dot\(reflectedLight\.indirectSpecular, bldLuma\) \/ max\(dot\(gl_FragColor\.rgb, bldLuma\), 1e-4\)/);
    // Glass still leaves the roughness ramp, so the generic delta is never added on top of the swap.
    assert.match(live, /material\.roughness = mix\(material\.roughness, 1\.0, clamp\(bld\.glazing, 0\.0, 1\.0\)\);/);
  }
});

test('curtain walls take the mirror coat on High and Ultra only, and keep their satin glass below', async () => {
  const {CURTAIN_MIRROR, curtainMirrorSurface} = await import('../../client/buildings/curtain-mirror.js');
  assert.match(curtainMirrorSurface, /material\.specularF90 = mix\(material\.specularF90, 1\.0, bldPane\);/);
  assert.ok(CURTAIN_MIRROR.roughness < 0.1 && CURTAIN_MIRROR.f0 > 0.2 && CURTAIN_MIRROR.f0 < 0.6);
  for (const quality of ['low', 'medium', 'high', 'ultra']) {
    const rich = quality === 'high' || quality === 'ultra';
    const {material, shader} = facade(quality, 'bld.glass');
    assert.equal(/^#define BLD_CURTAIN_MIRROR$/m.test(shader.fragmentShader), rich, quality);
    assert.equal(/:mirror$/.test(material.customProgramCacheKey()), rich, quality);
    // The base material is the same satin glass on every tier; the coat is shader-side.
    assert.equal(material.roughness, 0.27);
    assert.equal(material.metalness, 0.23);
    assert.doesNotMatch(shader.fragmentShader, /^#define BLD_GLAZING$/m, quality);
    const live = active(shader.fragmentShader, {BLD_CURTAIN_MIRROR: rich, BLD_GLAZING: false});
    assert.equal(/\bbldCurtain\w+|\bbldPane\w*/.test(live), rich, `${quality} mirror code`);
    if (!rich) continue;
    // Only a coated tower pane is a mirror: shop glass on the same material keeps a zero coat.
    assert.match(live, /float bldCurtainCoat = 0\.0;/);
    assert.match(live, /bldCurtainCoat = 1\.0;/);
    // The coat tilts the pane normal and marks the pane after the opaque output.
    const source = shader.fragmentShader;
    assert.ok(source.indexOf('#include <opaque_fragment>') < source.indexOf('gl_FragColor.a = -1.0 - clamp(bldPaneMirrored, 0.0, 1.0);'));
    assert.match(live, /normal = normalize\(normal \+ bldPaneSide \* inversesqrt\(bldPaneFlat\) \* bldLean\.x \+ bldPaneUp \* bldLean\.y\);/);
  }
});

test('a moulded door panel steps inward through abutting bands, and every street door is one of four makes', () => {
  const source = glazing.glazingFunctions;
  assert.match(source, /float bldGlazePanel\(vec2 at, vec2 reach, vec2 fp, out vec2 slope\)/);
  const bands = [...source.matchAll(/float (quirk|ogee|margin|bevel) = bldLine\(e - ([0-9.]+) \* s, ([0-9.]+) \* s, f\);/g)]
    .map(([, name, centre, half]) => ({name, from: Number(centre) - Number(half), to: Number(centre) + Number(half)}));
  assert.deepEqual(bands.map(band => band.name), ['quirk', 'ogee', 'margin', 'bevel']);
  let inward = 0;
  for (const band of bands) {
    assert.ok(Math.abs(band.from - inward) < 1e-9, `${band.name} starts where the band before it ends`);
    assert.ok(band.to > band.from, band.name);
    inward = band.to;
  }
  const field = /float field = bldLess\(([0-9.]+) \* s, e, f\);/.exec(source);
  assert.ok(field && Math.abs(Number(field[1]) - inward) < 1e-9, 'the raised field starts where the bevel ends');
  // The moulding leans to the middle of the panel and the bevel away from it, in the shading and in the normal.
  assert.match(source, /vec2 lean = \(bevel - ogee\) \* side;\s*slope = inside \* lean \* [0-9.]+;/);
  // Glazed, boarded, three panels or two: each make is reachable and the door calls the panel for the last two.
  const glazed = Number(/bool glazed = h2 < ([0-9.]+);/.exec(source)[1]);
  const boarded = Number(/bool boarded = !glazed && make < ([0-9.]+);/.exec(source)[1]);
  const three = Number(/bool threeRows = !glazed && !boarded && make < ([0-9.]+);/.exec(source)[1]);
  assert.ok(glazed > 0 && glazed < 1 && boarded > 0 && boarded < three && three < 1);
  assert.match(source, /colour \*= bldGlazePanel\(at, reach, fp, tilt\);/);
  // Fittings stay off the glass of a glazed leaf and off the hatch of a boarded one.
  assert.match(source, /if \(!glazed && !wicket && bldHash\(vec2\(id, [0-9.]+\)\) < [0-9.]+\)/);
});
