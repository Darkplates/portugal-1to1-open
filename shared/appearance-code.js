// PTT1 BUILDINGS byte 55. Entries in the version 1 codebook are wire IDs.
const eras = ['pre-1755', '1755-1880', '1880-1930', '1930-1960', '1960-1990', '1990+'];
const variants = [
  'pombaline', 'gaioleiro', 'lisbon-azulejo', 'art-deco', 'casa-portuguesa', 'estado-novo-civic',
  'postwar-apartment', 'contemporary', 'porto-townhouse', 'minho-solar', 'montesinho-schist',
  'alentejo-monte', 'olhao-terrace', 'aveiro-nouveau', 'costa-nova-palheiro', 'funchal-quinta',
  'santana-thatch', 'sao-miguel-chimney', 'terceira-imperio', 'church-romanesque',
  'church-gothic', 'church-manueline', 'church-mannerist', 'church-baroque', 'church-modern',
  'fort-medieval', 'fort-bastioned',
];
const firstVariant = 16;
const eraCodes = new Map(eras.map((name, i) => [name, i + 1]));
const variantCodes = new Map(variants.map((name, i) => [name, i + firstVariant]));

export function isAppearanceCode(code) {
  return Number.isInteger(code) &&
    ((code >= 0 && code <= eras.length) || (code >= firstVariant && code < firstVariant + variants.length));
}

export function encodeAppearanceCode(era, variant) {
  return variantCodes.get(variant) ?? eraCodes.get(era) ?? 0;
}

export function decodeAppearanceCode(code) {
  if (!isAppearanceCode(code) || code === 0) return {};
  return code < firstVariant
    ? { appearanceCode: code, appearanceEra: eras[code - 1] }
    : { appearanceCode: code, appearanceVariant: variants[code - firstVariant] };
}
