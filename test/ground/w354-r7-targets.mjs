// Native ANGLE scene pairs. Pass --ranges for three additional views of
// each v10 site at exact slant distances from its mainland target.
import { unproject } from '../../shared/geo.js';
export const targets = new Map([
  ['r7-garage', [-88785.44, -105523.06, 36.34]],
  ['r7-naus', [-87590, -106384.5, 1.3]],
  ['r7-sodre', [-87785.5, -106424, 0.93]],
  ['r7-gaia', [-40374.6, 163299, 2.4]],
  ['r7-aveiro', [-43933, 108169.8, 3]],
  ['r7-gaia-passeio', [-40330, 163306.85, 4]],
  ['r7-naus-passeio', [-87590, -106384.5, 2]],
  ['r7-aveiro-canal', [-44247.6, 108493.1, 1.1]],
  ['r7-lagos', [-47963, -284445.1, 2.65]],
  ['r7-cascais', [-111508, -107540, 2.1]],
  ['r7-cascais-molhe', [-111504, -107535.6, 2.48]],
  ['r7-afurada', [-43312.5, 163827.3, 0.99]],
  ['r7-tejo-rampa', [-75600.4, -81657.9, 0.52]],
  ['r7-gaia-aerea', [-40363, 163300, 3]],
]);

export function atDistance(camera,d) {
  const {name,yaw}=camera;
  const [x,y,z]=targets.get(name),pitch=-Math.PI*0.36;
  const [lon,lat]=unproject(0,x+d*Math.cos(pitch)*Math.sin(yaw),y-d*Math.cos(pitch)*Math.cos(yaw));
  return {name:'probe-'+name+'-'+d,lon,lat,h:z-d*Math.sin(pitch),pitch,yaw};
}
