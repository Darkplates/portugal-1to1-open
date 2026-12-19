import { MATERIAL } from './keys.js';
import { finishLandmarkMasonry, patchWallMasonry } from './masonry.js';
import { fountainLandmarkIds, pilloryLandmarkIds, pointFallbackPrefix } from './point-claims.js';
import { maskedLineIds, wallLandmarkIds, wallMeshPrefix } from './wall-masks.js';

const wallLandmarks = new Set(wallLandmarkIds);
const pointLandmarks = new Set([...fountainLandmarkIds, ...pilloryLandmarkIds]);

const ROTOR_VERTEX = /* glsl */ `
attribute vec4 aHeritagePivot;
attribute vec2 aHeritageAxis;
uniform float uHeritageTime;

vec3 heritageRotate(vec3 v) {
  vec3 axis = vec3(aHeritageAxis.x, 0.0, aHeritageAxis.y);
  float phase = aHeritagePivot.w + mod(uHeritageTime, 52.35987756) * 0.12;
  float c = cos(phase), s = sin(phase);
  return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}
`;

export function patchRotor(material, time) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uHeritageTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${ROTOR_VERTEX}`)
      .replace('#include <beginnormal_vertex>', `
        #include <beginnormal_vertex>
        objectNormal = heritageRotate(objectNormal);
        #ifdef USE_TANGENT
          objectTangent = heritageRotate(objectTangent);
        #endif
      `)
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        transformed = aHeritagePivot.xyz + heritageRotate(transformed - aHeritagePivot.xyz);
      `);
  };
  material.customProgramCacheKey = () => 'heritage-rotor-r170-v1';
}

