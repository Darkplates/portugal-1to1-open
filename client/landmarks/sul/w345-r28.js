import { archCurve } from '../geometry.js';
import { arched, rectangle } from './w345-faces.js';
import { mix } from './w240-masonry.js';

// Divide a single large glazed opening with stone mullions and a transom.
export function theatreWindow(f,x,y,tier) {
  const shape=arched(x,y,2.38,2.24,2.02,tier ? 7 : 12);
  const inner=arched(x,y+.13,2.14,2.04,1.88,tier ? 7 : 12);
  f.opening([[shape,0],[inner,.18,'lioz'],[inner,.67,'lioz']],'dark');
  for(const u of [x-.74,x+.74]) f.bar('lioz',u-.087,y+.13,.174,3.54,.67,.23);
  f.bar('lioz',x-2.14,y+1.91,4.28,.19,.67,.25);
  if(!tier) f.bar('lioz',x-.065,y+2.10,.13,1.98,.67,.27);
}

export function segmentedCrown(mesh,edge,w,base,peak,tier) {
  const profile=tier===2 ? [[.13,.24],[.50,1],[.87,.24]]
    : [[.13,.24],[.24,.49],[.36,.82],[.50,1],[.64,.82],[.76,.49],[.87,.24]];
  for(let i=1;i<profile.length;i++){
    const [u,h]=profile[i-1], [v,k]=profile[i];
    const [a,b,c,d]=edge.rect(u*w,v*w,.04,1.28);
    mesh.course('white',a,b,d,c,base,base,base+(peak-base)*h,base+(peak-base)*k,
      i===1 || i===profile.length-1);
  }
}

export function bulbCap(mesh,x,z,y,top,tier) {
  const height=top-y, count=tier===2 ? 8 : 10;
  const profile=[[1.52,0],[1.61,.22],[1.29,.50],[.62,.76],[.2584,1]];
  const p=([radius,t],a)=>[x+radius*Math.cos(a),y+height*t,z+radius*Math.sin(a)];
  for(let i=0;i<count;i++){
    const a=2*Math.PI*i/count, b=2*Math.PI*(i+1)/count;
    for(let j=1;j<profile.length;j++){
      const lo=profile[j-1],hi=profile[j];
      mesh.quad('tile',p(lo,a),p(hi,a),p(hi,b),p(lo,b));
    }
  }
}

export function horseshoeGallery(f,x,y,half,tier) {
  const points=(r,lift)=>{
    const arch=archCurve(2*r,1.22-lift,false,tier ? 6 : 12);
    return [[x-r*.83,y+lift],[x+r*.83,y+lift],
      ...arch.reverse().map(([u,h])=>[x+u,y+1.78+h])];
  };
  const lip=points(half,0), inner=points(half-.16,.055);
  f.opening([[lip,0],[inner,.19,'tile'],[inner,1.14,'lioz']],'dark');
  if(!tier) f.bar('dark',x-.045,y+.055,.09,2.50,1.14,.81);
}

export function dormer(mesh,ring,top,tier) {
  const [a,b,c,d]=ring, eave=top-.49;
  const centreFront=mix(a,b,.5), centreBack=mix(c,d,.5);
  const p=([x,z],h)=>[x,h,z];
  const front=p(centreFront,top), back=p(centreBack,top);
  mesh.triangle('lioz',p(a,eave),p(b,eave),front);
  mesh.triangle('lioz',p(c,eave),p(d,eave),back);
  mesh.quad('schist',p(b,eave),p(c,eave),back,front);
  mesh.quad('schist',p(d,eave),p(a,eave),front,back);
  if(!tier) {
    // The stone cornice returns into each cheek of the dormer.
    mesh.course('lioz',a,b,d,c,eave-.15,eave-.15,eave,eave);
  }
}

export function shoulderWindow(f,x,y,half,tier) {
  const outer=arched(x,y,half,1.92,.53,tier ? 6 : 10);
  const inner=arched(x,y+.10,half-.16,1.80,.43,tier ? 6 : 10);
  const layers=tier ? [[outer,0],[inner,.46,'lioz']]
    : [[outer,0],[inner,.15,'lioz'],[inner,.58,'lioz']];
  f.opening(layers,'dark');
  if(!tier) {
    f.bar('dark',x-.061,y+.10,.122,2.09,.58,.21);
    f.bar('dark',x-half+.16,y+.97,2*(half-.16),.10,.58,.27);
  }
}

export function stationShield(f,x,y) {
  const cartouche=[[x-.45,y+.42],[x+.45,y+.42],[x+.38,y-.11],[x,y-.35],[x-.38,y-.11]];
  f.opening([[cartouche,0],[cartouche,.16,'blue']],'blue');
  f.relief('white',rectangle(x-.18,y-.06,.36,.33),.16,.065);
}
