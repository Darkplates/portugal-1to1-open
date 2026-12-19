import { civilTime } from '../engine/solar.js';

// Heights in model metres. The secondary wash starts at a terrace, cornice
// or statue plinth. Optional limits follow the actual bell openings.
const stages = new Map([
  ['cristo-rei', [81, 2.2]],
  ['padrao-dos-descobrimentos', [22, 1.65]],
  ['torre-de-belem', [14, 1.47]],
  ['mosteiro-dos-jeronimos', [28, 1.6, 34, 39.1, 42.226, 12.215, 6]],
  ['palacio-da-pena', [18, 1.65]],
  ['torre-dos-clerigos', [40, 2.5, 51.3, 67, 0, 0, 3.35]],
  ['se-do-porto', [19, 2.25, 24.4, 28.4, 12.7, 30, 3.1, true]],
  ['se-de-lisboa', [21, 1.6, 25.7, 31.3, 11.4, 20.6, 2.45, true]],
  ['convento-de-cristo', [10, 1.9]],
  ['convento-de-cristo-charola', [13, 1.8, 20, 24, 7.24, 7.54, 2.7]],
  ['mosteiro-da-batalha', [12, 4.8]],
  ['bom-jesus-do-monte', [54, 1.7]],
  ['basilica-do-bom-jesus', [17, 1.8, 21, 25, 8.64, 21.55, 2.7, true]],
  ['templo-romano-de-evora', [5, 2.35]],
  ['castelo-de-guimaraes', [10, 4.5]],
  ['torre-da-universidade-de-coimbra', [16, 1.6, 19.7, 24.3, 0, 0, 2.65]],
  ['basilica-de-fatima', [34, 1.75, 38, 51, -.3, 29.8, 5]],
]);

// Footing reach (metres) and the minimum light between adjoining lamp pools.
// The castle reaches across the curtain and up the keep. Batalha's broader
// wash carries the west front through the far LOD.
const facadeWash = new Map([
  ['castelo-de-guimaraes', [12, .74]],
  ['mosteiro-da-batalha', [14, .70]],
]);

// Share one conversion per simulated minute across all visible materials.
// The engine replaces settings.date on jumps and during playback.
const schedules = new WeakMap();
function schedule(settings) {
  if (!settings) return { value: 1 };
  if (!schedules.has(settings)) {
    let minute, gain;
    schedules.set(settings, {
      get value() {
        const now = settings.date?.getTime?.();
        if (!Number.isFinite(now)) return 1; // Clockless material previews
        const key = Math.floor(now / 60000);
        if (key !== minute) {
          minute = key;
          const { hour } = civilTime(now, 0);
          // uNight supplies the actual dusk curve. Exclude the dawn ramp.
          gain = hour >= 12 ? 1 : Math.max(0, Math.min(1, (1 - hour) * 6));
        }
        return gain;
      },
    });
  }
  return schedules.get(settings);
}

export function monumentNight(record, settings) {
  const stage = stages.get(record.id);
  if (!stage) return;
  const [base, gain, sill = -5, head = -3, x = 0, z = 0, radius = 0, twin] = stage;
  // Rotate both spotlight centres once, matching the engine placement.
  const a = record.rotationDeg * Math.PI / 180;
  const centre = u => [u * Math.cos(a) - z * Math.sin(a), z * Math.cos(a) + u * Math.sin(a)];
  const centres = [...centre(x), ...centre(twin ? -x : x)];
  const wash = facadeWash.get(record.id) ?? [.62 * base, .44];
  return { schedule: schedule(settings), band: [base, record.heightM, sill, head], centres, radius, gain, wash };
}
