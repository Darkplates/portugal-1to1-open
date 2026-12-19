import { triangulatePolygon } from '../../buildings/polygon.js';
import { Masonry, distance } from './w240-masonry.js';
import { Face, rectangle, arched } from './w345-faces.js';
import { frame } from './w345-dedicated.js';
import { axes, baseOf, splitRidge } from './wave4-geometry.js';

export const siteDetail='R21 site';
const sides=[-1,1];

function finish(m){
  const children=m.builder.group.children,start=children.length;
  m.finish();
  for(let i=start;i<children.length;i++)children[i].name=siteDetail;
}

// Keep the glazed returns between concrete fins. All mullions project
// from the back of a real opening and stop inside the surveyed wall.
export function penecoLift(g,part,tier){
  const m=new Masonry(g),ring=part.rings[0];
  const base=-12.1;
  ring.forEach((a,i)=>{
    const f=new Face(m,a,ring[(i+1)%ring.length],base,15.46);
    if(f.w>2){
      const large=f.w>3, w=f.w-(large?1.14:.58),x=f.w/2;
      const path=rectangle(x-w/2,-8.13,w,19.84);
      f.opening([[path,0],[path,.32,'concrete']],'glass');
      if(tier!==2){
        for(let j=1;j<=5;j++)f.bar('dark',x-w/2,-8.13+j*3.25,w,.18,.32,.035);
        if(large&&!tier)f.bar('dark',x-.09,-8.13,.18,19.84,.32,.02);
      }
      for(const y of [-12.04,12.16]){
        const gate=rectangle(x-.78,y,1.56,2.7);
        f.opening([[gate,0],[gate,.41,'concrete']],'dark');
        if(!tier)f.bar('glass',x-.64,y+.35,1.28,1.96,.41,.25);
      }
    }
    f.finish('concrete');
  });
  m.solid('dark',ring,()=>15.46,15.64);
  m.solid('concrete',ring,()=>15.64,15.9);
  finish(m);
}

// Intersect the actual roof triangles with the ridge, including the
// short returns of the stepped houses. Batch all 17 roofs together.
function gable(m,part,top,rise){
  const f=axes(part),ring=part.rings[0];
  const {points,indices}=triangulatePolygon(ring.flatMap(([x,z])=>[x,z]));
  const offset=([x,z])=>(x-f.x)*Math.sin(f.yaw)+(z-f.z)*Math.cos(f.yaw);
  const height=p=>top+rise*Math.max(0,1-Math.abs(offset(p))*2/f.d);
  const vertex=p=>[p[0],height(p),p[1]];
  for(let i=0;i<indices.length;i+=3){
    const tri=indices.slice(i,i+3).map(j=>points[j]);
    for(const sign of sides){
      const poly=splitRidge(tri,sign,offset).map(vertex);
      for(let j=2;j<poly.length;j++)m.triangle('tile',poly[0],poly[j],poly[j-1]);
    }
  }
  ring.forEach((a,i)=>{
    const b=ring[(i+1)%ring.length],u=offset(a),v=offset(b);
    const edge=[a];
    if(u*v<0)edge.push(a.map((x,k)=>x+(b[k]-x)*u/(u-v)));
    edge.push(b);
    for(let j=1;j<edge.length;j++){
      const l=edge[j-1],r=edge[j];
      m.quad('white',[l[0],top,l[1]],[r[0],top,r[1]],vertex(r),vertex(l));
    }
  });
}

function opening(f,u,y,w,h,door,balcony,tier){
  const path=door?arched(u,y,w/2,h-.43,.43,tier?3:6):rectangle(u-w/2,y,w,h);
  const d=balcony ? .62 : .35;
  const inner=path.map(([a,b])=>[u+(a-u)*.84,y+.1+(b-y)*.91]);
  f.opening([[path,0],[inner,.09,'lioz'],[inner,d,'white']],'dark');
  if(balcony){
    f.bar('lioz',u-w*.41,y+.11,w*.82,.17,d,.01);
    f.bar('dark',u-w*.41,y+.83,w*.82,.1,d,.04);
    if(!tier)for(let j=-2;j<=2;j++)f.bar('lioz',u+j*w*.16-.045,y+.28,.09,.55,.16,.07);
  }else if(!tier&&!door&&f.w>5)f.bar('white',u-.049,y+.1,.098,h*.91,d,.1);
}

