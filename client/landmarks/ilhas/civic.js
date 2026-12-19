import { fortFootings } from './rampart-surveys.js';
import { emit, footprint, rectangle } from './mesh.js';
import { axes, box } from '../sul/wave4-geometry.js';

// First and last vertex of the street edge (including collinear survey splits),
// storeys, street bays, eaves as a fraction of registry height.
export const fronts = {
  'funchal-hall': [1, 3, 2, 11, .83],
  'praia-hall': [1, 2, 2, 5, .65],
  capitaes: [3, 5, 3, 9, .84],
  'sao-francisco': [9, 10, 2, 3, .66],
  colombo: [1, 2, 2, 3, .80],
  shelter: [1, 4, 1, 5, .70],
};

export function edgeFrame(ring, start, end) {
  const [x,z] = ring[start], [u,v] = ring[end % ring.length];
  const w = Math.hypot(u-x,v-z), c = (u-x)/w, s = (v-z)/w;
  return { w, yaw: -Math.atan2(s,c),
    at: (a,y,b) => [(x+u)/2+c*a-s*b, y, (z+v)/2+s*a+c*b],
    arrises() {
      const [a,b]=ring[(start+ring.length-1)%ring.length];
      const tail=Math.hypot(x-a,z-b);
      const [d,e]=ring[(end+1)%ring.length];
      const head=Math.hypot(d-u,e-v);
      // Survey points on one straight wall and shallow chamfers
      // do not represent corners dressed with separate stones.
      return [(c*(x-a)+s*(z-b)) < .88*tail, (c*(d-u)+s*(e-v)) < .88*head];
    },
  };
}

// Flat panes and curved inlays share one buffer per finish. Returns and
// projecting masonry use the normal ModelBuilder instance batches.
function workshop(g) {
  const batches = new Map();
  function face(m, points) {
    if (!batches.has(m)) batches.set(m, { p: [], uv: [] });
    const { p, uv } = batches.get(m);
    for (let i=2; i<points.length; i++) {
      for (const point of [points[0],points[i-1],points[i]]) {
        p.push(...point);
        uv.push((point[0]+point[2])/4,point[1]/4);
      }
    }
  }
  function wall(f) {
    const { at, yaw, w } = f;
    function block(m,x,y,z,width,height,depth) {
      g.box(m,...at(x,y,z),width,height,depth,yaw);
    }
    function panel(m,x,y,z,width,height) {
      const l=x-width/2, r=x+width/2;
      face(m,[at(l,y,z),at(r,y,z),at(r,y+height,z),at(l,y+height,z)]);
    }
    function oval(m,x,y,z,a,b) {
      face(m,Array.from({ length:16 },(_,i) => at(x+a*Math.cos(i*Math.PI/8),y+b*Math.sin(i*Math.PI/8),z)));
    }
    return { block, panel, oval, w, at, yaw };
  }
  return { wall, face, finish() {
    for (const [m,{p,uv}] of batches) emit(g,m,p,uv);
  } };
}

function opening({block,panel,oval},x,y,w,h,door,near,shutters) {
  if (door) {
    oval('trim',x,y+h,.095,w*.5+.19,w*.29+.18);
    oval('dark',x,y+h,.105,w*.5,w*.29);
  }
  panel('trim',x,y-.08,.075,w+.32,h+.16);
  panel('dark',x,y,.11,w,h);
  if (!near) return;
  for (const sign of [-1,1]) {
    block('trim',x+sign*(w/2+.085),y-.07,.095,.17,h+.14,.22);
    if (shutters) {
      const u=x+sign*(w*.73+.17);
      block('dark',u,y,.085,w*.44,h,.12);
      for (let j=1;j<7;j++) panel('trim',u,y+j*h/7,.15,w*.4,.035);
    }
  }
  block('trim',x,y-.13,.12,w+.54,.14,.35);
  if (!door) {
    block('trim',x,y+h,.095,w+.42,.16,.29);
    panel('white',x,y+h*.61,.13,w,.062);
  }
  panel(door?'trim':'white',x,y,.135,.064,h);
}

