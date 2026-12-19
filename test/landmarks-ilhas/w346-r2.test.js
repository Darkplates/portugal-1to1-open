import { layouts as w346 } from '../../client/landmarks/ilhas/w346-sites.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { THREE } from './three-fixture.mjs';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { layouts as early } from '../../client/landmarks/ilhas/survey-layouts.js';
import { layouts as four } from '../../client/landmarks/ilhas/wave4-layouts.js';
import { layouts as seven } from '../../client/landmarks/ilhas/wave7-survey.js';
import { layouts as eight } from '../../client/landmarks/ilhas/wave8-survey.js';
import { fortFootings } from '../../client/landmarks/ilhas/rampart-surveys.js';
import { facadeProfiles } from '../../client/landmarks/ilhas/facade-profiles.js';
import { profile26 } from '../../client/landmarks/ilhas/facade-profiles-r26.js';
import { profile27 } from '../../client/landmarks/ilhas/facade-profiles-r27.js';
import { profile28 } from '../../client/landmarks/ilhas/facade-profiles-r28.js';
import { insideRing } from '../../client/landmarks/ilhas/mesh.js';

// Point-only ritual houses keep the pre-existing procedural footprint.
const chapel = { rings: [[[-1.8,-2.35],[-1.8,2.35],[1.8,2.35],[1.8,-2.35]]] };
const finalSurveys = {
  'imperio-do-porto-martins-terceira-688731275': [7.07, null, 2, 0.68, 2.95],
  'imperio-do-espirito-santo-do-lameirinho-terceira-693515510': [8.4, null, 0, 0.99, 3.54],
  'imperio-de-santa-barbara-terceira-699940534': [8.4, null, 6, 0.84, 3.28],
  'imperio-da-caridade-terceira-763262395': [8.4, null, 3, 0.85, 2.83],
  'imperio-dos-inocentes-da-guarita-terceira-769365762': [8.4, null, 2, 0.81, 2.74],
  'imperio-do-espirito-santo-terceira-1086460225': [5.2, null, 2, 0.34, 2.59],
  'imperio-da-serra-terceira-1084487880': [5.27, null, 5, 0.53, 2.2],
  'igreja-de-santa-maria-madalena': [25, null, 0, 0],
};
const revisedPlans = {
  ...finalSurveys,
  'imperio-da-freguesia-da-ladeira-grande-terceira-202522409': [6.52, null, 1, 0.68, 1.8],
  'imperio-dos-remedios-terceira-671153729': [7.53, null, 0, 0.78, 1.8],
  'imperio-do-cantinho-terceira-699927364': [8.4, null, 2, 0.86, 2.96],
  'imperio-do-espirito-santo-do-outeiro-terceira-864090228': [5.65, null, 1, 0.45, 3.54],
  'imperio-do-parada-terceira-1087406993': [5.2, null, 1, 0.36, 1.8],
  'imperio-da-ribeira-seca-terceira-833230536': [5.2, null, 1, 0.53, 1.8],
  'farol-do-albarnaz': [15, null],
  'igreja-matriz-praia-da-vitoria': [24, null],
  'aquario-da-madeira': [8, 1.25],
  'museu-dos-baleeiros': [8.6, 0.39],
  'igreja-matriz-santa-cruz-graciosa': [23, null],
  'vila-do-porto-matriz': [22, null],
  'imperio-do-terreiro-de-sao-bartolomeu-terceira-649155734': [5.2, null, 1, 0.52],
  'imperio-dos-regatos-terceira-853386102': [5.2, null, 1, 0.36],
  'imperio-de-sao-sebastiao-terceira-922939705': [5.2, null, 1, 0.72],
  'imperio-do-espirito-santo-dos-altares-terceira-792588933': [5.2, null, 0, 0.48],
};
// Registry height, entry edge, number of front segments, tower axis
// (distance along the front and setback), dressed stone and eave.
const churches = {
  'igreja-do-socorro': [16, 2, 1, 7.78, 2.24, 'trim', 9.12],
  'igreja-de-sao-salvador-santa-cruz': [25, 3, 1, 4.04,5.91, 'basalt', 10.7],
  'igreja-matriz-de-machico': [25, 0, 1, -9.65, 7, 'basalt', 13],
  'igreja-matriz-de-sao-jorge-madeira': [24, 5, 1, -9.47, 3.37, 'basalt', 10.5],
  'igreja-do-santissimo-salvador-horta': [25, 3, 1, -11.45, 3.37, 'basalt', 13.5],
  'igreja-de-sao-pedro-ponta-delgada': [21, 0, 1, 5.74, 4.25, 'basalt', 10.9],
  'igreja-do-colegio-do-funchal': [23, 2, 2, 8.72, 2.38, 'trim', 14.3],
  'igreja-de-sao-jose-ponta-delgada': [22, 1, 1, -18.7, 2.82, 'basalt', 14.8],
  'igreja-de-sao-nicolau': [17.5, 4, 2, 0, 2.04, 'trim', 8.4],
  'vila-do-corvo-matriz': [17, 7, 1, 4.87, 2.08, 'trim', 9.65],
  'igreja-de-sao-bento-ribeira-brava': [24, 0, 1, 9.49, 7.92, 'trim', 12.52],
  'igreja-de-sao-miguel-arcanjo': [21, 0, 2, 8.42, 3.8, 'ruin', 10.75],
};
// Distinct continuous ridges above the eave, in survey metres.
const roofRises = {
  'vila-do-corvo-matriz':[2.65,1.09,2.18],
  'igreja-do-santissimo-salvador-horta':[3.89,1.86,1.86],
  'igreja-de-sao-miguel-arcanjo':[3.02,1.36,1.52,1.24,1.86],
  'igreja-de-sao-nicolau':[2.91,1.83],
  'igreja-de-sao-pedro-ponta-delgada':[3.74,.89,2.38,1.47],
  'igreja-de-sao-salvador-santa-cruz':[2.96,1.63,1.21,1.66],
  'igreja-do-colegio-do-funchal':[3.86,1.32],
  'igreja-do-socorro':[3.24,1.39],
  'igreja-matriz-de-machico':[3.04,1.62,1.35],
  'igreja-matriz-de-sao-jorge-madeira':[3.64,1.08,1.47],
};

