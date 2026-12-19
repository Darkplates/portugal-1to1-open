import { project } from '../../shared/geo.js';
import { BRIDGE_PLACEMENTS, bridgeDeckHeight } from './bridge-decks.js';
import { EDGAR_GRADES, SALGUEIRO_ACCESS_SUPPORTS, SALGUEIRO_GRADES } from './bridge-crossing-surveys.js';
import { VASCO_VIADUCT } from './bridge-light-plans.js';
import { series } from './geometry.js';
import { surfaceBatch } from './landmark-surfaces.js';

// These structures replace only the tagged Ground soffits and supports.
// The two independently graded pavement ribbons remain visible.
export const roadSpans = ['ponte-edgar-cardoso','ponte-salgueiro-maia','ponte-marechal-carmona'].map(id => {
  const [lat, lon, rotation, length] = BRIDGE_PLACEMENTS[id];
  const [e,n] = project(0,lon,lat);
  return { id,e,n,yaw:-rotation*Math.PI/180,halfSpan:length/2,
    deck:id==='ponte-edgar-cardoso'?5:id==='ponte-salgueiro-maia'?17.42:7.46 };
});
const sides = [-1,1];

function carriagewaySlab(batch, profile, inner, outer, depth) {
  const sections = profile.map(([x, h]) => {
    const z0 = Math.min(inner(x),outer(x)), z1 = Math.max(inner(x),outer(x));
    return [[x,h-depth,z0],[x,h-depth,z1],[x,h,z1],[x,h,z0]];
  });
  batch.face(...sections[0]);
  for (let i=1;i<sections.length;i++) joinEstuarySections(batch, sections[i-1], sections[i]);
  batch.face(...sections.at(-1).reverse());
}

function mondegoHandrail(batch, profile, edge, side) {
  const section = ([x,h]) => {
    const z = edge(x) - side * .17;
    return [[x,h+.85,z-.065],[x,h+.98,z-.065],
      [x,h+.98,z+.065],[x,h+.85,z+.065]];
  };
  for (let i=1; i<profile.length; i++) {
    const a=section(profile[i-1]), b=section(profile[i]);
    // Both side faces and the crown are visible. Omit the underside.
    for (let j=0; j<3; j++) batch.face(a[j],a[j+1],b[j+1],b[j]);
  }
}

function mondegoUpright(batch, x, height, z) {
  const section = [[x-.07,z-.05],[x+.07,z-.05],[x,z+.06]];
  const point=([a,b],offset)=>[a,height+offset,b];
  for (let i=0; i<3; i++) {
    const a=section[i], b=section[(i+1)%3];
    batch.face(point(a,-.02),point(a,.93),point(b,.93),point(b,-.02));
  }
}

export function mondego(g, detail = 0) {
  const edgeNorth=x=>-8.57-.002*x-.011*Math.max(0,x);
  const slab=surfaceBatch();
  for (const side of sides) {
    const profile=EDGAR_GRADES[side>0 ? 1 : 0];
    const edge=x=>side>0 ? 8.04 : edgeNorth(x);
    const level=x=>bridgeDeckHeight(profile,x);
    carriagewaySlab(slab,profile,()=>0,edge,1.82);
    mondegoHandrail(slab,profile,edge,side);
    const posts=[15,13,7][detail];
    for (let i=0; i<posts; i++) {
      const x=-201+402*i/(posts-1);
      mondegoUpright(slab,x,level(x),edge(x)-side*.17);
    }
    // Show the joint cover on the outside fascia, clear of the pavement.
    for (const x of [-201.2,201.2])
      g.box('iron',x,level(x)-1.4,edge(x)+side*.49,.48,.94,.18);
    // The girders sit outside the kerbs. The inner flange meets the soffit.
    g.chain('iron',profile.map(([x,h])=>[x,h-1,edge(x)]),1.25,1.04);
    for (const sign of sides) {
      const x=sign*112.5, z=edge(x)+side*1.76;
      g.box('concrete',x,-.4,z,6.8,3.25,5.6);
      g.box('concrete',x,2.7,z,3.8,54.3,2.65);
      g.box('concrete',x,56.9,z,4.18,1.26,3.02);
      g.box('iron',x,level(x)-2.4,z-side,4.6,1.89,4.45);
      for (const direction of sides) for (let i=1;i<=6;i++) {
        const u=x+direction*i*(direction===sign ? 14.7 : 17.1);
        const y=level(u), v=edge(u)+side*.36;
        if (detail<2) g.box('iron',u,y-1.29,v,1.75,2.09,.98);
        const head=[x,49.5+i*1.23,z], anchor=[u,y+.47,v];
        g.beam('cable',head,anchor,.27);
        if (i===6 && (detail<2 || direction===sign)) {
          const end=anchor.map((value,axis)=>value+(head[axis]-value)*.036);
          g.beam('iron',anchor,end,.51);
        }
      }
      if (side>0) {
        const mid=(edge(x)+edgeNorth(x))/2;
        g.box('concrete',x,43.5,mid,2.52,2.42,2*(z-mid));
      }
    }
  }
  slab.finish(g,'Edgar Cardoso deck soffit','iron');
  for (const x of [-201.1,-112.5,112.5,201.1]) {
    const y = Math.min(...EDGAR_GRADES.map(profile => bridgeDeckHeight(profile,x)));
    g.box('concrete',x,y-2.56,(edgeNorth(x)+8.04)/2,
      Math.abs(x)>200?2.45:3.64,1.03,8.04-edgeNorth(x));
  }
}

