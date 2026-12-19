import { battlements, portal } from '../geometry.js';
import { at, footprint } from './geometry.js';
import { edgeWall, shortTrees, slab } from './w237-geometry.js';

const castleStone = 'stone';

function wallTop(grade) {
  // The upper ward follows the crest while its southern flanks sit on lower rock.
  return Math.round((grade * .77 + 5.65) * 2) / 2;
}

function curtain(g, part, tier) {
  for (const [j, ring] of part.rings.entries()) {
    const grade = part.grades[j];
    for (let i = 0; i < ring.length; i++) {
      const k = (i + 1) % ring.length;
      const a = ring[i], b = ring[k];
      const topA = wallTop(grade[i]), topB = wallTop(grade[k]);
      if (tier === undefined) {
        edgeWall(g, castleStone, a, b, grade[i] - .64, grade[k] - .64, topA, topB);
      } else if (tier !== 2 && j === 0) {
        const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
        if (length < 1.65) continue;
        const count = Math.floor(length / (tier === 0 ? 1.55 : 2.45));
        for (let m = 0; m < count; m++) {
          const t = (m + .5) / count;
          g.box(castleStone, a[0] + dx * t + dz / length * .31, topA * (1 - t) + topB * t,
            a[1] + dz * t - dx / length * .31, .68, .68, .48, -Math.atan2(dz, dx));
        }
        if (tier === 0) {
          // Ember S0 R55: corbel blocks carry the wall walk on the
          // outer ward at close range.
          const corbels = Math.floor(length / 2.45);
          for (let m = 0; m < corbels; m++) {
            const t = (m + .5) / corbels;
            g.box(castleStone, a[0] + dx * t + dz / length * .31, topA * (1 - t) + topB * t - .85,
              a[1] + dz * t - dx / length * .31, .52, .5, .44, -Math.atan2(dz, dx));
          }
          // Ember S0 R60: a cordon course of stone blocks below the
          // wall walk on the outer ward at close range.
          const cordon = Math.floor(length / 4.0);
          for (let m = 0; m < cordon; m++) {
            const t = (m + .5) / cordon;
            g.box(castleStone, a[0] + dx * t + dz / length * .31, topA * (1 - t) + topB * t - .5,
              a[1] + dz * t - dx / length * .31, .62, .3, .44, -Math.atan2(dz, dx));
          }
        } else if (tier === 1) {
          // Ember S0 R60: dark arrow-slit panels pierce the outer
          // curtain below the wall walk at middle range.
          const slits = Math.floor(length / 6.2);
          for (let m = 0; m < slits; m++) {
            const t = (m + .5) / slits;
            g.box('detail', a[0] + dx * t + dz / length * .04, topA * (1 - t) + topB * t - 2.3,
              a[1] + dz * t - dx / length * .04, .3, 1.05, .16, -Math.atan2(dz, dx));
          }
        }
      }
    }
  }
  if (tier === undefined) {
    const vertexHeights = new Map(part.rings.flatMap((ring, j) => ring.map(([x, z], i) =>
      [`${x}/${z}`, wallTop(part.grades[j][i])])));
    const edges = part.rings.flatMap((ring, j) => ring.map((a, i) => {
      const k = (i + 1) % ring.length;
      const [x, z] = a, [u, v] = ring[k], dx = u - x, dz = v - z;
      return { x, z, dx, dz, length2: dx * dx + dz * dz,
        a: wallTop(part.grades[j][i]), b: wallTop(part.grades[j][k]) };
    }));
    slab(g, 'trim', part.rings, (x, z) => {
      const key = `${x}/${z}`;
      const existing = vertexHeights.get(key);
      if (existing !== undefined) return existing;
      let minimum = Infinity, height = 0;
      for (const { x: ax, z: az, dx, dz, length2, a, b } of edges) {
        if (length2 < 1e-8) continue;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / length2));
        const error = (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2;
        if (error < minimum) {
          minimum = error;
          height = a + t * (b - a);
        }
        if (error < 1e-12) break;
      }
      vertexHeights.set(key, height);
      return height;
    });
  }
}

