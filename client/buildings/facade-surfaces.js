import { ARCH, BF, MAT, STYLE } from '../../shared/enums.js';

// Field mottling, damp, runoff and deposits. Fresh limewash puts most of
// its variation near the ground, while humid stone and lime age higher up.
export const facadeWeatherProfiles = Object.freeze({
  [STYLE.LISBOA_ALFAMA_MOURARIA]: [.31,.29,.34,.15],
  [STYLE.PORTO_HISTORIC]: [.29,.31,.35,.17],
  [STYLE.LISBOA_BAIXA_CHIADO]: [.018,.055,.048,.022],
  [STYLE.LISBOA_AVENIDAS]: [.075,.09,.11,.08],
  [STYLE.LISBOA_MODERN]: [.10,.10,.10,.08],
  [STYLE.PORTO_MODERN]: [.092,.12,.15,.10],
  [STYLE.ALENTEJO_WHITE]: [.059,.20,.10,.13],
  [STYLE.EVORA_HISTORIC]: [.078,.19,.12,.13],
  [STYLE.ALGARVE]: [.082,.16,.14,.12],
  [STYLE.MADEIRA]: [.17,.23,.24,.15],
  [STYLE.AZORES]: [.18,.27,.25,.16],
});
const fallback = [.18,.18,.20,.105];
const glslVector = values => `vec4(${values.map(v => v.toFixed(3)).join(',')})`;
const columnSalt = 0x9e3779b1, floorSalt = 0x85ebca77, widthSalt = 0xc2b2ae3d;

export const facadeClimateGLSL = `
vec4 bldWeatherProfile(int style) {
  ${Object.entries(facadeWeatherProfiles).map(([style, values]) =>
    `if (style == ${style}) return ${glslVector(values)};`).join('\n  ')}
  return ${glslVector(fallback)};
}`;

export function facadeBayState(seed, column, floor, width) {
  let state = seed ^ Math.imul(column+1,columnSalt) ^ Math.imul(floor+1,floorSalt) ^
    Math.imul(Math.round(width*10),widthSalt);
  state = Math.imul(state ^ state >>> 16,0x85ebca6b);
  state = Math.imul(state ^ state >>> 13,0xc2b2ae35);
  state ^= state >>> 16;
  return { kind:(state & 65535)/65536, variation:(state >>> 16)/65536 };
}

