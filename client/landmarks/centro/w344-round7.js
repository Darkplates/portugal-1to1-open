import { shell } from './w344-faces.js';
import { archivolts, band, bays, wheel } from './w344-round3.js';
import { bells, cornice, pavilion } from './w344-round4.js';
import { clock } from './w344-round5.js';
import { cloister, niche, pediment, sash } from './w344-round6.js';

const sides=[-1,1];
const stone=['stone','trim','roof','detail'];

// Revolve one connected profile per body into the existing material batches.
// Adjacent courses share their radii, including the horizontal ledges.
function courses(g,x,z,segments,profile) {
  const at=(i,[radius,y])=>{
    const angle=i*2*Math.PI/segments;
    return [x+radius*Math.sin(angle),y,z+radius*Math.cos(angle)];
  };
  for(let j=1;j<profile.length;j++){
    const a=profile[j-1], b=profile[j];
    for(let i=0;i<segments;i++) {
      if(!b[0]) g.triangle(b[2],at(i,a),at(i+1,a),at(i,b));
      else g.quad(b[2],at(i,a),at(i+1,a),at(i+1,b),at(i,b));
    }
  }
}

export function chalets(g,parts) {
  // Index of the entry wall and measured crest above each original part datum.
  const fronts=new Map([
    [496780722,[2,8.60164]], [496780724,[0,9.10073]], [496780725,[0,6.58518]],
    [496780707,[1,8.33148]], [496780708,[1,10.10660]], [496780717,[2,9.61921]],
    [496780703,[3,8.13741]],
  ]);
  for(const p of parts){
    const ring=p.rings[0];
    if(p.role==='fraga'){
      shell(g,p,2.63,0,[1,0],{1:{draw(f){
        f.opening(0.65,0.28,0.88,1.81);
      }}},null);
      // A sloping granite shelter grows out of the surveyed base.
      const centre=[p.x-0.31,p.z-0.08];
      const at=(i,s,y)=>[centre[0]+s*(ring[i][0]-centre[0]),y,centre[1]+s*(ring[i][1]-centre[1])];
      for(let i=0;i<4;i++){
        const j=(i+1)%4;
        g.quad('stone',at(i,0.81,-1.46),at(j,0.81,-1.46),at(j,1,p.y),at(i,1,p.y));
        g.quad('stone',at(i,0.94,p.y+2.55),at(j,0.94,p.y+2.55),at(j,0.62,4.87),at(i,0.62,4.87));
        g.triangle('stone',at(i,0.62,4.87),at(j,0.62,4.87),at(i,0,5.44));
      }
      continue;
    }
    const [index,peak]=fronts.get(p.id);
    const a=ring[index], b=ring[(index+1)%ring.length], eave=p.h*0.55;
    shell(g,p,eave,peak-eave,[a[1]-b[1],b[0]-a[0]],{[index]:{draw(f){
      f.opening(0,0.33,1.06,2.03);
      const verge=Array.from({length:13},(_,i)=>{
        const x=f.half*(i/6-1);
        return [x,f.ceiling(x)-0.17];
      });
      f.ribbon('trim',verge.map(([x,y])=>[x,y-0.21]),verge,0.048);
      band(f,eave-0.58,0.19);
      const attic=Math.min(f.ceiling(-0.74),f.ceiling(0.74))-eave;
      if(attic>1.43) {
        f.opening(0,eave+0.12,0.79,0.79);
        f.box('trim',0,eave-0.14,1.18,0.16,0.06,1);
      }
      for(const sign of sides){
        f.pilaster(sign*(f.half-0.23),0.29,eave-0.75,0.23);
        if(f.half>2.65) {
          f.opening(sign*f.half*0.56,0.92,0.92,1.42);
        }
      }
      if(p.role==='chalet-veranda'){
        const span=f.half-0.36;
        f.box('trim',0,0.24,2*span,0.16,0.046);
        for(const sign of sides) {
          const width=span-0.74;
          f.box('trim',sign*(span-width/2),1.19,width,0.11,0.079);
          const n=Math.ceil(width/0.32);
          for(let j=0;j<=n;j++) {
            if(j%3===1) continue;
            f.box('trim',sign*(0.74+width*j/n),0.39,0.077,0.83,0.09,j===0 ? 2 : 0);
          }
          f.box('trim',sign*span,0.28,0.15,eave-0.78,0.047);
        }
      }
    }}},f=>{
      bays(f,4.43,(x,w)=>{
        sash(f,x,1.19,1.08,1.37);
      });
      band(f,0.32,0.34,0.08);
      band(f,eave-0.56,0.17);
    });
  }
}

