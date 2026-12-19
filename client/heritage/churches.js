import { inPolygon } from '../engine/collision.js';
import { ARCH, BF } from '../../shared/enums.js';
import { approach } from './approach.js';
import { arch, beam, box, lathe, point, prism } from './geometry.js';
import { clamp, frame } from './site.js';

const WOOD = 0x423129;
const BELL = 0xd99845;
const lime = palette => palette.schist || palette.exposed ? palette.body : 0xfffcf0;

// A flush inset on an existing opaque face. Coordinates are in the portal frame.
function panel(batch, f, x0, x1, bottom, top, v, color) {
  batch.face(color, [point(f, x0, bottom, v), point(f, x1, bottom, v),
    point(f, x1, top, v), point(f, x0, top, v)]);
}

function cross(batch, f, u, h, v, size, stone, bar = size * .15) {
  box(batch, f, u - bar, u + bar, h, h + size, v - bar, v + bar, stone);
  box(batch, f, u - size * 0.35, u + size * 0.35, h + size * 0.61, h + size * 0.61 + bar,
    v - bar, v + bar, stone);
}

function oculus(batch, f, height, radius, stone) {
  const rim = [], glass = [];
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    const at = (r, v) => point(f, Math.cos(a) * r, height + Math.sin(a) * r, v);
    rim.push(at(radius, 0.04));
    glass.push(at(radius * 0.71, 0.12));
  }
  batch.face(0x263336, glass);
  for (let i = 0; i < 12; i++) {
    const j = (i + 1) % 12;
    batch.face(stone, [glass[i], rim[i], rim[j], glass[j]]);
    if (i % 2 === 0 && radius >= 0.34) {
      const spoke = (along, across) => {
        const a = i * Math.PI / 6;
        return point(f, radius * (along * Math.cos(a) - across * Math.sin(a)),
          height + radius * (along * Math.sin(a) + across * Math.cos(a)), 0.137);
      };
      batch.face(0xe4d6bc, [spoke(.11, -.064), spoke(.70, -.064), spoke(.70, .064), spoke(.11, .064)]);
    }
  }
}

// Check the entire base disk against the owning ring, including courtyard edges.
function pinnacle(batch, building, f, u, h, color) {
  const height = Math.min(1.5, building.height * 0.22);
  const r = height * 0.21, v = -r - 0.025;
  const [x, , z] = point(f, u, h, v);
  const holes = building.holes ?? [];
  if (!inPolygon(building.ring, holes, x, -z)) return;
  for (const ring of [building.ring, ...holes]) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const dx = ring[i] - ring[j], dy = ring[i + 1] - ring[j + 1];
      const px = x - ring[j], py = -z - ring[j + 1];
      const t = clamp((px * dx + py * dy) / (dx * dx + dy * dy || 1), 0, 1);
      if (Math.hypot(px - t * dx, py - t * dy) < r) return;
    }
  }
  lathe(batch, f, [[r, h - 0.04], [r, h + height * 0.14], [r * 0.73, h + height * 0.21],
    [0, h + height - 0.04]], 5, color, u, v);
}

function porch(batch, f, ground, height, width, palette) {
  const r = Math.min(1.7, width * 0.16, height * 0.32);
  const spring = ground + Math.min(3.1, height - r - 0.6);
  for (const sign of [-1, 1]) {
    const x = (r + 0.18) * sign;
    box(batch, f, x - 0.18, x + 0.18, ground - 0.44, spring, 1.45, 1.87, palette.body);
    box(batch, f, x - 0.23, x + 0.23, spring - 0.14, spring, 1.39, 1.93, palette.barra);
  }
  arch(batch, f, 0, spring, r, 0.36, 1.45, 1.87, palette.body, 8);
  const top = spring + r + 0.32;
  box(batch, f, -r - 0.49, r + 0.49, top, top + 0.17, 0, 2, palette.roof);
}

