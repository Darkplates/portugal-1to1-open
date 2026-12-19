import { bounds, quad, series, triangle } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { soffit } from './wave4-geometry.js';
import { recessedCourse } from './w342-relief.js';

// The stepped zinc roof is inset from the wing contour, including the
// clipped corner facing the central drum.
function pavilion(g,p) {
  const ring=p.points[0], b=bounds(ring);
  walls(g,p,({w,rect,bays})=>{
    rect('concrete',0,w,4.65,5.48);
    rect('blueSteel',0,w,5.48,6.51);
    rect('silver',0,w,6.51,6.88);
    rect('white',0,w,6.88,8.05);
    for (const y of [8.05,11.24]) {
      bays('white','blueSteel','silver',y,y+2.35,2.77,.27,.25,1);
      rect('white',0,w,y+2.35,y+3.19);
    }
    rect('blueSteel',0,w,14.43,14.82);
    rect('white',0,w,14.82,17.13);
    rect('silver',0,w,17.13,17.55);
  });
  soffit(g,p,'concrete',4.65);
  const at=(i,t,h)=>{
    const [x,z]=ring[i];
    return [b.x+t*(x-b.x),h,b.z+t*(z-b.z)];
  };
  ring.forEach((_,i)=>{
    const j=(i+1)%ring.length;
    quad(g,'silver',at(i,1,17.55),at(j,1,17.55),at(j,.82,17.55),at(i,.82,17.55));
    quad(g,'blueSteel',at(i,.82,17.55),at(j,.82,17.55),at(j,.77,18.23),at(i,.77,18.23));
    triangle(g,'silver',at(i,.77,18.23),at(j,.77,18.23),[b.x,18.23,b.z]);
  });
}

function walkway(g,p) {
  roof(g,p,'blueSteel',4.1);
  soffit(g,p,'concrete',3.4);
  walls(g,p,({w,rect})=>{
    rect('concrete',0,w,3.4,3.87);
    rect('blueSteel',0,w,3.87,4.1);
  });
  for (const z of series(11,39,13)) {
    for (const x of [-2.64,1.66]) g.cylinder('concrete',x,0,z,.35,3.4,8);
    g.box('concrete',-.49,3.04,z,6.12,.36,.83);
  }
  for (const x of [-3.21,2.36]) {
    const n=g.detail ? 66 : 22;
    for (const z of series(n+1,36,136/n)) g.box('silver',x,4.1,z,.1,1.09,.1);
    for (const y of g.detail ? [4.57,5.07] : [5.07]) g.box('blueSteel',x,y,104,.14,.12,136.12);
  }
}

export function oceanario(g,[core,drum,...rest],h) {
  // Core rings 1 and 2 repeat the separately surveyed extension and bridge.
  const entrance={points:[core.points[0]]}, deck={points:[core.points[3]]};
  const wings=rest.slice(0,4), [bridge,sea]=rest.slice(4);
  roof(g,deck,'concrete',4.65);
  soffit(g,deck,'concrete',3.1);
  walls(g,deck,({rect,w})=>{
    rect('concrete',0,w,3.1,4.26);
    rect('blueSteel',0,w,4.26,4.65);
  });
  for (const x of [-31,-15.5,0,15.5,31]) for (const z of [-29,-14.5,0,14.5,29]) {
    g.cylinder('concrete',x,0,z,.58,3.1,8);
  }
  for (const p of wings) pavilion(g,p);
  walls(g,drum,({w,rect,bays})=>{
    rect('blueSteel',0,w,4.65,15.87);
    rect('silver',0,w,15.87,16.26);
    bays('blueSteel','white','silver',16.26,20.56,2.2,.41,.26,1);
    rect('silver',0,w,20.56,21.04);
    rect('blueSteel',0,w,21.04,h-.43);
    rect('silver',0,w,h-.43,h);
  });
  roof(g,drum,'silver',h);
  walkway(g,bridge);
  for (const p of [entrance,sea]) {
    const tall=p===sea, top=tall ? 12.9 : 9.6;
    roof(g,p,'silver',top);
    soffit(g,p,'concrete',3.1);
    walls(g,p,({w,rect,bays})=>{
      rect('concrete',0,w,3.1,4.16);
      bays('silver','blueSteel','white',4.16,7.56,4.45,.81,.41,3);
      rect('white',0,w,7.56,8.07);
      if (tall) bays('white','blueSteel','white',8.07,12.12,2.34,.34,.3,1);
      rect('white',0,w,tall ? 12.12 : 8.07,top-.24);
      rect('silver',0,w,top-.24,top);
    });
  }
  for (const z of series(8,99,11.5)) {
    for (const x of [16.5,22.4]) g.cylinder('concrete',x,0,z,.47,3.1,8);
  }
  for (const x of [-5,6,19]) for (const z of [194,201]) g.cylinder('concrete',x,0,z,.48,3.1,8);
}

