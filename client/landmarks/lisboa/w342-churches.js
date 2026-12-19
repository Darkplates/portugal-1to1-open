import { quad, triangle, TAU } from './geometry.js';
import { roofed } from './wave4-geometry.js';
import { arch } from './w342-industrial.js';
import { roof, walls } from './w342-envelopes.js';
import { sash } from './w342-courts.js';
import { recessedCourse } from './w342-relief.js';

// The stone surround joins the perimeter of the recessed panel. The glass
// or carving fills its centre. No decals in front of the mapped elevation.
function roundel(g,point,x,y,r,fill,rim=.2,seg) {
  const count=seg ?? (g.detail ? 24 : 10);
  const at=(i,t,d)=>point(x+r*t*Math.cos(TAU*i/count),y+r*t*Math.sin(TAU*i/count),d);
  for (let i=0;i<count;i++) {
    const a=at(i,1,rim), b=at(i+1,1,rim), c=at(i+1,.76,.045), d=at(i,.76,.045);
    quad(g,'lioz',a,b,c,d);
    triangle(g,fill,d,c,point(x,y,fill==='dark' ? .16 : .02));
  }
}

function escutcheon(g,point,x,y,scale) {
  const outline=[[-.48,.61],[-.5,.16],[-.36,-.28],[0,-.63],[.36,-.28],[.5,.16],[.48,.61]];
  const at=([u,v],size,depth)=>point(x+u*scale*size,y+v*scale*size,depth);
  for(let i=0;i<outline.length;i++) {
    const a=outline[i],b=outline[(i+1)%outline.length];
    quad(g,'lioz',at(a,1,.20),at(b,1,.20),at(b,.77,.045),at(a,.77,.045));
    triangle(g,'lioz',at(a,.77,.045),at(b,.77,.045),point(x,y,.035));
  }
}

function pediment(g,face,wall,base,peak,shields=false) {
  const {w,rect,recess}=face, x=w/2;
  // Taper the ends to stay within the splayed street corners.
  const point=(u,y,d=0)=>face.point(u===0 ? d*1.25 : u===w ? w-d*1.25 : u,y,d);
  const lower=base+.55, mid=base+(peak-base)*.68;
  const a=x-1.42,b=x+1.42;
  // Front screen with an inset oculus between the two raking cornices.
  rect('lioz',0,w,base,lower);
  rect(wall,0,a,lower,lower+.18);
  rect(wall,b,w,lower,lower+.18);
  rect(wall,a,b,lower,lower+.18);
  const sill=lower+.18;
  if(shields) {
    const panelDepth=.2;
    rect(wall,a,b,sill,mid,panelDepth);
    const rim=[point(a,sill),point(b,sill),point(b,mid),point(a,mid)];
    for(let i=0;i<rim.length;i++) {
      const j=(i+1)%rim.length, [u,y]=[[a,sill],[b,sill],[b,mid],[a,mid]][i];
      const [v,z]=[[a,sill],[b,sill],[b,mid],[a,mid]][j];
      quad(g,'lioz',rim[i],rim[j],point(v,z,panelDepth),point(u,y,panelDepth));
    }
    const scale=Math.min(1.12,(mid-sill)*.67);
    for(const offset of [-.67,.67]) escutcheon(g,point,x+offset,(sill+mid)/2,scale);
  } else {
    recess(wall,'lioz',a,b,sill,mid,.38);
    if (g.detail) roundel(g,point,x,(sill+mid)/2,Math.min(1.11,(mid-sill)*.46),'dark',.32,20);
  }

  const high=peak-.55;
  for (const sign of [-1,1]) {
    const u=x+sign*x, v=x+sign*1.42;
    const edge=high-(high-sill)*1.42/x;
    if (sign<0) {
      rect(wall,a,b,mid,edge);
      triangle(g,wall,point(a,edge),point(b,edge),point(x,high));
    }
    const side=[point(u,sill),point(v,sill),point(v,edge)];
    triangle(g,wall,...(sign<0 ? side : side.reverse()));
    const strip=[point(u,sill),point(x,high),point(x,peak),point(u,sill+.55)];
    quad(g,'lioz',...(sign<0 ? strip : strip.reverse()));
    const coping=[point(u,sill+.55),point(x,peak),point(x,peak,.78),point(u,sill+.55,.78)];
    quad(g,'lioz',...(sign<0 ? coping : coping.reverse()));
    const end=[point(u,base),point(u,base,.78),point(u,sill+.55,.78),point(u,sill+.55)];
    quad(g,wall,...(sign<0 ? end : end.reverse()));
  }
  quad(g,wall,point(w,base,.78),point(0,base,.78),point(0,sill+.55,.78),point(w,sill+.55,.78));
  triangle(g,wall,point(w,sill+.55,.78),point(0,sill+.55,.78),point(x,peak,.78));
}

