import { buildFumaroles } from './furnas-geometry.js';
import { emitSurface, heightOn, quad, surface } from './w248-surfaces.js';

export function furnasLagoon(g, { parts }, entry, tier, ctx) {
  const vents = (ctx.w248Bootstrap ? parts.vents.filter(row => row[3] === 'large') : parts.vents)
    .map(([x, z, y, role]) => ({ x, z, y, role }));
  buildFumaroles(g, { parts: [parts.field, ...vents] }, entry, tier, ctx,
    (x, z) => heightOn(parts.grid, x, z));
  // The paths and lake remain in the Ground/Ocean passes. Set the steam and
  // mineral crust from the survey datum inside the north-bank field.
  delete g.group.userData.seatFumaroles;
  if (ctx.w248Bootstrap) return;
  const stone = surface(), sides = [12, 8, 6][tier];
  for (const [i, [x, z, y]] of parts.holes.entries()) {
    const height = y + .24, radius = .50 + .034 * (i % 3);
    const ring = Array.from({ length: sides }, (_, j) => {
      const angle = j * 2 * Math.PI / sides;
      return [Math.cos(angle), Math.sin(angle)];
    });
    const at = ([a, b], r, h) => [x + a * r, h, z + b * r];
    for (let j = 0; j < sides; j++) {
      const a = ring[j], b = ring[(j + 1) % sides];
      quad(stone, at(a, radius, y - .12), at(a, radius, height), at(b, radius, height), at(b, radius, y - .12));
      quad(stone, at(a, radius, height), at(a, radius * .75, height),
        at(b, radius * .75, height), at(b, radius, height));
      quad(stone, at(a, radius * .75, height), at(a, radius * .75, y + .015),
        at(b, radius * .75, y + .015), at(b, radius * .75, height));
    }
    if (i % 5 === 1) {
      g.cylinder('basalt', x, y + .005, z, radius * .77, .03, sides);
    } else {
      g.cylinder('wood', x, height - .01, z, radius * .88, .065, sides);
      if (tier === 0) g.box('wood', x, height + .055, z, .24, .08, .11, i * .73);
    }
  }
  emitSurface(g, 'basalt', stone, 'Stone-lined cozido holes');
}
