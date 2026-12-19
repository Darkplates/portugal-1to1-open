import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/lisboa/index.js';
import { SURVEY } from '../../client/landmarks/lisboa/survey-data.js';
import { WAVE4_SURVEY } from '../../client/landmarks/lisboa/wave4-survey-data.js';
import { WAVE7_SURVEY } from '../../client/landmarks/lisboa/wave7-survey-data.js';
import { WAVE8_SURVEY } from '../../client/landmarks/lisboa/wave8-survey-data.js';
import { W233_SURVEY } from '../../client/landmarks/lisboa/w233-data.js';
import { W241_PLAN } from '../../client/landmarks/lisboa/w241-data.js';
import { W342_SURVEY } from '../../client/landmarks/lisboa/w342-survey.js';
import { LONG_TRIANGLE_M, SLIVER_RATIO, triangleShape } from '../../client/landmarks/lisboa/triangulation-quality.js';
import { project } from '../../shared/geo.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { measure } from './w342-audit.mjs';

export const SURVEYS = new Map([
  ...Object.entries({ ...SURVEY, ...WAVE4_SURVEY }).map(([id, row]) => [id, row[3]]),
  ...[...WAVE7_SURVEY, ...WAVE8_SURVEY, ...W342_SURVEY].map(row => [row.id, row.parts]),
  ...Object.entries(W233_SURVEY).map(([id, row]) => [id, row.parts]),
  ...Object.entries(W241_PLAN).map(([id, row]) => [id, row.parts]),
]);

export function terrainFrame(world, record) {
  const [e, n] = project(0, record.lon, record.lat);
  const angle = record.rotationDeg * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const base = record.heightRef === 'sea' ? 0 : world.ground(0,e,n).h;
  const position = (x,z) => [e+x*c-z*s, n-x*s-z*c];
  return {
    e,n,c,s,base,position,
    ground(x,z) {
      return world.ground(0,...position(x,z)).h-base;
    },
  };
}

// L0 terrain is piecewise linear at the 4 m cell and diagonal boundaries.
// Include those exact crossings rather than depending on a sample offset.
export function stations(frame, [x,,z], [u,,v]) {
  const [e,n]=frame.position(x,z), [f,g]=frame.position(u,v);
  const cuts = new Set([0,1,.5]);
  function addCrossings(a,b) {
    if (a===b) return;
    for (let k=Math.ceil(Math.min(a,b)/4)*4; k<Math.max(a,b); k+=4) {
      const t=(k-a)/(b-a);
      if (t>0 && t<1) cuts.add(t);
    }
  }
  addCrossings(e,f);
  addCrossings(n,g);
  addCrossings(e+n,f+g);
  return [...cuts].sort((a,b)=>a-b);
}

export function footingRange(frame, { a, b }) {
  let low=Infinity, high=-Infinity, interior=-Infinity;
  for (const t of stations(frame,a,b)) {
    const [x,y,z] = a.map((v,i)=>v+(b[i]-v)*t);
    const diff=y-frame.ground(x,z);
    low=Math.min(low,diff);
    high=Math.max(high,diff);
    if (t>0 && t<1) interior=Math.max(interior,diff);
  }
  return { low, high, interior };
}

// Survey selection is independent of the builder's optional span callback.
// It covers both filled and linear historic perimeter surveys. Ordinary
// façades and courtyard trim are not freestanding retaining walls.
export function wallPlans(id) {
  return (SURVEYS.get(id) ?? []).filter(p =>
    /^(wall|rampart|outwork|bastion|fort|enceinte|viewpoint-wall)$/.test(p.role) ||
    id==='miradouro-de-santa-luzia' && p.role==='garden' ||
    id==='mae-de-agua-das-amoreiras' && p.type==='b' ||
    p.role==='site' && ['cidadela-de-cascais','forte-de-sao-juliao-da-barra',
      'fortaleza-de-sao-filipe','farol-de-santa-marta'].includes(id));
}

