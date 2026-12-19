import { battlements, finial, series } from './geometry.js';
import {
  along, clock, cross, dressedArch, facade, gabledRoof, openArch,
  outerWalls, parapet, planVolume, ring,
} from './icon-geometry.js';

// Local metres in the audited Pena frame. The principal rings are simplified
// from OSM -5877463, 390376662, 389974175, 389974173 and 118487634.
const MONASTERY = [[-30.6, 18.4], [-28.1, 11.5], [-13.9, 16.7], [-9.8, 7.5],
  [-8, 3.5], [-9.8, .9], [-22.9, -17.5], [-44.7, -1.8]];
const CLOISTER = [[-27.9, 7.9], [-32.3, 1.6], [-26, -2.8], [-21.6, 3.5]];
const LIGHTWELL = [[-23.3, 12], [-20.2, 4.4], [-11.7, 7.9], [-14.8, 15.5]];
const CHAPEL = [[-10.4, 26.3], [-7.6, 19.1], [-22.5, 13.5], [-25, 20.5]];
const GALLERY = [[-9.8, .9], [-5.1, -.6], [-12.1, -11.3], [-8.2, -13.6],
  [-8.8, -16.3], [-16.9, -21.1], [-21, -24.2], [-23.7, -22],
  [-22.6, -20.5], [-31.7, -13.9], [-33.4, -16.2], [-36.7, -13.7], [-34.8, -11.1],
  [-43.2, -5], [-44.3, -6.5], [-46.8, -4.7], [-44.7, -1.8], [-22.9, -17.5]];
const CONNECTOR = [[-9.8, .9], [2.4, -3.1], [6.5, -1.7], [6.9, 4.1], [2.1, 4.4],
  [2.2, 6.5], [-1.1, 7.9], [-6.4, 5]];
const NEW_PALACE = [[16.2, -2.5], [19, -2.7], [19, -4.9], [32.7, -5.6], [36.4, -3.5],
  [36.9, 2.4], [33.3, 4.9], [19.7, 5.6], [16.6, 3.5]];

function palaceWall(g, outline, stone, floor, eaves, detail, holes = []) {
  planVolume(g, stone, outline, floor, eaves, holes);
  for (const wall of outerWalls(g, outline)) {
    wall.box('granite', 0, eaves - .43, .03, wall.width + .17, .44, .38);
    parapet(wall, stone, eaves, detail === 2 ? 3.15 : 2.1, 1.16);
    if (detail === 2 || wall.width < 3.5) continue;
    wall.box('granite', 0, floor + 1.1, .04, wall.width, .25, .27);
    const bays = Math.max(1, Math.round(wall.width / 4));
    for (const u of series(bays, -wall.width / 2 + wall.width / (2 * bays), wall.width / bays)) {
      for (const y of detail === 0 ? [eaves - 8.1, eaves - 4.1] : [eaves - 4.1]) {
        dressedArch(wall, stone, 'granite', {
          x: u, y, depth: .23, width: 1.2, spring: 1.65, rise: .69, trim: .19, pointed: true,
        });
        wall.box(stone, u, y - .12, .23, 1.62, .16, .43);
      }
    }
  }
}

function onion(g, material, x, y, z, radius, height, detail) {
  // The broad kitchen dome and the two small gateway onions read differently
  // in profile. Even-index stations also define the distant silhouette.
  const outline = radius > 4
    ? [[1,0],[1.045,.16],[1.05,.29],[.98,.49],[.84,.68],
       [.65,.81],[.43,.91],[.20,.97],[0,1]]
    : [[.84,0],[.98,.16],[1.05,.34],[1.01,.47],[.77,.64],
       [.42,.78],[.19,.88],[.08,.96],[0,1]];
  const profile = detail === 2 ? outline.filter((_, i) => i % 2 === 0) : outline;
  // Keep the radial profile, but spend fewer facets on the small caps.
  const segments = radius > 4 ? [32, 20, 12] : [20, 16, 12];
  g.lathe(material, x, y, z, profile.map(([r, h]) => [r * radius, h * height]), segments[detail]);
}

