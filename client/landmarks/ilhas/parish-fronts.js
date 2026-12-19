import { footingPanel, rebaseFooting } from './fort-footings.js';
import { fortFootings } from './rampart-surveys.js';
import { facadeProfiles } from './facade-profiles.js';
import { walls } from './w346-coast.js';
import { shell, range } from './w346-rebuilt.js';
import { frieze } from './inscriptions.js';
import { edgeFrame } from './civic.js';
import { masonry } from './frontages.js';
import { entranceFrame, clock, block } from './survey-fronts.js';

// Front edge in survey order, roof shoulder, nave centre, half width,
// then tower centre (along the frontage and inward), radius and crown.
const designs = {
  'igreja-do-socorro': {
    front:2, eave:9.12, centre:-1.74, nave:7.06, tower:[7.78,2.24,1.91,'rail'], socorro:true,
  },
  'igreja-de-sao-salvador-santa-cruz': {
    front:3, eave:10.7, centre:0, nave:5.82, tower:[4.04,5.91,2.31,'pyramid'], santa:true, stone:'basalt',
  },
  'igreja-matriz-de-machico': {
    front:0, eave:13, centre:1.85, nave:9.62, tower:[-9.65,7,2.52,'pyramid'], machico:true, stone:'basalt',
  },
  'igreja-matriz-de-sao-jorge-madeira': {
    front:5, eave:10.5, centre:2.22, nave:9.11, tower:[-9.47,3.37,2.55,'dome'], jorge:true, stone:'basalt',
  },
  'igreja-do-santissimo-salvador-horta': {
    front:3, eave:13.5, centre:0, nave:9.18, tower:[-11.45,3.37,2.14,'dome'], horta:true, stone:'basalt',
  },
  'igreja-de-sao-pedro-ponta-delgada': {
    front:0, eave:10.9, centre:0, nave:3.47, tower:[5.74,4.25,1.91,'dome'], pedro:true, stone:'basalt',
  },
  'igreja-do-colegio-do-funchal': {
    front:2, split:true, eave:14.3, centre:0, nave:9.55, tower:[8.72,2.38,1.96,'rail'], college:true,
  },
  'igreja-de-sao-jose-ponta-delgada': {
    front:1, eave:14.8, centre:-7, nave:9.32, tower:[-18.7,2.82,2.09,'rail'], jose:true, stone:'basalt',
  },
  'igreja-de-sao-nicolau': {
    front:4, split:true, eave:8.4, centre:0, nave:5.76, tower:[0,2.04,1.74,'dome'], nicolau:true,
  },
  'vila-do-corvo-matriz': {
    front:7, eave:9.65, centre:-1.84, nave:4.71, tower:[4.87,2.08,1.55,'spire'], corvo:true,
  },
  'igreja-de-sao-bento-ribeira-brava': {
    front:0, eave:12.52, centre:0, nave:5.84, tower:[9.49,7.92,1.86,'sphere'], bento:true,
  },
  'igreja-de-sao-miguel-arcanjo': {
    front:0, split:true, eave:10.75, centre:0, nave:6.62, tower:[8.42,3.8,2.23,'stone'], miguel:true,
    wall:'basalt', stone:'ruin',
  },
};

export const parishFronts = Object.fromEntries(Object.keys(designs).map(id =>
  [id,{build:church, distances:[130,380], ...(designs[id].horta ? {colors:{dark:0x193e36}} : designs[id].bento ? {colors:{trim:0x777479,dark:0x254967}} : {})}]));

