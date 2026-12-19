import { masonry, pane } from './frontages.js';
import { roof, walls } from './w346-coast.js';
import { hip, gable, windows } from './w346-public.js';
import { turned } from './w346-models.js';
import { edgeFrame } from './civic.js';
import { crossAt } from './parish-fronts.js';
import { facadeProfiles } from './facade-profiles.js';
import { facadePlinth } from './facade-plinth.js';
import { profile26 } from './facade-profiles-r26.js';
import { profile28 } from './facade-profiles-r28.js';

const stone = 'basalt';
const palette = ['white',stone,'dark','tile'];

export const heritageSites = {
  'museu-carlos-machado-santo-andre': [museum,palette],
  'igreja-das-angustias-horta': [angustias,palette,{}, { dark:0x233d34 }],
  'palacio-da-fonte-bela': [palace,palette,{}, { white:0xf5ebd2, basalt:0x575250 }],
  'igreja-do-porto-da-cruz': [porto,palette,{}, { dark:0x30474e }],
  'capela-de-santa-catarina-funchal': [chapel,palette,{}, { basalt:0x915348 }],
  'termas-do-carapacho': [baths,palette,{}, { basalt:0x76777a, dark:0x335865 }],
};

// Every roof starts on a continuous slab with the same court openings
// as its walls. Draw the masonry plinth down to the lowest survey grade.
function envelope(batch,layout,h,draw,profiles,band) {
  roof(batch,layout.parts.main.rings,()=>h,'tile');
  const foot=Math.min(-.5,...layout.grades)-.4;
  walls(batch,layout,(f,i,w,a,b,hole)=>{
    if (profiles && !hole) {
      const axis=edgeFrame(layout.parts.main.rings[0],i,i+1);
      const seat=facadePlinth(batch,axis,profiles[i],foot,3.8);
      seat.plinth(stone,.24);
      f=seat.face;
    } else f.rect(stone,-w,w,foot,.24);
    if (band && !hole) band(f,i,w);
    else f.rect(stone,-w,w,h-.24,h);
    draw(f,i,w,.24,h-.24,hole);
  });
}

// Ashlar-dressed course on the surveyed wall plane, pale joints tied
// into the wall surface so no triangle stands proud of the plan.
function ashlarSpan(f,l,r,y0,y1,pitch,joint=.09) {
  const n=Math.max(1,Math.ceil((r-l)/pitch));
  for (let j=0;j<n;j++) {
    const a=l+(r-l)*j/n, b=l+(r-l)*(j+1)/n, end=j<n-1 ? b-joint : b;
    f.rect(stone,a,end,y0,y1);
    if (j<n-1) f.rect('white',b-joint,b,y0,y1);
  }
}

// Alternating basalt quoins clasping one end of an elevation.
function quoins(f,w,y,h,q,courses,side) {
  const step=(h-y)/courses;
  for (let c=0;c<courses;c++) {
    const y0=y+step*c, y1=y+step*(c+1), long=c%2===0, len=long ? q : q*.58;
    if (side<0) {
      f.rect(stone,-w,-w+len,y0,y1);
      if (!long) f.rect('white',-w+len,-w+q,y0,y1);
    } else {
      f.rect(stone,w-len,w,y0,y1);
      if (!long) f.rect('white',w-q,w-len,y0,y1);
    }
  }
}

// Recessed round light with a dressed stone ring in an elevation plane.
function stoneOculus(f,cx,cy,inner,outer,segments,z=0) {
  for (let j=0;j<segments;j++) {
    const a=2*Math.PI*j/segments, b=2*Math.PI*(j+1)/segments;
    f.quad(stone,[cx+inner*Math.cos(a),cy+inner*Math.sin(a),z],
      [cx+outer*Math.cos(a),cy+outer*Math.sin(a),z],
      [cx+outer*Math.cos(b),cy+outer*Math.sin(b),z],
      [cx+inner*Math.cos(b),cy+inner*Math.sin(b),z]);
    f.triangle('dark',[cx,cy,z],
      [cx+inner*Math.cos(a),cy+inner*Math.sin(a),z],
      [cx+inner*Math.cos(b),cy+inner*Math.sin(b),z]);
  }
}

