import { ARCH, BF, STYLE } from '../../shared/enums.js';
import { containsPoint } from './polygon.js';

const southern = new Set([STYLE.LISBOA_BAIXA_CHIADO,STYLE.LISBOA_ALFAMA_MOURARIA,
  STYLE.LISBOA_BAIRRO_ALTO,STYLE.LISBOA_MODERN,STYLE.LISBOA_AVENIDAS,STYLE.BELEM,
  STYLE.ALENTEJO_WHITE,STYLE.EVORA_HISTORIC,STYLE.ALGARVE]);
const service = new Set([STYLE.ALENTEJO_WHITE,STYLE.EVORA_HISTORIC,STYLE.ALGARVE]);
const protectedBuildings = BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
const roofHouses = new Set([ARCH.GENERIC,ARCH.POMBALINE_BLOCK,ARCH.HISTORIC_TOWNHOUSE,
  ARCH.TERRACED_HOUSE,ARCH.DETACHED_HOUSE,ARCH.RURAL_HOUSE,ARCH.ART_DECO_APARTMENT]);

export function nearRoofPlan(building, geometry) {
  const { pitch, ring, holes, finish, eave }=geometry;
  if (building.landmark || building.flags & protectedBuildings || !roofHouses.has(finish.arch) ||
      finish.utility || finish.modern || geometry.roofOnly || geometry.min>0 ||
      finish.roof?.covering==='thatch') return;
  const courses=southern.has(finish.style) && !finish.slate ? finish.rawSeed%5===0 ? 3 : 2 : 1;
  const edges=[], seams=[];
  if (pitch?.heightAt) {
    for(let i=0;i<ring.length;i++){
      const a=ring[i], b=ring[(i+1)%ring.length], dx=b[0]-a[0], dy=b[1]-a[1];
      const length=Math.hypot(dx,dy), x=(a[0]+b[0])/2, y=(a[1]+b[1])/2;
      if(length<2.1 || pitch.heightAt([x,y])>eave+.10) continue;
      edges.push({x,y,ux:dx/length,uy:dy/length,length});
    }
    const shared=new Map();
    const pointKey=p=>p.map(c=>Math.round(c*100)).join(',');
    for(const face of pitch.faces) for(let i=0;i<face.length;i++){
      const a=face[i], b=face[(i+1)%face.length];
      if(Math.min(a[2],b[2])<eave-.07 || Math.max(a[2],b[2])<eave+.24 ||
          Math.hypot(b[0]-a[0],b[1]-a[1])<.9) continue;
      const key=[pointKey(a),pointKey(b)].sort().join(';');
      if(!shared.has(key)) { shared.set(key,{a,b,face}); continue; }
      const dx=b[0]-a[0],dy=b[1]-a[1], length=Math.hypot(dx,dy);
      const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2];
      // Reject planar subdivisions and valleys. Both adjoining planes
      // must fall away from the seam relative to its interpolated height.
      const falls=patch=>patch.some(p=>{
        const along=((p[0]-mid[0])*dx+(p[1]-mid[1])*dy)/(length*length);
        const offset=((p[0]-mid[0])*dy-(p[1]-mid[1])*dx)/length;
        return Math.abs(offset)>.15 && p[2]<mid[2]+along*(b[2]-a[2])-.035;
      });
      if(falls(face) && falls(shared.get(key).face)) seams.push({a,b,ux:dx/length,uy:dy/length});
    }
  }
  const x=ring.reduce((sum,p)=>sum+p[0],0)/ring.length;
  const y=ring.reduce((sum,p)=>sum+p[1],0)/ring.length;
  const seats=[
    [x-.7,y-.7],[x-.7,y+.7],[x+.7,y-.7],[x+.7,y+.7],
  ];
  const tank=!pitch && service.has(finish.style) && building.levels>=2 &&
    finish.rawSeed%9===0 && !finish.olhaoMirante && !holes.length &&
    seats.every(([u,v])=>containsPoint(ring,u,v)) ? [x,y] : undefined;
  return {courses,edges,seams,tank,heightAt:pitch?.heightAt};
}

export function emitNearRoof(mesh, plan, eave, deck, color, spare, face, box) {
  const start=mesh.indexCount;
  const keep=cost=>spare-(mesh.indexCount-start)/3>=cost;
  for(const {a,b,ux,uy} of plan.seams){
    if(!keep(6)) break;
    const edge=(p,offset,height)=>[p[0]+uy*offset,p[1]-ux*offset,p[2]+height];
    const peakA=edge(a,0,.103), peakB=edge(b,0,.103);
    const skirt=(p,offset)=>{
      const result=edge(p,offset,-.01);
      const seat=plan.heightAt?.(result.slice(0,2));
      if(Number.isFinite(seat)) result[2]=Math.min(p[2],seat)-.01;
      return result;
    };
    const leftA=skirt(a,.095), leftB=skirt(b,.095);
    const rightA=skirt(a,-.095), rightB=skirt(b,-.095);
    face(mesh,[leftA,leftB,peakB,peakA],color);
    face(mesh,[peakA,peakB,rightB,rightA],color);
    face(mesh,[leftA,peakA,rightA],color);
    face(mesh,[rightB,peakB,leftB],color);
  }
  for(const {x,y,ux,uy,length} of plan.edges){
    if(!keep(12*plan.courses)) break;
    for(let j=0;j<plan.courses;j++){
      const width=.24-.045*j;
      box(mesh,x+uy*width*.36,y-ux*width*.36,eave-.07-.067*j,ux,uy,length,width,.066,color);
    }
  }
  if(plan.tank && keep(24)){
    const [x,y]=plan.tank;
    box(mesh,x,y,deck,1,0,1.14,1.12,.52,0xd3cabb);
    box(mesh,x,y,deck+.52,1,0,1.20,1.18,.09,0xb7af9e);
  }
  return (mesh.indexCount-start)/3;
}
