import { recessedBays } from './recessed-bays.js';
import { along, outerWalls } from './icon-geometry.js';
import { volume } from './gothic.js';
import { surfaceBatch } from './landmark-surfaces.js';
import { curtainEdges, FOUNDATION_DEPTH } from './mouros-profile.js';
import { mourosBoulders, mourosCurtain, mourosFarCurtain, mourosMainGate,
  mourosPosternGate, mourosTowers } from './w215-plans.js';

const STONE = 'granite', FOOT = 'mourosGranite';
const WALK = 'sandstone';
const HEIGHTS = { royal: 10.1, keep: 9.55, towerA: 7.65, towerB: 8.15, towerC: 7.65,
  cubeloA: 5.85, cubeloB: 5.5, cubeloC: 6.05, cubeloD: 5.75, cubeloE: 6.2 };
const lerp = (a, b, t) => a + (b - a) * t;
const point = ([x, z], y) => [x, y, z];

function curtain(g, detail) {
  const profile = detail ? mourosFarCurtain : mourosCurtain;
  const courses=surfaceBatch();
  const wall = surfaceBatch(), walk = surfaceBatch(), footing = surfaceBatch(), merlons = surfaceBatch();
  const edges = profile.map((p, i) => curtainEdges(profile[(i + profile.length - 1) % profile.length],
    p, profile[(i + 1) % profile.length]));
  const distance = [0];
  for (const [i, a] of profile.entries()) {
    const b = profile[(i + 1) % profile.length];
    distance.push(distance[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const exterior = profile.reduce((sum, [x, z], i) => {
    const [u, v] = profile[(i + 1) % profile.length];
    return sum + x * v - u * z;
  }, 0) > 0 ? 1 : 0;
  const gates = [[mourosMainGate, 1.15, 2.85], [mourosPosternGate, .62, 1.95]].map(([p, half, top]) => {
    const index = profile.findIndex(([x, z]) => Math.hypot(x - p[0], z - p[1]) < .02);
    if (index < 0) throw new Error('Gate does not meet the curtain');
    return { at: distance[index], half, y: p[2], top };
  });
  // In the remote silhouette merge the parapet and the average solid
  // fraction of the merlons into the curtain instead of dropping both.
  const crownHeight = p => Math.max(p[2], p[3], p[4]) + 4.65 + (detail===2 ? .82 : 0);
  const joinAt = (i, t, side) => edges[i][side].map((v, k) =>
    lerp(v, edges[(i + 1) % profile.length][side][k], t));

  for (const [i, a] of profile.entries()) {
    const b = profile[(i + 1) % profile.length];
    const from = distance[i], to = distance[i + 1], span = to - from;
    const gradeA = crownHeight(a), gradeB = crownHeight(b);
    const step = !detail && Math.abs(gradeB - gradeA) / span > .15;
    const topAt = t => step ? Math.round((gradeA + gradeB) / .70) * .35 : lerp(gradeA, gradeB, t);
    const gate = gates.find(door => from < door.at + door.half && to > door.at - door.half);
    const cuts = gate ? [0, (gate.at - gate.half - from) / span, (gate.at + gate.half - from) / span, 1]
      .filter(t => t >= 0 && t <= 1) : [0, 1];
    for (let j = 1; j < cuts.length; j++) {
      const t0 = cuts[j - 1], t1 = cuts[j];
      if (t1 - t0 < 1e-5) continue;
      const opening = gate && Math.abs(lerp(from, to, (t0 + t1) / 2) - gate.at) < gate.half;
      const bottom = (t, side) => {
        const base = lerp(a[3 + side], b[3 + side], t) - FOUNDATION_DEPTH;
        if (!opening) return base;
        const u = (lerp(from, to, t) - gate.at) / gate.half;
        const arch = Math.sqrt(Math.max(0, 1 - u * u));
        return gate.y + gate.top * (.62 + .38 * arch);
      };
      const l0 = joinAt(i, t0, 0), l1 = joinAt(i, t1, 0);
      const r0 = joinAt(i, t0, 1), r1 = joinAt(i, t1, 1);
      const h0 = topAt(t0), h1 = topAt(t1);
      const bl0 = point(l0, bottom(t0, 0)), bl1 = point(l1, bottom(t1, 0));
      const br0 = point(r0, bottom(t0, 1)), br1 = point(r1, bottom(t1, 1));
      // Recess a rough course below the coping. Use common vertices at
      // the ends of each stretch so that adjacent panels meet on slopes.
      for(const side of [0,1]){
        const left=side ? br1 : bl0, right=side ? br0 : bl1;
        const upperLeft=side ? point(r1,h1) : point(l0,h0);
        const upperRight=side ? point(r0,h0) : point(l1,h1);
        if(detail || side!==exterior || opening) {
          wall.face(left,right,upperRight,upperLeft);
          continue;
        }
        const bed=(v,opposite,depth,inset)=>[
          lerp(v[0],opposite[0],inset),v[1]-depth,lerp(v[2],opposite[1],inset)];
        const a=side ? l1 : r0, b=side ? l0 : r1;
        const lo=bed(upperLeft,a,.89,0), ro=bed(upperRight,b,.89,0);
        const li=bed(upperLeft,a,.63,.033),ri=bed(upperRight,b,.63,.033);
        const lt=bed(upperLeft,a,.54,0),rt=bed(upperRight,b,.54,0);
        wall.face(left,right,ro,lo);
        courses.face(lo,ro,ri,li);
        wall.face(li,ri,rt,lt);
        wall.face(lt,rt,upperRight,upperLeft);
      }
      walk.face(point(l0, h0), point(l1, h1), point(r1, h1), point(r0, h0));
      if (!detail || opening) footing.face(br0, br1, bl1, bl0);
      if (opening && t0 > 0) {
        wall.face(point(l0, lerp(a[3], b[3], t0) - FOUNDATION_DEPTH),
          point(r0, lerp(a[4], b[4], t0) - FOUNDATION_DEPTH), br0, bl0);
      }
      if (opening && t1 < 1) {
        wall.face(point(r1, lerp(a[4], b[4], t1) - FOUNDATION_DEPTH),
          point(l1, lerp(a[3], b[3], t1) - FOUNDATION_DEPTH), bl1, br1);
      }
    }

    if (detail === 2) continue;
    const previous = profile[(i + profile.length - 1) % profile.length];
    const prevGrade = crownHeight(previous);
    const prevSpan = i ? from - distance[i - 1] : distance.at(-1) - distance.at(-2);
    const previousTop = !detail && Math.abs(prevGrade - gradeA) / prevSpan > .15
      ? Math.round((prevGrade + gradeA) / .70) * .35 : gradeA;
    if (Math.abs(previousTop - topAt(0)) > .001) {
      const [l, r] = edges[i];
      const ends = [previousTop, topAt(0)];
      if (ends[0] > ends[1]) ends.reverse();
      const face = [point(l, ends[0]), point(r, ends[0]), point(r, ends[1]), point(l, ends[1])];
      wall.face(...(previousTop < topAt(0) ? face.reverse() : face));
    }
    // Narrow parapet at the outer edge, beside an uninterrupted wall walk.
    const outerAt = t => joinAt(i, t, exterior);
    const innerAt = (t, fraction) => outerAt(t).map((v, k) =>
      lerp(v, joinAt(i, t, 1 - exterior)[k], fraction));
    const cap = (start, end, lower, height, width, batch) => {
      const l0 = outerAt(start), l1 = outerAt(end), r0 = innerAt(start, width), r1 = innerAt(end, width);
      const a = topAt(start), b = topAt(end);
      const top = [point(l0, a + height), point(l1, b + height), point(r1, b + height), point(r0, a + height)];
      const bottom = [point(l0, a + lower), point(l1, b + lower), point(r1, b + lower), point(r0, a + lower)];
      const sides = [top, [bottom[0], bottom[1], top[1], top[0]], [bottom[2], bottom[3], top[3], top[2]]];
      if (!detail || start > 0) sides.push([bottom[3], bottom[0], top[0], top[3]]);
      if (!detail || end < 1) sides.push([bottom[1], bottom[2], top[2], top[1]]);
      for (const face of sides) batch.face(...(exterior ? face.reverse() : face));
    };
    cap(0, 1, -.02, .44, .25, merlons);
    const period = detail ? 3.40 : 2.40, solid = detail ? 1.78 : 1.11;
    for (let t = Math.floor(from / period) * period; t < to; t += period) {
      const start = Math.max(0, (t - from) / span), end = Math.min(1, (t + solid - from) / span);
      if (end > start) cap(start, end, .44, detail ? 1.15 : 1.29, .25, merlons);
    }
  }
  courses.finish(g,'Curtain bedding',FOOT);
  wall.finish(g, 'inner curtain', STONE);
  walk.finish(g, 'curtain walk', WALK);
  footing.finish(g, 'curtain footing', FOOT);
  merlons.finish(g, 'curtain crenellation', STONE);
}

function towers(g, detail) {
  const shadow=surfaceBatch();
  for (const [name, { ring, ground, footing }] of Object.entries(mourosTowers)) {
    const top = Math.max(ground, ...footing) + HEIGHTS[name];
    const sides = surfaceBatch();
    for (const [i, a] of ring.entries()) {
      const j = (i + 1) % ring.length, b = ring[j];
      const baseA=point(a,footing[i]-.67), baseB=point(b,footing[j]-.67);
      const wall=along(g,b,a);
      if(!detail && wall.width>3.6 && !name.startsWith('cubelo')){
        sides.face(baseA,point(a,top-3.4),point(b,top-3.4),baseB);
        recessedBays(wall,sides,shadow,top-3.4,top,[[0,top-2.72,.21,.83]],.51);
      } else sides.face(baseA,point(a,top),point(b,top),baseB);
      // The high royal tower retains its stepped crown on the horizon.
      if(name==='royal' && wall.width>2.2) {
        wall.box(FOOT,0,top-.24,0,wall.width,.22,.33);
        if(detail===2) wall.box(STONE,0,top,0,wall.width,.68,.33);
      }
    }
    sides.finish(g, name, STONE);
    volume(g, name, WALK, [ring], top - .38, top);
    if (detail === 2) continue;
    for (const wall of outerWalls(g, ring)) {
      if (wall.width < .8) continue;
      wall.box(STONE, 0, top, 0, wall.width + .12, .48, .37);
      const number = Math.max(1, Math.round(wall.width / (detail ? 2.95 : 1.8)));
      const bay = wall.width / number;
      for (let i = 0; i < number; i++) {
        wall.box(STONE, (i + .5) * bay - wall.width / 2, top + .48, 0, bay * .57, .81, .38);
      }
    }
  }
  shadow.finish(g,'Tower loop backs','dark');
}

function graniteOutcrops(g) {
  const rock = surfaceBatch();
  for (const [i, [x, z, y]] of mourosBoulders.entries()) {
    const angle = i * .81;
    const ring = Array.from({ length: 7 }, (_, j) => {
      const a = j * Math.PI * 2 / 7 + angle, r = 1.09 + .24 * Math.sin(j * 2.5 + i);
      return [x + r * Math.cos(a) * (1.45 + .22 * i), z + r * Math.sin(a) * (1.08 + .08 * i)];
    });
    const crest = ring.map(([px, pz], j) => [lerp(x, px, .49) + .21, y + .95 + .37 * Math.sin(i + j * 2),
      lerp(z, pz, .54) - .17]);
    for (const [j, a] of ring.entries()) {
      const k = (j + 1) % ring.length;
      rock.face(point(a, y - .96), crest[j], crest[k], point(ring[k], y - .96));
      rock.face([x + .28, y + 1.53, z - .26], crest[k], crest[j]);
    }
  }
  rock.finish(g, 'granite outcrops', FOOT);
}

export function mouros(g, detail = 0) {
  g.weathering={granite:.36,mourosGranite:.28};
  curtain(g, detail);
  towers(g, detail);
  if (!detail) graniteOutcrops(g);
}
