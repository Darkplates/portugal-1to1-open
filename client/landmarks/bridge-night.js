import { project, tileOf } from '../../shared/geo.js';
import { TILE_SIZE } from '../../shared/enums.js';
import { lampHeadReach, streetLampProfile } from '../props/street-light-profile.js';
import { BRIDGE_PLACEMENTS, bridgeDeckHeight, bridgeForLandmark } from './bridge-decks.js';
import { RAINHA_SANTA_ISABEL_GRADES } from './bridge-crossing-surveys.js';
import { BRIDGE_LIGHT_IDS, bridgeLightPlan, bridgeRadiance } from './bridge-light-plans.js';
import { lightBridgeSurfaces } from './bridge-night-wash.js';
import { disposeLandmark } from './models.js';
import { ModelBuilder } from './geometry.js';
import { civilDetails } from './civil-details.js';
import { crossings } from './river-crossings.js';
import { secondarySpans } from './secondary-spans.js';
import { roadSpans, mondego, tagus, estuary } from './bridge-spans.js';
import { douroSpan } from './douro-distance.js';
import { makeMaterials } from './materials.js';
import { marechalCarmona } from './carmona.js';
import { guadianaBridge } from './sul/w345-r19.js';
import { douroFoundations } from './douro-foundations.js';
import { april25, APRIL25_PALETTE, vascoBridge, domLuis, arrabida } from './bridges.js';

const VERTEX = `
attribute vec3 aLightCentre;
attribute vec4 aLight;
attribute float aCutoff;
varying vec2 vDisc;
varying vec3 vRadiance;
varying float vRange;
varying float vVisibility;
void main() {
  vec4 view = modelViewMatrix * vec4(aLightCentre, 1.0);
  vRange = length(view.xyz);
  vVisibility = 1.0 - smoothstep(0.65 * aCutoff, aCutoff, vRange);
  vRadiance = aLight.rgb;
  vDisc = position.xy;
  // Keep the emitted core sampleable in the main view and the smaller mirror.
  float radius = max(1.6 * aLight.w, -view.z * (0.0039 + 0.0019 * aLight.w));
  view.xy += vDisc * radius;
  gl_Position = projectionMatrix * view;
}`;

