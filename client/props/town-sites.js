import { LC, PT, ROAD, STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { sampleRoute } from '../decor/sites.js';

const paved = new Set([LC.BUILTUP, LC.RESIDENTIAL, LC.PLAZA, LC.ROAD_SURFACE]);
const historicLisbon = new Set([STYLE.LISBOA_BAIXA_CHIADO, STYLE.LISBOA_ALFAMA_MOURARIA, STYLE.LISBOA_BAIRRO_ALTO]);
const near = (points,x,y,d) => points.some(p=>(p.x-x)**2+(p.y-y)**2 < d*d);

export function townSites(tile,sites,placed,place,cover) {
  const bins = sites.points.filter(p=>p.kind===PT.WASTE_BASKET);
  const posts = sites.points.filter(p=>p.kind===PT.BOLLARD);
  const recycling = sites.points.filter(p=>p.kind===PT.RECYCLING);
  const triples = placed.filter(p=>p.model==='ecoponto');
  // Keep the original collection node as the anchor. A compact pavement
  // shift can free the complete three-bin footprint from a kerb or tree.
  for (const p of recycling) {
    if ((p.name && !/ecoponto/i.test(p.name)) || near(triples,p.x,p.y,85)) continue;
    const edge=sites.roadAt(p.x,p.y,12,r=>r.cls<=ROAD.SERVICE);
    if (!edge) continue;
    const {dx,dy,route}=edge.segment;
    const side=(p.y-edge.y)*dx-(p.x-edge.x)*dy>0 ? 1 : -1;
    const off=side*(route.width/2+2.35);
    for(const delta of [0,-2.4,2.4,-4.5,4.5]) {
      const x=edge.x-dy*off+delta*dx, y=edge.y+dx*off+delta*dy;
      if(Math.hypot(x-p.x,y-p.y)>5 || near(triples,x,y,85) || !paved.has(cover(x,y)))continue;
      if(place('ecoponto',x,y,Math.atan2(-side*dy,-side*dx),p)) {
        triples.push({x,y});
        break;
      }
    }
  }

  let baskets=0, bollards=0;
  const routes=sites.roads.filter(r=>r.name && r.length>=19 &&
    r.cls>=ROAD.TERTIARY && r.cls<=ROAD.PEDESTRIAN && r.cls!==ROAD.SERVICE)
    .sort((a,b)=>Number(b.cls===ROAD.PEDESTRIAN)-Number(a.cls===ROAD.PEDESTRIAN) ||
      b.length-a.length || a.id-b.id);
  for (const r of routes) {
    const walk=r.cls===ROAD.PEDESTRIAN;
    const seed=hash32(r.id);
    // Mapped baskets always win. Space inferred baskets at least 48 m apart.
    for(let d=9+seed%19;d<r.length-7 && baskets<8;d+=62) {
      const p=sampleRoute(r,d);
      const sign=seed&1 ? -1 : 1;
      for(const side of [sign,-sign]) {
        const offset=side*(r.width/2+(walk ? .57 : 1.06));
        const x=p.x-p.dy*offset,y=p.y+p.dx*offset;
        if(!sites.inside(x,y,10) || !paved.has(cover(x,y)) || near(bins,x,y,48) ||
            near(recycling,x,y,6) || !sites.wallNear(x,y,{radius:20,margin:0,facing:false})) continue;
        if(place('waste-basket',x,y,Math.atan2(-side*p.dy,-side*p.dx))) {
          bins.push({x,y});
          baskets++;
          break;
        }
      }
    }
    if(!walk || r.width<3.6 || bollards>=20)continue;
    const mid=sampleRoute(r,r.length/2), style=sites.localStyle(mid.x,mid.y);
    const lisbon=historicLisbon.has(style);
    // Decor already lines narrow Lisbon streets (up to 6.7 m).
    if(lisbon ? r.width<=6.7 : style!==STYLE.PORTO_HISTORIC)continue;
    const model=lisbon ? 'lisbon-post' : 'bollard-stone';
    for(let d=3.1;d<r.length-3 && bollards<20;d+=3.2) {
      const p=sampleRoute(r,d);
      for(const side of [-1,1]) {
        if(bollards>=20)break;
        const offset=side*(r.width/2-.38);
        const x=p.x-p.dy*offset,y=p.y+p.dx*offset;
        if(!sites.inside(x,y,1.35) || !paved.has(cover(x,y)) || near(posts,x,y,2.45)) continue;
        const other=sites.roadAt(x,y,9,q=>q!==r);
        if(other && Math.sqrt(other.d2)<other.segment.route.width/2+.63)continue;
        if(place(model,x,y,Math.atan2(-side*p.dy,-side*p.dx))) {
          posts.push({x,y});
          bollards++;
        }
      }
    }
    if(baskets>=8 && bollards>=20)break;
  }
}
