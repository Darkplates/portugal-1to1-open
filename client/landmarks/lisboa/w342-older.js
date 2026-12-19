import { quad, triangle, TAU } from './geometry.js';
import { arch } from './w342-industrial.js';
import { walls, roof } from './w342-envelopes.js';
import { crest, doors } from './w342-courts.js';
import { box, foot, hip, noble, storey } from './w342-complexes.js';
import { roofed } from './wave4-geometry.js';
import { recessedCourse } from './w342-relief.js';

export function martires(g,[p],h) {
  walls(g,p,f=>{
    const {w,i,rect}=f;
    rect('marble',0,w,0,.62);
    if (i===5) {
      doors(g,f,'lioz','marble',3,.62,6.42,1.08);
      rect('marble',0,w,6.42,7.13);
      doors(g,f,'lioz','marble',3,7.13,13.43,.78);
      if (g.detail) recessedCourse(g,f,{wall:'marble',lining:'marble',sill:13.43,head:14.18,margin:.35,depth:.28});
      else rect('marble',0,w,13.43,14.18);
      rect('lioz',0,w,14.18,17.4);
      crest(g,f,w-.34,18.16,22.94,'lioz','marble',false);
    } else {
      storey(g,f,'lioz',.62,7.13,6.9,'marble');
      storey(g,f,'lioz',7.13,14.18,6.9,'marble');
      rect('lioz',0,w,14.18,17.4);
    }
    rect('marble',0,w,17.4,18.16);
  });
  roof(g,p,'tile',18.16);
  hip(g,-13.51,-31.12,5.33,28.46,18.16,21.82);
  hip(g,5.41,-21.71,13.52,28.46,18.16,20.54);
  const tower=box(5.41,-31.21,13.62,-22.12);
  walls(g,tower,f=>{
    f.rect('marble',0,f.w,18.16,18.81);
    doors(g,f,'lioz','marble',1,18.81,23.93,.98);
    f.rect('marble',0,f.w,23.93,24.49);
  });
  roof(g,tower,'marble',24.49);
  hip(g,5.59,-31,13.38,-22.31,24.49,h-1.11);
  g.box('marble',9.5,h-1.3,-26.66,.25,1.3,.25);
  g.box('marble',9.5,h-.55,-26.66,1.04,.21,.23);
  if (g.detail) {
    // Lioz chimneys with marble caps on the two nave hips.
    for (const [mx,mz,y0,y1,y2] of [[-8,0,19.75,21.25,21.53],[9.46,3.37,18.85,19.9,20.18]]) {
      const a=.45, b=.56;
      quad(g,'lioz',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'lioz',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'lioz',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'lioz',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'marble',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'marble',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'marble',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'marble',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-b,y2,mz+b],[mx-b,y2,mz-b]);
      quad(g,'marble',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
  }
}

export function jesus(g,[church,cloister,museum],h) {
  // The mapped convent also covers the nave. End the cloister deck on
  // the actual north wall of the church, preserving the courtyard hole.
  const [ring,hole]=cloister.points;
  const cut={points:[[...ring.slice(0,3),[-24.32,6.42],[-24.55,-5.56],ring[10],...ring.slice(11)],hole]};
  for (const p of [cut,museum]) {
    const top=p===cut ? 8.19 : 7.61;
    walls(g,p,f=>{
      if (!f.outer) doors(g,f,'lioz','sandstone',Math.max(1,Math.floor(f.w/4)),0,4.52,.9);
      else storey(g,f,'lioz',0,4.52,5.9,'sandstone',.68);
      storey(g,f,'lioz',4.52,top,5.9,'sandstone',.68);
    });
    roofed(g,p,'lioz','tile',top,.06,2.1,0);
  }
  walls(g,church,f=>{
    const {w,i,rect,point}=f;
    rect('sandstone',0,w,0,.67);
    if (i===1 || i===0 || i===3) {
      const n=i===1 ? 3 : 2;
      for (let j=0;j<n;j++) {
        const a=w*j/n,b=w*(j+1)/n,x=(a+b)/2;
        const entry=i===1 && j===1;
        const r=entry ? 2.54 : 1.18, y=entry ? .67 : 5.26;
        rect('sandstone',a,a+.67,.67,11.58);
        rect('lioz',a+.67,b-.67,.67,y);
        rect('lioz',a+.67,x-r-.47,y,11.58);
        rect('lioz',x+r+.47,b-.67,y,11.58);
        arch(g,f,'lioz','sandstone','dark',x,r,y,entry ? 5.76 : 8.47,entry ? 3.64 : 1.84,11.58,.47,1.55,true);
        rect('sandstone',b-.67,b,.67,11.58);
        const [u,,z]=point(a+.55,0,.59);
        g.cylinder('sandstone',u,11.58,z,.48,1.37,8);
        g.cylinder('sandstone',u,12.95,z,.51,1.99,8,.08);
      }
    } else {
      if (g.detail) {
        rect('lioz',0,w,.67,4.9);
        recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:4.9,head:5.26,margin:.35,depth:.3});
      } else rect('lioz',0,w,.67,5.26);
      storey(g,f,'lioz',5.26,11.58,7.1,'sandstone',.68);
    }
    if (g.detail) recessedCourse(g,f,{wall:'sandstone',lining:'sandstone',sill:11.58,head:12.05,margin:.35,depth:.42});
    else rect('sandstone',0,w,11.58,12.05);
  });
  roof(g,church,'tile',12.05);
  hip(g,-17.29,-5.17,11.84,5.36,12.05,15.77);
  hip(g,12.01,-5.17,25.64,3.54,12.05,14.96);
  if (g.detail) {
    // Sandstone chimneys with lioz caps on the museum wing deck.
    const ring=museum.points[0], [x,z]=ring[0], [u,v]=ring[1];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [.3,.5,.7]) {
      const mx=x+c*len*t+s*2.2, mz=z+s*len*t-c*2.2, a=.45, b=.56, y0=7.8, y1=9.35, y2=9.6;
      quad(g,'sandstone',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'sandstone',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'sandstone',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'sandstone',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-b,y2,mz+b],[mx-b,y2,mz-b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz-b]);
    }
  }
  const bell=box(-23.84,-5.08,-17.71,1.13);
  walls(g,bell,f=>{
    doors(g,f,'sandstone','lioz',1,12.05,15.69,1.1);
    f.rect('lioz',0,f.w,15.69,16.14);
  });
  roof(g,bell,'lioz',16.14);
  hip(g,-23.73,-5,-17.83,1,16.14,h);
}

