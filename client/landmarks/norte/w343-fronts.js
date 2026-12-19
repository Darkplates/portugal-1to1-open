import { cross } from './geometry.js';
import { archedBay, bays, block, foundedStorey, storey } from './w343-recesses.js';
import { balcony, crown, finial, hip, sash, turned } from './w343-orders.js';
import { pediment } from './w343-sanctuaries.js';

const sides = tier => [12, 6, 4][tier];

// A masonry stage on a solid area of the church deck. All four faces
// carry reveals, including the sides seen on the approach up the hill.
export function bellStage(g, x, z, width, base, top, tier, paired = false, trim = 'lioz') {
  const fine = !tier && g.detail > 0;
  storey(g, block(x,z,width,width), 'granite', base, top, wall => {
    const { panel } = wall;
    const h = Math.min(5.2, top-base-2);
    bays(wall.width, paired ? 2 : 1, (u,pitch) => {
      const w = Math.min(2.48,pitch*.61);
      archedBay(g, wall, trim, 'dark', u, top-h-1, w, h-w/2, w/2, sides(tier), .19);
      if (fine) for (let i=1;i<=5;i++) panel('granite', u, top-h-1+i*.52, w, .115, .15);
    });
    panel(trim, 0, top-.78, wall.width, .46, .26);
    if (tier < 2) {
      panel(trim, 0, top-h-1.42, wall.width, .36, .24);
      for (const sign of [-1,1]) panel(trim, sign*(wall.width/2-.2), base+.25, .38, top-base-1.12, .17);
      if (top-base > 10) sash(wall, 0, base+1.02, 1.24, 2.34, tier, fine, trim);
    }
    return true;
  });
}

export function nave(g, part, stone, eaves, tier, entrance, margin) {
  const fine = !tier && g.detail > 0;
  foundedStorey(g, part, stone, -.55, eaves, wall => {
    const { width, panel } = wall;
    if (width < 2.1) return false;
    const trim = stone === 'granite' ? 'lioz' : 'granite';
    if (!entrance(wall)) {
      bays(width, Math.ceil(width/6.4), (u,pitch) => {
        const w = Math.min(1.7,pitch*.53);
        sash(wall, u, eaves-6.2, w, 3.64, tier, fine, trim);
        if (tier < 2 && pitch > 3.3) {
          panel(trim, u-pitch/2+.24, .38, .48, eaves-1.68, .18);
          if (fine) panel(trim, u-pitch/2+.33, 1, .66, .39, .24);
        }
      });
    }
    if (tier < 2) {
      panel(trim, 0, eaves-1.19, width, .44, .26);
      panel(trim, 0, .08, width, .55, .14);
      if (fine) panel(trim, 0, eaves-.69, width, .2, .23);
    }
    return true;
  }, 'tile', margin);
}

// Column bays stacked like a retable. Each shaft penetrates its own
// backing and terminates in an abacus below a continuous entablature.
export function order(g, wall, u, y, width, h, count, tier) {
  const { panel, edge } = wall;
  for (let i=0;i<=count;i++) {
    const a = u + width*(i/count-.5);
    const [x,z] = edge.at(a,-.225);
    if (tier === 2) panel('lioz', a, y, .34, h, .2);
    else {
      turned(g, 'lioz', x, y, z, [[0,.21],[.23,.21],[.32,.161],[h-.53,.14],[h-.39,.21]], tier ? 6 : 10);
      panel('lioz', a, y+h-.41, .47, .2, .26);
    }
  }
  panel('lioz', u, y+h-.24, width+.56, .26, .27);
}

export function moncorvo(g, {parts:[part]}, {heightM}, tier=0) {
  const fine = !tier && g.detail > 0;
  nave(g, part, 'granite', 17.8, tier, wall => {
    if (wall.edge.z < 31) return false;
    archedBay(g, wall, 'lioz', 'dark', 0, .14, 3.34, 3.94, 1.67, sides(tier), .34);
    order(g, wall, 0, .29, 7.6, 6.08, 1, tier);
    order(g, wall, 0, .29, 4.65, 5.84, 1, tier);
    for (const [y,w,n] of [[6.4,7.6,3],[10.78,5,2]]) {
      order(g, wall, 0, y, w, 4.36, n, tier);
      bays(w, n, u => archedBay(g, wall, 'lioz', 'dark', u, y+.41, 1.25, 2.44, .67, sides(tier), .14));
    }
    if (fine) crown(g, wall, 0, 15.18, 5.2, .99, fine);
    return true;
  });
  hip(g, 0,-2.32,21.78,43.3,17.8,4.52);
  bellStage(g, 0,25.85,9.96,17.8,27.8,tier,true);
  for (const x of [-4.39,4.39]) for (const z of [21.46,30.24]) finial(g,x,27.8,z,heightM-27.8,fine);
}

