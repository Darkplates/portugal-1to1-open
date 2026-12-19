import { ARCH, BF, ROOF } from '../../shared/enums.js';

// Metres per floor, then an allowance for the roof / parapet in metres.
// These are rendering priors, not surveyed dimensions or planning limits.
export const STOREY_RULES = Object.freeze({
  residential: { limit: 5, pitch: 3.2, roof: .6 },
  office: { limit: 5, pitch: 3.6, roof: 1 },
  retail: { limit: 6, pitch: 4.5, roof: 1 },
  industrial: { limit: 10, pitch: 4.8, roof: 1, estimatedLimit: 6, minimumFloors: 6 },
  generic: { limit: 6, pitch: 3.2, roof: .6 },
});

const verified = new Set([
  193025303, // Torre de Monsanto, 120 m. See the cited height inventory in NOTES.
  -19135703, // https://www.vascodagamatower.com/faqs/ (145 m)
  240817325, // https://www.skyscrapercenter.com/building/torre-sao-rafael/10147 (110 m)
]);

const uses = new Map([
  ...['apartments', 'apartment', 'residential', 'house', 'detached', 'semidetached_house',
    'terrace', 'dormitory', 'hotel'].map(type => [type, 'residential']),
  ...['office', 'office_building', 'commercial'].map(type => [type, 'office']),
  ['retail', 'retail'], ['industrial', 'industrial'], ['warehouse', 'industrial'],
]);

export function metres(raw) {
  const match = /^([0-9]+(?:[.,][0-9]+)?)\s*(m|ft|feet|'|dm)?$/i.exec(String(raw).trim());
  if (!match) return NaN;
  const unit = match[2]?.toLowerCase();
  return Number(match[1].replace(',', '.')) * (unit === 'dm' ? .1 : !unit || unit === 'm' ? 1 : .3048);
}

function useFor(b, tags) {
  const kind = tags.building ?? tags['building:part'];
  if (['church', 'chapel', 'cathedral', 'tower', 'chimney', 'hangar', 'stadium'].includes(kind) ||
      tags.amenity === 'place_of_worship' || tags.leisure === 'stadium' || tags.aeroway === 'hangar' ||
      ['tower', 'water_tower', 'mast', 'chimney'].includes(tags.man_made) ||
      [ARCH.CHURCH, ARCH.CHAPEL, ARCH.FORTIFICATION, ARCH.SPORTS_HALL, ARCH.MONASTERY].includes(b.archetype)) return;
  if (['castle', 'fort', 'monastery', 'tower'].includes(tags.historic)) return;
  if (uses.has(kind)) return uses.get(kind);
  if (kind && kind !== 'yes') return;
  if (tags.office && tags.office !== 'no') return 'office';
  // A cafe, theatre or other amenity can look like a house in the
  // heuristic classifier. Do not treat that guess as a residential tag.
  if (tags.amenity || tags.historic) return;
  if ([ARCH.MODERN_APARTMENT, ARCH.DETACHED_HOUSE, ARCH.RURAL_HOUSE, ARCH.TERRACED_HOUSE,
    ARCH.HISTORIC_TOWNHOUSE, ARCH.ART_DECO_APARTMENT, ARCH.POMBALINE_BLOCK, ARCH.HOTEL].includes(b.archetype)) {
    return 'residential';
  }
  if (b.archetype === ARCH.CONTEMPORARY) return 'office';
  if (b.archetype === ARCH.INDUSTRIAL_SHED) return 'industrial';
  if (b.archetype === ARCH.RETAIL_BOX) return 'retail';
  if (!(b.flags & BF.HISTORIC) &&
      [ARCH.GENERIC, ARCH.TOWER].includes(b.archetype)) return 'generic';
}

// Only independently tagged dimensions can establish a conflict. The codec
// also carries floor counts inferred from height, which cannot corroborate it.
export function reconcileStoreys(b, tags) {
  if (verified.has(b.id)) return b;
  let levels = Number(tags['building:levels'] ?? tags.levels);
  if (!Number.isSafeInteger(levels) || levels < 1 || levels > 65535) return b;
  const officePair = (b.id === 263734219 || b.id === 263734220) && levels === 9;
  const use = officePair ? 'office' : useFor(b, tags);
  if (!use) return b;
  let archetype = b.archetype, rule;
  if (tags.height) {
    if (!(metres(tags.height) > levels * STOREY_RULES[use].limit)) return b;
    rule = use + ' conflict';
    if (archetype === ARCH.TOWER && levels <= 3 && (use === 'generic' || use === 'residential')) {
      archetype = ARCH.DETACHED_HOUSE;
    }
  } else if (officePair) {
    // Arrabida Lake Towers office pair, design portfolio and sales plans in NOTES.
    archetype = ARCH.CONTEMPORARY;
    rule = 'Lake Towers offices';
  } else if (b.id === 96719280 && levels === 15) {
    // Teixeira Duarte construction record lists nine above-ground floors.
    levels = 9;
    rule = 'department store above ground';
  } else if (use === 'industrial' && archetype === ARCH.INDUSTRIAL_SHED &&
      levels >= STOREY_RULES.industrial.minimumFloors && b.height > levels * STOREY_RULES.industrial.estimatedLimit) {
    // The bake repeats a single-span shed clearance on every factory floor.
    rule = 'multi-storey industrial';
  } else return b;
  const { pitch, roof } = STOREY_RULES[use];
  const allowance = metres(tags['roof:height']);
  const rise = allowance >= 0 && allowance <= 8 ? allowance : roof;
  const height = levels * pitch + rise;
  if (!(height > (b.minHeight ?? 0) + .25 && height < b.height)) return b;
  const roofHeight = officePair ? 0 : Math.min(Math.max(0, b.roofHeight ?? 0), rise);
  return { ...b, archetype, levels, height, heightRule: rule, roofHeight,
    roofShape: officePair ? ROOF.FLAT : b.roofShape };
}
