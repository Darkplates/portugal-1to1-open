// Native ANGLE scene pairs. Pass --ranges for three additional views of
// each v10 site at exact slant distances from its mainland target.
import { unproject } from '../../shared/geo.js';
export const targets = new Map([
  ["r10-a1",[-30133.7,60846.33,14.6]],
  ["r10-a4-marao-vale",[12438.46,175805.23,438.85]],
  ["r10-garage",[-88785.44,-105523.06,36.34]],
  ["r10-carris",[-87501.5157399266,-106001.81963249118,23.58901672117865]],
  ["r10-tram-porto",[-41259.274109302394,164056.47890394132,4.134861368908638]],
  ["r10-foz",[-44726.45,164434.37,3.96]],
  ["r10-alcantara",[-91814.1,-107142.38,4.38]],
  ["r10-cycle-green",[-89040.61035641615,-100188.7588857909,79.53186136890864]],
  ["r10-cycle-red",[-44376.30950637343,160038.12032600015,7.981431778298573]],
  ["r10-porto-ciclovia",[-45573.32,164609.69,7.81]],
  ["r10-lisboa-ciclovia",[-91721.29,-107317.04,2.19]],
  ["r10-pereira-silva",[-39326.26,167282.21,113.8]],
  ["r10-laranjeiras",[-89651.95,-102338,74.28]],
  ["r10-aveiro",[-45274.81,105462.85,7.52]]
]);

export function atDistance(camera,d) {
  const {name,yaw}=camera;
  const [x,y,z]=targets.get(name),pitch=-Math.PI*0.36;
  const [lon,lat]=unproject(0,x+d*Math.cos(pitch)*Math.sin(yaw),y-d*Math.cos(pitch)*Math.cos(yaw));
  return {name:'probe-'+name+'-'+d,lon,lat,h:z-d*Math.sin(pitch),pitch,yaw};
}
