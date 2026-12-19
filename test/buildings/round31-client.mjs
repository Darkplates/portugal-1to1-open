import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { SETTINGS_KEY } from '../../client/engine/settings.js';
import { createGameServer } from '../../server/server.mjs';
import { findBrowser, startBrowser } from '../../tools/qa/browser.mjs';
import { round26Cameras, surfaceScene } from './round26-scene.mjs';
import { revealViews } from './round31-worker.mjs';

function installWorkerProbe(target) {
  const NativeWorker = globalThis.Worker;
  globalThis.revealWorker = [];
  globalThis.Worker = class extends NativeWorker {
    constructor(url, options) {
      super(url, options);
      if (!String(url).endsWith('/workers/tile-worker.js')) return;
      const requests = new Map();
      const post = this.postMessage.bind(this);
      this.postMessage = (message, ...args) => {
        if (message.type === 'load' && message.request.key === target.key)
          requests.set(message.id, message.request);
        return post(message, ...args);
      };
      this.addEventListener('message', ({data}) => {
        const request = requests.get(data.id);
        if (!request || data.type !== 'tile') return;
        requests.delete(data.id);
        const meshes = data.payload.meshes.filter(mesh => mesh.key.startsWith('bld.'));
        let backs = 0, solids = 0, nearest = Infinity, visible = 0;
        for (const mesh of meshes) {
          if (mesh.key !== 'bld.facade') continue;
          for (let i=0;i<mesh.indices.length;i+=3) {
            const v=mesh.indices[i], code=mesh.attrs.aAppearance.array[v*4];
            if (code&32768) solids++;
            if (!(code&16384)) continue;
            backs++;
            const [x,y,z]=mesh.positions.subarray(v*3,v*3+3);
            const dx=x+target.originX-target.e, dz=z+target.n-target.originY;
            const forward=-Math.sin(target.yaw)*dx-Math.cos(target.yaw)*dz;
            const horizontal=Math.cos(target.yaw)*dx-Math.sin(target.yaw)*dz;
            if (forward<0 || Math.abs(horizontal)>forward*1.18 ||
                mesh.normals[v*3]*dx+mesh.normals[v*3+2]*dz>=0) continue;
            const metres=Math.hypot(dx,y-target.h,dz);
            if (metres<=15) visible++;
            nearest=Math.min(nearest,metres);
          }
        }
        revealWorker.push({ key:request.key, level:request.level, quality:request.quality,
          distance:request.distance, facadeEye:request.facadeEye??null, backs, solids, visible,
          nearest:Number.isFinite(nearest)?+nearest.toFixed(2):null,
          triangles:meshes.reduce((sum,m)=>sum+m.indices.length/3,0),
          vertices:meshes.reduce((sum,m)=>sum+m.positions.length/3,0) });
      });
    }
  };
}
async function capture(browser, base, camera) {
  const {e,n,owner,pose}=surfaceScene(camera);
  const target={...pose,e,n,originX:owner.originX,originY:owner.originY,key:`${owner.zone}/0/${owner.x}/${owner.y}`};
  const {targetId}=await browser.client.send('Target.createTarget',{url:'about:blank'});
  try {
    const {sessionId}=await browser.client.send('Target.attachToTarget',{targetId,flatten:true});
    const send=(method,params={},timeout=90000)=>browser.client.send(method,params,{sessionId,timeout});
    async function evaluate(expression) {
      const {result,exceptionDetails}=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description??exceptionDetails.text);
      return result.value;
    }
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`
      if (location.origin === ${JSON.stringify(new URL(base).origin)}) {
        localStorage.setItem(${JSON.stringify(SETTINGS_KEY)},${JSON.stringify(JSON.stringify({quality:'high',renderScale:1,fov:67,muted:true,hour:12,timeScale:0,weather:'clear_nortada'}))});
        (${installWorkerProbe})(${JSON.stringify(target)});
      }`});
    await send('Page.navigate',{url:base});
    for (let i=0;i<120;i++) {
      if (await evaluate('typeof window.__game?.teleport === "function"')) break;
      await delay(500);
    }
    const result=await evaluate(`(async () => {
      const g=__game, p=${JSON.stringify(pose)};
      if (!await g.teleport(p.lat,p.lon,{exact:true,mode:'fly',h:p.h})) throw Error('Teleport rejected');
      g.setTime(p.time);
      Object.assign(g.player,{mode:'fly',h:p.h,yaw:p.yaw,pitch:p.pitch});
      for (let i=0;i<1200;i++) {
        g.step(1,0);
        const active=[...g.world.adapter.visibleTiles()].some(tile=>tile.key===${JSON.stringify(target.key)} && !tile.baseOnly);
        if (active && revealWorker.length && !g.world.pool.queued) {
          for (const node of document.querySelectorAll('.overlay,#player-labels')) node.hidden=true;
          g.step(1,0);
          const gl=document.querySelector('#viewport > canvas')?.getContext('webgl2');
          if (!gl || gl.isContextLost()) throw Error('No live WebGL2 context');
          return revealWorker.at(-1);
        }
        await new Promise(resolve=>setTimeout(resolve,30));
      }
      throw Error('Target tile did not activate: '+JSON.stringify(revealWorker));
    })()`);
    const {data}=await send('Page.captureScreenshot',{format:'png',fromSurface:true});
    return {result:{name:camera.name,...result},png:Buffer.from(data,'base64')};
  } finally { await browser.client.send('Target.closeTarget',{targetId}); }
}

if (import.meta.main) {
  const folder=new URL('./r31/',import.meta.url);
  mkdirSync(folder,{recursive:true});
  const tag=process.argv[2]??'R31';
  const game=await createGameServer({tiles:['data/tiles-v10']});
  game.server.listen(0,'127.0.0.1');
  await once(game.server,'listening');
  let browser;
  try {
    browser=await startBrowser(await findBrowser());
    const report=[];
    for (const name of revealViews) {
      const {result,png}=await capture(browser,`http://127.0.0.1:${game.server.address().port}/`,round26Cameras.find(p=>p.name===name));
      report.push(result);
      console.log(JSON.stringify(result));
      writeFileSync(new URL(`${tag}-${name}.png`,folder),png);
    }
    writeFileSync(new URL(`client-${tag}.json`,folder),JSON.stringify(report,null,2)+'\n');
  } catch (error) {
    const report={message:error.message,phase:error.diagnostics?.phase,profile:tag};
    writeFileSync(new URL(`client-${tag}-failure.json`,folder),JSON.stringify(report,null,2)+'\n');
    throw error;
  } finally {
    try { await browser?.close(); } finally { await game.close(); }
  }
}
