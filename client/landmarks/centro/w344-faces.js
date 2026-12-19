import { archCurve, ModelBuilder } from '../geometry.js';
import { flushSurfaces, quad, triangle } from '../lisboa/geometry.js';
import { frontOf, planStrips } from '../lisboa/wave8-geometry.js';

// Keep the cadastral line at the plinth, corners and eaves. Form a recess
// between those edges so even the outermost moulding stays on the lot.
const defaultRecess = 0.38;
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// Two independently culled batches share the permanent shell and its
// materials. No copies of roof, wall or opening panels across distances.
export function withRanges(build, { materialBatches = false } = {}) {
  return (g, ...args) => {
    const scale = [0.6,0.8,1,1.1][g.detail ?? g.quality];
    const distances = [135,360];
    g.ranges = distances.map((_,i) => {
      const batch = new ModelBuilder(g.THREE,g.materials,i ? 'Window surrounds' : 'Fine joinery');
      batch.surfaces = new Map();
      return batch;
    });
    build(g,...args);
    if (materialBatches) isolateBatches(g);
    for (const [i,batch] of g.ranges.entries()) {
      if (!batch.batches.size && !batch.surfaces.size) continue;
      if (g.fixedTier > i) continue;
      flushSurfaces(batch);
      if (materialBatches) isolateBatches(batch);
      const group = batch.finish();
      if (g.fixedTier !== undefined) g.group.add(group);
      else {
        const lod = new g.THREE.LOD(), hidden = new g.THREE.Group();
        hidden.visible = false;
        lod.addLevel(group,0,0);
        lod.addLevel(hidden,distances[i]*scale,0.1);
        g.group.add(lod);
      }
    }
  };
}

// Let each material build its own instanced primitives. The surface batches
// already build separate geometry, and the empty alternate LODs own none.
function isolateBatches(builder) {
  const byMaterial = new Map();
  for (const [key, batch] of builder.batches) {
    if (!byMaterial.has(batch.material)) {
      const instances = new ModelBuilder(builder.THREE, builder.materials, batch.material);
      instances.weathering = builder.weathering;
      byMaterial.set(batch.material, instances);
    }
    const instances = byMaterial.get(batch.material);
    const primitive = builder.primitives.get(batch.kind);
    if (primitive && !instances.primitives.has(batch.kind)) {
      instances.primitives.set(batch.kind, primitive.clone());
    }
    instances.batches.set(key, batch);
  }
  for (const primitive of builder.primitives.values()) primitive.dispose();
  builder.primitives.clear();
  builder.batches.clear();
  for (const instances of byMaterial.values()) builder.group.add(instances.finish());
}

function frame(g, a, b) {
  const dx = b[0]-a[0], dz = b[1]-a[1];
  return frontOf(g, null, { x:(a[0]+b[0])/2, z:(a[1]+b[1])/2,
    yaw:-Math.atan2(dz,dx), w:Math.hypot(dx,dz) });
}

