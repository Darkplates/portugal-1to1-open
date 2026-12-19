import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { MAT, STYLE } from '../../shared/enums.js';
import { limeShadowGLSL, limeShadowLights } from '../../client/buildings/lime-shadow.js';

// Use the render module's ANGLE depth pass, cascade setup, and executable.
// Both sides draw the same v10 triangles with the W229 cascade configuration.
const runner = new URL('../../client/render/shadow-profile.mjs', import.meta.url);
const replace = (source, before, after) => {
  assert.ok(source.includes(before), 'The shadow replay integration changed');
  return source.replace(before, () => after);
};
const controls = ['baixa-noon', 'alfama-golden', 'boavista'];
const metrics = (bytes, crop, lit = true) => {
  const [x0, y0, x1, y1] = crop;
  const cols = [];
  for (let x = x0; x < x1; x++) {
    let total = 0;
    for (let y = y0; y < y1; y++) {
      const i = 4 * (x + (719 - y) * 1280);
      assert.ok(bytes[i + 3] === 127 || bytes[i + 3] === 128, 'Crop must contain only building geometry');
      total += lit ? bytes[i] : bytes[i + 1];
    }
    cols.push(total / (y1 - y0));
  }
  const mean = cols.reduce((sum, value) => sum + value, 0) / cols.length;
  return Math.sqrt(cols.reduce((sum, value) => sum + (value - mean) ** 2, 0) / cols.length);
};
globalThis.w255LimeReadback = (shot, before, after) => {
  if (controls.includes(shot.name)) return assert.deepEqual(after, before, shot.name);
  const crops = shot.name === 'serpa-eye'
    ? [[1060, 251, 1165, 274], [1180, 210, 1240, 239]]
    : [[816, 315, 857, 413]];
  for (const crop of crops) {
    const base = metrics(before, crop), next = metrics(after, crop);
    const plasterOnlySd = [metrics(before, crop, false), metrics(after, crop, false)];
    assert.ok(plasterOnlySd[0] > 0);
    assert.equal(plasterOnlySd[0], plasterOnlySd[1]);
    console.log(JSON.stringify({ camera: shot.name, crop, columnLumaSd: [base, next],
      reduction: 1 - next / base, plasterOnlySd }));
    assert.ok(base >= 1 && next <= base * 0.4, 'Column luma variation should drop by at least 60%');
  }
  if (shot.name === 'barrancos-eye') {
    const crop = [1040, 218, 1080, 244];
    const closePlaster = [metrics(before, crop, false), metrics(after, crop, false)];
    assert.ok(closePlaster[0] > 0);
    assert.equal(closePlaster[0], closePlaster[1]);
    console.log(JSON.stringify({ camera: shot.name, crop, closePlaster }));
  }
};

const hook = registerHooks({
  load(url, context, next) {
    if (url !== runner.href) return next(url, context);
    let source = readFileSync(runner, 'utf8');
    let filter = source.slice(source.indexOf('function compiledFilter('), source.indexOf('// RGBA8 orthographic depth'));
    filter = replace(filter, 'compiledFilter(Shadows)', 'compiledFilter(Shadows, lime = false)');
    filter = replace(filter, 'void main() {', `
      \${lime ? \`uniform vec4 vBldIdentity;
        const vec4 vBldSurface = vec4(${MAT.PLASTER}.0);
        ${limeShadowGLSL}\` : ''}
      void main() {
    `);
    filter = replace(filter, 'Light directLight = Light(w13SunView, vec3(1));',
      'vec3 normal = geometryNormal;\n      Light directLight = Light(w13SunView, vec3(1));');
    filter = replace(filter, '#include <lights_fragment_begin>', `\${lime ? ${JSON.stringify(limeShadowLights)} : '#include <lights_fragment_begin>'}`);
    source = replace(source, source.slice(source.indexOf('function compiledFilter('), source.indexOf('// RGBA8 orthographic depth')), filter);
    source = replace(source, "mkdtempSync(join(here, '.shadow-profile-'))",
      "mkdtempSync(join((await import('node:os')).tmpdir(), 'w255-shadow-'))");
    const previous = source.slice(source.indexOf('    const source = execFileSync', source.indexOf('  if (street) {')),
      source.indexOf('  if (city) {', source.indexOf('  if (street) {')));
    source = replace(source, previous, `
      for (const label of ['Before', 'Current']) {
        pairs['street' + label] = [geometryVertex,
          output + sceneFragment + 'in vec3 localPoint; uniform bool streetReceiver;\\n' +
          compiledFilter(CascadedShadows, label === 'Current')
            .replace(shadedSurface, \`
              float plaster = 0.745 + 0.018 * sin(dot(localPoint, vec3(1.59, 0.0, -0.43))) * sin(localPoint.y * 2.71);
              float linear = plaster * (0.25 + 2.3 * facing * visibleSun);
              float luma = 1.055 * pow(linear, 1.0 / 2.4) - 0.055;
              fragColor = vec4(luma, plaster, visibleSun, streetReceiver ? 1.0 : 0.5);
            \`)];
      }
    }
`);
    source = replace(source, "const streetCameras = ['moura-eye', 'castelo-de-vide-eye', 'marvao-eye'];",
      "const streetCameras = ['serpa-eye', 'barrancos-eye'];");
    source = replace(source, "    loadCameras('wave30-characters.json').find(shot => shot.name === 'rossio-crowd-close-shadows'),", '');
    source = replace(source, "['baixa-noon', 'ribeira-bridge'].includes(shot.name)", `${JSON.stringify(controls)}.includes(shot.name)`);
    source = replace(source, "    const { origin, groundHeight, sun, casters, ground } = streetGeometry(shot);",
      "    if (shot.name === 'barrancos-eye') shot.yaw = 0.870;\n    const { origin, groundHeight, sun, casters, ground } = streetGeometry(shot);");
    source = replace(source, 'const before = cameraRig(pose, origin, sun);', 'const before = cameraRig(pose, origin, sun, PRESETS.high, groundHeight);');
    source = replace(source, "config(name + '-Current.txt', current);", `
      config(name + '-Current.txt', { ...current, vBldIdentity: [${JSON.stringify(controls)}.includes(shot.name)
        ? ${STYLE.LISBOA_BAIXA_CHIADO} : ${STYLE.ALENTEJO_WHITE}, 0, 0, 0] });
    `);
    source = replace(source, '    const edge = streetEdges[shot.name];',
      '    globalThis.w255LimeReadback(shot, before, current);\n    const edge = streetEdges[shot.name];');
    return { format: 'module', source, shortCircuit: true };
  },
});
process.argv.push('--street');
try {
  await import(runner.href);
} finally {
  hook.deregister();
  delete globalThis.w255LimeReadback;
}
