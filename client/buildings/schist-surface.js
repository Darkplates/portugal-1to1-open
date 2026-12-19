// The same thin, overlapping stone vocabulary is used at different scales on
// roofs and walls. Both use metric UVs and settle to the base colour at distance.
export const schistSurfaceGLSL = `
float bldVillageStone(vec2 metres, vec2 footprint, vec2 slabSize, float seed, bool roof) {
  vec2 p = metres / slabSize;
  vec2 px = footprint / slabSize;
  float visible = bldVisibility(max(px.x, px.y + px.x * 0.19), 0.65);
  if (visible <= 0.0) return 1.0;

  // Two uneven courses per band, with horizontally chipped bed joints.
  float course = p.y + 0.10 * sin(p.x * 2.37 + seed) + 0.056 * sin(p.x * 7.19 - seed);
  float band = floor(course * 0.5);
  float split = mix(0.64, 1.36, bldHash(vec2(band, seed)));
  float row = band * 2.0 + step(split, course - band * 2.0);
  float lap = max(bldFineRepeat(course * 0.5, 0.030, px.y * 0.58, 0.40),
    bldFineLine(course - band * 2.0 - split, 0.061, px.y + px.x * 0.19));
  float width = mix(0.68, 1.41, bldHash(vec2(seed + 12.0, row)));
  float along = p.x / width + bldHash(vec2(row, seed + 22.0));
  float edge = along + 0.063 * sin(p.y * 9.0 + row);
  float joint = bldFineRepeat(edge, roof ? 0.026 : 0.046, px.x / width + px.y * 0.18, 0.43);
  float face = bldHash(vec2(floor(edge) + seed, row));
  float cleft = sin(p.y * 18.4 + 0.8 * sin(p.x * 4.1 + face * 7.0));
  float grain = cleft * bldVisibility(max(px.y * 2.9, px.x * 0.68));
  float tone = mix(0.83, 1.22, face) + (roof ? 0.038 : 0.072) * grain;
  return mix(1.0, mix(tone, roof ? 0.68 : 0.47, max(lap, joint * (roof ? 0.60 : 0.92))), visible);
}
`;