function museumPediment(f,eave) {
  const gw=2.95, inner=gw-.36, base=eave+.26, apex=eave+1.85, ip=apex-.44;
  f.rect(stone,-gw,gw,eave,base);
  for (const s of [-1,1]) {
    if (s<0) f.quad(stone,[-gw,base],[-inner,base],[0,ip],[0,apex]);
    else f.quad(stone,[inner,base],[gw,base],[0,apex],[0,ip]);
  }
  f.triangle('white',[-inner,base,.07],[inner,base,.07],[0,ip,.07]);
  const cy=base+(ip-base)*.5;
  f.rect(stone,-.46,.46,cy-.52,cy-.44);
  stoneOculus(f,0,cy,.27,.42,12);
  crossAt(f,stone,0,apex,.72);
}

// A pair of profiled jambs set within the width of the portico.
function portico(f,l,r,y,h,tier) {
  const shaft=(r-l)*.115;
  for (const x of [l,r-shaft]) {
    const s=shaft*.21;
    f.rect(stone,x,x+shaft,y,y+.46);
    f.rect('white',x,x+s,y+.46,h-.5);
    f.rect(stone,x+s,x+shaft-s,y+.46,h-.5);
    f.rect('white',x+shaft-s,x+shaft,y+.46,h-.5);
    f.rect(stone,x,x+shaft,h-.5,h);
  }
  windows(f,l+shaft,r-shaft,y,h,1,tier,[0],true);
}

// The convent and the school share two-storey volcanic stone frames.
// Use deep reveals only along the main elevation and cloister.
function wing(f,w,y,h,tier,front,court=false) {
  if (w<1.46 || (!front && tier===2)) return f.rect('white',-w,w,y,h);
  const mid=(h+y)/2, count=Math.max(1,Math.round(w/(front ? 2 : 2.85)));
  const detail=front || court ? tier : Math.max(1,tier);
  f.rect(stone,-w,-w+.34,y,h);
  f.rect(stone,w-.34,w,y,h);
  windows(f,-w+.34,w-.34,y,mid-.17,count,detail,[],court);
  f.rect(stone,-w+.34,w-.34,mid-.17,mid+.17);
  windows(f,-w+.34,w-.34,mid+.17,h,count,detail);
}

function museum(g,layout,entry,tier) {
  const batch=masonry(g);
  const near=!tier;
  envelope(batch,layout,8.52,(f,i,w,y,h,hole)=>{
    if (!hole && i===27) {
      // The narrow public return has tall volcanic stone frames
      // below the convent's continuous pale cornice.
      const mid=4.18, head=h-.32, q=near ? .5 : 0;
      if (q) {
        quoins(f,w,y,h,q,14,-1);
        quoins(f,w,y,h,q,14,1);
        ashlarSpan(f,-w+q,w-q,mid,mid+.34,2.4,.08);
        ashlarSpan(f,-w+q,w-q,head,h,3,.09);
      } else {
        f.rect(stone,-w,w,mid,mid+.34);
        f.rect(stone,-w,w,head,h);
      }
      windows(f,-w+q,w-q,y,mid,3,tier,[],true);
      windows(f,-w+q,w-q,mid+.34,head,3,tier);
      return;
    }
    if (hole || i!==21) return wing(f,w,y,h,tier,false,hole);
    const q=near ? .55 : 0;
    if (q) {
      quoins(f,w,y,h,q,16,-1);
      quoins(f,w,y,h,q,16,1);
    }
    for (const [l,r] of [[-w+q,-7],[7,w-q]]) {
      windows(f,l,r,y,4.14,5,Math.max(1,tier));
      const inset=.26, a=l+inset, b=r-inset;
      f.rect(stone,l,a,4.14,4.48);
      f.rect(stone,b,r,4.14,4.48);
      f.quad(stone,[a,4.14],[b,4.14],[b,4.38,.22],[a,4.38,.22]);
      f.quad('white',[a,4.38,.22],[b,4.38,.22],[b,4.48],[a,4.48]);
      windows(f,l,r,4.48,h,5,tier);
    }
    for (let j=0;j<3;j++) {
      const l=-7+14*j/3, r=l+14/3;
      portico(f,l,r,y,4.14,tier);
      if (near) ashlarSpan(f,l,r,4.14,4.48,1.75,.07);
      else f.rect(stone,l,r,4.14,4.48);
      const left=l+.25,right=r-.25;
      f.rect(stone,l,left,4.48,h);
      f.rect(stone,right,r,4.48,h);
      windows(f,left,right,4.48,h,1,tier,[],true);
    }
    if (near) museumPediment(f,h+.24);
  },profile26[entry.id],near ? (f,i,w)=>{
    if ([21,27,10,26,24].includes(i)) ashlarSpan(f,-w,w,8.28,8.52,3.2,.09);
    else f.rect(stone,-w,w,8.28,8.52);
  } : null);
  // Four pitched wings leave the irregular cloister open. The rear
  // service ranges follow the long narrow legs of the mapped convent.
  hip(batch,-32.8,22.6,18.8,27.87,8.52,entry.heightM);
  hip(batch,-15.4,18.1,-7.2,2.4,8.52,11.02);
  hip(batch,-15.35,-10.25,2.4,18.8,8.52,10.22);
  hip(batch,5.94,18.1,2.4,18.8,8.52,11.4);
  hip(batch,14,18.1,-42.7,-7.2,8.52,9.95);
  hip(batch,-3.1,4.78,-40.4,-7.5,8.52,10.8);
  batch.finish();
}

