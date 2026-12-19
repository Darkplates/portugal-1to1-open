import { AREA, LC, RF, ROAD, SURF, ZONE } from '../../shared/enums.js';
import { coastShelterForTile } from '../ocean/regions.js';
import { smallRiverPlan } from '../ocean/small-rivers.js';
import { COAST_LAND } from './coastline.js';
import { isInlandLake } from './inland-shore.js';
import { cuboBasin, cuboPlazaRings } from './inland-water-surfaces.js';
import { lateralX, lateralY, offsetPolyline } from './lines.js';
import { coastalCells, coastalPlatform, LOW_COAST, PLATFORM_TOP } from './platforms.js';
import { platformRockPalette, platformRockStyle } from './platform-rock.js';
import { hasGraniteTerrainFinish } from './rock-surface.js';
import { isSquareHardscape, useSquareCover } from './square-cover.js';
import { groundSurface } from './ground-surface.js';
import { historicStreetArea, historicStreetParts, offsetHistoricStreet } from './historic-streets.js';
import { SIDEWALK_WIDTH } from './roads.js';
import { solarTilePlan } from './solar-source.js';
import { AREA_STYLE, areaSurfaceKey, hasSidewalk, pavingRegion, PAVING, roadKind, roadSurface, roadWidth, SURFACE_COLOR } from './styles.js';
import { terrainSampler, tileSize } from './terrain.js';
import { SETTLED_GUTTER, SETTLED_MASK_SIDE } from './settled-surface.js';
import { turfArea } from './turf.js';

const PALETTE = [
  0x8b925f, 0x255761, 0x42777c, 0x9b9183, 0xa39b88, 0x849554,
  0x415e41, 0x4b673c, 0x51683e, 0x8e8d60, 0xaa9e69, 0x8a8953,
  0x748650, 0x919466, 0xd7bd8c, 0x9b9485, 0x758467, 0x7d9556,
  0x8c8981, 0x99977d, 0x62804b, 0x87887c, 0x7d766d, 0xa3937d,
  0x757d4a, 0xc3b69e, 0x607957, 0xa59c79, 0x716c67,
];
const RIVER_SEDIMENT = '#746852';
const TURF_COVER = new Set([LC.GRASS, LC.PARK, LC.CORK_OAK]);

function wetGrassColor(color, cover, n, index, step, elevation, hasWater) {
  const x = index % n, y = Math.floor(index / n);
  let damp = 0;
  if (hasWater) {
    for (let dy = -2; dy <= 2; dy++) {
      if (y + dy < 0 || y + dy >= n) continue;
      for (let dx = -2; dx <= 2; dx++) {
        if (x + dx < 0 || x + dx >= n || cover[(y + dy) * n + x + dx] !== LC.WATER) continue;
        damp = Math.max(damp, 1 - 0.26 * Math.hypot(dx, dy));
      }
    }
  }
  // Use measured local concavity. Check only interior stencils so a tile
  // seam or a straight slope cannot manufacture an artificial hollow.
  if (elevation && x > 2 && y > 2 && x < n - 3 && y < n - 3) {
    const east = (x + 0.5) * step, north = (y + 0.5) * step, span = step * 2;
    const r = (elevation(east - span, north) + elevation(east + span, north) +
      elevation(east, north - span) + elevation(east, north + span)) / 4 - elevation(east, north);
    damp = Math.max(damp, 0.8 * Math.min(1, Math.max(0, (r - 0.10) / 0.90)));
  }
  if (!damp) return color;
  const mix = (shift, factor) => Math.round(((color >>> shift) & 255) * (1 + factor * damp));
  return (mix(16, -0.13) << 16) | (mix(8, 0.07) << 8) | mix(0, -0.03);
}

function grain(x, y, zone) {
  let value = Math.imul(x | 0, 0x1b873593) ^ Math.imul(y | 0, 0x85ebca6b) ^ zone;
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  return ((value ^ (value >>> 16)) & 255) / 255;
}

function axisWeights(size, n) {
  const index = new Uint16Array(size);
  const blend = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const coordinate = Math.max(0, Math.min(n - 1, (i + 0.5) * n / size - 0.5));
    const first = Math.min(n - 2, Math.floor(coordinate));
    const t = coordinate - first;
    index[i] = first;
    blend[i] = t * t * (3 - 2 * t);
  }
  return { index, blend };
}

