import { project } from '../../shared/geo.js';
import { START } from '../../client/engine/mock.js';

export const PLACES = [
  { ...START, id: 'camoes', yaw: -0.65 },
  { id: 'liberdade', lat: 38.7201, lon: -9.1455, yaw: -0.58 },
  { id: 'ribeira', lat: 41.14048, lon: -8.61342, yaw: -2.35 },
];

const riverside = { lat: 38.70691, lon: -9.13654 };
const [e, n] = project(0, riverside.lon, riverside.lat);
const [west, north] = project(0, -9.172, 38.702);
export const FLIGHT = { ...riverside, yaw: Math.atan2(e - west, north - n), height: 70, speed: 200 / 3.6 };
export const SCENE = { day: '2026-06-21', hour: 15, weather: 'clear_nortada', timeScale: 0 };
