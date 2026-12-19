import { APPROACH_GLSL } from './approach-shader.js';
import { ROAD_DETAIL } from './roadside-shader.js';
import { TILE_SIZE, ZONE } from '../../shared/enums.js';
import { ROAD_DATA_SCALE } from './buffers.js';
import { ALPINE_GLSL } from './alpine.js';
import { DRAWDOWN_GLSL } from './drawdown-material.js';
import { HISTORIC_SETT } from './historic-streets.js';
import { LOOSE_GROUND_FADE, looseGroundGLSL } from './loose-ground.js';
import { patchOutcropTerrain } from './outcrop.js';
import { CALCADA_GLSL, FILTER_GLSL, STONE_GLSL, TERRAIN_PAVING_GLSL } from './paving.js';
import { PLATFORM_GLSL } from './platform-rock.js';
import { createSolarMaterial } from './solar-material.js';
import { SOLAR_KEY } from './solar-tags.js';
import { KERB, PAVING } from './styles.js';
import { createWaterMaterial } from './water-material.js';
import { SETTLED_DETAIL_GLSL, SETTLED_GUTTER, SETTLED_MASK_GLSL, SETTLED_MASK_SIDE } from './settled-surface.js';
import { URBAN_OPEN_GLSL } from './urban-open.js';
import { APRON_STYLE } from './urban-aprons.js';
import { compactTerrainShader } from './terrain-shader.js';
import { patchTerrainTurf, TURF_GLSL, WORN_PATH } from './turf.js';
import { installGrassBlades } from './grass-blades.js';
import { grassDetailUniform } from './grass-tone.js';
import { coastalEffects, patchCoastalShader } from '../ocean/swash.js';
import { landscapeTerrainUniforms, patchLandscapeTerrain } from '../landscape/materials.js';
import { patchVolcanicTerrain, volcanicTerrainUniforms } from '../landscape/cliff-lithology.js';
import { patchWetSurface } from './wet-surface.js';

const NOISE = `
float groundHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float groundNoise(vec2 p, float period) {
  vec2 i = floor(p);
  vec2 next = i + 1.0;
  if (period > 0.0) {
    i = mod(i, period);
    next = mod(next, period);
  }
  vec2 t = fract(p);
  t = t * t * (3.0 - 2.0 * t);
  return mix(mix(groundHash(i), groundHash(vec2(next.x, i.y)), t.x),
    mix(groundHash(vec2(i.x, next.y)), groundHash(next), t.x), t.y);
}
float groundFilteredNoise(vec2 p, float period) {
  vec2 pixel = fwidth(p);
  float detail = 1.0 - smoothstep(0.35, 1.0, max(pixel.x, pixel.y));
  if (detail <= 0.0) return 0.5;
  return mix(0.5, groundNoise(p, period), detail);
}
float groundFilteredNoise(vec2 p) {
  return groundFilteredNoise(p, 0.0);
}
`;

