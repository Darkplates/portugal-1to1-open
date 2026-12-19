import { ARCH, BF, LC, PT, ROAD } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { artKind } from './art-kind.js';
import { ART_SITES } from './art-sites.js';
import { local, piece } from './batches.js';
import { wallAt } from './sites.js';

const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x));
const metal = 0x485f56, patina = 0x638174, light = 0xcac1aa;

function sources(tile,sites) {
  const rows = !tile.mock && ART_SITES[[tile.zone,tile.x,tile.y].join('/')];
  const hints = new Map(), result = [];
  for (const [id,type,hosts,x,y,name,w,d,yaw,barrier] of rows || []) {
    if (x==null) hints.set(id,{type,hosts,w});
    else if (tile.decor?.buildings)
      result.push({id,type,hosts,x,y,name,w,d,yaw,barrier});
  }
  for (const p of sites.points) {
    if (p.kind===PT.CROSS) continue;
    const hint = hints.get(p.id), tags = tile.decor?.poiTags?.[p.id] ?? p.tags;
    if (!hint && !tags && (p.kind!==PT.STATUE || tile.decor?.buildings)) continue;
    const type = tags ? artKind(tags) : hint?.type ?? 'statue';
    if (!type) continue;
    result.push({...p,type,name:p.name || tags?.name,hosts:hint?.hosts,
      w:parseFloat(tags?.width)||hint?.w, proxy:p.kind===PT.STATUE || p.kind===PT.MEMORIAL});
  }
  return result.sort((a,b)=>a.id-b.id || a.type.localeCompare(b.type));
}

function plaque(parts,labels,a,title,width,height,at,depth) {
  parts.push(piece(a,'box',0,at,depth,width,height,.046,0x765d38));
  if (!title?.trim()) return;
  const [x,y,h] = local(a,0,at,depth+.025);
  labels.push({ x,y,h,yaw:a.yaw,theme:'heritage',title:title.trim(),subtitle:'',
    w:width-.027,height:height-.027,horizontal:false });
}

function monument(p,a,parts,labels) {
  const bust = p.type==='bust', small = p.type==='memorial';
  const width = clamp(p.w || (bust ? .96 : small ? 1.15 : 1.52),.64,5);
  const depth = clamp(p.d || width*.9,.60,5);
  const h = bust ? 1.32 : small ? .86 : 1.14;
  const box = (...args) => parts.push(piece(a,'box',...args));
  box(0,.045,0,width,.23,depth,0x867f74);
  box(0,.2,0,width*.88,.09,depth*.88,light);
  box(0,(h+.13)/2,0,width*.68,h-.35,depth*.68,0xaba493);
  box(0,h-.055,0,width*.79,.11,depth*.79,light);
  plaque(parts,labels,a,p.name,Math.min(.83,width*.59),bust ? .23 : .21,h*.58,depth*.34+.018);
  const body = (x,y,z,w,l,d,color,roll=0) =>
    parts.push([...piece(a,'leaves',x,h+y,z,w,l,d,color),roll]);
  if (p.type==='sculpture' || small) {
    // Interlocking patinated blades, or a low upright tablet for a memorial.
    if (small) {
      box(0,.48+h,0,Math.min(.66,width*.65),.98,.22,light);
      box(0,h+.84,.117,Math.min(.4,width*.46),.044,.02,metal);
    } else {
      const span = Math.min(1.35,width*.7);
      for (const s of [-1,1]) {
        parts.push([...piece(a,'box',s*span*.16,h+.89,s*.105,span*.21,1.92,.17,
          s<0 ? metal : patina),s*span*.26]);
      }
      body(0,1.68,0,.62,.62,.62,0xbb935c);
    }
  } else {
    // Faceted volumes deliberately omit facial features and individual dress.
    const chest = bust ? .245 : 1.16;
    if (bust) box(0,h+.065,0,.38,.14,.29,metal);
    else {
      for (const s of [-1,1]) {
        box(s*.105,h+.053,.044+s*.046,.148,.11,.286,metal);
        body(s*.094,.508,s*.046,.203,1.07,.248,metal,s*.047);
        body(s*.274,1.116,.034,.151,.702,.174,patina,s*.151);
      }
      body(0,.934,0,.466,.42,.33,metal);
    }
    body(0,chest,0,bust ? .66 : .52,bust ? .425 : .72,.364,metal);
    const neck=chest+(bust ? .19 : .318);
    box(0,h+neck,0,.156,.196,.146,metal);
    body(0,neck+.194,.018,bust ? .285 : .245,bust ? .373 : .31,.265,patina);
  }
  return [width,depth];
}

