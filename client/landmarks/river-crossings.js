import { project } from '../../shared/geo.js';
import { LANDMARKS } from './registry.js';
import { aqueduct } from './alcantara-aqueduct.js';
import { RAINHA_SANTA_ISABEL_GRADES, SANTA_CLARA_GRADE } from './bridge-crossing-surveys.js';

// Main spans only. Stations and deck profiles are in metres, sampled from
// v10. The running surfaces remain Ground pavement.
const sides = [-1, 1];
function grade(profile, x) {
  const end = profile.findIndex(([u]) => u >= x);
  if (end < 0) return profile.at(-1)[1];
  if (!end) return profile[0][1];
  const [a, h] = profile[end - 1], [b, k] = profile[end];
  return h + (k - h) * (x - a) / (b - a);
}

function leziria(g) {
  // Compress the end bays to the last level A10 samples before the
  // approach drops to the floodplain. Keep all six 130 m river bays.
  const stations = [-440, -390, -260, -130, 0, 130, 260, 390, 424];
  for (const side of sides) {
    const z = side * 6.98 - .55;
    g.box('concrete', -8, 4.01, z, 864, .99, 13.96);
    g.box('granite', -8, 4.49, z + side * 6.76, 864, 1.14, .54);
    // The existing outside barrier carries a continuous coping. Keep it
    // within the original modelled edge and leave the A10 ribbons open.
    g.box('granite', -8, 5.57, z + side * 6.76, 864, .16, .40);
    for (const x of stations.slice(1,-1)) {
      g.box('granite', x, -.5, z, 8, 1.26, 10.1);
      g.box('concrete', x, .65, z, 4.5, 2.98, 7.3);
      g.box('concrete', x, 2.05, z, 7.4, 1.96, 9.1);
      // Express the widened pier-head connection below the slab.
      g.box('concrete', x, 3.64, z, 8.22, .37, 10.02);
    }
    for (let i=1; i<stations.length; i++) {
      const a=stations[i-1], b=stations[i], d=(b-a)/2;
      for (const s of sides) {
        const x=s<0?a:b;
        const h=i===1 && s<0 || i===8 && s>0 ? 3.36 : 2.76;
        g.beam('concrete',[x,h,z],[a+d,3.83,z],1.29,8.75);
      }
    }
  }
}

function valenca(g) {
  // Both EN13 and the railway descend to 5 m in v10. An open upper
  // frame keeps the two routes clear even where their grades coincide.
  const level=x=>Math.max(5,-.0998*x,.094*x);
  // The upper path (951654071) stays at 16.9–17.1 m across the
  // river. Follow its underside until the rising approaches need headroom.
  const upper=x=>Math.max(16.7+.0005*x,level(x)+7.7,23.5-.12*Math.abs(x-155));
  const stations=[-166.5,-103.5,-34.5,34.5,103.5,166.5];
  for (const x of stations) {
    const y=level(x);
    g.box('granite',x,-.55,-.25,4.35,y-.42,10.6);
    g.box('granite',x,y-1.42,-.25,5.25,.94,12.1);
    for (const s of sides) g.box('granite',x,-.35,-.25+s*5.22,2.77,y-1.16,2.77,Math.PI/4);
  }
  for (let i=1;i<stations.length;i++) {
    const start=stations[i-1], step=(stations[i]-start)/9;
    for (let j=0;j<9;j++) {
      const a=start+j*step, b=a+step, y=level(a), h=level(b);
      const top=upper(a), next=upper(b);
      for (const s of sides) {
        const z=s*5.78-.25;
        g.beam('iron',[a,y-.52,z],[b,h-.52,z],1.04,.76);
        g.beam('iron',[a,top,z],[b,next,z],.71,.69);
        g.beam('iron',[a,top-.16,s*1.1-1.66],[b,next-.16,s*1.1-1.66],.57,.4);
        g.box('iron',a,y-.45,z,j===0?.67:.31,top-y+.56,.47);
        g.beam('iron',[a,y,z],[b,next-.15,z],.26);
        g.beam('iron',[a,top-.15,z],[b,h,z],.26);
        if (i===5 && j===8) g.box('iron',b,h-.45,z,.67,next-h+.56,.47);
      }
      g.box('iron',a,top-.85,-.25,.58,.54,12);
      g.box('iron',a,y-1,-.25,.69,.79,12);
      if (i===5 && j===8) g.box('iron',b,next-.85,-.25,.58,.54,12);
    }
  }
}