export const facadeSurfacesGLSL = {
  functions: `
#ifdef BLD_STREET_SURFACE
float bldSurfaceNoise(vec2 p);

// The facade's metre coordinates are independent of texture density and
// of the render origin. Fade detail before its physical scale aliases.
float bldStreetRain(float down,float length) {
  return smoothstep(.015,.095,down)*(1.0-smoothstep(.22,length,down));
}

float bldStreetWall(vec2 p,vec2 px,float grade,float roofline,float seed,float weather,float grain) {
  float footprint=max(px.x,px.y);
  float plaster=0.0;
  if (grain>.0 && footprint<.46) {
    mat2 plane=mat2(.89,.43,-.43,.89);
    float variation=bldSurfaceNoise(plane*p*vec2(.93,1.22)+seed*31.0)-.5;
    plaster=variation*.077*(1.0-smoothstep(.13,.46,footprint))*grain;
    if (footprint<.033) {
      float fine=bldHash(floor(p*32.0)+vec2(23.0,41.0)*seed)-.5;
      plaster+=fine*.088*(1.0-smoothstep(.014,.033,footprint));
    }
  }
  float damp=0.0;
  if (weather>.008 && grade<.76) {
    float plinth=.36+.39*bldSurfaceNoise(vec2(p.x*1.12,seed*29.0));
    damp=1.0-smoothstep(.12,plinth,grade);
  }
  float crest=roofline-p.y;
  float drip=0.0;
  if (weather>.008 && crest>.0 && crest<1.38) {
    float channel=bldSurfaceNoise(vec2(p.x*5.7,seed*37.0));
    drip=bldStreetRain(crest,.54+.84*channel)*(.22+.78*channel);
  }
  return 1.0+plaster-weather*(.15*damp+.105*drip);
}

float bldStreetSill(vec2 pane,vec2 halfSize,vec2 px,float seed) {
  float down=-pane.y-halfSize.y;
  float flow=fract(seed*7.31+.47);
  float length=.59+.84*flow;
  if (down<=0.0 || down>=length) return 0.0;
  float source=halfSize.x*(.72+.12*flow);
  float splits=bldLine(abs(pane.x)-source,.045+.042*flow,px.x+.021);
  float width=bldLine(pane.x,halfSize.x*.83,px.x);
  float trailing=.65+.35*flow;
  return bldStreetRain(down,length)*(.72*splits+.24*width)*trailing;
}
#endif
uniform float uBldWeather;
uniform float uBldFacadeFx;
uniform float uBldOccupants;

vec2 bldFacadeBayState(float seed, float column, float storey, float width) {
  uint state = uint(seed * 65536.0) ^ (uint(column+1.0)*${columnSalt}u) ^
    (uint(storey+1.0)*${floorSalt}u) ^ (uint(floor(width*10.0+.5))*${widthSalt}u);
  state = (state ^ (state >> 16u)) * 0x85ebca6bu;
  state = (state ^ (state >> 13u)) * 0xc2b2ae35u;
  state ^= state >> 16u;
  return vec2(float(state & 65535u),float(state >> 16u)) / 65536.0;
}

float bldSurfaceNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(bldHash(cell), bldHash(cell + vec2(1.,0.)), f.x),
    mix(bldHash(cell + vec2(0.,1.)), bldHash(cell + vec2(1.,1.)), f.x), f.y);
}

#ifdef BLD_STREET_SURFACE
// Facade render and weathering (uBldFacadeFx: 0 legacy, 1 plaster, 2 plaster
// and weathering). Everything is in wall metres, so nothing depends on texture
// density, and every octave leaves before its wavelength reaches the pixel.
vec3 bldFxNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 w = f*f*f*(f*(f*6.0-15.0)+10.0);
  vec2 dw = 30.0*f*f*(f*(f-2.0)+1.0);
  float a = bldHash(i), b = bldHash(i+vec2(1.,0.)), c = bldHash(i+vec2(0.,1.)), d = bldHash(i+vec2(1.,1.));
  float k = a-b-c+d;
  return vec3(a+(b-a)*w.x+(c-a)*w.y+k*w.x*w.y, dw*vec2((b-a)+k*w.y,(c-a)+k*w.x));
}

// 1 for pure limewash, which must stay clean and bright, 0 for ordinary paint.
float bldFxLime(int style) {
  if (style == ${STYLE.ALENTEJO_WHITE} || style == ${STYLE.EVORA_HISTORIC} || style == ${STYLE.ALGARVE}) return 1.0;
  if (style == ${STYLE.COIMBRA} || style == ${STYLE.MADEIRA} || style == ${STYLE.AZORES}) return .5;
  return 0.0;
}

// Hand-floated render: slow undulation, patchy half-metre floats and fine
// grain. Returns a zero-mean tone; relief holds the normal tilt and roughness.
float bldFxPlaster(vec2 p, vec2 footprint, float dist, float seed, float amount, out vec3 relief) {
  relief = vec3(0.0);
  float fp = max(footprint.x, footprint.y);
  float reach = (1.0-smoothstep(30.0,62.0,dist))*amount;
  if (reach < .002) return 0.0;
  vec2 s = vec2(seed*57.3+3.1, seed*23.9+7.7);
  vec3 a = bldFxNoise(p*vec2(.55,.43)+s);
  vec3 b = bldFxNoise(p*vec2(1.9,1.55)+s.yx*1.7+vec2(11.3,4.1));
  float fb = 1.0-smoothstep(.10,.30,fp);
  float fc = 1.0-smoothstep(.014,.045,fp);
  vec3 c = fc > .002 ? bldFxNoise(p*vec2(8.1,7.3)+s*2.3+vec2(3.7,19.1)) : vec3(.5,0.,0.);
  float tone = .15*(a.x-.5)+.12*fb*(b.x-.5)+.12*fc*(c.x-.5);
  vec2 tilt = .115*a.yz*vec2(.55,.43)+.07*fb*b.yz*vec2(1.9,1.55)+.011*fc*c.yz*vec2(8.1,7.3);
  // Sand finish: three smooth octaves (33, 10 and 3.4 mm). Each one joins only once the pixel resolves
  // it, so the wall keeps gaining grain down to arm's length and never shows a cell grid.
  float fg = 1.0-smoothstep(.004,.012,fp);
  if (fg > .002) {
    vec3 d = bldFxNoise(p*vec2(31.0,29.0)+s*3.1+vec2(7.9,1.3));
    tone += .075*fg*(d.x-.5);
    tilt += .0030*fg*d.yz*vec2(31.0,29.0);
    float fh = 1.0-smoothstep(.0013,.0040,fp);
    if (fh > .002) {
      vec3 e = bldFxNoise(p*vec2(97.0,89.0)+s*5.3+vec2(2.3,31.7));
      tone += .055*fh*(e.x-.5);
      tilt += .0010*fh*e.yz*vec2(97.0,89.0);
      float fi = 1.0-smoothstep(.00045,.0013,fp);
      if (fi > .002) {
        vec3 f = bldFxNoise(p*vec2(291.0,307.0)+s*7.7+vec2(13.1,5.9));
        tone += .040*fi*(f.x-.5);
        tilt += .00032*fi*f.yz*vec2(291.0,307.0);
      }
    }
  }
  relief = reach*vec3(-tilt, .17*(b.x-.5)*fb);
  return tone*reach;
}

// Per-owner repaint strips, per-bay variation and the odd patch of repair.
vec3 bldFxRepaint(vec2 p, vec2 footprint, float dist, float seed, float bayW, float wallW,
    float storeyH, float groundH, float amount, out float repair) {
  repair = 0.0;
  float reach = (1.0-smoothstep(45.0,95.0,dist))*amount;
  if (reach < .002) return vec3(1.0);
  float stripW = max(bayW*(1.0+floor(fract(seed*7.31)*3.0)),2.0);
  float x = p.x/stripW, c = floor(x);
  vec2 s0 = bldFacadeBayState(seed,c,-1.0,wallW), s1 = bldFacadeBayState(seed,c+1.0,-1.0,wallW);
  vec2 s = mix(s0,s1,smoothstep(1.0-2.0*footprint.x/stripW,1.0,fract(x)));
  vec3 tint = 1.0+reach*((s.y-.5)*vec3(.050,.046,.042)+(s.x-.5)*vec3(.012,.0,-.018));
  tint *= 1.0+bldLess(p.y,groundH,footprint.y)*reach*(s.x-.5)*.06;
  vec2 bay = bldFacadeBayState(seed,floor(p.x/max(bayW,.5)),floor(max(p.y-groundH,0.0)/max(storeyH,.5)),wallW);
  tint *= 1.0+reach*(bay.y-.5)*.024;
  vec2 cell = vec2(2.1,1.7);
  vec2 q = p/cell+vec2(seed*13.7,seed*5.3);
  vec2 ci = floor(q);
  if (bldHash(ci+seed*41.0) > 1.0-.08*amount) {
    vec2 off = (vec2(bldHash(ci+17.3),bldHash(ci+29.9))-.5)*.35;
    vec2 hs = vec2(.15+.30*bldHash(ci+3.7),.18+.32*bldHash(ci+9.1));
    // Trowelled repairs have no ruled edge: a soft, wandering outline.
    vec2 wander = (vec2(bldSurfaceNoise(p*3.1+seed*19.0),bldSurfaceNoise(p*2.7+seed*43.0+11.0))-.5)*.11;
    float m = bldBox((fract(q)-.5-off)*cell+wander,hs,footprint+.045)*reach;
    float t = bldHash(ci+51.0)*2.0-1.0;
    tint *= 1.0+m*(t*.05*vec3(1.0,.98,.93)+vec3(.012,.004,-.012));
    repair = m;
  }
  return tint;
}

// Rising damp, eave grime, corner runoff, rain grain and sun-bleached upper
// storeys. climate is (mottling, damp, runoff, deposits) with a floor applied
// by the caller; lime in 0..1 holds the pure whitewash styles clean.
vec3 bldFxWeather(vec2 p, vec2 footprint, float seed, float g, float roofline, float wallW,
    vec4 climate, float lime, out float bleach) {
  float fp = max(footprint.x, footprint.y);
  vec3 k = clamp(vec3(climate.y*1.6+.16,climate.z*1.5+.14,climate.w*2.5),0.0,.62);
  float wDamp = 1.0-.40*lime, wOther = 1.0-.72*lime;
  float dark = 0.0;
  g = max(g,0.0);
  if (g < 1.7) {
    float n1 = bldSurfaceNoise(vec2(p.x*.80+seed*29.0,seed*7.0));
    float n2 = bldSurfaceNoise(vec2(p.x*3.9+seed*17.0,5.0));
    float n3 = bldSurfaceNoise(vec2(p.x*13.0+seed*3.0,9.0));
    float tide = .30+.70*n1+.22*n2+.05*n3;
    float damp = 1.0-smoothstep(tide*.38,tide,g+.035*(n3-.5));
    float rim = bldLine(g-tide*.93,.03,fp)*(.4+.6*n2);
    float splash = 1.0-smoothstep(.04,.30+.35*n2,g);
    dark += k.x*(.31*damp+.08*rim)*wDamp + k.z*.20*splash*wOther;
  }
  float crest = roofline-p.y;
  if (crest > 0.0 && crest < 4.2) {
    float ch = bldSurfaceNoise(vec2(p.x*4.1+seed*37.0,crest*.35+seed*5.0));
    float eave = (1.0-smoothstep(.05,.30,crest))*.45+(1.0-smoothstep(.0,1.7,crest))*.55;
    dark += k.y*.25*eave*(.30+.70*smoothstep(.2,.8,ch))*wOther;
    float cd = min(p.x,wallW-p.x), h1 = fract(seed*13.7+.31);
    float lane = bldLine(cd-(.16+.14*h1),.075+.05*ch,fp+.02);
    float len = 1.5+2.4*h1;
    dark += k.y*.32*lane*(1.0-smoothstep(len*.35,len,crest))*(.55+.45*ch)*step(2.4,wallW)*wOther;
  }
  float rain = bldSurfaceNoise(vec2(p.x*6.3+seed*61.0,p.y*.085+seed*3.0));
  dark += k.y*.07*(rain-.5)*2.0*smoothstep(.8,2.0,g)*wOther;
  bleach = (1.0-lime)*smoothstep(2.6,8.5,g)*(.45+.55*fract(seed*5.7+.2));
  return 1.0-dark*vec3(.95,1.0,1.06);
}

// Render, repaint and weathering for coated walls. weather already carries the
// distance fade. paint stays inside the albedo ceiling of bright limewash.
vec3 bldFxWall(vec3 paint, vec2 p, vec2 footprint, float seed, float g, float roofline, float groundH,
    float storeyH, float bayW, float wallW, vec4 climate, float weather, float lime, float fx, out vec3 relief) {
  float dist = 1.0/max(gl_FragCoord.w,.00001);
  float amount = mix(1.0,.40,lime);
  float repair;
  float tone = bldFxPlaster(p,footprint,dist,seed,amount,relief);
  vec3 m = (1.0+tone)*bldFxRepaint(p,footprint,dist,seed,bayW,wallW,storeyH,groundH,amount,repair);
  relief *= 1.0-.65*repair;
  if (fx > 1.5 && weather > .001) {
    float bleach;
    m *= mix(vec3(1.0),bldFxWeather(p,footprint,seed,g,roofline,wallW,climate,lime,bleach),weather);
    float luma = dot(paint,vec3(.2126,.7152,.0722));
    float chalk = bleach*weather*.55*(1.0-smoothstep(.72,.90,luma));
    paint = mix(paint,mix(paint,vec3(luma),.10)*1.07+.012,chalk);
  }
  float ceiling = max(1.0,.985/max(max(paint.r,paint.g),max(paint.b,.001)));
  return paint*min(m,vec3(ceiling));
}

// Rain leaves a sill at both ends of the stone and wanders down in narrow
// tracks. down is metres below the sill, x metres from the window centre.
float bldFxStreak(float x, float down, float halfSill, float flow, float seed, vec2 px) {
  if (down <= 0.0 || down > 3.2) return 0.0;
  float len = 1.1+1.9*flow;
  float wobble = (bldSurfaceNoise(vec2(down*1.7+seed*9.0,flow*13.0))-.5)*.10;
  float lane = halfSill*(.78+.14*flow);
  float track = bldLine(abs(x)-lane-wobble,.06+.04*flow+.035*smoothstep(.0,1.4,down),px.x+.02);
  float wash = bldLine(x,halfSill*.9,px.x)*.28*(1.0-smoothstep(.0,.55,down));
  float breakup = .55+.45*bldSurfaceNoise(vec2(abs(x)*9.0+seed*3.0,down*3.1));
  return smoothstep(.0,.05,down)*(1.0-smoothstep(len*.30,len,down))*(track*breakup*(.55+.45*flow)+wash);
}
#endif

float bldSurfaceFade(vec2 footprint, vec2 depthRange) {
  float viewDepth = 1.0 / max(gl_FragCoord.w, 0.00001);
  return (1.0 - smoothstep(depthRange.x, depthRange.y, viewDepth)) *
    (1.0 - smoothstep(.16, .69, max(footprint.x, footprint.y)));
}

float bldDressedStone(vec2 p, vec2 size, vec2 footprint, float seed) {
  float course = p.y / size.y;
  course += .24 * sin(course * 1.77 + seed * 17.0);
  float row = floor(course);
  float courseSeed = bldHash(vec2(row, seed * 31.0));
  float along = p.x / (size.x * mix(.60, 1.43, courseSeed)) + courseSeed;
  float number = floor(along);
  along += .17 * sin(along * 2.35 + courseSeed * 19.0);
  float joint = max(bldFineRepeat(course, .049, footprint.y / size.y, .28),
    bldFineRepeat(along, .043, footprint.x / size.x, .28));
  float slab = mix(.65, 1.14, bldHash(vec2(number, row + seed * 23.0)));
  float face = bldSurfaceNoise(p * vec2(4.0,6.0) + seed * 23.0);
  return mix(slab * mix(.83,1.12,face), .61, joint);
}

vec3 bldWeatherPaint(vec3 paint, vec2 p, float pavement, float roofline,
    float groundH, float seed, vec4 climate) {
  // Close material detail, blotches and wash are already baked. Retain the
  // building tint and align the remaining analytic bands to real heights.
  float phase = p.x*1.72+seed*43.0;
  float deposit = 0.0;
  if (pavement<2.4) {
    float waterline = mix(.30, 1.20, .5+.39*sin(phase));
    float damp = 1.0-smoothstep(waterline*.28,waterline,pavement);
    float dirt = (1.0-smoothstep(.25,min(2.4,groundH),pavement))*(.54+.17*sin(phase*1.74));
    deposit=climate.y*.94*damp+climate.w*dirt;
  }
  float belowEave = roofline - p.y;
  float eaveDrip = 0.0;
  if (belowEave>=0.0 && belowEave<1.48)
    eaveDrip=(1.0-smoothstep(.08,1.48,belowEave))*(.37+.31*sin(phase*2.15+p.y*.37));
  return paint * (1.0 + climate.x * .27*(seed-.5) - climate.z * eaveDrip * .74 -
    deposit * vec3(1.0,.95,.82));
}
`,
  settings: `
  float surfaceWeather = 0.0;
  #ifndef BLD_CURTAIN
    bool weatherable = material == ${MAT.PLASTER} || material == ${MAT.CONCRETE} ||
      material == ${MAT.GRANITE} || material == ${MAT.LIMESTONE} ||
      material == ${MAT.STONE} || material == ${MAT.BASALT} || material == ${MAT.BRICK};
    if (weatherable && (flags & ${BF.LANDMARK}) == 0)
      surfaceWeather = uBldWeather * bldSurfaceFade(footprint, vec2(37.0,128.0));
  #endif
  vec4 climate = vBldClimate;
  climate.w = abs(climate.w);
  vec4 fxClimate = max(climate, vec4(.05,.09,.09,.045));
`,
  wall: `
  if (surfaceWeather > .001 && (abovePavement < 2.4 || roofline-v < 1.48)) {
    vec3 aged = bldWeatherPaint(paint, vBldMetres, abovePavement, roofline, groundH, seed, climate);
    paint = mix(paint, aged, surfaceWeather * (wantsAtlas || rowCeramic ? .25 : 1.0));
  }
`,
  opening: `
  float down = (-center.y-halfSize.y) * baySize.y;
  if (surfaceWeather > .001 && down > .015 && down < 1.2 && (!shop && !entry || roofline-v<.6)) {
    float flow = .24+.62*randomness;
    float taper = mix(1.0,.32,smoothstep(.04,1.14,down));
    float stainWidth = taper * (.045+.10*randomness+.040*flow);
    float wobble = .042*(flow-.5)*down;
    float path = abs(center.x) * width - halfSize.x * width * .81 - wobble;
    float drip = bldLine(path, stainWidth, footprint.x+.033) * step(.015,down) *
      (1.0 - smoothstep(.16,1.20,down)) * mix(.35,1.0,flow) * (1.0-casing);
    float slabDrip = (1.0 - smoothstep(.16,.88,down)) * step(.07,down) * balcony *
      bldLine(center.x * width, halfSize.x * width, footprint.x);
    result.color *= 1.0 - surfaceWeather * climate.z * (drip * .82 + slabDrip * .41);
  }
`,
  occupants: `
  #ifndef BLD_CURTAIN
    if (uBldOccupants > .001 && row > .5 && !entry && !shop &&
        arch == ${ARCH.MODERN_APARTMENT} && (flags & ${BF.HISTORIC | BF.LANDMARK}) == 0) {
      float resolve = uBldOccupants * bldSurfaceFade(footprint, vec2(25.0,115.0)) * clearance * (1.0-uNight);
      if (resolve > .001) {
        vec2 state = bldFacadeBayState(vBldIdentity.z,column,row,wallWidth);
        float tone = state.y;
        // The glazing tier dresses each pane itself and keeps the units and the washing.
        #ifdef BLD_GLAZING
          const float paintedPanes = 0.0;
        #else
          const float paintedPanes = 1.0;
        #endif
        if (state.x < .32 && !infilled) {
          float blind = bldLess(halfSize.y * mix(-.72,.86,tone),center.y,px.y) * aperture;
          float slats = bldFineRepeat(v/.077,.11,footprint.y/.077,.33);
          vec3 shade = algarveApartment ? mix(vec3(.83,.82,.77),vec3(.99,.97,.89),tone) :
            mix(vec3(.33,.31,.26),vec3(.69,.66,.57),tone);
          result.color = mix(result.color,shade*(1.-.24*slats),blind*resolve*.87*paintedPanes);
        } else if (state.x < .43 && !infilled) {
          float louvers = bldFineRepeat(v/.064,.17,footprint.y/.064,.31);
          float stile = bldLine(center.x,.017,px.x);
          vec3 panels = (algarveApartment ? mix(vec3(.81,.825,.81),vec3(.985,.965,.91),tone) :
            mix(vec3(.107,.145,.12),vec3(.49,.43,.33),tone)) *
            (1.-.25*max(stile,louvers));
          result.color = mix(result.color,panels,aperture*resolve*.91*paintedPanes);
        } else if (state.x < .57) {
          vec2 meter = center*baySize;
          vec2 unit = meter+vec2((tone-.5)*width*.36, halfSize.y*baySize.y+.31);
          float casingAC = bldBox(unit,vec2(.31,.17),footprint);
          float shadowAC = bldBox(unit-vec2(.029,-.035),vec2(.337,.20),footprint);
          float grilleAC = bldBox(unit+vec2(.062,0.),vec2(.168,.103),footprint);
          float vents = bldFineRepeat(unit.y/.047,.18,footprint.y/.047,.29);
          vec3 housing = mix(vec3(.66,.65,.59),vec3(.32,.33,.31),grilleAC*(.74+.26*vents));
          result.color *= 1.-.23*shadowAC*resolve*(1.-casingAC)*(1.-aperture);
          result.color = mix(result.color,housing,casingAC*resolve*(1.-aperture));
        } else if (state.x < .70 && !infilled && !metro && (loggia || hasBalcony > .5)) {
          vec2 cloth = vec2((fract(bay)-.5)*width,(story-.36)*baySize.y);
          float cord = bldBox(cloth+vec2(0.,-.13),vec2(width*.37,.012),footprint);
          float sheet = bldBox(cloth-vec2((tone-.55)*width*.55,-.098),
            vec2(min(.30,width*.15),.215+.08*tone),footprint);
          float shirt = bldBox(cloth-vec2((.38-tone)*width*.54,.008),
            vec2(min(.15,width*.10),.12),footprint) * step(.39,tone);
          vec3 linen = mix(vec3(.84,.80,.71),vec3(.36,.52,.65),tone);
          result.color = mix(result.color,vec3(.21,.22,.21),cord*resolve);
          result.color = mix(result.color,linen,max(sheet,shirt)*resolve);
        } else if (state.x > .87 && (loggia || enclosure > .5 || hasBalcony > .5)) {
          float panels = bldFineRepeat((center.x+halfSize.x)/max(.08,halfSize.x*.69),.044,px.x,.30);
          float kick = 1.-bldLess(-halfSize.y+.17*halfSize.y,center.y,px.y);
          vec3 glass = mix(vec3(.065,.14,.16),vec3(.23,.35,.37),tone);
          result.color = mix(result.color,mix(glass,vec3(.63,.65,.60),max(panels,kick)),
            aperture*resolve*.74*paintedPanes);
        }
      }
    }
  #endif
`,
};
