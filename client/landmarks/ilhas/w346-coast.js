import { turned } from './w346-models.js';
import { triangulatePolygon } from '../../buildings/polygon.js';
import { edgeFrame } from './civic.js';
import { masonry, bay, pane } from './frontages.js';
import { block } from './survey-fronts.js';
import { frieze } from './inscriptions.js';
import { facadePlinth } from './facade-plinth.js';
import { profile26 } from './facade-profiles-r26.js';
import { profile27 } from './facade-profiles-r27.js';
import { profile28 } from './facade-profiles-r28.js';
import { mudasTerraces } from './mudas-terraces.js';

const stone = 'basalt';
const finishes = ['white',stone,'accent','dark'];

export const regionalSites = {
  'savoy-palace': [savoy,finishes,{}, { white:0xf9eedc, accent:0xc2a888, dark:0x344953 }],
  'pestana-casino-park': [casino,finishes,{}, { white:0xe9e3d7, accent:0x976350, dark:0x233d48 }],
  'centro-das-artes-casa-das-mudas': [mudas,finishes,{}, { white:0xb8b3a5, basalt:0x494647, accent:0x686460, dark:0x172d32 }],
  'assembleia-legislativa-dos-acores': [assembly,finishes,{}, { accent:0xe0b0a1, dark:0x294458 }],
  'terra-nostra-garden-hotel': [garden,finishes,{}, { white:0xfff1d5, accent:0xb87050, dark:0x314135 }],
  'moinho-do-pico-vermelho': [mill,['white',stone,'red','dark']],
};

// Local x and z for roof triangles, with the same winding as footprint().
const world = batch => batch.face({ at:(x,y,z)=>[x,y,-z] });
export function roof(batch,rings,height,material) {
  const [outer,...holes] = rings;
  const {points,indices} = triangulatePolygon(outer.flat(),holes.map(r=>r.flat()));
  const f = world(batch);
  const vertex = i => [points[i][0],height(...points[i]),points[i][1]];
  for (let i=0;i<indices.length;i+=3)
    f.triangle(material,vertex(indices[i+2]),vertex(indices[i+1]),vertex(indices[i]));
}

export function walls(batch,layout,draw) {
  for (const [j,ring] of layout.parts.main.rings.entries()) {
    for (let i=0;i<ring.length;i++) {
      const axis = edgeFrame(ring,i,i+1);
      draw(batch.face(axis),i,axis.w/2,ring[i],ring[(i+1)%ring.length],j);
    }
  }
}

export function seatedWalls(batch,layout,entry,base,lock,draw) {
  const ring=layout.parts.main.rings[0], profiles=profile26[entry.id] ?? profile27[entry.id] ?? profile28[entry.id];
  walls(batch,layout,(f,i,w,a,b,hole)=>{
    if (hole) return draw(f,i,w,a,b,hole,(m,top)=>f.rect(m,-w,w,base,top));
    const seat=facadePlinth(batch,edgeFrame(ring,i,i+1),profiles[i],base,lock);
    draw(seat.face,i,w,a,b,hole,seat.plinth);
  });
}

export function box(batch,l,r,z,depth,y,h,m) {
  block(batch.face({at:(u,v,t)=>[u,v,z+t]}),m,l,r,y,h,depth);
}

// A recessed band is bounded by the same four lines as the wall it
// replaces. Taper the reveal at the survey joints to keep it inside.
function ribbon(f,w,lower,upper,depth,finish) {
  const [a,b] = lower, [c,d] = upper;
  const A = [-w,a], B = [w,b], C = [w,d], D = [-w,c];
  if (!depth) return f.quad(finish,A,B,C,D);
  const t = depth/(2*w);
  const L = (y,h) => [-w+depth,y+(h-y)*t,depth];
  const R = (y,h) => [w-depth,h+(y-h)*t,depth];
  const p = L(a,b), q = R(a,b), r = R(c,d), s = L(c,d);
  f.quad('white',A,B,q,p);
  f.quad(stone,D,s,r,C);
  f.quad('accent',A,p,s,D);
  f.quad('accent',q,B,C,r);
  f.quad(finish,p,q,r,s);
}

