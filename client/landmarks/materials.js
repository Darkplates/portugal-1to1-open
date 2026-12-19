import { acquireLandmarkTexture, makeTextureCanvas, mipmappedLandmarkTexture, stoneMipmaps } from './stone-texture.js';

const PALETTES = {
  lioz:       { color: 0xe7d3b6, texture: 'lioz', flood: 0.29 },
  granite:    { color: 0x9b9185, texture: 'granite', flood: 0.25 },
  mourosGranite: { color: 0x756f64, texture: 'granite', flood: 0.21 },
  concrete:   { color: 0xcac6ba, texture: 'lioz', flood: 0.23 },
  bridgePavement: { color: 0x535350, roughness: 0.96, flood: 0.035 },
  white:      { color: 0xf2eee3, flood: 0.27 },
  sandstone:  { color: 0xc4a97e, texture: 'lioz', flood: 0.27 },
  limestone:  { color: 0xc8b28c, texture: 'lioz', flood: 0.24 },
  weatheredLimestone: { color: 0x8e877a, texture: 'lioz', flood: 0.17 },
  marble:     { color: 0xedddc9, texture: 'lioz', flood: 0.22 },
  tile:       { color: 0xc37153, texture: 'terracotta', flood: 0.09, roof: true },
  dark:       { color: 0x241e1a, flood: 0.035 },
  glass:      { color: 0x436173, metalness: 0.26, roughness: 0.28, flood: 0.17 },
  iron:       { color: 0x4d5552, metalness: 0.48, flood: 0.13 },
  bronze:     { color: 0x3c5143, metalness: 0.49, flood: 0.19 },
  red:        { color: 0xb54b3d, metalness: 0.26, flood: 0.17 },
  cable:      { color: 0x939e9e, metalness: 0.42, flood: 0.06 },
  gold:       { color: 0xc4a556, metalness: 0.52, flood: 0.24 },
  yellow:     { color: 0xf2c04b, texture: 'lioz', flood: 0.25 },
  penaRed:    { color: 0xc35f59, texture: 'lioz', flood: 0.27 },
  azulejo:    { color: 0xffffff, texture: 'azulejo', flood: 0.18 },
  lighthouseRed: { color: 0xbd4739, texture: 'terracotta', flood: 0.12 },
};

function paintTerracotta(ctx, size) {
  const pitch = size / 8;
  ctx.fillStyle = '#b6a19a';
  ctx.fillRect(0, 0, size, size);
  for (let row = 0; row < 8; row++) {
    for (let column = -1; column < 8; column++) {
      const x = (column + (row % 2) / 2) * pitch;
      const y = row * pitch;
      const shade = ctx.createLinearGradient(x, y, x + pitch, y);
      shade.addColorStop(0, '#988481');
      shade.addColorStop(0.35, '#e9d8d1');
      shade.addColorStop(0.76, '#c6b3ae');
      shade.addColorStop(1, '#7f6967');
      ctx.fillStyle = shade;
      ctx.fillRect(x, y + 1, pitch - 1, pitch - 2);
    }
  }
}