export function clara(g, {parts:[part]}, {heightM}, tier=0) {
  // The convent entrance opens off the long side, towards the court.
  nave(g, part, 'granite', 12.2, tier, wall => {
    if (wall.edge.x > -7 || wall.width < 12) return false;
    archedBay(g, wall, 'lioz', 'dark', 0, .12, 2.78, 3, 1.39, sides(tier), .29);
    order(g, wall, 0, .15, 4.68, 4.99, 1, tier);
    order(g, wall, 0, 5.16, 5.4, 3.34, 3, tier);
    // The retable has three deep niches, with pale carved figures
    // standing against the dark intrados and a stepped parapet above.
    bays(5.4,3,u=>{
      archedBay(g,wall,'lioz','dark',u,5.52,.94,1.78,.48,sides(tier),.11);
      wall.panel('lioz',u,5.56,.84,.29,.26);
      wall.panel('lioz',u,5.85,.56,1.01,.22);
      wall.panel('lioz',u,6.86,.36,.41,.19);
      if (tier<2) wall.panel('lioz',u,6.48,.76,.27,.24);
    });
    for (const [y,w,h] of [[4.83,5.72,.23],[8.14,6.31,.36],[9.46,5.37,.19]]) {
      wall.panel('lioz',0,y,w,h,.25);
    }
    if (tier<2) for (const sign of [-1,1]) {
      wall.panel('lioz',sign*3.13,.37,.45,8.29,.21);
      wall.panel('lioz',sign*3.13,8.66,.69,.41,.25);
    }
    for (let i=-3;i<=3;i++) wall.panel('lioz', i*.82, 8.5, .47, .73, .22);
    for (const u of [-4.68,4.68]) archedBay(g, wall, 'lioz', 'dark', u, 5.32, 1.37, 3.06, 1.21, sides(tier), .16, true);
    return true;
  });
  hip(g, .2,8.96,13.68,29.3,12.2,heightM-12.2,.83);
  hip(g, 2.25,-11.65,14,11.44,12.2,2.52);
  hip(g,-10.26,18.3,6.6,10.15,12.2,1.98);
  // Close the stepped end of the long nave.
  const end=block(.21,23.01,13.43,1.11);
  storey(g,end,'granite',12.2,13.54,wall=>{
    if (wall.edge.z<23) return false;
    wall.panel('lioz',0,12.79,wall.width,.37,.22);
    return true;
  });
  hip(g,.21,23.01,13.43,1.11,13.54,.48,.86);
}

