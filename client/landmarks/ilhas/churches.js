import { archCurve } from '../geometry.js';
import { cross, dressedArch, facade, openArch, ring } from '../icon-geometry.js';
import { emit, footprint } from './mesh.js';
import { MONTE_STAIR_DEPTH, monteStairRows } from './monte-stair.js';
import { grounding } from './w221-survey.js';

const STONE = 'basalt';
const WHITE = 'white';
const TILE = 'tile';
const LIME = 'sandstone';
const mix = (a, b, t) => a + (b - a) * t;
const pointBetween = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const range = (start, end) => [start, end];

function clip(points, axis, edge, sign) {
  const result = [];
  for (const [i, a] of points.entries()) {
    const b = points[(i + 1) % points.length];
    const da = sign * (a[axis] - edge), db = sign * (b[axis] - edge);
    if (da >= 0) result.push(a);
    if (da * db < 0) result.push(pointBetween(a, b, da / (da - db)));
  }
  return result;
}

function section(g, name, outline, xs, zs, base, eave, rise, roofAxis = 0, wall = WHITE, roof = TILE) {
  const clipped = clip(clip(clip(clip(outline, 0, xs[0], 1), 0, xs[1], -1),
    1, zs[0], 1), 1, zs[1], -1);
  const polygon = clipped.filter(([x, z], i) => {
    const [u, v] = clipped[(i + 1) % clipped.length];
    return Math.hypot(u - x, v - z) > 1e-6;
  });
  if (polygon.length < 3) return;
  const [x, z] = [0, 1].map(axis => polygon.map(point => point[axis]));
  const box = [Math.min(...x), Math.min(...z), Math.max(...x), Math.max(...z)];
  if (box[2] - box[0] < .02 || box[3] - box[1] < .02) return;
  const part = { role: name, x: 0, z: 0, box, rings: [polygon] };
  if (!name.startsWith('body:')) {
    footprint(g, part, wall, roof, base, eave, rise, roofAxis);
    g.group.children.at(-1).name = name;
    return;
  }
  const surfaces = new Map();
  footprint(g, part, wall, roof, base, eave, rise, roofAxis, surfaces);
  for (const [material, { positions, uvs }] of surfaces) {
    if (!g.bodySurfaces.has(material)) g.bodySurfaces.set(material, { positions: [], uvs: [], parts: [] });
    const batch = g.bodySurfaces.get(material);
    batch.parts.push({ name, start: batch.positions.length / 3, count: positions.length / 3 });
    batch.positions.push(...positions);
    batch.uvs.push(...uvs);
  }
}

const entire = range(-Infinity, Infinity);

export function finishChurchBody(g) {
  for (const [material, { positions, uvs, parts }] of g.bodySurfaces) {
    const mesh = emit(g, material, positions, uvs);
    mesh.name = 'body: shell';
    mesh.userData.geometryParts = parts;
  }
}

function rectangularPart(g, name, x, z, width, depth, base, eave, wall = WHITE, roof = null) {
  const a = x - width / 2, b = x + width / 2, c = z - depth / 2, d = z + depth / 2;
  section(g, name, [[a, d], [b, d], [b, c], [a, c]], entire, entire, base, eave, 0, 0, wall, roof);
}

function panel(g, name, face, material, outline, depth, thickness) {
  const a = face.point(0, 0, depth), b = face.point(0, 0, depth + 1);
  const mesh = g.profile(material, outline, a[2], thickness, Math.atan2(b[0] - a[0], b[2] - a[2]), a[0]);
  mesh.name = name;
}

function ledgedWindow(face, u, base, width, height, tier) {
  face.box(STONE, u, base, .06, width + .44, height + .33, .24);
  face.box(WHITE, u, base + .13, .18, width + .12, height + .10, .09);
  face.box(STONE, u, base + .18, .24, width, height, .05);
  if (tier === 0) {
    face.box(STONE, u, base + .19, .23, .09, height - .04, .07);
    face.box(STONE, u, base, .21, width + .47, .12, .36);
  }
}

function basaltArch(face, y, depth, width, spring, rise, trim, segments) {
  dressedArch(face, null, 'dark', { y, depth, width, spring, rise, trim, segments });
  const span = width + trim;
  const outline = [[-span / 2, y, depth], ...archCurve(span, rise + trim / 2, false, segments)
    .map(([x, h]) => [x, y + spring + h, depth]), [span / 2, y, depth]];
  for (let i = 1; i < outline.length; i++) {
    face.beam(STONE, outline[i - 1], outline[i], trim, trim);
  }
}

