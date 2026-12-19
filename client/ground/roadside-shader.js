// Mode 48..52 is below the first crossing page. Parking has its own
// row count at 4001..4024, above the final BUS page (3903.875).
export const ROAD_DETAIL = `
float routeStroke(vec2 p, vec2 a, vec2 b, float radius, float aa) {
  vec2 axis = b - a;
  float t = clamp(dot(p - a, axis) / dot(axis, axis), 0.0, 1.0);
  return 1.0 - smoothstep(radius-aa, radius+aa, length(p - a - t*axis));
}
float accessibleMark(vec2 p, float aa) {
  float head = 1.0 - smoothstep(0.145-aa, 0.145+aa, length(p-vec2(-0.15,0.68)));
  float back = routeStroke(p,vec2(-0.16,0.4),vec2(-0.10,-0.05),0.076,aa);
  float seat = routeStroke(p,vec2(-0.09,-0.05),vec2(0.37,-0.05),0.074,aa);
  float leg = routeStroke(p,vec2(0.37,-0.05),vec2(0.59,-0.47),0.074,aa);
  vec2 q = p+vec2(0.16,0.3);
  float rim = groundInterval(length(q),0.34,0.475,aa*2.0) * (1.0-smoothstep(0.18-aa,0.18+aa,min(q.x,q.y+0.12)));
  return max(max(head,back),max(seat,max(leg,rim)));
}
// Seven-segment stencil. The number is local to the row.
float bayDigit(vec2 p, int digit, float aa) {
  const int bits[10] = int[10](63,6,91,79,102,109,125,7,127,111);
  int mask = bits[clamp(digit,0,9)];
  bool upper = p.y > 0.0;
  int horizontal = abs(p.y)<0.135 ? 64 : upper ? 1 : 8;
  int vertical = p.x>0.0 ? (upper ? 2 : 4) : (upper ? 32 : 16);
  vec2 q = abs(p);
  float h = (mask & horizontal)==0 ? 0.0 :
    max(q.x-0.155,abs(q.y-(horizontal==64 ? 0.0 : 0.27))-0.046);
  float v = (mask & vertical)==0 ? 0.0 :
    max(abs(q.x-0.15)-0.045,abs(q.y-0.135)-0.109);
  return max((mask & horizontal)==0 ? 0.0 : 1.0-smoothstep(-aa,aa,h),
             (mask & vertical)==0 ? 0.0 : 1.0-smoothstep(-aa,aa,v));
}
vec3 parkingPaint(vec3 base, vec4 data, vec2 px) {
  // A quarter unit flags a mapped positive capacity:disabled. The integer
  // part continues to carry the row count in the existing packed channel.
  float sealPatch=groundFilteredNoise(data.xy*vec2(0.13,0.31));
  float aggregate=groundFilteredNoise(data.xy*3.1);
  base=mix(base,vec3(0.092,0.087,0.079),0.38+0.38*sealPatch)
      *(0.65+0.38*aggregate+0.34*sealPatch);
  float x=data.x, row=floor((data.y+2.75)/10.5);
  float y=data.y-row*10.5, width=2.5*round(data.w);
  if (row<0.0 || row>=round(data.z)-4000.0 || x<0.0 || x>width || y<0.0 || y>5.0) return base;
  float aa=clamp(0.5*max(px.x,px.y),0.005,0.5);
  float side=groundBand(x/2.5,0.135/2.5,px.x/2.5);
  float cap=groundInterval(y,4.87,5.0,px.y);
  // Tonal variation under parked vehicles and darker wheel paths.
  float wear = groundInterval(abs(mod(x,2.5)-1.25),0.55,0.98,px.x);
  float seal = groundHash(vec2(floor(x/2.5),row));
  base *= 0.74+0.35*seal-0.24*wear;
  float oil=length(vec2(mod(x,2.5)-1.03-0.42*seal,(y-3.24-0.64*seal)*0.82));
  base*=1.0-(0.06+0.51*seal)*(1.0-smoothstep(0.21,0.46,oil+0.38*aggregate));
  float stripe=max(max(side,cap),groundInterval(x,width-0.12,width,px.x));
  float localX=x-2.5*round((data.w-round(data.w))*128.0);
  bool reserved=data.z-round(data.z)>0.125 && row<0.5 && width>=5.0 && localX>=0.0 && localX<5.0;
  if (reserved) {
    base=mix(base,vec3(0.012,0.135,0.44),0.89);
    float hatch=groundBand((x+y)/0.82,0.17,(px.x+px.y)/0.82);
    stripe=max(cap, max(groundInterval(localX,3.55,3.68,px.x), localX>3.6 ? hatch :
      accessibleMark(vec2(localX-1.8,y-2.5),aa)*(1.0-smoothstep(0.2,0.7,aa))));
  } else if (y<1.6 && aa<0.18) {
    int number=1+int(mod(floor(x/2.5),99.0));
    vec2 p=vec2(mod(x,2.5)-1.25,y-0.87);
    float label=max(bayDigit(p+vec2(0.245,0),number/10,aa),bayDigit(p-vec2(0.245,0),number%10,aa));
    stripe=max(stripe,label*(1.0-smoothstep(0.055,0.18,aa)));
  }
  return mix(base,vec3(0.94,0.93,0.84),stripe);
}
vec3 specialPaint(vec3 base, vec4 d, vec2 px) {
  float code=round(d.z),edge=d.w-abs(d.y);
  bool toll=code>=3904.0;
  float aa=clamp(max(px.x,px.y)*0.5,0.006,0.35);
  float paint=groundInterval(edge,0.085,toll ? 0.285 : 0.205,px.y);
  if (toll) {
    float gateCode=round(d.z*8.0)-31232.0;
    float green=step(384.0,gateCode);
    float station=d.x-mod(gateCode,384.0);
    if (abs(station)>27.0) return mix(base,vec3(0.94),paint);
    edge=min(d.w,2.1)-abs(d.y);
    paint=groundInterval(edge,0.085,0.285,px.y);
    base=mix(base,mix(vec3(0.24,0.23,0.205),vec3(0.009,0.245,0.105),green),0.88*groundInterval(edge,0.0,12.0,px.y));
    float hatch=groundBand((station+abs(d.y))/1.25,0.36,(px.x+px.y)/1.25);
    float edgeBand=groundInterval(edge,0.30,min(0.78,0.42*d.w),px.y);
    base=mix(base,vec3(0.94,0.6,0.015),hatch*edgeBand);
    vec2 p=vec2(abs(d.y),mod(station,12.0)-6.0);
    float mark=green>0.5 ? routeStroke(p,vec2(0,-1.15),vec2(0.74,1.15),0.17,aa) :
      max(routeStroke(p,vec2(0,1.0),vec2(0.64,0.1),0.115,aa),
          routeStroke(p,vec2(0,-1.15),vec2(0,1.0),0.115,aa));
    paint=max(paint,mark*(1.0-smoothstep(0.18,0.35,aa)));
  } else {
    // On a shared carriageway measure from the tagged edge. Keep an
    // unpainted traffic lane, and a dashed centre only for two lanes.
    float page=floor(d.z+0.03);
    bool sharedLane=page==49.0 || page==50.0;
    float bits=round((d.z-page)*8.0);
    float sides=mod(bits,4.0);
    float offset=d.y;
    float activeLane=1.0;
    if (sharedLane) {
      float laneWidth=clamp((2.0*d.w-2.25*(page-48.0))/(sides==3.0?2.0:1.0),0.75,1.55);
      bool here=d.y>0.0 ? sides!=2.0 : sides!=1.0;
      float centre=sides==3.0?0.0:(sides==1.0?-0.5:0.5)*laneWidth;
      paint=page==50.0?groundInterval(d.y-centre,-0.06,0.06,px.y)*groundBand(d.x/7.0,0.43,px.x/7.0):0.0;
      activeLane=here?groundInterval(edge,0.0,laneWidth,px.y):0.0;
      if(here) paint=max(paint,groundInterval(edge-laneWidth,-0.075,0.075,px.y));
      offset=edge-0.5*laneWidth;
    }
    bool greenLane=sharedLane?bits>4.0:code==51.0;
    vec3 surface=greenLane?vec3(0.018,0.352,0.182):vec3(0.57,0.065,0.029);
    if (!sharedLane && code==52.0) surface=d.z>52.0625 ? base : vec3(0.345,0.071,0.041);
    float grain=groundFilteredNoise(vGroundMetres*3.1);
    base=mix(base,surface*(0.78+0.32*grain),0.93*activeLane);
    vec2 p=vec2(mod(d.x,15.0)-7.5,offset);
    if (!sharedLane && d.w>1.17) paint=max(paint,groundInterval(abs(d.y),0.0,0.05,px.y)
      * groundBand(d.x/3.0,0.46,px.x/3.0)*smoothstep(1.3,1.7,abs(p.x)));
    if (abs(p.x)<1.3 && aa<0.22 && activeLane>0.0) {
      if(sharedLane) p.y*=1.24;
      float wheel=groundInterval(length(vec2(abs(p.x)-0.58,p.y+0.225)),0.24,0.335,aa*2.0);
      float frame=max(routeStroke(p,vec2(-0.58,-0.225),vec2(-0.20,0.29),0.051,aa),
                      routeStroke(p,vec2(-0.20,0.29),vec2(0.0,-0.225),0.051,aa));
      frame=max(frame,routeStroke(p,vec2(-0.58,-0.225),vec2(0.0,-0.225),0.05,aa));
      frame=max(frame,routeStroke(p,vec2(0.0,-0.225),vec2(0.43,0.24),0.05,aa));
      frame=max(frame,routeStroke(p,vec2(0.58,-0.225),vec2(0.36,0.5),0.057,aa));
      frame=max(frame,routeStroke(p,vec2(-0.33,0.32),vec2(-0.10,0.32),0.055,aa));
      frame=max(frame,routeStroke(p,vec2(0.35,0.5),vec2(0.56,0.5),0.05,aa));
      paint=max(paint,activeLane*max(wheel,frame)*(1.0-smoothstep(0.08,0.22,aa)));
    }
  }
  return mix(base,vec3(0.97,0.955,0.89),paint);
}
`;
