import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { LANDMARKS } from '../../client/landmarks/registry.js';
import { createLandmark, disposeLandmark } from '../../client/landmarks/models.js';
import { planVolume } from '../../client/landmarks/icon-geometry.js';
import { ModelBuilder } from '../../client/landmarks/geometry.js';
import { makeMaterials } from '../../client/landmarks/materials.js';
import { batalha, WEST_FRONT } from '../../client/landmarks/batalha.js';
import { convent } from '../../client/landmarks/convent.js';
import { basilicaBomJesus } from '../../client/landmarks/basilica-bom-jesus.js';
import { BASILICA_FRONT_Z, BASILICA_THRESHOLD, BASILICA_STAIR_CONNECTOR,
  FOUR_COURT } from '../../client/landmarks/national-layout.js';
import { multiplyMatrices } from '../../client/landmarks/audit/geometry.mjs';
import { readLandmarkSurvey } from '../../client/landmarks/audit/w211-data.mjs';
import { w215Sites, bakedGround, collectW215Data, readW215Survey, subdivideTrace } from '../../client/landmarks/audit/w215-data.mjs';
import { jeronimos } from '../../client/landmarks/jeronimos.js';
import { cristoRei } from '../../client/landmarks/cristo-rei.js';
import { mouros } from '../../client/landmarks/mouros.js';
import { buildTerrain } from '../../client/ground/terrain.js';
import { buildRoads } from '../../client/ground/roads.js';
import { buildAreas } from '../../client/ground/areas.js';
import { triangulatePolygon } from '../../client/buildings/polygon.js';
import { pointInPolygon, bounds, polygonMetrics } from '../../pipeline/bake/geometry.js';
import { openTerrainStore } from '../../pipeline/dem/terrain-store.js';
import { sampleTerrain } from '../../client/engine/collision.js';
import { tileOf, project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { encodePng } from '../../tools/qa/png.mjs';
import { measurePairedRound, percentile } from '../shared/paired-timing.mjs';
import { HEADLESS_THREE } from './headless-three.js';
import { createLandmark as createNorte, LANDMARKS as NORTE } from '../../client/landmarks/norte/index.js';
import { readNearby } from '../../client/landmarks/norte/inspect-osm.mjs';
import { planStrip } from '../../client/landmarks/norte/geometry.js';
import { ownerOfBuilding } from '../../pipeline/bake/features.js';

function extrudedTriangles(shape, depth) {
  const xy = path => path.points.map(({ x, y }) => [x, y]);
  const outer = xy(shape), holes = shape.holes.map(xy);
  const cap = triangulatePolygon(outer, holes);
  if (!cap) throw new Error('Invalid elevation extrusion profile');
  const faces = [];
  for (let i = 0; i < cap.indices.length; i += 3) {
    const points = cap.indices.slice(i, i + 3).map(index => cap.points[index]);
    for (const z of [0, depth]) faces.push(points.map(([x, y]) => [x, y, z]));
  }
  for (const ring of [outer, ...holes]) for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length];
    faces.push([[...a, 0], [...b, 0], [...b, depth]], [[...a, 0], [...b, depth], [...a, depth]]);
  }
  return faces;
}

export const adapter = {
  ...HEADLESS_THREE,
  InstancedBufferAttribute: HEADLESS_THREE.Float32BufferAttribute,
  BoxGeometry: class extends HEADLESS_THREE.BoxGeometry {
    constructor(...args) {
      super(...args);
      const points = this.attributes.position;
      this.elevationTriangles = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1],
        [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]].flatMap(([a, b, c, d]) =>
        [[a, b, c], [a, c, d]].map(face => face.map(i => [points.getX(i), points.getY(i), points.getZ(i)])));
    }
  },
  CylinderGeometry: class extends HEADLESS_THREE.CylinderGeometry {
    constructor(top, bottom, height, segments) {
      super(top, bottom, height, segments);
      const points = this.attributes.position;
      const at = i => [points.getX(i), points.getY(i), points.getZ(i)];
      this.elevationTriangles = [];
      for (let i = 0; i < segments; i++) {
        const j = (i + 1) % segments;
        const a = at(i * 2), b = at(j * 2), c = at(j * 2 + 1), d = at(i * 2 + 1);
        this.elevationTriangles.push([a, b, c], [a, c, d], [[0, -height / 2, 0], b, a],
          [[0, height / 2, 0], d, c]);
      }
    }
  },
  SphereGeometry: class extends HEADLESS_THREE.SphereGeometry {
    constructor(radius, width, height) {
      super(radius, width, height);
      const points = this.attributes.position;
      const at = (x, y) => {
        const i = y * (width + 1) + x;
        return [points.getX(i), points.getY(i), points.getZ(i)];
      };
      this.elevationTriangles = [];
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const a = at(x, y), b = at(x + 1, y), c = at(x + 1, y + 1), d = at(x, y + 1);
        this.elevationTriangles.push([a, b, c], [a, c, d]);
      }
    }
  },
  ExtrudeGeometry: class extends HEADLESS_THREE.ExtrudeGeometry {
    constructor(shape, options) {
      super(shape, options);
      this.elevationTriangles = extrudedTriangles(shape, options.depth);
    }
  },
  LatheGeometry: class extends HEADLESS_THREE.LatheGeometry {
    constructor(profile, segments) {
      super(profile, segments);
      const points = this.attributes.position;
      const at = (i, j) => {
        const index = (i % segments) * profile.length + j;
        return [points.getX(index), points.getY(index), points.getZ(index)];
      };
      this.elevationTriangles = [];
      for (let i = 0; i < segments; i++) for (let j = 1; j < profile.length; j++) {
        const a = at(i, j - 1), b = at(i + 1, j - 1), c = at(i + 1, j), d = at(i, j);
        this.elevationTriangles.push([a, b, c], [a, c, d]);
      }
    }
  },
};

const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function hull(points) {
  const sorted = [...points].sort(([x, y], [u, v]) => x - u || y - v);
  function half(list) {
    const result = [];
    for (const point of list) {
      while (result.length > 1 && cross(result.at(-2), result.at(-1), point) <= 0) result.pop();
      result.push(point);
    }
    return result.slice(0, -1);
  }
  return [...half(sorted), ...half(sorted.reverse())];
}

export function partsFor(root, visible = true) {
  root.updateMatrixWorld(true);
  const parts = [];
  const visit = visible ? 'traverseVisible' : 'traverse';
  root[visit](mesh => {
    if (!mesh.isMesh) return;
    const { geometry, material } = mesh;
    const attr = geometry.attributes.position;
    const vertices = Array.from({ length: attr.count }, (_, i) => [attr.getX(i), attr.getY(i), attr.getZ(i)]);
    const index = geometry.index?.array;
    const realTriangles = geometry.elevationTriangles ?? ((!geometry.index || index) ?
      Array.from({ length: (index?.length ?? attr.count) / 3 },
        (_, i) => [0, 1, 2].map(j => vertices[index ? index[i * 3 + j] : i * 3 + j])) : null);
    for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i++) {
      const m = mesh.isInstancedMesh
        ? multiplyMatrices(mesh.matrixWorld.elements, mesh.instanceMatrix.array.subarray(i * 16, (i + 1) * 16))
        : mesh.matrixWorld.elements;
      const transform = ([x, y, z]) => [
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
      ];
      const hex = material.color.getHex?.() ?? material.color.value;
      const color = [hex >> 16 & 255, hex >> 8 & 255, hex & 255];
      const part = {
        name: mesh.name ?? '', primitive: geometry.name, material: material.name, color,
        instance: mesh.isInstancedMesh ? i : undefined, points: vertices.map(transform),
        triangles: realTriangles?.map(triangle => triangle.map(transform)),
      };
      if (mesh.userData.geometryParts) {
        for (const { name, start, count } of mesh.userData.geometryParts) {
          parts.push({ ...part, name,
            points: part.points.slice(start, start + count),
            triangles: part.triangles?.slice(start / 3, (start + count) / 3),
          });
        }
      } else parts.push(part);
    }
  });
  return parts;
}

