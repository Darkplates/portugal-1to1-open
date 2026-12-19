import { hash32, mulberry32 } from '../../shared/hash.js';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export const SKIN = Object.freeze([0xf1c6a9, 0xe7b593, 0xca926c, 0xb77d57, 0x9a6241, 0x80503b, 0x654032, 0x4d302a]);
export const HAIR = Object.freeze([0x27201f, 0x44332a, 0x6a4830, 0x996949, 0xc49b66, 0x8d4932, 0x797375, 0xb8b4ac]);
export const HAIRSTYLES = Object.freeze(['Shaved', 'Crop', 'Side part', 'Curls', 'Bob', 'Ponytail', 'Bun', 'Shoulder length']);
export const FACE_SHAPES = Object.freeze(['Oval', 'Round', 'Square', 'Long', 'Heart', 'Diamond']);

const outfit = (name, upper, lower, top, bottom, trim, extra = '') =>
  Object.freeze({ name, upper, lower, top, bottom, trim, extra });

export const OUTFITS = Object.freeze([
  outfit('City casual', 'tshirt', 'trousers', 0xeee7d7, 0x3c5267, 0xd7d4cb),
  outfit('Linen and chinos', 'shirt', 'trousers', 0xa2bdc3, 0xbda381, 0x664a35),
  outfit('Atlantic layers', 'jacket', 'trousers', 0x4e6359, 0x343d4b, 0xbcb2a3),
  outfit('Summer dress', 'dress', 'skirt', 0x9d4743, 0x9d4743, 0xb58257),
  outfit('Seafront casual', 'tshirt', 'shorts', 0xa55741, 0xd2bd98, 0xf3ebd9),
  outfit('Tourist', 'shirt', 'shorts', 0xd9d3ba, 0x9d9c79, 0x576656, 'tourist'),
  outfit('Worker', 'jacket', 'trousers', 0x444f57, 0x343d43, 0x2d2927, 'vest'),
  outfit('Tram driver', 'jacket', 'trousers', 0x303d57, 0x282f43, 0x282726, 'driver'),
  outfit('Fishmonger', 'shirt', 'trousers', 0x385872, 0x4a4b52, 0x303440, 'apron'),
  outfit('Lifeguard', 'tshirt', 'shorts', 0xf4ca27, 0xe54c37, 0x36333a, 'lifeguard'),
  outfit('Generic police', 'shirt', 'trousers', 0x3d4c61, 0x242d3e, 0x23252b, 'police'),
]);

// Scene-local wardrobe extensions. W29 still sends the original outfit as a fallback.
export const WARDROBES = Object.freeze({
  'commuter-warm': outfit('Light commuter', 'shirt', 'trousers', 0x9eaab6, 0x344354, 0x453e38, 'satchel'),
  'commuter-cool': outfit('Layered commuter', 'jacket', 'trousers', 0x344650, 0x39383f, 0x4c3b32, 'satchel'),
  'street-cool': outfit('Street jacket and denim', 'jacket', 'trousers', 0x53504c, 0x354352, 0x393538),
  'tourist-warm': outfit('Warm-weather visitor', 'shirt', 'shorts', 0xd9d3ba, 0x9d9c79, 0x576656, 'tourist'),
  'tourist-cool': outfit('Layered visitor', 'jacket', 'trousers', 0x9e6748, 0x424a55, 0x585443, 'tourist'),
  'summer-dress': outfit('Light summer dress', 'dress', 'skirt', 0x9d4743, 0x9d4743, 0xb58257),
  'summer-skirt': outfit('Blouse and skirt', 'shirt', 'skirt', 0xdad7c8, 0x6a5246, 0x6d6459),
  'island-light': outfit('Island windbreaker', 'jacket', 'trousers', 0x9d6352, 0x475161, 0x5e493a, 'windbreaker'),
  'island-wet': outfit('Island rain shell', 'jacket', 'trousers', 0x567475, 0x374151, 0x333943, 'rain-shell'),
  'village-black': outfit('Black skirt and shawl', 'jacket', 'skirt', 0x242126, 0x201e24, 0x282728, 'shawl'),
  'village-cap': outfit('Cardigan and flat cap', 'jacket', 'trousers', 0x655953, 0x4d4a47, 0x38332f, 'flat-cap'),
  'academic': outfit('Academic cape', 'jacket', 'trousers', 0x26262c, 0x29272b, 0x202024, 'cape'),
  'nazare': outfit('Nazaré layered skirts', 'jacket', 'skirt', 0x823c40, 0x862d37, 0x262227, 'nazare'),
  'fisher': outfit('Harbour workwear', 'jacket', 'trousers', 0x976c35, 0x414a4d, 0x2d3536, 'workwear'),
  'varina': outfit('Fish vendor skirt and apron', 'jacket', 'skirt', 0x3e5770, 0x63434d, 0x2b2829, 'varina'),
  'shoeshine': outfit('Shoeshine apron', 'shirt', 'trousers', 0x727d80, 0x4e5053, 0x39322a, 'shoeshine'),
  'musician': outfit('Guitar player', 'jacket', 'trousers', 0x654340, 0x464b52, 0x332e2e, 'guitar'),
});

