import { triangulatePolygon } from '../../buildings/polygon.js';
import { rampartSurveys } from './rampart-surveys.js';
import { masonry, pane, bay } from './frontages.js';
import { edgeFrame } from './civic.js';
import { shell, range, lights } from './w346-rebuilt.js';
import { windows } from './w346-public.js';
import { turned } from './w346-models.js';
import { block } from './survey-fronts.js';
import { crossAt } from './parish-fronts.js';
import { terrainLandmark } from './sites-geometry.js';
import { santana } from './w346-thatch.js';

const rock='basalt';
const masonrySet=[rock,'white','dark','tile'];

export const sites16={
  'farol-da-ribeirinha':[ribeirinha,['ruin','white','dark','red']],
  'forte-de-sao-bras-santa-maria':[santaMaria,masonrySet],
  'fortaleza-do-monte-brasil':[monteBrasil,[rock,'ruin','white'],{}, {basalt:0x544e49,ruin:0x756d5e}],
  'moinho-do-frade':[frade,[rock,'red','white','dark']],
  'furna-do-enxofre':[furna,masonrySet,{}, {dark:0x29414a}],
  'algar-do-carvao':[algar,masonrySet,{}, {dark:0x253d36}],
  'casas-de-santana':[santana,['white','blue','red','thatch']],
  'ponta-de-sao-lourenco':[sardinha,masonrySet,{}, {dark:0x69372a}],
};

const world=b=>b.face({at:(x,y,t)=>[x,y,-t]});

// The working beacon has a separate point and height datum from the
// ruined station. Keep the damaged walls open to the sky.
function ribeirinha(g,{parts:{main,tower}},entry,tier) {
  const b=masonry(g);
  const ring=main.rings[0];
  const height=i=>4.35+.46*Math.cos(i*2.7);
  for (let i=0;i<ring.length;i++) {
    const axis=edgeFrame(ring,i,i+1), w=axis.w/2;
    const f=b.face(axis), n=tier===2 ? 1 : Math.ceil(w/2.5);
    f.rect('ruin',-w,w,-2.14,.36);
    windows(f,-w,w,.36,3.54,n,tier,[2,8].includes(i)?[0]:[],i===2 || i===8,'ruin');
    // Close the backs of the exposed ruin wall at each broken end.
    for(const sign of [-1,1]) {
      const x=sign*w, z=sign*(w-.42), y=height(sign<0 ? i : (i+1)%ring.length);
      const points=[[x,-2.14],[z,-2.14,.4],[z,y,.4],[x,y]];
      f.quad('ruin',...(sign>0 ? points : points.reverse()));
    }
    const cuts=tier ? 1 : Math.ceil(w);
    const top=j=>height(i)+(height((i+1)%ring.length)-height(i))*j/cuts+
      (j && j<cuts ? .21*Math.sin(j*4.3) : 0);
    for(let j=0;j<cuts;j++) {
      const l=w*(2*j/cuts-1), r=w*(2*(j+1)/cuts-1), p=top(j), q=top(j+1);
      const a=j ? l : l+.42, c=j+1<cuts ? r : r-.42;
      f.quad('ruin',[l,3.54],[r,3.54],[r,q],[l,p]);
      f.quad('ruin',[l,p],[r,q],[c,q,.4],[a,p,.4]);
      f.quad('ruin',[c,-2.14,.4],[a,-2.14,.4],[a,p,.4],[c,q,.4]);
    }
  }
  // Truncated square light tower on the solid cross-wing, clear of the
  // two open notches in the H plan. The coping breaks across the corners.
  const corners=[[-2.63,2.4],[2.5,2.4],[2.5,-2.7],[-2.63,-2.7]];
  for(let i=0;i<4;i++) {
    const axis=edgeFrame(corners,i,i+1), w=axis.w/2, f=b.face(axis);
    f.rect('ruin',-w,w,-.78,.44);
    windows(f,-w,w,.44,5.25,1,tier,i===0?[0]:[],true,'ruin');
    f.rect('ruin',-w,w,5.25,5.6);
    const a=8.13+.61*Math.sin(i*3.86), c=8.13+.61*Math.sin(((i+1)%4)*3.86);
    f.quad('white',[-w,5.6],[w,5.6],[w,c],[-w,a]);
    f.quad('ruin',[-w,a],[w,c],[w-.44,c,.44],[-w+.44,a,.44]);
    f.quad('ruin',[w-.44,-.78,.44],[-w+.44,-.78,.44],[-w+.44,a,.44],[w-.44,c,.44]);
  }
  const [x,z,y]=tower.center;
  turned(b,x,z,[12,8,6][tier],[[y-.32,.38],[y+.21,.38,'ruin'],[y+.21,.19,'white'],
    [y+4.46,.17,'white'],[y+4.56,.39,'red'],[y+4.9,.32,'red'],[y+entry.heightM,0,'red']]);
  b.finish();
}

