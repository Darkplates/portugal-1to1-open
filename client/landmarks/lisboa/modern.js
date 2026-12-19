import { stadium } from './w342-stadia.js';
import { soffit } from './wave4-geometry.js';
export { gulbenkian, ccb } from './w342-envelopes.js';
import { SIDES, bounds, quad, series, solid, triangle } from './geometry.js';

export { rossioStation } from './w342-baixa.js';

export function oriente(g, parts, h) {
  const [station, ...platforms] = parts;
  const ring = bounds(station.points[0]);
  const geometry = platforms.map(p => bounds(p.points[0]));
  const columnsX = geometry.map(p => p.x);
  const cx = (Math.min(...columnsX) + Math.max(...columnsX)) / 2;
  const z = geometry.reduce((sum, p) => sum + p.z, 0) / geometry.length;
  const length = Math.min(243, ring.d * 0.96);
  const spacing = (Math.max(...columnsX) - Math.min(...columnsX)) / 3;
  const width = spacing * 4.08;
  g.box('concrete', cx, 5.75, z, width, 2.25, length);
  for (const [i, platform] of platforms.entries()) {
    solid(g, platform, 'concrete', 7.95, 0.38);
    soffit(g,platform,'concrete',7.95);
    for (const sign of SIDES) {
      // The measured platforms run beyond the central viaduct.
      const u=columnsX[i], v=z+sign*135;
      g.box('concrete',u,0,v,1.42,7.96,2);
      g.box('concrete',u,6.94,v,1.75,1.02,29);
    }
    for (const s of SIDES) {
      g.box('iron', columnsX[i] + s * (spacing * 0.355), 8, z, 0.09, 0.17, length);
    }
  }
  for (const a of [-0.31, 0, 0.31]) {
    const x = cx + a * width;
    for (let i = 0; i < 10; i++) {
      const bz = z + (i / 9 - 0.5) * length * 0.91;
      g.box('concrete', x, 0, bz, 1.7, 5.77, 2.1);
      g.chain('concrete', [[x - 3, 5.77, bz], [x, 3.27, bz], [x + 3, 5.77, bz]], 0.5, 0.7);
    }
  }
  // Eight square spans per measured platform. Shared corners form the roof grid.
  const cells = 8, mainLength = cells*spacing;
  const pitchZ = mainLength / cells;
  for (const x of columnsX) for (let i = 0; i < cells; i++) {
    const baseZ = z + (i + 0.5 - cells / 2) * pitchZ;
    g.cylinder('white', x, 8.3, baseZ, 0.23, 8.6, 8, 0.70);
    const corners = [[x - spacing / 2, 23.6, baseZ - pitchZ / 2], [x + spacing / 2, 23.6, baseZ - pitchZ / 2],
      [x + spacing / 2, 23.6, baseZ + pitchZ / 2], [x - spacing / 2, 23.6, baseZ + pitchZ / 2]];
    const peak = [x, h-.065, baseZ];
    for (let c = 0; c < corners.length; c++) {
      const [a, b] = [corners[c], corners[(c + 1) % corners.length]];
      const tip = [(a[0] + x) / 2, h - 2.7, (a[2] + baseZ) / 2];
      g.chain('white', [[x, 16.8, baseZ], tip, a], 0.13, 0.15);
      g.beam('white', a, peak, .11, .11);
      g.beam('white', a, b, .16, .16);
      if (g.detail) {
        const mid=[(a[0]+b[0])/2,23.6,(a[2]+b[2])/2];
        g.beam('white', tip, mid, .115, .115);
        g.beam('white', [x,16.8,baseZ], mid, .12, .12);
        for (const t of [.33,.66]) {
          const at=p=>p.map((v,k)=>v+(peak[k]-v)*t);
          g.beam('iron',at(a),at(b),.064,.064);
        }
      }
      triangle(g, 'glass', a, peak, b);
      if (g.detail >= 2) {
        g.beam('white', [(a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2], peak, 0.075, 0.07);
      }
    }
  }
  // A glazed concourse rests on the deck below the platform trees.
  for (const side of SIDES) {
    const x=cx+side*(width/2-.62);
    g.box('glass',x,8,z,.22,4.6,mainLength);
    g.box('white',x,12.6,z,.6,.34,mainLength);
    for (const v of series(33,z-mainLength/2,mainLength/32)) {
      g.box('white',x,8,v,.32,4.65,.21);
    }
  }
  // The western survey is a comb of six narrow, separate coach bays.
  for (const x of [-138.4,-115.3,-92,-68.5,-45.4,-22]) {
    g.box('concrete',x,0,0,6.5,.4,90);
    for (const v of series(7,-42,14)) {
      g.box('white',x,.4,v,.36,4.92,.36);
      for (const side of SIDES) {
        g.beam('white',[x,4.7,v],[x+side*2.9,6.59,v],.19,.22);
      }
    }
    for (const side of SIDES) {
      const u=x+side*3.2;
      const panel=[[x,5.25,-45],[x,5.25,45],[u,6.74,45],[u,6.74,-45]];
      quad(g,'glass',...(side>0 ? panel : panel.reverse()));
      g.box('iron',u,6.65,0,.14,.18,90);
    }
  }
}

export { gloria, bica, lavra } from './w342-ascensores.js';

export { maat } from './w342-maat.js';

export { amoreiras } from './w342-civic.js';

export { campo } from './w342-older.js';

export const luz = (g, parts, h) => stadium(g, parts, h, { wall: 'concrete', seats: 'red', glass: 'iron', turf: 'green' }, true);
export const alvalade = (g, parts, h) => stadium(g, parts, h, { wall: 'concrete', seats: 'green', glass: 'yellow', turf: 'green' }, false);

export { livramento } from './w342-halls.js';