const linen = [0xe8dfce, 0xd2c6af, 0xc3b7ab, 0xa6af96, 0x94aabd, 0xb78d80, 0xbbae76, 0xdfdbd0];
const casual = [0xdad8cb, 0x657688, 0x7d8a76, 0x9b6b5b, 0xa2936a, 0x784c58, 0x434a55, 0xbcbab1];
const winter = [0x30353c, 0x4c5051, 0x3c4656, 0x555949, 0x5f4e47, 0x65505a, 0x2d3035, 0x74706b];
const rural = [0x2b2a2a, 0x403936, 0x544e4c, 0x595454, 0x64574d, 0x413f45, 0x33302c];
const denim = [0x334450, 0x51687b, 0x788b98, 0x3d3d42, 0x817766, 0x535747];
const chinos = [0xc1b294, 0x9e957e, 0x5d6452, 0x47566a, 0x908176];
const dark = [0x27292d, 0x403b3b, 0x46484c, 0x494237, 0x3b4149, 0x615953];
const details = [0x4d4641, 0x6f675b, 0x9a8b76, 0x373c42];
const accents = [0xb9684c, 0xb19651, 0x865164];

const family = (tops, bottoms) => [tops, bottoms];
const summerFamily = family(linen, chinos);
const coldFamily = family(winter, dark);
const ruralFamily = family(rural, dark);
const mixedFamily = family(casual, denim);
const wardrobeFamilies = {
  'commuter-warm': summerFamily, 'commuter-cool': coldFamily, 'street-cool': coldFamily,
  'tourist-warm': summerFamily, 'tourist-cool': coldFamily,
  'summer-dress': summerFamily, 'summer-skirt': mixedFamily,
  'island-light': mixedFamily, 'island-wet': coldFamily,
  'village-black': ruralFamily, 'village-cap': ruralFamily, academic: ruralFamily,
  nazare: mixedFamily, fisher: coldFamily, varina: mixedFamily, shoeshine: ruralFamily, musician: mixedFamily,
};
const outfitFamilies = [mixedFamily, summerFamily, coldFamily, summerFamily, summerFamily,
  summerFamily, coldFamily, coldFamily, coldFamily, summerFamily, coldFamily];

function swatch(first, colors, seed, salt) {
  const index = hash32(seed, salt) % (1 + colors.length);
  return index === 0 ? first : colors[index - 1];
}

// Keep the p1 palette and the skinned character defaults on their first swatches.
export function garmentColors(appearance = {}) {
  const { outfit, wardrobe, seed } = normalizeAppearance(appearance);
  const { top, bottom, trim, upper } = WARDROBES[wardrobe] ?? OUTFITS[outfit];
  if (!Number.isFinite(appearance?.seed)) return { top, bottom, trim };
  const selected = wardrobeFamilies[wardrobe] ?? outfitFamilies[outfit];
  const [tops, bottoms] = appearance.rural ? ruralFamily : appearance.cold ? coldFamily : selected;
  const topColor = !appearance.rural && !appearance.cold && hash32(seed, 410) % 20 === 0
    ? accents[hash32(seed, 411) % accents.length] : swatch(top, tops, seed, 412);
  return {
    top: topColor,
    bottom: upper === 'dress' ? topColor : swatch(bottom, bottoms, seed, 413),
    trim: swatch(trim, details, seed, 414),
  };
}
const HANDHELD = new Set(['cards', 'cup', 'newspaper', 'brush']);