function savoy(g,layout,entry,tier) {
  const batch = masonry(g);
  // A continuous crown dips towards the ends of the two sweeping wings.
  const height = x => entry.heightM-11*Math.sin(Math.max(0,Math.abs(x)-28)*.018)**2;
  roof(batch,layout.parts.main.rings,height,'accent');
  seatedWalls(batch,layout,entry,-3,18,(f,i,w,a,b,hole,plinth)=>{
    const top = [height(a[0]),height(b[0])];
    const band = (m,l,r)=>ribbon(f,w,l,r,0,m);
    if (hole) {
      band(stone,[-3,-3],top);
      return;
    }
    const floor = [3.8,3.8];
    plinth(stone,.34);
    f.rect(w>2 ? 'dark' : 'accent',-w,w,.34,3.8);
    if (w<1.18 || [23,26,32,40,60,75].includes(i)) {
      band('white',floor,top);
      return;
    }
    const rows = [16,8,4][tier];
    const level = j => top.map(h=>3.8+(h-3.8)*j/rows);
    const relief = w>2.65 && (i<=4 || i>=69 && i<=71 || i===82);
    for (let j=0;j<rows;j++) {
      const sill = level(j+.67);
      const depth=relief && (!tier || (tier===1 && j%2===0)) ? (tier ? .42 : .76) : 0;
      ribbon(f,w,level(j),sill,depth,'dark');
      if (!tier && (i===2 || i===3 || i===4)) {
        // Ember S1 R81: a continuous white balcony rail crosses the deep
        // sweeping recesses on the public wing, reading as a horizontal
        // band against the glazing from street distance.
        const lo=level(j), hi=level(j+.67);
        const yAt=(k,t)=>lo[k]+(hi[k]-lo[k])*t;
        const l=-w+.22, r=w-.22;
        f.quad('white',[l,yAt(0,.56),.22],[r,yAt(1,.56),.22],
          [r,yAt(1,.68),.22],[l,yAt(0,.68),.22]);
      }
      const rail=sill.map((y,k)=>y+(level(j+1)[k]-y)*.38);
      if (relief) {
        band('accent',sill,rail);
        band('white',rail,level(j+1));
      } else band('white',sill,level(j+1));
    }
  });
  batch.finish();
}

