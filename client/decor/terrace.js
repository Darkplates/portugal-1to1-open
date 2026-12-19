import { local, piece } from './batches.js';

const SEAT_HEIGHT = .46;
const METAL = 0xa5aaa6;
const SLATS = 0xb69b77;

export function placeTerrace(sites, out, anchor, color, parasol, wide = false, front) {
  const parts = [], mounts = [];
  function mount(anchor, halfWidth, halfDepth, seat = false) {
    const first = parts.length, feet = [];
    mounts.push({ anchor, first, feet, halfWidth, halfDepth, seat });
    const add = (model, x, y, z, w, h, d, rgb) =>
      parts.push(piece(anchor, model, x, y, z, w, h, d, rgb));
    const leg = (model, x, z, h, width) => {
      feet.push(parts.length);
      add(model, x, h * .5, z, width, h, width, METAL);
    };
    return { add, leg };
  }
  const table = mount(anchor, .36, .36);
  table.add('box', 0, .72, 0, .72, .05, .72, 0xe7d6ac);
  for (const x of [-.29, .29]) for (const z of [-.29, .29]) table.leg('box', x, z, .70, .035);
  if (parasol) {
    table.add('cylinder', 0, 1.56, 0, .045, 1.7, .045, 0xc3b794);
    table.add('cone', 0, 2.37, 0, 1.8, .27, 1.8, color);
    table.add('cylinder', 0, 2.27, 0, 1.77, .05, 1.77, 0xe3d5b9);
  }
  for (const side of [-1, 1]) {
    const [x, y] = local(anchor, side * .59, 0, 0);
    const chair = mount({ x, y, h: sites.ground(x, y, anchor.h), yaw: anchor.yaw + side * Math.PI / 2 },
      .205, .205, true);
    for (const x of [-.173, .173]) {
      chair.leg('box', x, -.163, .44, .029);
      chair.leg('box', x, .169, .83, .029);
    }
    chair.add('box', 0, SEAT_HEIGHT - .023, 0, .40, .046, .39, SLATS);
    for (const h of [.65, .77]) chair.add('box', 0, h, .169, .375, .072, .034, SLATS);
  }
  return out.add('terrace', parts, [], '', { kind: 'terrace', mounts, wide, parasol,
    pointId:front?.pointId, budget: parasol ? 320 : 240 });
}

export function fitTerrace(mounts, count, matrixAt, surface, clear) {
  const people = [], changes = [];
  for (const [i, mount] of mounts.entries()) {
    const { anchor, feet, halfWidth, halfDepth, seat, first } = mount;
    if (!clear(anchor.x, anchor.y, anchor.yaw, halfWidth, halfDepth)) return;
    const ground = feet.map(index => {
      const { matrix, offset } = matrixAt(index);
      return surface ? surface(matrix[offset + 12], -matrix[offset + 14]) : anchor.h;
    });
    const high = Math.max(...ground);
    // Keep an upright chair or table with four individually seated feet.
    // Across a pronounced step there is no suitable patch of pavement.
    if (!(high - Math.min(...ground) <= .24)) return;
    for (let part = first; part < (mounts[i + 1]?.first ?? count); part++) {
      const { matrix, offset } = matrixAt(part);
      const foot = feet.indexOf(part);
      const extension = foot < 0 ? 0 : high - ground[foot] + .003;
      changes.push({ height: matrix[offset + 13] + high - anchor.h - extension / 2,
        scaleY: matrix[offset + 5] + extension });
    }
    if (seat) people.push({ x: anchor.x, y: anchor.y, z: high, yaw: anchor.yaw, seat: SEAT_HEIGHT });
  }
  const { x, y } = mounts[0].anchor;
  return { changes, group: { x, y, kind: 'terrace', people } };
}
