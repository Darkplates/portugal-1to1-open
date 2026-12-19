import { quad, triangle, TAU } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { doors, sash } from './w342-courts.js';
import { box, foot, hip, noble, storey } from './w342-complexes.js';

// Upper volumes bear on the enclosed decks of the original surveyed
// buildings. No bay or balcony extends beyond the street line.
function solid(g,p,b,t,key,cap=key) {
  walls(g,p,({w,rect})=>rect(key,0,w,b,t));
  roof(g,p,cap,t);
}

function seixas(g,[p],h) {
  const base=foot(g,p);
  walls(g,p,f=>{
    const {w,i,rect}=f;
    rect('lioz',0,w,base,1.3);
    const count=Math.max(1,Math.round(w/4.55));
    if (i===7 || i===2 || i===4) {
      doors(g,f,'white','lioz',count,1.3,5.63,.69);
      rect('lioz',0,w,5.63,6.21);
      noble(g,f,'white',6.21,10.05,count,true);
    } else {
      storey(g,f,'white',1.3,5.9,4.36);
      storey(g,f,'white',5.9,10.05,4.36);
    }
    rect('lioz',0,w,10.05,10.64);
  });
  roof(g,p,'lioz',10.64);
  // The main tiled ranges leave a terrace at the seaward end.
  hip(g,-5.95,-12.49,9.65,1.35,10.64,14.22);
  hip(g,-5.93,1.45,1.18,13.16,10.64,13.45);
  const tower=box(1.48,1.62,9.57,8.52);
  walls(g,tower,f=>{
    storey(g,f,'white',10.64,13.48,3.8);
    doors(g,f,'white','lioz',3,13.48,16.57,.82);
    f.rect('lioz',0,f.w,16.57,17.13);
  });
  roof(g,tower,'lioz',17.13);
  hip(g,1.48,1.62,9.57,8.52,17.13,h-.78);
  g.cylinder('lioz',5.525,h-.78,5.07,.2,.78,8,.35);
  // Return the parapet along the two exposed edges of the sea terrace.
  for(const [x,z,u,v] of [[1.41,13.18,4.96,13.18],[4.96,13.18,4.96,8.73]]) {
    const n=g.detail===2 ? 8 : 4;
    for(let i=0;i<=n;i++) {
      if(i===0 && x===u) continue; // shared corner pier
      const w=i===0 || i===n ? .32 : .15;
      g.box('white',x+(u-x)*i/n,10.64,z+(v-z)*i/n,w,.94,w);
    }
    g.beam('lioz',[x,11.61,z],[u,11.61,v],.19,.25);
  }
  // Raised entrance lodge in the narrow southern projection.
  const porch=box(-5.96,13.53,-.17,17.08);
  walls(g,porch,f=>doors(g,f,'white','lioz',f.w>4 ? 2 : 1,10.64,13.45,.42));
  roof(g,porch,'lioz',13.45);
  hip(g,-5.96,13.53,-.17,17.08,13.45,14.92);
}

function sassetti(g,[p],h) {
  const base=foot(g,p);
  walls(g,p,f=>{
    const {w,rect,i}=f;
    const b=g.geographicElevation ? Math.max(-2.2,Math.max(p.vertexGround[i],
      p.vertexGround[(i+1)%p.vertexGround.length])+.23) : .42;
    rect('sandstone',0,w,base,b);
    if(w>3.1) {
      doors(g,f,'sandstone','brick',w>5 ? 2 : 1,b,6.21,.38);
      rect('brick',0,w,6.21,6.59);
      sash(g,f,'sandstone','brick',0,w,6.59,9.05);
    } else rect('sandstone',0,w,b,9.05);
    rect('brick',0,w,9.05,9.48);
  });
  roof(g,p,'tile',9.48);
  hip(g,-7.95,-4.95,-3.96,1.16,9.48,11.64);
  hip(g,3.72,-2.16,5.85,5.23,9.48,11.02);
  // The round Lombard tower has a stone shaft and a continuous
  // terracotta arcade. A matching polygon closes the conical roof.
  const n=12, x=-.25,z=-.73,r=3.56;
  const ring=Array.from({length:n},(_,j)=>[x+r*Math.cos(TAU*j/n),z-r*Math.sin(TAU*j/n)]);
  walls(g,{points:[ring]},f=>{
    const {i,w,rect,recess}=f;
    rect('sandstone',0,w,9.48,10.16);
    if(i%3===0) {
      rect('brick',0,w*.32,10.16,12.76);
      recess('dark','brick',w*.32,w*.68,10.16,12.76,.36);
      rect('brick',w*.68,w,10.16,12.76);
    } else rect('brick',0,w,10.16,12.76);
    // Flared stone string course under the upper arcade.
    const ledge=(u,y)=>[x+(f.point(u,y)[0]-x)*1.055,y,z+(f.point(u,y)[2]-z)*1.055];
    for(const [a,b] of [[12.76,12.98],[12.98,13.14]]) {
      const at=(u,y)=>y===12.98 ? ledge(u,y) : f.point(u,y);
      quad(g,'sandstone',at(0,a),at(w,a),at(w,b),at(0,b));
    }
    doors(g,f,'brick','sandstone',1,13.14,15.95,.31);
    rect('brick',0,w,15.95,16.34);
    const [a,b]=ring[i],[u,v]=ring[(i+1)%n];
    triangle(g,'tile',[a,16.34,b],[u,16.34,v],[x,h,z]);
  });
}