const span=(start,end)=>Array.from({ length:end-start+1 },(_,i)=>start+i);
// Preserve the raw scan and classify only reviewed source edges. These
// exemptions do not apply to the emitted structural footing profile.
const wallReviews=[
  ['castelo-de-sao-jorge',83388539,0,[6,8],['raised'],
    'Upper intersecting wall face at the turn. Both footing skins are checked separately.'],
  ['castelo-de-palmela',1100597028,0,[0,36],['raised'],
    'Coincident upper wall at a return. Both footing skins follow the rail of the surveyed way.'],
  ['castelo-de-palmela',1100597021,0,[1],['buried'],
    'Covered return beneath the rampart coping.'],
  ['cidadela-de-cascais',22947630,0,[14],['raised'],
    'Limewashed and recessed landward portal above its threshold.'],
  ['farol-de-santa-marta',169031274,0,[0,1,2,3,5,6,7,8,14,15,16],['buried'],
    'Overlap of the white platform walls with the landward museum site.'],
  ['farol-do-bugio',-3355116,0,span(0,21),['buried'],
    'Outer masonry is partially embedded in the v10 island terrain.'],
  ['farol-do-bugio',-3355116,1,span(0,11),['buried'],
    'Inner masonry is partially embedded in the v10 island terrain.'],
  ['fortaleza-de-sao-filipe',461872026,0,[21],['raised','span'],
    'Recessed and arched entry. Stone foundations are fitted on either side of the opening.'],
  ['miradouro-de-santa-luzia',187314197,0,[9,11],['raised','span'],
    'The renderer uses only edges five and six for the railing. This overlap belongs to the church.'],
  ['mae-de-agua-das-amoreiras',95408856,0,[10],['raised','span'],
    'Recessed portico and paired stairs rather than a continuous wall.'],
  ['ericeira-igreja-e-arriba',673935241,0,[4,9],['raised'],
    'Recessed parts of the upper fort façade beyond the lower plinth.'],
  ['ericeira-igreja-e-arriba',673935241,0,[2],['buried'],
    'Retaining footing at the upper bank of the cliff.'],
  ['fortaleza-de-santiago',461848417,0,span(32,48),['buried'],
    'Shared landward wall behind the bastion intersects the raised town platform.'],
  ['fortaleza-de-santiago',450561792,0,[...span(0,9),...span(12,22)],['buried'],
    'Lower bastion courses are buried at the edge facing uphill into the town.'],
  ['forte-de-sao-bruno',-6329088,0,[14],['raised'],
    'Retained arch and return of the landward portal.'],
];

function wallException(id,type,{source,ring,edge}) {
  const resolved=wallReviews.find(([i,s,r,edges,types])=>
    i===id && s===source && r===ring && edges.includes(edge) && types.includes(type));
  return resolved?.at(-1);
}

function wallFaces(triangles) {
  return triangles.filter(({ shape, tri }) =>
    Math.abs(shape.normal[1]) < Math.hypot(shape.normal[0],shape.normal[2])*.14 &&
    Math.max(...tri.map(v=>v[1]))-Math.min(...tri.map(v=>v[1])) > .23);
}

function faceGrid(faces) {
  const cells=new Map(),scale=12;
  const cell=(x,z)=>[Math.floor(x/scale),Math.floor(z/scale)];
  for (const f of faces) {
    const xs=f.tri.map(p=>p[0]),zs=f.tri.map(p=>p[2]);
    const [x0,z0]=cell(Math.min(...xs),Math.min(...zs));
    const [x1,z1]=cell(Math.max(...xs),Math.max(...zs));
    for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++) {
      const key=x+','+z;
      if(!cells.has(key)) cells.set(key,[]);
      cells.get(key).push(f);
    }
  }
  return (a,b,tol)=>{
    const [x0,z0]=cell(Math.min(a[0],b[0])-tol,Math.min(a[1],b[1])-tol);
    const [x1,z1]=cell(Math.max(a[0],b[0])+tol,Math.max(a[1],b[1])+tol);
    const candidates=new Set();
    for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++)
      for(const f of cells.get(x+','+z)??[]) candidates.add(f);
    return candidates;
  };
}

