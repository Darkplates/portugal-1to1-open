import { writeFile } from 'node:fs/promises';
import { project, unproject } from '../../../shared/geo.js';
import { openTerrainStore } from '../../../pipeline/dem/terrain-store.js';
import { CATALOGUE } from './catalogue.mjs';
import { SURVEY_SITES } from './survey-sites.mjs';
import { boundsOf, pointsOf, readFeatures } from './survey.mjs';

const DEG = Math.PI / 180;
const cm = value => Math.round(value * 100) / 100;
const normalise = degrees => (degrees + 540) % 360 - 180;
const store = openTerrainStore('data/terrain');
const ground = ([e, n]) => store.sample(0, e, n, 'open');

function frame(rotation, origin = [0, 0]) {
  const c = Math.cos(rotation * DEG), s = Math.sin(rotation * DEG);
  return {
    local([e, n]) {
      e -= origin[0];
      n -= origin[1];
      return [e * c - n * s, -e * s - n * c];
    },
    world([x, z]) {
      return [origin[0] + x * c - z * s, origin[1] - x * s - z * c];
    },
  };
}

function ringCentroid(rings) {
  const [e0, n0] = rings[0][0];
  let e = 0, n = 0, area = 0;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const [x0, y0] = ring[i], [x1, y1] = ring[(i + 1) % ring.length];
      const cross = (x0 - e0) * (y1 - n0) - (x1 - e0) * (y0 - n0);
      e += (x0 + x1 - 2 * e0) * cross;
      n += (y0 + y1 - 2 * n0) * cross;
      area += cross;
    }
  }
  return Math.abs(area) < 1e-4 ? rings[0][0] : [e0 + e / (area * 3), n0 + n / (area * 3)];
}

function fit(feature, facing) {
  const points = pointsOf(feature);
  if (points.length < 2) return { rotation: 0, center: points[0], w: 0, d: 0 };
  const edges = feature.rings?.[0] ?? points;
  let best;
  for (let i = 0; i < edges.length; i++) {
    const [e0, n0] = edges[i], [e1, n1] = edges[(i + 1) % edges.length];
    if (Math.hypot(e1 - e0, n1 - n0) < 0.1) continue;
    let rotation = Math.atan2(n0 - n1, e1 - e0) / DEG;
    const preferred = (facing ?? 180) - 180;
    rotation = normalise(rotation + 90 * Math.round(normalise(preferred - rotation) / 90));
    const f = frame(rotation);
    const [x0, z0, x1, z1] = boundsOf(points.map(f.local));
    const w = x1 - x0, d = z1 - z0;
    const area = w * d;
    if (!best || area < best.area) {
      best = { rotation, area, w, d, center: f.world([(x0 + x1) / 2, (z0 + z1) / 2]) };
    }
  }
  return best;
}

// Intersect the two edges of the mapped narrow polygon in successive cross sections.
function aqueductAxis(ring, box) {
  const f = frame(box.rotation + (box.w < box.d ? 90 : 0), box.center);
  const outline = ring.map(f.local);
  const [x0, , x1] = boundsOf(outline);
  const length = x1 - x0;
  const sections = Math.ceil(length / 6);
  const axis = [];
  for (let i = 0; i <= sections; i++) {
    const x = x0 + 0.02 + (length - 0.04) * i / sections;
    const cuts = [];
    for (let j = 0; j < outline.length; j++) {
      const [a, u] = outline[j], [b, v] = outline[(j + 1) % outline.length];
      if ((a <= x) === (b <= x)) continue;
      cuts.push(u + (v - u) * (x - a) / (b - a));
    }
    if (cuts.length > 1) axis.push(f.world([x, (Math.min(...cuts) + Math.max(...cuts)) / 2]));
  }
  return axis;
}

const surveys = [];
const geometry = [];
for (const [id, [name, heightM, kind, components, aliases = []]] of Object.entries(CATALOGUE)) {
  const [lat, lon, radius] = SURVEY_SITES[id];
  const wanted = new Set(components.map(([id]) => id));
  const [e, n] = project(0, lon, lat);
  const pad = radius + 350;
  const records = new Map();
  for await (const feature of readFeatures([e - pad, n - pad, e + pad, n + pad])) {
    if (wanted.has(feature.id)) records.set(feature.id, feature);
  }
  for (const key of wanted) if (!records.has(key)) throw new Error(id + ' missing OSM ID ' + key);
  const [primaryId, , , primaryBearing] = components[0];
  const primary = records.get(primaryId);
  const fitPrimary = fit(primary, primaryBearing);
  const rotationDeg = cm(fitPrimary.rotation);
  const center = primary.rings ? ringCentroid(primary.rings) : fitPrimary.center;
  const [anchorLon, anchorLat] = unproject(0, ...center);
  const anchorGround = ground(center);
  const local = frame(rotationDeg, center).local;
  const positions = [...records.values()].flatMap(pointsOf).map(local);
  const [x0, z0, x1, z1] = boundsOf(positions);
  const modelRadius = Math.ceil(Math.max(...positions.map(([x, z]) => Math.hypot(x, z))) + 4);
  const osmIds = [], sourceIds = [];
  const parts = components.map(([key, role, h, facing]) => {
    const feature = records.get(key);
    sourceIds.push([feature.t, key]);
    if (feature.t === 'b') osmIds.push(key);
    const box = fit(feature, facing);
    const [x, z] = local(box.center).map(cm);
    const rawPath = role.endsWith('-aqueduct') && feature.rings
      ? aqueductAxis(feature.rings[0], box) : feature.pts;
    const path = rawPath?.map(point => {
      const [px, pz] = local(point);
      return [cm(px), cm(ground(point) - anchorGround), cm(pz)];
    });
    const rings = feature.rings?.map(ring => ring.map(point => local(point).map(cm)));
    return {
      id: key, role, x, z, y: cm(ground(box.center) - anchorGround),
      w: cm(box.w), d: cm(box.d), yaw: cm(normalise(box.rotation - rotationDeg)),
      ...(h === undefined ? {} : { h }), ...(path ? { path } : {}), ...(rings ? { rings } : {}),
    };
  });
  surveys.push({ id, name, lat: Number(anchorLat.toFixed(8)), lon: Number(anchorLon.toFixed(8)),
    radius: modelRadius, rotationDeg, kind, heightM, osmIds, sourceIds, aliases,
    widthM: cm(x1 - x0), depthM: cm(z1 - z0), groundM: cm(anchorGround) });
  geometry.push([id, parts]);
}

const header = '// Generated by generate-survey.mjs from local OSM and Copernicus data.\n';
await writeFile(new URL('survey-index.js', import.meta.url),
  header + 'export const SURVEY = [\n' + surveys.map(row => '  ' + JSON.stringify(row) + ',').join('\n') + '\n];\n');
await writeFile(new URL('footprints.js', import.meta.url),
  header + 'export const FOOTPRINTS = {\n' + geometry.map(([id, parts]) =>
    '  ' + JSON.stringify(id) + ': [\n' +
    parts.map(part => '    ' + JSON.stringify(part) + ',').join('\n') + '\n  ],'
  ).join('\n') + '\n};\n');
console.log('Surveyed ' + surveys.length + ' sites and ' + geometry.flatMap(([, parts]) => parts).length + ' components.');
