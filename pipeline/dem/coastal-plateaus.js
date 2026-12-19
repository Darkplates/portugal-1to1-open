import { COAST_LAND } from '../../client/ground/coastline.js';
import { project } from '../../shared/geo.js';
import { smooth } from './spatial.js';

const [capeE, capeN] = project(0, -8.99653455, 37.02297332);
export const COASTAL_PLATEAU_CONTROLS = [{
  id: 'cape-st-vincent', zone: 0, x: capeE, y: capeN,
  inland: project(0, -8.9945, 37.0233),
  // AMN lists an 86 m light and a 28 m tower. The nearby open ground is 59 m.
  height: 58, core: 128, radius: 184,
}];

/** Approved corrections use a surveyed reference and a corroborating inland control. */
export function planCoastalPlateaus(store, coastlines, controls) {
  return controls.map(({ inland, ...plateau }) => {
    const { id, zone, x, y, height } = plateau;
    const coast = coastlines[zone];
    if (coast?.side(x, y) !== COAST_LAND || coast.side(...inland) !== COAST_LAND ||
        store.sampleWater(zone, ...inland) !== 0 ||
        !(Math.abs(store.sample(zone, ...inland, 'open') - height) <= 8)) {
      throw new Error(`The ${id} plateau lacks its mapped land or inland height control`);
    }
    return plateau;
  });
}

export function intersectsPlateau(plateau, zone, { minX, minY, maxX, maxY }) {
  const { x, y, radius } = plateau;
  return plateau.zone === zone && x + radius > minX && x - radius < maxX &&
    y + radius > minY && y - radius < maxY;
}

/** Only carry a crest across continuous mapped land. Never project it across an inlet. */
export function coastalPlateauFloor(plateau, coast, x, y, side) {
  const dx = x - plateau.x, dy = y - plateau.y;
  const distance = Math.hypot(dx, dy);
  if (distance >= plateau.radius || !coast || (side ?? coast.side(x, y)) !== COAST_LAND) {
    return undefined;
  }
  const steps = Math.ceil(distance / 8);
  for (let i = 1; i < steps; i++) {
    const fraction = i / steps;
    if (coast.side(plateau.x + dx * fraction, plateau.y + dy * fraction) !== COAST_LAND) return undefined;
  }
  return plateau.height * smooth((plateau.radius - distance) / (plateau.radius - plateau.core));
}

/** Apply on the absolute PTR1 lattice while preserving original wet samples and mask codes. */
export function repairPlateauCell(source, coast, plateaus) {
  const { n, step, originX, originY, water } = source;
  const edits = new Map();
  for (const plateau of plateaus) {
    const i0 = Math.max(0, Math.ceil((plateau.x - plateau.radius - originX) / step));
    const i1 = Math.min(n - 1, Math.floor((plateau.x + plateau.radius - originX) / step));
    const j0 = Math.max(0, Math.ceil((plateau.y - plateau.radius - originY) / step));
    const j1 = Math.min(n - 1, Math.floor((plateau.y + plateau.radius - originY) / step));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const index = j * n + i;
        if (water[index] !== 0) continue;
        const height = coastalPlateauFloor(plateau, coast, originX + i * step, originY + j * step);
        if (height === undefined) continue;
        const floor = Math.fround(height);
        if (floor > Math.min(source.dsm[index], source.open[index])) {
          edits.set(index, Math.max(edits.get(index) ?? -Infinity, floor));
        }
      }
    }
  }
  if (!edits.size) return null;
  const dsm = source.dsm.slice(), open = source.open.slice();
  for (const [index, floor] of edits) {
    dsm[index] = Math.max(floor, dsm[index]);
    open[index] = Math.max(floor, open[index]);
  }
  return { dsm, open, water, changed: edits.size };
}

/** Keep the same crest at sub-lattice shoreline vertices used by the baker. */
export function indexCoastalPlateaus({ version, plateaus }, shoreCutsFor, sampleWater) {
  if (version !== 1 || !Array.isArray(plateaus) || plateaus.some(({ zone, x, y, height, core, radius }) =>
    !Number.isInteger(zone) || zone < 0 || zone > 4 || ![x, y, height, core, radius].every(Number.isFinite) ||
    height <= 0 || core < 0 || radius <= core)) {
    throw new Error('Invalid terrain coastal plateaus');
  }
  return (zone, box, coast) => {
    const oldCut = shoreCutsFor?.(zone, box, coast);
    const local = coast ? plateaus.filter(p => intersectsPlateau(p, zone, box)) : [];
    if (!local.length) return oldCut;
    return (x, y, side) => {
      const cut = oldCut?.(x, y, side);
      if (cut && cut.water !== 0) return cut;
      let floor;
      for (const plateau of local) {
        const candidate = coastalPlateauFloor(plateau, coast, x, y, side);
        if (candidate !== undefined && (floor === undefined || candidate > floor)) floor = candidate;
      }
      if (floor === undefined || sampleWater(zone, x, y) > 1) return cut;
      return { water: 0, floor: Math.max(floor, cut?.floor ?? -Infinity) };
    };
  };
}