const FRAGMENT = `
uniform float uNight;
uniform float uFogDensity;
varying vec2 vDisc;
varying vec3 vRadiance;
varying float vRange;
varying float vVisibility;
void main() {
  float radius = length(vDisc);
  float falloff = 1.0 - smoothstep(0.10, 0.59, radius);
  float glow = (1.0 - smoothstep(0.23, 1.0, radius)) * 0.19;
  float transmission = exp(-max(uFogDensity, 0.0) * vRange) * vVisibility;
  gl_FragColor = vec4(vRadiance, clamp(uNight, 0.0, 1.0) * transmission * (0.86 * falloff + glow));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function siteFor(id) {
  const [lat, lon, rotation] = BRIDGE_PLACEMENTS[id];
  const [e, n] = project(0, lon, lat);
  return { id, e, n, yaw: -rotation * Math.PI / 180 };
}
const sites = BRIDGE_LIGHT_IDS.map(siteFor);
const nativeLampSites = new Map([
  ['ponte-da-arrabida', { deck:70, edge:15, rowTolerance:3.2 }],
  ['ponte-do-infante', { deck:73.8, edge:11, rowTolerance:3.7 }],
  ['ponte-do-freixo', { deck:26.8, edge:19, rowTolerance:5.5 }],
].map(([id, dimensions]) => [id, { ...siteFor(id), ...dimensions, half:BRIDGE_PLACEMENTS[id][3]/2 }]));
const isabel = crossings.find(site=>site.id==='ponte-rainha-santa-isabel');
nativeLampSites.set(isabel.id, {
  ...isabel, half:231, edge:16, rowTolerance:3.2,
  deck:(station,offset)=>bridgeDeckHeight(RAINHA_SANTA_ISABEL_GRADES[offset<0 ? 0 : 1],station),
});

const regions = [
  { sites: secondarySpans, range: 0 },
  { sites: sites.slice(0, 2), range: 20_000, cutoff: 9000 },
  { sites: sites.slice(2), range: 8_000, cutoff: 4400 },
  ...roadSpans.map(site=>({sites:[site],range:4500})),
  { sites: crossings.filter(site=>site.id==='ponte-da-leziria'), range:4500 },
  { sites: crossings.filter(site=>['ponte-de-santa-clara','ponte-rainha-santa-isabel'].includes(site.id)), range:6500 },
  { sites: [siteFor('ponte-internacional-do-guadiana')], range:4500 },
  { sites: [siteFor('ponte-maria-pia'),
    ...crossings.filter(site=>site.owner || site.id==='ponte-valenca-tui'),
    {...siteFor('ponte-vasco-da-gama'),id:'vasco-estuary'}], range: 0 },
];

const structures = new Map([
  ...secondarySpans.map(({id,build,palette})=>[id,[build,palette]]),
  ...crossings.map(({id,build,palette}) => [id,[build,palette]]),
  ['ponte-25-de-abril', [april25, APRIL25_PALETTE]],
  ['ponte-vasco-da-gama', [vascoBridge, ['concrete', 'cable']]],
  ['ponte-dom-luis-i', [domLuis, ['iron', 'granite']]],
  ['ponte-da-arrabida', [arrabida, ['concrete']]],
  ['ponte-do-infante', [douroSpan('ponte-do-infante',20,75), ['concrete','granite']]],
  ['ponte-maria-pia', [douroSpan('ponte-maria-pia',5.1,61), ['iron','granite']]],
  ['ponte-sao-joao', [douroSpan('ponte-sao-joao',12,66), ['concrete','iron']]],
  ['ponte-do-freixo', [douroSpan('ponte-do-freixo',36.1,28), ['concrete','iron']]],
  ['ponte-internacional-do-guadiana', [(g,detail)=>guadianaBridge(g,null,detail), ['concrete','cable']]],
  ['ponte-edgar-cardoso', [mondego, ['concrete','iron','cable']]],
  ['ponte-salgueiro-maia', [tagus, ['concrete','cable']]],
  ['ponte-marechal-carmona', [marechalCarmona, ['concrete','iron','weatheredLimestone','bridgePavement']]],
  ['vasco-estuary', [estuary, ['concrete']]],
]);
const profiledStructures = new Set([
  'ponte-do-infante','ponte-sao-joao','ponte-maria-pia','ponte-do-freixo',
  'ponte-edgar-cardoso','ponte-salgueiro-maia','ponte-marechal-carmona',
  'ponte-da-leziria','ponte-internacional-do-guadiana',
]);
const foundationKinds = new Map([
  ['ponte-sao-joao','sao-joao-foundations'], ['ponte-do-freixo','freixo-foundations'],
]);
for (const [owner, model] of foundationKinds) {
  structures.set(model, [(g) => douroFoundations(g,owner,true), ['concrete']]);
}

// Each cable segment is a unit box along local Y. Widen only its cross
// section, using the depth at each endpoint so adjacent segments agree.
function filterCable(material, height) {
  const previous = material.onBeforeCompile;
  material.customProgramCacheKey = () => 'bridge-cable-v1';
  material.onBeforeCompile = shader => {
    previous(shader);
    shader.uniforms.uBridgeHeight = height;
    shader.vertexShader = 'uniform float uBridgeHeight;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec4 axis = instanceMatrix * vec4(0.0, position.y, 0.0, 1.0);
        float depth = -(modelViewMatrix * axis).z;
        float pixel = 2.0 * depth / (projectionMatrix[1][1] * uBridgeHeight);
        transformed.xz *= max(1.0, 1.35 * pixel / length(instanceMatrix[0].xyz));
      #endif`);
  };
}

