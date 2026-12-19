import { archCurve } from '../geometry.js';
import { at } from './geometry.js';
import { cross, cupola } from './wave4-geometry.js';
import { shell } from './w344-faces.js';
import { archivolts, balcony, band, bays, wheel } from './w344-round3.js';
import { bells, cornice, pavilion } from './w344-round4.js';
import { clock } from './w344-round5.js';
import { niche, pediment, sash } from './w344-round6.js';
import { quad } from '../lisboa/geometry.js';

const sides=[-1,1];
const masonry=['stone','trim','trim','detail'];
const flat=['stone','trim','stone','detail'];

// Slice the two gates along the passage. Each end follows the actual
// survey, including the oblique piers of the smaller outer gate.
function passage(g,p,width,spring,rise,cap) {
  const local=at(g,p), angle=p.yaw*Math.PI/180;
  const ring=p.rings[0].map(([x,z])=>[(x-p.x)*Math.cos(angle)+(z-p.z)*Math.sin(angle),
    (z-p.z)*Math.cos(angle)-(x-p.x)*Math.sin(angle)]);
  const curve=archCurve(width,rise,false,12+4*g.quality).map(([x,h])=>[x,h+spring]);
  const cuts=[...new Set([...ring.map(([x])=>x),...curve.map(([x])=>x)])].sort((a,b)=>a-b);
  for(let i=1;i<cuts.length;i++){
    const l=cuts[i-1],r=cuts[i],mid=(l+r)/2;
    const ends=[];
    ring.forEach(([x,z],j)=>{
      const [u,v]=ring.at(j-1);
      if((x<mid)!==(u<mid)) ends.push(t=>z+(v-z)*(t-x)/(u-x));
    });
    ends.sort((a,b)=>a(mid)-b(mid));
    const onArch=curve.findIndex(([x])=>x>mid);
    const floor=t=>{
      if(onArch<=0) return 0;
      const [x,y]=curve[onArch-1], [u,v]=curve[onArch];
      return y+(v-y)*(t-x)/(u-x);
    };
    const point=(t,y,k)=>local.pos([t,y,ends[k](t)]);
    for(const k of [0,1]){
      const wall=(a,b,c,d,key)=>{
        const verts=[point(l,a,k),point(r,b,k),point(r,c,k),point(l,d,k)];
        g.quad(key,...(k?verts:verts.reverse()));
      };
      const a=floor(l),b=floor(r);
      if(onArch>0){
        wall(a,b,b+.34,a+.34,'trim');
        wall(a+.34,b+.34,b+.53,a+.53,'stone');
        wall(a+.53,b+.53,cap,cap,'stone');
        const inner = (t,y) => {
          const [x,h,z] = point(t,y,k);
          const target = point(t,y,1-k);
          const inward = Math.sign(target[2]-z);
          return [x,h,z+inward*.026];
        };
        if (Math.abs(l-curve[onArch-1][0])<.001) {
          const u = Math.min(r, l+.031);
          const profile = [inner(l,a),inner(u,floor(u)),inner(u,floor(u)+.34),inner(l,a+.34)];
          // Narrow arrises bridge the ashlar faces and continue into the vault.
          quad(g.ranges[0], 'detail', ...(k ? profile : profile.reverse()));
          const seam = [point(l,a,0),point(u,floor(u),0),point(u,floor(u),1),point(l,a,1)];
          quad(g.ranges[1], 'trim', ...seam.map(([x,y,z],i)=>[x,y-(i===1 || i===2 ? .012 : 0),z]));
        }
      }else wall(0,0,cap,cap,'stone');
    }
    const span=(t,y)=>[point(t,y,0),point(t,y,1)];
    g.quad('stone',...span(l,floor(l)).reverse(),...span(r,floor(r)));
    for(const t of [l,r]){
      if(t===cuts[0]||t===cuts.at(-1)|| (onArch>0 && Math.abs(t)===width/2)){
        const high=floor(t)||cap;
        const face=[...span(t,0),...span(t,high).reverse()];
        g.quad('stone',...(t===l?face:face.reverse()));
      }
    }
  }
}

