import { isCarBody } from '../props/vehicle-fleet.js';
import { createVehicleMaterial } from '../props/vehicle-material.js';

const ranges = { low: 220, medium: 320, high: 430, ultra: 860 };
export const PARKED_FADE_OFFSET = 3;

export function createLifeVehicleMaterial(THREE, uniforms) {
  const material = createVehicleMaterial(THREE, uniforms, true);
  const compile = material.onBeforeCompile;
  material.onBeforeCompile = shader => {
    compile(shader);
    shader.vertexShader = 'flat varying float vLifeParked;\n' + shader.vertexShader
      .replace('vVehicleFade = aVehicleFade;', `
        #ifdef USE_INSTANCING_COLOR
          if (aVehicleSurface < -1.5) {
            float wheelbaseScale = length(instanceMatrix[2].xyz);
            bool panel = aVehicleSurface < -2.5
              ? wheelbaseScale < length(instanceMatrix[0].xyz)
              : wheelbaseScale > 1.0;
            vVehicleSurface = panel ? -1.0 : 1.0;
            if (panel) vColor.xyz = instanceColor.xyz;
          }
        #endif
        vLifeParked = step(1.5, aVehicleFade);
        vVehicleFade = aVehicleFade - vLifeParked * ${PARKED_FADE_OFFSET}.0;
      `);
    if (shader.fragmentShader === undefined) return;
    shader.fragmentShader = 'flat varying float vLifeParked;\n' + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        if (vVehicleSurface < -0.5) roughnessFactor *= 0.66;
      `)
      .replace('#include <aomap_fragment>', `
        #include <aomap_fragment>
        if (vLifeParked > 0.5 && vVehicleSurface > 0.5 && vVehicleSurface < 1.5) {
          vec3 specular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
          float peak = max(specular.r, max(specular.g, specular.b));
          // Limit the HDR peak before exposure and bloom, preserving the reflection colour.
          float gain = 0.32 / max(0.32, peak);
          reflectedLight.directSpecular *= gain;
          reflectedLight.indirectSpecular *= gain;
        }
      `);
  };
  material.customProgramCacheKey = () => 'vehicle.life';
  return material;
}

// Keep the tile renderer's instances as a fallback when Life is disabled.
export class ParkedVehicles {
  tiles = new Map();
  at = {};

  add(key, group, payload) {
    this.remove(key);
    if (payload?.level !== 0 || !payload.instances?.length) return;
    const batches = [], keys = new Set();
    for (const batch of payload.instances) {
      const model = batch.model.replace(/@far$/, '');
      if (!isCarBody(model) || batch.colors?.length !== batch.matrices.length / 16 * 3) continue;
      batches.push({ ...batch, model });
      keys.add('prop.' + batch.model);
    }
    if (!batches.length) return;
    const fallback = [];
    for (const mesh of group?.children ?? []) {
      if (!mesh.isInstancedMesh || !mesh.layers || !keys.has(mesh.userData?.meshKey)) continue;
      fallback.push([mesh, mesh.layers.mask]);
      mesh.layers.mask = 0;
    }
    this.tiles.set(key, { zone: payload.zone, e: payload.originX, n: payload.originY,
      size: payload.size ?? 512, batches, fallback });
  }

  remove(key) {
    const tile = this.tiles.get(key);
    if (!tile) return;
    for (const [mesh, mask] of tile.fallback) mesh.layers.mask = mask;
    this.tiles.delete(key);
  }

  submit(models, player, quality, visible) {
    const range = ranges[quality] ?? ranges.high, range2 = range ** 2;
    const { observer, ctx: { origin } } = models;
    for (const tile of this.tiles.values()) {
      if (tile.zone !== player.zone || observer.e < tile.e - range || observer.e > tile.e + tile.size + range ||
          observer.n < tile.n - range || observer.n > tile.n + tile.size + range) continue;
      for (const { model, matrices, colors } of tile.batches) {
        const at = this.at;
        const shiftX = tile.e - origin.e, shiftZ = origin.n - tile.n;
        for (let offset = 0; offset < matrices.length; offset += 16) {
          at.e = tile.e + matrices[offset + 12];
          at.n = tile.n - matrices[offset + 14];
          at.h = matrices[offset + 13];
          const d2 = models.vehicleDistance2(at);
          if (d2 > range2 || !visible(at, 2.8)) continue;
          models.putParked(model, d2, matrices, offset, colors, shiftX, shiftZ);
        }
      }
    }
  }

  dispose() {
    for (const key of this.tiles.keys()) this.remove(key);
  }
}
