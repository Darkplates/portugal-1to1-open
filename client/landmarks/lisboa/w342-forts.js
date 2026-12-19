import { one, quad, triangle, SIDES } from './geometry.js';
import { ringAt, roofed } from './wave4-geometry.js';
import { roof, walls } from './w342-envelopes.js';
import { groundedBase, hillsideWall, wallGrade } from './wall-terrain.js';

// Semicircular stone surround and a deep continuous return. All points use
// the edge's own tangent and inward normal, including the tympanum.
function gate(g,{w,point,rect},stone,trim,top) {
  const centre=w/2, r=Math.min(w*.28,1.58), outer=r+.32;
  const spring=2.16, depth=.38, segments=g.detail ? 16 : 8;
  rect(stone,0,centre-outer,0,top);
  rect(stone,centre+outer,w,0,top);
  rect('dark',centre-r,centre+r,0,spring,depth);
  for (const sign of SIDES) {
    const x=centre+sign*r, u=centre+sign*outer;
    rect(trim,Math.min(x,u),Math.max(x,u),0,spring);
    const jamb=[point(x,0),point(x,0,depth),point(x,spring,depth),point(x,spring)];
    quad(g,trim,...(sign<0 ? jamb : jamb.reverse()));
  }
  quad(g,trim,point(centre-r,0),point(centre+r,0),point(centre+r,0,depth),point(centre-r,0,depth));
  const ray=(j,radius,d=0)=>{
    const angle=Math.PI*j/segments;
    return point(centre+radius*Math.cos(angle),spring+radius*Math.sin(angle),d);
  };
  for (let j=0;j<segments;j++) {
    const a=ray(j,r), b=ray(j+1,r), c=ray(j,outer), d=ray(j+1,outer);
    quad(g,g.detail && (j===segments/2 || j===segments/2-1) ? stone : trim,c,d,b,a);
    quad(g,trim,a,b,ray(j+1,r,depth),ray(j,r,depth));
    triangle(g,'dark',point(centre,spring,depth),ray(j,r,depth),ray(j+1,r,depth));
    quad(g,stone,d,c,[c[0],top,c[2]],[d[0],top,d[2]]);
  }
}

export function bruno(g,parts,h) {
  const fort=one(parts,'fort');
  roof(g,fort,'sandstone',4.1);
  walls(g,fort,face=>{
    const {w,i,outer,rect,bays,point}=face;
    if (outer && i===14) {
      gate(g,face,'sandstone','white',4.1);
      const width=w*.92;
      const a=(w-width)/2, b=w-a;
      const profile=[[a,4.1],[b,4.1],[b,6.65],[w/2,h],[a,6.65]];
      const front=profile.map(([x,y])=>point(x,y));
      const back=profile.map(([x,y])=>point(x,y,.58));
      for (let k=0;k<5;k++) {
        const j=(k+1)%5;
        quad(g,k===2||k===3 ? 'tile':'white',front[k],back[k],back[j],front[j]);
      }
      rect('white',a,b,4.1,4.48);
      rect('sandstone',a,b,4.48,6.28);
      rect('white',a,b,6.28,6.65);
      triangle(g,'white',front[2],front[3],front[4]);
      for (let k=1;k<4;k++) triangle(g,'white',back[0],back[k+1],back[k]);
    } else {
      groundedBase(g,face,'sandstone',fort,0,3.55);
      rect('white',0,w,3.55,4.1);
      if (outer) {
        bays('white','sandstone','white',4.1,5.1,4,.34,.15);
        const t=Math.min(.28,w*.12);
        const a=point(t*2,5.1,t), b=point(w-t*2,5.1,t);
        quad(g,'white',point(0,5.1),point(w,5.1),b,a);
        quad(g,'white',point(w-t*2,4.1,t),point(t*2,4.1,t),a,b);
      }
    }
  });
  // Two low wings sit on the masonry between the open courts and curtain.
  for (const [x,z,width,length] of [[13.4,-12,6.3,15],[-14,-9,6.6,13]]) {
    const wing={points:[ringAt(x,z,width,length)]};
    roofed(g,wing,'white','tile',5.93,.12,1.58,0);
    walls(g,wing,({w,rect,bays})=>{
      rect('white',0,w,4.1,4.52);
      bays('white','dark','sandstone',4.52,5.64,3,.43,.16);
      rect('white',0,w,5.64,5.93);
    });
  }
}

