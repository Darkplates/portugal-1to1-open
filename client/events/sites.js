import { ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { EVENT } from './calendar.js';

function site(zone, lon, lat, radius, mask, routes = {}) {
  const [e, n] = project(zone, lon, lat);
  return { zone, e, n, radius, mask, routes };
}

export const MOTIF = Object.freeze({ snow: 0, arch: 1, dove: 2, star: 3, ribbon: 4, mask: 5 });

export const SANTOS = [
  site(0, -9.1288, 38.7115, 340, EVENT.antonio), // Alfama
  site(0, -9.1367, 38.7153, 250, EVENT.antonio), // Mouraria
  site(0, -9.1470, 38.7127, 250, EVENT.antonio), // Bairro Alto
  site(0, -9.1302, 38.7178, 270, EVENT.antonio), // Graça
  site(0, -8.6134, 41.1410, 270, EVENT.joao), // Ribeira
  site(0, -8.6215, 41.1431, 295, EVENT.joao), // Miragaia
  site(0, -8.6023, 41.1416, 300, EVENT.joao), // Fontainhas
  site(0, -8.4271, 41.5500, 510, EVENT.joao), // Braga historic centre
  site(0, -8.4264, 41.5444, 300, EVENT.joao), // Braga south procession route
  site(0, -8.7645, 41.3787, 650, EVENT.pedro), // Póvoa de Varzim
  site(0, -9.1064, 38.6438, 365, EVENT.pedro), // Seixal old town
  site(0, -8.9766, 38.7080, 435, EVENT.pedro), // Montijo waterfront and old town
];

export const JOAO_SITES = SANTOS.filter(site => site.mask === EVENT.joao);
export const BLOOM_AREA = site(ZONE.MAINLAND, -9.156, 38.728, 6_300, EVENT.bloom);
export const FUNCHAL = site(ZONE.MADEIRA, -16.907, 32.645, 9_000, EVENT.christmas);

export const ROUTES = [
  site(0, -9.1407, 38.7153, 1_500, EVENT.christmas, {
    'rua augusta': MOTIF.snow, 'rua do carmo': MOTIF.arch, 'avenida da liberdade': MOTIF.dove,
  }),
  site(0, -8.6111, 41.1480, 420, EVENT.christmas, {
    'avenida dos aliados': MOTIF.star, 'praca do general humberto delgado': MOTIF.star,
  }),
  site(1, -16.9140, 32.6448, 1_650, EVENT.christmas, {
    'avenida arriaga': MOTIF.ribbon, 'avenida zarco': MOTIF.ribbon,
    'avenida do mar e das comunidades madeirenses': MOTIF.ribbon,
    'avenida sa carneiro': MOTIF.ribbon, 'avenida do infante': MOTIF.ribbon,
    'rua doutor fernao de ornelas': MOTIF.ribbon,
  }),
  site(0, -9.2580, 39.0920, 700, EVENT.torres, {
    'avenida 5 de outubro': MOTIF.mask, 'praca da republica': MOTIF.mask,
    'largo de sao pedro': MOTIF.mask, 'rua henriques nogueira': MOTIF.mask,
  }),
  site(0, -8.6250, 40.8630, 1_250, EVENT.ovar, {
    'avenida doutor francisco sa carneiro': MOTIF.mask, 'rua candido dos reis': MOTIF.mask,
    'praca da republica': MOTIF.mask, 'rua martires da republica': MOTIF.mask,
  }),
];

export const TREES = [
  { ...site(0, -9.13665, 38.70775, 0, EVENT.christmas), height: 30, width: 14, style: 0 },
  { ...site(0, -8.61082, 41.14940, 0, EVENT.christmas), height: 30, width: 14, style: 1 },
];

export function near(site, e, n) {
  return (e - site.e) ** 2 + (n - site.n) ** 2 <= site.radius ** 2;
}

export function overlaps(tile, site) {
  if (tile.zone !== site.zone) return false;
  const dx = Math.max(tile.originX - site.e, 0, site.e - tile.originX - tile.size);
  const dy = Math.max(tile.originY - site.n, 0, site.n - tile.originY - tile.size);
  return dx * dx + dy * dy <= site.radius * site.radius;
}

export const streetName = name => name?.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();
