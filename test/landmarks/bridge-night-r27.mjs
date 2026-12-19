import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { project, tileOf } from '../../shared/geo.js';
import { bakeReader } from './bake.mjs';
import { BRIDGE_PLACEMENTS } from '../../client/landmarks/bridge-decks.js';
import { adapter } from './elevations.mjs';

const root = new URL('../../', import.meta.url);
const cameraFile = 'tools/qa/cameras/polish-w341-r24.json';
const readTile = bakeReader();
const THREE = {
  ...adapter,
  InstancedBufferGeometry: adapter.BufferGeometry,
  InstancedBufferAttribute: adapter.Float32BufferAttribute,
  ShaderMaterial: class {
    constructor(options) { Object.assign(this, options); }
    dispose() {}
  },
};

export const bridges = ['ponte-salgueiro-maia', 'ponte-internacional-do-guadiana'];

export async function version(ref) {
  const marker = '?r27=' + ref;
  const hook = ref && registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      if (context.parentURL?.endsWith(marker) && !result.url.includes('?') &&
          result.url.startsWith(root.href) && /\.m?js$/.test(result.url))
        return { ...result, url: result.url + marker };
      return result;
    },
    load(url, context, next) {
      if (!url.startsWith(root.href) || !url.endsWith(marker)) return next(url, context);
      const path = decodeURIComponent(url.slice(root.href.length, -marker.length));
      const source = execFileSync('git', ['show', ref + ':' + path]);
      return { format: 'module', source, shortCircuit: true };
    },
  });
  const load = path => import(new URL(path, root).href + (ref ? marker : ''));
  try {
    const [runtime, plans, props] = await Promise.all([
      load('client/landmarks/bridge-night.js'),
      load('client/landmarks/bridge-light-plans.js'), load('client/props/street-lamps.js'),
    ]);
    return { ...runtime, ...plans, ...props };
  } finally { hook?.deregister(); }
}

export function mount(api, id) {
  const [lat, lon] = BRIDGE_PLACEMENTS[id];
  const [e, n] = project(0, lon, lat);
  const scene = new THREE.Group(), camera = new THREE.Object3D();
  const uNight = { value: 1 };
  const runtime = api.createBridgeNight({
    THREE, scene, camera, world: { zone: 0 }, origin: { e, n }, uniforms: { uNight },
    settings: { quality: 'high' },
  });
  function sample(x, y, z, night = 1) {
    camera.position.set(x, y, z);
    uNight.value = night;
    runtime.update();
    return scene.children.flatMap(mesh => {
      const centre = mesh.geometry?.attributes.aLightCentre;
      if (!mesh.visible || !centre) return [];
      const { aLight, aCutoff } = mesh.geometry.attributes;
      return Array.from({ length: centre.count }, (_, i) => ({
        radiance: [...aLight.array.subarray(i * 4, i * 4 + 4)],
        range: Math.hypot(
          centre.getX(i) + mesh.position.x - x, centre.getY(i) - y,
          centre.getZ(i) + mesh.position.z - z,
        ),
        cutoff: aCutoff.getX(i),
      }));
    });
  }
  return { e, n, sample, runtime, scene };
}

export function nativeLamps(api, id) {
  const [lat, lon, yaw, length] = BRIDGE_PLACEMENTS[id];
  const [e, n] = project(0, lon, lat), [tx, ty] = tileOf(0, e, n);
  const c = Math.cos(yaw * Math.PI / 180), s = Math.sin(yaw * Math.PI / 180);
  const lamps = [];
  for (let x = tx - 4; x <= tx + 4; x++) for (let y = ty - 4; y <= ty + 4; y++) {
    const tile = readTile(0, x, y);
    if (!tile) continue;
    for (const lamp of api.planStreetLamps(tile).lamps) {
      const dx = tile.originX + lamp.x - e, dn = tile.originY + lamp.y - n;
      const station = dx*c - dn*s, across = dx*s + dn*c;
      if (Math.abs(station) > length / 2 + 1200 || Math.abs(across) > 125) continue;
      lamps.push({ ...lamp, station, across, x: dx, y: dn });
    }
  }
  return lamps;
}

if (import.meta.main) {
  const poses = JSON.parse(readFileSync(cameraFile));
  for (const ref of [process.argv[2] ?? 'master', undefined]) {
    const api = await version(ref);
    for (const id of bridges) {
      const pose = poses.find(camera => camera.name.startsWith(id + '-'));
      const [e, n] = project(0, pose.lon, pose.lat);
      const { e: anchorE, n: anchorN, sample, runtime } = mount(api, id);
      try {
        const lamps = sample(e - anchorE, pose.h, anchorN - n);
        console.log(ref ?? 'working tree', id, JSON.stringify({
          availableAtPose: lamps.filter(lamp => lamp.range < lamp.cutoff).length,
          shaderValues: [...new Set(lamps.map(lamp => JSON.stringify([lamp.radiance, lamp.cutoff])))],
          plan: api.bridgeLightPlan(id).reduce((counts, { kind }) =>
            ({ ...counts, [kind]: (counts[kind] ?? 0) + 1 }), {}),
          fixtures: nativeLamps(api, id).map(({ station, across, z, model }) =>
            [Math.round(station), Math.round(across), Math.round(z * 10) / 10, model]),
        }));
      } finally { runtime.dispose(); }
    }
  }
}
