import { planStrips } from '../lisboa/wave8-geometry.js';
import { at, footprint } from './geometry.js';
import { plazaHeight } from './wave4-geometry.js';
import { shell } from './w344-faces.js';
import { bays, band, wheel, archivolts } from './w344-round3.js';
import { pavilion, bells } from './w344-round4.js';
import { clock } from './w344-round5.js';
import { signedArea } from '../../buildings/polygon.js';

const sides=[-1,1];
const masonry=['stone','trim','roof','detail'];

// Loft courses directly from a clockwise survey. Each row terminates
// on the previous course, including the horizontal lips of the cornice.
function courses(g,p,rows) {
  const ring=p.rings[0];
  const row=([h,r])=>ring.map(([x,z])=>[p.x+r*(x-p.x),p.y+h,p.z+r*(z-p.z)]);
  let last=row(rows[0]);
  for(const entry of rows.slice(1)){
    const next=row(entry);
    for(let i=0;i<ring.length;i++){
      const j=(i+1)%ring.length, key=entry[2];
      if(entry[1]) g.quad(key,last[i],last[j],next[j],next[i]);
      else g.triangle(key,last[i],last[j],next[i]);
    }
    last=next;
  }
}

// Windows stand on a continuous recessed drum. Use the actual chord
// normals so the rear face intersects the masonry on both ends.
function drum(g,p,scale,y,h) {
  const ring=p.rings[0];
  ring.forEach(([x,z],i)=>{
    const [u,v]=ring.at(i-1), dx=x-u,dz=z-v,len=Math.hypot(dx,dz);
    const a=-Math.atan2(dz,dx);
    const panel=(batch,key,w,b,height,depth)=>{
      const offset=depth/2-0.02;
      batch.box(key,p.x+scale*((x+u)/2-p.x)-dz*offset/len,p.y+b,
        p.z+scale*((z+v)/2-p.z)+dx*offset/len,w,height,depth,a);
    };
    const w=scale*len;
    if(w<0.7) return;
    panel(g,'detail',w*0.68,y,h,0.11);
    panel(g.ranges[1],'trim',w*0.78,y-0.14,0.16,0.2);
    panel(g.ranges[0],'trim',0.085,y,h,0.15);
  });
}

export function estrela(g,[tower,...domes]) {
  courses(g,tower,[[0,1],[0.65,1,'stone'],[0.65,0.88,'trim'],[1.31,0.88,'stone'],
    [1.31,0.76,'trim'],[2.05,0.76,'stone'],[2.05,0.67,'trim'],[5.86,0.52,'stone'],
    [5.86,0.59,'trim'],[6.22,0.59,'stone'],[6.22,0.44,'trim'],[6.22,0,'stone']]);
  // The summit marker's notched crown rises from the continuous ashlar
  // cornice. All faces reuse the surveyed drum and stone batch.
  const marker=tower.rings[0];
  for(let i=0;i<marker.length;i+=2){
    const a=marker[i],b=marker[(i+1)%marker.length];
    const p=([x,z],r,y)=>[tower.x+r*(x-tower.x),tower.y+y,tower.z+r*(z-tower.z)];
    const vertices=[p(a,.59,6.21),p(b,.59,6.21),p(b,.44,6.21),p(a,.44,6.21),
      p(a,.59,7),p(b,.59,7),p(b,.44,7),p(a,.44,7)];
    g.facets(vertices,[['stone',0,1,5,4],['stone',1,2,6,5],['stone',2,3,7,6],
      ['stone',3,0,4,7],['trim',4,5,6,7]]);
  }
  for(const p of domes){
    const y=p.h*0.35;
    courses(g,p,[[0,1],[0.68,1,'stone'],[0.68,0.89,'detail'],[y-0.75,0.89,'stone'],
      [y-0.75,0.96,'trim'],[y-0.51,0.96,'trim'],[y-0.51,0.935,'stone'],
      [y-0.25,0.935,'trim'],[y,0.83,'detail'],
      ...Array.from({length:7},(_,i)=>{
        const t=(i+1)/7;
        return [y+(p.h-y)*t,i===6?0:Math.sqrt(1-(1.55*t-0.55)**2),'roof'];
      })]);
    drum(g,p,0.89,y-2.85,1.52);
  }
}