export function createHeritagePlugin() {
  const registrations = [], records = new Map(), padded = new WeakSet();
  const activeLandmarks = new Set(), pointRoots = new Map();
  const patchedLandmarks = new WeakSet();
  let maskRevision = 0;
  const service = Object.freeze({
    maskedLineIds: (zone, level = 0) => maskedLineIds(zone, activeLandmarks, level),
    get revision() { return maskRevision; },
  });
  let materials, time, localClock, services, THREE;

  function showPoint({ object, count, visible }, show) {
    // The engine owns prop LOD visibility. Only the instance count masks a prop.
    if (object.isInstancedMesh) object.count = show ? count : 0;
    else object.visible = show && visible;
  }

  function syncFallbacks({ walls, points }) {
    for (const { object, owner, visible } of walls) {
      object.visible = visible && !activeLandmarks.has(owner);
    }
    for (const point of points) showPoint(point, !activeLandmarks.has(point.owner));
  }

  function remove(key) {
    const record = records.get(key);
    if (!record) return;
    for (const { object, count } of record.hidden) object.count = count;
    for (const { object, visible } of record.walls) object.visible = visible;
    for (const point of record.points) showPoint(point, true);
    for (const root of record.roots) pointRoots.delete(root);
    records.delete(key);
    return record;
  }

  function syncLandmarks(wallsChanged) {
    if (wallsChanged) maskRevision++;
    activeLandmarks.clear();
    for (const record of records.values()) {
      for (const landmark of record.landmarks) activeLandmarks.add(landmark);
    }
    for (const [object, root] of pointRoots) {
      root.visible = object.visible !== false;
      if (root.visible) activeLandmarks.add(root.owner);
    }
    for (const record of records.values()) syncFallbacks(record);
  }

  return {
    id: 'heritage',
    order: 43,
    init(ctx) {
      services = ctx.services;
      THREE = ctx.THREE;
      if (services) services.heritage = service;
      localClock = !ctx.uniforms?.uTime;
      time = ctx.uniforms?.uTime ?? { value: 0 };
      materials = [
        new ctx.THREE.MeshStandardMaterial({ name: MATERIAL.solid, vertexColors: true, roughness: 0.91 }),
        new ctx.THREE.MeshStandardMaterial({ name: MATERIAL.rotor, vertexColors: true, roughness: 0.85 }),
      ];
      patchWallMasonry(materials[0]);
      patchRotor(materials[1], time);
      for (const material of materials) {
        ctx.services?.sky?.patchMaterial?.(material, ctx);
        const unregister = ctx.services?.materials?.register?.(material.name, material);
        if (typeof unregister === 'function') registrations.push(unregister);
      }
      for (const landmark of wallLandmarkIds) {
        const unregister = services?.materials?.register?.(wallMeshPrefix + landmark, materials[0]);
        if (typeof unregister === 'function') registrations.push(unregister);
      }
      for (const landmark of pilloryLandmarkIds) {
        const unregister = services?.materials?.register?.(pointFallbackPrefix + landmark, materials[0]);
        if (typeof unregister === 'function') registrations.push(unregister);
      }
    },
    onTileAdded(key, group, payload) {
      const previous = remove(key);
      const data = payload?.plugins?.heritage;
      const record = { hidden: [], walls: [], landmarks: [], points: [], roots: [] };
      const { hidden, walls, landmarks, points, roots } = record;
      for (const object of group?.children ?? []) {
        const meshKey = object.userData?.meshKey;
        const landmark = object.userData?.landmark;
        if (payload?.level === 0 && object.visible !== false && wallLandmarks.has(landmark)) {
          landmarks.push(landmark);
          finishLandmarkMasonry(object, THREE, patchedLandmarks);
        }
        if (payload?.level === 0 && pointLandmarks.has(landmark)) {
          roots.push(object);
          pointRoots.set(object, { owner: landmark });
        }
        if (meshKey === 'prop.windmill' && data?.replacesWindmillProps && object.isInstancedMesh) {
          hidden.push({ object, count: object.count });
          // Prop LOD updates visibility separately. Its count stays under heritage ownership while visible.
          object.count = 0;
        }
        if (meshKey?.startsWith(wallMeshPrefix)) {
          walls.push({ object, owner: meshKey.slice(wallMeshPrefix.length), visible: object.visible });
          object.castShadow = payload?.level === 0;
        }
        if (meshKey?.startsWith(pointFallbackPrefix)) {
          const owner = meshKey.slice(pointFallbackPrefix.length).split('/', 1)[0];
          points.push({ object, owner, count: object.count, visible: object.visible });
          if (!object.isInstancedMesh) object.castShadow = payload?.level === 0;
        }
        if (meshKey === MATERIAL.solid) object.castShadow = payload?.level === 0;
        if (meshKey === MATERIAL.rotor && !padded.has(object.geometry)) {
          const { geometry } = object;
          geometry.computeBoundingBox();
          geometry.computeBoundingSphere();
          // Each sail radius is at most 10 m. Its swept bounds must contain the rest mesh at any angle.
          geometry.boundingBox.expandByScalar(21);
          geometry.boundingSphere.radius += 21;
          padded.add(geometry);
        }
      }
      if (hidden.length || walls.length || landmarks.length || points.length || roots.length) records.set(key, record);
      const wallsChanged = previous?.landmarks.length || landmarks.length;
      if (wallsChanged || previous?.roots.length || roots.length) syncLandmarks(wallsChanged);
      else syncFallbacks(record);
    },
    onTileRemoved(key) {
      const record = remove(key);
      if (record?.landmarks.length || record?.roots.length) syncLandmarks(record.landmarks.length);
    },
    update(dt) {
      if (localClock && Number.isFinite(dt) && dt >= 0) time.value += dt;
      for (const [object, root] of pointRoots) {
        if ((object.visible !== false) === root.visible) continue;
        syncLandmarks(false);
        break;
      }
    },
    selftest() {
      return { ok: materials?.length === 2, materials: materials?.length ?? 0 };
    },
    dispose() {
      for (const key of records.keys()) remove(key);
      activeLandmarks.clear();
      maskRevision++;
      if (services?.heritage === service) delete services.heritage;
      for (const unregister of registrations.splice(0)) unregister();
      for (const material of materials ?? []) material.dispose();
      materials = time = services = THREE = undefined;
      localClock = false;
    },
  };
}

export default createHeritagePlugin();
