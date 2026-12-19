import { quad, SIDES } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { box, hip } from './w342-complexes.js';

export function frigate(g,[p],h) {
  const deck=9.5;
  walls(g,p,f=>{
    const {w,rect,point}=f;
    // Keep the sheer at the measured edge. Narrow the hull below
    // the waterline stripe towards the longitudinal centre of each end.
    const rib=(u,y,k)=>{
      const [x,,z]=point(u,y);
      const axis=1-1.78*(x+31.27)/63.19;
      return [x+Math.max(0,-x-28)*.25*(1-k),y,axis+k*(z-axis)];
    };
    const bands=[[0,.35],[1.68,.78],[3.32,.96],[4.32,1]];
    for(let i=1;i<bands.length;i++) {
      const a=bands[i-1],b=bands[i];
      quad(g,i===3 ? 'navy' : 'oxidized',rib(0,...a),rib(w,...a),rib(w,...b),rib(0,...b));
    }
    rect('navy',0,w,4.32,5.08);
    rect('white',0,w,5.08,5.38);
    f.bays('white','navy','wood',5.38,6.42,3.04,.43,g.detail===2 ? .23 : 0);
    rect('white',0,w,6.42,6.74);
    rect('navy',0,w,6.74,8.48);
    rect('wood',0,w,8.48,8.66);
    rect('navy',0,w,8.66,deck);
    rect('wood',0,w,deck,deck+.24);
    if(g.detail) {
      const count=Math.ceil(w/(g.detail===2 ? 1.53 : 3.64));
      for(let j=0;j<count;j++) rect('wood',w*j/count,w*j/count+.095,deck+.24,deck+.97);
      rect('wood',0,w,deck+.97,deck+1.12);
      if(g.detail===2) rect('wood',0,w,deck+.56,deck+.65);
    }
  });
  roof(g,p,'wood',deck);
  const cabin=box(-28.14,-1.96,-21.65,3.89);
  walls(g,cabin,f=>{
    f.rect('navy',0,f.w,deck,10.06);
    f.bays('white','navy','wood',10.06,11.31,1.51,.59,.18,1);
    f.rect('wood',0,f.w,11.31,11.58);
  });
  hip(g,-28.14,-1.96,-21.65,3.89,11.58,12.12,'wood');
  for(const x of [-11,7,18]) {
    g.box('wood',x,deck,0,3.84,.49,2.38);
    if(g.detail) for(let j=-2;j<=2;j++) g.box('navy',x+j*.67,9.99,0,.19,.09,2.19);
  }
  // Transverse lengths shorten at the stern. All stays terminate on
  // the deck or on a mast and share the same rake as the yard centres.
  const tops=[];
  for(const [x,z,top,span] of [[-18.2,.89,h-7,4.24],[-3.29,.34,h,5.03],[14.12,-.1,h-4.5,4.74]]) {
    const at=y=>[x-.96*(y-deck)/(top-deck),y,z];
    const head=at(top-.19);
    tops.push(head);
    g.beam('wood',at(deck),head,.52,.52,true);
    g.cylinder('wood',head[0],top-.26,z,.18,.26,8,.52);
    for(let j=0;j<3;j++) {
      const y=top-4.26-j*6.37,[u]=at(y),r=span*(.6+j*.19);
      g.beam('wood',[u,y,z-r],[u,y,z+r],.22);
      if(g.detail) for(const s of SIDES) g.beam('navy',[u,y,z+s*r],at(y+3.68),.077);
    }
    const y=top-16.18;
    g.cylinder('wood',at(y)[0],y,z,1.17,.41,12,.91);
    if(g.detail) for(const s of SIDES) for(const dx of g.detail===2 ? [-2.4,-.8,.8,2.4] : [-1.4,1.4])
      g.beam('navy',[x+dx,deck,z+s*(span-.74)],at(y+.32),.085);
  }
  g.chain('navy',tops,.11);
  const tip=[30.36,15.46,-.68];
  g.beam('wood',[21.66,deck,-.46],tip,.33);
  g.beam('navy',tip,tops[2],.085);
}