const MARKINGS = `
${ROAD_DETAIL}
${APPROACH_GLSL}
uniform float uGroundMarkingZone;
vec3 roadMarkings(vec3 color, vec4 data) {
  float along = data.x;
  float across = data.y;
  float mode = data.z;
  float halfWidth = max(data.w, 0.001);
  float alongPixel = fwidth(along);
  float acrossPixel = fwidth(across);
  // Broad transitions in projected mainland metres keep neighbouring
  // tiles continuous and avoid municipal borders through the asphalt.
  float dust = 1.0 - smoothstep(-275000.0,-239000.0,vGroundMetres.y);
  float north = smoothstep(165000.0,198000.0,vGroundMetres.y)
    * (1.0 - smoothstep(-6000.0,29000.0,vGroundMetres.x));
  if (mode >= 0.0) {
    color *= 1.0 - 0.31*north;
    color = mix(color,vec3(0.255,0.205,0.155),dust*(0.24+0.20*smoothstep(0.60,1.0,abs(across)/halfWidth)));
  }
  // Modes 13/14 are outside the 1–12 normal lane count range.
  if (mode>12.5 && mode<14.5) {
    float edge=halfWidth-abs(across);
    float wear=groundFilteredNoise(vGroundMetres*0.83);
    float grit=groundFilteredNoise(vGroundMetres*6.5);
    float rut=groundInterval(abs(across),0.64,1.10,acrossPixel+0.21);
    vec3 pavement=color*(0.78+0.31*wear+0.22*rut);
    float broken=groundInterval(edge,-0.5,0.07+0.42*wear,acrossPixel+0.14);
    pavement=mix(pavement,vec3(0.31,0.223,0.129)*(0.48+0.89*grit),broken);
    float moss=groundInterval(edge,-0.5,0.035+0.17*(grit+wear-0.8),acrossPixel+0.04);
    pavement=mix(pavement,vec3(0.105,0.14,0.035),moss);
    float dash=groundBand(along/9.0,0.33,alongPixel/9.0)*groundInterval(across,-0.06,0.06,acrossPixel);
    return mix(pavement,vec3(0.78,0.745,0.64),step(13.5,mode)*dash*(0.48+0.47*grit));
  }
  if (mode>52.5 && mode<59.5) return approachPaint(color,data,vec2(alongPixel,acrossPixel));
  if (mode>59.5 && mode<63.5) {
    // Portal transition on the exposed approach only. Preserve lane count.
    float mouth=1.0-smoothstep(0.0,28.0,along);
    float grate=groundInterval(along,0.48,0.86,alongPixel);
    float slots=groundBand(across/0.14,0.38,acrossPixel/0.14);
    float curb=groundInterval(halfWidth-abs(across),0.0,0.32,acrossPixel);
    float stud=groundBand(along/3.2,0.34,alongPixel/3.2);
    color=mix(color,vec3(0.021,0.022,0.024),mouth*0.93);
    color=mix(color,vec3(0.019+0.29*slots),grate);
    color=mix(color,vec3(0.82,0.68,0.36),curb*stud*mouth);
    mode=16.0+floor(mode+0.5)-59.0;
  }
  if (mode > 4000.5) return parkingPaint(color, data, vec2(alongPixel, acrossPixel));
  if (mode > 3903.94 || (mode > 47.5 && mode < 52.5)) return specialPaint(color, data, vec2(alongPixel, acrossPixel));
  float paint = 0.0;
  vec3 pigment = vec3(0.72, 0.69, 0.60);
  if (mode < -1.5) {
    float span = -mode - 2.0;
    float end = min(along, span - along);
    paint = groundInterval(across, -0.12, 0.12, acrossPixel) * groundBand(along / 30.0 - 0.77, 0.46, alongPixel / 30.0)
      * groundInterval(end, 12.0, span, alongPixel);
    paint = max(paint, groundInterval(abs(across) - 0.91 * halfWidth, -0.12, 0.12, acrossPixel));
    float bars = groundInterval(end, 3.0, min(9.0, span * 0.18), alongPixel);
    bars *= groundInterval(abs(across), 0.24 * halfWidth, 0.80 * halfWidth, acrossPixel);
    paint = max(paint, bars * groundBand(abs(across) / 1.6 - 0.72, 0.56, acrossPixel / 1.6));
  } else if (abs(mode + 1.0) < 0.125) {
    pigment = vec3(0.83, 0.55, 0.055);
    paint = groundInterval(across, -0.09, 0.09, acrossPixel);
  } else if (mode > 0.5) {
    // Restore exact eighths after perspective interpolation.
    float code = floor(mode * 8.0 + 0.5) * 0.125;
    bool motorway = code >= 16.0 && code < 32.0;
    float page = floor((code - 64.0) / 240.0);
    float lanes = code >= 64.0 ? 1.0 + mod(page, 4.0) : mod(code, 16.0);
    pigment = vec3(0.96, 0.945, 0.89);
    float verge = motorway ? clamp(halfWidth - lanes * 1.60, 0.14, 2.45) : 0.0;
    float usable = halfWidth - verge;
    float lane = 2.0 * usable / lanes;
    float edge = halfWidth - abs(across);
    // At low angles a single pixel covers metres along the road but can
    // still resolve the two tyre paths across it.
    float weather = groundFilteredNoise(vec2(along * 0.087, across * 0.43));
    float wheel = abs(fract((across + usable) / lane) - 0.5) * lane;
    float polish = 1.0 - smoothstep(0.13, 0.53, abs(wheel - 0.78 + 0.17 * (weather - 0.5)));
    float detail = 1.0 - smoothstep(0.15, 0.65, acrossPixel);
    color *= (0.90 + 0.91 * weather) * (1.0 - 0.48 * polish * detail);
    // Irregularly spaced rectangular resurfacing cuts, with a sealed rim.
    vec2 grid = vec2(along / 13.0, (across + usable) / lane);
    float seed = groundHash(floor(grid));
    vec2 cut = abs(fract(grid) - vec2(0.32 + 0.36 * seed, 0.48)) * vec2(13.0, lane)
      - vec2(0.85 + seed, 0.58 + 0.45 * seed);
    float seam = max(cut.x, cut.y);
    float pixel = max(alongPixel, acrossPixel);
    float repair = step(0.61, seed) * (1.0 - smoothstep(0.65, 2.8, pixel));
    float fresh = repair * (1.0 - smoothstep(-pixel, pixel + 0.001, seam));
    color = mix(color, vec3(0.039, 0.043, 0.050) * (0.75 + 0.45 * weather), fresh);
    color *= 1.0 - repair * 0.55 * groundInterval(seam, -0.045, 0.028, pixel);
    if (lanes > 1.5 && lane >= 2.45) {
      // IMT M2. Urban 3 m stroke / 4 m gap, motorway 4 m / 10 m.
      float cycle = motorway ? 14.0 : 7.0;
      float stripe = motorway ? 0.15 : 0.12;
      paint = groundBand(grid.y, stripe / lane, acrossPixel / lane)
        * groundBand(along / cycle - 0.25, (motorway ? 4.0 : 3.0) / cycle, alongPixel / cycle)
        * groundInterval(across, -usable + lane * 0.5, usable - lane * 0.5, acrossPixel);
    }
    if (motorway) {
      // Keep the baked carriageway footprint. The ribbed strip occupies
      // the shoulder immediately outside the continuous edge marking.
      float shoulder = groundInterval(edge, 0.0, verge, acrossPixel);
      color = mix(color, vec3(0.039,0.043,0.051)*(0.76+0.65*weather), shoulder);
      if (verge > 0.56) {
        float rib = groundInterval(verge-edge,0.16,0.53,acrossPixel);
        float trough = groundBand(along/0.32,0.46,alongPixel/0.32);
        float crest = groundBand(along/0.32-0.31,0.12,alongPixel/0.32);
        color *= 1.0+rib*(0.62-1.42*trough+1.85*crest);
        color += vec3(0.045,0.039,0.027)*groundInterval(edge,0.0,0.13,acrossPixel);
      }
      paint = max(paint, groundInterval(edge, verge - 0.10, verge + 0.10, acrossPixel));
    } else if (code >= 32.0) {
      float gutter = groundInterval(edge, 0.0, 0.27, acrossPixel);
      float joint = groundBand(along / 0.75, 0.028, alongPixel / 0.75);
      // Dressed channel, pinched joint and a continuous dark invert.
      vec3 channel = mix(vec3(0.32,0.305,0.279),vec3(0.147,0.153,0.147),north);
      color = mix(color, channel * (1.0 - 0.75 * joint), gutter);
      color *= 1.0-0.58*groundInterval(edge,0.145,0.192,acrossPixel);
      color *= 1.0 - 0.64 * groundInterval(edge, 0.23, 0.31, acrossPixel);
      color *= 1.0 - 0.76 * groundInterval(edge, 0.0, 0.105, acrossPixel);
      float drain = groundBand((along - sign(across) * 6.0) / 26.0, 0.62 / 26.0, alongPixel / 26.0)
        * groundInterval(edge, 0.025, 0.38, acrossPixel);
      float slot = groundBand(along / 0.072, 0.54, alongPixel / 0.072);
      float tie = groundBand(edge/0.115,0.18,acrossPixel/0.115);
      color = mix(color, vec3(0.081,0.075,0.063) * (1.0 - 0.96 * slot * (1.0-tie)), drain);
      // A cast-iron inspection cover at the lane centre, away from paint,
      // crossings and boarding boxes. The two lifting holes share the rim.
      float station = mod(along+10.0,32.0)-16.0;
      float fromEvent = abs(along-2.0*mod(code-64.0,240.0));
      if (abs(station)<0.6 && lane>=2.45 && pixel<0.44 && (page<0.0 || fromEvent>7.0)) {
        vec2 q = vec2(station,across+halfWidth-0.5*lane);
        float radius = length(q);
        float rim = groundInterval(radius,-0.5,0.405,pixel);
        float bead = groundInterval(radius,0.316,0.345,pixel);
        float disk = groundInterval(radius,-0.5,0.302,pixel);
        float rib = groundBand((q.x+q.y)/0.079,0.35,alongPixel/0.079+acrossPixel/0.079);
        float crossRib = groundBand((q.x-q.y)/0.079,0.35,(alongPixel+acrossPixel)/0.079);
        float hole = groundInterval(length(vec2(abs(q.x)-0.235,q.y)),-0.5,0.03,pixel);
        vec3 iron = vec3(0.053,0.047,0.041)*(0.55+0.85*max(rib,crossRib))*(1.0-hole);
        vec3 fitting = mix(vec3(0.013)+vec3(0.31)*bead,iron,disk);
        color = mix(color,fitting,rim*(1.0-smoothstep(0.19,0.44,pixel)));
      }
    } else if (lanes > 2.5) {
      paint = max(paint, groundInterval(edge, 0.13, 0.28, acrossPixel));
    }
    // Leave room for drainage along a raised kerb. Interrupt the edge
    // stripe through the crossing and the yellow boarding box below.
    if (code >= 32.0 && halfWidth >= 3.0 && lane >= 2.45) {
      paint = max(paint, groundInterval(edge, 0.34, 0.49, acrossPixel));
    }
    if (page >= 0.0) {
      float d = along - 2.0 * mod(code - 64.0, 240.0);
      if (page < 8.0) {
        float bars = groundInterval(d, -2.0, 2.0, alongPixel)
          * groundBand(across, 0.5, acrossPixel) * groundInterval(edge, 0.36, halfWidth + 1.0, acrossPixel);
        float stop = groundInterval(page < 4.0 && across > 0.0 ? -d : d, -3.9, -3.4, alongPixel);
        paint = max(max(bars, stop * groundInterval(edge, 0.34, halfWidth + 1.0, acrossPixel)),
          paint * smoothstep(3.9, 4.4, abs(d)));
      } else {
        float dir = page < 12.0 ? 1.0 : -1.0;
        float offset = halfWidth + dir * across;
        float bay = groundInterval(d, -6.0, 6.0, alongPixel);
        float limit = min(lane, 3.3);
        float side = groundInterval(offset, 0.28, limit, acrossPixel);
        paint *= 1.0 - bay * side;
        color = mix(color, vec3(0.065, 0.061, 0.053) * (0.67 + 0.73 * weather), bay * side);
        float box = groundInterval(offset, 0.28, 0.48, acrossPixel) * bay;
        box = max(box, groundInterval(abs(d), 5.80, 6.0, alongPixel) * side);
        float guide = groundInterval(offset, limit - 0.20, limit, acrossPixel)
          * groundBand(d / 3.5, 1.5 / 3.5, alongPixel / 3.5) * bay;
        // Yellow zigzags frame the BUS legend at the boarding point.
        float swing=1.0-abs(fract((abs(d)-1.65)/2.13)*2.0-1.0);
        float zig=offset-mix(0.52,limit-0.21,swing);
        float band=groundInterval(zig,-0.165,0.165,acrossPixel+alongPixel)
          *groundInterval(abs(d),1.65,5.88,alongPixel)*side;
        color = mix(color, vec3(1.0, 0.66, 0.012), max(guide,max(box,band)));
        // B, U and S face approaching traffic. Each stroke is footprint filtered.
        float x = (0.5 * (limit + 0.28) - offset) * max(1.0, 2.12 / (limit - 0.68));
        float y = d * dir * 0.72;
        float row = groundInterval(abs(y), 0.81, 1.0, alongPixel);
        float middle = groundInterval(y, -0.10, 0.10, alongPixel);
        float stem = groundInterval(y, -0.91, 0.91, alongPixel);
        float b = groundInterval(x, -0.94, -0.42, acrossPixel) * max(row, middle);
        b = max(b, groundInterval(abs(x + 0.68), 0.15, 0.28, acrossPixel) * stem);
        float u = max(groundInterval(abs(x), 0.15, 0.28, acrossPixel) * stem,
          groundInterval(x, -0.26, 0.26, acrossPixel) * groundInterval(y, -1.0, -0.81, alongPixel));
        float s = max(groundInterval(x, 0.42, 0.94, acrossPixel) * max(row, middle),
          groundInterval(x + sign(y) * 0.2, 0.61, 0.75, acrossPixel) * stem);
        paint = max(paint, max(b, max(u, s)));
      }
    }
    if (uGroundMarkingZone >= ${ZONE.AZORES_W}.0) paint *= 1.0 - smoothstep(0.07, 0.26, acrossPixel);
  }
  return mix(color, pigment, (mode > 0.5 ? 0.99 : 0.90) * paint);
}
`;