// Widths total 48 bits. The wire version fixes both order and lookup-table indices.
const FIELDS = Object.freeze([
  ['seed', 12, 0, 4095, 25], ['height', 6, 145, 208, 174],
  ['build', 5, 0, 31, 15], ['age', 5, 0, 31, 8], ['frame', 4, 0, 15, 8],
  ['face', 3, 0, FACE_SHAPES.length - 1, 0], ['skin', 3, 0, SKIN.length - 1, 2],
  ['hair', 3, 0, HAIRSTYLES.length - 1, 2], ['hairColor', 3, 0, HAIR.length - 1, 1],
  ['outfit', 4, 0, OUTFITS.length - 1, 0],
]);
export const APPEARANCE_CODE_LENGTH = 10;

export function normalizeAppearance(value = {}) {
  const result = {};
  for (const [key, , min, max, fallback] of FIELDS) {
    const number = value?.[key];
    result[key] = Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number))) : fallback;
  }
  if (typeof value?.wardrobe === 'string' && Object.hasOwn(WARDROBES, value.wardrobe)) {
    result.wardrobe = value.wardrobe;
  }
  if (HANDHELD.has(value?.handheld)) result.handheld = value.handheld;
  return result;
}

export function encodeAppearance(value) {
  const appearance = normalizeAppearance(value);
  let bits = 0n;
  for (const [key, width, min] of FIELDS) bits = (bits << BigInt(width)) | BigInt(appearance[key] - min);
  let code = '';
  for (let i = 0; i < 8; i++) {
    code = alphabet[Number(bits & 63n)] + code;
    bits >>= 6n;
  }
  return 'p1' + code;
}

export function decodeAppearance(code) {
  if (typeof code !== 'string' || code.length !== APPEARANCE_CODE_LENGTH || !/^p1[A-Za-z0-9_-]+$/u.test(code)) return null;
  let bits = 0n;
  for (let i = 2; i < code.length; i++) bits = (bits << 6n) | BigInt(alphabet.indexOf(code[i]));
  const result = {};
  for (let i = FIELDS.length - 1; i >= 0; i--) {
    const [key, width, min, max] = FIELDS[i];
    const mask = (1n << BigInt(width)) - 1n;
    const value = Number(bits & mask) + min;
    if (value > max) return null;
    result[key] = value;
    bits >>= BigInt(width);
  }
  return normalizeAppearance(result);
}

export function seededAppearance(seed = 25, outfitIndex) {
  const integerSeed = Number.isFinite(seed) ? Math.trunc(seed) : 25;
  const normalizedSeed = integerSeed >= 0 && integerSeed <= 4095 ? integerSeed : hash32(integerSeed) & 4095;
  const rng = mulberry32(normalizedSeed);
  const integer = (min, max) => min + Math.floor(rng() * (max - min + 1));
  const frame = integer(0, 15);
  const age = integer(0, 27);
  const appearance = {
    seed: normalizedSeed, height: integer(152, 195), build: integer(4, 27), age, frame,
    face: integer(0, FACE_SHAPES.length - 1), skin: integer(0, SKIN.length - 1),
    hair: integer(0, HAIRSTYLES.length - 1), hairColor: age >= 21 ? integer(4, 7) : integer(0, 5),
    outfit: outfitIndex ?? integer(0, 4),
  };
  return normalizeAppearance(appearance);
}

export function appearanceForPlayer(id, code) {
  const decoded = decodeAppearance(code);
  if (decoded) return decoded;
  let hash = 0;
  for (const character of String(id)) hash = Math.imul(hash, 31) + character.codePointAt(0) | 0;
  return seededAppearance(hash);
}
