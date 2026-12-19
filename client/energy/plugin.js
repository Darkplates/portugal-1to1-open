import { indexSites, tileSites, lod, model } from './turbines.js';
import { createGrid } from './grid.js';

const vertexShader = `
attribute vec4 site;
attribute vec3 rotor;
attribute float part;
uniform float uTime, uNight;
varying vec3 vLocal;
varying float vPart, vRange;
varying vec2 vLamp;

void main() {
  vec3 p = position;
  vPart = part;
  vLamp = vec2(0.);
  if (part == 0.) p.y *= site.w;
  if (part == 3.) {
    float a = rotor.y + rotor.z * uTime;
    p.xy = mat2(cos(a),sin(a),-sin(a),cos(a)) * p.xy * (rotor.x / 45.);
  }
  if (part == 4.) {
    vLamp = position.xy;
    p = vec3(0.,2.15,-3.);
  }
  if (part >= 2.) p.y += site.w;
  // Positive local Z points upwind, northwest in the scene's east/south axes.
  p.xz = mat2(-1.,1.,-1.,-1.) * p.xz * 0.70710678;
  vLocal = p;
  vec4 eye = modelViewMatrix * vec4(site.xyz + p, 1.);
  vRange = length(eye.xyz);
  if (part == 4.) {
    float blink = float(fract(uTime * 0.5) < 0.18);
    float enabled = site.w + rotor.x > 100. && uNight > 0.35 ? blink : 0.;
    eye.xy += position.xy * max(0.27, vRange * 0.002) * enabled;
  }
  gl_Position = projectionMatrix * eye;
}`;

const fragmentShader = `
uniform vec3 uSunDir, uSunColor, uSkyAmbient, uFogColor;
uniform float uSunIntensity, uFogDensity, uNight;
varying vec3 vLocal;
varying float vPart, vRange;
varying vec2 vLamp;
void main() {
  vec3 normal = normalize(cross(dFdx(vLocal), dFdy(vLocal)));
  float light = max(0.,dot(normal, uSunDir));
  vec3 paint = vPart == 1. ? vec3(0.37,0.36,0.33) : vec3(0.84,0.86,0.87);
  if (vPart == 5.) paint = vec3(0.055,0.12,0.16);
  vec3 color = paint * (0.65 * uSkyAmbient + 0.32 * uSunColor * light * uSunIntensity);
  if (vPart == 4.) {
    float r = dot(vLamp,vLamp);
    if (r > 1.) discard;
    color = vec3(5.,0.008,0.002) * (1.-r) * uNight;
  }
  float haze = vRange * uFogDensity * 0.65;
  gl_FragColor = vec4(mix(uFogColor, color, exp(-haze*haze)), 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function batch(THREE, level, material, capacity) {
  const geo = new THREE.InstancedBufferGeometry();
  const { positions, parts } = model(level);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('part', new THREE.BufferAttribute(parts, 1));
  for (const [name, size] of [['site', 4], ['rotor', 3]]) {
    geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(size * capacity), size));
  }
  geo.instanceCount = 0;
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'Wind turbines L' + level;
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}

export function createFleet({ THREE, scene, uniforms }, rows) {
  const index = indexSites(rows);
  const tiles = new Map();
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, side: THREE.DoubleSide });
  const meshes = [0,1,2].map(level => batch(THREE, level, material, rows.length));
  for (const mesh of meshes) scene.add(mesh);
  let dirty = true, lastE = Infinity, lastN = Infinity, originE, originN, zone;
  return {
    add(key, tile) {
      const sites = tileSites(index, tile);
      if (sites.length) {
        tiles.set(key, sites);
        dirty = true;
      }
    },
    remove(key) {
      if (tiles.delete(key)) dirty = true;
    },
    update({ player, origin }) {
      if (!dirty && zone === player.zone && origin.e === originE && origin.n === originN &&
          Math.abs(player.e - lastE) < 10 && Math.abs(player.n - lastN) < 10) return;
      dirty = false;
      lastE = player.e;
      lastN = player.n;
      zone = player.zone;
      originE = origin.e;
      originN = origin.n;
      for (const mesh of meshes) mesh.geometry.instanceCount = 0;
      for (const sites of tiles.values()) {
        for (const s of sites) {
          if (s.zone !== zone) continue;
          const level = lod(Math.hypot(s.e - lastE, s.n - lastN));
          if (level < 0) continue;
          const geo = meshes[level].geometry;
          const i = geo.instanceCount++;
          geo.attributes.site.setXYZW(i, s.e - originE, s.base, originN - s.n, s.hub);
          geo.attributes.rotor.setXYZ(i, s.radius, s.phase, s.rpm * Math.PI / 30);
        }
      }
      for (const mesh of meshes) {
        const { attributes, instanceCount } = mesh.geometry;
        mesh.visible = instanceCount > 0;
        if (!mesh.visible) continue;
        for (const attr of [attributes.site, attributes.rotor]) {
          attr.clearUpdateRanges();
          attr.addUpdateRange(0, instanceCount * attr.itemSize);
          attr.needsUpdate = true;
        }
      }
    },
    dispose() {
      for (const mesh of meshes) {
        scene.remove(mesh);
        mesh.geometry.dispose();
      }
      material.dispose();
      tiles.clear();
    },
  };
}

export default {
  id: 'energy',
  order: 35,
  async init(ctx) {
    const [response,grid] = await Promise.all(['wind-turbines.json','grid.json'].map(
      name=>fetch(new URL(name,import.meta.url))));
    if (!response.ok) throw new Error('Wind inventory HTTP ' + response.status);
    if(grid.ok)this.grid=createGrid(ctx,await grid.json());
    this.fleet = createFleet(ctx, (await response.json()).turbines);
  },
  onTileAdded(key, group, payload) { this.fleet.add(key, payload); this.grid?.add(key,payload); },
  onTileRemoved(key) { this.fleet.remove(key); this.grid?.remove(key); },
  update(dt, ctx) { this.fleet.update(ctx); this.grid?.update(ctx); },
  dispose() {
    this.grid?.dispose();
    this.grid=null;
    this.fleet?.dispose();
    this.fleet = null;
  },
};
