import { misericordiaWalls } from './w345-r26.js';
import { archCurve } from '../geometry.js';
import { archBay } from './structures.js';
import { archedDoor, box, faceProfile, position, window } from './wave4-geometry.js';
import { church, civic, facade } from './wave8-building.js';

const sides = [-1, 1];

// Four thin arch walls leave an actual opening through the lantern.
function bellStage(g, frame, size, cornice) {
  const base = cornice - 3.28;
  box(g, 'lioz', frame, 0, base - .32, 0, size + .36, .34, size + .36);
  for (let i = 0; i < 4; i++) {
    const f = { ...frame, yaw: frame.yaw + i * Math.PI / 2 };
    const [x, , z] = position(f, 0, size / 2 - .18);
    archBay(g, 'white', { x, z, yaw: f.yaw, base, width: size - .72, depth: .36,
      span: size * .41, spring: 1.83, rise: .58, top: 2.85 });
    if (g.detail >= 2) {
      const curve = archCurve(size * .41, .58, false, 8);
      g.chain('lioz', curve.map(([u, h]) => position(f, u, size / 2, base + 1.83 + h)), .16);
      for (const sign of sides) box(g, 'lioz', f, sign * size * .205, base, size / 2, .17, 1.84, .19);
    }
  }
  box(g, 'dark', frame, 0, base + 1.89, 0, size - .45, .2, .23);
  g.lathe('dark', frame.x, base + .74, frame.z,
    [[.62, 0], [.62, .09], [.48, .21], [.35, .86], [.27, 1.04], [.09, 1.06], [.09, 1.18]], 12);
  g.cylinder('dark', frame.x, base + .59, frame.z, .09, .25, 8);
}

function surround(g, f, u, y, width, height, trim) {
  for (const sign of sides) box(g, trim, f, u + sign * (width / 2 + .08), y - .06, .25, .16, height + .14, .29);
  box(g, trim, f, u, y + height, .26, width + .58, .2, .44);
  if (g.detail < 2) return;
  box(g, trim, f, u, y, .29, .065, height, .08);
  for (const fraction of [.36, .71]) box(g, trim, f, u, y + height * fraction, .29, width, .06, .08);
}

function brokenPediment(g, f, y, width) {
  for (const sign of sides) {
    const line = [[1, 0], [.83, .08], [.63, .43], [.42, .51], [.37, .36]];
    g.chain('lioz', line.map(([u, h]) => position(f, sign * width * u, .4, y + h)), .19);
    box(g, 'lioz', f, sign * (width - .24), .12, .23, .36, y - .12, .49);
    for (const h of [.13, y - .29]) box(g, 'lioz', f, sign * (width - .24), h, .27, .61, .28, .61);
  }
  faceProfile(g, 'lioz', f, [[-.35, y+.25], [.35, y+.25], [.27, y-.18], [0, y-.37], [-.27, y-.18]], .47, .24);
}