export function almedina(g,[tower,,,annex,outer]) {
  passage(g,tower,3.5,3.57,1.75,6.12);
  passage(g,outer,2.8,2.35,1.4,4.38);
  shell(g,outer,1.42,0,[1,0],{},f=>band(f,0.89,0.23),{lift:4.38,palette:masonry});
  shell(g,tower,6.02,1.88,[1,0],{10:{span:5,draw(f){
    for(const x of [-3.34,0,3.34]){
      f.opening(x,2.87,1.14,1.71,0.42);
      f.box('trim',x,2.59,1.81,0.22,0.079);
    }
    f.box('trim',0,0.38,1.68,1.86,0.22);
    f.ribbon('stone',[[-0.53,1.06],[0,0.68],[0.53,1.06]],[[-0.53,1.91],[0,1.91],[0.53,1.91]],0.127);
    f.ribbon('trim',[[-.52,1.37],[0,1.01],[.52,1.37]],
      [[-.42,1.72],[0,1.37],[.42,1.72]],.077,true,1);
    for (const x of [-.26, 0, .26]) f.box('trim',x,1.48,.18,x === 0 ? .43 : .33,.04,0);
    for (const x of [-1.43, 1.43]) {
      f.box('detail',x,.53,.2,.91,.29);
      f.box('trim',x,.39,.39,.16,.09,1);
    }
    cornice(f,5.48);
    // Ember R9 (Almedina tower front only): deeper dressed sills
    // under the three upper lights, pilaster strips between the
    // bays and corbels carrying the cornice at close range.
    for(const x of [-3.34,0,3.34]) f.box(f.stone,x,2.38,1.9,0.2,0.08,1);
    for(const x of [-1.67,1.67]) f.box(f.stone,x,.3,0.44,5.1,0.09,1);
    if(f.detail>=2) bays(f,1.9,x=>f.box(f.stone,x,4.85,0.42,0.34,0.09,0));
  }},2:{span:6,draw:towerSide},0:{span:2,draw:towerSide},8:{span:2,draw:towerSide}},
  null,{lift:6.12,roofAtEaves:true});
  function towerSide(f){
    for(const x of [-2.42,2.42]) sash(f,x,2.79,1.11,2.03);
    band(f, 1.98, .21, .134);
    for (const s of sides) for (let i=0; i<7; i++) {
      f.box('trim',s*(f.half-.27),.4+i*.7,i%2 ? .48 : .65,.58,.11,i%2 ? 0 : 1);
    }
    cornice(f,5.48);
    // Ember R9 (Almedina tower sides): sills under the sash
    // lights, a strip between them and corbels under the cornice.
    for(const x of [-2.42,2.42]) f.box(f.stone,x,2.55,1.55,0.2,0.08,1);
    f.box(f.stone,0,.3,0.4,5.1,0.09,1);
    if(f.detail>=2) bays(f,1.9,x=>f.box(f.stone,x,4.85,0.42,0.34,0.09,0));
  }
  shell(g,annex,6.43,1.57,[0,1],{},f=>{
    bays(f,3.68,x=>sash(f,x,3.46,1.08,1.69));
    // Ember R9 (Almedina annex): sills under the sash lights, bay
    // division strips, a plinth course and corbels under the eaves
    // band at close range.
    bays(f,3.68,(x,w)=>{
      f.box(f.stone,x,3.22,1.5,0.2,0.08,1);
      f.box(f.stone,x-w/2+0.26,0.3,0.38,5.9,0.09,1);
    });
    f.box(f.stone,0,0.3,2*f.half,0.42,0.08,1);
    if(f.detail>=2 && f.half>2) bays(f,2.0,x=>f.box(f.stone,x,5.75,0.42,0.34,0.09,0));
  },{roofAtEaves:true});
}

// A fan of facets follows each tower outline without rectangular overhangs.
function spire(g,p,eave,key) {
  const ring=p.rings[0],tip=[p.x,p.y+p.h,p.z];
  for(const [i,[x,z]] of ring.entries()){
    const [u,v]=ring.at(i-1);
    g.triangle(key,[u,p.y+eave,v],[x,p.y+eave,z],tip);
  }
}

