import { facade, outerWalls } from './icon-geometry.js';
import { bomJesusFlights } from './country.js';
import { BASILICA_FRONT_Z, BASILICA_TOWERS } from './national-layout.js';
import { basilicaPlans } from './national-plans.js';

const sides = [-1, 1];
const quarter = Math.PI / 2;

// Keep the casting ribs on the taper of the four legs, clear of the arch.
export function pedestal(g, detail) {
  const stations = [[3.97,12.05,7.65], [12,11.63,7.12], [57,9.49,4.57], [61,9.30,4.30],
    [65.3,9.10,4.02], [68.8,8.93,3.12], [71.05,8.83,1.94], [72.1,8.77,0]];
  for (let i=0; i<4; i++) {
    const f = facade(g,0,0,i*quarter);
    for (const sign of sides) {
      for (let j=1; j<stations.length; j++) {
        const [y,d,u] = stations[j-1], [top,end,gap] = stations[j];
        f.beam('concrete',[sign*(u+.48),y,d],[sign*(gap+.48),top,end],.26);
        if (!detail) f.beam('concrete',[sign*(d-.48),y,d],[sign*(end-.48),top,end],.19);
      }
    }
    f.box('white',0,78.92,8.82,17.42,.34,.39);
    for (let j=-4; j<=4; j++) {
      f.beam('concrete',[j*1.88,78.25,8.67],[j*1.88,79.86,9.34],.38);
      if (!detail) f.box('white',j*1.88,79.52,9.02,.65,.31,.89);
    }
  }
}

export function fountains(g, detail) {
  for (const {withFountain,end,landing,top} of bomJesusFlights()) {
    if (!withFountain) continue;
    const f = facade(g,0,end+landing*.79,Math.PI);
    f.box('granite',0,top,.97,3.64,.52,1.42);
    f.box('dark',0,top+.51,1.14,3.1,.05,.91);
    f.box('granite',0,top+.46,1.66,3.72,.23,.22);
    f.box('granite',0,top+.53,.68,1.48,1.55,.24);
    f.box('dark',0,top+1.23,.86,.27,.25,.38);
    for (const s of sides) {
      f.beam('granite',[s*1.02,top+1.89,.7],[0,top+2.55,.7],.23);
      f.box('granite',s*2.7,top,0,.42,2.81,1.52);
      f.box('granite',s*2.7,top+2.41,0,.73,.32,1.69);
      if (!detail) {
        f.box('granite',s*1.69,top+.48,1.13,.28,.2,1.15);
        f.box('granite',s*.84,top+.57,.71,.18,1.4,.32);
        f.box('granite',s*2.7,top,0,.82,.59,1.67);
      }
    }
  }
}

export function monastery(g, detail) {
  for (let i=0; i<4; i++) {
    const f = facade(g,-59.92,7.3,i*quarter);
    const depth = i%2 ? 10.3 : 7.525;
    const upper = i%2 ? 6.15 : 5.825;
    for (const s of sides) {
      const u = s*(i%2 ? 6.6 : 9.38);
      f.box('marble',u,13.4,depth,.67,7.29,.34);
      f.box('marble',u,20.06,depth,1.16,.52,.45);
      f.box('marble',s*5.32,21.36,upper,.48,3.81,.42);
      if (i) {
        f.box('dark',s*2.17,21.95,upper,.91,2.42,.16);
        f.box('marble',s*2.17,24.32,upper,1.48,.24,.31);
      }
      // The clock elevation already has three arched windows.
      if (!detail) for (const x of (i ? [2.4,4.7] : [2.85])) {
        f.box('lioz',s*x,15.18,depth,1.74,4.8,.28);
        f.box('marble',s*x,19.93,depth,2.11,.22,.46);
        for (const sign of sides) {
          f.box('marble',s*x+sign*.8,15.18,depth+.12,.21,4.75,.22);
          f.beam('marble',[s*x+sign*.8,18.79,depth+.12],[s*x,19.78,depth+.12],.21);
        }
      }
    }
  }
  for (const [a,b,z] of [[-144.9,-70.6,10.718],[-49.23,-12,10.753],[-12,23.65,10.772]]) {
    const count = Math.round((b-a)/6.15);
    for (let j=0; j<count; j++) for (const s of sides) {
      const x = a+(j+.5)*(b-a)/count+s*1.83;
      g.box('marble',x,5.75,z+.09,.43,.69,.34);
      if (!detail) g.box('marble',x,6.12,z+.1,.7,.25,.41);
    }
  }
}

export function bells(g, detail) {
  for (const x of BASILICA_TOWERS) {
    const z = BASILICA_FRONT_Z-3.23;
    for (const s of sides) g.box('dark',x+s*2.17,23.88,z,.29,.45,4.52);
    g.box('dark',x,23.91,z,4.56,.36,.51);
    g.box('dark',x,23.56,z,.42,.48,.42);
    if (!detail) g.box('dark',x,21.89,z,.21,.65,.21);
  }
  const f = facade(g,0,BASILICA_FRONT_Z);
  f.box('granite',0,10.32,.49,.15,4.22,.13);
  f.box('granite',0,12.94,.49,2.84,.15,.13);
  for (const s of sides) {
    f.beam('granite',[s*1.94,14.74,.51],[0,15.63,.51],.29);
    f.box('granite',s*1.71,10.13,.36,.28,4.68,.54);
    f.box('granite',s*1.71,14.47,.37,.59,.35,.64);
  }
  for (const wall of outerWalls(g,basilicaPlans.outline[0])) {
    if (wall.width<5) continue;
    for (let x=-wall.width/2+3; x<wall.width/2-2; x+=4.65) {
      wall.box('granite',x,6.45,.24,.11,4.36,.1);
      if (!detail) for (const y of [7.77,9.47]) wall.box('granite',x,y,.24,1.36,.11,.11);
    }
  }
}

