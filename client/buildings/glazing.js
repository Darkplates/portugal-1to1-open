// Window glass, sashes, blinds and rooms for the High and Ultra street tier.
// Everything here compiles only under BLD_GLAZING, so Low and Medium keep
// their existing facade shader.

import { GLASS_MIRROR } from '../render/gloss.js';

// Reflectance of the pane at normal incidence and its polish, shared with
// the reflections pass (see GLASS_MIRROR in render/gloss.js).
export const GLAZING_F0 = GLASS_MIRROR.f0;
export const GLAZING_ROUGHNESS = GLASS_MIRROR.roughness;

export const glazingVertexPars = /* glsl */ `
#ifdef BLD_GLAZING
varying vec3 vBldEye;
varying vec3 vBldOut;
#endif
`;

// Placed after project_vertex, where mvPosition and transformedNormal exist.
export const glazingVertex = /* glsl */ `
#ifdef BLD_GLAZING
  vBldEye = -mvPosition.xyz;
  vBldOut = normalize(transformedNormal);
#endif
`;

// By day a room is far darker than the street its pane mirrors. Where the pane has the real street to show,
// this share of the room's daylight is taken away, so that the reflection reads as it does on real glass.
export const GLAZING_ROOM_SHADE = 0.8;
// With the real street to show, a pane returns this much more than its base reflectance: the image is
// worth reading, where the schematic street it replaces was kept faint on purpose.
export const GLAZING_PROBE_GAIN = 0.4;

// Shared by window panes and curtain walls.
export const glazingProbePars = /* glsl */ `uniform samplerCube uBldGlazeProbe;
uniform vec4 uBldGlazeProbeAt;
// What a mirror ray leaving the wall meets, read from the cube of the real surroundings that the
// sky module keeps around the camera (sky/street-probe.js). ray and outward are in view space.
// The cube is drawn from one point, so the ray is first carried to the far side of the street and
// looked up from there. That far side is never taken nearer than the point the cube was drawn
// from, or a pane would show its own wall. A wall far from that point reads along the ray itself.
// In a street the far side is one street width away. Seen from well back, across a square, it is
// far beyond the viewer: taking it close would squeeze half the horizon into a few panes.
vec3 bldGlazeProbe(vec3 ray, vec3 outward, vec3 viewPosition) {
  vec3 bldGlazeRay = normalize((vec4(ray, 0.0) * viewMatrix).xyz);
  vec3 bldGlazeOut = normalize((vec4(outward, 0.0) * viewMatrix).xyz);
  vec3 bldGlazeRel = cameraPosition - (vec4(viewPosition, 0.0) * viewMatrix).xyz - uBldGlazeProbeAt.xyz;
  float bldGlazeStand = max(-dot(bldGlazeRel, bldGlazeOut), 0.0);
  float bldGlazeFar = max(16.0, bldGlazeStand + 8.0 + 3.0 * max(bldGlazeStand - 10.0, 0.0));
  float bldGlazeReach = min(bldGlazeFar / max(dot(bldGlazeRay, bldGlazeOut), 0.05), 600.0);
  vec3 bldGlazeAim = normalize(bldGlazeRel + bldGlazeRay * bldGlazeReach);
  float bldGlazeNear = 1.0 - smoothstep(25.0, 70.0, length(bldGlazeRel));
  return textureCube(uBldGlazeProbe, normalize(mix(bldGlazeRay, bldGlazeAim, bldGlazeNear))).rgb;
}
`;

