import { tileReader } from '../../../tools/qa/pose/world.mjs';
import { project, tileOf } from '../../../shared/geo.js';
import { ARCH, BF } from '../../../shared/enums.js';
import { HISTORIC_CENTRES } from '../../../shared/style-data.js';
import { styleRuralBuildings } from '../../landscape/build.js';
import { buildBuildings } from '../build.js';
import { PERIOD_FRONT } from '../period-fronts.js';

const read = tileReader('data/tiles-v10');
const towns = ['Viseu','Guarda','Braganca','Vila Real','Castelo Branco','Santarem','Leiria',
  'Evora','Beja','Portalegre','Elvas','Tomar','Chaves','Barcelos','Viana do Castelo'];
const houses = new Set([ARCH.GENERIC, ARCH.POMBALINE_BLOCK, ARCH.HISTORIC_TOWNHOUSE,
  ARCH.ART_DECO_APARTMENT, ARCH.MODERN_APARTMENT, ARCH.DETACHED_HOUSE, ARCH.RURAL_HOUSE,
  ARCH.TERRACED_HOUSE]);
const ascii = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'');

export function* centreTiles(name) {
  const centres = HISTORIC_CENTRES.filter(c => ascii(c.name.split(',')[0]) === name);
  // Evora has its own style region. Sample the inner core around Giraldo.
  if (name === 'Evora') {
    const [e,n] = project(0,-7.9094,38.571);
    centres.push({e,n,radius:420});
  }
  const coords = new Set();
  for (const {e,n} of centres) {
    const [x,y] = tileOf(0,e,n);
    for (let i=-1;i<=1;i++) for (let j=-1;j<=1;j++) coords.add([x+i,y+j].join(','));
  }
  for (const pair of coords) {
    const tile = styleRuralBuildings(read(0,...pair.split(',').map(Number)));
    yield {tile, centres};
  }
}

export function frontageSpans(tile,townCraft) {
  const spans = [];
  const meshes = buildBuildings(tile,{quality:'high',detail:1,infillPlan:[],townCraft,
    onGeometry(b,key,start,end) { if (key==='bld.facade') spans.push({b,start,end}); }});
  const m = meshes.find(m=>m.key==='bld.facade');
  return {spans,m,meshes};
}

function inside(b,tile,centres) {
  let x=0,y=0;
  for (let i=0;i<b.ring.length;i+=2) {
    x+=b.ring[i];
    y+=b.ring[i+1];
  }
  x=x*2/b.ring.length+tile.originX;
  y=y*2/b.ring.length+tile.originY;
  return centres.some(c=>Math.hypot(x-c.e,y-c.n)<c.radius);
}

export function audit(name) {
  let total=0,basic=0,upgraded=0;
  const period=(m,start)=>m.attrs.aAppearance.array[m.indices[start]*4+1]&PERIOD_FRONT;
  for (const {tile,centres} of centreTiles(name)) {
    const {m,spans}=frontageSpans(tile,false);
    if (!m) continue;
    const current=frontageSpans(tile,true);
    const treated=new Set(current.spans.filter(({start})=>period(current.m,start)).map(s=>s.b.id));
    for (const {b,start} of spans) {
      if (b.levels<2 || b.levels>4 || !houses.has(b.archetype) ||
          b.flags&(BF.PART|BF.LANDMARK) || b.landmark || b.minHeight>0 || !inside(b,tile,centres)) continue;
      total++;
      if (period(m,start)) continue;
      basic++;
      if (treated.has(b.id)) upgraded++;
    }
  }
  return {name,total,basic,upgraded};
}
if (import.meta.main) console.table(towns.map(audit).sort((a,b)=>b.basic-a.basic));
