import { triangulatePolygon } from '../../buildings/polygon.js';
import { mulberry32, hash32 } from '../../../shared/hash.js';
import { Masonry, distance, inset, ordered } from './w240-masonry.js';
import { Face, rectangle, arched } from './w345-faces.js';
import { frame, roof } from './w345-dedicated.js';
import { axes, position } from './wave4-geometry.js';
import { insideRing } from '../ilhas/mesh.js';

const sides=[-1,1];
const stone='evoraAshlar';

// Retain the survey's segment breaks and crest. A common pier line
// supports the stacked openings even where the valley floor falls away.
export function aqueductPath(parts,elvas) {
  return elvas ? parts.main.rings[0].slice(25)
    : parts.main.rings[0].concat(parts.town.rings[0].slice(1));
}

function arcade(g,parts,tier,elvas) {
  const path=aqueductPath(parts,elvas),m=new Masonry(g);
  const crest=elvas?13.3:3.2, width=elvas?3.7:2.3, pitch=elvas?10.1:7.9;
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],{w,point,rect}=frame(a,b);
    if(w<.3)continue;
    const n=Math.max(1,Math.round(w/pitch)),span=w/n;
    const coping=width/2+.21;
    m.solid('granite',rect(0,w,-coping,coping),()=>crest-.49,crest-.17);
    for(const s of sides){
      const d=s*(width/2-.16);
      m.solid('sandstone',rect(0,w,d-.19,d+.19),()=>crest-.17,crest);
    }
    const at=(u,y,v)=>{const [x,z]=point(u,v);return [x,y,z];};
    for(let j=0;j<n;j++){
      const left=j*span,right=left+span;
      const base=Math.min(crest-1.2,a[2]+(b[2]-a[2])*(j+.5)/n-.54);
      const rows=elvas?Math.min(4,Math.max(1,Math.floor((crest-base)/7.2))):1;
      const step=(crest-.49-base)/rows;
      for(let k=0;k<rows;k++){
        const low=base+k*step, high=low+step, d=width/2+(rows-1-k)*.055;
        if(span<3.2||step<2.3){
          m.solid('sandstone',rect(left,right,-d,d),()=>low,high);
          continue;
        }
        const radius=span*(elvas ? .38 : .365),rise=Math.min(radius,step*.51);
        const spring=high-rise-Math.min(step*.21,.92);
        const centre=left+span/2,l=centre-radius,r=centre+radius;
        const cuts=[9,5,3][tier];
        // Spandrels, dressed intrados and springing blocks share vertices.
        for(const s of sides){
          const u=s<0?l:r,p=s<0?left:right;
          const face=(x,y,h)=>at(x,y,h*s);
          m.quad('sandstone',face(p,low,d),face(u,low,d),face(u,high,d),face(p,high,d));
          m.quad('sandstone',face(u,low,-d),face(p,low,-d),face(p,high,-d),face(u,high,-d));
          m.quad('granite',face(u,low,d),face(u,low,-d),face(u,spring,-d),face(u,spring,d));
          if(!tier) {
            const depth=d+.04;
            m.solid('granite',rect(Math.min(u,p),Math.max(u,p),-depth,depth),()=>spring-.22,spring+.07);
          }
        }
        let x=l,y=spring;
        for(let h=1;h<=cuts;h++){
          const t=Math.PI*h/cuts,u=centre-radius*Math.cos(t),v=spring+rise*Math.sin(t);
          m.quad('granite',at(x,y,-d),at(x,y,d),at(u,v,d),at(u,v,-d));
          for(const s of sides){
            const surface=(mat,bottom,top)=>{
              const p=[at(x,y+bottom,s*d),at(u,v+bottom,s*d),
                at(u,top===null?high:v+top,s*d),at(x,top===null?high:y+top,s*d)];
              m.quad(mat,...(s>0?p.toReversed():p));
            };
            const band=tier===2?0:Math.min(.46,high-spring-rise-.04);
            if(band)surface(!tier&&h%4===0?'sandstone':'granite',0,band);
            surface('sandstone',band,null);
          }
          x=u;y=v;
        }
        if(k&&tier<2)m.solid('granite',rect(left,right,-coping,coping),()=>low-.28,low+.02);
      }
    }
  }
  m.finish();
}

