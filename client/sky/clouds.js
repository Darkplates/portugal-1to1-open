import { AERIAL_GLSL, ATMOSPHERE_GLSL } from './atmosphere.js';

export const SKY_QUALITY = Object.freeze({
  low: Object.freeze({ scale: 0.17, steps: 6, lightSteps: 1, shadow: 80, temporal: false, shafts: false, rain: 750 }),
  medium: Object.freeze({ scale: 0.22, steps: 10, lightSteps: 2, shadow: 128, temporal: false, shafts: false, rain: 1600 }),
  high: Object.freeze({ scale: 0.375, steps: 18, lightSteps: 3, shadow: 192, temporal: true, shafts: true, rain: 3000, rich: true, richSteps: 40 }),
  ultra: Object.freeze({ scale: 0.50, steps: 26, lightSteps: 4, shadow: 256, temporal: true, interleave: true, shafts: true, rain: 5000, rich: true, richSteps: 64 }),
});

export const SCREEN_VERTEX = /* glsl */ `
varying vec2 vUV;
void main() {
  vUV = uv;
  gl_Position = vec4(position.xy,0.999999,1.0);
}
`;

export const VIEW_GLSL = /* glsl */ `
uniform mat4 skyProjectionInverse, skyCameraMatrix;
vec3 skyWorldRay(vec2 texCoord) {
  vec4 view = skyProjectionInverse * vec4(texCoord * 2.0 - 1.0, 0.0, 1.0);
  return normalize(mat3(skyCameraMatrix) * view.xyz);
}
`;

export const CLOUD_GRAZING_GLSL = /* glsl */ `
float cloudGrazingWeight(float rayUp) {
  return 1.0-smoothstep(0.21,0.32,abs(rayUp));
}
`;

export const CLOUD_DAYLIGHT_GLSL = /* glsl */ `
// Below this solar altitude (about -4.3 degrees) the Earth already shadows every
// deck up to 8.35 km, even 88 km sunward, so the afterglow gate cannot pop.
const float CLOUD_AFTERGLOW_SUN_Y = -0.075;
float cloudDaylight(float sunUp) {
  // Fade the daylight solution out as the sun's centre approaches the horizon.
  return smoothstep(0.0,0.060,sunUp);
}
`;

