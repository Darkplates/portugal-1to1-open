import { aerialPerspectiveGLSL, fogGLSL } from '../sky/chunks.js';
import { buildingHashGLSL, nightWindowsGLSL } from './night-windows.js';

// L2 mass blocks keep the Lambert daylight and stock fog, with the terrain's
// transport in rain and a few aggregate window lights after dark.
export function createBlockMaterial(three, ctx, uBldHour = { value: 17 }) {
  const material = new three.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  material.name = 'fallback.blocks';
  material.customProgramCacheKey = () => 'building-block-weather';
  material.onBeforeCompile = shader => {
    const shared = ctx.uniforms ?? {};
    Object.assign(shader.uniforms, {
      bldBlockSun: shared.uSunDir ?? { value: [0, 1, 0] },
      bldBlockFogColor: shared.uFogColor ?? { value: [0, 0, 0] },
      bldBlockFogDensity: shared.uFogDensity ?? { value: 0 },
      bldBlockFogHeight: shared.uSkyFogHeight ?? { value: 450 },
      bldBlockFogBase: shared.uSkyFogBase ?? { value: 0 },
      bldBlockWetness: shared.uWetness ?? { value: 0 },
      bldBlockAerial: shared.tAerialPerspective ?? { value: null },
      bldBlockSky: shared.uSkyAerialEnabled ?? { value: 0 },
      bldBlockNight: shared.uNight ?? { value: 0 },
      uBldHour,
    });
    const varyings = `varying vec3 vBldBlockPosition, vBldBlockLocal;
      flat varying vec3 vBldBlockNormal;`;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${varyings}`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vBldBlockLocal = position;
        vBldBlockNormal = normal;
        vBldBlockPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        ${varyings}
        uniform vec3 bldBlockSun, bldBlockFogColor;
        uniform float bldBlockFogDensity, bldBlockFogHeight, bldBlockFogBase, bldBlockWetness, bldBlockSky, bldBlockNight;
        uniform float uBldHour;
        uniform sampler2D bldBlockAerial;
        ${aerialPerspectiveGLSL}
        ${fogGLSL}
        ${buildingHashGLSL}
        ${nightWindowsGLSL}
      `)
      .replace('#include <opaque_fragment>', `
        if (bldBlockNight > 0.0) {
          outgoingLight *= bldNightAlbedo(bldBlockNight);
          // Block faces approximate urban mass at L2. Use tile-local metre
          // coordinates, so the few aggregate light points survive a rebase.
          bool alongX = abs(vBldBlockNormal.z) > 0.5;
          vec3 local = vBldBlockLocal;
          vec3 footprint = fwidth(local);
          if (vBldBlockNormal.y < 0.5) {
            vec2 grid = vec2(alongX ? local.x : -local.z, local.y) / 3.0 + 3000.0;
            vec2 pixel = vec2(alongX ? footprint.x : footprint.z, footprint.y) / 3.0;
            float seed = bldHash(vec2(alongX ? local.z : local.x, dot(vBldBlockNormal, vec3(1.0, 0.0, 2.0))));
            outgoingLight += bldRoomPoints(grid, vec2(6000.0), pixel, seed, 0.0, uBldHour, false) * (0.045 * bldBlockNight);
          }
        }
        float bldStorm = step(0.5, bldBlockSky) * smoothstep(0.015, 0.12, bldBlockWetness)
          * smoothstep(0.00006, 0.00013, bldBlockFogDensity);
        if (bldStorm > 0.0) {
          vec3 bldBlockView = vBldBlockPosition - cameraPosition;
          float bldBlockDistance = length(bldBlockView);
          vec4 bldBlockAir = portugalSampleAerial(bldBlockAerial,
            bldBlockView / max(bldBlockDistance, 0.001), bldBlockSun, bldBlockDistance);
          vec3 bldBlockOrigin = vec3(0.0, bldBlockFogBase, 0.0);
          float bldBlockFog = portugalLocalFog(cameraPosition - bldBlockOrigin, vBldBlockPosition - bldBlockOrigin,
            bldBlockFogDensity, bldBlockFogHeight);
          vec3 bldBlockHazed = mix(outgoingLight * bldBlockAir.a + bldBlockAir.rgb, bldBlockFogColor, bldBlockFog);
          outgoingLight = mix(outgoingLight, bldBlockHazed, bldStorm);
        }
        #include <opaque_fragment>
      `)
      .replace('#include <fog_fragment>', `
        if (bldStorm < 1.0) {
          vec3 bldBlockUnfogged = gl_FragColor.rgb;
          #include <fog_fragment>
          gl_FragColor.rgb = mix(gl_FragColor.rgb, bldBlockUnfogged, bldStorm);
        }
      `);
  };
  return material;
}
