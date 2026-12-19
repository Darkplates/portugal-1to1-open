import { ARCH, BF, ROAD, STYLE } from '../../shared/enums.js';
import { islandTownAt } from '../buildings/island-towns.js';
import { beam, local, piece } from './batches.js';
import { isOldQuarter, wallAt } from './sites.js';

export function historicHome(tile, wall) {
  const b = wall.model.building;
  const year = parseInt(b.tags?.start_date ?? b.startDate,10);
  if (year>=1970 || b.levels===1 || b.minHeight>.5) return false;
  if (![ARCH.HISTORIC_TOWNHOUSE,ARCH.TERRACED_HOUSE,ARCH.POMBALINE_BLOCK,
    ARCH.DETACHED_HOUSE,ARCH.GENERIC].includes(b.archetype)) return false;
  if (b.style===STYLE.MADEIRA)
    return !!islandTownAt(tile.zone,tile.originX+wall.x,tile.originY+wall.y);
  return (isOldQuarter(b.style) || b.style===STYLE.COIMBRA) &&
    (b.archetype===ARCH.HISTORIC_TOWNHOUSE || !!(b.flags & BF.HISTORIC));
}

// Both cross-street and wall-mounted lines spend the same street allowance.
export function dryingPlaces(out, limit = 3) {
  const groups = new Map();
  return (road, anchor, kind, parts) => {
    if (road.width>8.5 || ![ROAD.RESIDENTIAL,ROAD.LIVING_STREET,ROAD.PEDESTRIAN,
      ROAD.FOOTWAY,ROAD.STEPS,ROAD.SERVICE].includes(road.cls)) return false;
    const key = road.name || road.id;
    const group = groups.get(key) ?? [];
    if (group.length>=limit || group.some(p=>Math.hypot(anchor.x-p.x,anchor.y-p.y)<8)) return false;
    if (!out.add(kind,parts)) return false;
    group.push(anchor);
    groups.set(key,group);
    return true;
  };
}

export function windowLine(wall, bay, seed, linen) {
  const direction = bay.at < wall.length/2 ? 1 : -1;
  const span = direction*bay.pitch;
  if (Math.min(bay.at,bay.at+span)<.52 || Math.max(bay.at,bay.at+span)>wall.length-.52) return;
  const anchor = { ...wallAt(wall,bay.at,0), h:bay.centre-.05 };
  const parts = [];
  for (const x of [0,span]) parts.push(piece(anchor,'box',x,0,.32,.034,.035,.68,0x444943));
  const at = t => local(anchor,span*t,-.44*t*(1-t),.65);
  for (let i=0;i<4;i++) parts.push(beam(at(i/4),at((i+1)/4),.017,.017,0x766e5c));
  for (let i=0;i<4;i++) {
    const [x,y,h] = at((i+.5)/4);
    const drop = [.51,.69,.43,.57][(i+seed)%4];
    const w = Math.min(.51,Math.abs(span)*.166);
    const cloth = {x,y,h,yaw:anchor.yaw};
    parts.push(piece(cloth,'cloth',0,-drop/2,0,w,drop,.085,linen[(seed+i)%linen.length]),
      piece(cloth,'box',w*.31,-.008,0,.033,.08,.04,0xc3a475));
  }
  return parts;
}

export function condenser(wall,bay) {
  const a={...wallAt(wall,bay.at,0),h:bay.centre-bay.halfH-.29};
  const parts=[], iron=0x465152;
  const box=(...args)=>parts.push(piece(a,'box',...args));
  // The rear touches the masonry. Both L brackets pass into the wall.
  box(0,0,.159,.75,.46,.32,0xcacbc6);
  for (const x of [-.266,.266]) {
    box(x,-.25,.162,.053,.04,.39,iron);
    box(x,-.345,.009,.053,.215,.062,iron);
  }
  for (let i=0;i<5;i++) box(-.09,-.14+i*.07,.325,.47,.03,.015,iron);
  box(.28,0,.323,.115,.22,.012,0x939a96);
  return parts;
}

export function marquise(wall,bay,seed) {
  const w = Math.min(3.12,bay.pitch*.96), depth = .79;
  const h = Math.min(2.57,bay.floor-.23);
  if (h<2.05 || w<1.94 || bay.at-w/2<0 || bay.at+w/2>wall.length) return;
  const a = { ...wallAt(wall,bay.at,0), h:bay.centre-.55*bay.floor };
  const parts = [], metal = seed%2 ? 0xcac9be : 0x9b9f9e;
  const box = (...args) => parts.push(piece(a,'box',...args));
  box(0,-.074,depth/2,w+.11,.15,depth+.065,0xa69f94);
  box(0,h,depth/2,w+.09,.112,depth+.065,metal);
  box(0,.40,depth/2,w,.8,depth,0xb7b5a8);
  const height = h-.82;
  for (const side of [-1,1]) {
    box(side*(w/2-.022),.8+height/2,depth/2,.045,height,depth,0x5c747b);
    box(side*(w/2-.02),.8+height/2,.03,.063,height,.06,metal);
  }
  for (let i=0;i<4;i++) {
    const tint = [0x52686f,0x647981,0x849191,0x455b64][(i+seed)%4];
    box(w*(i-1.5)/4,.8+height/2,depth-.028,w/4,height,.046,tint);
  }
  for (let i=-2;i<=2;i++) box(i*w/4,.8+height/2,depth,.052,height,.083,metal);
  for (const y of [.8,h-.41]) box(0,y,depth+.012,w,.051,.081,metal);
  return parts;
}
