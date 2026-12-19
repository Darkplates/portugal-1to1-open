import { BRIDGE_PLACEMENTS } from './bridge-decks.js';
import { series } from './geometry.js';

const sides = [-1, 1];

// Keep the span, deck datum and tower stations of the mapped main bridge.
// The long approach viaducts are outside the 826 m replacement.
function stays(g, level) {
  const end = BRIDGE_PLACEMENTS['ponte-vasco-da-gama'][3]/2;
  for (const sign of sides) {
    const x = sign*(end-4), pylon = sign*210;
    g.box('concrete', x, 45.4, 0, 7.92, 2.94, 29.8);
    g.box('concrete', x, 1.2, 0, 7.92, 4.9, 23.8);
    for (const s of sides) {
      g.beam('concrete', [x,36,s*8], [x,46,s*13.8], 7.6, 2.1);
      g.box('concrete', x, 47.8, s*9, 8, 1.76, 3.8);
      g.beam('concrete', [pylon,122,s*12.9], [pylon,131,s*6.7], 4.8, 2.3);
      g.beam('concrete', [pylon,35,s*16.8], [pylon,45,s*9.2], 5.2, 2.6);
      if (level===2) continue;
      for (const dx of [-2.9,2.9]) g.box('concrete',x+dx,5.9,s*9,1.8,39.6,1.32);
      for (const direction of sides) for (let i=1; i<=13; i++) {
        const u = pylon+direction*i*14.75;
        const y = 93+4.1*i, z = 12.2+Math.max(0,136.5-y)*4.7/81.5;
        const t = 5/(y-49.4);
        g.beam('cable',[u,50.1,s*15],[u+(pylon-u)*t,54.4,s*(15+(z-15)*t)],.47);
        if (!level) g.box('concrete',u,46.24,s*14.55,1.54,1.48,2.4);
      }
    }
    g.box('concrete',0,46.72,sign*11.9,2*end,2.73,1.34);
  }
}

function ironwork(g, level) {
  const centre = 30.5, arch = x => 1-((x-centre)/86)**2;
  for (const s of sides) {
    const z = s*4.4;
    // The lower chord and alternating web run the entire upper deck.
    const length = BRIDGE_PLACEMENTS['ponte-dom-luis-i'][3]-.8;
    const count = level===2 ? 46 : 92;
    g.box('iron',1.8,58.74,z,length,.48,.61);
    for (let j=0; j<count; j++) {
      const x = 1.8+length*(j/count-.5), next = x+length/count;
      const low = 58.95, high = 61.55;
      g.beam('iron',[x,j%2 ? low : high,z],[next,j%2 ? high : low,z],level===2 ? .4 : .26);
      if (!level) g.box('iron',x,low,z,.19,high-low,.34);
    }
    if (level===2) continue;
    for (let i=1; i<51; i++) {
      const x = centre-86+i*172/52, next = x+172/52;
      g.beam('iron',[x,5+49.6*arch(x),z],[next,5+45.7*arch(next),z],.26);
      if (!level) g.box('iron',x,5+45.7*arch(x),z,.23,3.9*arch(x),.37);
      if (5+45.7*arch(x)>12.5) {
        g.box('iron',x,10.36,z,.48,.94,.46);
        if (!level) {
          g.box('iron',x,11.21,z,.56,.14,.53);
          g.box('iron',x,11.62,z,.34,.34,.33);
        }
      }
    }
  }
}

function concreteArch(g, level) {
  const rise = x => 8.5+54.5*(1-(x/135)**2);
  const length = BRIDGE_PLACEMENTS['ponte-da-arrabida'][3];
  for (const s of sides) {
    g.box('concrete',0,66.82,s*9.43,length,1.32,1.35);
    for (const x of series(15,-135,270/14)) {
      g.box('concrete',x,65.48,s*8,4.84,1.5,5.1);
      if (level<2 && Math.abs(x)>36) {
        g.box('concrete',x,rise(x)+1.2,s*8,4.16,1.4,4.75);
        if (!level) for (const dx of [-.74,.74]) {
          g.box('concrete',x+dx,rise(x)+2,s*9.65,.53,64-rise(x),.55);
        }
      }
    }
    // Extrados fascia on the two outside faces of the twin box arches.
    const spans = level===2 ? 28 : 56;
    g.chain('concrete',series(spans+1,-135,270/spans).map(x => [x,rise(x)+1.36,s*11.9]),.91,.73);
    for (const x of [-135,135]) g.box('concrete',x,9.94,s*8,12,2.41,9.8);
  }
}

function suspension(g, level) {
  for (const s of sides) {
    // Crossheads and paired flaring struts under the rail approaches.
    for (const x of [-1090,-982,982,1090]) {
      if (s>0) {
        const bottom = x === 982 ? 69.71 : x === -982 ? 69.95 : 70.67;
        g.box('red', x, bottom, 0, 9.3, 72.59 - bottom, 29.52);
      }
      g.beam('red',[x,60.9,s*8.6],[x,71.5,s*13.8],2.08);
    }
    for (const x of [-506.45,506.45]) {
      g.box('red',x,8,s*14.6,13.43,4.82,10.06);
      for (const h of [26,62,105,147,176]) {
        g.beam('red',[x,h-5.8,s*13.1],[x,h+.91,s*6.2],2.44);
        if (level<2) g.box('red',x,h-.55,s*14.6,11.86,7.44,7.04);
      }
    }
    if (level===2) continue;
    for (const x of series(35,-1138.5+2277/36,2277/36)) {
      g.box('red',x,71.68,s*14.6,1.83,1.26,.8);
      if (!level) g.box('red',x,80.39,s*14.6,1.74,1.53,.79);
    }
  }
}

function sail(g, level) {
  for (const s of sides) {
    // Tie the mast to the rising bow at the existing cross-member stations.
    for (const [x,y] of [[15,17],[20.2,41],[22.8,64],[23,86],[19.9,105]]) {
      g.beam('white',[1,y-2.6,s*3.8],[x,y,s*4],.58);
      if (level<2) g.box('white',x-.39,y-.71,s*4,1.17,1.42,1.18);
    }
    if (!level) for (const y of series(15,7,4)) {
      g.box('white',-10,y,-10.6+s*10.4,25.17,.19,.56);
    }
  }
}

function infante(g) {
  const length = BRIDGE_PLACEMENTS['ponte-do-infante'][3];
  for (const s of sides) {
    g.box('concrete',0,68.62,s*7.9,length,1.05,1.63);
    for (const ratio of [.71,.9]) {
      const x = s*ratio*length/2;
      g.box('concrete',x,66.39,0,7.1,2.97,18.48);
    }
    g.beam('concrete',[s*140,40.5,0],[s*132,47.41,0],4.6,15.46);
  }
}

// The Infante's full model belongs to Norte. Only its remote proxy uses
// this module. The other bridges also use these profiles before L0 arrives.
export const civilDetails = new Map([
  ['ponte-vasco-da-gama',stays], ['ponte-dom-luis-i',ironwork],
  ['ponte-da-arrabida',concreteArch], ['ponte-25-de-abril',suspension],
  ['torre-vasco-da-gama',sail], ['ponte-do-infante',infante],
]);
