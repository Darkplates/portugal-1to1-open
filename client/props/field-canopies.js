// The strip is a conservative hull. Intersections below take place in metres
// in its row frame (along the hedge, up, across the hedge).
export const FIELD_HULL_HEIGHT = 1.30;
export const TEA_MODEL = 'island-camellia';

export const fieldCanopies = /* glsl */ `
  const float fieldMiss = 10000.0;
  const float headPitch = 0.235;
  const float headSector = 6.2831853 / 18.0;

  struct FieldHit {
    vec3 normal;
    float depth;
    float tint;
    float head;
  };

  float fieldEllipsoid(vec3 offset, vec3 ray, vec3 radius) {
    vec3 q = offset / radius, d = ray / radius;
    float a = dot(d, d), b = dot(q, d), c = dot(q, q) - 1.0;
    float disc = b * b - a * c;
    if (disc <= 0.0) return fieldMiss;
    float root = sqrt(disc);
    if (-b + root < 0.0) return fieldMiss;
    return max(0.0, (-b - root) / a);
  }

  void fieldSurface(inout FieldHit hit, vec3 start, vec3 ray, vec3 centre,
      vec3 radius, float tint, float head, float rowEdge) {
    float t = fieldEllipsoid(start - centre, ray, radius);
    if (t >= hit.depth || abs(start.x + t * ray.x - vFieldRow.x) > rowEdge) return;
    vec3 gradient = (start + t * ray - centre) / (radius * radius);
    hit = FieldHit(normalize(gradient + vec3(0.0, 0.00001, 0.0)), t, tint, head);
  }

  // Intersect a two-sided leaf card directly in the existing hull. The
  // pointed blade and folded midrib affect both the outline and lighting.
  void fieldLeaf(inout FieldHit hit, vec3 start, vec3 ray, vec3 centre,
      vec3 outward, float seed, float size, float edge) {
    vec3 n = normalize(outward + vec3(seed - 0.5, 0.48, 0.0));
    float facing = dot(ray, n);
    if (abs(facing) < 0.08) return;
    float t = dot(centre - start, n) / facing;
    if (t <= 0.0 || t >= hit.depth) return;
    vec3 point = start + ray * t;
    if (abs(point.x - vFieldRow.x) > edge) return;
    vec3 across = normalize(cross(n, vec3(seed - 0.5, 1.0, 0.3)));
    vec3 delta = (point - centre) / max(size, 0.001);
    float x = dot(delta, across), y = dot(delta, cross(across, n));
    if (abs(x) * 1.65 + y * y > 1.0) return;
    float rib = 1.0 - smoothstep(0.01, 0.045, abs(x));
    hit = FieldHit(normalize(n + across * (0.32 * sign(x) - x)),
      t, 0.32 + 0.59 * seed + 0.24 * rib, 0.0);
  }

  void fieldShrub(inout FieldHit hit, vec3 start, vec3 ray, float shrub,
      bool hydrangea, float nearDetail) {
    float seed = vFieldRow.y;
    float varied = islandFieldHash(vec3(shrub, seed, 7.0));
    float offset = islandFieldHash(vec3(shrub, seed, 3.0));
    float tint = islandFieldHash(vec3(shrub, seed, 13.0));
    float spacing = hydrangea ? 1.75 : 2.15;
    float height = vFieldSize.y, width = vFieldSize.x;
    vec3 centre = vec3((shrub + 0.5) * spacing + (offset - 0.5) * 0.29,
      mix(0.47, 0.57, varied) * height, (offset - 0.5) * 0.11 * width);
    vec3 radius = vec3(mix(1.02, 1.24, offset), mix(0.36, 0.50, varied) * height,
      mix(0.34, 0.44, offset) * width);
    if (hydrangea) {
      // Lower, wider basal foliage, with the old crown retained at distance.
      centre.y = mix(centre.y, 0.43 * height, nearDetail);
      radius.yz = mix(radius.yz, vec2(mix(0.43, 0.49, varied) * height, mix(0.31, 0.37, offset) * width), nearDetail);
    } else {
      float top = mix(0.75, 1.25, varied);
      centre.y = (top * 0.5 - 0.023) * height;
      radius = vec3(mix(1.12, 1.49, tint), top * 0.5 * height, mix(0.29, 0.46, offset) * width);
    }

    float edge = vFieldRow.z * 0.5 + 0.002;
    fieldSurface(hit, start, ray, centre, radius, tint, 0.0, edge);
    if (nearDetail <= 0.0) return;
    // Find the patch of the crown facing this ray. An expanded ellipsoid
    // admits rays outside the core so leaf clusters and heads can break its rim.
    vec3 shell = radius + 0.23 * nearDetail;
    float rim = fieldEllipsoid(start - centre, ray, shell);
    if (rim >= hit.depth) return;
    vec3 guide = (start + rim * ray - centre) / shell;
    // Aim the chart half way through the relief layer to keep grazing rays
    // centred on their candidate patch.
    guide += ray / shell * (0.12 * nearDetail);
    float angle = atan(guide.z, guide.y + 0.00001);
    // The four closest chart cells cover the central ray and the adjacent
    // leaf edges. Keep the wider stencil for the windbreak tufts.
    float sector = floor(angle / headSector + (hydrangea ? 0.5 : 0.0));
    float column = floor(guide.x * radius.x / headPitch + (hydrangea ? 0.5 : 0.0));
    for (int j = -1; j <= 1; j++) {
      if (hydrangea && j == 1) break;
      float ring = sector + float(j);
      float band = mod(ring, 18.0);
      for (int i = -1; i <= 1; i++) {
        if (hydrangea && i == 1) break;
        float along = column + float(i);
        float variedLeaf = islandFieldHash(vec3(along, band, shrub + seed));
        float variedHead = islandFieldHash(vec3(band, along, seed - shrub + 41.0));
        float x = (along + (hydrangea ? 0.10 + 0.80 * variedHead : 0.31 + 0.38 * variedHead + 0.30 * mod(band, 2.0))) * headPitch;
        if (abs(x) > radius.x * 0.96) continue;
        float theta = (ring + (hydrangea ? mix(0.08, 0.92, variedLeaf) : mix(0.24, 0.76, variedLeaf))) * headSector;
        float arc = sqrt(1.0 - (x / radius.x) * (x / radius.x));
        vec3 surface = vec3(x, cos(theta) * radius.y * arc, sin(theta) * radius.z * arc);
        vec3 outwards = normalize(surface / (radius * radius));
        vec3 spot = centre + surface;
        vec3 tuftRadius = vec3(mix(0.12, 0.23, variedHead), mix(0.073, 0.21, variedLeaf),
          mix(0.10, 0.20, variedLeaf)) * nearDetail;
        vec3 tuft = spot - outwards * mix(0.085, 0.052, variedLeaf);
        fieldSurface(hit, start, ray, tuft, tuftRadius, mix(tint, variedLeaf, 0.36), 0.0, edge);

        if (hydrangea && nearDetail > 0.01) {
          fieldLeaf(hit, start, ray, spot + outwards * (0.096 * nearDetail),
            outwards, variedHead, mix(0.085, 0.135, variedLeaf) * nearDetail, edge);
        }
        if (!hydrangea || uHydrangeaBloom <= 0.0) continue;
        float sunward = outwards.z * vFieldRow.w;
        float exposure = smoothstep(-0.67, 0.45, outwards.y + 0.29 * sunward);
        float cluster = islandFieldHash(vec3(floor(along / 3.0), floor(band / 2.0), seed + shrub));
        if (variedHead > mix(0.24, 0.85, exposure) * mix(0.34, 1.66, cluster) * smoothstep(0.0, 0.59, uHydrangeaBloom)) continue;
        // A 15–25 cm mophead grows just past the leafy surface, but stays
        // attached as the seasonal size and near detail taper.
        float r = mix(0.075, 0.125, variedLeaf) * mix(0.46, 1.0, uHydrangeaBloom);
        vec3 flower = spot + outwards * mix(-0.09, 0.105, nearDetail);
        flower.z = clamp(flower.z, r - width * 0.5, width * 0.5 - r);
        fieldSurface(hit, start, ray, flower, r * nearDetail * vec3(1.0, 0.92, 0.96),
          fract(tint + 0.37 * cluster + 0.17 * variedLeaf), 1.0, edge);
      }
    }
  }

  vec3 fieldFlowerColor(float tint) {
    if (tint < 0.56) return vec3(0.235, 0.37, 0.65);
    if (tint < 0.82) return vec3(0.47, 0.35, 0.67);
    if (tint < 0.92) return vec3(0.74, 0.40, 0.54);
    return vec3(0.78, 0.80, 0.77);
  }

  vec3 farHydrangea(vec3 leaf, vec3 hit, vec3 direction, float tint, float footprint) {
    float cap = 0.88 * smoothstep(-0.92, 0.13, direction.y + 0.31 * direction.z * vFieldRow.w);
    vec2 uv = vec2(hit.x, hit.z + hit.y * (direction.z < 0.0 ? -0.70 : 0.70)) * vec2(3.4, 3.2);
    uv.x += 0.5 * mod(floor(uv.y), 2.0);
    float seed = islandFieldHash(vec3(floor(uv), tint + vFieldRow.y));
    float distanceToCentre = length(fract(uv) - 0.5 + vec2(seed - 0.5, fract(seed * 7.0) - 0.5) * 0.55);
    float radius = mix(0.19, 0.454, uHydrangeaBloom) * mix(0.15, 1.08, seed);
    float aa = clamp(footprint * 0.85, 0.025, 0.16);
    float coverage = 1.0 - smoothstep(radius - aa, radius + aa, distanceToCentre);
    return mix(leaf, fieldFlowerColor(fract(tint + seed * 0.37)) * (0.86 + 0.14 * cos(distanceToCentre * 4.9)),
      coverage * smoothstep(0.0, 0.45, uHydrangeaBloom) * cap);
  }
`;