function portal(batch, f, ground, width, height, palette, steps, round) {
  const r = width / 2, trim = clamp(width * (palette.island ? 0.17 : 0.12), 0.11, palette.island ? 0.46 : 0.3);
  const spring = ground + height - (round ? r : 0);
  panel(batch, f, -r, r, ground, spring, .10, WOOD);
  panel(batch, f, -.025, .025, ground, spring, .115, 0x211c19);
  const casing = palette.south ? palette.barra : palette.stone;
  for (const sign of [-1, 1]) {
    const x = sign * (r + trim * .5), u = sign * r * .50;
    // The jamb ends meet the threshold and the lintel or archivolt.
    const a = x - trim / 2, b = x + trim / 2;
    panel(batch, f, a, b, ground, spring, .23, casing);
    for (const edge of [a, b]) {
      const side = [point(f, edge, ground, .02), point(f, edge, ground, .23),
        point(f, edge, spring, .23), point(f, edge, spring, .02)];
      batch.face(casing, edge === a ? side : side.reverse());
    }
    const h = spring - ground;
    panel(batch, f, u - .34*r, u + .34*r, ground + h*.10, ground + h*.37, .117, 0x73432a);
    panel(batch, f, u - .34*r, u + .34*r, ground + h*.45, ground + h*.91, .117, 0x855234);
  }
  if (round) {
    const profile = Array.from({ length: steps + 1 }, (_, i) => {
      const a = i * Math.PI / steps;
      return [r * Math.cos(a), spring + r * Math.sin(a)];
    });
    prism(batch, f, profile, 0.045, 0.09, WOOD);
    arch(batch, f, 0, spring, r, trim, 0.06, 0.23, casing, steps);
  } else {
    box(batch, f, -r - trim, r + trim, spring, spring + trim, 0.06, 0.23, casing);
  }
  box(batch, f, -r - trim * 1.4, r + trim * 1.4, ground - 0.13, ground + 0.03, 0, 0.4,
    palette.stone);
}

function pediment(batch, f, eave, width, rise, palette, scroll, simple) {
  const w = width * 0.5;
  const edge = scroll ? [[w, 0], [w * 0.93, rise * 0.37], [w * 0.73, rise * 0.33],
    [w * 0.52, rise * 0.43], [w * 0.29, rise * 0.76], [0, rise],
    [-w * 0.29, rise * 0.76], [-w * 0.52, rise * 0.43], [-w * 0.73, rise * 0.33],
    [-w * 0.93, rise * 0.37], [-w, 0]] : [[w, 0], [0, rise], [-w, 0]];
  const top = edge.map(([u, h]) => [u, eave + h]);
  batch.withStone(palette.exposed ? palette.masonry : 0, () =>
    prism(batch, f, [[-w, eave - 0.14], [w, eave - 0.14], ...top], -0.31, 0.2, palette.body, scroll));
  box(batch, f, -w - 0.12, w + 0.12, eave - 0.18, eave + 0.01, -0.36, 0.27, palette.south ? palette.barra : palette.stone);
  if (!simple) {
    for (let i = 1; i < top.length; i++) {
      beam(batch, f, ...top[i - 1], ...top[i], 0.16, -0.36, 0.26, palette.stone);
    }
    if (scroll) {
      for (const sign of [-1, 1]) {
        const corner = sign * w * 0.82;
        const height = eave + rise * 0.22;
        // Taper the carved curl towards its eye, mirroring the winding at the shoulders.
        const spiral = (i, offset) => {
          const a = i * Math.PI / 6;
          const r = Math.min(w * 0.12, rise * 0.16) * (1 - 0.05 * i + offset);
          return point(f, corner + sign * r * Math.cos(a), height + r * Math.sin(a), 0.29);
        };
        for (let i = 0; i < 16; i++) {
          const strip = [spiral(i, 0), spiral(i, 0.26), spiral(i + 1, 0.26), spiral(i + 1, 0)];
          batch.face(palette.stone, sign > 0 ? strip : strip.reverse());
        }
        lathe(batch, frame(f.x + corner * f.tx, f.y + corner * f.ty, f.tx, f.ty),
          [[0.10, height], [0.20, height + 0.13], [0.13, height + 0.29], [0, height + 0.43]],
          6, palette.stone, 0, 0.22);
      }
    }
  }
  return eave + rise;
}

