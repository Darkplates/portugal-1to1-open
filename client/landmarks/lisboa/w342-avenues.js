import { quad, triangle } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { foot, box } from './w342-complexes.js';
import { recessedCourse } from './w342-relief.js';

// All upper structures start on a capped deck. Insets run towards
// the interior so a balcony slab never enlarges the surveyed plan.
function block(g,p,b,t,key,cap=key) {
  walls(g,p,({w,rect})=>rect(key,0,w,b,t));
  roof(g,p,cap,t);
}

function infinity(g,[p],h) {
  const base=foot(g,p), terrace=h-6;
  walls(g,p,face=>{
    const {w,i,rect,recess,bays}=face;
    const balconyWing=[0,6,16,27].includes(i);
    rect('white',0,w,base,.54);
    bays('silver','slateBlue','silver',.54,4.12,3,.8,balconyWing ? .53 : .24,1);
    const n=g.detail ? 23 : 8;
    for (let j=0;j<n;j++) {
      const a=4.12+(terrace-4.12)*j/n,t=4.12+(terrace-4.12)*(j+1)/n;
      const b=a+(g.detail ? .52 : 1.55);
      // Inset the underside of selected balcony ribbons on the long
      // wings. The white fascia and glass stay behind the surveyed edge.
      if(balconyWing && (g.detail ? j%4===2 : j%3===1)) {
        const top=a+(b-a)*.53;
        recessedCourse(g,face,{wall:'white',lining:'silver',sill:a,head:top,margin:.62,depth:.19});
        rect('white',0,w,top,b);
      } else rect('white',0,w,a,b);
      if (w<3 || !g.detail) {
        rect('slateBlue',0,w,b,t);
        continue;
      }
      const m=1.05;
      rect('silver',0,m,b,t);
      rect('silver',w-m,w,b,t);
      const d=g.detail===2 ? .88 : .43;
      recess('slateBlue','silver',m,w-m,b,t,d,Math.floor(w/3.2));
      rect('turquoise',m,w-m,b,b+.83,.09);
      rect('silver',m,w-m,b+.83,b+.94,.09);
    }
  });
  roof(g,p,'silver',terrace);
  // Pool deck on the east arm. Two recessed upper floors rise on
  // the other arms and over the service core.
  block(g,box(4,-2,23,5),terrace,terrace+.28,'white');
  block(g,box(4.4,-1.6,22.6,4.6),terrace+.28,terrace+.34,'turquoise');
  const upper={points:[[[-11.8,5],[-21,21.5],[-7,30],[3.3,13],[3.3,-5],[-10,-27],[-24,-19]]]};
  walls(g,upper,({w,rect,bays})=>{
    for(const a of [terrace,terrace+3]) {
      rect('white',0,w,a,a+.48);
      bays('silver','slateBlue','silver',a+.48,a+2.6,4,.83,g.detail===2 ? .22 : 0,1);
      rect('white',0,w,a+2.6,a+3);
    }
  });
  roof(g,upper,'white',h);
}

