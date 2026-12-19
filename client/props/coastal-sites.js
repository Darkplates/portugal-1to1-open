import { AREA,RF } from '../../shared/enums.js';
import { insidePolygon } from '../decor/sites.js';
import { coastalData } from './coastal-data.js';

export const shoreRadius={
  'beach-flag':.24,'beach-ramp':2.17,'beach-shower':.91,'beach-rinse':.91,'beach-bin':.41,
  'dock-fuel':1.05,'life-ring':.52,'dock-bollard':.37,'dock-cleat':.45
};

export function localShore(tile){
  if(tile.mock||tile.level!==0)return [];
  return coastalData[[tile.zone,tile.x,tile.y].join('/')]??[];
}

export function shoreSites(rows,tile,sites,lamps,placed,place){
  for(const [model,id,anchor,x,y,yaw,h] of rows){
    const beach=model.startsWith('beach-'),r=shoreRadius[model];
    if(anchor&&!tile.areas?.some(a=>a.id===anchor&&a.cls===(beach?AREA.BEACH:AREA.PIER)&&insidePolygon(a.rings,x,y)))continue;
    if(model==='beach-ramp'){
      if(!tile.roads.some(a=>a.id===id&&!(a.flags&(RF.BRIDGE|RF.TUNNEL))))continue;
    }else if(beach||!anchor){
      // A mapped POI may itself be the anchor. It must not block its own model.
      const owner=tile.points?.find(p=>p.id===id);
      if(Math.abs(sites.ground(x,y,NaN)-h)<.25&&place(model,x,y,yaw,owner))placed.at(-1).z=h;
      continue;
    }
    // Decks can be above water cells. Only accept surveyed footprints on
    // the actual deck and keep the ramps on their mapped pedestrian route.
    if(!sites.inside(x,y,r+.25)||sites.buildingAt(x,y)||!Number.isFinite(h))continue;
    if(lamps.some(p=>Math.hypot(x-p.x,y-p.y)<r+.35)||
       placed.some(p=>Math.hypot(x-p.x,y-p.y)<r+p.r+.25)||
       tile.points?.some(p=>p.id!==id&&Math.hypot(x-p.x,y-p.y)<r+.58))continue;
    placed.push({model,x,y,yaw,z:h,r});
  }
}