function sectionAt(tri, t) {
  const hits=[];
  for(let i=0;i<3;i++) {
    const [a,y,z]=tri[i], [b,h,w]=tri[(i+1)%3];
    if(t<Math.min(a,b) || t>Math.max(a,b) || a===b) continue;
    const f=(t-a)/(b-a);
    hits.push([y+(h-y)*f,z+(w-z)*f]);
  }
  return hits;
}

function deckHeight([a,b,c],x,z) {
  const u=b[0]-a[0],v=b[2]-a[2],p=c[0]-a[0],q=c[2]-a[2];
  const dx=x-a[0],dz=z-a[2], det=u*q-v*p;
  if(Math.abs(det)<1e-8) return;
  const s=(dx*q-dz*p)/det, t=(u*dz-v*dx)/det;
  if(s< -1e-7 || t< -1e-7 || s+t>1+1e-7) return;
  return a[1]+(b[1]-a[1])*s+(c[1]-a[1])*t;
}

function supportingDeck(decks,x,z,h,c,s) {
  if(!decks) return false;
  const hits=decks([x,z],[x,z],1.3);
  for(const {tri} of hits) for(const offset of [0,.16,-.16,.5,-.5,1.2,-1.2]) {
    const level=deckHeight(tri,x-s*offset,z+c*offset);
    if(level>=h-.61 && level<=h+.1) return true;
  }
  return false;
}

export function scanWallPlans(frame, faces, plans, decks) {
  const report=[];
  if(!plans.length) return report;
  const near=faceGrid(faces);
  for (const p of plans) for (const [ringIndex,ring] of (p.points ?? [p.line]).entries()) {
    const last=p.type==='l' ? ring.length-1 : ring.length;
    for(let i=0;i<last;i++) {
      const a=ring[i], b=ring[(i+1)%ring.length];
      const dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz);
      if(length<.35) continue;
      const linear=p.type==='l' && p.role!=='enceinte';
      const c=dx/length,s=dz/length, tol=decks ? 2 : linear ? 1.10 : .11;
      const project=([x,y,z])=>[(x-a[0])*c+(z-a[1])*s, y, (z-a[1])*c-(x-a[0])*s];
      const possible=[];
      for (const {tri} of near(a,b,tol)) {
        const q=tri.map(project);
        const end=Math.max(...q.map(v=>v[0])), start=Math.min(...q.map(v=>v[0]));
        if (start>length || end<0 || end-start<.1) continue;
        if (q.some(v=>Math.abs(v[2])>tol) || Math.max(...q.map(v=>v[2]))-Math.min(...q.map(v=>v[2]))>.60) continue;
        possible.push({q,start,end});
      }
      if (!possible.length) continue;
      let minimum=Infinity,maximum=-Infinity,interior=-Infinity,samples=0;
      let unsupported=-Infinity, unsupportedInterior=-Infinity, supported=0, nominalFoot=-Infinity, nominalSamples=0;
      const count=Math.ceil(length/.75);
      for(let j=0;j<count;j++) {
        const t=(j+.5)*length/count;
        const lanes=new Map();
        for(const {q,start,end} of possible) {
          if(t<start || t>end) continue;
          for(const [h,offset] of sectionAt(q,t)) {
            const lane=linear ? Math.sign(offset) : 0;
            const old=lanes.get(lane);
            if(!old || h<old[0]) lanes.set(lane,[h,offset]);
          }
        }
        for (const [h,off] of lanes.values()) {
          const x=a[0]+c*t-s*off,z=a[1]+s*t+c*off;
          const diff=h-frame.ground(x,z);
          minimum=Math.min(minimum,diff);
          maximum=Math.max(maximum,diff);
          if (j>0 && j<count-1) interior=Math.max(interior,diff);
          if (diff>2 && supportingDeck(decks,x,z,h,c,s)) supported++;
          else {
            unsupported=Math.max(unsupported,diff);
            if(j>0 && j<count-1) unsupportedInterior=Math.max(unsupportedInterior,diff);
            if(h>=-.35 && h<=1.35 && diff>2) {
              nominalFoot=Math.max(nominalFoot,diff);
              nominalSamples++;
            }
          }
          samples++;
        }
      }
      if(!samples) continue;
      report.push({ source:p.id,ring:ringIndex,edge:i,samples,minimum,maximum,interior,unsupported,unsupportedInterior,supported,
        nominalFoot,nominalSamples,
        at:[(a[0]+b[0])/2,(a[1]+b[1])/2] });
    }
  }
  return report;
}

