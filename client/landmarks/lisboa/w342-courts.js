import { quad, triangle } from './geometry.js';
import { roofed } from './wave4-geometry.js';
import { walls } from './w342-envelopes.js';
import { arch } from './w342-industrial.js';
import { recessedCourse } from './w342-relief.js';

// Bay returns run inward from the survey line. Each sash fills the back
// of the reveal, including a stone sill and a moulded lintel at the face.
export function sash(g,face,wall,trim,a,b,y,h,depth=.26) {
  const {rect,recess}=face;
  const x=(a+b)/2, r=Math.min((b-a)*.255,1.08), edge=r+.19;
  if (!g.detail) {
    rect(wall,a,x-r,y,h);
    rect('dark',x-r,x+r,y,h);
    rect(wall,x+r,b,y,h);
    return;
  }
  rect(wall,a,x-edge,y,h);
  rect(wall,x+edge,b,y,h);
  rect(trim,x-edge,x+edge,y,y+.2);
  rect(trim,x-edge,x-r,y+.2,h-.31);
  rect(trim,x+r,x+edge,y+.2,h-.31);
  recess('dark',trim,x-r,x+r,y+.2,h-.31,depth,1);
  rect(trim,x-edge,x+edge,h-.31,h);
}

// Cut back the plinth between the jambs. All paving remains on the
// building side of the survey edge, even on a segmented frontage.
export function flight(g,f,a,b,h,d,n,rails=false) {
  const {point,rect}=f;
  for(let i=0;i<n;i++) {
    const u=d*i/n,v=d*(i+1)/n,y=h*(i+1)/n;
    rect('lioz',a,b,h*i/n,y,u);
    if(f.ledge) f.ledge('marble',a,b,y,v,u);
    else quad(g,'marble',point(a,y,u),point(b,y,u),point(b,y,v),point(a,y,v));
    if(i<n-1) for(const x of [a,b])
      quad(g,'lioz',point(x,y,u),point(x,y,v),point(x,h,v),point(x,h,u));
  }
  if(rails && g.detail===2) for(const x of [a+.17,b-.17]) {
    const ends=[.14,.86].map(t=>{
      const foot=point(x,h*Math.floor(n*t)/n,d*t);
      const hand=point(x,h*t+1,d*t);
      g.beam('dark',foot,hand,.085);
      return hand;
    });
    g.beam('dark',...ends,.096);
  }
}

export function approach(g,f,count,y,head,depth,n,rails=false) {
  if(!g.detail) f.rect('marble',0,f.w,0,y);
  const splitSill=(_,a,b,h,d)=>{
    const half=f.w/count/2,c=(a+b)/2;
    f.rect('marble',Math.max(0,c-half),a,0,h);
    f.rect('marble',b,Math.min(f.w,c+half),0,h);
    flight(g,f,a,b,h,d,g.detail===2 ? n : 2,rails);
  };
  doors(g,{...f,splitSill},'lioz','marble',count,y,head,depth);
}

export function doors(g,face,wall,trim,count,y,head,depth=.48) {
  const {w,rect}=face, step=w/count;
  const rise=Math.min(1.34,(head-y)*.27), rim=Math.min(.35,step*.08);
  for (let j=0;j<count;j++) {
    const x=(j+.5)*step, r=Math.min(1.92,step*.31);
    rect(wall,j*step,x-r-rim,y,head);
    arch(g,face,wall,trim,'dark',x,r,y,head-rise-rim-.18,rise,head,rim,depth);
    rect(wall,x+r+rim,(j+1)*step,y,head);
  }
}

// The balcony is a cut in the piano nobile. The rail joins both returns
// and the balusters start on the floor of the recess.
function balcony(g,face,a,b,y,top,depth=.97) {
  const {recess,rect,point}=face;
  recess('dark','lioz',a,b,y,top,depth,5);
  if (!g.detail) return;
  rect('lioz',a,b,y+.9,y+1.09,.08);
  const n=Math.ceil((b-a)/.43);
  for (let i=1;i<n;i++) {
    const x=a+(b-a)*i/n;
    const path=[[x-.075,.05],[x+.075,.05],[x+.075,.18],[x-.075,.18]];
    path.forEach(([u,d],j)=>{
      const [v,e]=path[(j+1)%4];
      quad(g,'lioz',point(u,y,d),point(v,y,e),point(v,y+.99,e),point(u,y+.99,d));
    });
  }
}