// The arena seating void stays open. Four drum centres sit on the
// projecting entrance platforms, well clear of the inner ring.
export function campo(g,[p],h) {
  walls(g,p,f=>{
    const {w,i,outer,rect}=f;
    rect('tile',0,w,0,.81);
    if (!outer || w<3.41) rect('brick',0,w,.81,12.67);
    else {
      const entry=[2,13,24,48].includes(i);
      if (entry) doors(g,f,'brick','tile',1,.81,8.35,1.11);
      else {
        const n=Math.max(1,Math.floor(w/4.32));
        doors(g,f,'brick','tile',n,.81,6.88,.51);
        rect('brick',0,w,6.88,8.35);
      }
      rect('tile',0,w,8.35,8.88);
      doors(g,f,'brick','tile',Math.max(1,Math.floor(w/3.37)),8.88,12.67,.43);
    }
    rect('tile',0,w,12.67,13.32);
    rect('brick',0,w,13.32,14.31);
    rect('navy',0,w,14.31,14.79);
  });
  roof(g,p,'navy',14.79);
  for (const [x,z] of [[-43.52,-.72],[-1.28,44.08],[43.46,1.62],[.97,-43.27]]) {
    const n=g.detail ? 24 : 12;
    const at=(i,r,y)=>[x+r*Math.cos(TAU*i/n),y,z-r*Math.sin(TAU*i/n)];
    const profile=[[6.68,14.79],[6.68,16.15],[6.24,16.15],[6.24,21.67],
      [6.64,21.67],[6.64,22.42],[5.98,22.42],[6.19,23.71],[5.76,25.16],
      [4.67,26.61],[2.98,27.87],[.64,29.24],[.39,h]];
    for (let j=1;j<profile.length;j++) for (let i=0;i<n;i++) {
      const key=j===3 ? (i%(n/12*2)===0 ? 'dark' : 'brick') : j>5 ? 'navy' : 'tile';
      const a=profile[j-1],b=profile[j];
      quad(g,key,at(i,...a),at(i+1,...a),at(i+1,...b),at(i,...b));
      if (j===profile.length-1) triangle(g,'navy',[x,h,z],at(i,...b),at(i+1,...b));
    }
  }
}

