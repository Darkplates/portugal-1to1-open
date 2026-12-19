import { quad, triangle, SIDES, TAU } from './geometry.js';
import { roof } from './w342-envelopes.js';

// Follow the surveyed chamfers and projections, including the stepped
// recesses at the rear of the Pombal pedestal.
function steps(g,p,height,count) {
  const ring=p.points[0];
  const point=(i,j,k)=>[ring[i][0]*(1-.29*j/count),height*k/count,ring[i][1]*(1-.29*j/count)];
  for(let i=0;i<ring.length;i++) {
    const n=(i+1)%ring.length;
    for(let j=0;j<count;j++) {
      quad(g,j===0 ? 'granite' : 'lioz',point(i,j,j),point(n,j,j),point(n,j,j+1),point(i,j,j+1));
      quad(g,'granite',point(i,j,j+1),point(n,j,j+1),point(n,j+1,j+1),point(i,j+1,j+1));
    }
  }
  roof(g,{points:[ring.map(([x,z])=>[x*.71,z*.71])]},'lioz',height);
}

export function sculpture(g,key,x,y,z,h,pose) {
  const pos=(u,t,v)=>[x+u*h,y+t*h,z+v*h];
  const n=[6,8,12][g.detail];
  g.cylinder(key,x,y,z,.163*h,.49*h,n,.68);
  g.cylinder(key,x,y+.48*h,z,.112*h,.28*h,n,1.31);
  g.cylinder(key,x,y+.75*h,z,.12*h,.102*h,n,.61);
  g.ball(key,x,y+.906*h,z,.085*h,.094*h,.091*h);
  for(const s of SIDES) {
    const hand=s===pose ? pos(s*.33,.56,.14) : pos(s*.153,.42,.09);
    g.chain(key,[pos(s*.1,.71,0),pos(s*.182,.56,.04),hand],.077*h,.079*h,true);
    if(g.detail && h>3) g.ball(key,...hand,.044*h,.047*h,.045*h);
  }
}

function angel(g,s) {
  const z=s*3.47;
  g.box('granite',0,2.18,z,3.54,.37,1.78);
  sculpture(g,'bronze',0,2.55,z,3.64,s);
  for(const d of SIDES) {
    const point=(u,y,v)=>[d*u,y,z+s*v];
    const wing=[point(.21,5.17,-.18),point(1.11,6.12,-.36),point(2.07,6.42,-.57),
      point(1.68,5.33,-.46),point(.44,4.41,-.09)];
    for(let i=0;i<wing.length;i++) {
      const a=wing[i],b=wing[(i+1)%wing.length];
      triangle(g,'bronze',a,b,point(1,5.46,.01));
      triangle(g,'bronze',b,a,point(1,5.46,-.57));
    }
  }
}

export function obelisk(g,[p],h) {
  steps(g,p,2.18,[2,4,6][g.detail]);
  g.box('granite',0,2.18,0,6.31,.53,5.31);
  g.box('lioz',0,2.71,0,5.32,3.87,4.99);
  g.box('granite',0,6.58,0,6.13,.53,5.68);
  g.box('lioz',0,7.11,0,4.88,.53,4.62);
  for(const s of SIDES) {
    angel(g,s);
    g.box('bronze',s*2.68,3.13,0,.13,2.92,3.33);
    if(g.detail) for(let j=0;j<3;j++)
      g.box('lioz',s*2.77,3.85+.61*j,0,.07,.11,2.58);
  }
  const rings=[[7.64,1.93],[8.56,1.93],[8.81,1.72],[h-2.17,1.06],[h,0]];
  const pt=(i,[t,r])=>[i<2 ? -r : r,t,i===1 || i===2 ? r : -r];
  for(let i=0;i<4;i++) for(let j=1;j<rings.length;j++) {
    const a=rings[j-1],b=rings[j],k=(i+1)%4;
    quad(g,j===2 || j===4 ? 'granite' : 'lioz',pt(i,a),pt(k,a),pt(k,b),pt(i,b));
  }
}

export function pombal(g,[p],h) {
  steps(g,p,2.47,[2,4,6][g.detail]);
  const n=[10,16,24][g.detail];
  g.lathe('granite',0,2.47,0,[[0,0],[3.86,0],[3.86,.51],[3.35,.86],
    [3.23,5.14],[3.79,5.38],[3.79,5.95],[3.04,6.36],[3.04,7.16],[0,7.16]],n);
  for(const s of SIDES) {
    g.box('lioz',0,2.47,s*4.04,4.06,.47,1.81);
    g.box('bronze',0,2.94,s*3.21,3.94,3.89,.55);
    g.box('lioz',0,6.83,s*3.18,4.37,.39,.66);
    if(g.detail===2) for(let j=-1;j<=1;j++)
      sculpture(g,'bronze',1.18*j,2.94,s*3.79,2.17+.54*(1-Math.abs(j)),j);
  }
  g.lathe('lioz',0,9.63,0,[[0,0],[2.78,0],[2.78,.6],[2.24,1.18],
    [1.97,18.42],[2.44,18.8],[2.44,19.36],[2.72,19.7],[2.72,20.24],[0,20.24]],n);
  if(g.detail) for(let i=0;i<8;i++) {
    const a=i*TAU/8;
    g.cylinder('granite',2.45*Math.cos(a),28.45,2.45*Math.sin(a),.24,1.08,8,1.35);
  }
  g.box('granite',0,29.87,0,4.73,.63,4.52);
  sculpture(g,'bronze',-.76,30.5,0,h-30.5,1);
  // Standing lion below the outstretched hand.
  g.ball('bronze',1.04,31.72,.02,.65,.79,1.38);
  g.ball('bronze',1.04,32.58,.85,.77,1.01,.82);
  g.ball('bronze',1.04,32.71,1.36,.54,.52,.57);
  for(const a of SIDES) for(const b of SIDES)
    g.cylinder('bronze',1.04+a*.36,30.5,b*.79,.19,1.14,8,1.26);
}
