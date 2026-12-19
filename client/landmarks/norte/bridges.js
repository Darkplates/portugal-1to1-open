import { archOpening, quad, series, surfacePart, triangle } from './geometry.js';
import { archCurve } from '../geometry.js';
import { bridgeDeckHeight, bridgeGradeProfile } from '../bridge-decks.js';

function parapet(g, material, length, width, deck, height, rail = .16, endPosts = true) {
  for (const z of [-width / 2, width / 2]) {
    g.box(material, 0, deck + height - rail, z, length, rail, rail);
    const count = Math.ceil(length / 6);
    const stations = series(count + 1, -length / 2, length / count);
    for (const x of endPosts ? stations : stations.slice(1, -1)) {
      g.box(material, x, deck, z, rail, height, rail);
    }
  }
}

function amaranteBridge(g, part) {
  const [left, near, right, far] = part.bounds, length = right - left, width = far - near;
  const deck = bridgeGradeProfile('ponte-sao-goncalo')[0][1] - part.datumM;
  // Restore the surveyed model's raised spring and retain the W341
  // surface ownership at the original tabuleiro.
  const spans = [11, 22, 11];
  const stone = 'sandstone';
  const pier = (length - spans.reduce((sum, span) => sum + span, 0)) / (spans.length + 1);
  const spring = deck * .35;
  let x = left;
  for (let i = 0; i < spans.length; i++) {
    const span = spans[i];
    g.box(stone, x + pier / 2, 0, 0, pier, deck, width);
    const crown = i === 1 ? deck - .9 : deck - 1.65;
    archOpening(g, stone, x + pier + span / 2, spring, 0, span, crown - spring, deck, width, g.detail >= 2 ? 18 : 10);
    if (i > 0) {
      const px = x + pier / 2;
      for (const side of [-1, 1]) {
        g.cylinder(stone, px, 0, side * width * .48, 3.1, deck * .68, 3, .71);
        g.cylinder(stone, px, deck - .55, side * width * .45, 2.45, .55, 12);
      }
    }
    x += pier + span;
  }
  g.box(stone, right - pier / 2, 0, 0, pier, deck, width);
  for (const z of [-width * .49, width * .49]) {
    g.box('granite', 0, deck, z, length, .78, .43);
  }
}

function gradedSpandrelBridge(g, part, id, openings, masonry) {
  const grades = bridgeGradeProfile(id);
  const left = grades[0][0], right = grades.at(-1)[0], width = part.bounds[3] - part.bounds[1];
  const datum = part.datumM;
  const deck = x => bridgeDeckHeight(grades, x) - datum;
  const totalOpening = openings.reduce((sum, span) => sum + span, 0);
  const pier = (right - left - totalOpening) / (openings.length + 1);
  const archTop = x => deck(x) - .16;
  const pointsBetween = (a, b) => [a, ...grades.map(([x]) => x).filter(x => x > a && x < b), b];
  const solid = (material, a, b) => {
    g.profile(material, [[a, -2], [b, -2], ...pointsBetween(a, b).reverse().map(x => [x, archTop(x)])], 0, width);
  };
  let start = left;
  for (const span of openings) {
    const a = start + pier, b = a + span, x = (a + b) / 2;
    const top = Math.min(...pointsBetween(a, b).map(archTop));
    const crown = top - .38, spring = Math.min(crown - .45, (deck(x) - 1) * .32);
    solid(masonry, start, a);
    const segments = g.detail >= 2 ? 18 : 10;
    archOpening(g, masonry, x, spring, 0, span, crown - spring, archTop, width, segments, pointsBetween(a, b));
    if (id === 'ponte-de-trajano' && Math.abs(x) < 17) {
      // Put the dressed voussoirs on the existing arch profile. Keeping
      // the same samples preserves the crown and opens the full barrel.
      const curve = archCurve(span, crown - spring, false, segments);
      for (const side of [-1, 1]) {
        const z = side * (width / 2 + .002);
        for (let j = 0; j < segments; j++) {
          const [u,h] = curve[j], [v,k] = curve[j + 1];
          const band = [[x + u, spring + h + .01, z], [x + v, spring + k + .01, z],
            [x + v, spring + k + .29, z], [x + u, spring + h + .29, z]];
          const uv = [[0, 0], [.45, 0], [.45, .12], [0, .12]];
          quad(g, masonry, ...(side > 0 ? band : band.reverse()), side > 0 ? uv : uv.reverse());
        }
      }
    }
    start = b;
  }
  solid(masonry, start, right);
  for (let i = 1; i < grades.length; i++) {
    const a = grades[i - 1][0], b = grades[i][0], ha = deck(a), hb = deck(b);
    const w = width * .5;
    quad(g, 'granite', [a, ha, -w], [a, ha, w], [b, hb, w], [b, hb, -w]);
    quad(g, masonry, [a, ha - .16, w], [b, hb - .16, w], [b, hb, w], [a, ha, w]);
    quad(g, masonry, [b, hb - .16, -w], [a, ha - .16, -w], [a, ha, -w], [b, hb, -w]);
    for (const z of [-w + .21, w - .21]) {
      g.beam('granite', [a, ha + .32, z], [b, hb + .32, z], .64, .42);
    }
  }
  if (id === 'ponte-de-trajano') for (const side of [-1, 1]) {
    const x = side * 4, z = side * width * .42, h = deck(x);
    g.box(masonry, x, h, z, 1.15, .55, .81);
    g.cylinder(masonry, x, h + .42, z, .24, 2.1, 12);
    g.cylinder(masonry, x, h + 2.52, z, .34, .18, 12);
    g.box(masonry, x, h + .43, side * (width * .42 - .13), .61, .19, .40);
    g.box(masonry, x, h + 1.63, side * (width * .42 - .215), .27, .61, .10, 0, .85);
  }
}

