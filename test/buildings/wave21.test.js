import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ARCH, AREA, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { alentejoTownProfile } from '../../shared/style-data.js';
import { classifyBuilding } from '../../shared/archetypes.js';
import { ROOF_SURFACE, PROFILES } from '../../client/buildings/appearance.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { PORTO_WALL } from '../../client/buildings/porto.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { building } from './fixture.js';
import { siteTiles } from './infill-audit.mjs';
import { buildWindow, facadeAt, pixelHits, ribeira } from './wave21-audit.mjs';

const rect = (x, y, w, d) => Float32Array.of(x, y, x + w, y, x + w, y + d, x, y + d);
const opts = { detail: 1, quality: 'low', synthetic: false };

function wallFaces(tile, record) {
  let span;
  const meshes = buildBuildings(tile, { ...opts, onGeometry(building, key, start, end) {
    if (building === record && key === 'bld.facade') span = [start, end];
  } });
  const mesh = meshes.find(entry => entry.key === 'bld.facade');
  const faces = [];
  for (let i = span[0]; i < span[1]; i += 6) {
    const vertex = mesh.indices[i];
    if (mesh.uvs[2 * vertex] !== 0) continue;
    faces.push({ x: mesh.positions[3 * vertex], nz: mesh.normals[3 * vertex + 2], ...facadeAt(mesh, vertex) });
  }
  return faces;
}

test('street-facing Porto frontage opens above the shorter neighbour and shared walls stay blind', () => {
  const porto = { style: STYLE.PORTO_HISTORIC, material: MAT.CONCRETE, baseZ: 5, groundZ: 5 };
  const row = building({ ...porto, id: 21, ring: rect(20, 20, 24, 16), height: 17 });
  const blockers = [
    building({ ...porto, id: 22, ring: rect(20, 10, 8, 10), height: 6, roofShape: ROOF.FLAT, roofHeight: 0 }),
    building({ ...porto, id: 23, ring: rect(28, 10, 8, 10), height: 11, roofShape: ROOF.FLAT, roofHeight: 0 }),
    building({ ...porto, id: 24, ring: rect(36, 10, 8, 10), height: 18 }),
  ];
  const faces = wallFaces({ level: 0, buildings: [row, ...blockers] }, row).filter(face => face.nz > .99);
  assert.deepEqual(faces.map(({ width, openings }) => [width, openings]), [[8, true], [8, true], [8, false]]);
  assert.ok(faces[0].cover >= 6 && faces[0].cover < 6.12);
  assert.ok(faces[1].cover >= 11 && faces[1].cover < 11.12);
  assert.equal(faces[2].cover, 0);
});

test('Ribeira crop hits the formerly blind buildings above their party-wall cutoffs', t => {
  const window = siteTiles(ribeira, 650);
  if (!window.tiles.length) return t.skip('Baked Ribeira L0 tiles unavailable');
  const expected = new Map([
    [226828689, [1149, 243]], [226828727, [1116, 288]], [704953599, [1236, 267]], [459637349, [1059, 279]],
    [210737715, [990, 228]], [226828721, [1203, 267]], [459633866, [969, 273]], [704953602, [933, 273]],
    [210549011, [927, 273]], [226828718, [1191, 267]], [459633864, [993, 279]], [210736435, [1266, 273]],
  ]);
  const built = buildWindow(window, ribeira);
  const hits = pixelHits(window, ribeira, built);
  for (const [id, [x, y]] of expected) {
    const hit = hits.find(sample => sample.x === x && sample.y === y);
    assert.equal(hit?.record.id, id, `${x},${y}`);
    assert.equal(hit.profile, 'Porto tiled townhouse');
    assert.equal(hit.key, 'bld.facade');
    assert.ok(hit.openings && hit.cover > 0 && hit.uv[1] > hit.cover + .75 && hit.uv[1] < hit.eave - .55, id);
    assert.ok(built.some(({ ranges }) => ranges.some(range => range.record.id === id && range.key === 'bld.roof.tile')), id);
  }
});

test('Évora square fronts select deep irregular bays, ochre barras, ironwork and tiled roofs', () => {
  const town = { level: 0, zone: 0, originX: 19500, originY: -122000, size: 512, buildings: [],
    areas: [{ cls: AREA.PLAZA, rings: [rect(0, 7, 45, 12)] }] };
  const row = building({ style: STYLE.EVORA_HISTORIC, ring: rect(12, 20, 15, 11),
    height: 10, levels: 2, baseZ: 280, groundZ: 280, roofShape: ROOF.GABLED, roofHeight: 2 });
  town.buildings.push(row);
  const faces = wallFaces(town, row);
  assert.ok(faces.every(face => face.profile === 'Évora intramuros frontage'));
  assert.ok(faces.some(face => face.nz > .99 && (face.bits & PORTO_WALL.arcade)));
  assert.ok(faces.every(face => face.nz > .99 || !(face.bits & PORTO_WALL.arcade)));
  const profile = PROFILES.find(entry => entry.label === faces[0].profile);
  assert.equal(profile.bays.rhythm, 'irregular');
  assert.ok(profile.decoration.includes('painted-barra'));
  assert.equal(profile.balcony.type, 'iron-sacada');
  assert.ok(profile.trimColors[0][1] + profile.trimColors[1][1] >= 80);
  const roofs = buildBuildings(town, opts).find(mesh => mesh.key === 'bld.roof.tile');
  assert.ok(roofs.attrs.aRoofDetail.array.includes(ROOF_SURFACE.canal));
  assert.ok(roofs.attrs.aRoofDetail.array.includes(ROOF_SURFACE.stack));
  assert.ok(Math.max(...roofs.positions.filter((_, i) => i % 3 === 1)) > row.groundZ + row.height + .5);
  const recent = { ...row, appearanceCode: 6 };
  const modern = wallFaces({ ...town, buildings: [recent] }, recent);
  assert.ok(modern.every(face => face.profile !== profile.label && !(face.bits & PORTO_WALL.arcade)));
});

test('town-centre palettes vary across Alentejo and tagged roof shapes take precedence', () => {
  const centres = [[23540, -183449], [47420, -91446], [84116, -86998], [65714, -135646], [41699, -224823]];
  const profiles = centres.map(([e, n]) => alentejoTownProfile(STYLE.ALENTEJO_WHITE, e, n));
  assert.equal(new Set(profiles.map(profile => JSON.stringify(profile.trimColors))).size, centres.length);
  assert.ok(profiles.every(profile => profile.trimColors[0][1] + profile.trimColors[1][1] > 65));
  assert.equal(alentejoTownProfile(STYLE.ALENTEJO_WHITE, 0, 0), undefined);
  const [e, n] = project(0, -7.90928, 38.57077);
  const ring = Array.from({ length: 4 }, (_, i) => [e + (i === 1 || i === 2 ? 10 : 0), n + (i > 1 ? 8 : 0)]);
  const feature = { id: 88, centroid: [e + 5, n + 4], tags: { building: 'terrace', 'building:levels': '2', 'roof:shape': 'flat' },
    rings: [ring] };
  const record = classifyBuilding(feature, { zone: 0, density: 48 });
  assert.equal(record.style, STYLE.EVORA_HISTORIC);
  assert.equal(record.roofShape, ROOF.FLAT);
  assert.equal(record.levels, 2);
});

test('Wave 21 visual replay has six complete isolated-browser camera poses', () => {
  const cameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/wave21-W143.json', import.meta.url), 'utf8'));
  assert.equal(validateCameras(cameras, { complete: true }).length, 6);
});