export function coveHouse(m,index,name,part,[tx,tz],tier){
  const tall=name==='west3'||name==='west4';
  const floors=tall?3:2,y=part.center[2],base=baseOf(part);
  const top=y+(tall?8.35:5.8+(index%3)*.48),rise=tall?1.2:1.6;
  const ring=part.rings[0];
  const edges=ring.map((a,i)=>{
    const b=ring[(i+1)%ring.length],w=distance(a,b);
    const score=((tx-a[0])*(a[1]-b[1])+(tz-a[1])*(b[0]-a[0]))/w;
    return {a,b,w,score};
  });
  const front=edges.filter(e=>e.w>3.1).sort((a,b)=>b.score-a.score)[0];
  for(const edge of edges){
    const {a,b,w,score}=edge;
    const f=new Face(m,a,b,base,top);
    if(tier<2&&w>3.1&&(edge===front||score>0)){
      const n=Math.max(1,Math.floor(w/3.06));
      for(let j=0;j<n;j++){
        const u=w*(j+.5)/n;
        for(let k=0;k<floors;k++){
          const door=k===0&&edge===front&&j===Math.floor(n/2);
          const balcony=k>0&&edge===front&&j%2===0;
          opening(f,u,y+k*2.65+(door ? .04 : balcony ? .24 : .68),
            door?1.86:balcony?2.16:1.17,door?2.33:balcony?2.02:1.48,door,balcony,tier);
        }
      }
    }
    f.finish('white');
  }
  gable(m,part,top,rise);
  if(!front)return;
  const {rect,w}=frame(front.a,front.b),u=w*.57;
  const shaft=rect(u-.29,u+.29,.86,1.44),cap=rect(u-.4,u+.4,.75,1.55);
  const crown=top+.31*rise+1.12;
  m.solid('white',shaft,()=>top,crown-.19);
  m.solid('lioz',cap,()=>crown-.19,crown);
}

export function carvoeiro(g,parts,tier){
  const m=new Masonry(g);
  const houses=Object.entries(parts).filter(([name])=>name!=='beach');
  for(const [index,[name,part]] of houses.entries()){
    coveHouse(m,index,name,part,parts.beach.center,tier);
  }
  finish(m);
}

// Sagres has 48 radii. Each row of cobbles widens towards the rim.
// The centre collar and spokes sit directly on the existing disk.
export function windRose(g,center,y){
  const m=new Masonry(g),n=48,angle=2*Math.PI/n;
  const point=(a,r)=>[center.x+r*Math.cos(a),center.z+r*Math.sin(a)];
  for(let i=0;i<n;i++){
    const a=angle*i;
    m.course('granite',point(a,1.64),point(a+angle,1.64),point(a,1.08),point(a+angle,1.08),
      y+.01,y+.01,y+.24,y+.24);
    const count=g.detail>=2?5:2;
    for(let k=0;k<count;k++){
      const lo=1.64+k*19.24/count,hi=lo+19.24/count-.035;
      const half=i%6===0 ? .033 : .019;
      const course=[point(a-half,lo),point(a-half,hi),point(a+half,hi),point(a+half,lo)];
      m.solid('granite',course,()=>y+.01,y+.16+.036*((k+3*i)%4));
    }
  }
  finish(m);
}

const rect=(x,z,w,d)=>[[x-w/2,z+d/2],[x+w/2,z+d/2],[x+w/2,z-d/2],[x-w/2,z-d/2]];

