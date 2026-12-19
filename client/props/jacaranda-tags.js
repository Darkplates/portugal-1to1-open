export function isJacaranda(tags) {
  if (!tags) return false;
  return [tags.genus, tags.species, tags.taxon, tags.name]
    .some(value => typeof value === 'string' && /\bjacarandas?\b/i.test(value.normalize('NFD').replace(/\p{M}/gu, '')));
}