function outlinedGable(g, face, shape, tier, depth = .04) {
  panel(g, 'facade: gable', face, WHITE, shape, depth, .44);
  if (tier < 2) for (let i = 1; i < shape.length; i++) {
    const [a, b] = shape.slice(i - 1, i + 1);
    face.beam(STONE, [...a, depth + .25], [...b, depth + .25], .18, .19);
  }
}

function dial(g, face, height, radius, tier, depth = .07) {
  const outline = ring(0, 0, radius, tier === 0 ? 24 : 12);
  const a = face.point(0, height, depth + radius * .14 - .045), b = face.point(0, height, depth + 1);
  const key = 'clock:' + radius;
  if (!g.primitives.has(key)) {
    const geometry = g.extrude(outline, .09);
    geometry.name = 'clock: dial';
    g.primitives.set(key, geometry);
  }
  g.instance(WHITE, key, a, [1, 1, 1], Math.atan2(b[0] - a[0], b[2] - a[2]));
  face.profile(STONE, 0, height, depth, outline.map(([x, y]) => [x * 1.14, y * 1.14]), .12);
  // Keep the hands on the same dial geometry at all distances that show a clock.
  face.beam(STONE, [0, height, depth + .28], [-radius * .46, height + radius * .26, depth + .28], .075);
  face.beam(STONE, [0, height, depth + .28], [radius * .2, height + radius * .66, depth + .28], .055);
}

function towerFaces(g, x, z, w, d) {
  return [facade(g, x, z + d / 2), facade(g, x + w / 2, z, Math.PI / 2),
    facade(g, x, z - d / 2, Math.PI), facade(g, x - w / 2, z, -Math.PI / 2)];
}

function squareShaft(g, x, z, w, d, base, crown, ledges, tier, wall = WHITE) {
  rectangularPart(g, 'tower: shaft', x, z, w, d, base, crown, wall);
  for (const height of ledges) g.box(STONE, x, height, z, w + .24, .24, d + .24);
  if (tier < 2) for (const a of [-1, 1]) for (const b of [-1, 1]) {
    g.box(STONE, x + a * (w / 2 - .11), base, z + b * (d / 2 - .11), .39, crown - base, .39);
  }
  return towerFaces(g, x, z, w, d);
}

function cap(g, material, x, z, y, profile, sides) {
  g.lathe(material, x, y, z, profile, sides);
  g.group.children.at(-1).name = 'tower: cap';
}

function quad(positions, a, b, c, d) {
  positions.push(...a, ...b, ...c, ...a, ...c, ...d);
}

function surface(g, name, material, positions) {
  const uvs = [];
  for (let i = 0; i < positions.length; i += 3) uvs.push(
    (positions[i] + positions[i + 2] * .53) / 4, (positions[i + 2] + positions[i + 1]) / 4);
  const mesh = emit(g, material, positions, uvs);
  if (mesh) mesh.name = name;
  return mesh;
}

function topQuad(positions, a, b, c, d) {
  const yNormal = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  if (yNormal > 0) quad(positions, a, b, c, d);
  else quad(positions, d, c, b, a);
}

function heightAt(samples, axis, value) {
  const i = samples.findIndex(point => point[axis] >= value);
  if (i <= 0) return samples[i === -1 ? samples.length - 1 : 0][2];
  const a = samples[i - 1], b = samples[i];
  return mix(a[2], b[2], (value - a[axis]) / (b[axis] - a[axis]));
}

