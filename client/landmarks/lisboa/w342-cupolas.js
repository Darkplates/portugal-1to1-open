import { quad, triangle, TAU } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { box, hip, storey } from './w342-complexes.js';
import { approach, doors, crest } from './w342-courts.js';
import { recessedCourse } from './w342-relief.js';
import { frontage } from './w342-parishes.js';

// Profile sections meet at a common radius. Narrow stone ribs replace
// sectors of the curved skin rather than sitting above the dome.
function cupola(g,x,z,r,b,t,h,lights) {
  function drum(y,top,radius,n) {
    const points=Array.from({length:n},(_,i)=>[x+radius*Math.cos(i*TAU/n),z-radius*Math.sin(i*TAU/n)]);
    walls(g,{points:[points]},f=>{
      const {w,rect}=f,lip=(top-y)*.12;
      rect('lioz',0,w,y,y+lip);
      if(g.detail===2 && radius>4) doors(g,f,'marble','lioz',1,y+lip,top-lip,1.05);
      else f.bays('marble','dark','lioz',y+lip,top-lip,w,.47,g.detail ? .6 : 0);
      rect('lioz',0,w,top-lip,top);
    });
    roof(g,{points:[points]},'marble',top);
  }
  drum(b,t,r,lights);
  const end=h-r*.66,n=[3,5,8][g.detail],tip=r*.22;
  const at=(i,j)=>{
    const a=TAU*i/lights,theta=1.35*j/n;
    const base=r*Math.cos(Math.PI/lights)/Math.cos((i%1-.5)*TAU/lights);
    const d=j===n ? tip : base*Math.cos(theta);
    return [x+d*Math.cos(a),t+(end-t)*Math.sin(theta)/Math.sin(1.35),z-d*Math.sin(a)];
  };
  for(let i=0;i<lights;i++) {
    const u=g.detail ? [i,i+.18,i+.55,i+1] : [i,i+1];
    for(let k=1;k<u.length;k++) for(let j=0;j<n;j++)
      quad(g,k===1 && g.detail ? 'lioz' : 'marble',at(u[k-1],j),at(u[k],j),at(u[k],j+1),at(u[k-1],j+1));
  }
  // Close the transition from the ribbed shell to the octagonal lantern.
  for(let i=0;i<lights;i++) {
    const u=g.detail ? [i,i+.18,i+.55,i+1] : [i,i+1];
    for(let k=1;k<u.length;k++)
      triangle(g,'marble',[x,end,z],at(u[k-1],n),at(u[k],n));
  }
  drum(end,h-r*.31,tip,8);
  g.cylinder('marble',x,h-r*.31,z,tip,r*.19,12,.26);
  g.cylinder('lioz',x,h-r*.12,z,r*.05,r*.12,8,.35);
}

export function pantheon(g,[p,dome],h) {
  const portals=[[94,95,96],[0,1],[5,6,7]];
  walls(g,p,f=>{
    const {w,rect,i}=f;
    if(!g.detail && !portals.some(a=>a.includes(i))) {
      rect('marble',0,w,0,33);
      rect('lioz',0,w,33,36);
      return;
    }
    if(!portals.some(a=>a.includes(i))) rect('lioz',0,w,0,1.65);
    if(!portals.some(a=>a.includes(i))) rect('marble',0,w,1.65,13);
    if(w>9 && g.detail===2) {
      doors(g,f,'marble','lioz',1,13,24,1.25);
      storey(g,f,'marble',24,33,6,'lioz',.5);
    } else if(w>2.3 && i%2===0 && g.detail===2) {
      rect('marble',0,w,13,18);
      f.bays('marble','dark','lioz',18,27,w,.57,.8);
      rect('marble',0,w,27,33);
    } else rect('marble',0,w,13,33);
    if(!g.detail) return rect('lioz',0,w,33,36);
    if(g.detail===2 && w>8) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:33,head:34.4,margin:.4,depth:.3});
    else if(g.detail && w>8) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:33,head:34.4,margin:.4,depth:.2});
    else rect('lioz',0,w,33,34.4);
    if(g.detail===2 && w>8) {
      // Recessed marble frieze under the cornice and an attic balustrade
      // with stone posts over the main roof line.
      recessedCourse(g,f,{wall:'marble',lining:'lioz',sill:34.4,head:35.2,margin:.34,depth:.24});
      rect('marble',0,w,35.2,36);
      rect('marble',0,w,36,36.55);
      rect('lioz',0,w,36.55,36.72);
      const n=Math.max(1,Math.round(w/3.8));
      for(let j=0;j<n;j++) {
        const u=w*(j+.5)/n;
        rect('marble',u-.19,u+.19,36.72,37.12);
      }
    } else if(g.detail && w>8) {
      rect('marble',0,w,34.4,36);
      rect('marble',0,w,36,36.55);
      rect('lioz',0,w,36.55,36.72);
    } else rect('marble',0,w,34.4,36);
  });
  for(const a of portals) frontage(g,p,a,f=>approach(g,f,1,1.65,13,2.38,8,true));
  roof(g,p,'marble',36);
  for(const x of [-17.59,17.59]) for(const z of [-17.92,17.42]) {
    const block=box(x-5.31,z-5.31,x+5.31,z+5.31);
    walls(g,block,f=>{
      f.rect('lioz',0,f.w,36,36.64);
      f.bays('marble','dark','lioz',36.64,39,4.8,.41,.6);
      f.rect('lioz',0,f.w,39,39.7);
    });
    roof(g,block,'marble',39.7);
    if(g.detail) for(const a of [-4.68,4.68]) for(const b of [-4.68,4.68])
      g.cylinder('lioz',x+a,39.7,z+b,.49,1.91,8,.18);
  }
  cupola(g,...dome.at,11.74,36,53.8,h,12);
}