function sheraton(g,[p,tower,podium],h) {
  const base=foot(g,p);
  walls(g,p,({w,i,point,rect,bays})=>{
    rect('concrete',0,w,base,.55);
    bays('concrete','glass','silver',.55,5.4,i===0 ? 6 : 4,.74,g.detail===2 ? .95 : .62,g.detail===2 ? 3 : 2);
    if (g.detail) {
      rect('silver',0,w,5.4,5.62);
      recessedCourse(g,{w,point,rect},{wall:'silver',lining:'dark',sill:5.62,head:6,margin:.45,depth:.2});
    } else rect('silver',0,w,5.4,6);
    bays('dark','glass','silver',6,9.3,4,.75,g.detail===2 ? .62 : 0,1);
    if (g.detail) {
      rect('concrete',0,w,9.3,9.72);
      recessedCourse(g,{w,point,rect},{wall:'concrete',lining:'dark',sill:9.72,head:10.2,margin:.45,depth:.22});
    } else rect('concrete',0,w,9.3,10.2);
  });
  roof(g,podium,'silver',10.2);
  // The mapped tower and lower wing share the same dividing line.
  walls(g,tower,({i,w,rect,bays,recess})=>{
    const end=i===5 || i===8;
    const count=g.detail ? 22 : 11;
    for(let j=0;j<count;j++) {
      const a=10.2+(h-18.2)*j/count,t=10.2+(h-18.2)*(j+1)/count;
      const b=a+(t-a)*.32;
      rect(end ? 'concrete' : 'dark',0,w,a,b);
      if(end && g.detail===2 && w>3) {
        // The short tower ends carry a framed slot window per floor
        // instead of the plain concrete field of the distant model.
        const m=.24*w;
        rect('concrete',0,m,b,t);
        rect('concrete',w-m,w,b,t);
        recess('glass','silver',m,w-m,b,t,.42,1);
      }
      else if(end || !g.detail) rect(end ? 'concrete' : 'glass',0,w,b,t);
      else bays('dark','glass','silver',b,t,3.55,.76,g.detail===2 ? .48 : 0,1);
    }
    rect('silver',0,w,h-8,h-7.34);
    bays('dark','glass','silver',h-7.34,h-3,4,.88,g.detail===2 ? .55 : .34,g.detail===2 ? 3 : 2);
    rect('dark',0,w,h-3,h-2);
  });
  roof(g,tower,'silver',h-2);
  block(g,box(-15,-23,18,-9),h-2,h,'dark','silver');
}

// Retained Expo industrial landmark. An open tapered frame carries
// the platforms around the central stack, leaving sky between braces.
function galp(g,[p],h) {
  // The one-metre base is the former refinery plinth. Near views cut a
  // pair of recessed service doors into each face instead of one blank band.
  walls(g,p,face=>{
    const {w,rect,recess}=face, base=foot(g,p);
    rect('concrete',0,w,base,.18);
    if (g.detail && w>6) {
      const a=w*.16,b=w*.4,c=w*.6,d=w*.84;
      rect('concrete',0,a,.18,1);
      rect('concrete',b,c,.18,1);
      rect('concrete',d,w,.18,1);
      recess('concrete','concrete',a,b,.18,.92,.3,1);
      recess('concrete','concrete',c,d,.18,.92,.3,1);
    } else rect('concrete',0,w,.18,1);
  });
  roof(g,p,'concrete',1);
  const n=[8,12,20][g.detail];
  g.cylinder('iron',0,1,0,1.58,h-5,n,1.07/1.58);
  g.cylinder('silver',0,h-4,0,1.24,2.4,n);
  g.cylinder('oxidized',0,h-1.6,0,1.28,1.6,n);
  const corners=[[-1,-1],[-1,1],[1,1],[1,-1]];
  const r=y=>5.3-3.5*(y-1)/80;
  const point=(k,y)=>[corners[k%4][0]*r(y),y,corners[k%4][1]*r(y)];
  for(let k=0;k<4;k++) g.beam('iron',point(k,1),point(k,81),.55);
  const stages=g.detail ? 10 : 5;
  for(let j=0;j<stages;j++) {
    const b=1+80*j/stages,t=1+80*(j+1)/stages;
    for(let k=0;k<4;k++) {
      g.beam('iron',point(k,t),point(k+1,t),.36);
      g.beam('silver',point(k,b),point(k+1,t),.27);
      if(g.detail) g.beam('iron',point(k+1,b),point(k,t),.27);
    }
  }
  for(const y of [17,33,49,65,81]) {
    const a=r(y)+.54;
    g.box('iron',0,y-.27,0,2*a,.54,2*a);
    // A riveted collar marks where the stack emerges through each of
    // the lower working platforms, tying the pipe to the frame.
    if (y<=49) {
      const rr=1.58-.51*(y-1)/85+.2;
      g.cylinder('silver',0,y+.27,0,rr,.5,n);
    }
    if(!g.detail) continue;
    // Radial spokes under the lower platforms carry the slab edge
    // back to the central stack, visible in the open frame from below.
    if (g.detail===2 && y<=33) for (const [sx,sz] of [[0,-1],[0,1],[-1,0],[1,0]])
      g.beam('silver',[sx*1.45,y-.1,sz*1.45],[sx*(a-.2),y-.1,sz*(a-.2)],.16);
    for(let k=0;k<4;k++) {
      const post=i=>[corners[i%4][0]*a,y+1.23,corners[i%4][1]*a];
      const [x,,z]=post(k);
      g.beam('silver',[x,y,z],post(k),.13);
      g.beam('silver',post(k),post(k+1),.13);
      if(g.detail===2) {
        g.beam('silver',[x,y+.69,z],[post(k+1)[0],y+.69,post(k+1)[2]],.09);
        // Diagonal rail braces on the lower platforms only, where the
        // guardrail is read from the street against the sky.
        if (y<=33) g.beam('iron',[x,y+.05,z],[post(k+1)[0],y+1.18,post(k+1)[2]],.09);
      }
    }
  }
}

