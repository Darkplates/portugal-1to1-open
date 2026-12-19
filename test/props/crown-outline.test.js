import assert from 'node:assert/strict';
import test from 'node:test';
import { CROWN_FRINGE } from '../../client/props/crown-material.js';
import { addCrowns } from '../../client/props/crowns.js';
import { Mesh } from '../../client/props/mesh.js';
import { TREES } from '../../client/props/trees.js';

function lobesFor(name) {
  const mesh = new Mesh();
  TREES[name](mesh, false);
  const groups = new Map();
  for (let i = 0; i < mesh.paint.length; i += 3) {
    if (mesh.paint[i] === 0) continue;
    const color = mesh.colors.slice(i * 3, i * 3 + 3).join();
    if (!groups.has(color)) groups.set(color, new Map());
    const group = groups.get(color);
    for (let vertex = i; vertex < i + 3; vertex++) {
      const position = mesh.positions.slice(vertex * 3, vertex * 3 + 3);
      group.set(position.join(), position);
    }
  }
  return [...groups.values()].map(group => [...group.values()]);
}

function hull(points) {
  const ordered = points.toSorted(([x, y], [u, v]) => x - u || y - v);
  function halfHull(points) {
    const result = [];
    for (const point of points) {
      while (result.length >= 2) {
        const [ax, ay] = result.at(-2), [bx, by] = result.at(-1), [cx, cy] = point;
        if ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 1e-8) break;
        result.pop();
      }
      result.push(point);
    }
    return result.slice(0, -1);
  }
  return halfHull(ordered).concat(halfHull(ordered.reverse()));
}

function outlineAngle(points, yaw, elevation) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const ce = Math.cos(elevation), se = Math.sin(elevation);
  const outline = hull(points.map(([x, y, z]) => [x * cy - z * sy, ce * y - se * (x * sy + z * cy)]));
  assert.ok(outline.length >= 6);
  return Math.max(...outline.map(([x, y], i) => {
    const [ax, ay] = outline.at(i - 1), [bx, by] = outline[(i + 1) % outline.length];
    const ux = x - ax, uy = y - ay, vx = bx - x, vy = by - y;
    return Math.atan2(Math.abs(ux * vy - uy * vx), ux * vx + uy * vy) * 180 / Math.PI;
  }));
}

test('street-tree lobe silhouettes have bounded turns across street and aerial views', context => {
  for (const name of ['jacaranda', 'plane']) {
    const lobes = lobesFor(name);
    assert.equal(lobes.length, 4, name);
    const maxima = [0, Math.PI / 8, Math.PI / 4, 3 * Math.PI / 8, Math.PI / 2].map(elevation => {
      let maxAngle = 0;
      for (let i = 0; i < 36; i++) {
        const yaw = i * Math.PI / 18;
        for (const lobe of lobes) maxAngle = Math.max(maxAngle, outlineAngle(lobe, yaw, elevation));
      }
      return maxAngle;
    });
    assert.ok(maxima[0] < 48, `${name} at street level: ${maxima[0].toFixed(2)}°`);
    assert.ok(Math.max(...maxima) < 58, `${name} at any angle: ${maxima.map(angle => angle.toFixed(2))}°`);
    context.diagnostic(`${name} maximum outline turns at 0°, 22.5°, 45°, 67.5°, 90°: ${maxima.map(angle => angle.toFixed(2)).join(', ')}°`);
  }
});

function dot(a, b) {
  return a.reduce((sum, component, axis) => sum + component * b[axis], 0);
}

function polygonArea(points) {
  return Math.abs(points.reduce((sum, [x, y], i) => {
    const [u, v] = points.at(i - 1);
    return sum + u * y - v * x;
  }, 0)) / 2;
}

test('street crown lobes attenuate linear daylight at the underside before the LOD transition', context => {
  for (const name of ['chestnut', 'broadleaf', 'holm-oak', 'plane', 'jacaranda', 'olive', 'stone-pine']) {
    const mesh = new Mesh();
    TREES[name](mesh, false);
    const lobeRanges = new Map();
    for (const [i, light] of mesh.paint.entries()) {
      if (light <= 0) continue;
      const color = mesh.colors.slice(i * 3, i * 3 + 3);
      const key = color.join(',');
      const luma = dot(color, [0.2126, 0.7152, 0.0722]);
      const y = mesh.normals[i * 3 + 1];
      const shade = mesh.treeSurfaces[i] - 1;
      const range = lobeRanges.get(key) ?? { bottom: 0, top: Infinity };
      if (y < -0.75) {
        assert.ok(shade > 0.29, name);
        range.bottom = Math.max(range.bottom, luma * light * (1 - shade));
      }
      if (y > 0.75) {
        assert.equal(shade, 0, name);
        range.top = Math.min(range.top, luma * light);
      }
      lobeRanges.set(key, range);
    }
    const ratios = Array.from(lobeRanges.values(), ({ bottom, top }) => {
      assert.ok(bottom > 0 && Number.isFinite(top), name);
      return bottom / top;
    });
    const max = Math.max(...ratios);
    assert.ok(max < 0.63, name + ' underside/top linear luminance ratio: ' + max.toFixed(3));
    context.diagnostic(name + ' worst underside/top linear luminance ratio: ' + max.toFixed(3));
  }
});

