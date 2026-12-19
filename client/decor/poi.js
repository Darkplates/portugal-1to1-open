import { PT } from '../../shared/enums.js';

// PTT1 encodes attr as an i32. Zero retains the existing point contract.
export const SHOP_POINT_ATTRS = Object.freeze({
  pastry: 1, cafe: 2, pharmacy: 3, post: 4, atm: 5, tasca: 6,
  restaurant: 7, butcher: 8, grocery: 9, florist: 10, tobacconist: 11, kiosk: 12,
});
const attrKinds = new Map(Object.entries(SHOP_POINT_ATTRS).map(([name, attr]) => [attr, name]));
const commercial = new Set([PT.POI_OTHER, PT.POI_SHOP, PT.POI_FOOD, PT.PHARMACY, PT.ATM, PT.KIOSK]);
export const isCommercePoint = point => point.kind !== PT.POI_OTHER && commercial.has(point.kind);
const exactShop = new Map([
  ['pastry', 'pastry'], ['bakery', 'pastry'], ['confectionery', 'pastry'], ['coffee', 'cafe'],
  ['butcher', 'butcher'], ['greengrocer', 'grocery'], ['grocery', 'grocery'], ['convenience', 'grocery'],
  ['florist', 'florist'], ['tobacco', 'tobacconist'], ['newsagent', 'tobacconist'], ['kiosk', 'kiosk'],
]);

export function fold(name) {
  return String(name ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

export function shopKind(point, tags = point.tags) {
  if (!commercial.has(point.kind)) return null;
  if (attrKinds.has(point.attr)) return attrKinds.get(point.attr);
  if (['barber', 'hairdresser', 'barber_shop'].includes(tags?.shop)) return 'barber';
  if (['minimarket', 'supermarket', 'general'].includes(tags?.shop)) return 'grocery';
  if (tags?.shop === 'pharmacy') return 'pharmacy';
  if (exactShop.has(tags?.shop)) return exactShop.get(tags.shop);
  if (point.kind === PT.POI_SHOP && /\b(barbearia|barbeiro|barber|barbershop|cabeleireir[oa]s?)\b/.test(fold(point.name))) return 'barber';
  return bakedKind(point, tags);
}

// Keep the existing PTT1 subtype mapping independent of display-only cues.
function bakedKind(point, tags) {
  if (!commercial.has(point.kind)) return null;
  const name = fold(point.name);
  if (point.kind === PT.PHARMACY || tags?.amenity === 'pharmacy' || /\bfarmacia\b/.test(name)) return 'pharmacy';
  if (point.kind === PT.ATM || tags?.amenity === 'atm' || /\bmultibanco\b/.test(name)) return 'atm';
  if (tags?.amenity === 'post_office' || /\b(ctt|correios)\b/.test(name)) return 'post';
  if (tags?.amenity === 'cafe' && /\b(pastelaria|confeitaria|padaria)\b/.test(name)) return 'pastry';
  if (tags?.amenity === 'cafe' && /\b(quiosque|kiosque)\b/.test(name)) return 'kiosk';
  if (/\b(tasca|taberna|taverna)\b/.test(name)) return 'tasca';
  if (exactShop.has(tags?.shop)) return exactShop.get(tags.shop);
  if (tags?.amenity === 'cafe') return 'cafe';
  if (['restaurant', 'fast_food', 'pub', 'bar', 'food_court'].includes(tags?.amenity)) return 'restaurant';
  if (/\b(pastelaria|confeitaria|padaria)\b/.test(name)) return 'pastry';
  if (point.kind === PT.POI_FOOD) return /\b(cafe|coffee|cafeteria|esplanada)\b/.test(name) ? 'cafe' : 'restaurant';
  if (/\b(talho|carnes|charcutaria)\b/.test(name)) return 'butcher';
  if (/\b(mercearia|minimercado|mini mercado|mini-mercado|minimarket|frutaria)\b/.test(name)) return 'grocery';
  if (/\b(florista|floricultura|flores)\b/.test(name)) return 'florist';
  if (/\b(tabacaria|papelaria)\b/.test(name)) return 'tobacconist';
  if (point.kind === PT.KIOSK || /\b(quiosque|kiosque)\b/.test(name)) return 'kiosk';
  return null;
}

export function shopPointAttr(kind, tags) {
  return SHOP_POINT_ATTRS[bakedKind({ kind, name: tags?.name }, tags)] ?? 0;
}