export function vistaAlegre(g,[museum,factory,theatre,shop]) {
  const ridge=[1,0.187];
  // Warm ochre dressings distinguish the public wings from their white walls.
  g.materials.trim.color.setHex(0xe4b879);
  // Service elevations keep the stone reveal and a single central mullion.
  // Reserve the projecting sill and transom for the public elevation.
  function serviceWindow(f,x,y,w,h) {
    f.box(f.dark,x,y,w,h,0.27);
    if(f.detail) f.box(f.stone,x,y-0.15,w+0.29,h+0.31,0.31,1);
    if(f.detail>=2) f.box(f.stone,x,y,0.083,h,0.19,0);
  }
  shell(g,museum,9.88,3.12,ridge,{2:{draw(f){
    for(const sign of sides){
      for(const x of [3.41,19.86]) f.pilaster(sign*x,0.31,8.88,0.56);
      for(let i=1;i<=4;i++) f.opening(sign*i*4.52,1.43,1.61,2.04,0.55);
      for(const x of [2.28,2.74]) {
        f.box('trim',sign*x,.42,.3,4.92,.1,1);
        f.box('trim',sign*x,.34,.47,.23,.067);
      }
    }
    f.opening(0,0.33,3.16,2.61,1.11,true);
    pediment(f,4.42,5.69,.67);
    bays(f,4.4,x=>sash(f,x,5.98,1.24,1.87));
    band(f,4.85,0.27);
    cornice(f,9.16);
    // Ember s1 r71: grounded portal steps, a portal keystone, dressed
    // keystones over the eight ground-floor lights, hooded and keyed
    // upper sashes, and a small stone cross crowning the pediment.
    f.box(f.stone,0,0.02,4.10,0.18,0.09,1);
    f.box(f.stone,0,0.20,3.40,0.16,0.07,1);
    f.box(f.stone,0,3.88,0.46,0.52,0.09,0);
    for(const sign of sides) for(let i=1;i<=4;i++)
      f.box(f.stone,sign*i*4.52,3.82,0.42,0.50,0.09,0);
    bays(f,4.4,x=>{
      f.box(f.stone,x,7.92,1.74,0.22,0.10,1);
      f.box(f.stone,x,7.86,0.32,0.32,0.08,0);
    });
    f.box(f.stone,0,6.68,0.16,0.70,0.09,0);
    f.box(f.stone,0,6.92,0.46,0.16,0.08,0);
  }  }},f=>{
    bays(f,6.13,x=>{
      serviceWindow(f,x,1.55,1.51,2.12);
      serviceWindow(f,x,5.86,1.22,1.84);
      // Ember S0 R55 (museum service elevations): a dressed sill
      // under the ground-floor window row of the long faces.
      if(f.half>9) f.box(f.stone,x,1.31,1.82,0.18,0.08,1);
    });
    band(f,4.83,0.22);
    // Ember S0 R55 (museum service elevations): a plinth course at
    // the foot and corbels under the eave at close range.
    f.box(f.stone,0,0.3,2*f.half,0.42,0.08,1);
    if(f.detail>=2 && f.half>2.2) bays(f,3.8,x=>f.box(f.stone,x,9.0,0.42,0.34,0.09,0));
  });
  // Both stacks descend through the long museum roof, clear of the yard.
  for(const [x,z] of [[-31,-17.41],[19,-17.03]]){
    courses(g,x,z,12+4*g.quality,[[2.04,9.22],[2.04,13.63,'roof'],[1.69,14.22,'roof'],
      [1.73,14.22,'trim'],[1.73,14.57,'trim'],[1.46,14.57,'trim'],[1.04,27.83,'roof'],
      [1.23,28.22,'roof'],[1.23,29.24,'roof'],[1.32,29.24,'trim'],[1.32,29.6,'trim'],
      [0.81,29.6,'trim'],[0.81,28.65,'detail'],[0,28.65,'detail']]);
  }
  shell(g,factory,7.6,2.4,ridge,{},f=>{
    bays(f,10.8,(x,w)=>{
      const width=Math.min(w-.42,4.21);
      if(width<.6) return;
      f.box('detail',x,2.09,width,2.72,.29);
      f.box('trim',x,1.92,width+.19,.14,.12);
      f.box('trim',x,4.79,width+.14,.14,.16);
      f.box('trim',x,2.09,.075,2.72,.17,1);
      f.box('trim',x,3.44,width,.075,.15,0);
    });
    band(f,6.75,.24);
    band(f,7.05,.14,.13);
    // Ember S0 R55 (factory range): a plinth course at the foot.
    f.box('trim',0,0.3,2*f.half,0.42,0.08,1);
  });
  shell(g,theatre,8.38,2.62,[-0.18,1],{2:{draw(f){
    for(const x of [-4,0,4]){
      f.opening(x,0.33,1.87,2.31,0.83,true);
      f.opening(x,4.85,1.46,1.82,0.61);
      // Ember s1 r71: grounded threshold steps and keystones close the
      // three theatre arches.
      f.box(f.stone,x,0.02,2.35,0.18,0.09,1);
      f.box(f.stone,x,3.26,0.44,0.50,0.09,0);
    }
    for(const sign of sides) f.pilaster(sign*5.28,0.21,7.58,0.47);
    pediment(f,8.03,11.12,1.73);
    band(f,4.19,0.27);
  }}},f=>{
    bays(f,4.71,x=>{
      serviceWindow(f,x,3.23,1.31,2.14);
      // Ember S0 R55 (theatre sides): a dressed sill under the
      // service window.
      f.box(f.stone,x,2.99,1.62,0.18,0.08,1);
    });
    // Ember S0 R55 (theatre sides): a plinth course and corbels
    // under the eave at close range.
    f.box(f.stone,0,0.3,2*f.half,0.42,0.08,1);
    if(f.detail>=2 && f.half>2.2) bays(f,5.0,x=>f.box(f.stone,x,7.55,0.42,0.34,0.09,0));
  });
  shell(g,shop,6.13,1.87,[-0.16,1],{1:{draw(f){
    f.opening(0,0.33,2.47,2.51,0.62,true);
    for(const sign of sides) f.opening(sign*4.96,1.02,3.67,2.51);
    cornice(f,5.37);
    // Ember s1 r71: a threshold step, door keystone and dressed hoods
    // over the two shop lights.
    f.box(f.stone,0,0.02,2.95,0.18,0.09,1);
    f.box(f.stone,0,3.20,0.46,0.50,0.09,0);
    for(const sign of sides) f.box(f.stone,sign*4.96,3.66,3.95,0.22,0.10,1);
  }}},f=>{
    bays(f,5.37,x=>{
      serviceWindow(f,x,1.77,1.61,1.94);
      // Ember S0 R55 (shop sides): a dressed sill under the
      // service window.
      f.box(f.stone,x,1.53,1.92,0.18,0.08,1);
    });
    // Ember S0 R55 (shop sides): a plinth course and corbels
    // under the eave at close range.
    f.box(f.stone,0,0.3,2*f.half,0.42,0.08,1);
    if(f.detail>=2 && f.half>2.2) bays(f,5.0,x=>f.box(f.stone,x,5.45,0.42,0.34,0.09,0));
  });
}

