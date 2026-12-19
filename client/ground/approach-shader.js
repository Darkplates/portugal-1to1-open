// In road coordinates the +x axis points to the left of the mapped way.
// The station counts away from the node for garages, bays and portals.
export const APPROACH_GLSL = `
float approachArrow(float x,float y,float aa) {
  vec2 p=vec2(abs(x),y);
  float shaft=groundInterval(x,-0.115,0.115,aa)*groundInterval(y,-1.7,1.3,aa);
  return max(shaft,routeStroke(p,vec2(0.0,1.35),vec2(0.64,0.14),0.125,aa));
}
vec3 approachPaint(vec3 c,vec4 d,vec2 px) {
  float s=d.x, x=d.y, m=d.z, h=d.w;
  float aa=max(0.005,max(px.x,px.y)), edge=h-abs(x);
  vec3 white=vec3(0.92,0.91,0.84), yellow=vec3(0.97,0.61,0.035);
  if (m<53.5) {
    // Cross-laid weathered pine, darker end grain and two rows of fixings.
    float row=floor(s/0.165);
    float seam=groundBand(s/0.165,0.069,px.x/0.165);
    float bevel=groundBand(s/0.165-0.085,0.085,px.x/0.165);
    float grain=groundFilteredNoise(vec2(x*1.7,s*45.0));
    float face=mix(0.5,groundHash(vec2(row,3.0)),1.0-smoothstep(0.06,0.21,px.x));
    float end=groundInterval(edge,0.0,0.108,px.y);
    float nail=groundInterval(length(vec2(edge-0.145,mod(s,0.165)-0.0825)),0.0,0.015,aa)
      *(1.0-smoothstep(0.014,0.058,aa));
    vec3 timber=mix(vec3(0.32,0.166,0.077),vec3(0.63,0.448,0.261),face);
    return timber*(0.78+0.38*grain)*(1.0-0.85*seam+0.3*bevel)*(1.0-0.52*end-0.8*nail);
  }
  if (m<56.5) {
    bool loading=m>55.5;
    float reach=loading?10.5:1.35;
    float mask=1.0-smoothstep(reach,reach+0.5,s);
    float outline=max(groundInterval(edge,0.11,0.27,px.y),
      groundInterval(s,reach-0.23,reach,px.x));
    vec3 bed=c*0.68;
    if (loading) {
      float bars=groundBand((s+x)/1.52,0.18,(px.x+px.y)/1.52);
      float stop=groundInterval(s,0.4,0.75,px.x);
      float fill=bars*groundInterval(edge,0.27,8.0,px.y)*groundInterval(s,0.75,reach-0.22,px.x);
      bed=mix(bed,yellow,max(max(stop,outline),fill));
    } else {
      // Leave the driveway clear. Only the narrow edges carry hazard paint.
      float teeth=groundBand((s+abs(x))/0.78,0.48,(px.x+px.y)/0.78);
      float skirt=groundInterval(edge,0.0,0.14,px.y)*groundInterval(s,0.08,1.30,px.x);
      bed=mix(c,mix(vec3(0.015),yellow,teeth),skirt);
      float slot=groundInterval(s,0.42,0.68,px.x);
      bed=mix(bed,vec3(0.028+0.25*groundBand(x/0.105,0.32,px.y/0.105)),slot);
    }
    return mix(c,bed,mask);
  }
  // Restrict the tapered painted nose to the inside shoulder. Leave
  // a 3.1 m corridor before accounting for the edge lines.
  bool merge=fract(m)>0.25 && fract(m)<0.75;
  float side=m<57.75?1.0:-1.0;
  float reach=m<58.75?smoothstep(0.0,3.0,s)*(1.0-smoothstep(6.0,42.0,s)):0.0;
  float width=min(1.7,max(0.0,2.0*h-3.1))*reach;
  float rim=h-side*x;
  float inset=rim-width;
  float band=groundInterval(rim,0.08,width,px.y);
  float chevron=groundBand((s-1.08*abs(rim-0.5*width))/2.1,0.24,(px.x+1.08*px.y)/2.1);
  float paint=max(groundInterval(edge,0.06,0.24,px.y),groundInterval(inset,0.05,0.23,px.y));
  float arrow=approachArrow(x+side*width*0.5,(mod(s,62.0)-13.0)*(merge?-1.0:1.0),aa);
  c=mix(c*0.81,vec3(0.033,0.036,0.04),band);
  return mix(c,white,max(max(arrow,paint),chevron*band));
}
`;
