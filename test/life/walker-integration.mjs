import {LifeModels} from '../../client/life/models.js';
import {walkerFurniture} from '../../client/life/walker-clearance.js';
import {crowdFeet} from '../../client/life/crowd-gait.js';
import {SHOE_SIDE,SOLE_HEIGHT,SOLE_OFFSET} from '../../client/life/crowd-geometry.js';
import {laneSurface} from '../../client/life/lane-surface.js';

// Inspect the final submitted pose, after spacing and LOD selection.
// This pass is separate from the digest. A new hash cannot bless a
// missing physical seat or a walker embedded in a wall.
export function auditFrame(input,life,sample){
  const seats=[],solids=[],paving=new Map();
  for(const t of input.tiles){
    const fit=walkerFurniture(t);
    for(const b of t.instances??[]){
      if(!/bench|fountain/.test(b.model))continue;
      const m=b.matrices;
      for(let i=0;i<m.length;i+=16)seats.push({e:t.originX+m[i+12],n:t.originY-m[i+14],model:b.model});
    }
    for(const b of fit?.batches??[]){
      if(b.season || !['box','cylinder'].includes(b.model))continue;
      const a=b.matrices;
      for(let j=0;j<a.length;j+=16){
        const w=Math.hypot(a[j],a[j+2]),l=Math.hypot(a[j+8],a[j+10]),h=a[j+5];
        if(!(w*l>0) || h<.03)continue;
        const e=t.originX+a[j+12],n=t.originY-a[j+14],z=a[j+13];
        if(Math.abs(w-.40)+Math.abs(l-.39)+Math.abs(h-.046)<.001)seats.push({e,n,z:z+h/2,model:'chair'});
        solids.push({e,n,z,w,l,h,c:a[j]/w,s:-a[j+2]/w});
      }
    }
    const mesh=laneSurface(t,null,m=>['gnd.asphalt','gnd.calcada','gnd.sett','gnd.dirt'].includes(m.key)?[0,m.indices.length]:null);
    if(mesh)paving.set(t.originX+'/'+t.originY,mesh);
  }
  const poses=new Map(),put=LifeModels.prototype.put;
  LifeModels.prototype.put=function(model,at,yaw,grade,seed,gait,speed,look,fade,surface,weather,seat){
    const result=put.apply(this,arguments);
    if(model.startsWith('walker') && model!=='walkerShadow'){
      const b=this.batches.get(model);
      const {x:width,y:stature}=this.temp.scale;
      const feet=b.feet.array.slice((b.used-1)*4,b.used*4);
      poses.set([at.e,at.n,at.h].join(),{...at,width,stature,yaw,feet,seed,gait,speed,seat});
    }
    return result;
  };
  try {sample(0)} finally {LifeModels.prototype.put=put}
  const a={poses:poses.size,seated:0,diners:0,stance:0,worst:0,issues:[]};
  const {world}=life.ctx;
  for(const {e,n,h,seat,yaw,feet,width,stature,gait,speed,seed} of poses.values()){
    if(world.collideCircle(e,n,.14,h+.09,h+1.65).hit)a.issues.push(['building',seed]);
    if(seat){
      a.seated++;
      const kind=life.simulation.squareGuests.find(p=>p.seed===seed)?.kind;
      if(kind==='terrace')a.diners++;
      const match=seats.some(p=>kind==='terrace'?p.model==='chair' && Math.hypot(p.e-e,p.n-n,p.z-h-seat)<.002:
        p.model.includes(kind) && Math.hypot(e-p.e,n-p.n)<(kind==='bench'?.03:1.5));
      if(!match)a.issues.push(['unsupported',kind,seed,e,n]);
    }
    // A chair back and seat support a sitter. Test above the backrest
    // for other solid obstructions, and the full body for standing poses.
    {
      for(const b of solids){
        if(h+(seat?seat+.38:.09)>b.z+b.h/2 || h+(seat?seat+.98:1.65)<b.z-b.h/2)continue;
        const x=e-b.e,y=n-b.n;
        if(Math.abs(x*b.c+y*b.s)<b.w/2+.14 && Math.abs(x*b.s-y*b.c)<b.l/2+.14){
          a.issues.push(['decor',seed]);break;
        }
      }
    }
    const cycle=[0,0,0,0];
    if(speed>0)crowdFeet(gait,width,cycle);
    for(let i=0;i<4;i+=2){
      if(cycle[i]>0)continue;
      const x=(i-1)*SHOE_SIDE*width,z=(feet[i+1]+SOLE_OFFSET)*width;
      const u=e+x*Math.cos(yaw)+z*Math.sin(yaw),v=n+x*Math.sin(yaw)-z*Math.cos(yaw);
      const floor=paving.get(Math.floor(u/512)*512+'/'+Math.floor(v/512)*512)?.(u,v,h)??world.sampleGround(u,v);
      if(!Number.isFinite(floor))continue;
      const gap=h+.022+(SOLE_HEIGHT+feet[i])*stature-floor;
      a.stance++;
      a.worst=Math.max(a.worst,Math.abs(gap));
      if(Math.abs(gap)>.1)a.issues.push(['stance',seed,u,v,gap]);
    }
  }
  return a;
}

