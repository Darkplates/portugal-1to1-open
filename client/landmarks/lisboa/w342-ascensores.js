import { quad, triangle, SIDES } from './geometry.js';
import { walls } from './w342-envelopes.js';

// L0 terrain samples relative to the registered anchor, in uphill order.
// Each original edge is divided into equal runs of at most three metres.
const grades={
  1378927509: [
    -17.42, -16.71, -16.05, -15.39, -14.71, -14.07, -13.43, -12.93, -12.45, -12.22, -12.04, -11.91,
    -11.82, -11.64, -11.44, -11.16, -10.88, -10.59, -10.31, -10.22, -10.13, -10.14, -10.16, -10.18,
    -10.21, -10.26, -10.38, -10.54, -10.69, -10.8, -10.76, -10.61, -10.32, -9.89, -9.4, -8.85,
    -8.28, -7.69, -7.08, -6.5, -5.91, -5.46, -5.01, -4.33, -3.64, -2.82, -1.98, -1.12,
    -0.27, 0.57, 1.38, 2.1, 2.79, 3.46, 4.19, 4.92, 5.63, 6.32, 6.98, 7.62,
    8.2, 8.75, 9.28, 9.8, 10.3, 10.77, 11.25, 11.77, 12.3, 12.86, 13.49, 14.1,
    14.66, 15.24, 15.72, 16.12, 16.56, 16.98, 17.33, 17.6, 17.75, 17.77, 17.66, 17.48,
    17.29, 17.15, 17.1, 17.13, 17.22, 17.36, 17.52, 17.65, 17.72,
  ],
  1378927510: [
    -17.47, -16.74, -16.07, -15.37, -14.72, -14.04, -13.46, -12.94, -12.54, -12.32, -12.13, -12.05,
    -11.89, -11.72, -11.44, -11.14, -10.81, -10.52, -10.43, -10.36, -10.37, -10.4, -10.44, -10.47,
    -10.54, -10.69, -10.88, -11.02, -11.08, -11.02, -10.73, -10.33, -9.84, -9.27, -8.68, -8.07,
    -7.43, -6.74, -6.26, -5.76, -5.24, -4.66, -4.07, -3.46, -2.7, -1.93, -1.16, -0.39,
    0.35, 1.12, 1.85, 2.55, 3.23, 3.93, 4.62, 5.29, 5.97, 6.62, 7.23, 7.81,
    8.36, 8.89, 9.38, 9.86, 10.33, 10.81, 11.3, 11.86, 12.47, 13.08, 13.74, 14.36,
    14.91, 15.42, 15.89, 16.32, 16.75, 17.11, 17.44, 17.64, 17.72, 17.65, 17.48, 17.31,
    17.14, 17.02, 16.98, 17.02, 17.11, 17.25, 17.39, 17.5, 17.57,
  ],
  1378977865: [
    -24.07, -23.44, -22.79, -22.13, -21.45, -20.74, -20.01, -19.24, -18.8, -17.97, -17.12, -16.26,
    -15.41, -14.57, -13.73, -12.91, -12.05, -11.22, -10.42, -9.64, -8.89, -8.16, -7.48, -6.82,
    -6.21, -5.64, -5.1, -4.95, -4.44, -3.98, -3.57, -3.18, -2.87, -2.6, -2.35, -2.11,
    -1.86, -1.6, -1.31, -1.08, -0.79, -0.51, -0.24, 0.03, 0.28, 0.61, 0.92, 1.19,
    1.44, 1.68, 1.92, 2.07, 2.2, 2.35, 2.52, 2.81, 3.1, 3.45, 3.79, 4.17,
    4.57, 4.99, 5.41, 5.84, 6.31, 6.79, 7.14, 7.49, 8, 8.51, 9.02, 9.51,
    9.96, 10.35, 10.75, 11.15, 11.61, 12.12, 12.72, 13.4, 14.12, 14.83, 15.49, 16.12,
    16.63, 17.11, 17.52, 17.9,
  ],
  1378977866: [
    -24.24, -23.68, -23.1, -22.52, -21.93, -21.31, -20.68, -20.04, -19.36, -18.91, -18.01, -17.09,
    -16.15, -15.24, -14.33, -13.42, -12.52, -11.66, -10.92, -10.19, -9.49, -8.78, -8.12, -7.47,
    -6.86, -6.3, -5.76, -5.4, -5.05, -4.63, -4.23, -3.81, -3.5, -3.22, -2.99, -2.73,
    -2.49, -2.27, -2.07, -1.81, -1.52, -1.23, -1, -0.75, -0.47, -0.2, 0.06, 0.36,
    0.63, 0.95, 1.26, 1.53, 1.8, 2.1, 2.38, 2.74, 3.11, 3.47, 3.82, 4.19,
    4.54, 4.91, 5.28, 5.67, 6.07, 6.46, 6.87, 7.35, 7.78, 8.19, 8.6, 9.01,
    9.49, 9.94, 10.37, 10.78, 11.14, 11.55, 11.98, 12.53, 13.1, 13.76, 14.42, 15.1,
    15.71, 16.28, 16.75, 17.18, 17.57, 17.93,
  ],
  1378985154: [
    -29.24, -28.97, -28.6, -28.13, -27.57, -26.95, -26.3, -25.61, -24.93, -24.24,
  ],
  1378985155: [
    -29.12, -28.85, -28.48, -28, -27.43, -26.79, -26.13, -25.44, -24.76, -24.07,
  ],
  1378960265: [
    -20.42, -20.06, -19.7, -19.35, -19.01, -18.66, -18.28, -17.85, -17.46, -17.02, -16.54, -16.03,
    -15.48, -14.91, -14.33, -13.72, -13.08, -12.43, -11.77, -11.12, -10.46, -9.79, -9.12, -8.39,
    -7.6, -6.77, -5.88, -5.01, -4.13, -3.25, -2.39, -1.55, -0.59, 0.35, 1.29, 2.22,
    2.92, 3.6, 4.42, 5.21, 5.97, 6.74, 7.48, 8.32, 9.16, 9.99, 10.83, 11.62,
    12.32, 12.93, 13.42, 13.8, 14.07, 14.28, 14.45, 14.62, 14.79, 14.92, 15.08, 15.26,
    15.43, 15.61, 15.8, 15.98, 16.23, 16.52,
  ],
  1378960266: [
    -20.53, -20.18, -19.81, -19.46, -19.1, -18.74, -18.36, -17.92, -17.56, -17.19, -16.8, -16.35,
    -15.88, -15.41, -14.88, -14.35, -13.8, -13.22, -12.64, -12.03, -11.44, -10.77, -10.08, -9.38,
    -8.63, -7.81, -6.94, -6.03, -5.38, -4.73, -3.81, -2.89, -2, -1.12, -0.28, 0.55,
    1.38, 2.21, 3.01, 3.87, 4.7, 5.51, 6.34, 7.17, 8.04, 8.88, 9.79, 10.62,
    11.47, 12.21, 12.89, 13.47, 13.99, 14.4, 14.75, 14.95, 15.11, 15.27, 15.43, 15.52,
    15.61, 15.76, 15.92, 16.06, 16.16, 16.27, 16.42, 16.55, 16.72,
  ],
};