function domedTower(g, x, z, base, eaves, radius, height, detail, towerMaterial = 'yellow', domeMaterial = 'granite') {
  const sides = [32, 20, 12][detail];
  g.cylinder(towerMaterial, x, base, z, radius, eaves - base, sides);
  g.cylinder(towerMaterial, x, eaves - .75, z, radius * 1.07, .89, sides);
  onion(g, domeMaterial, x, eaves + .14, z, radius * .92, height, detail);
  if (detail !== 2) {
    finial(g, towerMaterial, x, eaves + height + .07, z, .6, .16);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      const wall = facade(g, x + Math.sin(a) * radius, z + Math.cos(a) * radius, a);
      dressedArch(wall, towerMaterial, 'granite',
        { y: eaves - 5, depth: .09, width: radius > 4 ? 1.48 : .9, spring: 1.96, rise: .69, trim: .16 });
    }
  }
}

function roundBastion(g, x, z, radius, base, top, stone, detail) {
  const sides = [24, 16, 10][detail];
  g.cylinder(stone, x, base, z, radius, top - base, sides);
  g.cylinder(stone, x, top - .38, z, 1.10 * radius, .54, sides);
  for (const wall of outerWalls(g, ring(x, z, radius, radius < 2 ? 8 : 12))) {
    parapet(wall, stone, top, 2, 1.05, .31);
    if (detail === 0) wall.box('granite', 0, top - 4, .16, .22, 1.4, .09);
  }
}

function cloisterArcade(g, detail) {
  for (const wall of outerWalls(g, CLOISTER)) {
    const bay = wall.width / 3;
    for (const x of [-bay, 0, bay]) {
      // Move the arches into the open court so the stone piers and their
      // shadows remain visible against the red wing.
      for (const y of [10.5, 14.15]) {
        wall.box('granite', x - bay / 2, y, -.34, .33, 2.2, .34);
        openArch(wall, 'granite', {
          x, y: y + 2.15, depth: -.34, width: bay - .34, rise: .83, bay,
          top: 1.12, thickness: .4, pointed: true,
        });
        if (detail === 0) wall.box('azulejo', x, y + 1.05, -.60, bay - .5, .47, .10);
      }
    }
  }
}

function oldPalace(g, detail) {
  planVolume(g, 'granite', MONASTERY, 2.4, 9.5);
  palaceWall(g, MONASTERY, 'penaRed', 9.5, 21.3, detail, [CLOISTER, LIGHTWELL]);
  gabledRoof(facade(g, -24.4, -10.6, .95), 'penaRed', 21.34, 3.9, 15.1, 1.65);
  gabledRoof(facade(g, -35.6, -.95, .95), 'penaRed', 21.34, 4.1, 14.8, 1.72);
  // The laneways and the outer kitchen terrace run at different levels.
  planVolume(g, 'granite', GALLERY, -1.2, 8.7);
  planVolume(g, 'penaRed', GALLERY, 8.7, 9.02);
  outerWalls(g, GALLERY).forEach(wall => parapet(wall, 'granite', 9.02, 2.45));
  roundBastion(g, -18.4, -21, 2.35, 2.7, 11.6, 'penaRed', detail);
  roundBastion(g, -9.60, 27.8, 1.66, 4, 19.8, 'penaRed', detail);
  roundBastion(g, -38.9, -4.4, 3.05, 2.4, 20.0, 'penaRed', detail);
  planVolume(g, 'granite', CHAPEL, 9.5, 22.1);
  const chapel = facade(g, -16.3, 19.95, Math.PI / 2 - .36);
  gabledRoof(chapel, 'penaRed', 22.1, 7.9, 15.8, 2.45);
  domedTower(g, -13.3, 19.85, 22.2, 25.8, 1.46, 1.7, detail, 'granite', 'granite');
  cross(g, 'granite', -13.3, 27.45, 19.85, .95);
  if (detail !== 2) {
    cloisterArcade(g, detail);
    const chapelEnd = facade(g, -8.97, 22.72, 1.21);
    dressedArch(chapelEnd, 'granite', 'penaRed',
      { y: 9.5, depth: .29, width: 2.5, spring: 3.4, rise: 1.3, pointed: true, trim: .32 });
    for (const x of [-2.67, 2.67]) {
      chapelEnd.box('granite', x, 9.5, .21, .53, 12.5, .62);
      const [px, py, pz] = chapelEnd.point(x, 22, .21);
      finial(g, 'granite', px, py, pz, 1.23, .30);
    }
  }

  // The crenellated clock tower belongs to the old, red convent wing.
  const x = -26.6, z = 16.05, yaw = -.35, w = 5.7, d = 4.8;
  g.box('penaRed', x, 8.9, z, w, 22.6, d, yaw);
  g.box('granite', x, 28.66, z, w + .42, .44, d + .42, yaw);
  g.box('granite', x, 30.32, z, w + .46, .45, d + .46, yaw);
  g.box('penaRed', x, 30.75, z, w + .64, .75, d + .64, yaw);
  const tower = facade(g, x, z, yaw);
  for (const i of [0, 1, 2, 3]) {
    const bearing = yaw + i * Math.PI / 2;
    const side = i % 2 ? w : d;
    const face = facade(g, x + Math.sin(bearing) * side / 2, z + Math.cos(bearing) * side / 2, bearing);
    parapet({ ...face, width: (i % 2 ? d : w) + .36 }, 'penaRed', 31.5, 1.45, 1.32);
    if (i === 0 || i === 2) {
      // Extend the gold surround behind the dial. Keep the original depth
      // and the hand tips inside the surveyed plan at every distance.
      const sides = detail ? 12 : 20;
      face.profile('granite', 0, 27, .04, ring(0, 0, 1.32, sides), .12);
      face.profile('yellow', 0, 27, .12, ring(0, 0, 1.15, sides), .08);
      clock(face, 'granite', 'yellow', 'granite', { y: 27, radius: .96, depth: .14, detail });
    }
  }
  for (const u of [-2.12, 2.12]) for (const v of [-1.74, 1.74]) {
    const [px, , pz] = tower.point(u, 0, v);
    g.cylinder('penaRed', px, 31.5, pz, .54, 1.97, detail === 2 ? 6 : 12, .55);
    g.cylinder('granite', px, 33.44, pz, .30, 1.32, 8, 0);
  }
}

