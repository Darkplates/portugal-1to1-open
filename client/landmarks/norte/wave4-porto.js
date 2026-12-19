export { coliseu } from './w343-street.js';
import { dimensions, portal, quad } from './geometry.js';
import { classical, columns, facadeWindows, facades, shell, templePediment } from './wave4-architecture.js';

const first = placement => placement.parts[0];

export { lapa } from './w343-fronts.js';

export { grilos } from './w343-avenues.js';

export { theatre as saoJoao, station as campanha, cedofeita } from './w343-porto.js';

export { alfandega } from './w343-coast-and-abbeys.js';

export { reitoria } from './w343-avenues.js';

export { hospital } from './w343-ranges.js';


export { bonfim } from './w343-avenues.js';

export { congregados as congregadosPorto } from './w343-orders-and-domes.js';

export { batalha } from './w343-r23.js';

export function bomSucesso(g, placement, { heightM: h }, tier) {
  const part = first(placement), { x, z, w, d } = dimensions(part.bounds);
  shell(g, part, 'concrete', 0, h * .73);
  for (const edge of facades(part)) facadeWindows(g, edge, h * .35, 1, 4, h * .39, 'white', 'glass');
  const segments = g.detail >= 2 ? 24 : 12;
  const span = w * .36, halfLength = d * .34;
  const endFrames = [-1,1].map(side => {
    const end = z + side * (halfLength - .18);
    const ring = part.rings[0], crossings = [];
    for (let i=0;i<ring.length;i++) {
      const [a,p] = ring[i], [b,q] = ring[(i+1)%ring.length];
      if ((p > end) !== (q > end)) crossings.push(a + (b-a)*(end-p)/(q-p));
    }
    crossings.sort((a,b) => a-b);
    const runs = [];
    for (let i=1;i<crossings.length;i+=2) runs.push([crossings[i-1]+.015,crossings[i]-.015]);
    return { side, end, runs };
  });
  for (let i = 0; i < segments; i++) {
    const a = i * Math.PI / segments, b = (i + 1) * Math.PI / segments;
    const ax = x + span * Math.cos(a), bx = x + span * Math.cos(b);
    const ay = h * (.73 + .27 * Math.sin(a)), by = h * (.73 + .27 * Math.sin(b));
    quad(g, 'white',
      [ax, ay, z - halfLength], [bx, by, z - halfLength], [bx, by, z + halfLength], [ax, ay, z + halfLength]);
    // Glazing closes the ends of the barrel vault and lets the curve read
    // from the street. Treat the mullions as part of the end frames.
    for (const {side,end,runs} of endFrames) {
      for (const [left,right] of runs) {
        const lo = Math.max(left,bx), hi = Math.min(right,ax);
        if (hi-lo < .02) continue;
        const top = u => by + (ay-by)*(u-bx)/(ax-bx);
        const panel = [[hi,h*.73,end],[lo,h*.73,end],[lo,top(lo),end],[hi,top(hi),end]];
        if (side > 0) panel.reverse();
        quad(g, 'glass', ...panel);
        // Ember r6: concrete transom band across the glazed vault
        // ends, following the same clipped panel runs as the glass.
        if (tier < 2) {
          const yAt = (u,f) => h*.73 + (top(u)-h*.73)*f;
          const out = end + side*.04;
          const band = [[hi,yAt(hi,.44),out],[lo,yAt(lo,.44),out],
            [lo,yAt(lo,.56),out],[hi,yAt(hi,.56),out]];
          if (side > 0) band.reverse();
          quad(g, 'concrete', ...band);
          // Ember s0 r52: second concrete transom band higher in
          // the glazed vault ends (near tier).
          if (!tier) {
            const band2 = [[hi,yAt(hi,.68),out],[lo,yAt(lo,.68),out],
              [lo,yAt(lo,.8),out],[hi,yAt(hi,.8),out]];
            if (side > 0) band2.reverse();
            quad(g, 'concrete', ...band2);
          }
        }
        if (ax < right-.09 && ax > left+.09 && i % (tier === 2 ? 4 : 2) === 1) {
          g.beam('concrete', [ax,h*.73,end],[ax,ay,end], .16);
        }
      }
    }
    g.beam('concrete', [ax, ay + .06, z - halfLength], [ax, ay + .06, z + halfLength], .14);
  }
}

export { carrancas } from './w343-silhouettes.js';
