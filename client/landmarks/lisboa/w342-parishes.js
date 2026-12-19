import { quad, triangle, TAU } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { crest, doors, sash } from './w342-courts.js';
import { arch } from './w342-industrial.js';
import { box, hip, storey } from './w342-complexes.js';
import { recessedCourse } from './w342-relief.js';

// Join neighbouring survey segments across a single central portal.
// Keep the intermediate OSM vertex and interpolate each return inward.
export function frontage(g,p,indices,draw) {
  const edges=[];
  walls(g,p,f=>{ if(indices.includes(f.i)) edges.push(f); });
  edges.sort((a,b)=>indices.indexOf(a.i)-indices.indexOf(b.i));
  const w=edges.reduce((n,f)=>n+f.w,0);
  const point=(u,y,d=0)=>{
    for(const f of edges) {
      if(u<=f.w || f===edges.at(-1)) return f.point(u,y,d);
      u-=f.w;
    }
  };
  const rect=(key,a,b,y,t,d=0)=>{
    let offset=0;
    for(const edge of edges) {
      const l=Math.max(a-offset,0),r=Math.min(b-offset,edge.w);
      if(r>l) edge.rect(key,l,r,y,t,d);
      offset+=edge.w;
    }
  };
  // Split horizontal reveals at bends so a sill never bridges a concave edge.
  const ledge=(key,a,b,y,d,start=0)=>{
    let offset=0;
    for(const edge of edges) {
      const l=Math.max(a-offset,0),r=Math.min(b-offset,edge.w);
      if(r>l) quad(g,key,edge.point(l,y,start),edge.point(r,y,start),edge.point(r,y,d),edge.point(l,y,d));
      offset+=edge.w;
    }
  };
  draw({w,point,rect,ledge});
}

function clockBand(g,{w,point,rect},b,stone) {
  const c=w/2,y=b+.8;
  rect(stone,0,c-.8,b,b+1.6);
  rect(stone,c+.8,w,b,b+1.6);
  const n=g.detail ? 24 : 8;
  const radial=(i,r,d=0)=>{
    const a=TAU*i/n,x=Math.cos(a),v=Math.sin(a);
    const s=r ?? .8/Math.max(Math.abs(x),Math.abs(v));
    return point(c+s*x,y+s*v,d);
  };
  for(let i=0;i<n;i++) {
    quad(g,stone,radial(i),radial(i+1),radial(i+1,.7),radial(i,.7));
    const a=radial(i,.56,.11),z=radial(i+1,.56,.11);
    quad(g,'dark',radial(i,.7),radial(i+1,.7),z,a);
    triangle(g,g.detail && (i===6 || i===2) ? 'dark' : 'white',point(c,y,.11),a,z);
  }
}

function belfry(g,p,b,h,stone,key,clock=false) {
  walls(g,p,f=>{
    const {w,rect}=f;
    const sill=b+(clock ? 1.6 : .54);
    if(clock && f.i===1) clockBand(g,f,b,stone);
    else rect(stone,0,w,b,sill);
    const top=h-3.1;
    doors(g,f,key,stone,1,sill,top,.84);
    rect(stone,0,w,top,top+.63);
  });
  const [[x,z],,[u,v]]=p.points[0];
  roof(g,p,stone,h-2.47);
  hip(g,x,z,u,v,h-2.47,h-.68,'tile');
  g.cylinder(stone,(x+u)/2,h-.68,(z+v)/2,.28,.68,8,.35);
}

function portal(g,f,stone,b,top,pointed=false) {
  const {w,rect}=f,c=w/2,r=pointed ? 1.74 : 1.97;
  rect(stone,0,c-r-.47,b,top);
  rect(stone,c+r+.47,w,b,top);
  arch(g,f,stone,stone,'dark',c,r,b,top-2.85,2.1,top,.47,1.45,pointed);
}