// A continuous taper across the seven levels. Build the two sloping
// jambs and the splayed sill/head as returns to the recessed glazing.
function cleft(g,f,reverse) {
  const {w,point,rect}=f;
  const d=[0,.48,1.08][g.detail], n=g.detail ? 7 : 1;
  const left=t=>w*(.47-.39*(reverse ? 1-t : t));
  const y=t=>2.16+t*20.78;
  const at=(t,u,depth)=>point(left(t)+(w-2*left(t))*u,y(t),depth);
  for(let j=0;j<n;j++) {
    const a=j/n,b=(j+1)/n;
    quad(g,'white',point(0,y(a)),at(a,0,0),at(b,0,0),point(0,y(b)));
    quad(g,'white',at(a,1,0),point(w,y(a)),point(w,y(b)),at(b,1,0));
    if(d) {
      quad(g,'concrete',at(a,0,0),at(a,0,d),at(b,0,d),at(b,0,0));
      quad(g,'concrete',at(a,1,d),at(a,1,0),at(b,1,0),at(b,1,d));
    }
    const r=g.detail ? b-.012 : b;
    const count=g.detail===2 ? Math.max(1,Math.round((w-2*left((a+b)/2))/2.7)) : 1;
    for(let i=0;i<count;i++) {
      const l=i/count,u=(i+1)/count,v=u-(i<count-1 ? .009 : 0);
      quad(g,'slateBlue',at(a,l,d),at(a,v,d),at(r,v,d),at(r,l,d));
      if(v<u) quad(g,'silver',at(a,v,d),at(a,u,d),at(r,u,d),at(r,v,d));
    }
    if(r<b) {
      // Recessed floor edges connect both sloping reveals. Stop short
      // of the street plane and close the glazing at the final head.
      const front=j===n-1 ? d : d*.28;
      if(front<d) {
        quad(g,'concrete',at(r,0,d),at(r,1,d),at(r,1,front),at(r,0,front));
        quad(g,'white',at(b,0,front),at(b,1,front),at(b,1,d),at(b,0,d));
      }
      quad(g,'silver',at(r,0,front),at(r,1,front),at(b,1,front),at(b,0,front));
    }
  }
  if(d) {
    quad(g,'concrete',at(0,0,0),at(0,1,0),at(0,1,d),at(0,0,d));
    quad(g,'concrete',at(1,0,d),at(1,1,d),at(1,1,0),at(1,0,0));
  }
  rect('white',0,w,y(1),24);
}

function library(g,[p],h) {
  const base=foot(g,p);
  walls(g,p,f=>{
    const {w,i,rect,bays}=f;
    rect('concrete',0,w,base,2.16);
    if(i===5 || i===7) cleft(g,f,i===7);
    else if(i>=1 && i<=3) {
      rect('white',0,w,2.16,9.1);
      bays('silver','slateBlue','silver',9.1,12.42,3,.88,.36,2);
      rect('concrete',0,w,12.42,13.2);
      return;
    } else {
      for(let j=0;j<7;j++) {
        const a=2.16+j*3;
        rect('white',0,w,a,a+1.23);
        if(w<4 || (j%3===0 && i!==4)) rect('white',0,w,a+1.23,a+3);
        else bays('white','slateBlue','silver',a+1.23,a+3,5,.79,g.detail===2 ? .29 : 0,1);
      }
      rect('white',0,w,23.16,24);
    }
    rect('white',0,w,24,h);
  });
  // Close the stepped connector independently at the bridge landing.
  const [a,b,c,d,e,...rest]=p.points[0];
  roof(g,{points:[[a,b,e,...rest]]},'white',h);
  roof(g,{points:[[b,c,d,e]]},'concrete',13.2);
  const at=([x,z],y)=>[x,y,z];
  quad(g,'white',at(b,13.2),at(e,13.2),at(e,h),at(b,h));
}