export const glazingFunctions = /* glsl */ `
#ifdef BLD_GLAZING
varying vec3 vBldEye;
varying vec3 vBldOut;
uniform vec3 uBldGlazeSunDir;
uniform vec3 uBldGlazeSunColor;
uniform float uBldGlazeSunIntensity;
uniform vec3 uBldGlazeSky;
uniform float uBldGlazeDeck;
// Tilt of the shaded normal along the wall and up it, as a normal offset.
vec2 bldGlazeSlope = vec2(0.0);
// Along the wall, height above the pavement, own height, building seed.
vec4 bldGlazeSite = vec4(0.0, 6.0, 12.0, 0.5);
// Share of the pixel that is a satin frame, blind or shutter.
float bldGlazeSheen = 0.0;

vec3 bldGlazeNormal(vec3 normal) {
  if (dot(bldGlazeSlope, bldGlazeSlope) < 1e-9) return normal;
  vec3 tangent = cross(viewMatrix[1].xyz, normal);
  float lengthSquared = dot(tangent, tangent);
  if (lengthSquared < 1e-4) return normal;
  tangent *= inversesqrt(lengthSquared);
  return normalize(normal + tangent * bldGlazeSlope.x + cross(normal, tangent) * bldGlazeSlope.y);
}

// Radiance along a mirror ray leaving the wall into a schematic street: sky
// above a skyline of plastered fronts across the road, paving below. The ray
// and the sun are in wall space (x along the wall, y up, z out of the wall).
vec3 bldGlazeStreet(vec3 ray, vec3 sky, vec3 sun, vec4 site) {
  float own = max(site.z, 3.0);
  float seed = site.w;
  float across = clamp(5.0 + 0.62 * own, 7.0, 26.0) * mix(0.82, 1.25, bldHash(vec2(seed * 53.1, 7.7)));
  float reach = across / max(ray.z, 0.03);
  vec2 hit = site.xy + ray.xy * reach;
  float plot = mix(8.0, 15.0, bldHash(vec2(seed * 17.3, 2.9)));
  float cell = floor(hit.x / plot + seed * 9.0);
  float h1 = bldHash(vec2(cell, seed * 31.0 + 4.0));
  float h2 = bldHash(vec2(cell + 17.0, seed * 13.0 + 1.0));
  float gap = step(h2, 0.08);
  float top = max(3.2, own * mix(0.62, 1.28, h1)) * mix(1.0, 0.42, gap);

  float daylight = 1.0 - uNight;
  vec3 beam = uBldGlazeSunColor * (uBldGlazeSunIntensity * 0.3183);
  vec3 fill = mix(uBldGlazeSky, vec3(dot(uBldGlazeSky, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.06, 1.0, 0.90), 0.5) * 0.46;
  float low = max(sun.y, 0.03);

  // Fronts across the road face back toward this wall.
  float facing = max(-sun.z, 0.0);
  float shadowTop = own - across * sun.y / max(facing, 0.02);
  float lit = facing * smoothstep(shadowTop - 0.5, shadowTop + 0.5, hit.y) * step(0.0, sun.y);
  vec3 tone = mix(mix(vec3(0.80, 0.76, 0.68), vec3(0.74, 0.60, 0.42), smoothstep(0.35, 0.60, h1)),
    mix(vec3(0.70, 0.52, 0.46), vec3(0.60, 0.66, 0.70), step(0.86, h1)), step(0.70, h1));
  tone = mix(tone, mix(tone, sky, 0.55) * 0.8, gap);
  vec2 bay = vec2(hit.x / 2.6 + h2 * 3.0, hit.y / 3.05);
  vec2 pane = abs(fract(bay) - vec2(0.5, 0.56));
  float hole = (1.0 - smoothstep(0.16, 0.24, pane.x)) * (1.0 - smoothstep(0.22, 0.30, pane.y)) * (1.0 - gap);
  float shopBand = 1.0 - smoothstep(2.9, 3.3, hit.y);
  vec3 albedo = tone * (1.0 - 0.70 * hole) * mix(1.0, 0.58, shopBand);
  vec3 wall = albedo * (beam * lit + fill);
  wall += hole * step(0.70, bldHash(floor(bay) + seed * 7.0)) * uNight * vec3(0.52, 0.31, 0.14);

  // Paving between the two frontages.
  float outward = site.y / max(-ray.y, 0.001) * ray.z;
  float ownShadow = own * max(-sun.z, 0.0) / low;
  float farShadow = across - top * max(sun.z, 0.0) / low;
  float groundLit = step(0.0, sun.y) * smoothstep(ownShadow - 0.6, ownShadow + 0.6, outward) *
    (1.0 - smoothstep(farShadow - 0.6, farShadow + 0.6, outward));
  float kerb = min(outward, across - outward);
  vec3 paving = mix(vec3(0.17, 0.17, 0.18), vec3(0.44, 0.42, 0.38), 1.0 - smoothstep(1.9, 2.3, kerb));
  vec3 ground = paving * (beam * sun.y * groundLit + fill * 1.1);

  vec3 scene = mix(wall, sky, smoothstep(top - 0.2, top + 0.2, hit.y));
  return mix(ground, scene, smoothstep(-0.08, 0.08, hit.y));
}

// Frame members of one window unit. q is centred on the unit, in metres.
// kind: leaves, glazing bars per leaf, transom share of the height, member
// scale. kick is the height of the solid panel at the foot of a door leaf.
// Returns the opaque coverage and a relief height for the chamfers.
vec2 bldSashMask(vec2 q, vec2 unit, vec4 kind, float kick, vec2 fp) {
  float member = 0.046 * kind.w;
  float mask = 1.0 - bldBox(q, max(unit - member, vec2(0.01)), fp);
  float bodyTop = unit.y;
  if (kind.z > 0.0) {
    bodyTop = unit.y - 2.0 * unit.y * kind.z;
    mask = max(mask, bldLine(q.y - bodyTop, 0.032 * kind.w, fp.y));
  }
  if (kind.x > 1.5) {
    float leafWidth = 2.0 * unit.x / kind.x;
    float along = (q.x + unit.x) / leafWidth;
    mask = max(mask, bldLine(abs(along - floor(along + 0.5)) * leafWidth, 0.038 * kind.w, fp.x));
  }
  float bodyBottom = -unit.y + kick;
  if (kind.y > 0.5) {
    float cells = kind.y + 1.0;
    float span = bodyTop - bodyBottom;
    float up = (q.y - bodyBottom) / span * cells;
    mask = max(mask, bldLine(abs(up - floor(up + 0.5)) * span / cells, 0.012, fp.y) *
      bldLess(q.y, bodyTop, fp.y) * bldLess(bodyBottom, q.y, fp.y));
  }
  float relief = mask;
  if (kick > 0.0) {
    float foot = bldLess(q.y, bodyBottom, fp.y);
    float leafWidth = 2.0 * unit.x / max(kind.x, 1.0);
    float local = (fract((q.x + unit.x) / leafWidth) - 0.5) * leafWidth;
    float sunk = bldBox(vec2(local, q.y + unit.y - 0.5 * kick),
      max(vec2(0.5 * leafWidth - 0.085, 0.5 * kick - 0.075), vec2(0.01)), fp);
    mask = max(mask, foot);
    relief = max(relief, foot) - 0.45 * sunk * foot;
  }
  return vec2(mask, relief);
}

vec3 bldGlazePaint(float id) {
  float h = bldHash(vec2(id, 7.7));
  return h < 0.30 ? vec3(0.83, 0.80, 0.73) : h < 0.50 ? vec3(0.80, 0.74, 0.60) :
    h < 0.66 ? vec3(0.70, 0.76, 0.74) : h < 0.80 ? vec3(0.76, 0.64, 0.54) :
    h < 0.92 ? vec3(0.68, 0.73, 0.80) : vec3(0.62, 0.42, 0.34);
}

// A furnished box behind the glass. q is the point on the glass and eye the
// unit vector toward the camera, both in wall space. Returns the colour of
// the surface the ray lands on, its daylight share and its share of the lamp.
vec3 bldGlazeRoom(vec2 q, vec3 eye, vec2 unit, float bayWidth, float id, vec3 sun, float tall,
    out float day, out float lamp) {
  float h1 = bldHash(vec2(id, 3.1)), h3 = bldHash(vec2(id, 12.9));
  float halfWidth = max(unit.x + 0.35, 0.5 * bayWidth - 0.06);
  float floorY = -unit.y - mix(0.92, 0.06, tall);
  float ceilY = unit.y + 0.32;
  float depth = mix(3.0, 4.8, h1);
  vec3 d = -eye;
  d.z = min(d.z, -0.05);
  float tx = ((d.x > 0.0 ? halfWidth : -halfWidth) - q.x) / (abs(d.x) > 1e-4 ? d.x : 1e-4);
  float ty = ((d.y > 0.0 ? ceilY : floorY) - q.y) / (abs(d.y) > 1e-4 ? d.y : 1e-4);
  float tz = depth / -d.z;
  float t = min(tz, min(tx, ty));
  vec3 p = vec3(q, 0.0) + d * t;
  vec3 paint = bldGlazePaint(id);
  vec3 tone = paint * 0.94;
  if (t == tz) {
    tone = paint;
    float doorX = mix(-0.6, 0.6, h3) * halfWidth;
    float door = step(abs(p.x - doorX), 0.43) * step(p.y, floorY + 2.02);
    tone = mix(tone, mix(vec3(0.30, 0.20, 0.12), vec3(0.78, 0.76, 0.70), step(0.5, h1)), door);
    float pictureX = doorX + (h3 < 0.5 ? 1.25 : -1.25);
    float picture = step(abs(p.x - pictureX), 0.34) * step(abs(p.y - floorY - 1.55), 0.26);
    tone = mix(tone, vec3(0.20, 0.24, 0.28) + 0.3 * vec3(h1, h3, 1.0 - h1), picture);
    float shelf = step(abs(p.x + pictureX * 0.8), 0.55) * step(p.y, floorY + 0.95) * step(0.45, h1);
    tone = mix(tone, vec3(0.24, 0.17, 0.11), shelf);
  } else if (t == ty) {
    tone = d.y > 0.0 ? vec3(0.86, 0.85, 0.82) :
      mix(vec3(0.36, 0.25, 0.16), vec3(0.52, 0.46, 0.40), step(0.6, h3)) * (0.93 + 0.07 * step(0.5, fract(p.x / 0.14)));
  }
  float deep = -p.z;
  day = 0.50 / (1.0 + 0.9 * deep);
  if (sun.z > 0.03 && sun.y > 0.0) {
    vec2 entry = p.xy + sun.xy * (deep / sun.z);
    vec2 inside = smoothstep(vec2(0.0), vec2(0.05), unit - abs(entry));
    day += 0.85 * inside.x * inside.y;
  }
  float reach = distance(p, vec3(0.0, ceilY - 0.45, -0.5 * depth));
  lamp = 1.0 / (1.0 + 0.5 * reach * reach);
  return tone;
}

// Fabric between the glass and the room. kind is a hash in 0..1. Returns
// colour and coverage; pass is how much lamp light comes through at night.
vec4 bldGlazeCurtain(vec2 q, vec2 unit, float kind, float id, bool modernKind, vec2 fp, out float pass) {
  float h = bldHash(vec2(id, 21.3));
  float folds = 1.0 - smoothstep(0.03, 0.07, fp.x);
  float wave = sin(q.x * 46.0 + 2.5 * sin(q.x * 9.0 + id * 6.0));
  pass = 0.0;
  if (kind < 0.30) return vec4(0.0);
  if (kind < 0.56) {
    // Sheer voile across the whole opening.
    pass = 0.78;
    return vec4(vec3(0.90, 0.89, 0.85) * (0.86 + 0.14 * folds * wave), 0.80);
  }
  if (kind < 0.80) {
    // Heavier drapes gathered to the sides.
    float gather = unit.x * (0.30 + 0.26 * h);
    float side = bldLess(unit.x - gather * (q.x < 0.0 ? 1.0 : 0.72 + 0.5 * fract(h * 9.0)), abs(q.x), fp.x + 0.01);
    vec3 cloth = h < 0.25 ? vec3(0.78, 0.72, 0.58) : h < 0.45 ? vec3(0.62, 0.46, 0.20) :
      h < 0.62 ? vec3(0.50, 0.25, 0.20) : h < 0.80 ? vec3(0.34, 0.42, 0.50) : vec3(0.42, 0.46, 0.30);
    pass = 0.14;
    return vec4(cloth * (0.74 + 0.26 * folds * sin(q.x * 62.0 + id)), side);
  }
  if (!modernKind) {
    // Lace across the lower sashes.
    float top = -unit.y + 2.0 * unit.y * (0.46 + 0.14 * h);
    float cover = bldLess(q.y, top, fp.y);
    float mesh = mix(0.80, 0.62 + 0.38 * step(0.0, sin(q.x * 210.0) * sin(q.y * 210.0)),
      1.0 - smoothstep(0.004, 0.012, max(fp.x, fp.y)));
    float rod = bldLine(q.y - top, 0.006, fp.y);
    pass = 0.62;
    return vec4(mix(vec3(0.92, 0.91, 0.87) * (0.88 + 0.12 * folds * wave), vec3(0.42, 0.34, 0.22), rod),
      max(cover * 0.74 * mesh / 0.80, rod));
  }
  // A roller blind drawn part of the way down inside.
  float bottom = unit.y - 2.0 * unit.y * mix(0.22, 0.72, h);
  float cover = bldLess(bottom, q.y, fp.y);
  float bar = bldLine(q.y - bottom - 0.012, 0.012, fp.y);
  pass = 0.40;
  return vec4(mix(mix(vec3(0.82, 0.78, 0.68), vec3(0.62, 0.64, 0.66), step(0.6, h)), vec3(0.35), bar * 0.5), cover * 0.97);
}

// Timber and fittings of the street doors (bldGlazeDoor). Lengths are metres.
// PANEL_* run inward from the edge of a panel: a quirk against the stile, a moulding that falls to a sunk margin,
// and a bevel that rises to the raised field.
float bldGlazePanel(vec2 at, vec2 reach, vec2 fp, out vec2 slope) {
  float inside = bldBox(at, reach, fp);
  vec2 edge = reach - abs(at);
  float e = min(edge.x, edge.y);
  vec2 side = edge.x < edge.y ? vec2(at.x < 0.0 ? -1.0 : 1.0, 0.0) : vec2(0.0, at.y < 0.0 ? -1.0 : 1.0);
  float f = max(fp.x, fp.y);
  // Small panels keep the same profile at a smaller size.
  float s = clamp(min(reach.x, reach.y) / 0.20, 0.55, 1.0);
  float quirk = bldLine(e - 0.004 * s, 0.004 * s, f);
  float ogee = bldLine(e - 0.022 * s, 0.014 * s, f);
  float margin = bldLine(e - 0.050 * s, 0.014 * s, f);
  float bevel = bldLine(e - 0.082 * s, 0.018 * s, f);
  float field = bldLess(0.100 * s, e, f);
  // The moulding faces the middle of the panel and the bevel faces away from it.
  vec2 lean = (bevel - ogee) * side;
  slope = inside * lean * 0.65;
  // A door stands in the shade of its reveal: the light that models it comes from the sky, a little to one side.
  float lit = 1.0 + 0.24 * dot(lean, vec2(-0.30, 1.0)) - 0.34 * quirk -
    0.10 * margin * (1.0 + 0.6 * max(side.y, 0.0)) + 0.045 * field;
  return mix(1.0, lit, inside);
}

// A street door on its recessed plane. p runs from the bottom left corner of
// the opening, in metres. Returns the colour and, in alpha, the share of
// glass. tilt receives the slope of the mouldings.
vec4 bldGlazeDoor(vec2 p, vec2 size, float id, bool modernKind, vec3 tone, vec2 fp, out vec2 tilt) {
  float h1 = bldHash(vec2(id, 4.3)), h2 = bldHash(vec2(id, 9.1)), h3 = bldHash(vec2(id, 15.7));
  tilt = vec2(0.0);
  float fan = size.y > 2.42 ? clamp(size.y - 2.10, 0.32, 0.60) : 0.0;
  float top = size.y - fan;
  float leaves = size.x > 1.04 ? 2.0 : 1.0;
  float leafW = size.x / leaves;
  float leaf = clamp(floor(p.x / leafW), 0.0, leaves - 1.0);
  float x = p.x - (leaf + 0.5) * leafW;
  // From the meeting edge of a pair, or the lock edge of a single leaf.
  float lock = 0.5 * leafW - (leaves > 1.5 ? (leaf < 0.5 ? x : -x) : (h3 < 0.5 ? -x : x));
  vec2 fanAt = vec2(p.x - 0.5 * size.x, p.y - top - 0.5 * fan - 0.012);
  if (modernKind) {
    // Aluminium and glass, with a long pull.
    vec3 metal = h1 < 0.42 ? vec3(0.58, 0.59, 0.58) : h1 < 0.74 ? vec3(0.14, 0.15, 0.16) : vec3(0.82, 0.82, 0.79);
    float pane = bldBox(vec2(x, p.y - 0.5 * (top + 0.20)), vec2(0.5 * leafW - 0.072, 0.5 * (top - 0.20) - 0.072), fp);
    float rail = bldLine(p.y - 1.02, 0.04, fp.y) * step(0.55, h2);
    float pull = bldLine(lock - 0.125, 0.013, fp.x) * bldLine(p.y - 1.12, 0.26, fp.y);
    float light = fan > 0.0 ? bldBox(fanAt, vec2(0.5 * size.x - 0.06, 0.5 * fan - 0.055), fp) : 0.0;
    return vec4(mix(metal, vec3(0.80, 0.81, 0.80), pull), max(pane * (1.0 - rail), light) * (1.0 - pull));
  }
  vec3 paint = h1 < 0.20 ? vec3(0.050, 0.150, 0.095) : h1 < 0.36 ? vec3(0.270, 0.055, 0.048) :
    h1 < 0.50 ? vec3(0.050, 0.085, 0.180) : h1 < 0.66 ? vec3(0.200, 0.110, 0.058) :
    h1 < 0.78 ? vec3(0.700, 0.670, 0.580) : h1 < 0.88 ? vec3(0.300, 0.320, 0.330) : tone * 0.62;
  // One door in a street is not the next: the upper panels are glazed behind a grille, or the leaf has two or
  // three moulded panels, or it is boarded, often with a small hatch at eye height.
  float make = bldHash(vec2(id, 27.5));
  bool glazed = h2 < 0.40;
  bool boarded = !glazed && make < 0.28;
  bool threeRows = !glazed && !boarded && make < 0.66;
  bool wicket = boarded && bldHash(vec2(id, 33.1)) < 0.55;
  float f = max(fp.x, fp.y);
  float close = 1.0 - smoothstep(0.02, 0.05, f);
  float rail = threeRows ? 0.86 : 0.98;
  vec3 colour = paint;
  float glass = 0.0, iron = 0.0;
  if (boarded) {
    // Upright boards with a V joint between them and a row of studs at each ledge.
    float boards = max(3.0, floor(leafW / 0.125 + 0.5));
    float w = leafW / boards;
    float bx = x / w + 0.5 * boards;
    float seam = bldFineRepeat(bx, 0.0035 / w, fp.x / w, 0.5);
    float groove = bldFineRepeat(bx, 0.009 / w, fp.x / w, 0.5);
    colour *= (0.94 + 0.12 * bldHash(vec2(floor(bx) + 3.0 * leaf, id + 1.7))) * (1.0 - 0.45 * seam);
    tilt = vec2((fract(bx) < 0.5 ? -0.5 : 0.5) * groove, 0.0);
    float ledge = min(min(abs(p.y - 0.30), abs(p.y - 1.10)), abs(p.y - top + 0.28));
    vec2 studAt = vec2((fract(bx) - 0.5) * w, ledge);
    float stud = (1.0 - smoothstep(0.009, 0.014, length(studAt))) * close * step(p.y, top);
    float glint = 1.0 - smoothstep(0.0, 0.008, length(studAt - vec2(-0.003, 0.004)));
    colour = mix(colour, vec3(0.055, 0.052, 0.050) + 0.20 * glint, stud);
    // A weather bar throws the rain off the foot of the door.
    float bar = bldLine(p.y - 0.070, 0.040, fp.y);
    colour = mix(colour, paint * 1.07, bar) * (1.0 - 0.40 * bldLine(p.y - 0.024, 0.007, fp.y));
    tilt.y += 0.35 * bar;
    if (wicket) {
      // The hatch: a small glazed opening behind iron bars, in its own frame.
      vec2 hatchAt = vec2(x, p.y - 1.48);
      vec2 hatchReach = vec2(min(0.5 * leafW - 0.17, 0.135), 0.175);
      float hatch = bldBox(hatchAt, hatchReach, fp);
      float sight = bldBox(hatchAt, hatchReach - 0.032, fp);
      float bars = max(bldFineRepeat(hatchAt.x / 0.075, 0.09, fp.x / 0.075, 0.5), bldLine(hatchAt.y, 0.008, fp.y));
      colour = mix(colour, paint * (hatchAt.y > 0.0 ? 0.80 : 1.12), hatch - sight);
      tilt *= 1.0 - hatch;
      iron = sight * bars;
      glass = sight * (1.0 - bars);
    }
  } else {
    // Panels between the rails: the lock rail, and on a three panel leaf a second rail below the top panel.
    float split = top - 0.46;
    bool upper = p.y > rail;
    float lowY = 0.20, highY = rail - 0.075;
    if (upper && threeRows && p.y > split) { lowY = split + 0.06; highY = top - 0.115; }
    else if (upper) { lowY = rail + 0.075; highY = threeRows ? split - 0.06 : top - 0.115; }
    vec2 at = vec2(x, p.y - 0.5 * (lowY + highY));
    vec2 reach = vec2(0.5 * leafW - 0.125, 0.5 * (highY - lowY));
    if (upper && glazed) {
      // A glazed upper panel behind a cast iron grille, held by a glazing bead.
      float sash = bldBox(at, reach, fp);
      float field = bldBox(at, reach - 0.028, fp);
      vec2 edge = reach - abs(at);
      vec2 side = edge.x < edge.y ? vec2(at.x < 0.0 ? -1.0 : 1.0, 0.0) : vec2(0.0, at.y < 0.0 ? -1.0 : 1.0);
      float bead = sash - field;
      tilt = -0.6 * bead * side;
      colour *= 1.0 - bead * (0.10 + 0.20 * side.y);
      float bars = max(bldFineRepeat(at.x / 0.09, 0.085, fp.x / 0.09, 0.5), bldLine(abs(at.y) - 0.62 * reach.y, 0.009, fp.y));
      iron = field * bars;
      glass = field * (1.0 - bars);
    } else {
      colour *= bldGlazePanel(at, reach, fp, tilt);
    }
  }
  // Brush marks follow the grain; they are too fine to resolve from across the street.
  float brush = sin(x * 290.0 + 2.1 * sin(p.y * 6.3 + h1 * 31.0)) * sin(x * 113.0 + p.y * 1.7 + h2 * 47.0);
  colour *= 1.0 + 0.030 * brush * (1.0 - smoothstep(0.003, 0.010, f));
  // The leaves hang in a rebated frame: a shadow line runs down the jambs and under the head.
  float lining = min(0.5 * size.x - abs(p.x - 0.5 * size.x), top - p.y);
  colour = mix(colour, paint * 0.88, bldLess(lining, 0.040, f) * step(p.y, top));
  colour *= 1.0 - 0.55 * bldLine(lining - 0.040, 0.0035, f) * step(p.y, top);
  if (fan > 0.0) {
    // The fanlight keeps the hall lit behind a lattice.
    float light = bldBox(fanAt, vec2(0.5 * size.x - 0.07, 0.5 * fan - 0.06), fp);
    float lattice = max(bldFineRepeat((fanAt.x + fanAt.y) / 0.21, 0.035, (fp.x + fp.y) / 0.21, 0.5),
      bldFineRepeat((fanAt.x - fanAt.y) / 0.21, 0.035, (fp.x + fp.y) / 0.21, 0.5));
    colour = mix(colour, paint * 0.94, step(top, p.y));
    tilt *= step(p.y, top);
    iron = max(iron, light * lattice);
    glass = max(glass, light * (1.0 - lattice));
  }
  // Fittings in brass or black iron: a knob on a long back plate with its keyhole, a letter plate on the lock
  // rail, a ring knocker on some solid doors and a kick plate on a few.
  vec3 metal = bldHash(vec2(id, 41.9)) < 0.68 ? vec3(0.66, 0.50, 0.21) : vec3(0.075, 0.072, 0.070);
  float hung = leaves > 1.5 ? leaf : 1.0;
  vec2 knobAt = vec2(lock - (leaves > 1.5 ? 0.062 : 0.084), p.y - 1.04);
  float plateBack = bldBox(knobAt + vec2(0.0, 0.040), vec2(0.020, 0.085), fp);
  float knob = 1.0 - smoothstep(0.021, 0.029, length(knobAt));
  float keyhole = (1.0 - smoothstep(0.004, 0.008, length(knobAt + vec2(0.0, 0.085)))) * (1.0 - knob);
  float shadow = (1.0 - smoothstep(0.022, 0.042, length(knobAt - vec2(0.009, -0.013)))) * (1.0 - knob);
  float shine = 1.0 - smoothstep(0.0, 0.017, length(knobAt - vec2(-0.008, 0.009)));
  vec3 fitting = mix(metal * (0.82 - 0.60 * keyhole) * (1.0 - 0.35 * shadow), metal * (0.95 + 0.95 * shine), knob);
  float fittings = max(plateBack, knob);
  float letters = bldBox(vec2(x, p.y - rail), vec2(0.105, 0.021), fp) * step(0.45, h3) * hung;
  fitting = mix(fitting, metal * (1.0 - 0.45 * bldLine(p.y - rail - 0.006, 0.003, fp.y)), letters * (1.0 - fittings));
  fittings = max(fittings, letters);
  if (!glazed && !wicket && bldHash(vec2(id, 47.3)) < 0.45) {
    vec2 ringAt = vec2(x, p.y - (threeRows ? clamp(top - 0.46, 1.40, 1.62) : 1.46));
    float ring = bldLine(length(ringAt + vec2(0.0, 0.032)) - 0.034, 0.006, f);
    float boss = 1.0 - smoothstep(0.013, 0.019, length(ringAt));
    float strike = 1.0 - smoothstep(0.007, 0.011, length(ringAt + vec2(0.0, 0.066)));
    float knocker = max(max(ring, boss), strike) * hung;
    fitting = mix(fitting, metal * (0.90 + 0.55 * boss * (1.0 - smoothstep(0.0, 0.012, length(ringAt - vec2(-0.005, 0.006))))),
      knocker * (1.0 - fittings));
    fittings = max(fittings, knocker);
  }
  if (!boarded && bldHash(vec2(id, 53.7)) < 0.22) {
    float kick = bldBox(vec2(x, p.y - 0.100), vec2(0.5 * leafW - 0.075, 0.062), fp);
    fitting = mix(fitting, metal * (0.86 + 0.10 * sin(p.y * 900.0)), kick * (1.0 - fittings));
    fittings = max(fittings, kick);
  }
  colour = mix(colour, fitting, fittings * close);
  tilt *= 1.0 - fittings * close;
  colour *= 1.0 - 0.22 * (1.0 - smoothstep(0.0, 0.32, p.y));
  colour *= 1.0 - 0.6 * bldLine(abs(x) - 0.5 * leafW, 0.005, fp.x) * step(1.5, leaves) * step(p.y, top);
  return vec4(mix(colour, vec3(0.045, 0.045, 0.05), iron), glass);
}

// The painted joinery of a shopfront, or the colour its building suggests.
vec3 bldGlazeShopTone(float id, vec3 building) {
  float h = bldHash(vec2(id, 13.3));
  return h < 0.18 ? vec3(0.045, 0.125, 0.085) : h < 0.34 ? vec3(0.235, 0.050, 0.045) :
    h < 0.48 ? vec3(0.040, 0.042, 0.048) : h < 0.60 ? vec3(0.045, 0.075, 0.160) :
    h < 0.72 ? vec3(0.660, 0.630, 0.540) : h < 0.82 ? vec3(0.270, 0.165, 0.085) : building;
}

// Members of a shopfront. p runs from the bottom left corner of the opening.
// Returns the opaque share, the stall riser's part of it, the door bay and
// the door pull. riserH is the height of the riser under the display windows.
vec4 bldGlazeShop(vec2 p, vec2 size, float id, float riserH, vec2 fp) {
  float h1 = bldHash(vec2(id, 6.1)), h2 = bldHash(vec2(id, 11.9));
  float doorW = min(size.x - 0.12, 0.94);
  float doorAt = size.x < 1.55 || size.x >= 2.5 ? 0.5 * size.x :
    h1 < 0.5 ? 0.06 + 0.5 * doorW : size.x - 0.06 - 0.5 * doorW;
  float dx = p.x - doorAt;
  float inDoor = bldLine(dx, 0.5 * doorW, fp.x);
  float body = size.y - (size.y > 2.72 ? 0.46 : 0.0);
  float below = bldLess(p.y, body, fp.y);
  float frame = 1.0 - bldBox(p - 0.5 * size, 0.5 * size - 0.055, fp);
  float mullion = bldLine(abs(dx) - 0.5 * doorW, 0.030, fp.x);
  float transom = bldLine(p.y - body, 0.030, fp.y);
  float riser = bldLess(p.y, riserH, fp.y) * (1.0 - inDoor);
  // The door leaf: stiles, a kick panel and a pull.
  float leaf = inDoor * below * (1.0 - bldBox(vec2(dx, p.y - 0.5 * (body + 0.24)),
    vec2(0.5 * doorW - 0.085, 0.5 * (body - 0.24) - 0.07), fp));
  float pull = inDoor * bldLine(dx - (h1 < 0.5 ? -1.0 : 1.0) * (0.5 * doorW - 0.13), 0.014, fp.x) *
    bldLine(p.y - 1.10, 0.24, fp.y);
  // Glazing bars across the transom lights of older fronts.
  float bars = h2 > 0.45 ? (1.0 - below) * bldFineRepeat(p.x / 0.52, 0.022, fp.x / 0.52, 0.5) : 0.0;
  float members = max(max(frame, max(mullion, transom)), max(leaf, max(pull, bars)));
  return vec4(max(members, riser), riser * (1.0 - max(frame, mullion)), inDoor * below, pull);
}

// A shop through its window: goods on a platform behind the glass, then a
// box with shelved walls, a tiled floor and lamps in the ceiling. q is
// centred on the opening and eye points at the camera, both in wall space.
// kind: 0 a shop, 1 food, 2 a lobby.
vec3 bldGlazeStore(vec2 q, vec3 eye, vec2 unit, float id, int kind, float riserH, float doorBay, out float deep) {
  float h1 = bldHash(vec2(id, 2.7)), h2 = bldHash(vec2(id, 8.3));
  vec3 d = -eye;
  d.z = min(d.z, -0.05);
  float floorY = -unit.y, ceilY = unit.y + 0.30, halfWidth = unit.x + 0.8;
  float tx = (halfWidth - (d.x > 0.0 ? q.x : -q.x)) / max(abs(d.x), 1e-4);
  float ty = (d.y > 0.0 ? ceilY - q.y : q.y - floorY) / max(abs(d.y), 1e-4);
  float tz = mix(4.5, 7.5, h1) / -d.z;
  float t = min(tz, min(tx, ty));
  vec3 p = vec3(q, 0.0) + d * t;
  // One theme colour to a shop, so that its stock is not confetti.
  vec3 theme = mix(vec3(0.50), 0.5 + 0.5 * cos(6.2832 * (h2 + vec3(0.0, 0.33, 0.67))), 0.55);
  vec3 tone;
  if (t == ty) {
    if (d.y > 0.0) {
      vec2 grid = fract(vec2(p.x, p.z) / vec2(1.2, 1.3)) - 0.5;
      tone = vec3(0.80) + 2.6 * (1.0 - smoothstep(0.07, 0.12, length(grid)));
    } else {
      vec2 tile = floor(vec2(p.x, p.z) / 0.40);
      tone = mix(vec3(0.42, 0.40, 0.36), vec3(0.60, 0.58, 0.53), mod(tile.x + tile.y, 2.0));
    }
  } else {
    float up = p.y - floorY;
    vec3 wall = mix(vec3(0.78, 0.74, 0.66), vec3(0.66, 0.70, 0.68), step(0.5, h2));
    if (kind < 2) {
      // Goods between the shelf boards.
      vec2 cell = vec2(floor((t == tz ? p.x : p.z) / 0.24), floor(up / 0.40));
      vec3 goods = mix(vec3(0.20 + 0.55 * bldHash(cell + 7.7)) * vec3(1.0, 0.96, 0.90), theme, 0.55 * step(0.55, bldHash(cell + 1.3)));
      float stocked = step(0.35, up) * step(up, 2.15) * step(0.18, bldHash(cell + id * 3.0));
      tone = mix(wall, mix(goods, vec3(0.28, 0.20, 0.13), step(fract(up / 0.40), 0.10)), stocked);
    } else {
      tone = mix(wall, wall * 0.62, step(up, 1.0));
    }
  }
  deep = -p.z;
  if (doorBay < 0.5 && kind < 2) {
    float ledgeY = floorY + riserH;
    // The platform the display stands on.
    if (d.y < 0.0 && q.y > ledgeY) {
      float tt = (q.y - ledgeY) / -d.y;
      if (tt < t && -d.z * tt < 0.75) {
        tone = vec3(0.70, 0.66, 0.58);
        deep = -d.z * tt;
        t = tt;
      }
    }
    // The display just behind the glass hides what lies beyond it: dressed
    // mannequins in a clothes shop, otherwise goods of every height.
    float tl = 0.38 / -d.z;
    vec2 s = q + d.xy * tl;
    float up = s.y - ledgeY;
    bool fashion = kind == 0 && fract(h2 * 7.0) < 0.45;
    float pitch = fashion ? 0.66 : kind == 1 ? 0.33 : 0.38;
    float along = s.x / pitch + h1 * 3.0;
    float slot = floor(along);
    float hs = bldHash(vec2(slot, id));
    float offCentre = abs(fract(along) - 0.5) * pitch;
    float girth;
    vec3 item = mix(vec3(0.22 + 0.55 * bldHash(vec2(slot, 7.7))), theme, 0.6 * step(0.40, bldHash(vec2(slot, 1.3))));
    if (fashion) {
      // Shoulders, a waist and a hem, then the neck and the head.
      float waist = (up - 0.92) / 0.13;
      girth = up < 1.24 ? mix(0.10, 0.18, smoothstep(0.0, 1.15, up)) - 0.035 * exp(-waist * waist) :
        up < 1.31 ? 0.035 : sqrt(max(0.0, 0.0081 - (up - 1.40) * (up - 1.40)));
      item = up < 0.74 ? item * 0.62 : up < 1.24 ? item : vec3(0.80, 0.78, 0.74);
    } else {
      float tallness = kind == 1 ? 0.11 + 0.15 * hs : 0.20 + 0.60 * hs * hs;
      float rise = clamp(up / tallness, 0.0, 1.0);
      girth = (kind == 1 ? 0.13 : 0.06 + 0.10 * bldHash(vec2(slot, id + 4.0))) *
        sqrt(max(0.0, 1.0 - rise * rise * rise * rise)) * step(up, tallness);
    }
    if (tl < t && up > 0.0 && offCentre < girth && hs > (fashion ? 0.30 : 0.18)) {
      tone = item;
      deep = 0.38;
    }
  }
  return tone;
}
#endif
`;

