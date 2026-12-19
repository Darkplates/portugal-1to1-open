import { Face, rectangle } from './w345-faces.js';
import { Masonry } from './w240-masonry.js';

// A jamb on each original span. At Tavira and Santiago the path node
// sits on a bend. Neither half of the portal bridges the angle in midair.
function halfGate(f, side, site, stone, trim, near, base) {
  const centre = side > 0 ? .012 : f.w-.012;
  const u = x => centre + side*x;
  const orient = path => side > 0 ? path : path.reverse();
  const bar = (material, x, y, w, h, seat, front) =>
    f.bar(material, Math.min(u(x), u(x+w)), base+y, w, h, seat, front);
  const tavira = site === 'tavira', order = site === 'santiago';
  const half = order ? 1.16 : tavira ? 1.12 : 1.45;
  const spring = order ? 2.45 : tavira ? 2.02 : 2.25, rise = tavira ? 1.05 : .92;
  const n = near ? 10 : 6;
  function profile(r) {
    const arc = Array.from({length: n+1}, (_, i) => {
      const t = i*Math.PI/(2*n);
      return [u((half+r)*Math.cos(t)), base+spring+(rise+r)*Math.sin(t)];
    });
    return orient([[u(0), base-r], [u(half+r), base-r], ...arc]);
  }
  const edge = profile(.36), reveal = profile(0);
  f.opening([[edge, .12], [profile(.31), .018, trim], [profile(.11), .018, trim],
    [reveal, .11, stone], [reveal, .5, stone]], 'dark');
  // Seated ribs on the gate backing. Tavira's iron grille continues
  // around the arch, the other leaves have horizontal strap hinges.
  const bars = near ? 7 : 4;
  for (let i=0; i<bars; i++) {
    const x = half*(i+.33)/bars;
    const h = spring+rise*Math.sqrt(1-((x+.05)/half)**2)-.14;
    bar(tavira ? trim : stone, x, .04, .04, h, .5, .443);
  }
  for (const y of [.44, 1.41, 1.9]) bar(tavira ? trim : 'dark', .02, y, half-.05, .085, .5, .405);
  if (near) {
    for (let j=1; j<=6; j++) bar(stone, half+.12, j*spring/7, .18, .029, .018, .002);
    for (let j=1; j<5; j++) {
      const t = j*Math.PI/10;
      const seam = (d, a) => [u((half+d)*Math.cos(a)), base+spring+(rise+d)*Math.sin(a)];
      f.relief(stone, orient([seam(.12, t), seam(.29, t), seam(.29, t+.021), seam(.12, t+.021)]), .018, .002);
    }
  }
  const lintel = spring+rise+.5;
  bar(trim, .01, lintel, half+.42, .16, .12, .005);
  if (order) {
    // Santiago crosses and the five quinas, in a recessed heraldic field.
    const shield = orient([[u(.71), base+4.16], [u(1.11), base+4.45], [u(1.11), base+5.25],
      [u(.31), base+5.25], [u(.31), base+4.45]]);
    f.relief(trim, shield, .12, .061);
    if (side > 0) {
      for (const [x, y] of [[.71, 4.52], [.71, 4.78], [.71, 5.04], [.48, 4.78], [.94, 4.78]]) {
        bar('dark', x-.065, y-.09, .13, .18, .061, .025);
      }
    } else {
      bar('dark', .65, 4.37, .12, .79, .061, .025);
      bar('dark', .39, 4.87, .64, .12, .061, .025);
    }
  } else if (!tavira) {
    const peak = orient([[u(0), base+lintel+.16], [u(half+.25), base+lintel+.16], [u(0), base+4.54]]);
    f.relief(trim, peak, .12, .04);
    bar(stone, .03, lintel+.23, .53, .21, .04, .006);
    bar(trim, half+.46, -.28, .39, lintel+.51, .12, .015);
    bar(trim, half+.4, lintel-.08, .53, .22, .015, 0);
  }
}

function dressedSpan(mesh, material, a, b, low, high, depth, decorate) {
  const f = new Face(mesh, a, b, low, high, .12), w = f.w;
  decorate(f);
  f.finish(material);
  const rim = rectangle(0, low, w, high-low);
  f.strip(material, rim, depth, rim, 0);
  const corners = rim.map(([x, y]) => f.point(x, y, depth));
  mesh.quad(material, ...corners.reverse());
  // A return at each end and narrow plinth and coping courses.
  const inset = rectangle(.004, low+.004, w-.008, high-low-.008);
  f.strip(material, rim, 0, inset, .12);
}

// Replacement callback for merlonWall. It receives the exact original
// box and never changes the footing, thickness, top, or merlon positions.
export function gateWall(g, site, tier) {
  const mesh = new Masonry(g);
  const order = site === 'santiago', tavira = site === 'tavira';
  const node = order ? 105 : tavira ? 32 : 9;
  const trim = order ? 'sandstone' : tavira ? 'lioz' : 'white';
  const base = order ? -.64 : tavira ? 3.46 : .36;
  function replace(i, j, count, material, x, y, z, w, h, d, yaw) {
    const first = i === node-1 && j === count-1;
    const second = i === node && j === 0;
    const middle = !order && !tavira && i === node && j === 1;
    const gate = order || tavira ? first || second : second || middle;
    const flank = order ? i === 103 : tavira ? i === 33 || i === 30 : i === 10 || i === 8;
    if (!gate && (!flank || w<1.6)) return false;
    const sign = order ? -1 : 1;
    const dx = Math.cos(yaw)*sign, dz = -Math.sin(yaw)*sign;
    const edge = u => [x+dx*u-dz*d/2, z+dz*u+dx*d/2];
    dressedSpan(mesh, material, edge(-w/2), edge(w/2), y, y+h, d, f => {
      if (gate) {
        const right = order ? first : tavira ? second : middle;
        halfGate(f, right ? 1 : -1, site, material, trim, !tier, base);
      }
      f.bar(trim, .01, y+h-.31, w-.02, .21, .12, .015);
      if (!gate) {
        f.bar(trim, .01, y+.31, w-.02, .42, .12, .035);
        for (const x of [.09, w-.55]) {
          for (let k=0; k<8; k++) {
            f.bar(trim, x, y+.83+k*(h-1.32)/8, k%2 ? .33 : .46, (h-1.32)/8-.045, .12, .02);
          }
        }
      }
    });
    return true;
  }
  return { replace, finish:() => mesh.finish() };
}