function station(g,[p,canopy],h) {
  const base=foot(g,p);
  walls(g,p,f=>{
    const {w,rect}=f;
    if(w<1) return rect('white',0,w,base,8.7);
    const n=Math.max(1,Math.round(w/3.5));
    rect('dark',0,w,base,.25);
    doors(g,f,'white','blue',n,.25,4.32,.37);
    rect('white',0,w,4.32,4.84);
    rect('blue',0,w,4.84,5.25);
    for(let j=0;j<n;j++) sash(g,f,'white','blue',w*j/n,w*(j+1)/n,5.25,8.04,.28);
    rect('white',0,w,8.04,8.48);
    rect('blue',0,w,8.48,8.7);
  });
  roof(g,p,'tile',8.7);
  hip(g,-18.96,-4.52,-8.81,4.52,8.7,11.31);
  hip(g,4.44,-4.53,18.86,4.53,8.7,11.31);
  const centre=box(-8.57,-5.14,4.16,4.55);
  walls(g,centre,f=>{
    f.rect('white',0,f.w,8.7,9.34);
    f.bays('white','dark','blue',9.34,10.05,3.8,.33,.2,1);
    f.rect('white',0,f.w,10.05,10.38);
  });
  roof(g,centre,'tile',10.38);
  hip(g,-8.57,-5.14,4.16,4.55,10.38,h);
  // The mapped entrance roof abuts both central frontage segments.
  solid(g,canopy,3.28,3.5,'blue','dark');
  const underside=canopy.points[0].map(([x,z])=>[x,3.28,z]);
  quad(g,'white',...underside.reverse());
  for(const x of [-8.32,-4.24,-.16,3.92]) {
    g.cylinder('dark',x,base,-8,.1,3.28-base,g.detail ? 8 : 5);
    if(g.detail) g.cylinder('blue',x,3.02,-8,.12,.26,8,2);
    if(g.detail) {
      g.beam('dark',[x,2.39,-8],[x,3.27,-6.84],.11);
      for(const s of [-1,1]) if(x+s*1.11>-8.6 && x+s*1.11<4.2)
        g.beam('blue',[x,2.58,-8],[x+s*1.11,3.27,-8],.12);
    }
  }
}

function capitolio(g,[p],h) {
  const base=foot(g,p);
  walls(g,p,({i,w,rect,bays,recess})=>{
    const entrance=i===3;
    rect('concrete',0,w,base,.36);
    if(entrance) {
      // Deep continuous doors below the original glass curtain.
      rect('white',0,.66,.36,9.96);
      rect('white',w-.66,w,.36,9.96);
      recess('slateBlue','silver',.66,w-.66,.36,3.8,1.08,5);
      rect('white',.66,w-.66,3.8,4.52);
      recess('slateBlue','silver',.66,w-.66,4.52,9.96,.21,9);
    } else if(i===0 || i===6) {
      rect('white',0,w,.36,1.36);
      bays('white','slateBlue','silver',1.36,6.86,5.1,.85,g.detail===2 ? .54 : 0,3);
      rect('white',0,w,6.86,7.53);
      bays('white','slateBlue','silver',7.53,9.96,5.1,.85,.25,3);
    } else {
      rect('white',0,w,.36,4.35);
      bays('white','slateBlue','silver',4.35,8.48,4.2,.37,.31,1);
      rect('white',0,w,8.48,9.96);
    }
    rect('concrete',0,w,9.96,10.43);
    rect('white',0,w,10.43,11);
  });
  roof(g,p,'concrete',11);
  // Rooftop cinema terrace, rear projection booth and vertical fin.
  for(const [z,left,right] of [[9.52,-5.43,22.86],[-13.58,-17.94,22.96]]) {
    g.box('white',(left+right)/2,11,z,right-left,.83,.33);
    g.box('silver',(left+right)/2,11.83,z,right-left,.14,.42);
  }
  solid(g,box(-17.8,-9,-10,5.4),11,14.42,'white','silver');
  solid(g,box(-17.77,8.12,-6.12,13.47),11,12.8,'white');
  walls(g,box(20.62,-7.7,25.61,3.52),f=>{
    f.rect('white',0,f.w,11,11.86);
    f.bays('white','slateBlue','silver',11.86,14.83,2.1,.68,.26,2);
    f.rect('white',0,f.w,14.83,15.46);
  });
  roof(g,box(20.62,-7.7,25.61,3.52),'white',15.46);
  solid(g,box(22,-3.15,25.36,-1.03),15.46,h,'white');
}