export function estrela(g,[p],h) {
  walls(g,p,f=>{
    const {w,rect,i}=f;
    if(i!==14) rect('marble',0,w,0,.91);
    if(i===14) {
      approach(g,f,3,.91,9.43,1.56,5,true);
      rect('marble',0,w,9.43,10.18);
      doors(g,f,'lioz','marble',3,10.18,18.86,1.0);
      crest(g,f,w-.22,20,24.3,'lioz','marble',false);
      if(g.detail) {
        // Marble-framed oculus in the triangular pediment.
        const c=w/2,y=21.6,r=.62,n=g.detail===2 ? 16 : 10;
        const at=(k,rr)=>f.point(c+Math.cos(TAU*k/n)*rr,y+Math.sin(TAU*k/n)*rr,.075);
        for(let k=0;k<n;k++) {
          quad(g,'marble',at(k,r+.18),at(k+1,r+.18),at(k+1,r),at(k,r));
          triangle(g,'dark',f.point(c,y,.075),at(k,r-.02),at(k+1,r-.02));
        }
      }
    } else {
      storey(g,f,'lioz',.91,9.43,7.2,'marble',.48);
      storey(g,f,'lioz',9.43,18.86,6,'marble',.48);
      if(w>7) {
        // Attic parapet with lioz coping over the eaves.
        if(g.detail) {
          rect('marble',0,w,20,20.55);
          rect('lioz',0,w,20.55,20.72);
        } else rect('marble',0,w,20,20.68);
      }
    }
    if (g.detail===2 && i===14) recessedCourse(g,f,{wall:'marble',lining:'lioz',sill:18.86,head:20,margin:.35,depth:.26});
    else if (g.detail && i===14) recessedCourse(g,f,{wall:'marble',lining:'lioz',sill:18.86,head:20,margin:.35,depth:.18});
    else rect('marble',0,w,18.86,20);
  });
  roof(g,p,'tile',20);
  hip(g,-7.2,-2.36,6.8,32.49,20,24.2);
  hip(g,-7.2,-31.74,6.8,-21.5,20,23.72);
  for(const x of [-11.74,11.84]) {
    hip(g,x<0 ? -20.1 : 9.38,-18.96,x<0 ? -9.83 : 20.48,-4.98,20,23.36);
    const tower=box(x-3.85,22.69,x+3.85,30.23);
    walls(g,tower,f=>{
      f.rect('lioz',0,f.w,20,23.42);
      f.rect('marble',0,f.w,23.42,24.21);
      doors(g,f,'lioz','marble',1,24.21,30.72,1.3);
      f.rect('marble',0,f.w,30.72,31.63);
    });
    roof(g,tower,'marble',31.63);
    g.cylinder('lioz',x,31.63,26.46,3.54,2.38,12,.55);
    g.cylinder('marble',x,34.01,26.46,1.94,2.07,12,.14);
    for(const a of [-3.23,3.23]) for(const b of [-3.19,3.19])
      g.cylinder('marble',x+a,31.63,26.46+b,.39,1.98,8,.12);
  }
  // Inscribe the crossing in the four re-entrant corners of the Latin cross.
  cupola(g,-.22,-11.88,9.47,20,35.9,h,8);
  if (g.detail===2) {
    // Marble chimneys with lioz caps behind the principal front (edge 14).
    const ring=p.points[0], [x,z]=ring[14], [u,v]=ring[15];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [.35,.65]) {
      const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.45, b=.56, y0=20.4, y1=22.5, y2=22.78;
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

export function roque(g,[p],h) {
  walls(g,p,f=>{
    if(f.i>=10) return;
    f.rect('lioz',0,f.w,0,.56);
    if (g.detail===2 && f.w>18) {
      f.rect('white',0,f.w,.56,5.3);
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:5.3,head:5.46,margin:.35,depth:.3});
    } else f.rect('white',0,f.w,.56,5.46);
    storey(g,f,'white',5.46,10.72,9,'lioz',.5);
    if (g.detail===2 && f.w>18)
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:10.72,head:11.18,margin:.35,depth:.25});
    else f.rect('lioz',0,f.w,10.72,11.18);
  });
  frontage(g,p,[10,11],f=>{
    const {w,rect,point}=f;
    rect('lioz',0,w,0,.42);
    for(let j=0;j<3;j++) {
      const c=w*(j+.5)/3,a=j*w/3,b=(j+1)*w/3;
      for(const [y,t,r] of [[.42,5.27,j===1 ? 1.49 : 1.04],[5.78,10.56,.91]]) {
        rect('lioz',a,a+.44,y,t);
        rect('white',a+.44,c-r-.3,y,t);
        rect('white',c+r+.3,b-.44,y,t);
        rect('lioz',b-.44,b,y,t);
        const sill=y+(y>5 ? .96 : 0),head=t-.79;
        rect('lioz',c-r-.3,c+r+.3,y,sill);
        rect('lioz',c-r-.3,c-r,sill,head);
        rect('lioz',c+r,c+r+.3,sill,head);
        const left=c-r-.3,right=c+r+.3;
        rect('lioz',left,right,head,head+.23);
        // Triangular hoods share the actual lintel edge.
        for(const [a,b,x,z] of [[left,c,head+.23,t-.06],[c,right,t-.06,head+.23]]) {
          quad(g,'lioz',point(a,head+.23),point(b,head+.23),point(b,z),point(a,x));
          quad(g,'white',point(a,x),point(b,z),point(b,t),point(a,t));
        }
        const d=g.detail===2 ? 1.3 : g.detail ? .9 : 0;
        if(d) {
          f.ledge('lioz',c-r,c+r,sill,d);
          f.ledge('lioz',c-r,c+r,head,d);
          for(const u of [c-r,c+r])
            quad(g,'lioz',point(u,sill),point(u,head),point(u,head,d),point(u,sill,d));
        }
        rect('dark',c-r,c+r,sill,head,d);
      }
    }
    rect('lioz',0,w,5.27,5.78);
    if (g.detail) {
      // Shallow threshold steps inside the central portal.
      const a=w/2-1.35,b=w/2+1.35;
      for (let i=0;i<3;i++) {
        const u=i*.3,y=.42*(i+1)/3;
        rect('lioz',a,b,.42*i/3,y,u);
        quad(g,'white',point(a,y,u),point(b,y,u),point(b,y,u+.3),point(a,y,u+.3));
      }
    }
    rect('lioz',0,w,10.56,11.18);
    crest(g,f,w-.24,11.18,13.87,'white','lioz',false);
    const [x,,z]=point(w/2,0,.45);
    g.box('lioz',x,13.79,z,.17,h-13.79,.16);
    g.box('lioz',x,14.49,z,.89,.16,.15);
  });
  roof(g,p,'tile',11.18);
  hip(g,-10.9,-22.76,10.97,22.71,11.18,14.87);
  if (g.detail===2) {
    // Lioz chimneys with white caps on the nave hip plateau, below the cross.
    for (const cz of [8]) {
      const cx=0,a=.5,b=.62,y0=13.2,y1=14.35,y2=14.6;
      quad(g,'lioz',[cx+a,y0,cz-a],[cx-a,y0,cz-a],[cx-a,y1,cz-a],[cx+a,y1,cz-a]);
      quad(g,'lioz',[cx-a,y0,cz+a],[cx+a,y0,cz+a],[cx+a,y1,cz+a],[cx-a,y1,cz+a]);
      quad(g,'lioz',[cx+a,y0,cz+a],[cx+a,y0,cz-a],[cx+a,y1,cz-a],[cx+a,y1,cz+a]);
      quad(g,'lioz',[cx-a,y0,cz-a],[cx-a,y0,cz+a],[cx-a,y1,cz+a],[cx-a,y1,cz+a]);
      quad(g,'white',[cx+a,y1,cz-a],[cx-a,y1,cz-a],[cx-b,y2,cz-b],[cx+b,y2,cz-b]);
      quad(g,'white',[cx-a,y1,cz+a],[cx+a,y1,cz+a],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
      quad(g,'white',[cx+a,y1,cz+a],[cx+a,y1,cz-a],[cx+b,y2,cz-b],[cx+b,y2,cz+b]);
      quad(g,'white',[cx-a,y1,cz-a],[cx-a,y1,cz+a],[cx-b,y2,cz+b],[cx-b,y2,cz+b]);
      quad(g,'white',[cx-b,y2,cz-b],[cx+b,y2,cz-b],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
    }
  }
}
