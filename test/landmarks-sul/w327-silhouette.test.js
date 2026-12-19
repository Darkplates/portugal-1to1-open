import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HEADLESS_THREE as THREE } from '../landmarks/headless-three.js';
import { createLandmark, countTriangles, disposeLandmark } from '../../client/landmarks/sul/index.js';
import { layouts } from '../../client/landmarks/sul/wave8-survey.js';
import { axes } from '../../client/landmarks/sul/wave4-geometry.js';

// Intersect triangle edges rather than relying on ring order or vertex samples.
function section(points, cut, axis = 1) {
  const values = [];
  for (let i = 0; i < points.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = points[i+j], b = points[i+(j+1)%3];
      if ((a[axis] < cut) === (b[axis] < cut)) continue;
      const t = (cut-a[axis]) / (b[axis]-a[axis]);
      values.push(a[1-axis] + t * (b[1-axis]-a[1-axis]));
    }
  }
  assert.ok(values.length, 'empty section at ' + cut);
  return values;
}

function project(mesh, {x = 0, z = 0, yaw}) {
  const p = mesh.geometry.attributes.position.array;
  const points = [];
  for (let i = 0; i < p.length; i += 3) {
    points.push([(p[i]-x)*Math.cos(yaw) - (p[i+2]-z)*Math.sin(yaw), p[i+1]]);
  }
  return points;
}

const span = xs => Math.max(...xs) - Math.min(...xs);
const { main, west } = layouts['ponta-da-piedade'].parts;
const stacks = [['Piedade tidal pinnacle', 15.6], ['OSM stack 157865085', 22], ['OSM stack 1253692181', 11.4]];
const arches = [['Piedade outer spur', {x:-156, z:107, yaw:0.49}, 5.2],
  ['OSM arch 157865071', axes(main), 5.4], ['OSM arch 157865086', axes(west), 4.2]];

for (const quality of ['low','medium','high','ultra']) {
  test('Piedade jointed pillars and undercut piers at ' + quality, t => {
    const model = createLandmark('ponta-da-piedade', {THREE, settings:{quality}});
    try {
      assert.ok(countTriangles(model) <= 5392);
      const find = name => model.children.find(m => m.name === name);
      for (const [name, height] of stacks) {
        for (const yaw of [0, Math.PI/6, Math.PI/2]) {
          const points = project(find(name), {yaw});
          const width = y => span(section(points, y));
          const peak = Math.max(...points.map(p => p[1]));
          assert.ok(Math.abs(peak-height) < 1e-5);
          const lip = width(1.75) / width(0.86);
          const middle = width(0.49*height) / width(0.42*height);
          const upper = width(0.79*height) / width(0.73*height);
          const shoulder = section(points, 0.88*height);
          const centre = (Math.max(...shoulder)+Math.min(...shoulder))/2;
          const roof = offset => Math.max(...section(points, centre + offset*span(shoulder), 0));
          // Central second difference over 60% of the shoulder span.
          const curvature = Math.abs(roof(-0.3) + roof(0.3) - 2*roof(0)) / height;
          if (yaw === Math.PI/6) t.diagnostic([name,lip,middle,upper,curvature].join(' '));
          assert.ok(lip > 1.14 && middle > 1.04 && upper > 1.02, name + ' ledges');
          assert.ok(width(0.67*height) < width(0.49*height), name + ' waist');
          assert.ok(span(shoulder) > 0.66*width(0.49*height), name + ' shoulder');
          assert.ok(curvature < 0.085, name + ' crown curvature ' + curvature);
        }
      }
      for (const [name, frame, spring] of arches) {
        const points = project(find(name), frame);
        for (const side of [-1,1]) {
          const width = y => span(section(points, y).filter(x => x*side > 0));
          assert.ok(width(1.75) > width(0.86)*1.2, name + ' tidal notch');
          assert.ok(width(spring*0.84) > width(spring*0.75)*1.08, name + ' upper bed');
        }
      }
    } finally {
      disposeLandmark(model);
    }
  });
}
