import { project, unproject } from '../../shared/geo.js';
import { buildAreas, buildRoads, buildTerrain } from '../../client/ground/build.js';
import { LANDMARKS, getLandmarkParts } from '../../client/landmarks/centro/index.js';
import { tileSurvey } from '../../client/landmarks/centro/w237-survey.mjs';
import { meshHeight } from '../ground/lane-fixtures.mjs';

const square = 'praca-da-republica-tomar';
const church = 'igreja-sao-joao-baptista-tomar';
export function zonePoint(site, x, z) {
  const [e, n] = project(0, site.lon, site.lat);
  const a = site.rotationDeg * Math.PI / 180;
  return [e + x * Math.cos(a) - z * Math.sin(a), n - x * Math.sin(a) - z * Math.cos(a)];
}

export async function cameraProbes() {
  const { tileAt } = tileSurvey(), surfaces = new Map();
  const at = ([e, n], x, y) => [e + x, n + y];
  const vi = project(0, -7.913486, 40.657845);
  const lei = project(0, -8.80798, 39.74453);
  const av = project(0, -8.65371, 40.64126);
  const tomar = LANDMARKS.find(record => record.id === square);
  const baptista = LANDMARKS.find(record => record.id === church);
  const statue = getLandmarkParts(square).find(part => part.role === 'gualdim-pais');
  const poses = [
    ['viseu-rossio-hall', at(vi, -20, -34), at(vi, -53, -31), 480],
    ['viseu-rossio-azulejos', at(vi, -13, -10), at(vi, -5, 4), 474.4],
    ['leiria-rodrigues-lobo-arcadas', at(lei, 2, -1), at(lei, -27, -10), 38],
    ['tomar-republica-hall', zonePoint(tomar, 10, 1), zonePoint(tomar, 3.15, -29), 63.9],
    ['tomar-republica-plinth', zonePoint(tomar, statue.x - 4.9, statue.z + 1.9),
      zonePoint(tomar, statue.x, statue.z), 57.1],
    ['tomar-republica-belfry', zonePoint(tomar, 11, -7), zonePoint(baptista, -8.89, 18.06), 75.6],
    ['aveiro-canal-moliceiros-east', at(av, 52, -4.8), at(av, 53, 14.4), 1.98],
    ['aveiro-canal-moliceiros-west', at(av, -52, -2), at(av, -45, 15.85), 1.95],
  ];
  return Promise.all(poses.map(async ([name, point, target, targetH]) => {
    const tile = await tileAt(point);
    if (!surfaces.has(tile)) {
      const opts = { detail: 1, level: 0 };
      surfaces.set(tile, [...buildTerrain(tile, opts).meshes, ...buildRoads(tile, opts),
        ...buildAreas(tile, opts)].filter(mesh => mesh.key !== 'gnd.water'));
    }
    const [e, n] = point;
    const ground = meshHeight(surfaces.get(tile), e - tile.originX, n - tile.originY);
    // Include 2 cm for the streamed Tomar checker over the road/area surface.
    const h = +(ground + 1.74).toFixed(3);
    const [lon, lat] = unproject(0, e, n).map(value => +value.toFixed(8));
    const [de, dn] = [target[0] - e, target[1] - n];
    const range = Math.hypot(de, dn, targetH - h);
    const yaw = +Math.atan2(-de, dn).toFixed(5), pitch = +Math.atan2(targetH - h, Math.hypot(de, dn)).toFixed(5);
    return { point, target, targetH, tile, ground, range, camera: { name, lat, lon, h, yaw, pitch,
      time: 15, date: '2026-06-21', mode: 'fly', wait: 50, weather: 'clear_nortada' } };
  }));
}
