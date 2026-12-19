import { project } from '../../../shared/geo.js';
import { featurePosition, makeReader, ringStats } from './survey.mjs';
import { WAVE4_TARGETS } from './wave4-targets.mjs';

const read = await makeReader('data/features-v2');
const keys = process.argv.slice(2);
for (const key of keys.length ? keys : Object.keys(WAVE4_TARGETS)) {
  if (!Object.hasOwn(WAVE4_TARGETS, key)) throw new RangeError('Unknown survey target: ' + key);
  const [lat, lon, names, radius = 240] = WAVE4_TARGETS[key];
  const [x, y] = project(0, lon, lat);
  const pattern = new RegExp(names);
  const features = (await read(x, y, radius)).map(f => {
    const [e, n] = featurePosition(f);
    const area = f.rings ? Math.abs(ringStats(f.rings[0]).area) : 0;
    const name = f.tags.name?.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase() ?? '';
    return { f, e, n, area, name, distance: Math.hypot(x - e, y - n) };
  }).filter(({ f, area, name, distance }) => distance <= radius && (
    pattern.test(name) || f.t === 'b' && distance < Math.min(radius, 115) && area >= 12 ||
    f.t === 'a' && distance < 95 && !f.tags.highway ||
    distance < 120 && Object.values(f.tags).some(value => /^(cliff|wall|fountain|cave_entrance|shelter|aerialway|tower|artwork|coastline)$/.test(value))
  )).sort((a, b) => a.distance - b.distance);
  console.log('\n' + key + ' (' + features.length + ' candidates, nearest 40)');
  for (const { f, e, n, area } of features.slice(0, 40)) {
    const tags = Object.entries(f.tags).filter(([k]) => /^(name|building|historic|tourism|man_made|amenity|railway|natural|height|barrier|wall|leisure|water|aerialway|wikipedia)/.test(k));
    console.log(f.t, f.id, Math.round(e - x), Math.round(n - y), area.toFixed(), tags.map(pair => pair.join('=')).join(' '));
  }
}
