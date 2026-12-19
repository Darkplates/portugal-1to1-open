import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { buildWater } from '../../client/ground/water.js';
import { build as buildLandscape, CROWN_MODELS, MODEL, STRIDE } from '../../client/landscape/build.js';
import { buildProps } from '../../client/props/build.js';
import { TREE_MODELS } from '../../client/props/catalog.js';
import { TILE_SIZE } from '../../shared/enums.js';
import { project, unproject } from '../../shared/geo.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { adapter, partsFor } from '../landmarks/elevations.mjs';

// Local look points, horizontal approach normals and subject framing in
// metres. For long routes the subject is the modified span or landing.
const views = {
  'ponte-de-trajano': { at:[0,7,3], normal:[0,1], frame:[80,12] },
  'ponte-de-lima': { at:[27,6,2.49], normal:[0,1], frame:[108,16] },
  'escadario-dos-remedios': { at:[-2,49,-186.25], normal:[0,1], frame:[24,24] },
  'avenida-aliados': { at:[-1.27,-1.47,123.1], normal:[0,1], frame:[6.12,3] },
  'elevador-do-bom-jesus': { at:[-90.9,-28,1.74], normal:[-1,0], frame:[21,10] },
  'antigos-pacos-guimaraes': { at:[.74,5.25,6.12], normal:[0,1], frame:[18,12] },
  'misericordia-de-viana': { at:[5.55,6.1,19.65], normal:[.77,.64], frame:[20,18] },
  'chafariz-praca-da-rainha': { at:[0,2.6,0], normal:[.45,-.89], frame:[6.1,5.65] },
};
const propTrees = new Set([...Object.values(TREE_MODELS), 'fig', 'orange-laden', 'lemon']);
const landscapeTrees = new Set([...CROWN_MODELS, MODEL.OAK, MODEL.CHESTNUT_NEAR, MODEL.CYPRESS, MODEL.MONTADO_OAK]);
const propCanopies = {
  plane:[5,5,13], eucalyptus:[3,7,16], broadleaf:[3.4,2.5,9],
  olive:[3,2,6], 'stone-pine':[5,5,11], 'maritime-pine':[3,5,14],
};
const delta = (a,b) => a.map((v,i) => v-b[i]);
const dot = (a,b) => a.reduce((sum,v,i) => sum + v*b[i], 0);
const cross = ([x,y,z],[u,v,w]) => [y*w-z*v,z*u-x*w,x*v-y*u];

function intersection([a,b,c], origin, ray) {
  const u = delta(b,a), v = delta(c,a), p = cross(ray,v), det = dot(u,p);
  if (Math.abs(det) < 1e-8) return Infinity;
  const offset = delta(origin,a), j = dot(offset,p)/det;
  if (j < 0 || j > 1) return Infinity;
  const q = cross(offset,u), k = dot(ray,q)/det;
  if (k < 0 || j+k > 1) return Infinity;
  const t = dot(v,q)/det;
  return t > 1e-6 ? t : Infinity;
}

function foliage(read) {
  const cache = new Map(), size = TILE_SIZE[0];
  return (e,n) => {
    const minX = Math.floor((e-88)/size), maxX = Math.floor((e+88)/size);
    const minY = Math.floor((n-88)/size), maxY = Math.floor((n+88)/size);
    const nearby = [];
    for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) {
      const key = x + '/' + y;
      if (!cache.has(key)) {
        const tile = read(0,x,y);
        const trees = [];
        if (tile) {
          const input = { ...tile, zone:0, level:0, x, y, size, originX:x*size, originY:y*size };
          for (const {model,matrices:m} of buildProps(input, {quality:'high',detail:2}).instances) {
            if (!propTrees.has(model)) continue;
            const [r,low,high] = propCanopies[model] ?? [4.1,3,11];
            for (let i = 0; i < m.length; i += 16) {
              const s = Math.hypot(m[i],m[i+1],m[i+2]), h = m[i+13];
              trees.push([x*size+m[i+12], y*size-m[i+14], r*s, h+low*m[i+5], h+high*m[i+5]]);
            }
          }
          for (const {model,values:v} of buildLandscape(input).data?.groups ?? []) {
            if (!landscapeTrees.has(model)) continue;
            for (let i = 0; i < v.length; i += STRIDE) {
              const h = v[i+1], height = v[i+5], r = Math.max(v[i+4],v[i+6])*.58;
              trees.push([x*size+v[i],y*size-v[i+2],r,h+height*.27,h+height*1.12]);
            }
          }
        }
        cache.set(key,trees);
      }
      for (const tree of cache.get(key)) if (Math.hypot(e-tree[0],n-tree[1]) <= 88) nearby.push(tree);
    }
    return nearby;
  };
}