// Each face owns a contiguous range of surveyed edges. Combining nearly
// collinear segments keeps entrances centred across intermediate OSM nodes.
export function shell(g, part, eave, rise, ridge, faces, secondary, options={}) {
  const margin = options.margin ?? 0.47;
  const rings = part.points ?? part.rings;
  const ring = rings[0];
  const footing = options.footing ?? (options.lift ? undefined : part.footing);
  const base = (g.geographicElevation || part.rings ? part.y : 0) + (options.lift ?? 0);
  const bottom = g.geographicElevation && !options.lift
    ? Math.min(base, ...part.vertexGround) - (options.skirt ?? 0.18) : base;
  const detail = g.detail ?? g.quality;
  const [wall, stone, tile, dark] = options.palette ?? (part.rings
    ? ['stone','trim','roof','detail'] : ['white','lioz','tile','dark']);
  // CentroBuilder also expects a colour stream for each static batch.
  if (part.rings) for (const key of [wall,stone,tile,dark]) {
    if (!g.surfaces.has(key)) g.surfaces.set(key,{positions:[],uvs:[],colors:[]});
  }
  const roofY = base + eave;
  const [rx, rz] = ridge;
  const len = Math.hypot(rx,rz), c = rx/len, s = rz/len;
  const project = ([x,z]) => [x*c+z*s, z*c-x*s];
  const uv = ring.map(project);
  const lo = Math.min(...uv.map(p=>p[1])), hi = Math.max(...uv.map(p=>p[1]));
  const mid = (lo+hi)/2+(options.ridgeOffset ?? 0);
  // An offset ridge gives each slope a different run to its surveyed eave.
  const roofHeight = options.roofAtEaves
    ? v => roofY + rise * (v < mid ? (v - lo) / (mid - lo) : (hi - v) / (hi - mid))
    : v => roofY + rise * (1 - Math.abs(v - mid) / (hi - mid) * 2);
  const top = ([u,v]) => [u*c-v*s, roofHeight(v), u*s+v*c];

  // Split roof facets and matching gable walls on the same rotated ridge.
  const holes = options.court ? rings.slice(1) : [];
  if (!options.openRoof) for (const strip of planStrips([uv,...holes.map(hole=>hole.map(project))],mid)) {
    const [a,b,d,f] = strip.map(top);
    triangle(g,tile,a,b,d);
    triangle(g,tile,a,d,f);
    if (options.soffit) {
      const underside = ([x,,z])=>[x,base,z];
      quad(g,stone,...[f,d,b,a].map(underside));
    }
  }
  function gable(from,to) {
    if(options.clad) return; // The painted boards already reach the roof.
    const a=project(from), b=project(to);
    const t=(mid-a[1])/(b[1]-a[1]);
    const chain = t>0 && t<1 ? [a,lerp(a,b,t),b] : [a,b];
    for (let j=1; j<chain.length; j++) {
      const p=top(chain[j-1]), q=top(chain[j]);
      quad(g,options.gable ?? wall,[p[0],roofY,p[2]],[q[0],roofY,q[2]],q,p);
    }
  }

  function walls(ring, faces, secondary) {
    for (let i=0; i<ring.length;) {
      const first = i, spec = faces[i];
      const recess = spec?.recess ?? defaultRecess;
      const end = i + (spec?.span ?? 1);
      const a = ring[i], b = ring[end%ring.length], f = frame(g,a,b);
      const half = f.w/2-margin;
      const at = (u,d) => {
        const [x,,z] = f.point(u,0,-d);
        return [x,z];
      };
      const vert = ([x,z], y) => [x,y,z];
      const strip = (key,p,q,y,h) => {
        if (key===wall && options.clad) {
          const a=project(p), b=project(q);
          options.clad(p,q,y,t=>top(lerp(a,b,t))[1],(mid-a[1])/(b[1]-a[1]));
        }
        else quad(g,key,vert(p,y),vert(q,y),vert(q,h),vert(p,h));
      };
      const start = base+0.18, stop = roofY-0.21;
      const decorate = spec?.draw ?? (f.w>=(options.minFace??3.3) && !spec ? secondary : null);
      function founded(p,q) {
        const profile=footing(p,q);
        if (options.clad) {
          const a=project(p), b=project(q);
          const low=(t)=>profile[0][1]+(profile.at(-1)[1]-profile[0][1])*t-.28;
          options.clad(p,q,start,t=>top(lerp(a,b,t))[1],(mid-a[1])/(b[1]-a[1]),low);
          return;
        }
        for (let j=1;j<profile.length;j++) {
          const [x,y,z]=profile[j-1], [u,v,w]=profile[j];
          quad(g,wall,[x,Math.min(stop-.1,y-.28),z],[u,Math.min(stop-.1,v-.28),w],[u,stop,w],[x,stop,z]);
        }
      }
      for (let j=i; j<end; j++) {
        const p=ring[j], q=ring[(j+1)%ring.length];
        if (!footing) strip(stone,p,q,bottom,start);
        if(!options.clad) strip(stone,p,q,stop,roofY);
        if (!decorate) {
          if (footing) founded(p,q);
          else strip(wall,p,q,start,stop);
          gable(p,q);
        }
      }
      i=end;
      if (!decorate) continue;
      // Keep the reveal corners exactly on the first and last segment.
      // Intermediate survey nodes may deviate slightly from the chord.
      function corner(p,q) {
        return lerp(p,q,margin/Math.hypot(q[0]-p[0],q[1]-p[1]));
      }
      const left=corner(a,ring[(first+1)%ring.length]);
      const right=corner(b,ring[end-1]);
      const path = [a,left,at(-half,recess),at(half,recess),right,b];
      // Continue the recess up to the tile plane so the gable infill
      // stays behind the pediment and the bell openings.
      for (let j=1;j<path.length;j++) {
        if (footing) founded(path[j-1],path[j]);
        else strip(wall,path[j-1],path[j],start,stop);
        gable(path[j-1],path[j]);
      }
      for (const y of footing ? [stop,roofY] : [start,stop,roofY]) {
        const edges=[left,...ring.slice(first+1,end),right];
        for (let j=1;j<edges.length;j++) {
          const inner = index=>lerp(path[2],path[3],index/(edges.length-1));
          const corners=[edges[j-1],inner(j-1),inner(j),edges[j]].map(p=>vert(p,y));
          quad(g,stone,...(y===stop ? corners : corners.reverse()));
        }
      }

      // Relief extends from just behind the backing wall to the chosen
      // setback. The setback is measured in metres from the surveyed edge.
      const layers = g.ranges.map(batch=>frame(batch,a,b));
      const box = (key,x,y,w,h,setback=0.11,range=2) => {
        const back = recess+0.015;
        (layers[range] ?? f).box(key,x,base+y,w,h,back-setback,-(back+setback)/2);
      };
      const point = (u,y,depth) => f.point(u,base+y,-depth);
      function ribbon(key, lower, upper, depth, closed=false,range=2) {
        const batch = g.ranges[range] ?? g;
        for (let j=1;j<lower.length;j++) {
          const a=lower[j-1], b=lower[j], p=upper[j-1], q=upper[j];
          const on = v=>point(...v,depth), behind = v=>point(...v,recess);
          quad(batch,key,on(a),on(b),on(q),on(p));
          if (closed) quad(batch,key,behind(p),behind(q),behind(b),behind(a));
          quad(batch,key,on(p),on(q),behind(q),behind(p));
          quad(batch,key,on(b),on(a),behind(a),behind(b));
          if (j===1) quad(batch,key,on(a),on(p),behind(p),behind(a));
          if (j===lower.length-1) quad(batch,key,on(q),on(b),behind(b),behind(q));
        }
      }
      function pilaster(x,y,h,w) {
        box(stone,x,y,w,h,0.12);
        if (!detail) return;
        box(stone,x,y,w*1.29,0.36,0.065);
        box(stone,x,y+h-0.27,w*1.32,0.27,0.052);
        if (detail>=2) {
          box(stone,x,y+h-0.46,w*1.13,0.12,0.081,0);
          box(stone,x,y+0.37,w*1.14,0.11,0.083,0);
        }
      }
      function opening(x,y,w,h,rise=0,door=false,lobes=false) {
        const border = door ? 0.22 : 0.145;
        box(dark,x,y,w,h,0.305);
        for (const sign of [-1,1]) box(stone,x+sign*(w+border)/2,y,border,h,0.15,1);
        box(stone,x,y-0.12,w+2*border+0.14,0.12,0.075,1);
        if (rise) {
          const segments = lobes ? 12+detail*6 : (door ? 8+detail*4 : 4+detail*2);
          const curve = delta => archCurve(w+2*delta,rise+delta,options.pointed,segments)
            .map(([u,v])=>[x+u,y+h+v*(lobes ? 0.84+0.16*Math.cos(6*Math.PI*u/(w+2*delta)) : 1)]);
          const inner = curve(0);
          ribbon(dark,inner.map(([u])=>[u,y+h]),inner,0.305);
          ribbon(stone,inner,curve(border),0.15,false,1);
          if (door && detail) {
            ribbon(stone,curve(border),curve(border+0.11),0.086,false,0);
            for (const sign of [-1,1]) box(stone,x+sign*(w/2+border+0.055),y,0.11,h,0.086,0);
            box(stone,x,y+h+rise-0.06,0.24,border+0.24,0.05,0);
          }
        } else box(stone,x,y+h,w+2*border,0.19,0.14,1);
        if (detail) {
          box(door ? dark : stone,x,y,0.065,h,0.235,0);
          for (const t of (door ? [0.2,0.8] : [0.57])) box(door ? dark : stone,x,y+t*h,w,0.065,0.22,0);
        }
        if (detail>=2) {
          for (const sign of [-1,1]) {
            if (door) box(stone,x+sign*(w/2+border/2),y+h-0.18,border+0.28,0.18,0.044,0);
            else box(dark,x+sign*w/4,y,0.036,h,0.265,0);
          }
          if (!rise) box(stone,x,y+h+0.19,w+2*border+0.17,0.095,0.067,0);
        }
      }
      // Height at a given position on a recessed gable, including off-centre ridges.
      const ceiling = u=>top(project(at(u,recess)))[1]-base;
      decorate({edge:first,ceiling,point,box,opening,pilaster,ribbon,half,detail,stone,dark,wall,eave});
    }
  }
  walls(ring,faces,secondary);
  for (const hole of holes) walls(hole,{},options.court===true ? null : options.court);
}
