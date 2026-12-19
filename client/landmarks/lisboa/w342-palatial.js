import { quad, triangle } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { doors } from './w342-courts.js';
import { arch } from './w342-industrial.js';
import { box, hip, noble, storey } from './w342-complexes.js';
import { recessedCourse } from './w342-relief.js';

// Biester's projecting bays sit diagonally to the registered frame.
// Rotate the roof rectangles only. The ground walls retain all 24 edges.
function slate(g,x,z,u,v,y,h,top=.12) {
  const pos=(a,b)=>[(a-b)*Math.SQRT1_2,(a+b)*Math.SQRT1_2];
  const ring=(s,t)=>box(x+s,z+s,u-s,v-s).points[0].map(([a,b])=>{
    const [X,Z]=pos(a,b);
    return [X,t,Z];
  });
  const a=ring(0,y),b=ring((1-top)*Math.min(u-x,v-z)/2,h);
  for(let i=0;i<4;i++) {
    const j=(i+1)%4;
    quad(g,'navy',a[i],a[j],b[j],b[i]);
  }
  quad(g,'navy',...b);
}

export function biester(g,[p],h) {
  const base=g.geographicElevation ? Math.min(...p.vertexGround)-.35 : 0;
  walls(g,p,f=>{
    const {w,i,rect}=f;
    rect('lioz',0,w,base,1.04);
    if(w>3.1 && [0,2,3,9,12].includes(i)) {
      const n=Math.max(1,Math.round(w/5.6));
      doors(g,f,'lioz','brick',n,1.04,5.08,.92);
      rect('brick',0,w,5.08,5.5);
      const step=w/n;
      for(let j=0;j<n;j++) {
        const c=step*(j+.5),r=step*.24;
        rect('lioz',j*step,c-r-.21,5.5,9.58);
        arch(g,f,'lioz','brick','dark',c,r,5.5,7.88,1.29,9.58,.21,.68,true);
        rect('lioz',c+r+.21,(j+1)*step,5.5,9.58);
        if(g.detail) rect('lioz',c-r,c+r,6.35,6.52,.3);
      }
    } else {
      storey(g,f,'lioz',1.04,5.3,4.6,'brick',.5);
      storey(g,f,'lioz',5.3,9.58,4.6,'brick',.5);
    }
    if(g.detail===2 && [0,2,3,9,12].includes(i)) recessedCourse(g,f,{wall:'brick',lining:'lioz',sill:9.58,head:10.06,margin:.35,depth:.24});
    else rect('brick',0,w,9.58,10.06);
  });
  roof(g,p,'navy',10.06);
  slate(g,-11.44,-11.65,-1.82,.91,10.06,17.35);
  slate(g,-1.65,-9.41,7.12,.91,10.06,16.18);
  slate(g,-3,1.16,5.43,8.85,10.06,15.17);
  slate(g,-2.93,9.01,1.63,13.61,10.06,15.71);
  slate(g,5.9,1.49,11.1,12.41,10.06,16.84);
  // Raised Gothic belvederes bear on solid decks between the hips.
  for(const [x,z,u,v,top] of [[-13.42,1.24,-3.39,10.06,h],[7.54,-10.51,12.23,-5.78,19.65]]) {
    const tower={points:[box(x,z,u,v).points[0].map(([a,b])=>[(a-b)*Math.SQRT1_2,(a+b)*Math.SQRT1_2])]};
    walls(g,tower,f=>{
      const {w,rect}=f;
      const r=Math.min(w*.24,1.37),c=w/2;
      rect('lioz',0,c-r-.23,10.06,14.4);
      arch(g,f,'lioz','brick','dark',c,r,10.06,12.56,1.32,14.4,.23,1,true);
      if(g.detail) rect('lioz',c-r,c+r,11.85,12.02,.32);
      rect('lioz',c+r+.23,w,10.06,14.4);
      rect('brick',0,w,14.4,14.97);
    });
    roof(g,tower,'navy',14.97);
    slate(g,x,z,u,v,14.97,top);
  }
  if(g.detail===2) {
    // Brick stacks with lioz caps rising through two slate ridges.
    for(const [mx,mz,top] of [[4.94,-1.07,16.18],[1.1,10.92,16.84]]) {
      const a=.45,b=.56,y0=top-1.4,y1=top+1.35,y2=top+1.62;
      quad(g,'brick',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'brick',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'brick',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'brick',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx-a,y1,mz-a],[mx-b,y2,mz+b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
  }
}

// Clip the two wings to the surveyed shell. Their inner edges remain
// available for the stone arch, without adding mass across the passage.
function wing(p,sign) {
  const ring=p.points[0],out=[];
  for(const [i,[x,z]] of ring.entries()) {
    const [u,v]=ring[(i+1)%ring.length];
    if(sign*x>=3.6) out.push([x,z]);
    if((sign*x>=3.6)!==(sign*u>=3.6)) out.push([sign*3.6,z+(v-z)*(sign*3.6-x)/(u-x)]);
  }
  return {points:[out]};
}

export function seteais(g,[p],h) {
  for(const sign of [-1,1]) {
    const part={...wing(p,sign),id:p.id};
    walls(g,part,f=>{
      const {w,rect,point}=f;
      const inner=Math.abs(point(w/2,0)[0]-sign*3.6)<.01;
      rect('lioz',0,w,0,.62);
      if(w>5 && !inner) {
        const count=Math.round(w/5.5);
        doors(g,f,'straw','lioz',count,.62,4.87,.8);
        rect('lioz',0,w,4.87,5.52);
        noble(g,f,'straw',5.52,9.39,count,true,.45,1.15);
      } else {
        storey(g,f,'straw',.62,5.52,6,'lioz',.5);
        storey(g,f,'straw',5.52,9.39,6,'lioz',.5);
      }
      if(g.detail===2 && !inner) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:9.39,head:10.14,margin:.35,depth:.24});
      else rect('lioz',0,w,9.39,10.14);
    });
    roof(g,part,'tile',10.14);
    if(sign<0) hip(g,-14.48,-18.48,-3.76,18.48,10.14,13.02);
    else hip(g,3.76,-18.48,13.34,18.48,10.14,13.02);
  }
  if(g.detail===2) {
    // Lioz eave balustrade along the two outer wing elevations: piers,
    // a continuous coping and pierced openings with turned stone bars.
    for(const [xIn,xOut] of [[-14.28,-14.50],[13.14,13.36]]) {
      const xm=(xIn+xOut)/2;
      const pierZ=[-17.6,-11.733,-5.866,0,5.866,11.733,17.6];
      const y0=10.14,yTop=11.34;
      const faceX=(key,x,a,b,low,high,out)=>{
        if(out>0) quad(g,key,[x,low,a],[x,low,b],[x,high,b],[x,high,a]);
        else quad(g,key,[x,low,b],[x,low,a],[x,high,a],[x,high,b]);
      };
      for(const z of pierZ) {
        const a=z-.21,b=z+.21;
        faceX('lioz',xOut,a,b,y0,yTop,Math.sign(xOut));
        faceX('lioz',xIn,a,b,y0,yTop,-Math.sign(xOut));
        quad(g,'lioz',[xIn,y0,a],[xOut,y0,a],[xOut,yTop,a],[xIn,yTop,a]);
        quad(g,'lioz',[xOut,y0,b],[xIn,y0,b],[xIn,yTop,b],[xOut,yTop,b]);
        quad(g,'lioz',[xIn,yTop,a],[xOut,yTop,a],[xOut,yTop,b],[xIn,yTop,b]);
      }
      for(let k=0;k<pierZ.length-1;k++) {
        const a=pierZ[k]+.21,b=pierZ[k+1]-.21;
        const rIn=xIn+.07,rOut=xOut-.07;
        faceX('lioz',rOut,a,b,11.08,11.28,Math.sign(xOut));
        faceX('lioz',rIn,a,b,11.08,11.28,-Math.sign(xOut));
        quad(g,'lioz',[rIn,11.28,a],[rOut,11.28,a],[rOut,11.28,b],[rIn,11.28,b]);
        const xs=xOut-Math.sign(xOut)*.035;
        const c=a+.16,d=b-.16;
        faceX('dark',xs,c,d,10.30,11.04,Math.sign(xOut));
        for(const t of [.33,.67]) {
          const zi=a+(b-a)*t;
          faceX('lioz',xOut,zi-.065,zi+.065,10.30,11.04,Math.sign(xOut));
        }
      }
      // Lioz urns on the two outer end piers.
      for(const z of [pierZ[0],pierZ[6]]) {
        const sq=(y,h)=>[[xm-h,y,z-h],[xm+h,y,z-h],[xm+h,y,z+h],[xm-h,y,z+h]];
        const b0=sq(11.34,.15),b1=sq(11.70,.11),b2=sq(11.90,.035);
        for(let i=0;i<4;i++) {
          const j=(i+1)%4;
          quad(g,'lioz',b0[i],b0[j],b1[j],b1[i]);
          quad(g,'lioz',b1[i],b1[j],b2[j],b2[i]);
        }
        quad(g,'lioz',...b2);
      }
    }
    // Lioz gabled dormers with dark lights and tiled cheeks on the two
    // outer hip slopes.
    const dormerOut=(sign,xF,zc,base,shoulder,apex)=>{
      const zL=zc-.62,zR=zc+.62,pane=.42,back=xF-sign*.95;
      const faceX=(key,x,a,b,low,high)=>sign>0
        ? quad(g,key,[x,low,b],[x,low,a],[x,high,a],[x,high,b])
        : quad(g,key,[x,low,a],[x,low,b],[x,high,b],[x,high,a]);
      faceX('lioz',xF,zL,zL+.20,base,shoulder);
      faceX('lioz',xF,zR-.20,zR,base,shoulder);
      faceX('lioz',xF,zc-pane,zc+pane,base,base+.22);
      faceX('lioz',xF,zc-pane,zc+pane,shoulder-.16,shoulder);
      faceX('dark',xF-sign*.04,zc-pane,zc+pane,base+.22,shoulder-.16);
      if(sign>0) triangle(g,'lioz',[xF,shoulder,zL],[xF,shoulder,zR],[xF,apex,zc]);
      else triangle(g,'lioz',[xF,shoulder,zR],[xF,shoulder,zL],[xF,apex,zc]);
      for(const z of [zL,zR]) {
        if(sign>0) quad(g,'lioz',[back,base,z],[xF,base,z],[xF,shoulder,z],[back,shoulder,z]);
        else quad(g,'lioz',[xF,base,z],[back,base,z],[back,shoulder,z],[xF,shoulder,z]);
      }
      quad(g,'tile',[xF,shoulder,zL],[xF,apex,zc],[back,apex,zc],[back,shoulder,zL]);
      quad(g,'tile',[xF,shoulder,zR],[back,shoulder,zR],[back,apex,zc],[xF,apex,zc]);
    };
    for(const zc of [-8.5,8.5]) {
      dormerOut(1,11.7,zc,10.92,11.95,12.45);
      dormerOut(-1,-12.35,zc,11.10,12.13,12.63);
    }
    // Straw chimneys with lioz caps on the two wing ridges.
    for(const mx of [-9.12,8.55]) {
      const mz=0,a=.45,b=.56,y0=12.2,y1=14.5,y2=14.75;
      quad(g,'straw',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'straw',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'straw',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'straw',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx-a,y1,mz-a],[mx-b,y2,mz+b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
  }
  // Real void through the triumphal arch. Both spandrels, the soffit
  // and the top share the same sampled curve and terminate on the wings.
  const n=[6,12,24][g.detail], front=18.41,back=15.28;
  const at=(i,z,k)=>{
    const a=Math.PI*i/n;
    return [-3.6*Math.cos(a),k===2 ? 11.83 : 5.52+3.6*Math.sin(a)+k*.57,z];
  };
  for(let j=0;j<n;j++) {
    for(const z of [front,back]) for(const k of [0,1]) {
      const q=[at(j,z,k),at(j+1,z,k),at(j+1,z,k+1),at(j,z,k+1)];
      quad(g,k ? 'straw' : 'lioz',...(z===front ? q : q.reverse()));
    }
    quad(g,'lioz',at(j,front,0),at(j,back,0),at(j+1,back,0),at(j+1,front,0));
    quad(g,'lioz',at(j,front,2),at(j+1,front,2),at(j+1,back,2),at(j,back,2));
  }
  for(const sign of [-1,1]) {
    g.box('lioz',sign*3.98,0,16.86,.76,11.83,3.24);
    g.box('lioz',sign*4.02,5.27,16.86,1.14,.42,3.43);
  }
  g.box('lioz',0,11.83,16.86,8.94,.53,3.44);
  hip(g,-4.27,15.33,4.27,18.39,12.36,h-.74,'lioz');
  g.cylinder('lioz',0,h-.74,16.86,.49,.74,10,.64);
}
