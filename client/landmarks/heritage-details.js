import { facade, outerWalls, ring } from './icon-geometry.js';
import { mourosTowers } from './w215-plans.js';
import { series } from './geometry.js';

const signs = [-1, 1];
const quarter = Math.PI / 2;

export function temple(g, detail) {
  // Only the surviving north and side architraves carry a stepped fascia.
  for (const z of [-11.64, -9.96]) {
    g.box('granite', 0, 10.83, z, 13.65, .13, .14);
    g.box('granite', 0, 11.29, z, 13.65, .17, .24);
  }
  for (const s of signs) {
    g.box('granite', s*6.92, 11.08, -7.35, .22, .21, 7.29);
    g.box('granite', s*7.44, 3.09, 0, .26, .17, 24.79);
    g.box('granite', 0, 3.09, s*12.39, 14.86, .17, .26);
  }
  const columns = series(6, -6.1, 12.2/5).map(x => [x, -10.8]);
  for (const x of [-6.1, 6.1]) for (const z of series(4, -7.35, 3.45)) columns.push([x,z]);
  for (const [x,z] of columns) {
    g.box('marble', x, 3.65, z, 1.27, .14, 1.27);
    for (const s of signs) {
      // Corner volutes flare out under the abacus.
      for (const t of signs) {
        g.beam('marble', [x+s*.37,9.79,z+t*.37], [x+s*.66,10.32,z+t*.66], .16);
        if (!detail) g.box('marble', x+s*.66, 10.1, z+t*.66, .23, .21, .23);
      }
      if (!detail) {
        g.box('marble', x, 10.36, z+s*.74, .29, .16, .17);
        g.box('marble', x+s*.74, 10.36, z, .17, .16, .29);
      }
    }
  }
}

export function ramparts(g, detail) {
  // The royal tower sits high above the eastern keep. Derive each
  // parapet datum from its own highest footing, as in mouros.js.
  for (const [name,height] of [['royal',10.1],['keep',9.55],['towerA',7.65],['towerB',8.15],['towerC',7.65]]) {
    if (detail && name !== 'royal') continue;
    const { ring, ground, footing } = mourosTowers[name];
    const top = Math.max(ground, ...footing) + height;
    for (const wall of outerWalls(g,ring)) {
      if (wall.width < 1.2) continue;
      wall.box('mourosGranite', 0, top-.44, .03, wall.width-.1, .2, .22);
      if (wall.width > 3.6) {
        for (const s of signs) wall.box('mourosGranite', s*.22, top-2.82, .05, .24, 1.07, .21);
        for (const y of [top-2.94,top-1.89]) wall.box('granite', 0, y, .06, .95, .19, .23);
      }
      const bays = Math.floor(wall.width/1.3);
      for (let j=0; j<bays; j++) {
        const u = wall.width*((j+.5)/bays-.5);
        wall.box('granite', u, top-.82, .04, .37, .56, .26);
        if (!detail) wall.box('mourosGranite', u, top-.64, .06, .49, .21, .23);
      }
      if (!detail && wall.width>2) for (const sign of signs) {
        for (let j=0; j<6; j++) {
          const w = j%2 ? .72 : .48;
          wall.box('mourosGranite', sign*(wall.width/2-w/2-.06), top-1.33-j*.51, .01, w, .46, .14);
        }
      }
    }
  }
}

export function penaClock(g, detail) {
  // Use the clock tower's local axes, including its narrower returns.
  for (let i=0; i<4; i++) {
    const wall = facade(g,-26.6,16.05,-.35+i*quarter);
    const d = i%2 ? 2.85 : 2.4, u = i%2 ? 1.99 : 2.44;
    for (const s of signs) {
      wall.box('granite',s*u,23.1,d,.29,7.66,.25);
      wall.box('granite',s*u,30.26,d,.56,.45,.46);
      if (!detail && i%2===0) wall.box('yellow',s*u,27.61,d+.09,.38,.32,.18);
    }
    wall.box('granite',0,25.46,d,2*u,.19,.3);
    if (i%2) {
      wall.box('granite',0,26.16,d,1,2.77,.23);
      wall.box('penaRed',0,26.38,d+.12,.5,2.29,.15);
    }
  }
  if (!detail) {
    const gate = facade(g,11.3,-2.62,Math.PI-.08);
    for (const s of signs) {
      gate.box('granite',s*3.37,14.73,.79,.27,6.53,.39);
      gate.box('granite',s*3.37,20.72,.8,.68,.44,.49);
      gate.beam('granite',[s*1.59,19.1,.83],[0,20.35,.83],.21);
      gate.box('granite',s*2.9,12.05,.81,1.76,.36,.42);
    }
  }
}