// After normal_fragment_maps: every pane leans its own way.
export const glazingNormal = /* glsl */ `
#ifdef BLD_GLAZING
  normal = bldGlazeNormal(normal);
#endif
`;

// After lights_physical_fragment, in place of the look's sky-mirror hook.
export function glazingSurface(weight, fallback) {
  return /* glsl */ `
#ifdef BLD_GLAZING
{
  float bldGlass = clamp(${weight}, 0.0, 1.0);
  material.roughness = mix(material.roughness, ${GLAZING_ROUGHNESS.toFixed(3)}, bldGlass);
  material.specularColor = mix(material.specularColor, vec3(${GLAZING_F0.toFixed(3)}), bldGlass);
  material.specularF90 = mix(material.specularF90, 1.0, bldGlass);
  material.specularColor *= 1.0 + ${GLAZING_PROBE_GAIN.toFixed(2)} * bldGlass * uBldGlazeProbeAt.w;
  #ifdef LOOK_GLOSS
    material.specularColor *= 1.0 + ${GLASS_MIRROR.gloss.toFixed(2)} * bldGlass * uLookGloss;
  #endif
}
#else
${fallback}
#endif
`;
}

// Before lights_fragment_end: glass mirrors the street, not the bare sky.
export function glazingReflection(weight) {
  return /* glsl */ `
#if defined( BLD_GLAZING ) && defined( RE_IndirectSpecular )
{
  float bldGlass = clamp(${weight}, 0.0, 1.0);
  if (bldGlass > 0.004) {
    vec3 bldUp = viewMatrix[1].xyz;
    vec3 bldOut = normalize(vBldOut);
    vec3 bldAlong = normalize(cross(bldUp, bldOut));
    vec3 bldMirror = reflect(-geometryViewDir, geometryNormal);
    vec3 bldRay = vec3(dot(bldMirror, bldAlong), dot(bldMirror, bldUp), dot(bldMirror, bldOut));
    vec3 bldSunView = (viewMatrix * vec4(uBldGlazeSunDir, 0.0)).xyz;
    vec3 bldSun = vec3(dot(bldSunView, bldAlong), dot(bldSunView, bldUp), dot(bldSunView, bldOut));
    vec3 bldSky = uBldGlazeSky * 1.5;
    #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
      // The sky cube has no ground: keep the sample at or above the horizon.
      vec3 bldSkyRay = inverseTransformDirection(bldMirror, viewMatrix);
      bldSkyRay = normalize(vec3(bldSkyRay.x, max(bldSkyRay.y, 0.02), bldSkyRay.z));
      bldSky = textureCubeUV(envMap, envMapRotation * bldSkyRay, 0.07).rgb * (1.0 - uBldGlazeDeck);
    #endif
    // The real far side of the street where the probe holds it, the schematic one elsewhere.
    vec3 bldSeen = uBldGlazeProbeAt.w > 0.5 ? bldGlazeProbe(bldMirror, bldOut, vViewPosition) :
      bldGlazeStreet(bldRay, bldSky, bldSun, bldGlazeSite);
    radiance = mix(radiance, bldSeen, bldGlass);
    float bldRoom = 1.0 - ${GLAZING_ROOM_SHADE.toFixed(2)} * bldGlass * uBldGlazeProbeAt.w * (1.0 - uNight);
    reflectedLight.directDiffuse *= bldRoom;
    irradiance *= bldRoom;
  }
}
#endif
`;
}

