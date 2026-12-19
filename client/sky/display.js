import { AERIAL_GLSL, SKY_BACKGROUND_GLSL } from './atmosphere.js';
import { CLOUD_DAYLIGHT_GLSL, CLOUD_GRAZING_GLSL, VIEW_GLSL } from './clouds.js';
import { fogGLSL } from './chunks.js';
import { CLOUD_DOME_GLSL } from './cloud-dome.js';

const night = /* glsl */ `
uniform float skyNight;
uniform vec4 skyWetDeck;
uniform vec3 uMoonDir;
uniform float skyMoonIlluminated;
uniform vec4 skyCities[8];
float skyCityGlow(vec3 ray) {
  float glow = 0.0;
  for (int i=0; i<8; i++) {
    vec4 source = skyCities[i];
    float aimed = clamp(dot(ray.xz,source.xy),0.0,1.0);
    float broad = mix(5.5,23.0,clamp(source.w/28.0,0.0,1.0));
    float horizontal = mix(pow(aimed,broad),0.82,1.0-smoothstep(0.0,7.0,source.w));
    glow += source.z*horizontal;
  }
  return glow*exp(-max(0.0,ray.y)*11.0)*smoothstep(-0.15,0.03,ray.y);
}
float skyMoonGlow(vec3 ray) {
  return skyMoonIlluminated * smoothstep(-0.04,0.14,uMoonDir.y) *
    pow(max(0.0,dot(ray,uMoonDir)),14.0);
}
`;

const cloudFilter = /* glsl */ `
${CLOUD_GRAZING_GLSL}
vec4 skyFilteredCloud(sampler2D cloudBuffer, vec2 uv, float rayUp) {
  float radius = 0.75*cloudGrazingWeight(rayUp);
  if (radius <= 0.0) return textureLod(cloudBuffer,uv,0.0);
  // Four bilinear taps smooth samples across neighbouring cloud texels.
  // Filter premultiplied in-scattering and opacity together before composition.
  vec2 stepUV = radius/vec2(textureSize(cloudBuffer,0));
  vec2 opposite = vec2(stepUV.x,-stepUV.y);
  return 0.25*(textureLod(cloudBuffer,uv-stepUV,0.0) + textureLod(cloudBuffer,uv+stepUV,0.0) +
    textureLod(cloudBuffer,uv-opposite,0.0) + textureLod(cloudBuffer,uv+opposite,0.0));
}
`;

const shafts = /* glsl */ `
uniform sampler2D skyCloudBuffer;
uniform vec2 skySunScreen;
uniform vec3 uSunDir, skySolarTransmission;
uniform float skyObserver;
vec3 skyShaftRadiance(vec2 uv, vec3 ray, float above, float opacity) {
  if (uSunDir.y <= -0.025) return vec3(0.0);
  vec2 direction = skySunScreen-uv;
  float scattered = 0.0, transmission = 0.0;
  for (int i=0; i<6; i++) {
    vec2 p = uv+direction*(float(i)+1.0)*0.10;
    vec2 edge = min(p,1.0-p);
    float visibility = 1.0-texture2D(skyCloudBuffer,clamp(p,0.0,1.0)).a;
    float weight = smoothstep(-0.03,0.04,min(edge.x,edge.y));
    if (i>0) scattered += abs(visibility-transmission)*weight;
    transmission = visibility;
  }
  float alignment = pow(max(0.0,dot(ray,uSunDir)),21.0);
  return skySolarTransmission*alignment*above*0.34*mix(1.0,0.32,opacity)*min(1.0,scattered)*
    smoothstep(-0.025,0.12,uSunDir.y);
}
`;

