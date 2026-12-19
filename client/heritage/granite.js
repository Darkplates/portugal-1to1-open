import { BF, MAT } from '../../shared/enums.js';
import { DATES } from './precinct-sites.js';

// v10 keeps building:material but only some construction dates survive as historical flags.
export function exposedGranite(b, area, seed, source = false) {
  const tags = b.tags ?? {};
  for (const key of ['building:material', 'building:wall', 'wall:material', 'wall']) {
    const value = tags[key]?.toLowerCase().split(';')[0].trim();
    if (/^(granite|stone|ashlar|masonry|rock|rubble)$/.test(value)) return true;
    if (/^(lime|lime_plaster|whitewash|render|plaster|stucco|painted|concrete|brick|tiles|azulejo|glass|wood)$/.test(value)) return false;
  }
  if (b.material) return b.material === MAT.GRANITE || b.material === MAT.STONE;

  const date = String(tags.start_date ?? (source ? DATES[b.id] : '') ?? '');
  const year = Number(date.match(/\b(1\d{3}|20\d\d)\b/)?.[0]);
  const old = year ? year < 1900 : /\bC1[0-9]\b|Séc\.\s*X[VIX]+/i.test(date) || !!(b.flags & BF.HISTORIC);
  const large = area >= 350;
  const threshold = year >= 1950 ? 48 : old ? (large ? 230 : 151) : large ? 161 : 107;
  // Independent of the low bit that selects the tower side, camera and tile LOD.
  return ((seed >>> 8) & 255) < threshold;
}