function balcony({block,panel},x,y,w) {
  block('trim',x,y-.19,.43,w,.19,1);
  block('dark',x,y+.86,.88,w,.065,.07);
  for (let i=0;i<=12;i++) panel('dark',x+w*(i/12-.5),y,.89,.046,.87);
  for (const sign of [-1,1]) block('dark',x+sign*w*.5,y+.86,.45,.06,.065,.86);
}

function belfry(g,wall,x,h,towerW,convent,far) {
  const {block,at} = wall, w=towerW, z=-w*.49, spring=h*.76, cap=h*.9;
  block('white',x,0,z,w,spring,w);
  for (const i of [-1,1]) for (const j of [-1,1]) {
    block('trim',x+i*w*.425,0,z+j*w*.425,w*.17,cap,w*.17);
  }
  for (const y of [spring-.22,cap-.22]) block('trim',x,y,z,w+.32,.23,w+.32);
  if (!far) {
    g.cylinder('dark',...at(x,spring+.38,z),w*.23,cap-spring-.56,10,.38);
    block('dark',x,cap-.4,z,w*.78,.18,.18);
  }
  g.cylinder(convent?'trim':'tile',...at(x,cap,z),w*.71,h-cap,4,0,Math.PI/4+wall.yaw);
  opening(wall,x,.08,w*.49,h*.22,true,!far,false);
}

export function civic(g,{parts:[part],model},{heightM:h},tier) {
  const [start,end,rows,bays,fraction]=fronts[model];
  const praia=model==='praia-hall', convent=model==='sao-francisco';
  const hall=model==='funchal-hall', hut=model==='shelter', house=model==='colombo';
  const eave=h*fraction, story=eave/rows, near=tier===0, far=tier===2;
  const ring=part.rings[0], {w,d}=rectangle(part);
  footprint(g,part,hut?'trim':'white','tile',part.y-1.3,eave,h*(praia||convent ? .77:1)-eave,w>d?1:0,undefined,
    model==='capitaes' ? fortFootings['palacio-dos-capitaes-generais']?.[0] : undefined);
  const shop=workshop(g);
  const front=shop.wall(edgeFrame(ring,start,end));
  const {block,panel,oval}=front;
  const bay=front.w*.9/bays;
  for (let i=0;i<ring.length;i++) {
    const side=shop.wall(edgeFrame(ring,i,i+1));
    if (far) continue;
    side.block('trim',0,eave-.22,0,side.w+.09,.22,.38);
    side.block(hut?'white':'trim',0,.02,0,side.w,.38,.26);
    if (house || hut) side.block('tile',0,eave-.05,0,side.w+.12,.14,.5);
    if ((i>=start && i<end) || side.w<5) continue;
    const count=Math.min(10,Math.floor(side.w/(hut||house?3.5:5)));
    for (let k=0;k<count;k++) {
      for (let j=0;j<rows;j++) {
        const x=side.w*((k+.5)/count-.5), y=story*(j+.27);
        side.panel(hut?'white':'trim',x,y-.1,.04,1.58,story*.46+.2);
        side.panel('dark',x,y,.06,1.22,story*.46);
        if (near) side.block('trim',x,y-.14,.065,1.7,.15,.28);
      }
    }
  }
  for (let j=1;j<rows;j++) block('trim',0,j*story-.18,.06,front.w,.2,.34);
  for (const sign of [-1,1]) {
    block('trim',sign*(front.w/2-.2),0,0,.4,eave,.39);
    if (near && (hall||model==='capitaes')) block('trim',sign*bay*1.5,0,.09,.38,eave,.32);
  }
  for (let j=0;j<rows;j++) for (let i=0;i<bays;i++) {
    const k=i-(bays-1)/2;
    if ((praia && (k===2 || (!j && Math.abs(k)<=1))) || (convent && k===-1)) continue;
    const door=k===0 && j===(praia?1:0);
    const terrace=hall && j===1;
    const width=Math.min(door?2.65:1.55,bay*(door ? .64:.44));
    const base=door||terrace ? .12:story*.26;
    opening(front,k*bay,j*story+base,width,story*(door ? .61:terrace ? .58:.43),door,near,house&&!door);
    if (terrace && !far) balcony(front,k*bay,j*story+.1,bay*.74);
  }
  if (praia || convent) {
    const tw=praia?2.68:3.85;
    belfry(g,front, (praia?2:-1)*bay,h,tw,convent,far);
    if (praia) {
      block('trim',0,story-.23,1.1,3.35,.3,2.4);
      for (const sign of [-1,1]) {
        block('trim',sign*1.46,0,1.92,.28,story+3.89,.29);
        for (let i=0;i<16;i++) block('trim',sign*(1.8+i*.27),-.1,1.1,.28,story*(16-i)/16+.1,1.53);
      }
      block('tile',0,story+3.86,1.08,3.74,.26,2.65);
    } else {
      for (const sign of [-1,1]) block('trim',sign*bay*.47,0,.12,.34,eave,.43);
      oval('trim',0,eave-.99,.16,.66,.66);
      oval('dark',0,eave-.99,.17,.48,.48);
      block('trim',0,eave,.04,.16,1.32,.19);
      block('trim',0,eave+.75,.04,.87,.15,.19);
    }
  } else if (house) {
    oval('trim',0,story-.36,.16,.44,.25);
    oval('dark',0,story-.36,.17,.31,.16);
  } else if (hut) {
    block('trim',-bay,eave-.1,-4,.64,h-eave-.08,.67);
    block('white',-bay,h-.18,-4,.8,.18,.82);
    block('tile',0,story*.82,.42,bay*.94,.16,1.13);
    for (const sign of [-1,1]) block('white',sign*bay*.41,0,.81,.12,story*.83,.12);
  } else {
    const y=story*.81;
    block('trim',0,y,.19,1.16,.94,.33);
    oval('white',0,y+.49,.37,.38,.41);
    panel('trim',0,y+.28,.38,.12,.46);
    if (!hall && !far) balcony(front,0,story*1.25,bay*.83);
  }
  shop.finish();
}