export const SHAFTS_FRAGMENT = /* glsl */ `
varying vec2 vUV;
uniform sampler2D skySceneDepth;
${VIEW_GLSL}
${shafts}
void main() {
  vec3 ray = skyWorldRay(vUV);
  float horizon = -sqrt(max(0.0,2.0*skyObserver/6360.0));
  float above = smoothstep(horizon-0.003,horizon+0.004,ray.y);
  // The clear depth is 1 in both the standard and logarithmic depth paths.
  float skyOnly = step(1.0,texture2D(skySceneDepth,vUV).r);
  float opacity = texture2D(skyCloudBuffer,vUV).a;
  gl_FragColor = vec4(skyShaftRadiance(vUV,ray,above,opacity)*skyOnly,1.0);
}
`;

export const SKY_FRAGMENT = /* glsl */ `
varying vec2 vUV;
uniform sampler2D tSkyView;
uniform highp sampler3D skyShapeNoise;
uniform vec3 skyMoonLight, skyCelestialPole, skyGalaxyPole, skyGalaxyCentre;
uniform vec3 uFogColor;
uniform float skyCloudsEnabled, skyShaftsEnabled, skyReflection, uCloudCover, skyTime;
uniform sampler2D skyCloudDome;
uniform float skyCloudDomeOn;
uniform float skyMoonRadius, skyRainbow, skyHeat, uFogDensity, uSkyFogHeight, uSkyFogBase, skyGlow;
uniform float skyGalaxyCityGlow, skyDeckDarkening, skyCloudSpill, skyDarkSite;
${AERIAL_GLSL}
${VIEW_GLSL}
${fogGLSL}
${SKY_BACKGROUND_GLSL}
${night}
${shafts}
${cloudFilter}
${CLOUD_DAYLIGHT_GLSL}
${CLOUD_DOME_GLSL}

vec4 skyView(vec3 ray) {
  vec4 value = texture2D(tSkyView,portugalSkyAngles(ray,uSunDir));
  return vec4(portugalSkyDecode(value.rgb),value.a);
}
float skyGrain(vec3 ray) {
  return sin(dot(ray,vec3(279.3,96.7,663.2))) * sin(dot(ray,vec3(34.1,285.2,116.3)));
}
vec2 skyGalaxyClouds(vec3 galactic) {
  // Sample the existing 3D volume on the sphere at equal scale on all three axes.
  mat3 turn = mat3(0.80,0.60,0.0, -0.36,0.48,0.80, 0.48,-0.64,0.60);
  return vec2(textureLod(skyShapeNoise,galactic*0.72+vec3(0.17,0.53,0.37),0.0).g,
    textureLod(skyShapeNoise,(turn*galactic)*1.93+vec3(0.64,0.29,0.81),0.0).g);
}
float skyGalaxyStructure(vec2 clouds) {
  return 0.44+0.75*clouds.x+0.42*clouds.y;
}
float skyGalaxyVisibility(float city, float moon) {
  // Urban skyglow hides the diffuse band even when the camera faces away from the city.
  float urban = smoothstep(0.06,1.3,skyGalaxyCityGlow);
  float moonlight = skyMoonIlluminated*smoothstep(0.0,0.5,uMoonDir.y);
  float darkness = max(skyDarkSite,smoothstep(0.173648,0.309017,-uSunDir.y));
  return darkness*mix(1.0,0.025,urban)/(1.0+20.0*city+16.0*moon+10.0*moonlight);
}
float galaxyPatch(float x, float width) {
  float v = x/width;
  return exp(-v*v);
}
vec3 skyDarkGalaxy(vec3 galactic, vec2 clouds) {
  float lon = degrees(atan(galactic.y,galactic.x));
  float b = degrees(galactic.z);
  float band = 0.70*galaxyPatch(b-2.0*(clouds.x-0.5),6.2) + 0.30*galaxyPatch(b,13.0);
  // Scutum and Sagittarius enhance separate portions of the inner arc.
  float sagittarius = 1.05*galaxyPatch(lon-4.0,19.0)*galaxyPatch(b+1.0,9.0);
  float scutum = 0.86*galaxyPatch(lon-29.0,11.0)*galaxyPatch(b+2.6,5.0);
  float cygnus = 0.91*galaxyPatch(lon-81.0,20.0);
  float outerArc = 0.36+0.27*smoothstep(-1.0,0.8,galactic.x);
  float rift = smoothstep(8.0,23.0,lon)*(1.0-smoothstep(83.0,102.0,lon));
  float lane = b-(0.22+0.031*(lon-35.0)+2.5*(clouds.x-0.5));
  float dust = 1.0-rift*galaxyPatch(lane,1.55+1.25*clouds.y)*(0.73+0.21*clouds.y);
  return vec3(0.012,0.0122,0.014)*band*dust*(outerArc+sagittarius+scutum+cygnus);
}
vec3 skyGalaxy(vec3 ray, float above, float transmission, float city, float moon) {
  float latitude = dot(ray,skyGalaxyPole);
  if (above <= 0.0 || abs(latitude) >= 0.40 || (skyDarkSite <= 0.0 && uSunDir.y >= -0.173648)) return vec3(0.0);
  vec3 east = normalize(cross(skyGalaxyPole,skyGalaxyCentre));
  vec3 galactic = vec3(dot(ray,cross(east,skyGalaxyPole)),dot(ray,east),latitude);
  vec2 clouds = skyGalaxyClouds(galactic);
  float bandEdge = 1.0-smoothstep(0.29,0.40,abs(latitude));
  float visibility = above*transmission*skyGalaxyVisibility(city,moon);

  if (skyDarkSite >= 1.0) return skyDarkGalaxy(galactic,clouds)*bandEdge*skyGalaxyStructure(clouds)*visibility;
  float core = latitude*9.5, halo = latitude*4.8;
  float band = (0.72*exp(-core*core)+0.28*exp(-halo*halo))*bandEdge;
  float structure = skyGalaxyStructure(clouds);
  float innerArc = smoothstep(-0.15,0.55,dot(galactic.xy,vec2(0.82,0.57)));
  float lane = (latitude-0.052*(clouds.x-0.5))*27.0;
  float dust = 1.0-(0.07+0.38*innerArc)*exp(-lane*lane)*smoothstep(0.24,0.72,clouds.y);
  float centre = 0.56+0.27*(galactic.x+1.0);
  vec3 original = vec3(0.010,0.011,0.015)*band*structure*dust*centre;
  if (skyDarkSite <= 0.0) return original*visibility;
  return mix(original,skyDarkGalaxy(galactic,clouds)*bandEdge*structure,skyDarkSite)*visibility;
}
vec3 skySunDisk(vec3 ray) {
  // Evaluate the derivatives before the limb mask, including across quad boundaries.
  float radius = length(ray-uSunDir)/0.004652;
  float aa = clamp(fwidth(radius)*0.8,0.015,0.85);
  float limb = 0.38+0.62*sqrt(max(0.0,1.0-radius*radius));
  float disc = 1.0-smoothstep(1.0-aa,1.0+aa,radius);
  return skySolarTransmission*(130.0*limb*disc);
}
vec3 skySolarAureole(vec3 ray, float horizon) {
  // The sky LUT covers the wide Mie lobe. Resolve its narrow, aerosol forward
  // peak at display resolution, with the spectrum transmitted by the same air.
  float angleSquared = max(0.0,2.0*(1.0-dot(ray,uSunDir)));
  float lowSun = 1.0-smoothstep(0.14,0.48,uSunDir.y);
  float clear = 1.0-0.69*smoothstep(0.40,0.92,uCloudCover);
  float lobe = exp2(-470.0*angleSquared) + 0.16*exp2(-62.0*angleSquared);
  return skySolarTransmission*lobe*mix(0.32,1.8,lowSun)*clear*
    smoothstep(horizon-0.065,horizon+0.008,ray.y);
}
vec3 skyHorizonGlow(vec3 ray, float horizon) {
  // Look field skyGlow: forward scattering by low haze, spread along the horizon around the
  // sun's azimuth and carried by the same reddened solar transmission as the disc.
  vec3 level = normalize(vec3(ray.x,0.0,ray.z)+vec3(1e-5,0.0,0.0));
  vec3 sunLevel = normalize(vec3(uSunDir.x,0.0,uSunDir.z)+vec3(1e-5,0.0,0.0));
  float toward = max(0.0,dot(level,sunLevel));
  float height = max(0.0,ray.y-horizon);
  float band = exp(-height*7.0)*toward*toward*toward;
  float halo = exp2(-9.0*max(0.0,2.0*(1.0-dot(ray,uSunDir))));
  float lowSun = 1.0-smoothstep(0.06,0.42,uSunDir.y);
  return skySolarTransmission*(0.55*band+0.45*halo)*lowSun*skyGlow*
    smoothstep(horizon-0.03,horizon+0.01,ray.y);
}
vec3 skyMoonDisk(vec3 ray) {
  float facing = dot(ray,uMoonDir);
  if (facing < 0.9996) return vec3(0.0);
  vec3 plane = (ray-uMoonDir*facing)/skyMoonRadius;
  float radial = length(plane);
  float aa = max(0.018,fwidth(radial)*0.75);
  float disk = 1.0-smoothstep(1.0-aa,1.0+aa,radial);
  vec3 normal = plane-uMoonDir*sqrt(max(0.0,1.0-radial*radial));
  float lunarDay = max(0.0,dot(normal,skyMoonLight));
  vec3 lunarX = normalize(cross(abs(dot(uMoonDir,skyCelestialPole))<0.98 ? skyCelestialPole :
    vec3(1.0,0.0,0.0),uMoonDir));
  vec2 surface = vec2(dot(plane,lunarX),dot(plane,cross(uMoonDir,lunarX)));
  float seas = 0.16*exp(-8.0*dot(surface-vec2(-0.3,0.23),surface-vec2(-0.3,0.23)))
    + 0.22*exp(-10.0*dot(surface-vec2(0.36,0.31),surface-vec2(0.36,0.31)));
  float albedo = 0.77-seas+0.08*skyGrain(vec3(surface,0.0));
  return vec3(0.98,0.92,0.80)*albedo*(2.15*sqrt(lunarDay)+0.017*skyNight)*disk;
}
vec3 skyRainbowArc(vec3 ray) {
  float angle = degrees(acos(clamp(dot(ray,-uSunDir),-1.0,1.0)));
  vec3 band = exp(-pow(abs(vec3(angle)-vec3(42.15,41.25,40.5))*vec3(1.6,1.7,1.65),vec3(2.0)));
  return skyRainbow*0.36*band*smoothstep(-0.003,0.018,ray.y);
}
void main() {
  vec3 ray = skyWorldRay(vUV);
  float horizon = -sqrt(max(0.0,2.0*skyObserver/6360.0));
  float above = smoothstep(horizon-0.003,horizon+0.004,ray.y);
  vec3 refinedRay = normalize(ray + vec3(0.0,0.00052*skyHeat*(1.0-smoothstep(0.0,0.045,abs(ray.y)))*
    sin(ray.x*710.0+skyTime*3.0)*sin(ray.z*480.0-skyTime*2.7),0.0));
  vec4 air = skyView(refinedRay);
  // The PMREM's contribution is already scaled by scene.environmentIntensity.
  float daylight = skyReflection < 0.5 ? 1.0-skyDeckDarkening : 1.0;
  vec3 color = portugalSkyBackground(air.rgb,ray.y,daylight,skyNight);
  float city = skyCityGlow(ray)*skyNight;
  float moon = skyMoonGlow(ray)*skyNight;
  color += vec3(0.115,0.043,0.013)*city + vec3(0.055,0.071,0.103)*moon;
  if (skyGlow > 0.0) color += skyHorizonGlow(refinedRay,horizon);
  vec3 cloudBackground = color;
  if (skyReflection < 0.5) {
    color += skyGalaxy(ray,above,air.a,city,moon);
    color += (skySunDisk(refinedRay) + skyMoonDisk(ray)*air.a)*above;
    color += skySolarAureole(refinedRay,horizon);
  } else if (skyCloudsEnabled < 0.5) {
    if (skyCloudDomeOn > 0.5) {
      // A mirrored view has no cloud buffer of its own. It reads the clouds of the reflection environment
      // from their dome, with the diffuse underside light of the marched composite below.
      vec4 cloud = portugalCloudDome(skyCloudDome,ray)*above;
      cloud.rgb += cloudBackground*vec3(0.64,0.68,0.75)*cloud.a*(1.0-cloudDaylight(uSunDir.y));
      color = color*(1.0-cloud.a) + cloud.rgb;
      color = mix(color,skyWetDeck.rgb*(1.18-0.42*cloud.a),skyWetDeck.a);
    } else {
      // A reflection without marched clouds stands in for them with an overcast tint.
      float overcast = smoothstep(0.22,0.83,uCloudCover);
      color = mix(color,color*0.56+uFogColor*0.40,overcast*smoothstep(-0.08,0.31,ray.y));
      color = mix(color,skyWetDeck.rgb,skyWetDeck.a);
    }
  }
  if (skyCloudsEnabled > 0.5) {
    vec4 cloud = skyFilteredCloud(skyCloudBuffer,vUV,ray.y);
    float daylightCloud = cloudDaylight(uSunDir.y);
    if (daylightCloud < 1.0) {
      // Use the directional afterglow already sampled for this ray. The cloud
      // replaces part of the background with diffuse underside light. Moon and
      // nearby city lights add broad fill without projecting a bright disc.
      float moonFill = skyMoonIlluminated*smoothstep(0.0,0.5,uMoonDir.y)*skyNight;
      float cityFill = skyCloudSpill*skyNight;
      vec3 response = vec3(0.64,0.68,0.75) + cityFill*vec3(0.45,0.27,0.12)
        + moonFill*vec3(0.16,0.23,0.33);
      vec3 diffuseCloud = cloudBackground*response;
      // The cloud pass already weights its sky fill and airlight by daylight.
      // Its direct beam stays unweighted with the cloudAfterglow look field (twilight afterglow).
      cloud.rgb += diffuseCloud*cloud.a*(1.0-daylightCloud);
    }
    color = color*(1.0-cloud.a) + cloud.rgb;
    // The lower deck closes gaps while the resolved column shades its base.
    // Avoid reintroducing the directional sunset through diffuseCloud.
    vec3 underside = skyWetDeck.rgb * (1.18 - 0.42*cloud.a);
    color = mix(color,underside,skyWetDeck.a);
    if (skyShaftsEnabled > 0.5) color += skyShaftRadiance(vUV,ray,above,cloud.a);
    if (skyRainbow > 0.0) color += skyRainbowArc(ray)*(1.0-0.52*cloud.a);
  }
  float fog = portugalSkyFog(ray,skyObserver*1000.0,uSkyFogBase,uFogDensity,uSkyFogHeight,skyNight);
  color = mix(color,uFogColor,fog);
  gl_FragColor = vec4(max(color,vec3(0.0)),1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const LEGACY_STARS_VERTEX = /* glsl */ `
