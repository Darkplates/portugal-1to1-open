import { april25Approaches } from './april25-approaches.js';
import { series } from './geometry.js';
import { BRIDGE_PLACEMENTS } from './bridge-decks.js';
import { patchLandmarkFloodlight } from './materials.js';

export const APRIL25_TOWER_STATION = 1012.9 / 2;
export const APRIL25_CABLE_END = 982;
export const APRIL25_TOWER_TOP = 190.47;
export const APRIL25_PALETTE = ['red', 'concrete', 'cable', 'iron'];
export const VASCO_PYLON_STATION = 210;
export const VASCO_PYLON_TOP = 150;

export function april25CableHeight(station) {
  const distance = Math.abs(station), tower = APRIL25_TOWER_STATION;
  if (distance <= tower) return 90.4 + (185.8 - 90.4) * (distance / tower) ** 2;
  const t = (distance - tower) / (APRIL25_CABLE_END - tower);
  // The loaded side cable hangs below the saddle-to-anchorage chord.
  return 185.8 + (84 - 185.8) * (1.42 * t - .42 * t ** 2);
}

// A bridge root shares its palette across lazy levels. Reinstalling the
// flood hook after staging would discard the sky and cascade wrappers
// while leaving their program key and the first level's datum in place.
const configuredFloodlights = new WeakSet();
function flood(material, ctx, reach, intensity) {
  if (configuredFloodlights.has(material)) return;
  material.emissiveIntensity = intensity;
  patchLandmarkFloodlight(material, ctx?.uniforms?.uNight ?? { value: 0 }, { reach });
  configuredFloodlights.add(material);
}