export function portoMos(g,[castle,...towers]) {
  shell(g,castle,11.98,0,[1,0],{10:{draw(f){
    archivolts(f,0.29,2.59,2.81,1.68,3,true);
    // Ember R4: threshold steps at the pointed gate, sills under the
    // three upper lights, corner pilasters and corbels under the
    // cornice of the castle front.
    f.box('trim',0,0.03,3.9,0.22,0.07,1);
    f.box('trim',0,0.22,3.2,0.16,0.05,1);
    for(const sign of sides) f.pilaster(sign*(f.half-0.4),0.29,10.6,0.48);
    for(const x of [-2.86,0,2.86]){
      f.opening(x,6.86,2.02,2.04,1.32);
      f.box('trim',x,6.56,2.45,0.18,0.07,1);
      for(const sign of sides) f.pilaster(x+sign*1.22,6.57,2.35,0.23);
    }
    band(f,6.17,0.39);
    if(f.detail>=2) bays(f,1.6,x=>f.box('trim',x,10.42,0.38,0.3,0.07,0));
    cornice(f,10.96);
  }}},f=>{
    bays(f,5.4,(x,step)=>{
      f.opening(x,6.98,0.71,1.62,0.43);
    });
    band(f,10.92,0.21);
  },{pointed:true,court:()=>{},palette:flat});
  for(const p of towers){
    const green=p.role==='green-spire',top=green?13.11:13;
    shell(g,p,top,0,[1,0],{},f=>{
      f.opening(0,8.36,0.84,1.67,0.58);
      f.box('detail',0,4.21,0.21,1.38,0.26);
      cornice(f,top-0.77);
    },{palette:masonry,pointed:true});
    if(green) spire(g,p,top,'roof');
  }
}

export function tomarChurch(g,p) {
  shell(g,p,13.47,6.53,[0,1],{0:{span:2,draw(f){
    archivolts(f,0.23,3.59,3.05,2.62,5,true);
    // Ember R5: grounded threshold steps at the Manueline portal, a
    // ledge under the rose, sills under the flanking lights, and
    // corbels below the gable band.
    f.box(f.stone,0,0.02,4.4,0.24,0.07,1);
    f.box(f.stone,0,0.2,3.6,0.18,0.05,1);
    f.box(f.stone,0,8.82,3.7,0.2,0.07,1);
    if(f.detail>=2) bays(f,1.9,x=>f.box(f.stone,x,12.18,0.4,0.32,0.07,0));
    wheel(f,10.62,1.48,12);
    for(const s of sides){
      f.pilaster(s*3.49,0.24,7.13,0.51);
      f.pilaster(s*6.37,0.27,12.41,0.76);
      f.opening(s*5.15,7.61,0.91,2.33,0.79);
      f.box(f.stone,s*5.15,7.33,1.5,0.2,0.07,1);
      const x=s*3.49;
      f.ribbon('trim',[[x-0.42,7.24],[x+0.42,7.24]],[[x-0.04,9.37],[x+0.04,9.37]],0.074);
    }
    band(f,12.92,0.27);
    const line=[-6.98,0,6.98].map(x=>[x,f.ceiling(x)-0.58]);
    f.ribbon('trim',line,line.map(([x,y])=>[x,y+0.3]),0.094);
    // Ember s0-r71: a keystone closes the Manueline portal, a dressed
    // stone frame squares the rose window, gable pedestals carry
    // finials and a stone cross crowns the west gable.
    if(f.detail>=2){
      f.box(f.stone,0,6.38,0.42,0.6,0.07,1);
      f.box(f.stone,0,12.45,4.05,0.22,0.07,1);
      for(const s of sides){
        f.box(f.stone,s*1.95,8.8,0.2,3.65,0.07,1);
        const top=f.ceiling(s*6.98)-0.58;
        f.box(f.stone,s*6.98,top,0.54,0.72,0.07,1);
        f.box(f.stone,s*6.98,top+0.72,0.36,0.36,0.07,1);
      }
      f.box(f.stone,0,19.7,0.18,1.25,0.07,1);
      f.box(f.stone,0,20.15,0.86,0.16,0.07,1);
    }
  }}},f=>{
    // Ember R5: sills under the nave lights, division strips and a
    // plinth course on the side walls.
    bays(f,5.84,(x,step)=>{
      f.opening(x,7.16,1.32,3.11,1.02);
      f.box(f.stone,x,6.88,1.85,0.2,0.07,1);
      if(step>3) f.box(f.stone,x-step/2+0.28,0.3,0.45,12.2,0.09,1);
      // Ember s0-r71: stone mullions and transoms divide the tall nave
      // lancets and base and cap slabs stiffen the main side buttresses.
      if(f.detail>=2 && [2,4,5,12].includes(f.edge)){
        f.box(f.stone,x,7.16,0.1,3.11,0.24,1);
        f.box(f.stone,x,8.62,1.08,0.13,0.24,1);
        if(step>3){
          f.box(f.stone,x-step/2+0.28,0.2,0.7,0.38,0.08,1);
          f.box(f.stone,x-step/2+0.28,12.42,0.72,0.36,0.08,1);
        }
      }
    });
    band(f,0.3,0.35,0.08);
    band(f,12.68,0.28);
  },{pointed:true,court:()=>{},ridgeOffset:-3.7});
}