export function berlenga(g,[light,...quarters]) {
  const ring=[[-3.85,-3.85],[-3.85,3.85],[3.85,3.85],[3.85,-3.85]];
  shell(g,{...light,rings:[ring]},21.8,0,[1,0],{},f=>{
    band(f,0.2,0.78);
    band(f,3.8,0.42);
    band(f,20.62,0.44);
    band(f,21.06,0.53,0.04);
    for(const s of sides) {
      f.pilaster(s*3,0.8,19.82,0.52);
      f.ribbon('trim',[[s*1.52,18.96],[s*1.92,18.96]],[[s*1.2,20.62],[s*2.24,20.62]],0.13);
    }
    for(const y of [7.6,11.9,16.2]) {
      f.box('roof',0,y-0.21,1.53,2.34,0.32);
      f.box('detail',0,y,1.12,1.92,0.19);
      f.box('trim',0,y+0.9,1.13,0.11,0.12,1);
      // Ember R7: dressed sills under the three shaft lights on every
      // face of the square lighthouse tower.
      f.box('trim',0,y-0.48,1.92,0.22,0.07,1);
      // Ember R7: a lintel bar crosses each shaft light at close range.
      if(f.detail>=2) f.box('trim',0,y+0.82,1.35,0.2,0.06,0);
    }
    // Ember R7: corbels carry the gallery band of the tower.
    if(f.detail>=2) bays(f,2.3,x=>f.box('trim',x,20.08,0.42,0.34,0.08,0));
  });
  const lamp={...light,rings:[Array.from({length:16},(_,i)=>[3.2*Math.sin(i*Math.PI/8),3.2*Math.cos(i*Math.PI/8)])]};
  courses(g,lamp,[[21.8,1],[22.95,1,'roof'],[23.19,0.82,'roof'],[25.94,0.82,'detail'],
    [25.94,0.96,'roof'],[26.34,0.96,'roof'],[27.65,0.65,'roof'],[28.42,0.12,'roof'],[29,0,'roof']]);
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8;
    g.ranges[1].box('roof',2.62*Math.sin(a),23.14,2.62*Math.cos(a),0.17,2.89,0.17,a);
  }
  for(const s of sides) for(const a of [0,1]){
    const rail=(u,y,w,h)=>g.ranges[1].box('roof',a?u:s*3.59,y,a?s*3.59:u,a?w:0.13,h,a?0.13:w);
    for(let i=-3;i<=3;i++) rail(i*1.19,21.77,0.13,1.1);
    rail(0,22.74,7.27,0.14);
  }
  quarters.forEach((p,i)=>shell(g,p,p.h-1.08,1.08,i?[1,-0.27]:[0.26,1],{},f=>{
    band(f,0.22,0.39);
    bays(f,3.7,(x,w)=>{
      f.box('roof',x,1.01,1.82,1.61,0.34);
      f.opening(x,1.04,0.98,1.54);
      // Ember R7: sills under the keeper-house lights.
      f.box(f.stone,x,0.78,1.36,0.22,0.07,1);
    });
    // Ember R7: corbels under the quarters eaves band at close range.
    if(f.detail>=2) bays(f,3.4,x=>f.box(f.stone,x,p.h-1.5,0.4,0.3,0.08,0));
  }));
}

