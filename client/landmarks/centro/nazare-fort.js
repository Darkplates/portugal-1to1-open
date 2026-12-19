import { coping } from './w344-round17.js';
import { shell } from './w344-faces.js';
import { bays } from './w344-round3.js';
// The engine attaches props before landmarks. Suppress only the surveyed point
// in this tile, without changing worker-owned buffers or the shared prop model.
export function replaceFortLight(model, light) {
  model.addEventListener?.('added', () => {
    const { x, z } = model.position, yaw = model.rotation.y;
    const px = x + light.x * Math.cos(yaw) + light.z * Math.sin(yaw);
    const pz = z - light.x * Math.sin(yaw) + light.z * Math.cos(yaw);
    for (const mesh of model.parent.children) {
      if (mesh.userData?.meshKey !== 'prop.lighthouse' || !mesh.isInstancedMesh) continue;
      const data = mesh.instanceMatrix.array;
      for (let i = 0; i < mesh.count; i++) {
        const k = i * 16;
        if (Math.hypot(data[k + 12] - px, data[k + 14] - pz) > 0.1) continue;
        if (mesh.count === 1) mesh.count = 0;
        else {
          mesh.instanceMatrix = mesh.instanceMatrix.clone();
          mesh.instanceMatrix.array.copyWithin(k, (mesh.count - 1) * 16, mesh.count * 16);
          if (mesh.instanceColor) {
            mesh.instanceColor = mesh.instanceColor.clone();
            mesh.instanceColor.array.copyWithin(i * 3, (mesh.count - 1) * 3, mesh.count * 3);
          }
          mesh.count--;
        }
        break;
      }
    }
  });
}

function lantern(g, { x, z }, y) {
  g.box('trim', x, y, z, 3.1, .48, 3.1);
  g.box('roof', x, y + .48, z, 2.64, 4.93, 2.64);
  g.box('trim', x, y + 5.41, z, 3.34, .3, 3.34);
  g.cylinder('roof', x, y + 5.71, z, 1.04, .46, 12);
  g.cylinder('detail', x, y + 6.17, z, .92, 1.11, 12);
  g.cylinder('roof', x, y + 7.28, z, 1.13, .72, 12, .09);
  for (const side of [-1, 1]) {
    g.box('detail', x, y + 2.8, z + side * 1.33, .54, .88, .04);
    g.box('detail', x + side * 1.33, y + 2.8, z, .04, .88, .54);
    for (const cross of [-1, 1]) {
      g.box('roof', x + side * 1.52, y + 5.71, z + cross * 1.52, .08, .85, .08);
    }
    g.box('roof', x, y + 6.52, z + side * 1.52, 3.12, .08, .08);
    g.box('roof', x + side * 1.52, y + 6.52, z, .08, .08, 3.12);
  }
  g.box('detail', x, y, z + 1.34, .94, 2.1, .08);
  // Ember R2: dressed bands wrap the lantern shaft and jambs frame its door.
  g.box('trim', x, y + 1.45, z, 2.86, .22, 2.86);
  g.box('trim', x, y + 4.3, z, 2.86, .22, 2.86);
  for (const side of [-1, 1]) g.box('trim', x + side * .56, y + .08, z + 1.36, .16, 2.1, .08);
}