export function westPortal(g, detail) {
  const f = facade(g,-2.94,35.8,-Math.atan2(1.65,24.9));
  for (const sign of sides) {
    const u = sign*4.16;
    for (const s of sides) {
      const x = u+s*1.13;
      f.box('limestone',x,12.52,.62,.27,15.52,.41);
      f.box('weatheredLimestone',x,27.75,.63,.54,.42,.47);
      f.beam('limestone',[x,28,.65],[u+s*.79,29.52,.65],.23);
      f.beam('limestone',[u+s*.79,29.52,.65],[u,30.73,.65],.23);
      for (const y of [14.2,21.07]) {
        const centre = u+s*.46;
        f.box('weatheredLimestone',centre,y,.61,.8,4.79,.15);
        for (const side of sides) {
          f.beam('limestone',[centre+side*.37,y+4.13,.69],[centre,y+4.78,.69],.13);
          if (!detail) f.box('limestone',centre+side*.37,y,.69,.11,4.16,.17);
        }
      }
    }
    for (const y of [13.82,20.73,27.31]) f.box('limestone',u,y,.63,2.43,.27,.46);
    if (!detail) for (const y of [1.32,3.12,4.96]) {
      f.box('weatheredLimestone',sign*.98,y,.79,1.79,.13,.1);
      for (const x of [.32,1.58]) f.box('limestone',sign*x,y-.04,.82,.18,.21,.12);
    }
  }
}

export function gallery(g, detail) {
  for (let j=0; j<16; j++) {
    const f = facade(g,5.1,-4.9,j*quarter/4);
    f.beam('granite',[0,18.39,3.15],[0,20.28,3.77],.32);
    if (j%4) continue;
    for (const y of [8.4,12.8,16.55]) {
      const r = 3.68*(1-.12*(y+.55)/20.88);
      f.box('white',0,y-.16,r,1.09,.21,.51);
      if (!detail) f.box('white',0,y+1.23,r-.03,1.07,.15,.37);
    }
  }
}

export function shields(g, detail) {
  for (const s of sides) {
    const f = facade(g,s*5.5,-8,s*quarter);
    // Two shields per flank, each carrying a cross of five escutcheons.
    for (const base of [29,39.2]) {
      for (const [y,w,h] of [[3,7,6],[2,6,1],[1,4.5,1],[.36,2.3,.64]]) {
        f.box('marble',0,base+y,0,w,h,.55);
      }
      for (const [u,y] of [[0,2.16],[-1.88,4.41],[0,4.41],[1.88,4.41],[0,6.66]]) {
        f.box('lioz',u,base+y,.32,1.23,1.5,.32);
        f.box('lioz',u,base+y-.3,.32,.76,.3,.32);
        if (!detail) for (const [x,v] of [[0,0],[-1,-1],[1,-1],[-1,1],[1,1]]) {
          f.box('marble',u+x*.34,base+y+.61+v*.45,.49,.2,.2,.14);
        }
      }
    }
    f.beam('marble',[s*5.44,26,0],[s*4.98,46,0],.37);
  }
  g.box('marble',0,30.8,-14.08,.96,17.5,.61);
  for (const s of sides) g.beam('marble',[s*.38,48.21,-14.15],[0,50.43,-14.15],.29);
  if (!detail) for (let i=0; i<10; i++) g.box('lioz',0,25.9+i*.43,-14.34,1.02,.16,.22);
}

export function campanile(g, detail) {
  // Applied work only. Keep the two open bell stages clear.
  for(const [y,h,w] of [[0,14.2,10.1],[14.2,13.85,9.7],[28.05,12.35,9.03]]){
    const sill=y+h*.26, spring=sill+.31*h, r=w*.125;
    for(let i=0;i<4;i++){
      const f=facade(g,0,0,i*quarter), d=w/2;
      f.box('dark',0,sill,d+.04,.12,spring-sill,.14);
      f.box('dark',0,spring-.11,d+.04,2*r,.13,.14);
      for(const s of sides){
        f.box('marble',s*(r+.18),sill,d+.075,.28,spring-sill,.29);
        f.box('marble',s*(r+.18),spring-.24,d+.09,.48,.28,.42);
        if(!detail)f.box('granite',s*r*.77,sill-.98,d+.04,.46,.79,.51);
      }
      if(!detail){
        f.box('marble',0,spring+r-.14,d+.08,.51,.49,.5);
        for(const s of sides)f.box('iron',s*r*.49,sill,d+.08,.066,spring-sill,.12);
      }
    }
  }
}