export function tomarShaft(g,p){
  shell(g,p,18.05,0,[1,0],{3:{draw(f){
    f.opening(0,6.87,0.89,2.43,0.53);
    // Ember R5: a deeper sill under the shaft light and corbels
    // carrying the square-stage cornice.
    f.box(f.stone,0,6.59,1.5,0.2,0.07,1);
    if(f.detail>=2) bays(f,1.6,x=>f.box(f.stone,x,16.82,0.36,0.3,0.07,0));
    clock(f,13.57,1.51,'trim','detail');
    for(const s of sides) f.pilaster(s*3.91,0.32,16.76,0.6);
    for(const y of [5.74,10.61,16.53]) band(f,y,0.32);
    cornice(f,17.56);
    // Ember s0-r71: a dressed sill and hood frame the clock, and a
    // granite plinth course grounds the square belfry stage.
    if(f.detail>=2){
      f.box(f.stone,0,11.78,2.25,0.2,0.07,1);
      f.box(f.stone,0,15.14,2.35,0.22,0.07,1);
      f.box(f.stone,0,0.2,2*f.half,0.4,0.08,1);
    }
  }}},f=>{
    f.opening(0,11.92,0.82,2.81,0.54);
    // Ember R5: sill under the side light, corner strips and
    // corbels under the top band of the shaft.
    if(f.half>1.5) f.box(f.stone,0,11.64,1.45,0.2,0.07,1);
    if(f.half>2.2) for(const s of sides) f.box(f.stone,s*(f.half-0.35),0.3,0.42,16.3,0.09,1);
    if(f.detail>=2 && f.half>1.8) bays(f,1.6,x=>f.box(f.stone,x,16.82,0.36,0.3,0.07,0));
    for(const y of [5.74,10.61,16.53]) band(f,y,0.32);
    // Ember s0-r71: a stone mullion and transom divide the side shaft
    // light and a plinth course runs around the stage.
    if(f.detail>=2 && f.half>1){
      f.box(f.stone,0,11.92,0.09,2.81,0.24,1);
      f.box(f.stone,0,13.1,0.68,0.12,0.24,1);
      f.box(f.stone,0,0.2,2*f.half,0.4,0.08,1);
    }
  },{palette:masonry});
}

