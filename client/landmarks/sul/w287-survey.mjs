import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { project, unproject } from '../../../shared/geo.js';
import { lineCentre } from '../audit/geometry.mjs';
import { centroid, featurePoints, measure, readNearby } from './survey.mjs';
import { groundAt } from './w234-survey.mjs';

const directory = fileURLToPath(new URL('../../../data/features-v4/', import.meta.url));
const degree = Math.PI / 180;
const cm = value => Math.round(value * 100) / 100 || 0;
const close = (a, b) => a[0] === b[0] && a[1] === b[1];
const open = ring => close(ring[0], ring.at(-1)) && ring.length > 1 ? ring.slice(0, -1) : ring;
const angle = value => (value + 540) % 360 - 180;

const sites = {
  'capela-de-nossa-senhora-da-rocha': {
    name: 'Capela de Nossa Senhora da Rocha', seed: [37.09594, -8.38645], radius: 155,
    heightM: 33.25, sea: true, turn: 90, lod: [130, 360],
    refs: { chapel: 'b/157926593', fort: 'l/436972178', coast: 'l/1252636698',
      cliff: 'l/1249999782', approach: 'l/82311233', eastAccess: 'l/158889847', westAccess: 'l/1498655497',
      beach: 'a/1249999772' },
    claims: ['chapel'],
    notes: 'Whitewashed chapel with a three-bay narthex and surviving walls on the restored coastal spur.',
  },
  'loios-e-palacio-cadaval': {
    name: 'Igreja e Convento dos Lóios e Palácio dos Duques de Cadaval', seed: [38.57296, -7.90693],
    radius: 110, heightM: 18.5, turn: 90, lod: [125, 320],
    refs: { church: 'b/162374707', convent: 'b/-2174123', palace: 'b/162550796',
      tower: 'b/770898236', temple: 'b/92158127' },
    claims: ['church', 'convent', 'palace', 'tower'],
    notes: 'Flamboyant Gothic church portal, convent courts and the Cadaval palace with its pentagonal tower.',
  },
  'mosteiro-de-flor-da-rosa': {
    name: 'Mosteiro de Flor da Rosa', seed: [39.30672, -7.648], radius: 105,
    heightM: 25.2, turn: 0, lod: [125, 320],
    refs: { church: 'b/-11840624', monastery: 'b/-11840623' },
    claims: ['church', 'monastery'],
    notes: 'Hospitalier fortress church, crenellated palace towers and open cloister.',
  },
  'ponte-romana-de-vila-formosa': {
    name: 'Ponte Romana de Vila Formosa', seed: [39.216044, -7.785023], radius: 95,
    heightM: 9.2, sea: true, turn: 0, lod: [155, 395],
    refs: { axis: 'l/1368442185', west: 'l/33062051', east: 'l/935392568' },
    claims: [],
    notes: 'Level granite deck with six round arches, five flood openings and pointed cutwaters.',
  },
};

export const surveySites = Object.entries(sites).map(([id, site]) => ({
  id, region: 'sul', zone: 0, seed: site.seed, radius: site.radius + 100,
  method: site.refs.axis ? 'line' : 'centroid', refs: Object.values(site.refs),
}));

export async function collectSurvey(features = directory) {
  const plans = {};
  for (const [id, site] of Object.entries(sites)) {
    const [lat, lon] = site.seed;
    const seed = project(0, lon, lat);
    const refs = new Set(Object.values(site.refs));
    const found = new Map();
    for await (const feature of readNearby(features, ...seed, site.radius + 100)) {
      const ref = `${feature.t}/${feature.id}`;
      if (refs.has(ref)) found.set(ref, feature);
      if (found.size === refs.size) break;
    }
    if (found.size !== refs.size) throw new Error(`${id}: missing ${[...refs].filter(ref => !found.has(ref))}`);
    const main = open(featurePoints(found.get(refs.values().next().value)));
    const origin = site.refs.axis ? lineCentre(main) : centroid(main);
    const groundM = cm(groundAt(...origin));
    const datum = site.sea ? 0 : groundM;
    let rotationDeg = angle(measure(main, { anchor: origin }).yaw + site.turn);
    // Orient the chapel's narthex towards the land and the Évora church towards the square.
    if (site.refs.chapel && Math.abs(rotationDeg) > 90) rotationDeg = angle(rotationDeg + 180);
    if (site.refs.temple && rotationDeg < 0) rotationDeg = angle(rotationDeg + 180);
    if ((site.refs.monastery || site.refs.axis) && Math.abs(rotationDeg) > 90) rotationDeg = angle(rotationDeg + 180);
    rotationDeg = cm(rotationDeg);
    const c = Math.cos(rotationDeg * degree), s = Math.sin(rotationDeg * degree);
    const local = ([e, n]) => {
      const dx = e - origin[0], dy = n - origin[1];
      return [cm(dx * c - dy * s), cm(-dx * s - dy * c), cm(groundAt(e, n) - datum)];
    };
    const parts = {};
    for (const [role, ref] of Object.entries(site.refs)) {
      const f = found.get(ref);
      const points = open(featurePoints(f));
      let rings = (f.rings ?? [points]).map(ring => open(ring).map(local));
      if (role === 'coast') {
        // Keep only the spur's contiguous shore trace. The large jumps at
        // either end run across the neighbouring beaches.
        const trace = rings[0];
        const tip = trace.findIndex(([x, z]) => Math.abs(x) < 10 && z > 58 && z < 68);
        if (tip < 0) throw new RangeError('Rocha promontory missing from the OSM coast');
        let start = tip, end = tip;
        const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
        while (start > 0 && gap(trace[start], trace[start - 1]) < 45 && trace[start - 1][1] > -95) start--;
        while (end < trace.length - 1 && gap(trace[end], trace[end + 1]) < 45 && trace[end + 1][1] > -95) end++;
        rings = [trace.slice(start, end + 1)];
      }
      if (role === 'west') rings = [rings[0].slice(-3)];
      parts[role] = { osm: [f.t, f.id], rings };
    }
    const [entryLon, entryLat] = unproject(0, ...origin).map(value => +value.toFixed(8));
    plans[id] = {
      entry: { id, name: site.name, zone: 0, lat: entryLat, lon: entryLon, rotationDeg, groundM,
        heightM: site.heightM, radius: site.radius, heightRef: site.sea ? 'sea' : 'ground',
        mode: site.claims.length ? 'replace' : 'structure', match: { names: [site.name] }, notes: site.notes },
      lod: site.lod,
      parts,
      osmIds: site.claims.map(role => parts[role].osm[1]),
      lineIds: site.refs.axis ? [parts.axis.osm[1]] : [],
      sourceRefs: Object.values(parts).map(part => part.osm),
    };
  }
  return plans;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const plans = await collectSurvey();
  await writeFile(new URL('./w287-plans.js', import.meta.url),
    '// OSM features-v4 and tiles-v10. Positions are [x, south, height] in the landmark frame.\n' +
    'export const plans = {\n' + Object.entries(plans).map(([id, plan]) =>
      `  ${JSON.stringify(id)}: ${JSON.stringify(plan)},\n`).join('') + '};\n');
}
