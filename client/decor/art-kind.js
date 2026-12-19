export function artKind(tags) {
  if (tags.indoor==='yes' || tags.location==='indoor' || ['private','no'].includes(tags.access)) return;
  const type = tags.artwork_type || tags.memorial;
  if (tags.memorial==='plaque') return 'plaque';
  if (['mural','street_art','graffiti'].includes(type) || tags.street_art==='mural') return 'mural';
  if (tags.historic!=='memorial' && tags.tourism!=='artwork') return;
  if (['bust','sculpture','statue'].includes(type)) return type;
  if (tags.historic==='memorial' && (!type || ['yes','memorial','stele','obelisk','stone'].includes(type))) return 'memorial';
}