export function caldas(g,[hospital,church]){
  shell(g,hospital,14.53,3.47,[1,0],{13:{},6:{draw(f){
    f.opening(0,0.31,2.88,3.04,1.18,true);
    sash(f,0,5.72,1.81,2.69);
    balcony(f,0,5.43,4.71);
    for(const s of sides) f.pilaster(s*2.88,0.31,12.88,0.54);
    wheel(f,11.02,1.13,8);
    pediment(f,12.76,6.21,1.34);
    cornice(f,14.05);
    // Dressed door jambs and a threshold step in front of the portal.
    for(const s of sides) f.box('trim',s*1.72,0.36,0.3,3.3,0.07,0);
    f.box('trim',0,0.16,3.8,0.18,0.07,1);
    f.box('trim',0,12.1,0.34,0.55,0.08,0);
    // Ember s0-r62 (Hospital Termal portal front): jamb base
    // blocks, pilaster base and capital slabs, a sill under the
    // wheel window, a lintel over the central sash, a wider
    // threshold step and corbels under the cornice at close range.
    for(const s of sides){
      f.box('trim',s*1.72,0.36,0.52,0.4,0.08,1);
      f.box('trim',s*2.88,0.31,0.78,0.35,0.08,1);
      f.box('trim',s*2.88,12.4,0.78,0.35,0.08,1);
    }
    f.box('trim',0,9.72,2.6,.2,.08,1);
    f.box('trim',0,8.48,2.2,.18,.08,1);
    if(f.detail>=2){
      f.box('trim',0,0.02,4.6,.14,.06,0);
      bays(f,2.2,x=>{ if(Math.abs(x)>3.2) f.box('trim',x,13.5,.38,.4,.09,0); });
    }
  }}},f=>{
    bays(f,3.68,(x,w)=>{
      // Keep arches on the square. The service ranges have square heads.
      if(f.edge>=4 && f.edge<=8) f.opening(x,0.47,Math.min(1.81,w-0.65),2.89,0.77);
      else sash(f,x,0.61,1.51,2.52);
      sash(f,x,5.86,1.38,2.19);
      sash(f,x,10.06,1.26,1.86);
      // Sills under the two upper sash rows, pier bases at the bay
      // divisions and corbels below the eaves band.
      f.box('trim',x,5.56,1.66,0.14,0.09,1);
      f.box('trim',x,9.76,1.54,0.14,0.09,1);
      f.box(f.stone,x-w/2+0.22,0.18,0.44,0.85,0.08,1);
      if(f.detail) f.box('trim',x,12.95,0.36,0.52,0.11,0);
    });
    for(const y of [4.93,9.12,13.61]) band(f,y,0.26);
    // Ember s0-r62 (Hospital Termal secondary fronts): continuous
    // sill and lintel courses tie the sash rows at close range.
    if(f.detail>=2){
      f.box('trim',0,0.36,2*f.half,.16,.07,0);
      f.box('trim',0,11.98,2*f.half,.18,.07,0);
    }
  });
  // The P?pulo entrance is on the exposed end opposite the hospital.
  shell(g,church,10.82,3.53,[0,1],{0:{},4:{draw(f){
    archivolts(f,0.27,2.34,2.71,1.49,3,true);
    wheel(f,7.76,1.09,8);
    for(const s of sides) f.pilaster(s*3.13,0.24,9.98,0.59);
    cornice(f,10.27);
    f.box('trim',0,0.14,3.4,0.16,0.07,1);
    for(const s of sides) f.box('detail',s*2.45,0.45,1.0,2.0,0.2,1);
    // Ember s0-r62 (Pópulo church front): a keystone over the
    // portal arch, a sill under the wheel window, pilaster base
    // and capital slabs, a wider threshold step and corbels
    // under the cornice at close range.
    f.box('trim',0,3.85,.4,.65,.08,1);
    f.box('trim',0,6.5,2.4,.2,.08,1);
    for(const s of sides){
      f.box('trim',s*3.13,0.24,0.82,0.35,0.08,1);
      f.box('trim',s*3.13,9.75,0.82,0.35,0.08,1);
    }
    if(f.detail>=2){
      f.box('trim',0,0,4.2,.14,.06,0);
      bays(f,2.2,x=>{ if(Math.abs(x)>3.8) f.box('trim',x,9.7,.38,.4,.09,0); });
    }
  }}},f=>{
    bays(f,6.21,x=>{
      f.opening(x,5.17,1.07,2.51,0.69);
      // The church has a lit lower row as well, facing the park.
      f.opening(x,1.2,1.07,2.2,0.5);
      f.box('trim',x,0.98,1.34,0.14,0.09,1);
      // Ember s0-r62 (Pópulo church sides): a keystone closes
      // each upper arched light at close range.
      if(f.detail>=2) f.box('trim',x,7.95,.34,.6,.08,0);
    });
    // Ember s0-r62: a continuous sill course under the upper row.
    f.box('trim',0,4.92,2*f.half,.18,.08,1);
    band(f,4.35,0.24);
  });
  pavilion(g,church,5.11,-41.24,4.66,10.62,16.91,20,masonry,bells);
}

