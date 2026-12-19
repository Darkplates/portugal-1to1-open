import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { CLIFF_ROCK, cliffColor, createCliffMaterial } from '../../client/landscape/cliff-lithology.js';
import { fitSurveyShelf } from '../../client/landscape/cliff-relief.js';
import { project } from '../../shared/geo.js';
import { hitHeadland, loadHeadland, renderMeshes, sampleNormal, shoreNormals } from './headland-audit.mjs';

const noTiles = !existsSync(new URL('../../data/tiles-v10/manifest.json', import.meta.url)) && 'v10 tiles are unavailable';
const [sagres, espichel] = JSON.parse(readFileSync(new URL('./island-artefacts-round2-cameras.json', import.meta.url)));
const [capelinhos] = JSON.parse(readFileSync(new URL('./island-artefacts-cameras.json', import.meta.url)));

test('the Sagres rim joins the inland plateau without a second cut on the rendered terrain', { skip: noTiles }, async t => {
  const scene = await loadHeadland(sagres, 2);
  const meshes = new Map([...scene.tiles].map(([key, entry]) => [key, renderMeshes(entry)]));
  const sections = shoreNormals(scene, -8.9476, 37.00432, 37.00618);
  assert.equal(sections.length, 20);
  let worst = 0;
  for (const section of sections) {
    const heights = Array.from({ length: 41 }, (_, i) => sampleNormal(scene, meshes, section, 12 + i, -3).height);
    assert.ok(heights[0] > 4 && heights.at(-1) >= 18, 'The shoulder spans the maritime face and plateau');
    for (const [i, h] of heights.entries()) {
      const shoulder = Math.min(Math.max(...heights.slice(0, i + 1)), Math.max(...heights.slice(i)));
      worst = Math.max(worst, shoulder - h);
    }
  }
  assert.ok(worst < 0.6, `Maximum intervening depression ${worst.toFixed(2)} m`);
  t.diagnostic(`Largest depression ${worst.toFixed(2)} m in ${20 * 41} surface probes`);
});

test('the former Espichel ramp traces match Ground before and after the Landscape patch and stay below datum (W291)', { skip: noTiles }, async t => {
  const scene = await loadHeadland(espichel, 2);
  const traces = [[195, 483], [210, 480], [225, 477], [240, 473], [255, 469], [270, 467], [285, 463],
    [300, 462], [315, 458], [330, 455], [270, 455], [285, 453]];
  const native = hitHeadland(scene, traces, false);
  const mounted = hitHeadland(scene, traces);
  assert.deepEqual(mounted, native);
  // W291 cuts rock platforms at mean sea level: these probes no longer meet an emergent ramp.
  assert.ok(mounted.every(({ h, key }) => key === 'sea' && Math.abs(h) < 0.05));
  const deeper = [[300, 514], [315, 510], [330, 505], [345, 499], [360, 494]];
  const submerged = hitHeadland(scene, deeper, true, -3);
  assert.deepEqual(submerged, hitHeadland(scene, deeper, false, -3));
  assert.ok(submerged.every(({ h, key }) => (key === 'gnd.terrain' || key === 'sea') && h < -1.5));
  t.diagnostic(`${mounted.length} former ramp probes and ${submerged.length} submerged terrain probes`);
});

test('Espichel removes the coherent vertex pigment at constant elevation and retains filtered limestone detail', () => {
  const stone = CLIFF_ROCK.LIMESTONE, z = 138500;
  const [east] = project(0, -9.22203, 38.41398);
  const pigments = (origin, rock) => Array.from({ length: 129 }, (_, i) => {
    const rgb = [];
    cliffColor(rock, origin + 2 * i, 40, z, rgb, 0);
    return rgb[1];
  });
  const residual = values => Math.max(...values) - Math.min(...values);
  assert.ok(residual(pigments(east, stone)) < 1e-12);
  assert.ok(residual(pigments(east - 4000, stone)) > 0.25);
  assert.ok(residual(pigments(east, CLIFF_ROCK.SANDSTONE)) > 0.25);
  const THREE = { MeshStandardMaterial: class { constructor(options) { Object.assign(this, options); } } };
  const material = createCliffMaterial({ THREE }, stone);
  const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <color_fragment>' };
  material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /lsEspichelTone\(p, dx, dy\)/);
  assert.match(shader.fragmentShader, /abs\(dx\) \+ abs\(dy\)/);
  assert.match(shader.fragmentShader, /lsCliffNoise\(p\.xz \* 0\.12/);
});

test('Capelinhos uses the DEM at the remaining sliver while basalt still cuts true scarps', { skip: noTiles }, async () => {
  const scene = await loadHeadland(capelinhos, 1);
  const rays = hitHeadland(scene, [[451, 493], [465, 481], [477, 470], [490, 455], [501, 433]]);
  assert.ok(rays.every(({ key, h }) => key === 'gnd.terrain' && h > 23 && h < 30));
  const profile = { id: 'coastal', rock: CLIFF_ROCK.BASALT, shelf: true, weight: 1, cross: 0,
    crest: 120, toe: 80, nx: 1, nz: 0 };
  for (const [grade, expected] of [[0.98, 0], [1.50, 1]]) {
    const fit = fitSurveyShelf({ ...profile }, 64, 64, 512, 4, x => 100 + (x - 64) * grade);
    assert.equal(fit.weight, expected);
  }
});