export function picoDetails(g,main,tier) {
  const ring=main.rings[0];
  for (let i=0;i<ring.length;i++) {
    const f=edgeFrame(ring,i,i+1);
    const block=(m,x,y,z,w,h,d) => g.box(m,...f.at(x,y,z),w,h,d,f.yaw);
    if (tier===2) continue;
    block('basalt',0,7.88,0,f.w+.34,.32,2.22);
    block('white',0,6.45,.94,f.w,.14,.28);
    const n=Math.floor(f.w/4);
    for (let j=0;j<n;j++) block('basalt',f.w*((j+.5)/n-.5),8.17,.54,f.w/n-.92,.74,.79);
  }
  const f=axes(main);
  for (const sign of [-1,1]) {
    const v=sign*f.d*.215;
    for (let j=-2;j<=2;j++) {
      const u=f.w*.17+j*3.2;
      box(g,'white',f,u,9.12,v,1.48,2.01,.26);
      box(g,'dark',f,u,9.29,v+sign*.14,1.16,1.66,.08);
      if (!tier) box(g,'white',f,u,9.28,v+sign*.2,.09,1.68,.09);
    }
  }
  for (const i of [3,8,13,18]) {
    const [x,z]=ring[i];
    g.cylinder('basalt',x,7.1,z,.61,1.19,8,1.75);
    g.cylinder('white',x,8.29,z,1.04,1.82,8);
    g.cylinder('basalt',x,10.11,z,1.17,.91,8,.12);
    if (tier!==2) for (const sign of [-1,1]) g.box('dark',x,9.03,z+sign*.98,.23,.54,.15);
  }
}
