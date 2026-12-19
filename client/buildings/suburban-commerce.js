import { PT } from '../../shared/enums.js';
import { containsPoint } from './polygon.js';

export const SUBURBAN_SHOP_PANEL = 65532;
export const SUBURBAN_AWNING_PANEL = 65533;
export const MAX_SUBURBAN_SHOPS = 16;

const closed = new Set(['no','vacant','closed','disused','abandoned']);

export function suburbanShopKind(point, tags=point.tags) {
  const {kind,attr}=point;
  if (![PT.POI_SHOP,PT.POI_FOOD,PT.PHARMACY].includes(kind) || closed.has(tags?.shop)) return 0;
  if (kind===PT.PHARMACY || tags?.shop==='pharmacy' || tags?.amenity==='pharmacy' ||
      kind===PT.POI_SHOP && attr===3) return 7;
  if (tags?.shop==='cafe' || tags?.amenity==='cafe' ||
      !tags?.amenity && kind===PT.POI_FOOD && attr===2) return 5;
  return 6;
}

export function suburbanShopIndex(tile) {
  const stores = (tile.points ?? []).flatMap(point=>{
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return [];
    const type = suburbanShopKind(point,tile.decor?.poiTags?.[point.id] ?? point.tags);
    return type ? [{point,type}] : [];
  }).sort((a,b)=>a.point.x-b.point.x || a.point.id-b.point.id);
  const placed = new Set();
  return (ring, holes, finish, road, clearance) => {
    const xs=ring.map(p=>p[0]), left=Math.min(...xs), right=Math.max(...xs);
    const result=[];
    for (const {point,type} of stores) {
      if (point.x>right) break;
      if (point.x<left || placed.has(point.id) || !containsPoint(ring,point.x,point.y) ||
          holes?.some(hole=>containsPoint(hole,point.x,point.y))) continue;
      let site, best=8.5;
      for (let i=0;i<ring.length;i++) {
        const a=ring[i], b=ring[(i+1)%ring.length], len=Math.hypot(b[0]-a[0],b[1]-a[1]);
        if (len<2.8) continue;
        const ux=(b[0]-a[0])/len, uy=(b[1]-a[1])/len;
        const x=point.x-a[0], y=point.y-a[1], inside=y*ux-x*uy, along=x*ux+y*uy;
        if (inside<-.035 || inside>best || along<.7 || along>len-.7 ||
            !road({a,ux,uy,len}) || !clearance(a,b)) continue;
        const count=Math.max(1,Math.round(len/Math.max(1,finish.bay)));
        const bay=len/count;
        const lobby=Math.min(count-1,Math.floor(count*(.34+finish.seed*.32)));
        let column=Math.min(count-1,Math.floor(along/bay));
        if (column===lobby && count>1) column+=along>(lobby+.5)*bay && lobby<count-1 || lobby===0 ? 1 : -1;
        const at=count===1 ? along : (column+.5)*bay;
        const half=Math.min(1.38,bay*.425,at-.08,len-at-.08);
        if (half<.72 || result.some(other=>other.a===a && Math.abs(other.at-at)<other.half+half+.16)) continue;
        best=inside;
        site={a,ux,uy,len,at,half,type,point};
      }
      if (site) {
        result.push(site);
        placed.add(point.id);
      }
    }
    return result;
  };
}

export function emitSuburbanShop(mesh,site,finish,ground,gradeAt) {
  const {a,ux,uy,at,half,type}=site;
  const grade = offset => gradeAt?.(a[0]+ux*(at+offset)+uy*.1,a[1]+uy*(at+offset)-ux*.1) ?? ground;
  const floor=Math.max(grade(-half),grade(0),grade(half))+.055;
  const top=Math.min(floor+2.55,ground+finish.ground-.09);
  if (top-floor<1.88) return 0;
  const quad=(points,code)=>{
    const start=mesh.count;
    mesh.reserve(4,6);
    const [p,q,r]=points;
    const tangent=[q[0]-p[0],q[1]-p[1],q[2]-p[2]], upward=[r[0]-p[0],r[1]-p[1],r[2]-p[2]];
    const ds=tangent[2]*upward[0]-tangent[0]*upward[2], dz=tangent[0]*upward[1]-tangent[1]*upward[0];
    const magnitude=Math.hypot(ds,dz) || 1;
    for (let i=0;i<4;i++) {
      const [x,y,z]=points[i];
      mesh.vertex(a[0]+ux*(at+x)+uy*z,a[1]+uy*(at+x)-ux*z,y,
        uy*dz/magnitude,ds/magnitude,ux*dz/magnitude,i===1 || i===2 ? 1 : 0,i>=2 ? 1 : 0);
    }
    mesh.facadeVertices(start,finish,half*2,32768,32768,true,false,0);
    for (let i=start;i<mesh.count;i++) {
      mesh.attrs.aAppearance.array[i*4]=code;
      mesh.attrs.aAppearance.array[i*4+1]=type;
    }
    mesh.tri(start,start+1,start+2);
    mesh.tri(start,start+2,start+3);
  };
  quad([[-half,floor,.048],[half,floor,.048],[half,top,.048],[-half,top,.048]],SUBURBAN_SHOP_PANEL);
  if (type!==5 || top-floor<2.40) return 2;
  const edge=top-.105;
  // The leading edge stays above 2.3 m. Shallow projection keeps it behind
  // the existing external street furniture and within the facade batch.
  quad([[-half,edge,.57],[half,edge,.57],[half,top,.055],[-half,top,.055]],SUBURBAN_AWNING_PANEL);
  quad([[-half,edge-.09,.57],[half,edge-.09,.57],[half,edge,.57],[-half,edge,.57]],SUBURBAN_AWNING_PANEL);
  return 6;
}