// The Roman approach is on the west bank (-X). The surviving visible
// Roman bays and the 15 exposed Gothic bays have distinct arch profiles.
// The span stations are estimated within the two OSM way intervals.
export const LIMA_ARCHES = Object.freeze([
  [-171, 7.6], [-155, 9.1], [-138, 8.5], [-121, 10.1], [-105, 8.2],
  [-90, 8.5], [-75, 8.9], [-60, 10.3], [-43, 12.9], [-24, 14.4], [-4, 15.0],
  [17, 15.6], [39, 15.9], [60, 15.3], [81, 14.7], [101, 14.0], [121, 13.4],
  [141, 13.5], [160, 12.3], [178, 10.2],
].map(([x, span], i) => Object.freeze({ x, span, pointed: i >= 5 })));

function limaBridge(g, part, _record, tier) {
  const grades = bridgeGradeProfile('ponte-de-lima');
  const half = (part.bounds[3] - part.bounds[1]) / 2;
  const deck = x => bridgeDeckHeight(grades, x) - part.datumM;
  const stations = (a, b) => [a, ...grades.map(([x]) => x).filter(x => x > a && x < b), b];
  const masonry = 'granite';
  const soffit = 'sandstone';
  const web = x => deck(x) - .18;
  const foot = -2.0;
  const end = grades.at(-1)[0];
  function pier(a, b) {
    const xs = stations(a, b);
    for (let i = 1; i < xs.length; i++) {
      const u = xs[i - 1], v = xs[i];
      quad(g, masonry, [u, foot, half], [v, foot, half], [v, web(v), half], [u, web(u), half]);
      quad(g, masonry, [v, foot, -half], [u, foot, -half], [u, web(u), -half], [v, web(v), -half]);
    }
    quad(g, masonry, [a, foot, -half], [a, foot, half], [a, web(a), half], [a, web(a), -half]);
    quad(g, masonry, [b, foot, half], [b, foot, -half], [b, web(b), -half], [b, web(b), half]);
  }
  surfacePart(g, 'Ponte de Lima Roman and Gothic arch barrels', () => {
    let start = grades[0][0];
    for (const { x, span, pointed } of LIMA_ARCHES) {
      const a = x - span / 2, b = x + span / 2;
      const top = Math.min(...stations(a, b).map(web));
      const spring = pointed ? Math.min(top * .23, .95) : Math.min(top - 1.15, deck(x) - span * .37 - .55);
      const rise = Math.min(top - spring - .42, span * (pointed ? .43 : .37));
      pier(start, a);
      // The Gothic profile has two centres. Compress vertically to respect
      // the deck clearance while keeping its cusp at the crown.
      const archRise = pointed ? span * .71 : rise;
      const arch = archCurve(span, archRise, pointed, [16, 10, 6][tier]);
      let previous;
      const curve = arch.map(([u, v]) => [x + u, spring + v * rise / archRise]);
      // Include grade break stations in the upper edge even when a break
      // falls in the middle of an arch.
      const xs = stations(a, b).slice(1, -1);
      for (const station of xs) {
        const index = curve.findIndex(([u]) => u > station);
        const [u, v] = curve[index - 1], [w, k] = curve[index];
        curve.splice(index, 0, [station, v + (k - v) * (station - u) / (w - u)]);
      }
      for (const current of curve) {
        if (previous) {
          const [u, h] = previous, [v, k] = current;
          quad(g, masonry, [u, h, half], [v, k, half], [v, web(v), half], [u, web(u), half]);
          quad(g, masonry, [v, k, -half], [u, h, -half], [u, web(u), -half], [v, web(v), -half]);
          quad(g, soffit, [v, k, half], [u, h, half], [u, h, -half], [v, k, -half]);
          for (const side of tier < 2 ? [-1, 1] : [1]) {
            const z = side * (half + (tier < 2 ? .034 : .002));
            const rim = pointed ? .28 : .34;
            const corners = [[u, h, z], [v, k, z], [v, k + rim, z], [u, h + rim, z]];
            quad(g, soffit, ...(side > 0 ? corners : corners.reverse()));
          }
        }
        previous = current;
      }
      if (pointed) {
        const cx = (start + a) / 2, w = Math.min((a - start) * .85, 3.1) / 2;
        const y = Math.min(web(cx) - .48, Math.max(1.7, spring + 1.65));
        const nose = [cx, foot, -half - 2.35], tip = [cx, y - .55, -half - 2.35];
        const west = [cx - w, foot, -half], east = [cx + w, foot, -half];
        const capW = [cx - w, y, -half], capE = [cx + w, y, -half];
        quad(g, masonry, nose, west, capW, tip);
        quad(g, masonry, east, nose, tip, capE);
        // The small pointed relief over the cutwater marks the flood eye.
        if (tier < 2) {
          const [l, r] = [cx - w * .44, cx + w * .44];
          const z = -half - .029;
          const cap = Math.min(y + 1.01, web(cx) - .04);
          quad(g, soffit, [r, y - .06, z], [l, y - .06, z], [l, y + .42, z], [r, y + .42, z]);
          triangle(g, soffit, [r, y + .42, z], [l, y + .42, z], [cx, cap, z]);
        }
        quad(g, masonry, capW, capE, tip, [cx, y - .32, -half - 1.64]);
      }
      start = b;
    }
    pier(start, end);
  });
  surfacePart(g, 'Ponte de Lima graded granite deck and parapets', () => {
    for (let i = 1; i < grades.length; i++) {
      const a = grades[i - 1][0], b = grades[i][0], ha = deck(a), hb = deck(b);
      quad(g, masonry, [a, ha, -half], [a, ha, half], [b, hb, half], [b, hb, -half]);
      for (const z of [-half, half]) {
        const edge = [[a, ha - .18, z], [b, hb - .18, z], [b, hb, z], [a, ha, z]];
        quad(g, masonry, ...(z > 0 ? edge : edge.reverse()));
        const centre = z * .91;
        if (tier < 2) {
          // A dressed coping projects beyond the rubble parapet. Both
          // courses follow the registered profile through each joint.
          g.beam(masonry, [a, ha + .25, centre], [b, hb + .25, centre], .51, .33);
          const direction = [b - a, hb - ha, 0];
          g.instance(masonry, 'box', [(a + b) / 2, (ha + hb) / 2 + .562, centre],
            [.156, Math.hypot(...direction), .42], 0, direction, .86);
        } else {
          g.beam(masonry, [a, ha + .32, centre], [b, hb + .32, centre], .64, .42);
        }
      }
    }
  });
}
function archBridge(g, part, h, style) {
  const length = part.bounds[2] * 2, width = part.bounds[3] * 2;
  const maria = style === 'maria';
  const deck = h - 1.2;
  const span = maria ? 160 : 280;
  const rise = maria ? 37.5 : 25;
  const tip = deck - (maria ? 3.0 : 4.1);
  const feet = tip - rise;
  const material = maria ? 'iron' : 'concrete';
  const segments = g.detail >= 2 ? 40 : 24;
  const point = (x, z) => [x, tip - rise * (2 * x / span) ** 2, z];
  g.box(material, 0, deck - (maria ? 2 : 4.5), 0, length, maria ? 2 : 4.5, width);
  parapet(g, maria ? 'iron' : 'granite', length, width, deck, 1.2);
  for (const z of maria ? [-1.6, 1.6] : [0]) {
    const line = series(segments + 1, -span / 2, span / segments).map(x => point(x, z));
    g.chain(material, line, maria ? .43 : 2.3, maria ? .65 : width * .72);
    if (maria) {
      const second = line.map(([x, y, z]) => [x, y - 2.8 - 3.7 * (1 - (2 * x / span) ** 2), z]);
      g.chain('iron', second, .5, .5);
      for (let i = 0; i < segments; i++) {
        g.beam('iron', line[i], second[i], .19);
        g.beam('iron', line[i], second[i + 1], .23);
        if (g.detail >= 2) g.beam('iron', second[i], line[i + 1], .18);
      }
    }
    for (const x of series(11, -span * .46, span * .092)) {
      const [, y] = point(x, z);
      if (deck - y > 4.8) g.beam(material, [x, y, z], [x, deck - 1, z], maria ? .42 : 1.5, maria ? .42 : 8);
    }
  }
  for (const s of [-1, 1]) {
    const x = s * span / 2;
    g.box(maria ? 'granite' : 'concrete', x, 0, 0, maria ? 7 : 12, feet, width * .87);
    for (const p of [.71, .90]) {
      const x = s * length / 2 * p;
      const floor = feet * (maria ? p * .75 : .75);
      g.box(maria ? 'granite' : 'concrete', x, floor, 0, maria ? 4.6 : 5.2, deck - floor, width * .8);
      if (maria && g.detail >= 2) {
        g.beam('iron', [x - 2.3, floor, -width * .43], [x + 2.3, deck - 1, -width * .43], .35);
        g.beam('iron', [x + 2.3, floor, width * .43], [x - 2.3, deck - 1, width * .43], .35);
      }
    }
  }
}