export function crest(g,face,width,base,peak,wall,trim,curved) {
  const {point,w}=face, n=curved && g.detail ? 20 : 2;
  const at=(i,d,k)=>{
    const t=i/n, f=1-Math.abs(2*t-1);
    const y=base+.92+(peak-base-.92)*(curved ? f*f*(3-2*f) : f);
    return point(w/2+width*(t-.5),k===0 ? base : y-(k===1 ? .35 : 0),d);
  };
  for (let i=0;i<n;i++) {
    for (const d of [.09,.82]) for (const k of [0,1]) {
      const strip=[at(i,d,k),at(i+1,d,k),at(i+1,d,k+1),at(i,d,k+1)];
      quad(g,k ? trim : wall,...(d>.1 ? strip.reverse() : strip));
    }
    quad(g,trim,at(i,.09,2),at(i+1,.09,2),at(i+1,.82,2),at(i,.82,2));
  }
  for (const i of [0,n]) {
    const end=[at(i,.09,0),at(i,.82,0),at(i,.82,2),at(i,.09,2)];
    quad(g,trim,...(i ? end : end.reverse()));
  }
}

function court(g,face,wall,main,ember=false) {
  const {w,rect}=face;
  if (w<3.1) {
    rect('lioz',0,w,0,1.15);
    rect(wall,0,w,1.15,10.64);
    rect('lioz',0,w,10.64,11.5);
    return;
  }
  const count=main ? 2*Math.floor(w/10)+1 : Math.max(1,Math.floor(w/(ember ? 5.5 : 4.5)));
  const step=w/count;
  for (let i=0;i<count;i++) {
    const a=step*i,b=a+step, centre=main && i===(count-1)/2;
    const left=a+.27,right=b-.27;
    for (const [u,v] of [[a,left],[right,b]]) {
      rect('lioz',u,v,0,10.64);
    }
    if (centre) {
      rect('lioz',left,right,0,.18);
      const r=(right-left)/2-.32;
      arch(g,face,wall,'lioz','dark',(a+b)/2,r,.18,3.54,1.12,5,.32,ember ? 1.35 : .72);
    } else {
      rect('lioz',left,right,0,1.15);
      rect(wall,left,right,1.15,1.64);
      sash(g,face,wall,'lioz',left,right,1.64,4.5,ember ? .58 : .26);
      rect(wall,left,right,4.5,5);
    }
    if (ember && main && g.detail) {
      const bay={w:right-left,point:(u,v,d=0)=>face.point(left+u,v,d),
        rect:(k,u,v,y,h,d=0)=>rect(k,left+u,left+v,y,h,d)};
      recessedCourse(g,bay,{wall:'lioz',lining:'lioz',sill:5,head:5.48,margin:.2,depth:.34});
    } else rect('lioz',left,right,5,5.48);
    if (centre) balcony(g,face,left,right,5.48,9.74,ember ? 1.38 : .97);
    else {
      rect(wall,left,right,5.48,6.06);
      sash(g,face,wall,'lioz',left,right,6.06,9.74,ember ? .58 : .26);
    }
    rect(wall,left,right,9.74,10.64);
  }
  rect('lioz',0,w,10.64,10.93);
  if (ember && g.detail) recessedCourse(g,face,{wall, lining:'lioz',sill:10.93,head:11.18,margin:.3,depth:.3});
  else rect(wall,0,w,10.93,11.18);
  rect('lioz',0,w,11.18,11.5);
}

