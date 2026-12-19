import { pitched, prism, quad, triangle } from './geometry.js';
import { facades } from './wave4-architecture.js';
import { archedBay, bays, block, storey } from './w343-recesses.js';
import { hip, sash, turned } from './w343-orders.js';
import { roundel } from './w343-squares.js';

const steps=tier=>[12,8,4][tier];
const band=({panel,width},y,h,key='granite')=>panel(key,0,y,width,h,.23);

// The round roof is a separate OSM part. Interpolate both surveyed
// spring lines so the glazed ends follow the small skew in the plan.
export function matosinhosMarket(g,{body,secondary:[roof]},record,tier) {
  storey(g,body,'white',body.foot,6,wall=>{
    const {edge,width,panel}=wall;
    if (width<3) return false;
    const north=edge.z<-45,side=Math.abs(edge.x)>27;
    const sill=north?-2.68:side ? -.37:2.91;
    const count=Math.max(1,Math.round(width/4.83));
    bays(width,count,(u,pitch,i)=>{
      const w=pitch-.49;
      panel('glass',u,sill,w,4.27-sill,.058);
      panel('concrete',u-pitch/2+.19,sill,.38,5.25-sill,.21);
      if (tier<2) {
        panel('dark',u,sill,.11,4.27-sill,.121);
        if (!tier) panel('white',u,3.54,w,.12,.17);
        // Ember r5: concrete sill under every glazed bay.
        panel('concrete',u,sill-.3,w+.44,.3,.22);
      }
      // Ember r5: pier capitals on the north front (near tier).
      if (!tier && north) panel('white',u-pitch/2+.19,4.52,.64,.52,.26);
      // Ember s0-r58: matching white pier capitals on every
      // second pier of the long side fronts (near tier), and a
      // concrete sill course under the north glazed bays at the
      // far tier so the sill line survives at distance.
      if (!tier && side && i%2===0) panel('white',u-pitch/2+.19,4.52,.64,.52,.26);
      if (tier===2 && north) panel('concrete',u,sill-.3,w+.44,.3,.22);
      if (tier===2 && side && i%3===0) panel('concrete',u,sill-.3,w+.44,.3,.22);
    });
    if (north) {
      band(wall,.89,.54,'concrete');
      band(wall,1.49,.24,'dark');
      // Ember r5: entrance doors, threshold and projecting canopy
      // on the north market front.
      panel('dark',0,-2.6,2.3,3.5,.14);
      panel('concrete',0,-2.6,.18,3.5,.2);
      panel('white',0,-2.92,3.2,.24,.26);
      panel('concrete',0,1.58,Math.min(12,width*.6),.24,.27);
      panel('dark',0,1.4,Math.min(12,width*.6),.18,.25);
    }
    band(wall,4.38,.29,'dark');
    band(wall,5.19,.47,'concrete');
    return true;
  },'concrete');
  const [a,b,c,d]=roof.rings[0];
  const mix=(l,r,s)=>l+(r-l)*s;
  function point(u,v,h) {
    const axis=k=>mix(mix(a[k],b[k],v),mix(d[k],c[k],v),u);
    return [axis(0),h,axis(1)];
  }
  const n=[32,20,12][tier],rise=u=>44*u*(1-u);
  // Transverse roof lights are part of the shell rather than overlays.
  for (let i=0;i<n;i++) {
    const l=i/n,r=(i+1)/n;
    for (let j=0;j<9;j++) {
      const strip=(s,t,key)=>quad(g,key,point(l,s,6+rise(l)),point(l,t,6+rise(l)),
        point(r,t,6+rise(r)),point(r,s,6+rise(r)));
      const end=(j+1)/9,cut=j===8?end:end-.017;
      strip(j/9,cut,'white');
      if (j<8) strip(cut,end,'glass');
    }
    for (const v of [0,1]) {
      // The end frames project beyond the glass below the roof. Follow
      // the same sampled parabola so the arch and vault share the seam.
      const back=v===1;
      const out=back?.028:-.028;
      const section=(u,t)=>point(u,t,6+rise(u));
      const soffit=(u,t)=>point(u,t,6+rise(u)*.88);
      const surfaces=[
        [section(l,v),section(l,v+out),section(r,v+out),section(r,v)],
        [section(l,v+out),soffit(l,v+out),soffit(r,v+out),section(r,v+out)],
        [soffit(l,v+out),soffit(l,v),soffit(r,v),soffit(r,v+out)],
      ];
      for (const [j,face] of surfaces.entries()) {
        if (j===1 && !i) face.splice(1,1);
        if (j===1 && i===n-1) face.pop();
        if (!back) face.reverse();
        (face.length===3?triangle:quad)(g,j===1?'white':'concrete',...face);
      }
      const panel=(low,high,key)=>{
        const pts=[point(l,v,6+low*rise(l)),point(l,v,6+high*rise(l)),
          point(r,v,6+high*rise(r)),point(r,v,6+low*rise(r))];
        if (!i) pts.splice(1,1);
        if (i===n-1) pts.pop();
        if (back) pts.reverse();
        (pts.length===3?triangle:quad)(g,key,...pts);
      };
      // Divide the tall fanlights with a continuous transom.
      panel(0,.44,'glass');
      panel(.44,.49,'white');
      panel(.49,.92,'glass');
      panel(.92,1,'concrete');
      if (i && i%2===0) {
        const [x,,z]=point(l,v,6);
        g.box('white',x,6,z,.24,rise(l)*.94,.39);
        if (tier<2 && i%4===0) {
          const [a,,b]=point(l,v+out*.48,6);
          g.box('concrete',a,6,b,.51,rise(l)*.91,2.4);
        }
      }
    }
  }
}