// The low outer course meets the sampled terrain. Its skirt also covers the baked ground offset.
function frontSteps(g, survey, west, run, risers, level, detailed) {
  const { frontM, anchorM } = survey;
  const surfacePoints = [], inlay = [];
  const point = ([x, z, ground], distance, height) =>
    [x - (west ? distance : 0), height, z + (west ? 0 : distance)];
  for (let i = 1; i < frontM.length; i++) {
    const a = frontM[i - 1], b = frontM[i];
    const low = p => p[2] - anchorM + .045;
    const top = p => Math.max(low(p), level(p));
    const skirt = west ? .85 : .30;
    quad(surfacePoints, point(b, run, low(b)), point(a, run, low(a)),
      point(a, run, low(a) - skirt), point(b, run, low(b) - skirt));
    for (let j = 0; j < risers; j++) {
      const start = run * (1 - j / risers), end = run * (1 - (j + 1) / risers);
      const height = p => mix(low(p), top(p), j / risers);
      // Inset limestone treads alternate across basalt risers. Keep the
      // central approach clear and follow each pair of terrain samples.
      const paving=risers>=3 && (west ? j===0 && i%2 : (i+j)%2 && j!==4)
        ? inlay : surfacePoints;
      topQuad(paving, point(a, start, height(a)), point(b, start, height(b)),
        point(b, end, height(b)), point(a, end, height(a)));
      const higher = p => mix(low(p), top(p), (j + 1) / risers);
      quad(surfacePoints, point(a, end, height(a)), point(b, end, height(b)),
        point(b, end, higher(b)), point(a, end, higher(a)));
    }
  }
  if(risers>=3 && detailed) {
    // Keep the passage axes open. The short posts sit in the outer
    // treads at interpolated elevations, on the same side of each riser.
    const stations=west ? [-12,-4,7,15] : [-12,-8.4,10.4,14];
    for(const u of stations) {
      const k=west ? 1 : 0;
      const i=frontM.findIndex(p=>p[k]>=u);
      const a=frontM[i-1], b=frontM[i];
      const p=pointBetween(a,b,(u-a[k])/(b[k]-a[k]));
      const foot=p[2]-anchorM;
      const section=(w,h)=>[[-1,1],[1,1],[1,-1],[-1,-1]].map(([x,z])=>{
        const q=point(p,run-.29,foot+h);
        return [q[0]+x*w,q[1],q[2]+z*w];
      });
      let base=section(.18,-.08);
      for(const [w,h,buffer] of [[.15,.59,surfacePoints],[.19,.67,inlay],[.11,.76,surfacePoints]]) {
        const cap=section(w,h);
        for(let j=0;j<4;j++) {
          const n=(j+1)%4;
          quad(buffer,base[j],base[n],cap[n],cap[j]);
        }
        base=cap;
      }
      topQuad(surfacePoints,...base);
    }
  }
  surface(g, 'front sill', STONE, surfacePoints);
  if(inlay.length) surface(g,'front sill',WHITE,inlay);
}

function galileeApproach(g, survey, axis, width, arcadeZ, sill, level) {
  const { frontM, anchorM } = survey;
  const [a, b] = [axis - width / 2, axis + width / 2];
  const stations = [a, ...frontM.map(([x]) => x).filter(x => x > a && x < b), b];
  const rows = stations.map(x => {
    const z = mix(frontM[0][1], frontM.at(-1)[1], (x - frontM[0][0]) / (frontM.at(-1)[0] - frontM[0][0]));
    const ground = heightAt(frontM, 0, x);
    return [[x, Math.max(ground - anchorM + .045, level([x, z, ground])), z],
      [x, sill + .005, arcadeZ - .18]];
  });
  const paving = [];
  for (let i = 1; i < rows.length; i++) {
    const [front, back] = rows[i - 1], [next, nextBack] = rows[i];
    topQuad(paving, front, next, nextBack, back);
  }
  surface(g, 'galilee: approach', STONE, paving);
}

function manuelinePortal(g, face, base, tier) {
  const aperture = { y: base, width: 3.35, spring: 3.8, rise: 1.55, trim: .29,
    segments: tier === 0 ? 18 : 8 };
  // Set the doors back behind the outer bands. The hefty jambs and mouldings cast their own shadows.
  face.box(LIME, 0, base, .09, 5.1, 5.85, .3);
  dressedArch(face, LIME, STONE, { ...aperture, depth: .41 });
  if (tier === 0) {
    for (let order = 0; order < 3; order++) {
      const span = 3.80 + order * .48, rise = 1.82 + order * .22;
      const depth = .48 - order * .075, spring = base + aperture.spring;
      const molding = [[-span / 2, base, depth],
        ...archCurve(span, rise, false, 18).map(([x, y]) => [x, spring + y, depth]),
        [span / 2, base, depth]];
      for (let i = 1; i < molding.length; i++) {
        face.beam(LIME, molding[i - 1], molding[i], .12 + order * .02, .10);
      }
    }
    for (const side of [-1, 1]) {
      const u = side * 2.45;
      face.box(LIME, u, base, .35, .50, .70, .52);
      for (let i = 0; i < 32; i++) {
        const helix = j => [u + .16 * Math.cos(j * Math.PI / 4), base + .65 + j * .13,
          .39 + .16 * Math.sin(j * Math.PI / 4)];
        face.beam(LIME, helix(i), helix(i + 1), .084, .084, true);
      }
      face.box(LIME, u, base + 4.77, .35, .49, .43, .46);
    }
  }
  panel(g, 'facade: main portal crown', face, LIME,
    [[-1.17, base + 5.65], [-.91, base + 6.63], [0, base + 7.24],
      [.91, base + 6.63], [1.17, base + 5.65]], .29, .45);
  for (const u of [-.47, .47]) {
    face.profile(LIME, u, base + 6, .57, [[-.31, .55], [.31, .55], [.27, .20],
      [0, 0], [-.27, .20]], .17);
  }
  if (tier === 0) {
    // Five escutcheons distinguish the royal shield from the patron's bundle of arrows.
    for (const [x, y] of [[0, 0], [-.15, 0], [.15, 0], [0, -.13], [0, .13]]) {
      face.box(LIME, -.47 + x, base + 6.31 + y, .69, .07, .10, .10);
    }
    for (const x of [-.10, 0, .10]) {
      const tip = [.47 + x * .40, base + 6.20, .70];
      face.beam(LIME, [.47 + x * 1.65, base + 6.48, .70], tip, .048);
      for (const side of [-.045, .045]) {
        face.beam(LIME, tip, [tip[0] + side, base + 6.26, .70], .032);
      }
    }
    face.box(LIME, .47, base + 6.31, .73, .22, .04, .08);
  }
}

