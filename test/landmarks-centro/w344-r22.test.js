import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { adapter as THREE, bounds3, partsFor } from '../landmarks/elevations.mjs';
import { LANDMARKS, createLandmark, disposeLandmark, getLandmarkParts } from '../../client/landmarks/centro/index.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';

const sites = {
  'igreja-de-marvila-santarem': {
    anchor: [39.2352483, -8.68131167, 62.56, 20], osmIds: [140597669], extent: [-.64, 20],
    plan: '54f672fa475bd3dc7982fb69e8d24f2ab73e92b1f7cc24fe5617fe8b39abf629',
    eaves: [[-11.29, 14.7, -17.94], [8.4, 14.7, 23.51], [8.4, 10.77, -19.89]],
  },
  'arco-de-almedina': {
    anchor: [40.20885016, -8.42873956, 157.43, 17], osmIds: [246397825, 1351037116, 1351037119, 779645889, 1165517467],
    extent: [-3.35, 14.02], plan: 'ccfbe84b8b40227128913769b882ffa096d78cc5d50076f5a7a089265514de7b',
    eaves: [[-6.4, 12.14, -6.43], [6.4, 12.14, 6.43], [-10.21, 7.85, 9.86]],
  },
  'se-de-santarem': {
    anchor: [39.237021831, -8.685710624, 0, 23.5], osmIds: [166962184], extent: [-3.95, 23.5],
    plan: '59d945c7205a23a470ed8b5989289cc503ff7b9d1622bf14db24e2a6637f8ca9',
    eaves: [[21.817, 16.42, -8.588], [21.177, 16.42, 10.522]],
  },
  'mosteiro-santa-clara-a-velha': {
    anchor: [40.20275784, -8.43343509, 60.6, 18], osmIds: [122699908], extent: [-.13, 17.87],
    plan: '7e7a03f8979f79d67712b54f606d7b04ad86b0925ef98c37561cb3417ff48a5c',
    eaves: [[-10.04, 13.55, -11.17], [10.19, 13.55, 4.93]],
  },
  'igreja-de-sao-joao-de-alporao': {
    anchor: [39.23551965, -8.67989178, 73.46, 14], osmIds: [140590900], extent: [-.78, 14],
    plan: '22dc26f86bc79f828a7489b650795ea7a70e3b0344ad1acc450a443de5f726bd',
    eaves: [[-6.42, 10.8, 13.75], [5.01, 10.8, 13.72], [3.26, 9.49, -8.98]],
  },
  'castelo-de-montemor-o-velho': {
    anchor: [40.17544511, -8.68286961, 35.96, 50], osmIds: [-10652328, 761039914, 1431389236], extent: [-34.17, 15.47],
    plan: '270951a0721648e62bffc98c0f7baac22f80c0b09c37c33e553ae98041cd34b4',
    eaves: [[-58.63, 12.82, 56.82], [-69.49, 12.82, 36.82]],
    budget: [15298, 14710, 13592], maxDraws: 14,
  },
};

const qualities = ['low', 'medium', 'high', 'ultra'];
const distances = [50, 200, 500];
const surveyDigest = parts => createHash('sha256').update(JSON.stringify(parts)).digest('hex');

function geometryDigest(model) {
  const hash = createHash('sha256');
  model.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    hash.update(mesh.material.name);
    for (const attr of Object.values(mesh.geometry.attributes)) hash.update(attr.array);
    if (mesh.geometry.index?.array) hash.update(mesh.geometry.index.array);
    if (mesh.isInstancedMesh) hash.update(mesh.instanceMatrix.array);
  });
  return hash.digest('hex');
}

function checkIsolated(model, label) {
  const owners = new Map();
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    const owner = owners.get(mesh.geometry);
    assert.ok(!owner || mesh.material === owner, `${label} shares geometry between materials`);
    owners.set(mesh.geometry, mesh.material);
  });
  assert.ok(owners.size > 0);
}

function segment(a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const length = dx * dx + dz * dz;
  return (x, z) => {
    const t = Math.max(0, Math.min(1, ((x-a[0])*dx + (z-a[1])*dz) / length));
    return (x-a[0]-t*dx)**2 + (z-a[1]-t*dz)**2;
  };
}

function envelope(part) {
  const rings = part.rings ?? part.points;
  if (rings) {
    const edges = rings.flatMap(ring => ring.map((point, i) => segment(ring.at(i-1), point)));
    return ([x, , z]) => pointInPolygon(rings, x, z) || edges.some(distance => distance(x, z) < 1e-8);
  }
  if (part.path) {
    const line = part.path.map(([x, , z]) => [x, z]);
    const edges = line.slice(1).map((point, i) => segment(line[i], point));
    // The survey stores the centreline of the 2.2 m wide curtain.
    return ([x, , z]) => edges.some(distance => distance(x, z) < 1.1001 ** 2);
  }
  assert.equal(part.role, 'point-keep');
  const angle = part.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  return ([x, , z]) => {
    const dx = x - part.x, dz = z - part.z;
    return Math.max(Math.abs(dx*c + dz*s), Math.abs(dz*c - dx*s)) < 3.7501;
  };
}

