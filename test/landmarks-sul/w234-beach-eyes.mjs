import { project, tileOf, unproject } from '../../shared/geo.js';
import { sampleTerrain } from '../../client/engine/collision.js';
import { closestSegment } from '../../client/landmarks/sul/wave4-geometry.js';
import { tileReader } from '../../client/landmarks/sul/wave7-survey.mjs';

const readTile = tileReader(new URL('../../data/tiles-v10/', import.meta.url));

export function beachEye(row, layout) {
  let offset, foot, crest, shore;
  switch (row.id) {
    case 'rochedos-da-praia-da-rocha': {
      offset = [5.30, -118.37];
      const { center, rings } = layout.parts.spur;
      foot = center;
      crest = [foot[0], foot[1], layout.rocks.spur[0]];
      shore = closestSegment(rings[0], offset, true).point;
      break;
    }
    case 'arribas-da-falesia-acoteias':
      offset = [91.85, 40.67];
      [crest, foot] = layout.gullies.find(([, [x, z]]) => Math.hypot(x - 97.85, z - 22.67) < .1);
      shore = foot;
      break;
    default:
      return null;
  }
  const [e, n] = project(0, row.lon, row.lat);
  const [x, z] = offset;
  const groundAt = (x, z) => {
    const east = e + x, north = n - z;
    const cell = tileOf(0, east, north);
    const tile = readTile(0, ...cell);
    if (!tile) throw new Error('Missing beach camera tile 0/0/' + cell.join('/'));
    return sampleTerrain(tile.terrain, tile.size, east - tile.originX, north - tile.originY);
  };
  const [lon, lat] = unproject(0, e + x, n - z);
  const ground = groundAt(x, z);
  const h = ground + 1.7;
  const dx = (foot[0] + crest[0]) / 2 - x, dn = z - (foot[1] + crest[1]) / 2;
  const yaw = Math.atan2(-dx, dn);
  const angle = ([tx, tz, ty]) => Math.atan2(ty - h, -(tx - x) * Math.sin(yaw) + (z - tz) * Math.cos(yaw));
  const bottom = angle(foot), top = angle(crest);
  return {
    camera: { name: row.id + '-eye', lat: +lat.toFixed(8), lon: +lon.toFixed(8), h: +h.toFixed(2),
      yaw: +yaw.toFixed(4), pitch: +((top + bottom) / 2).toFixed(4),
      time: 14, date: '2026-06-21', weather: 'clear_nortada', mode: 'fly', wait: 32 },
    offset, foot, crest, groundAt, ground,
    tile: tileOf(0, e + x, n - z),
    standoff: Math.hypot(shore[0] - x, shore[1] - z),
    frameHeight: Math.tan((top - bottom) / 2) / Math.tan(67 * Math.PI / 360),
  };
}
