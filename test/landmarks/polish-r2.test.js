import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ModelBuilder } from '../../client/landmarks/geometry.js';
import { civilDetails } from '../../client/landmarks/civil-details.js';
import { makeMaterials } from '../../client/landmarks/materials.js';
import { distantInfante } from '../../client/landmarks/bridges.js';
import { LANDMARKS } from '../../client/landmarks/registry.js';
import { createLandmark, prepareLandmarkLevels, disposeLandmark } from '../../client/landmarks/models.js';
import { april25, APRIL25_PALETTE, arrabida, vascoBridge, domLuis, aqueduct } from '../../client/landmarks/bridges.js';
import { belem, camoes, santaJusta, cristoRei, jeronimos, descobrimentos, vascoTower } from '../../client/landmarks/lisbon.js';
import { pena, mouros, charola, evoraTemple, coimbraTower, fatima, convent, bomJesus, basilicaBomJesus, batalha, lighthouse } from '../../client/landmarks/country.js';
import { clerigos } from '../../client/landmarks/porto.js';
import { adapter, meshStats, partsFor } from './elevations.mjs';

const structural = new Map([
  ['ponte-vasco-da-gama',['concrete',[409,46,13]]],
  ['ponte-da-arrabida',['concrete',[0,64.36,11.9]]],
  ['ponte-dom-luis-i',['iron',[0,59,4.4]]],
  ['ponte-25-de-abril',['red',[1090,71,0]]],
  ['torre-vasco-da-gama',['white',[13,84.7,3.91]]],
]);
const fifth = [['torre-vasco-da-gama',vascoTower,'white',[22.61,86,4]]];
const fourth = [
  ['templo-romano-de-evora', evoraTemple, 'granite', [0,11.38,-11.67]],
  ['castelo-dos-mouros', mouros, 'mourosGranite', [-47.325,16.05,29.658]],
  ['palacio-da-pena', pena, 'granite', [-27.42,25.55,18.305]],
  ['torre-de-belem', belem, 'marble', [-.38,11.66,-6.83]],
  ['monumento-a-luis-de-camoes', camoes, 'granite', [0,5,1.58]],
  ['convento-de-cristo-charola', charola, 'dark', [8.36,22.11,7.19]],
  ['torre-da-universidade-de-coimbra', coimbraTower, 'bronze', [.65,21.94,1.68]],
];

const third = [
  ['cristo-rei', cristoRei, 'white', [0,79,8.82]],
  ['bom-jesus-do-monte', bomJesus, 'granite', [0,14.1,58.82]],
  ['mosteiro-dos-jeronimos', jeronimos, 'marble', [-50.54,16,14.825]],
  ['basilica-do-bom-jesus', basilicaBomJesus, 'dark', [8.64,24,21.55]],
  ['mosteiro-da-batalha', batalha, 'limestone', [1.17,13.95,36.7]],
  ['farol-do-cabo-de-sao-vicente', lighthouse, 'white', [5.1,8.3,-1.41]],
  ['padrao-dos-descobrimentos', descobrimentos, 'marble', [5.6,35,-8], [-5.6,35,-8], [5.6,45,-8], [-5.6,45,-8]],
  ['torre-dos-clerigos', clerigos, 'dark', [0,5,-5.1]],
];

const controls = [
  ['ponte-25-de-abril', april25, 'red', [0,71.8,0]],
  ['ponte-vasco-da-gama', vascoBridge, 'concrete', [224.75,50.4,15]],
  ['ponte-dom-luis-i', domLuis, 'iron', [30.5,50.7,0]],
  ['ponte-da-arrabida', arrabida, 'iron', [143,25,10.75]],
  ['aqueduto-das-aguas-livres', aqueduct, 'granite', [100.316,77.952,12.85]],
  ['convento-de-cristo', convent, 'weatheredLimestone', [-90.8,4.76,46.38]],
  ['basilica-de-fatima', fatima, 'gold', [-.3,39.6,29.8]],
  ['elevador-de-santa-justa', santaJusta, 'iron', [0,4,2.71]],
];

const eps = .0002;
const sub = (a,b) => a.map((v,k) => v-b[k]);
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const edges = p => [4,2,1].map(i => sub(p[i],p[0]));
const contains = ({lo,hi},p) => p.every((v,k) => v>=lo[k]-eps && v<=hi[k]+eps);
function bounds(points) {
  const lo = [Infinity,Infinity,Infinity], hi = lo.map(v => -v);
  for (const p of points) for (let k=0;k<3;k++) {
    lo[k] = Math.min(lo[k],p[k]);
    hi[k] = Math.max(hi[k],p[k]);
  }
  return {lo,hi};
}

