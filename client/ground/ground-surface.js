import { marineLandcover } from '../ocean/build.js';
import { settledSurface } from './settled-surface.js';
import { tileSize } from './terrain.js';
import { urbanPavingCover } from './urban-cover.js';

// The worker builds roads before it paints the bitmap. Pass the same
// frontage evidence to both without running the settlement raster twice.
const pending = new WeakMap();

export function groundSurface(tile, settled, usePrepared = false) {
  const prepared = usePrepared && pending.get(tile);
  if (usePrepared) pending.delete(tile);
  if (prepared && settled) return prepared;
  const landcover = marineLandcover(tile);
  const cover = urbanPavingCover(tile, landcover) ?? landcover;
  const surface = settled ? settledSurface(tile, cover, tileSize(tile)) : undefined;
  return { landcover, cover: surface?.cover ?? cover, surface };
}

export function prepareFrontage(tile) {
  const surface = groundSurface(tile, true);
  pending.set(tile, surface);
  return surface.surface?.paving;
}

export function frontageCoverage(field, x, y, tileSize) {
  const { side, pixels } = field;
  if (x < 0 || y < 0 || x > tileSize || y > tileSize) return 0;
  const u = Math.max(0, Math.min(side - 1, x * side / tileSize - 0.5));
  const v = Math.max(0, Math.min(side - 1, (1 - y / tileSize) * side - 0.5));
  const i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j;
  const a = (j * side + i) * 4, b = a + (i < side - 1 ? 4 : 0), row = j < side - 1 ? side * 4 : 0;
  return ((pixels[a] * (1 - s) + pixels[b] * s) * (1 - t) +
    (pixels[a + row] * (1 - s) + pixels[b + row] * s) * t) / 255;
}