export function april25(g, detail = 0, ctx, distant = false) {
  const towers = APRIL25_TOWER_STATION;
  // Set end nodes inside the deck ends to allow for the gusset half-width.
  const halfLength = 2277 / 2 - .8;
  const cableEnd = APRIL25_CABLE_END;
  const deck = 82, rail = 73;
  flood(g.materials.red, ctx, APRIL25_TOWER_TOP, 1.65);
  // The distant lattice uses a separate red material.
  if (distant) flood(g.materials.web, ctx, APRIL25_TOWER_TOP, 1.65);
  g.box('concrete', 0, deck - 0.65, 0, 2277, 0.65, 29.2);
  g.box('red', 0, rail - 0.7, 0, 2277, 0.7, 10.4);
  april25Approaches(g, cableEnd, distant ? 2 : detail);
  for (const s of [-1, 1]) {
    // At Alcantara the steel receiver rises through the edge of the truss.
    g.box('red', -cableEnd, 69.9, s * 13.53, 12, 13.4, 2.52);
    g.box('iron', -cableEnd, 83.26, s * 14.15, 10.65, 1.56, 1.96);
    // The saddle shoes seat the cable ends. Both carriageways remain open.
    for (const bank of [-1, 1]) {
      const x = bank * cableEnd;
      g.beam('red', [x - bank * 9, 70.8, s * 13.55], [x, 83.9, s * 14.53], 1.61, 1.52);
      if (!distant && detail < 2) for (const dx of [-3.61, 0, 3.61])
        g.box('red', x + dx, 82.48, s * 14.56, .54, 2.49, 1.37);
    }
    if (!distant && detail === 0) for (const dx of [-4.3, -2.16, 0, 2.16, 4.3])
      g.box('red', -cableEnd + dx, 71.4, s * 14.8, .33, 11.86, .42);
    // The Almada receiver straddles the decks on two braced legs.
    g.box('red', cableEnd, 70.54, s * 13.47, 19.65, .86, 1.81);
    g.box('iron', cableEnd, 83.4, s * 14.1, 12, 1.56, 2.68);
    for (const dx of [-4.3, 4.3]) {
      g.beam('red', [cableEnd + dx, 71.32, s * 11.25],
        [cableEnd + dx, 83.72, s * 13.53], 1.07, 1.12);
      g.box('red', cableEnd + dx, 71.32, s * 11.25, 2.16, .64, 2.31);
    }
  }
  for (const s of [-1,1]) {
    g.box('red',0,71.49,s*4.86,2277,.98,.61);
    for (const x of [-cableEnd,cableEnd]) {
      g.box('red',x,81.62,s*14.6,6.32,3.04,.78);
    }
  }

  for (const x of [-towers, towers]) {
    for (const z of [-14.6, 14.6]) {
      g.box('concrete', x, 0, z, 27, 8, 24);
      g.box('red', x, 7, z, 10.1, 180.5, 6.4);
      g.box('red', x, 186.7, z, 11.6, 3.77, 7.5);
    }
    for (const y of [26, 62, 105, 147, 176]) g.box('red', x, y, 0, 7.4, 6.5, 30);
    // Keep the portal open through both traffic envelopes. The old 66–104
    // diagonal pair ran across the carriageways at the tower stations.
    for (const [low, high] of [[12, 27], [31, 63], [90, 106], [110, 148], [152, 177]]) {
      g.beam('red', [x, low, -14.6], [x, high, 14.6], 2.85, 4.7);
      g.beam('red', [x, low, 14.6], [x, high, -14.6], 2.85, 4.7);
      g.box('red',x,(low+high)/2-1.96,0,6.1,3.92,4.6);
    }
    for (const y of [26,62,105,147,176]) {
      for (const edge of [y,y+5.88]) g.box('red',x,edge,0,8.35,.62,30.4);
    }
  }

  for (const z of [-14.6, 14.6]) {
    if (distant) {
      // Keep both saddles and the low point exact.
      const xs = [...series(6, -cableEnd, (cableEnd - towers) / 6),
        ...series(25, -towers, towers / 12), ...series(6, towers + (cableEnd - towers) / 6, (cableEnd - towers) / 6)];
      g.chain('cable', xs.map(x => [x, april25CableHeight(x), z]), .96);
      for (const x of series(57, -960, 1920 / 56)) {
        g.beam('hanger', [x, deck, z], [x, april25CableHeight(x), z], .43);
      }
      g.box('red', 0, deck - 1, z, 2277, 1, 0.72);
      g.box('red', 0, deck - 10.6, z, 2277, 1, 0.82);
      // An open Warren web keeps daylight between the running levels.
      for (let i=0;i<144;i++) {
        const step=2*halfLength/144, x=-halfLength+i*step;
        g.beam('web',[x,i%2?81.45:71.94,z],[x+step,i%2?71.94:81.45,z],1.12,.84);
      }
      continue;
    }
    // Side spans follow the cable into the two anchor blocks.
    const cableXs = [...series(29, -cableEnd, (cableEnd - towers) / 29),
      ...series(65, -towers, 2 * towers / 64), ...series(29, towers + (cableEnd - towers) / 29, (cableEnd - towers) / 29)];
    const diameter = [.74,.76,.8][detail];
    g.chain('cable', cableXs.map(x => [x, april25CableHeight(x), z]), diameter, diameter, true);
    const hangerWidth = [.23,.25,.27][detail];
    for (const x of series(113, -960, 1920 / 112)) {
      g.beam('cable', [x, deck - 0.3, z], [x, april25CableHeight(x), z], hangerWidth, hangerWidth, true);
    }
    const panels = series(145, -halfLength, 2 * halfLength / 144);
    for (const [i, x] of panels.entries()) {
      if (i === panels.length - 1) break;
      g.beam('red', [x, deck - 10.1, z], [panels[i + 1], deck - 0.22, z], .78, .76);
      g.beam('red', [x, deck - 0.22, z], [panels[i + 1], deck - 10.1, z], .64, .69);
      g.beam('red', [x, deck - 10.1, z], [x, deck - 0.22, z], .74);
      if (detail<2) g.box('red',x,71.25,z,1.59,1.67,1.02);
    }
    g.box('red', 0, deck - .98, z, 2277, .98, .72);
    g.box('red', 0, deck - 10.6, z, 2277, 1.06, .82);
  }
  // Triangulate the lower lateral frame from the track stringers to
  // the outer chords. Even at mid distance the rail deck has real depth.
  const bays=distant?36:detail===2?72:144;
  for (let i=0;i<bays;i++) {
    const a=2275*(i/bays-.5), b=2275*((i+1)/bays-.5);
    g.box('red',a,70.93,0,.83,1.22,29.52);
    for (const s of [-1,1])
      g.beam('red',[a,71.51,s*(i%2?14.55:4.86)],[b,71.51,s*(i%2?4.86:14.55)],.56);
  }
}