export function sebastiaoMatriz(g, { parts: [main] }, entry, tier, ctx) {
  const survey = grounding[entry.id], { frontM, anchorM } = survey;
  const outline = main.rings[0], frontX = frontM[0][0], axis = 1.5;
  const front = facade(g, frontX + .02, axis, -Math.PI / 2);
  const base = Math.min(...frontM.map(p => p[2])) - anchorM - .50;
  const sill = heightAt(frontM, 1, axis) - anchorM + .17;
  const chancel = outline.filter(([x]) => x >= main.box[2] - .02);
  const north = Math.min(...chancel.map(([, z]) => z)) - .02;
  const south = Math.max(...chancel.map(([, z]) => z)) + .02;
  const join = Math.min(...outline.filter(([x, z]) => x > 0 && z > 0 && z <= south + .01).map(([x]) => x)) + .05;
  section(g, 'body: nave', outline, range(-Infinity, join), range(north, south), base, 15.7, 4.7, 1);
  section(g, 'body: chancel', outline, range(join, Infinity), range(north, south), base, 10.1, 2.7, 1, STONE);
  section(g, 'body: north aisle', outline, entire, range(-11.45, north), base, 11.5, 2.4, 1);
  section(g, 'body: south aisle', outline, entire, range(south, 10.77), base, 11.5, 2.4, 1);
  for (const [side, zs] of [['north', range(-Infinity, -11.45)], ['south', range(10.77, Infinity)]]) {
    for (const [wing, xs] of [['front', range(-Infinity, -7)], ['rear', range(-7, Infinity)]]) {
      section(g, 'body: ' + side + ' ' + wing + ' chapel', outline, xs, zs, base, 8.9, 2.0, 1);
    }
  }
  front.box(WHITE, -.78, base, -.22, 29.2, 14.76 - base, .39);
  outlinedGable(g, front, [[-7.9, 14.6], [-6.4, 15.4], [-4.7, 15.9], [-3.6, 18.1], [0, 20.25],
    [3.6, 18.1], [4.7, 15.9], [6.4, 15.4], [7.9, 14.6]], tier);
  cross(g, STONE, frontX, 20.2, axis, 1.0, .13, -Math.PI / 2);
  frontSteps(g, survey, true, 1.12, tier === 0 ? 3 : 1, p => p[2] - anchorM + .17, ctx?.settings?.quality!=='low');

  // The present tower is south of the west front's axis. Its earlier north-east predecessor was demolished.
  const tx = (outline[3][0] + outline[4][0]) / 2 - .55;
  const tz = (outline[3][1] + outline[5][1]) / 2;
  const faces = squareShaft(g, tx, tz, 6.65, 6.55, base, 22.8, [9.5, 16.9, 22.55], tier);
  const top = entry.heightM;
  g.box(STONE, tx, 22.8, tz, 4.6, 2.62, 4.6);
  cap(g, STONE, tx, tz, 25.40, [[3.09, 0], [2.78, .35], [2.31, 1.45],
    [1.58, 2.58], [.61, 3.18], [.54, 3.75], [0, 3.75]], 4);
  g.group.children.at(-1).rotation.y = Math.PI / 4;
  cross(g, STONE, tx, top - .85, tz, .85, .115);
  if (tier === 2) return;

  for (const face of faces) {
    for (const u of [-.97, .97]) dressedArch(face, STONE, STONE,
      { x: u, y: 17.45, width: 1.16, spring: 2.45, rise: .65, depth: .14, segments: 8 });
  }
  for (const face of towerFaces(g, tx, tz, 4.6, 4.6)) dial(g, face, 24.05, .72, tier);
  manuelinePortal(g, front, sill, tier);
  for (const u of [-8.0, 8.0]) {
    const y = heightAt(frontM, 1, axis + u) - anchorM + .17;
    dressedArch(front, STONE, STONE, { x: u, y, depth: .15, width: 2.24, spring: 2.95,
      rise: .58, trim: .38, segments: 8 });
    front.box(STONE, u, y + 3.56, .13, 3.16, .25, .48);
  }
  for (const u of [-12.9, -5.3, 5.3, 12.9]) {
    front.box(STONE, u, base, .06, .48, 14.1 - base, .41);
    ledgedWindow(front, u * .80, 8.35, 1.31, 2.55, tier);
  }
  front.box(STONE, -.55, 14.0, .09, 29.8, .27, .40);
  const rose = ring(0, 0, 2.0, tier === 0 ? 28 : 16);
  panel(g, 'facade: rose', front, STONE, rose.map(([x, y]) => [x, y + 12.15]), .18, .19);
  if (tier === 0) {
    front.profile(WHITE, 0, 12.15, .16, rose.map(([x, y]) => [x * 1.12, y * 1.12]), .13);
    for (const [x, y] of ring(0, 0, 1.8, 8)) front.beam(WHITE, [0, 12.15, .32], [x, 12.15 + y, .32], .085);
    front.profile(WHITE, 0, 12.15, .36, ring(0, 0, .26, 12), .13);
    const sideNorth = facade(g, -7.0, -11.49, Math.PI);
    const sideSouth = facade(g, -7.5, 10.83);
    for (const [face, stone] of [[sideNorth, STONE], [sideSouth, LIME]]) {
      dressedArch(face, stone, STONE, { y: -.3, depth: .12, width: 2.40, spring: 2.65,
        rise: 1.2, trim: .32, pointed: true, segments: 10 });
    }
  }
}