export function marioneta(g,[p],h) {
  const y=g.geographicElevation ? p.y : 0;
  walls(g,p,f=>{
    const {w,outer,rect,i}=f;
    if (g.detail===2 && outer) {
      rect('lioz',0,w,foot(g,p),y+.18);
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:y+.18,head:y+.42,margin:.3,depth:.28});
      rect('lioz',0,w,y+.42,y+.51);
    } else rect('lioz',0,w,foot(g,p),y+.51);
    if (!outer || i===2 || i===3) {
      doors(g,f,'rosePlaster','lioz',Math.max(1,Math.floor(w/6.8)),y+.51,y+5.88,1.05);
    } else storey(g,f,'rosePlaster',y+.51,y+5.88,6.3,'lioz',.52);
    if (outer && i===4) {
      noble(g,f,'rosePlaster',y+5.88,y+11.51,9,true,.8,1.22);
      noble(g,f,'rosePlaster',y+11.51,y+16.34,9,false,.8);
    } else if (g.detail===2 && outer) {
      storey(g,f,'rosePlaster',y+5.88,y+11.18,6.3,'lioz',.5);
      recessedCourse(g,f,{wall:'lioz',lining:'rosePlaster',sill:y+11.18,head:y+11.51,margin:.3,depth:.3});
      storey(g,f,'rosePlaster',y+11.51,y+16.34,6.3,'lioz',.5);
    } else {
      storey(g,f,'rosePlaster',y+5.88,y+11.51,6.3,'lioz',.5);
      storey(g,f,'rosePlaster',y+11.51,y+16.34,6.3,'lioz',.5);
    }
    if (outer && i===4 && g.detail) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:y+16.34,head:y+16.87,margin:.35,depth:.42});
    else rect('lioz',0,w,y+16.34,y+16.87);
  });
  roofed(g,p,'rosePlaster','tile',y+16.87,.06,h-16.93,1);
  if (g.detail) {
    // Rose chimneys with lioz caps behind the principal front (edge 4).
    const ring=p.points[0], [x,z]=ring[4], [u,v]=ring[5];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [.15,.38,.62,.85]) {
      const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.45, b=.56, y0=y+17.3, y1=y+19.1, y2=y+19.35;
      quad(g,'rosePlaster',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'rosePlaster',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'rosePlaster',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'rosePlaster',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx-a,y1,mz-a],[mx-b,y2,mz+b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
  }
}