// Keep the arena entirely open. Pair every vertex of the 34-sided
// inner ring with its radial seat positions and join to the outer deck.
function palha(g,[p],h) {
  const base=foot(g,p),[outer,inner]=p.points;
  const edge=(x,z,t)=>[x+(x-1.66)*.46*t,z+(z-17.52)*.46*t];
  const lip=inner.map(([x,z])=>edge(x,z,1));
  walls(g,p,f=>{
    const {i,w,rect,bays}=f;
    if(!f.outer) {
      rect('brick',0,w,base,1.65);
      rect('white',0,w,1.65,2.05);
      return;
    }
    rect('brick',0,w,base,1.08);
    if(i===19 || i===46 || i===37) {
      const n=i===46 ? 3 : 2;
      // Three principal fronts have deeper, brick-lined gate openings.
      // White piers separate the red surrounds below the continuous belt.
      const pitch=w/n;
      for(let j=0;j<n;j++) {
        const c=(j+.5)*pitch,r=pitch*.32;
        rect('white',c-pitch/2,c-r-.23,1.08,5.21);
        rect('brick',c-r-.23,c-r,1.08,4.82);
        f.recess('dark','brick',c-r,c+r,1.08,4.82,.64);
        rect('brick',c+r,c+r+.23,1.08,4.82);
        rect('brick',c-r-.23,c+r+.23,4.82,5.21);
        rect('white',c+r+.23,c+pitch/2,1.08,5.21);
      }
      rect('brick',0,w,5.21,5.72);
      bays('ochre','dark','white',5.72,8.52,w/n,.48,.3);
    } else {
      if(w>2.6 && g.detail) doors(g,f,'ochre','white',1,1.08,5.22,.39);
      else rect('ochre',0,w,1.08,5.22);
      rect('brick',0,w,5.22,5.58);
      bays('ochre','dark','white',5.58,8.52,3.55,.44,.28,1);
    }
    rect('white',0,w,8.52,9.06);
    rect('brick',0,w,9.06,9.55);
  });
  roof(g,{points:[outer,lip]},'ochre',9.55);
  const n=[3,7,14][g.detail];
  for(let i=0;i<inner.length;i++) {
    const at=(k,t,y)=>{
      const [x,z]=edge(...inner[k%inner.length],t);
      return [x,y,z];
    };
    for(let j=0;j<n;j++) {
      const a=j/n,b=(j+1)/n,y=2.05+a*7.5,t=2.05+b*7.5;
      quad(g,i%4 ? 'brick' : 'white',at(i,a,y),at(i+1,a,y),at(i+1,a,t),at(i,a,t));
      quad(g,'white',at(i,a,t),at(i+1,a,t),at(i+1,b,t),at(i,b,t));
    }
  }
  // Opposed boxes bear on the annular deck beyond the top seat.
  for(const [x,z,u,v,top] of [[-5.3,42.84,4.54,44.82,h],[-1.85,-14.53,7,-10.25,13.9]]) {
    const lodge=box(x,z,u,v);
    walls(g,lodge,f=>{
      if(f.w>5) doors(g,f,'ochre','white',3,9.55,top-1.45,.31);
      else f.rect('ochre',0,f.w,9.55,top-1.45);
      f.rect('white',0,f.w,top-1.45,top-1.05);
    });
    roof(g,lodge,'brick',top-1.05);
    hip(g,x,z,u,v,top-1.05,top,'brick');
  }
}

export const CIVIC_GAPS = {
  'palacio-seixas': [seixas,'white lioz dark tile',225,565],
  'vila-sassetti': [sassetti,'sandstone brick tile dark',210,505],
  'fabrica-das-palavras': [library,'white concrete slateBlue silver',255,600],
  'estacao-ferroviaria-de-sintra': [station,'white blue dark tile',225,535],
  'cineteatro-capitolio': [capitolio,'white concrete slateBlue silver',240,565],
  'praca-de-toiros-palha-blanco': [palha,'ochre brick white dark',295,680],
};