function graded(path,id) {
  const result=[];
  for(let i=1;i<path.length;i++) {
    const [x,z]=path[i-1],[u,v]=path[i],n=Math.ceil(Math.hypot(u-x,v-z)/3);
    for(let j=i===1 ? 0 : 1;j<=n;j++)
      result.push([x+(u-x)*j/n,z+(v-z)*j/n,grades[id][result.length]]);
  }
  return result;
}

// Parameterise each rail by horizontal distance. The two lines retain
// their individual curves, including the covered run below the Bica.
function route(vertices,low,high) {
  const marks=[0];
  for(let i=1;i<vertices.length;i++) {
    const [x,z]=vertices[i-1],[u,v]=vertices[i];
    marks.push(marks.at(-1)+Math.hypot(u-x,v-z));
  }
  const length=marks.at(-1);
  function point(d,u=0,y=0) {
    let i=1;
    while(i<marks.length-1 && marks[i]<d) i++;
    const [x,z]=vertices[i-1],[a,b]=vertices[i],span=marks[i]-marks[i-1];
    const c=(b-z)/span,s=(a-x)/span,t=d-marks[i-1];
    const grade=vertices[i][2]===undefined ? low+d/length*(high-low) :
      vertices[i-1][2]+t/span*(vertices[i][2]-vertices[i-1][2]);
    return [x+t*s+c*u,grade+y,z+t*c-s*u];
  }
  return {point,length,marks};
}

function track(g,{point,length,marks}) {
  for(const s of SIDES) {
    const section=d=>[point(d,s*.45-.045),point(d,s*.45+.045),
      point(d,s*.45+.045,.14),point(d,s*.45-.045,.14)];
    for(const d of [0,length]) {
      const corners=section(d);
      quad(g,'iron',...(d ? corners : corners.reverse()));
    }
    for(let i=1;i<marks.length;i++) {
      const a=section(marks[i-1]),b=section(marks[i]);
      for(const j of g.detail===2 ? [1,2,3] : [2]) quad(g,'iron',a[j],a[(j+1)%4],b[(j+1)%4],b[j]);
    }
  }
  if(g.detail) for(let d=.7;d<length-.3;d+=g.detail===2 ? 2.45 : 6.4)
    quad(g,'iron',point(d,-.68,.04),point(d+.19,-.68,.04),point(d+.19,.68,.04),point(d,.68,.04));
}

