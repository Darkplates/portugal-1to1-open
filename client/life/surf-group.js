// The same wet-lane validation applies to the staggered riders and to
// the line-up seaward of the ride. Local +X is along the wave front.
export const SURF_REACH=250;

export function surfable(swell) {
  return swell?.height >= .48 && swell.height <= 2.85 && swell.period >= 6 && swell.period <= 20;
}

export function surfGroup(lane,wet){
  const c=Math.cos(lane.yaw),s=Math.sin(lane.yaw),group=[];
  for(const [across,along,phase] of [[0,0,0],[-10,0,10.5],[10,0,21],[20,0,31.5],
      [3.8,4,null],[-5,-8,null],[12,-13,null]]){
    const x=lane.x+c*across-s*along,y=lane.y+s*across+c*along;
    let valid=true;
    const seated=phase===null;
    for(let d=seated?-2:0;d<=(seated?2:42) && valid;d++){
      for(const w of [-2,0,2])if(!wet(x-d*s+w*c,y+d*c+w*s)){valid=false;break}
    }
    if(valid)group.push({...lane,x,y,phase,seated});
  }
  return group;
}

export function surferPose(site,pose,tile,eye,visible,ocean,time){
  const e=tile.originX+pose.x,n=tile.originY+pose.y;
  const d2=(e-eye.e)**2+(n-eye.n)**2;
  if(d2>SURF_REACH**2)return;
  const read=ocean?.sampleSurface;
  const h=read?.call(ocean,e,n);
  if(!Number.isFinite(h) || !visible({e,n,h:h+.8},5))return;
  if(!surfable(ocean.getSwell?.(tile.zone,e,n)))return;
  const distance=d2+(h-(eye.h??h))**2;
  if(distance>SURF_REACH**2)return;
  const far=distance>=150**2;
  let pitch=0,tilt=0;
  if(!far && read){
    const c=Math.cos(pose.yaw),s=Math.sin(pose.yaw);
    const slope=(u,v)=>{
      const a=ocean.sampleSurface(e+u,n+v),b=ocean.sampleSurface(e-u,n-v);
      return Number.isFinite(a)&&Number.isFinite(b)?Math.atan((a-b)*.5):0;
    };
    pitch=slope(-s,c);
    tilt=slope(c,s);
  }
  const role=site.seated?'surfWait':pose.back?'paddle':'surf';
  const base=h+(far?.17:.077);
  return { model: 'local-'+role+(far?'Far':''), at: {e,n,h:base,tilt:tilt+.046*Math.sin(time*1.6+site.x)},
    yaw: pose.yaw, pitch, seed: site.id };
}

export function submitSurfer(site,pose,tile,models,eye,visible,ocean,time){
  const p = surferPose(site,pose,tile,eye,visible,ocean,time);
  if (p) models.put(p.model,p.at,p.yaw,p.pitch,p.seed);
}