function santaClara(g) {
  // Tie the footways at +/-7.63 m back to the central road, without
  // covering any of the three independently graded v10 surfaces.
  const profile=SANTA_CLARA_GRADE;
  for (const s of sides) {
    const z=s*8.74;
    for (const [offset,depth,width,d,m] of [
      [s*4.32,.96,8.64,-.81,'concrete'],[z,.96,.53,-.27,'granite'],
      [z,.2,.26,.87,'iron'],[z,.12,.19,.38,'iron'],
    ]) g.chain(m,profile.map(([x,y])=>[x,y+d,offset]),depth,width);
    for (let i=0;i<=48;i++) {
      const x=-94.8+i*3.95;
      g.box('iron',x,grade(profile,x)+.09,z,.19,.85,.21);
    }
  }
  for (const x of [-60,-20,20,60]) {
    g.box('granite',x,13,0,2.96,6.1,14.4);
    g.box('concrete',x,18.79,0,4.26,1.08,16.9);
    for (const s of sides) {
      g.box('granite',x,13,s*7.1,2.02,5.98,2.02,Math.PI/4);
      g.beam('concrete',[x,18.86,0],[x+s*12,19.94,0],.78,14.6);
    }
  }
}

function isabel(g) {
  // OSM 642367218/286674764 and 641722254/641678769. The
  // carriageways differ in height by several metres near the banks.
  const [north,south]=RAINHA_SANTA_ISABEL_GRADES;
  const deck=x=>Math.min(grade(north,x),grade(south,x));
  for (const s of sides) {
    const p=s<0?north:south;
    g.chain('concrete',p.map(([x,y])=>[x,y-1.47,s*7.25]),2.04,14.5);
    g.chain('granite',p.map(([x,y])=>[x,y-.81,s*14.23]),1.68,.74);
  }
  for (const x of [-94,-49,0,186,229]) {
    const y=deck(x);
    g.box('concrete',x,13,0,4.85,y-14.65,15);
    g.box('concrete',x,y-3.1,0,6.14,1.65,24);
  }
  const mast=t=>[-Math.tan(8*Math.PI/180)*t,deck(0)-3.4+t,0];
  g.beam('concrete',mast(0),mast(73),4.15,3.06);
  for (const s of sides) {
    for (const n of [19,9]) for (let i=0;i<n;i++) {
      const x=n===19 ? 15+i*9 : -54-i*4.88;
      const [u,h]=mast(33+38*i/(n-1)), z=s*.77, y=deck(x);
      g.box('concrete',x,y-1.49,z,1.53,2.4,1.03);
      g.beam('cable',[u,h,z],[x,y+.56,z],n===19?.22:.32);
    }
  }
}

const gallery=LANDMARKS.find(a=>a.id==='aqueduto-das-aguas-livres');
const [e,n]=project(0,gallery.lon,gallery.lat);
export const crossings = [
  ['ponte-da-leziria',-69371.5,-72476.75,-19.7,leziria,['concrete','granite']],
  ['ponte-valenca-tui',-42534.4,263100.04,133.4,valenca,['granite','iron']],
  ['ponte-de-santa-clara',-25319.71,59752.05,54.48,santaClara,['concrete','granite','iron']],
  ['ponte-rainha-santa-isabel',-24861.87,58269.33,2.14,isabel,['concrete','granite','cable']],
  [gallery.id,e,n,-gallery.rotationDeg,aqueduct,['sandstone','granite','lioz']],
].map(([id,e,n,angle,build,palette])=>({id,e,n,yaw:angle*Math.PI/180,build,palette,owner:id===gallery.id}));
