import { readFileSync, writeFileSync } from 'node:fs';
import { readVectors } from '../../pipeline/enrich/vectors.js';
import { projectPolygons } from '../../pipeline/enrich/spatial.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { bridgeTrafficProfile } from '../../client/landmarks/bridge-line-profile.js';

export async function municipalLookup(root = 'data/caop') {
  const polygons = [];
  for (const file of ['cont', 'mad', 'aco-ce', 'aco-w']) {
    for await (const { geometry, properties, crs } of readVectors(`${root}/${file}.gpkg`, {
      pickLayer: name => name.endsWith('_municipios'),
    })) for (const polygon of projectPolygons(geometry, crs)) {
      polygons.push({ ...polygon, name: properties.municipio });
    }
  }
  return (zone, e, n) => polygons.find(({ zone: z, box, rings }) => z === zone &&
    e >= box.minX && e <= box.maxX && n >= box.minY && n <= box.maxY && pointInPolygon(rings, e, n))?.name;
}

export function bridgeSeverity(row) {
  return [
    ['buried deck', row.sink], ['abutment step', row.step], ['grade spike', row.spike],
    ['deck contact', row.mesh?.max ?? { m: 0 }],
    ['landmark contact', row.model?.contact ?? { m: 0 }],
    ['floating abutment', row.confirmedFloat ?? { m: 0 }],
  ].sort((a, b) => b[1].m - a[1].m)[0];
}

if (import.meta.main) {
  const [results, output, source, landmarkFile] = process.argv.slice(2);
  const { rows } = JSON.parse(readFileSync(results, 'utf8'));
  const inventory = JSON.parse(readFileSync(source, 'utf8'));
  const modelAreas = new Map((landmarkFile ? JSON.parse(readFileSync(landmarkFile, 'utf8')) : [])
    .map(row => [`${row.zone}/${row.id}`, row]));
  const features = new Map(inventory.ways.map(row => [`${row.zone}/${row.id}`, row]));
  const lookup = await municipalLookup();
  const ranked = [];
  for (const row of rows) {
    const key = `${row.zone}/${row.id}`;
    const model = modelAreas.get(key);
    if (row.lengthOnDisk <= 60 || !(row.clearance.m > 4 || row.landmark || model)) continue;
    const previouslyProfiled = Boolean(bridgeTrafficProfile(row.zone, row.id));
    if (model) row.model = { ...model, contact: model.modelSurface && model.max.m > model.datum.m ? model.max : model.datum };
    const [defect, point] = bridgeSeverity(row);
    if (!(point.m > 0) || !Number.isFinite(point.e)) continue;
    const feature = features.get(key);
    const municipality = lookup(row.zone, point.e, point.n) || feature.pts.map(([e, n]) => lookup(row.zone, e, n)).find(Boolean);
    if (!landmarkFile && (!municipality || previouslyProfiled)) continue;
    ranked.push({ id: row.id, zone: row.zone, cls: row.cls, name: row.name, municipality, length: row.lengthOnDisk,
      defect, magnitude: point.m, point, landmark: row.landmark ?? model?.landmark, contact: row.mesh, model: row.model,
      previouslyProfiled, sink: row.sink, step: row.step, spike: row.spike, float: row.float });
  }
  ranked.sort((a, b) => b.magnitude - a.magnitude || a.id - b.id);
  writeFileSync(output, JSON.stringify(ranked, null, 2));
  for (const { id, cls, name, municipality, defect, magnitude, landmark } of ranked.filter(r =>
    !r.previouslyProfiled && (r.municipality || r.landmark)).slice(0, 35)) {
    console.log(id, cls, name || 'OSM way', municipality ?? 'Unassigned', defect, magnitude.toFixed(3) + ' m', landmark || 'Ground');
  }
}