// A geometric composition made from shallow solids. All coloured faces
// remain inside the measured wall rectangle, even on narrow panels.
function mural(a,w,h,id,parts) {
  const palettes = [[0x174c60,0xe6a43b,0xcd6142,0xaacbbe],[0x295174,0xf5d58b,0x408687,0xe9e0ca],
    [0x743c41,0xe3aa64,0x386563,0xf4dac1]];
  const [base,sun,low,high] = palettes[hash32(id)%palettes.length];
  const box = (x,y,z,b,l,c) => parts.push(piece(a,'box',x*w,y*h,z,b*w,l*h,.009,c));
  parts.push(piece(a,'box',0,0,-.005,w,h,.018,base));
  box(-.34,.02,.008,.072,.85,high);
  box(-.256,.11,.009,.03,.67,sun);
  const r = Math.min(.38*w,.54*h);
  parts.push([...piece(a,'cylinder',.145*w,.139*h,.016,r,.013,r,sun),0,Math.PI/2]);
  for (let i=0;i<9;i++) {
    const rise=.185+.151*(1+Math.sin(i*.72+id%6));
    box((i-4)/9,(rise-1)/2,.027,1/9,rise,low);
    const band=.068+.041*(1+Math.cos(i*.84));
    box((i-4)/9,(band-1)/2,.038,1/9,band,high);
  }
}

function mount(p,sites) {
  // Never pick a nearby facade merely because it faces the street.
  // A mural node must be incident to the OSM host or lie on the edge.
  const wallArt = p.type==='mural';
  const radius = wallArt ? (p.hosts?.length ? .32 : .085) : .74;
  const candidates = [];
  for (const model of sites.buildings) {
    const b = model.building;
    if (p.hosts?.length && !p.hosts.includes(b.id)) continue;
    if (b.flags & BF.LANDMARK || [ARCH.RUIN,ARCH.ROOF_ONLY].includes(b.archetype)) continue;
    for (const wall of model.walls) {
      const dx=p.x-wall.x,dy=p.y-wall.y;
      const at = dx*wall.dx+dy*wall.dy;
      const gap = Math.abs(dx*wall.nx+dy*wall.ny);
      if (gap>radius || at<-.05 || at>wall.length+.05) continue;
      if (p.yaw!=null && wallArt && Math.abs(Math.cos(p.yaw)*wall.dx+Math.sin(p.yaw)*wall.dy)<.98) continue;
      const width = wallArt ? Math.min(p.w||6.4,wall.length-.32) : .59;
      if (wallArt ? width<1.46 : wall.length<.8) continue;
      const offset=clamp(at,width/2+.074,wall.length-width/2-.074);
      if (Math.abs(offset-at)>(wallArt ? width*.5+.08 : .38)) continue;
      const a=wallAt(wall,offset,wallArt ? .013 : .022), floor=sites.ground(a.x,a.y,b.groundZ);
      if ([-.48,0,.48].some(s=>{
        const q=wallAt(wall,offset+s*width,.22);
        return sites.buildingAt(q.x,q.y);
      })) continue;
      const top = b.groundZ+b.height-(b.roofHeight||0)-.36;
      const bottom = Math.max(floor+(wallArt ? (b.flags & BF.HAS_SHOPS ? 3.32 : .73) : 1.38),
        b.groundZ+(b.minHeight||0)+.16);
      const height = wallArt ? Math.min(top-bottom,width*1.17,7.4) : .34;
      if (height<.3 || (wallArt && height<1.2) || bottom+height>top+.001) continue;
      a.h=bottom+height/2;
      candidates.push({a,width,height,hostId:b.id,gap});
    }
  }
  candidates.sort((a,b)=>a.gap-b.gap || b.width-a.width);
  const [first,second]=candidates;
  if (wallArt && second && second.gap-first.gap<.04 &&
      Math.cos(first.a.yaw-second.a.yaw)<.98) return;
  return first;
}