function carriage(g,line,upper,style) {
  const short=style==='lavra',stairs=style==='bica';
  const w=stairs ? 1.24 : 1.275,l=short ? 3.775 : 4.08;
  const centre=upper ? line.length-l : l;
  const at=(x,z)=>line.point(centre+z,x);
  const ceiling=at(0,l)[1]+3.76;
  const plan={points:[[
    [-w,-l+.42],[-w,l-.42],[-w+.42,l],[w-.42,l],
    [w,l-.42],[w,-l+.42],[w-.42,-l],[-w+.42,-l],
  ].map(([x,z])=>{const [u,,v]=at(x,z); return [u,v];})]};
  // Fit the tapered skirt to the grade below the level passenger cabin.
  const floor=ceiling-3.13;
  for(const sign of SIDES) {
    const a=at(sign*.93,-l+.55),b=at(sign*.93,l-.55);
    a[1]+=.12; b[1]+=.12;
    const c=[b[0],floor,b[2]],d=[a[0],floor,a[2]];
    quad(g,'iron',...(sign>0 ? [a,b,c,d] : [b,a,d,c]));
  }
  const sole=(x,z)=>{const a=at(x,z); a[1]+=.12; return a;};
  quad(g,'iron',sole(-.93,-l+.55),sole(.93,-l+.55),sole(.93,l-.55),sole(-.93,l-.55));
  for(const z of [-l+.55,l-.55]) {
    const a=at(-.93,z),b=at(.93,z);
    a[1]+=.12; b[1]+=.12;
    quad(g,'iron',a,b,[b[0],floor,b[2]],[a[0],floor,a[2]]);
  }
  walls(g,plan,f=>{
    const {w:width,i,rect}=f;
    const side=i===0 || i===4, end=i===2 || i===6;
    const n=side ? (short ? 6 : stairs ? 3 : 5) : end ? 2 : 1;
    const step=width/n;
    rect('iron',0,width,floor,floor+.19);
    for(let j=0;j<n;j++) {
      const a=j*step,b=a+step;
      const k=i===0 ? j : n-1-j;
      const sill=floor+1.24+(side && stairs ? (k-1)*.22 : 0);
      rect('yellow',a,b,floor+.19,sill);
      rect('white',a,b,sill,sill+.11);
      if(side && stairs) {
        const c=(a+b)/2;
        for(const [u,v] of [[a,c],[c,b]]) {
          rect('white',u,u+.08,sill+.11,floor+2.56);
          rect('white',v-.08,v,sill+.11,floor+2.56);
          f.recess('glass','iron',u+.08,v-.08,sill+.11,floor+2.56,.087);
        }
      } else {
        rect('white',a,a+.086,sill+.11,floor+2.56);
        rect('white',b-.086,b,sill+.11,floor+2.56);
        f.recess('glass','iron',a+.086,b-.086,sill+.11,floor+2.56,.09);
      }
    }
    rect('white',0,width,floor+2.56,floor+2.75);
    rect('iron',0,width,floor+2.75,floor+2.84);
    if(end && g.detail) {
      const [x,,z]=f.point(width/2,0,.063);
      g.ball('white',x,floor+.71,z,.14,.14,.14);
    }
  });
  const rim=plan.points[0];
  for(let i=0;i<rim.length;i++) {
    const ring=(j,t)=>{
      const [x,z]=rim[j%rim.length],c=at(0,0);
      return [x+(c[0]-x)*t,ceiling-.29+t*.29,z+(c[2]-z)*t];
    };
    triangle(g,'iron',ring(i,0),ring(i+1,0),ring(i,1));
    const under=j=>{const [x,z]=rim[j%rim.length];return [x,floor,z];};
    const [x,,z]=at(0,0);
    triangle(g,'iron',under(i+1),under(i),[x,floor,z]);
  }
}

function funicular(g,parts,h,style) {
  const low=-h*.48,run=style==='bica' ? 4.7 : 0;
  let lane=0;
  for(const p of parts) {
    const path=p.points[0].slice();
    if(p.role==='tunnel') {
      track(g,route(g.geographicElevation ? graded(path,p.id) : path,low,low+run));
      continue;
    }
    const uphill=([x,z])=>style==='gloria' ? x : -z;
    if(uphill(path[0])>uphill(path.at(-1))) path.reverse();
    const line=route(g.geographicElevation ? graded(path,p.id) : path,low+run,low+h-3.76);
    track(g,line);
    carriage(g,line,lane++===1,style);
  }
}

export const gloria=(g,p,h)=>funicular(g,p,h,'gloria');
export const bica=(g,p,h)=>funicular(g,p,h,'bica');
export const lavra=(g,p,h)=>funicular(g,p,h,'lavra');
