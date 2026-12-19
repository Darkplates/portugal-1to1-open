import { bridgeDeckHeight } from './bridge-decks.js';
import { CARMONA_PATH, CARMONA_STEEL_SPAN, CARMONA_STEEL_START } from './bridge-crossing-surveys.js';
import { surfaceBatch } from './landmark-surfaces.js';

const start = CARMONA_PATH[0][0], end = CARMONA_PATH.at(-1)[0];
const steelEnd = CARMONA_STEEL_START + 5 * CARMONA_STEEL_SPAN;
const sideways = [-1, 1];
const halfWidth = 5.1;
const height = bridgeDeckHeight.bind(null, CARMONA_PATH);
const offset = bridgeDeckHeight.bind(null, CARMONA_PATH.map(([x, , z]) => [x, z]));

export function marechalCarmona(g, detail = 0) {
  const deck = surfaceBatch();
  const pavement = surfaceBatch();
  const road = (x, y, z) => [x, height(x) + y, offset(x) + z];
  const deckStations = CARMONA_PATH.map(([x]) => x);
  for (let i=1;i<deckStations.length;i++) {
    const x = deckStations[i - 1], u = deckStations[i], w = halfWidth;
    // Close the deck with dark pavement at the road datum. Ground's L0
    // traffic surface sits above this face and owns the painted lanes.
    pavement.face(road(x,0,-w),road(x,0,w),road(u,0,w),road(u,0,-w));
    deck.face(road(x,-1.05,w),road(x,-1.05,-w),road(u,-1.05,-w),road(u,-1.05,w));
    deck.face(road(x,-1.05,w),road(u,-1.05,w),road(u,0,w),road(x,0,w));
    deck.face(road(u,-1.05,-w),road(x,-1.05,-w),road(x,0,-w),road(u,0,-w));
    for (const sign of sideways) {
      g.beam('iron',road(x,.72,sign*w),road(u,.72,sign*w),.16,.22);
      if (detail === 2) {
        g.beam('iron',road(x,.35,sign*w),road(u,.35,sign*w),.75,.18);
      } else {
        const posts = Math.ceil((u-x)/(detail===0?8.4:14));
        for (let j=0;j<posts;j++) {
          const station = x + (u-x)*j/posts, [a,y,z] = road(station,0,sign*w);
          g.box('iron',a,y-.04,z,.17,.84,.19);
        }
      }
    }
  }
  deck.face(road(start,-1.05,-halfWidth),road(start,-1.05,halfWidth),
    road(start,0,halfWidth),road(start,0,-halfWidth));
  deck.face(road(end,-1.05,halfWidth),road(end,-1.05,-halfWidth),
    road(end,0,-halfWidth),road(end,0,halfWidth));
  deck.finish(g,'EN10 slab soffit','weatheredLimestone');
  pavement.finish(g,'EN10 deck pavement','bridgePavement');

  // The concrete approaches frame the five tied bowstring trusses.
  const support = (x, width, foot) => {
    const h = height(x), z = offset(x);
    g.box('concrete', x, foot, z, width, h - foot - 1.25, 7.72);
    g.box('concrete', x, h - 1.74, z, width + .74, .91, 10.02);
  };
  for (const [a,b,count] of [[start,CARMONA_STEEL_START,12],[steelEnd,end,7]]) {
    const begin = a === steelEnd ? 1 : 0;
    for (let i=begin;i<count;i++) support(a+(b-a)*i/count, i === 0 ? 4.1 : 2.4, -.35);
  }
  for (let i=0;i<=5;i++) {
    const x = CARMONA_STEEL_START + i * CARMONA_STEEL_SPAN, z = offset(x);
    g.box('concrete',x,-.65,z,6.6,2.4,10.36);
    support(x,4.62,-.48);
  }
  support(end - 1.7, 3.4, -.35);

  // Straight lower chords and shallow parabolic upper chords mirror the
  // original 103.5 m spans. The paired trusses leave the carriageway clear.
  const panels = [10,8,6][detail];
  const upperWidth = detail === 2 ? .78 : .53;
  const diagonal = detail === 2 ? .48 : .27;
  for (let bay=0;bay<5;bay++) {
    const a = CARMONA_STEEL_START + bay * CARMONA_STEEL_SPAN;
    const b = a + CARMONA_STEEL_SPAN;
    const station = t => a + (b - a) * t;
    const floor = x => height(a) + (height(b) - height(a)) * (x - a) / (b - a);
    for (const sign of sideways) {
      const z = sign * (halfWidth - .18);
      const low = x => [x, floor(x) - .42, offset(x) + z];
      const chord = t => [station(t),floor(station(t)) + 6.05 + 4.95*4*t*(1-t),offset(station(t)) + z];
      g.beam('iron',low(a),low(b),.66,.47);
      for (let p=0;p<panels;p++) {
        const t=p/panels, next=(p+1)/panels, x=station(t), u=station(next);
        g.beam('iron',chord(t),chord(next),upperWidth,.39);
        g.beam('iron',low(x),chord(t),p ? .29 : .57,.33);
        const left=p%2===0;
        g.beam('iron',left?low(x):low(u),left?chord(next):chord(t),diagonal,.28);
        if (p===panels-1) g.beam('iron',low(b),chord(1),.57,.33);
      }
    }
    for (let i=0;i<=4;i++) {
      const t=i/4, x=station(t), y=6.05+4.95*4*t*(1-t);
      g.beam('iron',road(x,y,-4.92),road(x,y,4.92),.45,.49);
      g.beam('iron',road(x,-.95,-4.92),road(x,-.95,4.92),.62,.45);
      if(detail===0 && i%2===0 && i<4) {
        const next=(i+1)/4, u=station(next), top=6.05+4.95*4*next*(1-next);
        g.beam('iron',road(x,y,-4.92),road(u,top,4.92),.17,.19);
        g.beam('iron',road(x,y,4.92),road(u,top,-4.92),.17,.19);
      }
    }
  }
}
