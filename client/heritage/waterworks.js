import { ARCH, BF, PT } from '../../shared/enums.js';
import { inPolygon, sampleTerrain } from '../engine/collision.js';
import { box, point, prism } from './geometry.js';
import { findFacade, footprint, frame, paletteAt } from './site.js';

export function waterSites(tile, rows = []) {
  const sites = [];
  for (const [id, wash, x, y, building, ring] of rows) {
    const b = building && tile.buildings?.find(q => q.id === id);
    if (building && !b) continue;
    sites.push({id, wash, x, y, b, ring});
  }
  // Also accept uncompressed OSM records. A generic POI or a name is insufficient.
  for (const p of tile.points ?? []) {
    const tags = p.tags;
    if (!tags || ['no','private'].includes(tags.access)) continue;
    const wash = tags.amenity === 'lavoir' && tags.historic !== 'ruins';
    if (wash || (tags.amenity === 'drinking_water' &&
        ['yes','building','fountain','rural_object'].includes(tags.historic))) sites.push({...p, wash});
  }
  return sites;
}

function basin(batch, f, z, w, wash, stone) {
  const depth = wash ? .63 : .42;
  box(batch,f,-w,w,z-.44,z+.55,-depth,depth,stone);
  box(batch,f,-w+.09,w-.09,z+.55,z+.61,-depth+.09,depth-.09,0x36686a);
  for (const s of [-1,1]) {
    const x = s*(w-.08);
    box(batch,f,x-.08,x+.08,z+.55,z+.76,-depth,depth,0xd1c6b0);
    const y = s*(depth-.09);
    box(batch,f,-w+.16,w-.16,z+.55,z+.76,y-.09,y+.09,0xb8ab94);
    if (wash) {
      // Inclined rubbing boards on both long sides.
      const edge = frame(f.x,f.y,s*f.tx,s*f.ty);
      const p = (u,h,v) => point(edge,u,z+h,v);
      batch.face(0xe4d9c4,[p(-w,.76,.53),p(-w,.88,.94),p(w,.88,.94),p(w,.76,.53)]);
      box(batch,edge,-w,w,z+.53,z+.76,.63,.89,stone);
    }
  }
  if (wash) box(batch,f,-.07,.07,z+.61,z+.78,-.45,.45,stone);
}

export function waterwork(batch, tile, site, roads) {
  const {id, x, y, wash, b, ring} = site;
  if (!Number.isFinite(x+y) || b?.flags & (BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND)) return;
  if (tile.points?.some(q => q.kind === PT.FOUNTAIN && Math.hypot(q.x-x,q.y-y)<6)) return;
  const palette = paletteAt(tile,x,y,id,b?.style);
  const closed = b && b.archetype !== ARCH.ROOF_ONLY;
  const boundary = b?.ring ?? ring;
  let f = frame(x,y,1,0), w = wash ? 1.35 : .64;
  if (boundary) {
    const shape = footprint(boundary);
    if (!shape || shape.area > 350 || shape.area < 3) return;
    if (closed) {
      // Preserve the baked solid shell. Dress the street face only.
      const front = findFacade(boundary,roads);
      if (!front || front.width < 2 || !Number.isFinite(b.groundZ+b.height)) return;
      const r = Math.min(front.width*.45,4), z = b.groundZ, h = z+Math.min(2.55,b.height*.77);
      if (!wash) {
        const axis = frame(front.x+.54*front.nx,front.y+.54*front.ny,front.tx,front.ty);
        basin(batch,axis,z,.64,false,palette.stone);
        box(batch,front,-.55,.55,z+.55,h,0,.13,palette.stone);
        box(batch,front,-.61,.61,h,h+.12,0,.20,0xd1c4ab);
        box(batch,front,-.06,.06,z+.94,z+1.04,.13,.45,0x453123);
        return;
      }
      box(batch,front,-r,r,z-.25,h,0,.05,0x292a28);
      for (const u of [-r,0,r]) box(batch,front,u-.10,u+.10,z-.26,h,.03,.19,palette.stone);
      box(batch,front,-r-.12,r+.12,h,h+.17,.01,.25,palette.roof);
      box(batch,front,-r,r,z-.24,z+.59,.06,.22,palette.stone);
      box(batch,front,-r,r,z+.59,z+.71,.05,.27,0xd5ccbb);
      return;
    }
    let longest = 0;
    for (let k=0,j=boundary.length-2;k<boundary.length;j=k,k+=2) {
      const dx=boundary[k]-boundary[j], dy=boundary[k+1]-boundary[j+1], len=Math.hypot(dx,dy);
      if (len>longest) { longest=len; f=frame(x,y,dx/len,dy/len); }
    }
    w = Math.min(longest*.34,2.4);
  } else {
    let best = 16;
    for (const r of roads.query(x-16,y-16,x+16,y+16)) {
      const t = Math.max(0,Math.min(1,((x-r.ax)*r.dx+(y-r.ay)*r.dy)/r.length**2));
      const dx=r.ax+t*r.dx-x,dy=r.ay+t*r.dy-y,len=Math.hypot(dx,dy);
      if (len < r.width*.5+(wash ? .94 : .43)) return;
      if (len<best) { best=len; f=frame(x,y,-dy/len,dx/len); }
    }
  }
  const heights = [];
  for (const u of [-w,0,w]) for (const v of wash ? [-.94,0,.94] : [-.53,0,.42]) {
    const [e,,s] = point(f,u,0,v);
    if (boundary && !inPolygon(boundary,b?.holes ?? [],e,-s)) return;
    if (tile.buildings?.some(q=>q!==b && q.ring && inPolygon(q.ring,q.holes??[],e,-s))) return;
    heights.push(tile.terrain ? sampleTerrain(tile.terrain,tile.size??512,e,-s) : site.z);
  }
  const z = heights[4];
  if (!Number.isFinite(z) || !(Math.max(...heights)-Math.min(...heights)<.41)) return;
  basin(batch,f,z,w,wash,palette.stone);
  if (!wash) {
    prism(batch,f,[[-.55,z+.5],[.55,z+.5],[.55,z+1.94],[0,z+2.25],[-.55,z+1.94]],
      -.53,-.25,palette.stone);
    box(batch,f,-.61,.61,z+1.82,z+1.95,-.57,-.19,0xe3dbc7);
    box(batch,f,-.4,.4,z+.77,z+1.78,-.25,-.21,0xd1c4ab);
    box(batch,f,-.13,.13,z+1.13,z+1.39,-.21,-.16,0x67452b);
    box(batch,f,-.05,.05,z+1.21,z+1.31,-.16,.11,0x333333);
  }
}