export function vascoBridge(g, detail = 0, ctx, distant = false) {
  if (!distant) g.weathering={concrete:.19};
  const deck = 50;
  const length = BRIDGE_PLACEMENTS['ponte-vasco-da-gama'][3];
  flood(g.materials.concrete, ctx, VASCO_PYLON_TOP, 0.78);
  g.box('concrete', 0, deck - 0.6, 0, length, 0.6, 30.6);
  for (const x of [-VASCO_PYLON_STATION, VASCO_PYLON_STATION]) {
    for (const side of [-1, 1]) {
      g.box('concrete', x, 0, side * 13.2, 26, 6.5, 14);
      g.beam('concrete', [x, 5, side * 16.9], [x, 57, side * 16.9], 7.3, 6.0);
      g.beam('concrete', [x, 55, side * 16.9], [x, 136.5, side * 12.2], 7.1, 5.4);
      g.box('concrete', x, 134, side * 12.2, 6.8, 16, 5.4);
      for (const direction of [-1, 1]) {
        for (let i = 1; i <= 13; i += distant ? 2 : 1) {
          const y = 93 + 4.1 * i;
          const z = side * (y < 136.5 ? 12.2 + (136.5 - y) * 4.7 / 81.5 : 12.2);
          const diameter = distant ? .36 : [.26,.33,.365][detail];
          g.beam('cable', [x, y, z], [x + direction * i * 14.75, deck - .6, side * 15], diameter, diameter, !distant);
        }
      }
    }
    g.box('concrete', x, deck - 6, 0, 9.2, 4, 32);
    g.box('concrete', x, 130, 0, 7.0, 4.0, 25);
    for (const s of [-1,1]) {
      g.beam('concrete',[x,114,s*13.5],[x,131,s*2],2.65,2.4);
      g.box('concrete',x,147.2,s*12.2,7.17,2.26,5.9);
    }
  }
  for (const side of [-1, 1]) g.box('concrete', 0, deck - 2.1, side * 15.3, length, 2.1, 1.15);
  for (const x of [-413, 413]) {
    // A transverse head and a common footing, with daylight between stems.
    g.box('concrete',x,0,0,11.6,4.7,18);
    g.box('concrete',x,44,0,11.6,4,18);
    for(const s of [-1,1]) {
      g.box('concrete',x,4.7,s*6.4,8.4,39.3,5.2);
      g.beam('concrete',[x,36,s*6.4],[x,45.6,s*1.6],6.3,2.4);
      if(!detail) {
        g.box('concrete',x,4.7,s*6.4,9.3,1.35,5.9);
        g.box('concrete',x,43.72,s*6,10.15,.42,6.45);
      }
    }
  }
  if(distant) return;
  for(const s of [-1,1]) {
    // Stay sockets land on transverse ribs at the original 14.75 m pitch.
    g.box('concrete',0,46.56,s*12.01,length,.41,2.21);
    g.box('cable',0,48.33,s*15.89,length,.21,.08);
    g.box('concrete',0,49.57,s*15.93,length,.39,.19);
    for(const x of [-210,210]) {
      for(const sign of [-1,1]) for(let i=1;i<=13;i++) {
        const u=x+sign*i*14.75;
        if(detail===2) continue;
        g.beam('concrete',[u,46.88,s*12.01],[u,48.62,s*15.26],.7,.76);
        if(!detail) g.box('concrete',u,47.79,s*15.86,1.08,1.77,.44);
      }
      // Flared pile cap steps and parallel vertical arrises on the river legs.
      g.box('concrete',x,6.46,s*15.54,16.3,.85,9.18);
      for(const dx of [-3.02,3.02]) g.box('concrete',x+dx,7.3,s*19.86,.68,39.56,.54);
    }
  }
}

function bridgeArch(g, material, halfSpan, end, rise, sideZ, width, depth, count, centre = 0) {
  const yAt = x => end + rise * (1 - (x / halfSpan) ** 2);
  const points = series(count + 1, -halfSpan, 2 * halfSpan / count).map(x => [centre + x, yAt(x), sideZ]);
  g.chain(material, points, width, depth);
  return points;
}