// Sweep a battered cross-section along the original graded polyline.
// Each vertex shares a bisector with both neighbours. Limiting its
// length to the original half width avoids spikes at the salient angles.
function rampart(b,{path,width:w,bases},height,tier,trim,outside) {
  const f=world(b);
  const normals=path.slice(1).map(([x,z],i)=>{
    const dx=x-path[i][0], dz=z-path[i][1], d=Math.hypot(dx,dz);
    return [-dz/d,dx/d];
  });
  const ends=path.map(([x,z,y],i)=>{
    const a=normals[i-1]??normals[i], c=normals[i]??normals[i-1];
    const nx=a[0]+c[0], nz=a[1]+c[1], d=Math.hypot(nx,nz)||1;
    return (side,h)=>[x+w*side*nx/d,y+h-.6,z+w*side*nz/d];
  });
  for(let i=1;i<path.length;i++) {
    const p=ends[i-1], q=ends[i];
    const length=Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]);
    const high=height-(tier===0 ? .92 : 0);
    const ridge=tier===2 && path.length>2;
    const cordon=tier===0 || (tier===1 && (path.length===2 || i>25));
    const crown=cordon ? high-.37 : high;
    // The distant coastal scarps share a narrow ridge. Keep the cap
    // on the landward approach, where its plan silhouette is visible.
    const start=ridge ? (i>49 ? .64 : 0) : tier===2 ? .78 : .8;
    const end=ridge ? (i>=49 ? .64 : 0) : start;
    const l=bases[i-1];
    const apex=(at,w,s)=>at(s*w,crown);
    for(const side of [-1,1]) {
      const bottom=l[side>0?1:0];
      const low=p(side,0), foot=q(side,0), A=apex(p,start,side), B=apex(q,end,side);
      const outline=[...bottom,[1,B[1]],[0,A[1]]];
      const polygon=triangulatePolygon(outline);
      if(!polygon) throw Error('Invalid surveyed rampart section');
      const vertices=polygon.points.map(([t,h])=>{
        const isCrown=t===0 && h===A[1] || t===1 && h===B[1];
        const from=isCrown?A:low,to=isCrown?B:foot;
        return [from[0]+t*(to[0]-from[0]),h,from[2]+t*(to[2]-from[2])];
      });
      for(let j=0;j<polygon.indices.length;j+=3) {
        const [a,c,d]=polygon.indices.slice(j,j+3).map(k=>vertices[k]);
        if(side>0) f.triangle(rock,a,c,d);
        else f.triangle(rock,a,d,c);
      }
      if(cordon) {
        const R=q(side*end,high), L=p(side*start,high);
        if(side>0) f.quad('white',A,B,R,L);
        else f.quad('white',B,A,L,R);
      }
    }
    const cap=(at,t,half,reverse)=>{
      const A=at(1,0), B=at(-1,0);
      A[1]=l[1].at(t)[1]; B[1]=l[0].at(t)[1];
      const panel=[A,B,at(-half,high),at(half,high)];
      if(half===0) {
        if(reverse) f.triangle(rock,B,A,panel[2]);
        else f.triangle(rock,A,B,panel[2]);
      } else f.quad(rock,...(reverse?panel.reverse():panel));
    };
    if(i===1) cap(p,0,start,false);
    if(i===path.length-1) cap(q,-1,end,true);
    if(start>0) f.quad(trim,p(start,high),q(end,high),q(-end,high),p(-start,high));
    else if(end>0) f.triangle(trim,p(0,high),q(end,high),q(-end,high));

    if (tier) continue;
    const count=Math.max(1,Math.round(length/6));
    // Keep the parapet returns in the same strip as the sloping wall.
    const point=(t,s,y)=>p(s,y).map((v,k)=>v*(1-t)+q(s,y)[k]*t);
    for(let j=0;j<count;j++) {
      const a=j/count, c=(j+.76)/count;
      // Leave the inner half of the same stone deck clear for the wall-walk.
      const outer=outside===1 ? .8 : -.24, inner=outside===1 ? .24 : -.8;
      const A=point(a,outer,high), B=point(c,outer,high), C=point(c,inner,high), D=point(a,inner,high);
      const lift=([x,y,z])=>[x,y+.92,z];
      for (const [l,r] of [[A,B],[B,C],[C,D],[D,A]]) f.quad(rock,l,r,lift(r),lift(l));
      f.quad(trim,lift(A),lift(B),lift(C),lift(D));
    }
  }
}

function monteBrasil(g,_layout,entry,tier) {
  const b=masonry(g);
  rampart(b,rampartSurveys[entry.id][tier?1:0],entry.heightM,tier,'ruin',1);
  b.finish();
}

