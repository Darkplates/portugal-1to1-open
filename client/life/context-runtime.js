import {submitSurfer} from './surf-group.js';
import {crews,menderOffset} from './mender-offset.js';
import {submitNight} from './night.js';
// Context actors never enter the navigation graph or change walker seeds.
// Time is local civil seconds for availability, advancing Life seconds for motion.
export function activityOpen(kind,hour) {
  if(kind==='queue')return hour>=7 && hour<11.5;
  if(kind==='cards')return hour>=14 && hour<18.5;
  if(kind==='net')return hour>=7 && hour<17;
  return hour>=7 && hour<19;
}

const mod=(a,n)=>((a%n)+n)%n;
const colours=[0x147f87,0xb14837,0x5577a1,0xf2d096,0x67475d,0x36874b];

export function activityPose(site,time) {
  if(site.line){
    // Ease to walking pace at the end of the validated run and turn
    // around there. Distance, rather than time, drives foot and crank phase.
    const {line,length}=site,bike=site.kind==='ride',speed=bike?4.7:site.kind==='walk'?1.32:site.kind==='board'?1.13:2.86;
    const lap=length/speed+1, t=mod(time+site.id%61,2*lap);
    const reverse=t>=lap,u=t%lap;
    const travel=u<1?u*u*.5:u>lap-1?lap-1-(lap-u)**2*.5:u-.5;
    const d=Math.min(length,Math.max(0,reverse?length-speed*travel:speed*travel));
    let lo=0,hi=line.length-1;
    while(hi-lo>1){
      const mid=(hi+lo)>>1;
      if(line[mid].d<d)lo=mid;else hi=mid;
    }
    const a=line[lo],b=line[hi],k=(d-a.d)/(b.d-a.d);
    const turn=Math.PI*(u<.5?u-.5:u>lap-.5?u-lap+.5:0);
    const phase=Math.floor(mod((reverse?2*length-d:d)/(bike?4.4:2.05),1)*6);
    return {x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k,h:a.h+(b.h-a.h)*k+.056,
      yaw:Math.atan2(a.x-b.x,b.y-a.y)+(reverse?Math.PI:0)+turn,phase,
      grade:Math.atan2((reverse?-1:1)*(b.h-a.h),b.d-a.d)};
  }
  if(site.kind==='surf'){
    // A short ride in, then paddle out lying on the board.
    if(site.seated)return {...site,h:0,yaw:site.yaw+.37*Math.sin(time*.25+site.x)};
    const t=mod(time+(site.phase??0),42),back=t>=12;
    const k=back?(42-t)/30:t/12;
    const turn=Math.PI*(t<.6?t/1.2-.5:t<11.4?0:t<12.6?(t-11.4)/1.2:t<41.4?1:1+(t-41.4)/1.2);
    const d=42*k*k*(3-2*k);
    return {x:site.x-d*Math.sin(site.yaw),y:site.y+d*Math.cos(site.yaw),h:0,
      yaw:site.yaw+turn+.16*Math.sin(d*.29),back};
  }
  return site;
}

export function submitActivities(tile,models,eye,visible,hour,time,ocean,date) {
  for(const site of tile.activities){
    if(site.area){submitNight(site,tile,models,eye,visible,hour,time,date);continue}
    const {kind,id}=site;
    if(!activityOpen(kind,hour))continue;
    const pose=activityPose(site,time);
    if(kind==='surf'){submitSurfer(site,pose,tile,models,eye,visible,ocean,time);continue}
    const e=tile.originX+pose.x,n=tile.originY+pose.y;
    const d2=(e-eye.e)**2+(n-eye.n)**2+(pose.h-(eye.h??pose.h))**2;
    if(d2>95**2 || !visible({e,n,h:pose.h+1},3))continue;
    const draw=(name,x=0,y=0,yaw=pose.yaw,h=pose.h,index=0,grade=0,tilt=0)=>{
      if(tile.pavement && (site.line || kind==='queue')){
        const ground=tile.pavement(e+x,n+y,h);
        if(ground-h<.55)h=Math.max(h,ground+.012);
      }
      const top=colours[(Math.abs(id)+index)%colours.length];
      models.put('local-'+name,{e:e+x,n:n+y,h,tilt},yaw,grade,id,0,0,{top});
    };
    if(site.line){
      draw(kind+'-'+pose.phase,0,0,pose.yaw,pose.h,0,pose.grade);
    }else if(kind==='net'){
      draw('rack-'+site.crew);
      for(const seat of crews[site.crew]){
        const [side,,variant]=seat;
        const a=pose.yaw+(side>0?Math.PI:0);
        const stitch=Math.sin(time*2.7+variant*2)>0?1:0;
        const [u,v]=menderOffset(pose.yaw,seat);
        draw('mender-'+(2*variant+stitch),u,v,a);
      }
    }else if(kind==='cards'){
      draw('table');
      for(let i=0;i<4;i++){
        const a=pose.yaw+i*Math.PI/2;
        draw('elder-'+(i%2),.865*Math.sin(a),-.865*Math.cos(a),a,pose.h,i);
      }
    }else if(kind==='queue'){
      for(let i=0;i<4;i++){
        const s=[-1.42,-.47,.47,1.42][i];
        const offset=i%2?.072:-.07;
        draw('customer-'+(3-i),site.dx*s-site.dy*offset,site.dy*s+site.dx*offset,
          site.yaw+.15*Math.sin(time+i),site.heights[i],i);
      }
    }
  }
}
