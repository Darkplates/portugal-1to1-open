import { project, zoneForLonLat } from '../../shared/geo.js';

// Approximate orographic footprints, in km. Positive z points south.
function bank(lon, lat, width, depth, base, madeira = false) {
  const zone = zoneForLonLat(lon);
  const [e, n] = project(zone, lon, lat);
  return { zone, e, n, width: width * 1000, depth: depth * 1000, base, madeira };
}

const banks = [
  bank(-16.99, 32.755, 39, 25, 1350, true),
  bank(-28.398, 38.47, 13, 10, 1240), // Pico
  bank(-28.71, 38.58, 9, 8, 960), // Faial
  bank(-27.32, 38.74, 12, 8, 950), // Terceira
  bank(-25.47, 37.77, 11, 7, 960), // Fogo
  bank(-25.79, 37.86, 9, 7, 950), // Sete Cidades
  bank(-25.25, 37.79, 8, 7, 950), // Furnas
  bank(-31.21, 39.46, 8, 7, 960), // Flores
  bank(-31.11, 39.71, 5, 5, 950), // Corvo
];

function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x-a)/(b-a)));
  return t*t*(3-2*t);
}

export function inversion(zone, e, n, h, hour, elevation, season, preset) {
  const front = preset === 'atlantic_front';
  if (!zone || !(hour > 6 && hour < 18 && elevation > 0) ||
      (!front && preset !== 'clear_nortada') || ![e,n,h,season].every(Number.isFinite)) return null;
  const daylight = smooth(6,8,hour) * (1-smooth(15,18,hour)) * smooth(0,6,elevation);
  const summer = Math.cos(6.28318530718*(season-0.55));
  const breakup = smooth(10,16,hour);
  let nearest = 2, result = null;
  for (const b of banks) {
    if (b.zone !== zone) continue;
    const x = e-b.e, z = b.n-n;
    const radius = Math.hypot(x/b.width,z/b.depth);
    if (radius >= nearest || radius >= 1.45) continue;
    nearest = radius;
    const mean = b.base + 45*summer;
    // Keep in sync with the displaced grid below.
    const top = mean + 55*Math.sin(x*0.0013+z*0.0007) +
      30*Math.cos(z*0.0031-x*0.0017) + 18*Math.sin(x*0.0047+z*0.0053);
    const cover = front ? 1.04-0.12*breakup :
      (b.madeira ? 0.79+0.11*summer-0.64*breakup : 0.63+0.06*summer-0.45*breakup);
    const lee = b.madeira ? (front ? 0.08 : 0.17+0.18*breakup) : 0;
    const opacity = daylight*(1-smooth(1,1.45,radius));
    const local = (cover-lee*smooth(1500,11000,z))*(1-smooth(0.58,1,radius));
    const inside = smooth(top-300,top-225,h)*(1-smooth(top-70,top,h));
    result = { bank:b, mean, top, cover, lee, opacity, front,
      fog: 0.005*inside*opacity*smooth(0.2,0.68,local),
      below: 1-smooth(top-215,top-75,h) };
  }
  return result;
}

export const INVERSION_VERTEX = `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform vec4 bankShape;
uniform vec4 bankLight;
uniform sampler2D skyWeatherMap;
varying float bankSlice;
varying vec3 bankRay;
varying vec3 bankPoint;
varying vec3 bankNormal;
void main() {
  vec2 p = position.xy * bankShape.xy;
  float a = dot(p,vec2(0.0013,0.0007));
  float b = dot(p,vec2(-0.0017,0.0031));
  float c = dot(p,vec2(0.0047,0.0053));
  float relief = 55.0*sin(a)+30.0*cos(b)+18.0*sin(c);
  vec2 slope = 55.0*cos(a)*vec2(0.0013,0.0007)-30.0*sin(b)*vec2(-0.0017,0.0031)
             + 18.0*cos(c)*vec2(0.0047,0.0053);
  bankNormal = vec3(-slope.x,1.0,-slope.y);
  // Four back-to-front samples of optical depth. The last, thinnest
  // strands survive where an opaque slope cuts through the dense core.
  bankSlice = float(gl_InstanceID)/3.0;
  float underside = bankLight.y;
  vec4 lobes = textureLod(skyWeatherMap,p/8300.0,0.0);
  float sag = (lobes.g-0.5)*155.0+(lobes.a-0.5)*90.0;
  float offset = mix(-125.0,125.0,underside)*(1.0-bankSlice);
  bankPoint = vec3(p.x,relief+offset-underside*sag,p.y);
  bankRay = (modelMatrix*vec4(bankPoint,1.0)).xyz-cameraPosition;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(bankPoint,1.0);
  #include <logdepthbuf_vertex>
}`;

