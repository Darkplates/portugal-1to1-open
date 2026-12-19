import { SOLAR_KEY, SOLAR_ROW } from './solar-tags.js';

// Exact box-filter integral of a periodic interval. At distance the result
// converges to the same panel coverage over the real terrain or lake.
const FILTER = /* glsl */ `
float solarIntegral(float x, float duty) {
  return floor(x) * duty + clamp(fract(x), 0.0, duty);
}
float solarCoverage(float x, float duty) {
  float span = max(fwidth(x), 0.001);
  return clamp((solarIntegral(x + span * 0.5, duty) - solarIntegral(x - span * 0.5, duty)) / span, 0.0, 1.0);
}
`;

export function createSolarMaterial({ THREE }) {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff, metalness: 0.16, roughness: 0.35,
    // Keep depths within the batch so a pontoon cannot overpaint the panel above it.
    transparent: true, depthWrite: true, side: THREE.DoubleSide, forceSinglePass: true,
  });
  material.name = SOLAR_KEY;
  material.customProgramCacheKey = () => SOLAR_KEY;
  material.onBeforeCompile = shader => {
    shader.vertexShader = `attribute vec3 aSolar;
      varying vec3 vSolar;
      ${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSolar = aSolar;');
    shader.fragmentShader = `varying vec3 vSolar; ${FILTER}\n ${shader.fragmentShader}`
      .replace('#include <color_fragment>', /* glsl */ `
        #include <color_fragment>
        float afloat = step(1.5, vSolar.z);
        float pitch = mix(${SOLAR_ROW.landPitch}, ${SOLAR_ROW.floatPitch}, afloat);
        float width = mix(${SOLAR_ROW.landWidth}, ${SOLAR_ROW.floatWidth}, afloat);
        float rows = solarCoverage(vSolar.y / pitch, width / pitch);
        float modules = solarCoverage(vSolar.x / 1.13 + 0.012, 0.976);
        float cells = solarCoverage(vSolar.x / 0.188, 0.958) * solarCoverage(vSolar.y / 0.19, 0.96);
        float frame = 1.0 - modules;
        float pontoon = step(2.5, vSolar.z);
        vec3 glass = mix(vec3(0.018, 0.032, 0.057), vec3(0.024, 0.044, 0.076), cells);
        vec3 panel = mix(glass, vec3(0.095, 0.115, 0.13), frame * 0.64);
        diffuseColor.rgb *= mix(panel, vec3(0.033, 0.038, 0.041), pontoon);
        diffuseColor.a *= mix(1.0, rows, step(0.5, vSolar.z) * (1.0 - pontoon));
        if (diffuseColor.a < 0.003) discard;
      `);
  };
  return material;
}
