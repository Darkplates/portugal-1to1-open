// Builds the grass span raster of one L0 tile on request from the blade
// runtime (grass-blades.js). Only the few tiles around the eye on High and
// Ultra need it, so it runs here rather than in every tile build.
import { loadTile } from '../engine/tile-source.js';
import { grassFieldSpans } from './grass-field.js';

// Planted beds that Landscape covers with soil get no blades. Loaded on first
// use and optional: the bridge replay tests run the ground folder against an
// archived landscape tree that predates rural gardens.
let gardens;

export async function grassFieldReply({ id, zone, x, y }, load = loadTile) {
  try {
    gardens ??= import('../landscape/rural-gardens.js').catch(() => null);
    const bed = (await gardens)?.mappedGarden;
    const tile = await load({ zone, level: 0, x, y });
    const spans = tile ? grassFieldSpans(tile, { bed }) : undefined;
    return { id, spans: spans ?? null };
  } catch (error) {
    return { id, spans: null, error: error.message };
  }
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.addEventListener('message', async ({ data }) => {
    const reply = await grassFieldReply(data);
    self.postMessage(reply, reply.spans ? [reply.spans.buffer] : []);
  });
}