export function barra(g,[base,gallery,lantern]) {
  const palette=['stone','roof','trim','detail'];
  shell(g,base,5.17,0.83,[0,1],{5:{draw(f){
    f.opening(0,0.31,1.66,2.38,0.77,true);
    for(const sign of sides) {
      f.opening(sign*3.13,1.41,1.07,1.62,0.34);
      f.box('trim',sign*3.13,1.24,1.34,0.13,0.09,1);
      f.pilaster(sign*4.28,0.22,4.19,0.43);
    }
    f.box('trim',0,0.18,2.3,0.17,0.07,1);
    // Ember s0 r70: a wider grounded landing step, dressed jambs and a
    // keystone at the arched entrance, hoods over the flanking windows,
    // base and cap slabs on the corner standards and close-range corbels
    // carrying the eaves band of the keeper range.
    f.box('trim',0,0.02,3.15,0.18,0.085,1);
    f.box('trim',0,3.16,0.36,0.58,0.075,1);
    for(const sign of sides){
      f.box('trim',sign*1.03,0.28,0.27,2.46,0.085,1);
      f.box('trim',sign*3.13,3.42,1.52,0.19,0.08,1);
      f.box('trim',sign*4.28,0.2,0.68,0.26,0.085,1);
      f.box('trim',sign*4.28,4.02,0.64,0.25,0.085,1);
    }
    if(f.detail>=1) bays(f,1.55,x=>f.box('trim',x,4.14,0.42,0.3,0.08,0));
    band(f,4.51,0.26);
  }}},f=>{
    bays(f,3.83,x=>{
      f.opening(x,1.41,1.02,1.62,0.34);
      f.box('trim',x,1.24,1.28,0.13,0.09,1);
    });
    // Ember s0 r70: a dressed plinth course, corner strips closing each
    // face and end corbels carrying the eaves band of the keeper range.
    f.box('trim',0,0.3,2*f.half-0.4,0.38,0.085,1);
    for(const s of sides){
      f.box('trim',s*(f.half-0.28),0.3,0.42,4.4,0.09,1);
      if(f.detail>=1 && f.half>1.4) f.box('trim',s*(f.half-0.72),4.14,0.4,0.3,0.08,0);
    }
    band(f,4.51,0.26);
  },{palette});
  const {x,z}=gallery;
  const n=24+8*g.quality;
  const shaft=[[4.36,5.03],[4.36,6.41,'trim'],[4.13,6.75,'trim'],[3.91,6.75,'trim']];
  for(let i=0;i<9;i++){
    const y=6.75+5.33*i, r=3.91-i*0.134;
    const c=i%2 ? 'roof' : 'stone';
    shaft.push([r-0.134,y+5.33,c]);
    // The jambs overlap the tapered shaft even at the head of each light.
    for(const sign of sides) {
      g.box('detail',x,y+1.67,z+sign*(r-0.13),0.69,1.42,0.36);
      for(const dx of [-0.41,0.41]) g.box('trim',x+dx,y+1.57,z+sign*(r-0.105),0.13,1.64,0.38);
      for(const h of [1.52,3.12]) g.box('trim',x,y+h,z+sign*(r-0.074),1.03,0.14,0.41);
      if(g.quality) g.ranges[0].box('trim',x,y+2.52,z+sign*(r-0.09),0.72,0.062,0.42);
      // The east and west faces carry the same stair lights as the
      // north and south faces of the tapered shaft.
      g.box('detail',x+sign*(r-0.13),y+1.67,z,0.36,1.42,0.69);
      for(const dz of [-0.41,0.41]) g.box('trim',x+sign*(r-0.105),y+1.57,z+dz,0.38,1.64,0.13);
      for(const h of [1.52,3.12]) g.box('trim',x+sign*(r-0.074),y+h,z,0.41,0.14,1.03);
    }
  }
  shaft.push([3.06,54.72,'trim'],[3.71,55.33,'trim'],[4.64,55.78,'stone'],
    [4.67,56.26,'stone'],[2.29,56.26,'stone'],[2.24,57.86,'stone'],
    [2.28,58.15,'roof'],[1.87,58.15,'roof'],[1.87,60.68,'detail'],
    [1.98,60.68,'roof'],[1.92,61.03,'roof'],[1.39,61.52,'roof'],
    [0.61,61.89,'roof'],[0,lantern.h,'roof']);
  courses(g,x,z,n,shaft);
  const post=(angle,r,y,h,w,key,batch=g)=>
    batch.box(key,x+r*Math.sin(angle),y,z+r*Math.cos(angle),w,h,w,angle);
  for(let i=0;i<32;i++){
    const a=2*Math.PI*i/32;
    post(a,4.39,56.17,1.22,0.088,'trim',i%2 ? g.ranges[1] : g);
    if(i%2===0) post(a,1.87,58.09,2.66,0.13,'roof');
  }
  for(const y of [56.74,57.29]) courses(g,x,z,n,[[4.33,y],[4.47,y,'trim'],
    [4.47,y+0.096,'trim'],[4.33,y+0.096,'trim'],[4.33,y,'trim']]);
}

