import { readFileSync, writeFileSync } from 'node:fs';
import { coastBox } from '../../client/ground/coast-source.js';
import { makeCoastalReader, renderCoastalView } from './coastal-visibility.mjs';
import { makeWalkProbe, walks } from './promenade-r25-audit.mjs';

export async function figueiraWaterProof({ pixels = false } = {}) {
  const site = walks.find(site => site[0] === 'figueira-da-foz'), probe = await makeWalkProbe(site);
  const witnesses = { marinePatchBefore: [-62710, 54470], lowAccess: [-62714.234, 54492.574],
    beachLand: [-62740, 54495], oasisPond: [-62690.5, 54408.2] };
  const samples = Object.fromEntries(Object.entries(witnesses).map(([name, [e, n]]) => {
    const p = probe.sample(e, n), tile = probe.tileAt(e, n);
    const side = tile.coast.index.side(e, n), rendered = tile.shore.index.side(e, n);
    const edges = tile.coast.index.edges(coastBox(e, n, 0, 620));
    let shoreDistanceM = Infinity;
    for (const { x, y, bx, by } of edges) {
      const dx = bx - x, dy = by - y, span = dx * dx + dy * dy;
      if (!span) continue;
      const t = Math.max(0, Math.min(1, ((e - x) * dx + (n - y) * dy) / span));
      shoreDistanceM = Math.min(shoreDistanceM, Math.hypot(e - x - dx * t, n - y - dy * t));
    }
    return [name, { e, n, sourceCoastSide: side, renderedCoastSide: rendered, shoreDistanceM, ...p }];
  }));
  let marineCells = 0, exposedCells = 0, cells = 0;
  for (let n = 54344; n < 54528; n += 4) for (let e = -62884; e < -62664; e += 4) {
    const p = probe.sample(e + 2, n + 2);
    if (p.wet) {
      marineCells++;
      if (p.water > p.high) exposedCells++;
    }
    cells++;
  }
  probe.close();
  const result = { cells, marineCells, exposedCells, tideM: probe.tide, samples };
  if (pixels) {
    const cameras = JSON.parse(readFileSync('tools/qa/cameras/polish-w358-r19.json', 'utf8'));
    const camera = cameras.find(c => c.name === 'figueira-paredao');
    const view = await renderCoastalView(camera, makeCoastalReader(), { width: 360, height: 202 });
    const classes = Array.from(view.hits);
    let patch = 0;
    for (let i = 0; i < classes.length; i++) {
      const e = view.eastAt[i], n = view.northAt[i];
      if (view.surfaceKeys[classes[i]] === 'sea' && e >= -62884 && e < -62664 && n >= 54344 && n < 54528) patch++;
    }
    result.camera = { name: camera.name, pixels: classes.length, patchSeaPixels: patch };
  }
  return result;
}

if (import.meta.main) {
  const proof = await figueiraWaterProof({ pixels: true });
  writeFileSync(process.argv[2], JSON.stringify(proof, null, 2) + '\n');
  console.log(`${proof.marineCells} marine cells, ${proof.exposedCells} exposed, ${proof.camera.patchSeaPixels} visible water pixels`);
}