attribute vec2 aStar;
uniform mat3 skyEquatorial;
uniform float skyPixelRatio, skyObserver, skyStarDistance;
varying vec3 vRay;
varying vec2 vStar, vScreen;
#include <logdepthbuf_pars_vertex>
void main() {
  vRay = skyEquatorial*position;
  vec4 clip = projectionMatrix*vec4(mat3(viewMatrix)*vRay*skyStarDistance,1.0);
  float horizon = -sqrt(max(0.0,2.0*skyObserver/6360.0));
  vStar = aStar;
  vScreen = clip.xy/max(0.0001,clip.w)*0.5+0.5;
  if (clip.w <= 0.0 || vRay.y < horizon) clip = vec4(3.0,3.0,2.0,1.0);
  clip.z = 0.999998*clip.w;
  gl_Position = clip;
  gl_PointSize = skyPixelRatio*mix(1.25,4.0,clamp((5.5-aStar.x)/7.0,0.0,1.0));
  #include <logdepthbuf_vertex>
}
`;

export const LEGACY_STARS_FRAGMENT = /* glsl */ `
varying vec3 vRay;
varying vec2 vStar, vScreen;
uniform sampler2D tSkyView, skyCloudBuffer;
uniform vec3 uSunDir;
uniform float skyDarkSite, skyUrbanStars;