const BALLAST_GLSL = `
vec3 trackBallast(vec2 metres) {
  vec2 q=metres*vec2(16.0,18.0);
  q.x+=q.y*0.43;
  vec2 px=fwidth(q);
  float nearRock=1.0-smoothstep(0.35,1.3,max(px.x,px.y));
  float stone=mix(0.5,groundHash(floor(q)),nearRock);
  vec2 facet=abs(fract(q)-0.5);
  float cleft=smoothstep(0.34,0.5,max(facet.x,facet.y))*nearRock;
  float bed=groundFilteredNoise(metres*1.63);
  return mix(vec3(0.044,0.039,0.036),vec3(0.183,0.168,0.157),stone)
    *(0.66+0.69*bed)*(1.0-0.64*cleft);
}`;

const STATION_GLSL = BALLAST_GLSL + `
vec3 stationSurface(vec2 metres,float s,float grain) {
  if(s==24.0) return vec3(0.53,0.496,0.42)*(0.65+0.66*grain);
  if(s==25.0) return vec3(0.114,0.079,0.054);
  if(s==26.0) return trackBallast(metres);
  if(s==27.0) return vec3(0.265,0.246,0.206)*(0.74+0.48*grain);
  if(s==28.0) return vec3(0.031,0.039,0.028)*(0.58+0.77*grain);
  if(s==30.0) return vec3(1.0,0.655,0.014);
  if(s==31.0) {
    vec2 grid=metres/0.067;
    vec2 cell=fract(grid)-0.5;
    float aa=clamp(0.5*length(fwidth(grid)),0.02,0.54);
    float stud=1.0-smoothstep(0.23-aa,0.23+aa,length(cell));
    float glow=1.0-smoothstep(0.14-aa,0.14+aa,length(cell+0.06));
    return vec3(0.574,0.32,0.071)*(0.84-0.62*stud+0.94*glow);
  }
  if(s==32.0) return vec3(0.725,0.687,0.59)*(0.74+0.38*grain);
  if(s==33.0) return vec3(0.167,0.146,0.124)*(0.76+0.5*grain);
  if(s==34.0) {
    vec2 grid=metres*9.5;
    float tread=groundBand(grid.x+grid.y,0.22,fwidth(grid.x+grid.y));
    return vec3(0.039,0.042,0.046)*(1.0-0.62*tread);
  }
  if(s==35.0) return vec3(0.363,0.335,0.286)*(0.82+0.31*grain);
  if(s==36.0) return vec3(0.009,0.007,0.006);
  vec2 paving=metres/vec2(0.6,0.4);
  float seam=max(groundBand(paving.x,0.022,fwidth(paving.x)),groundBand(paving.y,0.033,fwidth(paving.y)));
  return vec3(0.36,0.339,0.299)*(0.76+0.44*grain)*(1.0-0.7*seam);
}`;