const views = {
  plan: ([x, y, z]) => [x, -z, y],
  south: ([x, y, z]) => [x, y, z],
  north: ([x, y, z]) => [-x, y, -z],
  west: ([x, y, z]) => [-z, y, -x],
  east: ([x, y, z]) => [z, y, x],
};
const RESOLUTION = 4;

function canvasFor(box) {
  const { minX, minY, maxX, maxY } = box;
  const width = Math.ceil((maxX - minX) * RESOLUTION) + 1;
  const height = Math.ceil((maxY - minY) * RESOLUTION) + 1;
  const rgba = new Uint8Array(width * height * 4).fill(255);
  const toPixel = ([x, y]) => [(x - minX) * RESOLUTION, (maxY - y) * RESOLUTION];
  const pixel = (x, y, color) => {
    if (x >= 0 && x < width && y >= 0 && y < height) rgba.set(color, (x + y * width) * 4);
  };
  function line(a, b, color) {
    const count = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
    for (let i = 0; i <= count; i++) pixel(Math.round(a[0] + (b[0] - a[0]) * i / count),
      Math.round(a[1] + (b[1] - a[1]) * i / count), color);
  }
  function fill(polygon, color) {
    if (polygon.length < 3) return;
    const ys = polygon.map(p => p[1]);
    const start = Math.max(0, Math.ceil(Math.min(...ys) - .5));
    const end = Math.min(height - 1, Math.floor(Math.max(...ys) - .5));
    for (let j = start; j <= end; j++) {
      const y = j + .5, xs = [];
      for (const [i, a] of polygon.entries()) {
        const b = polygon[(i + 1) % polygon.length];
        if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        for (let x = Math.max(0, Math.ceil(xs[i] - .5)); x <= Math.min(width - 1, Math.floor(xs[i + 1] - .5)); x++) {
          pixel(x, j, color);
        }
      }
    }
  }
  return { width, height, rgba, toPixel, line, fill };
}

export function draw(parts, surveyRings, view, box, { lines = [], shaded = false } = {}) {
  const canvas = canvasFor(box);
  const { minX, minY, maxX, maxY } = box;
  const { line, toPixel, fill, width, height } = canvas;
  const grid = [227, 231, 234], outline = [64, 54, 46], red = [204, 43, 43];
  for (let x = Math.ceil(minX / 10) * 10; x < maxX; x += 10) {
    line(toPixel([x, minY]), toPixel([x, maxY]), grid);
  }
  for (let y = Math.ceil(minY / 10) * 10; y < maxY; y += 10) {
    line(toPixel([minX, y]), toPixel([maxX, y]), grid);
  }
  const faces = parts.flatMap(part => {
    const { points, triangles, color } = part;
    if (triangles) return triangles.map(face => {
      const projected = face.map(view);
      return { polygon: projected, depth: projected.reduce((sum, p) => sum + p[2], 0) / 3, color, solid: false };
    });
    const projected = points.map(view);
    return [{ polygon: hull(projected), depth: Math.max(...projected.map(p => p[2])), color, solid: true }];
  });
  if (!shaded) faces.sort((a, b) => a.depth - b.depth);
  const depthBuffer = shaded ? new Float32Array(width * height).fill(-Infinity) : null;
  for (const { polygon, color, solid } of faces) {
    if (polygon.length < 3 || Math.abs(cross(...polygon.slice(0, 3))) < 1e-9) continue;
    const image = polygon.map(toPixel);
    if (depthBuffer && polygon.length === 3) {
      lightTriangle(canvas, depthBuffer, image, polygon.map(point => point[2]), color);
    } else fill(image, color);
    // On triangulated surfaces skip coplanar diagonals in the evidence image.
    if (solid) image.forEach((point, i) => line(point, image[(i + 1) % image.length], outline));
  }
  for (const ring of surveyRings) ring.forEach((p, i) =>
    line(toPixel(p), toPixel(ring[(i + 1) % ring.length]), red));
  for (const path of lines) for (let i = 1; i < path.length; i++) {
    line(toPixel(path[i - 1]), toPixel(path[i]), red);
  }
  // Alternating five-metre halves and endpoint ticks form a 10 m scale.
  for (let y = height - 12; y <= height - 9; y++) {
    line([8, y], [28, y], outline);
    line([28, y], [48, y], y === height - 12 || y === height - 9 ? outline : [255, 255, 255]);
  }
  for (const x of [8, 28, 48]) line([x, height - 15], [x, height - 7], outline);
  return encodePng(canvas);
}

function lightTriangle(canvas, depthBuffer, vertices, depth, color) {
  const [a, b, c] = vertices;
  const area = cross(a, b, c);
  if (Math.abs(area) < 1e-8) return;
  const { minX, minY, maxX, maxY } = bounds(vertices);
  const x0 = Math.max(0, Math.ceil(minX - .5)), x1 = Math.min(canvas.width - 1, Math.floor(maxX - .5));
  const y0 = Math.max(0, Math.ceil(minY - .5)), y1 = Math.min(canvas.height - 1, Math.floor(maxY - .5));
  const d1 = (depth[1] - depth[0]) * RESOLUTION, d2 = (depth[2] - depth[0]) * RESOLUTION;
  const nx = (c[1] - a[1]) * d1 - (b[1] - a[1]) * d2;
  const ny = (b[0] - a[0]) * d2 - (c[0] - a[0]) * d1;
  const lighting = (.45 * nx - .53 * ny + .70 * area) * Math.sign(area) / Math.hypot(nx, ny, area);
  const brightness = .70 + .29 * Math.max(0, lighting);
  const shaded = color.map(channel => Math.round(channel * brightness));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const p = [x + .5, y + .5];
    const u = cross(a, p, c) / area, v = cross(a, b, p) / area;
    if (u < -1e-7 || v < -1e-7 || u + v > 1 + 1e-7) continue;
    const at = y * canvas.width + x, z = depth[0] + (u * d1 + v * d2) / RESOLUTION;
    if (z <= depthBuffer[at]) continue;
    depthBuffer[at] = z;
    canvas.rgba.set(shaded, at * 4);
  }
}

const siteIds = {
  batalha: 'mosteiro-da-batalha', convent: 'convento-de-cristo', basilica: 'basilica-do-bom-jesus',
};
const frameHeights = {
  batalha: [-5, 40], convent: [-13, 30], basilica: [-7, 40],
};

const modelControls = {
  batalha: [batalha, ['limestone', 'weatheredLimestone', 'tile', 'dark']],
  convent: [convent, ['limestone', 'weatheredLimestone', 'tile', 'dark']],
  basilica: [basilicaBomJesus, ['granite', 'white', 'tile', 'dark']],
};
const w215Builders = {
  'mosteiro-dos-jeronimos': [jeronimos, ['lioz', 'marble', 'tile', 'dark'], 'lisbon'],
  'cristo-rei': [cristoRei, ['white', 'concrete', 'dark'], 'lisbon'],
  'castelo-dos-mouros': [mouros, ['granite', 'mourosGranite', 'sandstone', 'dark'], 'country'],
};