// Dressed basalt side portal with pilasters, lintel, cornice and a
// recessed round light on a whitewashed flank.
function sidePortal(f,l,r,y,h) {
  const cx=(l+r)/2, half=(r-l)/2;
  f.rect('white',l,r,y,h,.07);
  const ph=Math.min(.2,half*.14), jamb=.3;
  const doorHalf=Math.min(1.0,half-ph-.06), outer=doorHalf+jamb;
  const spring=Math.min(3.55,h-2.15);
  f.rect(stone,l,l+ph,y,h);
  f.rect(stone,r-ph,r,y,h);
  f.rect(stone,cx-doorHalf-jamb,cx-doorHalf,y,spring);
  f.rect(stone,cx+doorHalf,cx+doorHalf+jamb,y,spring);
  f.rect('dark',cx-doorHalf,cx+doorHalf,y,spring,.02);
  f.rect(stone,cx-outer,cx+outer,spring,spring+.34);
  f.rect(stone,cx-half+.1,cx+half-.1,spring+.34,spring+.54);
  f.rect(stone,cx-.14,cx+.14,spring,spring+.54);
  const cy=(spring+.54+h)/2;
  f.rect(stone,cx-.42,cx+.42,cy-.48,cy-.4);
  stoneOculus(f,cx,cy,.24,.38,10);
}

// Two octagonal spires, each supported by four arched belfry walls.
function belfry(batch,x,z,w,y,h,tier) {
  const ring=[[x-w,z+w],[x+w,z+w],[x+w,z-w],[x-w,z-w]];
  for (let i=0;i<4;i++) {
    const f=batch.face(edgeFrame(ring,i,i+1));
    f.rect(stone,-w,-w+.34,y,8.63);
    f.rect(stone,w-.34,w,y,8.63);
    windows(f,-w+.34,w-.34,y,8.63,1,tier,[],true);
    if (!tier) ashlarSpan(f,-w,w,8.63,8.81,2.4,.07);
    else f.rect(stone,-w,w,8.63,8.81);
    f.quad('white',[-w,8.81],[w,8.81],[w-.09,8.98,.09],[-w+.09,8.98,.09]);
  }
  roof(batch,[ring],()=>8.98,stone);
  turned(batch,x,z,8,[[8.98,w*.88],[9.14,w*.88,stone],[h,0,stone]]);
}