export function angraCathedral(g, { parts: [main] }, entry, tier, ctx) {
  const survey = grounding[entry.id], { frontM, anchorM } = survey;
  const a = frontM[0], b = frontM.at(-1), axis = (a[0] + b[0]) / 2;
  const frontZ = (a[1] + b[1]) / 2;
  const outline = main.rings[0];
  const base = Math.min(...frontM.map(p => p[2])) - anchorM - .45;
  const sill = heightAt(frontM, 0, axis) - anchorM + .20;
  const arcadeZ = frontZ - .43, backZ = arcadeZ - 3.65;
  const rear = Math.min(...outline.filter(([x]) => x < a[0] - .4 && x > main.box[0] + .4).map(([x]) => x));
  section(g, 'body: nave', outline, range(axis - 7.9, axis + 7.9), range(-Infinity, backZ), base, 17.0, 5.3);
  section(g, 'body: east aisle', outline, range(axis + 7.9, Infinity), range(-Infinity, backZ), base, 12.2, 2.8);
  section(g, 'body: west aisle', outline, range(rear, axis - 7.9), range(-Infinity, backZ), base, 12.3, 2.5);
  section(g, 'body: west rear block', outline, range(-Infinity, rear), range(-Infinity, backZ), base, 8.5, 2.0);
  const width = 6.9, depth = 7.3, towerOffset = (b[0] - a[0] - width) / 2 - .23;
  for (const side of [-1, 1]) {
    const x = axis + side * towerOffset, z = frontZ - depth / 2 - .27;
    const faces = squareShaft(g, x, z, width, depth, base, 24.2, [6.6, 13.6, 18.6, 23.88], tier);
    cap(g, 'azulejo', x, z, 24.2, [[3.55, 0], [3.48, .44], [2.67, 1.73],
      [1.91, 4.83], [.95, 6.65], [.43, 7.55], [0, 7.55]], 8);
    cross(g, STONE, x, entry.heightM - 1.28, z, 1.28, .15);
    if (tier < 2) for (const face of faces) {
      dressedArch(face, STONE, STONE, { y: 14.45, width: 2.34, spring: 2.15, rise: 1.17, depth: .16 });
      for (const u of [-1.63, 0, 1.63]) dressedArch(face, STONE, STONE,
        { x: u, y: 19.35, width: 1.0, spring: 2.02, rise: .50, depth: .16, segments: 6 });
    }
  }
  const bay = (towerOffset * 2 - width) / 3;
  const face = facade(g, axis, arcadeZ);
  const top = 7.65, spring = sill + 3.30, span = bay - 1.20;
  rectangularPart(g, 'body: galilee upper wall', axis, (arcadeZ + backZ) / 2,
    bay * 3, arcadeZ - backZ + .44, top, 14.2, WHITE, TILE);
  rectangularPart(g, 'body: galilee landing', axis, (arcadeZ - .18 + backZ) / 2,
    bay * 3, arcadeZ - .18 - backZ, sill - .45, sill, STONE, STONE);
  if (tier < 2) {
    for (let i = 0; i < 4; i++) {
      const u = (i - 1.5) * bay;
      face.box(STONE, u, sill, 0, 1.20, spring - sill, .66);
      face.box(STONE, u, spring - .26, .08, 1.26, .26, .83);
    }
    for (const u of [-bay, 0, bay]) {
      openArch(face, WHITE, { x: u, y: spring, width: span, rise: span / 2,
        bay, top: top - spring + .02, thickness: .56, segments: tier === 0 ? 16 : 8 });
      const arch = archCurve(span, span / 2, false, tier === 0 ? 16 : 8);
      const rim = arch.map(([x, y]) => [u + x, spring + y, .34]);
      for (let i = 1; i < rim.length; i++) face.beam(STONE, rim[i - 1], rim[i], .27, .28);
      face.box(STONE, u, sill, backZ - arcadeZ + .05, span, 5.0, .26);
      ledgedWindow(face, u, 9.0, 1.67, 2.7, tier);
    }
    for (const u of [-1.48, -.51, .51, 1.48]) face.box(STONE, u * bay, 8.3, .11, .65, .21, .22);
    face.box(STONE, 0, 7.66, .15, bay * 3, .29, .65);
  } else face.box(WHITE, 0, sill, -.14, bay * 3, top - sill + .05, .40);
  const crown = facade(g, axis, arcadeZ - .31);
  const w = bay * 1.52;
  outlinedGable(g, crown, [[-w, 13.95], [-w * .68, 15.28], [-w * .49, 18.35],
    [-w * .23, 19.8], [w * .23, 19.8], [w * .49, 18.35], [w * .68, 15.28], [w, 13.95]], tier);
  if (tier < 2) {
    dial(g, crown, 17.65, 1.10, tier, .30);
    for (const u of [-.90, 0, .90]) crown.box(STONE, u, 19.75, .02, .26, 1.63, .78);
    for (const u of [-.45, .45]) {
      openArch(crown, STONE, { x: u, y: 21.05, width: .62, rise: .31, bay: .9, top: .68, thickness: .76 });
      g.cylinder(STONE, axis + u, 20.25, arcadeZ - .29, .23, .55, 8, .52);
    }
    crown.box(STONE, 0, 21.73, .02, 2.27, .20, 1.0);
  }
  cross(g, STONE, axis, 21.88, arcadeZ - .29, .85, .13);
  const entranceGrade = p => Math.min(p[2] - anchorM + .20, sill);
  frontSteps(g, survey, false, 2.15, tier === 0 ? 5 : 2, entranceGrade, ctx?.settings?.quality!=='low');
  galileeApproach(g, survey, axis, bay * 3, arcadeZ, sill, entranceGrade);
}