function casino(g,layout,entry,tier) {
  const batch = masonry(g);
  const h = entry.heightM-.81;
  roof(batch,layout.parts.main.rings,()=>h,stone);
  seatedWalls(batch,layout,entry,-5.1,7.8,(f,i,w,a,b,hole,plinth)=>{
    if (hole || w<.88) return plinth(hole ? stone : 'white',h);
    plinth(stone,.2);
    // Repeated narrow piers under the long curved hotel block.
    const n = tier===2 ? 1 : Math.ceil(w/2.5);
    for (let j=0;j<n;j++) {
      const l = w*(2*j/n-1), r = w*(2*(j+1)/n-1);
      const shaft=Math.min(.48,(r-l)*.17);
      f.rect('white',l,l+shaft,.2,3.41);
      if (i>=48 && i<=55 && tier!==2) pane(f,l+shaft,r-.13,.2,3.41,.63,stone,false,false);
      else f.rect('dark',l+shaft,r,.2,3.41);
      if (i>=48 && i<=55 && tier!==2) f.rect('white',r-.13,r,.2,3.41);
    }
    const rows = tier===2 ? 2 : 5;
    for (let k=0;k<rows;k++) {
      const y = 3.41+(h-3.41)*k/rows, step = (h-3.41)/rows;
      const lo = y+step*.18, hi = y+step*.89;
      if (!tier && k===rows-1 && (w>12 || (i>=48 && i<=55))) {
        // Ember S1 R81: a shadowed reveal groove subdivides the white
        // spandrel under the roof slab on the long elevations.
        const g0=y+step*.06, g1=y+step*.115, gl=-w+.15, gr=w-.15;
        f.rect('white',-w,w,y,g0);
        f.rect('dark',gl,gr,g0,g1,.12);
        f.quad('white',[gl,g0,0],[gr,g0,0],[gr,g0,.12],[gl,g0,.12]);
        f.quad('white',[gl,g1,.12],[gr,g1,.12],[gr,g1],[gl,g1]);
        f.rect('white',-w,w,g1,lo);
      } else f.rect('white',-w,w,y,lo);
      if (!tier && w>2.65) {
        const bays = Math.ceil(w/2.4);
        for (let j=0;j<bays;j++) {
          const l = w*(2*j/bays-1), r = w*(2*(j+1)/bays-1);
          f.rect('white',l,l+.22,lo,hi);
          if (k===0 || (i>=48 && i<=55 && k%2===1)) {
            f.rect('white',r-.22,r,lo,hi);
            pane(f,l+.22,r-.22,lo,hi,k===0 ? .27 : .48,stone,false,false);
            if (!tier && (k%2===1 || k===0) && i>=48 && i<=55) {
              // Ember S1 R81: white balcony parapet with a stone coping
              // set into the deep recesses of the curving public bend.
              const a=l+.22, b=r-.22, top=lo+(hi-lo)*.42, d=k===0 ? .12 : .18;
              f.rect('white',a,b,lo,top,d);
              f.quad(stone,[a,top,0],[b,top,0],[b,top,d],[a,top,d]);
            }
          } else f.rect('dark',l+.22,r,lo,hi);
        }
      } else f.rect('dark',-w,w,lo,hi);
      f.rect(k===rows-1 ? 'accent' : 'white',-w,w,hi,y+step);
    }
  });
  // Flat roof service enclosures follow the upper wing, clear of the court.
  box(batch,-32,-20,-73,34,h,entry.heightM,'white');
  box(batch,-29,-19,-44,16,h,entry.heightM,'white');
  batch.finish();
}

function capTerraceToe(profile,limit) {
  const [left,right,...breaks]=profile;
  const points=[[0,left]];
  for(let i=0;i<breaks.length;i+=2) points.push(breaks.slice(i,i+2));
  points.push([1,right]);
  const bends=[];
  for(let i=1;i<points.length;i++) {
    const [a,y]=points[i-1], [b,h]=points[i];
    if((y-limit)*(h-limit)<0) bends.push(a+(b-a)*(limit-y)/(h-y),limit);
    if(i<points.length-1) bends.push(b,Math.min(limit,h));
  }
  return [Math.min(left,limit),Math.min(right,limit),...bends];
}

