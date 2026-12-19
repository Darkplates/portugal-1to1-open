// Native ANGLE scene pairs. Pass --ranges for three additional views of
// each v10 site at exact slant distances from its mainland target.
import { unproject } from '../../shared/geo.js';
export const targets = new Map([
  ["r8-lisboa-lugares",[-91034.9,-99917.86724999998,109.12899999999999]],
  ["r8-lisboa-parque",[-90649.26400000001,-99420.645,114.91099999999999]],
  ["r8-lisboa-acessivel",[-89215.1485,-98573.43950000001,94.832]],
  ["r8-lisboa-batentes",[-91038.25099999999,-99915.905,109.12899999999999]],
  ["r8-lumiar-bombas",[-90003.257,-97117.982,17.113]],
  ["r8-porto-pala",[-43914.636,165945.602,66.735]],
  ["r8-braga-posto",[-23948.549,208287.899,161.124]],
  ["r8-braga-ilha",[-25125.919,207997.724,162.41899999999998]],
  ["r8-odivelas-anel",[-90579.046,-96569.741,54.179]],
  ["r8-odivelas-lancil",[-90970.847,-97321.573,27.456]],
  ["r8-aveiro-rotunda",[-42522.954,108096.734,19.347]],
  ["r8-lumiar-bus",[-90100.642,-97444.714,24.881]],
  ["r8-odivelas-bus",[-90934.797,-97272.021,30.59]],
  ["r8-lisboa-paragem",[-89245.368,-98593.018,93.67899999999999]]
]);

export function atDistance(camera,d) {
  const {name,yaw}=camera;
  // A steep close probe would see the roof instead of the pump apron.
  const underRoof=d===10 && /-bombas|-pala|-posto|-ilha/.test(name);
  const [x,y,z]=targets.get(name),pitch=underRoof?-Math.asin(0.24):-Math.PI*0.36;
  const [lon,lat]=unproject(0,x+d*Math.cos(pitch)*Math.sin(yaw),y-d*Math.cos(pitch)*Math.cos(yaw));
  return {name:'probe-'+name+'-'+d,lon,lat,h:z-d*Math.sin(pitch),pitch,yaw};
}
