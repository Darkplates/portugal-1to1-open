import assert from 'node:assert/strict';
import test from 'node:test';
import { createWaterMaterial, WATER_FRAGMENT, WATER_VERTEX } from '../../client/ground/water-material.js';
import { coastGLSL } from '../../client/ocean/atlas.js';

const types = new Set(['void', 'float', 'int', 'vec2', 'vec3', 'vec4', 'mat4', 'sampler2D', 'CoastTile', 'bool']);
const builtins = new Set(`attribute uniform varying if else return const discard break continue for
  abs acos clamp cos dFdx dFdy dot exp exp2 floor fract fwidth length max min mix mod normalize pow reflect sign sin
  smoothstep sqrt step texture2D textureLod texelFetch textureSize ivec2 gl_Position gl_FragColor gl_FrontFacing`.split(/\s+/));

// Small declaration and scope check for these two shaders. Three's injected
// attributes and uniforms enter through the prefix. The browser remains the
// authority on type checking, GLSL chunks, and cross-stage linkage.
function undefinedIdentifiers(source, prefix) {
  const declarationsInSource = new Set([...types, ...Array.from(source.matchAll(/\bstruct\s+(\w+)\s*\{/g), match => match[1])]);
  const tokens = source.replace(/\/\/[^\n]*|^\s*#.*$/gm, '').match(/[A-Za-z_]\w*|\d+(?:\.\d+)?|\S/g) ?? [];
  const scopes = [new Set(prefix)];
  const parameters = new Map();
  const declarations = new Set();
  const missing = new Set();
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === 'struct') {
      i++;
    } else if (token === '{') {
      scopes.push(new Set(parameters.get(i)));
    } else if (token === '}') {
      scopes.pop();
    } else if (declarationsInSource.has(token)) {
      if (tokens[i + 1] === '(') continue; // Constructor expression.
      declarations.add(i + 1);
      if (tokens[i + 2] === '(') {
        const end = tokens.indexOf(')', i + 2);
        const names = [];
        for (let p = i + 3; p < end; p++) {
          if (declarationsInSource.has(tokens[p])) names.push(tokens[p + 1]);
        }
        parameters.set(end + 1, names);
        scopes.at(-1).add(tokens[i + 1]);
        i = end;
      } else {
        let nesting = 0;
        for (let p = i + 2; p < tokens.length && tokens[p] !== ';'; p++) {
          if (tokens[p] === '(') nesting++;
          else if (tokens[p] === ')') nesting--;
          else if (!nesting && tokens[p] === ',') declarations.add(p + 1);
        }
      }
    } else if (declarations.has(i)) {
      scopes.at(-1).add(token);
    } else if (/^[A-Za-z_]/.test(token) && tokens[i - 1] !== '.' && !builtins.has(token) &&
      !scopes.some(scope => scope.has(token))) {
      missing.add(token);
    }
  }
  return [...missing].sort();
}

test('water GLSL identifiers are declared in scope and vertex and fragment inputs agree', () => {
  const vertexPrefix = ['uv', 'position', 'modelMatrix', 'projectionMatrix', 'viewMatrix'];
  const fragmentPrefix = ['cameraPosition', 'coastTile', 'coastOccupancy', 'coastSurfaceOccupancy', 'coastVectorDistance'];
  const fragment = WATER_FRAGMENT.replace(coastGLSL, '');
  assert.deepEqual(undefinedIdentifiers(WATER_VERTEX, vertexPrefix), []);
  assert.deepEqual(undefinedIdentifiers(fragment, fragmentPrefix), []);
  assert.deepEqual(undefinedIdentifiers(fragment.replace('vec3 color = lake ?', 'vec3 broken = lake ?'), fragmentPrefix), ['color']);
  const varyings = source => [...source.matchAll(/varying\s+(\w+)\s+([^;]+);/g)].map(([, type, names]) => [type, names]);
  assert.deepEqual(varyings(WATER_FRAGMENT), varyings(WATER_VERTEX));
});