function monasteryWing(f) {
  bays(f,6.54,x=>{
    for(const [y,w,h] of [[1.84,1.17,1.81],[6.44,1.28,2.18]]){
      if(f.detail) sash(f,x,y,w,h);
      else f.box(f.dark,x,y,w,h,0.27);
    }
  });
  band(f,4.93,0.25);
  band(f,f.eave-0.67,0.22);
}

export function lorvao(g,p) {
  // The actual entrance range borders the southern edge of the open court.
  // Keep the taller church and both belfries on this wing.
  function range(f) {
    // A continuous sill replaces individual ledges along the outer ranges.
    // Keep the closely spaced bays around the courtyard.
    if(f.half<1.92) return;
    bays(f,7.19,x=>{
      for(const y of [1.84,6.44]) {
        f.box('detail',x,y,1.31,2.06,0.271);
        if(f.detail) f.box('trim',x,y-0.18,1.64,2.44,0.318,1);
        if(f.detail>=2) f.box('trim',x,y,0.077,2.06,0.184,0);
      }
    });
    band(f,6.18,0.19);
    band(f,10.43,0.21);
  }
  shell(g,p,11.02,2.68,[1,0.2],{25:{draw(f){
    f.opening(0,0.41,3.84,3.44,1.81,true);
    for(const sign of sides) {
      f.opening(sign*4.92,0.42,1.81,2.84,0.89,true);
      for(const x of [3.02,6.64]) f.pilaster(sign*x,0.25,9.89,0.61);
      f.opening(sign*4.92,6.72,1.54,2.13,0.52);
    }
    band(f,6.11,0.34);
    cornice(f,10.36);
  }}},range,{court:cloister});
  const upper=[[29.97,39.68],[48.76,39.68],[48.76,31.48],[29.97,31.48]];
  shell(g,{...p,rings:[upper]},10.71,5.19,[0,1],{0:{draw(f){
    f.opening(0,2.46,3.56,3.28,1.61);
    for(const sign of sides){
      for(const x of [3.19,7.71]) f.pilaster(sign*x,1.05,8.85,0.63);
      niche(f,sign*5.49,3.12);
    }
    cornice(f,10.03);
    pediment(f,10.47,16.91,4.27);
    wheel(f,11.92,0.81,8);
  }}},null,{lift:10.81});
  for(const x of [26.41,52.26]) pavilion(g,p,x,36.57,6.16,10.78,30.73,34,stone,f=>{
    for(const y of [3.35,8.76,13.61]) band(f,y,0.28);
    if(f.edge===1) {
      f.opening(0,4.83,1.51,2.18,0.74);
      clock(f,11.04,1.12,'trim','detail');
      bells(f,14.05);
    } else {
      sash(f,0,10.05,1.17,1.82);
      f.opening(0,15.19,1.94,2.13,0.98);
      band(f,19.02,0.21);
    }
  });
}

