import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

// Reuse the native geometry, camera and paired timer already exercised by
// greenery-angle. The adapter changes the input layers, not the timer.
const quality = process.argv.find(arg => arg.startsWith('--quality='))?.slice(10) ?? 'high';
assert.ok(['high', 'ultra'].includes(quality), 'Use --quality=high or --quality=ultra');
const round = process.argv.find(arg => arg.startsWith('--set='))?.slice(6);
assert.ok(!round || ['43', '48', '49'].includes(round));
const rounds = round ? [round] : [43, 48, 49];
const mask = process.argv.find(arg => arg.startsWith('--only='))?.slice(7);
const followup = process.argv.includes('--tiers2');
const inspection = process.argv.includes('--inspection');
assert.ok(!inspection || followup, '--inspection is for the tiers2 Faro inset');
const focus = process.argv.includes('--focus') ?
  new Set(['porto-ramalde-facades-street', 'faro-alto-rodes-facades-street']) : null;
const streetCameras = rounds.flatMap(n => JSON.parse(readFileSync(new URL(
  '../../tools/qa/cameras/buildings-sample-r' + n + '.json', import.meta.url))))
  .filter(pose => pose.name.endsWith('-street') && (!mask || pose.name === mask) && (!focus || focus.has(pose.name)));
const cameras = inspection ? [{
  name: 'faro-avenida-hayward-inspection',
  lon: -7.924720487503684, lat: 37.02453635770469, h: 17.97499963760376,
  yaw: 1.6142472221864275, pitch: -.04, date: '2026-06-14', time: 11,
}] : streetCameras;
assert.ok(cameras.length);
const folder = (followup ? 'tiers2/' : 'tiers1/') + quality;
const method = 'ANGLE GPU timestamps for the static terrain, buildings, Props and Landscape scene. ' +
  (followup ? 'Both arms use the selected tier and scene bounds. The control uses accepted tiers1 foliage and omits the new Faro placements. ' :
    'Both arms use the selected tier placements and scene bounds. The control uses the previous mesh geometry. ') +
  'The replay omits dynamic Life, Decor, production shadows and post-processing.';

function patch(source, old, updated) {
  assert.ok(source.includes(old), 'Unrecognised native replay source: ' + old);
  return source.replace(old, updated);
}