function boxGirder(g, length, width, deck, z, piers, thickness) {
  const stations = [-length / 2, ...piers.flatMap(x => [x - 8, x, x + 8]), length / 2].sort((a, b) => a - b);
  const section = x => {
    const dist = Math.min(...piers.map(p => Math.abs(x - p)));
    const low = deck - thickness * (.42 + .58 * Math.max(0, 1 - dist / 85) ** 2);
    return [[x, deck, z - width / 2], [x, low, z - width * .28],
      [x, low, z + width * .28], [x, deck, z + width / 2]];
  };
  for (let i = 1; i < stations.length; i++) {
    const a = section(stations[i - 1]), b = section(stations[i]);
    for (let face = 0; face < 4; face++) {
      const next = (face + 1) % 4;
      quad(g, 'concrete', b[face], b[next], a[next], a[face]);
    }
  }
}

function concreteBridge(g, plan, h, style) {
  const length = plan.bounds[2] * 2, width = plan.bounds[3] * 2;
  const deck = h - 1.2;
  const saoJoao = style === 'sao-joao';
  const twin = style === 'freixo';
  const main = saoJoao ? [-125, 125] : [-74.5, 75.5];
  const approaches = saoJoao ? [-465, -382, -307, -230, 225, 304, 382, 465]
    : [-300, -230, -155, 159, 236, 304];
  const centers = twin ? [-width / 4, width / 4] : [0];
  for (const z of centers) {
    const deckWidth = twin ? 18 : width;
    boxGirder(g, length, deckWidth, deck, z, [...main, ...approaches], saoJoao ? 14 : twin ? 9 : 5);
    for (const x of main) {
      const size = saoJoao ? 12 : 5.3;
      g.box('concrete', x, 0, z, size, deck - 2, deckWidth * .61);
      g.box('concrete', x, deck - 6, z, size * 1.15, 2.3, deckWidth * .88);
    }
    for (const x of approaches) {
      const foot = deck * Math.max(.25, Math.abs(x) / (length / 2) * .75);
      g.box('concrete', x, foot, z, saoJoao ? 6.4 : 4.3, deck - foot - 1.4, deckWidth * .52);
    }
  }
  parapet(g, 'iron', length, width, deck, 1.2);
}

