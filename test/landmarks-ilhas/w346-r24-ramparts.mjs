import { writeFileSync } from 'node:fs';
import { project } from '../../shared/geo.js';
import { LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { layouts as early } from '../../client/landmarks/ilhas/survey-layouts.js';
import { layouts as eight } from '../../client/landmarks/ilhas/wave8-survey.js';
import { layouts as four } from '../../client/landmarks/ilhas/wave4-layouts.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { edgeStations } from './w346-r24-audit.mjs';

export const sites=[
  {id:'fortaleza-do-monte-brasil',path:early['fortaleza-do-monte-brasil'].parts[1].path,width:1.65},
  {id:'forte-de-sao-bras-santa-maria',path:four['forte-de-sao-bras-santa-maria'].parts[1].path,width:.575},
];

const interpolate=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t);
const length=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
const round=n=>+n.toFixed(5);

function simplified(values, difference, tolerance) {
  const a=values[0], b=values.at(-1);
  let split=0, worst=tolerance;
  for(let i=1;i<values.length-1;i++) {
    const d=difference(values[i],a,b);
    if(d>worst) {split=i;worst=d;}
  }
  return split ? simplified(values.slice(0,split+1),difference,tolerance).slice(0,-1)
    .concat(simplified(values.slice(split),difference,tolerance)):[a,b];
}

function projectToEdge(p,a,b) {
  const dx=b[0]-a[0],dz=b[1]-a[1];
  return Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz)));
}

function normals(path) {
  const edges=path.slice(1).map((b,i)=>{
    const a=path[i],d=length(a,b);
    return [(a[1]-b[1])/d,(b[0]-a[0])/d];
  });
  return path.map((p,i)=>{
    const a=edges[i-1]??edges[i], b=edges[i]??a;
    const dx=a[0]+b[0], dz=a[1]+b[1], d=Math.hypot(dx,dz)||1;
    return [dx/d,dz/d];
  });
}

// Add the major terrain slope changes to the crown. Distances are
// evaluated on the line itself before building the two independent toes.
function crestStations(path,grade,worldXz,tolerance) {
  const result=[];
  for(let i=1;i<path.length;i++) {
    const a=path[i-1].slice(0,2),b=path[i].slice(0,2);
    const points=[];
    for(const t of edgeStations(worldXz(a),worldXz(b))) {
      if(points.length && t-points.at(-1)[0]<1e-5) continue;
      const p=interpolate(a,b,t);
      points.push([t,grade(p)]);
    }
    const selected=simplified(points,(p,u,v)=>Math.abs(p[1]-interpolate(u,v,(p[0]-u[0])/(v[0]-u[0]))[1]),tolerance);
    for(const [t,h] of selected.slice(0,-1)) result.push([...interpolate(a,b,t),h]);
  }
  return result.concat([[...path.at(-1).slice(0,2),grade(path.at(-1))]]);
}

function survey(path,w,grade,worldXz,tolerance=.91) {
  const offsets=normals(path);
  const position=(i,side)=>path[i].slice(0,2).map((v,k)=>v+offsets[i][k]*w*side);
  const crest=path.map((_,i)=>Math.max(grade(position(i,-.8)),grade(position(i,0)),grade(position(i,.8))));
  const bases=[];
  for(let i=1;i<path.length;i++) {
    const profiles=[-1,1].map(side=>{
      const a=position(i-1,side), b=position(i,side);
      const points=[];
      for(const t of edgeStations(worldXz(a),worldXz(b))) {
        if(points.length && t-points.at(-1)[0]<1e-5) continue;
        points.push([t,grade(interpolate(a,b,t))-1.0]);
      }
      // Preserve side profiles independently. The cliff and town sides
      // often belong to different terrain triangles.
      return simplified(points,(p,a,b)=>Math.abs(p[1]-interpolate(a,b,(p[0]-a[0])/(b[0]-a[0]))[1]),tolerance)
        .map(row=>row.map(round));
    });
    let rise=0;
    for(const profile of profiles) for(const [t,h] of profile)
      rise=Math.max(rise,h-interpolate([crest[i-1]],[crest[i]],t)[0]-4.9);
    // Raise the minimum only where the surveyed scarp would intersect its
    // own ground profile.
    crest[i-1]+=rise;
    crest[i]+=rise;
    bases.push(profiles);
  }
  // The Monte Brasil registry crest is ten metres above the anchor.
  const ceiling=path.length>2 ? .6 : Infinity;
  return { path:path.map(([x,z],i)=>[x,z,round(Math.min(ceiling,crest[i]))]),width:w,bases };
}

