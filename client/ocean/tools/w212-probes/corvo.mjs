// Read-only probe: lakes, landcover and drawdown band around a lon/lat.
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
const R = process.argv[2];
const [lon, lat, rad] = process.argv.slice(3).map(Number);
const imp = p => import(pathToFileURL(R + '/' + p).href);
const { project, zoneForLonLat, tileOf } = await imp('shared/geo.js');
const { decodeTile } = await imp('shared/tilecodec.js');
const { LC, AREA } = await imp('shared/enums.js');
const { terrainSampler } = await imp('client/ground/terrain.js');
const { drawdownShore, drawdownWeight, isInlandLake } = await Promise.all([imp('client/ground/inland-shore.js'), imp('client/ground/drawdown-material.js')]).then(([a,b])=>({...a,...b}));
const { waterProfileForFeature, isReservoirFeature } = await imp('client/ocean/water-optics.js');
const { lakesForTile } = await imp('client/ocean/lake-mesh.js');
const zone = zoneForLonLat(lon);
const [x, y] = project(zone, lon, lat);
const lcName = Object.fromEntries(Object.entries(LC).map(([k, v]) => [v, k]));
const [tx0, ty0] = tileOf(0, x - rad, y - rad), [tx1, ty1] = tileOf(0, x + rad, y + rad);
const seen = new Map(); const hist = {}; let total=0, bandCells=0; const bandHist={}; const fbHist={};
for (let tx = tx0; tx <= tx1; tx++) for (let ty = ty0; ty <= ty1; ty++) {
  const path = `${R}/data/tiles-v10/${zone}/0/${tx}/${ty}.bin.gz`;
  if (!existsSync(path)) continue;
  const tile = decodeTile(gunzipSync(readFileSync(path)));
  tile.zone ??= zone;
  for (const a of tile.areas ?? []) if (a.cls === AREA.WATER && !seen.has(a.id)) seen.set(a.id, { id: a.id, name: a.name, z: a.z, tags: a.tags, profile: waterProfileForFeature({ ...a, zone }), reservoir: isReservoirFeature(a), inland: isInlandLake(a) });
  const lakes = lakesForTile(tile, 80);
  for (const l of lakes) if (!seen.has('L' + l.id)) seen.set('L' + l.id, { managed: l.id, name: l.name, height: l.height, profile: l.profile });
  const sample = terrainSampler(tile); const shore = drawdownShore(tile, tile.size, 4);
  const { n, cls } = tile.landcover; const out = new Float32Array(3);
  for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) {
    const px = (i + 0.5) * 4, py = (j + 0.5) * 4;
    const c = cls[j * n + i]; total++;
    if (!shore || !shore(px, py, out, 0)) continue;
    const w = out[0], level = out[1] / w, h = Math.abs(out[2]) / w;
    const fb = sample(px, py) - level;
    const k = w * drawdownWeight(fb, h);
    if (k > 0.5) { bandCells++; bandHist[lcName[c]] = (bandHist[lcName[c]] ?? 0) + 1; const b = Math.floor(fb); fbHist[b]=(fbHist[b]??0)+1; }
  }
}
console.log('zone', zone, 'xy', x.toFixed(0), y.toFixed(0));
for (const v of seen.values()) console.log(JSON.stringify(v));
console.log('band cells (4m, weight>0.5):', bandCells, 'area m2', bandCells * 16);
console.log('landcover under band', bandHist);
console.log('freeboard histogram (m) under band', fbHist);
