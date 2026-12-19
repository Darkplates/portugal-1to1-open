// The rail joins the two sliding leaves. Narrower glazing bars divide the
// two columns and three or four rows without changing the aperture itself.
export const townSashGLSL = `
float bldTownSash(vec2 centre, vec2 span, vec2 px, vec2 baySize, bool eightPanes) {
  float vertical = bldOpeningLine(centre.x, 0.013 / baySize.x, px.x, span.x);
  float railY = eightPanes ? 0.0 : -span.y / 6.0;
  float rail = bldOpeningLine(centre.y - railY, 0.023 / baySize.y, px.y, span.y);
  float upperY = eightPanes ? span.y * 0.25 : span.y / 6.0;
  float upper = bldOpeningLine(centre.y - upperY, 0.011 / baySize.y, px.y, span.y);
  float lower = eightPanes ? bldOpeningLine(centre.y + span.y * 0.25, 0.011 / baySize.y, px.y, span.y) : 0.0;
  return max(max(vertical, rail), max(upper, lower));
}
`;
