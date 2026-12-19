import { cross, quad, triangle } from './geometry.js';
import { archedBay, bays, foundedStorey, storey } from './w343-recesses.js';
import { sash, turned } from './w343-orders.js';

export function drum(g, x, z, radius, sides, base, top, stone, tier) {
  const ring = Array.from({ length: sides }, (_, i) => {
    const a = -i * Math.PI * 2 / sides;
    return [x + radius * Math.cos(a), z + radius * Math.sin(a)];
  });
  storey(g, { rings:[ring] }, stone, base, top, wall => {
    const height = top - base;
    if (tier === 2) return false;
    const w = Math.min(1.71, wall.width * .55);
    archedBay(g, wall, stone, 'dark', 0, base + .73, w, height - 2.3, .76, tier ? 4 : 8, .13);
    if (!tier && g.detail) {
      wall.panel(stone, 0, base + .56, w + .48, .17, .24);
      wall.panel(stone, 0, base + .74, .087, height - 1.65, .12);
    }
    return true;
  });
}

// Triangular masonry set on an actual horizontal ledge.
export function pediment(g, edge, u, y, width, rise, stone, depth = .24) {
  const at = (x,h,d) => {
    const [a,b] = edge.at(u+x,-d);
    return [a,y+h,b];
  };
  const face = d => [at(-width/2,0,d),at(width/2,0,d),at(0,rise,d)];
  const front = face(depth), back = face(1.52);
  triangle(g, stone, ...front);
  triangle(g, stone, back[2], back[1], back[0]);
  for (let i=0; i<3; i++) {
    const j = (i+1)%3;
    quad(g, stone, front[j],front[i],back[i],back[j]);
  }
}

export function pilar(g, { parts:[part] }, { heightM }, tier = 0) {
  const [church, ...wings] = part.rings;
  const fine = !tier && g.detail > 0;
  foundedStorey(g, { rings:[church] }, 'granite', -.5, 13.6, wall => {
    const {edge, width, panel} = wall;
    if (width < 2.2) return false;
    const portal = edge.z > 15;
    if (portal) {
      archedBay(g, wall, 'lioz', 'dark', 0, .13, 2.84, 3.65, 1.46, fine ? 12 : 5, .25);
      for (const sign of [-1,1]) {
        // Two Ionic shafts per side, engaged in the recessed drum facet.
        for (const offset of [1.92,2.44]) {
          const u = sign * offset, [x,z] = edge.at(u,-.24);
          panel('lioz', u, .06, .48, 1.07, .27);
          turned(g, 'lioz', x, 1.1, z, fine ?
            [[0,.23],[.16,.23],[.24,.177],[4.05,.15],[4.13,.207],[4.27,.207]] :
            [[0,.18],[4.27,.16]], [12,8,6][tier]);
          panel('lioz', u, 5.34, .5, .25, .267);
          if (fine) for (const side of [-1,1]) panel('lioz', u+side*.17, 5.22, .14, .21, .26);
        }
        panel('lioz', sign*1.25, 6.04, .25, 2.4, .18);
      }
      panel('lioz', 0, 5.57, width, .48, .27);
      archedBay(g, wall, 'lioz', 'dark', 0, 6.09, 1.35, 1.39, .66, fine ? 10 : 4, .16);
      panel('lioz', 0, 8.32, 3.5, .22, .264);
      pediment(g, edge, 0, 8.53, 3.48, .92, 'lioz', .02);
      panel('lioz', 0, 9.41, .12, .96, .24);
      panel('lioz', 0, 9.99, .65, .12, .25);
    }
    if (!portal) sash(wall, 0, 7.12, 1.46, 2.81, tier, fine, 'lioz');
    if (tier < 2) {
      panel('lioz', 0, 10.54, width, .39, .24);
      panel('lioz', 0, 12.86, width, .44, .23);
      if (!portal) panel('lioz', -width/2+.24, .26, .44, 12.51, .17);
      if (fine) bays(width, 5, u => panel('dark', u, 11.41, .32, .91, .04));
    }
    return true;
  });
  const n = [48,32,20][tier];
  turned(g, 'lioz', 0, 13.6, 0, [[0,15.28],[.29,15.49],[.7,15.49],[.7,15.25]], n);
  turned(g, 'tile', 0, 14.3, 0, [[0,15.25],[1.33,14.61],[3.57,12.88],
    [5.66,10.15],[7.35,6.96],[8.7,3.35],[8.7,3]], n);
  drum(g, 0, 0, 3.35, 8, 23, 27.1, 'granite', tier);
  turned(g, 'tile', 0, 27.1, 0, [[0,3],[0,3.44],[1.36,2.67],[2.55,.47],[2.55,0]], n/2);
  cross(g, 'lioz', 0, heightM, 0, 1.5);
  for (const [i,ring] of wings.entries()) {
    const long = i === 2;
    foundedStorey(g, { rings:[ring] }, 'granite', -1.5, 10.1, wall => {
      if (wall.width < 3.4) return false;
      bays(wall.width, Math.ceil(wall.width / 4.87), u => {
        sash(wall, u, 5.24, 1.25, 2.27, tier, fine, 'lioz');
        if (tier < 2) wall.panel('dark', u, 1.16, 1.05, 1.43, .05);
      });
      return true;
    }, 'tile');
    if (!long) continue;
    // Keep the circular gallery inside the mapped convent strip, clear
    // of the church. The roof annulus rests on both rows of supports.
    const x = -33.5, z = -14.5;
    for (let j = 0; j < 24; j++) {
      const a = j * Math.PI / 12;
      for (const r of [4.25,6.55]) {
        turned(g, 'lioz', x + r*Math.cos(a), 10.1, z + r*Math.sin(a),
          fine ? [[0,.23],[.3,.23],[.38,.14],[2.18,.14],[2.29,.24],[2.4,.24]] :
            [[0,.18],[2.4,.18]], fine ? 8 : 5);
      }
    }
    turned(g, 'tile', x, 12.5, z, [[0,6.93],[.91,5.53],[0,3.91],[0,6.93]], 24);
  }
}

