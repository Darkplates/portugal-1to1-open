// Read-only CPU model of the sea body term (client/ocean/shaders.js:359-381) vs ground irradiance.
import { pathToFileURL } from 'node:url';
const R = process.argv[2];
const imp = p => import(pathToFileURL(R + '/' + p).href);
const { solarPosition } = await imp('client/engine/solar.js');
const { diffuseSkyLight, solarLightAt } = await imp('client/sky/atmosphere.js');
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const cases = [
  ['faro 21 Jun 21:15 WEST', 37.0122, -7.935, Date.UTC(2026, 5, 21, 20, 15), [0.017, 0.088, 0.085], 'algarve'],
  ['faro 21 Jun 13:00', 37.0122, -7.935, Date.UTC(2026, 5, 21, 12, 0), [0.017, 0.088, 0.085], 'algarve'],
  ['faro 21 Jun 20:50 sunset', 37.0122, -7.935, Date.UTC(2026, 5, 21, 19, 50), [0.017, 0.088, 0.085], 'algarve'],
  ['faro 21 Jun 22:00', 37.0122, -7.935, Date.UTC(2026, 5, 21, 21, 0), [0.017, 0.088, 0.085], 'algarve'],
  ['horta 21 Jun 21:42 AZOST', 38.529, -28.628, Date.UTC(2026, 5, 21, 21, 42), [0.006, 0.027, 0.078], 'islands'],
  ['foz 4 Dec 17:30', 41.15, -8.68, Date.UTC(2026, 11, 4, 17, 30), [0.013, 0.044, 0.082], 'atlantic'],
];
for (const [name, lat, lon, t, deep] of cases) {
  const s = solarPosition(lat, lon, t); const el = s.elevation;
  const fill = diffuseSkyLight(el, 0.1, 0, 0, true); const amb = fill.ambient.map(v => Math.max(v, 0));
  const beam = solarLightAt(50, s.geometricElevation, el, 1, 0.1);
  const night = 1 - sm(-8, 3, el), day = 1 - night; const Ly = Math.sin(el * Math.PI / 180);
  const light = Math.min(2.7, beam.intensity) * day * sm(-0.035, 0.055, Ly);
  const bodyLight = amb.map(a => a * 0.85 + 0.24 + 0.55 * day);           // shaders.js:373 (sunReach=1)
  const floorShare = 0.24 / lum(bodyLight);
  const body = deep.map((d, i) => d * bodyLight[i]);
  const physical = deep.map((d, i) => d * (amb[i] * 0.85 + 0.79 * Math.min(1, light / 2.7 * Math.max(0, Ly) / 0.97)));
  const ground = amb.map((a, i) => a * fill.hemisphereIntensity + beam.intensity * beam.color[i] * Math.max(0, Ly));
  console.log(name.padEnd(26), 'el', el.toFixed(2), 'uNight', night.toFixed(3), 'day', day.toFixed(3), 'sunI', beam.intensity.toFixed(3),
    '\n   ambient', amb.map(v => v.toFixed(3)).join(','), 'bodyLight', bodyLight.map(v => v.toFixed(3)).join(','), 'floor+day share', ((0.24 + 0.55 * day) / lum(bodyLight)).toFixed(2),
    '\n   deep body lin', body.map(v => v.toFixed(4)).join(','), 'luma', lum(body).toFixed(4), '| sun-scaled body luma', lum(physical).toFixed(4),
    '\n   ground irradiance luma', lum(ground).toFixed(3));
}
