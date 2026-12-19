import {hash32} from '../../shared/hash.js';
import {contains} from '../ground/water-footprint.js';
import {nearRestrictedBeach} from './beach-access.js';
import {laneSurface} from './lane-surface.js';

export function fitShorePlay(data,payload) {
  const rallies=data?.play?.filter(p=>p.kind==='rally');
  if(!rallies?.length)return data;
  let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;
  for(const p of rallies){
    const u=Math.abs(p.dx)*p.half+1,v=Math.abs(p.dy)*p.half+1;
    west=Math.min(west,p.x-u);east=Math.max(east,p.x+u);
    south=Math.min(south,p.y-v);north=Math.max(north,p.y+v);
  }
  const support=laneSurface(payload,null,mesh=>{
    if(mesh.key!=='gnd.terrain'||!mesh.indices?.length)return;
    const {indices,positions}=mesh,ranges=[];
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
      const x=positions[a],u=positions[b],v=positions[c];
      const y=-positions[a+2],z=-positions[b+2],w=-positions[c+2];
      if(Math.max(x,u,v)<west||Math.min(x,u,v)>east||Math.max(y,z,w)<south||Math.min(y,z,w)>north)continue;
      if(ranges.at(-1)===i)ranges[ranges.length-1]=i+3;
      else ranges.push(i,i+3);
    }
    return ranges;
  },Infinity);
  if(!support)return data;
  return {...data,play:data.play.map(p=>p.kind!=='rally'?p:({...p,heights:p.heights.map((height,i)=>{
    const t=i-p.half,e=data.originX+p.x+p.dx*t,n=data.originY+p.y+p.dy*t;
    return support(e,n,height)??height;
  })}))};
}

// Plan narrow strips parallel to real mapped shoreline segments. Reserve
// the full strip before filling the beach with parasols and towels.
export function planShore(tile,areas,shore,height,safe,occupy,alternates=false){
  const sites=[];
  let spareRally;
  if(!shore)return sites;
  for(const a of areas){
    const edges=shore.edges.filter(r=>r.length>=5).sort((a,b)=>b.length-a.length);
    for(const edge of edges){
      if(sites.length>=9)break;
      const {dx,dy}=edge;
      const u=edge.x+dx*edge.length/2,v=edge.y+dy*edge.length/2;
      if(u< -40||v< -40||u>552||v>552)continue;
      const id=hash32(a.id,Math.round(u*10),Math.round(v*10));
      for(const depth of [4,6,8,11,15,20,26,32,38]){
        const x=u-dy*depth,y=v+dx*depth;
        if(!contains(a,x,y)||!safe(a,x,y)||height(x,y)<.4)continue;
        if(sites.some(b=>(b.x-x)**2+(b.y-y)**2<32**2))break;
        const wide=contains(a,u-dy*33,v+dx*33) && contains(a,u-dy*6,v+dx*6);
        const kind=['walk','family','rally'].find(k=>(k!=='rally'||wide&&depth>=8) &&
          !sites.some(b=>b.kind===k)) ?? (wide&&depth>=8?'rally':id%2?'family':'walk');
        const half=kind==='walk'?7:kind==='rally'?4:2;
        const heights=[];
        for(let i=-half;i<=half;i++){
          const px=x+i*dx,py=y+i*dy,h=height(px,py);
          if(px<2||py<2||px>510||py>510||!(h>=.38&&h<4.2)||
            heights.length && Math.abs(heights.at(-1)-h)>.2 ||
            nearRestrictedBeach(tile,px,py)||!safe(a,px,py))break;
          heights.push(h);
        }
        if(heights.length!==2*half+1)continue;
        for(let i=-half;i<=half;i++)occupy(x+i*dx,y+i*dy,1.05);
        const site={x,y,dx,dy,id,kind,half,depth,heights};
        sites.push(site);
        // A wide, long strip can host a rally when the other strips fail
        // the dry-sand check. Preserve its reserved footprint and seed.
        if(alternates&&!spareRally&&kind==='walk'&&depth>=8&&[-4,0,4].every(u=>
          [-1.4,1.4].every(v=>safe(a,x+u*dx-v*dy,y+u*dy+v*dx))))
          spareRally=site;
        break;
      }
    }
  }
  if(spareRally&&!sites.some(s=>s.kind==='rally'&&Math.hypot(s.x-spareRally.x,s.y-spareRally.y)<95))
    spareRally.afternoonRally=true;
  return sites;
}