export const aguaDePrata=(g,parts,tier)=>arcade(g,parts,tier,false);
export const amoreira=(g,parts,tier)=>arcade(g,parts,tier,true);

function shell(m,rings,low,top) {
  const [outside,...holes]=rings.map(r=>r.flatMap(([x,z])=>[x,z]));
  const {points,indices}=triangulatePolygon(outside,holes);
  const cap=points.map(([x,z])=>[x,top,z]);
  for(let i=0;i<indices.length;i+=3)m.triangle(stone,cap[indices[i]],cap[indices[i+2]],cap[indices[i+1]]);
  for(const ring of rings)ring.forEach((a,i)=>{
    const b=ring[(i+1)%ring.length];
    m.quad(stone,[a[0],low,a[1]],[b[0],low,b[1]],[b[0],top,b[1]],[a[0],top,a[1]]);
  });
}

export function nave(m,tier){
  const ring=[[-20.6,27.39],[-6.6,27.39],[-6.6,-6.67],[-20.6,-6.67]];
  m.slab(stone,ring,23.4);
  ring.forEach((a,i)=>{
    const f=new Face(m,a,ring[(i+1)%4],3.3,23.4);
    if(tier<2&&i%2)for(let j=0;j<5;j++){
      const z=2.44+j*4.68,u=i===1?27.39-z:z+6.67;
      const shape=arched(u,16.59,1.08,3.54,1.32,tier?3:6);
      f.opening([[shape,0],[shape,.72,stone]],'dark');
      if(!tier)f.bar(stone,u-.085,16.59,.17,3.54,.72,.24);
    }
    f.finish(stone);
  });
}

// Share the two original shell draws with the rebuilt clerestory.
export function cathedralShell(g,outer,court,sanctuary,tier){
  const m=new Masonry(g);
  shell(m,[outer,court],-8.2,9.8);
  shell(m,[sanctuary],4.5,19.35);
  nave(m,tier);
  m.finish();
}

export function plantWalls(m,part,tier){
  const concrete='damConcrete',steel='spillwaySteel';
  const ring=part.rings[0],rim=ordered(ring),inner=inset(rim,.52);
  m.slab(concrete,ring,97.03);
  ring.forEach((a,i)=>{
    const f=new Face(m,a,ring[(i+1)%ring.length],81.5,97.03);
    if(tier<2&&f.w>16){
      const count=f.w>30?8:2;
      for(let j=0;j<count;j++){
        const u=(j+.5)*f.w/count,gate=j===1&&i===4;
        const w=gate?5.32:4.84,y=gate?81.72:89.28,h=gate?10.7:5.82;
        const path=rectangle(u-w/2,y,w,h);
        f.opening([[path,0],[path,.66,concrete]],steel);
        if(!tier){
          f.bar(concrete,u-.09,y,.18,h,.66,.12);
          f.bar(concrete,u-w/2,y+.68*h,w,.21,.66,.12);
        }
      }
    }
    f.finish(concrete);
  });
  rim.forEach((a,i)=>{
    const j=(i+1)%rim.length;
    m.course(steel,a,rim[j],inner[i],inner[j],97.03,97.03,97.79,97.79);
  });
}

export function powerhouse(g,part,tier){
  const m=new Masonry(g);
  plantWalls(m,part,tier);
  m.finish();
}

