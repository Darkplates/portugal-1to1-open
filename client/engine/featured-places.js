// Featured fast-travel destinations shown in the map's side panel.
// Every entry was resolved against the game's own place index (GET /api/places, server/places.mjs) on 2026-12-19:
// the exact record (name, kind and zone) was looked up and its coordinates copied here, so each one is a place the
// map really has. The region decides the group in the panel; kind only picks the icon and the arrival zoom.

export const FEATURED_REGIONS = Object.freeze([
  { id: 'north', label: 'North' },
  { id: 'centre', label: 'Centre' },
  { id: 'lisbon', label: 'Lisbon & Setúbal' },
  { id: 'alentejo', label: 'Alentejo' },
  { id: 'algarve', label: 'Algarve' },
  { id: 'madeira', label: 'Madeira' },
  { id: 'azores-w', label: 'Azores · Western group' },
  { id: 'azores-c', label: 'Azores · Central group' },
  { id: 'azores-e', label: 'Azores · Eastern group' },
]);

export const FEATURED_KINDS = Object.freeze(['city', 'town', 'coast', 'nature']);

export const FEATURED_PLACES = Object.freeze([
  { region: 'north', name: 'Porto', kind: 'city', zone: 0, lat: 41.15022, lon: -8.61035 },
  { region: 'north', name: 'Braga', kind: 'city', zone: 0, lat: 41.55106, lon: -8.428 },
  { region: 'north', name: 'Guimarães', kind: 'city', zone: 0, lat: 41.44177, lon: -8.29557 },
  { region: 'north', name: 'Viana do Castelo', kind: 'city', zone: 0, lat: 41.69351, lon: -8.82828 },
  { region: 'north', name: 'Bragança', kind: 'city', zone: 0, lat: 41.80712, lon: -6.75898 },
  { region: 'north', name: 'Gerês', kind: 'nature', zone: 0, lat: 41.72736, lon: -8.16309, note: 'Peneda-Gerês mountains' },
  { region: 'north', name: 'Douro Valley', kind: 'nature', zone: 0, lat: 41.19105, lon: -7.546, note: 'Pinhão, wine terraces' },
  { region: 'centre', name: 'Coimbra', kind: 'city', zone: 0, lat: 40.21119, lon: -8.42915 },
  { region: 'centre', name: 'Aveiro', kind: 'city', zone: 0, lat: 40.6405, lon: -8.65378 },
  { region: 'centre', name: 'Viseu', kind: 'city', zone: 0, lat: 40.65747, lon: -7.91387 },
  { region: 'centre', name: 'Serra da Estrela', kind: 'nature', zone: 0, lat: 40.32182, lon: -7.61381, note: 'Torre, highest point of the mainland' },
  { region: 'centre', name: 'Nazaré', kind: 'coast', zone: 0, lat: 39.60291, lon: -9.07016, note: 'Giant-wave coast' },
  { region: 'centre', name: 'Óbidos', kind: 'town', zone: 0, lat: 39.36195, lon: -9.15715, note: 'Walled town' },
  { region: 'centre', name: 'Tomar', kind: 'town', zone: 0, lat: 39.60366, lon: -8.41505 },
  { region: 'lisbon', name: 'Lisboa', kind: 'city', zone: 0, lat: 38.70775, lon: -9.13659, note: 'Capital' },
  { region: 'lisbon', name: 'Sintra', kind: 'town', zone: 0, lat: 38.79846, lon: -9.3881, note: 'Palaces in the hills' },
  { region: 'lisbon', name: 'Cabo da Roca', kind: 'coast', zone: 0, lat: 38.7809, lon: -9.49942, note: 'Westernmost cape of the mainland' },
  { region: 'lisbon', name: 'Cascais', kind: 'coast', zone: 0, lat: 38.69689, lon: -9.42045 },
  { region: 'lisbon', name: 'Setúbal', kind: 'city', zone: 0, lat: 38.52418, lon: -8.89323 },
  { region: 'lisbon', name: 'Arrábida', kind: 'nature', zone: 0, lat: 38.48125, lon: -8.98931, note: 'Coastal hills and coves' },
  { region: 'alentejo', name: 'Évora', kind: 'city', zone: 0, lat: 38.57077, lon: -7.90928 },
  { region: 'alentejo', name: 'Monsaraz', kind: 'town', zone: 0, lat: 38.44399, lon: -7.38038, note: 'Hilltop village' },
  { region: 'alentejo', name: 'Marvão', kind: 'town', zone: 0, lat: 39.39476, lon: -7.37755, note: 'Castle on a crag' },
  { region: 'alentejo', name: 'Mértola', kind: 'town', zone: 0, lat: 37.64204, lon: -7.66064 },
  { region: 'alentejo', name: 'Beja', kind: 'city', zone: 0, lat: 38.01545, lon: -7.86504 },
  { region: 'algarve', name: 'Faro', kind: 'city', zone: 0, lat: 37.01629, lon: -7.93518 },
  { region: 'algarve', name: 'Lagos', kind: 'city', zone: 0, lat: 37.1028, lon: -8.67287 },
  { region: 'algarve', name: 'Ponta da Piedade', kind: 'coast', zone: 0, lat: 37.08061, lon: -8.66942, note: 'Sea arches' },
  { region: 'algarve', name: 'Benagil', kind: 'coast', zone: 0, lat: 37.0872, lon: -8.42372, note: 'Sea cave' },
  { region: 'algarve', name: 'Cabo de São Vicente', kind: 'coast', zone: 0, lat: 37.02262, lon: -8.99661, note: 'South-west tip of Europe' },
  { region: 'algarve', name: 'Tavira', kind: 'town', zone: 0, lat: 37.12625, lon: -7.64991 },
  { region: 'madeira', name: 'Funchal', kind: 'city', zone: 1, lat: 32.64965, lon: -16.90868 },
  { region: 'madeira', name: 'Pico do Arieiro', kind: 'nature', zone: 1, lat: 32.73564, lon: -16.92833, note: 'Summit above the clouds' },
  { region: 'madeira', name: 'Pico Ruivo', kind: 'nature', zone: 1, lat: 32.75888, lon: -16.94276, note: 'Highest peak of Madeira' },
  { region: 'madeira', name: 'Porto Moniz', kind: 'coast', zone: 1, lat: 32.86696, lon: -17.16663, note: 'Lava rock pools' },
  { region: 'madeira', name: 'Ponta de São Lourenço', kind: 'nature', zone: 1, lat: 32.74489, lon: -16.68333, note: 'Eastern peninsula' },
  { region: 'madeira', name: 'Porto Santo', kind: 'town', zone: 1, lat: 33.05931, lon: -16.33366, note: 'Vila Baleira' },
  { region: 'azores-w', name: 'Flores', kind: 'town', zone: 2, lat: 39.45378, lon: -31.12852, note: 'Santa Cruz das Flores' },
  { region: 'azores-w', name: 'Corvo', kind: 'town', zone: 2, lat: 39.67324, lon: -31.11371, note: 'Vila do Corvo' },
  { region: 'azores-c', name: 'Angra do Heroísmo', kind: 'city', zone: 3, lat: 38.65932, lon: -27.21956, note: 'Terceira' },
  { region: 'azores-c', name: 'Horta', kind: 'town', zone: 3, lat: 38.5368, lon: -28.63011, note: 'Faial' },
  { region: 'azores-c', name: 'Mount Pico', kind: 'nature', zone: 3, lat: 38.46872, lon: -28.39928, note: 'Highest peak of Portugal' },
  { region: 'azores-c', name: 'Madalena', kind: 'town', zone: 3, lat: 38.53632, lon: -28.52435, note: 'Pico' },
  { region: 'azores-c', name: 'Velas', kind: 'town', zone: 3, lat: 38.67975, lon: -28.2053, note: 'São Jorge' },
  { region: 'azores-c', name: 'Santa Cruz da Graciosa', kind: 'town', zone: 3, lat: 39.08519, lon: -28.0057, note: 'Graciosa' },
  { region: 'azores-e', name: 'Ponta Delgada', kind: 'city', zone: 4, lat: 37.73934, lon: -25.66895, note: 'São Miguel' },
  { region: 'azores-e', name: 'Sete Cidades', kind: 'nature', zone: 4, lat: 37.85726, lon: -25.7888, note: 'Twin crater lakes' },
  { region: 'azores-e', name: 'Lagoa do Fogo', kind: 'nature', zone: 4, lat: 37.76942, lon: -25.48829, note: 'Crater lake' },
  { region: 'azores-e', name: 'Furnas', kind: 'nature', zone: 4, lat: 37.77247, lon: -25.31331, note: 'Hot springs valley' },
  { region: 'azores-e', name: 'Vila do Porto', kind: 'town', zone: 4, lat: 36.94807, lon: -25.14535, note: 'Santa Maria' },
].map(Object.freeze));

/** The featured places grouped by region, in panel order; regions without entries are left out. */
export function featuredGroups(places = FEATURED_PLACES, regions = FEATURED_REGIONS) {
  return regions.map(region => ({ ...region, places: places.filter(place => place.region === region.id) }))
    .filter(group => group.places.length);
}