// Build a whole bay, including the negative reveal. A peaked arch uses
// two curved halves rising towards a cusp. The five concentric bands at
// Vila Franca meet the jambs at the same offsets as the arch springing.
function opening(face, design, l, r, base, top, tier, kind, half, rise=0) {
  const {rect,quad} = face;
  const {stone='trim'} = design;
  const door = kind==='door', bell = kind==='bell', niche = kind==='niche';
  const gothic = design.miguel && door;
  const centre = (l+r)/2, a = centre-half, b = centre+half;
  const sill = door ? base : base+(top-base)*(bell ? .13 : .21);
  const band = Math.min((a-l)*.76,gothic ? .78 : door ? .36 : .22);
  const crown = top-(top-base)*(bell ? .14 : .18);
  const spring = crown-rise;
  const depth = tier ? 0 : door ? (design.jose ? 1.16 : gothic ? .56 : .41) : bell ? .32 : .17;
  if (tier===2 || (tier && !door)) {
    rect('white',l,a,base,top);
    rect('white',b,r,base,top);
    rect('white',a,b,base,sill);
    rect('dark',a,b,sill,crown);
    rect('white',a,b,crown,top);
    return;
  }
  rect('white',l,a-band,base,top);
  rect('white',b+band,r,base,top);
  if (!door) {
    rect('white',a-band,b+band,base,sill-.16);
    rect(stone,a-band,b+band,sill-.16,sill);
  }
  const rings = !tier && door ? gothic ? 5 : design.santa || design.machico ? 3 : 1 : 1;
  for (let j=0; j<rings; j++) {
    const m = j%2 ? 'white' : stone, u = band*j/rings, v = band*(j+1)/rings;
    rect(m,a-v,a-u,sill,spring);
    rect(m,b+u,b+v,sill,spring);
  }
  if (depth) {
    quad(stone,[a,sill],[a,sill,depth],[a,spring,depth],[a,spring]);
    quad(stone,[b,sill,depth],[b,sill],[b,spring],[b,spring,depth]);
    quad(stone,[a,sill],[b,sill],[b,sill,depth],[a,sill,depth]);
  }
  if (niche && !tier) {
    // Abstract stone reliquary in the shadow of each recessed niche.
    const u = centre-.19, v = centre+.19, y = sill+(spring-sill)*.54;
    rect('dark',a,b,y+.39,spring,depth);
    rect('dark',a,u,y,y+.39,depth);
    rect('white',u,v,y,y+.39,depth);
    rect('dark',v,b,y,y+.39,depth);
    quad('dark',[a,sill,depth],[centre-.38,sill,depth],[u,y,depth],[a,y,depth]);
    quad('white',[centre-.38,sill,depth],[centre+.38,sill,depth],[v,y,depth],[u,y,depth]);
    quad('dark',[centre+.38,sill,depth],[b,sill,depth],[b,y,depth],[v,y,depth]);
  } else if (!tier && door) {
    rect('dark',a,centre-.05,sill,spring,depth);
    rect(stone,centre-.05,centre+.05,sill,spring,depth);
    rect('dark',centre+.05,b,sill,spring,depth);
  } else rect('dark',a,b,sill,spring,depth);
  if (!rise) {
    if (depth) quad(stone,[a,spring,depth],[b,spring,depth],[b,spring],[a,spring]);
    rect(stone,a-band,b+band,spring,spring+band);
    rect('white',a-band,b+band,spring+band,top);
    return;
  }
  const sections = tier ? 4 : door ? 6 : 4;
  function point(i,t=0,z=0) {
    const angle = Math.PI*i/sections;
    const s = i===0 || i===sections ? 0 : Math.sin(angle);
    const y = gothic || design.nicolau || (door && (design.machico || design.santa)) ? s*(.6+.4*(1-Math.abs(Math.cos(angle)))) : s;
    return [centre-(half+t)*Math.cos(angle),spring+(rise+t)*y,z];
  }
  for (let i=0; i<sections; i++) {
    const p = point(i), q = point(i+1);
    face.triangle('dark',[centre,spring,depth],point(i+1,0,depth),point(i,0,depth));
    if (depth) quad(stone,point(i,0,depth),point(i+1,0,depth),q,p);
    for (let j=0; j<rings; j++) {
      const t = j*band/rings, u = (j+1)*band/rings;
      quad(j%2 ? 'white' : stone,point(i,t),point(i+1,t),point(i+1,u),point(i,u));
    }
    const l = point(i,band), r = point(i+1,band);
    quad('white',l,r,[r[0],top],[l[0],top]);
  }
}

export function crossAt(face, stone, x, y, h) {
  const w = .077*h;
  block(face,stone,x-w,x+w,y,y+h,2*w);
  for (const sign of [-1,1]) {
    const a = x+sign*w, b = x+sign*.36*h;
    block(face,stone,Math.min(a,b),Math.max(a,b),y+.54*h,y+.68*h,2*w);
  }
}