// Separating axes for an oriented box against a triangle, including
// edge/edge contacts. A world-space AABB alone admits suspended trim.
function intersects(box, triangle) {
  const axes = box.axes;
  const sides = triangle.map((p,i) => sub(p,triangle[(i+1)%3]));
  for (const a of [...axes,cross(sides[0],sides[1]),...axes.flatMap(u => sides.map(v => cross(u,v)))]) {
    const radius = axes.reduce((r,u) => r+Math.abs(dot(a,u))*.5,eps*Math.hypot(...a));
    const dist = triangle.map(p => dot(sub(p,box.centre),a));
    if (Math.min(...dist)>radius || Math.max(...dist)<-radius) return false;
  }
  return true;
}

function projected([x,,z], [[a,,b],[c,,d],[e,,f]]) {
  const det = (c-a)*(f-b)-(d-b)*(e-a);
  if (Math.abs(det)<1e-8) return false;
  const u = ((x-a)*(f-b)-(z-b)*(e-a))/det;
  const v = ((c-a)*(z-b)-(d-b)*(x-a))/det;
  return u>=-1e-6 && v>=-1e-6 && u+v<=1.000001;
}

// Subtract each original projected triangle from the convex pieces still
// uncovered. Checking vertices alone would miss a narrow courtyard notch.
const side = (a,b,p) => (b[0]-a[0])*(p[2]-a[2])-(b[2]-a[2])*(p[0]-a[0]);
function area(poly) {
  let twice = 0;
  for (let i=2; i<poly.length; i++) twice += side(poly[0],poly[i-1],poly[i]);
  return Math.abs(twice)*.5;
}

function subtract(poly, [a,b,c]) {
  const outside = [];
  let inside = poly;
  for (const [u,v] of [[a,b],[b,c],[c,a]]) {
    const rest = [], keep = [];
    for (let i=0; i<inside.length; i++) {
      const p = inside[i], q = inside[(i+1)%inside.length];
      const d = side(u,v,p), e = side(u,v,q);
      (d>=0 ? keep : rest).push(p);
      if ((d<0)!==(e<0)) {
        const cut = p.map((x,k) => x+(q[k]-x)*d/(d-e));
        keep.push(cut);
        rest.push(cut);
      }
    }
    if (area(rest)>1e-10) outside.push(rest);
    if (area(keep)<1e-10) return [poly];
    inside = keep;
  }
  return outside;
}

function uncovered(part, plan) {
  let pieces = part.triangles.filter(([a,b,c]) => side(a,b,c)>1e-10);
  for (const {t:[a,b,c]} of plan) {
    const winding = side(a,b,c);
    if (Math.abs(winding)<1e-10) continue;
    const triangle = winding>0 ? [a,b,c] : [b,a,c];
    pieces = pieces.flatMap(poly => subtract(poly,triangle));
    if (!pieces.length) return 0;
  }
  return pieces.reduce((sum,p) => sum+area(p),0);
}

function validateAdditions(base, additions) {
  const triangles = base.flatMap(p => p.triangles).map(t => ({t,...bounds(t)}));
  const vertical = bounds(base.flatMap(p => p.points));
  const pending = new Set(additions);
  for (const part of additions) {
    const p = part.points;
    assert.equal(p.length,8);
    Object.assign(part,bounds(p),{axes:edges(p),centre:p[0].map((v,k) => (v+p[7][k])/2)});
    const {lo,hi} = part;
    const plan = triangles.filter(t => t.lo[0]<=hi[0]+eps && t.hi[0]>=lo[0]-eps &&
      t.lo[2]<=hi[2]+eps && t.hi[2]>=lo[2]-eps);
    for (const v of [...p,part.centre]) {
      assert.ok(contains(vertical,v),'outside envelope '+v);
      assert.ok(plan.some(t => projected(v,t.t)),'outside original footprint '+v);
    }
    const spill = uncovered(part,plan);
    assert.ok(spill<1e-7,'projected spill '+spill+' m2 at '+part.centre);
    if (plan.some(t => t.lo[1]<=hi[1]+eps && t.hi[1]>=lo[1]-eps && intersects(part,t.t))) pending.delete(part);
  }
  // An arch segment can be carried through the next segment into a post.
  let size;
  do {
    size = pending.size;
    for (const a of pending) for (const b of additions) {
      if (pending.has(b) || a.lo.some((v,i) => v>b.hi[i]+eps || a.hi[i]<b.lo[i]-eps)) continue;
      if (b.triangles.some(t => intersects(a,t))) {
        pending.delete(a);
        break;
      }
    }
  } while (pending.size<size);
  assert.equal(pending.size,0,'unseated: '+[...pending].slice(0,4).map(p=>p.centre.join('/')).join(', '));
}

