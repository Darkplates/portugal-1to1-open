import { emit } from './mesh.js';
import { runway } from './madeira-survey.js';

const FRAME_DEPTH = 1.70;
const MIDSPAN_DEPTH = 1.00;
const EDGE_WIDTH = .42;
const EDGE_HEIGHT = .32;

export function runwayColumns() {
  const rows = [];
  for (let row = 0; row < runway.columnRows; row++) {
    const x = runway.firstRow + row * runway.pitch - runway.station;
    rows.push(Array.from({ length: runway.columnBays }, (_, bay) => [x, runway.firstColumn + bay * runway.pitch]));
  }
  return rows;
}

function concreteShell(g, start, end, rows, tier) {
  const { altitude, left, right } = runway;
  const positions = [], uv = [];
  function face(points, project) {
    for (const point of points) {
      positions.push(...point);
      uv.push(...project(...point));
    }
  }
  const plan = (x, y, z) => [x / 8, z / 8];
  const side = (x, y) => [x / 8, y / 4];
  const endFace = (x, y, z) => [z / 8, y / 4];
  const lip = altitude + EDGE_HEIGHT;
  const edgeL = left + EDGE_WIDTH, edgeR = right - EDGE_WIDTH;
  const bottom = altitude - FRAME_DEPTH;
  const midspan = altitude - MIDSPAN_DEPTH;
  const sections = [[start, bottom]];
  if (tier < 2) {
    for (let i = 0; i < rows.length; i++) {
      const x = rows[i][0][0];
      if (i > 0) sections.push([x - runway.pitch / 2, midspan]);
      sections.push([x, bottom]);
    }
  }
  sections.push([end, bottom]);

  // The slab and edge upstands share a boundary. One exterior shell avoids
  // coplanar side faces along the full length of the visible deck edge.
  const section = ([x, y]) => [[x, lip, left], [x, lip, edgeL], [x, altitude, edgeL],
    [x, altitude, edgeR], [x, lip, edgeR], [x, lip, right], [x, y, right], [x, y, left]];
  let previous = section(sections[0]);
  for (let i = 1; i < sections.length; i++) {
    const next = section(sections[i]);
    for (let j = 0; j < previous.length; j++) {
      const k = (j + 1) % previous.length;
      const a = previous[j], b = previous[k], c = next[k], d = next[j];
      face([a, b, c, a, c, d], a[2] === b[2] ? side : plan);
    }
    previous = next;
  }
  const first = section(sections[0]);
  for (const [a, b, c] of [[0, 1, 2], [7, 0, 2], [7, 2, 3], [7, 3, 6], [6, 3, 5], [5, 3, 4]]) {
    face([first[c], first[b], first[a]], endFace);
    face([previous[a], previous[b], previous[c]], endFace);
  }
  const mesh = emit(g, 'concrete', positions, uv);
  mesh.name = 'runway: deck shell';
}

function headBeams(g, rows, deckBottom, tier) {
  const positions = [], uv = [];
  function quad(a, b, c, d) {
    for (const [x, y, z] of [a, b, c, a, c, d]) {
      positions.push(x, y, z);
      uv.push((x + z) / 8, y / 4);
    }
  }
  const sections = tier === 0 ? 4 : 2;
  for (const row of rows) {
    const x = row[0][0], a = x - 1.5, b = x + 1.5;
    for (let j = 1; j < row.length; j++) {
      for (let i = 0; i < sections; i++) {
        const u = i / sections, v = (i + 1) / sections;
        const z = row[j - 1][1] + u * runway.pitch, w = row[j - 1][1] + v * runway.pitch;
        const y = deckBottom - 5.6 + 8 * u * (1 - u), h = deckBottom - 5.6 + 8 * v * (1 - v);
        quad([a, y, z], [a, h, w], [a, deckBottom, w], [a, deckBottom, z]);
        quad([b, y, z], [b, deckBottom, z], [b, deckBottom, w], [b, h, w]);
        quad([a, y, z], [b, y, z], [b, h, w], [a, h, w]);
      }
    }
  }
  const mesh = emit(g, 'concrete', positions, uv);
  if (mesh) mesh.name = 'runway: haunched transverse beams';
}

export function madeiraRunway(g, layout, entry, tier) {
  const { station, length, altitude, left, right, wayLength } = runway;
  const start = -station, end = length - station, middle = (start + end) / 2;
  const deckBottom = altitude - FRAME_DEPTH;
  const rows = runwayColumns();
  concreteShell(g, start, end, rows, tier);
  // The main asphalt strip stops at the mapped transition to concrete.
  g.box('asphalt', start + wayLength / 2, altitude, 0, wayLength, .045, 45);
  for (const row of rows) {
    for (const [x, z] of row) {
      g.cylinder('concrete', x, -9, z, 1.5, deckBottom - 5.45 + 9, [12, 8, 4][tier]);
    }
  }
  headBeams(g, rows, deckBottom, tier);

  const paint = altitude + .115;
  for (const z of [-21.4, 21.4]) g.box('white', middle, paint, z, length - 8, .025, .27);
  for (let x = start + 14; x + 15 < end - 75; x += 49) {
    g.box('white', x, paint, 0, 27, .025, .65);
  }
  for (const z of [-14.45, -11.85, -9.25, -6.65, -4.05, -1.45, 1.45, 4.05, 6.65, 9.25, 11.85, 14.45]) {
    g.box('white', end - 22, paint, z, 29, .025, 1.28);
  }
  for (const z of [-9, 9]) g.box('white', end - 143, paint, z, 36, .025, 2.6);
  if (tier < 2) {
    for (const z of [-23.3, 23.3]) for (let x = start + 12; x < end - 8; x += 60) {
      g.box('light', x, altitude + .035, z, .24, .26, .24);
    }
  }
}
