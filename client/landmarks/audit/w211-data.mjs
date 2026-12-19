import { writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LANDMARKS } from '../registry.js';
import { project, unproject, l2CellOf } from '../../../shared/geo.js';
import { readRecords } from '../../../pipeline/bake/inputs.js';
import { bounds, polygonMetrics } from '../../../pipeline/bake/geometry.js';
import { ownerOfBuilding } from '../../../pipeline/bake/features.js';

const specs = [
  ['batalha', 'mosteiro-da-batalha', -1632942, [
    ['church', 444670164], ['founder', 444670162], ['chapter', 444670166],
    ['unfinished', 444670163], ['royal', 118479939], ['afonso', 118479940],
  ]],
  ['convent', 'convento-de-cristo-charola', -6826254, [
    ['nave', 462184108], ['choir', 946166088], ['ruin', -6826253], ['charola', 462184109],
  ]],
  ['basilica', 'bom-jesus-do-monte', 146373021, []],
];

export async function readLandmarkSurvey(featuresDir = 'data/features-v4') {
  const sites = {};
  for (const [site, originId, outlineId, parts] of specs) {
    const ref = LANDMARKS.find(record => record.id === originId);
    const bucket = l2CellOf(...project(0, ref.lon, ref.lat));
    const names = new Map([['outline', outlineId], ...parts].map(([name, id]) => [id, name]));
    const features = {};
    for await (const feature of readRecords(`${featuresDir}/0/${bucket.join('_')}.ndjson.gz`, true, true)) {
      const name = names.get(feature.id);
      if (!name || !feature.rings || !['a', 'b'].includes(feature.t)) continue;
      const { id, rings, tags, t } = feature;
      const { centroid, area } = polygonMetrics(rings);
      const cell = t === 'b' ? ownerOfBuilding({ box: bounds(rings[0]) }, 2) : null;
      features[name] = { id, rings, tags, centroid, area, cell };
      if (Object.keys(features).length === names.size) break;
    }
    if (Object.keys(features).length !== names.size) throw new Error(`Incomplete ${site} survey`);
    const origin = site === 'basilica' ? features.outline.centroid : project(0, ref.lon, ref.lat);
    const rotationDeg = site === 'basilica' ? 81 : ref.rotationDeg;
    sites[site] = { origin, rotationDeg, features };
  }
  return sites;
}

export function localSurvey(sites) {
  return Object.fromEntries(Object.entries(sites).map(([name, { origin, rotationDeg, features }]) => {
    const c = Math.cos(rotationDeg * Math.PI / 180), s = Math.sin(rotationDeg * Math.PI / 180);
    const toLocal = ([x, y]) => {
      const e = x - origin[0], n = y - origin[1];
      return [c * e - s * n, -s * e - c * n].map(v => Math.round(v * 100) / 100);
    };
    return [name, Object.fromEntries(Object.entries(features).map(([part, { rings }]) =>
      [part, rings.map(ring => ring.map(toLocal))]))];
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const sites = await readLandmarkSurvey();
  const plans = localSurvey(sites);
  let output = '// OSM footprints in landmark-local metres, © OpenStreetMap contributors (ODbL).\n';
  output += '// Regenerate with node client/landmarks/audit/w211-data.mjs.\n';
  for (const [name, parts] of Object.entries(plans)) {
    output += `export const ${name}Plans = {\n`;
    for (const [part, rings] of Object.entries(parts)) {
      output += `  ${part}: [\n${rings.map(ring => '    ' + JSON.stringify(ring)).join(',\n')}\n  ],\n`;
    }
    output += '};\n';
  }
  await writeFile(fileURLToPath(new URL('../national-plans.js', import.meta.url)), output);
  for (const [site, { origin, features }] of Object.entries(sites)) {
    console.log(site, unproject(0, ...origin),
      Object.fromEntries(Object.entries(features).map(([part, { id, cell }]) => [part, [id, cell]])));
  }
}
