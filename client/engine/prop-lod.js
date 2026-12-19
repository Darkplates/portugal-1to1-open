const PROP_DISTANCE = {
  low: { detail: 55, shadows: 0, cars: 220, furniture: 110 },
  medium: { detail: 100, shadows: 95, cars: 320, furniture: 170 },
  high: { detail: 170, shadows: 150, cars: 430, furniture: 230 },
  ultra: { detail: 320, shadows: 360, cars: 860, furniture: 490 },
};

const SMALL_FURNITURE = new Set(['bench', 'bollard', 'post-box', 'waste-basket', 'lamp-wall', 'pharmacy-cross']);

export function staticPropKind(model, colored) {
  if (colored) return 'cars';
  return SMALL_FURNITURE.has(model) ? 'furniture' : undefined;
}

export function showStaticProp(quality, kind, distance, wasHidden = false) {
  const limit = (PROP_DISTANCE[quality] ?? PROP_DISTANCE.high)[kind] ?? Infinity;
  return distance <= limit * (wasHidden ? 0.9 : 1);
}

export function propDetail(quality, distance, wasFar = false) {
  const { detail, shadows } = PROP_DISTANCE[quality] ?? PROP_DISTANCE.high;
  return { far: distance > detail * (wasFar ? 0.85 : 1), castShadow: shadows > 0 && distance <= shadows };
}

export function distanceToTileBounds(e, n, { originX, originY, size }) {
  return Math.hypot(Math.max(originX - e, 0, e - originX - size),
    Math.max(originY - n, 0, n - originY - size));
}