function checkSurvey(model, footprints, { extent, eaves }, label) {
  const meshes = partsFor(model);
  const { bottom, top } = bounds3(meshes);
  assert.ok(Math.abs(bottom - extent[0]) < .002, `${label} foundation ${bottom}`);
  assert.ok(Math.abs(top - extent[1]) < .002, `${label} summit ${top}`);
  const tile = meshes.filter(mesh => mesh.material === 'landmark.tile');
  const walls = meshes.filter(mesh => mesh.material !== 'landmark.tile');
  for (const [x, y, z] of eaves) {
    const meets = mesh => mesh.points.some(([u, v, w]) => Math.hypot(u-x, v-y, w-z) < .002);
    assert.ok(tile.some(meets) && walls.some(meets), `${label} roof and wall miss eave ${x}, ${y}, ${z}`);
  }
  const inside = point => footprints.some(contains => contains(point));
  let triangles = 0;
  for (const mesh of meshes) {
    assert.ok(mesh.triangles.length > 0, `${label} empty primitive`);
    for (const point of mesh.points) assert.ok(inside(point), `${label} outside survey at ${point}`);
    for (const [a, b, c] of mesh.triangles) {
      const centre = a.map((v, i) => (v+b[i]+c[i])/3);
      assert.ok(inside(centre), `${label} crosses the survey at ${centre}`);
      for (const [p, q] of [[a,b], [b,c], [c,a]]) {
        const mid = p.map((v, i) => (v+q[i])/2);
        assert.ok(inside(mid), `${label} cuts across the survey at ${mid}`);
      }
    }
    triangles += mesh.triangles.length;
  }
  return triangles;
}

for (const [id, control] of Object.entries(sites)) {
  test(`${id} retains its survey, has isolated materials and resolves three deterministic distance tiers`, t => {
    const record = LANDMARKS.find(row => row.id === id);
    assert.deepEqual([record.lat, record.lon, record.rotationDeg, record.heightM], control.anchor);
    assert.deepEqual(record.osmIds, control.osmIds);
    const survey = getLandmarkParts(id);
    assert.equal(surveyDigest(survey), control.plan);
    const footprints = survey.filter(part => part.role !== 'reference').map(envelope);
    for (const quality of qualities) {
      const ctx = { THREE, groundZ: record.groundM ?? 0, settings: { quality } };
      const dynamic = createLandmark(id, ctx);
      const camera = new THREE.Group();
      camera.zoom = 1;
      const counts = [];
      const draws = [];
      try {
        checkIsolated(dynamic, `${id} ${quality} automatic`);
        for (const [tier, distance] of distances.entries()) {
          const fixed = createLandmark(id, ctx, tier);
          try {
            checkIsolated(fixed, `${id} ${quality} tier ${tier}`);
            camera.position.z = distance;
            camera.updateMatrixWorld(true);
            dynamic.updateMatrixWorld(true);
            dynamic.traverse(object => { if (object.isLOD) object.update(camera); });
            // Low and Medium use scaled distance thresholds. High is the
            // approach, close and far distance contract checked here.
            if (quality !== 'high') continue;
            assert.equal(geometryDigest(dynamic), geometryDigest(fixed));
            counts.push(checkSurvey(fixed, footprints, control, `${id} tier ${tier}`));
            if (control.budget) {
              let visible = 0;
              fixed.traverseVisible(mesh => { if (mesh.isMesh) visible++; });
              draws.push(visible);
              assert.ok(counts[tier] <= control.budget[tier], `${id} tier ${tier} has ${counts[tier]} triangles`);
              assert.ok(visible <= control.maxDraws, `${id} tier ${tier} has ${visible} draws`);
            }
          } finally { disposeLandmark(fixed); }
        }
        if (counts.length) {
          assert.ok(counts[0] > counts[1] && counts[1] > counts[2]);
          t.diagnostic(`50 m / 200 m / 500 m triangles ${counts.join(' / ')}`);
          if (draws.length) t.diagnostic(`50 m / 200 m / 500 m draws ${draws.join(' / ')}`);
        }
      } finally { disposeLandmark(dynamic); }
    }
    assert.equal(surveyDigest(getLandmarkParts(id)), control.plan);
  });
}

