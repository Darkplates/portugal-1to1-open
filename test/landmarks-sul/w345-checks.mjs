import { layouts as beja } from '../../client/landmarks/sul/wave7-survey.js';
import { layouts as evora } from '../../client/landmarks/sul/wave8-survey.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { adapter, bounds3, partsFor } from '../landmarks/elevations.mjs';
import { LANDMARKS, countTriangles, createLandmark, disposeLandmark } from '../../client/landmarks/sul/index.js';
import { SURVEY } from '../../client/landmarks/sul/survey-data.js';
import { WAVE4_SURVEY } from '../../client/landmarks/sul/wave4-survey.js';
import { project } from '../../shared/geo.js';
import baseline from './w345-baseline.json' with { type: 'json' };
import round26Baseline from './w345-r26-before.json' with { type: 'json' };
const round26Far = new Map(round26Baseline.map(row=>[row.id,row.budget.at(-1).triangles]));

const tolerance = .00003;
export function inside([x, , z], ring, boundary) {
  let hit = false;
  for (let i=0; i<ring.length; i++) {
    const [a, b] = ring[i], [c, d] = ring[(i+1)%ring.length];
    const t = Math.max(0, Math.min(1, ((x-a)*(c-a)+(z-b)*(d-b))/((c-a)**2+(d-b)**2)));
    if (Math.hypot(x-a-t*(c-a), z-b-t*(d-b)) < tolerance) return boundary;
    if ((b>z)!==(d>z) && x<a+(c-a)*(z-b)/(d-b)) hit = !hit;
  }
  return hit;
}

