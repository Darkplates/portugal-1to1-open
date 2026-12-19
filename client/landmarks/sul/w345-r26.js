import { archCurve } from '../geometry.js';
import { rectangle, shellFaces } from './w345-faces.js';
import { course, panel } from './w345-monuments.js';
import { baseOf } from './wave4-geometry.js';

// The offset profiles follow the same spring line. Shape and depth survive
// reduction to the middle tier without preserving every carved moulding.
export function archivolt(f, { x, y, half, spring, rise, depth, pointed = false, tier = 0 }) {
  const segments = tier ? 6 : 12;
  const shape = inset => [[x-half+inset,y+inset*.16],[x+half-inset,y+inset*.16],
    ...archCurve(2*(half-inset),rise-inset,pointed,segments).reverse()
      .map(([u,h])=>[x+u,y+spring+h])];
  const lip = Math.min(.25,half*.17);
  const layers = [[shape(0),0],[shape(lip),.13,'lioz']];
  if (!tier) layers.push([shape(lip+.065),.24,'lioz']);
  layers.push([shape(tier ? lip : lip+.065),depth,'lioz']);
  f.opening(layers,'dark');
}

export function bernardasPortal(f,x,tier) {
  archivolt(f,{x,y:.98,half:1.75,spring:3.26,rise:1.40,depth:1.02,tier});
  panel(f,'lioz',x-2.23,6.12,4.46,.30,.15);
  panel(f,'lioz',x-.61,6.55,1.22,.47,.12);
  for (const sign of [-1,1]) {
    const u=x+sign*2.35;
    panel(f,'lioz',u-.22,1.03,.44,4.84,.13);
    const finial=[[u-.35,6.53],[u+.35,6.53],[u+.29,6.82],[u+.17,7.02],
      [u+.22,7.25],[u,7.55],[u-.22,7.25],[u-.17,7.02],[u-.29,6.82]];
    f.opening([[finial,0],[finial,.095,'lioz']],'lioz');
  }
}

export function sertorioLoggia(f,x,tier) {
  for (const bay of [-1,0,1]) {
    const u=x+bay*3.65, half=bay ? 1.30 : 1.42;
    archivolt(f,{x:u,y:5.86,half,spring:2.40,rise:1.47,depth:.91,pointed:true,tier});
    const rail=tier ? 4 : 7, w=half*1.54;
    f.bar('lioz',u-w/2,5.94,w,.24,.91,.13);
    f.bar('lioz',u-w/2,6.91,w,.12,.91,.15);
    for(let j=0;j<rail;j++) {
      f.bar('lioz',u+w*((j+.5)/rail-.5)-.055,6.18,.11,.73,.91,.24);
    }
  }
}

export function misericordiaWalls(g,part,eave,front,tier) {
  shellFaces(g,part,baseOf(part),eave,'white',(f,i,k)=>{
    const x=f.w/2,[e,,n]=f.point(x,0);
    if(k) return;
    if (Math.hypot(e-front.x,n-front.z)>.002) {
      // Ember R6: the long side and back faces were blank shell. Add a
      // lioz plinth course on every outer face and lioz-framed windows
      // at the front window's level (high-detail near tier).
      if (f.w>=9) {
        course(f,.25,'lioz',.45);
        if (!tier && g.detail>=2) {
          const n=f.w>20 ? 3 : f.w>16 ? 2 : 1;
          for (let j=0;j<n;j++) {
            const u=(j+.5)*f.w/n;
            const inner=rectangle(u-.55,4.4,1.1,1.79);
            f.opening([[rectangle(u-.72,4.23,1.44,2.13),0],[inner,.12,'lioz'],
              [inner,.42,'lioz']],'dark');
          }
        }
      }
      return;
    }
    const lintel=rectangle(x-1.10,.17,2.2,2.80);
    const throat=rectangle(x-.90,.20,1.80,2.58);
    f.opening([[lintel,0],[throat,.13,'lioz'],[throat,.73,'lioz']],'dark');
    const window=rectangle(x-.72,4.76,1.44,1.92);
    f.opening([[rectangle(x-.90,4.59,1.8,2.25),0],
      [window,.105,'lioz'],[window,.39,'lioz']],'dark');
    f.bar('lioz',x-.073,4.76,.146,1.92,.39,.09);
    if(!tier) f.bar('lioz',x-.72,5.63,1.44,.125,.39,.11);
  });
}

export function traceriedParapet(f,tier) {
  const count=Math.floor(f.w/(tier ? 4.5 : 2.1));
  for (let j=0;j<count;j++) {
    const u=f.w*(j+.5)/count;
    const r=tier ? .37 : .43;
    const tracery=[[u-r,11.63],[u-r*.67,11.94],[u-r*.22,11.96],
      [u,12.11],[u+r*.22,11.96],[u+r*.67,11.94],[u+r,11.63],
      [u+r*.63,11.58],[u,11.35],[u-r*.63,11.58]];
    f.opening([[tracery,0],[tracery,.105,'lioz']],'lioz');
  }
  course(f,12.18,'lioz',.075);
}

export function gracaAtlante(g,x,z,side) {
  // Seat, torso and stone globe occupy the old acroterion envelope.
  // Knees and arms lean forward within the ledge depth.
  g.box('lioz',x,12.65,z,1.26,1,1.25);
  g.ball('lioz',x,14.24,z-.09,.52,.65,.38);
  g.ball('lioz',x+side*.08,14.99,z+.025,.273,.32,.28);
  g.ball('lioz',x,15.77,z-.24,.64,.64,.60);
  for(const s of [-1,1]) {
    const u=x+s*.28;
    g.beam('lioz',[u,13.97,z-.06],[u+s*.08,13.92,z+.44],.31,.32);
    g.beam('lioz',[u+s*.08,13.92,z+.44],[u+s*.04,13.67,z+.46],.25,.25);
    const raised=s===side;
    g.beam('lioz',[x+s*.37,14.53,z-.10],[x+s*.52,14.26,z+.16],.23,.25);
    g.beam('lioz',[x+s*.52,14.26,z+.16],
      [x+s*.39,raised ? 15.43 : 14.01,z+.27],.19,.21);
  }
  g.beam('lioz',[x+side*.43,13.68,z+.34],[x+side*.43,16.59,z+.34],.072,.072);
}

export function franciscanGalilee(f,tier) {
  const step=Math.min(4.21,f.w/5.24), x=f.w/2;
  for(let j=-2;j<=2;j++){
    const u=x+step*j, center=!j, outer=Math.abs(j)===2;
    archivolt(f,{x:u,y:.46,half:center ? 1.86 : outer ? 1.24 : 1.52,
      spring:center ? 3.5 : 3.08,rise:center ? 1.83 : outer ? 1.14 : 1.45,
      depth:2.23,pointed:center,tier});
  }
  course(f,7.86,'lioz',tier===2 ? .32 : .41);
  if(tier===2) return;
  for(const j of [-2.5,-1.5,-.5,.5,1.5,2.5]){
    const u=x+j*step;
    panel(f,'lioz',u-.175,.18,.35,7.42,.16);
  }
  if(!tier) course(f,8.48,'lioz',.20);
}