function churchFront(g, main, site, eave, tier) {
  const f = facade(main), w = Math.min(f.w * .94, 15);
  if (site === 'almancil') {
    // Keep the chancel dome on the skyline even after dropping the lantern trim.
    const [x, , z] = position(f, 0, -13.6);
    g.lathe('white', x, 8.14, z, [[3.2, -1.25], [3.2, 0], [3.16, .54], [2.83, 1.28],
      [2.1, 1.96], [1.13, 2.43], [0, 2.56]], [20, 12, 8][tier]);
    if (tier < 2) g.cylinder('lioz', x, 8.51, z, 3.27, .21, tier ? 12 : 20);
  }
  if (tier === 2) return;
  box(g, 'lioz', f, 0, eave - .83, .11, w, .15, .41);
  for (const sign of sides) {
    box(g, 'lioz', f, sign * (w / 4 + .74), -.08, .08, w / 2 - 1.48, .58, .4);
    for (const y of [.05, eave - 1.12]) box(g, 'lioz', f, sign * w * .48, y, .19, .74, .41, .58);
  }
  if (!tier) surround(g, f, 0, Math.min(4.65, eave * .64), 1.35, 1.76, 'lioz');
  if (site === 'beja') {
    // Shallow galilee relief against the unchanged mapped front.
    for (const u of [-3.6, 0, 3.6]) {
      const [x, , z] = position(f, u, .77);
      archBay(g, 'white', { x, z, yaw: f.yaw, width: 3.6, depth: .76, span: 3.02, spring: 2.28, rise: 1.76, top: 4.22, pointed: true });
      if (u) archedDoor(g, 'lioz', 'dark', f, u, .12, .08, 2.88, 2.13, 1.68, true);
    }
    box(g, 'lioz', f, 0, 4.21, .56, 11.06, .22, 1.34);
    box(g, 'tile', f, 0, 4.43, .57, 11.28, .14, 1.43);
    for (const u of [-5.4, -1.8, 1.8, 5.4]) {
      const [x, , z] = position(f, u, .86);
      const radius = Math.abs(u)>2 ? .46 : .26;
      g.cylinder('white', x, 0, z, radius, 4.74, 12);
      g.cylinder('lioz', x, 4.72, z, radius+.06, .18, 12);
      g.cylinder('white', x, 4.9, z, radius+.04, 2.3*radius, 12, 0);
    }
    for (let i=-5; i<=5; i++) {
      const u = i*.9;
      if (Math.abs(i) !== 2) box(g, 'white', f, u, 4.56, 1.07, .42, .49, .33);
    }
  } else if (site === 'almancil') {
    brokenPediment(g, f, 3.22, 1.68);
  } else if (site === 'misericordia') {
    brokenPediment(g, f, 3.33, 1.98);
    for (const sign of sides) {
      const u = sign * w * .47;
      box(g, 'white', f, u, 0, .32, .92, 4.3, .99);
      box(g, 'lioz', f, u, 4.3, .32, 1.05, .23, 1.11);
    }
  } else if (site === 'loule') {
    for (const offset of [.22, .44]) {
      const curve = archCurve(2.15 + offset * 2, 1.15 + offset, true, 14);
      g.chain('lioz', curve.map(([u, h]) => position(f, u, .28 + offset * .57, 2.27 + h)), .18);
      for (const sign of sides) {
        const u = sign * (1.075 + offset);
        box(g, 'lioz', f, u, 0, .22 + offset * .57, .19, 2.27, .39);
        box(g, 'lioz', f, u, 2.13, .23 + offset * .57, .32, .21, .53);
      }
    }
    for (const sign of sides) {
      const u = sign * 5.18;
      box(g, 'white', f, u, 0, .24, 1.13, 6.52, .98);
      box(g, 'lioz', f, u, 6.52, .24, 1.22, .23, 1.13);
      archedDoor(g, 'lioz', 'dark', f, sign * 3.4, 4, .09, .75, 1.83, .69, true);
    }
  } else {
    // São Mamede has a long street elevation extending beyond the central bay.
    for (const sign of sides) for (const u of [9.3, 13.2, 16.3]) {
      box(g, 'lioz', f, sign*u, 0, .12, .62, eave-.27, .65);
      box(g, 'lioz', f, sign*u, eave-.56, .14, .81, .29, .8);
      if (u < 16) archedDoor(g, 'lioz', 'dark', f, sign*(u+1.66), 4.15, .08, 1.06, 1.91, .54);
    }
    box(g, 'lioz', f, 0, eave-.25, .07, f.w, .21, .42);
    faceProfile(g, 'lioz', f, archCurve(4.6, .59, false, 12).map(([u, h]) => [u, 3.68+h]), .42, .84);
    const [x, , z] = position(f, 0, .61);
    archBay(g, 'lioz', { x, z, yaw: f.yaw, width: 4.26, depth: .86, span: 3.12, spring: 1.98, rise: 1.54, top: 3.7 });
    for (let i=0; i<4; i++) box(g, 'lioz', f, 0, -.17*i-.06, 1.18+.28*i, 4.74, .19, .32);
  }
}

export function parish(site, options) {
  return [(g, parts, tier = 0) => {
    if (tier) g.detail = Math.min(g.detail, 2 - tier);
    const carvedFront=site==='misericordia' && tier<2
      ? (g,main,eave,f)=>misericordiaWalls(g,main,eave,f,tier) : undefined;
    church(g, parts, { ...options, carvedFront, bellStage: tier < 2 ? bellStage : undefined });
    churchFront(g, parts.main, site, options.eave, tier);
  }, ['white', 'lioz', 'dark', 'tile'], [90, 235]];
}

// Raised strokes on the Pax Julia attic. Use the same dark batch as the rails.
export const inscriptions = Object.freeze({ pax: 'CINE TEATRO PAX JULIA', monteGordo: 'CASINO MONTE GORDO', faro: 'FARO' });
export const letters = Object.freeze({
  ' ': [],
  C: ['401001051646'], I: ['2026'], N: ['06004640'],
  E: ['40000646', '0333'], T: ['0040', '2026'], A: ['062046', '1333'],
  R: ['06003041423303', '2346'], O: ['100105163645413010'],
  P: ['06003041423303'], X: ['0046', '4006'], J: ['4045361605'],
  U: ['000516364540'], L: ['000646'],
  F: ['400006','0333'], S: ['40100102133344453606'], M: ['0600234046'], G: ['4010010516464323'], D: ['06003041453606'],
});