function angustias(g,layout,entry,tier) {
  const batch=masonry(g);
  const near=!tier;
  envelope(batch,layout,5.94,(f,i,w,y,h)=>{
    if (i!==18) {
      if (near && i===13 && w>5) {
        const half=1.55;
        const side=Math.ceil((w-half)/3.5);
        windows(f,-w,-half,y,h,side,tier,[],true);
        windows(f,half,w,y,h,side,tier,[],true);
        sidePortal(f,-half,half,y,h);
        return;
      }
      if (w<2.1 || tier===2) return f.rect('white',-w,w,y,h);
      return windows(f,-w,w,y,h,Math.ceil(w/3.5),tier,[],true);
    }
    for (const [l,r,n] of [[-w,-6,1],[-6,6,3],[6,w,1]]) {
      windows(f,l,r,y,2.86,n,tier,n===3 ? [0,1,2] : [],true);
      f.quad(stone,[l,2.86],[r,2.86],[r-.16,3.04,.18],[l+.16,3.04,.18]);
      f.quad('white',[l+.16,3.04,.18],[r-.16,3.04,.18],[r,3.12],[l,3.12]);
      windows(f,l,r,3.12,h,n,tier,[],true);
    }
  },profile28[entry.id],near ? (f,i,w)=>{
    if (w>=2) ashlarSpan(f,-w,w,5.7,5.94,4.0,.09);
    else f.rect(stone,-w,w,5.7,5.94);
  } : null);
  for (const x of [-8.28,9.04]) belfry(batch,x,17.35,2.36,5.94,entry.heightM,tier);
  hip(batch,-5.84,6.32,-11,19.05,5.94,7.77);
  hip(batch,-3.75,6.24,-23.48,-11,5.94,7.23);
  hip(batch,-12.56,-5.84,-10.96,1.8,5.94,7.28);
  // A scalloped fronton between the towers, with a returned stone cap.
  const f=batch.face({at:(u,y,t)=>[u*.96+.38,y,
    19.734+t-.037*Math.min(1,Math.max(0,(y-5.94)/.4))]});
  const n=[32,16,8][tier];
  const crest=x=>6.13+2.36*Math.cos(x*Math.PI/12)**4+.46*Math.sin(x*Math.PI/3)**2;
  for (let j=0;j<n;j++) {
    const l=12*j/n-6, r=12*(j+1)/n-6, p=crest(l), q=crest(r);
    f.quad('white',[l,5.94],[r,5.94],[r,q],[l,p]);
    f.quad(stone,[l,p],[r,q],[r,q+.3],[l,p+.3]);
    f.quad(stone,[l,p+.3],[r,q+.3],[r,q+.3,.56],[l,p+.3,.56]);
    f.quad('white',[r,5.94,.56],[l,5.94,.56],[l,p+.3,.56],[r,q+.3,.56]);
  }
  for (const x of [-6,6]) {
    const a=x<0 ? .56 : 0, b=.56-a;
    f.quad(stone,[x,5.94,a],[x,5.94,b],[x,6.43,b],[x,6.43,a]);
  }
  // The documented Sacred Heart medallion reads as a single silhouette
  // against the tympanum at each distance.
  const relief=(x,y)=>[x,y,-.022];
  const centre=relief(0,7.44), arc=[20,12,8][tier];
  for(let i=0;i<arc;i++) {
    const a=2*Math.PI*i/arc,b=2*Math.PI*(i+1)/arc;
    f.triangle(stone,centre,relief(.64*Math.cos(a),7.44+.64*Math.sin(a)),
      relief(.64*Math.cos(b),7.44+.64*Math.sin(b)));
  }
  const heart=[[0,7.09],[.43,7.56],[.28,7.79],[0,7.68],[-.28,7.79],[-.43,7.56]];
  for(let j=0;j<heart.length;j++) f.triangle('white',[0,7.49,-.029],
    [...heart[j],-.029],[...heart[(j+1)%heart.length],-.029]);
  crossAt(f,stone,0,8.63,.98);
  batch.finish();
}

