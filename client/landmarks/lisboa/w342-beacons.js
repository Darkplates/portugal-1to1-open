import { quad, triangle, TAU } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { groundedBase } from './wall-terrain.js';
import { doors } from './w342-courts.js';
import { box, hip } from './w342-complexes.js';
import { recessedCourse } from './w342-relief.js';

// An apron, open gallery, glazed drum and metal cap share one vertical
// profile. End each course on the next radius, including the soffit.
function lantern(g,x,z,b,h,r,stone,pane,cap) {
  const n=[8,12,16][g.detail], rise=h-b;
  const pt=(i,d,k)=>[x+r*d*Math.cos(TAU*i/n),b+rise*k,z-r*d*Math.sin(TAU*i/n)];
  const courses=[[.68,0],[1,.09],[1,.16],[.58,.16],[.58,.27],[.58,.67],
    [.7,.67],[.7,.73],[.49,.86],[.1,.94],[.1,1]];
  const keys=[stone,cap,stone,cap,pane,cap,cap,cap,cap,cap];
  for(let i=0;i<n;i++) {
    for(let j=0;j<keys.length;j++) {
      const a=courses[j],c=courses[j+1];
      quad(g,keys[j],pt(i,...a),pt(i+1,...a),pt(i+1,...c),pt(i,...c));
    }
    triangle(g,cap,pt(i,.1,1),pt(i+1,.1,1),pt(i,0,1));
    if(g.detail) {
      g.beam(cap,pt(i,.58,.27),pt(i,.58,.67),.097);
      g.beam(cap,pt(i,.92,.16),pt(i,.92,.39),.072);
      g.beam(cap,pt(i,.92,.39),pt(i+1,.92,.39),.083);
      if(g.detail===2) g.beam(cap,pt(i,.92,.27),pt(i+1,.92,.27),.056);
    }
  }
}

// Taper the original facets, including all jambs and panes, about the
// surveyed centre. Openings recede towards the shaft axis.
function shaft(g,p,x,z,b,h,wall,trim,pane,ratio,paneDepth) {
  walls(g,p,({i,w,point})=>{
    const at=(u,y,d=0)=>{
      const [a,,c]=point(u,y,d), k=1-(1-ratio)*(y-b)/(h-b);
      return [x+(a-x)*k,y,z+(c-z)*k];
    };
    const rect=(key,l,r,y,t,d=0)=>quad(g,key,at(l,y,d),at(r,y,d),at(r,t,d),at(l,t,d));
    const n=h-b>18 ? 4 : 3;
    for(let j=0;j<n;j++) {
      const a=b+(h-b)*j/n,t=b+(h-b)*(j+1)/n;
      const y=a+(t-a)*.22,u=t-(t-a)*.22;
      rect(trim,0,w,a,a+.21);
      if(w<1 ? i!==Math.floor((j+.5)*p.points[0].length/3) : (i%3!==0 && !(j===0 && i===1))) {
        rect(wall,0,w,a+.21,t);
        continue;
      }
      const l=w*.33,r=w*.67,d=g.detail ? (paneDepth ?? Math.min(.38,w*.19)) : 0;
      rect(wall,0,w,a+.21,y);
      rect(wall,0,l,y,u);
      rect(wall,r,w,y,u);
      rect(wall,0,w,u,t);
      rect(pane,l,r,y,u,d);
      if(d) {
        const path=[[l,y],[r,y],[r,u],[l,u]];
        for(let k=0;k<4;k++) {
          const a=path[k],c=path[(k+1)%4];
          quad(g,trim,at(...a),at(...c),at(...c,d),at(...a,d));
        }
        if(g.detail===2) rect(trim,l,r,y+.38,y+.51,d*.45);
      }
    }
  });
  const rim={points:[p.points[0].map(([a,c])=>[x+(a-x)*ratio,z+(c-z)*ratio])]};
  roof(g,rim,trim,h);
}

export function bugio(g,[fort,tower],h) {
  walls(g,fort,f=>{
    const {w,i,outer,rect,bays}=f;
    groundedBase(g,f,'granite',fort,0,1.24);
    if(!outer) doors(g,f,'sandstone','granite',1,1.24,5.74,.44);
    else if(i===2 || i===14) doors(g,f,'granite','sandstone',1,1.24,5.74,.8);
    else {
      rect('sandstone',0,w,1.24,3.8);
      bays('sandstone','dark','granite',3.8,5.74,3.8,.34,.44,1);
    }
    rect('granite',0,w,5.74,6.17);
    rect('sandstone',0,w,6.17,7.26);
  });
  roof(g,fort,'granite',7.26);
  // A masonry rim entirely within the annulus. Preserve the open
  // court between the concentric fort and the separate tower polygon.
  const ring=fort.points[0], inner=ring.map(([a,c])=>[a*.937,c*.937]).reverse();
  const rim={points:[ring,inner]};
  walls(g,rim,({w,rect})=>rect('sandstone',0,w,7.26,8.17));
  roof(g,rim,'sandstone',8.17);
  const [x,z]=tower.at;
  shaft(g,tower,x,z,0,16.3,'sandstone','granite','dark',.78);
  lantern(g,x,z,16.3,h,2.77,'granite','dark','red');
}

