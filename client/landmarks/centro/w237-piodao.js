import { containsPoint } from '../../buildings/polygon.js';
import { portal } from '../geometry.js';
import { roofAxis } from '../lisboa/w233-geometry.js';
import { edgeFrame, insetFromEdge, pitched } from './w237-geometry.js';

const churchId = 'b/196797310';
const chapels = new Set(['b/196797307', 'b/196924833']);

function exposedFaces(part, village) {
  const ring = part.rings[0];
  const exposed = [];
  for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 2.35) continue;
    const probe = insetFromEdge(a, b, -.68);
    if (village.some(neighbour => neighbour !== part && containsPoint(neighbour.rings[0], ...probe))) continue;
    exposed.push({ a, b, length, grade: part.edgeGrades[i] });
  }
  exposed.sort((a, b) => a.grade - b.grade);
  return exposed;
}

function house(g, part, index, faces, tier) {
  const chapel = chapels.has(part.ref);
  const street = faces[0];
  const threshold = Math.min(part.y + 1.0, Math.max(part.y - 1.5, (street?.grade ?? part.y) + .13));
  const floors = chapel || (index % 5 === 0 && Math.max(...part.edgeGrades) - threshold < 1.2) ? 1 : 2;
  const eave = threshold + (floors === 2 ? 4.65 + index % 4 * .30 : 3.3 + index % 3 * .15);
  const rise = .85 + index % 5 * .16;
  if (tier === undefined) {
    pitched(g, part, 'stone', 'roof', part.foot, eave, rise, roofAxis(part.rings[0]));
    return;
  }
  if (!street || tier === 2) return;
  const selected = tier === 0 && !chapel ? faces.slice(0, 2) : [street];
  for (const face of selected) {
    const { a, b, length, grade } = face;
    const f = edgeFrame(g, a, b, 0);
    if (face === street) {
      const doorWidth = chapel ? .91 : 1.03, doorHeight = chapel ? 1.91 : 1.84;
      f.box('detail', 0, threshold, .027, doorWidth, doorHeight, .075);
      if (!chapel) {
        // Blue painted timber lies inside a rough, lintelled schist opening.
        // Keep the head above the existing sill and retain the threshold grade.
        f.box(tier === 0 ? 'stone' : 'detail', 0, threshold + doorHeight, .07, doorWidth + .27, .16, .19);
        if (tier === 0) {
          for (const x of [-.25, 0, .25]) f.box('trim', x, threshold + .09, .069, .017, doorHeight - .16, .014);
        }
      }
      if (tier === 0) {
        f.box('stone', 0, threshold - .22, .30, 1.19, .23, .42);
        for (const offset of [-.47, .47]) f.box('trim', offset, threshold, .08, .10, 1.78, .12);
      }
    }
    if (chapel) {
      if (tier === 0) {
        f.box('trim', 0, eave + .4, .04, .11, .65, .16);
        f.box('trim', 0, eave + .79, .04, .43, .11, .16);
      }
      continue;
    }
    const bays = Math.min(4, Math.max(1, Math.round(length / 2.45)));
    const window = eave - (floors === 2 ? 1.78 : 1.55);
    if (grade + .38 > window) continue;
    for (let i = 0; i < bays; i++) {
      const x = ((i + .5) / bays - .5) * length;
      if (floors === 1 && face === street && Math.abs(x) < .96) continue;
      const w = .68 + (index + i) % 4 * .065;
      f.box('detail', x, window, .03, w, 1.04, .08);
      f.box(tier === 0 ? 'stone' : 'detail', x, window + 1.04, .066, w + .18, .10, .19);
      if (tier === 0) {
        // Two separate panes and a slight overlap make the sash read in silhouette.
        f.box('glazing', x, window + .13, .079, w - .23, .35, .033);
        f.box('glazing', x, window + .54, .08, w - .27, .35, .031);
        f.box('stone', x, window - .085, .12, w + .18, .10, .26);
      }
    }
  }
}