function palace(g,layout,entry,tier) {
  const batch=masonry(g);
  envelope(batch,layout,8.88,(f,i,w,y,h)=>{
    if (i!==0) return wing(f,w,y,h,tier,false);
    for (const [l,r] of [[-w,-6],[6,w]]) {
      windows(f,l,r,y,4.2,6,tier);
      f.rect(stone,l,r,4.2,4.58);
      windows(f,l,r,4.58,h,6,tier);
    }
    // The high central portal anchors the long low palatial frontage.
    const portal=2.8;
    windows(f,-6,-portal,y,4.2,1,tier);
    windows(f,portal,6,y,4.2,1,tier);
    portico(f,-portal,portal,y,4.2,tier);
    f.quad(stone,[-6,4.2],[-6,4.56,.36],[6,4.56,.36],[6,4.2]);
    f.quad(stone,[-6,4.56,.36],[-6,4.58],[6,4.58],[6,4.56,.36]);
    // Recessed balcony behind the iron rail, flush with the street edge.
    for (let j=0;j<3;j++) {
      const l=-6+4*j,r=l+4;
      f.rect('white',l,l+.68,4.58,h);
      f.rect('white',r-.68,r,4.58,h);
      pane(f,l+.68,r-.68,4.58,h,tier===2 ? .26 : .72,stone,!tier,true);
    }
    f.rect(stone,-6,6,5.46,5.61);
    for (let j=0;j<(tier===2 ? 6 : 24);j++) {
      const x=-6+(j+.5)*(tier===2 ? 2 : .5);
      f.rect(stone,x-.052,x+.052,4.58,5.46);
    }
  },facadeProfiles[entry.id]);
  hip(batch,-28.65,30.96,29.16,39.46,8.88,entry.heightM);
  hip(batch,5,17.66,.35,29.16,8.88,11.37);
  hip(batch,-28.33,-15.65,17.9,29.16,8.88,11.35);
  hip(batch,-26.96,29,-42.08,-33.95,8.88,11.22);
  hip(batch,-7.75,5.44,-33.95,-10,8.88,11.32);
  hip(batch,-4.62,4.29,-10,18.61,8.88,10.96);
  hip(batch,5.92,31.25,-11.3,-.16,8.88,11.46);
  batch.finish();
}

// The free-standing campanile is outside this OSM building. Reproduce
// the nave's repeated inclined concrete fins and narrow coloured lights.
function porto(g,layout,entry,tier) {
  const batch=masonry(g);
  envelope(batch,layout,6.84,(f,i,w,y,h)=>{
    if (i===0) {
      f.rect(stone,-w,-4,y,1.34);
      f.rect(stone,4,w,y,1.34);
      f.rect('white',-w,-4,1.34,h);
      f.rect('white',4,w,1.34,h);
      pane(f,-4,4,y,3.8,[.8,.58,.35][tier],stone,!tier,true);
      f.quad(stone,[-4,3.8],[4,3.8],[4,4.13,.53],[-4,4.13,.53]);
      for (let k=0;k<4;k++) {
        const a=-4+2*k;
        const centre=a+1, backing=tier===2 ? .10 : .21;
        f.rect('white',a,a+.56,4.2,h);
        pane(f,a+.56,a+1.44,4.2,5.67,backing,stone,false,false);
        // The four pale figures sit on the shared stone gallery above the doors.
        const d=backing-.08, p=[centre,5.29,d];
        f.quad('white',[centre-.24,4.2,d],[centre+.24,4.2,d],[centre+.14,4.94,d],[centre-.14,4.94,d]);
        f.triangle('white',[centre-.14,4.94,d],[centre+.14,4.94,d],p);
        f.rect('white',a+.56,a+1.44,5.67,h);
        f.rect('white',a+1.44,a+2,4.2,h);
      }
    } else if (i===1 || i===7) {
      const n=[12,9,6][tier];
      for (let k=0;k<n;k++) {
        const l=-w+2*w*k/n, r=-w+2*w*(k+1)/n;
        const x=r-.61, d=[.68,.46,.24][tier];
        f.quad('white',[l,y],[x,y,d],[x,h,d],[l,h]);
        f.quad('dark',[x,y,d],[r,y],[r,h],[x,h,d]);
        if (tier!==2) {
          f.triangle(stone,[l,y],[r,y],[x,y,d]);
          f.triangle(stone,[l,h],[x,h,d],[r,h]);
        }
      }
    } else f.rect('white',-w,w,y,h);
  },facadeProfiles[entry.id]);
  gable(batch,9.12,-11.12,19.022,6.84,entry.heightM-.24,stone,true);
  hip(batch,-3.48,4.52,-22.12,-11.12,6.84,8.52);
  batch.finish();
}

