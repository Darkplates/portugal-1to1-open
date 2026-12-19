import { hash32 } from '../../shared/hash.js';

const coats = [0x324a66, 0x8c4c49, 0x467368, 0xb69b64, 0x7d6689, 0x4c5262,
  0x65819a, 0xa26448, 0x69764a, 0xa6a09b, 0x785044, 0x586e7b];
const props = [0, 1, 2, 3];
export const passengerHip = .445;
const shoppingBag = 2, briefcase = 4;

export function waitingProp(phase, count, briefcases, carried) {
  if (phase === briefcase && briefcases >= Math.floor(count / 4)) return 0;
  if (count <= 4 && carried && (phase === shoppingBag || phase === briefcase)) return 0;
  return phase;
}

export function connectedWaiters(people, position = p => p) {
  let best = [];
  const remaining = new Set(people);
  for (const seed of remaining) {
    remaining.delete(seed);
    const connected = [seed];
    for (const p of connected) for (const q of remaining) {
      const a = position(p), b = position(q);
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < .6 || d > 2.5) continue;
      remaining.delete(q);
      connected.push(q);
    }
    if (connected.length > best.length) best = connected;
  }
  return best;
}

export function waitingStyles(seed, count) {
  const outfits = coats.slice().sort((a, b) => hash32(seed, a, 17) - hash32(seed, b, 17));
  const personal = props.slice().sort((a, b) => hash32(seed, a, 46) - hash32(seed, b, 46));
  const heights = outfits.map((_, i) => i).sort((a, b) => hash32(seed, a, 58) - hash32(seed, b, 58));
  const styles = Array.from({ length: count }, (_, i) => ({
    top: outfits[i], stature: .884 + heights[i] * .017,
    prop: i % 4 === 3 && hash32(seed, i, 69) % 4 !== 0 ? briefcase : personal[i % 4],
  }));
  if (count <= 4 && styles.some(style => style.prop === briefcase)) {
    for (const style of styles) if (style.prop === shoppingBag) style.prop = 0;
  }
  return styles;
}
