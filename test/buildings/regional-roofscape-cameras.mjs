import { writeFileSync } from 'node:fs';
import { buildBuildings } from '../../client/buildings/build.js';
import { cleanRing } from '../../client/buildings/polygon.js';
import { BELT_WALL, NORTH_WALL, surveyPlaces } from '../../client/buildings/regional-roofscapes.js';
import { buildingCentre } from '../../client/buildings/settlement-heights.js';
import { frontageIndex } from '../../client/buildings/modern-frontage.js';
import { minhoEdges } from '../../client/buildings/minho.js';
import { wallPoint } from '../../client/buildings/vernacular-details.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { ARCH } from '../../shared/enums.js';
import { tileOf, unproject } from '../../shared/geo.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

const aerials = new Set(['viana-do-castelo','almada','matosinhos','maia']);
const extras = new Set(['loures','barreiro']);

export function chooseCameras(read) {
  const world = createWorld(read);
  return surveyPlaces.map(place=>{
    const [tx,ty] = tileOf(0,place.e,place.n);
    const tiles = [-1,0,1].flatMap(dx=>[-1,0,1].map(dy=>read(0,tx+dx,ty+dy)))
      .filter(Boolean).map(styleRuralBuildings);
    const aerial = aerials.has(place.name);
    const candidates = [];
    for (const tile of tiles) {
      const neighbours = tiles.filter(other=>other!==tile);
      const frontAt = frontageIndex(tile,neighbours);
      const spans = [];
      const meshes = buildBuildings(tile,{detail:1,quality:'high',neighbours,infillPlan:[],
        onGeometry(b,key,start,end) { if (key==='bld.facade') spans.push({b,start,end}); }});
      const facade=meshes.find(mesh=>mesh.key==='bld.facade');
      if (!facade) continue;
      const field = facade.attrs.aAppearance.array;
      for (const {b,start,end} of spans) {
        const [x,y] = buildingCentre(b);
        const east=tile.originX+x, north=tile.originY+y;
        const distance=Math.hypot(east-place.e,north-place.n);
        if (distance>place.reach || b.caop?.municipalityCode!==place.code) continue;
        const marker = place.metro ? BELT_WALL : NORTH_WALL;
        if (![...facade.indices.subarray(start,end)].some(v=>field[4*v+3]&marker)) continue;
        const ring=cleanRing(b.ring);
        if (!ring) continue;
        for (const edge of minhoEdges(ring)) {
          if (edge.len<(place.metro ? 7 : 4.5)) continue;
          const road=frontAt(edge);
          const facing=road===1 ? 1.22 : road ? 1.08 : .82;
          const h=b.groundZ+(aerial ? b.height*.72 : place.metro ? b.height*.32 : b.height*.42);
          const at=edge.len*.48;
          const [viewX,viewY]=wallPoint(edge,at,-.17);
          const target=[tile.originX+viewX,tile.originY+viewY,h];
          for (const depth of aerial ? [57,74,96] : place.metro ? [20,27,34,41] : [11,15,20,26]) {
            for (const offset of aerial ? [-25,27] : [-depth*.31,depth*.34,0]) {
              const [a,c]=wallPoint(edge,at+offset,depth);
              const e=tile.originX+a,n=tile.originY+c;
              const {h:ground,water}=world.ground(0,e,n);
              if (water) continue;
              const cameraH=ground+(aerial ? 66 : 1.77);
              const dx=target[0]-e,dy=target[1]-n,dz=h-cameraH;
              if (world.blocked(0,e,n,cameraH,dx,dy,dz,true)) continue;
              const [lon,lat]=unproject(0,e,n);
              const pose={name:place.name+(aerial ? '-aerial' : '-street'),lon,lat,h:cameraH,
                yaw:Math.atan2(-dx,dy),pitch:Math.atan2(dz,Math.hypot(dx,dy)),
                mode:'fly',time:11,wait:50,date:'2026-06-14',weather:'clear'};
              if (checkPose(world,pose).before.bad) continue;
              const rural=place.name==='guimaraes-outskirts' && b.levels===2 &&
                b.archetype===ARCH.RURAL_HOUSE;
              const central=1+distance/830;
              const score=(rural ? 1.35 : 1)*facing*Math.sqrt(Math.min(30,edge.len)) /
                (central*(1+Math.abs(depth-(aerial ? 74 : place.metro ? 27 : 15))/95));
              candidates.push({pose,score,subject:b.id,distance,levels:b.levels});
            }
          }
        }
      }
    }
    candidates.sort((a,b)=>b.score-a.score || a.subject-b.subject);
    if (!candidates.length) throw Error('No eligible clear view in '+place.name);
    return candidates[0];
  });
}

if (import.meta.main) {
  const cameras=chooseCameras(tileReader('data/tiles-v10'));
  cameras.forEach(row=>console.log(JSON.stringify(row)));
  if (process.argv.includes('--write')) for (const [file,select] of [
    ['tools/qa/cameras/polish-w340-r21.json',p=>!extras.has(p.name.replace(/-(street|aerial)$/,''))],
    ['test/buildings/r21/extra-cameras.json',p=>extras.has(p.name.replace(/-(street|aerial)$/,''))],
  ]) writeFileSync(file,JSON.stringify(cameras.map(row=>row.pose).filter(select),null,2)+'\n');
}
