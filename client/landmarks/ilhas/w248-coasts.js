import { ModelBuilder, archCurve } from '../geometry.js';
import { hash32, mulberry32 } from '../../../shared/hash.js';
import { footprint, insideRing, pathSegments } from './mesh.js';
import { emitSurface, heightOn, offsetLine, polygonSurface, quad, rail, rim, surface, triangle } from './w248-surfaces.js';

function ledge(out, x, z, y, radius, height, random, sides) {
  const toe = [], shoulder = [], top = [];
  for (let i = 0; i < sides; i++) {
    const angle = 2 * Math.PI * i / sides;
    const r = radius * (.74 + random() * .45);
    const dx = Math.cos(angle) * r, dz = Math.sin(angle) * r;
    toe.push([x + dx, y - .38, z + dz]);
    shoulder.push([x + dx * .92, y + height * (.36 + random() * .29), z + dz * .92]);
    top.push([x + dx * .54, y + height * (.83 + random() * .17), z + dz * .54]);
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    quad(out, toe[i], shoulder[i], shoulder[j], toe[j]);
    quad(out, shoulder[i], top[i], top[j], shoulder[j]);
    triangle(out, [x, y + height * .9, z], top[j], top[i]);
  }
}

export function biscoitos(g, { parts }, entry, tier) {
  const decks = surface(), pools = surface(), rock = surface(), flat = () => .22;
  for (const role of ['westDeck', 'southDeck', 'eastDeck']) {
    const top = (x, z) => heightOn(parts.grids[role], x, z) + .13;
    polygonSurface(decks, parts[role].rings, top, [4, 7, 19][tier]);
    rim(decks, parts[role].rings[0], top, (x, z) => top(x, z) - .30);
  }
  for (const pool of parts.pools) polygonSurface(pools, [pool], flat);

  const random = mulberry32(hash32(1089640564));
  const deckRings = ['westDeck', 'southDeck', 'eastDeck'].map(role => parts[role].rings[0]);
  for (const edge of parts.rockEdges) {
    pathSegments(edge, [2.4, 4.5, 13][tier], (a, b) => {
      const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
      if (deckRings.some(ring => insideRing(x, z, ring))) return;
      const radius = 1.10 + random() * 1.00;
      const y = Math.max(.02, Math.min(.95, (a[2] + b[2]) / 2));
      ledge(rock, x, z, y, radius, .4 + random() * 1.0, random, tier === 0 ? 6 : 5);
    });
  }

  const walkway = parts.walkway.line.map(([x, z, y]) => [x, z, Math.max(.42, y + .14)]);
  const left = offsetLine(walkway, .83, 0), right = offsetLine(walkway, -.83, 0);
  quad(decks, right[0], left[0], left[1], right[1]);
  const border = [...left, ...right.slice().reverse()];
  for (let i = 0; i < border.length; i++) {
    const a = border[i], b = border[(i + 1) % border.length];
    quad(decks, b, a, [a[0], a[1] - .23, a[2]], [b[0], b[1] - .23, b[2]]);
  }
  rail(g, 'iron', left, 1, tier === 0 ? 1.8 : 3.8, tier === 0);
  rail(g, 'iron', right, 1, tier === 0 ? 1.8 : 3.8, tier === 0);
  if (tier < 2) {
    for (const role of ['westSteps', 'eastSteps', 'centreSteps']) {
      rail(g, 'iron', offsetLine(parts[role].line, .66, .16), .91, 2.2, tier === 0);
    }
    for (const [x, z, y] of parts.ladders) {
      const top = Math.max(.8, y + .82), bottom = -.52;
      for (const dx of [-.24, .24]) {
        g.beam('iron', [x + dx, bottom, z], [x + dx, top, z], .064);
        g.beam('iron', [x + dx, top, z], [x + dx, top, z + .34], .064);
      }
      for (let h = bottom + .2; h < top - .22; h += tier === 0 ? .27 : .45) {
        g.beam('iron', [x - .24, h, z], [x + .24, h, z], .055);
      }
    }
  }
  emitSurface(g, 'concrete', decks, 'Biscoitos concrete paths');
  emitSurface(g, 'water', pools, 'Biscoitos sheltered tidal pools');
  emitSurface(g, 'basalt', rock, 'Biscoitos lava ledges');
}

export function machicoBay(g, { parts }, entry, tier) {
  // The imported sand sits inland of the swash. The native beach still
  // owns the wet shoreline, geometry below the tide and walking grade.
  const rock = surface(), crown = surface();
  const beach = surface(), sand = surface();
  polygonSurface(beach, parts.beach.rings, (x, z) => heightOn(parts.grids.beach, x, z), [7, 11, 17][tier]);
  const vertices = beach.positions;
  for (let i = 0; i < vertices.length; i += 9) {
    const face = [0, 3, 6].map(j => vertices.slice(i + j, i + j + 3));
    const dry = [];
    for (let j = 0; j < 3; j++) {
      const a = face[j], b = face[(j + 1) % 3];
      if (a[1] >= .48) dry.push(a);
      if ((a[1] >= .48) === (b[1] >= .48)) continue;
      const t = (.48 - a[1]) / (b[1] - a[1]);
      dry.push([a[0] + (b[0] - a[0]) * t, .48, a[2] + (b[2] - a[2]) * t]);
    }
    for (let j = 1; j + 1 < dry.length; j++) {
      triangle(sand, ...[dry[0], dry[j], dry[j + 1]].map(([x, y, z]) => [x, y + .09, z]));
    }
  }
  const sandMesh = emitSurface(g, 'slipway', sand, 'Banda d’Além golden dry sand');
  if (sandMesh) sandMesh.userData.terrainSurface = true;
  for (const [index, role] of ['groyne', 'breakwater'].entries()) {
    const { rings, id } = parts[role];
    const top = (x, z) => Math.max(index === 0 ? .65 : .55, heightOn(parts.grids[role], x, z) + .20);
    polygonSurface(crown, rings, top, [7, 11, 19][tier]);
    rim(rock, rings[0], top, () => -.70);
    if (tier < 2) {
      const random = mulberry32(hash32(id));
      pathSegments([...rings[0], rings[0][0]], tier === 0 ? 3.7 : 6.7, (a, b) => {
        const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
        const radius = .72 + random() * .68;
        ledge(rock, x, z, top(x, z) - .50, radius, .56 + random() * .34, random, tier === 0 ? 6 : 5);
      });
    }
  }
  emitSurface(g, 'basalt', rock, 'Machico basalt armour');
  emitSurface(g, 'concrete', crown, 'Machico mapped breakwater crests');
}

