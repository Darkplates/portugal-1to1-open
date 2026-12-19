// Compare the same streamed street cameras at a fixed render preset.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { captureShots } from '../../tools/qa/capture.mjs';
import { findBrowser, startBrowser } from '../../tools/qa/browser.mjs';
import { decodePng, encodePng } from '../../tools/qa/png.mjs';
import { createGameServer } from '../../server/server.mjs';

const [phase, quality = 'high'] = process.argv.slice(2);
if (!['before', 'after', 'round3-before', 'round3-after'].includes(phase) || !['medium', 'high'].includes(quality))
  throw Error('Usage: node test/render/street-realism-capture.mjs <before|after> [high|medium]');
const review = phase.startsWith('round3-');
// The two architect crops share this exact v10 camera.
const names = review ? [['r43','odivelas-facades-street']] : [
  ['r43','amadora-rua-macau-facades-street','odivelas-facades-street'],
  ['r44','viseu-marzovelos-street','beja-25-abril-street'],
  ['r45','leiria-quinta-santo-antonio-street','braga-picoto-street'],
];
const shots = [];
for (const [file, ...ids] of names) {
  const batch = JSON.parse(await readFile('tools/qa/cameras/buildings-sample-'+file+'.json'));
  for (const id of ids) {
    const shot = batch.find(s => s.name === id);
    if (!shot) throw Error('Missing capture ' + id);
    shots.push({ ...shot, wait: 50 });
  }
}
const out = 'test/render/street-realism/'+phase+'-'+quality;
await mkdir(out, { recursive:true });
const game = await createGameServer({tiles:[review ? 'data/tiles-v10' : 'data/tiles-v11']});
await new Promise((resolve,reject) => game.server.once('error',reject).listen(0,'127.0.0.1',resolve));
// Native pixel coordinates for the two pieces of the architect's v10 view.
const crops = {amorosa:[0,0,490,540], 'odivelas-white':[433,203,626,512]};
const measurements = [];
let shotIndex = 0;
try {
  const base = 'http://127.0.0.1:' + game.server.address().port;
  const result = await captureShots(base, shots, out, {
    regression: true,
    onResult(result) {
      shotIndex++;
      console.log(result);
    },
    async openBrowser() {
      const browser = await startBrowser(await findBrowser());
      return {
        close: () => browser.close(),
        client: { async send(method, parameters, options) {
          if (method === 'Page.addScriptToEvaluateOnNewDocument' && quality !== 'high') {
            parameters = { ...parameters, source: parameters.source.replaceAll('high', quality) };
          }
          if (review && method === 'Page.addScriptToEvaluateOnNewDocument') {
            parameters = { ...parameters, source: parameters.source + `
              if (window.top === window) {
                const proto = WebGL2RenderingContext.prototype;
                const shaderSource = proto.shaderSource;
                const attachShader = proto.attachShader;
                const useProgram = proto.useProgram;
                const windowShaders = new WeakSet(), facadePrograms = new WeakSet();
                window.__windowDepthDraws = 0;
                proto.shaderSource = function(shader, source) {
                  if (source.includes('BldSurface renderWindowDepth(')) windowShaders.add(shader);
                  return shaderSource.call(this, shader, source);
                };
                proto.attachShader = function(program, shader) {
                  if (windowShaders.has(shader)) facadePrograms.add(program);
                  return attachShader.call(this, program, shader);
                };
                proto.useProgram = function(program) {
                  if (facadePrograms.has(program)) window.__windowDepthDraws++;
                  return useProgram.call(this, program);
                };
              }
            ` };
          }
          if (method === 'Page.captureScreenshot') {
            const response = await browser.client.send('Runtime.evaluate', { awaitPromise:true, returnByValue:true,
              expression:`(async () => {
                const g = __game, render = g.plugins.find(p => p.id === 'render');
                for (let i=0;i<36;i++) {
                  g.step(1,0);
                  await new Promise(resolve=>requestAnimationFrame(resolve));
                }
                const gl = document.querySelector('#viewport > canvas').getContext('webgl2');
                const info = gl.getExtension('WEBGL_debug_renderer_info');
                const materials = [];
                if (${review}) {
                  const {Raycaster, Vector2} = await import('three');
                  const ray = new Raycaster();
                  const roots = [...g.world.adapter.visibleTiles()].map(tile => tile.node).filter(Boolean);
                  for (const [x,y] of [[96,252],[196,283],[228,414],[319,424],[540,348],[655,415]]) {
                    ray.setFromCamera(new Vector2(2*x/1280-1, 1-2*y/720), g.camera);
                    const hit = ray.intersectObjects(roots,true).find(({object}) => object.material?.name?.startsWith('bld.'));
                    materials.push({x,y,key:hit?.object.material.name,program:hit?.object.material.customProgramCacheKey?.()});
                  }
                }
                return { ...render.selftest(), gpu:gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
                  materials, windowDepthProgramsUsed:window.__windowDepthDraws };
              })()`,
            }, options);
            measurements.push({ name:shots[shotIndex].name, ...response.result?.value,
              error:response.exceptionDetails?.exception?.description });
          }
          return browser.client.send(method, parameters, options);
        } },
      };
    },
  });
  await writeFile(out+'/results.json', JSON.stringify({ ...result, measurements }, null, 2)+'\n');
  if (review && result.results[0]?.ok) {
    const source = decodePng(await readFile(out+'/'+result.results[0].file));
    for (const [name,[x,y,width,height]] of Object.entries(crops)) {
      if (x + width > source.width || y + height > source.height) throw Error('Crop outside native frame');
      const rgba = Buffer.alloc(width*height*4);
      for (let row=0; row<height; row++) {
        const first=4*((row+y)*source.width+x);
        rgba.set(source.rgba.subarray(first,first+width*4),row*width*4);
      }
      await writeFile(out+'/'+name+'-100.png', encodePng({width,height,rgba}));
    }
  }
  if (result.startupError || result.cleanupError || result.results.some(s=>!s.ok)) {
    console.error(result.startupError ?? result.cleanupError ?? 'Capture failed');
    process.exitCode = 1;
  }
} finally {
  await game.close();
}