function checkRanges(object,ring,eave,rises) {
  const p=object.children.find(m=>m.material.name.endsWith('.tile')).geometry.attributes.position.array;
  const area=ring.reduce((sum,[x,z],i)=>{
    const [u,v]=ring[(i+1)%ring.length];
    return sum+z*u-x*v;
  },0);
  let covered=0;
  const edges=new Map();
  for(let i=0;i<p.length;i+=9) {
    // The Corvo steeple also uses tile and starts above the nave.
    if (p[i+1]>eave+Math.max(...rises)+epsilon) continue;
    const [x,,z,u,,v,a,,b]=p.subarray(i,i+9);
    const projected=(v-z)*(a-x)-(u-x)*(b-z);
    assert.ok(projected>0,'Reversed or vertical roof panel');
    covered+=projected;
    for(let j=0;j<3;j++) {
      const l=i+j*3, r=i+((j+1)%3)*3;
      const start=p.slice(l,l+3).join(','), end=p.slice(r,r+3).join(',');
      if (p[l+1]>eave+epsilon || p[r+1]>eave+epsilon)
        edges.set(start+'>'+end,(edges.get(start+'>'+end)??0)+1);
    }
  }
  assert.ok(Math.abs(covered-area)<.001,'Roof must cover the entire survey');
  for(const [key,count] of edges) {
    assert.equal(count,1);
    assert.equal(edges.get(key.split('>').reverse().join('>')),1,'Open roof seam');
  }
  for(const rise of rises) {
    const ridge=new Set();
    for(let k=0;k<p.length;k+=3)
      if(Math.abs(p[k+1]-eave-rise)<epsilon) ridge.add(p[k]+','+p[k+2]);
    assert.equal(ridge.size,rises.filter(v=>v===rise).length*2,'Missing ridge at '+rise);
  }
}

const quality19=new Map([
  ['forte-de-sao-bras',['tile',9.58]],
  ['aquario-da-madeira',['white',7.38]],
  ['casa-colombo',['tile',6.69]],
  ['casa-de-abrigo-do-pico-ruivo',['tile',4.95]],
  ['farol-de-goncalo-velho',['red',14*.31+1.52]],
  ['farol-do-albarnaz',['red',15*.29+1.32]],
  ['farol-do-arnel',['red',15*.31+1.12]],
  ['igreja-de-sao-bento-ribeira-brava',['tile',15.57]],
]);
const controls = {
  'casa-colombo':[7.3,.34],
  'casa-de-abrigo-do-pico-ruivo':[5.3,.36],
  ...Object.fromEntries(Object.entries(churches).map(([id,[h]])=>[id,[h,null]])),
  ...revisedPlans,
  'imperio-de-santo-amaro-terceira-2385379036': [5.3, .34, 0.53],
  'imperio-do-meio-da-rua-terceira-2386873535': [5.3, .34, 0.41],
  'imperio-das-merces-terceira-2386895937': [5.3, .34, 0.59],
  'imperio-da-ribeira-do-testo-terceira-2386903190': [5.3, .34, 0.44],
  'farol-do-arnel': [15, 0],
  'farol-de-goncalo-velho': [14, 0],
  'farol-dos-capelinhos': [20, 0],
  'farol-da-ponta-do-pargo': [14, 0],
  'imperio-do-porto-judeu-de-baixo-terceira-2386906049': [5.3, .34, 0.38],
  'imperio-do-galinho-terceira-2386906366': [5.3, .34, 0.82],
  'imperio-da-fonte-bastardo-terceira-2386919700': [5.3, .34, 0.35],
  'imperio-do-cabo-da-praia-terceira-2386923327': [5.3, .34, 0.49],
  'imperio-das-tronqueiras-terceira-2386926255': [5.3, .34, 0.41],
  'portas-da-cidade': [10, 0],
  'peter-cafe-sport': [9.5, .34],
  'forte-de-santa-cruz-horta': [10, .34],
  'teatro-baltazar-dias': [16, .34],
  'forte-de-sao-bras': [10, .34],
  'hotel-monte-palace-sete-cidades': [19, .96],
  'mercado-da-graca': [11, .34],
  'quinta-vigia': [10, .34],
  'palacio-de-santana': [15, .34],
};