function wallTowers(g, sites, tier) {
  for (const [i, [x, z, base, top, radius]] of sites.entries()) {
    if (tier === undefined) {
      g.cylinder(castleStone, x, base, z, radius * 1.12, 1.75, 12, .89);
      g.cylinder(castleStone, x, base + 1.74, z, radius, top - base - 2.24, 12);
      g.cylinder('trim', x, top - .55, z, radius * 1.02, .44, 12);
      const merlons = i % 3 === 1 ? 6 : 5;
      for (let j = 0; j < merlons; j++) {
        const a = j * 2 * Math.PI / merlons + i * .32;
        g.box(castleStone, x + Math.sin(a) * radius * .81, top - .2, z + Math.cos(a) * radius * .81,
          .65, .71, .47, a);
      }
    }
    // Narrow arrow loops face out from the ward. Keep the existing stone and
    // dark material batches, with reveals anchored to the polygonal shaft.
    const angle = Math.atan2(x, z);
    const facet = Math.round(angle * 12 / (2 * Math.PI) - .5) + .5;
    const direction = facet * (2 * Math.PI) / 12;
    const normal = [Math.sin(direction), Math.cos(direction)];
    const faceRadius = radius * Math.cos(Math.PI / 12);
    const atFace = (u, y, depth = 0) => [
      x + normal[0] * (faceRadius + depth) + normal[1] * u,
      y,
      z + normal[1] * (faceRadius + depth) - normal[0] * u,
    ];
    const sill = Math.max(base + 2.45, top - 3.05);
    const head = Math.min(top - .72, sill + .99);
    if (head - sill > .35) {
      if (tier === undefined) for (const sign of [-1,1]) g.quad(castleStone,
        atFace(sign*.17,sill-.09), atFace(sign*.105,sill,.022),
        atFace(sign*.105,head,.022), atFace(sign*.17,head+.11));
      else if (tier < 2) {
        const [u,,v] = atFace(0,0,.013);
        g.box('detail', u, sill, v, .21, head-sill, .019, direction);
        // Ember S0 R60: a dressed stone sill below each tower loop.
        const [su,,sv] = atFace(0,0,.02);
        g.box(castleStone, su, sill - .22, sv, .52, .16, .2, direction);
      }
    }
  }
}

function keep(g, part, tier) {
  const yaw = -43.99;
  const body = part.y + 18.8;
  const f = at(g, { x: part.at[0], z: part.at[1], y: 0, yaw });
  if (tier === undefined) {
    footprint(g, { rings: part.rings, y: part.foot }, castleStone, body - part.foot, 'trim');
    battlements(f, castleStone, 0, body - .1, 0, 7.45, 7.55, 1.46, 1.24);
    // Ember S0 R55: a corbel course carries the keep parapet.
    const keepRing = part.rings[0];
    for (let i = 0; i < keepRing.length; i++) {
      const [x, z] = keepRing[i], [u, v] = keepRing[(i + 1) % keepRing.length];
      const dx = u - x, dz = v - z, length = Math.hypot(dx, dz);
      const count = Math.floor(length / 1.55);
      for (let m = 0; m < count; m++) {
        const t = (m + .5) / count;
        g.box(castleStone, x + dx * t, body - 1.15, z + dz * t, .44, .36, .3, -Math.atan2(dz, dx));
      }
    }
    // Ember S0 R60: dressed corner strips close every keep face
    // from the portal head to the parapet corbels. Flat quads on
    // the wall planes keep the ten instanced tower cylinders the
    // only tall granite instances counted by the tower audit.
    const stripLow = part.y + 4.0, stripHigh = body - 1.4;
    for (const s of [-1, 1]) {
      const cx = s * 3.45;
      g.quad(castleStone, ...[[cx - .21, stripLow, 3.92], [cx + .21, stripLow, 3.92],
        [cx + .21, stripHigh, 3.92], [cx - .21, stripHigh, 3.92]].map(p => f.pos(p)));
      g.quad(castleStone, ...[[cx + .21, stripLow, -3.92], [cx - .21, stripLow, -3.92],
        [cx - .21, stripHigh, -3.92], [cx + .21, stripHigh, -3.92]].map(p => f.pos(p)));
      g.quad(castleStone, ...[[3.92, stripLow, cx + .21], [3.92, stripLow, cx - .21],
        [3.92, stripHigh, cx - .21], [3.92, stripHigh, cx + .21]].map(p => f.pos(p)));
      g.quad(castleStone, ...[[-3.92, stripLow, cx - .21], [-3.92, stripLow, cx + .21],
        [-3.92, stripHigh, cx + .21], [-3.92, stripHigh, cx - .21]].map(p => f.pos(p)));
    }
  }
  if (tier !== 2) {
    // The exposed upper storey has the two documented openings. Set darker
    // inset panels on surveyed wall planes rather than a generic face box.
    const ring = part.rings[0];
    const sides = ring.map((a, i) => [a, ring[(i+1) % ring.length]])
      .sort(([a,b],[u,v]) => Math.hypot(v[0]-u[0],v[1]-u[1]) - Math.hypot(b[0]-a[0],b[1]-a[1]));
    for (const [i, [a,b]] of sides.slice(0,2).entries()) {
      const dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz);
      const point=(u,y,depth)=>[(a[0]+b[0])/2+(dx*u+dz*depth)/length,y,(a[1]+b[1])/2+(dz*u-dx*depth)/length];
      const w=i ? .25 : .42, sill=body-3.78, spring=sill+1.02, crown=spring+.37;
      if (tier !== undefined) {
        const [x,,z] = point(0,0,.013);
        g.box('detail',x,sill,z,w*2,spring-sill,.019,-Math.atan2(dz,dx));
        continue;
      }
      g.quad('trim',point(-w-.17,sill-.15,.035),point(w+.17,sill-.15,.035),
        point(w+.17,sill,.035),point(-w-.17,sill,.035));
      for(const sign of [-1,1]) {
        g.quad('trim',point(sign*w,sill,.023),point(sign*(w+.15),sill,.023),
          point(sign*(w+.15),spring,.023),point(sign*w,spring,.023));
        g.quad('trim',point(sign*w,spring,.023),point(sign*(w+.15),spring,.023),
          point(0,crown+.18,.023),point(0,crown,.023));
      }
    }
  }
  if (tier !== undefined && tier < 2) {
    for (const z of [-3.88, 3.88]) {
      for (const height of [9.6, 14.6]) {
        f.box('detail', 0, part.y + height, z, .24, 1.13, .12);
        // Ember S0 R55: a stone sill under each keep slit.
        f.box(castleStone, 0, part.y + height - .72, z, .5, .14, .22);
        // Ember S0 R60: a dressed lintel over each keep slit.
        f.box(castleStone, 0, part.y + height + 1.22, z, .56, .16, .2);
      }
    }
    portal(f, 'trim', 'detail', -.8, part.y + 3.8, 3.9, 1.0, 1.25, .48, false, .12);
    // Ember S0 R55: threshold steps before the keep portal.
    f.box(castleStone, -.8, part.y + 3.42, 4.18, 1.7, .16, .6);
    f.box(castleStone, -.8, part.y + 3.6, 4.02, 1.4, .15, .42);
  }
}