function mudas(g,layout,entry,tier) {
  const batch = masonry(g);
  const terraces=mudasTerraces(layout.parts.main.rings[0],entry.heightM);
  const base=Math.min(...layout.grades)-.5;
  for (const [j,{ring,top:h,start,end:cut}] of terraces.entries()) {
    roof(batch,[ring],()=>h,j%2 ? 'accent' : stone);
    for (let i=0;i<ring.length;i++) {
      const z = ring[i][1], end = ring[(i+1)%ring.length][1];
      if (z===end && z===start) continue;
      const frame = edgeFrame(ring,i,i+1), w = frame.w/2;
      const step = z===end && z===cut;
      const y = step ? terraces[j+1].top : base;
      const toe=profile26[entry.id][j][i];
      const fractured=toe.length>2 || toe[0]>=h-.08 || toe[1]>=h-.08;
      const grade=step ? undefined : capTerraceToe(toe,h-.08);
      const seat=step ? undefined : facadePlinth(batch,frame,grade,base,h);
      const f=seat?.face ?? batch.face(frame);
      if (w<4 || (!step && (tier===2 || fractured))) {
        if (seat) seat.plinth(stone,h);
        else f.rect(stone,-w,w,y,h);
        continue;
      }
      const l = -w*.71, r = step ? .16*w : .6*w;
      const bottom = step ? y : h-2.6;
      if (seat) seat.plinth(stone,bottom);
      if (!tier) {
        // Coursed basalt cheeks on the long walls: a darker lower
        // course under the stone wall, and a three-band cornice
        // over the glazing on every dressed terrace front.
        if (w>12) {
          f.rect('accent',-w,l,bottom,bottom+.5);
          f.rect(stone,-w,l,bottom+.5,h);
          f.rect('accent',r,w,bottom,bottom+.5);
          f.rect(stone,r,w,bottom+.5,h);
        } else {
          f.rect(stone,-w,l,bottom,h);
          f.rect(stone,r,w,bottom,h);
        }
        f.rect('accent',l,r,h-.72,h-.34);
        f.rect('dark',l,r,h-.34,h-.22);
        f.rect(stone,l,r,h-.22,h);
      } else {
        f.rect(stone,-w,l,bottom,h);
        f.rect(stone,r,w,bottom,h);
        f.rect('accent',l,r,h-.72,h);
      }
      if (tier===2) f.rect('dark',l,r,bottom,h-.72);
      else if (step && j===0) {
        const depth=.84;
        const post=(l+r)/2;
        pane(f,l,post-.09,bottom,h-.72,depth,stone,!tier,false);
        f.rect('accent',post-.09,post+.09,bottom,h-.72);
        pane(f,post+.09,r,bottom,h-.72,depth,stone,!tier,false);
      } else pane(f,l,r,bottom,h-.72,.66,stone,!tier,false);
    }
  }
  batch.finish();
}