function chapel(g,layout,entry,tier) {
  const batch=masonry(g);
  const near=!tier;
  envelope(batch,layout,3.42,(f,i,w,y,h)=>{
    if (i===11) {
      // Stone narthex between the nave and the small corner bell stage.
      const l=-w, r=w-2.41, d=1.38;
      f.rect('white',r,w,y,h);
      const back=batch.face({at:(u,v,t)=>[1.1525+u,v,8.546-d+t]});
      windows(back,l,r,y,h,1,tier,[0],true);
      f.quad(stone,[l,y],[r,y],[r,y,d],[l,y,d]);
      f.quad(stone,[l,h,d],[r,h,d],[r,h],[l,h]);
      for (const x of [l,r]) {
        const a=x===l ? 0 : d, b=d-a;
        f.quad('white',[x,y,a],[x,y,b],[x,h,b],[x,h,a]);
      }
      for (const x of [l+.44,r-.44]) {
        const u=x+1.1525;
        turned(batch,u,8.16,[12,8,6][tier],[
          [y,.34],[.54,.34,stone],[.68,.22,stone],[2.63,.18,stone],
          [2.78,.22,stone],[2.91,.34,stone],[h,.34,stone]
        ]);
      }
    } else if (i===2 || i===8) {
      const q=near ? .5 : 0;
      if (q) {
        quoins(f,w,y,h,q,8,-1);
        quoins(f,w,y,h,q,8,1);
      }
      windows(f,-w+q,w-q,y,h,2,tier,[],true);
    } else f.rect('white',-w,w,y,h);
  },profile28[entry.id],near ? (f,i,w)=>{
    if (w>=1.6) ashlarSpan(f,-w,w,3.18,3.42,3.4,.085);
    else f.rect(stone,-w,w,3.18,3.42);
  } : null);
  hip(batch,-2.95,2.88,-4.75,8.45,3.42,4.85);
  hip(batch,-2.95,2.15,-9.88,-4.75,3.42,4.51);
  const ring=[[3.06,8.42],[5.19,8.42],[5.19,6.29],[3.06,6.29]];
  for (let i=0;i<4;i++) {
    const f=batch.face(edgeFrame(ring,i,i+1));
    f.rect('white',-1.065,-.49,3.42,4.88);
    f.rect('white',.49,1.065,3.42,4.88);
    pane(f,-.49,.49,3.42,4.88,tier ? 0 : .2,stone,false,false);
    f.rect(stone,-1.065,1.065,4.88,5.05);
  }
  hip(batch,3.06,5.19,6.29,8.42,5.05,entry.heightM);
  batch.finish();
}

function baths(g,layout,entry,tier) {
  const batch=masonry(g);
  const eave=6.42;
  g.group.userData.foundation={
    rings:layout.parts.main.rings, eave, offset:g.group.position.y,
    bottom:Math.min(-.5,...layout.grades)-.4,
  };
  envelope(batch,layout,eave,(f,i,w,y,h)=>{
    const main=i===0;
    f.rect(stone,-w,-w+.62,y,h);
    f.rect(stone,w-.62,w,y,h);
    if (main) {
      // Broad paired stone jambs separate the entrance from the
      // lower sills of the seaward arcade.
      portico(f,-3.3,3.3,y,h,tier);
      for (const [l,r] of [[-w+.62,-3.3],[3.3,w-.62]]) {
        f.rect(stone,l,r,y,.74);
        windows(f,l,r,.74,h,5,tier,[2],true);
      }
    } else if (tier===2) f.rect('white',-w+.62,w-.62,y,h);
    else windows(f,-w+.62,w-.62,y,h,i%2 ? 5 : 11,tier,[],true);
  });
  hip(batch,-25.34,25.38,-12.84,12.84,6.42,entry.heightM);
  batch.finish();
}
