import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ModelBuilder } from '../../client/landmarks/geometry.js';
import { makeMaterials } from '../../client/landmarks/materials.js';
import { createLandmark, disposeLandmark } from '../../client/landmarks/norte/index.js';
import { flushSurfaces, prism } from '../../client/landmarks/norte/geometry.js';
import { tileReader } from '../../client/landmarks/norte/w236-survey.mjs';
import { surveyFrame } from '../../client/landmarks/norte/w249-survey.mjs';
import { W264_PLANS } from '../../client/landmarks/norte/w264-plans.js';
import { bounds } from '../../pipeline/bake/geometry.js';
import { BF } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { adapter, bounds3, draw, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { baselineNorte } from './w249-evidence.mjs';
import { cameraEvidence, ringPoints } from './w264-cameras.mjs';

export const baselineCommit = '6f4aea3';
const folder = new URL('./evidence/w264/', import.meta.url);
const ctx = { THREE: adapter, settings: { quality: 'high' } };

function baselineParts(id, site, baseline, tiles) {
  const { local, world } = surveyFrame(site);
  const parts = [];
  const legacy = baseline.LANDMARKS.find(entry => entry.id === id);
  if (legacy) {
    const model = baseline.createLandmark(id, ctx);
    try {
      const location = project(0, legacy.lon, legacy.lat);
      const [x, z] = local(...location);
      model.position.set(x, tiles.ground(...location) - site.groundM, z);
      model.rotation.y = (site.rotationDeg - legacy.rotationDeg) * Math.PI / 180;
      parts.push(...partsFor(model));
    } finally { baseline.disposeLandmark(model); }
  }
  const g = new ModelBuilder(adapter, makeMaterials(adapter, ['granite', 'glass']), id);
  g.surfaces = new Map();
  for (const part of Object.values(site.parts)) {
    if (!part.rings) {
      // The decoded point drives this existing generic Props model. The two
      // simple cylinders are a comparison envelope, including its 1.96 m height.
      g.cylinder('granite', 0, -.05, 0, 1.41, .67, 12);
      g.cylinder('granite', 0, .60, 0, .37, 1.10, 8);
      g.cylinder('granite', 0, 1.65, 0, .67, .31, 12);
      continue;
    }
    const box = bounds(part.rings[0].map(([x, z]) => world(x, z)));
    const tile = tiles.tile((box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2);
    const row = tile.buildings.find(b => b.id === part.id);
    if (!row || row.flags & BF.LANDMARK) continue;
    const rings = [row.ring, ...row.holes].map(ring => ringPoints(ring)
      .map(([x, y]) => local(tile.originX + x, tile.originY + y)));
    prism(g, 'granite', rings, row.baseZ - .5 - site.groundM, row.groundZ + row.height - site.groundM);
  }
  flushSurfaces(g);
  const envelopes = g.finish();
  try { parts.push(...partsFor(envelopes)); }
  finally { disposeLandmark(envelopes); }
  return parts;
}

function write(name, data) {
  writeFileSync(new URL(name, folder), Buffer.isBuffer(data) ? data : JSON.stringify(data, null, 2) + '\n');
}

async function renderEvidence() {
  const baseline = await baselineNorte(baselineCommit);
  const tiles = tileReader();
  const cameras = await cameraEvidence(tiles);
  const metrics = {};
  mkdirSync(folder, { recursive: true });
  for (const [id, site] of Object.entries(W264_PLANS)) {
    const model = createLandmark(id, ctx, 0);
    try {
      const after = partsFor(model), before = baselineParts(id, site, baseline, tiles);
      const { point, target } = cameras.find(row => row.id === id);
      const direction = Math.atan2(point[0] - target[0], point[1] - target[2]);
      const sin = Math.sin(direction), cos = Math.cos(direction);
      const plan = ([x, y, z]) => [x, -z, y];
      const elevation = ([x, y, z]) => [x * cos - z * sin, y, x * sin + z * cos];
      for (const [view, transform] of [['plan', plan], ['elevation', elevation]]) {
        const points = [...before, ...after].flatMap(part => part.points.map(transform));
        const { minX, minY, maxX, maxY } = bounds(points);
        const frame = { minX: minX - 4, minY: minY - 4, maxX: maxX + 4, maxY: maxY + 4 };
        const rings = Object.values(site.parts).flatMap(part => part.rings ?? []);
        const outlines = view === 'plan' ? rings.map(ring => ring.map(([x, z]) => [x, -z])) : [];
        for (const [phase, parts] of [['before', before], ['after', after]]) {
          write(`${id}-${view}-${phase}.png`, draw(parts, outlines, transform, frame, { shaded: true }));
        }
      }
      metrics[id] = [0, 1, 2].map(tier => {
        const level = tier === 0 ? model : createLandmark(id, ctx, tier);
        try { return { ...meshStats(level), bounds: bounds3(partsFor(level)) }; }
        finally { if (tier !== 0) disposeLandmark(level); }
      });
    } finally { disposeLandmark(model); }
  }
  write('metrics.json', metrics);
  write('cameras.json', cameras.map(({ camera }) => camera));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await renderEvidence();
