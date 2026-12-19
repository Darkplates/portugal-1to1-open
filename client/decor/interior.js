// Three image planes behind the existing instanced glass. The view ray is
// expressed in pane coordinates, so the shelves move behind the counter.
// No texture fetches, loops, additional attributes or transparent surfaces.
export const interiorShader = `
float decorRect(vec2 p, vec2 extent) {
  vec2 d = abs(p)-extent;
  return 1.0-smoothstep(-0.003,0.003,max(d.x,d.y));
}
vec3 decorRoom(vec2 uv, vec2 ray, float code, float night) {
  float scheme = floor(code/8.0);
  float room = code-8.0*scheme;
  float spacing = scheme < 0.5 ? 1.0 : scheme < 1.5 ? 0.77 : 1.22;
  vec2 back = uv + ray*vec2(0.39,0.23);
  vec2 mid = uv + ray*vec2(0.21,0.126);
  vec2 front = uv + ray*vec2(0.09,0.054);
  vec3 oak = scheme < 0.5 ? vec3(0.095,0.046,0.025) :
    scheme < 1.5 ? vec3(0.032,0.081,0.078) : vec3(0.18,0.105,0.049);
  vec3 bulb = room < 1.5 ? vec3(0.56,0.86,0.76) : vec3(1.0,0.67,0.34);
  float inside = decorRect(back-vec2(0.5),vec2(0.69,0.58));
  vec3 col = mix(vec3(0.022,0.026,0.028),bulb*0.19,inside);
  col *= 0.6+0.4*clamp(back.y,0.0,1.0);
  col += bulb*decorRect(back-vec2(0.5,0.92),vec2(0.49,0.013));

  if (room < 4.5) {
    // Cabinet uprights, under-shelf lighting and alternating stock.
    float books = step(3.5,room);
    float columns = room < 1.5 ? 7.0 : books > 0.5 ? 13.0 : 4.0;
    float rows = scheme < 0.5 ? 3.0 : scheme < 1.5 ? 2.0 : 4.0;
    vec2 grid = vec2(mid.x*columns*spacing+0.21*scheme,(mid.y-0.243)*rows/0.644);
    vec2 cell = fract(grid);
    float k = fract(dot(floor(grid),vec2(0.381,0.717))+scheme*0.29);
    float bay = decorRect(mid-vec2(0.5,0.565),vec2(0.63,0.322));
    vec3 rack = bulb*(0.17+0.34*cell.y);
    vec3 pigment = mix(vec3(0.025,0.12,0.115),vec3(0.36,0.067,0.032),k);
    if (room < 1.5 || books > 0.5) {
      float h = (books>0.5 ? 0.57 : 0.38)+0.25*k;
      float body = decorRect(cell-vec2(0.5,0.07+h*0.5),vec2(mix(0.31,0.44,books),h*0.5));
      float labelBand = decorRect(cell-vec2(0.5,0.34),vec2(0.29,mix(0.096,0.026,books)));
      rack = mix(rack,pigment,body);
      rack += bulb*0.39*labelBand;
      rack = mix(rack,vec3(0.08,0.18,0.16),
        (1.0-books)*decorRect(cell-vec2(0.5,h+0.103),vec2(0.19,0.066)));
    } else if (room < 2.5) {
      // Iced cakes on trays.
      vec2 cake = cell-vec2(0.5,0.23);
      vec3 sponge = scheme < 0.5 ? vec3(0.39,0.14,0.045) :
        scheme < 1.5 ? vec3(0.19,0.058,0.018) : vec3(0.62,0.31,0.055);
      rack = mix(rack,sponge,decorRect(cake,vec2(0.37,0.15)));
      rack = mix(rack,vec3(0.94,0.69,0.41),decorRect(cake-vec2(0.0,0.17),vec2(0.38,0.043)));
      rack = mix(rack,vec3(0.45,0.026,0.018),1.0-smoothstep(0.067,0.085,length(cake-vec2(0.0,0.28))));
    } else {
      vec2 fruit = vec2(fract(cell.x*(5.0-rows))-0.5,cell.y-0.48);
      rack = mix(rack,k<0.5 ? vec3(0.44,0.07,0.02) : vec3(0.19,0.31,0.036),
        1.0-smoothstep(0.38,0.42,length(fruit*vec2(1.0,2.1))));
      rack = mix(rack,vec3(0.34,0.17,0.071),decorRect(cell-vec2(0.5,0.23),vec2(0.46,0.17)));
    }
    rack = mix(rack,oak,1.0-step(0.08,cell.y));
    rack += bulb*0.36*step(0.955,cell.y);
    col = mix(col,rack,bay);
    col = mix(col,oak,bay*step(0.966,fract(mid.x*2.5+0.25)));
  } else if (room < 5.5) {
    float rails = mid.x*4.0*spacing;
    vec2 cloth = vec2(fract(rails)-0.5,mid.y-0.55);
    float k = fract(floor(rails)*0.613+scheme*0.31);
    float shoulder = 0.17-abs(cloth.x)*0.16;
    float garment = step(cloth.y,shoulder)*step(-0.18-0.13*k,cloth.y)
      *step(abs(cloth.x),0.31+0.15*step(0.035,cloth.y));
    col = mix(col,oak,decorRect(mid-vec2(0.5,0.78),vec2(0.8,0.011)));
    col = mix(col,oak,decorRect(cloth-vec2(0.0,0.20),vec2(0.023,0.04)));
    col = mix(col,mix(vec3(0.03,0.075,0.14),vec3(0.59,0.29,0.13),k),garment);
  } else {
    // Pendants, an illuminated serving bar and staggered pedestal tables.
    float lights = scheme < 0.5 ? 2.0 : scheme < 1.5 ? 1.0 : 3.0;
    vec2 p = vec2(fract(back.x*lights)-0.5,back.y);
    col = mix(col,oak,decorRect(p-vec2(0.0,0.86),vec2(0.012,0.18)));
    col += bulb*decorRect(p-vec2(0.0,0.68),vec2(0.14,0.035));
    col = mix(col,oak,1.0-step(0.45,back.y));
    col += bulb*0.78*decorRect(back-vec2(0.5,0.45),vec2(0.66,0.018));
    vec2 table = vec2(fract(mid.x*2.1*spacing+0.28*scheme)-0.5,mid.y);
    col = mix(col,vec3(0.022),decorRect(table-vec2(0.0,0.17),vec2(0.04,0.15)));
    col = mix(col,vec3(0.65,0.43,0.25),decorRect(table-vec2(0.0,0.325),vec2(0.38,0.024)));
  }
  float counter = room > 5.5 ? 0.09*spacing : 0.235*spacing;
  col = mix(col,oak*(0.7+0.3*fract(front.x*6.0)),step(front.y,counter));
  col += bulb*0.53*decorRect(front-vec2(0.5,counter),vec2(0.64,0.012));
  return col * mix(0.32,1.08,night);
}
`;
