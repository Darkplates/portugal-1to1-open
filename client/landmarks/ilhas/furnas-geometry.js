import { hash32, mulberry32 } from '../../../shared/hash.js';
import { emit } from './mesh.js';
import { createFurnasSteam } from './furnas-steam.js';

const patched = new WeakSet();

function sinter({ positions, uv }, x, y, z, radius, random, sides, height) {
  const rings = [1.01, 1.28, 1.72].map(scale => Array.from({ length: sides }, (_, i) => {
    const angle = i * 2 * Math.PI / sides;
    const width = radius * scale * (0.90 + 0.20 * random());
    const px = Math.cos(angle), pz = Math.sin(angle);
    const east = x + px * width, south = z + pz * width;
    return [east, (height ? height(east, south) : y) + 0.055, south, px * scale, pz * scale];
  }));
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    for (let j = 0; j < rings.length - 1; j++) {
      const a = rings[j][i], b = rings[j][next], c = rings[j + 1][i], d = rings[j + 1][next];
      for (const [px, py, pz, u, v] of [a, b, c, b, d, c]) {
        positions.push(px, py, pz);
        uv.push(u, v);
      }
    }
  }
}

function pool({ positions, uv }, x, y, z, radius, sides) {
  for (let i = 0; i < sides; i++) {
    const a = i * 2 * Math.PI / sides, b = (i + 1) * 2 * Math.PI / sides;
    for (const [u, v] of [[0, 0], [Math.cos(b) * radius, Math.sin(b) * radius],
      [Math.cos(a) * radius, Math.sin(a) * radius]]) {
      positions.push(x + u, y, z + v);
      uv.push(u + x, v + z);
    }
  }
}

export function buildFumaroles(builder, { parts }, entry, tier, ctx, terrainHeight) {
  const vents = [], solids = [], wet = { positions: [], uv: [] }, crust = { positions: [], uv: [] };
  const sides = [24, 14, 8][tier];
  const time = ctx.uniforms?.uTime ?? { value: 0 };
  patchFurnasSurfaces(builder.materials, time);
  for (const [i, part] of parts.slice(1).entries()) {
    const { x, y, z, role } = part;
    const random = mulberry32(hash32(i, Math.round(x * 100), Math.round(z * 100), 5260507550));
    const large = role === 'large', dry = role === 'dry';
    const height = large ? entry.heightM * 0.31 : dry ? 0.32 : 0.57;
    const radius = large ? 3.2 : 0.97 + random() * 0.75;
    // Keep each rim and liquid surface under one transform so they are seated together.
    const vent = new builder.constructor(builder.THREE, builder.materials, role);
    vent.lathe('basalt', 0, 0, 0, [[radius + 0.33, -0.46], [radius + 0.39, height * 0.40],
      [radius + 0.26, height * 0.66], [radius, height * 0.53], [radius - 0.04, height * 0.19]], sides);
    const wetFrom = wet.positions.length;
    if (dry) vent.cylinder('sinter', 0, -0.04, 0, radius, height * 0.21, Math.min(16, sides));
    else pool(wet, x, y + height * 0.31, z, radius + 0.015, sides);
    const solid = vent.finish();
    solid.position.set(x, y, z);
    builder.group.add(solid);
    solids.push({ solid, part, wetFrom, wetTo: wet.positions.length });
    sinter(crust, x, y, z, radius + 0.27, random, sides, terrainHeight);
    vents.push({ x, y: y + height * 0.38, z, height: large ? 17 : dry ? 5.3 : 7 + random() * 6.5,
      radius: large ? 1.9 : 0.78 + random() * 0.4, phase: random() });
  }
  if (!vents.length) return;
  const liquid = emit(builder, 'boiling', wet.positions, wet.uv);
  const ground = emit(builder, 'sinter', crust.positions, crust.uv);
  if (liquid) liquid.name = 'Animated boiling pools';
  ground.name = 'Sulphur and grey sinter';
  const steam = createFurnasSteam(ctx, vents);
  builder.group.add(steam);
  builder.group.userData.seatFumaroles = sample => {
    const waterPosition = liquid?.geometry.attributes.position;
    const offsets = solids.map(({ solid, part, wetFrom, wetTo }) => {
      const height = sample(part.x, part.z);
      solid.position.y = Number.isFinite(height) ? height : part.y;
      const offset = solid.position.y - part.y;
      for (let i = wetFrom + 1; i < wetTo; i += 3) waterPosition.array[i] = wet.positions[i] + offset;
      return offset;
    });
    if (liquid) {
      waterPosition.needsUpdate = true;
      liquid.geometry.computeBoundingSphere?.();
    }
    steam.userData.seatVents(offsets);
    const geometry = ground.geometry, position = geometry.attributes.position;
    for (let i = 0; i < position.array.length; i += 3) {
      const height = sample(position.array[i], position.array[i + 2]);
      position.array[i + 1] = Number.isFinite(height) ? height + 0.055 : crust.positions[i + 1];
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere?.();
  };
}

function patchFurnasSurfaces({ sinter, boiling }, time) {
  for (const [material, bubble] of [[sinter, false], [boiling, true]]) {
    if (patched.has(material)) continue;
    patched.add(material);
    const compile = material.onBeforeCompile;
    material.customProgramCacheKey = () => bubble ? 'furnas-boiling' : 'furnas-sinter';
    material.onBeforeCompile = shader => {
      compile(shader);
      shader.uniforms.uFurnasTime = time;
      shader.vertexShader = 'varying vec2 vFurnasUV;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nvFurnasUV = uv;');
      shader.fragmentShader = /* glsl */ `
        varying vec2 vFurnasUV;
        uniform float uFurnasTime;
        float furnasHash(vec2 q) { return fract(sin(dot(q, vec2(21.241, 53.973))) * 43758.5453); }
      ` + shader.fragmentShader.replace('#include <color_fragment>', bubble ? /* glsl */ `
        #include <color_fragment>
        vec2 p = vFurnasUV * 3.7;
        float seed = furnasHash(floor(p));
        float age = fract(uFurnasTime * (0.60 + seed * 0.86) + seed * 17.0);
        vec2 centre = vec2(0.34 + 0.32 * seed, 0.33 + 0.34 * fract(seed * 13.41));
        float d = length(fract(p) - centre);
        float r = 0.035 + 0.31 * age;
        float ring = 1.0 - smoothstep(0.023, 0.058 + length(fwidth(p)) * 0.15, abs(d - r));
        ring *= (1.0 - age) * smoothstep(0.03, 0.15, age) * step(0.23, seed);
        float ripples = sin(p.x * 2.4 + p.y * 1.3 + sin(p.y * 3.0 - uFurnasTime * 2.0)) * 0.5 + 0.5;
        diffuseColor.rgb *= 0.68 + 0.32 * ripples;
        diffuseColor.rgb += vec3(0.16, 0.15, 0.13) * ring;
      ` : /* glsl */ `
        #include <color_fragment>
        float mineralEdge = length(vFurnasUV) + 0.12 * sin(vFurnasUV.x * 11.0) * sin(vFurnasUV.y * 9.0);
        float grain = furnasHash(floor(vFurnasUV * 114.0));
        float bands = sin(mineralEdge * 26.0 + grain * 2.4) * 0.5 + 0.5;
        vec3 ochre = vec3(0.29, 0.188, 0.057);
        vec3 ash = vec3(0.32, 0.30, 0.25);
        diffuseColor.rgb *= mix(ochre, ash, smoothstep(1.05, 1.62, mineralEdge)) *
          (0.64 + bands * 0.30 + grain * 0.22);
      `);
    };
  }
}