const fingerprint = p => createHash('sha256').update(p.material).update(JSON.stringify(p.points)).digest('hex');
test('Águas Livres keeps the two faces of every pointed ring seated at every distance', () => {
  const root = prepareLandmarkLevels(createLandmark('aqueduto-das-aguas-livres',{THREE:adapter}));
  try {
    for (const [level,{object}] of root.levels.entries()) {
      const parts = partsFor(object,false);
      const ring = parts.find(p=>p.name==='Stone arch rings');
      const masonry = parts.find(p=>p.name==='35 arches and spandrels');
      const vertices = new Set(masonry.points.map(p=>p.join(',')));
      const segments = [35*20,14*12,14*6][level];
      assert.equal(ring.material,'landmark.lioz');
      assert.equal(ring.points.length,segments*8);
      for (const p of ring.points) assert.ok(vertices.has(p.join(',')),'detached ring vertex '+p);
    }
  } finally { disposeLandmark(root); }
});

for (const [id,build,keys] of [
  ['ponte-25-de-abril',april25,APRIL25_PALETTE],
  ['ponte-vasco-da-gama',vascoBridge,['concrete','cable']],
  ['ponte-da-arrabida',arrabida,['concrete']],
  ['ponte-dom-luis-i',domLuis,['granite','iron']],
  ['ponte-do-infante',distantInfante,['concrete']],
]) test(id+' round 5 distant structure stays seated and opaque', () => {
  const materials = makeMaterials(adapter,keys,{value:0});
  const g = new ModelBuilder(adapter,{...materials,web:materials.red,hanger:materials.cable},id);
  build(g,2,{THREE:adapter},true);
  const base = partsFor(g.finish(),false);
  const make = () => {
    const extra = new ModelBuilder(adapter,materials,id);
    civilDetails.get(id)(extra,2);
    const detail = extra.finish();
    detail.traverse(m => {
      if (m.isMesh) assert.ok(!m.material.transparent && m.material!==materials.cable);
    });
    return partsFor(detail,false);
  };
  const parts = make();
  assert.ok(parts.length>0);
  assert.deepEqual(parts.map(fingerprint),make().map(fingerprint));
  validateAdditions(base,parts);
});

for (const [round,rows] of [[2,controls],[3,third],[4,fourth],[5,fifth]]) for (const [id,build,finish,...probes] of rows)
test(id+' round '+round+' stays supported on its own footprint', t => {
  const make = () => prepareLandmarkLevels(createLandmark(id,{THREE:adapter}));
  const root = make(), repeat = make();
  try {
    let previous = Infinity;
    const record = LANDMARKS.find(l => l.id===id);
    assert.equal(root.levels.length,3);
    for (const [i,{object}] of root.levels.entries()) {
      const {triangles,draws} = meshStats(object);
      const materials = {};
      object.traverse(m => { if (m.isMesh) materials[m.material.name.slice(9)] = m.material; });
      const g = new ModelBuilder(adapter,materials,record.name,record.radius);
      build(g,i,{THREE:adapter});
      const base = partsFor(g.finish(),false), parts = partsFor(object,false);
      const hashes = parts.map(fingerprint);
      assert.deepEqual(hashes,partsFor(repeat.levels[i].object,false).map(fingerprint));
      const remaining = new Map();
      for (const p of base) {
        const key = fingerprint(p);
        remaining.set(key,(remaining.get(key)??0)+1);
      }
      const extra = parts.filter((p,j) => {
        const key = hashes[j], n = remaining.get(key);
        if (!n) return true;
        if (n===1) remaining.delete(key);
        else remaining.set(key,n-1);
        return false;
      });
      t.diagnostic(i+' '+triangles+' triangles, '+draws+' draws, '+extra.length+' additions');
      assert.equal(remaining.size,0,'original part removed or moved');
      assert.ok(triangles<previous && triangles<=60000 && Object.keys(materials).length<=4);
      previous = triangles;
      if (i===2 && !structural.has(id)) assert.equal(extra.length,0);
      else {
        validateAdditions(base,extra);
        if (structural.has(id)) {
          const [name,point] = structural.get(id);
          assert.ok(extra.some(p => p.material==='landmark.'+name && contains(p,point)), 'missing structural detail');
        }
        if (i===2) continue;
        for (const probe of probes) {
          assert.ok(extra.some(p => p.material==='landmark.'+finish && contains(p,probe)), 'missing detail at '+probe);
        }
      }
    }
  } finally {
    disposeLandmark(root);
    disposeLandmark(repeat);
  }
});