// Use the same triangle interpolation as the landmark paving or
// parade deck. The small buried toe accommodates the streamed surface.
function paving(part,grade){
  const trace=part.rings[0];
  const {points,indices}=triangulatePolygon(trace.map(([x,z])=>[x,z]));
  const ys=points.map(([x,z])=>grade(trace.find(p=>p[0]===x&&p[1]===z)[2]));
  return ([x,z])=>{
    for(let i=0;i<indices.length;i+=3){
      const [a,b,c]=indices.slice(i,i+3);
      const [u,v]=points[a],[r,s]=points[b],[j,k]=points[c];
      const det=(r-u)*(k-v)-(j-u)*(s-v);
      if(Math.abs(det)<1e-8)continue;
      const l=((x-u)*(k-v)-(z-v)*(j-u))/det;
      const h=((r-u)*(z-v)-(s-v)*(x-u))/det;
      if(l>=-1e-6&&h>=-1e-6&&l+h<=1.000001)return ys[a]+l*(ys[b]-ys[a])+h*(ys[c]-ys[a]);
    }
    throw Error('Furniture outside its plaza');
  };
}

function lamp(m,x,z,floor,stone,tier,height){
  const y=floor([x,z]),top=y+height;
  const pad=(mat,w,b,t)=>m.solid(mat,rect(x,z,w,w),()=>b,t);
  m.solid(stone,rect(x,z,.54,.54),p=>floor(p)-.08,y+.47);
  pad('dark',.15,y+.47,top-.82);
  pad('dark',.58,top-.82,top-.71);
  pad(stone,.43,top-.71,top-.19);
  pad('dark',.65,top-.19,top);
  if(!tier)for(const d of sides)for(const s of sides)
    m.solid('dark',rect(x+d*.217,z+s*.217,.056,.056),()=>top-.71,top-.19);
}

function bench(m,x,z,floor,stone,vertical=false){
  const y=floor([x,z]);
  const plan=(w,d)=>rect(x,z,vertical?d:w,vertical?w:d);
  m.solid(stone,plan(2.84,.56),p=>floor(p)-.1,y+.38);
  m.solid('dark',plan(3.13,.77),()=>y+.38,y+.51);
}

export function plaza(g,part,site,tier){
  if(tier===2)return;
  const m=new Masonry(g),floor=paving(part,y=>y+.015);
  if(site==='Lagos'){
    for(const x of [-16,14]){
      for(const z of [21.5,36.5])lamp(m,x,z,floor,'townOchre',tier,4.35);
      for(const z of [25.2,32.8])bench(m,x,z,floor,'townOchre',true);
    }
  }else if(site==='Elvas'){
    // Keep the checkerboard and the pedestrian axis open. Short
    // fixtures follow the lower perimeter below the former cathedral.
    for(const [x,z] of [[-39,4],[-39,14],[-25,14],[-25,-8],[-14,-13],[-12,12]]){
      lamp(m,x,z,floor,'granite',tier,3.55);
    }
    for(const x of [-35,-29,-19])bench(m,x,14.4,floor,'granite');
  }else{
    // Stone fan on the public approach to the memorial. Each
    // tread grows out of its own grade and leaves the axis clear.
    for(const s of sides)for(let k=0;k<3;k++){
      const x=-8.13+s*(4.23+k*.73);
      const ring=rect(x,25.2,.73,7.8-k*.48);
      const y=Math.max(...ring.map(floor))+.15+.15*k;
      m.solid('lioz',ring,p=>floor(p)-.15,y);
      if(!tier)m.solid('dark',rect(x-s*.31,25.2,.085,7.72-k*.48),()=>y,y+.025);
    }
    for(const x of [-18,3])for(const z of [15,33])lamp(m,x,z,floor,'lioz',tier,4.42);
  }
  finish(m);
}

export function parade(g,court,grade,tier){
  if(tier===2)return;
  const m=new Masonry(g),floor=paving(court,y=>Math.max(grade,y)+.13);
  const r=court.rings[0];
  for(const i of [13,14,15,17,18,19]){
    const {w,rect}=frame(r[i],r[i+1]);
    const length=w-.84;
    const ring=rect(.42,w-.42,1.05,1.65);
    const y=Math.max(...ring.map(floor))+.45;
    m.solid('sandstone',ring,p=>floor(p)-.08,y);
    m.solid('lioz',rect(.32,w-.32,.93,1.77),()=>y,y+.14);
    if(!tier)for(const x of [.55,length+.29]){
      m.solid('sandstone',rect(x-.15,x+.15,1,1.7),()=>y+.14,y+.35);
    }
  }
  finish(m);
}