// Single axial plane between ways 77344939 and 132475576. Keep the two
// actual road grades and their 0.3 m crossfall clear of the median mast.
export function tagus(g, detail = 0) {
  const y=x=>17.42-.00285*x, z=x=>.46+.00045*x;
  const slab=surfaceBatch();
  for (const s of sides) {
    const offset=s>0 ? 0 : .35;
    carriagewaySlab(slab,SALGUEIRO_GRADES[s>0?1:0],z,x=>z(x)+s*10.96,.79);
    // The box lies under the median. Precast diagonal struts connect
    // its lower edges to the cantilevered slab (NOVA case study, fig. 3.3).
    g.beam('concrete',[-285,y(-285)-1.44+offset,z(-285)+s*2.71],
      [285,y(285)-1.44+offset,z(285)+s*2.71],1.92,5.42);
    const bays=[16,15,7][detail];
    for (let i=0;i<bays;i++) {
      const x=-285+(i+.5)*570/bays, h=y(x)+offset;
      g.beam('concrete',[x,h-2.23,z(x)+s*5.23],
        [x,h-.8,z(x)+s*10.67],.55,.62);
    }
    // The edge guard follows the independent carriageway grades.
    g.beam('concrete',[-285,y(-285)+offset+.31,z(-285)+s*10.69],
      [285,y(285)+offset+.31,z(285)+s*10.69],.61,.39);
    const x=s*123;
    g.box('concrete',x,-.4,z(x),8.2,y(x)-1.14,10);
    g.box('concrete',x,y(x)-4.5,z(x),10.4,3.1,18);
    g.box('concrete',x,y(x)-2.1,z(x),5.24,62.1,2.04);
    g.box('concrete',x,y(x)+59.94,z(x),5.5,.87,2.25);
    for (const direction of sides) for (let i=0;i<18;i++) {
      const u=x+direction*(15+i*6.16);
      if(detail<2)g.box('concrete',u,y(u)-1.72,z(u),1.43,2.52,1.78);
      g.beam('cable',[x,y(x)+34+i*1.42,z(x)],[u,y(u)+.63,z(u)],.235);
    }
    // The 78 m back span ends at 201 m. The outer bays are 42 m
    // and 40.5 m, with a 1.5 m projection to the expansion joint.
    for (const k of [201,243,283.5]) {
      const u=s*k;
      g.box('concrete',u,0,z(u),3.7,y(u)-3.4,10.5);
      g.box('concrete',u,y(u)-3.4,z(u),5.2,.96,16);
      // Bearing pairs sit between the cap and the two graded soffits.
      for (const lane of sides) {
        const height=lane < 0 ? .43 : .15;
        g.box('concrete',u,y(u)-2.44,z(u)+lane*2.71,1.11,height,2.28,0,.53);
      }
    }
  }
  for (const [x, h, z, foot] of SALGUEIRO_ACCESS_SUPPORTS) {
    const bearing = h - 1.65;
    g.box('concrete',x,foot,z,1.8,bearing-foot,3.8);
    g.box('concrete',x,bearing,z,3.3,1.25,6.84);
  }
  slab.finish(g,'Salgueiro Maia deck soffit','concrete');
}

function estuarySection(x, z, bottom, top, halfWidth, yaw = 0, centreX = x) {
  const c = Math.cos(yaw), s = Math.sin(yaw), station = x - centreX;
  return [[bottom, -halfWidth], [bottom, halfWidth], [top, halfWidth], [top, -halfWidth]]
    .map(([y, offset]) => [centreX + station * c + offset * s, y, z - station * s + offset * c]);
}