function tritonGate(g, detail) {
  const wall = facade(g, 11.3, -2.62, Math.PI - .08);
  const b = 8.95;
  for (const x of [-2.9, 2.9]) wall.box('granite', x, b, 0, 1.85, 5.8, 1.8);
  openArch(wall, 'granite', { y: b + 3.4, width: 4.0, rise: 1.74, bay: 7.65,
    top: 2.45, thickness: 1.8, pointed: true, segments: detail === 0 ? 16 : 8 });
  wall.box('azulejo', 0, 14.8, .1, 7.65, 6.4, 1.48);
  wall.box('granite', 0, 21.2, .06, 8.0, .48, 1.62);
  if (detail === 2) return;
  dressedArch(wall, 'granite', null, { y: b, depth: 1.0, width: 4, spring: 3.4,
    rise: 1.74, pointed: true, trim: .42, segments: 16 });
  dressedArch(wall, 'granite', 'granite', { y: 16.2, depth: 1.02, width: 2.7,
    spring: 2.0, rise: 1.05, pointed: true, trim: .32 });
  wall.box('granite', 0, 15.92, 1.13, 3.35, .37, .88);
  const relief = (x, y, z, rx, ry, rz) => g.ball('granite', ...wall.point(x, y, z), rx, ry, rz);
  // The crouched torso emerges from a scallop shell. The fish tail sweeps up
  // into the two jambs, where the coral and vines continue around the window.
  relief(0, 15.4, 1.33, .85, .36, .44);
  relief(0, 15.9, 1.59, .46, .63, .34);
  relief(0, 16.58, 1.68, .25, .29, .25);
  for (const side of [-1, 1]) {
    const tail = [[0, 15.30, 1.48], [.56 * side, 15.17, 1.62], [.90 * side, 15.48, 1.62],
      [1.19 * side, 15.67, 1.48], [1.55 * side, 15.97, 1.16]];
    for (let i = 1; i < tail.length; i++) wall.beam('granite', tail[i - 1], tail[i], .33 - i * .045, .18, true);
    wall.beam('granite', [side * .33, 16.15, 1.61], [side * .76, 15.93, 1.50], .26, .24, true);
    wall.beam('granite', [side * .76, 15.93, 1.50], [side * 1.28, 16.45, 1.23], .18, .16, true);
    if (detail !== 0) continue;
    for (let i = 0; i < 10; i++) {
      const y = 16.2 + i * .42, x = side * (1.42 + Math.sin(i * 1.4) * .17);
      wall.beam('granite', [x, y, 1.03], [x + side * .43, y + .33, .97], .08, .10, true);
      relief(x + side * .38, y + .28, 1.03, .14, .21, .13);
    }
  }
}