const SURFACES = {
  asphalt: {
    color: 0x585558, roughness: 0.91, functions: MARKINGS, wetDarkening: 0.50, wetPaving: true,
    shade: `if (vGroundData.z == 15.0) {
        diffuseColor.rgb = vec3(0.401978, 0.386429, 0.341914) *
          (0.91 + 0.17 * groundFilteredNoise(vGroundMetres * 7.0));
      } else {
        diffuseColor.rgb *= 0.90 + 0.19 * groundFilteredNoise(vGroundMetres * 10.0);
        diffuseColor.rgb = roadMarkings(diffuseColor.rgb, vGroundData);
      }`,
  },
  sett: {
    color: 0x8e8581, roughness: 0.91, functions: STONE_GLSL, wetDarkening: 0.40, wetPaving: true,
    shade: `vec2 pixel = fwidth(vGroundMetres);
      vec2 roadPixel = fwidth(vGroundData.xy);
      if (vGroundStyle > 19.5) {
        // Staggered granite setts with a broader band of dressed slabs.
        float course = floor(vGroundMetres.y/0.21);
        vec2 q = vGroundMetres / vec2(0.32,0.21);
        q.x += 0.5*mod(course,2.0);
        float seam = max(groundBand(q.x,0.05,pixel.x/0.32),groundBand(q.y,0.08,pixel.y/0.21));
        vec3 stone = vGroundStyle > 27.5 ? vec3(0.16,0.15,0.14) : vec3(0.35,0.343,0.317);
        float vein = groundFilteredNoise(vGroundMetres*0.52);
        float band = groundBand(vGroundMetres.y/4.2,0.10,pixel.y/4.2);
        float seed = mix(groundHash(floor(q)),0.5,smoothstep(0.05,0.26,max(pixel.x,pixel.y)));
        diffuseColor.rgb = stone*(0.60+0.38*seed+0.43*vein)*(1.0-0.78*seam)*(1.0-0.21*band);
      } else if (abs(vGroundStyle - ${PAVING.GRANITE}.0)<0.5 ||
                 abs(vGroundStyle - ${HISTORIC_SETT.GRANITE}.0)<0.5) {
        diffuseColor.rgb = coursedGranite(vGroundMetres,pixel);
      } else if (vGroundStyle < ${HISTORIC_SETT.SCHIST - 0.5}) {
        float basalt = step(${PAVING.BASALT - 0.5}, vGroundStyle);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.135, 0.128, 0.12), basalt);
        float settSize = 0.13;
        float face = pavingStone(vGroundMetres, settSize, max(pixel.x, pixel.y), basalt * 0.7);
        float mineral = groundFilteredNoise(vGroundMetres * 0.52);
        diffuseColor.rgb *= (0.73 + 0.63 * mineral) * max(0.23, 0.945 + 1.75 * (face - 0.945));
      } else {
        bool schist = abs(vGroundStyle - ${HISTORIC_SETT.SCHIST}.0) < 0.5 ||
          abs(vGroundStyle - ${HISTORIC_SETT.SCHIST_GUTTER}.0) < 0.5;
        vec2 spacing = schist ? vec2(0.23, 0.095) : vec2(0.22, 0.17);
        vec2 blockPixel = pixel / spacing;
        vec3 stone = schist ? vec3(0.185, 0.155, 0.138) : vec3(0.44, 0.395, 0.32);
        diffuseColor.rgb = stone * pavingStone(vGroundMetres / spacing, 1.0, max(blockPixel.x, blockPixel.y), 0.08);
        if (vGroundStyle >= ${HISTORIC_SETT.SCHIST_GUTTER - 0.5}) {
          float strip = groundInterval(vGroundData.y, -0.21, 0.21, roadPixel.y);
          float joint = groundBand(vGroundData.x / 0.58, 0.045, roadPixel.x / 0.58);
          vec3 slab = schist ? vec3(0.265, 0.24, 0.20) : vec3(0.53, 0.478, 0.39);
          diffuseColor.rgb = mix(diffuseColor.rgb, slab * (1.0 - 0.34 * joint), strip);
        }
      }`,
  },
  calcada: {
    color: 0xdad7ca, roughness: 0.87, functions: STONE_GLSL + CALCADA_GLSL, wetDarkening: 0.34, wetPaving: true,
    shade: `diffuseColor.rgb = calcadaColour(diffuseColor.rgb, vGroundMetres, vGroundStyle, dot(vViewPosition, vViewPosition));`,
  },
  dirt: {
    functions: BALLAST_GLSL,
    color: 0xa18a6b, roughness: 1, wetDarkening: 0.32,
    loose: true,
    shade: `diffuseColor.rgb *= 0.72 + 0.25 * groundFilteredNoise(vGroundMetres * 1.2) + 0.19 * groundFilteredNoise(vGroundMetres * 13.0);
      if (vGroundStyle==2.0) diffuseColor.rgb=trackBallast(vGroundMetres);
      else if (vGroundStyle==${WORN_PATH}.0) {
        float edge = abs(vGroundData.y) / max(vGroundData.w, 0.1);
        float breakup = groundFilteredNoise(vGroundMetres * 1.65);
        float fringe = smoothstep(0.58, 1.0, edge + (breakup - 0.45) * 0.28);
        vec3 shortGrass = mix(vec3(0.071, 0.113, 0.033), vec3(0.136, 0.179, 0.057), breakup);
        diffuseColor.rgb = mix(diffuseColor.rgb * (0.73 + 0.23 * breakup), shortGrass, fringe * 0.94);
      } else if (vGroundStyle>2.0) {
        bool gravel=vGroundStyle>128.0;
        float offset=abs(vGroundStyle-(gravel ? 192.0 : 64.0))/16.0;
        float px=max(0.01,fwidth(vGroundStyle)/16.0);
        float speckle=groundFilteredNoise(vGroundMetres*1.72);
        float tuft=groundFilteredNoise(vGroundMetres*5.7);
        // Compacted wheel paths, eroded lips and a discontinuous grassy spine.
        float bend=groundFilteredNoise(vGroundMetres*0.29);
        float trackX=offset+0.16*(bend-0.5)+0.05*(tuft-0.5);
        float rut=groundInterval(trackX,0.53,0.98,px+0.08);
        float lip=groundInterval(trackX,0.98,1.10,px+0.08);
        float leaf=groundInterval(offset,-1.0,0.15+0.35*speckle+0.18*(tuft-0.5),px+0.09);
        float margin=smoothstep(1.09,1.52,offset+0.32*(speckle-0.42));
        vec3 dirt=gravel ? vec3(0.435,0.325,0.211) : vec3(0.345,0.173,0.075);
        vec3 track=dirt*(0.43+0.63*speckle+0.55*tuft);
        vec3 cut=gravel ? vec3(0.184,0.123,0.074) : vec3(0.108,0.047,0.018);
        track=mix(track,cut*(0.46+0.68*tuft+0.56*bend),rut)+lip*0.072;
        vec3 grass=mix(vec3(0.046,0.073,0.012),vec3(0.265,0.284,0.054),tuft*speckle*1.65);
        diffuseColor.rgb=mix(track,grass,max(margin,leaf*(0.45+0.55*smoothstep(0.11,0.48,bend))));
      }`,
  },
  kerb: {
    functions: STATION_GLSL,
    color: 0xa09a8e, roughness: 0.94,
    shade: `if(vGroundStyle>6.5) {
        float s=floor(vGroundStyle+0.5);
        float grain=groundFilteredNoise(vGroundMetres*1.6);
        vec3 aggregate=vec3(0.49,0.462,0.409)*(0.81+0.29*grain);
        if(s==7.0) aggregate*=0.32;
        if(s==9.0) aggregate=vec3(0.31,0.36,0.395)*(0.83+0.33*grain);
        if(s==10.0) aggregate=vec3(0.025,0.024,0.022);
        if(s==11.0) aggregate=vec3(0.99,0.56,0.085);
        if(s==12.0 || s==13.0) {
          vec2 uv=vec2(dot(vGroundMetres,vec2(1.0,0.93))*2.28,vGroundData.x*(s==12.0?4.7:8.1));
          uv.x+=0.5*mod(floor(uv.y),2.0);
          float seam=max(groundBand(uv.x,0.052,fwidth(uv.x)),groundBand(uv.y,0.064,fwidth(uv.y)));
          vec3 rock=s==12.0 ? vec3(0.319,0.296,0.254) : vec3(0.166,0.117,0.082);
          aggregate=rock*(0.61+0.78*groundHash(floor(uv)))*(1.0-0.68*seam);
        }
        if(s==14.0) aggregate=vec3(0.91,0.89,0.815);
        if(s==15.0) aggregate=mix(vec3(0.046,0.073,0.012),vec3(0.265,0.284,0.054),grain);
        // Roundabout soil, stop faces, stone edge and worn truck apron.
        if(s==17.0) aggregate=mix(vec3(0.067,0.071,0.028),vec3(0.184,0.172,0.071),grain);
        if(s==18.0) aggregate=vec3(0.128,0.119,0.104)*(0.74+0.45*grain);
        if(s==19.0) aggregate=vec3(0.79,0.755,0.658)*(0.76+0.36*grain);
        if(s==20.0) {
          vec2 uv=vGroundMetres*vec2(3.9,5.6);
          vec2 px=fwidth(uv);
          uv.x+=0.5*mod(floor(uv.y),2.0);
          float seam=max(groundBand(uv.x,0.071,px.x),groundBand(uv.y,0.086,px.y));
          aggregate=vec3(0.265,0.195,0.15)*(0.68+0.46*grain)*(1.0-0.77*seam);
        }
        if(s==21.0 || s==22.0) {
          vec2 p=vGroundMetres/3.2;
          float joint=max(groundBand(p.x,0.007,fwidth(p.x)),groundBand(p.y,0.007,fwidth(p.y)));
          float mottling=groundFilteredNoise(p*1.6);
          aggregate=vec3(0.47,0.443,0.397)*(0.65+0.28*grain+0.36*mottling)*(1.0-0.78*joint);
          if(s==22.0) aggregate*=vec3(0.37,0.39,0.43);
        }
        if(s==23.0) aggregate=vec3(0.43,0.445,0.454);
        if(s==${APRON_STYLE.slab}.0 || s==${APRON_STYLE.worn}.0 || s==${APRON_STYLE.face}.0) {
          vec2 bays=vGroundMetres/2.5;
          float seam=max(groundBand(bays.x,0.011,fwidth(bays.x)),groundBand(bays.y,0.011,fwidth(bays.y)));
          float chips=groundFilteredNoise(vGroundMetres*21.0);
          aggregate=vec3(0.65,0.61,0.53)*(0.82+0.27*grain+0.12*chips)*(1.0-0.18*seam);
          if(s==${APRON_STYLE.worn}.0) aggregate*=0.86;
          if(s==${APRON_STYLE.face}.0) aggregate*=0.67;
        } else if(s>=24.0) aggregate=stationSurface(vGroundMetres,s,grain);
        if(s==16.0) aggregate=vec3(0.268,0.203,0.142)*(0.76+0.38*grain);
        diffuseColor.rgb=aggregate;
      } else if (vGroundStyle>5.5) {
        float grain=groundFilteredNoise(vGroundMetres*vec2(2.4,6.1));
        diffuseColor.rgb=mix(vec3(0.13,0.060,0.024),vec3(0.47,0.262,0.121),grain);
      } else if (vGroundStyle>4.5) {
        float leaf=groundFilteredNoise(vGroundMetres*2.7);
        float crown=groundFilteredNoise(vGroundMetres*0.73);
        diffuseColor.rgb=mix(vec3(0.037,0.058,0.013),vec3(0.23,0.34,0.041),leaf*crown*1.5);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.55,0.22,0.048),smoothstep(0.74,0.93,leaf)*crown);
      } else {
        if (vGroundStyle > ${KERB.BASALT - 0.5}) diffuseColor.rgb = vec3(0.16, 0.145, 0.131);
        else if (vGroundStyle > ${KERB.GRANITE - 0.5}) diffuseColor.rgb = vec3(0.36, 0.34, 0.31);
        else if (vGroundStyle > ${KERB.LIMESTONE - 0.5}) diffuseColor.rgb = vec3(0.58, 0.52, 0.41);
        vec2 block = vGroundMetres * vec2(0.81, 0.93);
        vec2 pixel = fwidth(block);
        float joint = max(groundBand(block.x, 0.016, pixel.x) * smoothstep(0.0001, 0.002, pixel.x),
                          groundBand(block.y, 0.016, pixel.y) * smoothstep(0.0001, 0.002, pixel.y));
        diffuseColor.rgb *= (1.18 + 0.29 * groundFilteredNoise(vGroundMetres * 6.0)) * (1.0 - 0.76 * joint);
      }`,
  },
  rail: {
    color: 0xa5aaa9, roughness: 0.4, metalness: 0.58,
    shade: `if (vGroundStyle>3.5) {
        diffuseColor.rgb=vec3(0.09,0.05,0.027);
      } else if(vGroundStyle>2.5) {
        diffuseColor.rgb=vec3(0.96,0.983,1.0)*(0.91+0.12*groundFilteredNoise(vGroundMetres*2.7));
      } else if (vGroundStyle>1.5) {
        vec2 q=vGroundMetres/vec2(0.205,0.145);
        vec2 px=fwidth(q);
        q.x+=0.5*mod(floor(q.y),2.0);
        float joint=max(groundBand(q.x,0.085,px.x),groundBand(q.y,0.11,px.y));
        float fleck=mix(groundHash(floor(q)),0.5,smoothstep(0.3,1.0,max(px.x,px.y)));
        diffuseColor.rgb=vec3(0.29,0.27,0.235)*(0.48+0.87*fleck)*(1.0-0.91*joint);
      } else diffuseColor.rgb = mix(vec3(0.93,0.95,0.97),vec3(0.006,0.005,0.004),step(0.5,vGroundStyle));`,
  },
  grass: {
    color: 0x758d4d, roughness: 1, wetDarkening: 0.18,
    functions: `float turfHash(vec2 p) { return groundHash(p); }\n${TURF_GLSL}`,
    shade: `vec2 p = vGroundMetres;
      float footprint = max(length(dFdx(vTurfLocal)), length(dFdy(vTurfLocal)));
      float managed = step(1.5, vGroundStyle);
      diffuseColor.rgb = turfColour(diffuseColor.rgb, vTurfOrigin, vTurfLocal, footprint, 0.0, 0.60, 0.11, managed);
      if (abs(vGroundStyle - 2.0) < 0.25) {
        float station = dot(p, vec2(0.237, 0.086));
        float mow = groundBand(station, 0.5, fwidth(station));
        diffuseColor.rgb *= 1.0 + 0.14 * (2.0 * mow - 1.0) * (1.0 - smoothstep(0.31, 1.4, footprint));
      }`,
  },
  sand: {
    color: 0xddc391, roughness: 1, wetDarkening: 0.32,
    loose: true,
    shade: `diffuseColor.rgb *= 0.91 + 0.13 * groundFilteredNoise(vGroundMetres * 8.0);`,
  },
  platform: {
    color: 0xffffff, roughness: 0.72, functions: PLATFORM_GLSL,
    shade: `vec3 platformPigment;
      float platformRoughness;
      groundPlatform(vGroundMetres, vPlatformHeight, vGroundStyle, uGroundPlatformTime, platformPigment, platformRoughness);
      diffuseColor.rgb = platformPigment;`,
    roughnessShade: `roughnessFactor = platformRoughness;`,
  },
  bank: {
    color: 0x947255, roughness: 0.96,
    shade: `vec2 bankMix = abs(vGroundBank.yz);
      float u = mix(vGroundMetres.x, vGroundMetres.y, step(bankMix.y, bankMix.x));
      vec2 bank = vec2(u, vGroundBank.x);
      float stone = groundFilteredNoise(bank * 5.0);
      vec3 earth = diffuseColor.rgb * (0.70 + 0.30 * groundFilteredNoise(bank * vec2(0.65, 2.4)) + 0.13 * stone);
      vec2 course = bank / vec2(0.75, 0.33);
      vec2 pixel = fwidth(course);
      float stagger = 0.5 * mod(floor(course.y), 2.0);
      vec2 block = vec2(course.x + stagger, course.y);
      float mortar = max(groundBand(course.y + 0.025, 0.05, pixel.y),
        groundBand(block.x + 0.014, 0.028, pixel.x));
      float tone = mix(0.5, groundHash(floor(block)), 1.0 - smoothstep(0.25, 0.75, max(pixel.x, pixel.y)));
      vec3 granite = vec3(0.27, 0.255, 0.232) * (0.72 + 0.45 * tone + 0.11 * stone);
      granite = mix(granite, vec3(0.105, 0.097, 0.084), mortar * 0.75);
      // Dressed quay granite and darker tide-stained lower courses.
      float style=floor(vGroundStyle+0.5);
      float stain=(1.0-smoothstep(0.18,1.12,vGroundBank.x+0.19*(stone-0.5)));
      vec3 face=mix(granite*vec3(1.25,1.30,1.38),vec3(0.042,0.058,0.033)*(0.55+stone),stain);
      if(style<1.5) {
        diffuseColor.rgb=mix(earth,face,style);
      } else {
        vec2 pitch=style==4.0?vec2(0.29,0.175):vec2(1.06,0.54);
        vec2 p=vGroundMetres/pitch;
        vec2 footprint=fwidth(p);
        p.x+=0.5*mod(floor(p.y),2.0);
        float joint=max(groundBand(p.x,0.015/pitch.x,footprint.x),groundBand(p.y,0.013/pitch.y,footprint.y));
        float grit=groundFilteredNoise(vGroundMetres*6.1);
        float speck=mix(groundHash(floor(p)),0.5,smoothstep(0.25,0.8,max(footprint.x,footprint.y)));
        vec3 slab=vec3(0.56,0.532,0.472);
        if(style==4.0) slab=vec3(0.261,0.252,0.236);
        if(style==5.0) slab=vec3(0.48,0.445,0.393);
        if(style==8.0) slab=vec3(0.315,0.292,0.234);
        slab*= (0.67+0.37*speck+0.26*grit)*(1.0-0.79*joint);
        if(style==3.0) slab=face*1.72;
        if(style==6.0) slab=face*0.49;
        if(style==7.0) slab*=vec3(0.18,0.23,0.16);
        if(style==9.0) slab=vec3(0.045,0.043,0.038);
        diffuseColor.rgb=slab;
      }`,
  },
};