export function vianaStation(g,{body},record,tier) {
  storey(g,body,'granite',body.foot,8.48,wall=>{
    const {edge,width,panel}=wall;
    if (width<2) return false;
    const front=edge.z>7;
    bays(width,Math.max(1,Math.round(width/3.96)),(u,pitch,i)=>{
      const entrance=front && Math.abs(edge.x+edge.dx*u)<7;
      archedBay(g,wall,'lioz','dark',u,entrance ? -.43:.72,entrance?2.36:1.75,
        entrance?3.11:2.05,.99,steps(tier),.24);
      sash(wall,u,4.96,1.49,1.99,tier,!tier,'lioz');
      if (tier<2 || !(i%2)) {
        const p=u-pitch/2+.23;
        panel('lioz',p,.37,.45,7.23,.186);
        if (!tier) panel('lioz',p,7.39,.72,.24,.245);
      }
    });
    band(wall,4.12,.33,'lioz');
    band(wall,7.74,.44,'lioz');
    return true;
  });
  for (const s of [-1,1]) {
    hip(g,s*16.17,0,18.05,14.83,8.48,2.38);
    const pavilion=block(s*30.19,0,10.03,15.03);
    prism(g,'lioz',pavilion.rings,8.48,9.58);
    hip(g,s*30.19,0,9.16,14.18,9.58,1.79);
  }
  const centre=block(0,0,14.21,15.11);
  storey(g,centre,'granite',8.48,12.58,wall=>{
    if (wall.edge.z>7) {
      roundel(g,wall,0,10.49,1.69,tier,true);
      for (const side of [-1,1]) {
        sash(wall,side*4.85,9.06,1.36,2.48,tier,false,'lioz');
        wall.panel('lioz',side*2.39,8.79,.41,3.54,.24);
      }
    } else bays(wall.width,4,u=>sash(wall,u,9.09,1.41,2.22,tier,false,'lioz'));
    return true;
  });
  hip(g,0,-.8,13.89,12.87,12.58,2.02,.37);
  // Broken pediment framing the royal crown above the clock.
  for (const side of [-1,1]) {
    const x=side*6.92,k=side*1.65;
    const front=[[x,12.58,7.54],[k,12.58,7.54],[k,14.12,7.54]];
    if (side===1) front.reverse();
    const back=front.map(([u,y])=>[u,y,6.21]);
    triangle(g,'lioz',...front);
    triangle(g,'lioz',...back.slice().reverse());
    for (let i=0;i<3;i++) {
      const j=(i+1)%3;
      quad(g,'lioz',front[i],back[i],back[j],front[j]);
    }
  }
  turned(g,'lioz',0,12.58,6.56,[[0,.54],[.38,.89],[.91,.73],[1.37,.19],[1.51,0]],steps(tier));
  g.box('granite',0,13.87,6.56,.19,1.13,.19);
  g.box('granite',0,14.45,6.56,.79,.19,.19);
}