// Use the removed solid as the support, never the site radius or an
// enclosing hull of the entire complex. Resolve the tapered tower at y.
function support(part, id) {
  const {bottom, top} = bounds3([part]), p = part.points;
  if (id==='muralhas-e-aqueduto-de-serpa') {
    // Each replaced triangle has two distinct XZ endpoints. Match its
    // own sloping panel and exclude every inner ring of the enclosure.
    const rings = WAVE4_SURVEY[id].parts.perimeter.rings;
    const ring = rings[0];
    const hit = ([x,z]) => p.some(([u,,v])=>Math.hypot(u-x,v-z)<tolerance);
    const i = ring.findIndex((a,k)=>hit(a) && hit(ring[(k+1)%ring.length]));
    assert.ok(i>=0);
    const [x,z,y]=ring[i], [u,v,h]=ring[(i+1)%ring.length];
    const length = Math.hypot(u-x,v-z);
    return point => {
      const [a,b,c]=point;
      const along=((a-x)*(u-x)+(c-z)*(v-z))/length;
      const depth=((a-x)*(v-z)-(c-z)*(u-x))/length;
      const height=b-y-(h-y)*along/length;
      return along>=-tolerance && along<=length+tolerance && depth>=-tolerance &&
        depth<=.32+tolerance && height>=-.45-tolerance && height<=6.7+tolerance &&
        inside(point,ring,true) && !rings.slice(1).some(hole=>inside(point,hole,false));
    };
  }
  if (id==='mae-soberana-loule') {
    // Interpolate the original polygon at this height. A circle would
    // incorrectly admit points between the polygon and its circumcircle.
    const stride = part.material.endsWith('.glass') ? 2 : 5;
    return point => {
      const y = point[1];
      if (y<bottom-tolerance || y>top+tolerance) return false;
      let j = stride===2 ? 0 : 1;
      while (j<stride-2 && y>p[j+1][1]) j++;
      const t = (y-p[j][1])/(p[j+1][1]-p[j][1]);
      const ring = [];
      for (let k=j; k<p.length; k+=stride) {
        ring.push([0,2].map(a => p[k][a]+t*(p[k+1][a]-p[k][a])));
      }
      return inside(point,ring,true);
    };
  }
  if (id==='porta-nova-faro' || id==='igreja-da-misericordia-de-tavira' && p.length>8 || id==='fortaleza-de-sagres' && part.instance!==undefined) {
    // Project into the actual extruded XY profile to test the arch void
    // as well as plan depth. The original extrusion alternates faces.
    const [a,b] = p;
    const d = Math.hypot(b[0]-a[0],b[2]-a[2]), dx = (b[0]-a[0])/d, dz = (b[2]-a[2])/d;
    const local = ([x,y,z]) => [(x-a[0])*dz-(z-a[2])*dx,(x-a[0])*dx+(z-a[2])*dz,y];
    const section = p.filter((_,i) => !(i%2)).map(local).map(([u,,y]) => [u,y]);
    return point => {
      const q = local(point);
      return q[1]>=-tolerance && q[1]<=d+tolerance && inside(q,section,true);
    };
  }
  const cylinder = id==='castelo-de-castro-marim' || (id==='forte-da-ponta-da-bandeira' && p.length===24) ||
    (id === 'castelo-de-aljezur' && p.length>8) || (id==='forte-da-graca' && p.length===16) ||
    (id==='castelo-de-vide' && p.length===20) || (id==='farol-do-cabo-de-santa-maria' && p.length===48);
  const base = cylinder ? p.filter((_, i) => !(i%2)) : part.instance !== undefined ?
    [p[0], p[1], p[5], p[4]] : p.filter((_, i) => !(i%2));
  const ring = base.map(([x, , z]) => [x, z]);
  const college = id==='colegio-do-espirito-santo' && SURVEY[id].parts;
  const collegeChurch = college && college.church.rings[0].every(([x,z]) =>
    p.some(([u,,v])=>Math.hypot(u-x,v-z)<tolerance));
  const saoFrancisco = id==='sao-francisco-evora' && SURVEY[id].parts.main.rings;
  const galilee = saoFrancisco && part.material.endsWith('.white') &&
    saoFrancisco[0].every(([x,z])=>p.some(([u,,v])=>Math.hypot(u-x,v-z)<tolerance));
  const court = galilee ? saoFrancisco : id==='se-de-portalegre' ? WAVE4_SURVEY[id].parts.main.rings :
    id==='convento-da-conceicao-beja' ? beja[id].parts.main.rings :
    id==='convento-da-graca-evora' && part.instance===undefined ? evora[id].parts.main.rings :
    college ? (collegeChurch ? college.church.rings : college.main.rings) :
    id === 'castelo-de-alcacer-do-sal' ? WAVE4_SURVEY[id].parts.convent.rings :
    id==='forte-de-sao-clemente' ? WAVE4_SURVEY[id].parts.main.rings :
    id==='forte-da-ponta-da-bandeira' && !cylinder ? SURVEY[id].parts.main.rings : null;
  return point => {
    const y = point[1];
    if (y<bottom-tolerance || y>top+tolerance) return false;
    if (court) return inside(point, court[0], true) && !court.slice(1).some(hole => inside(point,hole,false));
    if (!cylinder) return inside(point, ring, true);
    const t = (y-bottom)/(top-bottom);
    return inside(point, ring.map(([x, z], i) => [x+t*(p[i*2+1][0]-x), z+t*(p[i*2+1][2]-z)]), true);
  };
}

function signature(part) {
  return createHash('sha256').update(new Float64Array(part.points.flat())).digest('hex');
}

export function digest(level) {
  const hash = createHash('sha256');
  level.traverse(m => {
    if (!m.isMesh) return;
    hash.update(m.material.name);
    for (const attr of Object.values(m.geometry.attributes)) hash.update(attr.array);
    if (m.instanceMatrix) hash.update(m.instanceMatrix.array);
    if (m.geometry.index?.array) hash.update(m.geometry.index.array);
  });
  return hash.digest('hex');
}

// Roof and trim share one material batch here. Splitting that batch
// before comparison keeps the old roof in the visibility and bounds
// tests while checking every added triangle against the wall below.
function separateRoof(id, list) {
  const roof = {'muralhas-e-aqueduto-de-serpa':'.sandstone','forte-da-graca':'.tile','castelo-de-sines':'.granite',
    'mina-de-sao-domingos':'.brick','monsaraz':'.sandstone','fortaleza-de-sagres':'.granite',
    'praca-marques-de-pombal-vrsa':['.dark','.lioz'],'forte-da-ponta-da-bandeira':'.granite'}[id];
  if (!roof) return list;
  return list.flatMap(p => p.instance===undefined && [roof].flat().some(m => p.material.endsWith(m)) ?
    p.triangles.map(tri => ({points:tri, triangles:[tri], material:p.material})) : p);
}