function bell(batch, f, center, back, spring, radius, depth, palette, resolution, withBell) {
  const outer = radius * 1.43;
  const base = spring - radius * 0.93;
  const face = back + depth;
  box(batch, f, center - outer, center - radius, base, spring, back, face, palette.body);
  box(batch, f, center + radius, center + outer, base, spring, back, face, palette.body);
  arch(batch, f, center, spring, radius, outer - radius, back, face, palette.stone, resolution);
  if (withBell) {
    const axis = back + depth * 0.57;
    box(batch, f, center - radius, center + radius, spring + radius * .26, spring + radius * .50,
      axis - depth * .23, axis + depth * .23, WOOD);
    lathe(batch, f, [[0, spring - radius * .62], [radius * .63, spring - radius * .62],
      [radius * .44, spring - radius * .34], [radius * .31, spring + radius * .21],
      [0, spring + radius * 0.35]], 7, BELL, center, back + depth * 0.57);
  }
  return spring + outer;
}

function tower(batch, f, u, ground, wide, summit, palette, config, simple) {
  const w = wide * .5, back = -wide * .76, front = wide * .26;
  const radius = wide * .30, crown = wide * (palette.south ? .69 : .76);
  const finial = clamp(wide * .24, .38, 1.10);
  const spring = summit - finial - crown - .17 - radius * 1.43;
  const belfryFloor = spring - radius * .92;
  batch.withStone(palette.exposed ? palette.masonry : 0, () =>
    box(batch, f, u - w, u + w, ground, belfryFloor, back, front, lime(palette)));
  box(batch, f, u - w - 0.11, u + w + 0.11, belfryFloor - 0.18, belfryFloor,
    back - 0.08, front + 0.08, palette.stone);
  if (!simple) {
    for (const x of [u - w + 0.08, u + w - 0.08]) {
      const trim = clamp(wide * 0.068, 0.12, 0.24);
      box(batch, f, x - trim, x + trim, ground, belfryFloor, front - 0.06, front + 0.075,
        palette.south ? palette.barra : palette.stone);
    }
  }
  const capZ = bell(batch, f, u, front - 0.31, spring, radius, 0.32, palette, config.arch, !simple);
  // A deep, shaded chamber behind the hanging bell. The solid rear and side
  // walls carry arched recesses, so the opening reads from across the valley.
  const centre = (back + front) * .5;
  box(batch, f, u - w, u + w, belfryFloor, capZ, back, front - .33, palette.body);
  const pier = radius * 1.43;
  for (const sign of [-1, 1]) {
    const start = sign < 0 ? u - w : u + pier;
    const end = sign < 0 ? u - pier : u + w;
    box(batch, f, start, end, belfryFloor, capZ, front - .33, front, palette.body);
  }
  const chamber = (axis, v, r) => {
    const edge = [[-r, belfryFloor], [r, belfryFloor]];
    for (let j = 0; j <= 6; j++)
      edge.push([r * Math.cos(j * Math.PI / 6), spring + r * Math.sin(j * Math.PI / 6)]);
    batch.face(0x211e21, edge.map(([x, h]) => point(axis, x, h, v)));
  };
  const middle = frame(f.x + u * f.tx + centre * f.nx, f.y + u * f.ty + centre * f.ny, f.tx, f.ty);
  chamber(middle, front - .31 - centre, radius * 1.02);
  chamber(frame(middle.x, middle.y, -f.tx, -f.ty), centre - back + .025, radius);
  for (const sign of [-1, 1])
    chamber(frame(middle.x, middle.y, -sign * f.nx, -sign * f.ny), w + .025, radius);
  box(batch, f, u - w - 0.19, u + w + 0.19, capZ - 0.025, capZ + 0.20,
    back - 0.19, front + 0.19, palette.stone);
  const capFrame = frame(f.x + u * f.tx, f.y + u * f.ty, f.tx, f.ty);
  const capCenter = (back + front) * 0.5;
  const cap = capZ + 0.2;
  if (palette.south) {
    box(batch, capFrame, -w * .79, w * .79, cap, cap + wide * .22,
      capCenter - w * .79, capCenter + w * .79, palette.body);
    box(batch, capFrame, -w * .87, w * .87, cap + wide * .20, cap + wide * .27,
      capCenter - w * .87, capCenter + w * .87, palette.barra);
    lathe(batch, capFrame, [[w * .91, cap + wide * .27], [0, cap + crown]],
      4, palette.body, 0, capCenter);
  } else {
    const profile = palette.north ?
      [[w, cap], [w * 1.12, cap + crown * .25], [w * .92, cap + crown * .53],
        [w * .38, cap + crown * .79], [0, cap + crown]] :
      [[w * 1.28, cap], [0, cap + crown]];
    lathe(batch, capFrame, profile, palette.north ? (simple ? 6 : 8) : 4,
      palette.island ? palette.roof : 0x544e4a, 0, capCenter);
  }
  cross(batch, capFrame, 0, cap + crown - .03, capCenter, finial, 0x393133);
}