async function baselineW215(id, THREE) {
  const [builder, palette, file] = w215Builders[id];
  const source = execFileSync('git', ['show', `ffcd59d:client/landmarks/${file}.js`], { encoding: 'utf8' });
  const code = source.replace(/from '(\.\/.+?)'/g,
    (_, path) => `from '${new URL(path, new URL('../../client/landmarks/', import.meta.url)).href}'`);
  const original = (await import('data:text/javascript,' + encodeURIComponent(code)))[builder.name];
  const beforePalette = id === 'castelo-dos-mouros' ? ['granite', 'sandstone']
    : id === 'cristo-rei' ? ['white', 'concrete'] : palette;
  return () => {
    const g = new ModelBuilder(THREE, makeMaterials(THREE, beforePalette), id);
    original(g);
    return g.finish();
  };
}

function timeBuild(make, dispose = disposeLandmark) {
  const samples = [];
  for (let i = 0; i < 13; i++) {
    const start = performance.now(), model = make();
    if (i > 2) samples.push(performance.now() - start);
    dispose(model);
  }
  return percentile(samples, .50);
}

function timeLevel(THREE, id, tier) {
  const [build, palette] = w215Builders[id];
  const materials = makeMaterials(THREE, palette);
  try {
    return timeBuild(() => {
      const builder = new ModelBuilder(THREE, materials, id);
      build(builder, tier);
      return builder.finish();
    }, object => {
      const geometries = new Set();
      object.traverse(mesh => {
        if (mesh.isMesh) geometries.add(mesh.geometry);
        if (mesh.isInstancedMesh) mesh.dispose();
      });
      for (const geometry of geometries) geometry.dispose();
    });
  } finally {
    for (const material of Object.values(materials)) {
      material.map?.dispose();
      material.dispose();
    }
  }
}

async function baselineBatalha(THREE) {
  const source = execFileSync('git', ['show', 'ab7ef71:client/landmarks/country.js'], { encoding: 'utf8' });
  const code = source.replace(/from '(\.\/.+?)'/g,
    (_, path) => `from '${new URL(path, new URL('../../client/landmarks/', import.meta.url)).href}'`);
  const { batalha: oldBatalha } = await import('data:text/javascript,' + encodeURIComponent(code));
  return () => {
    const g = new ModelBuilder(THREE, makeMaterials(THREE, ['sandstone', 'marble', 'tile', 'dark']), 'Batalha');
    oldBatalha(g);
    return g.finish();
  };
}

async function beforeFallback(site, survey, THREE) {
  const models = new ModelBuilder(THREE, {
    wall: new THREE.MeshStandardMaterial({ color: 0xc3b39a }),
    roof: new THREE.MeshStandardMaterial({ color: 0xa26247 }),
  }, 'Baked massing');
  const tileCache = new Map(), tiles = 'data/tiles-v10';
  for (const [name, feature] of Object.entries(survey.features)) {
    if (name === 'charola' || !feature.cell) continue;
    const box = bounds(feature.rings[0]);
    const [x, y] = tileOf(0, (box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2);
    const path = `${tiles}/0/0/${x}/${y}.bin.gz`;
    if (!tileCache.has(path)) tileCache.set(path, decodeTile(gunzipSync(await readFile(path))));
    const baked = tileCache.get(path).buildings.find(b => b.id === feature.id);
    if (!baked) throw new Error(`Missing baked control ${feature.id}`);
    const convert = ring => {
      const result = [];
      for (let i = 0; i < ring.length; i += 2) {
        result.push([x * 512 + ring[i] - survey.origin[0], survey.origin[1] - y * 512 - ring[i + 1]]);
      }
      return result;
    };
    const datum = site === 'basilica' ? 411.242 : 117.69;
    const base = baked.groundZ - datum;
    planVolume(models, 'wall', convert(baked.ring), baked.baseZ - datum - .5, base + baked.height - baked.roofHeight,
      baked.holes.map(convert));
    models.group.children.at(-1).name = name;
    if (baked.roofHeight > 0) planVolume(models, 'roof', convert(baked.ring),
      base + baked.height - baked.roofHeight, base + baked.height, baked.holes.map(convert));
  }
  return models.finish();
}

export function meshStats(level) {
  let triangles = 0, draws = 0;
  level.traverse(mesh => {
    if (!mesh.isMesh) return;
    draws++;
    triangles += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3 *
      (mesh.isInstancedMesh ? mesh.count : 1);
  });
  return { triangles, draws };
}

export function measurePlan(parts, rings, { open = false } = {}) {
  const points = parts.flatMap(part => part.points.map(views.plan)).concat(rings.flat());
  const box = bounds(open ? rings[0] : points);
  if (open) {
    box.minX -= 1.5;
    box.minY -= 1.5;
    box.maxX += 1.5;
    box.maxY += 1.5;
  }
  const canvas = canvasFor(box);
  for (const part of parts) {
    const polygons = part.triangles ? part.triangles.map(triangle => triangle.map(views.plan)) :
      [hull(part.points.map(views.plan))];
    for (const polygon of polygons) canvas.fill(polygon.map(canvas.toPixel), [0, 0, 0]);
  }
  let hits = 0, reference = 0, matched = 0, east = 0, north = 0, osmEast = 0, osmNorth = 0;
  for (let j = 0; j < canvas.height; j++) for (let i = 0; i < canvas.width; i++) {
    const x = box.minX + (i + .5) / RESOLUTION, y = box.maxY - (j + .5) / RESOLUTION;
    const sample = canvas.rgba[(j * canvas.width + i) * 4] === 0;
    const actual = open ? !sample : sample;
    const expected = pointInPolygon(rings, x, y);
    if (actual) { hits++; east += x; north += y; }
    if (expected) { reference++; osmEast += x; osmNorth += y; }
    if (actual && expected) matched++;
  }
  const modelCentroid = [east / hits, north / hits], osmCentroid = [osmEast / reference, osmNorth / reference];
  return {
    iou: matched / (hits + reference - matched),
    ...(open ? { openFraction: matched / reference } : {}),
    centroidErrorM: Math.hypot(modelCentroid[0] - osmCentroid[0], modelCentroid[1] - osmCentroid[1]),
    modelCentroid, osmCentroid,
  };
}

function projectLocal(origin, rotation, x, z) {
  const c = Math.cos(rotation), s = Math.sin(rotation);
  return [origin[0] + c * x - s * z, origin[1] - s * x - c * z];
}

function coordinatesInMesh(part) {
  return bounds(part.points.map(([x, y]) => [x, y]));
}

function countFacadePeaks(parts) {
  const envelopes = parts.map(part => ({
    ...bounds(part.points), front: Math.max(...part.points.map(point => point[2])),
    tip: part.primitive === 'gothic-pinnacle-tip',
  }));
  const columns = new Set(), unobscured = new Set();
  for (const tip of envelopes.filter(part => part.tip)) {
    const x = (tip.minX + tip.maxX) / 2, y = tip.maxY - .20;
    const column = Math.round(x * RESOLUTION);
    columns.add(column);
    // At 20 cm below the tip, conservatively treat every nearer projected
    // envelope as opaque, including empty corners in its bounding box.
    if (!envelopes.some(part => part.front > tip.front + .06 &&
      x > part.minX && x < part.maxX && y > part.minY && y < part.maxY)) unobscured.add(column);
  }
  return { projected: columns.size, unobscured: unobscured.size };
}

function measureFlights(root) {
  const yaw = root.rotation.y;
  root.rotation.y = 0;
  const flights = partsFor(root).filter(p => p.primitive === 'batalha-flying-buttress');
  root.rotation.y = yaw;
  const gaps = [];
  for (let i = 0; i < flights.length; i += 2) {
    const lower = coordinatesInMesh(flights[i]);
    const at = lower.minX + (lower.maxX - lower.minX) * .55;
    const edgesAt = part => {
      const points = part.points.filter(point => Math.abs(point[2] - part.points[0][2]) < .02);
      return points.flatMap((p, index) => {
        const q = points[(index + 1) % points.length];
        if ((q[0] < at) === (p[0] < at)) return [];
        return [p[1] + (q[1] - p[1]) * (at - p[0]) / (q[0] - p[0])];
      });
    };
    gaps.push(Math.min(...edgesAt(flights[i + 1])) - Math.max(...edgesAt(flights[i])));
  }
  return { bays: gaps.length, openGaps: gaps.filter(gap => gap >= .3).length, minGapM: Math.min(...gaps) };
}

export async function measureDetails(site, survey, root, parts, THREE = adapter) {
  const source = name => survey.features[name].rings.map(ring =>
    ring.map(([x, y]) => [x - survey.origin[0], y - survey.origin[1]]));
  const named = (...names) => parts.filter(part => names.includes(part.name));
  if (site === 'batalha') {
    const scores = Object.fromEntries(['church', 'founder', 'chapter', 'unfinished'].map(name =>
      [name, measurePlan(named(name, name + ' coping', name + ' court pavement'), source(name))]));
    scores.royal = measurePlan(named('royal roof'), source('royal'), { open: true });
    return { scores, flights: measureFlights(root), southPinnaclePeaks: countFacadePeaks(parts),
      westWindowAspect: (WEST_FRONT.spring + WEST_FRONT.rise) / WEST_FRONT.width };
  }
  if (site === 'convent') {
    const scores = measurePlan(parts, source('outline'));
    const courtyardSamples = survey.features.outline.rings.slice(1).map(ring => {
      const { centroid: [e, n] } = polygonMetrics([ring]);
      return [e - survey.origin[0], n - survey.origin[1]];
    });
    const visibleRoofs = named('convent ranges', 'convent eaves', 'great cloister roof', 'convent hipped roof');
    function roofed([x, y]) {
      return visibleRoofs.some(part => part.triangles.some(face => {
        const [[ax, ay], [bx, by], [cx, cy]] = face.map(views.plan);
        const c = [[ax, ay], [bx, by], [cx, cy]].map((a, i, ring) => cross(a, ring[(i + 1) % 3], [x, y]));
        return Math.abs(cross([ax, ay], [bx, by], [cx, cy])) > 1e-8 &&
          (c.every(value => value >= 0) || c.every(value => value <= 0));
      }));
    }
    const great = FOUR_COURT.reduce(([x, y], p) => [x + p[0] / 4, y - p[1] / 4], [0, 0]);
    const nave = named('manueline nave')[0];
    const junctionX = Math.max(...nave.points.filter(p => Math.abs(p[2]) < 2.32).map(p => p[0]));
    const charola = createLandmark('convento-de-cristo-charola', { THREE });
    const rotunda = partsFor(charola).find(part => part.name === 'charola wall');
    const rotundaX = Math.min(...rotunda.points.map(p => p[0]));
    disposeLandmark(charola);
    return { scores, mappedCourtsOpen: courtyardSamples.filter(sample => !roofed(sample)).length,
      mappedCourts: courtyardSamples.length, greatCloisterOpen: !roofed(great),
      naveRotundaPlaneGapM: Math.abs(junctionX - rotundaX) };
  }
  const terrain = openTerrainStore('data/terrain-v7');
  async function baked(e, n) {
    const [x, y] = tileOf(0, e, n);
    const tile = decodeTile(gunzipSync(await readFile(`data/tiles-v10/0/0/${x}/${y}.bin.gz`)));
    return sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY);
  }
  const stairId = 'bom-jesus-do-monte';
  const stair = LANDMARKS.find(record => record.id === stairId);
  const stairRoot = createLandmark(stairId, { THREE });
  const riser = partsFor(stairRoot).find(part => part.primitive === 'bom-jesus-upper-landing');
  const stairHeight = Math.max(...riser.points.map(point => point[1]));
  const stairDatum = await baked(...project(0, stair.lon, stair.lat));
  disposeLandmark(stairRoot);
  const datum = await baked(...survey.origin);
  const front = projectLocal(survey.origin, survey.rotationDeg * Math.PI / 180, 0, BASILICA_FRONT_Z);
  const threshold = datum + BASILICA_THRESHOLD;
  const localYaw = root.rotation.y;
  root.rotation.y = 0;
  const towers = partsFor(root).filter(part => part.points.some(p => p[1] > 34.9));
  root.rotation.y = localYaw;
  const caps = [-1, 1].map(side => {
    const points = towers.flatMap(part => part.points).filter(p => p[0] * side > 0);
    return [Math.max(...points.map(p => p[1])), (Math.min(...points.map(p => p[0])) +
      Math.max(...points.map(p => p[0]))) / 2];
  });
  return {
    footprint: measurePlan(named('basilica footprint'), source('outline')),
    facingDegrees: survey.rotationDeg + 180,
    towerHeightDifferenceM: Math.abs(caps[0][0] - caps[1][0]),
    towerSymmetryErrorM: Math.abs(caps[0][1] + caps[1][1]),
    thresholdAslM: threshold, terrainAtFacadeAslM: terrain.sample(0, ...front, 'open'),
    foundationAtFacadeAslM: threshold - .75,
    stairLandingAslM: stairDatum + stairHeight,
    adroAslM: datum + BASILICA_STAIR_CONNECTOR.y,
    adroLandingDeltaM: Math.abs(datum + BASILICA_STAIR_CONNECTOR.y - stairDatum - stairHeight),
  };
}