function blockedByTrees(trees, eye, end) {
  const [dx,dn,dh] = delta(end,eye);
  for (const [e,n,r,low,high] of trees) {
    const from = dh ? Math.max(0, ((dh > 0 ? low : high)-eye[2])/dh) : 0;
    const to = dh ? Math.min(1, ((dh > 0 ? high : low)-eye[2])/dh) : 1;
    if (from > to || (!dh && (eye[2]<low || eye[2]>high))) continue;
    const t = Math.max(from,Math.min(to,((e-eye[0])*dx+(n-eye[1])*dn)/(dx*dx+dn*dn)));
    if (Math.hypot(e-eye[0]-t*dx,n-eye[1]-t*dn) < r+.25) return true;
  }
  return false;
}

function mountedTriangles(site, groundZ) {
  const model = createLandmark(site.id,{THREE:adapter,groundZ,settings:{quality:'high'}});
  try {
    model.position.y = groundZ;
    model.rotation.y = -site.rotationDeg*Math.PI/180;
    return partsFor(model).flatMap(part => part.triangles);
  } finally {
    disposeLandmark(model);
  }
}

export function cameraScene(read) {
  const world = createWorld(read), treesFor = foliage(read);
  const water = new Map(), size = TILE_SIZE[0];
  function waterAt(e,n) {
    if (!world.ground(0,e,n).water) return -Infinity;
    const x = Math.floor(e/size), y = Math.floor(n/size), key = x+'/'+y;
    if (!water.has(key)) {
      const tile = read(0,x,y);
      water.set(key,tile ? buildWater(tile).filter(mesh => mesh.key === 'gnd.water') : []);
    }
    let surface = -Infinity;
    for (const {positions,indices} of water.get(key)) {
      for (let i = 0; i < indices.length; i += 3) {
        const face = [indices[i],indices[i+1],indices[i+2]].map(index =>
          positions.subarray(3*index,3*index+3));
        const h = intersection(face,[e-x*size,-500,y*size-n],[0,1,0]);
        if (Number.isFinite(h)) surface = Math.max(surface,h-500);
      }
    }
    return surface;
  }
  return { world, treesFor, waterAt };
}

export function unobstructed(scene, shot) {
  const {world,treesFor,waterAt} = scene;
  const [e,n] = project(0,shot.lon,shot.lat);
  const [x,y] = project(0,shot.target.lon,shot.target.lat);
  if (shot.h < waterAt(e,n)+.8 || checkPose(world,shot).before.bad ||
      blockedByTrees(treesFor(x,y),[e,n,shot.h],[x,y,shot.target.h])) return false;
  const site = LANDMARKS.find(record => 'r33-'+record.id === shot.name);
  const [a,b] = project(0,site.lon,site.lat);
  const origin = [e-a,shot.h,b-n], ray = delta([x-a,shot.target.h,b-y],origin);
  let first = Infinity;
  for (const face of mountedTriangles(site,world.ground(0,a,b).h)) {
    first = Math.min(first,intersection(face,origin,ray));
  }
  return Math.abs(first-1)*Math.hypot(...ray) < .6;
}