function reguaArches(g, plan, h) {
  const length = plan.bounds[2] * 2, width = plan.bounds[3] * 2, deck = h - 1.15;
  const spans = [12, 12, 12, 65, 65, 65, 12, 12, 12, 12];
  const pier = (length - spans.reduce((sum, span) => sum + span, 0)) / (spans.length + 1);
  let x = -length / 2;
  g.box('concrete', 0, deck - 1.7, 0, length, 1.7, width);
  for (const span of spans) {
    g.box('concrete', x + pier / 2, 0, 0, pier, deck - 1.35, width * .73);
    const start = x + pier, large = span > 20, segments = large ? (g.detail >= 2 ? 26 : 16) : 14;
    const spring = large ? 2.8 : 13.5;
    const arch = t => spring + (deck - spring - 3.2) * Math.sin(t * Math.PI) ** .83;
    const at = (t, z) => [start + t * span, arch(t), z];
    for (const z of [-width * .31, width * .31]) {
      g.chain('concrete', series(segments + 1, 0, 1 / segments).map(t => at(t, z)), large ? 1.68 : 1.35, 2.15);
      for (const t of large ? [.10, .22, .34, .66, .78, .90] : [.19, .81]) {
        const [px, y] = at(t, z);
        g.box('concrete', px, y, z, large ? 1.45 : .96, deck - y, 1.71);
      }
    }
    x += pier + span;
  }
  g.box('concrete', length / 2 - pier / 2, 0, 0, pier, deck, width * .73);
  parapet(g, 'iron', length, width, deck, 1.15);
}