export async function detailsFor(site) {
  const survey = (await readLandmarkSurvey())[site];
  const id = siteIds[site];
  const record = LANDMARKS.find(entry => entry.id === id);
  const root = createLandmark(id, { THREE: adapter });
  root.rotation.y = -record.rotationDeg * Math.PI / 180;
  try {
    const parts = partsFor(root);
    if (site === 'convent') {
      const charola = createLandmark('convento-de-cristo-charola', { THREE: adapter });
      parts.push(...partsFor(charola));
      disposeLandmark(charola);
    }
    return await measureDetails(site, survey, root, parts);
  } finally {
    disposeLandmark(root);
  }
}

export function elevationW215(parts, reference, id, phase = 'after') {
  const { parts: survey } = reference;
  const rings = part => survey[part].rings.map(ring => ring.map(([x, z]) => [x, -z]));
  const named = name => parts.filter(part => part.name === name);
  const score = (name, selected) => measurePlan(selected, rings(name));
  const vertices = selection => selection.flatMap(p => p.points);
  const range = (selection, axis) => {
    let min = Infinity, max = -Infinity;
    for (const point of vertices(selection)) {
      min = Math.min(min, point[axis]);
      max = Math.max(max, point[axis]);
    }
    return [min, max];
  };
  if (id === 'mosteiro-dos-jeronimos') {
    const church = phase === 'before' ? parts.filter(p => p.points.some(([x]) => x > 46)) : named('church');
    const monastery = phase === 'before' ? parts.filter(p => p.points.some(([x]) => x < 42)) : named('monastery');
    const bell = named('bell tower');
    const [x0, x1] = range(bell, 0), [z0, z1] = range(bell, 2);
    return {
      church: score('church', church), monastery: score('monastery', monastery),
      garth: measurePlan(parts, [rings('monastery')[1]], { open: true }).openFraction,
      bellTowerTopM: range(bell, 1)[1],
      bellTowerPositionErrorM: Math.hypot((x0 + x1) / 2 - reference.bellTower[0],
        (z0 + z1) / 2 - reference.bellTower[1]),
      portalCrownM: range(named('portal crown'), 1)[1],
      churchMassingTopM: phase === 'after' ? range(named('church'), 1)[1] : null,
      nonCrossTopOutsideTowerM: range(parts.filter(p =>
        p.name !== 'bell tower' && p.name !== 'bell tower cross'), 1)[1],
    };
  }
  if (id === 'cristo-rei') {
    const base = parts.filter(p => p.points.every(point => point[1] <= 4));
    const plinth = base.find(p => p.points.some(point => point[1] < -.5));
    const statue = parts.filter(p => p.points.every(point => point[1] >= 82));
    const [minX, maxX] = range(statue, 0);
    const sky = {};
    for (const [viewName, view] of Object.entries(views)) {
      if (viewName === 'plan') continue;
      const box = { minX: -12.5, maxX: 12.5, minY: 0, maxY: 82 };
      const canvas = canvasFor(box);
      for (const part of parts) for (const triangle of part.triangles) {
        canvas.fill(triangle.map(view).map(canvas.toPixel), [0, 0, 0]);
      }
      let open = 0;
      const column = Math.round(canvas.width / 2);
      for (let i = 0; i < canvas.height - 1; i++) {
        if (canvas.rgba[4 * (i * canvas.width + column)] === 255) open++;
      }
      sky[viewName] = open / (canvas.height - 1);
    }
    const dimensions = plinth && [0, 2].map(axis => {
      const [min, max] = range([plinth], axis);
      return max - min;
    });
    const foundation = named('plinth foundation')[0];
    const baseCornerClearanceM = foundation &&
      reference.plinthFooting.filter(([x, z]) => Math.abs(x) === 12.4 && Math.abs(z) === 12.4).map(([x, z, grade]) => {
        const heights = foundation.points.filter(([u, , v]) =>
          Math.hypot(u - x, v - z) < .001).map(([, y]) => y);
        return Math.min(...heights) - grade;
      });
    return { base: score('base', base), baseDimensionsM: dimensions, baseCornerClearanceM, armSpanM: maxX - minX,
      overallHeightM: range(parts, 1)[1], parapetTopM: range(named('deck parapet'), 1)[1], skyFraction: sky };
  }
  return {
    towers: Object.fromEntries(Object.entries(survey)
      .filter(([name, part]) => part.rings && name !== 'chapel' && named(name).length)
      .map(([name]) => [name, { ...score(name, named(name)), topM: range(named(name), 1)[1] }])),
  };
}