function approach(scene, site, { at, normal, frame }) {
  const { world, treesFor, waterAt } = scene;
  const [e,n] = project(0,site.lon,site.lat), groundZ = world.ground(0,e,n).h;
  const angle = -site.rotationDeg*Math.PI/180, c = Math.cos(angle), s = Math.sin(angle);
  const rotate = ([x,z]) => [x*c+z*s,z*c-x*s];
  const local = ([x,y,z]) => {
    const [u,v] = rotate([x,z]);
    return [u,groundZ+y,v];
  };
  const center = local(at);
  const triangles = mountedTriangles(site,groundZ).filter(face =>
    ![0,2].some(axis => face.every(p => p[axis] < center[axis] - 84) ||
      face.every(p => p[axis] > center[axis] + 84)));
  const hits = (eye,ray) => {
    let nearest = Infinity;
    for (const face of triangles) nearest = Math.min(nearest,intersection(face,eye,ray));
    return nearest;
  };
  const [baseX,baseY,baseZ] = at;
  const trees = treesFor(e+center[0],n-center[2]);
  const [width,height] = frame;
  const offsets = [0,-.8,.8,-1.7,1.7,-3.3,3.3,-5,5];
  for (const dy of [0,-.8,.8,-1.6,1.6,-2.5,2.5,4,-4]) {
    for (const shift of offsets) {
      const point = local([baseX+normal[1]*shift,baseY+dy,baseZ-normal[0]*shift]);
      for (const distance of width > 50 ? [57,48,67,75,38,33] : [32,37,42,50,59,68,76]) {
        for (const turn of [0,-.17,.17,-.35,.35,-.53,.53,-.76,.76,-1,1,-1.28,1.28,-1.55,1.55,2,-2,2.55,-2.55,Math.PI]) {
          const a = Math.atan2(normal[0],normal[1])+turn;
          const [dx,dz] = rotate([Math.sin(a),Math.cos(a)]);
          const x = point[0]+distance*dx, z = point[2]+distance*dz;
          const ground = Math.max(world.ground(0,e+x,n-z).h,waterAt(e+x,n-z));
          for (const rise of [1.73,3.4,6,8,11,15,20,26]) {
            const eye = [x,ground+rise,z];
            const ray = delta(point,eye);
            const pitch = Math.atan2(ray[1],distance);
            if (Math.abs(pitch) > .52) continue;
            const origin = [e+eye[0],n-eye[2],eye[1]];
            if (blockedByTrees(trees,origin,[e+point[0],n-point[2],point[1]])) continue;
            const hit = hits(eye,ray);
            if ((hit-1)*distance < -4.5 || (hit-1)*distance > 4.5 || hit*distance < 30.2) continue;
            const target = eye.map((v,i) => v+ray[i]*(hit-.20/distance));
            const [lon,lat] = unproject(0,e+x,n-z), [targetLon,targetLat] = unproject(0,e+target[0],n-target[2]);
            const reviewFov = +Math.min(67,Math.max(11,2 * Math.atan(1.13 * Math.max(height,width*9/16)/(2*distance)) * 180/Math.PI)).toFixed(1);
            const shot = { name:'r33-'+site.id,mode:'fly',lat,lon,h:eye[1],yaw:Math.atan2(-ray[0],-ray[2]),pitch,
              time:15,date:'2026-06-21',wait:90,weather:'clear_nortada',
              target:{lon:targetLon,lat:targetLat,h:target[1]},reviewFov };
            const end = [e+target[0],n-target[2],target[1]];
            if (blockedByTrees(trees,origin,end) || checkPose(world,shot).before.bad) continue;
            const clear = [-.33,.33].every(u => {
              const point = center.map((v,i) => v+[-dz,0,dx][i]*u*width);
              const ray = delta(point,eye), hit = hits(eye,ray);
              // Sky, water and open arcades are background if a sight
              // line does not intersect the subject at this station.
              if (!Number.isFinite(hit) || hit > 1.35) return true;
              const q = eye.map((v,i) => v+ray[i]*(hit-.2/distance));
              const end = [e+q[0],n-q[2],q[1]];
              return !blockedByTrees(trees,origin,end) && !world.blocked(0,...origin,...delta(end,origin),
                {id:site.id,osmIds:site.osmIds ?? site.buildingIds});
            });
            if (clear) return shot;
          }
        }
      }
    }
  }
  throw new Error('No clear facade shot for '+site.id);
}

if (import.meta.main) {
  const { values } = parseArgs({options:{out:{type:'string'},tiles:{type:'string',default:'data/tiles-v11'}}});
  if (!values.out) throw new Error('Supply --out for the approach camera file');
  const scene = cameraScene(tileReader(values.tiles));
  const shots = Object.entries(views).map(([id,view]) => {
    const shot = approach(scene,LANDMARKS.find(site => site.id === id),view);
    const [e,n] = project(0,shot.lon,shot.lat), [x,y] = project(0,shot.target.lon,shot.target.lat);
    console.log(id,Math.hypot(e-x,n-y).toFixed(2),shot.reviewFov);
    return shot;
  });
  writeFileSync(values.out,JSON.stringify(shots,null,2)+'\n',{flag:'wx'});
}