function surfaceMaterial(ctx, key, surface) {
  const { THREE, uniforms } = ctx;
  const { color, roughness, metalness = 0, functions = '', shade } = surface;
  const material = new THREE.MeshStandardMaterial({
    color, roughness, metalness, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  material.name = `gnd.${key}`;
  if (key === 'grass') (material.userData ??= {}).lookGloss = false; // turf opts out of the render look gloss/specular override
  material.customProgramCacheKey = () => material.name;
  material.defaultAttributeValues = {
    uv: [0, 0], aGroundOrigin: [-32768, 0], aGroundPacked: [0, 0, 0, -1],
    aGroundStyle: [-1], aGround: [0, 0, 0, 0],
  };
  const legacyStyleChannel = key === 'grass' || key === 'rail' || key === 'bank' ? 'aGround.w' :
    key === 'sett' ? 'vGroundData.z' : 'aGround.z';
  const bankVarying = key === 'bank' ? 'varying vec3 vGroundBank;' : '';
  const platformVarying = key === 'platform' ? 'varying float vPlatformHeight;' : '';
  const looseVarying = surface.loose ? 'varying vec3 vLooseGround;' : '';
  const turfVarying = key === 'grass' ? 'varying vec2 vTurfLocal; flat varying vec2 vTurfOrigin;' : '';
  if (key === 'platform' || key === 'sand') material.coastalEffects = coastalEffects();
  material.onBeforeCompile = function (shader) {
    if (key === 'asphalt') {
      shader.uniforms.uGroundMarkingZone = { get value() { return ctx.player?.zone ?? ZONE.MAINLAND; } };
    } else if (key === 'grass') {
      shader.uniforms.uTurfTone = grassDetailUniform(ctx);
    } else if (key === 'calcada') {
      shader.uniforms.uPavingLaidDetail = { get value() {
        return Number(ctx.settings?.quality === 'high' || ctx.settings?.quality === 'ultra');
      } };
    }
    shader.vertexShader = `attribute vec2 aGroundOrigin;
      attribute vec4 aGround, aGroundPacked;
      attribute float aGroundStyle;
      varying vec2 vGroundMetres; varying vec4 vGroundData; varying float vGroundStyle;
      ${bankVarying}${platformVarying}${looseVarying}${turfVarying}
      ${shader.vertexShader}`
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize(objectNormal);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vGroundMetres = aGroundOrigin.x < -32767.5 ? uv : aGroundOrigin * 512.0 + vec2(position.x, -position.z);
        vGroundData = aGroundPacked.w < 0.0 ? aGround : aGroundPacked / vec4(${ROAD_DATA_SCALE.map(value => value.toFixed(1)).join(', ')});
        ${key === 'kerb' ? 'vGroundData.x = position.y;' : ''}
        vGroundStyle = aGroundStyle < 0.0 ? ${legacyStyleChannel} : aGroundStyle;
        ${key === 'bank' ? 'vGroundBank = vec3(position.y, normal.xz);' : ''}
        ${platformVarying ? 'vPlatformHeight = position.y;' : ''}
        ${turfVarying ? `vTurfLocal = aGroundOrigin.x < -32767.5 ? uv : vec2(position.x, -position.z);
          vTurfOrigin = aGroundOrigin.x < -32767.5 ? vec2(0.0) : aGroundOrigin * 512.0;` : ''}
        ${looseVarying ? `vLooseGround = vec3(aGroundOrigin.x < -32767.5 ? uv :
          mod(aGroundOrigin, 16.0) * 512.0 + vec2(position.x, -position.z), position.y);` : ''}`);
    // MeshStandardMaterial starts with #define STANDARD. Keep it on its own
    // line even when a surface helper ends immediately after its closing brace.
    shader.fragmentShader = `varying vec2 vGroundMetres; varying vec4 vGroundData; varying float vGroundStyle;
      ${bankVarying}${platformVarying}${looseVarying}${turfVarying}
      ${NOISE}${FILTER_GLSL}${functions}${looseVarying ? looseGroundGLSL(key === 'sand') : ''}
${shader.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>\n${shade}
        ${looseVarying ? `vec3 looseDx = dFdx(vLooseGround), looseDy = dFdy(vLooseGround);
        float loose = ${LOOSE_GROUND_FADE}${key === 'sand' ? ' * step(0.5, vGroundStyle)' : ''};
        if (loose > 0.0) diffuseColor.rgb *= 1.0 + loose * groundLooseGrain(vLooseGround.xy, looseDx, looseDy
          ${key === 'sand' ? '' : ', (vGroundStyle > 128.0 || abs(vGroundStyle-1.0)<0.5 ? 1.0 : 0.0)'});` : ''}`);
    if (platformVarying) {
      shader.uniforms.uGroundPlatformTime = uniforms?.uTime ?? { value: 0 };
      shader.fragmentShader = 'uniform float uGroundPlatformTime;\n' + shader.fragmentShader;
    }
    if (surface.roughnessShade) shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>\n${surface.roughnessShade}`);
    if (key === 'calcada') {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = max(0.39, roughnessFactor - groundStoneSurface.y);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          if (uPavingLaidDetail > 0.5) {
            vec3 stoneDx = dFdx(-vViewPosition), stoneDy = dFdy(-vViewPosition);
            vec3 stoneA = cross(stoneDy, normal), stoneB = cross(normal, stoneDx);
            float stoneDet = dot(stoneDx, stoneA) * faceDirection;
            vec3 stoneSlope = sign(stoneDet) * (dFdx(groundStoneSurface.x) * stoneA + dFdy(groundStoneSurface.x) * stoneB);
            if (abs(stoneDet) > 1e-10 && dot(stoneSlope, stoneSlope) > 0.0)
              normal = normalize(abs(stoneDet) * normal - stoneSlope *
                min(1.0, abs(stoneDet) * 0.48 / max(length(stoneSlope), 1e-9)));
          }`);
    }
    if (key === 'bank') {
      // Vertical earth faces can receive no direct sun. A small daylight sky
      // bounce keeps their albedo visible on the shaded side of the water.
      shader.uniforms.uGroundBankNight = uniforms?.uNight ?? { value: 0 };
      shader.fragmentShader = `uniform float uGroundBankNight;\n${shader.fragmentShader}`.replace(
        '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * (0.18 * (1.0 - clamp(uGroundBankNight, 0.0, 1.0)));`);
    }
    if (material.coastalEffects) patchCoastalShader(shader, this.coastalEffects ?? material.coastalEffects,
      ctx.services?.ocean?.coastalUniforms);
    if (surface.wetDarkening) {
      // Render installs the pool attributes before invoking this hook, once the
      // material's streetSurface flag and other compile hooks are in place.
      patchWetSurface(shader, uniforms, surface.wetDarkening, {
        paving: surface.wetPaving, stone: key === 'calcada' || key === 'sett',
        streetPools: this.defaultAttributeValues?.aPavingPool !== undefined,
      });
    }
  };
  return material;
}

export function createCoastalPlatformMaterial(ctx) {
  return surfaceMaterial(ctx, 'platform', SURFACES.platform);
}

// Drop indentation once, keeping the settled program's line numbers for diagnostics.
const settledDetail = (SETTLED_DETAIL_GLSL + 'uniform float uGroundCourtSide, uGroundCourtDetail;\n' +
  URBAN_OPEN_GLSL).replace(/^[ \t]+/gm, '');

function terrainMaterial(ctx) {
  const { THREE } = ctx;
  const lawnDetail = grassDetailUniform(ctx);
  const groundFrame = new Float32Array(3);
  const groundZoneFrame = { get value() {
    groundFrame[0] = ctx.origin?.e ?? 0;
    groundFrame[1] = ctx.origin?.n ?? 0;
    groundFrame[2] = ctx.player?.zone ?? 0;
    return groundFrame;
  } };
  // The subclass constructor preserves the shader when the prototype is cloned per tile.
  class TerrainMaterial extends THREE.MeshStandardMaterial {
    constructor() {
      super({ color: 0xffffff, roughness: 0.98 });
      this.name = 'gnd.terrain';
      (this.userData ??= {}).lookGloss = false; // turf-covered terrain opts out of the render look gloss/specular override
      this.settledAtlas = { value: [1, 0] };
      this.settledFrontageSide = { value: 0 };
      this.courtSide = { value: 0 };
      this.defaultAttributeValues = { uv: [0, 0], aGroundUv: [0, 0], aGroundShore: [0, 0, 0],
        aGroundAlpine: [0, 0, 0, 0], aGroundManagedTurf: [0] };
      // Keep Landscape's normal modification ahead of Sky's wetness calculation.
      ctx.services?.sky?.patchMaterial?.(this);
      const previous = this.onBeforeCompile;
      this.coastalEffects = coastalEffects();
      this.terrainEffects = {
        landscape: landscapeTerrainUniforms(ctx.uniforms),
        volcanic: volcanicTerrainUniforms(),
      };
      this.onBeforeCompile = function (shader, renderer) {
        shader.uniforms ??= {};
        previous.call(this, shader, renderer);
        patchCoastalShader(shader, this.coastalEffects, ctx.services?.ocean?.coastalUniforms);
        patchLandscapeTerrain(shader, this.terrainEffects.landscape, this.settledAtlas.value[1] > 0);
        patchTerrainTurf(shader, this.settledAtlas.value[1] > 0);
        patchOutcropTerrain(shader);
        patchVolcanicTerrain(shader, this.terrainEffects.volcanic);
        patchWetSurface(shader, ctx.uniforms, 0.17);
        compactTerrainShader(shader);
      };
    }

    customProgramCacheKey() {
      return this.settledAtlas.value[1] > 0 ? 'gnd.terrain:settled' : 'gnd.terrain';
    }

    copy(source) {
      const uniform = this.settledAtlas;
      super.copy(source);
      this.settledAtlas = uniform;
      uniform.value = source.settledAtlas.value.slice();
      this.settledFrontageSide.value = source.settledFrontageSide.value;
      this.courtSide.value = source.courtSide.value;
      return this;
    }

    onBeforeCompile(shader) {
      const hasSettledAtlas = this.settledAtlas.value[1] > 0;
      shader.uniforms.uSettledAtlas = this.settledAtlas;
      shader.uniforms.uTurfTone = lawnDetail;
      if (hasSettledAtlas) {
        shader.uniforms.uSettledFrontageSide = this.settledFrontageSide;
        shader.uniforms.uGroundCourtSide = this.courtSide;
        shader.uniforms.uGroundCourtDetail = { get value() {
          return Number(ctx.settings?.quality === 'high' || ctx.settings?.quality === 'ultra');
        } };
        shader.uniforms.uSettledSeason = ctx.uniforms?.uSeason ?? { value: .47 };
        shader.uniforms.uGroundZoneFrame = groundZoneFrame;
      }
      // Keep the plain terrain program on its original colour path. Even an
      // inactive frontage blend can change the driver's floating-point codegen.
      const grain = `float grain = groundFilteredNoise(vGroundTile * 2.0, 1024.0);
          float detail = groundFilteredNoise(vGroundTile * 8.0 + 13.0, 4096.0);`;
      shader.vertexShader = `${hasSettledAtlas ? `uniform vec3 uGroundZoneFrame;
        flat varying vec3 vGroundPavingFrame;
        ` : ''}attribute vec2 aGroundUv;
        attribute vec3 aGroundShore; attribute vec4 aGroundAlpine;
        varying vec2 vGroundTile; varying float vGroundSlope;
        varying vec3 vGroundShore; varying float vGroundElevation; varying vec4 vGroundAlpine;
        ${shader.vertexShader}`
        .replace('#include <uv_vertex>', `#include <uv_vertex>
          #ifdef USE_MAP
            if (aGroundUv.x > 0.0) vMapUv = (mapTransform * vec3((aGroundUv - 1.0) / 65534.0, 1.0)).xy;
          #endif`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vGroundTile = position.xz;
          vGroundSlope = 1.0 - normal.y;
          vGroundShore = aGroundShore;
          vGroundElevation = position.y;
          ${hasSettledAtlas ? `vGroundPavingFrame = uGroundZoneFrame + vec3(modelMatrix[3].x, -modelMatrix[3].z, 0.0);
          ` : ''}vGroundAlpine = vec4(aGroundAlpine.xy + position.xz * vec2(1.0, -1.0), aGroundAlpine.zw);
        `);
      shader.fragmentShader = `varying vec2 vGroundTile; varying float vGroundSlope;
        ${NOISE}${hasSettledAtlas ? `${FILTER_GLSL}${STONE_GLSL}${TERRAIN_PAVING_GLSL}${looseGroundGLSL()}
        flat varying vec3 vGroundPavingFrame;
        ` : ''}${DRAWDOWN_GLSL}${ALPINE_GLSL}${hasSettledAtlas ? settledDetail : 'uniform vec2 uSettledAtlas;\n'}${shader.fragmentShader}`
        .replace('#include <map_fragment>', `
          ${hasSettledAtlas ? `float groundFrontage = 0.0;
          vec3 groundFrontagePigment = vec3(0.0);
          float groundCourt = 0.0;
          vec3 groundCourtPigment;
          ${grain}
          ` : ''}#ifdef USE_MAP
            // ImageBitmap keeps the canvas's north-first row order on upload.
            vec2 groundUV = clamp(vec2(vMapUv.x, 1.0 - vMapUv.y), 0.0, 1.0);
            diffuseColor *= texture2D(map, vec2(groundUV.x, groundUV.y * uSettledAtlas.x));
            ${hasSettledAtlas ? `vec2 groundMetres = vec2(vGroundTile.x, -vGroundTile.y);
            vec2 groundDx = dFdx(groundMetres), groundDy = dFdy(groundMetres);
            float groundAtlasRow = uSettledAtlas.x * uSettledAtlas.y;
            if (uSettledFrontageSide > 0.0) {
              vec2 pixel = clamp(groundUV * uSettledFrontageSide, 0.5, uSettledFrontageSide - 0.5);
              vec2 frontageUv = vec2(pixel.x * uSettledAtlas.y,
                1.0 - (uSettledFrontageSide - pixel.y) * groundAtlasRow);
              vec3 field = textureLod(map, frontageUv, 0.0).rgb;
              groundFrontage = smoothstep(0.12, 0.59, field.r);
              if (groundFrontage > 0.0) {
                groundFrontagePigment = groundFrontagePaving(field, groundMetres, groundDx, groundDy,
                  vGroundPavingFrame.xy, vGroundPavingFrame.z, dot(vViewPosition, vViewPosition), uGroundCourtDetail);
              }
            }
            if (uGroundCourtSide != 0.0) {
              float side = abs(uGroundCourtSide);
              vec2 pixel = clamp(groundUV * side, 0.5, side - 0.5);
              bool compact = uGroundCourtSide < 0.0;
              vec2 courtUv = vec2((pixel.x + (compact ? side : 0.0)) * uSettledAtlas.y,
                uSettledAtlas.x + (${SETTLED_GUTTER + SETTLED_MASK_SIDE}.0 + (compact ? 0.0 : 1.0) + pixel.y) * groundAtlasRow);
              vec3 court = textureLod(map, courtUv, 0.0).rgb;
              groundCourt = smoothstep(0.13, 0.31, court.r);
              if (groundCourt > 0.0) {
                vec3 path = mix(vec3(0.39), groundFrontagePigment, groundFrontage);
                vec2 courtMetres = vGroundPavingFrame.xy + groundMetres;
                vec2 inset = min(groundMetres, ${TILE_SIZE[0]}.0 - groundMetres);
                vec2 pixelWidth = abs(groundDx) + abs(groundDy);
                vec3 tone = vec3(0.0);
                if (!compact && uGroundCourtDetail > 0.5)
                  tone = texelFetch(map, ivec2(pixel.x + side, courtUv.y / groundAtlasRow), 0).rgb;
                groundCourtPigment = groundUrbanCourt(court, path, courtMetres, grain, detail, uSettledSeason,
                  min(inset.x, inset.y), max(pixelWidth.x, pixelWidth.y), groundMetres, groundDx, groundDy,
                  dot(vViewPosition, vViewPosition), tone);
              }
            }
            ${SETTLED_MASK_GLSL}
          ` : ''}#else
            diffuseColor.rgb *= vec3(0.28, 0.34, 0.18);
          #endif
          ${hasSettledAtlas ? '' : `${grain}
          `}float rock = smoothstep(0.19, 0.60, vGroundSlope + 0.06 * (grain - 0.5));
          diffuseColor.rgb *= 0.85 + 0.24 * grain + 0.07 * (detail - 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.31, 0.28, 0.24) * (0.85 + 0.23 * grain), rock);
        `)
        // Landscape's categorical albedo is applied in color_fragment. The
        // continuous shore tint must compose after it on the live geometry.
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          vec3 terrainAlbedo = diffuseColor.rgb;
          groundAlpine(diffuseColor.rgb);
          diffuseColor.rgb = mix(diffuseColor.rgb, terrainAlbedo, lsGraniteWeight);
          groundDrawdown(diffuseColor.rgb);${hasSettledAtlas ? `
          diffuseColor.rgb = mix(diffuseColor.rgb, groundFrontagePigment, groundFrontage);
          roughnessFactor = mix(roughnessFactor, 0.87, groundFrontage);
          if (groundCourt > 0.0) {
            diffuseColor.rgb = mix(diffuseColor.rgb, groundCourtPigment, groundCourt);
            roughnessFactor = mix(roughnessFactor, 0.91, groundCourt);
            // The urban field already owns the near detail. Keep the legacy
            // Landscape grain from imprinting either tile's old base on it.
            groundFrontage = max(groundFrontage, groundCourt);
          }` : ''}`);
    }
  }
  return new TerrainMaterial();
}