function triangleHeight(face, x, z) {
  const [a, b, c] = face.map(([e, , n]) => [e, n]);
  const total = cross(a, b, c);
  if (Math.abs(total) < 1e-8) return;
  const u = cross(a, [x, z], c) / total, v = cross(a, b, [x, z]) / total;
  if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) {
    return face[0][1] + u * (face[1][1] - face[0][1]) + v * (face[2][1] - face[0][1]);
  }
}

function heightInBuffers(meshes, x, z) {
  let height;
  for (const { positions, indices } of meshes) for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    if (x < Math.min(positions[a], positions[b], positions[c]) ||
        x > Math.max(positions[a], positions[b], positions[c]) ||
        z < Math.min(positions[a + 2], positions[b + 2], positions[c + 2]) ||
        z > Math.max(positions[a + 2], positions[b + 2], positions[c + 2])) continue;
    const face = [a, b, c].map(p => positions.subarray(p, p + 3));
    const h = triangleHeight(face, x, z);
    if (h !== undefined && (height === undefined || h > height)) height = h;
  }
  return height;
}

export async function w215TerrainChecks(id, reference, parts) {
  const site = await readW215Survey(id), baked = bakedGround(), models = new Map();
  async function rendered(point, paving = false) {
    const [e, n] = site.toZone(point);
    const { h, tile } = await baked(e, n);
    if (!models.has(tile)) {
      const opts = { detail: 1, level: 0, quality: 'high' };
      const terrain = buildTerrain(tile, opts).meshes;
      const roads = paving ? buildRoads(tile, opts) : [];
      const areas = paving ? buildAreas(tile, opts) : [];
      const pavingKeys = new Set(['gnd.calcada', 'gnd.asphalt', 'gnd.plaza', 'gnd.path', 'gnd.sett']);
      models.set(tile, terrain.concat(roads.concat(areas).filter(mesh => pavingKeys.has(mesh.key))));
    }
    return { rawM: h, meshM: heightInBuffers(models.get(tile), e - tile.originX, tile.originY - n) };
  }
  if (id === 'mosteiro-dos-jeronimos') {
    const measurements = [];
    for (const [name, feature] of Object.entries(reference.parts)) {
      if (!feature.footing) continue;
      const skirts = parts.filter(part => part.name === name && part.material.endsWith('.marble'));
      for (const { points } of skirts) for (let i = 0; i < points.length; i += 4) {
        const [a, b, c, d] = points.slice(i, i + 4);
        // The positive-z edges with a visible south front, excluding end walls.
        if (d[0] >= a[0] - .4 || (a[2] + d[2]) / 2 < 9 || Math.abs(d[2] - a[2]) > .12) continue;
        const x = (a[0] + d[0]) / 2, z = (a[2] + d[2]) / 2;
        const ground = await rendered([x, z + .18], true);
        measurements.push({ x, z, delta: (b[1] + c[1]) / 2 + reference.anchor - ground.meshM,
          depth: (b[1] + c[1] - a[1] - d[1]) / 2 });
      }
    }
    return { facadeSamples: measurements.length,
      facadeDeltaM: [Math.min(...measurements.map(p => p.delta)), Math.max(...measurements.map(p => p.delta))],
      maxSkirtDepthM: Math.max(...measurements.map(p => p.depth)),
      outsideTolerance: measurements.filter(p => Math.abs(p.delta) > .5) };
  }
  const deck = parts.find(part => part.name === 'curtain walk');
  if (!deck) return { baselineHasSurveyedCurtain: false };
  const underside = parts.find(part => part.name === 'curtain footing');
  const centers = [];
  const midpoint = (a, b) => [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2];
  for (let i = 0; i < deck.points.length; i += 4) {
    const [a, b, c, d] = deck.points.slice(i, i + 4);
    centers.push(midpoint(a, d), midpoint(b, c));
  }
  const onSegments = (point, pairs) => {
    let min = Infinity;
    for (let i = 0; i < pairs.length; i += 2) {
      const a = pairs[i], b = pairs[i + 1];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dz) / (dx * dx + dz * dz)));
      min = Math.min(min, Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dz));
    }
    return min;
  };
  const samples = subdivideTrace(site.features.curtain.line, .45);
  const sourceSegments = site.features.curtain.line.slice(1).flatMap((b, i) => [site.features.curtain.line[i], b]);
  const gates = [reference.mainGate, reference.posternGate];
  let maxTraceErrorM = 0, minClearance = Infinity, maxClearance = -Infinity, footSamples = 0, misses = 0;
  for (const center of centers) maxTraceErrorM = Math.max(maxTraceErrorM, onSegments(center, sourceSegments));
  for (const [x, z] of samples) {
    maxTraceErrorM = Math.max(maxTraceErrorM, onSegments([x, z], centers));
    if (gates.some(([a, b]) => Math.hypot(a - x, b - z) < 1.53)) continue;
    const foot = underside.triangles.map(triangle => triangleHeight(triangle, x, z))
      .filter(y => y !== undefined);
    if (!foot.length) { misses++; continue; }
    const { h } = await baked(...site.toZone([x, z]));
    const clearance = Math.min(...foot) + reference.anchor - h;
    minClearance = Math.min(minClearance, clearance);
    maxClearance = Math.max(maxClearance, clearance);
    footSamples++;
  }
  const dem = openTerrainStore('data/terrain-v7');
  const comparison = {};
  for (const [name, point] of [
    ['royal', reference.parts.royal.centroid], ['keep', reference.parts.keep.centroid], ['mainGate', reference.mainGate],
  ]) {
    comparison[name] = { ...await rendered(point), dsmM: dem.sample(0, ...site.toZone(point)) };
  }
  return { maxTraceErrorM, terrainClearanceM: [minClearance, maxClearance], footSamples, misses, comparison };
}