function assembly(g,layout,entry,tier) {
  const batch = masonry(g);
  roof(batch,layout.parts.main.rings,()=>9.5,'white');
  seatedWalls(batch,layout,entry,-7.2,8.85,(f,i,w,a,b,hole,plinth)=>{
    plinth(stone,.25);
    if (!tier) {
      // Near tier: ashlar-segmented white eave course over the
      // pink-render fronts (basalt joints, on the surveyed plane).
      const segs=Math.max(2,Math.ceil(2*w/5));
      for(let j=0;j<segs;j++){
        const l=-w+2*w*j/segs, r=l+2*w/segs, e=j<segs-1?r-.1:r;
        f.rect('white',l,e,8.85,9.5);
        if(j<segs-1) f.rect(stone,r-.1,r,8.85,9.5);
      }
    } else f.rect('white',-w,w,8.85,9.5);
    if (w<2 || (tier===2 && i!==2)) return f.rect('accent',-w,w,.25,8.85);
    const count = i===2 ? 9 : Math.ceil(w/(tier?2.7:2.5));
    for (let j=0;j<count;j++) {
      const l = w*(2*j/count-1), r = w*(2*(j+1)/count-1);
      const door = i===2 && Math.abs(j-4)<=1;
      if (door) {
        f.rect('white',l,l+.56,.25,7.3);
        f.rect('white',r-.56,r,.25,7.3);
        const head=5.94, inset=[1.06,.72,0][tier];
        pane(f,l+.56,r-.56,.25,head,inset,stone,!tier,true);
        f.quad('white',[l+.56,head],[r-.56,head],[r-.56,6.28,.32],[l+.56,6.28,.32]);
        // Ember S0 R70: stone keystone split out of the recessed
        // accent band over each of the three entrance arches.
        const m=(l+r)/2, key=.22;
        if (!tier) {
          f.quad('accent',[l+.56,6.28,.32],[m-key,6.28,.32],[m-key,7.3],[l+.56,7.3]);
          f.quad(stone,[m-key,6.28,.32],[m+key,6.28,.32],[m+key,7.3],[m-key,7.3]);
          f.quad('accent',[m+key,6.28,.32],[r-.56,6.28,.32],[r-.56,7.3],[m+key,7.3]);
        } else f.quad('accent',[l+.56,6.28,.32],[r-.56,6.28,.32],[r-.56,7.3],[l+.56,7.3]);
        f.rect('white',l,l+.56,head,7.3);
        f.rect('white',r-.56,r,head,7.3);
      } else {
        for (const [a,b] of [[.25,4.12],[4.12,7.3]])
          bay(f,{wall:'accent',stone:'white'},l,r,a,b,false,!tier,!tier,false);
      }
    }
    if (!tier && i===2) {
      // Ember S0 R70: classical pilasters frame the nine bays of the
      // entrance front, with stone bases and stepped capitals; the
      // two piers between the portals carry stone bases and capitals.
      for (const k of [1,2,3,6,7,8]) {
        const x=-w+2*w*k/9;
        f.rect(stone,x-.32,x+.32,.25,.85);
        f.rect('white',x-.23,x+.23,.85,6.75);
        f.rect(stone,x-.28,x+.28,6.75,7.05);
        f.rect(stone,x-.34,x+.34,7.05,7.3);
      }
      for (const k of [4,5]) {
        const x=-w+2*w*k/9;
        f.rect(stone,x-.40,x+.40,.25,.85);
        f.rect(stone,x-.40,x+.40,6.75,7.3);
      }
      frieze(f,-w,w,7.3,8.85,'ASSEMBLEIA','accent',stone,0);
    }
    else if (!tier) {
      // Side fronts: the accent band split by a shadow groove and
      // ashlar-segmented with white joints under the eave course.
      f.rect('accent',-w,w,7.3,7.85);
      f.rect('dark',-w,w,7.85,8.0);
      const segs=Math.max(2,Math.ceil(2*w/5));
      for(let j=0;j<segs;j++){
        const l=-w+2*w*j/segs, r=l+2*w/segs, e=j<segs-1?r-.1:r;
        f.rect('accent',l,e,8.0,8.85);
        if(j<segs-1) f.rect('white',r-.1,r,8.0,8.85);
      }
    }
    else f.rect('accent',-w,w,7.3,8.85);
  });
  // Glazed chamber above the wider end of the T plan.
  const rib = i=>i%4===0 ? 'white' : 'dark';
  turned(batch,17.6,0,[64,32,12][tier],[
    [9.5,8.1],[9.94,8.1,stone],[10.22,7.94,'accent'],[11.28,6.6,rib],
    [12.15,3.8,rib],[entry.heightM,0,'dark']
  ]);
  batch.finish();
}

