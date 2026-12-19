export const retailGlassGLSL = `
// Fit whole bays to each facade run and align glazing to the structural floors.
// Cladding and window openings have metre-scale widths that survive aerial LOD.
vec3 bldRetailGlass(vec2 metres, vec2 footprint, vec3 tint, float width,
    float floorH, float groundH, float roofline, float seed, float hour, float night,
    out float glazing, out vec3 emission) {
  float span = width / max(1.0, floor(width / 3.4 + 0.5));
  float height = metres.y < groundH ? groundH : floorH;
  vec2 grid = bldRoomGrid(metres.x / span, metres.y, floorH, groundH);
  vec2 px = footprint / vec2(span, height);
  float lower = 1.0 - step(groundH, metres.y);
  float aboveGrade = bldLess(-metres.y, 0.0, footprint.y);
  float belowCap = bldLess(metres.y, roofline - 0.35, footprint.y);
  vec2 opening = vec2(0.35 + lower * 0.08, 0.30 + lower * 0.07);
  float horizontal = bldPeriodicLine(grid.x - 0.5, opening.x, px.x, 0.62);
  float vertical = bldPeriodicLine(grid.y - 0.55, opening.y, px.y, 0.62);
  glazing = horizontal * vertical * aboveGrade * belowCap;
  float frame = bldPeriodicLine(grid.x - 0.5, 0.022, px.x);
  float panel = bldPeriodicLine(grid.y, 0.010, px.y) * aboveGrade;
  float contrast = bldVisibility(max(px.x, px.y), 0.50);
  float room = bldRoomHash(floor(grid), seed, width, true);
  float variation = mix(0.5, room, contrast);
  emission = vec3(0.88, 0.67, 0.45) * step(bldRoomThreshold(hour, true), room) * glazing * night * contrast;
  vec3 clad = mix(vec3(0.53, 0.52, 0.48), vec3(0.63, 0.64, 0.63), variation);
  vec3 glass = mix(vec3(0.067, 0.092, 0.111), clamp(tint, vec3(0.03), vec3(0.48)), 0.20);
  glass *= 0.78 + 0.42 * variation;
  return mix(clad * (1.0 - 0.16 * panel), mix(glass, vec3(0.24, 0.26, 0.26), frame), glazing);
}
`;
