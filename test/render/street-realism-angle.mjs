// Compare identical live worker meshes through the installed ANGLE replay.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const entry = new URL('../buildings/roofscape-readback.mjs', import.meta.url);
const cameraDir = new URL('../../tools/qa/cameras/', import.meta.url);
const round2 = process.argv.includes('--round2');
const round3 = process.argv.includes('--round3');
const poses = file => JSON.parse(readFileSync(new URL(file+'.json', cameraDir)));
const from = (file, names) => names.map(name => poses(file).find(camera => camera.name === name));
const shots = round3 ? from('buildings-sample-r43',['odivelas-facades-street']) : round2 ? [
  {...from('polish-w340-r18',['metro-odivelas-street'])[0],name:'amorosa-street'},
  ...from('buildings-sample-r43',['odivelas-facades-street','porto-ramalde-facades-street']),
] : [
  ...from('buildings-sample-r43',['amadora-rua-macau-facades-street','odivelas-facades-street']),
  ...from('buildings-sample-r44',['viseu-marzovelos-street','beja-25-abril-street']),
  ...from('buildings-sample-r45',['leiria-quinta-santo-antonio-street','braga-picoto-street']),
];
assert.ok(shots.every(camera => Number.isFinite(camera?.h)));

function replace(source, anchor, text) {
  assert.ok(source.includes(anchor), 'Replay hook missing ' + anchor);
  return source.replace(anchor, text);
}
const hook = registerHooks({
  load(url, context, next) {
    if (url !== entry.href) return next(url, context);
    let source = readFileSync(entry,'utf8');
    source = "import { applyWindowDepth } from '../../client/render/window-depth.js';\n"+
      "import { applyWindowDepth as round1Window } from '../render/window-depth-r1.mjs';\n"+
      "import { applyWindowDepth as round2Window } from '../render/window-depth-r2.mjs';\n"+source;
    source = replace(source, /const surfaceProofDirectory = [\s\S]*?;(?=\r?\nconst round34)/.exec(source)[0],
      "const surfaceProofDirectory = '../render/street-realism/" + (round3 ? "round3-native" : round2 ? "round2" : "angle") + "';");
    source = replace(source, "    const townCameras = round39 ? [",
      "    const townCameras = round39 ? "+JSON.stringify(shots)+" : false ? [");
    const prepare = 'function prepareShaders(directory, compile, audit = false, diagnostic, anisotropy) {';
    source = replace(source, prepare,
      'builds.baseline = builds.candidate;\nshaders.baseline = context => shaders.candidate(context);\n'+prepare);
    const depth = round3
      ? 'assert.ok((compile === shaders.candidate ? applyWindowDepth : round2Window)(shader));'
      : round2 ? 'assert.ok((compile === shaders.candidate ? round2Window : round1Window)(shader));'
      : 'if (compile === shaders.candidate) assert.ok(round1Window(shader));';
    source = replace(source,'    materials[key].onBeforeCompile?.(shader);',
      "    materials[key].onBeforeCompile?.(shader);\n    if (key === 'bld.facade') { "+depth+" }");
    source = replace(source,"      .replace('mat3(viewMatrix)*uBldSunDir', 'normalize(uCaptureSun)');",
      "      .replaceAll('mat3(viewMatrix)*uBldSunDir', 'normalize(uCaptureSun)');");
    if (round2 || round3) source = replace(source, '  const split = a.readInt32LE();',
      "  assert.ok(a.equals(b), 'The comparison must use identical geometry');\n  const split = a.readInt32LE();");
    if (round3) source = replace(source, '    const before = read(\'baseline\', name);', [
      "    const keyProbe = [[96,252],[196,283],[228,414],[319,424],[540,348],[655,415]];",
      "    const before = read('baseline', name);",
      "    const after = read('candidate', name);",
      "    const pixels = keyProbe.map(([x,y])=>{ const i=pixel(x,y); return {x,y,surface:before[i+3],baseline:[...before.subarray(i,i+3)],candidate:[...after.subarray(i,i+3)]}; });",
      "    writeRound38Report('material-probe',{[name]:pixels});",
    ].join('\n'));
    return { format:'module', source, shortCircuit:true };
  },
});
process.argv = [process.execPath,fileURLToPath(entry),'HEAD','--round39','--regional-casings','--live-roofs','--720p',
  '--profile','--proof','--polish',shots.map((_, index)=>index).join(',')];
try { await import(entry.href); }
finally { hook.deregister(); }