const field = /* glsl */ `
// Share of the beam a thick sunlit cloud returns in every direction (High and Ultra).
const float CLOUD_WHITE = 0.26;
uniform highp sampler3D skyShapeNoise, skyDetailNoise;
// High and Ultra (skyRich 1): the cumulus volumes of makeCloudVolume. Low and Medium bind the two above again.
uniform highp sampler3D skyCumulusShape, skyCumulusDetail;
uniform float skyRich;
uniform sampler2D skyWeatherMap, tTransmittance;
uniform vec2 skyCloudAnchor, skyCloudWind, skyWindDir;
uniform vec3 uSunDir, skyCloudAmbient;
uniform vec4 skyLayerCover;
// skyCumulusEdge is the look's cumulusEdge minus 1, so an unset uniform (0) is the neutral ramp.
uniform float skyCloudTime, skyWeatherRain, skyCumulusEdge;
const vec4 CLOUD_BASE = vec4(0.55,0.97,3.0,7.0);
const vec4 CLOUD_TOP = vec4(0.93,2.65,4.28,8.35);
const vec4 CLOUD_EXT = vec4(3.1,4.4,1.62,0.29);
const float CLOUD_RANGE = 88.0;
const float CLOUD_RANGE_FADE = 56.0;
// Kilometres per period of the cumulus shape volume, and how many detail periods fit in one.
const float CUMULUS_TILE = 3.7;
const float CUMULUS_DETAIL = 9.0;

// A cumulus is opaque within a few tens of metres of its edge.
float cloudExtinction(int layer) {
  return skyRich > 0.5 && layer == 1 ? 36.0 : CLOUD_EXT[layer];
}
float cloudHeight(vec3 p) {
  return p.y + dot(p.xz,p.xz)/(2.0*SKY_EARTH);
}
vec2 cloudSphere(float r, float y, float altitude) {
  float radius = SKY_EARTH + altitude;
  float b = r*y, discriminant = b*b - (r-radius)*(r+radius);
  if (discriminant <= 0.0) return vec2(1e6,-1e6);
  float root = sqrt(discriminant);
  return vec2(-b-root,-b+root);
}
vec2 cloudInterval(float altitude, vec3 ray, int layer, bool shadow) {
  float r = SKY_EARTH + altitude;
  vec2 outer = cloudSphere(r,ray.y,CLOUD_TOP[layer]);
  vec2 inner = cloudSphere(r,ray.y,CLOUD_BASE[layer]);
  float nearT = max(0.0, outer.x);
  float farT = min(min(outer.y,skyGround(r,ray.y)),CLOUD_RANGE);
  // Keep both visible shell segments when looking down on a deck. Its density
  // is zero inside the inner sphere, including as the two segments meet.
  if (shadow && inner.x > nearT && inner.x < farT) farT = inner.x;
  else if (inner.x <= nearT && inner.y > nearT) nearT = inner.y;
  if (farT <= nearT) return vec2(1e6,-1e6);
  return vec2(nearT,farT);
}
vec2 cloudWind() {
  return length(skyWindDir) < 0.001 ? vec2(0.0,1.0) : normalize(skyWindDir);
}
vec2 cloudHighPeriod(int layer, float daylight) {
  // Keep daylight cirrus streaks, with broader, less elongated sheets after sunset.
  return layer == 3 ? mix(vec2(12.0,9.0),vec2(36.0,6.0),daylight) :
    mix(vec2(14.0,12.0),vec2(18.0,12.0),daylight);
}
// High and Ultra. A cumulus has a flat base where the rising air saturates, a body that narrows upward
// into domes, and an edge frayed by small eddies. Layer 0 is the same cloud pressed into a sheet.
float cloudCumulus(vec2 drift, float h, float coverage, vec4 weather, float detail, vec3 mip, vec2 wind, int layer) {
  bool heap = layer == 1;
  float tile = heap ? CUMULUS_TILE : 8.4;
  float depth = (CLOUD_TOP[layer]-CLOUD_BASE[layer])/tile;
  vec2 lean = wind*h*h*0.10;
  vec3 coord = vec3(drift.x/tile+lean.x, h*depth+float(layer)*0.37, drift.y/tile+lean.y);
  vec3 shape = textureLod(skyCumulusShape,coord,mip.y).rgb;
  float top = heap ? mix(0.52,1.0,weather.g) : 1.0;
  float rise = clamp(h/top,0.0,1.0);
  // The threshold climbs with height: a cloud is widest at its base and ends in separate domes.
  float threshold = (heap ? mix(0.872,0.652,coverage) : mix(0.90,0.60,smoothstep(0.15,0.95,coverage)))
    + (heap ? 0.13 : 0.05)*rise*rise;
  float body = mix(shape.r,shape.g,heap ? 0.30*rise : 0.15);
  float gain = heap ? 20.0+8.0*skyCumulusEdge : 9.0;
  // Nothing within reach of the eddies: skip their volume.
  if (body-threshold < -0.045) return 0.0;
  if (detail > 0.0) {
    vec3 n = textureLod(skyCumulusDetail,coord*CUMULUS_DETAIL+vec3(0.23,0.31,0.41),mip.z).rgb;
    float eddies = dot(n,vec3(0.625,0.25,0.125));
    // Wisps hang below the base; higher up the eddies bulge outward. They move the surface itself,
    // which is what gives a heap its cauliflower outline.
    eddies = mix(eddies,1.0-eddies,smoothstep(0.0,0.3,rise)*0.55);
    body -= (eddies-0.52)*(heap ? 0.13 : 0.07)*detail;
  }
  float density = clamp((body-threshold)*gain,0.0,1.0);
  if (density <= 0.0) return 0.0;
  float profile = smoothstep(0.0,heap ? 0.05 : 0.16,h)*(1.0-smoothstep(0.80,1.0,rise));
  return density*profile*mix(0.55,1.0,smoothstep(0.0,0.45,rise));
}
float cloudDensity(vec3 p, int layer, float detail, vec3 mip, vec2 wind, vec2 highPeriod) {
  float h = (cloudHeight(p)-CLOUD_BASE[layer])/(CLOUD_TOP[layer]-CLOUD_BASE[layer]);
  if (h <= 0.0 || h >= 1.0) return 0.0;
  float cover = skyLayerCover[layer];
  if (cover < 0.03) return 0.0;
  float shear = layer >= 2 ? 1.24 + 0.17*float(layer-2) : 1.0;
  vec2 drift = skyCloudAnchor + p.xz - skyCloudWind*shear;
  vec2 mapUV = drift/42.0 + vec2(float(layer)*0.178, float(layer)*0.241);
  vec4 weather = textureLod(skyWeatherMap,mapUV,mip.x);
  float front = mix(weather.r, weather.b, 0.38 + 0.43*skyWeatherRain);
  float localCoverage = clamp(cover + (front-0.5)*0.74,0.0,1.0);
  if (skyRich > 0.5 && layer < 2) {
    // Fair-weather heaps stay apart: fronts gather them less than they gather the sheets.
    float gathered = clamp(cover + (front-0.5)*(layer == 1 ? 0.46 : 0.74),0.0,1.0);
    return gathered < 0.08 ? 0.0 : cloudCumulus(drift,h,gathered,weather,detail,mip,wind,layer);
  }
  if (localCoverage < 0.12) return 0.0;
  vec2 puffy = drift / (layer == 1 ? 7.2 : 10.5);
  vec2 windNoise = wind*(h*h*0.13 + 0.021*sin(skyCloudTime*0.023));
  vec3 coord = vec3(puffy.x+windNoise.x, h*0.44+float(layer)*0.217, puffy.y+windNoise.y);
  if (layer >= 2) {
    vec2 side = vec2(-wind.y,wind.x);
    coord.xz = vec2(dot(drift,wind),dot(drift,side)) / highPeriod;
  }
  vec3 shape = textureLod(skyShapeNoise,coord,mip.y).rgb;
  float top = layer == 1 ? mix(0.56,0.99,weather.g) : 1.0;
  float profile = smoothstep(0.0,layer == 1 ? 0.17 : 0.24,h) *
    (1.0-smoothstep(top*0.53,top,h));
  float base = mix(shape.r,shape.g,layer == 3 ? 0.57 : 0.22);
  float density = clamp((base - mix(0.82,0.27,localCoverage)) * (layer == 1 ? 4.0+4.0*skyCumulusEdge : 4.0),0.0,1.0);
  if (density <= 0.0) return 0.0;
  if (detail > 0.0) {
    vec3 n = textureLod(skyDetailNoise,coord*4.1 + vec3(0.23,0.31,0.41),mip.z).rgb;
    density = max(0.0,density - mix(n.r,n.b,h)*0.34*detail*(1.0-density*0.54));
  }
  return density * profile * mix(0.69,1.0,weather.a);
}
`;