function newPalace(g, detail) {
  palaceWall(g, CONNECTOR, 'yellow', 4.2, 17.1, detail);
  planVolume(g, 'granite', NEW_PALACE, 3, 8.86);
  planVolume(g, 'yellow', NEW_PALACE, 8.86, 20);
  gabledRoof(facade(g, 26.75, .02, Math.PI / 2), 'penaRed', 20, 10.4, 20.7, 3.8);
  domedTower(g, 42.8, -.86, 2.65, 25.35, 7.12, 7.6, detail);
  domedTower(g, 40.55, 8.85, 5.4, 23.75, 2.88, 3.25, detail);
  for (const [x, z] of [[6.56, -3.68], [15.49, -4.61]]) {
    domedTower(g, x, z, 8.75, 22.1, 1.58, 2.5, detail, 'granite', 'yellow');
  }
  tritonGate(g, detail);
  if (detail === 2) return;
  const south = along(g, [32.55, -5.60], [19.0, -4.90]);
  const north = along(g, [19.65, 5.60], [33.3, 4.88]);
  for (const wall of [south, north]) for (const x of [-5, -2.5, 0, 2.5, 5]) {
    for (const y of detail === 0 ? [9.5, 13.4, 17.3] : [13.4, 17.3]) {
      // Individual ceramic panels keep the pattern scale stable across the wing.
      wall.box('azulejo', x, y - .63, .21, 2.48, 3.87, .21);
      dressedArch(wall, 'granite', 'granite',
        { x, y, depth: .41, width: 1.26, spring: 1.45, rise: .61, pointed: true, trim: .19 });
      if (detail === 0) wall.box('granite', x, y - .27, .53, 1.9, .18, .54);
    }
  }
}

function ridgeTerraces(g, detail) {
  const court = [[-49, -5], [-24.5, -25.4], [-8, -17], [9, -10.2], [30, -10.8],
    [48, -9], [51.1, 5.5], [44.5, 14.2], [21, 14.1], [4, 12.7], [-11, 6.9], [-43.8, 7.9]];
  planVolume(g, 'granite', court, -2.9, 2.9);
  planVolume(g, 'penaRed', court, 2.9, 3.11);
  const railLine = [[-49, -5], [-24.5, -25.4], [-8, -17], [9, -10.2], [30, -10.8],
    [48, -9], [51.1, 5.5], [44.5, 14.2]];
  for (let i = 1; i < railLine.length; i++) {
    const wall = along(g, railLine[i], railLine[i - 1]);
    parapet(wall, 'granite', 3.1, detail === 2 ? 3.4 : 2.6, .72);
  }
  const rocks = [[-48, -6, 5.4, 4.2], [-29, -23, 6.8, 3.4], [0, -15.7, 3.7, 3.1],
    [22, -11.8, 6.1, 2.9], [37, -11.2, 6.3, 3.8], [48.3, 10.9, 5.9, 5.2],
    [-25.5, 23, 6.1, 4.3], [-13.7, 24.7, 5.15, 4.6]];
  const positions = [], uv = [];
  for (const [x, z, w, d] of rocks) {
    const n = detail === 0 ? 8 : 5;
    const outline = ring(x, z, 1, n, x * .2).map(([a, b], i) => [
      x + (a - x) * w * (1 + .15 * Math.sin(i * 2.2)), z + (b - z) * d,
    ]);
    const points = [
      ...outline.map(([a, b]) => [a, -3.5, b]),
      ...outline.map(([a, b], i) => [x + (a - x) * .62 + .5, 1 + .72 * Math.cos(i * 2.2), z + (b - z) * .7]),
      [x + .4, 2.36, z],
    ];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      for (const v of [i, j, n + i, j, n + j, n + i, n + i, n + j, 2 * n]) {
        const [px, y, pz] = points[v];
        positions.push(px, y, pz);
        uv.push((px + pz) / 5, (y + pz) / 5);
      }
    }
  }
  const geometry = new g.THREE.BufferGeometry();
  geometry.setAttribute('position', new g.THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new g.THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  g.mesh('granite', geometry);
  for (let i = 0, steps = detail === 2 ? 3 : 14; i < steps; i++) {
    g.box('granite', -5.4, 3.10, -11.4 + (i + 0.5) * 5.7 / steps, 3.8, 5.85 * (i + 1) / steps, 5.7 / steps + .01);
  }
  battlements(g, 'granite', -8, 8.9, -12.02, 3.1, 3.5, 1.5, .68);
}

export function pena(g, detail = 0) {
  ridgeTerraces(g, detail);
  oldPalace(g, detail);
  newPalace(g, detail);
}