export function goncalo(g, {parts:[part]}, {heightM}, tier=0) {
  const fine = !tier && g.detail > 0;
  nave(g, part, 'granite', 15.9, tier, wall => {
    if (wall.edge.z < 22 || wall.width < 30) return false;
    const u = 6.12;
    archedBay(g, wall, 'lioz', 'dark', u, .21, 3.47, 3.88, 1.74, sides(tier), .32);
    order(g, wall, u, .19, 5.26, 6.14, 1, tier);
    for (const [y,w] of [[6.36,8.52],[10.23,6.53]]) {
      order(g, wall, u, y, w, 3.86, 3, tier);
      bays(w, 3, a => archedBay(g, wall, 'lioz', 'dark', u+a, y+.26, 1.29, 2.24, .69, sides(tier), .13));
    }
    // Four kings in the arcade overlooking the square.
    order(g, wall, -7.3, 7.72, 15, 5.62, 4, tier);
    bays(15, 4, a => {
      const centre = a-7.3, [x,z] = wall.edge.at(centre,-.24);
      sash(wall, centre, 2, 1.51, 2.7, tier, fine, 'lioz');
      archedBay(g, wall, 'lioz', 'dark', centre, 7.85, 2.87, 3.56, 1.42, sides(tier), .16);
      turned(g, 'lioz', x, 8.19, z, [[0,.22],[.42,.22],[.48,.19],[2.46,.21],
        [2.67,.11],[2.86,.19],[3.17,.145],[3.32,0]], tier ? 6 : 12);
    });
    if (tier < 2) balcony(wall, -7.3, 7.79, 15.4, fine);
    return true;
  });
  // Four pitched ranges leave the full cloister aperture unobstructed.
  hip(g, -3,-20.14,29.3,8.27,15.9,2.4);
  hip(g, -14.88,-9.41,5.67,13.43,15.9,1.98);
  hip(g, -1.65,9.82,32.43,24.94,15.9,4.36);
  hip(g, 13.17,-10.9,14.53,26.76,15.9,3.55);
  const x = 7.4, z = 5;
  turned(g, 'granite', x, 15.9, z, [[0,5.52],[6.96,5.52],[7.33,5.81],[7.64,5.81]], 12);
  turned(g, 'tile', x, 23.54, z, [[0,5.81],[1.84,5.1],[3.61,3.49],[4.56,1.22],[4.56,0]], tier ? 12 : 24);
  finial(g,x,28.1,z,2.31,fine);
  bellStage(g, 17.52,14.7,6.92,15.9,30.4,tier);
  turned(g, 'granite', 17.52,30.4,14.7, [[0,3.41],[2.24,2.88],[3.84,.64],[4.14,0]], tier ? 10 : 24);
  cross(g,'lioz',17.52,heightM,14.7,1.67);
}

export function lapa(g, {parts:[part]}, {heightM}, tier=0) {
  const fine = !tier && g.detail > 0;
  nave(g, part, 'granite', 20.4, tier, wall => {
    if (wall.edge.z < 28 || wall.width < 13) return false;
    archedBay(g, wall, 'lioz', 'dark', 0, .33, 3.85, 4.97, 1.94, sides(tier), .33);
    order(g, wall, 0, .22, 6.42, 7.88, 1, tier);
    for (const u of [-4.7,0,4.7]) {
      const middle = !u;
      sash(wall, u, 10.02, middle ? 2.65 : 1.76, middle ? 5.6 : 4.49, tier, fine, 'lioz');
      if (!tier) {
        balcony(wall, u, 10, middle ? 3.37 : 2.38, fine);
        crown(g, wall, u, middle ? 16 : 14.92, middle ? 3.64 : 2.82, 1.29, fine);
      }
    }
    for (const u of [-6.65,-2.62,2.62,6.65]) wall.panel('lioz', u, .42, .61, 18.65, .19);
    wall.panel('lioz', 0, 8.82, wall.width, .54, .26);
    pediment(g, wall.edge, 0, 20.4, 15.05, 4.22, 'lioz');
    const [x,z] = wall.edge.at(0,-.8);
    cross(g,'granite',x,26.25,z,1.85);
    return true;
  });
  hip(g,-6.23,-1.7,22.72,59.02,20.4,4);
  hip(g,15.38,3,18.42,27.71,20.4,3);
  for (const [x,z] of [[-20.4,26.09],[3.88,25.39]]) {
    bellStage(g,x,z,8.34,20.4,31.28,tier);
    turned(g,'granite',x,31.28,z,[[0,4.12],[.5,4.12],[1.5,3.12],[3.26,1.7],[4.1,.64],[4.1,0]],tier ? 12 : 24);
    for (const a of [-3.61,3.61]) for (const b of [-3.61,3.61]) finial(g,x+a,31.28,z+b,2.4,fine);
    cross(g,'lioz',x,heightM,z,1.79);
  }
}