export function monsanto(g,[tower,...houses]) {
  shell(g,tower,10,0,[1,0],{},f=>{
    band(f,0.26,0.56);
    band(f,6.21,0.27);
    band(f,9.24,0.49);
    for(const s of sides) f.pilaster(s*1.74,0.62,8.74,0.32);
    if(f.edge===1 || f.edge===4) clock(f,4.52,1.19,'trim','detail');
    f.opening(0,6.66,1.78,1.22,0.91);
    f.ribbon('trim',[[-0.61,7],[0.61,7]],[[-0.23,7.95],[0.23,7.95]],0.16);
    // Ember s0-r61: a sill and keystone dress the tower opening, a
    // plinth lip caps the foot band, and corbels carry the top band
    // at close range.
    f.box('trim',0,6.38,2.3,0.18,0.06,1);
    f.box('trim',0,8.05,0.32,0.42,0.07,1);
    f.box('trim',0,0.92,2*f.half,0.18,0.06,1);
    if(f.detail>=2) for(const x of [-1.3,0,1.3]) f.box('trim',x,8.72,0.34,0.34,0.08,0);
    // The clock tower's masonry cornice projects below its distinctive trophy.
    f.box('trim',0,9.52,2*f.half,0.24,0.2);
    f.box('trim',0,9.76,2*f.half,0.14,0.15,1);
  },{palette:['stone','trim','trim','detail']});
  // The village trophy sits on the coping.
  const f=at(g,tower);
  f.box('detail',0,10,0,0.18,0.8,0.18);
  f.profile('trim',[[-0.96,11.76],[-0.36,11.28],[0.18,11.28],[0.41,12],
    [0.74,11.89],[0.98,11.64],[0.69,11.61],[0.49,10.88],[0,10.56],[-0.62,10.86]],0,0.2);
  for(const p of houses){
    if(p.role==='rock'){
      courses(g,p,[[-2.16,0.78],[0.4,1,'stone'],[3.65,0.88,'stone'],[5.6,0.51,'stone'],[6,0,'stone']]);
      continue;
    }
    const a=p.yaw*Math.PI/180;
    shell(g,p,p.h-1.34,1.34,[Math.cos(a),Math.sin(a)],{},b=>{
      band(b,b.eave-0.48,0.21);
      bays(b,3.4,(x,w)=>{
        if(Math.abs(x)<0.2) {
          b.opening(x,0.19,1.32,2.23);
          b.box(b.stone,x,2.42,Math.min(w-.2,1.93),0.23,0.14);
          // Ember s0-r61: a granite threshold step grounds each
          // house door at close range.
          if(b.detail>=2) b.box(b.stone,x,0.02,Math.min(w-.2,1.93),0.18,0.06,0);
        }
        else {
          b.box('detail',x,1,1.02,1.19,0.29);
          b.box('trim',x,0.88,1.37,0.13,0.09,1);
          if(g.quality) b.box('trim',x,1,0.08,1.19,0.17,0);
          // Ember s0-r61: a deeper stone sill lip steps below each
          // ground-floor house light.
          b.box(b.stone,x,0.64,1.55,0.16,0.06,1);
        }
        if(b.eave>5.34){
          b.box('detail',x,b.eave-2.37,1.05,1.39,0.29);
          b.box('trim',x,b.eave-0.98,Math.min(1.47,w-.2),0.20,0.13,1);
          if(g.quality) b.box('trim',x,b.eave-2.48,Math.min(1.37,w-.2),0.13,0.14,0);
        }
      });
    });
    if(p.role==='boulder-house') courses(g,p,[[3.96,0.76],[5.16,1,'stone'],[6.1,0.84,'stone'],[6.5,0,'stone']]);
  }
}