// Low relief in the entrance piers, cut back from the survey line.
// Three folded waves return to the backing at both ends.
function relief(g,face,x) {
  const {point,recess}=face;
  recess('concrete','white',x-1.6,x+1.6,5.43,14.8,.6);
  if (!g.detail) return;
  for (const y of [7,10,13]) {
    const p=(j,offset,d)=>point(x-1.47+j*2.94/16,y+.48*Math.sin(j*Math.PI/6)+offset,d);
    for (let j=0;j<16;j++) for (const sign of [-1,1]) {
      const strip=[p(j,0,.03),p(j+1,0,.03),p(j+1,sign*.59,.6),p(j,sign*.59,.6)];
      quad(g,'white',...(sign>0 ? strip : strip.reverse()));
    }
  }
}

export function warehouse(g,[p],h) {
  const base=g.geographicElevation ? Math.min(...p.vertexGround)-.35 : 0;
  roof(g,p,'concrete',17.55);
  walls(g,p,face=>{
    const {w,i,rect,recess,point}=face;
    const front=i===1, centre=w/2;
    rect('concrete',0,w,base,.29);
    const count=Math.floor(w/4.9);
    const step=w/Math.max(1,count);
    if (!count) return rect('white',0,w,.29,17.55);
    for (let j=0;j<count;j++) {
      const a=j*step,b=a+step,x=(a+b)/2;
      if (front && (j===2 || j===count-3)) {
        rect('white',a,b,.29,5.43);
        rect('white',a,x-1.6,5.43,14.8);
        relief(g,face,x);
        rect('white',x+1.6,b,5.43,14.8);
        rect('white',a,b,14.8,h);
        for (const u of [a,b]) {
          const side=[point(u,17.55),point(u,17.55,1.66),point(u,h,1.66),point(u,h)];
          quad(g,'white',...(u===a ? side : side.reverse()));
        }
        quad(g,'white',point(a,h),point(b,h),point(b,h,1.66),point(a,h,1.66));
        quad(g,'white',point(b,17.55,1.66),point(a,17.55,1.66),point(a,h,1.66),point(b,h,1.66));
        continue;
      }
      const entry=front && Math.abs(x-centre)<step*1.6;
      if (!entry) {
        rect('concrete',a,b,.29,2.12);
        rect('white',a,x-.86,2.12,4.14);
        recess('dark','white',x-.86,x+.86,2.12,4.14,.72,1);
        rect('white',x+.86,b,2.12,4.14);
        rect('white',a,b,4.14,5.17);
      }
      let last=5.17;
      for (const [y,size] of [[6.1,2.3],[10.3,2.3],[14.2,1.6]]) {
        rect('concrete',a,b,last,y);
        rect('white',a,x-.79,y,y+size);
        recess('dark','white',x-.79,x+.79,y,y+size,.8,1);
        rect('white',x+.79,b,y,y+size);
        rect('white',a,b,y+size,y+size+.28);
        last=y+size+.28;
      }
      rect('concrete',a,b,last,17.18);
      rect('white',a,b,17.18,17.55);
    }
    if (front) {
      const a=centre-1.5*step,b=w-a;
      recess('dark','oxidized',a,b,.29,4.61,3.1,16);
      if (g.detail) {
        const entryFace={w:b-a,point:(u,y,d=0)=>point(a+u,y,d),rect:(key,u,v,y,h,d=0)=>rect(key,a+u,a+v,y,h,d)};
        recessedCourse(g,entryFace,{wall:'oxidized',lining:'oxidized',sill:4.61,head:5.17,margin:.5,depth:.35});
      } else rect('oxidized',a,b,4.61,5.17);
    }
  });
  if (g.detail) {
    // Concrete cold-store vents with oxidized caps behind the river front.
    const ring=p.points[0], [x,z]=ring[1], [u,v]=ring[2];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [.3,.5,.7]) {
      const mx=x+c*len*t+s*3, mz=z+s*len*t-c*3, a=.55, b=.68, y0=17.55, y1=18.55, y2=18.8;
      quad(g,'concrete',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'concrete',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'concrete',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'concrete',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'oxidized',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'oxidized',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'oxidized',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'oxidized',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-b,y2,mz+b],[mx-b,y2,mz-b]);
      quad(g,'oxidized',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz-b]);
    }
  }
}