export function planBeachPlay(tile,areas,shore,source,height,safe,occupy){
  const sites=planShore(tile,areas,shore,height,safe,()=>{});
  if(source){
    const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
    for(const p of planShore(tile,areas,source,height,safe,()=>{},true)){
      if(p.kind!=='rally'&&!p.afternoonRally)continue;
      if(sites.some(s=>s.kind!=='rally'&&gap(s,p)<17))continue;
      const old=sites.findIndex(s=>s.kind==='rally'&&gap(s,p)<24);
      if(old<0&&(sites.length>=9||sites.some(s=>gap(s,p)<24)))continue;
      const rally=p.afternoonRally?{...p,kind:'rally',half:4,heights:p.heights.slice(3,-3)}:p;
      if(old>=0)sites[old]=rally;
      else sites.push(rally);
    }
  }
  for(const p of sites)for(let i=-p.half;i<=p.half;i++)occupy(p.x+i*p.dx,p.y+i*p.dy,1.05);
  return sites;
}

export function shorePose(site,d){
  const {x,y,dx,dy,heights,half}=site;
  const k=Math.min(half*2-1,Math.floor(d+half));
  return {x:x+d*dx,y:y+d*dy,h:heights[k]+(heights[k+1]-heights[k])*(d+half-k)+.024};
}

const shirts=[0xdd642f,0x236ca1,0x24a49d,0xc7314c,0xf5bd36,0xf2edd9];
export function playGroup(site,tile,models,time,ocean){
  const {id,dx,dy,kind}=site;
  const yaw=Math.atan2(-dx,dy),t=time+id%149;
  const at=d=>{
    const p=shorePose(site,d);
    return {e:tile.originX+p.x,n:tile.originY+p.y,h:p.h};
  };
  function dry(p){
    const water=ocean?.sampleSurface?.(p.e,p.n);
    return !Number.isFinite(water)||water+.23<p.h;
  }
  const draw=(name,p,angle,index=0)=>models.put('local-'+name,p,angle,0,id+index,0,0,
    {top:shirts[(id+index)%shirts.length]});
  if(kind==='walk'){
    const cycle=t%22,reverse=cycle>=11,phase=cycle%11;
    const d=(reverse?-1:1)*(-6.5+13*phase/11);
    const p=at(d);
    if(!dry(p))return 0;
    const turn=Math.PI*(phase<.4?phase/.8-.5:phase>10.6?(phase-10.6)/.8:0);
    draw('stroll-'+Math.floor(t*5%6),p,yaw+(reverse?Math.PI:0)+turn);
    return 340;
  }
  if(kind==='family'){
    const adult=at(-.68),child=at(.64);
    if(!dry(adult)||!dry(child))return 0;
    draw('parent',adult,yaw+.25);
    draw('child',child,yaw+Math.PI-.42+.16*Math.sin(t*2),1);
    return 720;
  }
  const a=at(-3.2),b=at(3.2);
  if(!dry(a)||!dry(b))return 0;
  // A 1.2 second exchange between the two forehands.
  const f=Math.abs((t%2.4)/1.2-1);
  draw('bat-'+(f<.23?1:0),a,yaw);
  draw('bat-'+(f>.77?1:0),b,yaw+Math.PI,1);
  const ball=at(5.2*(f-.5));
  ball.e+=dy*.24*(1-2*f);ball.n-=dx*.24*(1-2*f);
  ball.h=a.h+(b.h-a.h)*f+1.16+4.4*f*(1-f);
  draw('ball',ball,yaw);
  return 765;
}