function keeper(g,p,b,t) {
  walls(g,p,f=>{
    const {w,rect,bays}=f;
    rect('lioz',0,w,b,b+.52);
    if(w>8 && g.detail===2) doors(g,f,'white','lioz',Math.round(w/5.4),b+.52,t-.55,.85);
    else {
      rect('white',0,w,b+.52,b+1.12);
      bays('white','dark','lioz',b+1.12,t-.55,4.9,.45,.52,1);
    }
    if(g.detail===2) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:t-.55,head:t,margin:.35,depth:.26});
    else rect('lioz',0,w,t-.55,t);
  });
  roof(g,p,'tile',t);
}

export function guia(g,[tower,house],h) {
  keeper(g,house,0,4.35);
  hip(g,-7.72,-18.48,4.42,-8.84,4.35,6.66);
  hip(g,4.95,-21.24,16,-5.24,4.35,7.2);
  hip(g,16.21,-23,30,-5.27,4.35,7.71);
  shaft(g,tower,0,0,0,22.17,'white','lioz','dark',.65,.62);
  lantern(g,0,0,22.17,h,4,'lioz','dark','tile');
  if(g.detail===2) {
    // White keeper chimneys with lioz caps behind the longest house front.
    const ring=house.points[0];
    let bi=0,blen=0;
    for(let i=0;i<ring.length;i++) {
      const [x,z]=ring[i],[u,v]=ring[(i+1)%ring.length],len=Math.hypot(u-x,v-z);
      if(len>blen) { blen=len; bi=i; }
    }
    const [x,z]=ring[bi],[u,v]=ring[(bi+1)%ring.length];
    const c=(u-x)/blen,s=(v-z)/blen;
    for(const t of [.32,.68]) {
      const mx=x+c*blen*t+s*2.5,mz=z+s*blen*t-c*2.5,a=.42,b=.54,y0=4.55,y1=6.95,y2=7.22;
      quad(g,'white',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'white',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'white',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'white',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx-a,y1,mz-a],[mx-b,y2,mz+b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
    // Wrought-iron lantern gallery guard rail on the lioz apron rim.
    const pt=(a,r,y)=>[r*Math.cos(a),y,-r*Math.sin(a)];
    const n=16;
    for(let i=0;i<n;i++) {
      const a0=TAU*i/n,a1=TAU*(i+1)/n;
      quad(g,'lioz',pt(a0,3.94,23.10),pt(a1,3.94,23.10),pt(a1,3.94,23.20),pt(a0,3.94,23.20));
      quad(g,'lioz',pt(a0,3.68,23.20),pt(a1,3.68,23.20),pt(a1,3.94,23.20),pt(a0,3.94,23.20));
      quad(g,'dark',pt(a0,3.90,23.80),pt(a1,3.90,23.80),pt(a1,3.90,23.90),pt(a0,3.90,23.90));
      quad(g,'dark',pt(a0,3.74,23.80),pt(a1,3.74,23.80),pt(a1,3.74,23.90),pt(a0,3.74,23.90));
      quad(g,'dark',pt(a0,3.74,23.90),pt(a1,3.74,23.90),pt(a1,3.90,23.90),pt(a0,3.90,23.90));
      quad(g,'dark',pt(a0,3.90,23.80),pt(a1,3.90,23.80),pt(a1,3.74,23.80),pt(a0,3.74,23.80));
    }
    for(let k=0;k<n;k+=2) {
      const a=TAU*k/n,da=.0196,y0=23.20,y1=23.80;
      const corner=(s,r,y)=>pt(a+s*da,r,y);
      const A0=corner(-1,3.90,y0),A1=corner(1,3.90,y0),A2=corner(1,3.90,y1),A3=corner(-1,3.90,y1);
      const B0=corner(-1,3.74,y0),B1=corner(1,3.74,y0),B2=corner(1,3.74,y1),B3=corner(-1,3.74,y1);
      quad(g,'dark',A0,A1,A2,A3);
      quad(g,'dark',B1,B0,B3,B2);
      quad(g,'dark',B0,A0,A3,B3);
      quad(g,'dark',A1,B1,B2,A2);
    }
  }
}

export function caboRaso(g,[light,fort],h) {
  // Retain the Wave 8 correction from sampled terrain to masonry level.
  const lift=g.geographicElevation ? 4.73 : 0, deck=lift+.82;
  walls(g,fort,({w,rect})=>{
    rect('lioz',0,w,0,deck-.28);
    rect('white',0,w,deck-.28,deck);
  });
  roof(g,fort,'lioz',deck);
  const {x,z}=light;
  const n=[10,16,24][g.detail];
  const tower={points:[Array.from({length:n},(_,i)=>[x+.94*Math.cos(TAU*i/n),z-.94*Math.sin(TAU*i/n)])]};
  shaft(g,tower,x,z,deck,lift+h-3.18,'red','red','glass',.91);
  lantern(g,x,z,lift+h-3.18,lift+h,1.55,'white','glass','red');
  const range=box(-3.74,3.2,3.8,10.43);
  walls(g,range,({w,rect,bays})=>{
    rect('white',0,w,deck,deck+1);
    bays('white','glass','lioz',deck+1,deck+3.01,3.1,.55,.31,1);
    rect('white',0,w,deck+3.01,deck+3.57);
  });
  roof(g,range,'red',deck+3.57);
  hip(g,-3.74,3.2,3.8,10.43,deck+3.57,deck+5.33,'red');
}
