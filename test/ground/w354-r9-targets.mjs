// Native ANGLE scene pairs. Pass --ranges for three additional views of
// each v10 site at exact slant distances from its mainland target.
import { unproject } from '../../shared/geo.js';
export const targets = new Map([
  ["r9-entroncamento-linha",[-30224.63,-23996.63,31.7]],
  ["r9-beja-balastro",[23068.67,-179423.185,192.84]],
  ["r9-algarve-vala",[-43872.765,-280991.86,3.3412]],
  ["r9-ovar-via",[-39535.72,129639.2,15]],
  ["r9-aveiro-cais",[-38817.1142,107992.018,25.6297]],
  ["r9-coimbra-cais",[-26989.1721,64773.6767,20.019]],
  ["r9-gaia-cais",[-40919.1572,162404.3798,73.2672]],
  ["r9-faro-cais",[17112.7618,-293966.023,4.1396]],
  ["r9-beja-cais",[24115.1778,-183127.693,222.795]],
  ["r9-aveiro-pn",[-38306.04,107925.35,14.34]],
  ["r9-santarem-pn",[-46724.39,-47667.95,16.51]],
  ["r9-beja-pn",[23114.39,-179528.16,194.61]],
  ["r9-algarve-pn",[-43826.93,-280866.86,3.4012]],
  ["r9-ovar-pn",[-40828.43,133345.75,15.45]]
]);

export function atDistance(camera,d) {
  const {name,yaw}=camera;
  const [x,y,z]=targets.get(name),pitch=-Math.PI*0.36;
  const [lon,lat]=unproject(0,x+d*Math.cos(pitch)*Math.sin(yaw),y-d*Math.cos(pitch)*Math.cos(yaw));
  return {name:'probe-'+name+'-'+d,lon,lat,h:z-d*Math.sin(pitch),pitch,yaw};
}