// Before opaque_fragment: glass leaves the roughness ramp that feeds the
// reflections pass, which would add its image on top of the street mirror.
export function glazingOpaque(weight) {
  return /* glsl */ `
#ifdef BLD_GLAZING
  material.roughness = mix(material.roughness, 1.0, clamp(${weight}, 0.0, 1.0));
#endif
`;
}

// After opaque_fragment: a pane tells the reflections pass how much of the
// pixel is its schematic mirror image, as an alpha of -1 - share (every other
// surface writes 0..1 there). Where the mirror ray finds the real street on
// screen, the pass swaps that share for what it found.
export function glazingMirror(weight) {
  return /* glsl */ `
#if defined( BLD_GLAZING ) && defined( LOOK_GLOSS ) && defined( OPAQUE )
  if (uSsrOn > 0.5 && clamp(${weight}, 0.0, 1.0) > 0.5) {
    const vec3 bldLuma = vec3(0.2126, 0.7152, 0.0722);
    float bldMirrored = dot(reflectedLight.indirectSpecular, bldLuma) / max(dot(gl_FragColor.rgb, bldLuma), 1e-4);
    gl_FragColor.a = -1.0 - clamp(bldMirrored, 0.0, 1.0);
  }
#endif
`;
}

export function glazingUniforms(shared = {}) {
  return {
    uBldGlazeSunDir: shared.uSunDir ?? { value: { x: 0, y: 1, z: 0 } },
    uBldGlazeSunColor: shared.uSunColor ?? { value: { r: 1, g: 1, b: 1 } },
    uBldGlazeSunIntensity: shared.uSunIntensity ?? { value: 0 },
    uBldGlazeSky: shared.uSkyAmbient ?? { value: { x: 0.33, y: 0.48, z: 0.69 } },
    uBldGlazeDeck: shared.uSkyDeckDarkening ?? { value: 0 },
    uBldGlazeProbe: shared.tStreetProbe ?? { value: null },
    uBldGlazeProbeAt: shared.uStreetProbe ?? { value: { x: 0, y: 0, z: 0, w: 0 } },
  };
}