export function remedios(g, {parts:[part]}, {heightM}, tier=0) {
  const fine = !tier && g.detail > 0;
  // Retain the intermediate survey vertex in both caps. Each half of
  // the stepped front carries the return of the central door surround.
  nave(g, part, 'white', 15.6, tier, wall => {
    if (wall.edge.z < 21.7) return false;
    const sign = Math.sign(wall.edge.x);
    const u = -sign*1.95;
    wall.panel('dark', u, .3, 1.55, 4.65, .05);
    wall.panel('granite', -sign*1.1, .3, .34, 4.81, .21);
    wall.panel('granite', -sign*1.49, 5, 2.45, .45, .26);
    for (const a of [.04,1.56]) {
      wall.panel('granite', sign*a, .33, .45, 13.99, .18);
      if (tier < 2) for (const y of [.6,5.62,13.8]) wall.panel('granite', sign*a, y, .72, .43, .23);
    }
    archedBay(g, wall, 'granite', 'dark', -sign*1.23, 7.18, 1.78, 3.94, .94, sides(tier), .21);
    if (tier < 2) {
      crown(g, wall, -sign*1.23, 12.51, 2.64, .79, fine);
      balcony(wall, -sign*1.23, 7.18, 2.23, fine);
    }
    return true;
  }, edge => edge.z > 21.7 && edge.w > 5 ? .012 : .44);
  hip(g,0,-5.8,10.66,39.46,15.6,3.8);
  storey(g,block(0,20.36,9.81,2.38),'white',15.6,19.44,wall => {
    if (wall.edge.z < 21) return false;
    archedBay(g,wall,'granite','dark',0,15.89,1.45,1.47,.72,sides(tier),.18);
    crown(g,wall,0,16.17,8.48,2.76,fine);
    return true;
  });
  cross(g,'granite',0,21.39,20.48,2.12);
  for (const x of [-8.71,8.71]) {
    bellStage(g,x,17.85,6.12,15.6,25.13,tier,false,'white');
    turned(g,'granite',x,25.13,17.85,[[0,3.02],[.46,3.02],[1.68,2.04],[2.43,1.44],
      [3.21,1.87],[4.32,1.29],[6.71,.42],[7.17,0]],tier ? 8 : 20);
    for (const a of [-2.58,2.58]) for (const b of [-2.58,2.58]) finial(g,x+a,25.13,17.85+b,3.36,fine);
    cross(g,'granite',x,heightM,17.85,1.86);
  }
}

export function casino(g, {parts:[part]}, {heightM}, tier=0) {
  const fine = !tier && g.detail > 0;
  foundedStorey(g,part,'white',-.42,13.72,wall => {
    const {edge,width,panel} = wall;
    if (width < 2.32) return false;
    const plaza = edge.z > 23;
    bays(width,plaza ? 17 : Math.ceil(width/5.38),(u,pitch,i) => {
      const door = plaza && Math.abs(i-8) <= 2;
      const w = Math.min(3.12,pitch*.68);
      sash(wall,u,door ? .22 : 1.09,w,door ? 4.1 : 3.23,tier,fine);
      archedBay(g,wall,'granite','dark',u,6.19,w,3.65,w/2,sides(tier),.19);
      if (tier < 2) {
        panel('granite',u,5.94,w+.41,.26,.25);
        if (fine) {
          for (const sign of [-1,1]) panel('white',u+sign*w*.18,6.19,.084,3.65,.14);
          panel('white',u,9.74,w,.12,.17);
        }
      }
      if (plaza) {
        for (const sign of [-1,1]) {
          const x = u+sign*(pitch/2-.26);
          panel('granite',x,.13,.43,11.98,.2);
          if (!tier) for (const y of [.48,4.52,11.72]) panel('white',x,y,.51,.34,.26);
        }
      }
    });
    for (const y of [5.06,12.31]) panel('granite',0,y,width,.48,.27);
    if (plaza && tier < 2) {
      balcony(wall,0,5.87,22.64,fine);
      panel('granite',0,4.47,23.32,.42,.252);
    }
    return true;
  },'tile');
  hip(g,1,7.89,77,29.52,13.72,2.27);
  hip(g,8,-11.65,61,9.21,13.72,2.21);
  hip(g,12,-23.1,30,13.48,13.72,2.25);
  for (const x of [-29.2,27.8]) {
    storey(g,block(x,14,10.9,17.26),'white',13.72,16.36,wall => {
      if (tier === 2) return false;
      bays(wall.width,Math.ceil(wall.width/2.63),u=>wall.panel('dark',u,14.36,1.27,1.19,.06));
      wall.panel('granite',0,15.8,wall.width,.28,.21);
      return true;
    });
    hip(g,x,14,10.9,17.26,16.36,heightM-16.36);
  }
}
