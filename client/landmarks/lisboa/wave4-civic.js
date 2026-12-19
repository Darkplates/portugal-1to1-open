import { exhibitionHall, joinery, marquee } from './w342-fronts.js';
import { one, quad, series, solid, steps } from './geometry.js';
import { bays, boxPlan, front, ringAt } from './wave4-geometry.js';

export { graca, luzia } from './w342-belvederes.js';

export { alcantara } from './w342-terraces.js';

export { domingos } from './w342-churches.js';

export { carlos } from './w342-older.js';

export { coliseu } from './w342-halls.js';

export { foz } from './w342-residences.js';

export function cinema(g, parts, h) {
  const cinema = one(parts, 'cinema'), f = front(cinema);
  solid(g, cinema, 'white', 0, h - 1.1);
  const b = boxPlan(cinema);
  g.box('white', f.x, h - 1.1, f.z - 5.2, f.w * 0.85, 1.1, 9.8);
  marquee(g, f);
  joinery(g, f, 'lioz', 4, .26, 3.16, .86, 2);
  bays(g, f, { count: 4, base: 0.26, height: 3.16, material: 'slateBlue', trim: 'lioz', width: 0.86 });
  const fins = { ...f, w: f.w * 0.8 };
  joinery(g, fins, 'lioz', 4, 7.8, 10.1, .55, 2);
  bays(g, fins, { count: 4, base: 7.8, height: 10.1, material: 'dark', trim: 'lioz', width: 0.55 });
  g.box('dark', b.x, h - 0.9, b.z - 3.4, b.w * 0.63, 0.15, 0.26);
  if (g.detail === 2) {
    // Stepped central pylon on the Avenida front, with dark slots and
    // continuous lioz string bands above the marquee and the fin band.
    g.box('lioz', f.x, 5.3, f.z + .32, 2.4, h - 6.4, .5);
    g.box('lioz', f.x, h - 3.2, f.z + .32, 3.2, .5, .6);
    for (const y of [6.5, 9.5, 12.5, 15.5, 18.3]) {
      g.box('dark', f.x, y, f.z + .6, 1.4, 1.9, .12);
    }
    for (const y of [5.25, 10.35]) {
      g.box('lioz', f.x, y, f.z + .18, f.w * .85, .35, .36);
    }
  }
}

export { tecnico } from './w342-civic.js';

export { agua } from './w342-stone.js';

export { prazeres } from './w342-entrances.js';