export function santaCruz(g,[church,abbey]) {
  shell(g,abbey,10.97,3.03,[1,0],{},f=>{
    monasteryWing(f);
    band(f,0.55,0.42);
  },{court:cloister});
  shell(g,church,19.86,5.23,[0,1],{2:{draw(f){
    archivolts(f,0.47,4.21,4.51,2.49,4);
    for(const sign of sides){
      for(const x of [3.34,4.19]) f.box(f.stone,sign*x,0.36,0.48,8.15,0.12);
      f.box(f.stone,sign*7.26,0.24,1.46,18.75,0.12);
      niche(f,sign*5.34,10.26);
      niche(f,sign*2.83,9.24);
      // Framed blind panels flank the Manueline portal at ground level,
      // below the niches, in the manner of the royal tomb recesses.
      f.box('detail',sign*5.7,0.5,2.1,3.5,0.24,1);
      f.box('trim',sign*5.7,0.36,2.44,0.18,0.09,1);
      f.box('trim',sign*5.7,2.2,0.16,3.5,0.07,0);
    }
    band(f,8.68,0.32);
    f.opening(0,12.41,3.67,3.36,1.96,false,true);
    cornice(f,19.14);
    pediment(f,19.68,14.87,4.08);
  }}},f=>{
    bays(f,6.34,(x,w)=>{
      f.opening(x,11.42,1.41,3.69,0.88);
      // Stepped buttress strips divide the tall side lights.
      f.box(f.stone,x-w/2+0.32,0.4,0.55,17.9,0.12);
    });
    band(f,18.91,0.28);
  });
  for(const sign of sides) {
    const x=sign*7.42;
    courses(g,x,17.42,8,[[1.17,19.48],[1.17,23.96,'stone'],[1.26,24.26,'trim'],
      [1.26,24.63,'trim'],[0.88,24.73,'stone'],[0.19,27.47,'trim'],[0,28.05,'trim']]);
  }
  g.box('trim',0,24.92,17.12,0.19,2.61,0.19);
  g.box('trim',0,26.67,17.12,1.49,0.18,0.18);
}