// Ponte de Lima. The former prison has barred tiers and pyramidal
// coping stones. The nearby chapel has a separate building ID.
export function cadeia(g,{body},record,tier) {
  storey(g,body,'granite',body.foot,16.31,wall=>{
    const {edge,panel}=wall;
    const south=edge.z>6,river=edge.x<-5;
    if (river) archedBay(g,wall,'lioz','dark',0,-.78,2.25,2.39,1.08,steps(tier),.39,true);
    for (const y of [4.42,8.52,12.58]) {
      const u=south?1.69:0;
      sash(wall,u,y,1.17,1.74,tier,false,'lioz');
      if (tier<2) {
        for (const offset of [-.36,0,.36]) panel('granite',u+offset,y,.084,1.74,.19);
        if (!tier) for (const h of [.46,1.21]) panel('granite',u,y+h,1.17,.085,.204);
      }
    }
    if (south) {
      panel('lioz',-1.42,8.27,1.54,1.94,.18);
      panel('granite',-1.42,8.64,.94,1.22,.21);
      roundel(g,wall,-1.42,11.27,.77,tier,false,true);
    }
    band(wall,15.46,.48,'lioz');
    return true;
  });
  for (const e of facades(body)) {
    bays(e.w-1.34,Math.round(e.w/2.09),(u,pitch)=>{
      const w=pitch*.68;
      const base=[[u-w/2,-.09],[u+w/2,-.09],[u+w/2,-1.15],[u-w/2,-1.15]].map(([v,d])=>{
        const [x,z]=e.at(v,d);
        return [x,17.44,z];
      });
      prism(g,'granite',[base.map(([x,,z])=>[x,z])],16.31,17.44);
      const [x,z]=e.at(u,-.62);
      for (let j=0;j<4;j++) triangle(g,'lioz',base[j],base[(j+1)%4],[x,18,z]);
    });
  }
}

function circle(r,n) {
  return [Array.from({length:n},(_,i)=>[r*Math.sin(i*2*Math.PI/n),r*Math.cos(i*2*Math.PI/n)])];
}

// Regufe. Fit the three iron stays under the surveyed gallery outline.
// The keeper's house to the south remains a separate generic building.
export function regufe(g,{body},record,tier) {
  const n=[24,16,10][tier];
  prism(g,'white',body.rings,body.foot,.31);
  prism(g,'red',circle(.64,n),.31,16.77);
  for (let j=0;j<3;j++) {
    const angle=Math.PI*2*j/3;
    const point=(i,r,y)=>{
      const a=angle+(i%6)*Math.PI/3;
      return [r*Math.cos(angle)+.144*Math.cos(a),y,r*Math.sin(angle)+.144*Math.sin(a)];
    };
    for (let i=0;i<6;i++) quad(g,'red',point(i,1.49,.31),point(i,.59,16.77),
      point(i+1,.59,16.77),point(i+1,1.49,.31));
    if (tier<2) for (const y of [4,8,12]) {
      const r=1.49-.9*(y-.31)/16.46;
      g.box('red',r*.5*Math.cos(angle),y,r*.5*Math.sin(angle),r,.12,.13,-angle);
    }
  }
  for (let i=1;i<=[12,6,3][tier];i++) {
    const y=.35+i*15/[12,6,3][tier];
    prism(g,'red',circle(.704,n),y,y+.11);
  }
  prism(g,'red',body.rings,16.77,17.21);
  const rail=circle(1.54,n);
  for (const e of facades({rings:rail})) {
    e.box(g,'red',0,17.21,0,.068,.92,.07);
    e.box(g,'red',0,18.05,0,e.w+.03,.08,.08);
  }
  prism(g,'red',circle(1.03,n),17.21,18.66);
  prism(g,'glass',circle(.93,n),18.66,20.56);
  for (const e of facades({rings:circle(.93,n)})) e.box(g,'dark',0,18.66,0,.069,1.9,.068);
  prism(g,'red',circle(1.12,n),20.56,20.79);
  turned(g,'red',0,20.79,0,[[0,1.12],[.32,.91],[.69,.45],[.81,.085],[1.21,0]],n);
}