export function domLuis(g, _detail, ctx, distant = false) {
  const upper = 62.5, lower = 10.5;
  const archCentre = 30.5;
  flood(g.materials.iron, ctx, 65, 1.25);
  if(!distant) {
    g.weathering={granite:.26,iron:.105};
    // The skewbacks and the upper chord share the same 52 panel points.
    // Fan the portal struts across the width, above the lower loading gauge.
    for(const s of [-1,1]){
      const x=archCentre+s*86;
      g.box('granite',x,8.29,0,9.78,.52,13.4);
      for(const z of [-4.4,4.4]) {
        g.box('iron',x,8.74,z,5.08,.56,2.41);
        g.box('iron',x,8.2,z,7.14,.6,3.06);
      }
    }
    for(let i=3;i<51;i+=3){
      const x=archCentre+86*(i/26-1);
      const y=5+49.6*(1-((x-archCentre)/86)**2);
      for(const s of [-1,1]){
        const z=s*4.4;
        g.beam('iron',[x,Math.max(53.3,y),z],[x,61.42,s*.8],.31,.45);
        if(_detail===2) continue;
        g.box('iron',x,y-.49,z,1.47,1.03,1.27);
        g.box('iron',x,58.64,z,1.09,.79,1.19);
        if(!_detail) {
          for(const d of [-1,1]){
            g.beam('iron',[x,56.9,z],[x+d*2.23,59.05,z],.24);
            g.box('iron',x+d*.49,y-.23,z*1.14,.16,.51,.18);
          }
        }
      }
      g.box('iron',x,61.01,0,.49,.5,9.95);
    }
    if(!_detail) for(let j=2;j<=50;j++){
      const x=archCentre+86*(j/26-1), f=1-((x-archCentre)/86)**2;
      if(5+45.7*f<=lower) continue;
      for(const z of [-4.4,4.4]){
        g.box('iron',x,4.58+45.7*f,z,.77,.84,1.12);
        g.box('iron',x,10.36,z,.54,.69,.65);
      }
    }
  }

  const decks = [[BRIDGE_PLACEMENTS['ponte-dom-luis-i'][3], upper, 1.8, 10.3], [178.8, lower, archCentre, 8.8]];
  for (const z of [-4.4, 4.4]) {
    if (distant) {
      const arch = bridgeArch(g, 'iron', 86, 5, 49.6, z, 1.36, 1, 20, archCentre);
      const inner = bridgeArch(g, 'iron', 86, 5, 45.7, z, 1.15, .95, 20, archCentre);
      for (let i=0;i<20;i++) {
        g.beam('iron',inner[i],arch[i+1],.58);
        if (inner[i][1]>lower) g.beam('iron',[inner[i][0],lower-.3,z],inner[i],.42);
      }
      for (let i = 0; i < arch.length; i += 2) {
        const [x, y] = arch[i];
        g.box('iron', x, y, z, 0.8, upper - y, 0.8);
      }
    } else {
      bridgeArch(g, 'iron', 86, 5.0, 49.6, z, 1.04, 0.88, 52, archCentre);
      const inside = bridgeArch(g, 'iron', 86, 5.0, 45.7, z, 0.91, 0.85, 52, archCentre);
      for (const [i, [x, y]] of inside.entries()) {
        if (i === inside.length - 1) break;
        const next = inside[i + 1][0];
        g.beam('iron', [x, y, z], [next, 5.0 + 49.6 * (1 - ((next - archCentre) / 86) ** 2), z], 0.28);
        if (i % 3 === 0) g.beam('iron', [x, y, z], [x, upper - 1.25, z], 0.38, 0.56);
        const rod = [.21,.24,.27][_detail ?? 0];
        if (y > lower) g.beam('iron', [x, lower - 0.28, z], [x, y, z], rod, rod, true);
      }
      for (const [span, deck, centre, width] of decks) {
        const edge = Math.sign(z) * (width / 2 - 0.1);
        g.box('iron', centre, deck - 1.05, edge, span, 0.9, 0.49);
        g.box('iron', centre, deck + 1.19, edge, span, 0.11, 0.13);
        for (const x of series(Math.ceil(span / 2.4) + 1, -span / 2, span / Math.ceil(span / 2.4))) {
          g.box('iron', centre + x, deck - 0.12, edge, 0.10, 1.32, 0.1);
        }
      }
    }
    // The lower deck is carried by the suspenders, with a continuous
    // deeper edge stringer visible below the footway at river level.
    g.box('iron',archCentre,8.98,z,178.8,.65,.38);
    for (const x of [-171, -127, -99, 99, 127, 171]) {
      const isOuter = Math.abs(x) > 150;
      // The quay drops below the old common 13 m cut at both inner
      // piers. Keep the 60 m heads fixed and seat each shaft on v10.
      const station=isOuter ? x : x+archCentre;
      const foot=station===171 ? 35 : isOuter ? 39 :
        station===-68.5 || station===129.5 ? 3.6 : 13;
      g.box('granite',station,foot,z,3.8,60-foot,4.2);
    }
  }
  for (const [span, deck, centre, width] of decks) {
    g.box('iron', centre, deck - 1.09, 0, span, 1.09, width);
    if (distant) continue;
    const panels = Math.ceil(span / 9);
    for (const x of series(panels + 1, -span / 2 + 0.24, (span - 0.48) / panels)) {
      g.box('iron', centre + x, deck - 1.32, 0, 0.48, 0.45, width + 0.22);
    }
  }
  for (const x of [-86, 86]) g.box('granite', x + archCentre, 0, 0, 10.5, 8.3, 14);
}