function fpm(g,[p],h) {
  const base=foot(g,p);
  walls(g,p,({w,point,rect,bays})=>{
    rect('iron',0,w,base,2.52);
    bays('iron','slateBlue','gold',2.52,7,4,.79,g.detail===2 ? .78 : .53,g.detail===2 ? 3 : 2);
    if (g.detail) {
      rect('gold',0,w,7,7.15);
      recessedCourse(g,{w,point,rect},{wall:'gold',lining:'iron',sill:7.15,head:7.53,margin:.42,depth:.26});
    } else rect('gold',0,w,7,7.53);
    // Fold each module back at the centre, returning both edges to
    // the original wall plane. The metal reveals are part of the fold.
    // Near views use narrower, deeper pleats for a finer street rhythm.
    const n=Math.max(2,Math.round(w/(g.detail===2 ? 2.15 : g.detail ? 2.45 : 4.9)));
    const floors=[1,4,16][g.detail];
    for(let i=0;i<n;i++) {
      const l=w*i/n,r=w*(i+1)/n,m=(l+r)/2;
      const d=g.detail===2 ? .58 : g.detail ? .39 : .21;
      const band=(key,a,b,u,v,y,t)=>quad(g,key,point(a,y,u),point(b,y,v),point(b,t,v),point(a,t,u));
      for(let j=0;j<floors;j++) {
        const y=7.53+(h-8.28)*j/floors,t=7.53+(h-8.28)*(j+1)/floors;
        band('gold',l,l+.17,0,.03,y,t);
        band('slateBlue',l+.17,m,.03,d,y,t-.17);
        band('glass',m,r,d,0,y,t-.17);
        band('iron',l+.17,m,.03,d,t-.17,t);
        band('iron',m,r,d,0,t-.17,t);
      }
      // Split at the small return so neither reveal folds over itself.
      const sill=7.53, head=h-.75;
      quad(g,'gold',point(l+.17,sill,.03),point(l,sill),point(r,sill),point(m,sill,d));
      quad(g,'gold',point(l+.17,head,.03),point(m,head,d),point(r,head),point(l,head));
    }
    if (g.detail) {
      recessedCourse(g,{w,point,rect},{wall:'gold',lining:'iron',sill:h-.75,head:h-.38,margin:.42,depth:.24});
      rect('gold',0,w,h-.38,h);
    } else rect('gold',0,w,h-.75,h);
  });
  roof(g,p,'iron',h);
}