// Vilar has lost its merlons. Leave a plain parapet surrounding the
// terrace and keep the two broad upper windows distinct from the slits.
export function vilar(g,{body},record,tier) {
  storey(g,body,'granite',body.foot,13.15,wall=>{
    const {edge,width,panel}=wall;
    const door=edge.z>3;
    if (door) archedBay(g,wall,'schist','dark',0,-.14,1.55,1.89,.81,steps(tier),.29);
    for (const y of [3.69,6.74,9.82]) {
      for (const sign of [-1,1]) {
        const u=sign*width*.33;
        panel('dark',u,y,.238,1.24,.043);
        if (tier<2) panel('schist',u,y+1.24,.74,.19,.175);
        if (!tier) for (const s of [-1,1]) panel('schist',u+s*.224,y,.203,1.24,.118);
      }
    }
    if (door || edge.x>4) sash(wall,0,9.49,1.29,1.57,tier,!tier,'schist');
    if (tier<2) for (const s of [-1,1]) panel('schist',s*(width/2-.16),.69,.32,11.79,.16);
    return true;
  },'schist');
  const inner=body.rings[0].map(([x,z])=>[x*.86,z*.81]).reverse();
  prism(g,'granite',[body.rings[0],inner],13.15,14);
  pitched(g,'schist','granite',0,13.15,0,2.17,1.78,.74,true);
}