export const INVERSION_FRAGMENT = `
#include <logdepthbuf_pars_fragment>
varying vec3 bankRay;
varying float bankSlice;
uniform sampler2D skyWeatherMap;
uniform vec4 bankShape;
uniform vec4 bankLight;
uniform vec3 uSunDir, uFogColor;
varying vec3 bankPoint;
varying vec3 bankNormal;
void main() {
  vec2 p = bankPoint.xz;
  #include <logdepthbuf_fragment>
  vec3 ray = bankRay;
  float dist = length(ray);
  float underside = bankLight.y, front = bankLight.z;
  vec4 cells = texture2D(skyWeatherMap,p/8300.0);
  vec4 tufts = texture2D(skyWeatherMap,(p+vec2(67.0,-48.0)*bankSlice)/2300.0);
  vec4 curls = texture2D(skyWeatherMap,p/710.0);
  float radius = length(p/bankShape.xy);
  float edge = radius+0.29*(cells.g-0.5)+0.15*(tufts.a-0.5);
  float collar = smoothstep(0.06,0.31,radius)*(1.0-smoothstep(0.46,0.84,edge));
  float cover = bankShape.z-bankShape.w*smoothstep(1500.0,11000.0,p.y);
  cover += bankLight.w*(0.18*collar-0.08*smoothstep(0.60,0.94,edge));
  float noiseField = dot(cells.rga,vec3(0.28,0.35,0.12))+0.18*tufts.g+0.07*curls.a;
  float erosion = (1.0-front)*0.32*(1.0-smoothstep(0.19,0.54,tufts.a));
  float density = cover+noiseField-erosion-0.12*bankSlice+0.14*(curls.g-0.5);
  float core = smoothstep(0.85,1.22,density);
  float alpha = core*(0.47+0.19*sin(3.14159*bankSlice)-0.25*bankSlice*bankSlice);
  alpha *= 1.0-smoothstep(0.64,1.0,edge);
  alpha *= bankLight.x*(1.0-smoothstep(11000.0,27500.0,dist));
  vec3 normalField = normalize(bankNormal+vec3(tufts.g-0.5,0.0,tufts.a-0.5)*0.46);
  float sun = max(0.0,dot(normalField,uSunDir));
  float shade = 0.34+0.46*sun+0.34*cells.g+0.25*tufts.r+0.16*curls.g;
  float rim = pow(max(0.0,dot(ray/max(dist,1.0),uSunDir)),6.0)
            *(1.0-smoothstep(0.08,0.5,uSunDir.y))*(1.0-alpha*0.65);
  vec3 lit = vec3(1.14,1.16,1.2)*shade+vec3(1.4,0.84,0.38)*rim;
  float billows = 0.46*cells.g+0.31*tufts.g+0.23*curls.a;
  vec3 base = vec3(0.43,0.50,0.61)*(1.40-0.93*billows-0.39*core);
  vec3 storm = vec3(0.151,0.175,0.204)*(0.55+0.68*billows+0.19*bankSlice-0.25*underside);
  vec3 color = mix(mix(lit,base,underside),storm,front);
  color = mix(color,uFogColor*(1.0-0.48*front),0.66*smoothstep(3000.0,19000.0,dist));
  gl_FragColor = vec4(color,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createInversion(THREE, scene, uniforms) {
  let mesh;
  function update(deck, originE, originN) {
    if (!deck) {
      if (mesh) mesh.visible = false;
      return;
    }
    if (!mesh) {
      const material = new THREE.ShaderMaterial({
        uniforms: { skyWeatherMap: uniforms.skyWeatherMap, uSunDir: uniforms.uSunDir,
          uFogColor: uniforms.uFogColor, bankShape: { value:new THREE.Vector4() },
          bankLight: { value:new THREE.Vector4() } },
        vertexShader: INVERSION_VERTEX, fragmentShader: INVERSION_FRAGMENT,
        transparent:true, depthTest:true, depthWrite:false, side:THREE.DoubleSide,
      });
      material.forceSinglePass = true;
      const geometry = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(2,2,160,96));
      geometry.instanceCount = 4;
      mesh = new THREE.Mesh(geometry,material);
      mesh.frustumCulled = false;
      mesh.renderOrder = -10;
      scene.add(mesh);
    }
    const { bank:b, mean, below, cover, lee, opacity, front } = deck;
    mesh.visible = true;
    mesh.position.set(b.e-originE,mean-300*below,originN-b.n);
    const { bankShape, bankLight } = mesh.material.uniforms;
    bankShape.value.set(b.width,b.depth,cover,lee);
    bankLight.value.set(opacity,below,Number(front),Number(!b.madeira));
  }
  return { update, dispose() {
    if (!mesh) return;
    scene.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
  } };
}
