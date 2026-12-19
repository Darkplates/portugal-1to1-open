import { quad, SIDES, triangle, bands, series } from './geometry.js';

// Coordinates relative to the surveyed wall. Positive depth faces the street.
export function elevation(g, { x, z, yaw }) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const point = (u, y, d) => [x + c*u + s*d, y, z - s*u + c*d];
  const box = (m, u, y, d, w, h, depth) => g.box(m, ...point(u,y,d), w,h,depth,yaw);
  return { point, box };
}

// Frame the existing bays in relief without adding another material batch.
export function joinery(g, face, metal, count, base, height, fraction, panes) {
  if (!g.detail) return;
  const { box } = elevation(g, face);
  const pitch = face.w * .9 / count, w = pitch * fraction;
  for (let i = 0; i < count; i++) {
    const x = (i - (count-1)/2) * pitch;
    for (const side of SIDES) {
      box(metal, x + side*w/2, base, .27, .12, height, .26);
      box(metal, x, base + (side > 0 ? height : 0) - .06, .27, w, .12, .29);
    }
    if (g.detail < 2) continue;
    for (let j = 1; j < panes; j++) box(metal, x + w*(j/panes-.5), base, .32, .064, height, .09);
    box(metal, x, base + height*.69, .34, w, .08, .08);
  }
}

// Raised channel lettering, drawn as strokes in the marquee plane.
export function marquee(g, face) {
  const { point, box } = elevation(g, face);
  box('lioz', 0, 3.8, 1.24, face.w+1.1, .42, 2.82);
  box('dark', 0, 4.22, 1.24, face.w+1.12, .93, 2.82);
  if (!g.detail) return;
  box('lioz', 0, 5.12, 1.24, face.w+1.22, .09, 2.93);
  const glyphs = {
    S: '200002222404', A: '04002024 0222', O: '0004242000',
    J: '0020240403', R: '0400202202 1224', G: '200004242212', E: '20000424 0222',
  };
  for (const [i, letter] of [...'SAO JORGE'].entries()) {
    if (letter === ' ') continue;
    const at = (u,v) => point((i-4)*.81+(u-1)*.23, 4.97-v*.14, 2.69);
    for (const stroke of glyphs[letter].split(' ')) {
      for (let k=2; k<stroke.length; k+=2) {
        g.beam('white', at(+stroke[k-2],+stroke[k-1]), at(+stroke[k],+stroke[k+1]), .073);
      }
    }
    if (letter === 'A') g.chain('white', [at(0,-.8),at(.6,-1.1),at(1.4,-.7),at(2,-1)], .046);
  }
}