const hook = registerHooks({
  resolve(specifier, context, next) {
    if (followup && context.parentURL?.endsWith('/props/build.js?tiers2-control') && specifier === './faro-street.js') {
      return next('./faro-street.js?tiers2-control', context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (followup && url.endsWith('/props/faro-street.js?tiers2-control')) {
      return { format: 'module', shortCircuit: true, source: 'export function faroStreetFurniture() { return []; }' };
    }
    if (followup && url.endsWith('/landscape/greenery-mesh.js?tiers1-reference')) {
      const source = readFileSync(new URL(url), 'utf8') + `
export function referenceGreenery(quality) {
  const detail = quality === 'ultra' ? 2 : 1;
  return GREENERY_MESHES.map((base, index) => index < 8 ? base :
    Float32Array.from([...base, ...foliageTips(index, detail)]));
}`;
      return { format: 'module', shortCircuit: true, source };
    }
    if (!url.endsWith('greenery-angle.mjs?tiers1')) return next(url, context);
    let source = readFileSync(new URL(url), 'utf8');
    source = patch(source, 'const baseline = process.argv.includes', `import { meshesFor, streetScene } from './tiers1-scene.mjs';
import { modelData } from '../../client/landscape/models.js';
import { vineyardModel } from '../../client/landscape/vineyard.js';
${followup ? `import { buildProps as controlProps } from '../../client/props/build.js?tiers2-control';
import { referenceGreenery, GREENERY_LEAF_FRAGMENT } from '../../client/landscape/greenery-mesh.js?tiers1-reference';` :
    'const controlProps = undefined;'}
const quality = ${JSON.stringify(quality)};
const baseline = process.argv.includes`);
    const cameraBlock = /const cameras = round4[\s\S]*?const directory =/;
    assert.match(source, cameraBlock);
    source = source.replace(cameraBlock, 'const cameras = ' + JSON.stringify(cameras) + '; const directory =');
    source = patch(source, "const round4 = process.argv.includes('--round4');", 'const round4 = true;');
    source = patch(source, "const folder = round4 ? 'greenery-r4' : round3 ? 'greenery-r3' : 'greenery-r2';",
      'const folder = ' + JSON.stringify(folder) + ';');
    source = patch(source, "function vegetation(pose, options = { rural: round3 || round4, clearance: round4, urban: round4 }) {",
      `function vegetation(pose, candidate) {
  const meshes = ${followup ? 'candidate ? meshesFor(quality) : referenceGreenery(quality)' : 'meshesFor(candidate ? quality : "medium")'};`);
    source = patch(source, "planGreenery(entries, pose, 'high', season, options)", 'planGreenery(entries, pose, quality, season)');
    source = patch(source, 'batch.length * GREENERY_TRIANGLES[i]', 'batch.length * meshes[i].length / 30');
    source = patch(source, 'mesh: GREENERY_MESHES[i]', 'mesh: meshes[i]');
    if (followup) {
      source = patch(source, "batches.push({ mesh: meshes[i], instances, program: 2 });",
        "batches.push({ mesh: meshes[i], instances, program: candidate && [2, 8, 9].includes(i) ? 3 : 2 });");
      source = patch(source, 'const poses = [];', `for (const stage of ['vert', 'frag']) {
    const file = 'greenery.' + stage + '.glsl';
    const shader = readFileSync(join(directory, file), 'utf8');
    const leaves = stage === 'vert' ? shader
      .replace('out float depth;', 'out float depth;\\nout vec4 grLeafSurface;')
      .replace('depth = view.z;', \`depth = view.z;
      grLeafSurface = vec4(position.xyz + aLandscapeInstance.y, float(aLandscapePart == 0.375));\`)
      : shader.replace('void main()', GREENERY_LEAF_FRAGMENT.replace('varying vec4', 'in vec4') + 'void main()')
        .replace('pigment * (0.78', 'pigment * grLeafShade(grLeafSurface) * (0.78');
    writeFileSync(join(directory, 'leaf-' + file), leaves);
  }
  const poses = [];`);
      source = patch(source, 'batch.Program == 2 ? "greenery" : ', 'batch.Program == 3 ? "leaf-greenery" : batch.Program == 2 ? "greenery" : ');
    }
    source = patch(source, 'const result = build(tile), data = result.data;', 'const result = build(tile, { detail: 1, quality }), data = result.data;');
    const oldScene = /    pose.scene = staticScene[\s\S]*?    harness.writePose/;
    assert.match(source, oldScene);
    source = source.replace(oldScene, `    const [beforeScene, afterScene, propCounts] = streetScene(pose, quality,
      t => after.forestPropFilter(after.build(t).data), controlProps);
    const { batches: previous, ...before } = vegetation(pose, false);
    const { batches, ...metrics } = vegetation(pose, true);
    pose.scenePair = [[...beforeScene, ...previous], [...afterScene, ...batches]];
    const countTriangles = group => group.reduce((n, batch) => n + batch.mesh.length / 30 * batch.instances.length / 25, 0);
    const scatter = [];
    stats.set(pose.name, { ...metrics, before, staticDraws: pose.scenePair.map(b => b.length),
      staticTriangles: pose.scenePair.map(countTriangles), terrainDraws: pose.tiles.length, scatter,
      ...(controlProps && { propCounts }) });
    const planScatter = (tiles, eye, _, models) => {
      const plan = after.planScatter(tiles, eye, quality, models);
      scatter.push({ draws: plan.draws, triangles: plan.triangles, walls: plan.groups[MODEL.WALL_NEAR].length });
      return plan;
    };
    const base = { ...after, planScatter };
    const candidate = { ...base, modelData: () => [...modelData(quality), vineyardModel()] };
    harness.writePose`);
    source = patch(source, 'harness.writePose(directory, pose, [after, after]);',
      `harness.writePose(directory, pose, [${followup ? 'candidate' : 'base'}, candidate]);`);
    source = patch(source, 'for (const camera of cameras.filter(c => !only || c.name === only))', 'for (const camera of cameras)');
    source = patch(source, 'if (!only) {', '{');
    source = patch(source, "if (!only) writeFileSync(join(output, (baseline ? 'baseline' : 'comparison') + '.json'),",
      `writeFileSync(join(output, ${JSON.stringify((mask ?? (inspection ? 'inspection' : focus ? 'focus' : round ? 'r' + round : 'all')) + '.json')}),`);
    source = patch(source, 'JSON.stringify({ resolution: [2560, 1440], report:', `JSON.stringify({
      method: ${JSON.stringify(method)}, quality, resolution: [2560, 1440], report:`);
    return { format: 'module', shortCircuit: true, source };
  },
});
try {
  await import('./greenery-angle.mjs?tiers1');
} finally {
  hook.deregister();
}