export function addPublicArt(tile,sites,out) {
  const placed=[];
  for (const p of sources(tile,sites)) {
    if (placed.length>=12 || !out.canFit(12)) break;
    const parts=[], labels=[];
    let anchor, width, depth, hostId, wallMounted=false;
    const road=sites.roadAt(p.x,p.y,32);
    const facing=road ? Math.atan2(road.x-p.x,p.y-road.y) : 0;
    if (p.type==='mural' || p.type==='plaque') {
      const m=mount(p,sites);
      if (m) {
        ({a:anchor,width,hostId}=m);
        depth=.05;
        wallMounted=true;
        if (p.type==='mural') mural(anchor,width,m.height,p.id,parts);
        else plaque(parts,labels,anchor,p.name,width,m.height,0,0);
      } else if (p.type==='mural' && p.barrier && p.w>=1.6 && !sites.wallNear(p.x,p.y,{radius:.5,facing:false})) {
        // A freestanding OSM wall segment can carry its own painted face.
        width=Math.min(p.w-.1,7);
        depth=.18;
        const height=clamp(p.d||2.2,1.3,5);
        const yaw=p.yaw+(Math.cos(facing-p.yaw)<0 ? Math.PI : 0);
        anchor={x:p.x,y:p.y,h:sites.ground(p.x,p.y),yaw};
        parts.push(piece(anchor,'box',0,height/2-.06,0,width,height+.12,depth,light));
        const [x,y,h]=local(anchor,0,height/2,.095);
        mural({x,y,h,yaw},width-.1,height-.14,p.id,parts);
      } else continue;
    } else {
      const yaw=p.yaw!=null ? p.yaw+(Math.cos(facing-p.yaw)<0 ? Math.PI : 0)
        : p.dir>=0 ? Math.PI-p.dir*Math.PI/180 : facing;
      anchor={x:p.x,y:p.y,h:sites.ground(p.x,p.y,p.z),yaw};
      [width,depth]=monument(p,anchor,parts,labels);
    }
    if (!wallMounted) {
      const traffic=sites.roadAt(p.x,p.y,12,r=>r.cls<ROAD.PEDESTRIAN);
      const cover=tile.landcover, k=cover?.n/sites.size;
      const cls=cover?.cls?.[Math.floor(p.y*k)*cover.n+Math.floor(p.x*k)];
      if (sites.buildingAt(p.x,p.y) || traffic && traffic.d2<(traffic.segment.route.width/2)**2 ||
          cls===LC.SEA || cls===LC.WATER) continue;
      if ([-1,1].some(i=>[-1,1].some(j=>{
        const [x,y]=local(anchor,i*width/2,0,j*depth/2);
        return sites.buildingAt(x,y) || Math.abs(sites.ground(x,y,anchor.h)-anchor.h)>.15;
      }))) continue;
    }
    if (placed.some(q=>Math.hypot(anchor.x-q.anchor.x,anchor.y-q.anchor.y)<(width+q.width)/2)) continue;
    const item={kind:'publicArt',type:p.type,anchor,pointId:p.id,hostId,width,depth,wallMounted,
      proxy:p.proxy ? {x:p.x,y:p.y} : undefined};
    if (out.add('publicArt',parts,out.canLabel('publicArt') ? labels : [],'',item)) placed.push(item);
  }
}