function blendChannel(a, b, c, d, shift, u, v, noise) {
  const ab = ((a >>> shift) & 255) * (1 - u) + ((b >>> shift) & 255) * u;
  const cd = ((c >>> shift) & 255) * (1 - u) + ((d >>> shift) & 255) * u;
  return ab * (1 - v) + cd * v + noise;
}

function fillInlandColors(color, landcover, n, inland) {
  for (const index of inland) {
    const x = index % n, y = Math.floor(index / n);
    let red = 0, green = 0, blue = 0, sum = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const i = x + dx, j = y + dy;
      if (i < 0 || j < 0 || i >= n || j >= n) continue;
      const q = j * n + i;
      if (landcover[q] === LC.WATER || landcover[q] === LC.SEA) continue;
      const sample = color[q], weight = 1 / (dx * dx + dy * dy);
      red += weight * (sample >>> 16);
      green += weight * ((sample >>> 8) & 255);
      blue += weight * (sample & 255);
      sum += weight;
    }
    // Cells deep inside the mapped water are normally submerged. The
    // neighbouring dry samples in the fringe carry the surrounding pigment.
    if (sum) color[index] = (Math.round(red / sum) << 16) | (Math.round(green / sum) << 8) | Math.round(blue / sum);
  }
}

/** Canvas-order RGBA, north at the first row. No browser APIs are needed. */
export function rasterGroundColors(tile, size) {
  const { cover } = groundSurface(tile, size >= SETTLED_MASK_SIDE);
  return rasterColors(tile, size, cover);
}

function rasterColors(tile, size, grid, paint, pixels = new Uint8ClampedArray(size * size * 4)) {
  const valid = Number.isInteger(grid?.n) && grid.n >= 2 && grid.cls?.length === grid.n * grid.n;
  const n = valid ? grid.n : 2;
  const cls = valid ? grid.cls : new Uint8Array(4).fill(grid?.cls?.[0] ?? LC.DEFAULT);
  const side = tileSize(tile), step = side / n;
  const original = valid && tile.landcover?.n === n ? tile.landcover.cls : cls;
  const hasWater = original.includes(LC.WATER);
  const coast = tile.zone === ZONE.MAINLAND && hasWater
    ? coastShelterForTile(tile.originX, tile.originY, side) : undefined;
  const localLake = tile.areas?.some(isInlandLake);
  const inland = [];
  // Tidal reaches and lake drawdown already get their own shore pigment.
  // Do not infer freshwater turf moisture from those shoreline cells.
  const inferMoisture = !coast && !localLake;
  const relief = inferMoisture && (tile.level ?? 0) <= 1 && tile.terrain?.heights?.length &&
    cls.some(value => TURF_COVER.has(value)) ? terrainSampler(tile) : undefined;
  const color = Uint32Array.from(cls, (value, i) => {
    if (original[i] === LC.WATER && value !== LC.SEA && !coast?.(tile.originX + (i % n + 0.5) * step,
      tile.originY + (Math.floor(i / n) + 0.5) * step, false)) {
      if (value === LC.DEFAULT || localLake) inland.push(i);
      return PALETTE[LC.DEFAULT];
    }
    const pigment = PALETTE[value] ?? PALETTE[LC.DEFAULT];
    return inferMoisture && (hasWater || relief) && TURF_COVER.has(value) ?
      wetGrassColor(pigment, original, n, i, step, relief, hasWater) : pigment;
  });
  if (inland.length && inland.length < color.length) fillInlandColors(color, original, n, inland);
  const { index, blend } = axisWeights(size, n);
  const metres = side / size;
  const low = (tile.level ?? 0) <= 1 && tile.terrain?.heights?.some(h => h <= PLATFORM_TOP);
  const platform = low && coastalPlatform(tile, side, metres * Math.SQRT2);
  const dryCoast = platform && platform.raster(size);
  const sample = platform && terrainSampler(tile);
  const coastCells = Math.min(64, Math.max(1, Math.ceil(side / 8)));
  const nearCoast = platform && coastalCells(platform.edges, coastCells, side / coastCells);
  const coastPixel = nearCoast && Uint16Array.from({ length: size }, (_, i) => Math.floor((i + 0.5) * coastCells / size));
  const platformPigment = platform && platformRockPalette(platformRockStyle(tile, side))
    .reduce((rgb, value) => (rgb << 8) | Math.round(255 * (1.055 * (value * 0.60) ** (1 / 2.4) - 0.055)), 0);
  const noiseAxis = origin => Int32Array.from({ length: size }, (_, i) => Math.floor(((origin || 0) + (i + 0.5) * metres) / 4));
  const noiseX = noiseAxis(tile.originX);
  const noiseY = noiseAxis(tile.originY);
  const zone = Math.imul(tile.zone ?? 0, 0x27d4eb2d);
  let p = 0;
  for (let j = size - 1; j >= 0; j--) {
    const row = index[j] * n;
    const v = blend[j];
    for (let i = 0; i < size; i++) {
      const q = row + index[i];
      const u = blend[i];
      const noise = (grain(noiseX[i], noiseY[j], zone) - 0.5) * 5;
      let a = color[q], b = color[q + 1], c = color[q + n], d = color[q + n + 1];
      // Check the vector coast at bitmap resolution. The surrounding raster
      // texels can still contribute sea pigment on the mapped dry side.
      if (dryCoast) {
        const land = dryCoast === COAST_LAND || dryCoast[j * size + i] === COAST_LAND;
        const x = (i + 0.5) * metres, y = (j + 0.5) * metres;
        const seaBleed = land &&
          (a === PALETTE[LC.SEA] || b === PALETTE[LC.SEA] || c === PALETTE[LC.SEA] || d === PALETTE[LC.SEA]);
        const near = nearCoast[coastPixel[j] * coastCells + coastPixel[i]];
        const height = near ? sample(x, y) : Infinity;
        let rock = near && platform.rockPad(x, y, height, land);
        if (near && !rock && (height > PLATFORM_TOP || !land && height < 0) && platform.rockPad(x, y, 0, land)) {
          // A painted texel can contribute to fragments on either side of the
          // height contour. Test the corners of its filter footprint as well.
          const sw = sample(x - metres, y - metres), se = sample(x + metres, y - metres);
          const nw = sample(x - metres, y + metres), ne = sample(x + metres, y + metres);
          rock = Math.max(sw, se, nw, ne) >= 0 && Math.min(height, sw, se, nw, ne) <= PLATFORM_TOP;
        }
        const pad = rock || land && height <= LOW_COAST;
        const type = rock ? 0 : seaBleed || pad ? platform.substrate(x, y, pad) : -1;
        if (type >= 0) {
          if (pad && type === 0 && paint) {
            const rockPads = paint.rockPads ??= new Uint8Array(size ** 2);
            rockPads[(size - 1 - j) * size + i] = 1;
          }
          const ground = type === 1 ? PALETTE[LC.SAND] : platformPigment;
          if (pad || a === PALETTE[LC.SEA]) a = ground;
          if (pad || b === PALETTE[LC.SEA]) b = ground;
          if (pad || c === PALETTE[LC.SEA]) c = ground;
          if (pad || d === PALETTE[LC.SEA]) d = ground;
        }
      }
      pixels[p++] = blendChannel(a, b, c, d, 16, u, v, noise);
      pixels[p++] = blendChannel(a, b, c, d, 8, u, v, noise);
      pixels[p++] = blendChannel(a, b, c, d, 0, u, v, noise);
      pixels[p++] = 255;
    }
  }
  return pixels;
}