uniform float skyTime, uFogDensity, uSkyFogHeight, uSkyFogBase, skyObserver, skyCloudsEnabled;
#include <logdepthbuf_pars_fragment>
${AERIAL_GLSL}
${night}
${cloudFilter}
void main() {
  float d = length(gl_PointCoord-0.5);
  if (d>=0.5) discard;
  vec3 ray = normalize(vRay);
  float cloud = skyCloudsEnabled > 0.5 ? skyFilteredCloud(skyCloudBuffer,vScreen,ray.y).a : 0.0;
  float trans = texture2D(tSkyView,portugalSkyAngles(ray,uSunDir)).a;
  float density = uFogDensity*exp(-max(0.0,skyObserver*1000.0-uSkyFogBase)/max(1.0,uSkyFogHeight));
  float air = trans*exp(-density*2300.0/(0.18+max(0.0,ray.y)));
  float darkness = skyNight*skyNight*(1.0-skyWetDeck.a)/(1.0+2.8*skyCityGlow(ray)+3.7*skyMoonGlow(ray));
  float flux = pow(10.0,-0.23*(vStar.x-0.4));
  float twinkle = 0.88+0.12*sin(skyTime*2.6+dot(ray,vec3(1503.0,812.0,441.0)));
  vec3 tint = mix(vec3(0.66,0.80,1.0),vec3(1.0,0.74,0.48),clamp((vStar.y+2.0)/9.0,0.0,1.0));
  float alpha = min(1.0,2.0*flux*darkness*air*(1.0-cloud)*twinkle*exp(-14.0*d*d));
  alpha *= (1.0-skyDarkSite)*mix(1.0,1.0-smoothstep(1.2,2.25,vStar.x),skyUrbanStars);
  #include <logdepthbuf_fragment>
  gl_FragColor = vec4(tint,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const STARS_VERTEX = /* glsl */ `
attribute vec2 aStar;
uniform mat3 skyEquatorial;
uniform sampler2D tSkyView, skyCloudBuffer;
uniform float skyPixelRatio, skyObserver, skyStarDistance;
uniform float skyTime, uFogDensity, uSkyFogHeight, uSkyFogBase, skyCloudsEnabled;
uniform vec3 uSunDir;
varying vec3 vTint;
varying vec2 vScreen;
varying float vMagnitude, vRadiance, vHalo;
#include <logdepthbuf_pars_vertex>
${AERIAL_GLSL}
${night}
${cloudFilter}
void main() {
  vec3 ray = skyEquatorial*position;
  vec4 clip = projectionMatrix*vec4(mat3(viewMatrix)*ray*skyStarDistance,1.0);
  float horizon = -sqrt(max(0.0,2.0*skyObserver/6360.0));
  bool visible = clip.w > 0.0 && ray.y >= horizon && all(lessThan(abs(clip.xy),1.012*vec2(clip.w)));
  gl_Position = visible ? vec4(clip.xy,0.999998*clip.w,clip.w) : vec4(3.0,3.0,2.0,1.0);
  gl_PointSize = 1.0;
  vMagnitude = aStar.x;
  if (visible) {
    vScreen = clip.xy/clip.w*0.5+0.5;
    float cloud = skyCloudsEnabled > 0.5 ? skyFilteredCloud(skyCloudBuffer,vScreen,ray.y).a : 0.0;
    float trans = textureLod(tSkyView,portugalSkyAngles(ray,uSunDir),0.0).a;
    float density = uFogDensity*exp(-max(0.0,skyObserver*1000.0-uSkyFogBase)/max(1.0,uSkyFogHeight));
    float air = trans*exp(-density*1650.0/(0.18+max(0.0,ray.y)));
    float visibility = (1.0-cloud)*(1.0-skyWetDeck.a)/(1.0+1.5*skyCityGlow(ray)+2.5*skyMoonGlow(ray));
    float twinkle = 1.0+0.012*sin(skyTime*2.6+dot(ray,vec3(1503.0,812.0,441.0)));
    float m = aStar.x;
    // The bright end reaches the AgX highlight shoulder at the night EV ceiling.
    float stops = 4.7-2.35*m+1.25*clamp(m-2.0,0.0,2.0)+1.13*max(0.0,m-4.0);
    stops += 0.75*(1.0-smoothstep(0.95,1.50,m));
    stops += 0.56*smoothstep(2.80,3.32,m)*(1.0-smoothstep(3.38,3.70,m));
    float brightAir = mix(air,mix(0.72,1.0,air),1.0-smoothstep(3.0,5.0,m));
    float radiance = exp2(min(3.1,stops))*brightAir*visibility*twinkle;
    vRadiance = min(radiance,mix(3.22,10.0,smoothstep(0.50,0.68,m)));
    vHalo = 0.07*(1.0-smoothstep(0.50,0.75,m))*air*visibility;
    vec3 cool = mix(vec3(0.82,0.91,1.0),vec3(1.0,0.98,0.93),smoothstep(-0.28,0.40,aStar.y));
    vTint = mix(cool,vec3(1.0,0.83,0.65),smoothstep(0.4,1.65,aStar.y));
    gl_PointSize = ceil(skyPixelRatio*(m <= 0.75 ? 5.4 : m <= 3.5 ? 3.9 : 2.9)+1.0);
  }
  #include <logdepthbuf_vertex>
}
`;

export const STARS_FRAGMENT = /* glsl */ `
varying vec3 vTint;
varying vec2 vScreen;
varying float vMagnitude, vRadiance, vHalo;
uniform vec4 skyStarViewport;
uniform float skyPixelRatio, skyDarkSite;
#include <logdepthbuf_pars_fragment>
void main() {
  vec2 offset = abs(gl_FragCoord.xy-(skyStarViewport.xy+vScreen*skyStarViewport.zw))/skyPixelRatio;
  float r = length(offset);
  // The closest pixel stays on the flat core at DPR 1. Bright stars extend
  // into neighbouring pixels so the SMAA resolve does not erase their peaks.
  float radius = max(offset.x,offset.y)+0.12*min(offset.x,offset.y);
  float rim = mix(1.75,1.0,smoothstep(3.35,5.5,vMagnitude));
  float hero = 1.0-smoothstep(0.50,0.68,vMagnitude);
  rim = mix(rim,1.64,hero);
  float core = 1.0-smoothstep(mix(0.60,0.67,hero),rim,radius);
  float halo = vHalo*(1.0-smoothstep(0.65,2.55,r));
  if (core+halo <= 0.0) discard;
  #include <logdepthbuf_fragment>
  gl_FragColor = vec4(vTint*(vRadiance*core+halo)*skyDarkSite,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
export const RAIN_VERTEX = /* glsl */ `
attribute float aDrop;
uniform float skyRain, skyPixelRatio, skyRainFloor, skyDropClock, skyNight;
uniform float skyDayDropClock, skyRainViewportHeight;
uniform vec3 skyRainAnchor, skyDayRainAnchor;
uniform vec2 skyWindOffset, skyWindVelocity, skyDayRainWind;
varying float vDrop, vTilt;
varying vec3 vStreak;
#include <logdepthbuf_pars_vertex>
void main() {
  float day = 1.0-skyNight;
  vec3 p;
  p.xz = mod(position.xz*82.0 + skyWindOffset - skyRainAnchor.xz + 41.0,82.0)-41.0;
  p.y = mod(position.y*58.0-skyDropClock - skyRainAnchor.y + 23.0,58.0)-23.0;
  if (day > 0.0) {
    vec3 nearby;
    nearby.xz = mod(position.xz*46.0 + skyDayRainWind - skyDayRainAnchor.xz + 23.0,46.0)-23.0;
    nearby.y = mod(position.y*30.0-skyDayDropClock - skyDayRainAnchor.y + 15.0,30.0)-15.0;
    p = mix(p,nearby,day);
  }
  vec4 view = viewMatrix * vec4(cameraPosition+p,1.0);
  float proximity = max(1.0,-view.z);
  float legacyOpacity = skyRain*(1.0-smoothstep(24.0,44.0,proximity))*smoothstep(1.2,3.2,proximity);
  vDrop = legacyOpacity;
  vec3 velocity = mat3(viewMatrix) * vec3(skyWindVelocity.x,-26.0,skyWindVelocity.y);
  vTilt = clamp(velocity.x/max(6.0,abs(velocity.y)),-1.2,1.2);
  gl_PointSize = skyPixelRatio*clamp(79.0/proximity,1.5,17.0);
  vStreak = vec3(0.023,0.091,0.49);
  if (day > 0.0) {
    float localOpacity = mix(0.42,0.88,skyRain)*(1.0-smoothstep(18.0,31.0,proximity))*
      smoothstep(2.0,4.0,proximity);
    vDrop = mix(vDrop,localOpacity,day);
    vec3 localVelocity = mat3(viewMatrix)*vec3(skyWindVelocity.x*0.36,-8.0,skyWindVelocity.y*0.36);
    vTilt = mix(vTilt,clamp(localVelocity.x/max(2.5,abs(localVelocity.y)),-1.1,1.1),day);
    // Project a 10–20 cm motion streak, then retain a narrow antialiased core.
    float focalPixels = 0.5*skyRainViewportHeight*projectionMatrix[1][1];
    float lengthPx = clamp(focalPixels*mix(0.10,0.20,position.y)/proximity,1.5,19.0);
    float pointPx = lengthPx*max(1.0,abs(vTilt))+2.0;
    gl_PointSize = mix(gl_PointSize,pointPx,day);
    vStreak = mix(vStreak,vec3(0.34,0.95,lengthPx*0.5)/pointPx,day);
  }
  vDrop *= smoothstep(0.0,1.1,cameraPosition.y+p.y-skyRainFloor);
  gl_Position = projectionMatrix*view;
  if (view.z>=0.0 || aDrop>skyRain) gl_Position = vec4(3.0,3.0,2.0,1.0);
  #include <logdepthbuf_vertex>
}
`;

export const RAIN_FRAGMENT = /* glsl */ `
varying float vDrop, vTilt;
varying vec3 vStreak;
uniform vec3 skyCloudAmbient;
uniform float skyNight, skyRainStreakBlend;
uniform vec4 skyWetDeck;
#include <logdepthbuf_pars_fragment>
void main() {
  vec2 uv = gl_PointCoord-0.5;
  vec3 shape = skyNight < 1.0 ? vStreak : vec3(0.023,0.091,0.49);
  float streak = 1.0-smoothstep(shape.x,shape.y,abs(uv.x-uv.y*vTilt));
  float tips = 1.0-smoothstep(mix(shape.z*0.40,0.23,skyNight),shape.z,abs(uv.y));
  float alpha = streak*tips*vDrop*mix(0.54,0.43,skyNight)*(1.0-skyRainStreakBlend);
  if (alpha<=0.002) discard;
  #include <logdepthbuf_fragment>
  vec3 daylight = vec3(0.30,0.38,0.48) + skyCloudAmbient*0.52;
  // A short camera-side fill for nearby drops outside the lamp volumes.
  float nearEye = 1.0-smoothstep(8.0,22.0,1.0/gl_FragCoord.w);
  vec3 litDrop = mix(daylight, skyCloudAmbient*0.80, skyNight);
  litDrop += nearEye*skyWetDeck.a*skyNight*(skyWetDeck.rgb+vec3(0.12,0.14,0.16));
  gl_FragColor = vec4(litDrop,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