export function casino(g, parts, h) {
  const casino = one(parts, 'casino'), b = boxPlan(casino);
  if(g.geographicElevation) groundBlock(g,casino,'white',15.2,'silver');
  else solid(g, casino, 'white', 0, 15.2, 'silver');
  // Articulate the long white podium: silver string courses, a plinth
  // band and tall framed slate-blue windows on the outward faces that
  // front the street and the sea. The frames are thin relief quads on
  // the existing wall planes, so the footprint and materials stay intact.
  walls(g,casino,face=>{
    const {w,point}=face;
    if(w<4) return;
    const p0=point(0,0), p1=point(1,0);
    if(p1[0]-p0[0]<=.2) return;
    const d=-.03;
    const band=(a,b,y0,y1,key)=>quad(g,key,point(a,y0,d),point(b,y0,d),point(b,y1,d),point(a,y1,d));
    band(0,w,0,.55,'silver');
    band(0,w,6.1,6.4,'silver');
    band(0,w,14.35,14.55,'silver');
    if(!g.detail) return;
    const yaw=-Math.atan2(p1[2]-p0[2],p1[0]-p0[0]);
    const count=Math.max(1,Math.floor(w/7)), pitch=w/count;
    for(let j=0;j<count;j++) {
      const a=j*pitch+pitch*.16, b=(j+1)*pitch-pitch*.16;
      const y0=11.2, y1=13.9, mid=point((a+b)/2,y0+.12,d-.02);
      g.box('slateBlue',mid[0],mid[1],mid[2],b-a-.24,y1-y0-.24,.08,yaw);
      band(a,a+.12,y0,y1,'silver');
      band(b-.12,b,y0,y1,'silver');
      band(a+.12,b-.12,y0,y0+.12,'silver');
      band(a+.12,b-.12,y1-.12,y1,'silver');
    }
  });
  const z = b.z1 - 10.2, width = b.w * 0.71;
  const upper={points:[ringAt(b.x,z-8.1,width,26)]};
  walls(g,upper,face=>{
    const {w,i,rect,point}=face;
    if(i!==1) return rect('white',0,w,15.2,h);
    // The long metal-framed glazed screen is recessed behind the
    // upper facade and sheltered by a projecting horizontal canopy.
    const a=w*.055,d=.95;
    rect('white',0,w,15.2,15.4);
    rect('white',0,a,15.4,24.7);
    rect('white',w-a,w,15.4,24.7);
    rect('white',0,w,24.7,h);
    for(const u of [a,w-a]) {
      const q=[point(u,15.4),point(u,15.4,d),point(u,24.7,d),point(u,24.7)];
      quad(g,'silver',...(u===a ? q : q.reverse()));
    }
    for(const y of [15.4,24.7]) {
      const q=[point(a,y),point(w-a,y),point(w-a,y,d),point(a,y,d)];
      quad(g,'silver',...(y===15.4 ? q : q.reverse()));
    }
  });
  roof(g,upper,'silver',h);
  const f = { x: b.x, z: z + 4.37, w: width, yaw: 0 };
  g.box('silver',f.x,15.4,f.z-.16,width*.89,9.3,.12);
  bays(g, f, { count: 13, base: 15.4, height: 9.3, material: 'slateBlue', width: 0.88 });
  g.box('silver', f.x, 24.9, f.z + 0.58, width + 1.6, 0.36, 1.3);
  const entry = { ...f, z: b.z1 - 0.78, w: b.w * 0.73 };
  g.box('white', entry.x, 0, entry.z - 3.7, entry.w, 6.6, 7.4);
  bays(g, entry, { count: 11, base: 0.25, height: 5.25, material: 'slateBlue', trim: 'silver', width: 0.93 });
  g.box('silver', entry.x, 6.55, entry.z + 1.17, entry.w * 0.96, 0.6, 3.72);
  joinery(g, f, 'silver', 13, 15.4, 9.3, .88, 3);
  joinery(g, entry, 'silver', 11, .25, 5.25, .93, 4);
  if (g.detail) {
    // Silver fins stand between the upper glass bays in the deeper
    // screen recess, with a shaded band under the canopy edge.
    for (const x of series(14, f.x - width * .45, width * .9 / 13)) {
      g.box('silver', x, 15.4, f.z + .05, .16, 9.3, .2);
    }
    g.box('slateBlue', f.x, 24.68, f.z + .3, width * .92, .22, .4);
    // Pilasters between the entrance bays carry the canopy supports
    // above down to the revolving-door threshold.
    for (const x of series(12, entry.x - entry.w * .45, entry.w * .9 / 11)) {
      g.box('silver', x, .25, entry.z + .18, .18, 5.25, .3);
    }
  }
  g.box('silver', f.x, 27.5, f.z, width + .6, .48, .85);
  if (g.detail) {
    for (const x of series(12, entry.x - entry.w*.45, entry.w*.9/11)) {
      g.box('silver', x, 6.37, entry.z + 1.2, .19, .2, 3.55);
    }
    // Revolving entrance under the central bay.
    g.cylinder('slateBlue', entry.x, .84, entry.z + 1.25, 1.54, 3.25, 16);
    g.cylinder('silver', entry.x, 4.09, entry.z + 1.25, 1.65, .25, 16);
    for (const a of series(9, -Math.PI/2, Math.PI/8)) {
      g.box('silver', entry.x + 1.54*Math.sin(a), .84, entry.z + 1.25 + 1.54*Math.cos(a), .09, 3.25, .09);
    }
  }
  // Art Deco cresting over the entrance canopy and silver mouldings over
  // the upper glazed screen, all below the 28 m roof.
  const front=(key,x0,x1,y0,y1,z)=>quad(g,key,[x0,y0,z],[x1,y0,z],[x1,y1,z],[x0,y1,z]);
  const canopyZ=entry.z+1.9;
  const crest=(x0,x1,y0,y1)=>front('white',entry.x+x0,entry.x+x1,y0,y1,canopyZ);
  const screenZ=z-8.1+13+.02;
  if(g.detail) {
    crest(-5.5,5.5,7.15,8.75);
    crest(-4.2,4.2,8.75,9.35);
    crest(-2.2,2.2,9.35,9.9);
    front('silver',entry.x-5.5,entry.x+5.5,8.62,8.75,canopyZ+.01);
    front('silver',entry.x-4.2,entry.x+4.2,9.22,9.35,canopyZ+.01);
    front('silver',entry.x-2.2,entry.x+2.2,9.78,9.9,canopyZ+.01);
    for(const side of [-1,1]) {
      const px=entry.x+side*entry.w*.36;
      front('white',px-.7,px+.7,7.15,8.55,canopyZ);
      front('silver',px-.9,px+.9,8.55,8.95,canopyZ+.01);
    }
    const x0=b.x-width/2, x1=b.x+width/2;
    front('silver',x0,x1,25.35,25.55,screenZ);
    front('silver',x0,x1,27.0,27.2,screenZ);
    for(const side of [-1,1]) {
      const px=b.x+side*(width/2-.55);
      front('silver',px-.15,px+.15,24.7,27.4,screenZ);
    }
  } else {
    crest(-5.5,5.5,7.15,8.75);
    crest(-4.2,4.2,8.75,9.35);
    front('silver',entry.x-5.5,entry.x+5.5,8.62,8.75,canopyZ+.01);
    front('silver',b.x-width/2,b.x+width/2,25.35,25.55,screenZ);
  }
  steps(g, 'white', entry.x, entry.z + 0.35, entry.w, 0.84, 5.2, 8);
}

export function lopes(g, parts, h) {
  exhibitionHall(g, one(parts, 'hall'), h);
}

export { aquario } from './w342-terminal.js';

export { oeiras } from './w342-courts.js';

export { azulejo } from './w342-frontages.js';

export { bocage } from './w342-juliao.js';
import { groundBlock, roof, walls } from './w342-envelopes.js';
