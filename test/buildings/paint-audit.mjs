import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { facadeVariant } from '../../client/buildings/appearance.js';
import { facadePaint } from '../../client/buildings/paint.js';
import { signedArea, cleanRing } from '../../client/buildings/polygon.js';
import { decodeTile } from '../../shared/tilecodec.js';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);

const root = process.argv[2] ?? 'data/tiles-v10';
const start = performance.now();
const counts = { tiles: 0, buildings: 0, explicit: 0, highChromaBefore: 0, highChromaAfter: 0, palheiroAfter: 0 };
const inputs = new Map();
const hex = rgb => '#' + rgb.toString(16).padStart(6, '0');
const highChroma = rgb => {
  const r = rgb >> 16, g = (rgb >> 8) & 255, b = rgb & 255;
  const high = Math.max(r, g, b);
  return high > 255 * .6 && high - Math.min(r, g, b) > high * .6;
};

function hasBuildings(bytes) {
  // PTT1 omits the BUILDINGS section when the tile contains no building
  // records. Avoid reconstructing the terrain of every empty rural tile.
  if (bytes.toString('ascii', 0, 4) !== 'PTT1' || bytes.readUInt16LE(4) !== 1) throw new Error('Unsupported tile');
  const end = 34 + 10 * bytes.readUInt16LE(32);
  for (let offset = 34; offset < end; offset += 10) {
    if (bytes.readUInt16LE(offset) === 4) return true;
  }
  return false;
}

for (const zone of readdirSync(root, { withFileTypes: true })) {
  if (!zone.isDirectory() || !/^\d+$/.test(zone.name)) continue;
  const level = join(root, zone.name, '0');
  for (const column of readdirSync(level, { withFileTypes: true })) {
    if (!column.isDirectory() || !/^-?\d+$/.test(column.name)) continue;
    const path = join(level, column.name);
    for (const file of readdirSync(path)) {
      if (!file.endsWith('.bin.gz')) continue;
      const bytes = gunzipSync(readFileSync(join(path, file)));
      counts.tiles++;
      if (!hasBuildings(bytes)) continue;
      const tile = decodeTile(bytes);
      counts.buildings += tile.buildings.length;
      for (const b of tile.buildings) {
        const rgb = b.facadeColor;
        if (rgb < 0) continue;
        const ring = cleanRing(b.ring);
        const variant = b.appearanceVariant ?? facadeVariant(b, tile, ring, signedArea(ring), b.archetype, b.style);
        const out = facadePaint(rgb, { id: b.id, variant });
        counts.explicit++;
        if (highChroma(rgb)) counts.highChromaBefore++;
        if (highChroma(out)) {
          if (variant === 'costa-nova-palheiro') counts.palheiroAfter++;
          else counts.highChromaAfter++;
        }
        let frequency = inputs.get(rgb);
        if (!frequency) inputs.set(rgb, frequency = { input: hex(rgb), total: 0, outputs: {} });
        frequency.total++;
        frequency.outputs[hex(out)] = (frequency.outputs[hex(out)] ?? 0) + 1;
      }
    }
  }
}

console.log(JSON.stringify({ root, ...counts, seconds: (performance.now() - start) / 1000,
  top: Array.from(inputs.values()).sort((a, b) => b.total - a.total || a.input.localeCompare(b.input)).slice(0, 10),
}, null, 2));
if (!counts.tiles || !counts.explicit || counts.highChromaAfter) process.exitCode = 1;