function makeStructure(ctx, id, height, detail) {
  const [build, palette] = structures.get(id);
  const materials = makeMaterials(ctx.THREE, palette, ctx.uniforms.uNight);
  // The road structures have no alternate L0 cable mesh. Retain
  // depth writing and opaque stays throughout their normal viewing range.
  if (materials.cable && (roadSpans.some(site => site.id === id) || crossings.some(site => site.id === id)))
    materials.cable.name = 'landmark.roadStay';
  if (build === april25) {
    const { red, cable } = makeMaterials(ctx.THREE, ['red', 'cable'], ctx.uniforms.uNight);
    materials.web = red;
    materials.hanger = cable;
    red.name = 'landmark.trussWeb';
    cable.name = 'landmark.hanger';
  }
  const builder = new ModelBuilder(ctx.THREE, materials, id);
  build(builder, detail, ctx, true);
  // The regional generator already supplies the Infante's full supports.
  if (id !== 'ponte-do-infante') civilDetails.get(id)?.(builder, 2);
  const root = builder.finish();
  root.userData.landmark = id;
  for (const mesh of root.children) {
    const m = mesh.material;
    if (m === materials.cable || m === materials.hanger) filterCable(m, height);
    if (m === materials.hanger || m.name === 'landmark.cable') {
      m.transparent = true;
      m.depthWrite = false;
    }
    ctx.services?.sky?.patchMaterial?.(m);
  }
  lightBridgeSurfaces(root,id,ctx.uniforms.uNight);
  return root;
}

function fade(distance, start, end) {
  const t = Math.max(0, Math.min(1, (distance - start) / (end - start)));
  return 1 - t * t * (3 - 2 * t);
}

function updateStructure(root, distance, limit) {
  const visibility = fade(distance, limit * 5 / 6, limit);
  for (const mesh of root.children) {
    const m = mesh.material;
    let coverage = 1;
    if (m.name === 'landmark.hanger') coverage = 0.23 * fade(distance, 1600, 4100);
    else if (m.name === 'landmark.cable') coverage = 0.83 * fade(distance, 3500, 9500);
    else if (m.transparent !== (visibility < 1)) {
      m.transparent = visibility < 1;
      m.needsUpdate = true;
    }
    mesh.visible = coverage > 0;
    m.opacity = visibility * coverage;
  }
}

function makeLights(THREE, region, material) {
  const centres = [], colors = [], cutoffs = [], nativeSensitive = [];
  const [reference] = region.sites;
  for (const { id, e, n, yaw } of region.sites) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (const { kind, x, y, z } of bridgeLightPlan(id)) {
      const east=e+x*c+z*s, north=n+x*s-z*c;
      centres.push(e-reference.e+x*c+z*s, y, reference.n-n-x*s+z*c);
      const radiance=bridgeRadiance(id,kind);
      const index=colors.length;
      colors.push(...radiance);
      if (nativeLampSites.has(id)) nativeSensitive.push({ id, index, east, north, y, kind, radiance });
      cutoffs.push(region.cutoff ?? 3950);
    }
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('aLightCentre', new THREE.InstancedBufferAttribute(Float32Array.from(centres), 3));
  geometry.setAttribute('aLight', new THREE.InstancedBufferAttribute(Float32Array.from(colors), 4));
  geometry.setAttribute('aCutoff', new THREE.InstancedBufferAttribute(Float32Array.from(cutoffs), 1));
  geometry.instanceCount = centres.length / 3;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Bridge light heads';
  mesh.userData.nativeSensitive = nativeSensitive;
  // The regional range test covers this instanced geometry's world extent.
  mesh.frustumCulled = false;
  return mesh;
}

function nativeHeads(key, group) {
  const [zone, level, x, y] = key.split('/').map(Number);
  if (zone!==0 || level!==0) return [];
  const size = TILE_SIZE[0], e=x*size, n=y*size;
  const relevant=[...nativeLampSites.values()].filter(site=>e<=site.e+site.half+20 &&
    e+size>=site.e-site.half-20 && n<=site.n+site.half+20 && n+size>=site.n-site.half-20);
  if (!relevant.length) return [];
  const heads=[];
  for (const mesh of group.children) {
    const model=mesh.userData?.meshKey?.slice(5);
    const optics=streetLampProfile(model);
    if (!optics || !mesh.isInstancedMesh || mesh.visible===false) continue;
    const reach=lampHeadReach(model), matrix=mesh.instanceMatrix.array;
    for (let i=0;i<mesh.count*16;i+=16) {
      const base=matrix[i+13];
      const east=e+matrix[i+12]-matrix[i+8]*reach, north=n-matrix[i+14]+matrix[i+10]*reach;
      for (const site of relevant) {
        const c=Math.cos(site.yaw), s=Math.sin(site.yaw), dx=east-site.e, dn=north-site.n;
        const station=dx*c+dn*s, offset=dx*s-dn*c;
        const deck=typeof site.deck==='function' ? site.deck(station,offset) : site.deck;
        if (Math.abs(base-deck)>1.2 || Math.abs(station)>site.half || Math.abs(offset)>site.edge) continue;
        heads.push({ id:site.id, east, north, y:base+optics.height*matrix[i+5] });
      }
    }
  }
  return heads;
}