function swath(sections, right, left) {
  const quads = new Float32Array(Math.max(0, sections.length - 1) * 8);
  let i = 0;
  for (let j = 1; j < sections.length; j++) {
    const a = sections[j - 1];
    const b = sections[j];
    quads[i++] = lateralX(a, right);
    quads[i++] = lateralY(a, right);
    quads[i++] = lateralX(b, right);
    quads[i++] = lateralY(b, right);
    quads[i++] = lateralX(b, left);
    quads[i++] = lateralY(b, left);
    quads[i++] = lateralX(a, left);
    quads[i++] = lateralY(a, left);
  }
  return quads;
}

/** Ordered fill commands in tile-local metres. Areas use even-odd rings. */
export function groundPaintLayers(tile) {
  const areas = [];
  const paving = [];
  const region = pavingRegion(tile);
  const squareCover = useSquareCover(tile, region);
  const cubo = cuboBasin(tile);
  const solar = solarTilePlan(tile);
  const river = smallRiverPlan(tile);
  // The regional finish reads the baked rock field with filtering. Painting
  // its source polygons again would put an opaque edge back into the bitmap.
  const granite = hasGraniteTerrainFinish(tile) && tile.landcover?.cls?.includes(LC.ROCK);
  for (const area of tile.areas ?? []) {
    const style = AREA_STYLE[area.cls];
    if (!style || solar.suppressed.has(area) || !area.rings?.[0] || area.rings[0].length < 6 ||
        granite && area.cls === AREA.ROCK || isInlandLake(area)) continue;
    const rings = cuboPlazaRings(area, cubo).filter(ring => ring.length >= 6 && ring.length % 2 === 0 && ring.every(Number.isFinite));
    if (rings[0] !== area.rings[0]) continue;
    if (area.cls === AREA.PLAZA || area.cls === AREA.FOOTWAY_AREA) {
      const color = areaSurfaceKey(area, region) === 'gnd.sett' ? '#9c978f' : '#c5c2b5';
      paving.push({ color, order: style[2], rings, ...(squareCover && { opaque: true }) });
    } else if (squareCover && isSquareHardscape(area)) {
      paving.push({ color: style[1], order: style[2], rings, opaque: true });
    } else {
      const botanical = area.cls === AREA.GRASS || area.cls === AREA.GARDEN;
      // The park boundary includes its paved walks. The detailed mapped
      // flowerbeds in Jardim Manuel Bívar carry their own vegetation.
      const bivar = squareCover && area.id === 182775845;
      const bathingLawn = turfArea(tile, area) === 1;
      areas.push({ color: bathingLawn ? '#7b914e' : river?.areas.has(area) ? RIVER_SEDIMENT : bivar ? '#c5c2b5' : style[1],
        order: bivar ? 3 : style[2], rings,
        ...(squareCover && (botanical || bivar) && { opaque: true }) });
    }
  }
  areas.sort((a, b) => a.order - b.order);
  if (squareCover) paving.sort((a, b) => a.order - b.order);
  const sidewalks = [];
  const roads = [];
  const historicArea = historicStreetArea(tile);
  for (const road of tile.roads ?? []) {
    if (road.flags & RF.TUNNEL || ((tile.level ?? 0) === 0 && road.flags & RF.BRIDGE)) continue;
    const parts = historicArea && historicStreetParts(tile, historicArea, road);
    if (parts) for (const part of parts) paintRoad(part, road);
    else paintRoad(road);
  }
  return [...areas, ...roads.filter(road => road.order === -1), ...paving, ...roads.filter(road => road.order === 0),
    ...sidewalks, ...roads.filter(road => road.order === 1)];

  function paintRoad(road, source) {
    const kind = roadKind(road);
    if (!kind) return;
    const dedicated = kind === 'rail' || kind === 'tram';
    const half = roadWidth(road, kind) * 0.5 + (dedicated ? 0.48 : 0);
    const left = hasSidewalk(road, 1);
    const right = hasSidewalk(road, -1);
    const maxOffset = half + (left || right ? SIDEWALK_WIDTH : 0);
    const path = road.historicRange ? offsetHistoricStreet(road, source, maxOffset) :
      offsetPolyline(road.pts, road.z, maxOffset);
    if (!path.length) return;
    if (left) sidewalks.push({ color: '#cabb9e', quads: swath(path.sections, half, half + SIDEWALK_WIDTH) });
    if (right) sidewalks.push({ color: '#cabb9e', quads: swath(path.sections, -half - SIDEWALK_WIDTH, -half) });
    const surface = roadSurface(road);
    const pedestrian = road.cls === ROAD.PEDESTRIAN || road.cls === ROAD.FOOTWAY || road.cls === ROAD.PATH;
    const limestone = pedestrian && (surface === SURF.CALCADA || surface === SURF.SETT && region.sett !== PAVING.GRANITE);
    const color = river?.roads.has(source ?? road) ? RIVER_SEDIMENT :
      road.historicColour ?? (kind === 'water' ? '#3d787d' : dedicated ? '#77706b' :
        limestone ? '#c5c2b5' : SURFACE_COLOR[surface] ?? '#555456');
    roads.push({ color, quads: swath(path.sections, -half, half), order: pedestrian ? -1 : kind === 'water' || kind === 'tram' ? 0 : 1 });
  }
}

