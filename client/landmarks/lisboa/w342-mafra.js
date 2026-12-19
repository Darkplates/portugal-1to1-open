import { TAU, quad, triangle } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { hip } from './w342-complexes.js';
import { crest, doors } from './w342-courts.js';
import { frontage } from './w342-parishes.js';
import { recessedCourse } from './w342-relief.js';

// Each lantern follows its own surveyed centre. The changing radius
// includes both cornices, a rounded cap and the foot of the finial.
function crown(g,p,b,r,h,central) {
  const [x,z]=p.at,n=[6,7,10][g.detail];
  const profile=!g.detail ? [[0,1],[.48,.78],[.76,.29],[1,.035]] : [[0,1],[.08,1],[.09,.88],[.31,.84],[.58,.63],[.72,.35],
    [.76,.35],[.77,.21],[.88,.21],[.92,.26],[1,.035]];
  const at=(i,[t,k])=>[x+r*k*Math.cos(i*TAU/n),b+(h-b)*t,z-r*k*Math.sin(i*TAU/n)];
  for(let i=0;i<n;i++) {
    for(let j=1;j<profile.length;j++) {
      const a=profile[j-1],c=profile[j];
      const key=j===8 && i%2 ? 'dark' : (j>=3 && j<=5 && (central || i%2) ? 'lioz' : 'marble');
      quad(g,key,at(i,a),at(i+1,a),at(i+1,c),at(i,c));
    }
    triangle(g,'marble',at(i,profile.at(-1)),at(i+1,profile.at(-1)),[x,h,z]);
  }
}

function belfry(g,p,h) {
  walls(g,p,f=>{
    const {w,rect}=f;
    rect('marble',0,w,28,32);
    for(const [b,t] of [[32,41],[42,53]]) {
      if(w>6 && g.detail===2) doors(g,f,'lioz','marble',1,b,t,1.4);
      else if(w>6) f.bays('lioz','dark','marble',b,t,w,.43,0);
      else rect('lioz',0,w,b,t);
      rect('marble',0,w,t,t+1);
    }
  });
  roof(g,p,'marble',54);
  crown(g,p,54,3.98,h,false);
}

