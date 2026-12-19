// The same cameras and weather inputs drive the preview and A/B capture.
export const COAST_SITES = Object.freeze({
  cascais: { name: 'Cascais', zone: 0, lon: -9.418, lat: 38.6923,
    azimuth: 1.65, elevation: 0.22, distance: 280, date: '2026-06-14T13:30:00Z', weather: 'clear_nortada',
    dive: [-9.4145, 38.6911] },
  nazare: { name: 'Praia do Norte, Nazaré', zone: 0, lon: -9.0887, lat: 39.618,
    azimuth: -1.52, elevation: 0.24, distance: 380, date: '2026-01-16T13:30:00Z', weather: 'storm',
    dive: [-9.0957, 39.6175] },
  piedade: { name: 'Ponta da Piedade', zone: 0, lon: -8.6691, lat: 37.0795,
    azimuth: 0.98, elevation: 0.25, distance: 225, date: '2026-06-14T13:30:00Z', weather: 'clear_nortada',
    dive: [-8.6665, 37.0783] },
  tagus: { name: 'Tagus estuary', zone: 0, lon: -9.137, lat: 38.7065,
    azimuth: 2.5, elevation: 0.26, distance: 310, date: '2026-06-14T13:30:00Z', weather: 'clear_nortada',
    dive: [-9.135, 38.703] },
});

export const BENCHMARK_SITES = Object.freeze(['cascais', 'nazare', 'piedade']);

export const LAKE_SITES = Object.freeze({
  'sete-cidades': { lat: 37.8590, lon: -25.7920, zone: 4, h: 350, yaw: Math.PI, pitch: -0.35 },
  'sete-cidades-overview': { lat: 37.8550, lon: -25.7940, zone: 4, h: 525, yaw: -1.44, pitch: -0.42 },
  fogo: { lat: 37.7640, lon: -25.4730, zone: 4, h: 690, yaw: 1.23, pitch: -0.18 },
  furnas: { lat: 37.7570, lon: -25.3270, zone: 4, h: 430, yaw: 1.24, pitch: -0.26 },
  alqueva: { lat: 38.25, lon: -7.45, zone: 0, h: 240, yaw: 3.09, pitch: -0.51 },
  'castelo-do-bode': { lat: 39.55, lon: -8.32, zone: 0, h: 280, yaw: -2.22, pitch: -0.35 },
});