function compare(id, parts, old) {
  const original = new Set(old.map(signature)), current = new Set(parts.map(signature));
  const sources = old.filter(p => !current.has(signature(p)) &&
    (id !== 'castelo-de-alcacer-do-sal' || p.instance === undefined)).map(p => support(p, id));
  const additions = parts.filter(p => !original.has(signature(p)));
  for (const p of additions) for (const triangle of p.triangles) {
    const centre = triangle[0].map((v, i) => (v+triangle[1][i]+triangle[2][i])/3);
    if (!sources.some(contains => contains(centre) && triangle.every(contains))) {
      assert.fail(id+' outside original host at '+centre);
    }
  }
  if ((id==='porta-nova-faro' || id==='fortaleza-de-sagres' || id==='igreja-da-misericordia-de-tavira') && additions.length) {
    // Preserve the jambs and all original arch chords on both faces.
    const arch = old.find(p => p.instance!==undefined && p.points.length>24 &&
      (id!=='igreja-da-misericordia-de-tavira' || p.material.endsWith('.lioz')));
    const points = additions.flatMap(p => p.points);
    for (const [x,y,z] of arch.points) {
      assert.ok(points.some(([a,b,c]) => Math.hypot(a-x,b-y,c-z)<tolerance));
    }
  }
  const b = bounds3(parts), reference = bounds3(old);
  for (const key of ['minX', 'minY', 'maxX', 'maxY', 'top', 'bottom']) {
    assert.ok(Math.abs(b[key]-reference[key])<tolerance, id+' '+key);
  }
  return new Set(additions);
}

// Small z-buffer checks that new surfaces, rather than a nearer wall,
// are visible in each proposed view. Test front-facing triangles only.
export function visibility(id, parts, added, viewIndex, views, cameras, shadow, distance) {
  const camera = cameras[viewIndex], site = LANDMARKS.find(l => l.id===id);
  assert.equal(camera.name, id+(views[viewIndex][7]??''));
  const [e, n] = project(0, site.lon, site.lat);
  const [ce, cn] = project(0, camera.lon, camera.lat);
  const ground = camera.target.h-views[viewIndex][3];
  const a = -site.rotationDeg*Math.PI/180;
  const {sin, cos} = Math;
  const scale = distance ? 4 : 1, width = 160*scale, height = 90*scale;
  // Continue the saved sightline to the requested horizontal range.
  // This is a self-occlusion check, independent of other city geometry.
  const [te,tn] = project(0,camera.target.lon,camera.target.lat);
  const factor = distance ? distance/Math.hypot(te-ce,tn-cn)-1 : 0;
  const screen = ([x, y, z]) => {
    const east = e-ce+(te-ce)*factor+x*cos(a)+z*sin(a), north = n-cn+(tn-cn)*factor+x*sin(a)-z*cos(a);
    const up = ground+y-camera.h+(camera.target.h-camera.h)*factor, forward = north*cos(camera.yaw)-east*sin(camera.yaw);
    const depth = forward*cos(camera.pitch)+up*sin(camera.pitch);
    return [width/2+68*scale*(east*cos(camera.yaw)+north*sin(camera.yaw))/depth,
      height/2-68*scale*(up*cos(camera.pitch)-forward*sin(camera.pitch))/depth, 1/depth];
  };
  const z = new Float32Array(width*height), mask = new Uint8Array(z.length);
  for (const p of parts) for (const triangle of p.triangles) {
    const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = triangle.map(screen);
    if (Math.min(az, bz, cz)<=0) continue;
    const det = (bx-ax)*(cy-ay)-(cx-ax)*(by-ay);
    if (det>=-1e-8) continue;
    for (let j=Math.max(0, Math.ceil(Math.min(ay, by, cy))); j<=Math.min(height-1, Math.max(ay, by, cy)); j++) {
      for (let i=Math.max(0, Math.ceil(Math.min(ax, bx, cx))); i<=Math.min(width-1, Math.max(ax, bx, cx)); i++) {
        const u = ((i-ax)*(cy-ay)-(j-ay)*(cx-ax))/det, v = ((bx-ax)*(j-ay)-(by-ay)*(i-ax))/det;
        if (u<0 || v<0 || u+v>1) continue;
        const k = j*width+i, depth = az+u*(bz-az)+v*(cz-az);
        if (depth>z[k]) {
          z[k]=depth;
          mask[k]=added.has(p) ? (p.material.endsWith(shadow) ? 2 : 1) : 0;
        }
      }
    }
  }
  return [mask.filter(Boolean).length, mask.filter(v => v===2).length];
}


