import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { adapter } from '../landmarks/elevations.mjs';
import { measure } from './w342-audit.mjs';
import { createLandmark, disposeLandmark } from '../../client/landmarks/lisboa/index.js';
import { regionalMaterials } from '../../client/landmarks/lisboa/materials.js';
import { coursedStoneFor, coursedStoneMipmaps } from '../../client/landmarks/lisboa/coursed-stone.js';

// High geographic counts before the masonry pass. Each level keeps the
// existing number of triangles and draws, including instanced geometry.
const baseline = [
  ["castelo-de-sao-jorge",[[6372,4],[3382,4],[1442,3]]],
  ["castelo-de-palmela",[[5107,4],[3263,4],[1885,3]]],
  ["castelo-de-sesimbra",[[2748,4],[1610,4],[972,4]]],
  ["cidadela-de-cascais",[[14447,6],[6337,6]]],
  ["forte-de-sao-juliao-da-barra",[[9601,10],[4653,9]]],
  ["farol-do-bugio",[[4197,5],[2867,5],[1571,4]]],
  ["fortaleza-de-sao-filipe",[[3235,4],[2163,4]]],
  ["fortaleza-de-santiago",[[3656,8],[2098,8]]],
  ["forte-de-sao-bruno",[[1576,4],[872,4]]],
  ["forte-de-santo-antonio-da-barra",[[4430,10],[2182,9]]],
  ["farol-do-cabo-raso",[[1688,5],[1126,5],[444,4]]],
  ["portinho-da-arrabida",[[2500,10],[724,10],[520,7]]],
  ["ericeira-igreja-e-arriba",[[4488,5],[2908,5],[1448,5]]],
  ["mae-de-agua-das-amoreiras",[[909,3],[479,3]]],
  ["santuario-da-peninha",[[2588,4],[1296,4]]],
  ["museu-condes-de-castro-guimaraes",[[4931,9],[3171,9],[1993,9]]],
  ["chalet-barros",[[8280,4],[4816,4],[2716,4]]],
];

const atlasDisposals = [];
class DataTexture {
  constructor(data, width, height) {
    this.image = { data, width, height };
  }
  dispose() {
    atlasDisposals.push(this);
  }
}
const THREE = { ...adapter, DataTexture };
const ctx = { THREE, settings: { quality: 'high' }, geographicElevation: true };

function hashGeometry(root) {
  const hash = createHash('sha256');
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    hash.update(mesh.material.name);
    hash.update(mesh.geometry.attributes.position.array);
    if (mesh.geometry.attributes.uv) hash.update(mesh.geometry.attributes.uv.array);
    if (mesh.geometry.index?.array) hash.update(mesh.geometry.index.array);
    if (mesh.instanceMatrix) hash.update(mesh.instanceMatrix.array);
  });
  return hash.digest('hex');
}

for (const [id, counts] of baseline) test(id + ' retains its masonry geometry budget', () => {
  const first = createLandmark(id, ctx), second = createLandmark(id, ctx);
  try {
    assert.equal(hashGeometry(first), hashGeometry(second));
    const levels = first.levels?.map(({ object }) => object) ?? [first];
    assert.equal(levels.length, counts.length);
    levels.forEach((level,i) => {
      const { triangles, draws } = measure(level);
      assert.ok(triangles <= counts[i][0] && draws <= counts[i][1], [id,i,triangles,draws].join(' '));
    });
    for (const level of levels) {
      let coursed = 0;
      level.traverse(mesh => {
        if (!mesh.isMesh) return;
        const key = mesh.material.name.slice('landmark.'.length);
        const kind = coursedStoneFor(id, key);
        const map = mesh.material.map?.name;
        if (kind) {
          assert.equal(map, 'landmark.lisboa.coursed.' + kind);
          coursed++;
        } else assert.ok(!map?.startsWith('landmark.lisboa.coursed.'));
      });
      assert.ok(coursed > 0);
    }
  } finally {
    disposeLandmark(first);
    disposeLandmark(second);
  }
});

test('stone atlases have horizontal beds, staggered joints and full mip chains', () => {
  const hashes = new Set();
  for (const kind of ['limestone', 'lioz', 'setubalLimestone', 'breccia', 'sintra']) {
    const mips = coursedStoneMipmaps(kind);
    const widths = [256, 128, 64, 32, 16, 8, 4, 2, 1];
    assert.deepEqual(mips.map(({ width, height }) => width === height && width), widths);
    assert.ok(mips.every(({ data, width }) => data.length === width * width * 4));
    const { data, width } = mips[0];
    const value = (x, y) => data[(y * width + x) * 4];
    const mean = y => Array.from({ length: width }, (_, x) => value(x, y)).reduce((a, b) => a + b) / width;
    assert.ok(mean(21) - mean(0) > 10, kind + ' lacks a continuous horizontal bed');
    const darkJoint = y => {
      const interior = Array.from({ length: 60 }, (_, i) => value(i, y));
      return interior.indexOf(Math.min(...interior));
    };
    assert.ok(Math.abs(darkJoint(21) - darkJoint(64)) > 8, kind + ' lacks the alternating bond');
    hashes.add(createHash('sha256').update(data).digest('hex'));
    assert.equal(coursedStoneMipmaps(kind), mips);
  }
  assert.equal(hashes.size, 5);
});

test('metre projection preserves floodlighting and shares its atlas until the last material releases it', () => {
  const uNight = { value: .4 };
  const { lioz: plain } = regionalMaterials(THREE, ['lioz'], uNight);
  const { granite: first } = regionalMaterials(THREE, ['granite'], uNight, 'castelo-de-sao-jorge');
  const { lioz: second } = regionalMaterials(THREE, ['lioz'], uNight, 'mae-de-agua-das-amoreiras');
  const map = first.map, plainMap = plain.map;
  assert.equal(second.map, map);
  assert.notEqual(map, plainMap);
  const shader = {
    uniforms: {},
    vertexShader: '#include <project_vertex>\n#include <clipping_planes_vertex>',
    fragmentShader: '#include <map_fragment>\n#include <emissivemap_fragment>',
  };
  second.onBeforeCompile(shader);
  assert.equal(shader.uniforms.uLandmarkNight, uNight);
  assert.deepEqual(shader.uniforms.uLisboaStoneTile.value, { x: 6.4, y: 3.12 });
  assert.match(shader.vertexShader, /landmarkPosition = instanceMatrix \* landmarkPosition/);
  assert.match(shader.fragmentShader, /textureGrad\(map, stoneUV, stoneDx, stoneDy\)/);
  assert.match(shader.fragmentShader, /vLisboaStoneFace\.z, vLisboaStoneFace\.z - 1\.0/);
  assert.notEqual(second.customProgramCacheKey(), plain.customProgramCacheKey?.());
  map.dispose();
  first.dispose();
  assert.ok(!atlasDisposals.includes(map));
  second.dispose();
  assert.equal(atlasDisposals.filter(x => x === map).length, 1);
  assert.ok(!atlasDisposals.includes(plainMap));
  plain.dispose();
  assert.equal(atlasDisposals.filter(x => x === plainMap).length, 1);
});