function façade(g, a, b, name) {
  const face = new ModelBuilder(g.THREE, g.materials, name);
  face.group.position.set((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2);
  face.group.rotation.y = Math.atan2(a[1] - b[1], b[0] - a[0]);
  return face;
}

function door(g, stone, z, width, spring, rise, tier, pointed = false) {
  const outline = [[-width / 2, .03], ...archCurve(width, rise, pointed, tier ? 6 : 12)
    .map(([x, y]) => [x, y + spring]), [width / 2, .03]];
  g.profile('dark', outline, z, .065).name = 'Recessed doorway';
  g.chain(stone, outline.map(([x, y]) => [x, y, z + .07]), tier ? .22 : .17);
  if (tier === 0) g.chain(stone, outline.map(([x, y]) => [x * 1.15, y * 1.07, z + .04]), .14);
}

export function machicoChapel(g, { parts: { chapel } }, entry, tier) {
  const ring = chapel.rings[0];
  const box = [-11.19, -6.10, 11.86, 5.87];
  footprint(g, { ...chapel, box, x: 0, z: 0 }, 'white', 'tile', chapel.foot, 6.3, 2.85, 1);
  g.group.children[0].name = 'Surveyed chapel walls';
  const frame = façade(g, ring[0], ring[1], 'West gable and basalt doorway');
  const span = Math.hypot(ring[0][0] - ring[1][0], ring[0][1] - ring[1][1]);
  door(frame, 'basalt', .10, 1.95, 2.12, .98, tier, true);
  frame.profile('dark', Array.from({ length: tier ? 10 : 18 }, (_, i) => {
    const a = i * 2 * Math.PI / (tier ? 10 : 18);
    return [.54 * Math.cos(a), 5.12 + .54 * Math.sin(a)];
  }), .10, .09).name = 'Round glazed oculus';
  frame.box('basalt', 0, 9.10, .02, .13, .50, .14);
  frame.box('basalt', 0, 9.35, .02, .40, .12, .14);
  if (tier < 2) {
    for (const x of [-span * .47, span * .47]) frame.box('basalt', x, -.10, .04, .29, 6.43, .22);
    frame.box('basalt', 0, -.09, .29, 2.55, .19, .65);
  }
  g.group.add(frame.finish());
}

export function machicoFort(g, { parts: { fort } }, entry, tier) {
  const ring = fort.rings[0], inner = ring.map(([x, z]) => [x * .91, z * .91]);
  const enclosure = surface(), terrace = surface(), trim = surface();
  const platform = 3.55, wall = 4.62;
  rim(enclosure, ring, () => wall, () => fort.foot);
  rim(enclosure, [...inner].reverse(), () => wall, () => platform);
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    const at = ([x, z]) => [x, wall, z];
    quad(trim, at(ring[i]), at(ring[j]), at(inner[j]), at(inner[i]));
  }
  polygonSurface(terrace, [inner], () => platform);
  emitSurface(g, 'white', enclosure, 'Triangular fort walls');
  emitSurface(g, 'concrete', terrace, 'Fort terreplein');
  emitSurface(g, 'ochre', trim, 'Yellow wall coping');

  const gate = façade(g, ring[5], ring[6], 'Landward arms gate');
  door(gate, 'ochre', .16, 1.95, 1.90, .95, tier);
  gate.box('ochre', 0, 3.18, .16, 3.07, .19, .39);
  gate.profile('ochre', [[-1.42, 3.34], [0, 4.11], [1.42, 3.34]], .13, .29);
  gate.box('white', 0, 3.35, .32, .47, .36, .12);
  g.group.add(gate.finish());
  if (tier < 2) {
    g.chain('ochre', [...ring, ring[0]].map(([x, z]) => [x, wall - .35, z]), .17);
    const merlons = [...inner, inner[0]];
    pathSegments(merlons, tier ? 4.7 : 2.55, (a, b) => {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < .75) return;
      g.box('white', (a[0] + b[0]) / 2, wall, (a[1] + b[1]) / 2,
        Math.min(length * .51, 1.45), .52, .55, Math.atan2(a[1] - b[1], b[0] - a[0]));
    });
  }
  // The two small ranges are documented inside the mapped enclosure.
  for (const [x, z] of [[-1.5, -3.2], [4.1, -10.0]]) {
    g.box('white', x, platform, z, 5.0, 2.38, 3.45);
    g.box('tile', x, platform + 2.38, z, 5.20, .42, 3.65);
  }
}