export const CLOUD_LIGHT_GLSL = /* glsl */ `
vec3 cloudLighting(vec3 ambient, vec3 sun, float density, float lightDepth, float ambientDepth,
                   float phase, float rim, float wet) {
  float beer = exp(-lightDepth);
  float powder = 1.0-exp(-density*2.35);
  // A second, broader scattering order loses directionality and travels
  // further through the cloud. Rain-darkened interiors get less of this fill.
  float multi = 0.095*sqrt(beer)*(0.32+0.68*powder)*mix(1.0,0.52,wet);
  float silver = rim*sqrt(beer)*(1.0-density*0.68);
  vec3 skyFill = ambient * mix(0.25,0.85,exp(-ambientDepth));
  return skyFill + sun * (phase*beer*(0.66+0.54*powder)+multi+silver);
}
`;

// Needs the cloud field above it (CLOUD_WHITE, uSunDir), so it stays out of CLOUD_LIGHT_GLSL, which the native
// daylight probe compiles on its own.
const CLOUD_RICH_LIGHT_GLSL = /* glsl */ `
// High and Ultra. Light scattered many times inside a cloud loses its direction and reaches far deeper
// than the direct beam, which is why a cumulus is white on every sunlit side and grey only at its base.
vec3 cloudLightingRich(vec3 ambient, vec3 sun, float density, float lightDepth, float thickness, float ambientDepth,
                       float phase, float rim, float wet, float height) {
  float beer = exp(-lightDepth);
  // thickness: kilometres of cloud between this point and the sun.
  float deep = max(beer,0.82*exp(-1.8*thickness));
  float powder = 1.0-exp(-density*3.2);
  // Less of that light finds its way down to the base.
  float diffuse = CLOUD_WHITE*deep*(0.55+0.45*powder)*mix(0.62,1.0,smoothstep(0.0,0.45,height))*mix(1.0,0.50,wet);
  float silver = rim*sqrt(beer)*(1.0-density*0.68);
  vec3 skyFill = ambient * mix(0.42,1.0,exp(-ambientDepth));
  // The sunlit ground lights the base from below.
  vec3 bounce = sun*max(uSunDir.y,0.0)*0.016*(1.0-height)*(1.0-0.6*wet);
  return skyFill + bounce + sun * (phase*beer*(0.66+0.54*powder)+diffuse+silver);
}
`;