export function auditLisbon(world=createWorld(tileReader('data/tiles-v10'))) {
  const results=[];
  for (const record of LANDMARKS) {
    const {id,heightM}=record, frame=terrainFrame(world,record), plans=wallPlans(id);
    const facades=(SURVEYS.get(id)??[]).filter(p=>p.type==='b' && !plans.includes(p));
    const marks=[];
    const root=createLandmark(id,{ THREE, geographicElevation:true, e:frame.e,n:frame.n,
      groundZ:frame.base, settings:{quality:'high'}, wallAudit:span=>marks.push(span) });
    try {
      const levels=[];
      for(const level of root.levels?.map(({object})=>object)??[root]) {
        const triangles=[], long={}, slivers=[];
        let top=-Infinity, peak;
        for (const p of partsFor(level,false)) for (const tri of p.triangles) {
          const shape=triangleShape(...tri);
          triangles.push({tri,shape});
          if (shape.edge>LONG_TRIANGLE_M) {
            long[p.material]=(long[p.material]??0)+1;
            if(shape.ratio<SLIVER_RATIO) slivers.push({ material:p.material,edge:shape.edge,ratio:shape.ratio,tri });
          }
          for (const v of tri) if(v[1]>top) {top=v[1]; peak=v;}
        }
        const faces=wallFaces(triangles);
        const walls=scanWallPlans(frame,faces,plans);
        const decks=faceGrid(triangles.filter(({shape})=>
          shape.normal[1]>Math.hypot(shape.normal[0],shape.normal[2])*.75));
        const buildings=scanWallPlans(frame,faces,facades,decks);
        const wallFlags={raised:walls.filter(w=>w.maximum>2),
          buried:walls.filter(w=>w.minimum< -2),span:walls.filter(w=>w.interior>4)};
        const reviewed=Object.entries(wallFlags).flatMap(([type,rows])=>
          rows.map(row=>({type,...row,reason:wallException(id,type,row)})));
        levels.push({ ...measure(level), top, peak, aboveRegistered:top-heightM>10, long,slivers,
          wallSegments:walls.length,facadeSegments:buildings.length,...wallFlags,
          wallReviews:reviewed.filter(w=>w.reason),
          unreviewedWalls:reviewed.filter(w=>!w.reason),
          facadeRaised:buildings.filter(w=>w.maximum>2),
          facadeBuried:buildings.filter(w=>w.minimum< -2),
          facadeSupported:buildings.filter(w=>w.supported>0),
          facadeUnsupported:buildings.filter(w=>w.unsupported>2),
          facadeSpan:buildings.filter(w=>w.unsupportedInterior>4) });
      }
      results.push({id,heightM,levels,
        footingSpans:marks.length,
        footingProblems:marks.map(span=>({...span,...footingRange(frame,span)}))
          .filter(({low,high,burial})=>high>2 || low< -2 && !burial) });
    } finally { disposeLandmark(root); }
  }
  return results;
}

if(import.meta.main) {
  const report=auditLisbon();
  console.log(JSON.stringify(report,null,2));
}
