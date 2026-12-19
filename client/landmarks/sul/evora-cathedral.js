import { cathedralShell } from './w345-r20.js';
import { hipRoof, series } from '../geometry.js';
import { clock, dressedArch, facade, openArch, outerWalls, parapet, ring } from '../icon-geometry.js';
import { cross, outline } from './structures.js';

const STONE = 'evoraAshlar';
const DARK = 'dark';
const AXIS = -13.6;
const PORCH_FRONT = 34.8;
const NAVE_FRONT = 27.5;
const CROSSING = -10.6;

function nameMesh(mesh, name) {
  mesh.name = name;
  return mesh;
}

function roseWindow(g, name, x, y, z, yaw, radius, tier, petals) {
  const { THREE } = g;
  const outline = ring(0, 0, radius, tier === 0 ? 48 : 24);
  const toPoints = coords => coords.map(([u, v]) => new THREE.Vector2(u, v));
  const wall = facade(g, x, z, yaw);
  wall.profile(DARK, 0, y, .06, outline, .06);
  if (tier === 2) return;

  const shape = new THREE.Shape(toPoints(outline));
  shape.closePath();
  const opening = points => {
    const hole = new THREE.Path(toPoints(points));
    hole.closePath();
    shape.holes.push(hole);
  };
  const lobes = tier === 0 ? 24 : 12;
  const centre = series(lobes, 0, 2 * Math.PI / lobes).map(angle => {
    const r = radius * (.15 + .038 * Math.cos(angle * 4));
    return [r * Math.sin(angle), r * Math.cos(angle)];
  });
  opening(centre);
  const width = Math.min(.18, .13 * 12 / petals);
  const petal = [[0, .24], [-width * .53, .36], [-width * .92, .53], [-width, .68],
    [-width * .64, .77], [0, .84], [width * .64, .77], [width, .68],
    [width * .92, .53], [width * .53, .36]];
  const profile = tier === 0 ? petal : petal.filter((_, i) => [0, 2, 3, 5, 7, 8].includes(i));
  for (const angle of series(petals, Math.PI / petals, 2 * Math.PI / petals)) {
    const c = Math.cos(angle), s = Math.sin(angle);
    opening(profile.map(([u, v]) => [radius * (u * c + v * s), radius * (v * c - u * s)]));
  }
  const tracery = new THREE.ExtrudeGeometry(shape, { depth: .18, bevelEnabled: false });
  const mesh = nameMesh(g.mesh(STONE, tracery), `rose: ${name} tracery`);
  mesh.position.set(...wall.point(0, y, .11));
  mesh.rotation.y = yaw;
  nameMesh(g.profile(STONE, outline.map(([u, v]) => [u * 1.075, y + v * 1.075]),
    z + .01 * Math.cos(yaw), .09, yaw, x + .01 * Math.sin(yaw)), `rose: ${name} frame`);
}

function westPorch(g, tier) {
  const arch = facade(g, AXIS, PORCH_FRONT);
  const back = facade(g, AXIS, NAVE_FRONT + .16);
  const width = 8.15, spring = 3.38, rise = 4.0, top = 9.9;
  const segments = tier === 0 ? 14 : 8;
  arch.box(STONE, 0, top - .38, -3.1, width + .28, .62, 7.12);
  openArch(arch, STONE, { y: spring, width: 6.72, rise, bay: width,
    top: top - spring, thickness: .85, pointed: true, segments });
  for (const side of [-1, 1]) arch.box(STONE, side * 3.77, -1.7, 0, .9, spring + 1.72, .85);
  arch.box(STONE, 0, -1.37, -2.95, 8.38, .32, 7.35);
  if (tier < 2) {
    // The Apostolado stands against the receding jambs of the inner portal.
    const archivolts = tier === 0 ? 4 : 2;
    for (let i = 0; i < archivolts; i++) {
      const t = i / (archivolts - 1);
      dressedArch(back, STONE, i === 0 ? DARK : null, { y: -1.04, width: 4.24 + 1.58 * t,
        spring: 3.55, rise: 2.96 + .77 * t, depth: .28 + .56 * t,
        trim: .18, pointed: true, segments });
    }
    const count = tier === 0 ? 6 : 0;
    for (const side of [-1, 1]) for (let i = 0; i < count; i++) {
      const t = i / (count - 1), x = AXIS + side * (2.11 + 1.06 * t), z = NAVE_FRONT + .48 + 1.28 * t;
      g.cylinder('marble', x, .30, z, .19, 1.36, 6, .69);
      g.cylinder('marble', x, 1.64, z, .15, .31, 6, .76);
    }
  }

  // The documented west opening is a traceried janelão. The roses face the transept ends.
  dressedArch(back, STONE, DARK, { y: 12.35, width: 5.62, spring: 5.18, rise: 3.27,
    depth: .30, trim: .24, pointed: true, segments });
  if (tier < 2) {
    for (const u of [-.90, .90]) back.box(STONE, u, 12.38, .32, .20, 6.09, .27);
    for (const u of [-1.80, 0, 1.80]) dressedArch(back, STONE, null,
      { x: u, y: 16.65, width: 1.52, spring: 1.03, rise: 1.31,
        depth: .33, trim: .15, pointed: true, segments: 8 });
  }
}