export function nazareFort(g, [fort, light], record, ctx) {
  const ring = fort.rings[0], deck = fort.h;
  const angle = record.rotationDeg * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const grade = (x, z, fallback = 0) => {
    if (![ctx.e, ctx.n, ctx.groundZ].every(Number.isFinite)) return fallback;
    const h = ctx.world?.sampleGround?.(ctx.e + c*x - s*z, ctx.n - s*x - c*z);
    // A neighbouring L0 may still be loading. Reject coarse cliff outliers.
    return Number.isFinite(h) && Math.abs(h - ctx.groundZ) < deck - 1 ? h - ctx.groundZ : fallback;
  };
  // Sample the battered footing along the curtain as well as at every
  // surveyed corner. Keep the terrace level across both sides of the seam.
  const skirt = ring.flatMap(([x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length];
    const count = Math.ceil(Math.hypot(u-x, v-z) / 2);
    return Array.from({ length: count }, (_, j) => {
      const a = x + (u-x)*j/count, b = z + (v-z)*j/count;
      return [a, grade(a, b, -.34) - .22, b];
    });
  });
  // Scaling about the centre would push the re-entrant gate walls
  // across the cadastral line. Keep the footing vertical in the notch.
  const inset = (x,z) => z>12 && Math.abs(x)<4 ? [x,z] : [x*.985,z*.985];
  const shoulder = ([x,,z]) => { const [u,v]=inset(x,z); return [u,1.45,v]; };
  for (let i = 0; i < skirt.length; i++) {
    const a = skirt[i], b = skirt[(i+1) % skirt.length];
    const u = Math.hypot(b[0]-a[0], b[2]-a[2]) / 3;
    g.quad('stone', a, b, shoulder(b), shoulder(a), [[0,a[1]/3],[u,b[1]/3],[u,.48],[0,.48]]);
  }
  const upper = ring.map(([x,z]) => inset(x,z));

  shell(g,{...fort,rings:[upper]},deck-1.45,0,[1,0],{14:{span:2,recess:1.04,draw(f){
    f.opening(0,0.19,2.1,1.67,0.92,true);
    for(const s of [-1,1]){
      f.pilaster(s*1.6,0.2,2.41,0.39);
      f.box('trim',s*1.56,2.55,0.68,0.29,0.04);
      // Ember R2: jamb bases and a threshold step dress the land gate.
      f.box('trim',s*1.6,0.18,0.62,0.34,0.08,1);
    }
    f.box('trim',0,2.94,1.85,0.32,0.056);
    f.box('trim',0,0.04,3.1,0.22,0.08,1);
    // Ember s0-r71: a keystone closes the land-gate arch, jamb base
    // slabs ground the gate pilasters and a stone escutcheon sits above
    // the gate band.
    if(f.detail>=2){
      f.box('trim',0,2.58,0.38,0.38,0.06,1);
      for(const s of [-1,1]) f.box('trim',s*1.6,0.12,0.68,0.28,0.07,1);
      f.box('stone',0,3.2,0.56,0.32,0.07,1);
    }
  }}},f=>{
    f.box('trim',0,2.95,f.half*2,0.22,0.088);
    // Ember R2: corbels carry the parapet band, sills dress the curtain
    // slits and stone strips mark the curtain ends at the bastions.
    if(f.detail>=2 && f.half>2) bays(f,1.9,x=>f.box(f.stone,x,2.42,0.34,0.5,0.1,0));
    for(const s of [-1,1]) f.box(f.stone,s*(f.half-0.35),0.25,0.55,2.55,0.1,1);
    if(f.half>3){
      for(const s of [-1,1]) {
        f.opening(s*f.half*0.49,1.15,0.49,0.84,0.22);
        f.box('trim',s*f.half*0.49,0.92,1.05,0.18,0.09,1);
      }
    }
    // Ember s0-r71: a dressed plinth course grounds every curtain face,
    // lintels dress the curtain slits and cap slabs finish the end
    // strips of the long seaward curtain.
    if(f.detail>=2){
      f.box(f.stone,0,0.32,2*f.half,0.36,0.08,1);
      if(f.half>3) for(const s of [-1,1]) f.box('trim',s*f.half*0.49,2.16,0.98,0.16,0.07,1);
      if(f.edge===0) for(const s of [-1,1]) f.box(f.stone,s*(f.half-0.35),2.78,0.72,0.3,0.08,1);
    }
  },{lift:1.45,palette:['stone','stone','trim','detail']});
  coping(g,upper,deck,'stone','trim');
  // The already claimed building part 758131656 gives the raised
  // western terrace. Reuse shared survey corners at the cliff edge.
  const platform=[[1.38,-6.25],...upper.slice(6,10),[2.01,6.92]];
  shell(g,{...fort,rings:[platform]},2,0,[1,0],{},f=>{
    f.box('trim',0,1.42,2*f.half,0.24,0.14);
    for(const s of [-1,1]) f.box(f.stone,s*(f.half-0.3),0.2,0.5,1.7,0.09,1);
    if(f.edge===5) f.opening(0,0.2,1.37,1.22,0.28);
  },{lift:deck,palette:['stone','stone','trim','detail']});
  for(let i=0;i<10;i++){
    g.box('stone',1.99+i*0.32,deck,4.76,0.34,2-i*0.2,2.4);
  }
  for(const [x,z] of [[11.3,17.92],[10.61,-4.43],[8.18,-17.29],[-11.26,19.37]]){
    // Corbelled stone bracket under each sentry box (Ember R2).
    g.box('stone',x,deck-0.82,z,1.5,0.74,1.5);
    g.cylinder('stone',x,deck-0.09,z,1.11,0.43,8);
    g.cylinder('trim',x,deck+0.32,z,0.98,1.89,8);
    g.cylinder('stone',x,deck+2.2,z,1.09,0.74,8,0.14);
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4;
      g.ranges[1].box('detail',x+0.93*Math.sin(a),deck+1.06,z+0.93*Math.cos(a),0.17,0.61,0.23,a);
    }
  }
  lantern(g,light,deck);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    g.ranges[0].box('roof',light.x+0.91*Math.cos(a),deck+6.17,light.z+0.91*Math.sin(a),0.08,1.11,0.08);
  }
}
