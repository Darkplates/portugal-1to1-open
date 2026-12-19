// A complementary ordered mask preserves opaque depth writes during the LOD fade.
const coverage = `
  float vehicleDither(vec2 pixel) {
    vec2 p = mod(floor(pixel), 4.0);
    vec2 a = mod(p, 2.0), b = floor(p * 0.5);
    return (4.0 * (2.0 * mod(a.x + a.y, 2.0) + a.y)
      + 2.0 * mod(b.x + b.y, 2.0) + b.y + 0.5) / 16.0;
  }
`;

export function createVehicleMaterial(THREE, uniforms, fade = false) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .48, metalness: .08 });
  material.name = fade ? 'vehicle.fleet' : 'vehicle.props';
  material.onBeforeCompile = shader => {
    if (shader.uniforms) shader.uniforms.uVehicleNight = uniforms?.uNight ?? { value: 0 };
    shader.vertexShader = `attribute float aPaint;
      attribute float aVehicleSurface; varying float vVehicleSurface;
      ${fade ? 'attribute float aVehicleFade; varying float vVehicleFade;' : ''}
    ` + shader.vertexShader.replace('#include <color_vertex>', `
       #include <color_vertex>
       #ifdef USE_INSTANCING_COLOR
         vColor.xyz = mix(color.xyz, vColor.xyz, aPaint);
       #endif
       vVehicleSurface = aVehicleSurface;
       ${fade ? 'vVehicleFade = aVehicleFade;' : ''}
    `);
    if (shader.fragmentShader === undefined) return;
    shader.fragmentShader = `uniform float uVehicleNight; varying float vVehicleSurface;
      ${fade ? 'varying float vVehicleFade;' + coverage : ''}
    ` + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        ${fade ? `if (vVehicleFade != 0.0) {
          float threshold = vehicleDither(gl_FragCoord.xy);
          if (vVehicleFade > 0.0 ? threshold < vVehicleFade : threshold >= -vVehicleFade) discard;
        }` : ''}
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        if (vVehicleSurface > 0.5) roughnessFactor *= 0.49;
      `)
      .replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        if (vVehicleSurface > 1.5) {
          totalEmissiveRadiance += diffuseColor.rgb * uVehicleNight * (vVehicleSurface < 2.5 ? 1.6 : 0.78);
        }
      `);
  };
  material.customProgramCacheKey = () => material.name;
  return material;
}

export function visitVehicleLods(distance2, visit) {
  if (distance2 <= 25 ** 2) visit(0, 0);
  else if (distance2 < 35 ** 2) {
    const mix = (Math.sqrt(distance2) - 25) / 10;
    visit(0, mix);
    visit(1, -mix);
  } else if (distance2 <= 76 ** 2) visit(1, 0);
  else if (distance2 < 94 ** 2) {
    const mix = (Math.sqrt(distance2) - 76) / 18;
    visit(1, mix);
    visit(2, -mix);
  } else visit(2, 0);
}