// All upper stages share the same tower footprint. White drums taper
// into the dome, stone cap or faceted steeple without separate meshes.
export function bellTower(batch, axis, design, height, tier) {
  const {tower:[x,d,w,style],stone='trim',eave} = design;
  const ring = [[-w,w],[w,w],[w,-w],[-w,-w]].map(([u,v])=>{
    const [a,,b] = axis.at(x+u,0,v-d);
    return [a,b];
  });
  const rail = style==='rail', sphere = style==='sphere', dome = style==='dome';
  const cap = height-(rail ? 1.35 : sphere ? 5.26 : dome ? 3.65 : style==='stone' ? 2.44 : 4.1);
  const bell = cap-(dome ? 3.28 : 4.12);
  for (let i=0; i<4; i++) {
    const f = batch.face(edgeFrame(ring,i,i+1)), {rect} = f;
    const foot = eave-.14;
    if (tier===2) {
      rect('white',-w,w,foot,bell);
      rect(stone,-w,w,bell,rail ? height : cap);
      continue;
    }
    if ((sphere || design.santa || design.machico) && i===0 && tier===0) {
      const centre = (bell-.26+foot)/2;
      rect('white',-w,w,foot,centre-.94);
      rect('white',-w,-.94,centre-.94,centre+.94);
      clock(f,centre,stone);
      rect('white',.94,w,centre-.94,centre+.94);
      rect('white',-w,w,centre+.94,bell-.26);
    } else if (design.corvo || design.nicolau || design.jorge || design.college || design.socorro || design.pedro) {
      const inner=w-.34;
      rect(stone,-w,-inner,foot,bell-.26);
      rect(stone,inner,w,foot,bell-.26);
      rect('white',-inner,inner,foot,bell-.26);
    } else rect('white',-w,w,foot,bell-.26);
    rect(stone,-w,w,bell-.26,bell);
    const inner = w-.27;
    rect(stone,-w,-inner,bell,cap);
    rect(stone,inner,w,bell,cap);
    opening(f,design,-inner,inner,bell,cap-.32,tier || i===2 ? 1 : 0,'bell',w*.45,.68);
    rect(stone,-inner,inner,cap-.32,cap);
    // Each face owns its left corner. The blocks sit on the cap,
    // outside the round drum or recessed stone spire.
    if (design.miguel || design.nicolau || design.santa) {
      const size=design.santa ? .29 : .44;
      block(f,stone,-w,-w+size,cap,cap+(design.miguel ? .84 : .63),size);
    }
    if (rail) {
      rect(stone,-w,w,cap,cap+.52);
      block(f,stone,-w,-w+.46,cap+.52,height,.46);
    }
  }
  const f = batch.face({at:(u,y,z)=>axis.at(x+u,y,z-d)});
  const roof = rail ? (tier===2 ? height : cap+.52) : cap;
  f.quad(stone,[-w,roof,-w],[w,roof,-w],[w,roof,w],[-w,roof,w]);
  if (rail) return;
  const n = style==='pyramid' || tier===2 ? 4 : 8;
  const tip = dome ? height-1.06 : sphere ? height-.94 : height;
  const points = dome ? [[cap,w*.91],[cap+.54,w*.94],[tip-.6,w*.6],[tip,.18]]
    : [[cap,w*.93],[tip,sphere ? .11 : 0]];
  const vertex = (i,[y,r]) => style==='pyramid'
    ? [i%4===0 || i%4===3 ? -r : r,y,i%4<2 ? -r : r]
    : [r*Math.cos(i*2*Math.PI/n),y,r*Math.sin(i*2*Math.PI/n)];
  for (let i=0; i<n; i++) for (let k=1; k<points.length; k++) {
    const a = points[k-1], b = points[k];
    if (!b[1]) f.triangle(style==='stone' || style==='pyramid' ? stone : 'tile',vertex(i,a),vertex(i+1,a),[0,tip,0]);
    else if(design.bento) {
      // Blue and white bands wrap the spire. The vertices at the ends
      // of every course are shared by the adjacent faces.
      const rows=[8,4,2][tier];
      const at=(j,t)=>vertex(j,[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);
      for(let j=0;j<rows;j++) {
        const l=j/rows,r=(j+1)/rows;
        f.quad((i+j)%2?'white':'dark',at(i,l),at(i+1,l),at(i+1,r),at(i,r));
      }
    } else f.quad(dome ? stone : 'tile',vertex(i,a),vertex(i+1,a),vertex(i+1,b),vertex(i,b));
  }
  if (sphere || dome) {
    const end = points.at(-1);
    for (let i=2; i<n; i++) f.triangle(stone,vertex(0,end),vertex(i-1,end),vertex(i,end));
  }
  if (tier && (sphere || dome)) block(f,stone,-.09,.09,tip,height,.18);
  if (!tier && dome) crossAt(f,stone,0,tip,height-tip);
  if (sphere && !tier) {
    block(f,stone,-.045,.045,tip-.1,tip+.94,.09);
    // Two intersecting meridian hoops sit directly on the spire.
    for (const angle of [0,Math.PI/2]) {
      const at = (i,r) => {
        const t = i*Math.PI/6, u = r*Math.sin(t);
        return [u*Math.cos(angle),tip+.47-r*Math.cos(t),u*Math.sin(angle)];
      };
      for (let i=0; i<12; i++) f.quad(stone,at(i,.47),at(i+1,.47),at(i+1,.37),at(i,.37));
    }
  }
}

function pediment(batch, axis, design, tier) {
  const {centre:x,nave:w,eave,stone='trim',college,jose} = design;
  // Back the crest slightly into the roof end to avoid coincident faces.
  const f = batch.face({split:axis.split,at:(u,y,z)=>axis.at(u,y,z-.06)});
  const curved = design.jorge || design.horta || design.socorro || design.pedro;
  const top = eave+(curved ? 4.12 : college ? 4.91 : jose ? 3.64 : 3.1);
  const left = [[x-w,eave+1.36]];
  if (curved && tier===2) {
    left.push([x-w*.54,eave+2.94]);
  } else if (curved) {
    // Broad ogee shoulders against the sky, with a round central crest.
    for (const [t,y] of [[.85,1.52],[.66,1.95],[.55,2.88],[.44,3.54],[.25,3.98]])
      left.push([x-w*t,eave+y]);
  } else if (college || jose) {
    left.push([x-w*.72,eave+1.61],[x-w*.48,eave+1.93],[x-w*.32,top-.87]);
  }
  left.push([x-(design.horta ? .94 : .21),top]);
  const path = [...left,...left.reverse().map(([u,v])=>[2*x-u,v])];
  for (let i=1; i<path.length; i++) {
    const [l,h] = path[i-1], [r,k] = path[i];
    if(design.horta && l<0 && r>0 && tier!==2) {
      f.rect('white',l,r,eave,eave+1.04);
      clock(f,eave+1.98,stone);
      f.rect('white',l,r,eave+2.92,top-.26);
    } else f.quad('white',[l,eave],[r,eave],[r,k-.26],[l,h-.26]);
    f.quad(stone,[l,h-.26],[r,k-.26],[r,k],[l,h]);
    f.quad(stone,[l,h],[r,k],[r,k,.32],[l,h,.32]);
    f.quad('white',[r,eave,.32],[l,eave,.32],[l,h,.32],[r,k,.32]);
  }
  for (const side of [-1,1]) {
    const u = x+w*side, z = side<0 ? .32 : 0;
    f.quad(stone,[u,eave,z],[u,eave,.32-z],[u,eave+1.36,.32-z],[u,eave+1.36,z]);
  }
  if ((design.corvo || design.pedro || design.jorge || design.college || design.socorro) && tier!==2) {
    // Square finials bite into the crest at both outer shoulders.
    for (const sign of [-1,1]) {
      const u = x+sign*(w-.29);
      block(f,stone,u-.26,u+.26,eave+1.18,eave+2.18,.5);
      block(f,stone,u-.15,u+.15,eave+2.18,eave+2.86,.34);
    }
  }
  if(tier===2 && design.socorro && fortFootings['igreja-do-socorro']) f.rect(stone,x-.1,x+.1,top,top+1.1);
  else if (tier) block(f,stone,x-.1,x+.1,top,top+1.1,.2);
  else crossAt(f,stone,x,top,1.1);
}

// The big dark openings and pale wall piers remain legible across the square.
// At the middle distance only the portals retain the full arch profile.
function hasSquareFront(d) {
  return d.horta || d.santa || d.pedro || d.jorge || d.socorro || d.machico;
}

function squareFront(f, design, tier, a, b, head) {
  const {socorro,horta,pedro,jorge,stone='trim'} = design;
  const count = pedro ? 1 : jorge ? 5 : 3;
  const step = (b-a)/count, mid = Math.floor(count/2);
  const belt = head*(horta ? .43 : .57);
  for (let i=0; i<count; i++) {
    const l = a+i*step, r = l+step, centre = i===mid;
    const pier = horta ? .39 : .19;
    f.rect(stone,l,l+pier,.36,head);
    f.rect(stone,r-pier,r,.36,head);
    const u = l+pier, v = r-pier;
    if (centre || horta) {
      opening(f,design,u,v,.36,belt,tier,'door',centre ? 1.36 : 1.04,pedro ? 0 : 1.14);
    } else if (jorge || socorro) {
      opening(f,design,u,v,.36,belt,tier,'window',.77,socorro ? .68 : 0);
    } else f.rect('white',u,v,.36,belt);
    f.rect(stone,u,v,belt,belt+.43);
    const upper = horta ? head-3.13 : head;
    opening(f,design,u,v,belt+.43,upper,tier,'window',centre ? 1.02 : .76,
      socorro || horta ? .68 : 0);
    if (horta) {
      f.rect(stone,u,v,upper,upper+.32);
      opening(f,design,u,v,upper+.32,head,tier,'window',.82);
    }
  }
}

function frontage(batch,axis,design,tier,footing) {
  const {stone='trim',eave,centre:x,nave:w,college,jose,corvo,nicolau,miguel,bento} = design;
  const f = batch.face(rebaseFooting(axis,-1.2,.67,footing)), {rect} = f, head = eave-.42;
  rect(stone,-axis.left,axis.right,design.machico ? -.45 : -1.2,.36);
  rect(stone,-axis.left,axis.right,head,eave);
  for (const [a,b] of [[-axis.left,x-w],[x+w,axis.right]]) {
    if (b-a<3 || tier) rect('white',a,b,.36,head);
    else {
      const n = Math.ceil((b-a)/4.3);
      for (let j=0; j<n; j++) {
        const l = a+j*(b-a)/n, r = l+(b-a)/n;
        rect('white',l,r,.36,head*.43);
        opening(f,design,l,r,head*.43,head,tier,'window',.62);
      }
    }
  }
  if (tier===2) {
    const n = college || jose || design.horta ? 3 : 1;
    const step = 2*w/n;
    for (let j=0; j<n; j++) {
      const l = x-w+j*step;
      opening(f,design,l,l+step,.36,jose ? 5.84 : head,2,'door',jose ? 1.94 : 1.33,jose ? 1.89 : 0);
      if (jose) {
        rect(stone,l,l+step,5.84,6.18);
        opening(f,design,l,l+step,6.18,head,2,'window',j===1 ? .91 : .65);
      }
    }
    return;
  }
  const pier = college || jose ? .52 : .32;
  rect(stone,x-w,x-w+pier,.36,head);
  rect(stone,x+w-pier,x+w,.36,head);
  const a = x-w+pier, b = x+w-pier;
  if (hasSquareFront(design))
    return squareFront(f,design,tier,a,b,head);
  const row = (n,low,high,draw) => {
    const pitch = (b-a)/n;
    for (let i=0; i<n; i++) {
      const l = a+i*pitch, r = a+(i+1)*pitch;
      rect(stone,l,l+.1,low,high);
      rect(stone,r-.1,r,low,high);
      draw(l+.1,r-.1,i);
    }
  };
  if (college || jose) {
    const mid = jose ? 5.84 : 6.14, upper = head-3.13;
    row(3,.36,mid,(l,r,i)=>opening(f,design,l,r,.36,mid,tier,'door',
      jose ? 1.94 : i===1 ? 1.58 : 1.14,jose ? 1.89 : .85));
    if (jose) {
      f.quad(stone,[a,mid],[b,mid],[b,mid+.23,.21],[a,mid+.23,.21]);
      f.quad(stone,[a,mid+.23,.21],[b,mid+.23,.21],[b,mid+.34],[a,mid+.34]);
    } else rect(stone,a,b,mid,mid+.34);
    row(5,mid+.34,upper,(l,r,i)=>opening(f,design,l,r,mid+.34,upper,tier,'window',
      i===2 ? .91 : .65,college && i===2 ? .78 : 0));
    rect(stone,a,b,upper,upper+.28);
    if (college) row(4,upper+.28,head,(l,r)=>opening(f,design,l,r,upper+.28,head,tier,'niche',.54,.51));
    else row(3,upper+.28,head,(l,r,i)=>opening(f,design,l,r,upper+.28,head,tier,
      i===1 ? 'niche' : 'window',.61,i===1 ? .38 : 0));
  } else if (corvo) {
    opening(f,design,a,b,.36,5.63,tier,'door',1.22);
    if (!tier) frieze(f,a,b,5.63,6.32,'1795',stone,'white',0);
    else rect(stone,a,b,5.63,6.32);
    opening(f,design,a,b,6.32,head,tier,'window',.75);
  } else {
    const centre = miguel ? 2.92 : nicolau ? 1.89 : 1.75;
    const lintel = nicolau ? 4.65 : head*.62;
    opening(f,design,-centre,centre,.36,lintel,tier,'door',miguel ? 1.6 : 1.04,miguel ? 1.78 : 1.11);
    rect(stone,-centre,centre,lintel,lintel+.23);
    if (miguel) {
      // Recessed oculus in the rectangular bay above the pointed gate.
      const y=(head+lintel+.23)/2, r=1.36, depth=tier ? 0 : .21;
      const n=tier ? 8 : 16;
      const point=(i,r,z=0)=>[Math.cos(i*2*Math.PI/n)*r,y+Math.sin(i*2*Math.PI/n)*r,z];
      const rim=i=>{
        const [u,v]=point(i,1);
        return point(i,r/Math.max(Math.abs(u),Math.abs(v-y)));
      };
      rect('white',-centre,-r,lintel+.23,head);
      rect('white',r,centre,lintel+.23,head);
      rect('white',-r,r,lintel+.23,y-r);
      rect('white',-r,r,y+r,head);
      for(let i=0;i<n;i++) {
        const a=point(i,1), b=point(i+1,1);
        const p=point(i,1,depth), q=point(i+1,1,depth);
        if(i%(n/4)!==0) f.triangle('white',point(i,r),rim(i),rim(i+1));
        if((i+1)%(n/4)!==0) f.triangle('white',point(i,r),rim(i+1),point(i+1,r));
        f.quad(stone,a,point(i,r),point(i+1,r),b);
        if (!tier) f.quad(stone,a,b,q,p);
        f.triangle('dark',[0,y,depth],p,q);
      }
    } else opening(f,design,-centre,centre,lintel+.23,head,tier,'window',.66,nicolau ? .81 : .52);
    for (const [l,r] of [[a,-centre],[centre,b]]) {
      rect(stone,l,l+.23,.36,head);
      rect(stone,r-.23,r,.36,head);
      if (bento) {
        const middle = head/2;
        for (const [u,v] of [[.36,middle],[middle,head]]) opening(f,design,l+.23,r-.23,u,v,tier,'window',.68);
      } else {
        rect('white',l+.23,r-.23,.36,head*.29);
        opening(f,design,l+.23,r-.23,head*.29,head,tier,'window',.71,miguel ? .84 : 1.1);
      }
    }
  }
}

// The chains run around the surveyed eaves in ring order. Each pair
// closes a roof with two hips and a ridge. Adjacent ranges use the same
// valley endpoints, including where an aisle ends halfway along a wall.
function parishRoofs(batch, ring, design) {
  const {front,eave} = design;
  const frame = edgeFrame(ring,front,front+1);
  const f = batch.face({at:(x,y,d)=>[x,y,-d]});
  const corners = ring.map(([x,z])=>[x,eave,z]);
  const vertex = i => typeof i==='number' ? corners[i] : i;
  const cut = (i,j,t) => corners[i].map((v,k)=>v+(corners[j][k]-v)*t);
  const slope = (a,b,c) => f.triangle('tile',a,b,c);
  function hip(start,end,rise,x,d,u,v,flip=false) {
    const p=frame.at(x,eave+rise,-d), q=frame.at(u,eave+rise,-v);
    function side(chain,other,a,b) {
      for(let i=1;i<chain.length;i++) slope(vertex(chain[i-1]),vertex(chain[i]),a);
      const last=vertex(chain.at(-1)), next=vertex(other[0]);
      if (flip && chain===end) {
        slope(last,next,a);
        slope(next,b,a);
      } else {
        slope(last,next,b);
        slope(last,b,a);
      }
    }
    side(start,end,p,q);
    side(end,start,q,p);
  }
  if (design.corvo) {
    // The short right return carries the belfry. The rear widens again
    // above the vestry, without bridging the gap between the two wings.
    const joint=cut(7,8,.735);
    hip([7,joint,0],[1,5,6],2.65,-1.84,3.54,-1.84,13.55);
    hip([joint,8],[9,0],1.09,5.08,1.31,5.08,3.81);
    hip([1,2],[3,4,5],2.18,3.87,18.55,1.81,26.8);
  } else if (design.horta) {
    const l=cut(3,4,.238), r=cut(3,4,.762), a=cut(1,0,.238), b=cut(1,0,.762);
    hip([l,r],[b,a],3.89,0,4.35,-.84,40.46);
    hip([3,l],[a,1,2],1.86,-11.27,3.47,-12.05,42.66);
    hip([r,4,5],[0,b],1.86,11.27,3.47,10.43,42.66);
  } else if (design.miguel) {
    // Vila Franca. The west aisle breaks at the recessed side wall.
    const l=cut(0,1,.495);
    hip([l,1,2,3,4],[7,8,9,12,13,14,17,18],3.02,6.1,4,8.35,37);
    hip([0,l],[18,19],1.36,-2.79,2.4,-2.72,12.9);
    hip([16,17],[14,15],1.52,-2.6,25,-2.37,36);
    hip([4,5],[6,7],1.24,19.28,23.14,19.28,37.9);
    hip([12,9],[10,11],1.86,8.88,44.82,8.88,47.73);
  } else if (design.nicolau) {
    // The wider rear range runs across the nave behind the central tower.
    hip([4,5,6],[7,3],2.91,3.1,2,3.1,12.38);
    hip([1,2,3],[7,8,0],1.83,-3.3,19.7,8.36,19.67);
  } else if (design.pedro) {
    // The quay front is chamfered. The nave runs diagonally away from it.
    hip([12,13,14,0,1],[4,5,6],3.74,2.12,8.76,14.4,19.7,true);
    hip([1,2],[3,4],.89,6.34,1.02,18.33,12.43);
    hip([6,7],[8,9,10],2.38,18.62,27.56,12.1,34.62);
    hip([10,11],[12,6],1.47,1.53,21.64,6.01,18.48);
  } else if (design.santa) {
    const valley=cut(11,14,.55);
    hip([3,4,5],[8,9,10,11,valley],2.96,0,3.93,0,29.35);
    hip([1,2,3],[valley,14,15,0],1.63,-7.13,4.14,-7.52,30.23);
    hip([5,6],[7,8],1.21,10.72,18.72,11.02,24.57);
    hip([11,12],[13,14,valley],1.66,1.32,38.42,-3.51,37.8);
  } else if (design.college) {
    const right=cut(3,4,.72), rear=cut(5,0,.15);
    hip([1,2,3,right],[rear,0],3.86,4.23,4.45,4.15,26.7);
    hip([right,4],[5,rear],1.32,15.1,2.36,15,29.63);
  } else if (design.socorro) {
    const l=cut(2,3,.77), r=cut(1,0,.77);
    hip([2,l],[r,1],3.24,-4.88,6.42,.78,6.42);
    hip([l,3],[0,r],1.39,7.71,2.12,7.71,10.84);
  } else if (design.machico) {
    const a=cut(0,1,.25), b=cut(0,1,.8), c=cut(3,2,.25), d=cut(3,2,.8);
    hip([a,b],[d,c],3.04,.64,3.6,.74,34.47);
    hip([0,a],[c,3],1.62,-9.6,3,-9.52,36.64);
    hip([b,1],[2,d],1.35,10.21,2.43,10.31,37.09);
  } else if (design.jorge) {
    const l=cut(5,6,.128), r=cut(5,6,.8);
    hip([l,r,8],[0,1,2,3],3.64,-.83,4.48,-.93,36.2);
    hip([5,l],[3,4],1.08,-11.33,1.62,-11.37,21.54);
    hip([r,6],[7,8],1.47,10.43,2.41,10.45,15.38);
  }
}

function church(g, layout, entry, tier, ctx) {
  const design = designs[entry.id], {front,split,eave,stone='trim'} = design;
  const part = layout.parts.main ?? layout.parts[0], ring = part.rings[0];
  const axis = entranceFrame(ring,front,split);
  const batch = masonry(g,'dark',design.wall);
  const square = hasSquareFront(design);
  const simplified = square && ['low','medium'].includes(ctx.settings?.quality);
  const end = split ? front+1 : front;
  const footing=fortFootings[entry.id]?.[0] ?? facadeProfiles[entry.id];
  const elevation=(face,i,w,y,h,join)=>{
    if (i>=front && i<=end) return;
    // The two flanking planes at Sao Pedro meet the entry at different
    // angles. Rebuild the door/window stack in each plane's own frame.
    if (design.pedro && (i===14 || i===2) && tier!==2) {
      const span = Math.min(3,w-.15);
      face.rect(stone,-w,w,y,.36);
      face.rect(stone,-w,w,h-.42,h);
      if (i===2) {
        opening(face,design,-w,-span-.38,.36,h-.42,tier,'window',.98);
        face.rect(stone,-span-.38,-span,.36,h-.42);
      } else face.rect(stone,-w,-span,.36,h-.42);
      if (i===2) {
        face.rect(stone,span,span+.38,.36,h-.42);
        opening(face,design,span+.38,w,.36,h-.42,tier,'window',.98);
      } else face.rect(stone,span,w,.36,h-.42);
      squareFront(face,design,tier,-span,span,h-.42);
      return;
    }
    if (design.machico && i===1 && tier!==2) {
      face.rect(stone,-w,w,y,.36);
      face.rect(stone,-w,w,h-.42,h);
      for (let j=0; j<5; j++) {
        const a = w*(2*j/5-1), b = w*(2*(j+1)/5-1);
        if (j===1) {
          for (const [l,r] of [[a,a+w/5],[a+w/5,b]])
            opening(face,design,l,r,.36,6.65,tier,'door',1.12,1.44);
          opening(face,design,a,b,6.65,h-.42,tier,'window',1.02,.92);
        } else opening(face,design,a,b,.36,h-.42,tier,'window',.92,1.12);
      }
      return;
    }
    if(tier===2 || (simplified && w<4) || w<1.6 || (tier && w<6)) {
      if(join) join(h);
      else face.rect('white',-w,w,y,h);
      return;
    }
    const head = h-.42;
    if(join) join(h*.45);
    else {
      face.rect(stone,-w,w,y,.36);
      face.rect('white',-w,w,.36,h*.45);
    }
    face.rect(stone,-w,w,head,h);
    const n = Math.min(simplified ? 3 : 5,Math.ceil(w/4.15));
    for (let j=0; j<n; j++) {
      const a = (2*j/n-1)*w, b = (2*(j+1)/n-1)*w;
      const recessed = design.nicolau ? w>6 : design.miguel ? w>6 && j===0 : w>4.5;
      opening(face,design,a,b,h*.45,head,recessed && !simplified ? tier : 1,'window',.67,design.nicolau ? .94 : 0);
    }
  };
  if(design.jose) {
    // Three longitudinal nave roofs and the shorter eastern return.
    shell(batch,part,-1.2,eave,'tile',elevation,footing,4.8);
    range(batch,part,front,-12.1,-2.16,.06,60.1,eave,18.12);
    range(batch,part,front,-18.31,-12.1,5.08,60.38,eave,16.56);
    range(batch,part,front,-2.16,2.74,.06,60.06,eave,16.56);
    range(batch,part,front,2.74,21.21,.06,18.7,eave,17.04);
  } else if(design.bento) {
    shell(batch,part,-1.2,eave,'tile',elevation);
    range(batch,part,front,-6.07,6.03,.04,32.43,eave,15.57);
    range(batch,part,front,6.03,11.43,5.67,19.87,eave,14.01);
    range(batch,part,front,6.03,15.63,20.23,30.94,eave,14.54);
  } else {
    const base=design.machico ? -.45 : -1.2;
    walls(batch,{parts:{main:part}},(f,i,w)=>{
      const frame=footing ? edgeFrame(ring,i,i+1) : undefined;
      const adjusted=frame ? rebaseFooting(frame,base,eave*.42,footing[i]) : undefined;
      const face=adjusted ? batch.face(adjusted) : f;
      const join=footing?.[i]?.length>2 ? top=>footingPanel(f,'white',w,footing[i],
        adjusted.at(-w,top,0)[1],adjusted.at(w,top,0)[1]) : undefined;
      elevation(face,i,w,base,eave,join);
    });
    parishRoofs(batch,ring,design);
  }
  frontage(batch,axis,design,tier,footing?.[front]);
  if (!design.nicolau) pediment(batch,axis,design,tier);
  bellTower(batch,axis,design,entry.heightM,tier);
  if (design.horta) {
    const [x,...rest] = design.tower;
    bellTower(batch,axis,{...design,tower:[-x,...rest]},entry.heightM,tier);
  }
  batch.finish();
}