export function cinemaSign(g, f, y, sign, scale = 1) {
  for (let i = 0; i < sign.length; i++) {
    for (const stroke of letters[sign[i]] ?? []) {
      const points = [];
      for (let j = 0; j < stroke.length; j += 2) {
        const u = (i - (sign.length - 1) / 2) * .69 + (Number(stroke[j]) - 2) * .116;
        points.push(position(f, u*scale, .531, y + (6 - Number(stroke[j + 1])) * .136*scale));
      }
      g.chain('dark', points, .085*scale);
    }
  }
}

export function theatre(options) {
  const pax = options.style === 'deco', trim = options.trim ?? 'lioz';
  return [(g, { main }, tier = 0) => {
    if (tier) g.detail = Math.min(g.detail, 2 - tier);
    civic(g, main, options, tier);
    if (tier === 2) return;
    const f = facade(main), step = f.w * .88 / 5;
    const eave = options.height - (options.rise ?? 2.8), floor = eave * .43;
    const rail = floor * 1.21, width = step * 2 + 2.16;
    box(g, trim, f, 0, eave-.94, .18, f.w, .16, .53);
    box(g, trim, f, 0, rail-.23, .57, width+.25, .22, 1.29);
    for (const h of [rail, rail+.93]) box(g, trim, f, 0, h, 1.11, width, .12, .15);
    const n = Math.ceil(width/.31);
    for (let i=0; i<=n; i++) {
      const u = width * (i/n-.5);
      box(g, i%5 ? 'dark' : trim, f, u, rail, 1.11, i%5 ? .055 : .16, .96, .1);
    }
    for (let i=-2; i<=2; i++) {
      const u = i * step;
      if (!tier && (!pax || Math.abs(i) === 2)) surround(g, f, u, floor*1.24, Math.min(step*.52, 1.55), floor*.53, trim);
      if (Math.abs(i) < 2) {
        box(g, trim, f, u, rail-.86, .48, .42, .67, .91);
      }
    }
    if (options.emberR5) {
      // Ember R5: entrance canopy, step and door lanterns on the foyer front.
      box(g, trim, f, 0, 3.52, .5, step*2+3, .16, 1.0);
      box(g, trim, f, 0, .02, .35, step*2+3, .22, .85);
      for (const sign of sides) box(g, 'dark', f, sign*1.9, 2.55, .3, .26, .5, .18);
      // Ember R5: trim chimney stacks with caps breaking the roof slope.
      const top = options.height - .6;
      for (const sign of sides) {
        box(g, trim, f, sign*f.w*.28, eave-1, -2.5, 1.1, top-(eave-1), 1.1);
        box(g, trim, f, sign*f.w*.28, top-.18, -2.5, 1.5, .18, 1.5);
      }
      if (!pax && !tier) {
        // Ember R5: balcony corbels continued to the outer bays and a
        // dentil row under the eaves cornice.
        for (const sign of sides) box(g, trim, f, sign*2*step, rail-.86, .48, .42, .67, .91);
        for (let u=-f.w/2+.8; u<f.w/2-.4; u+=1.6) box(g, trim, f, u, eave-1.18, .25, .5, .24, .5);
      }
      if (pax && !tier) {
        // Ember R5: windows on the long side faces, which were blank.
        const ring = main.rings[0];
        const winding = Math.sign(ring.reduce((sum,[x,z],i)=>{
          const [u,v]=ring[(i+1)%ring.length]; return sum+x*v-z*u;
        },0));
        for (let i=0;i<ring.length;i++) {
          const [x,z]=ring[i], [u,v]=ring[(i+1)%ring.length];
          const len=Math.hypot(u-x,v-z);
          if (len<12) continue;
          const side={x:(x+u)/2,z:(z+v)/2,yaw:Math.atan2(winding*(v-z),winding*(x-u))};
          if (Math.hypot(f.x-side.x,f.z-side.z)<1) continue;
          for (const y of [1.7,floor*1.24]) window(g, trim, 'dark', side, 0, y, .08, 1.4, 2.1);
        }
      }
    }
    if (options.emberR51) {
      // Ember R51: a second, street-visible trim layer in the existing
      // trim batch. Pax Julia additions are gated to the middle tier
      // and to high-detail near tiers, keeping its low-preset near
      // budget; Garcia de Resende additions run in both near tiers.
      const r51 = !pax || tier === 1 || g.detail >= 2;
      if (r51) {
        // Inter-floor string course across the foyer front and a
        // segmented plinth clear of the central doors.
        box(g, trim, f, 0, floor - .12, .15, f.w * .94, .22, .3);
        for (const sign of sides) {
          const u0 = step + 1.9, u1 = f.w * .47;
          box(g, trim, f, sign * (u0 + u1) / 2, .02, .13, u1 - u0, .5, .26);
        }
        if (pax) {
          // The balcony band carried across the full front width.
          box(g, trim, f, 0, rail - .23, .3, f.w * .94, .18, .6);
          // Pilasters flanking the side windows added in Ember R5.
          const ring = main.rings[0];
          const winding = Math.sign(ring.reduce((sum, [x, z], i) => {
            const [u, v] = ring[(i + 1) % ring.length]; return sum + x * v - z * u;
          }, 0));
          for (let i = 0; i < ring.length; i++) {
            const [x, z] = ring[i], [u, v] = ring[(i + 1) % ring.length];
            if (Math.hypot(u - x, v - z) < 12) continue;
            const side = { x: (x + u) / 2, z: (z + v) / 2, yaw: Math.atan2(winding * (v - z), winding * (x - u)) };
            if (Math.hypot(f.x - side.x, f.z - side.z) < 1) continue;
            for (const s of sides) box(g, trim, side, s * 2.2, 1.45, .13, .48, floor * 1.24 - 1.2, .26);
          }
        } else {
          // A central pilaster between each pair of wing windows.
          const ring = main.rings[0];
          for (const [a, b] of [[ring[2], ring[3]], [ring[6], ring[7]]]) {
            const wing = { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, yaw: Math.atan2(a[1] - b[1], b[0] - a[0]) };
            box(g, trim, wing, 0, 1.15, .13, .48, 7.6, .26);
          }
        }
      }
      if (!tier && g.detail >= 2) {
        // Near-tier sill bars (Garcia) and eave dentils (Pax Julia).
        if (!pax) {
          for (let i = -2; i <= 2; i++)
            box(g, trim, f, i * step, floor * 1.24 - .3, .28, step * .6, .18, .44);
          for (const sign of sides) for (const k of [.5, 1.5])
            box(g, trim, f, sign * k * step, floor + .25, .14, .44, eave - floor - 1.45, .28);
        } else {
          for (let i = -2; i <= 2; i++)
            box(g, trim, f, i * step, floor * 1.24 - .3, .28, step * .6, .18, .44);
        }
      }
    }
    if (options.emberR52 && !pax) {
      // Ember R52: lioz corner pilasters on the foyer front,
      // segmented at the inter-floor string course (near and
      // middle tiers), and a trim surround framing the central
      // entrance doors under the Ember R5 canopy (near tier).
      for (const sign of sides) {
        const u = sign * (f.w / 2 - .75);
        box(g, trim, f, u, .55, .12, .5, floor - 1.05, .24);
        box(g, trim, f, u, floor + .35, .12, .5, eave - floor - 1.7, .24);
      }
      if (!tier) surround(g, f, 0, .1, 2.4, 3.3, trim);
    }
    if (pax) {
      if (!tier && g.detail >= 2) cinemaSign(g, f, eave + .61, inscriptions.pax);
      for (const sign of sides) {
        box(g, trim, f, sign*f.w*.31, eave-.51, .14, f.w*.13, 1.46, .56);
        box(g, trim, f, sign*f.w*.41, eave-.51, .14, f.w*.07, .97, .56);
      }
      for (const h of [eave+.21, eave+1.71]) box(g, 'white', f, 0, h, .52, f.w*.46, .14, .15);
    } else {
      for (const sign of sides) {
        for (const fraction of [.27, .47]) {
          const u = f.w * fraction * sign;
          box(g, trim, f, u, .21, .21, .36, eave-.65, .51);
          box(g, trim, f, u, eave-1.42, .28, .59, .44, .69);
        }
        g.beam(trim, position(f, 0, .41, options.height-.18), position(f, sign*f.w*.21, .41, eave-.17), .21);
      }
      // The central risalit is narrower than the mapped auditorium wings.
      const ring = main.rings[0];
      for (const [a, b] of [[ring[2], ring[3]], [ring[6], ring[7]]]) {
        const wing = {x:(a[0]+b[0])/2, z:(a[1]+b[1])/2, yaw: Math.atan2(a[1]-b[1], b[0]-a[0])};
        for (const u of [-1.57, 1.57]) for (const y of [1.35, 7.53]) {
          window(g, trim, 'dark', wing, u, y, .09, 1.32, 2.73);
          if (!tier) surround(g, wing, u, y, 1.32, 2.73, trim);
        }
      }
    }
  }, ['white', trim, 'tile', 'dark'], [105, 265]];
}
