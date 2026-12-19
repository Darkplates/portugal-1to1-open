import { quad, triangle, TAU } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { box, hip, storey, noble } from './w342-complexes.js';
import { approach, doors, crest } from './w342-courts.js';
import { frontage } from './w342-parishes.js';
import { recessedCourse } from './w342-relief.js';

export function pacos(g,[p],h) {
  walls(g,p,f=>{
    const {w,i,rect}=f;
    if(i!==5 && g.detail===2 && w>=3) {
      rect('marble',0,w,0,.12);
      recessedCourse(g,f,{wall:'marble',lining:'marble',sill:.12,head:.48,margin:.35,depth:.25});
      rect('marble',0,w,.48,.74);
    } else if(i!==5) rect('marble',0,w,0,.74);
    if(i===5) {
      approach(g,f,9,.74,6.51,2,4);
      rect('marble',0,w,6.51,7.19);
      // Set back the five central bays to carry the columned loggia.
      const a=2*w/9,b=w-a;
      for(const [l,r,d] of [[0,a,0],[a,b,1.55],[b,w,0]]) {
        const panel={w:r-l,rect:(k,x,u,y,t,z=0)=>rect(k,l+x,l+u,y,t,z+d),
          recess:(k,trim,x,u,y,t,depth)=>{
            const plane=z=>[f.point(l+x,y,z),f.point(l+u,y,z),f.point(l+u,t,z),f.point(l+x,t,z)];
            const p=plane(d),q=plane(d+(g.detail ? depth : 0));
            if(g.detail) for(let j=0;j<4;j++) quad(g,trim,p[j],p[(j+1)%4],q[(j+1)%4],q[j]);
            quad(g,k,...q);
          }};
        noble(g,panel,'marble',7.19,14.22,d ? 5 : 2,true,.6,d ? 1.25 : .95);
      }
      const rim=d=>[f.point(a,7.19,d),f.point(b,7.19,d),f.point(b,14.22,d),f.point(a,14.22,d)];
      const front=rim(0),back=rim(1.55);
      for(let j=0;j<4;j++) quad(g,'marble',front[j],front[(j+1)%4],back[(j+1)%4],back[j]);
      for(let j=0;j<=5;j++) {
        const [x,,z]=f.point(a+.54+j*(b-a-1.08)/5,0,.65);
        g.cylinder('marble',x,7.19,z,.51,.51,10);
        g.cylinder('lioz',x,7.7,z,.38,6.01,10,.88);
        g.cylinder('marble',x,13.71,z,.51,.51,10);
      }
      storey(g,f,'lioz',14.22,20.72,6.4,'marble',.68);
      crest(g,f,25.17,21.64,h,'lioz','marble',false);
    } else {
      storey(g,f,'lioz',.74,7.19,6.9,'marble',.68);
      storey(g,f,'lioz',7.19,14.22,6.9,'marble',.68);
      storey(g,f,'lioz',14.22,20.72,6.9,'marble',.68);
    }
    if (i===5 && g.detail) recessedCourse(g,f,{wall:'marble',lining:'marble',sill:20.72,head:21.64,margin:.4,depth:.42});
    else if (i!==5 && g.detail===2 && w>=3) recessedCourse(g,f,{wall:'marble',lining:'marble',sill:20.72,head:21.64,margin:.4,depth:.3});
    else rect('marble',0,w,20.72,21.64);
  });
  roof(g,p,'tile',21.64);
  hip(g,-21.28,-21.57,23.12,-9.62,21.64,25.3);
  hip(g,-21.26,-9.45,-10.51,9.34,21.64,25);
  hip(g,12.41,-9.45,23.11,9.34,21.64,25);
  hip(g,-21.27,9.53,23.13,20.67,21.64,25.28);
  if (g.detail) {
    // Marble chimneys with lioz caps behind the principal front (edge 5).
    const ring=p.points[0], [x,z]=ring[5], [u,v]=ring[6];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [.35,.65]) {
      const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.45, b=.56, y0=24, y1=26, y2=26.25;
      quad(g,'marble',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'marble',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'marble',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'marble',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
  }
  // Raised glass lantern over the central staircase.
  g.box('marble',.97,21.64,0,13.8,1.3,12.9);
  hip(g,-5.93,-6.45,7.87,6.45,22.94,25.61,'dark');
}

// Horizontal sections follow the re-entrant lower curve of each
// horseshoe. The jambs turn towards a recessed, continuous back plane.
function horseshoe(g,{point,ledge},c) {
  const n=[6,12,22][g.detail],d=g.detail ? 1.28 : .18;
  const outline=[[.35,2.88],[2.84,2.88]];
  for(let i=1;i<=n;i++) {
    const a=-.69+(Math.PI/2+.69)*i/n;
    outline.push([5.23+3.75*Math.sin(a),3.75*Math.cos(a)]);
  }
  outline.push([9.84,0]);
  for(let i=1;i<outline.length;i++) {
    const [y,r]=outline[i-1],[t,s]=outline[i],last=i===outline.length-1;
    for(const sign of [-1,1]) {
      const strip=(key,a,b,u,v,da=0,db=0)=>{
        const q=[point(c+sign*a,y,da),point(c+sign*b,y,db),point(c+sign*v,t,db),point(c+sign*u,t,da)];
        quad(g,key,...(sign<0 ? q.reverse() : q));
      };
      strip('lioz',r+.56,4.72,s+.56,4.72);
      strip('marble',r,r+.56,s,s+.56);
      if(!last) {
        if(d) strip('marble',r,r,s,s,d,0);
        strip('dark',0,r,0,s,d,d);
      }
    }
  }
  if(!g.detail) return ledge('marble',c-2.88,c+2.88,.35,d);
  // A level limestone threshold with inset dark bands and paired guards.
  ledge('dark',c-2.88,c+2.88,.35,.15);
  ledge('marble',c-2.88,c+2.88,.35,d-.15,.15);
  ledge('dark',c-2.88,c+2.88,.35,d,d-.15);
  for(const s of [-1,1]) {
    const [x,,z]=point(c+s*2.35,.35,.61);
    g.cylinder('dark',x,.35,z,.16,1.06,6,.71);
    if(g.detail===2) g.cylinder('marble',x,1.41,z,.15,.13,6);
  }
}

function clockTower(g,h) {
  const p=box(3.77,27.28,12.07,30.98);
  walls(g,p,({i,w,rect,point})=>{
    if(i!==1) rect('lioz',0,w,18.42,22.59);
    else {
      const n=g.detail ? 24 : 12;
      const at=(k,r,d=0)=>{
        const a=TAU*k/n,x=Math.cos(a),v=Math.sin(a);
        const scale=r ?? 1/Math.max(Math.abs(x)/(w/2),Math.abs(v)/2.085);
        return point(w/2+x*scale,20.505+v*scale,d);
      };
      for(let j=0;j<n;j++) {
        quad(g,'lioz',at(j),at(j+1),at(j+1,1.81),at(j,1.81));
        const a=at(j,1.53,.17),b=at(j+1,1.53,.17);
        quad(g,'dark',at(j,1.81),at(j+1,1.81),b,a);
        triangle(g,j===n/4 || j===0 ? 'dark' : 'marble',point(w/2,20.505,.17),a,b);
      }
    }
  });
  roof(g,p,'marble',22.59);
  hip(g,3.77,27.28,12.07,30.98,22.59,h-.91,'marble');
  g.cylinder('lioz',7.92,h-.91,29.13,.37,.91,8,.1);
}

export function rossioStation(g,[p,shed],h) {
  const front=[8,9,10,11,12];
  walls(g,p,f=>{
    const {i,w,rect}=f;
    rect('marble',0,w,0,.35);
    if(!front.includes(i)) {
      storey(g,f,'lioz',.35,5.19,5.4,'marble');
      storey(g,f,'lioz',5.19,9.84,5.4,'marble');
    }
    rect('marble',0,w,9.84,10.48);
    if(front.includes(i)) doors(g,f,'lioz','marble',Math.max(1,Math.round(w/4.44)),10.48,15.95,.52);
    else storey(g,f,'lioz',10.48,15.95,5.1,'marble');
    rect('marble',0,w,15.95,16.58);
    if(g.detail===2 || front.includes(i)) f.bays('lioz','dark','marble',16.58,17.92,4,.34,.23);
    else rect('lioz',0,w,16.58,17.92);
    rect('marble',0,w,17.92,18.42);
  });
  frontage(g,p,front,f=>{
    const c=f.w/2;
    for(const sign of [-1,1]) {
      horseshoe(g,f,c+sign*4.72);
      const left=sign<0 ? 0 : c+9.44;
      const right=sign<0 ? c-9.44 : f.w;
      const face={w:right-left,point:(u,y,d)=>f.point(left+u,y,d),
        rect:(k,a,b,y,t,d)=>f.rect(k,left+a,left+b,y,t,d)};
      doors(g,face,'lioz','marble',3,.35,9.84,.77);
    }
  });
  roof(g,p,'tile',18.42);
  hip(g,-15.08,-48.52,2.07,11.07,18.42,21.23);
  hip(g,-14,12.81,29.49,26.99,18.42,21.72);
  clockTower(g,h);
  for(const x of [-12.2,-2.14,18.2,29.1]) {
    const z=31.63-.079*x;
    g.cylinder('marble',x,18.42,z,.66,2.36,8);
    g.cylinder('lioz',x,20.78,z,.66,1.95,8,.05);
  }
  walls(g,shed,f=>storey(g,f,'lioz',0,5.5,5.6,'marble'));
  roof(g,shed,'tile',5.5);
  hip(g,-40.12,-47.34,-16.8,-16.89,5.5,8.36);
}
