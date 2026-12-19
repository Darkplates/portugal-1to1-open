import { quad, triangle } from '../lisboa/geometry.js';
import { archCurve } from '../geometry.js';

// Sweep a roof section between corresponding points on two surveyed
// gables. Duplicate stations give vertical clerestories. Each end closes
// down to the actual cornice, even on a slightly skewed block.
export function roofSection(g,part,indices,eave,profile) {
  const [a,b,c,d]=indices.map(i=>part.rings[0][i]);
  const section=([t,y])=>[[a,b],[d,c]].map(([[x,z],[u,v]])=>
    [x+t*(u-x),part.y+y,z+t*(v-z)]);
  const foot=([x,,z])=>[x,part.y+eave,z];
  for(let i=1;i<profile.length;i++){
    const [t,y]=profile[i-1], [u,h]=profile[i];
    const [p,q]=section([t,y]), [r,s]=section([u,h]);
    if(t===u){
      quad(g,'detail',p,r,s,q);
      // Window divisions lie directly on the clerestory plane.
      const count=Math.ceil(Math.hypot(p[0]-q[0],p[2]-q[2])/2.3);
      for(let j=1;j<count;j++){
        const shift=Math.sign(y-h)*.002;
        const line=(delta,offset)=>{
          const [a,b]=section([t+offset,y]);
          const foot=a.map((n,k)=>n+(b[k]-n)*(j+delta)/count);
          return [foot,[foot[0],r[1],foot[2]]];
        };
        const [l,k]=line(-.037,0), [m,n]=line(0,shift), [v,w]=line(.037,0);
        quad(g.ranges[1],'trim',l,k,n,m);
        quad(g.ranges[1],'trim',m,n,w,v);
      }
      continue;
    }
    quad(g,'roof',p,r,s,q);
    // Recess the gable infill behind the raised entrance screens.
    const inset=(v,w)=>v.map((n,j)=>n+(w[j]-n)*.38/Math.hypot(w[0]-v[0],w[2]-v[2]));
    for(const [l,k] of [[inset(p,q),inset(r,s)],[inset(s,r),inset(q,p)]]){
      triangle(g,'stone',foot(l),foot(k),k);
      triangle(g,'stone',foot(l),k,l);
    }
    // A raised seam just below each ridge, flush at the lower edge.
    if(h>y){
      const offset=Math.min(.09,.17/(h-y));
      const [m,n]=section([u-offset*(u-t),h-offset*(h-y)]);
      const [v,w]=section([u-offset*.42*(u-t),h-.42*offset*(h-y)+.025]);
      quad(g.ranges[0],'trim',m,v,w,n);
    }
  }
}

// Radiating voussoirs follow the existing through arch. The inner
// arris is embedded in the portal and the keystone stands proud.
export function portalRing(g,f,span,spring,rise,depth,thickness) {
  const arc=delta=>archCurve(span+2*delta,rise+delta,false,12);
  const inner=arc(0), outer=arc(thickness);
  for(const sign of [-1,1]){
    for(let i=1;i<inner.length;i++){
      const key=i===6||i===7, front=depth+(key ? .21 : .14);
      const points=[inner[i-1],inner[i],outer[i],outer[i-1]];
      const ring=d=>points.map(([x,y])=>f.pos([x,spring+y,sign*d]));
      g.facets([...ring(depth-.07),...ring(front)],[
        ['trim',4,5,6,7],['trim',0,1,5,4],['trim',2,3,7,6],
        ['trim',1,2,6,5],['trim',3,0,4,7]
      ]);
      if(i<inner.length-1){
        const [,a,b]=ring(front);
        g.ranges[0].beam('stone',a,b,.055);
      }
    }
  }
}