// The adro shares the stair's vertex-colour material. Split the paving
// cells themselves so there is no second surface to flicker on the slope.
function adroSurface(g, name, rows, detailed) {
  const dark=[],light=[],glass=[];
  for(let i=1;i<rows.length;i++) {
    for(let j=1;j<rows[i].length;j++) {
      const a=rows[i-1][j-1], b=rows[i-1][j], c=rows[i][j], d=rows[i][j-1];
      if(i===rows.length-1 || j===1 || j===rows[i].length-1) {
        topQuad(dark,a,b,c,d);
      } else if(!detailed) {
        topQuad((i+j)%2 ? light : dark,a,b,c,d);
      } else {
        const p=pointBetween(a,b,.5), q=pointBetween(b,c,.5);
        const r=pointBetween(c,d,.5), s=pointBetween(d,a,.5);
        topQuad(dark,p,q,r,s);
        light.push(...a,...s,...p,...b,...p,...q,...c,...q,...r,...d,...r,...s);
      }
    }
  }
  if(detailed) {
    // Two pairs of square lanterns stand just inside the basalt coping.
    // Pale glass uses colour only, without introducing any scene lights.
    for(const i of [2,5]) for(const side of [-1,1]) {
      const [x,y,z]=side<0 ? rows[i][0] : rows[i].at(-1);
      const corners=(w,h)=>[[-1,1],[1,1],[1,-1],[-1,-1]].map(([u,v])=>
        [x-side*.54+u*w,y+h,z+v*w]);
      let lower=corners(.21,-.19);
      for(const [w,h,buffer] of [[.21,.86,dark],[.065,.97,dark],[.065,2.52,dark],
        [.23,2.62,dark],[.26,3.09,glass],[.30,3.13,dark],[.045,3.37,dark]]) {
        const upper=corners(w,h);
        for(let j=0;j<4;j++) {
          const k=(j+1)%4;
          quad(buffer,lower[j],lower[k],upper[k],upper[j]);
        }
        lower=upper;
      }
      topQuad(dark,...lower);
    }
  }
  const mesh=surface(g,name,'stairStone',dark.concat(light,glass));
  const colors=[];
  for(const [vertices,rgb] of [[dark,[.055,.052,.049]],[light,[.78,.74,.66]],[glass,[1,.84,.48]]])
    for(let i=0;i<vertices.length;i+=3) colors.push(...rgb);
  mesh.geometry.setAttribute('color',new g.THREE.Float32BufferAttribute(colors,3));
}

