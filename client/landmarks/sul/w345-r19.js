import { plaza } from './w345-r21.js';
import { drapedSolid, roof } from './wave4-geometry.js';
import { Masonry, inset, ordered } from './w240-masonry.js';
import { frame } from './w345-dedicated.js';
import { cross } from './structures.js';

const sides=[-1,1];
const circle=(n,fn)=>{
  for(let i=0;i<n;i++)fn(Math.cos(i*2*Math.PI/n),Math.sin(i*2*Math.PI/n),i);
};

export function anta(g,{chamber,shelter},tier) {
  const [x,z,y]=chamber.center, eaves=y+8.25;
  // The mapped chamber sits west of the shelter centre. Run the
  // lintelled approach along the long, eastern arm of the same roof.
  const m=new Masonry(g);
  for(let i=0;i<7;i++){
    const a=.51+i*(2*Math.PI-1.02)/6;
    const c=Math.cos(a),s=Math.sin(a), h=[6.9,7.7,7.45,7.85,7.3,5.5,6.7][i];
    const section=(r,v,w)=>[[.38,-w],[.38,w],[-.38,w],[-.38,-w]].map(([u,t])=>
      [x+c*(r+u)-s*t,y+v,z+s*(r+u)+c*t]);
    const foot=section(2.38,0,.91),shoulder=section(1.86,h-.67,.79),top=section(1.72,h,.58);
    top[i%4][1]-=.43;
    const layers=tier===2?[foot,top]:[foot,shoulder,top];
    for(let k=1;k<layers.length;k++)for(let j=0;j<4;j++){
      const b=layers[k-1],t=layers[k],l=(j+1)%4;
      m.quad('granite',b[j],t[j],t[l],b[l]);
    }
    m.quad('granite',...top.toReversed());
  }
  m.finish();
  for(let i=0;i<8;i++){
    const u=x+2.42+i*1.48,h=1.88+(i%3)*.085;
    for(const side of sides)g.box('granite',u,y,z+side*.91,1.39,h,.39);
    if(i<5)g.box('granite',u,y+h,z,1.39,.31,2.14);
  }
  for(const sign of sides){
    const edge=sign*3.79;
    g.box('dark',0,eaves-.23,edge,21.46,.26,.23);
    for(const u of [-10.12,0,10.12]){
      g.box('dark',u,y,edge,.19,8.25,.19);
      if(!tier)for(const d of sides)if(Math.abs(u+d*1.66)<10.3)
        g.beam('dark',[u,eaves-1.76,edge],[u+d*1.66,eaves-.12,edge],.15);
    }
    if(tier<2)for(const u of [-10.12,0,10.12])
      g.beam('dark',[u,eaves-.13,edge],[u,eaves+.41,0],.21);
  }
  roof(g,'dark',shelter,eaves,.55);
}