function church(g, part, tier) {
  const ring = part.rings[0];
  const left = ring[0], right = ring[2];
  // The mapped west end fronts the square. All four buttresses belong to this facade.
  const threshold = (part.edgeGrades[0] + part.edgeGrades[1]) / 2 + .21;
  const y = threshold;
  const frame = edgeFrame(g, left, right, y);
  // Render the front from the outside of the clockwise ring.
  const buttresses = [[-3.90, 6.06], [-1.76, 8.19], [1.76, 8.19], [3.90, 6.06]];
  if (tier === undefined) {
    pitched(g, part, 'trim', 'tile', part.foot, y + 5.86, 2.00, Math.PI / 2);
    frame.profile('trim', [[-4.19, 5.55], [4.19, 5.55], [3.1, 6.22], [2.4, 6.25],
      [1.68, 7.24], [.99, 7.68], [0, 7.96], [-.99, 7.68], [-1.68, 7.24],
      [-2.4, 6.25], [-3.1, 6.22]], .135, .37);
    for (const [x, h] of buttresses) {
      frame.cylinder('trim', x, -.72, .12, .44, h + .72, 10, .90);
      frame.cylinder('detail', x, h - .15, .12, .46, .22, 10);
      frame.cylinder('trim', x, h + .03, .12, .45, 1.30, 10, .06);
    }
    const bell = 2.43, depth = -5.32;
    frame.box('trim', bell, 4.80, depth, 2.43, 4.56, 2.35);
    portal(frame, 'detail', 'glazing', bell, 7.26, depth + 1.19, 1.08, .74, .41, false, .12);
    frame.box('detail', bell, 9.16, depth, 2.58, .22, 2.48);
    frame.cylinder('trim', bell, 9.35, depth, 1.28, 1.34, 8, .15);
    frame.box('trim', 0, -.38, .52, 2.34, .18, .53);
    frame.box('stone', 0, -.62, .83, 2.56, .23, .63);
    return;
  }
  portal(frame, 'detail', 'glazing', 0, .01, .29, 1.38, 1.87, .50, false, .18);
  if (tier === 2) return;
  frame.box('detail', 0, 3.62, .26, .96, 1.49, .15);
  frame.box('glazing', 0, 3.75, .35, .59, 1.14, .09);
  frame.box('detail', 0, 5.49, .30, 5.94, .19, .23);
  // The white church stands out from the dark shale houses. A second blue
  // line under the gable ties the four buttresses together over the square.
  frame.box('detail', 0, 5.71, .22, 6.72, .12, .17);
  if (tier === 0) frame.box('trim', 0, 5.83, .20, 6.95, .13, .18);
  frame.ball('detail', 2.43, 6.43, -4.123, .49, .49, .08);
  frame.ball('trim', 2.43, 6.43, -4.047, .37, .37, .067);
  if (tier === 0) {
    frame.beam('glazing', [2.43, 6.43, -3.968], [2.43, 6.67, -3.968], .043);
    frame.beam('glazing', [2.43, 6.43, -3.968], [2.65, 6.36, -3.968], .043);
    frame.box('trim', 0, 7.85, .27, .12, 1.06, .16);
    frame.box('trim', 0, 8.56, .27, .49, .12, .16);
  }
}

export function prepareVillage(site) {
  const parts = site.parts.map(part => {
    if (!part.footing) return part;
    const ring = part.rings[0];
    const edgeGrades = ring.map((point, index) => {
      const next = ring[(index + 1) % ring.length];
      const [, y] = part.footing([(point[0] + next[0]) / 2, (point[1] + next[1]) / 2], next)[0];
      return y;
    });
    return { ...part, edgeGrades };
  });
  return { ...site, parts, faces: parts.map(part => exposedFaces(part, parts)) };
}

export function piodao(g, site, tier) {
  for (const [index, part] of site.parts.entries()) {
    if (part.ref === churchId) church(g, part, tier);
    else house(g, part, index, site.faces[index], tier);
  }
}