function garden(g,layout,entry,tier) {
  const batch = masonry(g);
  roof(batch,layout.parts.main.rings,()=>8.2,stone);
  seatedWalls(batch,layout,entry,-1.6,3.8,(f,i,w,a,b,hole,plinth)=>{
    plinth(stone,.38);
    if (!tier) {
      // Near tier: ashlar-segmented white eave course over the hotel
      // fronts (basalt joints between segments, on the surveyed plane).
      // Ember R61: finer 3.5 m blocks in place of 4 m blocks.
      const segs=Math.max(2,Math.ceil(2*w/3.5));
      for(let j=0;j<segs;j++) {
        const l=-w+2*w*j/segs, r=-w+2*w*(j+1)/segs, e=j<segs-1?r-.1:r;
        f.rect('white',l,e,7.68,8.2);
        if(j<segs-1) f.rect(stone,r-.1,r,7.68,8.2);
      }
    } else f.rect('white',-w,w,7.68,8.2);
    // Keep the narrow return by the entrance solid.
    if (i<2 || w<1.6) return f.rect('accent',-w,w,.38,7.68);
    const count = tier===2 ? 1 : Math.ceil(w/(tier?2.25:1.95));
    for (const [lo,hi] of [[.38,4.1],[4.1,7.68]]) {
      const door = i===2 && lo<1;
      const bottom = door ? lo : lo+.83;
      if (!door) {
        if(i===2 && tier!==2) {
          const lip=.36;
          f.rect('accent',-w,-w+lip,lo,bottom);
          f.rect('accent',w-lip,w,lo,bottom);
          f.quad('white',[-w+lip,lo],[w-lip,lo],[w-lip,bottom,.27],[-w+lip,bottom,.27]);
          f.quad('accent',[-w+lip,bottom,.27],[w-lip,bottom,.27],[w-lip,bottom],[-w+lip,bottom]);
        } else if (!tier) {
          // Shadowed course under each window row: ashlar-segmented
          // accent blocks with dark joints over the shadow groove
          // (Ember R61), on the surveyed plane.
          const blockSegs=Math.max(2,Math.ceil(2*w/10));
          for(let j=0;j<blockSegs;j++){
            const l=-w+2*w*j/blockSegs, r=l+2*w/blockSegs, e=j<blockSegs-1?r-.09:r;
            f.rect('accent',l,e,lo,lo+.55);
            if(j<blockSegs-1) f.rect('dark',r-.09,r,lo,lo+.55);
          }
          f.rect('dark',-w,w,lo+.55,bottom);
        } else f.rect('accent',-w,w,lo,bottom);
      }
      for (let j=0;j<count;j++) {
        const l = w*(2*j/count-1), r = w*(2*(j+1)/count-1);
        f.rect('white',l,l+.3,bottom,hi-.48);
        f.rect('white',r-.3,r,bottom,hi-.48);
        pane(f,l+.3,r-.3,bottom,hi-.48,i===2 ? [.68,.38,.16][tier] : tier ? 0 : .2,stone,!tier,door);
      }
      if (door && !tier) frieze(f,-w,w,hi-.48,hi,'TERRA NOSTRA','white',stone,0);
      else f.rect('white',-w,w,hi-.48,hi);
    }
  });
  box(batch,10,32,-14,13,8.2,entry.heightM,'accent');
  batch.finish();
}

function mill(g,layout,entry,tier) {
  const batch = masonry(g);
  roof(batch,layout.parts.main.rings,()=>.46,stone);
  walls(batch,layout,(f,i,w)=>f.rect(stone,-w,w,-.72,.46));
  const n = [36,20,12][tier];
  turned(batch,0,0,n,[
    [.46,2.38],[.73,2.35,'red'],[3.56,1.52,'white'],[3.68,1.65,stone],
    [3.89,1.65,'red'],[4.79,1.39,'red'],[5.42,.77,'red'],[entry.heightM,0,'red']
  ]);
  // Each sail meets the axle. Rotate in the vertical plane, keeping the
  // tips inside the surveyed drum even at their outermost corners.
  const hub = 3.84;
  const axle = batch.face({at:(u,v,t)=>[u,v,2.32+t]});
  block(axle,'dark',-.17,.17,hub-.17,hub+.17,1);
  axle.quad('dark',[-.17,hub-.17,1],[.17,hub-.17,1],[.17,hub-.17],[-.17,hub-.17]);
  for (let i=0;i<4;i++) {
    const a = i*Math.PI/2+.63, c = Math.cos(a), s = Math.sin(a);
    const f = batch.face({at:(u,v,t)=>[c*u-s*v,hub+s*u+c*v,2.28+t]});
    block(f,'red',.1,1.73,-.074,.074,.11);
    f.quad('red',[.1,-.074,.11],[1.73,-.074,.11],[1.73,-.074],[.1,-.074]);
    if (tier) block(f,'red',.55,1.73,.074,.38,.07);
    else for (let j=0;j<4;j++) {
      const u = .55+j*.295;
      block(f,'white',u,u+.04,.074,.38,.07);
      block(f,'red',u+.04,u+.295,.074,.38,.07);
    }
  }
  batch.finish();
}