export function surveys(world) {
  return Object.fromEntries(sites.map(({id,path,width})=>{
    const {zone,lon,lat,groundM,rotationDeg}=LANDMARKS.find(entry=>entry.id===id);
    const [e,n]=project(zone,lon,lat), yaw=-rotationDeg*Math.PI/180;
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const worldXz=([x,z])=>[e+c*x+s*z,0,n+s*x-c*z];
    const grade=p=>{
      const [x,,z]=worldXz(p);
      return world.ground(zone,x,z).h-groundM;
    };
    const far=simplified(path,(p,a,b)=>length(p,interpolate(a,b,projectToEdge(p,a,b))),.62);
    return [id,[
      survey(crestStations(path,grade,worldXz,3.8),width,grade,worldXz),
      survey(crestStations(far,grade,worldXz,4.7),width===1.65?1.02:width,grade,worldXz,.91),
    ]];
  }));
}


export const fortRings={
  'forte-de-sao-bras':[early['forte-de-sao-bras'].parts[0].rings[0]],
  'fortaleza-de-sao-tiago':early['fortaleza-de-sao-tiago'].parts.slice(1).map(p=>p.rings[0]),
  'palacio-de-sao-lourenco':early['palacio-de-sao-lourenco'].parts.filter(p=>p.role!=='cistern').map(p=>p.rings[0]),
  'aquario-da-madeira':[early['aquario-da-madeira'].parts[0].rings[0]],
  'fortaleza-do-pico':[eight['fortaleza-do-pico'].parts.main.rings[0]],
  'forte-de-santa-cruz-horta':[eight['forte-de-santa-cruz-horta'].parts.rampart.rings[0]],
  'farol-do-albarnaz':[early['farol-do-albarnaz'].parts[0].rings[0]],
  'farol-de-goncalo-velho':[four['farol-de-goncalo-velho'].parts[0].rings[0]],
  'hotel-monte-palace-sete-cidades':[four['hotel-monte-palace-sete-cidades'].parts[0].rings[0]],
  'mercado-da-graca':[four['mercado-da-graca'].parts[0].rings[0]],
  'palacio-dos-capitaes-generais':[four['palacio-dos-capitaes-generais'].parts[0].rings[0]],
  'igreja-do-socorro':[four['igreja-do-socorro'].parts[0].rings[0]],
};

