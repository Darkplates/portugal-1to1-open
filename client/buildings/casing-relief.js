// Painted stone work shaded as relief on the High and Ultra glazing tier:
// stepped architraves, projecting sills, heads and balcony slabs, and the
// horizontal courses of a wall. The steps tilt the lit normal, and their cast
// and contact shade scale the direct and the sky light separately, so they
// answer the real sun and sky instead of a painted shadow. Everything
// compiles only under BLD_GLAZING, so Low and Medium keep their shader text.

export const casingReliefGLSL = /* glsl */ `
#ifdef BLD_GLAZING
// Normal tilt along the wall and up it, as for the glazing.
vec2 bldReliefSlope = vec2(0.0);
// Share of the direct and of the sky light that reaches the pixel.
float bldReliefDirect = 1.0;
float bldReliefSky = 1.0;

// Sun in wall space: xy is the shadow offset per metre of projection, z the
// share of direct sun the wall receives (0 for a wall in its own shade).
vec3 bldReliefSun() {
  vec3 up = viewMatrix[1].xyz;
  vec3 wallOut = normalize(vBldOut);
  vec3 along = normalize(cross(up, wallOut));
  vec3 sun = (viewMatrix * vec4(uBldGlazeSunDir, 0.0)).xyz;
  vec3 s = vec3(dot(sun, along), dot(sun, up), dot(sun, wallOut));
  vec2 offset = s.xy / max(s.z, 0.2);
  offset *= min(1.0, 2.5 / max(length(offset), 1e-4));
  return vec3(offset, smoothstep(0.03, 0.12, s.z) * smoothstep(0.0, 0.06, s.y));
}

// Where a block between centre +- extent standing proj metres proud shadows
// the wall: the box swept along the sun ray, bounding the corner cut.
float bldReliefCast(vec2 p, vec2 centre, vec2 extent, float proj, vec2 offset, vec2 fp) {
  vec2 sweep = offset * proj * 0.5;
  return bldBox(p - centre + sweep, extent + abs(sweep), fp) * (1.0 - bldBox(p - centre, extent, fp));
}

// Profile of a projecting block across its height t (0 bottom, 1 top): the
// top wash faces the sky, the lower arris rolls under toward the street.
float bldReliefRoll(float t, float dt) {
  return 0.8 * smoothstep(0.62 - dt, 0.86 + dt, t) - 0.65 * (1.0 - smoothstep(0.1 - dt, 0.32 + dt, t));
}

// A horizontal course from bottom to top, proj metres proud of the wall.
void bldReliefCourse(float v, float bottom, float top, float proj, float fy, vec3 sun, float weight) {
  float h = top - bottom;
  float detail = weight * (1.0 - smoothstep(0.2, 0.45, fy / h));
  float band = bldLine(v - 0.5 * (top + bottom), 0.5 * h, fy);
  bldReliefSlope.y += band * detail * bldReliefRoll((v - bottom) / h, fy / h);
  float reach = sun.y * proj;
  float shadowed = bldLine(v - bottom + 0.5 * reach, 0.5 * reach, fy) * bldLess(v, bottom, fy);
  bldReliefDirect *= 1.0 - 0.92 * weight * sun.z * shadowed;
  float gap = max(bottom - v, 0.0);
  bldReliefSky *= 1.0 - weight * bldLess(v, bottom, fy) * (0.3 * exp(-gap / (0.3 * proj + 0.02)) +
    0.25 * band * (1.0 - smoothstep(0.0, 0.25, (v - bottom) / h)));
}

// The eave cornice and the course over the street storey. Lime-washed
// fronts paint over both bands, so they keep only a trace of them.
void bldReliefCourses(float v, float roofline, float ground, float corniceHalf, float fy, float lime) {
  vec3 sun = bldReliefSun();
  float cornice = roofline - 0.21;
  float weight = 1.0 - 0.85 * lime;
  bldReliefCourse(v, cornice - corniceHalf, cornice + corniceHalf, 0.2, fy, sun, weight);
  if (ground < roofline - 0.5) bldReliefCourse(v, ground - 0.065, ground + 0.065, 0.06, fy, sun, 0.7 * weight);
}

// One window bay. q, open and ring are in metres from the opening centre;
// masks are the casing, the aperture, the sill and whatever lies in front
// (shutter leaves, railing). sill is the sill's presence, already faded with
// distance; cap is the lintel cornice (height of its centre over the opening,
// half width, half height; zero for the top of the surround); slab is the
// balcony slab (depth of its centre under the opening, half width, half
// height, presence).
vec3 bldReliefWindow(vec3 color, vec2 q, vec2 open, vec2 ring, vec2 bay, vec2 fp, vec4 masks, float sill,
    vec3 cap, vec4 slab, bool cut, float seed, float weather, float visibility) {
  vec3 sun = bldReliefSun();
  float fine = max(fp.x, fp.y);
  float free = 1.0 - masks.w;
  float stone = masks.x * (1.0 - masks.y) * (1.0 - masks.z);
  float wall = (1.0 - masks.x) * (1.0 - masks.y) * (1.0 - masks.z);
  vec2 outer = open + ring;
  vec2 slope = vec2(0.0);
  float sky = 1.0;

  // Architrave mitred at the corners: inner fillet, flat face, outer bead.
  vec2 across = (abs(q) - open) / max(ring, vec2(0.005));
  bool jamb = across.x > across.y;
  float s = clamp(max(across.x, across.y), 0.0, 1.0);
  vec2 dir = jamb ? vec2(sign(q.x), 0.0) : vec2(0.0, sign(q.y));
  float ds = fine / max(jamb ? ring.x : ring.y, 0.005);
  float detail = (1.0 - smoothstep(0.1, 0.28, ds)) * stone * free;
  bool head = !jamb && q.y > 0.0 && ring.y > 0.07;
  float fillet = 1.0 - smoothstep(0.14 - ds, 0.14 + ds, s);
  float bead = smoothstep(0.66 - ds, 0.66 + ds, s);
  float tilt = -0.55 * fillet + 0.06 * (1.0 - fillet) * (1.0 - bead) +
    0.85 * bead * clamp((s - 0.83) / 0.17, -1.0, 1.0);
  slope += dir * tilt * detail;
  // The quirk behind the fillet holds shade.
  sky *= 1.0 - 0.32 * detail * bldLine(s - 0.14, 0.03, ds);

  // Dressed stone: jamb courses, a keystone in the head, one tone per stone.
  if (cut) {
    float courses = max(1.0, floor(open.y / 0.21 + 0.5));
    float scale = courses / (2.0 * open.y);
    float course = (q.y + open.y) * scale;
    float key = 0.07 + 0.035 * clamp((q.y - open.y) / ring.y, 0.0, 1.0);
    float keyStone = head ? bldLess(abs(q.x), key, fp.x) : 0.0;
    float joint = jamb && q.y < open.y ? bldFineRepeat(course, 0.0035 * scale, fp.y * scale) :
      bldFineLine(q.y - open.y, 0.0035, fp.y) * bldLess(open.x, abs(q.x), fp.x);
    joint = max(joint, head ? bldFineLine(abs(q.x) - key, 0.0035, fp.x) : 0.0);
    float id = jamb ? floor(min(course, courses - 0.5)) + 3.0 * step(0.0, q.x) : 11.0;
    float tone = mix(0.93 + 0.12 * bldHash(vec2(id, seed * 37.0)), 1.05, keyStone);
    color *= mix(1.0, tone * (1.0 - 0.42 * joint), stone * free);
    sky *= 1.0 - 0.4 * joint * stone;
    slope.x += sign(q.x) * 0.7 * keyStone * bldLine(abs(q.x) - key + 0.012, 0.012, fp.x) * detail;
  }

  // Sill: bright wash, front face, drip under it and a contact shade below.
  vec2 sillHalf = vec2(open.x + 0.058 * bay.x, 0.015 * bay.y);
  vec2 sillCentre = vec2(0.0, -open.y - 0.017 * bay.y);
  float onSill = masks.z * free;
  float sillDetail = 1.0 - smoothstep(0.2, 0.45, fp.y / sillHalf.y);
  float sillT = (q.y - sillCentre.y + sillHalf.y) / (2.0 * sillHalf.y);
  slope.y += onSill * sillDetail * (bldReliefRoll(sillT, fp.y / sillHalf.y) + 0.3);
  float under = max(sillCentre.y - sillHalf.y - q.y, 0.0);
  float contact = sill * bldLine(q.x, sillHalf.x, fp.x) * step(q.y, sillCentre.y) * exp(-under / 0.045) * wall;
  sky *= 1.0 - 0.5 * contact - 0.25 * onSill * sillDetail * (1.0 - smoothstep(0.0, 0.3, sillT));
  color *= 1.0 - (0.05 + 0.18 * weather) * contact;

  // Cast sun: surround 3 cm proud, sill 6 cm, head 4 cm, a balcony slab 22 cm.
  float shade = bldReliefCast(q, vec2(0.0), outer, 0.03, sun.xy, fp) * wall;
  shade = max(shade, sill * bldReliefCast(q, sillCentre, sillHalf, 0.06, sun.xy, fp) * (1.0 - masks.z));
  // Lintel cornice: lit wash, shaded soffit, and the deepest shadow of the bay.
  float onCap = 0.0;
  if (cap.z > 0.0 || ring.y > 0.07) {
    if (cap.z <= 0.0) cap = vec3(0.75 * ring.y, outer.x, 0.25 * ring.y);
    vec2 capCentre = vec2(0.0, open.y + cap.x);
    onCap = bldBox(q - capCentre, cap.yz, fp) * (1.0 - masks.y) * free;
    float capT = (q.y - capCentre.y + cap.z) / (2.0 * cap.z);
    float capDetail = 1.0 - smoothstep(0.2, 0.45, fp.y / cap.z);
    slope = mix(slope, vec2(0.0, capDetail * bldReliefRoll(capT, fp.y / cap.z)), onCap);
    sky *= 1.0 - 0.3 * onCap * capDetail * (1.0 - smoothstep(0.0, 0.3, capT));
    shade = max(shade, bldReliefCast(q, capCentre, cap.yz, 0.07, sun.xy, fp) * (1.0 - masks.y));
    float gap = max(capCentre.y - cap.z - q.y, 0.0);
    sky *= 1.0 - 0.5 * bldLine(q.x, cap.y, fp.x) * step(q.y, capCentre.y) * exp(-gap / 0.05) * (1.0 - onCap) * (1.0 - masks.y);
  }
  float onSlab = 0.0;
  if (slab.w > 0.0) {
    vec2 slabCentre = vec2(0.0, -open.y - slab.x);
    onSlab = bldBox(q - slabCentre, slab.yz, fp);
    float slabT = (q.y - slabCentre.y + slab.z) / (2.0 * slab.z);
    float slabDetail = (1.0 - smoothstep(0.2, 0.45, fp.y / slab.z)) * onSlab * free;
    slope.y += slabDetail * bldReliefRoll(slabT, fp.y / slab.z);
    shade = max(shade, bldReliefCast(q, slabCentre, slab.yz, 0.22, sun.xy, fp) * (1.0 - masks.y));
    float below = max(slabCentre.y - slab.z - q.y, 0.0);
    sky *= 1.0 - 0.45 * exp(-below / 0.09) * bldLine(q.x, slab.y, fp.x) * step(q.y, slabCentre.y) * (1.0 - onSlab) -
      0.3 * slabDetail * (1.0 - smoothstep(0.0, 0.35, slabT));
  }

  float cover = clamp(max(max(masks.x, masks.z), max(onSlab, onCap)), 0.0, 1.0);
  bldReliefSlope = bldReliefSlope * (1.0 - visibility * cover) + visibility * slope;
  bldReliefDirect *= 1.0 - 0.92 * visibility * sun.z * clamp(shade, 0.0, 1.0);
  bldReliefSky *= mix(1.0, max(sky, 0.0), visibility);
  return color;
}

vec3 bldReliefNormal(vec3 normal) {
  if (dot(bldReliefSlope, bldReliefSlope) < 1e-9) return normal;
  vec3 tangent = cross(viewMatrix[1].xyz, normal);
  float lengthSquared = dot(tangent, tangent);
  if (lengthSquared < 1e-4) return normal;
  tangent *= inversesqrt(lengthSquared);
  return normalize(normal + tangent * bldReliefSlope.x + cross(normal, tangent) * bldReliefSlope.y);
}
#endif
`;

// After normal_fragment_maps.
export const casingReliefNormal = /* glsl */ `
#ifdef BLD_GLAZING
  normal = bldReliefNormal(normal);
#endif
`;

// After lights_fragment_end, once direct and sky light are both gathered.
export const casingReliefLights = /* glsl */ `
#ifdef BLD_GLAZING
  reflectedLight.directDiffuse *= bldReliefDirect;
  reflectedLight.directSpecular *= bldReliefDirect;
  reflectedLight.indirectDiffuse *= bldReliefSky;
#endif
`;
