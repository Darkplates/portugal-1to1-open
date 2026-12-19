const surface = /* glsl */ `
float summitHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float summitNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = smoothstep(vec3(0.0), vec3(1.0), fract(p));
  vec4 a = vec4(summitHash(i), summitHash(i + vec3(0, 1, 0)),
    summitHash(i + vec3(0, 0, 1)), summitHash(i + vec3(0, 1, 1)));
  vec4 b = vec4(summitHash(i + vec3(1, 0, 0)), summitHash(i + vec3(1, 1, 0)),
    summitHash(i + vec3(1, 0, 1)), summitHash(i + vec3(1, 1, 1)));
  vec4 s = mix(a, b, f.x);
  return mix(mix(s.x, s.y, f.y), mix(s.z, s.w, f.y), f.z);
}
float summitGrain(vec3 p, float pixel, float frequency) {
  float band = 1.0 - smoothstep(0.24, 0.95, pixel * frequency);
  return mix(0.5, summitNoise(p * frequency), band);
}
`;

/** Uncoursed volcanic rock in a fixed metric frame, independent of the floating origin. */
export function createSummitMaterial({ THREE, uniforms }, offset = [0, 0, 0], feathered = false) {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.97, transparent: feathered, depthWrite: !feathered,
    polygonOffset: feathered, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  material.name = 'landmarks-ilhas.volcanic-rock';
  material.customProgramCacheKey = () => feathered ? 'piquinho-rock-feathered' : 'piquinho-rock';
  const wetness = uniforms?.uWetness ?? { value: 0 };
  const varying = 'varying vec3 vSummitPosition;\n' +
    (feathered ? 'varying float vSummitWeight;\n' : '');
  material.onBeforeCompile = shader => {
    shader.uniforms.uSummitOffset = { value: offset };
    shader.uniforms.uSummitWetness = wetness;
    shader.vertexShader = varying + 'uniform vec3 uSummitOffset;\n' +
      (feathered ? 'attribute float aSummitWeight;\n' : '') +
      shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec4 summitVertex = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          summitVertex = instanceMatrix * summitVertex;
        #endif
        vSummitPosition = summitVertex.xyz + uSummitOffset;
        ${feathered ? 'vSummitWeight = aSummitWeight;' : ''}
      `);
    shader.fragmentShader = varying + 'uniform float uSummitWetness;\n' + surface + shader.fragmentShader
      .replace('#include <color_fragment>', /* glsl */ `
        #include <color_fragment>
        vec3 summitP = vSummitPosition;
        float summitPixel = max(length(dFdx(summitP)), length(dFdy(summitP)));
        float summitLapilli = summitGrain(summitP, summitPixel, 4.8);
        float summitPores = summitGrain(summitP + 21.3, summitPixel, 23.0);
        float summitClinker = summitGrain(summitP + 9.7, summitPixel, 1.45);
        float summitFlow = summitGrain(summitP * vec3(1.0, 0.51, 1.16), summitPixel, 0.11);
        float summitOxide = smoothstep(0.49, 0.73, 0.62 * summitGrain(summitP, summitPixel, 0.042)
          + 0.26 * summitFlow + 0.12 * summitClinker);
        vec3 summitBasalt = vec3(0.075, 0.070, 0.065);
        vec3 summitScoria = vec3(0.191, 0.087, 0.051);
        vec3 summitRock = mix(summitBasalt, summitScoria, summitOxide);
        summitRock *= (0.71 + 0.43 * summitClinker + 0.25 * summitLapilli) *
          (0.83 + 0.32 * summitPores) * (0.80 + 0.42 * summitFlow);
        float summitLichen = 0.40 * smoothstep(0.68, 0.82, summitGrain(summitP + 43.1, summitPixel, 1.9)) *
          smoothstep(0.63, 0.82, summitGrain(summitP - 19.2, summitPixel, 0.19));
        diffuseColor.rgb *= mix(summitRock, vec3(0.23, 0.22, 0.155), summitLichen) *
          mix(1.0, 0.73, clamp(uSummitWetness, 0.0, 1.0));
        ${feathered ? 'diffuseColor.a *= clamp(vSummitWeight, 0.0, 1.0);' : ''}
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor *= mix(1.0, 0.76, clamp(uSummitWetness, 0.0, 1.0));
      `)
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        #include <normal_fragment_maps>
        float summitRelief = 0.046 * summitClinker + 0.018 * summitLapilli + 0.003 * summitPores;
        vec3 summitDx = dFdx(-vViewPosition);
        vec3 summitDy = dFdy(-vViewPosition);
        vec3 summitT = cross(summitDy, normal);
        vec3 summitB = cross(normal, summitDx);
        float summitDet = dot(summitDx, summitT);
        vec3 summitGradient = dFdx(summitRelief) * summitT + dFdy(summitRelief) * summitB;
        normal = normalize(max(abs(summitDet), 1e-8) * normal - sign(summitDet) * summitGradient);
      `);
  };
  return material;
}