function joinEstuarySections(batch, left, right) {
  for (let side = 0; side < 4; side++) {
    const next = (side + 1) % 4;
    batch.face(left[side], right[side], right[next], left[next]);
  }
}

function estuaryPier(batch, x, z, bottom, top, length, width, yaw) {
  const left = estuarySection(x - length / 2, z, bottom, top, width / 2, yaw, x);
  const right = estuarySection(x + length / 2, z, bottom, top, width / 2, yaw, x);
  batch.face(...left);
  joinEstuarySections(batch, left, right);
  batch.face(...right.reverse());
}

// Ground owns the ramps through station +1013. Make the two caps follow
// station planes so the full deck width stays clear of the raised sections.
export function estuary(g) {
  const start = 1013, end = 7235.7;
  const next = VASCO_VIADUCT.findIndex(([station]) => station > start);
  const [x0, , z0] = VASCO_VIADUCT[next - 1], [x1, , z1] = VASCO_VIADUCT[next];
  const z = z0 + (z1 - z0) * (start - x0) / (x1 - x0);
  const path = [[start, 5, z], ...VASCO_VIADUCT.slice(next).filter(([station]) => station <= end)];
  const slopes = path.slice(1).map(([x, , z], index) => {
    const [a, , b] = path[index];
    return (z - b) / (x - a);
  });
  const sections = path.map(([x, , z], index) => {
    const before = slopes[index - 1] ?? slopes[index], after = slopes[index] ?? before;
    // Keep 19.5 m measured across the span and use one ring at each bend.
    const width = 9.75 * Math.hypot(1, (before + after) * .5);
    return estuarySection(x, z, 3.04, 4.55, width);
  });
  const batch = surfaceBatch();
  batch.face(...sections[0]);
  for (let j = 1; j < path.length; j++) {
    joinEstuarySections(batch, sections[j - 1], sections[j]);
    const [x, , z] = path[j - 1], [u, , v] = path[j];
    const run = Math.hypot(u - x, v - z), count = Math.round(run / 78);
    const yaw = -Math.atan2(v - z, u - x);
    for (let k = 0; k < count; k++) {
      const t = (k + .5) / count, a = x + t * (u - x), b = z + t * (v - z);
      estuaryPier(batch, a, b, 0, 2.67, 3.15, 9.86, yaw);
      estuaryPier(batch, a, b, 2.28, 3.21, 4.5, 21.5, yaw);
    }
  }
  batch.face(...sections.at(-1).reverse());
  batch.finish(g, 'Vasco low estuary deck and piers', 'concrete');
}

// Match the Norte arch and box girder when the owner tile is absent.
export function mariaPia(g) {
  const length=BRIDGE_PLACEMENTS['ponte-maria-pia'][3];
  g.box('iron',0,57.8,0,length,2,5.1);
  for (const s of sides) {
    const z=s*1.6;
    const upper=series(25,-80,160/24).map(x=>[x,56.8-37.5*(x/80)**2,z]);
    const lower=upper.map(([x,y])=>[x,y-6.5+3.7*(x/80)**2,z]);
    g.chain('iron',upper,.78,.7);
    g.chain('iron',lower,.72,.68);
    for (let i=0;i<24;i++) {
      g.beam('iron',upper[i],lower[i+1],.43);
      if (i%2===0) g.beam('iron',lower[i],[upper[i][0],58,z],.55);
    }
    g.box('granite',s*80,0,0,7,19.3,4.44);
    for (const t of [.71,.9]) {
      const base=19.3*t*.75;
      g.box('granite',s*t*length/2,base,0,4.6,58-base,4.08);
    }
  }
}

export function saoJoao(g) {
  const length=BRIDGE_PLACEMENTS['ponte-sao-joao'][3];
  g.box('concrete',0,62.9,0,length,1.9,12);
  g.box('concrete',0,58.92,0,length,4.12,6.72);
  for (const x of [-465,-382,-307,-230,-125,125,225,304,382,465]) {
    const main=Math.abs(x)===125, foot=main ? 0 : 64.8*Math.max(.25,1.5*Math.abs(x)/length);
    g.box('concrete',x,foot,0,main ? 12 : 6.4,59.2-foot,main ? 7.32 : 6.24);
    for (const s of sides) g.beam('concrete',[x,53.35,0],[x+s*43,61.5,0],5.05,6.65);
  }
}