async function renderW215(phase, id, THREE) {
  const out = 'test/landmarks/evidence/w215';
  await mkdir(out, { recursive: true });
  const all = await collectW215Data();
  const selected = id ? [id] : Object.keys(all);
  const metrics = {};
  const frame = {
    'mosteiro-dos-jeronimos': [-12, 52], 'cristo-rei': [-8, 112], 'castelo-dos-mouros': [-30, 42],
  };
  for (const name of selected) {
    const reference = all[name];
    const rings = Object.values(reference.parts).flatMap(part => part.rings ?? []);
    const lines = Object.entries(reference.parts).flatMap(([key, part]) =>
      part.line && !key.endsWith('Passage') ? [part.line] : []);
    const make = phase === 'before' ? await baselineW215(name, THREE)
      : () => createLandmark(name, { THREE, settings: { quality: 'high' } });
    const root = make();
    const parts = partsFor(root);
    const levels = (root.levels?.map(({ object }) => object) ?? [root]).map(meshStats);
    const p50RootBuildMs = timeBuild(make);
    for (const [tier, level] of levels.entries()) {
      level.p50BuildMs = phase === 'before' ? p50RootBuildMs : timeLevel(THREE, name, tier);
    }
    metrics[name] = { levels, p50RootBuildMs,
      ...elevationW215(parts, reference, name, phase) };
    if (phase === 'after' && name !== 'cristo-rei') {
      metrics[name].terrain = await w215TerrainChecks(name, reference, parts);
    }
    const record = LANDMARKS.find(entry => entry.id === name);
    const yaw = -record.rotationDeg * Math.PI / 180, c = Math.cos(yaw), s = Math.sin(yaw);
    const gridFrame = ([x, y, z]) => [c * x + s * z, y, -s * x + c * z];
    for (const [viewName, view] of Object.entries(views)) {
      const orientedView = point => view(gridFrame(point));
      const points = rings.concat(lines).flat().flatMap(([x, z]) => frame[name].map(h => orientedView([x, h, z])));
      const { minX, maxX, minY, maxY } = bounds(points);
      const box = { minX: Math.floor(minX / 10) * 10 - 10, maxX: Math.ceil(maxX / 10) * 10 + 10,
        minY: Math.floor(minY / 10) * 10 - 10, maxY: Math.ceil(maxY / 10) * 10 + 10 };
      const overlay = ring => ring.map(([x, z]) => orientedView([x, 0, z]).slice(0, 2));
      const overlays = viewName === 'plan' ? rings.map(overlay) : [];
      const paths = viewName === 'plan' ? lines.map(overlay) : [];
      await writeFile(join(out, `${name}-${viewName}-${phase}.png`),
        draw(parts, overlays, orientedView, box, { lines: paths, shaded: true }));
    }
    disposeLandmark(root);
  }
  const output = JSON.stringify(metrics, null, 2) + '\n';
  await writeFile(join(out, `metrics-${phase}${id ? '-' + id : ''}.json`), output);
  console.log(output);
}

const w219Parts = {
  'sao-francisco-porto': [210681249, 1038770627, 1499793856],
  'palacio-da-bolsa': [-5424595, 364841377, 226919392],
  'se-de-braga': [22746378, 953084306],
};

async function baselineW219() {
  const dir = new URL('../../client/landmarks/norte/', import.meta.url);
  const archive = file => execFileSync('git', ['show', `ead0002:client/landmarks/norte/${file}`],
    { encoding: 'utf8' });
  const url = source => 'data:text/javascript,' + encodeURIComponent(source).replaceAll("'", '%27');
  const mapImports = (source, archived = {}) => source.replace(/from '(\.\.?\/.+?)'/g,
    (_, path) => `from '${archived[path] ?? new URL(path, dir).href}'`);
  const archived = Object.fromEntries(['porto.js', 'monuments.js', 'placements.js'].map(file =>
    ['./' + file, url(mapImports(archive(file)))]));
  const model = await import(url(mapImports(archive('index.js'), archived)));
  const { PLACEMENTS } = await import(archived['./placements.js']);
  return { create: model.createLandmark, placements: PLACEMENTS };
}

export function bounds3(parts) {
  const points = parts.flatMap(part => part.points);
  const size = bounds(points.map(([x, , z]) => [x, z]));
  const ys = points.map(point => point[1]);
  return { ...size, bottom: Math.min(...ys), top: Math.max(...ys),
    x: (size.minX + size.maxX) / 2, z: (size.minY + size.maxY) / 2 };
}

function nearSegment([x, z], [a, b], [c, d]) {
  const dx = c - a, dz = d - b;
  const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a - t * dx, z - b - t * dz);
}

export function measureNorteLandmark(id, parts, [body, auxiliary, tertiary], phase = 'after') {
  const after = phase === 'after';
  const named = (...names) => parts.filter(part => names.includes(part.name));
  const masonry = parts.filter(part => part.triangles?.some(triangle => triangle.every(point => point[1] < 0))
    && part.material.endsWith('.granite') && part.instance === undefined);
  const plan = (mesh, rings, settings) => mesh.length ? measurePlan(mesh, rings.map(ring =>
    ring.map(([x, z]) => [x, -z])), settings) : { iou: 0, centroidErrorM: null };
  const extent = bounds3(parts);
  if (id === 'sao-francisco-porto') {
    // The survey now faces west at +Z, corresponding to -Z in the old frame.
    const west = body[0].filter(([, z]) => after ? z > 25 : z < -25);
    const [[left], [right]] = [west.reduce((a, b) => a[0] < b[0] ? a : b),
      west.reduce((a, b) => a[0] > b[0] ? a : b)];
    const referenceX = (left + right) / 2;
    const front = after ? named('west gable', 'west portal', 'west rose') : parts.filter(part =>
      part.instance === undefined && part.points.every(point => point[2] > 26.2));
    const model = bounds3(front);
    const chevet = planStrip(body[0], 1, after ? -27 : 19.35, after ? -19.35 : 27);
    const chevetMesh = after ? named('chevet') : [];
    return {
      outline: plan(after ? named('church body', 'chevet') : masonry, body),
      chevet: plan(chevetMesh, [chevet]),
      annex: plan(named('bell tower annex'), auxiliary),
      bellTower: plan(named('bell tower'), tertiary),
      front: { modelX: model.x, referenceX, axisOffsetM: Math.abs(model.x - referenceX), modelZ: model.z,
        setbackM: Math.min(...west.map(p => Math.abs(p[1] - model.z))), gableAndCrossTopM: extent.top,
        components: Object.fromEntries(front.filter(part => part.name).map(part => {
          const box = bounds3([part]);
          return [part.name, { x: box.x, z: box.z, topM: box.top }];
        })) },
      towerShaft: after ? bounds3(named('bell tower')) : null,
    };
  }
  if (id === 'palacio-da-bolsa') {
    const shell = after ? named('palace outline') : masonry;
    const dome = after ? named('octagonal court dome') : parts.filter(part => part.material.endsWith('.glass')
      && part.instance === undefined && bounds3([part]).bottom >= 20.24);
    const domeBounds = bounds3(dome);
    const rim = hull(dome.flatMap(part => part.points).filter(p => Math.abs(p[1] - domeBounds.bottom) < .02)
      .map(([x, , z]) => [x, z]));
    const court = auxiliary[0], clock = named('clock tower');
    const gable = named('pierced pediment');
    const columns = parts.map(part => bounds3([part])).filter(box => Math.abs(box.bottom - 8.17) < .01
      && Math.abs(box.top - 15.96) < .01 && box.minY > 32.5);
    const roofRidgeM = Math.max(...parts.filter(part => part.material.endsWith('.tile')).map(part => bounds3([part]).top));
    return {
      outline: plan(shell, body),
      upperRange: plan(named('palace upper range'), [tertiary[0], body[1]]),
      openCourtBelowDome: plan(after ? [...shell, ...named('palace upper range')] : shell, auxiliary, { open: true }),
      dome: { ...plan(dome, auxiliary), sides: rim.length, rim, crownM: domeBounds.top, roofRidgeM,
        edgeInsetM: Math.max(...rim.map(p => Math.min(...court.map((q, i) =>
          nearSegment(p, q, court[(i + 1) % court.length]))))),
        verticesWithinCourt: rim.filter(p => pointInPolygon(auxiliary, ...p)).length },
      portico: { columns: columns.map(({ x, z }) => [x, z]),
        axisOffsetM: gable.length ? Math.abs(bounds3(gable).x - .28) : null },
      clock: clock.length ? { ...bounds3(clock), axisOffsetM: Math.abs(bounds3(clock).x - .28),
        crownM: extent.top } : null,
    };
  }
  const porch = named('galilee');
  const shafts = after ? named('galilee tower left', 'galilee tower right') :
    parts.filter(part => part.instance !== undefined && Math.abs(bounds3([part]).top - 31 * .78) < .01
      && Math.abs(bounds3([part]).bottom) < .01);
  const towers = shafts.map(part => {
    const box = bounds3([part]);
    return { ...box, insideFootprint: part.points.every(([x, , z]) => pointInPolygon(body, x, z)) };
  });
  const axis = towers.reduce((sum, p) => sum + p.x / towers.length, 0);
  const surveyedPorch = [[-8.17, 25.91], [-7.73, 35.27], [2.43, 35.40], [12.6, 35.53], [12.6, 25.91]];
  return {
    body: plan(after ? named('cathedral body', 'galilee') : masonry, body),
    chapel: plan(named('Capela dos Reis'), auxiliary),
    porch: porch.length ? { ...bounds3(porch), ...plan(porch, [surveyedPorch]) } : null,
    facadeAxisOffsetM: Math.abs(axis - 2.2),
    towerZOffsetM: Math.abs(towers[0]?.z - towers[1]?.z),
    towerAsymmetryM: towers.length === 2 ? Math.abs(towers[0].x + towers[1].x - 4.4) : null,
    towers, crownM: extent.top,
  };
}

