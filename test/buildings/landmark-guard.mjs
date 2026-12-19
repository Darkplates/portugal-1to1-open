import { LANDMARKS } from '../../client/landmarks/registry.js';
import { LANDMARKS as lisbon } from '../../client/landmarks/lisboa/registry.js';
import { project,tileOf } from '../../shared/geo.js';
import { ARCH, BF } from '../../shared/enums.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { towerTags } from '../../client/buildings/tower-tags.js';
import { metres } from '../../client/buildings/storey-pitch.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { buildingInput } from '../../client/engine/building-input.js';
import { inPolygon } from '../../client/engine/collision.js';
import { cleanRing,turn } from '../../client/buildings/polygon.js';
import { prepareUrbanBuildingInput } from '../../client/engine/urban-neighbours.js';

export const sites = ['farol-do-cabo-de-sao-vicente','torre-dos-clerigos','mosteiro-da-batalha','palacio-marques-de-pombal-oeiras'];
const all = [...LANDMARKS,...lisbon];
const landmarkIds = all.map(l=>l.id);

// Shared edges are legal party walls. Require an interior vertex, a
// strict crossing, or a common interior on coincident boundaries.
function overlaps(a,b) {
  if (a.id===b.id) return true;
  const ar = cleanRing(a.ring), br = cleanRing(b.ring);
  if (!ar || !br) return false;
  function inside(p,q) {
    return [[.002,0],[-.002,0],[0,.002],[0,-.002]].every(([dx,dy])=>
      inPolygon(q.ring,q.holes,p[0]+dx,p[1]+dy));
  }
  const centre = r => [0,1].map(k=>r.reduce((n,p)=>n+p[k],0)/r.length);
  if ([centre(ar),centre(br)].some(p=>inside(p,a)&&inside(p,b)) ||
      ar.some(p=>inside(p,b)) || br.some(p=>inside(p,a))) return true;
  for (let i=0;i<ar.length;i++) for (let j=0;j<br.length;j++) {
    const p=ar[i],q=ar[(i+1)%ar.length],r=br[j],s=br[(j+1)%br.length];
    if (turn(p,q,r)*turn(p,q,s)<-1e-6 && turn(r,s,p)*turn(r,s,q)<-1e-6) return true;
  }
  return false;
}

export async function* inputs() {
  const read = tileReader('data/tiles-v10');
  for (const id of sites) {
    const l=all.find(l=>l.id===id);
    const [cx,cy]=tileOf(0,...project(0,l.lon,l.lat));
    const cells = [[cx,cy]];
    for (const [x,y] of cells) {
      const tile=read(0,x,y);
      const claims=[];
      for (let i=x-1;i<=x+1;i++) for (let j=y-1;j<=y+1;j++) {
        const t=read(0,i,j);
        for (const b of t?.buildings??[]) if (b.landmark===id || l.osmIds.includes(b.id)) {
          const local = ring=>Array.from(ring,(v,k)=>v+tile.size*(k%2 ? j-y : i-x));
          if (!cells.some(([u,v])=>i===u&&j===v)) cells.push([i,j]);
          claims.push({...b,ring:local(b.ring),holes:b.holes.map(local)});
        }
      }
      const request={zone:0,x,y,level:0,key:'0/0/'+x+'/'+y,quality:'high',landmarkIds,baseOnly:true};
      const prepared=await prepareUrbanBuildingInput(tile,request,({x,y})=>read(0,x,y))??request;
      const {ruralTile,buildingOpts}=buildingInput(tile,{detail:1,level:0,quality:'high'},prepared,styleRuralBuildings);
      const hits=ruralTile.buildings.filter(b=>claims.some(c=>overlaps(b,c)));
      yield {id,tile,ruralTile,buildingOpts,prepared,claims,hits};
    }
  }
}

export function inspect(input) {
  const {ruralTile,buildingOpts,claims}=input;
  const spans=[];
  const meshes=buildBuildings(ruralTile,{...buildingOpts,onGeometry(b,key,start,end){spans.push({b,key,start,end});}});
  const owners=new Map(),bad=[],intrusions=[];
  const source=new Map(input.tile.buildings.map(b=>[b.id,b]));
  for (const m of meshes) {
    if (!m.positions.every(Number.isFinite)) bad.push([m.key,'nonfinite']);
  }
  for(const {b,key,start,end} of spans) {
    const m=meshes.find(m=>m.key===key);
    let top=-Infinity;
    for(let i=start;i<end;i++)top=Math.max(top,m.positions[3*m.indices[i]+1]);
    const raw=source.get(b.id)??b;
    const tags=raw.tags??towerTags.get(raw.id);
    const measured=metres(tags?.height);
    // A heightless man_made=tower has a 15 m reference in structure-height.
    // The v10 placeholder is a single storey, not a measured OSM height.
    const limit=measured>0 ? 3*measured : b.structureKind==='tower' && tags?.man_made==='tower' ? Math.max(15,raw.height) : 3*raw.height;
    if (!Number.isFinite(top-raw.groundZ) || !Number.isFinite(limit) || top-raw.groundZ>limit+.001)
      bad.push([b.id,raw.height,top-raw.groundZ,key]);
    if (!owners.has(b.id) && claims.some(c=>overlaps(b,c))) intrusions.push(b.id);
    owners.set(b.id,Math.max(owners.get(b.id)??-Infinity,top));
  }
  return {owners,bad,intrusions};
}

if (import.meta.main) {
  for await (const input of inputs()) {
    const {id,tile,hits,claims}=input;
    const result=inspect(input);
    console.log(id,tile.x,tile.y,'claims',claims.map(b=>b.id));
    console.table(hits.map(b=>({id:b.id,height:b.height,arch:Object.keys(ARCH).find(k=>ARCH[k]===b.archetype),
      flagged:Boolean(b.flags & BF.LANDMARK),emitted:result.owners.has(b.id)})));
    console.log(JSON.stringify({count:result.owners.size,issues:result.bad,hits:result.intrusions}));
  }
}