export function oeiras(g,[palace],h) {
  walls(g,palace,face=>{
    const central=face.outer && face.i===6;
    court(g,face,'yellow',central || (face.outer && face.i===10),true);
    if (central) crest(g,face,14.4,11.5,h,'yellow','lioz',false);
  });
  roofed(g,palace,'yellow','tile',11.5,.06,3.44);
  if (g.detail) {
    // Yellow chimneys with lioz caps behind the central front (edge 6).
    const ring=palace.points[0], [x,z]=ring[6], [u,v]=ring[7];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [.18,.5,.82]) {
      const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.45, b=.56, y0=12.2, y1=14.3, y2=14.55;
      quad(g,'yellow',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'yellow',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'yellow',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'yellow',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx-a,y1,mz-a],[mx-b,y2,mz+b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
  }
  if (g.detail) {
    // Two more yellow chimneys with lioz caps and three lioz ridge finials
    // articulate the roof behind the central front, all below the crest peak.
    const ring=palace.points[0], [x,z]=ring[6], [u,v]=ring[7];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    const zs=ring.map(p=>p[1]), zmin=Math.min(...zs), zmax=Math.max(...zs);
    const ridge=(zmin+zmax)/2, half=(zmax-zmin)/2;
    const roofY=(px,pz)=>11.56+3.44*(1-Math.abs(pz-ridge)/half);
    for (const t of [.34,.66]) {
      const mx=x+c*len*t+s*3.8, mz=z+s*len*t-c*3.8, a=.42, b=.53;
      const y1=roofY(mx,mz)+.90, y0=y1-2.0, y2=y1+.25;
      quad(g,'yellow',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'yellow',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'yellow',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'yellow',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx-a,y1,mz-a],[mx-b,y2,mz+b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
    const hf=.17;
    for (const [fx,fz] of [[-30,25],[-15,25],[0,15]]) {
      const base=roofY(fx,fz)-.06, shoulder=base+.62, top=shoulder+.58;
      quad(g,'lioz',[fx+hf,base,fz-hf],[fx-hf,base,fz-hf],[fx-hf,shoulder,fz-hf],[fx+hf,shoulder,fz-hf]);
      quad(g,'lioz',[fx-hf,base,fz+hf],[fx+hf,base,fz+hf],[fx+hf,shoulder,fz+hf],[fx-hf,shoulder,fz+hf]);
      quad(g,'lioz',[fx+hf,base,fz+hf],[fx+hf,base,fz-hf],[fx+hf,shoulder,fz-hf],[fx+hf,shoulder,fz+hf]);
      quad(g,'lioz',[fx-hf,base,fz-hf],[fx-hf,base,fz+hf],[fx-hf,shoulder,fz+hf],[fx-hf,shoulder,fz-hf]);
      triangle(g,'lioz',[fx+hf,shoulder,fz-hf],[fx-hf,shoulder,fz-hf],[fx,top,fz]);
      triangle(g,'lioz',[fx-hf,shoulder,fz+hf],[fx+hf,shoulder,fz+hf],[fx,top,fz]);
      triangle(g,'lioz',[fx+hf,shoulder,fz+hf],[fx+hf,shoulder,fz-hf],[fx,top,fz]);
      triangle(g,'lioz',[fx-hf,shoulder,fz-hf],[fx-hf,shoulder,fz+hf],[fx,top,fz]);
    }
  }
}

export function queluz(g,[palace,throne],h) {
  walls(g,palace,face=>{
    if (face.outer && face.i===18) return;
    court(g,face,'pink',face.outer && [11,14,17,19,21].includes(face.i));
    if (face.outer && [11,17,19].includes(face.i)) crest(g,face,10.8,11.5,15.31,'pink','lioz',true);
  });
  roofed(g,palace,'pink','tile',11.5,.06,1.44);
  // One shared garden elevation. The lower roof already closes its gable
  // between the cornice and the upper storey.
  walls(g,throne,face=>{
    const {w,i,rect,bays}=face;
    if (i===1) {
      rect('lioz',0,w,0,.57);
      doors(g,face,'pink','lioz',5,.57,6.67);
      rect('lioz',0,w,6.67,7.23);
      bays('pink','dark','lioz',7.23,10.95,5.23,.57,.42,2);
      rect('lioz',0,w,10.95,11.5);
    }
    rect('pink',0,w,11.5,13.07,i===1 ? .05 : 0);
    if (i===1) {
      const {point}=face;
      quad(g,'lioz',point(0,13.07),point(0,13.07,.05),point(w,13.07,.05),point(w,13.07));
      for (const x of [0,w]) {
        const side=[point(x,11.5),point(x,11.5,.05),point(x,13.07,.05),point(x,13.07)];
        quad(g,'pink',...(x ? side.reverse() : side));
      }
    }
    bays('pink','dark','lioz',13.07,15.19,5.23,.52,.29,1);
    rect('lioz',0,w,15.19,15.8);
  });
  // Hip the actual, slightly skewed rectangle, keeping both roof ends
  // centred over the short walls instead of the axis-aligned bounds.
  const ring=throne.points[0];
  const e=ring.map(([x,z])=>[x,15.8,z]);
  const ridge=[0,2].map(i=>[0,1,2].map(k=>k===1 ? h :
    .4*(e[i][k]+e[i+1][k])+.1*(e[(i+2)%4][k]+e[(i+3)%4][k])));
  for (let j=0;j<2;j++) {
    const i=2*j;
    triangle(g,'tile',e[i],e[i+1],ridge[j]);
    quad(g,'tile',e[i+1],e[(i+2)%4],ridge[1-j],ridge[j]);
  }
}