// Inside bldFacade, before the opening is composed. Chooses what each window
// shows (clear glass, a roller blind, closed shutter leaves, inner shutters
// or curtains), then redraws the sash on the recessed glass plane so that it
// slides behind the jambs with the view.
export function glazingDress({ ARCH, STYLE, RELIEF_BACK, RICH_REVEAL_FRONT = 8192 }) {
  return /* glsl */ `
#ifdef BLD_GLAZING
  float dressCover = 0.0;
  vec3 dressColor = vec3(0.0);
  vec3 dressGlow = vec3(0.0);
  vec3 dressLeak = vec3(0.0);
  vec2 dressSlope = vec2(0.0);
  float dressOwned = 0.0;
  // Glass share of a street door or a shopfront, which own their opening.
  float dressGlass = -1.0;
  {
    bool dressable = !shop && !entry && !utility && !church && !dryStoneSchist && !arcade;
    float pick = bldHash(vec2(column, row) * 1.37 + seed * 91.7);
    float vary = bldHash(vec2(row, column) * 2.11 + seed * 47.3 + 3.0);
    bool modernKind = options.y > 0.5 || suburbanBlock || metro || beltWall ||
      arch == ${ARCH.MODERN_APARTMENT} || arch == ${ARCH.CONTEMPORARY} || arch == ${ARCH.TOWER};
    bool marquise = enclosure > 0.5;
    float variedState = fract(randomness * 5.31 + .381966 * row + .618034 * column);
    bool leavesOpen = isGround < 0.5 && !marquise && (
      (hasShutters > 0.5 && randomness >= (islandTown ? 0.16 : 0.35)) ||
      (historicFrench && !variedHistoricShutters && randomness > 0.13) ||
      ((regionalHome == 1 || regionalHome == 3) && randomness < 0.72) ||
      (regionalHome == 7 && style == ${STYLE.MADEIRA} && randomness > 0.19));
    // 0 clear glass, 1 roller blind, 2 closed shutter leaves, 3 inner shutters or drawn curtains.
    int mode = 0;
    float leafCover = 0.0;
    // Rooms that light up in the evening mostly keep their windows open, so
    // that covering half the windows does not put the street lights out.
    bool lively = randomness >= 0.69 && vary > 0.30;
    if (dressable && !marquise) {
      if (variedHistoricShutters) {
        leafCover = variedState < .24 ? 1.0 : variedState < .57 ? 0.5 : 0.0;
      } else if (leavesOpen) {
        if (pick < 0.30 && !lively) { shutter = 0.0; mode = 2; }
      } else if (hasShutters > 0.5 && !modernKind) mode = pick < 0.60 ? 2 : 0;
      else if (modernKind) mode = pick < 0.44 ? 1 : pick < 0.50 ? 3 : 0;
      else if (historicFrench || sash || porto || alentejoTown || islandTown || minhoTown)
        mode = pick < 0.27 ? 3 : pick < 0.38 ? 1 : 0;
      else mode = pick < 0.27 ? 1 : pick < 0.48 ? 2 : 0;
      if (isGround > 0.5 && mode == 0 && pick > 0.70) mode = 3;
      if (lively && (mode == 2 || (mode == 3 && !modernKind))) mode = 0;
      if (mode == 2) leafCover = 1.0;
    }
    if (dressable && aperture > 0.0) {
      vec3 gUp = viewMatrix[1].xyz;
      vec3 gOut = normalize(vBldOut);
      vec3 gAlong = normalize(cross(gUp, gOut));
      float gRange2 = max(dot(vBldEye, vBldEye), 1e-4);
      vec3 gEye = vec3(dot(vBldEye, gAlong), dot(vBldEye, gUp), dot(vBldEye, gOut)) * inversesqrt(gRange2);
      // The same recess the render plugin draws its jamb, head and sill for.
      float gRecess = float(windowStyle.w != 1.0 && (profileWord & ${RELIEF_BACK}) == 0) *
        (1.0 - smoothstep(3600.0, 8100.0, gRange2));
      vec2 gOpen = halfSize * baySize;
      vec2 gRing = reveal * baySize;
      vec2 q = center * baySize + mix(gRing * vec2(-0.18, 0.26),
        -gEye.xy * (clamp(street.y * 1.4, 0.12, 0.25) / max(0.27, gEye.z)), gRecess);
      vec2 unit = max(gOpen - mix(gRing, min(0.43 * gOpen, vec2(0.11, 0.128)), gRecess), vec2(0.06));
      inset = mix(inset, aperture, gRecess);
      historicShutterCover = 0.0;
      float fine = max(footprint.x, footprint.y);
      float near = 1.0 - smoothstep(0.035, 0.07, fine);
      float id = column * 13.0 + row * 57.0 + seed * 101.0;
      float tall = step(1.85, 2.0 * unit.y);

      float leaves = marquise ? max(3.0, floor(2.0 * unit.x / 0.62 + 0.5)) : step(0.62, 2.0 * unit.x) + 1.0;
      if (windowStyle.w >= 3.0 || (modernKind && 2.0 * unit.x > 1.7))
        leaves = max(leaves, floor(2.0 * unit.x / (windowStyle.w == 3.0 ? 0.72 : 0.86) + 0.5));
      float bars = modernKind || marquise ? 0.0 : tall > 0.5 ? 2.0 + step(0.5, fract(seed * 7.3)) : sash ? 2.0 : 1.0;
      float transom = !modernKind && !marquise && 2.0 * unit.y > 2.35 ? 0.20 : 0.0;
      float kick = marquise ? min(0.95, 0.84 * unit.y) : tall > 0.5 && !modernKind ? 0.46 : 0.0;
      vec4 kind = vec4(leaves, bars, transom, modernKind ? 0.80 : 1.0);
      vec2 sashMask = bldSashMask(q, unit, kind, kick, footprint);
      // Chamfers: the members stand proud of the glass.
      vec2 bevel = vec2(0.0);
      if (fine < 0.022) {
        float e = max(0.007, 1.2 * fine);
        bevel = -0.55 * (1.0 - smoothstep(0.012, 0.022, fine)) * vec2(
          bldSashMask(q + vec2(e, 0.0), unit, kind, kick, footprint).y -
            bldSashMask(q - vec2(e, 0.0), unit, kind, kick, footprint).y,
          bldSashMask(q + vec2(0.0, e), unit, kind, kick, footprint).y -
            bldSashMask(q - vec2(0.0, e), unit, kind, kick, footprint).y);
      }
      frame *= 1.0 - 0.20 * (sashMask.x - sashMask.y);

      vec3 sunView = (viewMatrix * vec4(uBldGlazeSunDir, 0.0)).xyz;
      vec3 gSun = vec3(dot(sunView, gAlong), dot(sunView, gUp), dot(sunView, gOut));
      if (uBldGlazeSunIntensity < 0.3) gSun.z = -1.0;
      float litRoom = step(bldRoomThreshold(uBldHour, false), randomness);
      vec3 warm = vec3(1.0, 0.60 + randomness * 0.15, 0.29 + randomness * 0.22) * (0.58 + 0.68 * randomness);
      if (fract(randomness * 37.0) < 0.12) warm = vec3(0.46, 0.60, 0.95) * 0.50;
      vec3 paintTone = bldGlazePaint(id);
      vec3 room = paintTone * 0.17;
      vec3 roomGlow = paintTone * 0.80;
      if (near > 0.0) {
        float day, lamp;
        vec3 surface = bldGlazeRoom(q, gEye, unit, width, id, gSun, tall, day, lamp);
        room = mix(room, surface * day, near);
        roomGlow = mix(roomGlow, surface * (0.30 + 1.9 * lamp), near);
      }
      float pass = 0.0;
      vec4 curtain = vec4(0.0);
      if (mode == 3) {
        float h = bldHash(vec2(id, 5.5));
        if (modernKind) {
          vec3 cloth = h < 0.4 ? vec3(0.84, 0.80, 0.70) : h < 0.7 ? vec3(0.66, 0.66, 0.64) : vec3(0.58, 0.50, 0.40);
          float folds = 1.0 - smoothstep(0.03, 0.07, footprint.x);
          curtain = vec4(cloth * (0.80 + 0.20 * folds * sin(q.x * 52.0 + 3.0 * sin(q.x * 8.0 + id))), 1.0);
          pass = 0.30;
        } else {
          // Panelled timber leaves folded shut behind the sashes.
          vec3 timber = h < 0.45 ? vec3(0.80, 0.78, 0.71) : h < 0.75 ? vec3(0.66, 0.70, 0.64) : vec3(0.42, 0.30, 0.20);
          float halfLeaf = 0.5 * unit.x;
          float third = 2.0 * unit.y / 3.0;
          float sunk = bldBox(vec2(abs(q.x) - halfLeaf, (fract((q.y + unit.y) / third) - 0.5) * third),
            max(vec2(halfLeaf - 0.07, 0.5 * third - 0.07), vec2(0.01)), footprint);
          curtain = vec4(timber * (0.95 - 0.11 * sunk) * (1.0 - 0.5 * bldLine(q.x, 0.005, footprint.x)), 1.0);
          pass = 0.03;
        }
      } else {
        curtain = bldGlazeCurtain(q, unit, fract(pick * 17.3 + vary * 3.1), id, modernKind, footprint, pass);
      }
      vec3 behind = mix(room, curtain.rgb * 0.82, curtain.a);
      vec3 glow = mix(roomGlow, curtain.rgb * pass, curtain.a) * warm * litRoom;

      vec2 coverSlope = vec2(0.0);
      float inUnit = bldBox(q, unit, footprint);
      if (mode == 1) {
        float drop = lively ? mix(0.12, 0.50, fract(vary * 7.31)) :
          vary < 0.32 ? 1.0 : mix(0.16, 0.84, fract(vary * 7.31));
        float bottom = unit.y - drop * 2.0 * unit.y;
        float region = inUnit * bldLess(bottom, q.y, footprint.y);
        float tint = fract(seed * 13.7 + 0.31);
        vec3 slat = tint < (modernKind ? 0.56 : 0.50) ? vec3(0.84, 0.84, 0.81) :
          modernKind && tint < 0.72 ? vec3(0.74, 0.70, 0.60) : slattedColor;
        const float pitch = 0.055;
        float course = (q.y - bottom) / pitch;
        float resolved = bldVisibility(footprint.y / pitch, 0.5);
        float joint = bldFineRepeat(course, 0.07, footprint.y / pitch, 0.5);
        slat *= (1.0 - 0.42 * joint) * (0.965 + 0.07 * bldHash(vec2(floor(course), id)));
        float bar = bldLine(q.y - bottom - 0.024, 0.024, footprint.y);
        slat = mix(slat, slat * 0.82, bar);
        coverSlope.y = (fract(course) - 0.5) * 0.9 * resolved * (1.0 - bar);
        // The blind hangs proud of the glass and shades a strip below it.
        behind *= 1.0 - 0.5 * (1.0 - region) * bldLine(q.y - bottom + 0.035, 0.035, footprint.y + 0.02);
        // Guides run the whole height either side.
        sashMask.x = max(sashMask.x, bldLess(unit.x - 0.030, abs(q.x), footprint.x));
        dressCover = region;
        dressColor = slat;
        // A lit room shows through the slots near the foot of the blind.
        dressLeak = warm * litRoom * region * joint * 0.9 * (1.0 - smoothstep(0.0, 0.50, q.y - bottom));
      }
      if (leafCover > 0.0) {
        float region = inUnit * (leafCover > 0.75 ? 1.0 : bldLess(q.x, 0.0, footprint.x));
        vec3 timber = slattedColor;
        float halfLeaf = 0.5 * unit.x;
        float field = bldBox(vec2(abs(q.x) - halfLeaf, q.y),
          max(vec2(halfLeaf - 0.055, unit.y - 0.07), vec2(0.01)), footprint);
        field *= 1.0 - bldLine(q.y + 0.16 * unit.y, 0.034, footprint.y) * step(1.25, 2.0 * unit.y);
        if (farm || regionalHome == 1 || regionalHome == 3) {
          timber *= 1.0 - 0.30 * bldFineRepeat(q.x / 0.115, 0.035, footprint.x / 0.115, 0.4);
          timber *= 1.0 + 0.10 * bldLine(abs(q.y) - 0.55 * unit.y, 0.045, footprint.y);
        } else {
          const float pitch = 0.042;
          float course = q.y / pitch;
          float slit = field * bldFineRepeat(course, 0.11, footprint.y / pitch, 0.5);
          timber *= 1.0 - 0.50 * slit;
          // Lamplight escapes between the louvres.
          dressLeak = warm * litRoom * region * slit * 0.55;
          coverSlope.y = (0.25 - fract(course)) * 0.8 * bldVisibility(footprint.y / pitch, 0.5) * field;
        }
        timber *= 1.0 - 0.55 * bldLine(q.x, 0.005, footprint.x);
        float hinge = bldLine(abs(q.x) - unit.x + 0.05, 0.05, footprint.x) *
          bldLine(abs(q.y) - 0.62 * unit.y, 0.018, footprint.y);
        dressColor = mix(timber, vec3(0.05, 0.05, 0.055), hinge * 0.8);
        dressCover = region;
      }

      // Every pane leans and bows a little differently.
      float leafWidth = 2.0 * unit.x / leaves;
      float leafIndex = clamp(floor((q.x + unit.x) / leafWidth), 0.0, leaves - 1.0);
      vec2 paneId = vec2(column * 7.0 + leafIndex, row * 3.0 + step(0.0, q.y));
      vec2 glassSlope = (vec2(bldHash(paneId + seed * 61.0), bldHash(paneId.yx + seed * 23.0 + 5.0)) - 0.5) * 0.028;
      glassSlope += (bldHash(paneId + seed * 3.0 + 9.0) - 0.5) * (modernKind ? 0.050 : 0.022) *
        (q - vec2(-unit.x + (leafIndex + 0.5) * leafWidth, 0.0)) / vec2(0.5 * leafWidth, unit.y);
      if (!modernKind) glassSlope += 0.0022 * near *
        vec2(sin(q.y * 23.0 + q.x * 7.0 + seed * 40.0), cos(q.x * 19.0 - q.y * 5.0 + seed * 17.0));

      muntin = sashMask.x;
      glazing = behind;
      roller = 0.0;
      dressGlow = glow;
      dressSlope = (glassSlope * (1.0 - sashMask.x) * (1.0 - dressCover) + bevel * (1.0 - dressCover) +
        coverSlope * dressCover) * aperture;
      bldGlazeSheen = max(sashMask.x, dressCover) * aperture;
      dressOwned = 1.0;
    }
    // Street doors and shopfronts own their whole opening: the leaf or the
    // shopfront stands at the back of a reveal, with its jambs, soffit and
    // threshold, and a shop is seen through its glass.
    if ((shop || entry) && !arcade && !dryStoneSchist && !farm && !church && aperture > 0.0) {
      vec3 gUp = viewMatrix[1].xyz;
      vec3 gOut = normalize(vBldOut);
      vec3 gAlong = normalize(cross(gUp, gOut));
      float gRange2 = max(dot(vBldEye, vBldEye), 1e-4);
      vec3 gEye = vec3(dot(vBldEye, gAlong), dot(vBldEye, gUp), dot(vBldEye, gOut)) * inversesqrt(gRange2);
      vec3 sunView = (viewMatrix * vec4(uBldGlazeSunDir, 0.0)).xyz;
      vec3 gSun = vec3(dot(sunView, gAlong), dot(sunView, gUp), dot(sunView, gOut));
      float gDirect = smoothstep(0.05, 0.38, gSun.z) * clamp(uBldGlazeSunIntensity, 0.0, 1.0);
      vec2 gOpen = halfSize * baySize;
      float near = 1.0 - smoothstep(0.035, 0.07, max(footprint.x, footprint.y));
      float fid = column * 13.0 + seed * 101.0 + 7.0;
      float fh = bldHash(vec2(fid, 3.3));
      // The backing pane of a physical reveal is already set back.
      float sunk = (shop ? mix(0.09, 0.15, fh) : mix(0.17, 0.27, fh)) *
        float((profileWord & ${RELIEF_BACK}) == 0) * (1.0 - smoothstep(3600.0, 8100.0, gRange2));
      vec2 pc = center * baySize;
      vec2 travel = -gEye.xy * (sunk / max(0.27, gEye.z));
      vec2 q = pc + travel;
      vec2 over = abs(q) - gOpen;
      float inside = bldLess(over.x, 0.0, footprint.x) * bldLess(over.y, 0.0, footprint.y);
      // The return the ray meets first: a jamb, the soffit or the threshold.
      vec2 toward = vec2(q.x < 0.0 ? -1.0 : 1.0, q.y < 0.0 ? -1.0 : 1.0);
      vec2 reach = (gOpen - toward * pc) / max(toward * travel, vec2(1e-4));
      float tx = over.x > 0.0 ? reach.x : 2.0;
      float ty = over.y > 0.0 ? reach.y : 2.0;
      vec3 stone = surroundStone * 0.93;
      vec3 returns = tx < ty ? stone * (0.50 + 0.55 * gDirect * max(0.0, -toward.x * gSun.x)) :
        toward.y > 0.0 ? stone * 0.36 : mix(stone, vec3(0.60, 0.58, 0.53), 0.6) * (0.74 + 0.22 * gDirect);
      returns *= 1.0 - 0.30 * clamp(min(tx, ty), 0.0, 1.0);
      // Sunlight reaches the recessed plane past the head and the jambs.
      vec2 sunAt = q + gSun.xy * (sunk / max(0.21, gSun.z));
      float sunOpen = bldLess(abs(sunAt.x), gOpen.x, footprint.x + 0.03) *
        bldLess(sunAt.y, gOpen.y, footprint.y + 0.03);
      float shade = (1.0 - 0.70 * gDirect * (1.0 - sunOpen)) *
        (1.0 - 1.3 * sunk * exp(-max(0.0, min(-over.x, gOpen.y - q.y)) / 0.07));

      vec2 p = q + gOpen;
      vec3 members = vec3(0.0);
      vec3 behind = vec3(0.0);
      vec3 glow = vec3(0.0);
      vec2 tilt = vec2(0.0);
      float glass = 0.0;
      if (entry) {
        vec4 door = bldGlazeDoor(p, 2.0 * gOpen, fid, modernKind, frame, footprint, tilt);
        members = door.rgb;
        glass = door.a;
        #ifdef BLD_HERO_OPENINGS
          // Built leaves stand in front; the pane is the fanlight glass.
          if ((profileWord & ${RICH_REVEAL_FRONT | RELIEF_BACK}) == ${RICH_REVEAL_FRONT | RELIEF_BACK}) glass = 1.0;
        #endif
        // A stair hall: dim by day, lit behind some doors at night.
        behind = modernKind ? mix(vec3(0.20, 0.19, 0.17), vec3(0.055, 0.055, 0.06),
          smoothstep(0.0, 1.3 * gOpen.y, p.y)) : vec3(0.058, 0.052, 0.046);
        glow = vec3(1.0, 0.74, 0.46) * (modernKind ? 0.55 : 0.42) * step(0.42, bldHash(vec2(fid, 21.0))) * uNight;
      } else {
        float riserH = food ? mix(0.55, 0.85, fh) : mix(0.30, 0.62, bldHash(vec2(fid, 12.1)));
        vec4 parts = bldGlazeShop(p, 2.0 * gOpen, fid, riserH, footprint);
        vec3 tone = modernKind ? (fh < 0.5 ? vec3(0.13, 0.14, 0.15) : fh < 0.8 ? vec3(0.55, 0.56, 0.56) :
          vec3(0.80, 0.80, 0.78)) : bldGlazeShopTone(fid, frame);
        float hr = bldHash(vec2(fid, 17.9));
        vec3 riser = hr < 0.40 ? tone * 0.90 : hr < 0.72 ? vec3(0.58, 0.565, 0.52) : vec3(0.17, 0.175, 0.18);
        // A window board caps the riser.
        riser = mix(riser, tone * 1.18 + 0.02, bldLine(p.y - riserH + 0.022, 0.022, footprint.y));
        members = mix(mix(tone, riser, parts.y), vec3(0.72, 0.70, 0.64), parts.w);
        glass = 1.0 - parts.x;
        float open = bldShopOpen(randomness, hotel, food);
        // A folding gate guards some closed shops that have no shutter.
        float gate = step(0.72, randomness) * (1.0 - open) * (1.0 - roller) * glass * max(
          bldFineRepeat((q.x + q.y) / 0.14, 0.055, (footprint.x + footprint.y) / 0.14, 0.5),
          bldFineRepeat((q.x - q.y) / 0.14, 0.055, (footprint.x + footprint.y) / 0.14, 0.5));
        members = mix(members, vec3(0.085, 0.088, 0.092), gate);
        glass *= 1.0 - gate;
        #ifdef BLD_HERO_OPENINGS
          // A built shopfront brings its own frame, bars and riser.
          if ((profileWord & ${RICH_REVEAL_FRONT | RELIEF_BACK}) == ${RICH_REVEAL_FRONT | RELIEF_BACK}) glass = 1.0;
        #endif
        vec3 store = vec3(0.30, 0.26, 0.21);
        float deep = 2.5;
        if (near > 0.0) {
          float reached;
          vec3 seen = bldGlazeStore(q, gEye, gOpen, fid, hotel ? 2 : food ? 1 : 0, riserH, parts.z, reached);
          store = mix(store, seen, near);
          deep = mix(deep, reached, near);
        }
        // By day a shop is dimmer than the street: the glass mostly mirrors it.
        behind = store * mix(0.52, 0.10, smoothstep(0.3, 5.0, deep)) * mix(0.55, 1.0, open);
        float temperature = smoothstep(0.37, 0.72, fract(11.0 * randomness));
        vec3 lamps = food ? mix(vec3(1.0, 0.52, 0.24), vec3(1.0, 0.66, 0.38), temperature) :
          mix(vec3(1.0, 0.70, 0.44), vec3(0.96, 0.90, 0.80), temperature);
        glow = store * lamps * mix(1.5, 1.0, smoothstep(0.3, 1.2, deep)) *
          (0.11 * open * (1.0 - uNight) + 0.85 * shopLight * uNight);
        // Every pane of a shopfront leans its own way.
        vec2 paneId = vec2(fid, step(0.5, parts.z) + 2.0 * step(gOpen.x, p.x));
        tilt = (vec2(bldHash(paneId), bldHash(paneId + 5.0)) - 0.5) * 0.022 * glass;
        if (roller > 0.0) {
          // A closed shop: the steel shutter runs between its guides.
          const float pitch = 0.075;
          float course = p.y / pitch;
          vec3 slat = hr < 0.5 ? vec3(0.50, 0.51, 0.52) : hr < 0.8 ? tone * 0.8 + 0.05 : vec3(0.72, 0.71, 0.66);
          slat *= (1.0 - 0.40 * bldFineRepeat(course, 0.09, footprint.y / pitch, 0.5)) *
            (0.95 + 0.10 * bldHash(vec2(floor(course), fid)));
          slat *= 1.0 - 0.30 * max(bldLess(gOpen.x - 0.05, abs(q.x), footprint.x), bldLess(p.y, 0.09, footprint.y));
          tilt = mix(tilt, vec2(0.0, (fract(course) - 0.5) * 0.8 * bldVisibility(footprint.y / pitch, 0.5)), roller);
          dressCover = roller * inside;
          dressColor = slat * shade;
        }
      }
      glazing = mix(returns, mix(members, behind, glass) * shade, inside);
      muntin = 0.0;
      grille = 0.0;
      roller = 0.0;
      inset = aperture;
      dressGlass = glass * inside;
      dressGlow = glow;
      dressSlope = tilt * near * inside * aperture;
      bldGlazeSheen = max((1.0 - glass) * inside, dressCover) * aperture;
      dressOwned = 1.0;
    }
    // A sign board over the shopfront, in its joinery colour, takes the room
    // the storey leaves above the opening.
    if (signBoard) {
      vec2 gOpen = halfSize * baySize;
      float tall = min(headroom + 0.05 - 2.0 * gOpen.y, 0.40);
      if (tall > 0.15) {
        float fid = column * 13.0 + seed * 101.0 + 7.0;
        vec3 tone = bldGlazeShopTone(fid, frame * 0.72);
        vec2 at = vec2(center.x * baySize.x, center.y * baySize.y - gOpen.y - 0.035 - 0.5 * tall);
        vec2 ext = vec2(min(gOpen.x + 0.12, 0.5 * baySize.x - 0.04), 0.5 * tall);
        float board = bldBox(at, ext, footprint) * clearance;
        // A sunk field inside a raised border, some with a fine gilt line.
        float field = bldBox(at, ext - vec2(0.050, 0.045), footprint);
        float gilt = (field - bldBox(at, ext - vec2(0.062, 0.057), footprint)) * step(0.5, bldHash(vec2(fid, 31.0)));
        vec3 lettered = mix(mix(tone * 1.12 + 0.012, tone * 0.84, field), vec3(0.72, 0.62, 0.36), gilt);
        lettered *= 0.88 + 0.22 * smoothstep(-ext.y, ext.y, at.y);
        // The board stands proud of the wall and shades a strip below it.
        float under = bldBox(at + vec2(0.0, ext.y + 0.028), vec2(ext.x, 0.028), footprint + 0.02) * (1.0 - board) * clearance;
        paint = mix(paint * (1.0 - 0.32 * under), lettered * 0.95, board);
        surroundStone = mix(surroundStone * (1.0 - 0.32 * under), lettered, board);
        bldGlazeSheen = max(bldGlazeSheen, 0.8 * board);
      }
    }
  }
#endif
`;
}