export const CLOUD_FRAGMENT = /* glsl */ `
out vec4 skyOutput;
varying vec2 vUV;
uniform float skyDeckDarkening;
uniform sampler2D skyHistory, tAerialPerspective;
uniform mat4 skyPreviousViewProjection;
uniform vec3 skyReprojectionDelta;
uniform float skyCameraAltitude, skyHistoryWeight, skyFrame, skyInterleave, skyAfterglow, skyCloudBoost;
uniform int skySteps, skyLightSteps, skyRichSteps;
${ATMOSPHERE_GLSL}
${AERIAL_GLSL}
${VIEW_GLSL}
${CLOUD_GRAZING_GLSL}
${CLOUD_DAYLIGHT_GLSL}
${field}
${CLOUD_LIGHT_GLSL}
${CLOUD_RICH_LIGHT_GLSL}

vec3 cloudMips(vec3 ray, float angularPixel, float distance, float stepLength, int layer, float daylight) {
  float slope = abs(ray.y + distance*dot(ray.xz,ray.xz)/SKY_EARTH);
  float grazing = 1.0-smoothstep(0.08,0.25,slope);
  float stretch = inversesqrt(max(0.04,slope));
  float footprint = max(0.5*stepLength, distance*angularPixel*stretch) *
    grazing*smoothstep(10.0,28.0,distance);
  // Use the narrow axis of each layer's horizontal noise scale.
  const vec4 period = vec4(10.5,7.2,12.0,6.0);
  // A shallow ray projects a much longer footprint along the deck than across it.
  // At dusk use the longer footprint to avoid narrow radial filaments in distant decks.
  if (daylight < 1.0) {
    footprint = max(footprint, (1.0-daylight)*distance*angularPixel*stretch*stretch);
  }
  if (skyRich > 0.5 && layer < 2) {
    return max(vec3(0.0), log2(max(footprint,0.001) * vec3(128.0/42.0,64.0/CUMULUS_TILE,32.0*CUMULUS_DETAIL/CUMULUS_TILE)));
  }
  return max(vec3(0.0), log2(max(footprint,0.001) * vec3(128.0/42.0,40.0/period[layer],28.0*4.1/period[layer])));
}

// Longest step through a heaped layer, in kilometres: a far cloud covers fewer pixels and needs fewer samples.
float cloudStride(float distance) {
  return max(0.14,0.04*distance);
}
bool cloudHistoryUV(vec3 ray, float distance, out vec2 texCoord) {
  vec4 projected = skyPreviousViewProjection * vec4(ray*distance+skyReprojectionDelta,1.0);
  texCoord = 0.5+0.5*projected.xy/max(0.001,projected.w);
  return projected.w>0.0 && all(greaterThan(texCoord,vec2(0.008))) && all(lessThan(texCoord,vec2(0.992)));
}

void main() {
  vec3 ray = skyWorldRay(vUV);
  // Determine the angular footprint before any per-pixel branches. At grazing
  // elevation the same angular change spans more of the horizontal cloud deck.
  float angularPixel = max(length(dFdx(ray)),length(dFdy(ray)));
  float horizon = skyHorizon(SKY_EARTH + skyCameraAltitude);
  float horizonFade = smoothstep(horizon + 0.001,horizon + 0.028,ray.y);
  vec2 intervals[4];
  float nearest = 1e6;
  for (int i=0; i<4; i++) {
    intervals[i] = cloudInterval(skyCameraAltitude,ray,i,false);
    if (i < 2 && skyLayerCover[i] >= 0.03 && intervals[i].x < intervals[i].y) nearest = min(nearest,intervals[i].x);
  }
  if (skyInterleave > 0.5 && skyHistoryWeight > 0.0) {
    vec2 grid = floor(gl_FragCoord.xy/8.0);
    if (mod(grid.x+grid.y+skyFrame,2.0)<1.0) {
      float distance = 1e6;
      for (int i=0; i<4; i++) {
        if (skyLayerCover[i]>0.18 && intervals[i].x<intervals[i].y) {
          distance = min(distance,mix(intervals[i].x,intervals[i].y,0.28));
        }
      }
      vec2 historyUV;
      if (distance < mix(12.0,CLOUD_RANGE_FADE,horizonFade) && cloudHistoryUV(ray,distance,historyUV)) {
        skyOutput = texture2D(skyHistory,historyUV);
        return;
      }
    }
  }
  float jitter = skyHistoryWeight > 0.0
    ? fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))) + 0.61803398875*skyFrame)
    : 0.5;
  // Long shallow rays turn even small phase differences into adjacent-texel stipple.
  float samplePhase = mix(jitter,0.5,cloudGrazingWeight(ray.y));
  float daylight = cloudDaylight(uSunDir.y);
  // Decks keep a reddened direct beam after sunset until the Earth's shadow
  // passes their altitude (about -2.7 degrees for cirrus). Only the sky fill
  // fades with daylight; the display adds the diffuse underside light.
  // Look field cloudAfterglow (skyAfterglow); 0, the neutral value, keeps the earlier blend.
  bool sunlit = skyAfterglow > 0.5 ? uSunDir.y > CLOUD_AFTERGLOW_SUN_Y : daylight > 0.0;
  float directWeight = skyAfterglow > 0.5 ? 1.0 : daylight;
  float mu = clamp(dot(ray,uSunDir),-1.0,1.0);
  float phase = 0.72*skyHG(mu,0.60) + 0.28*skyHG(mu,-0.30);
  float goldenRim = smoothstep(-0.027,0.035,uSunDir.y)*(1.0-smoothstep(0.13,0.36,uSunDir.y));
  float rim = pow(max(mu,0.0),32.0) * mix(0.32,0.61,goldenRim);
  float wet = smoothstep(0.05,0.75,skyWeatherRain);
  vec2 wind = cloudWind();
  vec3 radiance = vec3(0.0);
  float remaining = 1.0, weightedDistance = 0.0, opacity = 0.0;

  for (int visit=0; visit<4; visit++) {
    int layer = 0;
    for (int i=1; i<4; i++) if (intervals[i].x < intervals[layer].x) layer = i;
    vec2 segment = intervals[layer];
    intervals[layer] = vec2(1e6,-1e6);
    if (segment.x > segment.y || remaining < 0.016 || skyLayerCover[layer]<0.03) continue;
    float width = segment.y-segment.x;
    bool heaped = skyRich > 0.5 && layer < 2;
    int count = int(clamp(ceil(width/(layer == 3 ? 0.40 : 0.20)),4.0,float(skySteps)));
    float stepLength = width/float(count);
    float middle = mix(segment.x,segment.y,0.5);
    vec3 mip = cloudMips(ray,angularPixel,middle,heaped ? (layer == 1 ? 0.25 : 0.5)*cloudStride(middle) : stepLength,layer,daylight);
    vec2 highPeriod = cloudHighPeriod(layer,daylight);
    float baseAltitude = CLOUD_BASE[layer], topAltitude = CLOUD_TOP[layer];
    // At low sun the higher deck stays lit through a shorter atmospheric path.
    // Interpolate sunlight over the layer, keeping LUT reads outside the march.
    float solarGain = mix(3.05,5.7,goldenRim*(1.0-wet))*(1.0-0.64*skyDeckDarkening);
    // Look field cloudBoost brightens the high-sun beam so dry cumulus read white against
    // the brighter sky LUT scale. Golden hour, wet decks and boost 0 keep it.
    solarGain *= 1.0+skyCloudBoost*smoothstep(0.17,0.5,uSunDir.y)*(1.0-wet);
    vec3 baseSun = vec3(0.0), topSun = vec3(0.0);
    if (sunlit) {
      // Use the local vertical at the segment midpoint. A distant deck toward
      // the sun stays lit longer than the column above the camera.
      vec2 site = ray.xz*mix(segment.x,segment.y,0.5)*skyAfterglow;
      vec3 up = normalize(vec3(site.x,SKY_EARTH,site.y));
      baseSun = skySunTrans(tTransmittance,up*(SKY_EARTH+baseAltitude),uSunDir)*solarGain;
      topSun = skySunTrans(tTransmittance,up*(SKY_EARTH+topAltitude),uSunDir)*solarGain;
    }
    float extinction = cloudExtinction(layer) * mix(1.0,1.53,skyWeatherRain);
    // A heaped layer is mostly clear air. The march lengthens its step there, up to a whole stride, and when
    // a long step lands inside a cloud it goes back and crosses the cloud in short steps, so an edge is found
    // to a few tens of metres wherever the cloud is.
    float shortStep = heaped && layer == 1 ? 0.25 : 0.5;
    float travelled = segment.x+jitter*cloudStride(segment.x);
    float last = 0.0;
    int clear = 4, hold = 0;
    for (int i=0; i<96; i++) {
      if (remaining<0.016) break;
      float distance, span;
      if (heaped) {
        if (i>=skyRichSteps || travelled>=segment.y) break;
        distance = travelled;
        span = shortStep*cloudStride(travelled);
      } else {
        if (i>=count) break;
        distance = segment.x+(float(i)+samplePhase)*stepLength;
        span = stepLength;
      }
      vec3 p = vec3(0.0,skyCameraAltitude,0.0)+ray*distance;
      float detail = 1.0-smoothstep(22.0,29.0,distance);
      float density = cloudDensity(p,layer,detail,mip,wind,highPeriod);
      if (heaped) {
        if (density <= 0.0) {
          clear++;
          last = span*(hold > 0 || clear < 3 ? 1.0 : clear < 5 ? 2.0 : 1.0/shortStep);
          if (hold > 0) hold--;
          travelled += last;
          continue;
        }
        if (hold == 0 && last > 1.5*span) {
          hold = int(last/span+0.5);
          travelled += span-last;
          last = span;
          clear = 0;
          continue;
        }
        clear = 0;
        last = span;
        travelled += span;
      }
      float distanceFade = 1.0-smoothstep(CLOUD_RANGE_FADE,CLOUD_RANGE,distance);
      float grazingFade = mix(1.0,horizonFade,smoothstep(12.0,40.0,distance));
      float visibleDensity = max(0.0,density-0.008)*distanceFade*grazingFade;
      if (visibleDensity <= 0.0) continue;
      float a = 1.0-exp(-visibleDensity*extinction*span);
      float contribution = remaining*a;
      if (sunlit) {
        float height = clamp((cloudHeight(p)-baseAltitude)/(topAltitude-baseAltitude),0.0,1.0);
        vec3 directColor = mix(baseSun,topSun,height);
        float sampled = 0.0;
        if (dot(directColor,vec3(1.0))>0.004) {
          for (int j=0; j<4; j++) {
            if (j>=skyLightSteps) break;
            float s = float(j)+1.0;
            float lightStep = (heaped ? 0.045 : 0.08)*s*s;
            // The nearest sample keeps the eddies, so each bulge shades the hollow beside it.
            sampled += cloudDensity(p+uSunDir*lightStep,layer,heaped && j == 0 ? detail : 0.0,mip,wind,highPeriod)*
              (heaped ? 0.045*(2.0*s+0.5) : 0.12+0.13*s);
          }
        }
        float ambientDepth = (1.0-height)*density*extinction;
        radiance += contribution*(skyRich > 0.5 && layer < 2
          ? cloudLightingRich(skyCloudAmbient*daylight,directColor*directWeight,density,sampled*extinction,sampled,
            ambientDepth,phase,rim,wet,height)
          : cloudLighting(skyCloudAmbient*daylight,directColor*directWeight,density,sampled*extinction,
            ambientDepth,phase,rim,wet));
      }
      weightedDistance += contribution*distance;
      opacity += contribution;
      remaining *= 1.0-a;
    }
  }
  float cloudDistance = weightedDistance/max(opacity,0.001);
  vec4 air = sunlit && opacity>0.001
    ? portugalSampleClearAerial(tAerialPerspective,ray,uSunDir,cloudDistance*1000.0) : vec4(0.0,0.0,0.0,1.0);
  vec4 current = vec4(radiance*air.a+air.rgb*opacity*daylight,clamp(opacity,0.0,1.0));
  // A jittered march finds a thin edge in some frames only. A frame that misses it still keeps the history,
  // placed at the nearest heaped layer, or the edge would flicker.
  bool settled = skyRich > 0.5 && nearest < 1e5;
  if (skyHistoryWeight > 0.0 && (opacity > 0.012 || settled)) {
    vec2 historyUV;
    if (cloudHistoryUV(ray,opacity > 0.012 ? cloudDistance : nearest,historyUV)) {
      vec4 history = texture2D(skyHistory,historyUV);
      float rejection = max(abs(history.a-current.a)*2.8,length(history.rgb-current.rgb)*0.45);
      float historyFade = settled ? 1.0 : smoothstep(0.012,0.06,opacity);
      // The cumulus march is jittered: a difference from the history is mostly its own noise, and nothing
      // can come between the camera and the sky, so the history is kept.
      float kept = skyRich > 0.5 ? 1.0 : 1.0-smoothstep(0.15,0.82,rejection);
      current = mix(current,history,skyHistoryWeight*(skyRich > 0.5 ? 1.1 : 1.0)*historyFade*kept);
    }
  }
  skyOutput = current;
}
`;