export function fruit(g,[p]){
  // Keep the original stall centres and sampled heights on the sloping square.
  let stall=0;
  for(const z of [-6,-1.7,3.4,7.7]) for(let x=-p.w*0.31;x<p.w*0.31;x+=3.4){
    const y=plazaHeight(p.surface,x,z);
    const key=Math.round(x/3.4+z)%3?'stone':'roof';
    g.box('detail',x,y+0.74,z,2.38,0.2,1.42);
    for(const s of sides) for(const t of sides)
      g.box('detail',x+s*1.03,y,z+t*0.61,0.092,2.4,0.092);
    for(const s of sides){
      const edge=z+s*1.02;
      for(let i=0;i<5;i++){
        const a=x-1.5+i*0.6,b=a+0.6;
        const cloth=i%2?'trim':key;
        const panel=[[a,y+2.63,z],[b,y+2.63,z],[b,y+2.2,edge],[a,y+2.2,edge]];
        g.quad(cloth,...(s===1?panel.reverse():panel));
        if(g.quality){
          const middle=(a+b)*.5;
          const hem=[[a,y+2.2,edge],[a,y+2.04,edge],[middle,y+1.98,edge],
            [b,y+2.04,edge],[b,y+2.2,edge]];
          for(let j=1;j<hem.length-1;j++){
            const face=[hem[0],hem[j],hem[j+1]];
            g.triangle(cloth,...(s===-1?face.reverse():face));
          }
        }
      }
    }
    g.ranges[1].box('trim',x,y+0.94,z,1.96,0.09,1.1);
    // Ember s0-r57: a panelled counter front below the table slab
    // at medium range, and a lantern hanging from the front cloth
    // edge at close range on every stall of the market rows.
    g.ranges[1].box('trim',x,y+0.24,z+0.62,2.2,0.5,0.06);
    // Ember s0-r60: a painted sign panel hanging below the front
    // cloth edge of every stall, on the existing cloth surfaces.
    if(g.quality) g.quad(stall%2?'trim':'roof',
      [x-0.8,y+2.18,z+1.04],[x+0.8,y+2.18,z+1.04],
      [x+0.8,y+1.9,z+1.04],[x-0.8,y+1.9,z+1.04]);
    // Ember s0-r60: a ridge pole along the canopy tops of the
    // front row at close range, with a produce crate stacked at
    // the end of alternate front stalls at medium range.
    if(z===-6 && g.quality) g.ranges[0].box('stone',x,y+2.52,z,2.7,0.11,0.11);
    if(z<0 && stall%2===0 && g.quality) g.ranges[1].box('trim',x+1.55,y+0.12,z+0.55,0.66,0.48,0.66);
    if(stall++%2===0) g.ranges[0].box('roof',x,y+1.9,z+0.92,0.24,0.32,0.24);
    for(const dx of (g.quality?[-0.64,0,0.64]:[0])){
      g.ranges[0].box(dx?'roof':'stone',x+dx,y+1.03,z-dx*.09,0.56,dx?0.25:0.19,0.91);
    }
  }
}

export function alcobaca(g,[church,left,right,...wings]){
  shell(g,church,19,5.6,[0,1],{0:{span:2,draw(f){
    archivolts(f,0.24,4.96,3.49,3.87,5,true);
    wheel(f,13.63,3.13,12);
    band(f,9.12,0.44);
    band(f,18.16,0.49);
    for(const s of sides){
      f.pilaster(s*5.31,0.29,17.92,0.8);
      f.opening(s*9.34,0.28,2.73,3.57,1.8,true);
      f.opening(s*9.34,10.05,2.34,4.08,1.42);
      f.ribbon('trim',[[0,22.43],[s*5.79,19.04]],[[0,23.12],[s*5.79,19.73]],0.09,true);
    }
  }}},f=>{
    if(f.half>5) bays(f,7.7,x=>{
      f.box('detail',x,9.2,1.64,6.52,0.29);
      f.box('trim',x,9.2,0.14,6.52,0.16,1);
      f.pilaster(x+2,0.25,18.3,0.85);
    });
  },{pointed:true});
  for(const s of sides) pavilion(g,church,-0.71+s*9.37,47.51,7.57,18.2,29.8,33.8,masonry,f=>{
    f.box('detail',0,0.92,1.67,2.35,0.27);
    band(f,4.55,0.56);
    if(g.quality) bells(f,5.47);
    else f.box('detail',0,6.61,1.94,3.11,0.24);
    band(f,10.82,0.52);
  });
  const gallery=f=>{
    band(f,0.35,0.65);
    band(f,6.13,0.42);
    band(f,12.25,0.52);
    bays(f,5.55,(x,step)=>{
      for(const y of [2.26,7.35]){
        f.box('detail',x,y,1.84,3.01,0.31);
        if(!g.quality) continue;
        f.box('trim',x,y-0.21,2.41,0.21,0.08,1);
        f.box('trim',x,y+3.01,2.34,0.3,0.13,1);
        f.box('trim',x,y,0.105,3,0.19,0);
      }
      if(g.quality) f.pilaster(x+step*0.39,0.96,11.27,0.61);
    });
  };
  for(const p of [left,right]) shell(g,p,13,3,[1,0],{[p===left?1:0]:{draw:gallery}},null,{court:true});
  for(const p of wings){
    if(p.role==='chimney'){
      courses(g,{...p,rings:[[[-82,-7],[-82,-0.2],[-75,-0.2],[-75,-7]]]},
        [[12,1],[19,0.64,'stone'],[19,0.74,'trim'],[19.8,0.74,'trim'],[19.8,0.6,'stone'],
          [22.1,0.6,'stone'],[22.1,0.68,'trim'],[23,0.68,'trim'],[23,0,'detail']]);
      continue;
    }
    shell(g,p,p.h-2.35,2.35,p.w>p.d?[1,0]:[0,1],{},f=>{
      if(f.half<8) return;
      band(f,f.eave-0.62,0.33);
      bays(f,g.quality?6.4:10,x=>{
        f.box('detail',x,f.eave-4.1,1.55,2.61,0.27);
        if(g.quality && f.eave>9) f.box('detail',x,1.5,1.34,2,0.27);
      });
    },{court:true});
  }
}