function walkingSurface(g, name, rows, depth, stair = false, paving = false) {
  const deck = [], walls = [], risers = [], nosings = [];
  for (let i = 1; i < rows.length; i++) {
    const previous = rows[i - 1], current = rows[i];
    const a = previous[0], b = previous.at(-1), c = current[0], d = current.at(-1);
    const riser = Math.abs(a[2] - c[2]) < 1e-5;
    if (riser) {
      // Stair rows run uphill toward -Z, so exposed risers face +Z.
      quad(stair ? risers : deck, a, b, d, c);
      continue;
    }
    if(!paving) for (let j = 1; j < current.length; j++) {
      topQuad(deck, previous[j - 1], previous[j], current[j], current[j - 1]);
    }
    if (stair && i > 1 && a[1] > rows[i - 2][0][1] && Math.abs(a[2] - rows[i - 2][0][2]) < 1e-5) {
      const raised = ([x, y, z]) => [x, y + .004, z];
      const edge = Math.min(.25, .095 / Math.abs(a[2] - c[2]));
      const front = p => [p[0], p[1] + .004, p[2] + .024];
      const drip = p => [p[0], p[1] - .043, p[2] + .018];
      topQuad(nosings, front(a), front(b), raised(pointBetween(b, d, edge)), raised(pointBetween(a, c, edge)));
      quad(nosings, drip(a), drip(b), front(b), front(a));
    }
    const bottom = ([x, h, z]) => [x, h - depth, z];
    if (a[2] > c[2]) {
      quad(walls, a, c, bottom(c), bottom(a));
      quad(walls, d, b, bottom(b), bottom(d));
    } else {
      quad(walls, c, a, bottom(a), bottom(c));
      quad(walls, b, d, bottom(d), bottom(b));
    }
  }
  if (stair) {
    const mesh = surface(g, name + ': walk', 'stairStone', deck.concat(risers, nosings));
    const colors = new Float32Array(deck.length + risers.length + nosings.length);
    // Linear RGB for worn tread stone, darker risers and polished nosings.
    let offset = 0;
    for (const [positions, color] of [
      [deck, [.36, .34, .31]], [risers, [.16, .15, .14]], [nosings, [.55, .51, .45]],
    ]) {
      for (let i = 0; i < positions.length; i += 3, offset += 3) colors.set(color, offset);
    }
    mesh.geometry.setAttribute('color', new g.THREE.Float32BufferAttribute(colors, 3));
  } else if(paving) {
    adroSurface(g,name + ': walk',rows,paving==='diamond');
  } else {
    surface(g, name + ': walk', STONE, deck);
  }
  surface(g, name + ': skirt', STONE, walls);
}

function parapets(g, name, rows, height) {
  const rails = [];
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1][0], b = rows[i - 1].at(-1);
    const c = rows[i][0], d = rows[i].at(-1);
    for (const [p, q, sign] of [[a, c, 1], [b, d, -1]]) {
      const lip = ([x, h, z]) => [x + .27 * sign, h, z];
      const raised = ([x, h, z]) => [x, h + height, z];
      topQuad(rails, raised(p), raised(q), raised(lip(q)), raised(lip(p)));
      const outside = [p, q, raised(q), raised(p)], inside = [lip(q), lip(p), raised(lip(p)), raised(lip(q))];
      if ((a[2] > c[2]) === (sign > 0)) { outside.reverse(); inside.reverse(); }
      quad(rails, ...outside);
      quad(rails, ...inside);
    }
  }
  surface(g, name + ': parapet', STONE, rails);
}