export function portimaoRiver(g,p,tier) {
  for(const [part,i] of [[p.pier,15],[p.outerPier,2]]){
    drapedSolid(g,'granite',part,()=>-.28,()=>-3.58);
    // Recess the rails and mooring fittings behind the actual quay line.
    const r=part.rings[0],{w,point}=frame(r[i],r[i+1]);
    const at=(u,h,d=.39)=>{const [x,z]=point(u,d);return [x,h,z];};
    const n=Math.ceil((w-2)/[2.6,5.2,10][tier]);
    for(let j=0;j<=n;j++){
      const u=1+j*(w-2)/n;
      g.beam('dark',at(u,-.28),at(u,.78),.12);
      if(j%3===0) {
        const [x,,z]=at(u,0,1.16);
        g.cylinder('dark',x,-.28,z,.22,.52,8);
        if(tier<2)g.cylinder('dark',x,.24,z,.34,.15,8);
      }
    }
    for(const h of tier?[.73]:[.22,.73])g.beam('dark',at(1,h),at(w-1,h),.11);
  }
  const m=new Masonry(g),rim=ordered(p.basin.rings[0]),pool=inset(rim,.44);
  m.solid('granite',rim,v=>v[2]-.13,-1.23);
  m.solid('water',pool,()=>-1.23,-1.19);
  rim.forEach((v,i)=>{
    const j=(i+1)%rim.length;
    m.course('granite',v,rim[j],pool[i],pool[j],-1.23,-1.23,-.99,-.99);
  });
  m.finish();
  const [x,z,y]=p.fountain.center;
  g.lathe('granite',x,y,z,[[1.67,.34],[1.56,.64],[.58,.81],[.32,1.52],[.98,1.88],[1,2.04],[0,2.04]],[24,16,8][tier]);
  g.cylinder('water',x,y+2.04,z,.92,.09,16);
  if(tier<2)circle(tier?4:8,(c,s)=>{
    const path=[[.88,2.12],[1.52,2.31],[2.13,1.94],[2.79,.4]];
    g.chain('water',path.map(([r,h])=>[x+c*r,y+h,z+s*r]),.086);
  });
  const [bx,bz,by]=p.bust.center;
  g.box('granite',bx,by,bz,1.83,.32,1.83);
  g.box('granite',bx,by+.32,bz,1.03,1.17,1.03);
  g.box('granite',bx,by+1.49,bz,1.31,.15,1.31);
  g.ball('dark',bx,by+1.82,bz,.47,.29,.28);
  g.ball('dark',bx,by+2.19,bz,.22,.28,.2);
  if(!tier)g.box('dark',bx,by+.69,bz+.515,.68,.48,.045);
}

export function foia(g,p,tier) {
  const [x,z,y]=p.marker.center;
  g.lathe('granite',x,y,z,[[1.25,0],[1.25,.28],[.98,.52],[0,.52]],4);
  g.lathe('white',x,y,z,[[.82,.52],[.82,1.42],[.61,1.65],[.31,9.32],[0,9.32]],tier===2?6:12);
  g.cylinder('dark',x,y+9.32,z,.42,.48,8,.76);
  if(tier<2)g.cylinder('dark',x,y+1.39,z,.84,.21,12);
  const [bx,bz,by]=p.benchmark.center;
  g.cylinder('granite',bx,by,bz,.33,1.2,8,.86);
  for(const [i,h] of [16.4,19.5,12.6,21.6,15.3].entries()){
    const [x,z,y]=p['tower'+i].center;
    g.cylinder('granite',x,y-.2,z,2,.57,4);
    const leg=(a,b,t)=>[x+a*(1.12-.86*t),y+t*h,z+b*(.71-.45*t)];
    const levels=[6,4,2][tier];
    for(const a of sides)for(const b of sides){
      g.beam('dark',leg(a,b,0),leg(a,b,1),.16);
      for(let j=0;j<levels;j++){
        const l=j/levels,r=(j+1)/levels;
        if(!tier||a===(j%2?1:-1))g.beam('dark',leg(a,b,l),leg(-a,b,r),.1);
        if(b===(j%2?1:-1))g.beam('dark',leg(a,b,l),leg(a,-b,r),.1);
      }
    }
    for(const t of tier===2?[.82]:[.55,.82]){
      g.box('dark',x,y+t*h,z,1.87,.21,1.79);
      if(tier<2)for(const sign of sides)
        g.box('white',x+sign*.76,y+t*h+.21,z,.29,1.45,.52);
    }
    g.cylinder('white',x,y+h-.65,z,.59,.88,8,.76);
  }
}