export function cathedral(g,[p],h) {
  const base=g.geographicElevation ? Math.min(...p.vertexGround)-.35 : 0;
  walls(g,p,f=>{
    const {i,w,rect}=f;
    if(i===20 || i===21) return;
    rect('sandstone',0,w,base,.6);
    if(i===0 || i===18) {
      rect('sandstone',0,w,.6,3.54);
      sash(g,f,'white','sandstone',0,w,3.54,6.91,.68);
      rect('sandstone',0,w,6.91,7.44);
      doors(g,f,'white','sandstone',1,7.44,11.63,1);
    } else {
      storey(g,f,'white',.6,6.01,9.2,'sandstone',.68);
      storey(g,f,'white',6.01,11.63,9.2,'sandstone',.68);
    }
    if (g.detail===2 && (i===0 || i===18 || w>14)) recessedCourse(g,f,{wall:'sandstone',lining:'sandstone',sill:11.63,head:12.12,margin:.3,depth:.38});
    else if (g.detail && (i===0 || i===18)) recessedCourse(g,f,{wall:'sandstone',lining:'sandstone',sill:11.63,head:12.12,margin:.3,depth:.38});
    else rect('sandstone',0,w,11.63,12.12);
  });
  frontage(g,p,[20,21],f=>{
    // Serliana with flat-headed side openings below the terrace.
    const {w,rect,point}=f,c=w/2;
    rect('sandstone',0,w,base,.25);
    for(const [a,b] of [[0,c-2.15],[c+2.15,w]]) {
      rect('sandstone',a,a+.34,.25,6.66);
      rect('sandstone',b-.34,b,.25,6.66);
      const l=a+.34,r=b-.34;
      const frame=d=>[point(l,.25,d),point(r,.25,d),point(r,4.35,d),point(l,4.35,d)];
      const front=frame(0),back=frame(g.detail ? 1.9 : 0);
      if(g.detail) for(let j=0;j<4;j++) quad(g,'sandstone',front[j],front[(j+1)%4],back[(j+1)%4],back[j]);
      quad(g,'dark',...back);
      rect('sandstone',l,r,4.35,6.66);
    }
    arch(g,f,'sandstone','sandstone','dark',c,1.77,.25,4.23,1.83,6.66,.38,1.75);
    rect('sandstone',0,w,6.66,7.32);
    doors(g,f,'white','sandstone',1,7.32,11.73,1.2);
    if (g.detail) recessedCourse(g,f,{wall:'sandstone',lining:'sandstone',sill:11.73,head:12.12,margin:.3,depth:.38});
    else rect('sandstone',0,w,11.73,12.12);
    crest(g,f,w-.18,12.12,15.92,'white','sandstone',false);
  });
  roof(g,p,'tile',12.12);
  hip(g,-6.34,-26.44,14.4,-12,12.12,15.43);
  hip(g,-12.92,-11.88,11.55,17.04,12.12,16.04);
  for(const x of [-12.96,3.51]) belfry(g,box(x,17.2,x+8.04,26.15),12.12,h,'sandstone','white');
  if (g.detail===2) {
    // Sandstone chimneys with white caps behind the Serliana front (edge 20).
    const ring=p.points[0], [x,z]=ring[20], [u,v]=ring[21];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for(const t of [.35,.65]) {
      const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.45, b=.56, y0=12.4, y1=14.6, y2=14.9;
      quad(g,'sandstone',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'sandstone',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'sandstone',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'sandstone',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'white',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'white',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'white',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'white',[mx-a,y1,mz+a],[mx-a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'white',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
  }
}

export function madalena(g,[p],h) {
  const base=g.geographicElevation ? Math.min(...p.vertexGround)-.4 : 0;
  walls(g,p,f=>{
    if(f.i>=8) return;
    f.rect('lioz',0,f.w,base,.82);
    storey(g,f,'white',.82,6.4,8,'lioz',.5);
    storey(g,f,'white',6.4,12.1,7.6,'lioz',.5);
  });
  frontage(g,p,[8,9],f=>{
    const {w,rect}=f,c=w/2;
    rect('lioz',0,w,base,.33);
    // Keep the carved portal distinct from the white flanking panels.
    for(const [a,b] of [[0,c-2.21],[c+2.21,w]]) {
      rect('lioz',a,a+.52,.33,6.37);
      rect('lioz',b-.52,b,.33,6.37);
      const m=(a+b)/2;
      rect('white',a+.52,m-1.11,.33,6.37);
      arch(g,f,'white','lioz','dark',m,.89,.33,3.23,1.05,6.37,.22,.82);
      rect('white',m+1.11,b-.52,.33,6.37);
    }
    arch(g,f,'lioz','lioz','dark',c,1.74,.33,3.52,2.1,6.37,.47,1.55,true);
    rect('lioz',0,w,6.37,7.03);
    doors(g,f,'white','lioz',3,7.03,11.52,.68);
    if(g.detail===2) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:11.52,head:12.1,margin:.35,depth:.28});
    else rect('lioz',0,w,11.52,12.1);
    crest(g,f,w-.25,12.1,15.68,'white','lioz',false);
  });
  roof(g,p,'tile',12.1);
  hip(g,-9.06,-10.88,3.03,9.84,12.1,15.67);
  hip(g,3.25,-10.8,9.08,1.56,12.1,14.33);
  belfry(g,box(3.21,1.83,8.94,8.8),12.1,h,'lioz','white',true);
  if(g.detail===2) {
    // White chimneys with lioz caps behind the principal front (edge 8).
    const ring=p.points[0], [x,z]=ring[8], [u,v]=ring[9];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for(const t of [.35,.65]) {
      const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.45, b=.56, y0=12.4, y1=14.3, y2=14.58;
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
  }
}

export function antonio(g,[p],h) {
  walls(g,p,f=>{
    const {w,i,rect}=f;
    if(i<3) {
      rect('lioz',0,w,0,.26);
      if(i===1) portal(g,f,'marble',.26,6.18);
      else doors(g,f,'lioz','marble',1,.26,6.18,.85);
      rect('marble',0,w,6.18,6.76);
      rect('marble',0,.47,6.76,11.49);
      rect('marble',w-.47,w,6.76,11.49);
      sash(g,f,'lioz','marble',.47,w-.47,6.76,11.49,.85);
    } else {
      storey(g,f,'lioz',0,5.76,9,'marble',.5);
      storey(g,f,'lioz',5.76,11.49,8.2,'marble',.5);
    }
    if (g.detail===2 && i<3) recessedCourse(g,f,{wall:'marble',lining:'lioz',sill:11.49,head:12,margin:.35,depth:.24});
    else rect('marble',0,w,11.49,12);
  });
  roof(g,p,'tile',12);
  frontage(g,p,[0,1,2],f=>crest(g,f,f.w-.41,12,16.3,'lioz','marble',true));
  hip(g,-7.62,1.73,6.95,17.44,12,15.47);
  hip(g,-3.69,-19.58,6.59,-11.01,12,14.44);
  // Crossing drum, dome and cross on the transept deck.
  const x=1.36,z=-5.04,n=[10,18,28][g.detail];
  g.cylinder('marble',x,12,z,5.14,1.48,n);
  const ring=(i,y,r)=>[x+r*Math.cos(i*TAU/n),y,z-r*Math.sin(i*TAU/n)];
  const profile=[[13.48,5.14],[14.78,4.47],[15.87,2.88],[16.29,.87]];
  for(let i=0;i<n;i++) for(let j=1;j<profile.length;j++) {
    const a=profile[j-1],b=profile[j];
    quad(g,'tile',ring(i,...a),ring(i+1,...a),ring(i+1,...b),ring(i,...b));
  }
  g.cylinder('marble',x,16.29,z,.87,.61,n);
  g.box('marble',x,16.9,z,.19,h-16.9,.19);
  g.box('marble',x,17.52,z,.95,.16,.18);
  if (g.detail===2) {
    // Marble chimneys with lioz caps behind the principal front (edge 1).
    const ring=p.points[0], [ex,ez]=ring[1], [eu,ev]=ring[2];
    const len=Math.hypot(eu-ex,ev-ez), c=(eu-ex)/len, s=(ev-ez)/len;
    for (const t of [.35,.65]) {
      const mx=ex+c*len*t+s*2.5, mz=ez+s*len*t-c*2.5, a=.45, b=.56, y0=12.4, y1=14.2, y2=14.48;
      quad(g,'marble',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'marble',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'marble',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'marble',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx-a,y1,mz-a],[mx-b,y2,mz+b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx-b,y2,mz+b],[mx+b,y2,mz+b],[mx+b,y2,mz-b]);
    }
  }
}