export function monteChurch(g, { parts: [main] }, entry, tier, ctx) {
  const survey = grounding[entry.id], { anchorM, frontM, adroM } = survey;
  const a = frontM[0], b = frontM.at(-1), axis = (a[0] + b[0]) / 2, frontZ = (a[1] + b[1]) / 2;
  const sill = heightAt(frontM, 0, axis) - anchorM + .08;
  const base = Math.min(...frontM.map(p => p[2])) - anchorM - .45;
  const face = facade(g, axis, frontZ + .05);
  const outline = main.rings[0];
  const chancelEnd = Math.min(...outline.filter(([x]) => x <= main.box[0] + .02).map(([, z]) => z)) - .03;
  section(g, 'body: nave', outline, entire, range(chancelEnd, Infinity), base, 10.8, 3.25);
  section(g, 'body: chancel', outline, entire, range(-Infinity, chancelEnd), base, 7.85, 2.55);
  for (const side of [-1, 1]) {
    const x = axis + 5.04 * side, w = 3.95, z = frontZ - 2.19, d = 4.09;
    const faces = squareShaft(g, x, z, w, d, base, 17.9, [6.8, 11.3, 16.85, 17.68], tier);
    cap(g, STONE, x, z, 17.90, [[2.24, 0], [1.95, .28], [1.57, 1.14], [.83, 2.35], [.42, 2.66], [0, 2.66]], 8);
    g.cylinder(STONE, x, 20.5, z, .35, .55, 8, .48);
    cross(g, STONE, x, entry.heightM - 1.0, z, 1.0, .11);
    if (tier < 2) {
      for (const wall of faces) dressedArch(wall, STONE, 'dark',
        { y: 12.1, depth: .14, width: 1.65, spring: 2.75, rise: .76, segments: 8 });
      if (side === 1) dial(g, faces[0], 15.5, .76, tier, .22);
    }
  }
  outlinedGable(g, face, [[-3.1, 10.55], [-2.30, 11.29], [-1.65, 12.80], [-.95, 13.28],
    [0, 13.62], [.95, 13.28], [1.65, 12.80], [2.30, 11.29], [3.1, 10.55]], tier);
  cross(g, STONE, axis, 13.53, frontZ + .08, .86, .11);
  if (tier < 2) {
    for (const x of [-3.3, 3.3]) face.box(STONE, x, base, .12, .37, 10.7 - base, .44);
    face.box(STONE, 0, 10.53, .16, 6.95, .27, .54);
    basaltArch(face, sill, .19, 2.30, 2.65, .77, .29, tier === 0 ? 14 : 8);
    basaltArch(face, 4.35, .16, 1.97, 2.52, .85, .24, tier === 0 ? 14 : 8);
    face.box(STONE, 0, 4.24, .27, 2.51, .18, .46);
    if (tier === 0) {
      face.box(STONE, 0, 5.23, .31, .11, 1.84, .10);
      basaltArch(face, 9.06, .16, .70, .75, .34, .14, 8);
      g.ball(WHITE, axis, 9.74, frontZ + .30, .15, .17, .14);
      g.cylinder(WHITE, axis, 9.14, frontZ + .30, .24, .51, 8, .47);
    }
  }
  const rows = monteStairRows(tier < 2 ? 0 : tier);
  const [left, right] = rows[0];
  const forecourt = adroM.map(([, z, elevation], i) => {
    const t = (z - frontZ) / (left[2] - frontZ);
    const y = elevation - anchorM + mix(.08, left[1] - (adroM.at(-1)[2] - anchorM), t);
    return frontM.map(([x, front, h]) => {
      const u = (x - a[0]) / (b[0] - a[0]);
      return [mix(x, mix(left[0], right[0], u), t), y + (1 - t) * (h - adroM[0][2]), z + (front - frontZ) * (1 - t)];
    });
  });
  const detailed=!tier && !['low','medium'].includes(ctx?.settings?.quality);
  walkingSurface(g, 'adro', forecourt, .67, false, detailed ? 'diamond' : tier<2 && 'check');
  walkingSurface(g, 'stair', rows.reverse(), MONTE_STAIR_DEPTH, true);
  if (tier < 2) {
    parapets(g, 'adro', forecourt, .77);
    parapets(g, 'stair', monteStairRows(2).reverse(), .64);
  }
}
