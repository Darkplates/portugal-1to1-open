// Select an approach per facade from the same before and after CPU replay.
import { readFileSync, writeFileSync } from 'node:fs';

const read = path => readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
const rows = path => new Map(read(path).trim().split(/\r?\n/).map(line => {
  const row = JSON.parse(line);
  return [row.name, row];
}));
const locality = 'repair zone ';
const [cameraPath, beforePath, afterPath, cameraOut, checksOut] = process.argv.slice(2);
if (![cameraPath, beforePath, afterPath, cameraOut, checksOut].every(Boolean)) {
  throw new Error('Provide candidates, before replay, after replay, camera output and evidence output');
}
const original = rows(beforePath), updated = rows(afterPath);
const best = new Map();
for (const camera of JSON.parse(read(cameraPath))) {
  const a = original.get(camera.name), b = updated.get(camera.name);
  if (!a || !b || b.badPose || !b.centreLayer?.startsWith(locality) || b.repairPixels < 100) continue;
  const labels = new Set([...Object.keys(a.visible), ...Object.keys(b.visible)]);
  const changed = [...labels].filter(label => label.startsWith(locality)).reduce(
    (sum, label) => sum + Math.abs((a.visible[label] ?? 0) - (b.visible[label] ?? 0)), 0,
  );
  if (!changed) continue;
  const id = camera.name.replace(/-candidate-\d+$/, '');
  const score = changed + Math.min(b.repairPixels, 7000) * .03;
  if (score > (best.get(id)?.score ?? 0)) best.set(id, { score, changed, camera, before: a, after: b });
}
const selection = [...best.values()].map(({ changed, camera, before, after }) => {
  const name = camera.name.replace(/-candidate-\d+$/, '-approach');
  return {
    camera: { ...camera, name },
    proof: {
      name, h: after.h, distanceM: after.distanceToTarget, centre: after.centreLayer,
      visibleNearTargetBefore: before.repairPixels, visibleNearTargetAfter: after.repairPixels,
      labelCountDifference: changed, skyBelowBefore: before.repairAboveSky, skyBelowAfter: after.repairAboveSky,
    },
  };
});
const ids = new Set(JSON.parse(read(cameraPath)).map(camera => camera.name.replace(/-candidate-\d+$/, '')));
if (selection.length !== ids.size) {
  throw new Error('Missing visible changed facade for ' + [...ids].filter(id => !best.has(id)).join(', '));
}
writeFileSync(cameraOut, JSON.stringify(selection.map(row => row.camera), null, 2) + '\n');
writeFileSync(checksOut, JSON.stringify({ width: 320, height: 180, views: selection.map(row => row.proof) }, null, 2) + '\n');