// After the legacy roller is laid over the opening.
export const glazingCover = /* glsl */ `
  #ifdef BLD_GLAZING
    opening = mix(opening, dressColor, dressCover);
  #endif
`;

// After the glazing weight of the opening is known.
export const glazingWeight = /* glsl */ `
  #ifdef BLD_GLAZING
    if (dressGlass >= 0.0) result.glazing = aperture * dressGlass;
    result.glazing *= 1.0 - dressCover;
    if (dressOwned > 0.5) bldGlazeSlope = dressSlope * visibility;
    else {
      vec2 leaf = vec2(step(0.0, center.x), step(halfSize.y * 0.28, center.y));
      vec2 paneId = vec2(column * 2.0 + leaf.x, row * 2.0 + leaf.y);
      bldGlazeSlope = (vec2(bldHash(paneId + seed * 61.0), bldHash(paneId.yx + seed * 23.0 + 5.0)) - 0.5) *
        0.034 * result.glazing * visibility;
    }
    bldGlazeSheen *= visibility;
  #endif
`;

// After the flat night glow of a room is set.
export const glazingNight = /* glsl */ `
    #ifdef BLD_GLAZING
      if (dressOwned > 0.5) result.emission = (dressGlow * result.glazing + dressLeak) * uNight;
    #endif
`;

// After the night glow of rooms and shops: doors and shopfronts light themselves.
export const glazingFront = /* glsl */ `
  #ifdef BLD_GLAZING
    if (dressGlass >= 0.0) result.emission = dressGlow * result.glazing + dressLeak;
  #endif
`;

// After roughnessmap_fragment: painted timber, PVC and aluminium are satin.
export const glazingRoughness = /* glsl */ `
#ifdef BLD_GLAZING
  roughnessFactor = mix(roughnessFactor, 0.48, clamp(bldGlazeSheen, 0.0, 1.0));
#endif
`;
