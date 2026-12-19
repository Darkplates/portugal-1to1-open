import { ARCH, BF, ROOF, STYLE } from '../../shared/enums.js';
import { metres, reconcileStoreys } from './storey-pitch.js';
import { towerTags } from './tower-tags.js';

const defaults = { water_tower: 28, chimney: 30, tower: 15, mast: 30 };
export const caps = { water_tower: 60, chimney: 300, tower: 200, mast: 350 };

export function metroStyle(style) {
  return style >= STYLE.LISBOA_BAIXA_CHIADO && style <= STYLE.PORTO_MODERN || style === STYLE.BELEM;
}

export function resolveStructure(b) {
  const tags = b.tags ?? towerTags.get(b.id);
  if (!tags) return b;
  if (b.landmark || b.flags & (BF.LANDMARK | BF.UNDERGROUND | BF.OUTLINE_HAS_PARTS) ||
      b.userData?.synthetic || b.structureKind) return b;
  const kind = tags.man_made ?? tags.building;
  if (!Object.hasOwn(defaults, kind)) {
    const floors = Number(tags['building:levels'] ?? tags.levels);
    if (!tags.height && floors > 25 &&
        !metroStyle(b.style) && !(b.flags & BF.PART) && b.levels > 25 && b.height > 85) {
      return { ...b, levels: 25, height: 85 };
    }
    return reconcileStoreys(b, tags);
  }
  if (kind === 'tower' && (b.flags & BF.HISTORIC || b.archetype === ARCH.CHURCH ||
      b.archetype === ARCH.CHAPEL || b.archetype === ARCH.FORTIFICATION)) return b;
  const measured = metres(tags.height);
  const height = measured > 0 && measured <= caps[kind] ? measured :
    b.flags & BF.PART || b.minHeight > .02 ? b.height : defaults[kind];
  if (!(height > (b.minHeight ?? 0))) return b;
  return { ...b, height, structureKind: kind, levels: 1, archetype: ARCH.TOWER,
    roofShape: ROOF.FLAT, roofHeight: 0, flags: b.flags & ~BF.HAS_SHOPS };
}
