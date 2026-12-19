import { along } from '../icon-geometry.js';
import { emit, footprint } from './mesh.js';

const reveal = 0.26;
const surround = 0.16;

// Each ordered ring edge runs with the outside on its left in the X/Z plane.
// Batch the plaster, stone and infill independently across the nave and towers.
export function misericordiaMasonry(g, detail) {
  const surfaces = new Map(['white', 'basalt', 'dark'].map(material =>
    [material, { positions: [], uvs: [] }]));

  function elevation(a, b, base, top, rows) {
    const face = along(g, a, b);
    const half = face.width / 2;
    function quad(material, a, b, c, d) {
      const { positions, uvs } = surfaces.get(material);
      for (const [u, y, depth] of [a, b, c, a, c, d]) {
        positions.push(...face.point(u, y, depth));
        uvs.push((u + depth) / 4, (y - base + depth) / 4);
      }
    }

    function panel(material, left, right, bottom, head, depth = 0) {
      quad(material, [left, bottom, depth], [right, bottom, depth],
        [right, head, depth], [left, head, depth]);
    }

    let course = base;
    for (const { sill, height, count, width } of rows) {
      const head = sill + height;
      const spacing = face.width / count;
      panel('white', -half, half, course, sill - surround);
      let pier = -half;
      for (let bay = 0; bay < count; bay++) {
        const centre = -half + (bay + 0.5) * spacing;
        const left = centre - width / 2;
        const right = centre + width / 2;
        panel('white', pier, left - surround, sill - surround, head + surround);
        panel('basalt', left - surround, right + surround, sill - surround, sill);
        panel('basalt', left - surround, right + surround, head, head + surround);
        panel('basalt', left - surround, left, sill, head);
        panel('basalt', right, right + surround, sill, head);
        quad('basalt', [left, sill, 0], [right, sill, 0], [right, sill, -reveal], [left, sill, -reveal]);
        quad('basalt', [right, head, 0], [left, head, 0], [left, head, -reveal], [right, head, -reveal]);
        quad('basalt', [left, head, 0], [left, sill, 0], [left, sill, -reveal], [left, head, -reveal]);
        quad('basalt', [right, sill, 0], [right, head, 0], [right, head, -reveal], [right, sill, -reveal]);
        panel('dark', left, right, sill, head, -reveal);
        if (detail) {
          panel('basalt', centre - 0.043, centre + 0.043, sill, head, -reveal + 0.013);
        }
        pier = right + surround;
      }
      panel('white', pier, half, sill - surround, head + surround);
      course = head + surround;
    }
    panel('white', -half, half, course, top);
  }

  return {
    elevation,
    nave(part, base, eave, rise, roofAxis) {
      // Reuse the footprint's roof and sloped gables above the window courses.
      const wallTop = eave - 0.01;
      footprint(g, part, 'white', 'tile', wallTop, eave, rise, roofAxis, surfaces);
      const ring = part.rings[0];
      for (const [index, a] of ring.entries()) {
        const b = ring[(index + 1) % ring.length];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        // The seaward facade already has its own ground-floor portal.
        const front = (b[0] - a[0]) > Math.abs(b[1] - a[1]);
        const bays = Math.max(1, Math.round(length / 5.2));
        const rows = length > 6 ? [
          ...(!front ? [{ sill: part.y + 3.4, height: 1.65, count: bays, width: 0.98 }] : []),
          { sill: part.y + 7.65, height: 2.45, count: bays, width: 1.18 },
        ] : [];
        elevation(a, b, base, wallTop, rows);
      }
    },
    tower(x, base, z, width, height) {
      const half = width / 2;
      const corners = [[x - half, z + half], [x + half, z + half],
        [x + half, z - half], [x - half, z - half]];
      for (const [index, a] of corners.entries()) {
        const rows = width > 6 ? [{ sill: base + 13.95, height: 1.65, count: 1, width: 1.04 }] : [];
        elevation(a, corners[(index + 1) % corners.length], base, base + height, rows);
      }
    },
    finish() {
      for (const [material, { positions, uvs }] of surfaces) {
        emit(g, material, positions, uvs).name = 'Misericordia wall: ' + material;
      }
    },
  };
}