async function renderW219(phase, id, THREE) {
  const out = 'test/landmarks/evidence/w219';
  await mkdir(out, { recursive: true });
  const metrics = {};
  const cache = new Map();
  const baseline = phase === 'before' ? await baselineW219() : null;
  for (const name of id ? [id] : Object.keys(w219Parts)) {
    const record = NORTE.find(entry => entry.id === name);
    const [e, n] = project(0, record.lon, record.lat);
    const nearby = readNearby('data/features-v4', e, n, 100, cache);
    const features = w219Parts[name].map(partId => {
      const feature = nearby.find(feature => feature.t === 'b' && feature.id === partId);
      if (!feature) throw new RangeError(`Missing OSM building ${partId}`);
      return feature;
    });
    const rings = features.flatMap(feature => feature.rings.map(ring =>
      ring.map(([x, y]) => [x - e, n - y])));
    const create = baseline?.create ?? createNorte;
    const ctx = { THREE, settings: { quality: 'high' } };
    const make = tier => create(name, ctx, tier);
    const rotationDeg = baseline?.placements[name].rotationDeg ?? record.rotationDeg;
    const yaw = rotationDeg * Math.PI / 180, c = Math.cos(yaw), s = Math.sin(yaw);
    const localRings = features.map(feature => feature.rings.map(ring =>
      ring.map(([x, y]) => [(x - e) * c - (y - n) * s, -(x - e) * s - (y - n) * c])));
    const root = make();
    const levels = (root.levels?.map(({ object }) => object) ?? [root]).map(meshStats);
    const p50RootBuildMs = timeBuild(make);
    for (const [tier, level] of levels.entries()) {
      level.p50BuildMs = root.isLOD ? timeBuild(() => make(tier)) : p50RootBuildMs;
    }
    const controls = measureNorteLandmark(name, partsFor(root), localRings, phase);
    root.rotation.y = -yaw;
    const parts = partsFor(root);
    const sourceOwners = Object.fromEntries(features.map(feature =>
      [feature.id, [0, ...ownerOfBuilding({ box: bounds(feature.rings[0]) }, 2)].join('/')]));
    metrics[name] = { rotationDeg, levels, p50RootBuildMs, sourceOwners, ...controls };
    for (const [viewName, view] of Object.entries(views)) {
      const points = rings.flat().flatMap(([x, z]) => [-8, 40].map(y => view([x, y, z])));
      const { minX, maxX, minY, maxY } = bounds(points);
      const box = { minX: Math.floor(minX / 10) * 10 - 10, maxX: Math.ceil(maxX / 10) * 10 + 10,
        minY: Math.floor(minY / 10) * 10 - 10, maxY: Math.ceil(maxY / 10) * 10 + 10 };
      const overlay = rings.map(ring => ring.map(([x, z]) => view([x, 0, z]).slice(0, 2)));
      await writeFile(join(out, `${name}-${viewName}-${phase}.png`),
        draw(parts, overlay, view, box, { shaded: true }));
    }
    disposeLandmark(root);
  }
  const output = JSON.stringify(metrics, null, 2) + '\n';
  await writeFile(join(out, `metrics-${phase}${id ? '-' + id : ''}.json`), output);
  console.log(output);
}

async function w219Timing() {
  const { create } = await baselineW219();
  const ctx = { THREE: HEADLESS_THREE, settings: { quality: 'high' } };
  const result = {};
  for (const id of Object.keys(w219Parts)) {
    const variants = [create, createNorte].map(build => ({
      freshTile: () => undefined, run: () => disposeLandmark(build(id, ctx)),
    }));
    const settings = { batchSize: 96, pairCount: 12 };
    const buffers = () => variants.map(() => ({ wall: [], cpu: [] }));
    const samples = buffers();
    await measurePairedRound(variants, buffers(), { ...settings, pairCount: 3 });
    await measurePairedRound(variants, samples, settings);
    const [before, after] = samples.map(timings => Object.fromEntries(Object.entries(timings)
      .map(([name, data]) => [name, percentile(data, .50)])));
    result[id] = { ...settings, before, after, candidateToBaseline:
      Object.fromEntries(Object.keys(before).map(name => [name, before[name] ? after[name] / before[name] : null])) };
  }
  const output = JSON.stringify(result, null, 2) + '\n';
  await writeFile('test/landmarks/evidence/w219/timing.json', output);
  console.log(output);
}