export function checkModels(round, views, cameras, before, shadowFor, checkDetails) {
  for (const id of new Set(views.map(v => v[0]))) test(id+' round '+round+' fits its original solids at every tier', t => {
    for (const quality of ['low', 'medium', 'high', 'ultra']) {
      // These historical comparisons use the existing solid before the
      // ground-facing extension checked against v10 in the R24 audit.
      const ctx = {THREE: adapter, settings:{quality}, rawFoundations:true};
      const model = createLandmark(id, ctx), copy = createLandmark(id, ctx), prior = before(id, quality);
      try {
        const old = partsFor(prior);
        const hosts = separateRoof(id, round>=3 ? partsFor(model.levels[2].object,false) : old);
        assert.deepEqual(bounds3(hosts), bounds3(old));
        const [a, b, c] = model.levels.map(l => countTriangles(l.object));
        if (quality==='high') {
          // The historical comparison rebuilds its host from the live far tier.
          const laterFarChange = c - (round26Far.get(id) ?? c);
          assert.equal(countTriangles(prior)-laterFarChange, baseline.find(r=>r.id===id).triangles);
        }
        assert.ok(a>b && b>c && a+b+c<=60000 && c<=countTriangles(prior));
        for (const [i, {object}] of model.levels.entries()) {
          assert.equal(digest(object), digest(copy.levels[i].object));
          const parts = separateRoof(id, partsFor(object, false));
          const added = compare(id, parts, hosts);
          if (i<2 && quality==='high') checkDetails?.(id, added, shadowFor(id), i);
          if (round===11 && i===1 && quality==='high') views.forEach(([name],index) => {
            if (name!==id) return;
            const [pixels,dark] = visibility(id,parts,added,index,views,cameras,shadowFor(id),200);
            t.diagnostic(cameras[index].name+' at 200 m: '+pixels+' new, '+dark+' dark');
            assert.ok(pixels>60 && dark>0,'middle distance facade contrast');
          });
          if (i===0 && quality==='high') views.forEach(([name], index) => {
            if (id!==name) return;
            const [pixels, dark] = visibility(id, parts, added, index, views, cameras, shadowFor(id));
            t.diagnostic([id, a, b, c, pixels, dark].join(' '));
            assert.ok(pixels>100);
            if (shadowFor(id)) assert.ok(dark>5, 'recesses must face the camera');
          });
        }
      } finally { disposeLandmark(model); disposeLandmark(copy); disposeLandmark(prior); }
    }
  });
}

export function checkReveals(id, added, shade, tier, openings) {
  const edge = new Set(), backs = new Map();
  for (const p of added) {
    if (!p.material.endsWith(shade)) {
      for (const v of p.points) edge.add(v.join());
      continue;
    }
    for (const tri of p.triangles) {
      const keys = tri.map(v => v.join());
      for (const key of keys) {
        if (!backs.has(key)) backs.set(key, new Set());
        for (const k of keys) backs.get(key).add(k);
      }
    }
  }
  let count = 0;
  for (const key of backs.keys()) {
    const group = new Set([key]);
    for (const v of group) {
      for (const k of backs.get(v)) group.add(k);
      backs.delete(v);
    }
    // The two courses of lettering per plaque are raised bars.
    if (group.size===8 && !tier && id==='forte-de-sao-sebastiao') continue;
    for (const v of group) assert.ok(edge.has(v), id+' detached reveal at '+v);
    count++;
  }
  assert.equal(count, openings[id], id+' openings '+count);
}