test('the domed underside preserves the crown envelope and the far lobe data', context => {
  let worst = 0;
  for (const width of [1, 2, 4]) for (const rounded of [false, true]) {
    const crowns = [false, true].flatMap(far => [false, true].map(streetTree => {
      const mesh = new Mesh();
      addCrowns(mesh, [[0, 3, 0, width, 3, width * 0.9]], [0x526d3e], far, false, rounded, false, streetTree);
      return mesh;
    }));
    const [head, near, farHead, far] = crowns;
    assert.deepEqual(far, farHead);
    assert.ok(near.paint.length > head.paint.length && near.paint.length <= head.paint.length * 2);
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 18) {
      for (const elevation of [-Math.PI / 2, -Math.PI / 4, 0, Math.PI / 4, Math.PI / 2]) {
        const direction = [Math.cos(angle) * Math.cos(elevation), Math.sin(elevation),
          Math.sin(angle) * Math.cos(elevation)];
        const extent = mesh => Math.max(...mesh.paint.map((_, i) => dot(direction, [
          mesh.positions[i * 3], mesh.positions[i * 3 + 1] - 3, mesh.positions[i * 3 + 2],
        ])));
        // The extra silhouette displacement is small relative to the same far envelope.
        worst = Math.max(worst, Math.abs(extent(near) - extent(head)) / extent(far));
      }
    }
  }
  assert.ok(worst < 0.135, 'maximum directional change: ' + worst.toFixed(3));
  context.diagnostic('Greatest support change relative to far radius: ' + (worst * 100).toFixed(2) + '%');
});

test('one candidate fringe opening projects to less than 0.6% of a close lobe silhouette', context => {
  const { cell, jitter, radius, variation, ripple } = CROWN_FRINGE;
  const maxRadius = radius + variation + ripple;
  assert.ok(radius - ripple > 0);
  assert.ok(maxRadius + jitter / 2 < 0.5, 'cutouts stay inside their individual model-space cells');
  const gap = cell * maxRadius;
  const focal = 360 / Math.tan(67 * Math.PI / 360);
  let maxPixels = 0, maxFraction = 0;
  for (const name of ['jacaranda', 'plane']) {
    for (const points of lobesFor(name)) {
      const centre = [0, 1, 2].map(axis => {
        const values = points.map(point => point[axis]);
        return (Math.min(...values) + Math.max(...values)) / 2;
      });
      const centred = points.map(point => point.map((value, axis) => value - centre[axis]));
      for (const elevation of [0, Math.PI / 8, Math.PI / 4, 3 * Math.PI / 8, Math.PI / 2]) {
        for (let i = 0; i < 36; i++) {
          const yaw = i * Math.PI / 18;
          const cy = Math.cos(yaw), sy = Math.sin(yaw);
          const ce = Math.cos(elevation), se = Math.sin(elevation);
          const right = [cy, 0, -sy], up = [-se * sy, ce, -se * cy], facing = [ce * sy, se, ce * cy];
          const view = centred.map(point => [dot(point, right), dot(point, up), 8 - dot(point, facing)]);
          const pixels = view.map(([x, y, depth]) => [focal * x / depth, focal * y / depth]);
          // Project a bounding sphere for any aperture that can intersect the mesh.
          // The perspective Jacobian's maximum scale bounds its screen-space radius.
          const depth = Math.min(...view.map(point => point[2])) - 2 * gap;
          assert.ok(depth > 0);
          const lateral = Math.max(...view.map(([x, y]) => Math.hypot(x, y))) + 2 * gap;
          const screenRadius = focal * gap / depth * Math.hypot(1, lateral / depth);
          const area = Math.PI * screenRadius ** 2;
          maxPixels = Math.max(maxPixels, area);
          maxFraction = Math.max(maxFraction, area / polygonArea(hull(pixels)));
        }
      }
    }
  }
  assert.ok(maxFraction < 0.006, `max projected aperture share: ${maxFraction}`);
  assert.ok(maxPixels < 300, `max projected aperture area: ${maxPixels} px²`);
  context.diagnostic(`Worst single-cell aperture upper bounds at 8 m, 720p: ${maxPixels.toFixed(2)} px² and ${(maxFraction * 100).toFixed(3)}% of one lobe`);
});