async function render(phase, id) {
  const localThree = process.env.PT1TO1_TEST_THREE;
  const THREE = localThree ? await import(pathToFileURL(localThree).href) : adapter;
  if (id === 'w221' || ['igreja-matriz-de-sao-sebastiao', 'se-de-angra', 'igreja-do-monte'].includes(id)) {
    const { renderIslands } = await import('../landmarks-ilhas/evidence.mjs');
    return renderIslands(phase, id === 'w221' ? undefined : id, THREE,
      { partsFor, bounds3, views, draw, measurePlan, meshStats, timeBuild });
  }
  if (id === 'w219' || Object.hasOwn(w219Parts, id)) {
    return renderW219(phase, id === 'w219' ? undefined : id, THREE);
  }
  if (id === 'w215' || Object.hasOwn(w215Sites, id)) {
    return renderW215(phase, id === 'w215' ? undefined : id, THREE);
  }
  const out = 'test/landmarks/evidence/w211';
  await mkdir(out, { recursive: true });
  const allSites = await readLandmarkSurvey();
  const selected = id ? [id] : Object.values(siteIds);
  const metrics = {};
  for (const modelId of selected) {
    const site = Object.keys(siteIds).find(site => siteIds[site] === modelId);
    const survey = allSites[site];
    const record = LANDMARKS.find(record => record.id === modelId);
    if (!record && (!survey || phase !== 'before')) throw new RangeError(`Unknown national landmark ${modelId}`);
    const make = phase === 'before' && site
      ? site === 'batalha' ? await baselineBatalha(THREE) : () => beforeFallback(site, survey, THREE)
      : () => createLandmark(modelId, { THREE, settings: { quality: 'high' } });
    const start = performance.now();
    const root = await make();
    const buildMs = performance.now() - start;
    root.rotation.y = phase === 'before' && site !== 'batalha' ? 0 : -record.rotationDeg * Math.PI / 180;
    const parts = partsFor(root);
    if (site === 'convent') {
      const charola = createLandmark('convento-de-cristo-charola', { THREE });
      parts.push(...partsFor(charola));
      disposeLandmark(charola);
    }
    const ringGroups = survey ? Object.values(survey.features).map(feature => feature.rings.map(ring =>
      ring.map(([x, y]) => [x - survey.origin[0], y - survey.origin[1]]))) : [];
    const elevations = parts.flatMap(p => p.points.map(point => point[1]));
    const levels = (root.levels?.map(({ object }) => object) ?? [root]).map(meshStats);
    if (site && phase === 'after') {
      const [builder, palette] = modelControls[site];
      const materials = makeMaterials(THREE, palette);
      for (const [detail, level] of levels.entries()) {
        const samples = [];
        for (let i = 0; i < 13; i++) {
          const stamp = performance.now();
          const g = new ModelBuilder(THREE, materials, modelId);
          builder(g, detail);
          const object = g.finish();
          if (i > 2) samples.push(performance.now() - stamp);
          object.traverse(mesh => { if (mesh.isMesh && mesh.isInstancedMesh) mesh.dispose(); });
          const geometries = new Set(object.children.map(mesh => mesh.geometry));
          geometries.forEach(geometry => geometry.dispose());
        }
        level.p50BuildMs = percentile(samples, .50);
        level.p95BuildMs = percentile(samples, .95);
      }
      Object.values(materials).forEach(material => { material.map?.dispose(); material.dispose(); });
    }
    metrics[modelId] = {
      buildMs, levels,
      elevation: [Math.min(...elevations), Math.max(...elevations)],
      ...(site && phase === 'after' ? await measureDetails(site, survey, root, parts, THREE) : {}),
    };
    for (const [name, view] of Object.entries(views)) {
      const rings = name === 'plan' ? ringGroups.flat() : [];
      const points = site
        ? ringGroups.flat(2).flatMap(([x, y]) => frameHeights[site].map(h => view([x, h, -y])))
        : parts.flatMap(p => p.points.map(view));
      const { minX, minY, maxX, maxY } = bounds(points);
      const box = {
        minX: Math.floor(minX / 10) * 10 - 10, maxX: Math.ceil(maxX / 10) * 10 + 10,
        minY: Math.floor(minY / 10) * 10 - 10, maxY: Math.ceil(maxY / 10) * 10 + 10,
      };
      await writeFile(join(out, `${modelId}-${name}-${phase}.png`), draw(parts, rings, view, box));
      if (site === 'convent' && name === 'west') {
        const slice = parts.filter(part => part.name.startsWith('choir') ||
          part.points.every(point => point[0] >= -46 && point[0] <= -27));
        const courtBox = { minX: -16, minY: -10, maxX: 16, maxY: 28 };
        await writeFile(join(out, `${modelId}-west-court-${phase}.png`), draw(slice, [], view, courtBox));
      }
    }
    disposeLandmark(root);
  }
  const output = JSON.stringify(metrics, null, 2) + '\n';
  await writeFile(join(out, `metrics-${phase}${id ? '-' + id : ''}.json`), output);
  console.log(output);
}

async function w215Timing() {
  const result = {};
  const batchSizes = { 'mosteiro-dos-jeronimos': 48, 'cristo-rei': 960, 'castelo-dos-mouros': 96 };
  for (const id of Object.keys(w215Builders)) {
    const THREE = HEADLESS_THREE;
    const before = await baselineW215(id, THREE);
    const after = () => createLandmark(id, { THREE, settings: { quality: 'high' } });
    const variants = [before, after].map(make => ({ freshTile: () => undefined, run: () => disposeLandmark(make()) }));
    const settings = { batchSize: batchSizes[id], pairCount: 12 };
    const samples = variants.map(() => ({ wall: [], cpu: [] }));
    await measurePairedRound(variants, variants.map(() => ({ wall: [], cpu: [] })), { ...settings, pairCount: 3 });
    await measurePairedRound(variants, samples, settings);
    const summarize = timings => Object.fromEntries(Object.entries(timings).map(([name, data]) =>
      [name, percentile(data, .50)]));
    const [baseline, candidate] = samples.map(summarize);
    result[id] = { ...settings, baseline, candidate, candidateToBaseline:
      Object.fromEntries(Object.keys(baseline).map(name => [name, baseline[name] > 0
        ? candidate[name] / baseline[name] : null])) };
  }
  const output = JSON.stringify(result, null, 2) + '\n';
  await writeFile('test/landmarks/evidence/w215/timing.json', output);
  console.log(output);
}

async function timing() {
  const THREE = HEADLESS_THREE;
  const before = await baselineBatalha(THREE);
  const after = () => createLandmark(siteIds.batalha, { THREE, settings: { quality: 'high' } });
  const variants = [before, after].map(make => ({ freshTile: () => undefined, run: () => disposeLandmark(make()) }));
  const batchSize = 80, pairCount = 12;
  const samples = variants.map(() => ({ wall: [], cpu: [] }));
  await measurePairedRound(variants, variants.map(() => ({ wall: [], cpu: [] })), { batchSize, pairCount: 3 });
  await measurePairedRound(variants, samples, { batchSize, pairCount });
  const stats = ({ wall, cpu }) => Object.fromEntries(Object.entries({ wall, cpu }).map(([name, data]) =>
    [name, { p50: percentile(data, .50), p95: percentile(data, .95) }]));
  const [baseline, candidate] = samples.map(stats);
  const ratio = Object.fromEntries(Object.keys(baseline).map(name => [name,
    Object.fromEntries(Object.keys(baseline[name]).map(p => [p, candidate[name][p] / baseline[name][p]])),
  ]));
  const output = JSON.stringify({ batchSize, pairCount, baseline, candidate, candidateToBaseline: ratio }, null, 2) + '\n';
  await writeFile('test/landmarks/evidence/w211/timing.json', output);
  console.log(output);
}

if (!process.env.NODE_TEST_CONTEXT && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [phase = 'after', id] = process.argv.slice(2);
  if (phase === 'timing' && id === 'w221') {
    const { timeIslands } = await import('../landmarks-ilhas/evidence.mjs');
    await timeIslands(HEADLESS_THREE);
  } else if (phase === 'timing') await (id === 'w219' ? w219Timing() : id === 'w215' ? w215Timing() : timing());
  else {
    if (!['before', 'after'].includes(phase)) throw new RangeError('Expected before, after or timing');
    await render(phase, id);
  }
}