function westTower(g, main, north, tier) {
  const indices = north ? [40, 41, 42, 43] : [45, 46, 48, 49];
  const footprint = indices.map(i => main.rings[0][i]);
  const x = footprint.reduce((sum, p) => sum + p[0], 0) / 4;
  const z = footprint.reduce((sum, p) => sum + p[1], 0) / 4;
  const gallery = north ? 22.7 : 24.9;
  const cornice = north ? 29.8 : 32.2;
  outline(g, STONE, { rings: [footprint] }, -2.95, gallery + 2.95);
  const walls = outerWalls(g, footprint);
  for (const wall of walls) {
    const bays = north ? 2 : 3;
    const w = wall.width / bays;
    const spring = gallery + (north ? 3.9 : 2.8);
    if (tier === 2) wall.box(STONE, 0, gallery, 0, wall.width, cornice - gallery, .68);
    else for (let i = 0; i < bays; i++) {
      const u = (i - (bays - 1) / 2) * w, opening = north ? 2.02 : 1.61;
      wall.box(STONE, u - w / 2 + (w - opening) / 4, gallery, 0,
        (w - opening) / 2 + .02, spring - gallery, .68);
      wall.box(STONE, u + w / 2 - (w - opening) / 4, gallery, 0,
        (w - opening) / 2 + .02, spring - gallery, .68);
      openArch(wall, STONE, { x: u, y: spring, width: opening, rise: opening * .55,
        bay: north ? 4.26 : 3.36, top: cornice - spring, thickness: .68, pointed: true, segments: 8 });
    }
    parapet(wall, STONE, cornice, tier === 2 ? 2.3 : 1.71, .72);
  }
  const spire = north ? [[3.52, 0], [3.36, 1.20], [2.4, 4.05], [1.32, 7.24], [0, 10.1]]
    : [[2.88, 0], [2.83, .67], [1.59, 2.19], [.61, 4.82], [0, 6.4]];
  g.lathe(north ? 'tile' : STONE, x, cornice + .18, z - (north ? 0 : .46), spire, tier === 2 ? 8 : 12);
  if (!north && tier < 2) clock(facade(g, x, 35.46), 'marble', DARK, 'marble',
    { y: 20.25, radius: .92, depth: .15, detail: tier });
}

function roofBatch(g) {
  const { THREE } = g;
  const positions = [], uvs = [];
  for (const mesh of g.group.children.slice()) {
    if (mesh.material !== g.materials.tile) continue;
    positions.push(...mesh.geometry.attributes.position.array);
    uvs.push(...mesh.geometry.attributes.uv.array);
    g.group.remove(mesh);
    mesh.geometry.dispose();
  }
  const roofs = new THREE.BufferGeometry();
  roofs.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  roofs.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  roofs.computeVertexNormals();
  nameMesh(g.mesh('tile', roofs), 'main roofs');
}

function pinnacle(g, x, y, z, radius, height, detailed) {
  if (detailed) g.cylinder(STONE, x, y, z, radius, height * .53, 6, .76);
  g.cylinder(STONE, x, y + (detailed ? height * .52 : 0), z, radius * (detailed ? .79 : 1),
    height * (detailed ? .48 : 1), 6, 0);
}