export function sameiro(g, { parts:[part] }, { heightM }, tier = 0) {
  const fine = !tier && g.detail > 0;
  const base = 15.2;
  // The collinear frontage spans three survey segments between the two returns.
  const start = part.rings[0][21], end = part.rings[0][24];
  const yaw = -Math.atan2(end[1]-start[1],end[0]-start[0]);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const front = {
    at(u,v) { return [start[0] + c*u + s*v, start[1] - s*u + c*v]; },
  };
  storey(g, part, 'lioz', -.5, base, wall => {
    const {edge, panel, width} = wall;
    if (width < 2.3) return false;
    const entry = edge.dz > .79 && edge.dx > .56 && edge.z > 10;
    if (entry) {
      const sign = edge.z < 16 ? 1 : -1;
      const u = sign * 1.58;
      archedBay(g, wall, 'granite', 'dark', u, .14, 2.83, 4.01, 1.39, fine ? 12 : 5, .23);
      sash(wall, u, 7.25, 2.45, 3.59, tier, fine);
      for (const offset of [-.42, 3.64]) {
        panel('granite', sign*offset, .16, .6, 12.78, .19);
        if (tier < 2) for (const y of [.22,5.82,12.38]) panel('granite', sign*offset, y, .98, .49, .24);
      }
      panel('granite', 0, 12.94, width, .51, .26);
      // Ember r7: granite threshold at the entry arch and dentils
      // under its cornice band.
      if (tier < 2) panel('granite', u, -.18, 3.6, .34, .27);
      if (!tier) bays(width, Math.max(3, Math.round(width / 1.7)), x => panel('granite', x, 12.52, .3, .3, .23));
    } else bays(width, Math.ceil(width/5.6), (u,pitch) => {
      const span = Math.min(pitch*.6,2.18);
      archedBay(g, wall, 'granite', 'dark', u, 5.42, span, 4.14, 1.03, fine ? 9 : 4, .16);
      if (fine) panel('granite', u, 5.43, .115, 5.1, .14);
      // Ember r7: sill and lintel for each side arch.
      if (tier < 2) {
        panel('granite', u, 5.16, span + .5, .26, .26);
        panel('granite', u, 10.62, span + .5, .22, .24);
      }
      // Ember s0 r59: granite pilaster strips on the side bay
      // divisions (near tier).
      if (!tier) panel('granite', u - pitch / 2 + .24, .3, .46, 12.6, .2);
    });
    // Ember r7: granite plinth course around the podium walls.
    panel('granite', 0, -.28, width, .55, .26);
    if (tier < 2) panel('granite', 0, 14.16, width, .48, .25);
    return true;
  }, 'tile');
  pediment(g, front, 9.88, base, 9.37, 4.62, 'lioz');
  // The actual portico is oblique to both the survey and bounding box.
  for (const u of [2.83,16.91]) {
    const square = [[-2.44,-2.44],[-2.44,2.44],[2.44,2.44],[2.44,-2.44]];
    const ring = square.map(([x,z]) => front.at(u+x,z-2.94));
    storey(g, {rings:[ring]}, 'lioz', base, 27.4, wall => {
      archedBay(g, wall, 'granite', 'dark', 0, 21.1, 2.28, 3.4, 1.18, fine ? 10 : 5, .22);
      // Ember r7: sill under the belfry arch and corner quoins on
      // the tower shafts.
      if (tier < 2) {
        wall.panel('granite', 0, 20.84, 2.9, .26, .26);
        for (const s of [-1, 1]) wall.panel('granite', s * (wall.width / 2 - .26), 15.45, .52, 11.7, .24);
      }
      if (tier < 2) {
        for (const y of [16.4,20.56,26.65]) wall.panel('granite', 0, y, wall.width, .38, .25);
        if (fine) for (let i = 1; i < 7; i++) wall.panel('granite', 0, 21.1+i*.5, 2.28, .09, .13);
      }
      // Ember s0 r59: granite dentil row under the top tower
      // band (near tier).
      if (!tier) bays(wall.width - 1, 5, u => wall.panel('granite', u, 26.2, .34, .36, .23));
      return true;
    });
    const [x,z] = front.at(u,-2.94);
    turned(g, 'granite', x, 27.4, z, [[0,2.35],[.5,2.35],[1.44,1.92],[2.5,.65],[2.86,0]], tier ? 12 : 20);
    cross(g, 'lioz', x, 31.2, z, 1.19);
  }
  drum(g, 0, -3, 10.1, 12, base, 22.5, 'lioz', tier);
  const n = [48,32,20][tier];
  turned(g, 'granite', 0, 22.5, -3, [[0,9.54],[0,10.34],[.49,10.41],[2.8,10],[6,8.6],
    [9.2,5.8],[11.9,2.6],[12.35,1.85]], n);
  turned(g, 'lioz', 0, 34.85, -3, [[0,1.85],[.31,1.93],[.47,1.62],[2.83,1.62],[3.19,1.8],[3.19,0]], n/2);
  cross(g, 'granite', 0, heightM, -3, 2.1);
}