function sideDetails(batch, building, f, ground, eave, palette, buttresses) {
  const { vertices } = f.shape;
  for (const side of [-1, 1]) {
    let best = null;
    for (let i = 0; i < vertices.length; i++) {
      const [x, y] = vertices[i], [xx, yy] = vertices[(i + 1) % vertices.length];
      const length = Math.hypot(xx - x, yy - y);
      if (length < f.depth * 0.42) continue;
      const t = frame((x + xx) / 2, (y + yy) / 2, (xx - x) / length, (yy - y) / length);
      if ((t.nx * f.tx + t.ny * f.ty) * side < 0.8 || length <= (best?.length ?? 0)) continue;
      best = { ...t, length };
    }
    if (!best) continue;
    if (building.archetype === ARCH.CHURCH && !palette.schist) {
      batch.withStone(palette.exposed ? palette.masonry : 0, () =>
        panel(batch, best, -best.length / 2, best.length / 2, ground - .25, eave, .045, lime(palette)));
      panel(batch, best, -best.length / 2, best.length / 2, eave - .24, eave, .064, palette.roof);
    }
    if (best.length >= 11 && eave > ground + 3) {
      box(batch, best, -0.84, 0.84, ground - 0.32, ground + 2.64, -0.04, 0.17, palette.stone);
      box(batch, best, -0.63, 0.63, ground - 0.32, ground + 2.4, 0.16, 0.19, WOOD);
      // Place the lean-to only in a recessed side bay inside the projected nave envelope.
      const offset = side * ((best.x - f.x) * f.tx + (best.y - f.y) * f.ty);
      const room = Math.min(2.6, f.naveWidth / 2 - offset - 0.2);
      if (side === 1 && room > 1.4 && best.length >= 17 && eave > ground + 4.5) {
        const bay = frame(best.x, best.y, best.nx, best.ny);
        const u = best.length * 0.25;
        box(batch, best, u - 2, u + 2, ground - 0.55, ground + 3.1, -0.12, room, palette.body);
        prism(batch, bay, [[-0.1, ground + 3], [room + 0.16, ground + 3], [-0.1, ground + 4]],
          -u - 2.1, -u + 2.1, palette.roof);
      }
    }
    // A long edge of a transept or adjacent wing is not a nave flank.
    // Only dress a side aligned with the corresponding front corner.
    const lateral = (best.x - f.x) * f.tx + (best.y - f.y) * f.ty;
    if (!buttresses || Math.abs(lateral - side * f.width / 2) > 0.6 ||
        Math.abs(best.tx * f.tx + best.ty * f.ty) > 0.1) continue;
    const size = clamp(best.length / 24, 0.53, 0.88);
    for (const u of [-best.length / 4, best.length / 4]) {
      const buttress = frame(best.x + u * best.tx, best.y + u * best.ty, best.nx, best.ny);
      pinnacle(batch, building, best, u, eave, palette.barra);
      prism(batch, buttress, [[-0.7, ground - 0.45], [size, ground - 0.45],
        [size, ground + 0.55], [0.28, eave], [-0.7, eave]], -0.46, 0.46, palette.body);
      panel(batch, best, u - .46, u + .46, ground - .45, ground + .5, size + .012, palette.barra);
    }
  }
}