export const SHADOW_FRAGMENT = /* glsl */ `
out vec4 skyOutput;
varying vec2 vUV;
uniform float skyShadowExtent, skyGoldenCloud;
${ATMOSPHERE_GLSL}
${field}
void main() {
  if (uSunDir.y < 0.028) {
    skyOutput = vec4(1.0);
    return;
  }
  vec2 xz = (vUV-0.5)*skyShadowExtent;
  // Use the shadow tile centre as tangent origin. Columns begin on the same
  // approximate spherical surface as the volumes.
  float ground = -dot(xz,xz)/(2.0*SKY_EARTH);
  vec3 start = vec3(xz.x,ground,xz.y);
  float optical = 0.0;
  vec2 wind = cloudWind();
  for (int layer=0; layer<4; layer++) {
    vec2 segment = cloudInterval(0.005,uSunDir,layer,true);
    float distance = (segment.y-segment.x)/4.0;
    if (distance <= 0.0) continue;
    vec2 highPeriod = cloudHighPeriod(layer,1.0);
    for (int sampleIndex=0; sampleIndex<4; sampleIndex++) {
      vec3 p = start+uSunDir*(segment.x+(float(sampleIndex)+0.5)*distance);
      optical += cloudDensity(p,layer,0.0,vec3(0.0),wind,highPeriod)*distance*min(cloudExtinction(layer),CLOUD_EXT[layer]*1.6);
    }
  }
  float fade = smoothstep(0.028,0.14,uSunDir.y);
  // The coarse shadow atlas averages broken clouds over a long grazing path.
  // Temper their effective optical depth in clear low sun.
  optical *= 1.0 - 0.72 * skyGoldenCloud;
  skyOutput = vec4(vec3(mix(1.0,mix(0.19,1.0,exp(-optical)),fade)),1.0);
}
`;