export function fortSurveys(world) {
  return Object.fromEntries(Object.entries(fortRings).map(([id,rings])=>{
    const {zone,lon,lat,rotationDeg}=LANDMARKS.find(entry=>entry.id===id);
    const [e,n]=project(zone,lon,lat), c=Math.cos(rotationDeg*Math.PI/180),s=-Math.sin(rotationDeg*Math.PI/180);
    const datum=world.ground(zone,e,n).h;
    const at=([x,z])=>[e+c*x+s*z,0,n+s*x-c*z];
    const sample=([x,,z])=>world.ground(zone,x,z).h-datum;
    const profiles=rings.map(ring=>ring.map((p,i)=>{
      const a=at(p),b=at(ring[(i+1)%ring.length]), y=sample(a),h=sample(b);
      // Let the two endpoints vary independently so a sloping chord
      // can remain below every terrain sample. Solve the two-variable
      // interval by clipping a polygon against the linear inequalities.
      const constraints=edgeStations(a,b).map(t=>[t,sample(interpolate(a,b,t))-(y+t*(h-y))]);
      const clip=(poly,evalDistance)=>{
        const result=[];
        for(let i=0;i<poly.length;i++) {
          const a=poly[i],b=poly[(i+1)%poly.length],d=evalDistance(a),e=evalDistance(b);
          if(d>=0) result.push(a);
          if((d<0)!==(e<0)) result.push(interpolate(a,b,d/(d-e)));
        }
        return result;
      };
      let solutions=[];
      for(let depth=1;depth<=20 && !solutions.length;depth+=.05) {
        solutions=[[-depth,-depth],[-.06,-depth],[-.06,-.06],[-depth,-.06]];
        for(const [t,g] of constraints) {
          const delta=([x,z])=>(1-t)*x+t*z-g;
          solutions=clip(solutions,p=>-.06-delta(p));
          solutions=clip(solutions,p=>delta(p)+depth);
          if(!solutions.length) break;
        }
      }
      if(!solutions.length) throw Error('Cannot fit a terrain chord at '+id+' edge '+i);
      const offsets=solutions[0].map((_,k)=>solutions.reduce((sum,p)=>sum+p[k],0)/solutions.length);
      const complex=['hotel-monte-palace-sete-cidades','igreja-do-socorro'].includes(id);
      if(complex && constraints.some(([t,g])=>(1-t)*offsets[0]+t*offsets[1]-g< -2)) {
        const points=constraints.filter(([t],i)=>!i || t-constraints[i-1][0]>1e-5)
          .map(([t,g])=>[t,y+t*(h-y)+g-.96]);
        const floor=simplified(points,(p,u,v)=>Math.abs(p[1]-interpolate(u,v,(p[0]-u[0])/(v[0]-u[0]))[1]),.9);
        return [floor[0][1],floor.at(-1)[1],...floor.slice(1,-1).flat()].map(round);
      }
      if(id==='fortaleza-do-pico' && constraints.some(([t,g])=>(1-t)*offsets[0]+t*offsets[1]-g< -2)) {
        const [t,g]=constraints.reduce((peak,p)=>Math.abs(p[1])>Math.abs(peak[1])?p:peak);
        const middle=y+t*(h-y)+g-.12;
        let l=y-.12,r=h-.12;
        for(const [u,delta] of constraints) {
          const elevation=y+u*(h-y)+delta-.06;
          if(u<t) l=Math.min(l,(t*elevation-u*middle)/(t-u));
          if(u>t) r=Math.min(r,((1-t)*elevation-(1-u)*middle)/(u-t));
        }
        return [l,r,t,middle].map(round);
      }
      return [round(y+offsets[0]),round(h+offsets[1])];
    }));
    return [id,profiles];
  }));
}

if(import.meta.main) {
  const world=createWorld(tileReader('data/tiles-v10'));
  const result=surveys(world);
  const out=process.argv[2];
  if(out) {
    const header='// V10 rampart terrain profiles generated by test/landmarks-ilhas/w346-r24-ramparts.mjs.\n';
    const rows=Object.entries(result).map(([id,tiers])=>
      '  '+JSON.stringify(id)+': [\n'+tiers.map(({path,width,bases})=>(
        '    {\n      width: '+width+',\n      path: '+JSON.stringify(path)+',\n      bases: [\n'+
        bases.map(p=>'        '+JSON.stringify(p)+',\n').join('')+'      ],\n    },\n'
      )).join('')+'  ],\n');
    writeFileSync(out,header+'export const rampartSurveys = {\n'+rows.join('')+'};\n\nexport const fortFootings = '+JSON.stringify(fortSurveys(world),null,2)+';\n',{});
  }
  for(const [id,tiers] of Object.entries(result)) {
    console.log(id,tiers.map(({path,bases})=>[
      path.length,bases.flat().reduce((n,points)=>n+points.length-2,0),
    ]));
  }
}