function polygon(context, coordinates, start, end) {
  context.moveTo(coordinates[start], coordinates[start + 1]);
  for (let i = start + 2; i + 1 < end; i += 2) context.lineTo(coordinates[i], coordinates[i + 1]);
  context.closePath();
}

export function paintGroundTexture(tile, size = 512) {
  if (!Number.isInteger(size) || size <= 0) throw new RangeError('Ground texture size must be a positive integer');
  // L0 ribbons and polygons carry their own colour and close-up detail. The
  // bitmap supplies a coverage map under them and filtered detail comes from GLSL.
  if ((tile.level ?? 0) === 0) size = Math.min(size, 512);
  const { landcover, cover, surface } = groundSurface(tile, size >= SETTLED_MASK_SIDE, true);
  const paving = surface?.paving?.side <= size ? surface.paving : undefined;
  // Low shares the unused right half of the 128-row frontage block.
  const compactCourt = size === 256 && paving?.side === 128;
  const court = size >= 512 || compactCourt ? surface?.buildCourt?.(size / 2) : undefined;
  // The spare row makes the extended layout distinguishable from the old
  // frontage-only bitmap without sending a separate worker message.
  const atlasHeight = surface ? size + SETTLED_GUTTER + SETTLED_MASK_SIDE +
    (paving?.side ?? 0) + (court && !compactCourt ? court.side + 1 : 0) : size;
  const canvas = new OffscreenCanvas(size, atlasHeight);
  const context = canvas.getContext('2d', { alpha: false });
  const image = context.createImageData(size, size);
  const layers = groundPaintLayers(tile);
  const paint = layers.length ? {} : undefined;
  rasterColors(tile, size, cover, paint, image.data);
  context.putImageData(image, 0, 0);
  const scale = size / tileSize(tile);
  if (surface) context.save();
  context.setTransform(scale, 0, 0, -scale, 0, size);
  context.globalAlpha = 0.9;
  if (layers.length && landcover !== tile.landcover) {
    // Exclude recovered sea from vector underpainting, including the land
    // tint from rock polygons extending below the shoreline.
    const { n, cls } = landcover;
    const original = tile.landcover.cls, step = tileSize(tile) / n;
    const recover = i => cls[i] === LC.SEA && original[i] !== LC.SEA;
    context.beginPath();
    context.rect(0, 0, tileSize(tile), tileSize(tile));
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (!recover(y * n + x)) continue;
        const start = x;
        while (x + 1 < n && recover(y * n + x + 1)) x++;
        context.rect(start * step, y * step, (x + 1 - start) * step, step);
      }
    }
    context.clip('evenodd');
  }
  const rockPads = paint?.rockPads;
  if (rockPads) {
    // Keep baked grass and non-beach sand polygons from repainting restored
    // rock. Retain the same bitmap coverage used by the base pigment.
    const side = tileSize(tile), step = side / size;
    context.beginPath();
    context.rect(0, 0, side, side);
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        if (!rockPads[j * size + i]) continue;
        const start = i;
        while (i + 1 < size && rockPads[j * size + i + 1]) i++;
        context.rect(start * step, (size - 1 - j) * step, (i + 1 - start) * step, step);
      }
    }
    context.clip('evenodd');
  }
  for (const layer of layers) {
    context.globalAlpha = layer.opaque ? 1 : 0.9;
    context.fillStyle = layer.color;
    context.beginPath();
    if (layer.rings) {
      for (const ring of layer.rings) polygon(context, ring, 0, ring.length);
      context.fill('evenodd');
    } else {
      for (let i = 0; i < layer.quads.length; i += 8) polygon(context, layer.quads, i, i + 8);
      context.fill();
    }
  }
  if (surface) {
    context.restore();
    // Keep the mask out of the colour mip footprint at the southern edge.
    context.drawImage(canvas, 0, size - 1, size, 1, 0, size, size, SETTLED_GUTTER);
    const weights = context.createImageData(SETTLED_MASK_SIDE, SETTLED_MASK_SIDE);
    weights.data.set(surface.mask);
    context.putImageData(weights, 0, size + SETTLED_GUTTER);
    if (paving) {
      const field = context.createImageData(paving.side, paving.side);
      field.data.set(paving.pixels);
      context.putImageData(field, 0, atlasHeight - paving.side);
    }
    if (surface.exposed && size >= 2 * SETTLED_MASK_SIDE) {
      const exposed = context.createImageData(SETTLED_MASK_SIDE, SETTLED_MASK_SIDE);
      exposed.data.set(surface.exposed);
      context.putImageData(exposed, SETTLED_MASK_SIDE, size + SETTLED_GUTTER);
    }
    if (court) {
      const field = context.createImageData(court.side, court.side);
      field.data.set(court.pixels);
      const row = size + SETTLED_GUTTER + SETTLED_MASK_SIDE;
      context.putImageData(field, compactCourt ? court.side : 0, row + (compactCourt ? 0 : 1));
      if (court.tone) {
        // The large court block has a free right half. Its nearest-texel
        // seed, wall shade and continuity weights share the existing map.
        field.data.set(court.tone);
        context.putImageData(field, court.side, row + 1);
      }
    }
  }
  return canvas.transferToImageBitmap();
}