// Public date below the theatre inscription, represented in raised digits.
const date=['010110010010111','111101111001111','111001111100111','111001111001111'];
export function fafe(g,{body},record,tier) {
  storey(g,body,'theatreRose',body.foot,11.86,wall=>{
    const {edge,width,panel}=wall;
    if (width<3.48) return false;
    if (edge.x>25) {
      bays(width,6,(u,pitch)=>{
        archedBay(g,wall,'lioz','dark',u,2.13,1.48,2.44,.78,steps(tier),.24);
        if (Math.abs(u)>pitch) archedBay(g,wall,'lioz','dark',u,6.83,1.41,2.06,.78,steps(tier),.22);
        if (tier<2) {
          panel('lioz',u,2.14,.093,2.98,.12);
          // Ember r6: stone sills under the arched lights and a
          // ground-floor pilaster strip on each bay division.
          panel('lioz',u,1.9,1.85,.24,.26);
          panel('lioz',u-pitch/2+.22,.63,.42,4.75,.24);
          // Ember s0 r53: capital on each ground pilaster strip
          // (near tier).
          if (!tier) panel('lioz',u-pitch/2+.22,5.02,.62,.35,.26);
          // Ember s0 r53: hood lintel over each outer ground
          // arch (near tier) and a centre post on the two middle
          // entrance leaves.
          if (!tier && Math.abs(u)>pitch) panel('lioz',u,5.42,2.0,.22,.24);
          if (Math.abs(u)<pitch) panel('lioz',u,2.13,.12,2.44,.24);
          if (Math.abs(u)>pitch) {
            panel('lioz',u,6.59,1.8,.24,.26);
            if (!tier) for (const off of [-.62,-.31,0,.31,.62]) panel('lioz',u+off,6.9,.07,.62,.26);
            if (!tier) panel('lioz',u,7.52,1.55,.12,.27);
          }
        }
      });
      archedBay(g,wall,'lioz','dark',0,6.54,3.54,1.94,1.69,steps(tier),.32);
      if (tier<2) {
        // Ember r6: poster cases flanking the entrance bay, its
        // threshold step and the dark fascia board above the doors.
        for (const sign of [-1,1]) {
          const u=sign*width/12;
          panel('dark',u,1.15,1.15,1.95,.2);
          panel('lioz',u,3.1,1.3,.14,.26);
          panel('lioz',u,.98,1.3,.16,.26);
        }
        panel('lioz',0,.32,3.4,.3,.27);
        panel('lioz',0,5.45,6.4,.48,.24);
        panel('dark',0,5.54,5.8,.3,.26);
      }
      for (const sign of [-1,1]) {
        panel('lioz',sign*7.58,2.19,.41,8.66,.19);
        panel('lioz',sign*2.52,6.47,.38,3.76,.18);
      }
      band(wall,5.94,.39,'lioz');
      panel('lioz',0,6.36,5.45,.31,.259);
      panel('lioz',0,7.41,5.39,.16,.238);
      bays(5.23,tier===2?6:14,u=>panel('dark',u,6.67,.107,.74,.19));
      panel('lioz',0,10.66,6.03,.96,.154);
      // Ember s0 r53: near-tier dentil row under the east top
      // band, clear of the central crest panel.
      if (!tier) bays(width,9,u=>{
        if (Math.abs(u)>3.2) panel('lioz',u,10.95,.28,.26,.23);
      });
      if (tier<2) date.forEach((digit,i)=>[...digit].forEach((v,j)=>{
        if (v==='1') panel('dark',(i-1.5)*.62+(j%3-1)*.142,11.37-Math.floor(j/3)*.146,.146,.15,.213);
      }));
    } else {
      bays(width,Math.max(1,Math.floor(width/5.15)),u=>{
        sash(wall,u,6.83,1.28,2.38,tier,!tier,'lioz');
        if (edge.x<-24) sash(wall,u,1.06,1.21,2.19,tier,false,'lioz');
        // Ember s0 r53: deeper sill ledge under each upper sash
        // (all tiers) and a lintel ledge over each west ground sash.
        panel('lioz',u,6.6,1.85,.24,.26);
        if (edge.x<-24 && tier<2) panel('lioz',u,3.32,1.75,.22,.24);
      });
      // Ember s0 r53: near-tier dentil row under the top band
      // of the long side walls.
      if (!tier && width>8) bays(width,Math.max(3,Math.round(width/6)),
        u=>panel('lioz',u,10.92,.28,.26,.23));
      // Long side ranges read as articulated bays, not a single pink box.
      if (width>12) {
        bays(width,Math.floor(width/5.15),(u,pitch)=>{
          panel('lioz',u-pitch/2+.24,.63,.48,10.42,.21);
          panel('lioz',u,9.28,2.02,.29,.26);
          if (tier<2) {
            panel('lioz',u-pitch/2+.31,10.41,.62,.48,.26);
            panel('lioz',u-pitch/2+.31,.63,.62,.68,.26);
          }
        });
        band(wall,.31,.32,'lioz');
      }
      band(wall,5.92,.31,'lioz');
    }
    band(wall,11.24,.32,'lioz');
    return true;
  });
  hip(g,-2.36,0,43.39,20.87,11.86,2.84,.77);
  hip(g,22.26,.45,6.09,16.21,11.86,1.51);
  // Ember r6: lioz stage-house chimney with a stone cap on the ridge.
  g.box('lioz',22.26,12.85,.45,.85,1.55,.85);
  g.box('lioz',22.26,14.4,.45,1.15,.22,1.15);
  // Ember s0 r53: a second, shorter stage-house vent stack
  // further along the same ridge.
  g.box('lioz',22.26,12.8,4.2,.85,1.2,.85);
  g.box('lioz',22.26,14.0,4.2,1.15,.22,1.15);
  // Stylised paired wings flank a central medallion. They sit within
  // the depth of the crest, clear of the street boundary.
  g.box('lioz',25.34,12.41,.47,.09,1.47,1.33);
  for (const sign of [-1,1]) {
    for (let j=0;j<3;j++) {
      const w=2.33-.39*j;
      g.box('lioz',25.34,13.43-.39*j,.47+sign*(.73+w/2),.09,.27,w);
    }
    const z=.47+sign*6.66;
    g.box('theatreRose',24.84,11.86,z,.94,1.01,2.73);
    g.box('lioz',24.82,12.87,z,1.04,.26,2.82);
  }
  // Raised central crest on the east street front.
  const n=steps(tier);
  for (let i=0;i<n;i++) {
    const crest=(j,x)=>[x,12.12+2.88*Math.sin(j*Math.PI/n),-4.41+9.76*j/n];
    const a=crest(i,25.32),b=crest(i+1,25.32),c=crest(i+1,24.47),d=crest(i,24.47);
    const foot=([x,,z])=>[x,11.86,z];
    // A continuous stone archivolt follows the curved pink parapet.
    const inset=([x,y,z])=>[x,y-.22,z];
    quad(g,'theatreRose',foot(a),inset(a),inset(b),foot(b));
    quad(g,'lioz',inset(a),a,b,inset(b));
    quad(g,'theatreRose',foot(c),c,d,foot(d));
    quad(g,'lioz',a,d,c,b);
    if (!i) quad(g,'lioz',foot(d),d,a,foot(a));
    if (i===n-1) quad(g,'lioz',foot(b),b,c,foot(c));
  }
}