export function belem(g,[p],h) {
  walls(g,p,f=>{
    const {w,i,rect}=f;
    if (g.detail && [28,30,32,34,36].includes(i)) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:0,head:.83,margin:.35,depth:.24});
    else rect('lioz',0,w,0,.83);
    if ([28,30,32,34,36].includes(i)) {
      const count=[28,36].includes(i) ? 4 : 3;
      if (i===32) doors(g,f,'lioz','lioz',3,.83,5.27,1.45);
      else storey(g,f,'pink',.83,5.27,4.2,'lioz',.5);
      if (g.detail) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:5.27,head:5.75,margin:.35,depth:.26});
      else rect('lioz',0,w,5.27,5.75);
      noble(g,f,'pink',5.75,10.42,count,true,.62,1.05);
    } else {
      storey(g,f,'pink',.83,5.75,5.6,'lioz',.5);
      storey(g,f,'pink',5.75,10.42,5.6,'lioz',.5);
    }
    if (g.detail && [28,30,32,34,36].includes(i)) recessedCourse(g,f,{wall:'pink',lining:'lioz',sill:10.42,head:10.97,margin:.35,depth:.26});
    else rect('pink',0,w,10.42,10.97);
    rect('lioz',0,w,10.97,11.34);
  });
  roof(g,p,'tile',11.34);
  // Five staggered riverfront bays and the two perpendicular rear wings.
  for (const [a,b,z,t] of [[-30.21,-14.32,24.66,h],[-14,-2.36,21.55,13.64],
    [-1.97,8.14,19.05,h],[8.65,21.25,21.51,13.64],[21.69,35.81,25.13,h]]) {
    hip(g,a,.54,b,z,11.34,t);
  }
  hip(g,-26.06,-37.42,-13.41,.35,11.34,14.4);
  hip(g,21.9,-12.81,35.88,.31,11.34,14.4);
  if (g.detail) {
    // Pink chimneys on the two rear wing ridges and on the outer river
    // hips, capped in lioz below the 15 m plateaus.
    for (const [mx,mz] of [[-19.73,-28],[28.89,-6.25],[-22,22.5],[28,22]]) {
      const a=.45, b=.56, y0=12.6, y1=14.55, y2=14.79;
      quad(g,'pink',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'pink',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'pink',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'pink',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-b,y2,mz+b],[mx-b,y2,mz-b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx-b,y2,mz+b],[mx+b,y2,mz+b],[mx+b,y2,mz-b]);
    }
  }
  if (g.detail===2) {
    // Gabled pink dormers with lioz surrounds and tiled cheeks stand on
    // the five riverfront hip slopes, below the 15 m ridge plateaus.
    const facing=(key,x0,x1,y0,y1,z)=>quad(g,key,[x0,y0,z],[x1,y0,z],[x1,y1,z],[x0,y1,z]);
    const bays=[[-30.21,-14.32,24.66,15,-24.2],[-14,-2.36,21.55,13.64,-8.18],
      [-1.97,8.14,19.05,15,3.08],[8.65,21.25,21.51,13.64,14.95],[21.69,35.81,25.13,15,31]];
    for (const [x1,x2,zFront,t,cx] of bays) {
      const d=.47*Math.min(x2-x1,zFront-.54), zF=zFront-.42*d;
      const ySlope=11.34+.42*(t-11.34), low=ySlope-.24, shoulder=ySlope+.72, apex=ySlope+1.30;
      const half=.92, back=.9;
      facing('pink',cx-half,cx+half,low,shoulder,zF);
      facing('dark',cx-.45,cx+.45,low+.22,shoulder-.15,zF+.02);
      facing('lioz',cx-.54,cx+.54,low+.1,low+.22,zF+.03);
      facing('lioz',cx-.05,cx+.05,low+.22,shoulder-.15,zF+.03);
      triangle(g,'lioz',[cx-half-.05,shoulder,zF],[cx+half+.05,shoulder,zF],[cx,apex,zF]);
      quad(g,'tile',[cx-half-.05,shoulder,zF+.03],[cx,apex,zF+.03],[cx,apex,zF-back],[cx-half-.05,shoulder,zF-back]);
      quad(g,'tile',[cx+half+.05,shoulder,zF+.03],[cx+half+.05,shoulder,zF-back],[cx,apex,zF-back],[cx,apex,zF+.03]);
      quad(g,'lioz',[cx-half,low,zF],[cx-half,shoulder,zF],[cx-half,shoulder,zF-back],[cx-half,low,zF-back]);
      quad(g,'lioz',[cx+half,low,zF],[cx+half,low,zF-back],[cx+half,shoulder,zF-back],[cx+half,shoulder,zF]);
    }
    // Two further pink chimneys with lioz caps on the middle hip ridges.
    for (const [mx,mz] of [[-8.18,11],[14.95,11]]) {
      const a=.45, b=.56, y0=12.6, y1=14.55, y2=14.79;
      quad(g,'pink',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'pink',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'pink',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'pink',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-b,y2,mz+b],[mx-b,y2,mz-b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx-b,y2,mz+b],[mx+b,y2,mz+b],[mx+b,y2,mz-b]);
    }
  }
}

