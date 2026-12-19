import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

// Keep the existing paired ANGLE pipeline and prior proof directories intact.
// The control uses the same tier but omits only newly inferred estate content.
const cameras = JSON.parse(readFileSync(new URL('./estate-court-cameras.json', import.meta.url), 'utf8'));
const selected = process.argv.find(arg => arg.startsWith('--only='))?.slice(7);
const views = cameras.filter(view => !selected || view.name === selected);
assert.ok(views.length, 'No selected estate camera');

function patch(source, old, updated) {
  assert.ok(source.includes(old), 'Missing estate replay integration: ' + old);
  return source.replace(old, updated);
}

const hook = registerHooks({
  load(url, context, next) {
    if (!url.endsWith('tiers1-angle.mjs?estate-courts')) return next(url, context);
    let source = readFileSync(new URL(url), 'utf8');
    source = patch(source, "const followup = process.argv.includes('--tiers2');", 'const followup = true;');
    source = patch(source,
      'const folder = (followup ? \'tiers2/\' : \'tiers1/\') + quality;',
      "const folder = 'estate-courts/' + quality;");
    const cameraBlock = /const cameras = inspection \?[\s\S]*? : streetCameras;/;
    assert.match(source, cameraBlock);
    source = source.replace(cameraBlock, 'const cameras = ' + JSON.stringify(views) + ';');
    source = patch(source, "'./faro-street.js'", "'./estate-courts.js'");
    source = patch(source, "'./faro-street.js?tiers2-control'", "'./estate-courts.js?tiers2-control'");
    source = patch(source, "'/props/faro-street.js?tiers2-control'", "'/props/estate-courts.js?tiers2-control'");
    source = patch(source, 'export function faroStreetFurniture() { return []; }',
      'export function planEstateCourts() { return []; }');
    source = patch(source,
      "import { referenceGreenery, GREENERY_LEAF_FRAGMENT } from '../../client/landscape/greenery-mesh.js?tiers1-reference';",
      "import { GREENERY_LEAF_FRAGMENT } from '../../client/landscape/greenery-mesh.js';");
    source = patch(source,
      'candidate ? meshesFor(quality) : referenceGreenery(quality)', 'meshesFor(quality)');
    source = patch(source, 'program: candidate && [2, 8, 9].includes(i)', 'program: [2, 8, 9].includes(i)');
    source = patch(source,
      'The control uses accepted tiers1 foliage and omits the new Faro placements.',
      'Both arms use approved tiers2 foliage. The control omits the new estate courtyard placement pass.');
    return { format: 'module', shortCircuit: true, source };
  },
});
try {
  await import('./tiers1-angle.mjs?estate-courts');
} finally {
  hook.deregister();
}