// The two windows pierce both faces. Each shaped rim shares a complete
// contour with its return and the return meets the opposite rim.
export function boneca(g,{lookout},tier){
  const m=new Masonry(g),rock='strata',n=[20,12,8][tier];
  const front=[-4.9,3.55],back=[4.18,3.55];
  for(const s of sides){
    const a=s>0?front:[back[0],.85],b=s>0?back:[front[0],.85];
    const f=new Face(m,a,b,-1.6,4.42);
    for(const [x,y,w,h] of [[-2.23,.86,1.28,1.23],[1.16,1.21,1.07,1.02]]){
      const path=(scale)=>Array.from({length:n},(_,i)=>{
        const t=i*Math.PI*2/n*s,r=scale*(1+.085*Math.cos(3*t+x)+.046*Math.sin(5*t));
        return [(x-a[0])*s+r*w*Math.cos(t),y+r*h*Math.sin(t)];
      });
      const rim=path(1.13),hole=path(.93);
      f.holes.push(rim);
      f.strip(rock,rim,0,hole,.42);
      f.strip(rock,hole,.42,path(1),1.35);
    }
    const contour=[[0,-1.6],[f.w,-1.6],[f.w,3.36],[f.w*.7,3.78],[f.w*.42,4.07],[0,3.41]];
    if(s<0)contour.splice(2,4,[f.w,3.41],[f.w*.58,4.07],[f.w*.3,3.78],[0,3.36]);
    f.finish(rock,contour);
  }
  const ridge=[[-4.9,3.41],[-1.0864,4.07],[1.456,3.78],[4.18,3.36]];
  for(let i=1;i<ridge.length;i++){
    const [x,y]=ridge[i-1],[u,v]=ridge[i];
    m.quad(rock,[x,y,3.55],[u,v,3.55],[u,v,.85],[x,y,.85]);
  }
  for(const [x,h] of [ridge[0],ridge.at(-1)]){
    const z=x<0 ? .85 : 3.55;
    m.quad(rock,[x,-1.6,z],[x,-1.6,4.4-z],[x,h,4.4-z],[x,h,z]);
  }
  // Faceted shoulders stay inside the old point site's rocky envelope.
  for(const [x,z,r,h] of [[-4.95,2,1.02,4.8],[3.91,2.38,.79,4.14],[-.43,2,.56,4.32]]){
    const layers=[[-1,1],[2.43,.95],[h,.61]];
    const count=[11,8,5][tier];
    const loops=layers.map(([y,k])=>Array.from({length:count},(_,i)=>{
      const t=i*2*Math.PI/count;
      return [x+r*k*Math.cos(t),y+.21*Math.cos(3*t),z+1.85*k*Math.sin(t)];
    }));
    for(let i=0;i<count;i++){
      const j=(i+1)%count;
      for(let k=1;k<3;k++)m.quad(rock,loops[k-1][i],loops[k][i],loops[k][j],loops[k-1][j]);
      m.triangle(rock,loops[2][j],loops[2][i],[x,h+.33,z]);
    }
  }
  const ring=ordered(lookout.rings[0]),rail=inset(ring,.17);
  m.solid('timber',ring,p=>Math.min(p[2]-.1,10.81),11.03);
  rail.forEach((a,i)=>{
    const b=rail[(i+1)%rail.length],w=distance(a,b);
    if(w<3)return;
    const at=(t,h)=>[a[0]+(b[0]-a[0])*t,h,a[1]+(b[1]-a[1])*t];
    for(const t of tier?[0,1]:[0,.33,.67,1])g.beam('timber',at(t,11),at(t,11.90),.11);
    g.box('timber',...at(.5,11.78),w,.12,.12,-Math.atan2(b[1]-a[1],b[0]-a[0]));
  });
  m.finish();
}

export function anchors(g,{main},tier){
  const f=axes(main),ring=main.rings[0],m=new Masonry(g);
  // Keep the existing eastern display field. Trim the complete stock
  // and flukes to the dune edge, not just the centre point.
  const dense=g.detail>=2;
  for(let j=0;j<6;j++)for(let i=0;i<10;i++){
    if(!dense&&i%3===2)continue;
    const seed=hash32(i,j)>>>0;
    const [x,,z]=position(f,(i-4.5)*3,(j-2.5)*3);
    if(!sides.every(d=>sides.every(k=>insideRing(x+d*1.16,z+k*.61,ring))))continue;
    const scale=.88+(seed%37)/100,angle=.12+(seed%9)*.033;
    const y=.12+.34*Math.min(1,(58-x)/9);
    const at=(u,h,d=0)=>[x+scale*u*Math.cos(angle)+d*Math.sin(angle),y+scale*h,z-scale*u*Math.sin(angle)+d*Math.cos(angle)];
    const rust='rust';
    g.beam(rust,at(0,0),at(0,1.75595),.14);
    if(!tier)g.beam(rust,at(-.59,1.32),at(.59,1.32),.11);
    for(const s of sides){
      const arm=[[0,.05],[.48,.13],[.82,.71],[.47,.56],[.37,.28],[0,.24]];
      const p=arm.map(([u,h])=>at(s*u,h));
      const tip=at(.43*s,.24,.085);
      const n=tier===2?3:6;
      for(let k=0;k<n;k++){
        const a=p[k],b=p[(k+1)%n];
        m.triangle(rust,a,b,tip);
        m.triangle(rust,b,a,at(.43*s,.24,-.085));
      }
    }
    if(!tier&&dense)g.cylinder(rust,...at(0,1.75595-.17/scale),.135,.17,6);
  }
  m.finish();
}