export function gilEanes(g,{parts:{statue}},tier) {
  const [x,z,y]=statue.center;
  const bronze='bronze',stone='lioz';
  g.box(stone,x,y-.12,z,2.45,.36,1.96);
  g.box(stone,x,y+.24,z,1.96,.14,1.57);
  g.box(stone,x,y+.38,z,1.72,.75,1.31);
  g.box(stone,x,y+1.13,z,1.84,.19,1.43);
  if(tier<2)g.box(bronze,x,y+.54,z+.655,1.03,.43,.042);
  const p=(u,v,d)=>[x+u,y+v,z+d];
  for(const s of sides){
    const foot=s<0?-.34:.1;
    g.box(bronze,...p(foot,1.32,.08*s),.27,.14,.44);
    g.beam(bronze,p(foot,1.41,.08*s),p(-.1+s*.15,2.23,0),.24,.29);
    const arm=[p(-.1+s*.36,2.8,0),p(-.1+s*.5,2.51,.11),
      s>0?p(.57,2.22,.1):p(-.32,2.34,.27)];
    g.chain(bronze,arm,.19,.21);
    if(tier<2)g.ball(bronze,...arm[2],.109,.12,.1);
  }
  g.lathe(bronze,x-.1,y,z,[[.42,1.94],[.32,2.32],[.41,2.75],[.37,2.85],[.16,2.97],[.15,3.1]],[14,9,6][tier]);
  g.ball(bronze,...p(-.1,3.17,.03),.2,.26,.21);
  g.cylinder(bronze,...p(-.1,3.32,0),.25,.15,10,.64);
  if(!tier){
    g.ball(bronze,...p(-.1,3.18,.23),.052,.07,.07);
    g.cylinder(bronze,...p(-.1,2.28,0),.36,.1,12);
    g.beam(bronze,p(-.39,2.83,.21),p(.05,2.29,.29),.105);
  }
  // The barrel doubles as a planter.
  g.lathe(bronze,x+.59,y,z+.11,[[.26,1.32],[.32,1.77],[.27,2.23],[0,2.23]],[14,10,6][tier]);
  if(tier<2){
    for(const h of [1.43,2.04])g.cylinder(bronze,...p(.59,h,.11),.315,.071,12);
    circle(tier?4:8,(c,s,i)=>g.beam(bronze,p(.64,2.22,.11),p(.64+.26*c,2.53+.16*(i%2),.11+.28*s),.084));
  }
}

export function giraldo(g,{main},tier) {
  const marble='marble',metal='bronze',n=[32,20,12][tier];
  const m=new Masonry(g),rim=ordered(main.rings[0]);
  m.solid(marble,rim,()=>0,.28);
  const step=inset(rim,.36);
  m.solid(marble,step,()=>.28,.53);
  m.finish();
  g.lathe(marble,0,0,0,[[4.88,.53],[5.01,.92],[5.12,.98],[5.07,1.13],
    [4.73,1.13],[4.62,.65],[0,.65]],n);
  g.cylinder('water',0,.65,0,4.63,.13,n);
  g.lathe(marble,0,0,0,[[1.46,.75],[1.32,1.05],[.79,1.23],[.62,1.68],[1.16,1.91],
    [1.22,2.24],[1.41,2.35],[1.39,2.5],[.68,2.54],[.46,3.06],[.77,3.52],
    [.86,3.73],[.76,3.9],[.51,4.03],[.52,4.18],[0,4.18]],n);
  circle(8,(c,s)=>{
    const at=(r,h)=>[c*r,h,s*r];
    g.ball(metal,...at(1.18,2.1),.29,.31,.29);
    g.beam(metal,at(1.32,2.03),at(1.65,1.95),.11,.11,true);
    if(tier===2)return;
    g.chain('water',[at(1.63,1.95),at(2.12,1.79),at(2.58,1.4),at(2.91,.76)],.061);
    if(!tier)g.ball(metal,...at(1.45,2.2),.088,.12,.088);
  });
  g.cylinder(metal,0,4.18,0,.68,.22,n,.94);
  circle(tier===2?4:8,(c,s)=>g.chain(metal,
    [[c*.49,4.29,s*.49],[c*.75,4.61,s*.75],[c*.56,4.81,s*.56],[0,4.91,0]],.17));
  g.ball(metal,0,4.89,0,.16,.13,.16);
  cross(g,metal,0,4.92,0,.28);
}