export function belemGallery(g, detail) {
  const river = facade(g,-.38,-6.94);
  for (let j=-3; j<=3; j++) {
    const u = j*1.67;
    river.beam('lioz',[u,10.57,-.46],[u,11.91,.65],.45);
    river.box('marble',u,11.53,.11,.73,.32,1.25);
    if (!detail) {
      river.box('marble',u,10.56,-.33,.68,.26,.41);
      river.box('marble',u,16.32,.16,.51,.29,.88);
    }
  }
  for (const [yaw,x,z] of [[Math.PI,-.38,-20.87],[-quarter,-7.43,-13.86],[quarter,6.67,-13.86]]) {
    const f = facade(g,x,z,yaw);
    for (const s of signs) {
      f.beam('lioz',[s*.98,12.16,-.06],[s*.98,13.21,.56],.29);
      f.box('marble',s*.98,12.94,.26,.48,.26,.77);
      f.box('marble',s*.36,18.76,.12,.17,1.46,.24);
      if (!detail) {
        f.box('marble',s*1.53,13.51,.1,.23,2.35,.28);
        f.beam('marble',[s*1.53,15.77,.1],[0,16.77,.1],.21);
      }
    }
    for (const y of [18.61,20.1]) f.box('marble',0,y,.11,1.19,.21,.31);
  }
}

export function poet(g, detail) {
  // The central octagon narrows from radius 2 to 1.3 metres.
  const apothem = y => (2-(y-2.17)*.7/4.4)*Math.cos(Math.PI/8);
  for (let i=0; i<8; i++) {
    const f = facade(g,0,0,i*Math.PI/4);
    for (const y of [2.28,5.91,6.35]) {
      const d = apothem(y);
      f.box('lioz',0,y,d,d*.83,.14,.18);
    }
    for (const s of signs) {
      f.beam('lioz',[s*.67,2.39,apothem(2.39)],[s*.46,6.38,apothem(6.38)],.12);
      if (!detail) f.box('lioz',s*.46,6.18,apothem(6.18),.22,.21,.26);
    }
    if (i%2) continue;
    f.box('granite',0,4.28,1.47,.85,1.25,.32);
    for (const s of signs) {
      f.beam('bronze',[0,4.37,1.65],[s*.32,4.65,1.65],.055);
      f.beam('bronze',[s*.32,4.65,1.65],[s*.28,5.18,1.65],.055);
      if (!detail) for (let j=0; j<4; j++) {
        const y = 4.65+j*.14;
        f.beam('bronze',[s*.3,y,1.65],[s*.16,y+.14,1.65],.061);
        f.beam('bronze',[s*.3,y,1.65],[s*.39,y+.16,1.65],.06);
      }
    }
  }
}

export function rotunda(g, detail) {
  const tower = facade(g,7.24,7.54,.78);
  for (const x of [-1.05,1.05]) {
    tower.box('dark',x,22.03,.55,1.76,.18,.23);
    tower.box('dark',x,21.69,.55,.18,.43,.18);
    if (!detail) tower.box('dark',x,20.96,.55,.12,.81,.12);
  }
  for (const x of [-2.1,0,2.1]) tower.box('marble',x,22.46,.56,.78,.28,1.67);
  const sides = outerWalls(g,ring(0,0,11.85,16,-Math.PI/16));
  for (const [i,f] of sides.entries()) {
    f.box('sandstone',0,8.42,.07,f.width-.11,.28,.36);
    if (i%2) continue;
    f.box('marble',0,8.93,.16,1.28,.25,.49);
    for (const s of signs) {
      f.box('sandstone',s*.57,9.14,.11,.21,3.54,.41);
      f.beam('marble',[s*.57,12.57,.14],[0,13.56,.14],.17);
      if (!detail) {
        f.box('marble',s*.57,12.34,.14,.43,.26,.46);
        f.box('sandstone',s*.43,8.61,.14,.22,.35,.42);
      }
    }
  }
}

export function university(g, detail) {
  for (let i=0; i<4; i++) {
    const f = facade(g,0,0,21.2*Math.PI/180+i*quarter);
    // The bells share a bearing line but have different crown heights.
    const crown = 20.58+(i ? .75 : 1.05)*1.24;
    f.box('bronze',0,crown-.1,1.8,.18,22.12-crown+.1,.18);
    for (const s of signs) {
      f.box('bronze',s*1.6,21.96,1.8,.39,.24,.25);
      f.box('marble',s*2.53,.41,2.93,.34,18.06,.21);
      f.box('marble',s*2.53,17.92,2.94,.61,.52,.33);
      f.box('marble',s*2.25,22.57,2.88,1.26,.34,.31);
      if (!detail) {
        f.box('marble',s*2.53,.44,2.93,.57,.72,.36);
        for (const y of [9.24,13.07,16]) {
          f.beam('marble',[s*.62,y+1.39,2.99],[0,y+1.81,2.99],.13);
          f.box('lioz',s*.47,y+1.01,2.98,.33,.2,.26);
        }
      }
    }
    f.box('marble',0,29.52,2.79,5.07,.23,.49);
  }
}