function monumental(g,[p],h) {
  const base=foot(g,p), course=base+.12;
  walls(g,p,face=>{
    const {w,i,rect,bays,recess}=face;
    const arc=i<12;
    rect('concrete',0,w,base,course);
    rect('concrete',0,w,course,.38);
    bays('iron','glass','silver',.38,5.75,4.7,.76,g.detail===2 ? .72 : .24,g.detail===2 ? 4 : 2);
    if(arc && w>2.65) {
      recessedCourse(g,face,{wall:'silver',lining:'iron',sill:5.75,head:6.11,margin:.38,depth:.18});
      rect('silver',0,w,6.11,6.42);
    } else rect('silver',0,w,5.75,6.42);
    const floors=g.detail ? 11 : 5;
    for(let j=0;j<floors;j++) {
      const a=6.42+(h-8.42)*j/floors,t=6.42+(h-8.42)*(j+1)/floors;
      const b=a+(t-a)*.22;
      rect('iron',0,w,a,b);
      if(!g.detail) rect('glass',0,w,b,t);
      else if(arc) {
        rect('silver',0,.18,b,t);
        rect('silver',w-.18,w,b,t);
        recess('glass','iron',.18,w-.18,b,t,g.detail===2 ? .19 : 0,g.detail===2 ? 3 : 1);
      } else bays('silver','glass','iron',b,t,3.8,.89,g.detail===2 ? .13 : 0,g.detail===2 && j<4 ? 2 : 1);
    }
    if(g.detail===2) {
      // Vertical iron shadow reveals break the silver crown into short
      // panels, matching the curtain-wall mullion rhythm below.
      let prev=0;
      const step=1.45;
      for(let x=step*.5;x<w-.18;x+=step) {
        const a=Math.max(prev,x-.09),b=Math.min(w,x+.09);
        if(a>prev) rect('silver',prev,a,h-2,h-1.42);
        rect('iron',a,b,h-2,h-1.42);
        prev=b;
      }
      if(prev<w) rect('silver',prev,w,h-2,h-1.42);
    } else rect('silver',0,w,h-2,h-1.42);
  });
  roof(g,p,'concrete',h-1.42);
  // Raised plant screens sit behind the curved glass parapet.
  block(g,box(-20,-26,10,-10),h-1.42,h,'iron','silver');
  block(g,box(-13,-6,16,12),h-1.42,h-.3,'silver');
}