function roofChimney(g,mx,mz){
  const a=.5,b=.62,y0=24.4,y1=26.3,y2=26.55;
  quad(g,'lioz',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
  quad(g,'lioz',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
  quad(g,'lioz',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
  quad(g,'lioz',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
  quad(g,'marble',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
  quad(g,'marble',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
  quad(g,'marble',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
  quad(g,'marble',[mx-a,y1,mz+a],[mx-a,y1,mz-a],[mx-b,y2,mz+b],[mx+b,y2,mz-b]);
  quad(g,'marble',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
}

function roofDormer(g,cx,zf,y0,y1,y2,hw=.62,depth=1.15){
  quad(g,'lioz',[cx-hw,y0,zf],[cx+hw,y0,zf],[cx+hw,y1,zf],[cx-hw,y1,zf]);
  triangle(g,'lioz',[cx-hw,y1,zf],[cx+hw,y1,zf],[cx,y2,zf]);
  quad(g,'dark',[cx-.36,y0+.2,zf+.02],[cx+.36,y0+.2,zf+.02],[cx+.36,y1-.18,zf+.02],[cx-.36,y1-.18,zf+.02]);
  const Lf=[cx-hw,y1,zf], Af=[cx,y2,zf], Rf=[cx+hw,y1,zf];
  const Ab=[cx,y2,zf-depth], Lb=[cx-hw,y1,zf-depth], Rb=[cx+hw,y1,zf-depth];
  quad(g,'tile',Lf,Af,Ab,Lb);
  quad(g,'tile',Af,Rf,Rb,Ab);
}

function roofFinial(g,cx,cz,y0,y1,y2,w=.16){
  const a=y0,b=y1;
  quad(g,'marble',[cx-w,a,cz+w],[cx+w,a,cz+w],[cx+w,b,cz+w],[cx-w,b,cz+w]);
  quad(g,'marble',[cx+w,a,cz-w],[cx-w,a,cz-w],[cx-w,b,cz-w],[cx+w,b,cz-w]);
  quad(g,'marble',[cx+w,a,cz+w],[cx+w,a,cz-w],[cx+w,b,cz-w],[cx+w,b,cz+w]);
  quad(g,'marble',[cx-w,a,cz-w],[cx-w,a,cz+w],[cx-w,b,cz+w],[cx-w,b,cz-w]);
  triangle(g,'marble',[cx-w,b,cz+w],[cx+w,b,cz+w],[cx,y2,cz]);
  triangle(g,'marble',[cx+w,b,cz+w],[cx+w,b,cz-w],[cx,y2,cz]);
  triangle(g,'marble',[cx+w,b,cz-w],[cx-w,b,cz-w],[cx,y2,cz]);
  triangle(g,'marble',[cx-w,b,cz-w],[cx-w,b,cz+w],[cx,y2,cz]);
}

export function mafra(g,[palace,basilica,dome,wing,left,right,north,south],h) {
  walls(g,palace,f=>{
    const {w,rect,i,outer}=f;
    const front=outer && (i===15 || i===33 || (i>=16 && i<=31));
    if(!front && (!outer || g.detail<2 || w<30)) return rect('lioz',0,w,0,22);
    if(front && i>=22 && i<=27) return;
    if(!g.detail) return rect('lioz',0,w,0,22);
    rect('marble',0,w,0,1.4);
    for(const y of [1.4,6.4,11.4,16.4]) {
      if(!front && (y===1.4 || y===16.4)) { rect('lioz',0,w,y,y+5); continue; }
      const pitch=front ? (g.detail===2 ? 5.05 : 6) : 11;
      const deep=front && g.detail===2 && y!==16.4 && y!==1.4;
      f.bays('lioz','dark','marble',y,y+3,pitch,.39,deep ? .62 : 0);
      if(front && w>7 && y===11.4) {
        rect('lioz',0,w,y+3,y+4.71);
        recessedCourse(g,f,{wall:'marble',lining:'marble',sill:y+4.71,head:y+5,margin:.39,depth:.24});
      } else rect('lioz',0,w,y+3,y+5);
    }
    rect('marble',0,w,21.4,22);
  });
  frontage(g,palace,[22,23,24,25,26,27],f=>{
    f.rect('marble',0,f.w,0,.86);
    doors(g,f,'lioz','marble',3,.86,10.43,2.3);
    f.rect('marble',0,f.w,10.43,11.7);
    doors(g,f,'lioz','marble',3,11.7,21,1.05);
    f.rect('marble',0,f.w,21,22);
  });
  roof(g,palace,'tile',22);
  // Long ridges stop at the cloisters and the two end pavilions.
  for(const a of [[-85.12,83.31,-25,92],[27.83,83.59,86.51,92],
    [-85.32,-101.7,85.63,-82.08],[-85.35,-81.9,-72.4,81.51],[72.58,-81.8,85.5,81.95],
    [-71.92,-22.34,72.28,6.58],[-71.94,26.67,-15.58,32.13],[19.63,26.02,72.3,32.11]])
    hip(g,...a,22,25.39);
  walls(g,basilica,f=>f.rect('marble',0,f.w,22,28));
  roof(g,basilica,'tile',28);
  walls(g,wing,f=>{
    f.rect('lioz',0,f.w,28,32.5);
    f.rect('marble',0,f.w,32.5,33.2);
    if(f.i===2) crest(g,f,15.87,33.2,38.17,'lioz','marble',false);
  });
  roof(g,wing,'tile',33.2);
  hip(g,-5.58,52.61,9.73,91.27,33.2,37.13);
  hip(g,-6.41,22.26,9.8,32.92,33.2,36.57);
  walls(g,dome,f=>{
    f.rect('marble',0,f.w,33.2,36.12);
    f.bays('lioz','dark','marble',36.12,43.72,f.w,.54,.8);
    f.rect('marble',0,f.w,43.72,45);
  });
  roof(g,dome,'marble',45);
  crown(g,dome,45,6.82,h,true);
  if(g.detail===2) {
    for(const [mx,mz] of [[-72,87.66],[-36,87.66],[41,87.8],[73,87.8]]) roofChimney(g,mx,mz);
    for(const cx of [-74,-38,42,72]) roofDormer(g,cx,89.7,23.85,24.65,25.1);
    for(const [cx,cz] of [[-80.6,87.66],[-29.5,87.66],[32.2,87.8],[82.2,87.8]])
      roofFinial(g,cx,cz,25.39,26.11,26.65);
  }
  if(g.detail===2) for(const [mx,mz] of [[-55.06,87.66],[57.17,87.8],[.16,-91.89]]) {
    // Stone chimneys with marble caps break the long palace ridges,
    // well below the basilica lantern that crowns the composition.
    const a=.5,b=.62,y0=24.4,y1=26.3,y2=26.55;
    quad(g,'lioz',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
    quad(g,'lioz',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
    quad(g,'lioz',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
    quad(g,'lioz',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
    quad(g,'marble',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
    quad(g,'marble',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    quad(g,'marble',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
    quad(g,'marble',[mx-a,y1,mz+a],[mx-a,y1,mz-a],[mx-b,y2,mz+b],[mx+b,y2,mz-b]);
    quad(g,'marble',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
  }
  for(const p of [left,right]) belfry(g,p,h);
  for(const p of [north,south]) {
    const [x,z]=p.at;
    walls(g,p,f=>{
      f.bays('lioz','dark','marble',22,25.54,g.geographicElevation && !g.detail ? 6.4 : 5,.43,g.detail===2 ? .6 : 0);
      f.rect('marble',0,f.w,25.54,26.4);
    });
    roof(g,p,'tile',26.4);
    hip(g,x-11.73,z-11.69,x+11.73,z+11.69,26.4,34.2);
    g.cylinder('marble',x,34.2,z,.49,1.56,8,.19);
  }
}