function santaMaria(g,{parts:[,,chapel,memorial]},entry,tier) {
  const b=masonry(g), base=chapel.y, eave=base+4.48;
  shell(b,chapel,base-1.6,eave,'tile',(f,i,w,y,h)=>{
    f.rect(rock,-w,w,y,base+.32);
    f.rect(rock,-w,w,h-.27,h);
    if(i===0 || i===5) windows(f,-w,w,base+.32,h-.27,i===0?1:3,tier,[i===0?0:1],true);
    else if(tier===2) f.rect('white',-w,w,base+.32,h-.27);
    else windows(f,-w,w,base+.32,h-.27,Math.ceil(w/3),tier);
  });
  range(b,chapel,1,-10.94,10.94,.18,6.83,eave,base+entry.heightM);
  range(b,chapel,3,-3.6,3.6,.18,5.39,eave,base+5.68);
  const axis=edgeFrame(chapel.rings[0],0,1);
  crossAt(b.face({at:(x,y,t)=>axis.at(x,y,t-1.54)}),rock,0,base+4.75,1.43);
  rampart(b,rampartSurveys[entry.id][tier?1:0],3.55,tier,'white',-1);
  const {x,z,y}=memorial;
  turned(b,x,z,tier?8:12,[[y-.42,.98],[y+.37,.98,rock],[y+.37,.47,'white'],
    [y+3.46,.26,'white'],[y+3.56,.38,rock],[y+3.96,0,rock]]);
  b.finish();
}

function frade(g,{parts:[part]},entry,tier) {
  const b=masonry(g);
  shell(b,part,-.57,2.1,rock,(f,i,w,y,h)=>{
    if (i===0) {
      f.rect('white',-w,w,y,.12);
      f.rect('white',-w,-.52,.12,h);
      f.rect('white',.52,w,.12,h);
      pane(f,-.52,.52,.12,h,tier ? .06 : .28,rock,!tier,true);
    } else {
      f.rect(rock,-w,w,y,1.83);
      f.rect('white',-w,w,1.83,h);
    }
  });
  const n=[24,16,8][tier];
  turned(b,0,0,n,[[2.1,1.7],[2.46,1.7,'red'],[2.54,1.52,'white'],
    [7.28,1.28,'red'],[7.45,1.56,'dark'],[7.82,1.61,'red'],
    [9.56,1.06,'red'],[entry.heightM,0,'red']]);
  // The mapped mill excludes the swept field outside the drum.
  // Keep the four lattice sails inside it and embedded in the shaft.
  const hub=6.01, front=b.face({at:(x,y,t)=>[x,y,1.98+t]});
  block(front,'dark',-.21,.21,hub-.21,hub+.21,1);
  front.quad('dark',[-.21,hub-.21,1],[.21,hub-.21,1],[.21,hub-.21],[-.21,hub-.21]);
  for(let i=0;i<4;i++) {
    const a=i*Math.PI/2+.786, c=Math.cos(a), s=Math.sin(a);
    const f=b.face({at:(u,v,t)=>[c*u-s*v,hub+s*u+c*v,1.91+t]});
    block(f,'white',.12,2.68,-.08,.08,.14);
    f.quad('white',[.12,-.08,.14],[2.68,-.08,.14],[2.68,-.08],[.12,-.08]);
    block(f,'white',.68,2.68,.54,.6,.095);
    const ribs=[7,4,2][tier];
    for(let k=0;k<ribs;k++) {
      const u=.68+1.93*k/(ribs-1);
      block(f,'white',u,u+.07,.08,.54,.095);
    }
  }
  b.finish();
}

// The Graciosa centre is above the shaft. Its public elevation follows
// two nearly collinear edges with both window ends set back from the join.
function furna(g,{parts:[shaft,visitor]},entry,tier) {
  const b=masonry(g), y=visitor.y, top=y+visitor.height;
  shell(b,visitor,y-1.6,top,rock,(f,i,w,base,h)=>{
    f.rect(rock,-w,w,base,y+.47);
    f.rect('white',-w,w,h-.71,h);
    if(w<1 || (tier===2 && i===2)) f.rect('white',-w,w,y+.47,h-.71);
    else lights(f,w,y+.47,h-.71,tier===2 ? 1 : Math.ceil(w/1.76),tier ? 0 : .32);
  });
  b.finish();
  // Keep the 37 m vertical measurement independent of the uphill centre.
  const t=masonry(g), f=world(t), n=[32,20,12][tier];
  const high=shaft.y+2.9, low=high-entry.heightM;
  const point=(angle,r,h)=>[shaft.x+r*Math.cos(angle),h,shaft.z-r*Math.sin(angle)];
  for(let j=0;j<n;j++) {
    const a=j*2*Math.PI/n,c=(j+1)*2*Math.PI/n;
    const profile=[[3.71,low],[3.71,high-.48],[4,high-.48],[4,high],[3.02,high],[3.02,low]];
    for(let k=1;k<profile.length;k++) {
      const [r,p]=profile[k-1], [s,q]=profile[k];
      f.quad(rock,point(a,r,p),point(c,r,p),point(c,s,q),point(a,s,q));
    }
  }
  if (tier<2) {
    // Radial treads extend into the inner wall and share their risers.
    const count=tier || g.detail<2 ? 61 : 183;
    const rise=(entry.heightM-1.15)/count;
    for(let j=0;j<count;j++) {
      const a=j*12*Math.PI/count,c=(j+1)*12*Math.PI/count,y=low+(j+1)*rise;
      f.quad('white',point(a,3.27,y),point(c,3.27,y),point(c,1.16,y),point(a,1.16,y));
      f.quad('white',point(a,3.27,y-rise),point(a,3.27,y),point(a,1.16,y),point(a,1.16,y-rise));
    }
  }
  t.finish();
}