export function seia(g,p) {
  shell(g,p,12.13,4.22,[0,1],{1:{draw(f){
    f.opening(0,0.38,2.82,3.12,1.11,true);
    // Ember R5: lioz threshold steps at the portal, sills under the
    // upper central and flanking lights, corner pilasters closing
    // the whitewashed front, and corbels below its cornice.
    f.box(f.stone,0,0.02,4.3,0.24,0.07,1);
    f.box(f.stone,0,0.2,3.5,0.18,0.05,1);
    f.box(f.stone,0,6.13,2.5,0.2,0.07,1);
    if(f.detail>=2) bays(f,1.8,x=>f.box(f.stone,x,10.62,0.42,0.32,0.07,0));
    pediment(f,4.93,5.49,0.98);
    f.opening(0,6.41,1.93,2.42,0.96);
    for(const sign of sides) {
      for(const x of [3.07,4.81]) f.pilaster(sign*x,0.23,11.06,0.51);
      if(f.half>8.5) f.pilaster(sign*(f.half-0.42),0.28,11.4,0.44);
      f.opening(sign*3.91,2.29,0.74,1.53,0.39);
      f.box(f.stone,sign*3.91,2.01,1.3,0.2,0.07,1);
    }
    cornice(f,11.37);
    pediment(f,12.01,10.23,2.87);
  }}},f=>{
    // Ember R5: sills under the nave lights, division strips, a
    // plinth course and corbels on the side walls.
    bays(f,4.96,(x,step)=>{
      f.opening(x,5.87,1.33,2.83,0.72);
      f.box(f.stone,x,5.59,1.85,0.2,0.07,1);
      if(step>3) f.box(f.stone,x-step/2+0.26,0.3,0.42,11.1,0.09,1);
    });
    band(f,0.3,0.35,0.08);
    if(f.detail>=2 && f.half>2) bays(f,1.8,x=>f.box(f.stone,x,10.65,0.4,0.32,0.07,0));
    band(f,11.43,0.19);
  });
  for(const x of [-8.14,7.58]) pavilion(g,p,x,17.59,3.86,11.81,19.47,21,stone,f=>{
    // Ember R5: corner strips below the belfry pilasters and a
    // deeper sill under each bell opening.
    if(f.half>1.3) for(const s of sides) f.box(f.stone,s*(f.half-0.3),0.25,0.34,2.5,0.09,1);
    f.box(f.stone,0,2.91,2.3,0.2,0.07,1);
    if(f.edge===1) clock(f,1.32,0.91,'trim','detail');
    else band(f,1.21,0.18);
    bells(f,2.05);
  });
}