const epsilon = .00002; // 20 micrometres, allowing for Float32 survey positions
const cross = ([x,z], [u,v], [a,b]) => (u-x)*(b-z) - (v-z)*(a-x);
const distance = ([x,z], [a,b], [c,d]) => {
  const dx = c-a, dz = d-b;
  const t = Math.min(1, Math.max(0, ((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
  return Math.hypot(x-a-dx*t, z-b-dz*t);
};

function plan({ rings }) {
  const edges = rings.flatMap(ring => ring.map((a,i) => [a,ring[(i+1)%ring.length]]));
  const clearance = p => edges.reduce((d,[a,b]) => Math.min(d,distance(p,a,b)), Infinity);
  function contains(p) {
    return clearance(p) <= epsilon ||
      (insideRing(...p,rings[0]) && !rings.slice(1).some(ring => insideRing(...p,ring)));
  }
  // Also catch triangles spanning a re-entrant corner or the fort's courtyard.
  function crosses(a,b) {
    const length = Math.hypot(a[0]-b[0], a[1]-b[1]);
    return edges.some(([u,v]) => {
      const wall = Math.hypot(u[0]-v[0], u[1]-v[1]);
      return opposite(cross(a,b,u),cross(a,b,v),length*epsilon) &&
        opposite(cross(u,v,a),cross(u,v,b),wall*epsilon);
    });
  }
  function opposite(a,b,t) {
    return (a < -t && b > t) || (b < -t && a > t);
  }
  return { contains, clearance, crosses, rings };
}

// Check signatures independently of the hashes: a roof crest alone must not
// satisfy the palace test, and the gate cannot become a solid extrusion.
function checkFeatures(id, object, tier, quality) {
  const has = (material,x,y,z) => object.children.some(mesh => {
    if (!mesh.material?.name.endsWith('.'+material)) return false;
    const p = mesh.geometry.attributes.position.array;
    for (let i=0; i<p.length; i+=3) {
      if (Math.hypot(p[i]-x,p[i+1]-y,p[i+2]-z)<epsilon) return true;
    }
    return false;
  });
  if(quality19.has(id)) {
    const [finish,y]=quality19.get(id);
    assert.ok(object.children.some(mesh=>mesh.material?.name.endsWith('.'+finish) &&
      mesh.geometry.attributes.position.array.some((v,i)=>i%3===1 && Math.abs(v-y)<epsilon)),
      'Missing raised section '+id);
    if(id==='forte-de-sao-bras') {
      for(const [x,z] of [[52.9,51.25],[-34.61,50.28],[55.83,-46.34],[-62.81,-26.91]])
        assert.ok(has('basalt',x,10,z),'Missing sentry roof');
      if(!tier) {
        const glass=object.children.find(mesh=>mesh.material.name.endsWith('.dark')).geometry.attributes.position.array;
        assert.equal(glass.filter((v,i)=>i%3===1 && v>8.5).length,4*5*6);
      }
    }
    if(id==='igreja-de-sao-bento-ribeira-brava') {
      for(const color of ['white','dark']) assert.ok(object.children.some(mesh=>
        mesh.material.name.endsWith('.'+color) &&
        mesh.geometry.attributes.position.array.some((v,i)=>i%3===1 && v>20)));
    }
  }
  if (id==='palacio-de-santana') {
    assert.ok(has('white',-2.54,15,13.70), 'Missing pediment apex');
    assert.ok(has('white',-8.98,12.30,13.73) && has('white',3.87,12.30,13.67));
  }
  if (churches[id]) {
    const [h,i,count,u,d,stone,eave] = churches[id];
    const {parts} = early[id] ?? four[id] ?? seven[id] ?? eight[id];
    const ring = (parts.main ?? parts[0]).rings[0];
    if (roofRises[id]) checkRanges(object,ring,eave,roofRises[id]);
    const a = ring[i], b = ring[i+count], dx = b[0]-a[0], dz = b[1]-a[1];
    const length = Math.hypot(dx,dz);
    const origin = count===2 ? ring[i+1] : [(a[0]+b[0])/2,(a[1]+b[1])/2];
    const end = u<0 ? a : b;
    const t = Math.abs(u)/Math.hypot(end[0]-origin[0],end[1]-origin[1]);
    const x = origin[0]+t*(end[0]-origin[0])+dz*d/length;
    const z = origin[1]+t*(end[1]-origin[1])-dx*d/length;
    // Machico's far square chamber has vertices only at its four corners.
    const bellRadius = id==='igreja-matriz-de-machico' ? Math.SQRT2*2.52+epsilon : 3.1;
    let apex = false, bell = false, portal = false;
    for (const mesh of object.children) {
      const p = mesh.geometry.attributes.position.array;
      for (let j=0; j<p.length; j+=3) {
        const y = p[j+1], radius = Math.hypot(p[j]-x,p[j+2]-z);
        if (Math.abs(y-h)<epsilon && radius<3.1) apex = true;
        if ((id==='igreja-matriz-de-machico' ? Math.abs(y-20.9)<epsilon : y>eave && y<h-.6) && radius<bellRadius && mesh.material.name.endsWith('.'+stone)) bell = true;
        let sill=.36;
        if (id==='igreja-de-sao-jose-ponta-delgada') {
          const [left,right]=facadeProfiles[id][i];
          const t=((p[j]-a[0])*dx+(p[j+2]-a[1])*dz)/length**2;
          sill+=(left+t*(right-left)+1.2)*(.67-.36)/(.67+1.2);
        }
        if ((id==='igreja-do-socorro' ? y>-.5 && y<1.6 : Math.abs(y-sill)<epsilon) &&
          mesh.material.name.endsWith('.dark')) portal = true;
      }
    }
    if (id==='igreja-do-santissimo-salvador-horta') {
      // The second crown must reach the same height on the opposite side.
      assert.ok(object.children.some(mesh => {
          const p = mesh.geometry.attributes.position.array;
          for (let j=0; j<p.length; j+=3) {
            if (Math.abs(p[j+1]-h)<epsilon &&
                Math.hypot(p[j]-x+2*u*dx/length,p[j+2]-z+2*u*dz/length)<.3) return true;
          }
          return false;
        }));
    }
    assert.ok(apex && bell && portal, JSON.stringify({apex,bell,portal}));
    assert.ok(has(stone,a[0],eave,a[1]) && has(stone,b[0],eave,b[1]));
    return;
  }
  if (finalSurveys[id]) {
    const [height,,index,h,span] = finalSurveys[id];
    const ring = four[id].parts[0].rings[0];
    const church = id==='igreja-de-santa-maria-madalena';
    const split = church || id==='imperio-dos-inocentes-da-guarita-terceira-769365762';
    const a = ring[index], b = ring[(index+1)%ring.length], c = split ? ring[index+2] : b;
    const origin = split ? b : [(a[0]+b[0])/2,(a[1]+b[1])/2];
    const dx = c[0]-a[0], dz = c[1]-a[1], width = Math.hypot(dx,dz);
    function expect(m,x,y,d=0) {
      const end = x<0 ? a : c;
      const t = Math.abs(x)/Math.hypot(end[0]-origin[0],end[1]-origin[1]);
      const u = origin[0]+(end[0]-origin[0])*t+dz*d/width;
      const v = origin[1]+(end[1]-origin[1])*t-dx*d/width;
      assert.ok(has(m,u,y,v), id+' missing '+m+' at '+[x,y,d]);
    }
    if (church) {
      for (const sign of [-1,1]) {
        expect('white',sign*6.28,25,2.04);
        expect('dark',sign*1.85,.46,tier===2 ? .28 : 1.04);
      }
      if (!tier) expect('dark',0,16.02,.045);
      expect('trim',.11,19.92,.045);
    } else {
      expect('accent',span*.055/1.8,height);
      const n = tier===2 ? 2 : Math.max(2,Math.round(h/.17));
      const run = Math.max(.69,h*1.52)/n;
      for (let j=0; j<n; j++) {
        expect('accent',-.58,h*(j+1)/n,run*j);
        expect('white',.58,h*(j+1)/n,run*(j+1));
      }
      if (!tier && quality==='high') {
        expect('accent',span*1.554/1.8,height*.7+.156);
      }
    }
    return;
  }
  if (revisedPlans[id]) {
    const [height,,index,h,halfWidth] = revisedPlans[id];
    const {parts} = early[id] ?? four[id];
    if (index!==undefined) {
      const ring = parts[0].rings[0];
      const [a,b,c,d] = ring.map((_,j)=>ring[(j+index)%4]);
      const width = halfWidth ?? 1.8;
      const length = halfWidth ? (Math.hypot(a[0]-d[0],a[1]-d[1])+Math.hypot(b[0]-c[0],b[1]-c[1]))/2 : 4.7;
      const check = (m,x,y,depth=0) => {
        const u = (x+width)/(2*width), v = depth/length;
        const axis = k => (a[k]*(1-u)+b[k]*u)*(1-v)+(d[k]*(1-u)+c[k]*u)*v;
        assert.ok(has(m,axis(0),y,axis(1)), id+' missing '+m+' at '+y);
      };
      check('accent',.055,height);
      check('white',.58,h,Math.max(.67,1.55*h));
      const rise = (height-h)/(5.2-h);
      if (!tier && quality==='high') check('accent',1.554,h+(3.896-h)*rise);
      if (width>1.8) {
        for (const x of [-width,width]) check('accent',x,h+(3.32-h)*rise);
      }
      if (halfWidth) {
        const count = tier===2 ? 2 : Math.max(2,Math.round(h/.17));
        for (let j=1; j<=count; j++) {
          const depth = Math.max(.67,1.55*h)*(j-1)/count;
          check('accent',-.58,h*j/count,depth);
          check('white',-.58,h*j/count,depth);
        }
      }
    } else {
      const reaches = (m,y) => object.children.some(mesh =>
        mesh.material.name.endsWith('.'+m) && mesh.geometry.attributes.position.array
          .some((v,i)=>i%3===1 && Math.abs(v-y)<epsilon));
      if (id==='farol-do-albarnaz') {
        assert.ok(reaches('white',9.5) && reaches('red',9.5));
        assert.ok(reaches('red',11.35) && reaches('glass',11.35));
        assert.ok(reaches('glass',13.77) && reaches('red',13.77));
        const p = object.children.find(m=>m.material.name.endsWith('.white')).geometry.attributes.position.array;
        const corners = new Set();
        for (let i=0; i<p.length; i+=3) if (Math.abs(p[i+1]-9.5)<epsilon) {
          assert.ok(Math.abs(Math.hypot(p[i]-.155,p[i+2]-1.67)-2.69)<epsilon);
          corners.add(p[i]+','+p[i+2]);
        }
        assert.equal(corners.size,tier ? 8 : 16);
      } else if (id==='igreja-matriz-praia-da-vitoria') {
        const [a,b] = parts[0].rings[0], dx = b[0]-a[0], dz = b[1]-a[1], w = Math.hypot(dx,dz);
        function onFront(m,u,y,d) {
          assert.ok(has(m,(a[0]+b[0])/2+(dx*u+dz*d)/w,y,(a[1]+b[1])/2+(dz*u-dx*d)/w));
        }
        for (const side of [-1,1]) {
          onFront('tile',side*(w/2-2.10),24,1.95);
          onFront('dark',side*1.53,.42,tier ? 0 : .46);
          onFront('trim',side*1.57,10.16,0);
        }
        onFront('dark',0,10.16,0);
      } else if (id==='aquario-da-madeira') {
        assert.ok(reaches('basalt',height) && reaches('tile',height-1.28));
      } else if (id==='museu-dos-baleeiros') {
        for (const y of [height,6,5.67]) assert.ok(reaches('tile',y));
      } else {
        const maria = id==='vila-do-porto-matriz';
        assert.ok(reaches(maria ? 'trim' : 'tile',height));
        assert.ok(reaches('trim',(maria ? 11.6 : 10.74)+4.56));
      }
    }
    return;
  }
  if (id.startsWith('imperio-')) {
    assert.ok(has('accent',.055,5.3,2.35) && has('accent',.055,4.86,2.35));
    assert.ok(has('accent',-1.8,3.32,2.35));
    const h = controls[id][2], inset = Math.max(.67,1.55*h);
    const count = tier===2 ? 2 : Math.max(2,Math.round(h/.17));
    for (let i=1; i<=count; i++) {
      const z = 2.35-inset*(i-1)/count;
      assert.ok(has('accent',.58,h*i/count,z) && has('white',.58,h*i/count,z));
      assert.ok(has('white',-.58,h*i/count,2.35-inset*i/count));
    }
    if (!tier && quality==='high') for (const sign of [-1,1]) {
      assert.ok(has('accent',sign*1.554,3.896,2.35), 'Missing scroll');
      assert.ok(has('accent',sign*.23,4.86,2.35));
    }
  }
  if (id.startsWith('farol-')) {
    const ruin = id==='farol-dos-capelinhos', height = controls[id][0];
    const cap = height-(ruin ? .44 : 1.23);
    const p = object.children.find(m=>m.material.name.endsWith(ruin ? '.basalt' : '.glass')).geometry.attributes.position.array;
    assert.ok(p.some((v,i)=>i%3===1 && Math.abs(v-cap)<epsilon), 'Missing lantern supports');
    assert.ok(p.some((v,i)=>i%3===1 && Math.abs(v-(height*(ruin ? .84 : .77)+.31))<epsilon));
  }
  if (id==='peter-cafe-sport') {
    assert.ok(has('trim',11.56,-3.27,23.88) && has('dark',11.56,-6.42,23.88));
  }
  if (id==='forte-de-santa-cruz-horta') {
    const crown=tier ? has('white',-44.93,1.65,38.71) : has('basalt',-44.93,1.13,38.71);
    const scarp=object.children.some(mesh=>mesh.material.name.endsWith('.basalt') &&
      mesh.geometry.attributes.position.array.some((p,i,a)=>i%3===0 && Math.abs(p+44.93)<epsilon &&
        Math.abs(a[i+2]-38.71)<epsilon && a[i+1]<-6));
    assert.ok(crown && scarp);
  }
  if (id!=='portas-da-cidade') return;
  if(tier<2) {
    const basalt=object.children.find(m=>m.material.name.endsWith('.basalt'));
    const p=basalt.geometry.attributes.position.array;
    let inlays=0;
    for(let i=0;i<p.length;i+=9)
      if([1,4,7].every(k=>Math.abs(p[i+k]-.065)<epsilon)) inlays++;
    assert.equal(inlays,tier ? 6 : 18);
  }
  for (const mesh of object.children) {
    const p = mesh.geometry.attributes.position.array;
    for (let i=0; i<p.length; i+=9) {
      const t = [i,i+3,i+6].map(k=>[p[k],p[k+1]]);
      for (const x of [-6.47,0,6.5]) {
        const signs = t.map((a,k)=>cross(a,t[(k+1)%3],[x,2.3]));
        assert.ok(!signs.every(n=>n>0) && !signs.every(n=>n<0), 'Blocked gate at tier '+tier);
      }
    }
  }
  assert.ok(has('basalt',.015,7.07,.73), 'Missing central arch soffit');
}

function measure(root, plans, check, checkArea=false, wallTop=Infinity, contactY=0) {
  const hash = createHash('sha256');
  const contact = new Set();
  let top = -Infinity, inset = 0, draws = 0, triangles = 0;
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    draws++;
    assert.ok(!mesh.isInstancedMesh && !mesh.geometry.index);
    mesh.updateMatrix();
    assert.deepEqual(Array.from(mesh.matrix.elements, n => n+0), [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
    const p = mesh.geometry.attributes.position.array;
    triangles += p.length/9;
    hash.update(mesh.material.name);
    for (const attr of Object.values(mesh.geometry.attributes)) {
      assert.ok(attr.array.every(Number.isFinite));
      hash.update(Buffer.from(attr.array.buffer,attr.array.byteOffset,attr.array.byteLength));
    }
    if (!check) return;
    for (let i=0; i<p.length; i+=9) {
      if (checkArea) {
        const [x,y,z,u,v,w,a,b,c] = p.subarray(i,i+9);
        const area = Math.hypot((v-y)*(c-z)-(w-z)*(b-y),
          (w-z)*(a-x)-(u-x)*(c-z),(u-x)*(b-y)-(v-y)*(a-x));
        assert.ok(area>1e-8, 'Degenerate triangle '+p.subarray(i,i+9));
      }
      const points = [i,i+3,i+6].map(k => [p[k],p[k+2]]);
      const owner = plans.find(plan => points.every(plan.contains));
      assert.ok(owner, 'Triangle outside its own trace: '+JSON.stringify(points));
      const [a,b,c] = points;
      assert.ok(owner.contains([(a[0]+b[0]+c[0])/3,(a[1]+b[1]+c[1])/3]));
      for (let j=0; j<3; j++) {
        const point = points[j], y = p[i+j*3+1];
        assert.ok(!owner.crosses(point,points[(j+1)%3]), 'Crossed ring: '+JSON.stringify(points));
        top = Math.max(y,top);
        if (y<=wallTop && mesh.material.name.endsWith('.dark')) inset = Math.max(inset,owner.clearance(point));
        if (y <= contactY) contact.add(point.map(Math.fround).join(','));
      }
    }
  });
  if (check) for (const { rings } of plans) for (const ring of rings) {
    for (const [x,z] of ring) assert.ok(contact.has([x,z].map(Math.fround).join(',')));
  }
  return { hash: hash.digest('hex'), draws, triangles, top, inset };
}

for (const [id,[height,depth,plinth]] of Object.entries(controls)) {
  test(id + ' has attached, repeatable geometry on the surveyed plan', t => {
    assert.equal(LANDMARKS.find(e => e.id===id).heightM,height);
    const { parts } = early[id] ?? four[id] ?? seven[id] ?? eight[id];
    const plans = id.startsWith('imperio-') && !revisedPlans[id] ? [plan(chapel)] : Object.values(parts).filter(p => p.rings).map(plan);
    for (const quality of ['low','high']) {
      const ctx = { THREE, settings: { quality } };
      const root = createLandmark(id,ctx);
      try {
        assert.equal(root.levels.length,3);
        let budget = 60000;
        for (const [tier, {object}] of root.levels.entries()) {
          checkFeatures(id,object,tier,quality);
          // Check the original .34 m gate recess below the new rooftop lookouts.
          const result = measure(object,plans,true,Boolean(finalSurveys[id] || churches[id] || quality19.has(id)),
            id==='forte-de-sao-bras' ? 7.85 : Infinity, fortFootings[id] || facadeProfiles[id] ? Infinity : 0);
          assert.ok(Math.abs(result.top-height)<epsilon);
          assert.ok(result.triangles < budget && result.draws <= 4);
          budget = result.triangles;
          if (!tier && quality==='high' && depth!==null) {
            const target = depth+(plinth ? Math.max(.67,plinth*1.55) : 0);
            assert.ok(Math.abs(result.inset-target)<epsilon, String(result.inset));
          }
          const copy = createLandmark(id,ctx,tier);
          try { assert.equal(measure(copy,plans,false).hash,result.hash); }
          finally { disposeLandmark(copy); }
          t.diagnostic([quality,tier,result.triangles,result.draws].join(' / '));
        }
      } finally { disposeLandmark(root); }
    }
  });
}

for (const [id,layout] of Object.entries(w346)) {
  test(id + ' stays on its own OSM ring at all distances', t => {
    const entry = LANDMARKS.find(e => e.id===id);
    const plans = [plan(layout.parts.main)];
    for (const quality of ['low','high']) {
      const ctx = { THREE, settings:{ quality } };
      const root = createLandmark(id,ctx);
      try {
        assert.equal(root.levels.length,3);
        let budget = 6000;
        for (const [tier,{object}] of root.levels.entries()) {
          const markers = {
            'museu-carlos-machado-santo-andre': ['tile',18.79,11.85,23.335],
            'igreja-das-angustias-horta': ['basalt',-8.28,10.9,17.35],
            'palacio-da-fonte-bela': ['tile',26.634,11.85,34.31],
            'igreja-do-porto-da-cruz': ['tile',0,10.9,19.022],
            'capela-de-santa-catarina-funchal': ['tile',4.125,5.59,7.52],
            'termas-do-carapacho': ['tile',14.594,11.29,0],
            'aerogare-civil-das-lajes': ['accent',-5.5,13.16,46],
            'hospicio-da-princesa-dona-maria-amelia': ['basalt',0,18.4,10.8],
            'igreja-de-sao-martinho-funchal': ['basalt',0,10.9,29.119],
            'pacos-do-concelho-de-velas': ['tile',-14.61,11.85,7.025],
            'sociedade-amor-da-patria': ['white',-12,20.1,8],
            'octant-ponta-delgada': ['accent',14.4,16.42,6.6],
            'savoy-palace': ['accent',12.39,55,2.113],
            'pestana-casino-park': ['white',-32,17.9,-73],
            'centro-das-artes-casa-das-mudas': ['basalt',3.439,6.5,-59.555],
            'assembleia-legislativa-dos-acores': ['dark',17.6,12.3,0],
            'terra-nostra-garden-hotel': ['accent',10,9.03,-14],
            'moinho-do-pico-vermelho': ['red',0,5.65,0],
            'torre-solmar': ['basalt',-5.7,137,5.1],
            'torre-do-relogio-da-horta': ['basalt',0,20,0],
            'farol-da-ponta-garca': ['red',0,14,0],
            'igreja-inglesa-do-funchal': ['tile',0,6,0],
            'museu-da-electricidade-casa-da-luz': ['tile',-14.025,9.35,-12.232],
            'teatro-angrense': ['white',-7.3,20.9,-2.1],
            'museu-da-baleia': ['tile',-24.8,12.2,-21],
            'teatro-micaelense': ['tile',-17.45,15,9.78],
            'museu-de-angra-do-heroismo': ['tile',-23.27,9.1,-1.096],
            'torre-da-urzelina': ['basalt',1.1675,7.72,2.828],
            'ermida-da-mae-de-deus': ['basalt',-6.46,15.5,6.34],
            'igreja-do-colegio-dos-jesuitas-ponta-delgada': ['basalt',.573,19,15.984],
          };
          const secondary = {
            'museu-carlos-machado-santo-andre': ['tile',-12.8,10.22,16.658],
            'igreja-das-angustias-horta': ['basalt',9.04,10.9,17.35],
            'palacio-da-fonte-bela': ['basalt',-6,5.46,39.542],
            'igreja-do-porto-da-cruz': ['tile',.52,8.52,-14.48],
            'capela-de-santa-catarina-funchal': ['basalt',-2.27,.54,8.16],
            'termas-do-carapacho': ['basalt',3.3,.74,12.96],
            'aerogare-civil-das-lajes': ['dark',-5.5,8,46],
            'hospicio-da-princesa-dona-maria-amelia': ['tile',-22.95,15.2,6.45],
            'igreja-de-sao-martinho-funchal': ['tile',10.925,8.87,25.671],
            'pacos-do-concelho-de-velas': ['dark',-1.526,5.25,12.36],
            'sociedade-amor-da-patria': ['accent',1.6665,14.69,17.805],
            'octant-ponta-delgada': ['white',-38,17.35,6],
          };
          const probes = secondary[id] ? [markers[id],secondary[id]] : [markers[id]];
          for (const [finish,x,y,z] of probes) {
            assert.ok(object.children.some(mesh => {
              if (!mesh.material.name.endsWith('.'+finish)) return false;
              const p = mesh.geometry.attributes.position.array;
              for (let j=0;j<p.length;j+=3)
                if (Math.hypot(p[j]-x,p[j+1]-y,p[j+2]-z)<.31) return true;
              return false;
            }),id+' missing '+finish+' at '+[x,y,z]);
          }
          const value = measure(object,plans,true,true,Infinity,
            facadeProfiles[id] || profile26[id] || profile27[id] || profile28[id] ? Infinity : 0);
          t.diagnostic([quality,tier,value.triangles,value.draws].join(' / '));
          assert.ok(Math.abs(value.top-entry.heightM)<epsilon);
          assert.ok(value.triangles<budget && value.draws<=4);
          budget = value.triangles;
          const copy = createLandmark(id,ctx,tier);
          try { assert.equal(measure(copy,plans,false).hash,value.hash); }
          finally { disposeLandmark(copy); }
        }
      } finally { disposeLandmark(root); }
    }
  });
}

const rebuilt = {
  'reids-palace':['tile',17.116,25,-28.409],
  'museu-cr7':['red',-13,13.93,56],
  'gruta-do-carvao':['tile',-1.674,5,0],
  'convento-da-esperanca':['basalt',-3.48,18,7.82],
  'capelinha-do-calhau':['white',0,5.7,0],
  'palacio-de-sao-lourenco':['tile',-1.83,10.3,24.62],
  'farol-do-ilheu-de-cima':['tile',0,15,0],
  'igreja-de-sao-pedro-funchal':['basalt',11.7,23,2.82],
};
for (const [id,[finish,x,y,z]] of Object.entries(rebuilt)) {
  test(id+' retains the original survey and height through three repeatable tiers', t=>{
    const entry=LANDMARKS.find(e=>e.id===id);
    const layout=early[id] ?? four[id] ?? seven[id] ?? eight[id];
    const plans=Object.values(layout.parts).filter(p=>p.rings?.[0].length>=3).map(plan);
    for (const quality of ['low','high']) {
      const ctx={THREE,settings:{quality}}, root=createLandmark(id,ctx);
      try {
        assert.equal(root.levels.length,3);
        let budget=6000;
        for (const [tier,{object}] of root.levels.entries()) {
          assert.ok(object.children.some(mesh=>{
            if (!mesh.material.name.endsWith('.'+finish)) return false;
            const p=mesh.geometry.attributes.position.array;
            for (let j=0;j<p.length;j+=3)
              if (Math.hypot(p[j]-x,p[j+1]-y,p[j+2]-z)<.18) return true;
            return false;
          }),id+' missing its roof signature');
          const value=measure(object,plans,true,true,Infinity,id==='palacio-de-sao-lourenco' ? Infinity : 0);
          t.diagnostic([quality,tier,value.triangles,value.draws].join(' / '));
          assert.ok(Math.abs(value.top-entry.heightM)<epsilon);
          assert.ok(value.triangles<budget && value.draws<=4);
          budget=value.triangles;
          const copy=createLandmark(id,ctx,tier);
          try { assert.equal(measure(copy,plans,false).hash,value.hash); }
          finally { disposeLandmark(copy); }
        }
      } finally { disposeLandmark(root); }
    }
  });
}