export function vistaChapel(g,[chapel,...towers]){
  shell(g,chapel,12.93,4.81,[0,1],{8:{span:2,draw(f){
    archivolts(f,0.36,2.19,3.51,1.16,3);
    for(const s of sides){
      f.pilaster(s*2.38,0.31,11.53,0.41);
      f.pilaster(s*1.94,0.24,5.42,0.36);
    }
    pediment(f,5.91,4.59,0.83);
    f.opening(0,7.36,1.69,2.61,0.87);
    balcony(f,0,7.13,3.13);
    cornice(f,11.84);
    niche(f,0,12.73);
    pediment(f,15.61,3.21,0.86);
    // Ember s0-r51: grounded threshold steps at the portal, dressed
    // capitals and bases on the front pilasters, and a keystone over
    // the balcony light.
    f.box(f.stone,0,0.04,4.6,0.24,0.07,1);
    f.box(f.stone,0,0.2,3.9,0.18,0.055,1);
    f.box(f.stone,0,10.55,0.42,0.55,0.07,1);
    for(const s of sides){
      f.box(f.stone,s*2.38,11.15,0.62,0.32,0.07,1);
      f.box(f.stone,s*2.38,0.28,0.6,0.3,0.07,1);
      f.box(f.stone,s*1.94,5.05,0.52,0.28,0.07,1);
    }
  }}},f=>{
    // Ember s0-r51: dressed sills under the nave lights, bay-division
    // strips and a plinth course on the chapel side walls.
    bays(f,4.36,(x,w)=>{
      f.opening(x,6.73,1.24,2.51,0.61);
      f.box(f.stone,x,6.45,1.7,0.2,0.07,1);
      f.box(f.stone,x-w/2+0.26,0.3,0.38,6.1,0.09,1);
    });
    band(f,12.21,0.28);
    f.box(f.stone,0,0.28,2*f.half,0.4,0.09,1);
  });
  for(const p of towers){
    shell(g,p,17.92,0,[1,0],{},f=>{
      f.opening(0,3.23,0.76,1.69,0.41);
      f.opening(0,8.35,0.78,1.67,0.43);
      for(const s of sides) f.pilaster(s*(f.half-0.17),0.36,11.48,0.24);
      band(f,11.92,0.31);
      bells(f,12.31);
      // Ember s0-r51: sills under both tower lights, a strip between
      // them, a plinth course, and corbels carrying the belfry band.
      f.box(f.stone,0,2.95,1.3,0.2,0.07,1);
      f.box(f.stone,0,8.07,1.3,0.2,0.07,1);
      f.box(f.stone,0,5.55,0.36,2.4,0.08,1);
      f.box(f.stone,0,0.28,2*f.half,0.4,0.09,1);
      if(f.detail>=2) bays(f,1.5,x=>f.box(f.stone,x,11.38,0.36,0.3,0.08,0));
    },{palette:masonry,margin:0.31});
    spire(g,p,17.92,'trim');
  }
}

