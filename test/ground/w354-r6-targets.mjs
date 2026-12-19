// Native ANGLE scene pairs. Pass --ranges for three additional views of
// each v10 site at exact slant distances from its mainland road target.
import { unproject } from '../../shared/geo.js';
const targets = new Map([
  ['r6-ribeira', [-40287, 163598, 4]],
  ['r6-a1', [-30133.7, 60846.33, 14.6]],
  ['r6-a4-marao-vale', [12438.46, 175805.23, 438.85]],
  ['r6-a24-vale', [29900.43, 165151.45, 136.66]],
  ['r6-vci', [-37771.65, 166429.54, 126.48]],
  ['r6-a4-marao-tabuleiro', [12379.83, 175753.79, 434.96]],
  ['r6-a24-aerea', [29926.89, 165215.58, 136.34]],
  ['r6-a1-junta', [-30132.69, 60879.38, 15.05]],
  ['r6-minho', [-29631.77, 227556.06, 562.39]],
  ['r6-beira', [18544.62, 46421.1, 575.57]],
  ['r6-aldeia', [17802.59, 53356.13, 740.37]],
  ['r6-terra', [2289.17, -111881.78, 249.63]],
  ['r6-saibro', [-56091.78, -129763.17, 1.66]],
]);

export function atDistance(camera,d) {
  const {name,yaw}=camera;
  const [x,y,z]=targets.get(name),pitch=-Math.PI*0.36;
  const [lon,lat]=unproject(0,x+d*Math.cos(pitch)*Math.sin(yaw),y-d*Math.cos(pitch)*Math.cos(yaw));
  return {name:'probe-'+name+'-'+d,lon,lat,h:z-d*Math.sin(pitch),pitch,yaw};
}
