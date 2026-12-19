import { archCurve } from './geometry.js';

// Slope coordinates follow the two original nave roof planes. Cap the
// hips and ridge, then step the overlapping pan courses back at each hip.
export function roofCourses(g,detail,porto) {
  const [base,w,d,rise,f]=porto?[22.5,12.35,31.75,7.1,.86]:[20,10.4,27.9,7,.89];
  const ridge=d*f;
  g.box('tile',0,base+rise-.12,-6.5,.51,.37,ridge*2);
  for(const s of [-1,1]) {
    for (const end of [-1,1]) g.beam('tile',[0,base+rise,-6.5+end*ridge],
      [s*(w-.2),base+.12,-6.5+end*(d-.11)],.32);
    if(detail===2) continue;
    for(let i=1;i<=(detail?4:12);i++){
      const t=i/(detail?5:13);
      g.box('tile',s*w*(1-t),base+rise*t-.07,-6.5,.19,.16,2*(d+t*(ridge-d)-.22));
    }
  }
}

// Keep the full plinth, then split the upper wall into the bell chamber,
// jambs and arch heads. Nothing crosses the openings at the facade plane.
export function belfry(g, detail, x, porto) {
  const [stone,z,w,d,top,floor,straight,width,rise] = porto
    ? ['granite',25.25,10.5,12.6,31.4,24.4,3.15,1.75,.85]
    : ['lioz',16.7,9.6,10.7,34.15,25.7,4.4,2.65,1.2];
  const face=z+d/2, spring=floor+straight, depth=1.48;
  g.box(stone,x,0,z,w,floor,d);
  g.box(stone,x,floor,z-depth/2,w,top-floor,d-depth);
  const centres=porto?[-1.65,1.65]:[0];
  let left=-w/2;
  for (const u of centres) {
    const right=u-width/2, cx=x+u;
    g.box(stone,x+(left+right)/2,floor,face-depth/2,right-left,top-floor,depth);
    left=u+width/2;
    const arc=archCurve(width,rise,false,detail===2?6:14);
    const key='bell-head:'+width;
    if(!g.primitives.has(key))
      g.primitives.set(key,g.extrude([...arc,[width/2,top-spring],[-width/2,top-spring]],depth));
    g.instance(stone,key,[cx,spring,face-depth],[1,1,1]);
    g.box('dark',cx,floor,face-depth,width,straight+rise,.08);
    const edge=face+.075;
    g.chain('marble',arc.map(([a,b])=>[cx+a,spring+b,edge]),.24);
    for (const sign of [-1,1]) {
      const post=cx+sign*width/2;
      g.box('marble',post,floor,edge,.24,straight,.24);
      if(detail<2) {
        g.box('marble',post,spring-.21,edge,.5,.21,.45);
        g.box(stone,post,floor,edge,.46,.39,.39);
      }
    }
    g.box('marble',cx,floor-.24,face,width+.66,.24,.63);
    if(detail===2) continue;
    // Hung bronze bell, yoke and flared sound bow inside the reveal.
    const y=spring-.42, bz=face-.65;
    g.box(stone,cx,y,bz,width+.08,.28,.33);
    g.box('dark',cx,y-.5,bz,.21,.51,.23);
    for(const sign of [-1,1])
      g.beam(stone,[cx+sign*.17,y-.16,bz],[cx+sign*width*.26,y-1.09,bz],.34,.5);
    g.box(stone,cx,y-1.22,bz,width*.73,.18,.61);
    g.box('dark',cx,y-1.46,bz,.2,.26,.23);
    if (!detail) for(let j=0;j<9;j++) {
      const a=Math.PI*(j+.5)/9;
      g.beam(j%3?'marble':stone,[cx+width*.5*Math.cos(a),spring+rise*Math.sin(a),edge],
        [cx+(width*.5+.34)*Math.cos(a),spring+(rise+.34)*Math.sin(a),edge],.2,.26);
    }
  }
  g.box(stone,x+(left+w/2)/2,floor,face-depth/2,w/2-left,top-floor,depth);
  for(const y of [floor-.82,top-.87]) {
    g.box('marble',x,y,face,w,.22,.38);
    if(!detail) for(let j=-6;j<=6;j++) g.box(stone,x+j*.71,y-.34,face,.29,.34,.38);
  }
  if(detail<2) for(const y of porto?[5,15.5]:[6,15]) {
    const width=porto ? .48 : .36;
    g.box(stone,x,y-.26,face,width+.83,.24,.46);
    for(const s of [-1,1])
      g.box(stone,x+s*(width/2+.11),y,face+.08,.22,2.7,.32);
    g.box('marble',x,y+2.7,face,width+.67,.21,.38);
  }
}

export function tracery(g,detail,porto) {
  const [cy,z,r,n]=porto?[18.5,29.76,3.29,8]:[17.6,22.33,3.65,8];
  const point=(a,t)=>[r*t*Math.cos(a),cy+r*t*Math.sin(a),z];
  const ring=(radius,thickness)=>g.chain('marble',Array.from({length:33},(_,i)=>point(i*Math.PI/16,radius)),thickness);
  ring(.34,.18);
  if(detail===2)return;
  ring(.9,.13);
  for(let i=0;i<n;i++){
    const a=2*Math.PI*i/n;
    g.chain('marble',[point(a,.34),point(a+.12,.69),point(a+Math.PI/n,.9),
      point(a+2*Math.PI/n-.12,.69),point(a+2*Math.PI/n,.34)],.145);
    if(!detail) {
      const c=point(a+Math.PI/n,.65);
      g.chain('marble',Array.from({length:13},(_,j)=>[c[0]+.48*Math.cos(j*Math.PI/6),
        c[1]+.48*Math.sin(j*Math.PI/6),z-.025]),.105);
    }
  }
}

// Local +Z faces the square. A narrow, dark backing sits behind the
// projecting jambs and hood. The same section turns onto the nave walls.
export function sideBay(g, stone, x, y, z, width, height, detail) {
  const side = Math.sign(x);
  g.box('dark', x + side * .04, y, z, .12, height, width);
  g.box(stone, x + side * .13, y - .18, z, .43, .22, width + .52);
  if (detail) return;
  for (const edge of [-1, 1]) {
    g.box(stone, x + side * .12, y, z + edge * width / 2, .34, height, .16);
  }
  const hood = archCurve(width, width * .5, false, 8);
  const summit = y + height;
  g.chain(stone, hood.map(([u,v]) => [x + side * .16, summit + v, z + u]), .19);
  const key = 'bay-head';
  if (!g.primitives.has(key)) g.primitives.set(key, g.extrude(archCurve(1, .5, false, 8), .13));
  g.instance('dark', key, [x + side * .05 + .065, summit, z], [width,width,1], -Math.PI / 2);
}

export function archivolt(g, stone, span, spring, rise, z, thickness) {
  g.chain(stone, archCurve(span, rise).map(([x,y]) => [x, spring + y, z]), thickness);
  for (const side of [-1,1]) {
    const x = side * span / 2;
    g.box(stone, x, .5, z, thickness, spring - .5, thickness);
    g.box(stone, x, spring - .33, z, thickness * 1.65, .34, thickness * 1.65);
  }
}