export function church(batch, building, f, palette, config, level, seed, tile) {
  const chapel = building.archetype === ARCH.CHAPEL;
  const monastery = building.archetype === ARCH.MONASTERY;
  const simple = level === 1;
  const ground = building.groundZ;
  const foundation = Math.min(ground, building.baseZ) - 0.40;
  const roof = ground + building.height;
  const eave = clamp(roof - Math.max(0, building.roofHeight || 0), ground + 1.6, roof);
  const w = f.width;
  const large = w >= 11 && f.shape.area >= (palette.south ? 390 : 230);
  const count = chapel || monastery || palette.azores ? 0 : large || f.towers.length === 2 ? 2 : 1;
  const towerW = clamp(w * (count === 2 ? .215 : .28), 1.18, 5);
  const singleSide = seed & 1 ? 1 : -1;
  const rise = clamp(Math.max(roof - eave + 0.10, w * (chapel ? 0.16 : 0.19)), 0.65, 5);
  const peak = pediment(batch, f, eave, w * (count === 2 ? 0.77 : 0.93), rise, { ...palette, body: lime(palette) },
    !simple && config.scroll && (palette.north || palette.schist || (!chapel && !palette.south)), simple);

  if (!simple) {
    if (palette.north || palette.schist) {
      batch.withStone(palette.masonry, () =>
        box(batch, f, -w / 2, w / 2, foundation, eave - 0.18, -0.04, 0.032, palette.body));
      // Leave the masonry plinth and lintel course exposed around the limewash.
      if (!palette.schist && !palette.exposed)
        panel(batch, f, -w * .44, w * .44, ground + .5, eave - .44, .054, lime(palette));
      for (const x of [-w * 0.46, w * 0.46]) {
        const pilaster = clamp(w * 0.037, 0.19, 0.42);
        box(batch, f, x - pilaster, x + pilaster, foundation, eave, 0, 0.22, palette.stone);
        box(batch, f, x - pilaster - 0.07, x + pilaster + 0.07, eave - 0.52, eave - 0.18, 0, 0.28, palette.stone);
      }
    }
    if (palette.south || palette.island || (!palette.north && !palette.schist)) {
      box(batch, f, -w * 0.5, w * 0.5, foundation, eave - 0.18, -0.03, 0.035, lime(palette));
      const band = clamp((eave - ground) * 0.15, 0.55, 1.12);
      const trim = clamp(w * 0.046, 0.24, 0.72);
      box(batch, f, -w / 2, w / 2, foundation, ground + band, 0.03, 0.08, palette.barra);
      for (const x of [(-w + trim) / 2, (w - trim) / 2]) {
        box(batch, f, x - trim / 2, x + trim / 2, ground + band, eave, -0.12, 0.15, palette.barra);
        if (palette.island && !palette.azores && config.masonry) {
          const step = (eave - ground - band) / 9;
          const inner = x - Math.sign(x) * trim;
          for (let i = 0; i < 9; i += 2)
            panel(batch, f, Math.min(inner, x), Math.max(inner, x),
              ground + band + i * step, ground + band + (i + 1) * step, .16, palette.stone);
        }
      }
    }
    if (level === 0 && config.portals) {
      const height = Math.min(3.9, (eave - ground) * (chapel && eave - ground >= 3.5 ? .60 : .68));
      const width = Math.min(w * 0.42, height * 0.98, clamp(w * 0.23, 2.2, 3));
      portal(batch, f, ground, width, height, palette, config.arch, !chapel);
      if (config.masonry && tile) approach(batch, tile, f, ground, width, palette);
      const room = eave - ground - height - 0.65;
      const choir = eave - .26 - room / 2;
      if (room >= .46) oculus(batch, f, choir, Math.min(1.14, w * .115, room * .46), palette.stone);
      // Split broad uninterrupted naves into three bays, clear of the tower returns.
      if (config.masonry && w >= 18 && count === 2 && room > 2 && !f.towers.length) {
        const trim = palette.south ? palette.barra : palette.stone;
        for (const sign of [-1, 1]) {
          const x = sign * w * .20, shaft = sign * w * .113;
          box(batch, f, shaft - .24, shaft + .24, foundation, eave - .16, 0, .22, trim);
          box(batch, f, shaft - .34, shaft + .34, eave - .54, eave - .18, 0, .31, trim);
          panel(batch, f, x - .66, x + .66, choir - 1.48, choir + .79, .10, trim);
          panel(batch, f, x - .46, x + .46, choir - 1.26, choir + .60, .12, 0x273337);
          box(batch, f, x - .78, x + .78, choir - 1.55, choir - 1.36, 0, .3, trim);
        }
      }
      if (palette.south && !chapel && !monastery && large && eave - ground > 5)
        porch(batch, f, ground, eave - ground, w, palette);
    }
  }
  if (palette.south) {
    for (const sign of [-1, 1]) {
      const inset = Math.min(1.5, building.height * 0.22) * 0.21 + 0.065;
      const u = count ? w * 0.24 : w / 2 - inset;
      if (u > inset) pinnacle(batch, building, f, sign * u, eave, palette.barra);
    }
  }
  if (count) {
    for (const sign of count === 2 ? [-1, 1] : [singleSide]) {
      const hint = f.towers[sign < 0 ? 0 : 1];
      const width = Math.min(building.height * 0.64, hint ? clamp(hint.width + 0.24, 1.18, 5) : towerW);
      const shift = hint ? hint.v + width * 0.25 : 0;
      const wing = hint ? frame(f.x + shift * f.nx, f.y + shift * f.ny, f.tx, f.ty) : f;
      tower(batch, wing, hint?.u ?? sign * (w * .5 - width * .5), foundation, width,
        ground + building.height * 1.59, palette, config, simple);
    }
  } else {
    const u = monastery ? singleSide * w * 0.34 : 0;
    const radius = clamp(w * (chapel ? .094 : .07), .28, chapel ? .82 : 1.08);
    const z = !monastery ? peak : Math.max(roof, eave + rise * 0.53);
    const spring = z + radius * 0.92;
    if (monastery) box(batch, f, u - radius * 1.43, u + radius * 1.43, z - 0.55, z,
      -0.65, 0.30, palette.stone);
    const bellTop = bell(batch, f, u, -0.27, spring, radius, 0.49, palette, config.arch, !simple);
    if (!monastery) cross(batch, f, u, bellTop - .07, 0, clamp(radius * 1.28, .64, 1.3), 0x3c3430,
      palette.azores ? .095 : undefined);
  }
  if (!chapel && !palette.azores) cross(batch, f, 0, peak - .07, 0, clamp(w * .115, .90, 1.85), 0x3c3430);

  const fortified = (building.flags & BF.HISTORIC) && f.depth < 29 && eave - ground >= 5;
  if (!simple && !monastery && config.masonry)
    sideDetails(batch, building, f, ground, eave, palette, palette.south &&
      (fortified || w >= 5) && f.shape.area >= f.depth * f.naveWidth * 0.88);
}