export function coimbraStadium(g,[p,pitch,track,...annexes]){
  const [outside,inside]=p.rings;
  const inward = Math.sign(signedArea(outside));
  const seat=(i,t)=>{
    const [x,z]=inside[i];
    // The west stand has two rings, with a deeper separation for its concourse.
    const west=Math.max(0,Math.min(1,(-x-8)/28));
    const tierBreak=t<.58 ? -.55*t/.58 : .65*(1-t)/.42;
    return [x*(1+.37*t),2+12*t+west*tierBreak,z*(1+.16*t)];
  };
  const rim=inside.map((_,i)=>{const [x,,z]=seat(i,1);return [x,z];});
  // The concrete deck joins the top seating row to the outside curtain.
  for(const strip of planStrips([outside,rim],0))
    g.quad('trim',...strip.map(([x,z])=>[x,14,z]));
  outside.forEach(([x,z],i)=>{
    const [u,v]=outside.at(i-1);
    const length=Math.hypot(u-x,v-z);
    if(length<.0001) return;
    const count=Math.ceil(length/8);
    const pt=(t,y,d=0)=>[u+(x-u)*t-inward*(z-v)*d/length,y,v+(z-v)*t+inward*(x-u)*d/length];
    for(let j=0;j<count;j++){
      const lo=j/count,hi=(j+1)/count,m=lo+0.12/count;
      const panel=(key,a,b,y,h)=>g.quad(key,pt(a,y),pt(b,y),pt(b,h),pt(a,h));
      if (p.footing) {
        const [ax,,az]=pt(lo,0), [bx,,bz]=pt(hi,0);
        const base=p.footing([ax,az],[bx,bz]);
        g.quad('stone',pt(lo,Math.min(2.3,base[0][1]-.28)),
          pt(hi,Math.min(2.3,base.at(-1)[1]-.28)),pt(hi,2.4),pt(lo,2.4));
      } else panel('stone',lo,hi,0,2.4);
      panel('trim',lo,m,2.4,13);
      panel('trim',m,hi,7.1,7.7);
      panel('trim',lo,hi,13,14);
      if(length/count<2.1 || Math.abs(z-v)<1.9*Math.abs(x-u) || Math.abs((x+u)/2)<65) {
        panel('stone',m,hi,2.4,7.1);
        panel('stone',m,hi,7.7,13);
        continue;
      }
      // Reveal returns shelter the dark curtain wall behind the pale structure.
      // The ground-contact strip above is retained from the v10 footing repair.
      const top=13, left=m+.28/length, right=hi-.39/length;
      const corner=(t,h)=>pt(t,h,.31);
      for (const [a,b] of [[m,left],[right,hi]]) {
        const [ax,,az]=pt(a,0), [bx,,bz]=pt(b,0);
        const ground=p.footing?.([ax,az],[bx,bz]);
        const bed0=ground ? Math.min(2.3,ground[0][1]-.28) : 0;
        const bed1=ground ? Math.min(2.3,ground.at(-1)[1]-.28) : 0;
        // Continue a structural mullion down to the actual local plinth.
        g.quad('trim',pt(a,bed0,.005),pt(b,bed1,b===hi?0:.005),pt(b,top),pt(a,top));
      }
      g.quad('trim',pt(left,top),pt(left,2.4),corner(left,2.4),corner(left,top));
      g.quad('trim',pt(right,2.4),pt(right,top),corner(right,top),corner(right,2.4));
      const mid=(left+right)/2, half=.045/length;
      for (const [bottom,ceiling] of [[2.4,7.1],[7.7,top]]) {
        g.quad('stone',corner(left,bottom),corner(right,bottom),corner(right,ceiling),corner(left,ceiling));
        g.quad('trim',pt(left,bottom),pt(right,bottom),corner(right,bottom),corner(left,bottom));
        g.quad('trim',pt(right,ceiling),pt(left,ceiling),corner(left,ceiling),corner(right,ceiling));
        g.quad('trim',pt(mid-half,bottom,.29),pt(mid+half,bottom,.29),
          pt(mid+half,ceiling,.29),pt(mid-half,ceiling,.29));
      }
      // Ember s1 r71: white transoms cross both glazed ribbons of the
      // east-stand bays facing the approach, in front of the glass plane.
      if ((x + u) / 2 > 0 && Math.abs((z + v) / 2) < 40) {
        const yaw = -Math.atan2(z - v, x - u);
        const span = Math.max(1.2, (right - left) * length - 0.36);
        for (const level of [4.72, 10.32]) {
          const [px,,pz] = pt(mid, level, .26);
          g.ranges[0].box('trim',px,level,pz,span,0.11,0.06,yaw);
        }
      }
    }
  });
  const rows=[6,9,12,16][g.quality];
  for(let i=0;i<inside.length;i++){
    const j=(i+1)%inside.length;
    for(let k=0;k<rows;k++){
      const a=seat(i,k/rows),b=seat(j,k/rows),c=seat(j,(k+1)/rows),d=seat(i,(k+1)/rows);
      const u=[a[0],d[1],a[2]],v=[b[0],c[1],b[2]];
      g.quad('stone',a,b,v,u);
      g.quad(k%4?'stone':'trim',u,v,c,d);
      if(!k) g.quad('trim',[a[0],0,a[2]],[b[0],0,b[2]],b,a);
    }
  }
  for(const s of sides){
    for(let k=-7;k<=7;k++){
      const z=10*k;
      g.box('trim',s*79,13.85,z,1.64,9.43,1.8);
      g.ranges[1].beam('trim',[s*79,18,z],[s*63,25.44,z],0.94,1);
      g.beam('trim',[s*81,23,z],[s*50,27,z],1,1.22);
      if(Math.abs(k)===7){
        g.box('trim',s*79,23,z,0.65,7,0.65);
        g.box('stone',s*79,28.52,z,1,1.32,6.43);
      }
    }
    const panel=[[s*50,27,-70],[s*50,27,70],[s*81,23,70],[s*81,23,-70]];
    g.quad('trim',...(s>0?panel:panel.reverse()));
    g.quad('trim',...panel.reverse().map(([x,y,z])=>[x,y-0.42,z]));
    g.beam('trim',[s*50,27,-70],[s*50,27,70],1.12,1.12);
  }
  footprint(g,{...track,y:-0.21},'detail',0.12);
  footprint(g,{...track,y:-0.21,rings:[track.rings[1].slice().reverse()]},'roof',0.15);
  const field=at(g,pitch);
  field.box('roof',0,0,0,pitch.w,0.21,pitch.d);
  const lines=at(g.ranges[0],pitch);
  for(const s of sides){
    lines.box('trim',32.7*s,0.2,0,0.21,0.04,110);
    lines.box('trim',0,0.2,54.9*s,65.6,0.04,0.21);
    lines.box('trim',0,0.2,38.4*s,40.4,0.04,0.21);
    for(const t of sides) lines.box('trim',20.1*t,0.2,46.65*s,0.21,0.04,16.5);
  }
  lines.box('trim',0,0.2,0,65.6,0.04,0.21);
  for(const a of annexes) footprint(g,{...a,y:0},'stone',a.y+a.h,'trim');
}