export function exhibitionHall(g, hall, h) {
  // The long park elevation runs diagonally across the local survey frame.
  const [a,b,c,d] = hall.points[0];
  const yaw = -Math.atan2(b[1]-a[1],b[0]-a[0]);
  const { point, box } = elevation(g, { x:(a[0]+b[0])/2, z:(a[1]+b[1])/2, yaw });
  const eave = ([x,z]) => [x,15.5,z];
  const ridge = (p,q) => [(p[0]+q[0])/2,h,(p[1]+q[1])/2];
  const left = ridge(a,d), right = ridge(b,c);
  for (const [p,q] of [[a,b],[b,c],[c,d],[d,a]]) {
    quad(g,'lioz',[p[0],0,p[1]],[q[0],0,q[1]],eave(q),eave(p));
  }
  quad(g,'tile',eave(a),eave(b),right,left);
  quad(g,'tile',eave(c),eave(d),left,right);
  triangle(g,'lioz',eave(b),eave(c),right);
  triangle(g,'lioz',eave(d),eave(a),left);
  bands(g,hall,'lioz',[.57,5.38,14.72],.29);
  // A projecting stone eave cornice turns the four-sided roof eave.
  for (let i=0;i<4;i++) {
    const p=[a,b,c,d][i], q=[a,b,c,d][(i+1)%4];
    const dx=q[0]-p[0], dz=q[1]-p[1], len=Math.hypot(dx,dz);
    const ex=dx/len, ez=dz/len, nx=-ez, nz=ex, out=.28;
    const at=(u,y,dep)=>[p[0]+ex*u+nx*dep, y, p[1]+ez*u+nz*dep];
    quad(g,'lioz',at(0,15.05,0),at(len,15.05,0),at(len,15.05,out),at(0,15.05,out));
    quad(g,'lioz',at(0,15.05,out),at(len,15.05,out),at(len,15.5,out),at(0,15.5,out));
  }

  box('lioz',0,0,.26,25.5,12.2,.56);
  box('lioz',0,10.7,1.56,26,1.5,3.2);
  box('lioz',0,11.06,3.18,26.6,.24,.34);
  const peak = point(0,16.4,3);
  triangle(g,'lioz',point(-13,12.2,3),point(13,12.2,3),peak);
  // Raised raking cornice on the pediment slopes and an apex acroterion.
  quad(g,'lioz',point(-13.08,12.2,3.04),point(-13.2,12.52,3.04),point(-.12,16.7,3.04),point(0,16.4,3.04));
  quad(g,'lioz',point(13.08,12.2,3.04),point(0,16.4,3.04),point(.12,16.7,3.04),point(13.2,12.52,3.04));
  box('lioz',0,16.4,3.02,.34,1.05,.34);
  if (g.detail) {
    // Dark slots stand on the pediment face between its corner
    // pinnacles, deep in the portico shadow.
    for (const x of [-6,0,6]) box('dark',x,12.2,3.02,1.2,1.9,.12);
    for (const side of SIDES) box('lioz',side*13,12.2,3,.45,1.2,.45);
  }
  for (const side of SIDES) {
    const foot = point(side*13,12.2,3);
    g.beam('lioz',foot,peak,.38);
    const rear = point(side*13,12.2,0);
    const slope = [foot,rear,point(0,16.4,0),peak];
    quad(g,'lioz',...(side > 0 ? slope : slope.reverse()));
  }
  for (const u of series(6,-11.65,4.66)) {
    box('lioz',u,0,2.25,1.64,.75,1.64);
    g.cylinder('lioz',...point(u,.75,2.25),.63,9.5,12,.84);
    box('lioz',u,10.25,2.25,1.6,.45,1.6);
  }
  for (const u of series(5,-9.32,4.66)) {
    box('dark',u,.15,.57,3.15,7.8,.12);
    if (!g.detail) continue;
    box('lioz',u,5,.65,3.3,.42,.25);
    box('lioz',u,.15,.66,.13,7.8,.2);
    box('lioz',u,8,.75,3.6,.5,.6);
  }
  for (const side of SIDES) {
    for (const u of [19,31]) {
      box('lioz',side*u,4,.26,8.35,8.7,.58);
      box('azulejo',side*u,4.45,.48,7.4,7.75,.12);
      if (g.detail) {
        for (const y of [4.1,12.4]) box('lioz',side*u,y,.57,8.6,.28,.46);
        for (const dx of SIDES) box('lioz',side*u+dx*3.86,4.4,.62,.18,7.9,.26);
      }
    }
    for (const u of [13,25,37]) {
      box('lioz',side*u,.1,.35,1.28,14.6,.75);
      box('lioz',side*u,13.8,.46,1.78,.52,.96);
    }
    // The corner pavilions rise out of the tiled hall. Keep their wall
    // planes and roof feet inside the mapped hall, behind the pilasters.
    const u=side*33.8;
    const ring=[[-4.5,-8.2],[-4.5,-.15],[4.5,-.15],[4.5,-8.2]];
    const corner=(i,y)=>point(u+ring[i][0],y,ring[i][1]);
    const window=(x,y,d=-.15)=>point(u+x,y,d);
    for(let i=0;i<4;i++) {
      const j=(i+1)%4;
      if(i!==1) quad(g,'lioz',corner(i,14.9),corner(j,14.9),corner(j,19.1),corner(i,19.1));
    }
    const panel=(m,a,b,low,top,d)=>quad(g,m,window(a,low,d),window(b,low,d),window(b,top,d),window(a,top,d));
    panel('lioz',-4.5,4.5,14.9,16.3);
    panel('lioz',-4.5,-.94,16.3,18.48);
    panel('lioz',.94,4.5,16.3,18.48);
    panel('lioz',-4.5,4.5,18.48,19.1);
    box('dark',u,16.3,-.72,1.88,2.18,.04);
    for(const x of [-.94,.94]) {
      const jamb=[window(x,16.3),window(x,16.3,-.43),window(x,18.48,-.43),window(x,18.48)];
      quad(g,'lioz',...(x<0 ? jamb : jamb.reverse()));
    }
    for(const y of [16.3,18.48]) {
      const rim=[window(-.94,y),window(.94,y),window(.94,y,-.43),window(-.94,y,-.43)];
      quad(g,'lioz',...(y===16.3 ? rim : rim.reverse()));
    }
    if (g.detail) {
      // A stone sill and centre mullion finish the deeper window
      // recess in each corner pavilion.
      box('lioz',u,16.14,-.35,2.3,.16,.35);
      box('lioz',u,16.3,-.68,.12,2.18,.08);
    }
    const top=ring.map(([x,z])=>point(u+x*.37,21.8,-4.18+(z+4.18)*.4));
    for(let i=0;i<4;i++) {
      const j=(i+1)%4;
      quad(g,'tile',corner(i,19.1),corner(j,19.1),top[j],top[i]);
    }
    quad(g,'tile',...top);
    // Stone pinnacle crowns each corner pavilion, below the 23 m ridge.
    const crown=point(u,22.85,-4.18);
    for(let i=0;i<4;i++) triangle(g,'lioz',top[i],top[(i+1)%4],crown);
  }
  // Three small gabled dormers break the front tiled roof slope, each
  // with a dark recessed light, a lioz gable and its own tiled cheeks.
  for (const u of [-21,0,21]) {
    const dF=-8.0;
    const low=17.55, shoulder=19.15, apex=20.15, half=.95;
    quad(g,'lioz',point(u-half,low,dF),point(u+half,low,dF),point(u+half,shoulder,dF),point(u-half,shoulder,dF));
    triangle(g,'lioz',point(u-1.05,shoulder,dF),point(u+1.05,shoulder,dF),point(u,apex,dF));
    box('dark',u,low+.28,dF-.06,half*1.08,shoulder-low-.5,.12);
    quad(g,'tile',point(u-half-.06,shoulder,dF+.04),point(u,apex,dF+.04),point(u,apex,dF-1.6),point(u-half-.06,shoulder,dF-1.6));
    quad(g,'tile',point(u+half+.06,shoulder,dF+.04),point(u+half+.06,shoulder,dF-1.6),point(u,apex,dF-1.6),point(u,apex,dF+.04));
  }
}