function trussBridge(g, plan, h, style) {
  const length = plan.bounds[2] * 2, width = plan.bounds[3] * 2;
  const eiffel = style === 'eiffel';
  const deck = eiffel ? h - 1 : bridgeGradeProfile('ponte-metalica-da-regua')[0][1] - plan.datumM;
  const low = eiffel ? deck - 4.2 : deck - 1.1;
  const high = eiffel ? deck - .2 : deck + 4.2;
  g.box('iron', 0, deck - .5, 0, length, .5, width);
  if (eiffel) g.box('iron', 0, low - .23, 0, length, .23, width * .59);
  for (const z of [-width / 2, width / 2]) {
    g.box('iron', 0, low, z, length, .33, .29);
    g.box('iron', 0, high - .28, z, length, .28, .29);
    const bays = eiffel ? 90 : 48;
    const step = length / bays;
    for (let i = 0; i < bays; i++) {
      const x = -length / 2 + i * step;
      g.beam('iron', [x, low, z], [x + step, high - .2, z], .18);
      if (g.detail >= 1) g.beam('iron', [x + step, low, z], [x, high - .2, z], .15);
      g.box('iron', x, low, z, .21, high - low, .24);
    }
  }
  for (const x of eiffel ? series(9, -length * .4, length * .1) : series(4, -length * .3, length * .2)) {
    g.box('granite', x, 0, 0, eiffel ? 3.8 : 3.0, low, width * .82);
    g.box('granite', x, low - .68, 0, eiffel ? 4.5 : 3.8, .68, width * .96);
  }
  if (!eiffel) for (const end of [-1, 1]) {
    // Let the granite seat carry the deck end and the adjoining pavement.
    // The truss end uprights already close the railing on these seats.
    g.box('granite', end * (length / 2 - 1.2), 0, 0, 2.4, deck - .5, width);
  }
  parapet(g, 'iron', length, width, deck, .98, .16, eiffel);
}

export const BRIDGES = {
  'ponte-do-infante': (g, p, r) => archBridge(g, p, r.heightM, 'infante'),
  'ponte-maria-pia': (g, p, r) => archBridge(g, p, r.heightM, 'maria'),
  'ponte-sao-joao': (g, p, r) => concreteBridge(g, p, r.heightM, 'sao-joao'),
  'ponte-do-freixo': (g, p, r) => concreteBridge(g, p, r.heightM, 'freixo'),
  'ponte-eiffel-viana': (g, p, r) => trussBridge(g, p, r.heightM, 'eiffel'),
  'ponte-de-lima': limaBridge,
  'ponte-sao-goncalo': amaranteBridge,
  'ponte-de-trajano': (g, p) => gradedSpandrelBridge(g, p, 'ponte-de-trajano', Array(12).fill(6.7), 'granite'),
  'ponte-metalica-da-regua': (g, p, r) => trussBridge(g, p, r.heightM, 'regua'),
  'ponte-rodoviaria-da-regua': (g, p, r) => reguaArches(g, p, r.heightM),
};