function reconcileLights(mesh, native, revision) {
  if (!mesh.userData.nativeSensitive.length || mesh.userData.lampRevision===revision) return;
  mesh.userData.lampRevision=revision;
  const { aLight }=mesh.geometry.attributes;
  const heads=[...native.values()].flat();
  let changed=false;
  for (const plan of mesh.userData.nativeSensitive) {
    const { id, index, east, north, y, kind, radiance }=plan;
    const { yaw, rowTolerance }=nativeLampSites.get(id), c=Math.cos(yaw), s=Math.sin(yaw);
    const occupied=heads.some(head=>{
      const dx=head.east-east, dn=head.north-north;
      return head.id===id && Math.abs(y-head.y)<(kind==='footway'?5.0:3.0) &&
        Math.abs(dx*c+dn*s)<16 && Math.abs(dx*s-dn*c)<rowTolerance;
    });
    const red=occupied?0:radiance[0];
    if (Math.abs(aLight.array[index]-red)<.00001) continue;
    aLight.array.set(occupied ? [0,0,0,0] : radiance,index);
    changed=true;
  }
  if (changed) aLight.needsUpdate=true;
}

function place(object, origin, site) {
  object.position.set(site.e - origin.e, 0, origin.n - site.n);
}

/** Keep structures independent of the L0 owner and lamps independent of daylight. */
export function createBridgeNight(ctx) {
  const { THREE, scene, origin, uniforms, world } = ctx;
  if (!THREE?.InstancedBufferGeometry || !scene || !origin || !uniforms?.uNight || !world) return;
  const batchByRegion = new Map(), fallbackById = new Map(), mounted = new Map();
  const owners = new Map(), height = { value: 1 };
  const structureMasks = new Map();
  const mountedLamps = new Map();
  let lampRevision = 0;
  for (const region of regions) {
    for (const site of region.sites) {
      if (!structures.has(site.id) || !(BRIDGE_PLACEMENTS[site.id] || site.owner)) continue;
      const owner = '0/0/' + tileOf(0, site.e, site.n).join('/');
      const ids = owners.get(owner) ?? new Set();
      ids.add(site.id);
      owners.set(owner, ids);
    }
  }
  let material;

  function maskStructure(site, visible, object) {
    if (!profiledStructures.has(site.id) || !bridgeForLandmark(site.id)) return;
    const key = 'national-bridge:' + site.id;
    const registered = structureMasks.get(key);
    if (visible && !registered) {
      const service = ctx.services?.landmarks;
      if (!service) return;
      service.onTileAdded(key, { children:[object] }, { level:0,zone:0 });
      structureMasks.set(key, service);
    } else if (!visible && registered) {
      registered.onTileRemoved(key);
      structureMasks.delete(key);
    }
  }

  function visibleModel(site) {
    for (const models of mounted.values()) {
      const owner=models.get(site.id);
      if (!owner) continue;
      let node=owner;
      while (node && node.visible!==false) node=node.parent;
      if (!node) return true;
    }
    return false;
  }

  function fallback(site, distance) {
    let object = fallbackById.get(site.id);
    // Keep only one live tier per structure. A small hysteresis band
    // avoids rebuilding on every frame when orbiting a boundary.
    const previous=object?.userData.spanDetail;
    const detail=!site.halfSpan ? 2 : distance<(previous===0?215:180) ? 0 :
      distance<(previous===1?850:740) ? 1 : 2;
    if(object && previous!==detail){
      scene.remove(object);
      disposeLandmark(object);
      object=undefined;
    }
    if (!object) {
      object = makeStructure(ctx, site.id, height, detail);
      object.userData.spanDetail=detail;
      object.rotation.y = site.yaw;
      fallbackById.set(site.id, object);
      scene.add(object);
    }
    return object;
  }

  return {
    add(key, group) {
      const heads=nativeHeads(key,group);
      if (heads.length) {
        mountedLamps.set(key,heads);
        lampRevision++;
      } else if (mountedLamps.delete(key)) lampRevision++;
      const ids = owners.get(key);
      if (!ids) return;
      const models = new Map();
      for (const child of group.children) {
        const id=child.userData?.landmark;
        if (ids.has(id)) {
          models.set(id,child);
          lightBridgeSurfaces(child,id,uniforms.uNight);
        }
      }
      if (models.size) mounted.set(key, models);
    },
    remove(key) {
      if (mountedLamps.delete(key)) lampRevision++;
      if (owners.has(key)) mounted.delete(key);
    },
    update() {
      const camera = ctx.services?.render?.photo?.camera ?? ctx.camera;
      height.value = Math.max(1, ctx.renderer?.domElement?.height ?? 1080);
      const night = world.zone === 0 && uniforms.uNight.value > 0 && camera;
      const e = origin.e + camera?.position.x, n = origin.n - camera?.position.z;
      for (const region of regions) {
        const [reference] = region.sites;
        // The eastern end of the Vasco viaduct is well outside the
        // Lisbon batch's first anchor. Test all sites before dropping it.
        const active = night && region.range>0 && region.sites.some(site=>
          Math.hypot(site.e-e,site.n-n)<region.range);
        let batch = batchByRegion.get(region);
        if (active && !batch) {
          material ??= new THREE.ShaderMaterial({
            name: 'landmark.bridgeLights',
            uniforms: { uNight: uniforms.uNight, uFogDensity: uniforms.uFogDensity ?? { value: 0 } },
            vertexShader: VERTEX, fragmentShader: FRAGMENT,
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
          });
          batch = makeLights(THREE, region, material);
          batchByRegion.set(region, batch);
          scene.add(batch);
        }
        if (batch) {
          batch.visible = Boolean(active);
          if (active) {
            reconcileLights(batch,mountedLamps,lampRevision);
            place(batch, origin, reference);
          }
        }
        for (const site of region.sites) {
          if (!structures.has(site.id)) continue;
          const distance = Math.hypot(site.e - e, site.n - n);
          const limit = site.build ? 4500 : 18_000;
          const ownerVisible = world.zone === 0 && visibleModel(site);
          const show = world.zone === 0 && distance < limit && !ownerVisible;
          let range=distance;
          if (site.halfSpan) {
            const dx=e-site.e,dy=n-site.n,c=Math.cos(site.yaw),s=Math.sin(site.yaw);
            range=Math.hypot(Math.max(0,Math.abs(dx*c+dy*s)-site.halfSpan),dx*s-dy*c,camera.position.y-site.deck);
          }
          const object = show ? fallback(site,range) : fallbackById.get(site.id);
          if (object) {
            object.visible = Boolean(show);
            if (show) {
              place(object, origin, site);
              updateStructure(object, distance, limit);
            }
          }
          maskStructure(site, show, object);
          const foundation = foundationKinds.get(site.id);
          if (foundation) {
            const support = ownerVisible ? fallback({ ...site,id:foundation,halfSpan:undefined },range) :
              fallbackById.get(foundation);
            if (support) {
              support.visible = ownerVisible;
              if (ownerVisible) place(support, origin, site);
            }
          }
        }
      }
    },
    dispose() {
      for (const [key, service] of structureMasks) service.onTileRemoved(key);
      structureMasks.clear();
      for (const mesh of batchByRegion.values()) {
        scene.remove(mesh);
        mesh.geometry.dispose();
      }
      for (const object of fallbackById.values()) {
        scene.remove(object);
        disposeLandmark(object);
      }
      batchByRegion.clear();
      fallbackById.clear();
      mounted.clear();
      mountedLamps.clear();
      material?.dispose();
      material = undefined;
    },
  };
}
