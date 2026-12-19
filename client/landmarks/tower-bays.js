import { archCurve } from './geometry.js';

// A round-headed opening in local facade coordinates. The bell chamber
// has a second inward-facing skin. The lower windows have an inset back.
export function archedBay(wall, stone, backing, width, bottom, top, sill, span, spring, rise, depth, segments) {
  const arch=archCurve(span,rise,false,segments).map(([x,y])=>[x,spring+y]);
  const p=wall.point, r=span/2, half=width/2;
  function panel(...face) {
    stone.face(...face.map(([x,y])=>p(x,y)));
    if(!backing) stone.face(...face.reverse().map(([x,y])=>p(x,y,-depth)));
  }
  panel([-half,bottom],[half,bottom],[half,sill],[-half,sill]);
  panel([-half,sill],[-r,sill],[-r,top],[-half,top]);
  panel([r,sill],[half,sill],[half,top],[r,top]);
  for(let i=1;i<arch.length;i++){
    const a=arch[i-1], b=arch[i];
    panel(a,b,[b[0],top],[a[0],top]);
  }
  const edge=[[-r,sill],[r,sill],...arch.reverse()];
  const back=edge.map(([x,y])=>p(x,y,-depth));
  backing?.face(...back);
  for(const [i,a] of edge.entries()){
    const j=(i+1)%edge.length;
    stone.face(p(...a),p(...edge[j]),back[j],back[i]);
  }
}
