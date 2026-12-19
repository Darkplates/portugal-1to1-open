// Round 10 Alentejo shader fragments for the native comparison.
export const bands = [
`  bool barraHouse = style == 15 && material == 1 &&
    (arch == 7 || arch == 9 ||
     arch == 8 || arch == 2) &&
    roofline < 11.6 && !wantsAtlas && (finish & 256) == 0;
  if (barraHouse) {
    // Broad skirting follows the pavement on slopes. White gaps keep the
    // cap and the coloured line distinct from street-end distances.
    trim = seed < .46 ? vec3(.009,.058,.259) : seed < .82 ?
      vec3(.59,.174,.008) : vec3(.258,.029,.012);
    float baseH = .84+.27*seed;
    float baseBar = bldLess(abovePavement,baseH,pavementPx);
    float tracer = bldLine(abovePavement-baseH-.127,.047,pavementPx);
    float endBar = bldLess(buildingEdge,.334,footprint.x);
    float capBar = bldLine(v-roofline+.172,.172,footprint.y);
    paint = mix(vec3(.958,.925,.824)*(.945+.055*seed),trim,max(max(baseBar,tracer),max(endBar,capBar)));
    paint *= 1.0-.29*bldLine(v-roofline+.415,.07,footprint.y);
  }
`,
`  if (limeTown) {
    // Double painted fillets below a white cornice. Carry the local
    // coloured trim around each narrow plot, even on continuous walls.
    stone = seed<.46 ? vec3(.012,.065,.227) : seed<.82 ?
      vec3(.626,.219,.021) : vec3(.316,.046,.023);
    float corner = bldLess(edge,.365,footprint.x);
    float line = max(bldLine(v-groundH+.115,.102,footprint.y),
      bldLine(v-roofline+.39,.125,footprint.y));
    paint = mix(paint,stone,max(corner,line));
    paint = mix(paint,vec3(.943,.887,.751),bldLine(v-roofline+.105,.106,footprint.y));
    paint *= 1.0-.54*bldLine(v-roofline+.249,.058,footprint.y);
    paint = mix(paint,stone*.67,bldLess(abovePavement,.42,pavementPx));
  }
`,
`  if (limeTown && !arcade && !shop) {
    vec2 gap=(abs(center)-halfSize)*baySize;
    float moulding=bldLine(max(gap.x,gap.y)-.154,.031,max(footprint.x,footprint.y));
    surroundStone=mix(stone,vec3(.93,.862,.707),moulding);
    float crown=bldBox(vec2(center.x*width,(center.y-halfSize.y)*baySize.y-.263),
      vec2(halfSize.x*width+.31,.092),footprint);
    paint=mix(paint,stone,crown*clearance);
  }
`
];