test('lake water keeps opaque scene depth testing with no coplanar depth bias', () => {
  class ShaderMaterial {
    constructor(properties) { Object.assign(this, properties); }
  }
  const THREE = { ShaderMaterial, Color: class {}, Vector2: class {}, Vector3: class {} };
  const strict = createWaterMaterial({ THREE }, { strictDepth: true });
  assert.equal(strict.depthTest, true);
  assert.equal(strict.polygonOffset, false);
  assert.equal(createWaterMaterial({ THREE }).polygonOffset, true);
  assert.match(strict.fragmentShader, /if \(vectorShore && bank <= 0\.0\) discard;/);
  assert.match(strict.fragmentShader, /fwidth\(bank\)/);
});

test('water binds live sky and ocean textures and releases them when their owners unload', () => {
  class ShaderMaterial {
    constructor(properties) { Object.assign(this, properties); }
  }
  const THREE = { ShaderMaterial, Color: class {}, Vector2: class {}, Vector3: class {} };
  const ctx = { THREE, services: {}, player: { zone: 0 }, uniforms: { uTime: { value: 7 } } };
  const material = createWaterMaterial(ctx);
  const { uniforms } = material;
  material.onBeforeRender();
  assert.equal(uniforms.uWaterSkyView.value, 0);
  assert.equal(uniforms.uGroundOceanMask.value, 0);
  assert.equal(uniforms.uTime, ctx.uniforms.uTime);
  const view = { isTexture: true }, aerial = { isTexture: true };
  Object.assign(ctx.uniforms, { tSkyView: { value: view }, tAerialPerspective: { value: aerial }, uSkyAerialEnabled: { value: 1 } });
  const surfaceMask = Object.fromEntries(['oCoastMap', 'oCoastPages', 'oCoastCorners'].map(name => [name, { value: { name } }]));
  const river = Object.fromEntries(Object.entries(uniforms).filter(([name]) => name.startsWith('uRiver'))
    .map(([name, { value }]) => [name, { value }]));
  river.uRiverTexture.value = { isTexture: true };
  river.uRiverPlanar.value = 1;
  ctx.services.ocean = { surfaceMask, groundRiverUniforms: () => river };
  ctx.player.zone = 1;
  material.onBeforeRender();
  assert.equal(uniforms.tWaterSkyView.value, view);
  assert.equal(uniforms.tGroundAerial.value, aerial);
  assert.equal(uniforms.uWaterSkyView.value, 1);
  assert.equal(uniforms.uGroundAerial.value, 1);
  assert.equal(uniforms.uGroundZone.value, 1);
  assert.equal(uniforms.uGroundOceanMask.value, 1);
  assert.equal(uniforms.oCoastPages.value, surfaceMask.oCoastPages.value);
  assert.equal(uniforms.uRiverTexture.value, river.uRiverTexture.value);
  assert.equal(uniforms.uRiverPlanar.value, 1);
  ctx.services.ocean.groundRiverUniforms = () => null;
  material.onBeforeRender();
  assert.equal(uniforms.uRiverPlanar.value, 0);
  assert.equal(uniforms.uRiverTexture.value, null);
  const lake = { uLakePlane: { value: [259.5, 9, 1] }, uRiverTexture: { value: { isTexture: true } } };
  const camera = {};
  ctx.services.ocean.groundLakeUniforms = (_renderer, _scene, view) => view === camera ? lake : null;
  material.onBeforeRender(null, null, camera);
  assert.equal(uniforms.uLakePlane.value, lake.uLakePlane.value);
  assert.equal(uniforms.uRiverTexture.value, lake.uRiverTexture.value);
  material.onBeforeRender(null, null, {});
  assert.deepEqual(Array.from(uniforms.uLakePlane.value), [0, 0, 0]);
  assert.equal(uniforms.uRiverTexture.value, null);
  ctx.uniforms.uSkyAerialEnabled.value = 0;
  material.onBeforeRender();
  assert.equal(uniforms.uGroundAerial.value, 0);
  ctx.uniforms.tSkyView.value = null;
  delete ctx.services.ocean;
  material.onBeforeRender();
  assert.equal(uniforms.uWaterSkyView.value, 0);
  assert.equal(uniforms.tWaterSkyView.value, null);
  assert.equal(uniforms.uGroundOceanMask.value, 0);
  assert.equal(uniforms.oCoastPages.value, null);
});
