import { frontOf, clippedRoof } from './wave4-architecture.js';
import { archedBay, bays, block, light, foundedStorey, storey } from './w343-recesses.js';
import { balcony, crown, finial, sash } from './w343-orders.js';

// Original block lettering on the sign tower. Horizontal runs share one
// box and remain recessed relative to the edges of the sign casing.
const letters = ['74447','75557','44447','72227','74717','74647','55557'];
function lettering(panel, scale) {
  for (const [j, letter] of letters.entries()) {
    for (let row = 0; row < 5; row++) {
      const bits = Number(letter[row]);
      const y = 28.97 - scale * (j * 6 + row);
      if (bits === 7) panel('white', 0, y, scale * 3.32, scale * .8, .26);
      else for (let i = 0; i < 3; i++) {
        if (bits & (4 >> i)) panel('white', (i - 1) * scale * 1.26, y, scale * .8, scale, .26);
      }
    }
  }
}

export function coliseu(g, { parts:[part] }, { heightM }, tier = 0) {
  const fine = !tier && g.detail > 0;
  const roof = heightM * .71;
  foundedStorey(g, part, 'white', -.3, roof, wall => {
    const {edge, width, panel} = wall;
    const street = edge.z > 42 && width > 10;
    if (width < 3.7) return false;
    if (street) {
      bays(width, 5, (u,pitch) => {
        light(panel, 'white', u, .15, pitch * .92, 3.77, tier === 2 ? 0 : 2);
        if (fine) for (const side of [-1,1]) panel('red', u + side*.16, 1.11, .069, .81, .21);
      });
      for (const y of [4.1,4.7,5.3]) panel('red', 0, y, width, .2, .27);
      for (const y of [6.8,10.9,15]) {
        light(panel, 'white', 0, y, width - .42, 2.92, tier === 2 ? 0 : fine ? 9 : 5);
        if (tier < 2) panel('white', 0, y - .42, width, .39, .24);
      }
      // Continue the sign base through the parapet into the tower.
      if (edge.x < -18) {
        const u = width * .31;
        panel('white', u, 5.59, 3.61, roof - 5.82, .245);
        panel('red', u, 6.26, 1.45, roof - 6.5, .27);
      }
    } else {
      bays(width, Math.ceil(width / 4.3), (u,pitch) => {
        for (const y of [7.1,11.46]) light(panel, 'white', u, y, pitch*.61, 2.65, fine ? 2 : 0);
        if (tier < 2) panel('white', u, 10.36, pitch, .31, .21);
      });
    }
    if (tier < 2) panel('white', 0, 19.7, width, .43, .23);
    return true;
  });
  const f = frontOf(part);
  const [x,z] = f.at((f.w - .88) * .31, -2.72);
  storey(g, block(x,z,3.6,5.3), 'white', roof, heightM, ({edge,panel}) => {
    if (edge.dx < -.9) return false;
    panel('red', 0, 21.58, 1.52, 7.98, .13);
    if (tier < 2) lettering(panel, .178);
    if (fine) for (const sign of [-1,1]) panel('white', sign*.87, 21.59, .12, 8, .22);
    return true;
  });
}

export function raio(g, { parts:[part] }, { heightM }, tier = 0) {
  const fine = !tier && g.detail > 0, eaves = heightM * .83;
  const front = frontOf(part);
  foundedStorey(g, part, 'azulejo', -.3, eaves, wall => {
    const {edge, panel, width} = wall;
    const street = edge.z === front.z && edge.x === front.x;
    const count = street ? 7 : Math.max(1,Math.round(width / 4.67));
    bays(width, count, (u,pitch,i) => {
      const portal = street && i === 3;
      const span = portal ? 2.29 : Math.min(1.48,pitch*.55);
      if (portal) archedBay(g, wall, 'granite', 'dark', 0, .13, 2.41, 3.13, .96, fine ? 14 : 6, .29);
      else sash(wall, u, 1.17, span, 2.38, tier, fine);
      sash(wall, u, 5.35, span, portal ? 3.35 : 2.82, tier, fine);
      if (!street || tier === 2) return;
      crown(g, wall, u, portal ? 8.96 : 8.46, span + .97, portal ? 1.22 : i%2 ? .54 : .97, fine);
      balcony(wall, u, 5.35, span + (portal ? .74 : .49), fine);
      if (fine) {
        for (const sign of [-1,1]) {
          panel('granite', u + sign*(span/2+.24), 4.48, .24, .52, .22);
          panel('granite', u + sign*(span/2+.19), 7.98, .34, .33, .24);
        }
        if (!portal) crown(g, wall, u, 3.81, span+.64, .41, true);
      }
    });
    panel('granite', 0, .09, width, .52, .2);
    panel('granite', 0, eaves-.56, width, .31, .23);
    if (tier < 2) {
      for (const sign of [-1,1]) panel('granite', sign*(width/2-.23), .22, .45, eaves-.5, .21);
    }
    return true;
  }, null);
  // Only the cap of the existing clipped roof is needed above the new walls.
  clippedRoof(g, part, 'granite', eaves, 'tile', heightM);
  for (const sign of [-1,1]) {
    const [x,z] = front.at(sign*(front.w/2-1), -.68);
    finial(g, x, eaves, z, 2.07, fine);
  }
}