// A narrow stone curb with a continuous cap around the original
// volcanic opening. The same rail posts meet both horizontal surfaces.
function algar(g,{parts:[part,,shaft]},entry,tier) {
  const b=masonry(g);
  shell(b,part,-1.34,3.87,'tile',(f,i,w,y,h)=>{
    f.rect(rock,-w,w,y,.46);
    f.rect(rock,-w,w,3.6,h);
    if (i===1 || i===2) windows(f,-w,w,.46,3.6,2,tier,i===1?[1]:[],true);
    else if (tier===2) f.rect('white',-w,w,.46,3.6);
    else windows(f,-w,w,.46,3.6,Math.ceil(w/2.5),tier);
  });
  range(b,part,0,-3.12,3.12,.18,11.63,3.87,entry.heightM);
  const f=world(b), y=shaft.y, n=[36,18,12][tier];
  const p=(j,d,h)=>{
    const a=j*2*Math.PI/n,r=5.7+.59*Math.sin(a*3)+d;
    return [shaft.x+r*Math.cos(a),y+h,shaft.z-r*Math.sin(a)];
  };
  for(let j=0;j<n;j++) {
    for(const [a,c,l,h,m] of [[-.31,.31,-.65,.43,rock],[-.09,.09,1.24,1.35,'white']]) {
      f.quad(m,p(j,c,l),p(j+1,c,l),p(j+1,c,h),p(j,c,h));
      f.quad(m,p(j+1,a,l),p(j,a,l),p(j,a,h),p(j+1,a,h));
      f.quad(m,p(j,c,h),p(j+1,c,h),p(j+1,a,h),p(j,a,h));
    }
    const [x,,z]=p(j,0,0);
    turned(b,x,z,4,[[y+.43,.08],[y+1.26,.08,'white']]);
  }
  b.finish();
}

function sardinha(g,layout,entry,tier) {
  const [part,view,quay]=layout.parts, b=masonry(g);
  shell(b,part,-.68,3.35,'tile',(f,i,w,y,h)=>{
    f.rect(rock,-w,w,y,.31);
    f.rect('white',-w,w,h-.21,h);
    if (w<1.1 || (tier===2 && i!==6)) return f.rect(rock,-w,w,.31,h-.21);
    const n=i===6 ? 3 : Math.ceil(w/2.5);
    for(let j=0;j<n;j++)
      bay(f,{wall:rock,stone:'white'},w*(2*j/n-1),w*(2*(j+1)/n-1),.31,h-.21,i===6 && j===1,!tier,!tier,false);
  });
  range(b,part,2,-9.41,9.41,.06,6.6,3.35,entry.heightM);
  range(b,part,6,-3.71,3.71,.1,2.13,3.35,4.27);
  for (const x of [-6.4,6.4]) {
    const f=b.face({at:(u,y,t)=>[u,y,1.38+t]});
    block(f,'white',x-.39,x+.39,3.35,4.83,.78);
    block(f,rock,x-.46,x+.46,4.83,5.08,.92);
  }
  shell(b,quay,quay.y-.44,quay.y+.24,rock,(f,i,w,y,h)=>f.rect(rock,-w,w,y,h));
  const n=tier ? 6 : 12;
  const path=Array.from({length:n+1},(_,i)=>{
    const a=(i/n-.5)*Math.PI*.94;
    return [view.x+2.35*Math.cos(a),view.z+2.35*Math.sin(a),view.y];
  });
  for (let j=0;j<n;j++) {
    const axis=edgeFrame(path,j,j+1), w=axis.w/2;
    block(b.face(axis),rock,-w,w,view.y+.76,view.y+.87,.08);
  }
  for(const [x,z,y] of path) turned(b,x,z,5,[[y-.21,.07],[y+.82,.07,rock]]);
  b.finish();
  terrainLandmark(g,layout,entry,tier===0 && g.detail>=2 ? 1 : 0);
}