export function filipe(g,parts,h) {
  const [site,fort,house]=parts;
  walls(g,site,face=>hillsideWall(g,face,site,'sandstone','granite',3.6,Math.min(face.w*.12,.92)));
  const top=10.91;
  walls(g,fort,face=>{
      const {w,rect,point,i,recess}=face;
      if (i===21) {
        gate(g,face,'sandstone','granite',top-.88);
        const margin=Math.min(w*.28,1.58)+.32;
        if(g.geographicElevation) {
          groundedBase(g,face,'sandstone',fort,-.16,0,0,w/2-margin);
          groundedBase(g,face,'sandstone',fort,-.16,0,w/2+margin,w);
        }
      }
      else {
        groundedBase(g,face,'granite',fort,0,.62);
        if (g.detail===2 && [5,7,8,13,17,19,23,27,30].includes(i)) {
          // Deep splayed loopholes break the long curtain faces above the
          // granite plinth, with dressed granite reveals and dark embrasures.
          const r=Math.min(.5,w*.12), c=w/2, y0=4.45, y1=5.65;
          rect('sandstone',0,c-r,.62,top-.88);
          rect('sandstone',c+r,w,.62,top-.88);
          rect('sandstone',c-r,c+r,.62,y0);
          rect('sandstone',c-r,c+r,y1,top-.88);
          recess('dark','granite',c-r,c+r,y0,y1,.42);
        } else rect('sandstone',0,w,.62,top-.88);
      }
      rect('granite',0,w,top-.88,top-.58);
      rect('sandstone',0,w,top-.58,top);
      const t=Math.min(w*.12,1.65);
      const a=point(t*3,top,t), b=point(w-t*3,top,t);
      const low=(u,d=0)=>{
        const p=point(u,0,d);
        p[1]=Math.min(top,wallGrade(g,p[0],p[2],0)-(g.geographicElevation ? .16 : 0));
        return p;
      };
      const l=low(t*3,t), r=low(w-t*3,t);
      quad(g,'granite',point(0,top),point(w,top),b,a);
      quad(g,'sandstone',r,l,a,b);
      quad(g,'sandstone',l,low(0),point(0,top),a);
      quad(g,'sandstone',low(w),r,b,point(w,top));
  });
  roofed(g,house,'sandstone','tile',8.85,.15,1.65);
  walls(g,house,({w,rect,bays})=>{
    rect('granite',0,w,0,1.05);
    for (const y of [1.05,4.95]) {
      bays('sandstone','dark','granite',y,y+2.25,3.6,.48,g.detail===2 ? .44 : .24,1);
      if (g.detail===2 && y===4.95) {
        // Dressed granite cornice under the tile eaves and deep-set sashes.
        rect('sandstone',0,w,y+2.25,8.60);
        rect('granite',0,w,8.60,8.85);
      } else rect('sandstone',0,w,y+2.25,y+3.9);
    }
  });
  // The chapel belfry passes through the lodge roof on the broad east return.
  const tower={points:[ringAt(14.5,8,6,6)]};
  walls(g,tower,({w,rect,point})=>{
    rect('sandstone',0,w,0,11.56);
    rect('granite',0,w,11.56,12);
    // Repeat the entrance arch at belfry scale, without changing its depth.
    const at=(u,y,d)=>point(1.2+u*.6,12+y*.55,d);
    const panel=(m,a,b,y,h,d)=>rect(m,1.2+a*.6,1.2+b*.6,12+y*.55,12+h*.55,d);
    rect('sandstone',0,1.2,12,14.4);
    gate(g,{w:6,point:at,rect:panel},'sandstone','granite',2.4/.55);
    rect('sandstone',4.8,w,12,14.4);
    rect('granite',0,w,14.4,14.85);
  });
  roofed(g,tower,'sandstone','tile',14.85,.15,h-15);
  if (g.detail===2) {
    // Two rendered chimneys with granite caps rise from the lodge roof
    // between the ridge and the tile eaves, inside the surveyed house plan.
    const ring=house.points[0];
    let z0=Infinity,z1=-Infinity;
    for (const [,z] of ring) { z0=Math.min(z0,z); z1=Math.max(z1,z); }
    const ridge=(z0+z1)/2, half=(z1-z0)/2;
    const roofY=z=>8.85+.15+1.65*(1-Math.abs(z-ridge)/half);
    for (const [cx,cz] of [[-12,14],[8,10]]) {
      const a=.45, b=.6, y0=roofY(cz)-.4, y1=11.45, y2=11.72;
      quad(g,'sandstone',[cx+a,y0,cz-a],[cx-a,y0,cz-a],[cx-a,y1,cz-a],[cx+a,y1,cz-a]);
      quad(g,'sandstone',[cx-a,y0,cz+a],[cx+a,y0,cz+a],[cx+a,y1,cz+a],[cx-a,y1,cz+a]);
      quad(g,'sandstone',[cx+a,y0,cz+a],[cx+a,y0,cz-a],[cx+a,y1,cz-a],[cx+a,y1,cz+a]);
      quad(g,'sandstone',[cx-a,y0,cz-a],[cx-a,y0,cz+a],[cx-a,y1,cz+a],[cx-a,y1,cz-a]);
      quad(g,'granite',[cx+b,y1,cz-b],[cx-b,y1,cz-b],[cx-b,y2,cz-b],[cx+b,y2,cz-b]);
      quad(g,'granite',[cx-b,y1,cz+b],[cx+b,y1,cz+b],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
      quad(g,'granite',[cx+b,y1,cz+b],[cx+b,y1,cz-b],[cx+b,y2,cz-b],[cx+b,y2,cz+b]);
      quad(g,'granite',[cx-b,y1,cz-b],[cx-b,y1,cz+b],[cx-b,y2,cz+b],[cx-b,y2,cz-b]);
      quad(g,'granite',[cx-b,y2,cz-b],[cx+b,y2,cz-b],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
    }
  }
}