export function arrabida(g, _detail, ctx, distant = false) {
  const length = BRIDGE_PLACEMENTS['ponte-da-arrabida'][3];
  flood(g.materials.concrete, ctx, 72, 0.8);
  if (!distant) g.weathering={concrete:.24};
  g.box('concrete', 0, 68, 0, length, 2, 26.4);
  if(!distant) {
    // A shadow joint below the coping and a returned lip on the slab.
    // The soffit brackets share the stations of the vertical spandrels.
    const stations=[-229,-185,-143,...series(15,-135,270/14),143,185,229];
    for(const s of [-1,1]) {
      g.box('iron',0,68.89,s*13.47,length,.26,.12);
      g.box('concrete',0,69.55,s*13.34,length,.37,.54);
      g.box('concrete',0,67.48,s*13.19,length,.32,.71);
      for(const x of stations) {
        g.beam('concrete',[x,66.09,s*8.6],[x,67.99,s*12.95],1.38,.83);
        if(_detail===2) continue;
        g.box('iron',x,66.76,s*8,2.42,.24,3.82);
        if(!_detail) {
          g.box('concrete',x,65.35,s*8,3.15,.33,4.24);
          g.box('concrete',x,67.58,s*13.37,.47,1.95,.36);
        }
      }
      for(const x of [-143,143]) {
        // Stepped returns up each lift shaft and a recessed centre panel.
        for(const dx of [-1.6,1.6]) g.box('concrete',x+dx,11,s*10.79,1.06,54,.36);
        for(const dx of [-1.97,1.97]) g.box('concrete',x+dx,11,s*11.01,.44,54,.57);
        if(_detail<2) for(const dx of [-.97,.97]) {
          g.box('iron',x+dx,14,s*10.84,.12,46,.13);
        }
      }
    }
  }

  for (const z of [-8, 8]) {
    const points = bridgeArch(g, 'concrete', 135, 8.5, 54.5, z, 4.1, 7.9, distant ? 28 : 56);
    for (let i = 0; i < points.length; i += distant ? 2 : 4) {
      const [x, y] = points[i];
      g.box('concrete', x, y, z, 1.84, 68 - y, 3.45);
      if (!distant && i < points.length - 4 && z < 0) {
        const [nx, ny] = points[i + 4];
        g.beam('concrete', [x, y, -5], [nx, ny, 5], 1.42, 1.55);
        g.beam('concrete', [x, y, 5], [nx, ny, -5], 1.42, 1.55);
      }
    }
    for (const x of [-229, -185, -143, 143, 185, 229]) {
      const foot = 9 + (Math.abs(x) - 143) * 0.3;
      g.box('concrete', x, foot, z, 4.8, 68 - foot, 5.5);
    }
  }
  for (const z of [-12.85, 12.85]) {
    g.box('concrete', 0, 67.7, z, length, 1.86, 1.3);
    if (distant) continue;
    g.box('iron', 0, 71.8, z, length, 0.2, 0.13);
    for (const x of series(126, -length / 2, length / 125)) g.box('iron', x, 69.55, z, 0.12, 2.38, 0.14);
  }
  for (const x of [-135, 135]) g.box('concrete', x, 0, 0, 21, 10, 28);
}

// Same datum and parabolic profile as the regional Infante model.
export function distantInfante(g) {
  const length = BRIDGE_PLACEMENTS['ponte-do-infante'][3];
  g.box('concrete', 0, 69.3, 0, length, 4.5, 20);
  const points = bridgeArch(g, 'concrete', 140, 44.7, 25, 0, 2.3, 14.4, 40);
  for (let i = 4; i < 40; i += 4) {
    const [x, y] = points[i];
    if (y < 69.3) for (const z of [-3,3]) g.box('concrete', x, y, z, 1.5, 69.3 - y, 2);
  }
  for (const sign of [-1, 1]) {
    g.box('concrete', sign * 140, 0, 0, 12, 44.7, 17.4);
    for (const p of [0.71, 0.90]) g.box('concrete', sign * length * p / 2, 33.5, 0, 5.2, 35.8, 16);
  }
}

export { aqueduct } from './alcantara-aqueduct.js';