function paintAzulejo(ctx, size) {
  const pitch = size / 4;
  ctx.fillStyle = '#d1c9b8';
  ctx.fillRect(0, 0, size, size);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      ctx.save();
      ctx.translate((col + 0.5) * pitch, (row + 0.5) * pitch);
      ctx.fillStyle = '#f2eee0';
      ctx.fillRect(-15.5, -15.5, 31, 31);
      ctx.strokeStyle = '#42649b';
      ctx.lineWidth = 1.15;
      ctx.strokeRect(-13.5, -13.5, 27, 27);
      for (let petal = 0; petal < 4; petal++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.ellipse(6, 0, 6, 2.8, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(12, 12);
        ctx.quadraticCurveTo(5, 12, 12, 5);
        ctx.stroke();
      }
      ctx.fillStyle = '#234984';
      ctx.beginPath();
      ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

function canvasTexture(THREE, kind, size, anisotropy) {
  const canvas = makeTextureCanvas(size);
  const ctx = canvas?.getContext('2d');
  if (!ctx) return null;
  if (kind === 'azulejo') paintAzulejo(ctx, size);
  else if (kind === 'terracotta') paintTerracotta(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.name = 'landmark.' + kind;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = anisotropy;
  return texture;
}

const floodOrigins = new WeakMap();
const DEFAULT_REACH = 13;
const POOL_SPACING = 12;
const HEIGHT_SCALE = 0.32;
const POOL_FILL = 0.16;
const GAIN = 1.35;
const GRAZING_SHARE = 0.12;
const GRAZING_AXIS = [0.8, 0.6];
export const FLOODLIGHT_FOOTING_ATTRIBUTE = 'aLandmarkFooting';

export function floodlightFalloff(height, reach = DEFAULT_REACH) {
  const h = Math.max(0, height) / reach;
  return 1 / (1 + h * h);
}

function smoothstep(low, high, value) {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

/** CPU reference for the two scalar weights applied to the stone albedo. */
export function floodlightWeights(station, height, normal, night, reach = DEFAULT_REACH, metresPerPixel = 0, roof = false) {
  if (!(night > 0)) return { fill: 0, direct: 0 };
  const [nx, up, nz] = normal;
  const phase = station / POOL_SPACING + 0.5;
  const pool = 1 - smoothstep(0, 0.5, Math.abs(phase - Math.floor(phase) - 0.5));
  const filtered = pool + (0.5 - pool) * smoothstep(POOL_SPACING / 8, POOL_SPACING / 2, metresPerPixel);
  const incidence = Math.min(roof ? GRAZING_SHARE : 1,
    1 - (1 - GRAZING_SHARE) * smoothstep(0.12, 0.93, Math.abs(up)));
  const grazing = incidence * (0.76 + 0.24 * (nx * GRAZING_AXIS[0] + nz * GRAZING_AXIS[1]));
  const light = GAIN * grazing * floodlightFalloff(height, reach * HEIGHT_SCALE) * Math.min(1, night);
  return { fill: light * POOL_FILL, direct: light * (1 - POOL_FILL) * filtered };
}

export function bindFloodlightOrigin(mesh, root) {
  const datum = floodOrigins.get(mesh.material);
  if (!datum) return;
  const before = mesh.onBeforeRender;
  mesh.onBeforeRender = function (...args) {
    const world = root.matrixWorld.elements;
    datum.base.value = world[13];
    datum.origin.value.x = world[12];
    datum.origin.value.y = world[14];
    before?.apply(this, args);
  };
}

/** Install the same flood shader on a standard material with an authored palette. */
export function patchLandmarkFloodlight(material, uNight, { reach = DEFAULT_REACH, roof = false, monument } = {}) {
  // A single shared program variant for the scheduled national monuments.
  if (monument) material.defines = { ...material.defines, LANDMARK_UPLIGHT: 1 };
  const datum = { base: { value: 0 }, origin: { value: { x: 0, y: 0 } } };
  floodOrigins.set(material, datum);
  material.defaultAttributeValues = { ...material.defaultAttributeValues, [FLOODLIGHT_FOOTING_ATTRIBUTE]: [0] };
  material.onBeforeCompile = shader => {
    shader.uniforms.uLandmarkNight = uNight;
    shader.uniforms.uLandmarkBase = datum.base;
    shader.uniforms.uLandmarkOrigin = datum.origin;
    shader.uniforms.uLandmarkReach = { value: reach };
    shader.uniforms.uLandmarkFlood = { value: material.emissiveIntensity };
    shader.uniforms.uLandmarkMaxIncidence = { value: roof ? GRAZING_SHARE : 1 };
    if (monument) {
      shader.uniforms.uMonumentSchedule = monument.schedule;
      shader.uniforms.uMonumentBand = { value: monument.band };
      shader.uniforms.uMonumentCentres = { value: monument.centres };
      shader.uniforms.uMonumentRadius = { value: monument.radius };
      shader.uniforms.uMonumentGain = { value: monument.gain };
      shader.uniforms.uMonumentWash = { value: monument.wash };
    }
    if (shader.vertexShader) shader.vertexShader = `uniform float uLandmarkBase;
      uniform vec2 uLandmarkOrigin;
      attribute float ${FLOODLIGHT_FOOTING_ATTRIBUTE};
      varying vec3 vLandmarkPosition;
      ` +
      shader.vertexShader.replace('#include <project_vertex>', `
        #include <project_vertex>
        vec4 landmarkPosition = vec4(transformed, 1.0);
        float landmarkFooting = ${FLOODLIGHT_FOOTING_ATTRIBUTE};
        #ifdef USE_BATCHING
          landmarkPosition = batchingMatrix * landmarkPosition;
        #endif
        #ifdef USE_INSTANCING
          // Upright full-height boxes can follow the grade of an individual wall bay.
          landmarkFooting = 0.0;
          if (${FLOODLIGHT_FOOTING_ATTRIBUTE} > 0.0 && instanceMatrix[1].y >= 2.5 &&
              abs(instanceMatrix[0].y) + abs(instanceMatrix[2].y) < 0.001) {
            landmarkFooting = min(0.0, instanceMatrix[3].y - 0.5 * instanceMatrix[1].y);
          }
          landmarkPosition = instanceMatrix * landmarkPosition;
        #endif
        vLandmarkPosition = (modelMatrix * landmarkPosition).xyz
          - vec3(uLandmarkOrigin.x, uLandmarkBase + landmarkFooting, uLandmarkOrigin.y);
      `);
    shader.fragmentShader = `uniform float uLandmarkNight, uLandmarkReach, uLandmarkFlood, uLandmarkMaxIncidence;
      #ifdef LANDMARK_UPLIGHT
        uniform vec4 uMonumentBand, uMonumentCentres;
        uniform vec2 uMonumentWash;
        uniform float uMonumentRadius, uMonumentSchedule, uMonumentGain;
      #endif
      varying vec3 vLandmarkPosition;
      ${shader.fragmentShader}`.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      totalEmissiveRadiance = vec3(0.0);
      if (uLandmarkNight > 0.0 && uLandmarkFlood > 0.0
        #ifdef LANDMARK_UPLIGHT
          && uMonumentSchedule > 0.0
        #endif
      ) {
        vec3 landmarkNormal = (vec4(normal, 0.0) * viewMatrix).xyz;
        vec2 horizontal = landmarkNormal.xz;
        vec2 tangent = vec2(horizontal.y, -horizontal.x) / max(length(horizontal), 0.01);
        float station = dot(vLandmarkPosition.xz, tangent);
        float phase = fract(station / ${POOL_SPACING.toFixed(1)} + 0.5) - 0.5;
        float pool = 1.0 - smoothstep(0.0, 0.5, abs(phase));
        // Filter in unwrapped metres so adjacent pools meet without a derivative seam.
        pool = mix(pool, 0.5, smoothstep(${POOL_SPACING / 8}, ${(POOL_SPACING / 2).toFixed(1)}, fwidth(station)));
        float heightRatio = max(0.0, vLandmarkPosition.y) / (uLandmarkReach * ${HEIGHT_SCALE});
        float incidence = min(uLandmarkMaxIncidence,
          1.0 - ${(1 - GRAZING_SHARE).toFixed(2)} * smoothstep(0.12, 0.93, abs(landmarkNormal.y)));
        float grazing = incidence * (0.76 + 0.24 * dot(horizontal, vec2(${GRAZING_AXIS.join(', ')})));
        float irradiance = uLandmarkFlood * ${GAIN} * grazing / (1.0 + heightRatio * heightRatio);
        vec3 fill = diffuseColor.rgb * vec3(1.0, 0.51, 0.22);
        vec3 direct = diffuseColor.rgb * vec3(1.0, 0.44, 0.15);
        totalEmissiveRadiance = irradiance * mix(direct * pool, fill, ${POOL_FILL});
        #ifdef LANDMARK_UPLIGHT
          // Overlapping washes from the footing and the upper gallery.
          float y = max(vLandmarkPosition.y, 0.0);
          float lower = y / uMonumentWash.x;
          float upper = (y - uMonumentBand.x) / (uMonumentBand.y - uMonumentBand.x);
          float wash = 0.84 / (1.0 + lower * lower)
            + smoothstep(-0.25, 0.05, upper) / (1.0 + 1.4 * upper * upper);
          float bell = smoothstep(uMonumentBand.z - 0.4, uMonumentBand.z + 0.4, y)
            * (1.0 - smoothstep(uMonumentBand.w - 0.4, uMonumentBand.w + 0.4, y));
          vec2 chamber = vLandmarkPosition.xz;
          float rangeToBell = min(distance(chamber, uMonumentCentres.xy), distance(chamber, uMonumentCentres.zw));
          bell *= 1.0 - smoothstep(uMonumentRadius - 0.6, uMonumentRadius + 0.6, rangeToBell);
          vec3 warm = diffuseColor.rgb * vec3(1.0, 0.63, 0.32);
          totalEmissiveRadiance += grazing * (warm * wash * mix(uMonumentWash.y, 1.0, pool)
            * uMonumentGain * uLandmarkFlood + bell * vec3(0.52, 0.235, 0.065));
          totalEmissiveRadiance *= uMonumentSchedule;
        #endif
      }
      totalEmissiveRadiance *= clamp(uLandmarkNight, 0.0, 1.0);`,
    );
  };
}

export function makeMaterials(THREE, palette, uNight = { value: 0 }, { reach = DEFAULT_REACH, roof, sharedMaps = false, monument } = {}) {
  return Object.fromEntries(palette.map(name => {
    const spec = PALETTES[name];
    const kind = spec.texture;
    const stone = kind === 'lioz' || kind === 'granite';
    const size = 128, anisotropy = stone ? 8 : 4;
    const createMap = () => stone
      ? mipmappedLandmarkTexture(THREE, 'landmark.' + kind, stoneMipmaps(kind, size), anisotropy)
      : canvasTexture(THREE, kind, size, anisotropy);
    const lease = kind && sharedMaps ? acquireLandmarkTexture(THREE, kind, size, anisotropy, createMap) : null;
    const material = new THREE.MeshStandardMaterial({
      name: 'landmark.' + name,
      color: spec.color,
      map: sharedMaps ? lease?.texture ?? null : kind ? createMap() : null,
      roughness: spec.roughness ?? 0.82,
      metalness: spec.metalness ?? 0,
      emissiveIntensity: spec.flood,
    });
    if (lease) {
      const dispose = material.dispose.bind(material);
      material.dispose = () => {
        lease.release();
        dispose();
      };
    }
    patchLandmarkFloodlight(material, uNight, { reach, roof: roof ?? spec.roof, monument });
    return [name, material];
  }));
}