export function createGroundMaterials(ctx) {
  const materials = {
    'gnd.terrain': terrainMaterial(ctx),
    ...Object.fromEntries(Object.entries(SURFACES).map(([key, surface]) => [`gnd.${key}`, surfaceMaterial(ctx, key, surface)])),
    'gnd.water': createWaterMaterial(ctx),
    [SOLAR_KEY]: createSolarMaterial(ctx),
  };
  // Blades over mapped lawns near the eye (High and Ultra only).
  installGrassBlades(ctx);
  // Concrete is a pavement style in the asphalt program. Keep the mesh key
  // available for pavement queries and register its alias in the tile adapter.
  const registry = ctx.services?.materials;
  if (!registry?.get?.('gnd.concrete')) registry?.register?.('gnd.concrete', materials['gnd.asphalt']);
  Object.defineProperty(materials, 'gnd.concrete', { value: materials['gnd.asphalt'] });
  return materials;
}

/** An independent terrain material for a worker's north-first ImageBitmap. */
export function createTerrainMaterial(ctx, bitmap) {
  const { THREE } = ctx;
  const material = terrainMaterial(ctx);
  if (bitmap) {
    const texture = new THREE.Texture(bitmap);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false;
    texture.anisotropy = Math.min(8, ctx.renderer?.capabilities.getMaxAnisotropy() || 1);
    texture.needsUpdate = true;
    material.map = texture;
    const extraRows = bitmap.height - bitmap.width - SETTLED_GUTTER - SETTLED_MASK_SIDE;
    const hasCourt = bitmap.width >= 256 && bitmap.width % 2 === 0 &&
      extraRows >= bitmap.width / 2 + 1 && extraRows % 2 === 1;
    const courtSide = hasCourt ? bitmap.width / 2 : 0;
    const frontageSide = extraRows - (hasCourt ? courtSide + 1 : 0);
    if (bitmap.width >= SETTLED_MASK_SIDE && frontageSide >= 0 && frontageSide <= bitmap.width) {
      material.settledAtlas.value = [bitmap.width / bitmap.height, 1 / bitmap.width];
      material.settledFrontageSide.value = frontageSide;
      material.courtSide.value = bitmap.width === 256 && frontageSide === 128 ? -128 : courtSide;
    }
  }
  return material;
}