export function carlos(g,[p],h) {
  walls(g,p,f=>{
    const {w,i,rect}=f;
    if (i===1 || i===2) return;
    if (g.detail===2) {
      rect('lioz',0,w,0,.2);
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:.2,head:.55,margin:.3,depth:.3});
      rect('lioz',0,w,.55,.81);
    } else rect('lioz',0,w,0,.81);
    storey(g,f,'white',.81,6.25,6.3,'lioz',.45);
    storey(g,f,'white',6.25,12.95,6.3,'lioz',.45);
    storey(g,f,'white',12.95,17.74,6.3,'lioz',.45);
  });
  // The actual loggia extends into the square. Recess the complete
  // composition in the mapped building to leave the public way clear.
  const porch={points:[[[6.67,-31.77],[-8,-31.54],[-8,-29],[6.67,-29]]]};
  walls(g,porch,f=>{
    if (f.i) return;
    const {w,rect,point}=f;
    if (g.detail===2) {
      rect('lioz',0,w,0,.14);
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:.14,head:.47,margin:.3,depth:.3});
    } else rect('lioz',0,w,0,.47);
    doors(g,f,'lioz','lioz',3,.47,5.63,2.1);
    rect('lioz',0,w,5.63,6.31);
    noble(g,f,'white',6.31,12.91,3,true,.85,1.3);
    if (g.detail) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:12.91,head:13.55,margin:.35,depth:g.detail===2 ? .38 : .25});
    else rect('lioz',0,w,12.91,13.55);
    const x=w/2;
    rect('white',0,x-1.6,13.55,17.74);
    rect('white',x+1.6,w,13.55,17.74);
    f.recess('white','lioz',x-1.6,x+1.6,13.55,17.74,g.detail===2 ? .3 : .19);
    if (g.detail) {
      // Raised clock surround within a stone tablet.
      const at=(a,r,d)=>point(x+r*Math.cos(a),15.55+r*Math.sin(a),d);
      for (let j=0;j<24;j++) {
        const a=TAU*j/24,b=TAU*(j+1)/24;
        quad(g,'dark',at(a,1.37,.19),at(b,1.37,.19),at(b,1.11,.07),at(a,1.11,.07));
        triangle(g,'lioz',at(0,0,.07),at(a,1.11,.07),at(b,1.11,.07));
      }
      for (const [a,r] of [[.58,.89],[2.67,.62]]) g.beam('dark',at(0,0,.05),at(a,r,.05),.08,.08);
    }
    crest(g,f,w-.31,17.74,20.78,'white','lioz',false);
  });
  roof(g,p,'tile',17.74);
  hip(g,-16.2,-29.89,16.91,31.54,17.74,h);
  if (g.detail) {
    // White chimneys with lioz caps astride the hip ridge; a third
    // stack joins the pair on the ridge at near level.
    for (const mx of g.detail===2 ? [-7.5,0,7.5] : [-7.5,7.5]) {
      const mz=0, a=.45, b=.56, y0=20.2, y1=21.65, y2=21.95;
      quad(g,'white',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'white',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'white',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'white',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-b,y2,mz+b],[mx-b,y2,mz-b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
  }
}
