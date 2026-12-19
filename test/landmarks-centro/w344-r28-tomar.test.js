import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { project } from '../../shared/geo.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { auditCentro } from './w344-r26-audit.mjs';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';

const id = 'praca-da-republica-tomar';
const tiles = 'data/tiles-v10';
const skip = !existsSync(tiles);
const sub = (a,b) => a.map((v,i)=>v-b[i]);
const dot = (a,b) => a.reduce((s,v,i)=>s+v*b[i],0);
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];

function ray(origin, direction, triangles) {
  let distance = Infinity;
  for (const [a,b,c] of triangles) {
    const ab = sub(b,a), ac = sub(c,a), normal = cross(direction,ac), scale = dot(ab,normal);
    if (Math.abs(scale) < 1e-8) continue;
    const local = sub(origin,a), u = dot(local,normal)/scale;
    const q = cross(local,ab), v = dot(direction,q)/scale, t = dot(ac,q)/scale;
    if (u >= -1e-8 && v >= -1e-8 && u+v <= 1+1e-8 && t > 1e-8) distance = Math.min(t,distance);
  }
  return distance;
}

test('Tomar gallery arch spans are intentional and each arcade pier reaches grade', { skip }, () => {
  const site = LANDMARKS.find(row => row.id === id);
  const [e,n] = project(site.zone,site.lon,site.lat);
  const world = createWorld(tileReader(tiles));
  const groundZ = world.ground(site.zone,e,n).h;
  const hull = getLandmarkParts(id).find(part => part.id === 130669186);
  const ring = hull.rings[0], a = ring[2], b = ring[5];
  const dx = b[0]-a[0], dz = b[1]-a[1], width = Math.hypot(dx,dz);
  const [u,v] = [dx/width,dz/width];
  const centre = [(a[0]+b[0])/2,(a[1]+b[1])/2];
  const fromFront = (x,y) => [centre[0]+x*u-.24*v,y,centre[1]+x*v+.24*u];
  const inward = [v,0,-u];
  const angle = site.rotationDeg * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const grade = ([x,,z]) => world.ground(site.zone,e+x*cos-z*sin,n-x*sin-z*cos).h-groundZ;
  for (const tier of [0,1,2]) {
    const model = createLandmark(id,{ THREE,zone:site.zone,e,n,groundZ,settings:{quality:'high'} },tier);
    try {
      const tris = partsFor(model).flatMap(part => part.triangles ?? []);
      for (const x of [-4.6,0,4.6]) {
        const opening = ray(fromFront(x,hull.y+1.88),inward,tris);
        assert.ok(opening >= 1.64 && opening <= 1.68, `LOD ${tier} has the full 1.42 m gallery recess`);
        const above = ray(fromFront(x,hull.y+4.91),inward,tris);
        assert.ok(above < .27, `LOD ${tier} retains the spandrel above the crown`);
      }
      for (const x of [-7,-2.3,2.3,7]) {
        const foot = fromFront(x,0);
        foot[1] = grade(foot)+.13;
        assert.ok(ray(foot,inward,tris) < .31, `LOD ${tier} pier at ${x} meets the paved square`);
        assert.ok(ray(fromFront(x,hull.y+2.4),inward,tris) < .31, `LOD ${tier} pier at ${x} meets its arch`);
      }
    } finally { disposeLandmark(model); }
  }
  const [snapshot] = auditCentro({ ids:[id], tiers:[0] }).results;
  const openings = snapshot.tiers[0].findings.filter(row => row.kind === 'unsupported-span');
  assert.equal(openings.length,6,'Three identical arch soffits are also seen along the adjoining square survey');
  for (const f of openings) {
    assert.ok(f.ref === 130669186 && f.segment === 3 || f.ref === 1353712023 && f.segment === 2);
    assert.ok(Math.abs(f.at.local[1] - (hull.y+2.91+3.63/2)) < .012,'The cut hits the soffit, not a footing');
  }
});
