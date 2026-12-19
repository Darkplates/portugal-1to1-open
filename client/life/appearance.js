import { HAIR, OUTFITS, SKIN, WARDROBES, garmentColors, normalizeAppearance } from '../characters/appearance.js';
import { hash32 } from '../../shared/hash.js';

// Each LOD draws every look in one batch.
const JACKET = 1, SHORT_SLEEVES = 2, SHORTS = 4, SKIRT = 8, DRESSED = 16;
// Bits 5 and 6 belong to venue poses.
export const SHOE_SHIFT = 128, FEMININE = 512, LONG_JACKET = 1024, DRESS = 2048;
export const EXTRA_SHAPE_STEPS = 32;
export const SHOE_COLORS = [0x303036, 0x564138, 0xd8d7ce, 0x998365];
const CONTEXT_CELL = 32;
const REFRESHES_PER_UPDATE = 48;

export function crowdLook(value) {
  if (!value || typeof value !== 'object') return undefined;
  const { seed, wardrobe, outfit, height, build, frame, skin, hair, hairColor } = normalizeAppearance(value);
  const clothes = WARDROBES[wardrobe] ?? OUTFITS[outfit];
  const { top, bottom, trim } = garmentColors(value);
  const shoe = hash32(seed, 458) % SHOE_COLORS.length;
  const jacket = clothes.upper === 'jacket';
  const shape = DRESSED | (jacket ? JACKET : SHORT_SLEEVES) |
    (clothes.lower === 'shorts' ? SHORTS : clothes.lower === 'skirt' ? SKIRT : 0) |
    shoe * SHOE_SHIFT | (frame <= 7 ? FEMININE : 0) | (jacket && value.cold ? LONG_JACKET : 0) |
    (clothes.upper === 'dress' ? DRESS : 0);
  const quantize = channel => Math.round((trim >> channel & 255) * 31 / 255);
  return {
    // Keep the whole-number range used to classify walkers and venue modes.
    shape, packedShape: (shape & (SHOE_SHIFT - 1)) + (shape >>> 7) / EXTRA_SHAPE_STEPS,
    top, bottom, trim, shoe, hair: HAIR[hairColor], skin: SKIN[skin], hairstyle: hair,
    packedStyle: hair + 8 * (quantize(16) * 1024 + quantize(8) * 32 + quantize(0)),
    stature: height / 180, width: 0.85 + build * 0.007 + frame * 0.006,
  };
}

export class WalkerLooks {
  begin(service, zone, civilSeconds, uniforms) {
    this.service = typeof service?.appearanceAt === 'function' ? service : undefined;
    if (!this.service) {
      this.previousService = undefined;
      return;
    }
    const hour = Math.floor(civilSeconds / 3600);
    // The W46 cool-evening weight starts after 20:00, with minute resolution.
    const evening = (hour % 24 + 24) % 24 === 20 && civilSeconds - hour * 3600 >= 60;
    const wet = uniforms?.uWetness?.value >= 0.35, windy = uniforms?.uWindSpeed?.value >= 9;
    if (this.service !== this.previousService || zone !== this.zone || hour !== this.hour ||
        evening !== this.evening || wet !== this.wet || windy !== this.windy) {
      this.epoch = (this.epoch ?? 0) + 1;
      Object.assign(this, { previousService: this.service, zone, hour, evening, wet, windy });
    }
    this.remaining = REFRESHES_PER_UPDATE;
  }

  at(person, { e, n }) {
    if (!this.service) return undefined;
    const x = Math.floor(e / CONTEXT_CELL), y = Math.floor(n / CONTEXT_CELL);
    const style = person.lane.path.style, cached = person.appearance;
    if (!cached || (this.remaining > 0 &&
        (cached.epoch !== this.epoch || cached.x !== x || cached.y !== y || cached.style !== style))) {
      if (cached) this.remaining--;
      const look = crowdLook(this.service.appearanceAt(person.seed, { zone: this.zone, e, n }));
      person.appearance = { x, y, style, epoch: this.epoch, look };
    }
    return person.appearance.look;
  }
}
