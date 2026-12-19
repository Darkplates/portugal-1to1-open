import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { project, unproject, zoneForLonLat } from '../../../shared/geo.js';
import { HEADLESS_THREE } from '../../../test/landmarks/headless-three.js';
import { bearingDifference, modelLongAxis } from './geometry.mjs';
import { sources } from './sources.mjs';
import { collectSurveyControls, surveySites } from './survey-controls.mjs';

// An envelope whose length is less than 15% above its width does not have a
// stable long axis. Keep the dimensions in the report for inspection.
const elongated = axis => axis && axis.length >= 1.15 * axis.width;
const axisError = (model, osm) => elongated(model) && elongated(osm)
  ? bearingDifference(model.bearing, osm.bearing) : null;

// These Centro models trace the single OSM footprint in their roof mesh. The
// whole envelope comparison also includes decorative elements outside it.
export const tracedRoofIds = [
  'moinho-do-papel', 'museu-do-vidro', 'casa-dos-patudos', 'museu-da-ceramica-caldas',
];
export const tracedRoofMesh = mesh => !mesh.isInstancedMesh && mesh.material?.name === 'landmark.tile';

export async function measureSurvey(THREE, featuresDirectory = 'data/features-v4') {
  const rows = await collectSurveyControls(surveySites, featuresDirectory);
  return rows.map(({ site, centre, anchor, osmAxis, ensembleAxis, buildingCells }) => {
    const { id, region, zone, refs } = site;
    const source = sources[region];
    const entry = source.LANDMARKS.find(item => item.id === id);
    if (!entry || zoneForLonLat(entry.lon, entry.lat) !== zone) throw new Error(`${id}: registry zone differs from survey`);
    const current = project(zone, entry.lon, entry.lat);
    const model = source.createLandmark(id, { THREE, zone, e: current[0], n: current[1], groundZ: 0,
      settings: { quality: 'high' } });
    let modelAxis, roofAxis = null;
    try {
      model.rotation.y = -entry.rotationDeg * Math.PI / 180;
      modelAxis = modelLongAxis(model);
      if (!modelAxis) throw new Error(`${id}: model has no measurable envelope`);
      if (tracedRoofIds.includes(id)) roofAxis = modelLongAxis(model, tracedRoofMesh);
    } finally {
      source.disposeLandmark(model);
    }

    const offsetM = Math.hypot(anchor[0] - current[0], anchor[1] - current[1]);
    const [lon, lat] = unproject(zone, ...anchor).map(value => +value.toFixed(8));
    const replacementCells = new Set();
    if (entry.mode === 'replace') {
      for (const osmId of entry.buildingIds ?? entry.osmIds ?? []) {
        const cells = buildingCells.get(osmId);
        if (!cells) throw new Error(`${id}: replacement OSM b/${osmId} has no surveyed geometry`);
        for (const cell of cells) replacementCells.add(cell);
      }
    }
    return {
      id, region, zone, primary: refs[0], parts: refs.length, anchorMethod: site.method,
      centre, anchor, current,
      centreOffsetM: Math.hypot(centre[0] - current[0], centre[1] - current[1]), offsetM,
      modelAxis, osmAxis, ensembleAxis, roofAxis,
      primaryErrorDeg: axisError(modelAxis, osmAxis), ensembleErrorDeg: axisError(modelAxis, ensembleAxis),
      roofErrorDeg: axisError(roofAxis, osmAxis),
      registry: { lat: entry.lat, lon: entry.lon, rotationDeg: entry.rotationDeg },
      originCorrection: offsetM > 5 ? { id, lat, lon, rotationDeg: entry.rotationDeg } : null,
      replacementCells: [...replacementCells].sort(),
    };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [output, features] = process.argv.slice(2);
  if (!output) throw new Error('Usage: node client/landmarks/audit/measure-survey.mjs <output.json> [features-directory]');
  const local = process.env.PT1TO1_TEST_THREE;
  const THREE = local ? await import(pathToFileURL(resolve(local)).href) : HEADLESS_THREE;
  const start = performance.now();
  const rows = await measureSurvey(THREE, features);
  await writeFile(output, JSON.stringify(rows, null, 2) + '\n');
  console.log(`${rows.length} landmarks measured with ${local ? 'three.js r' + THREE.REVISION : 'the headless geometry adapter'} in ${Math.round(performance.now() - start)} ms`);
}
