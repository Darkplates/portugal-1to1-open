import { makeCanvas, paintPattern, PATTERNS } from '../decor/azulejo.js';
import { scale } from '../engine/quality-budgets.js';
import { FACADE_MAP_ANISOTROPY } from './facade-maps.js';

export const AZULEJO_LAYER_SIZE = 128;
export function azulejoLayerSize(quality) {
  return ['high','ultra'].includes(quality) ? scale({high:AZULEJO_LAYER_SIZE},quality) : AZULEJO_LAYER_SIZE;
}

function readAtlasPixels(image) {
  try {
    return image?.getContext?.('2d')?.getImageData?.(0, 0, image.width, image.height).data;
  } catch {
    // A replacement service may provide a texture without readable CPU pixels.
    return undefined;
  }
}

function motifBounds(image, uv) {
  const [u0, v0, u1, v1] = uv;
  const x = Math.round(u0 * image.width - .5);
  const y = Math.round(v0 * image.height - .5);
  const size = AZULEJO_LAYER_SIZE;
  if (Math.round(u1 * image.width + .5) !== x + size ||
      Math.round(v1 * image.height + .5) !== y + size ||
      x < 0 || y < 0 || x + size > image.width || y + size > image.height) return;
  return {x,y};
}

function copyMotif(data, pixels, image, uv, layer, flipY) {
  const bounds = motifBounds(image,uv);
  if (!bounds) return false;
  const {x,y}=bounds, size=AZULEJO_LAYER_SIZE;
  for (let row = 0; row < size; row++) {
    const sourceRow = flipY ? image.height - 1 - y - row : y + row;
    const start = (sourceRow * image.width + x) * 4;
    data.set(pixels.subarray(start, start + size * 4), (layer * size + row) * size * 4);
  }
  return true;
}

function renderStockMotifs(size, library, source, pixels, canvasFactory) {
  const {image}=source;
  // Only the stock vector motifs can gain detail. Alternate services keep
  // their authoritative pixels and are never silently repainted by ID.
  if (!pixels || source.flipY===false || typeof library.pick!=='function') return;
  const motifs=PATTERNS.map(pattern=>library.get?.(pattern.id));
  if (!motifs.every((motif,i)=>motif?.family===PATTERNS[i].family &&
      motif.variant===PATTERNS[i].variant && motif.metres===PATTERNS[i].metres &&
      motif.uv?.length===4 && motif.uv.every(Number.isFinite))) return;
  try {
    const base=AZULEJO_LAYER_SIZE;
    const bounds=motifs.map(motif=>motifBounds(image,motif.uv));
    if (bounds.some(entry=>!entry)) return;
    const reference=canvasFactory(image.width,image.height).getContext('2d');
    for (const [layer,{x,y}] of bounds.entries())
      paintPattern(reference,PATTERNS[layer],x,image.height-y-base,base);
    // Match the source canvas and absolute transforms so rasterized
    // antialiasing at a distant atlas origin stays byte-comparable.
    const actual=reference.getImageData(0,0,image.width,image.height).data;
    for (const {x,y} of bounds) {
      const top=image.height-y-base;
      for (let row=top;row<top+base;row++) {
        const start=(row*image.width+x)*4;
        for (let j=start;j<start+base*4;j++) if (pixels[j]!==actual[j]) return;
      }
    }
    const canvas=canvasFactory(size,size).getContext('2d');
    const layers=new Uint8Array(size*size*4*motifs.length);
    for (const [layer,pattern] of PATTERNS.entries()) {
      paintPattern(canvas,pattern,0,0,size);
      const actual=canvas.getImageData(0,0,size,size).data;
      for (let y=0;y<size;y++) {
        const from=(size-1-y)*size*4;
        layers.set(actual.subarray(from,from+size*4),(layer*size+y)*size*4);
      }
    }
    return layers;
  } catch {
    return undefined;
  }
}

export function createCeramicAtlas(ctx, three, canvasFactory=makeCanvas) {
  const rects = new Float32Array(PATTERNS.length * 4);
  const dimensions = new Float32Array(PATTERNS.length * 3);
  const richBySize=new Map();
  let library, source, filtered, previousSize, sourceVersion, disposed=false;
  function resolve() {
    if (disposed) return;
    const next = ctx.services?.azulejo;
    const texture = next?.texture;
    const size = azulejoLayerSize(ctx.settings?.quality);
    const sameSource=next===library && texture===source;
    const sameVersion=texture?.version===sourceVersion;
    if (sameSource && size===previousSize && (size===AZULEJO_LAYER_SIZE || sameVersion)) return;
    if (!sameSource || !sameVersion) richBySize.clear();
    library = next;
    source = texture;
    sourceVersion=texture?.version;
    filtered?.dispose();
    filtered = undefined;
    rects.fill(0);
    dimensions.fill(0);
    if (!source) return;
    previousSize=size;
    const image = source.image;
    const pixels = three.DataArrayTexture && readAtlasPixels(image);
    if (size>AZULEJO_LAYER_SIZE && !richBySize.has(size))
      richBySize.set(size,renderStockMotifs(size,library,source,pixels,canvasFactory));
    const richLayers = richBySize.get(size);
    const layerSize = richLayers ? size : AZULEJO_LAYER_SIZE;
    const layers = richLayers || (pixels && new Uint8Array(layerSize*layerSize*4*PATTERNS.length));
    let hasLayers = false;
    for (const [layer, { id }] of PATTERNS.entries()) {
      const motif = library.get?.(id) ?? library.patterns?.find(pattern => pattern.id === id);
      if (motif?.uv?.length !== 4 || !motif.uv.every(Number.isFinite) || !(motif.metres > 0) ||
          !Number.isFinite(motif.metres)) continue;
      const copied = Boolean(richLayers || (layers && copyMotif(layers,pixels,image,motif.uv,layer,source.flipY!==false)));
      rects.set(motif.uv, layer * 4);
      // Zero selects the fallback atlas. The isolated layers encode their
      // terminal mip as 6 + this word (1 for the legacy 128px texture).
      dimensions.set([motif.metres, Number(Boolean(motif.repeat)), copied ? Math.log2(layerSize)-6 : 0], layer * 3);
      hasLayers ||= copied;
    }
    if (hasLayers) {
      filtered = new three.DataArrayTexture(layers,layerSize,layerSize,PATTERNS.length);
      filtered.colorSpace = source.colorSpace ?? three.SRGBColorSpace;
      filtered.magFilter = three.LinearFilter;
      filtered.minFilter = three.LinearMipmapLinearFilter;
      filtered.generateMipmaps = true;
      if (richLayers) filtered.anisotropy=Math.min(FACADE_MAP_ANISOTROPY,
        ctx.renderer?.capabilities?.getMaxAnisotropy?.() || 1);
      filtered.needsUpdate = true;
    }
  }
  return {
    uniforms: {
      uBldAtlas: { get value() { resolve(); return source ?? null; } },
      uBldHasAtlas: { get value() { resolve(); return Number(Boolean(source)); } },
      uBldAtlasRects: { get value() { resolve(); return rects; } },
      uBldAtlasDimensions: { get value() { resolve(); return dimensions; } },
      uBldCeramicLayers: { get value() { resolve(); return filtered ?? null; } },
    },
    dispose() {
      disposed=true;
      filtered?.dispose();
      filtered = undefined;
      source = undefined;
      richBySize.clear();
    },
  };
}