export function evoraCathedral(g, { main }, tier = 0) {
  // The west tower returns and recess are separate from the OSM shell.
  const [outside, cloister] = main.rings;
  const shell = outside.filter((_, i) => ![41, 42, 46, 47, 48].includes(i));
  cathedralShell(g, shell, cloister, outside.slice(14,31), tier);

  hipRoof(g, 'tile', AXIS, 23.4, 10.3, 13.8, 34.1, 3.05);
  g.box(STONE, AXIS - 7.1, 1.95, 12.2, 9.7, 12.55, 30.0);
  g.box(STONE, AXIS + 8.0, 1.95, 12.2, 10.7, 12.55, 30.0);
  hipRoof(g, 'tile', AXIS - 7.2, 14.35, 12.2, 9.6, 29.8, 1.32);
  hipRoof(g, 'tile', AXIS + 8.1, 14.35, 12.2, 10.25, 29.8, 1.32);
  g.box(STONE, AXIS, 8.8, -24.9, 23.2, 11.6, 14.0);
  hipRoof(g, 'tile', AXIS, 20.32, -24.9, 23.1, 14.0, 3.9);
  hipRoof(g, 'tile', -11.9, 19.3, -37.5, 14.25, 16.3, 3.1);

  const north = -30.65, south = 10.55;
  g.box(STONE, AXIS, 8.7, CROSSING, 15.6, 15.1, 13.2);
  for (const [end, z, yaw, side] of [[north, -9.75, -Math.PI / 2, 'north'], [south, -12.9, Math.PI / 2, 'south']]) {
    const inner = AXIS + (end === north ? -6.2 : 6.2);
    const width = Math.abs(end - inner), center = (end + inner) / 2;
    g.box(STONE, center, 8.6, z, width, 15.2, 13.0);
    hipRoof(g, 'tile', center, 23.8, z, width, 12.4, 1.3, .7);
    const wall = facade(g, end, z, yaw);
    for (const u of [-5.65, 5.65]) wall.box(STONE, u, 7.8, .22, .92, 15.85, 1.22);
    parapet({ ...wall, width: 13 }, STONE, 23.7, tier === 2 ? 2.55 : 1.85);
    roseWindow(g, side, end, 19.2, z, yaw, end === north ? 2.25 : 2.68, tier,
      end === north ? 8 : 12);
    if (tier < 2 && end === south) dressedArch(wall, STONE, DARK,
      { y: 9.8, width: 2.95, spring: 2.77, rise: 2.37, trim: .35, depth: .23, pointed: true });
  }
  roofBatch(g);

  westTower(g, main, true, tier);
  westTower(g, main, false, tier);
  westPorch(g, tier);

  const drum = ring(AXIS, CROSSING, 6.0, 8, Math.PI / 8);
  outline(g, STONE, { rings: [drum] }, 23.72, 9.35);
  const walls = outerWalls(g, drum);
  if (tier === 0) for (const wall of walls) {
    dressedArch(wall, STONE, DARK, { y: 27.28, width: 2.34, spring: 2.15, rise: 1.54,
      trim: .22, depth: .24, pointed: true });
    wall.box(STONE, 0, 27.31, .23, .18, 3.35, .29);
  }
  if (tier === 1) for (const wall of walls) wall.box(DARK, 0, 27.35, .04, 1.64, 3.34, .12);
  g.lathe(STONE, AXIS, 32.94, CROSSING, [[6.0, 0], [6.24, .45], [5.48, 1.04],
    [4.5, 2.75], [2.27, 6.41], [.38, 9.65], [0, 10]], tier === 2 ? 8 : 16);
  for (const [x, z] of drum) pinnacle(g, x, 30.75, z, .93, 5.35, tier < 2);
  cross(g, 'marble', AXIS, 42.89, CROSSING, 1.01);

  if (tier < 2) {
    for (const [x, z] of cloister) pinnacle(g, x, 9.8, z, .66, 2.6, tier === 0);
    for (const z of series(6, .10, 4.68)) {
      g.box(STONE, -25.24, -.1, z, 1.06, 14.3, .89);
      g.box(STONE, -20.57, 14.5, z, .79, 9.01, .77);
      g.box(STONE, -6.60, 14.5, z, .79, 9.01, .77);
    }
  }
  for (const wall of [facade(g, -20.57, 10.37, -Math.PI / 2), facade(g, -6.60, 10.37, Math.PI / 2)]) {
    parapet({ ...wall, width: 34.05 }, STONE, 23.2, tier === 2 ? 3.35 : 2.20, .58, .34);
  }
}