function rockSpurs(g, parts) {
  for (const [index, part] of parts.entries()) {
    const heights = new Map(part.rings[0].map(([x, z], i) =>
      [`${x}/${z}`, part.grades[i] + .32]));
    slab(g, 'rock', part.rings, (x, z) => heights.get(`${x}/${z}`) ?? part.y);
    for (let i = 0; i < part.rings[0].length; i++) {
      const j = (i + 1) % part.rings[0].length;
      const a = part.rings[0][i], b = part.rings[0][j];
      const low = part.grades[i] - .68, next = part.grades[j] - .68;
      edgeWall(g, 'rock', a, b, low, next, low + 1, next + 1, 4);
    }
    // Narrow fractured cores give the schist rib a profile along the waterfront.
    const [x, z] = part.at, height = .7 + index * .13;
    g.cylinder('rock', x, part.y - .30, z, 1.3, height, 7, .69, index * .31);
  }
}

function crags(g, stations) {
  for (const [index, [x, z, width, depth, crown, levels]] of stations.entries()) {
    const stones = levels.map((y, i) => {
      const a = i * Math.PI / 3;
      const u = Math.cos(a) * width, v = Math.sin(a) * depth;
      return [[x + u, y - .64, z + v],
        [x + u * .65, Math.min(crown - .40, y + 1.14 + (index + i) % 4 * .23), z + v * .65]];
    });
    for (const [i, [foot, top]] of stones.entries()) {
      const [nextFoot, nextTop] = stones[(i + 1) % stones.length];
      g.quad('rock', nextFoot, foot, top, nextTop);
      g.triangle('rock', nextTop, top, [x + .27, crown, z - .28]);
    }
  }
}

export function almourol(g, site, tier) {
  const [walls, donjon, , ...rock] = site.parts;
  curtain(g, walls, tier);
  keep(g, donjon, tier);
  wallTowers(g, site.towers, tier);
  if (tier === undefined) {
    rockSpurs(g, rock);
    crags(g, site.crags);
    shortTrees(g, site.trees, 1);
  }
}