function summitAt(parts, x, z) {
  let top = -Infinity;
  for (const { triangles } of parts) for (const [a,b,c] of triangles) {
    const ux=b[0]-a[0], uz=b[2]-a[2], vx=c[0]-a[0], vz=c[2]-a[2];
    const dx=x-a[0], dz=z-a[2], area=ux*vz-uz*vx;
    if (Math.abs(area) < 1e-8) continue;
    const u=(dx*vz-dz*vx)/area, v=(ux*dz-uz*dx)/area;
    if (u >= 0 && v >= 0 && u+v <= 1) top = Math.max(top, a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]));
  }
  return top;
}

test('castelo-de-montemor-o-velho has horizontal masonry courses and a crenellated wall-walk on the approach', () => {
  const id = 'castelo-de-montemor-o-velho';
  const TexturedThree = { ...THREE, DataTexture: class {
    constructor(data,width,height) { this.image = { data,width,height }; }
    dispose() {}
  } };
  const model = createLandmark(id, { THREE: TexturedThree, settings: { quality: 'high' } }, 2);
  try {
    let wall;
    model.traverseVisible(mesh => {
      if (mesh.material?.map?.name === 'landmarks-centro.montemor-limestone') wall = mesh;
    });
    assert.ok(wall?.material.map.mipmaps.length > 1, 'wall uses the filtered limestone texture');
    const { data, width } = wall.material.map.image;
    const meanRow = y => Array.from({ length: width }, (_, x) => data[(y*width+x)*4])
      .reduce((a,b) => a+b,0)/width;
    assert.ok(meanRow(0)+15 < meanRow(16), 'mortar bed separates the courses');
    const { position, uv } = wall.geometry.attributes;
    let tallFaces = 0;
    for (let i=0; i<position.count; i+=3) {
      const ys = [position.getY(i),position.getY(i+1),position.getY(i+2)];
      const upright = [[0,1],[1,2],[2,0]].some(([j,k]) => Math.abs(ys[j]-ys[k]) > 5 &&
        Math.hypot(position.getX(i+j)-position.getX(i+k),position.getZ(i+j)-position.getZ(i+k)) < .15);
      if (!upright) continue;
      for (let j=0; j<3; j++) assert.ok(Math.abs(uv.getY(i+j)*1.9-ys[j]) < .00002);
      tallFaces++;
    }
    assert.ok(tallFaces > 100, 'the wall height drives the texture V coordinate');

    const curtain = getLandmarkParts(id).find(part => part.id === 115109056);
    const [a,b] = curtain.path.slice(5,7);
    const dx=b[0]-a[0], dz=b[2]-a[2], length=Math.hypot(dx,dz);
    const geometry = partsFor(model);
    for (const [t, depth, relative] of [[5/12, 0, -.22], [5/12, -.8, .75], [.5, -.8, 0]]) {
      const x=a[0]+t*dx+depth*dz/length, z=a[2]+t*dz-depth*dx/length;
      const expected = a[1]+t*(b[1]-a[1])+curtain.h+relative;
      assert.ok(Math.abs(summitAt(geometry,x,z)-expected) < .11, `crest probe ${t} ${depth}`);
    }
  } finally { disposeLandmark(model); }
});

test('mosteiro-santa-clara-a-velha has a plain rising gable coping above the rose window', () => {
  const id = 'mosteiro-santa-clara-a-velha';
  const [part] = getLandmarkParts(id);
  const [a, , b] = part.rings[0];
  const dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz);
  const local = ([x,y,z]) => {
    const u=x-(a[0]+b[0])/2, v=z-(a[1]+b[1])/2;
    return [(u*dx+v*dz)/length, y-part.y, (u*dz-v*dx)/length];
  };
  const model = createLandmark(id, { THREE, settings: { quality: 'high' } }, 0);
  try {
    const stone = partsFor(model).filter(mesh => mesh.material === 'landmark.lioz');
    const mouldings = stone.filter(mesh => mesh.instance !== undefined).map(mesh => mesh.points.map(local));
    assert.ok(!mouldings.some(points => {
      const xs = points.map(([x]) => x);
      return Math.max(...xs)-Math.min(...xs) > 18 &&
        points.every(([,y,d]) => y > 12.5 && y < 13.35 && d > 0 && d < .4);
    }), 'the front has no horizontal projecting cornice above the rose');

    const gable = stone.flatMap(mesh => mesh.points.map(local))
      .filter(([,y,d]) => y > 13.4 && Math.abs(d-.082) < .002);
    assert.ok(gable.some(([x,y]) => Math.abs(x) < .01 && y > 17.7), 'coping reaches the ridge');
    for (const sign of [-1, 1]) {
      assert.ok(gable.some(([x,y]) => Math.abs(x-sign*9.17) < .01 && y > 13.78 && y < 14.5),
        'coping follows the roof down to both feet of the gable');
    }
  } finally { disposeLandmark(model); }
});