export function carrasqueira(g,parts,tier){
  const m=new Masonry(g),dense=g.detail>=2;
  for(const [key,part] of Object.entries(parts)){
    const ring=part.rings[0];
    if(key.startsWith('hut')){
      const top=part.center[2]+1.6;
      ring.forEach((a,i)=>{
        const b=ring[(i+1)%4],f=new Face(m,a,b,.85,top);
        if(tier<2&&i===3){
          const door=rectangle(f.w*.5-.48,1.34,.96,1.53);
          f.opening([[door,0],[door,.28,'paleTimber']],'timber');
        }
        f.finish('timber');
      });
      roof(m,ring,top,top+.42);
      continue;
    }
    if(part.osm[0]!=='l')continue;
    const d=key==='boardwalkN'?1:.675;
    for(let i=1;i<ring.length;i++){
      const {point,rect,w}=frame(ring[i-1],ring[i]);
      if(w<.1)continue;
      m.solid('timber',rect(0,w,-d,d),()=>1.5,1.65);
      const at=(u,v,h)=>{const [x,z]=point(u,v);return [x,h,z];};
      const n=Math.ceil(w/(dense?[3.5,7,14]:[7.5,15,28])[tier]);
      for(let j=0;j<n;j++){
        const u=(j+.5)*w/n;
        for(const s of sides){
          const v=s*(d-.18);
          g.beam('timber',at(u,v*.83,-1),at(u,v,1.57),.17);
          if(!tier&&dense&&s===1)g.beam('paleTimber',at(u,v*.9,.27),at(u,-v,1.55),.107);
        }
      }
      if(!tier&&dense){
        const boards=Math.floor(w/1.26);
        for(let j=1;j<boards;j++){
          const u=j*w/boards;
          m.solid('paleTimber',rect(u-.17,u+.17,-d,d),()=>1.65,1.681);
        }
      }
    }
  }
  m.finish();
}

export function cromlech(g,{main},tier){
  const random=mulberry32(312396995),m=new Masonry(g);
  const groups=[[-18,1,14.5,13.3,25],[13.1,-.5,19,17.9,41],
    [6.8,1,10.1,11.6,20],[19.9,-1.65,5.2,6.2,9]];
  let index=0;
  for(const [cx,cz,rx,rz,count] of groups)for(let i=0;i<count;i++,index++){
    const t=i*Math.PI*2/count+(random()-.5)*.18;
    let x=cx+rx*Math.cos(t)+random()-.5,z=cz+rz*Math.sin(t)+random()-.5;
    const h=index===8?3.2:.8+random()*1.9,w=.36+random()*.41;
    const lean=(random()-.5)*.37,phase=random()*Math.PI*2;
    // Shift only perimeter stones whose entire envelope cannot fit.
    while(!sides.every(s=>sides.every(d=>insideRing(x+s*(w+.24),z+d*(w+.1),main.rings[0])))){
      x*=.976;z*=.976;
    }
    const base=Math.max(-3.1,Math.min(1.05,.1-x*.088));
    const n=[9,7,5][tier],layers=[[-.12,.84],[h*.39,1],[h*.76,.78],[h*.94,.39]];
    const rings=layers.filter((_,k)=>!tier||k===0||k===2||tier===1&&k===1).map(([v,r])=>
      Array.from({length:n},(_,j)=>{
        const a=phase+j*Math.PI*2/n,d=w*r*(1+.07*Math.sin(a*3+index));
        return [x+lean*v/h+d*Math.cos(a),base+v,z+.84*d*Math.sin(a)];
      }));
    for(let j=0;j<n;j++){
      const b=(j+1)%n;
      for(let k=1;k<rings.length;k++){
        const l=rings[k-1],u=rings[k];
        m.quad(!tier&&index%12===3&&k===2&&j===2?'schist':'granite',l[j],u[j],u[b],l[b]);
      }
      m.triangle('granite',rings.at(-1)[b],rings.at(-1)[j],[x+lean,base+h,z]);
    }
  }
  m.finish();
}