export function elvasSquare(g,{square,art,eastStairs,westStairs},tier) {
  plaza(g,square,'Elvas',tier);
  for(const stairs of [eastStairs,westStairs]){
    const [x,z,y]=stairs.center, west=stairs===westStairs;
    const sign=west?1:-1, w=west?1.12:2.28;
    const at=(u,h,d)=>[x+u,y+h,z+sign*d+(west ? .115 : 0)];
    const steps=[7,5,3][tier];
    for(let i=0;i<steps;i++){
      const d=(i+.5)*1.23/steps;
      g.box('granite',...at(0,-.12,d),w,.17+.72*(1-i/steps),1.23/steps);
    }
    for(const side of sides){
      const u=side*(w/2-.078);
      g.box('granite',...at(u,-.12,.57),.15,.63,1.23);
      g.beam('dark',at(u,.46,.02),at(u,1.22,.02),.065);
      g.beam('dark',at(u,.46,1.13),at(u,.72,1.13),.065);
      g.beam('dark',at(u,1.22,.02),at(u,.72,1.13),.096);
    }
    g.box('granite',...at(0,1.2,.019),w,.09,.16);
  }
  const [x,z,y]=art.center;
  g.box('granite',x,y,z,2.47,.15,.41);
  for(let i=0;i<5;i++){
    const u=x-1.05+i*.53,h=.49+(i%3)*.12;
    g.box('dark',u,y+.15,z,.36,h,.29);
    if(!tier)g.box('granite',u,y+.15+h,z,.38,.07,.31);
  }
  // Set posts back into the square instead of straddling survey vertices.
  const path=inset(ordered(square.rings[0]),.41);
  path.forEach((v,i)=>{
    const b=path[(i+1)%path.length], len=Math.hypot(v[0]-b[0],v[1]-b[1]);
    const n=Math.floor(len/[4.5,7,12][tier]);
    for(let j=0;j<n;j++){
      const [x,z,y]=v.map((q,k)=>q+(b[k]-q)*(j+.5)/n);
      g.cylinder('dark',x,y-.08,z,.116,.68,6,.78);
      if(!tier)g.cylinder('granite',x,y+.6,z,.143,.11,6);
    }
  });
}

export function guadianaBridge(g,_parts,tier) {
  // Retain the 666 m span and road datum. Keep the concrete soffit
  // below the separate draped carriageways.
  const stone='concrete',metal='cable',deck=24.6;
  g.box(stone,0,deck-.68,0,666,.68,16.06);
  g.box(stone,0,22.15,0,666,1.77,12.96);
  for(const s of sides){
    g.box(metal,0,23.24,s*6.53,666,.54,.14);
    g.box(metal,0,deck-.16,s*7.97,666,.65,.12);
    if(!tier)g.box(stone,0,deck+.48,s*7.97,666,.17,.12);
  }
  for(const side of sides){
    const x=side*162;
    g.box(stone,x,-.5,0,12,4,15.92);
    for(const s of sides){
      g.beam(stone,[x,3.35,s*5.45],[x,56.92,0],4.1,4.35);
      if(tier<2)g.beam(metal,[x+side*2.045,4,s*5.38],[x+side*2.045,56.7,0],.094,.95);
    }
    g.box(stone,x,19.93,0,5.25,2.22,15.3);
    g.box(stone,x,55.8,0,4.3,43.4,4.66);
    g.box(stone,x,99.2,0,4.66,.8,4.91);
    for(const edge of sides){
      g.box(metal,x+edge*2.15,59.42,0,.15,38.85,3.16);
      const n=[16,10,6][tier],run=edge===side?135:162;
      for(let j=1;j<=n;j++){
        const t=j/(n+1),u=x+edge*run*t;
        for(const s of sides){
          const a=[x+edge*2.08,60+t*38,s*1.43],b=[u,deck-.08,s*7.41];
          g.beam(metal,a,b,tier===2 ? .29 : .18,.18,tier===0);
          if(!tier)g.box(stone,u,deck,s*7.41,1.39,.69,.78);
        }
      }
    }
    for(const u of [side*297,side*330]){
      for(const s of sides)g.box(stone,u,-.5,s*4.86,4.5,20.53,4.8);
      g.box(stone,u,20,0,5.6,2.15,15.84);
    }
    g.box(stone,side*330.8,17.5,0,3.9,6.6,16.02);
  }
}