function church(g,part,h,north) {
  const wall='white';
  const base=g.geographicElevation && part.vertexGround ? Math.min(...part.vertexGround)-.3 : 0;
  const eave=north ? 13.41 : 17;
  const front=north ? 7 : 17;
  const pitched=part.points[0].slice();
  walls(g,part,face=>{
    const {w,i,rect,bays,recess,point}=face;
      rect('lioz',0,w,base,.33);
    if (i!==front) {
      rect(wall,0,w,.33,1.42);
      rect('lioz',0,w,1.42,1.71);
      if (!north && g.detail===2 && w>6) {
        rect(wall,0,w,1.71,4.7);
        bays(wall,'dark','lioz',4.7,7.5,17,.3,.5);
        rect(wall,0,w,7.5,9.9);
        recessedCourse(g,face,{wall,lining:'lioz',sill:9.9,head:10.24,margin:.4,depth:.24});
        rect(wall,0,w,10.24,eave-6.64);
      } else rect(wall,0,w,1.71,eave-6.64);
      bays(wall,'dark','lioz',eave-6.64,eave-3.1,north ? 5.35 : 7,.37,
        north ? .64 : (g.detail===2 ? .72 : .55),1);
      if((!north && g.detail===2 && w>6) || (north && g.detail===2 && w>20)) {
        rect(wall,0,w,eave-3.1,eave-2.2);
        recessedCourse(g,face,{wall,lining:'lioz',sill:eave-2.2,head:eave-1.85,margin:.4,depth:north ? .26 : .18});
        rect(wall,0,w,eave-1.85,eave-.78);
      } else rect(wall,0,w,eave-3.1,eave-.78);
      rect('lioz',0,w,eave-.78,eave);
      return;
    }
    // Stop the roof behind the front screen, preserving the two corners.
    const inset=[.85,w-.85].map(u=>{
      const [x,,z]=point(u,0,.62);
      return [x,z];
    });
    pitched.splice(i+1,0,...inset);
    const step=w/3;
    for (let j=0;j<3;j++) {
      const centre=j===1, x=step*(j+.5), a=j*step, b=a+step;
      const r=centre ? w*.085 : w*.057;
      const left=a+.59,right=b-.59;
      for (const [l,u] of [[a,left],[right,b]]) {
        rect('lioz',l,u,.33,1.4);
        rect(wall,l,u,1.4,1.57);
        rect('lioz',l,u,1.57,eave-2);
        rect(wall,l,u,eave-2,eave-1.83);
        rect('lioz',l,u,eave-1.83,eave-1.17);
      }
      const top=centre ? eave*.42 : eave*.35;
      rect(wall,left,x-r-.34,.33,top);
      arch(g,face,wall,'lioz','dark',x,r,.33,top-1.64,1.08,top,.34,
        north ? 1.18 : (g.detail===2 ? 1.12 : .9));
      rect(wall,x+r+.34,right,.33,top);
      rect('lioz',left,right,top,top+.33);
      const sill=eave*.55;
      if (g.detail && north) {
        recess(wall,'lioz',left,right,top+.33,sill,.52);
        for (const sign of [-1,1]) roundel(g,point,x+sign*1.18,(top+.33+sill)/2,.48,'lioz',.45,20);
      } else rect(wall,left,right,top+.33,sill);
      if (centre && !north) {
        arch(g,face,wall,'lioz','dark',x,1.49,sill,eave-4.1,1.32,eave-2.17,.31,.58);
        rect(wall,left,x-1.8,sill,eave-2.17);
        rect(wall,x+1.8,right,sill,eave-2.17);
      } else sash(g,face,wall,'lioz',left,right,sill,eave-2.17,
        north ? .64 : (g.detail===2 ? .62 : .48));
      rect(wall,left,right,eave-2.17,eave-1.17);
    }
    if (g.detail) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:eave-1.17,head:eave-.82,margin:.35,depth:north ? .3 : .18});
    else rect('lioz',0,w,eave-1.17,eave-.82);
    rect(wall,0,w,eave-.82,eave-.57);
    rect('lioz',0,w,eave-.57,eave);
    const peak=north ? h : h-1.74;
    pediment(g,face,wall,eave,peak,!north);
    if (!north) {
      const [x,,z]=point(w/2,peak,.4);
      g.box('lioz',x,peak-.32,z,.29,h-peak+.32,.29);
      g.box('lioz',x,h-.82,z,.27,.25,1.43);
    }
  });
  roof(g,part,wall,eave);
  roofed(g,{points:[pitched]},wall,'tile',eave,.06,north ? 2.22 : 5.04,1);
  if(!north && g.detail===2) {
    // Lioz chimneys with white caps break the nave roof behind the
    // pediment, along the axis from the west front to the centroid.
    const ring=part.points[0], [fx,fz]=ring[front], [gx,gz]=ring[(front+1)%ring.length];
    const [mx,mz]=[(fx+gx)/2,(fz+gz)/2];
    let cx=0,cz=0; for(const [x,z] of ring){cx+=x;cz+=z}
    cx/=ring.length; cz/=ring.length;
    const len=Math.hypot(cx-mx,cz-mz)||1, ax=(cx-mx)/len, az=(cz-mz)/len;
    for(const t of [-13,13]) {
      const nx=cx+ax*t, nz=cz+az*t, a=.48, b=.6, y0=eave-1, y1=23.2, y2=23.5;
      quad(g,'lioz',[nx+a,y0,nz-a],[nx-a,y0,nz-a],[nx-a,y1,nz-a],[nx+a,y1,nz-a]);
      quad(g,'lioz',[nx-a,y0,nz+a],[nx+a,y0,nz+a],[nx+a,y1,nz+a],[nx-a,y1,nz+a]);
      quad(g,'lioz',[nx+a,y0,nz+a],[nx+a,y0,nz-a],[nx+a,y1,nz-a],[nx+a,y1,nz+a]);
      quad(g,'lioz',[nx-a,y0,nz-a],[nx-a,y0,nz+a],[nx-a,y1,nz+a],[nx-a,y1,nz-a]);
      quad(g,'white',[nx+a,y1,nz-a],[nx-a,y1,nz-a],[nx-b,y2,nz-b],[nx+b,y2,nz-b]);
      quad(g,'white',[nx-a,y1,nz+a],[nx+a,y1,nz+a],[nx+b,y2,nz+b],[nx-b,y2,nz+b]);
      quad(g,'white',[nx+a,y1,nz+a],[nx+a,y1,nz-a],[nx+b,y2,nz-b],[nx+b,y2,nz+b]);
      quad(g,'white',[nx-a,y1,nz+a],[nx-a,y1,nz-a],[nx-b,y2,nz+b],[nx+b,y2,nz+b]);
      quad(g,'white',[nx-b,y2,nz-b],[nx+b,y2,nz-b],[nx+b,y2,nz+b],[nx-b,y2,nz+b]);
    }
  }
  if(north && g.detail===2) {
    // Lioz chimneys with white caps break the lower nave roof behind the
    // pediment, below the 18 m peak, along the front-to-centroid axis.
    const ring=part.points[0], [fx,fz]=ring[front], [gx,gz]=ring[(front+1)%ring.length];
    const [mx,mz]=[(fx+gx)/2,(fz+gz)/2];
    let cx=0,cz=0; for(const [x,z] of ring){cx+=x;cz+=z}
    cx/=ring.length; cz/=ring.length;
    const len=Math.hypot(cx-mx,cz-mz)||1, ax=(cx-mx)/len, az=(cz-mz)/len;
    for(const t of [-9,9]) {
      const nx=cx+ax*t, nz=cz+az*t, a=.48, b=.6, y0=eave-1, y1=16.1, y2=16.4;
      quad(g,'lioz',[nx+a,y0,nz-a],[nx-a,y0,nz-a],[nx-a,y1,nz-a],[nx+a,y1,nz-a]);
      quad(g,'lioz',[nx-a,y0,nz+a],[nx+a,y0,nz+a],[nx+a,y1,nz+a],[nx-a,y1,nz+a]);
      quad(g,'lioz',[nx+a,y0,nz+a],[nx+a,y0,nz-a],[nx+a,y1,nz-a],[nx+a,y1,nz+a]);
      quad(g,'lioz',[nx-a,y0,nz-a],[nx-a,y0,nz+a],[nx-a,y1,nz+a],[nx-a,y1,nz+a]);
      quad(g,'white',[nx+a,y1,nz-a],[nx-a,y1,nz-a],[nx-b,y2,nz-b],[nx+b,y2,nz-b]);
      quad(g,'white',[nx-a,y1,nz+a],[nx+a,y1,nz+a],[nx+b,y2,nz+b],[nx-b,y2,nz+b]);
      quad(g,'white',[nx+a,y1,nz+a],[nx+a,y1,nz-a],[nx+b,y2,nz-b],[nx+b,y2,nz+b]);
      quad(g,'white',[nx-a,y1,nz-a],[nx-a,y1,nz+a],[nx-b,y2,nz+b],[nx-b,y2,nz+b]);
      quad(g,'white',[nx-b,y2,nz-b],[nx+b,y2,nz-b],[nx+b,y2,nz+b],[nx-b,y2,nz+b]);
    }
  }
}

export const nicolau=(g,[p],h)=>church(g,p,h,true);
export const domingos=(g,[p],h)=>church(g,p,h,false);