export function seNova(g,[p]){
  // The college and all four open courts share a survey. The taller
  // church lies in the central strip between the two southern courts.
  shell(g,p,12.41,2.11,[1,0],{4:{draw:front}},f=>{
    // The college's long rear elevations retain a simpler window rhythm.
    const facingSquare=f.edge===2 || f.edge===6;
    bays(f,facingSquare?5.27:6.14,x=>{
      for(const y of [1.32,5.17,8.96]){
        if(f.detail) f.box('trim',x,y-0.16,1.76,2.41,0.32,1);
        f.box('detail',x,y,1.41,2.08,0.27);
        if(facingSquare && f.detail>=2) f.box('trim',x,y,0.085,2.08,0.19,0);
        // Ember S0 R55 (college elevations): a dressed sill
        // under each window row.
        if(f.detail) f.box('trim',x,y-0.32,1.95,0.16,0.07,1);
      }
    });
    band(f,11.74,0.29);
    // Ember S0 R55 (college elevations): a plinth course at the
    // foot and corbels under the eaves band at close range.
    if(f.detail) f.box('trim',0,0.28,2*f.half,0.45,0.08,1);
    if(f.detail>=2 && f.half>3) bays(f,4.0,x=>f.box(f.stone,x,11.1,0.42,0.34,0.09,0));
  },{court:()=>{}});
  const nave=[[-24.32,59.37],[5.87,58.69],[5.87,6.16],[-24.32,6.16]];
  // Lift only above the college parapet. The lower portal is cut into
  // the college face itself by the same drawing routine.
  function front(f){
    for(const s of sides){
      f.opening(s*9.41,0.47,2.98,4.16,1.16,true);
      pedimentAt(f,s*9.41,6.36,4.62,1.13);
      for(const x of [4.71,6.25,12.43,13.74]) f.pilaster(s*x,0.29,11.38,0.87);
      for(const x of [7.77,11.11]) {
        niche(f,s*x,8.16);
        f.box('trim',s*x,8.01,1.66,.25,.079);
        const canopy = [[s*x-.83,10.45],[s*x,10.86],[s*x+.83,10.45]];
        f.ribbon('trim',canopy,canopy.map(([x,y])=>[x,y+.17]),.087);
      }
    }
    archivolts(f,0.42,4.56,5.11,1.69,4);
    // Ember S0 R55 (college front): grounded threshold steps
    // before the central portal.
    if(f.detail){
      f.box('trim',0,0.02,5.8,0.18,0.07,1);
      f.box('trim',0,0.18,4.9,0.16,0.06,1);
    }
    pediment(f,7.81,7.31,1.46);
    cornice(f,11.77);
    // Ember S0 R55 (college front): corbels under the cornice
    // at close range.
    if(f.detail>=2) bays(f,3.4,x=>f.box(f.stone,x,11.1,0.42,0.34,0.09,0));
  }
  shell(g,{...p,rings:[nave]},8.03,4.41,[0,1],{0:{draw(f){
    for(const s of sides){
      f.pilaster(s*5.22,0.23,7.33,0.91);
      f.opening(s*9.38,1.53,2.42,3.47,1.11);
      niche(f,s*3.34,1.98);
      // The Baroque register turns down into the side bays as a scroll.
      // Its scroll bands and the upper order read independently of shadow.
      const side=[[s*6.21,7.90],[s*7.26,7.12],[s*8.92,6.77],[s*10.83,6.54],[s*12.01,6.09],[s*12.12,5.58],[s*11.48,5.28],[s*10.84,5.52]];
      f.ribbon('trim',side,side.map(([x,y])=>[x,y+.33]),.086);
      f.box('trim',s*5.22,7.43,1.32,.36,.076);
      f.box('trim',s*5.22,.19,1.26,.34,.075);
    }
    f.opening(0,1.03,2.63,4.03,1.41);
    cornice(f,7.13);
  }}},null,{lift:12.2});
  const crown=[[-17.04,59.15],[-1.42,58.79],[-1.42,55.81],[-17.04,55.81]];
  shell(g,{...p,rings:[crown]},7.96,4.15,[0,1],{0:{draw(f){
    wheel(f,5.39,1.21,10);
    for(const s of sides) f.pilaster(s*5.78,0.34,6.82,0.91);
    const swept = [[-7.12,7.25],[-5.60,8.19],[-3.72,8.62],[-2.63,9.05],[-1.41,9.40]];
    for(const s of sides) {
      const mould = swept.map(([x,y])=>[x*s,y]);
      f.ribbon('trim',mould,mould.map(([x,y])=>[x,y+.32]),.06);
    }
    f.box('trim',0,7.12,14.24,.27,.08);
    const royalArms = [[-.78,9.02],[-.77,8.26],[0,7.91],[.77,8.26],[.78,9.02]];
    f.ribbon('trim',royalArms,royalArms.map(([x])=>[x,9.11]),.041);
    f.box('trim',0,9.11,1.08,.24,.046);
  }}},null,{lift:19.62,palette:masonry});
  const local=at(g,{x:-9.23,z:57.22,y:0,yaw:0});
  cross(local,0,31.43,0,2.57);
  local.cylinder('stone',0,19.99,-33.72,6.21,6.37,16);
  cupola(local,'roof',0,26.26,-33.72,6.25,5.36,16);
  for(const x of [-20.67,2.21]) pavilion(g,p,x,31.34,5.64,19.97,25.61,28.76,masonry,bells);
}

function pedimentAt(f,x,y,width,rise){
  const line=[[x-width/2,y],[x,y+rise],[x+width/2,y]];
  f.ribbon('trim',line,line.map(([u,v])=>[u,v+0.26]),0.067);
  f.box('trim',x,y-0.29,width,0.29,0.1);
}