function atrium(g,[p],h) {
  const base=foot(g,p);
  walls(g,p,face=>{
    const {i,w,rect,bays,recess,point}=face;
    const arc=i>=25;
    if (g.detail===2 && w>=1.8) {
      rect('lioz',0,w,base,base+.08);
      recessedCourse(g,face,{wall:'lioz',lining:'silver',sill:base+.08,head:.7,margin:.3,depth:.25});
    } else rect('lioz',0,w,base,.7);
    // At the curved entrance retain wide glass bays between substantial
    // pale stone piers and a continuous metal transom.
    if (arc && w>=2) {
      const shoulder=Math.max(.31,w*.16);
      rect('lioz',0,shoulder,.7,6.1);
      rect('lioz',w-shoulder,w,.7,6.1);
      recess('slateBlue','silver',shoulder,w-shoulder,.7,3.55,.62,g.detail===2 ? 2 : 1);
      rect('silver',shoulder,w-shoulder,3.55,3.73);
      recess('slateBlue','silver',shoulder,w-shoulder,3.73,6.1,.62,g.detail===2 ? 2 : 1);
      if(g.detail===2) rect('silver',shoulder,w-shoulder,1.31,1.43,.62);
    } else bays('lioz','slateBlue','silver',.7,6.1,4.2,.65,g.detail===2 ? .85 : .16,g.detail===2 ? 2 : 1);
    if (g.detail===2 && w>=1.8) {
      recessedCourse(g,face,{wall:'white',lining:'silver',sill:6.1,head:6.48,margin:.3,depth:.3});
      rect('white',0,w,6.48,6.91);
    } else rect('white',0,w,6.1,6.91);
    bays('white','slateBlue','silver',6.91,10.6,4.2,.74,arc ? .42 : .28,1);
    if(arc && w>=1.8) {
      rect('lioz',0,w,10.6,10.92);
      recessedCourse(g,face,{wall:'lioz',lining:'silver',sill:10.92,head:11.29,margin:.24,depth:.3});
      rect('lioz',0,w,11.29,11.72);
    } else rect('lioz',0,w,10.6,11.72);
    const floors=g.detail ? 8 : 4;
    for(let j=0;j<floors;j++) {
      const b=11.72+(h-15.72)*j/floors,t=11.72+(h-15.72)*(j+1)/floors;
      rect('white',0,w,b,b+.62);
      if(arc && w>=1.8) {
        rect('lioz',0,.24,b+.62,t);
        rect('lioz',w-.24,w,b+.62,t);
        recess('slateBlue','silver',.24,w-.24,b+.62,t,g.detail===2 ? .38 : 0,g.detail===2 ? 2 : 1);
      } else if (g.detail) bays('lioz','slateBlue','silver',b+.62,t,4.6,.65,g.detail===2 ? .3 : 0,g.detail===2 && j<2 ? 2 : 1);
      else rect('lioz',0,w,b+.62,t);
    }
    rect('white',0,w,h-4,h-3);
    if(g.detail===2 && w>=1.5) {
      // Lioz roof parapet with a shorter merlon over each wall face,
      // kept inside the surveyed plan and below the glazed ridge.
      const a=Math.min(.3,w*.12),b=w-a,t=.28,y0=h-3,y1=y0+.42;
      quad(g,'lioz',point(a,y0,0),point(b,y0,0),point(b,y1,0),point(a,y1,0));
      quad(g,'lioz',point(b,y0,t),point(a,y0,t),point(a,y1,t),point(b,y1,t));
      quad(g,'lioz',point(a,y1,0),point(b,y1,0),point(b,y1,t),point(a,y1,t));
      quad(g,'lioz',point(a,y0,0),point(a,y0,t),point(a,y1,t),point(a,y1,0));
      quad(g,'lioz',point(b,y0,t),point(b,y0,0),point(b,y1,0),point(b,y1,t));
      const span=b-a,n=Math.max(1,Math.round(span/7));
      for(let k=0;k<n;k++) {
        const c=a+span*(k+.5)/n,ha=Math.min(.26,span/n*.35),l=c-ha,r=c+ha,y2=y1+.46;
        quad(g,'lioz',point(l,y1,0),point(r,y1,0),point(r,y2,0),point(l,y2,0));
        quad(g,'lioz',point(r,y1,t),point(l,y1,t),point(l,y2,t),point(r,y2,t));
        quad(g,'lioz',point(l,y2,0),point(r,y2,0),point(r,y2,t),point(l,y2,t));
        quad(g,'lioz',point(l,y1,0),point(l,y1,t),point(l,y2,t),point(l,y2,0));
        quad(g,'lioz',point(r,y1,t),point(r,y1,0),point(r,y2,0),point(r,y2,t));
      }
    }
  });
  roof(g,p,'lioz',h-3);
  // Glazed central roof with a longitudinal ridge and silver transverse ribs.
  const n=[1,6,14][g.detail];
  for(let j=0;j<n;j++) {
    const x=-23+42*j/n,u=-23+42*(j+1)/n;
    for(const z of [-19,9]) {
      const panel=(key,a,b)=>{
        const [l,r]=z<0 ? [b,a] : [a,b];
        quad(g,key,[l,h-3,z],[r,h-3,z],[r,h,-5],[l,h,-5]);
      };
      panel('slateBlue',x,u-.24);
      panel('silver',u-.24,u);
    }
  }
  triangle(g,'silver',[-23,h-3,9],[-23,h,-5],[-23,h-3,-19]);
  triangle(g,'silver',[19,h-3,-19],[19,h,-5],[19,h-3,9]);
}

export const THIRD_AUDIT = {
  'infinity': [infinity,'white silver slateBlue turquoise',285,735],
  'sheraton-lisboa-hotel-spa': [sheraton,'glass dark concrete silver',300,780],
  'torre-da-galp': [galp,'iron concrete silver oxidized',255,730],
  'fpm41': [fpm,'gold slateBlue glass iron',275,685],
  'monumental': [monumental,'silver glass concrete iron',265,645],
  'atrium-saldanha': [atrium,'white lioz slateBlue silver',270,660],
};
