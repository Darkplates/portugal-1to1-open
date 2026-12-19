import { getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { project, unproject, tileOf } from '../../shared/geo.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

const read = tileReader('data/tiles-v10');
const world = createWorld(read);
// Local east, height relative to mount, south; an eye angle limits views
// to the altered front when the target is on a single known elevation.
const targets = {
  'museu-nacional-ferroviario': [[-15.362,3.8,-14.071, 180]],
  'museu-jose-malhoa': [[-.33,4.6,7.83,0],[-.33,6.6,7.83,0]],
  'casa-dos-patudos': [[-11.98,5.1,14.02,0]],
  'se-da-guarda': [[.74,9.3,25.99,0]],
  'aldeia-do-piodao': [[-.83,4.5,10.06,0]],
  'aldeia-de-monsanto': [[0,8,0],[4,6,7]],
  'palacio-da-quinta-da-cardiga': [[1.617,3.5,11.148,38]],
  'museu-santa-joana': [[35.38,5.5,28.975,0]],
};

function candidates(site, list) {
  const origin = project(site.zone,site.lon,site.lat);
  const c=Math.cos(site.rotationDeg*Math.PI/180),s=Math.sin(site.rotationDeg*Math.PI/180);
  const base=world.ground(site.zone,...origin).h;
  const [tileX,tileY]=tileOf(0,...origin);
  const roads=[];
  for(let i=tileX-1;i<=tileX+1;i++) for(let j=tileY-1;j<=tileY+1;j++) {
    const tile=read(site.zone,i,j);
    for(const road of tile?.roads??[]) {
      if(road.cls>16 || road.layer<0)continue;
      for(let k=2;k<road.pts.length;k+=2) {
        const a=[road.pts[k-2]+tile.originX,road.pts[k-1]+tile.originY];
        const b=[road.pts[k]+tile.originX,road.pts[k+1]+tile.originY];
        if(Math.hypot(a[0]-origin[0],a[1]-origin[1])>site.radius+135)continue;
        roads.push([a,b]);
      }
    }
  }
  const roadDistance=(e,n)=>Math.min(Infinity,...roads.map(([a,b])=>{
    const d=[b[0]-a[0],b[1]-a[1]];
    const t=Math.max(0,Math.min(1,((e-a[0])*d[0]+(n-a[1])*d[1])/Math.max(.00001,d[0]**2+d[1]**2)));
    return Math.hypot(e-a[0]-t*d[0],n-a[1]-t*d[1]);
  }));
  const poses=[];
  for(const [x,y,z,view] of list) {
    const a=origin[0]+x*c-z*s,b=origin[1]-x*s-z*c,h=base+y;
    const [lon,lat]=unproject(site.zone,a,b);
    const angles=site.id==='aldeia-do-piodao'||site.id==='palacio-da-quinta-da-cardiga' ? Array.from({length:36},(_,i)=>10*i) : Number.isFinite(view)
      ? [0,-15,15,-30,30,-45,45,-60,60,-75,75].map(x=>x+view)
      : Array.from({length:24},(_,i)=>15*i);
    for(const distance of [31,34,41,49,60,74]) for(const angle of angles){
      const theta=(angle-site.rotationDeg)*Math.PI/180,e=a+distance*Math.sin(theta),n=b-distance*Math.cos(theta);
      const ground=world.ground(site.zone,e,n);
      if(ground.water)continue;
      const road=roadDistance(e,n);
      for(const eye of [1.75,4.2,8,13,19,25,32,39]) {
        const height=+(ground.h+eye).toFixed(2);
        if(Math.hypot(distance,height-h)>80)continue;
        const [eyeLon,eyeLat]=unproject(site.zone,e,n);
        const camera={name:site.id+'-candidate-'+poses.length,lon:eyeLon,lat:eyeLat,h:height,
          yaw:Math.atan2(e-a,b-n),pitch:Math.atan2(h-height,distance),time:15,
          wait:50,weather:'clear_nortada',mode:'fly',date:'2026-06-21',target:{lon,lat,h}};
        if(!checkPose(world,camera).before.bad)poses.push({camera,eye,road,distance});
      }
    }
  }
  // Raster search budgets are split across eye levels to retain a fallback
  // where street-height views are screened by a nearby house or crown.
  return [1.75,4.2,8,13,19,25,32,39].flatMap(eye=>poses.filter(p=>p.eye===eye).sort((a,b)=>
    (Math.min(a.road,18)+.14*a.distance)-(Math.min(b.road,18)+.14*b.distance)).slice(0,36))
    .map(p=>p.camera);
}

const requested=process.argv.slice(2);
console.log(JSON.stringify(Object.entries(targets).filter(([id])=>!requested.length||requested.includes(id))
  .flatMap(([id,points])=>candidates(LANDMARKS.find(row=>row.id===id),points))));



