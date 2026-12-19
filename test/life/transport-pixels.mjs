import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { registerHooks } from 'node:module';
import { THREE } from './three.mjs';
import { LifeModels } from '../../client/life/models.js';

import { carPaint } from '../../client/props/vehicle-fleet.js';
import { movingPaint } from '../../client/life/traffic-finish.js';

const traffic = process.argv.includes('--r5');
if ((traffic || process.argv.includes('--r4')) && !process.env.W358_SNAPSHOT) {
  throw Error('Round 4 and 5 comparisons require W358_SNAPSHOT pointing at the saved round 3 meshes.');
}

const hook = registerHooks({
  load(url, ctx, next) {
    const path = url.match(/life\/(models|fishing-geometry|marina-geometry)\.js\?before$/);
    if (!path) return next(url, ctx);
    // An explicitly supplied local snapshot allows comparisons between
    // uncommitted rounds. The default remains the original git baseline.
    const snapshot = process.env.W358_SNAPSHOT;
    const original = snapshot ? readFileSync(join(snapshot,path[1]+'.js'),'utf8') :
      execFileSync('git',['show','d885414:client/life/'+path[1]+'.js'],{encoding:'utf8'});
    const source = original.replace("'./fishing-geometry.js'", "'./fishing-geometry.js?before'");
    return { format:'module', source:snapshot && process.argv.includes('--r4')
      ? source.replace("'./marina-geometry.js'","'./marina-geometry.js?before'") : source, shortCircuit:true };
  },
});
const { LifeModels: Previous } = await import('../../client/life/models.js?before');
hook.deregister();
export const baseline = new Previous({ THREE, scene:new THREE.Group() });

export function priorModel(name) {
  return ({intercityCab:'alfaCab',intercityCoach:'alfaCoach',expressBus:'bus',regionalBus:'bus',
    riverCruise:'rabelo',compactTuk:'motorbike'})[name] ?? name;
}

import { render } from './transport-raster.mjs';
export { render };

if (import.meta.main) {
  const current = new LifeModels({ THREE, scene:new THREE.Group() });
  for (const name of traffic ? ['ferry','catamaran','taxiGreen','taxiBeige','patrol','hatchback','van'] : process.argv.includes('--r4') ? [
    'alfaCab','alfaCoach','intercityCab','intercityCoach','metroPortoCab','metroPortoCoach','dieselCab','dieselCoach',
    'expressBus','regionalBus','tukTuk','compactTuk','rabelo','riverCruise','marinaYacht','marinaCruiser','marinaTender',
  ] : ['motorbike','bus','busStcp','tram','portoTram','articulatedCab','articulatedCoach',
    'emuLisbonCab','emuPortoCab','metroLisbonCab','metroPortoCab','alfaCab','dieselCab','moliceiro','ferry','catamaran','xavega','xavega@far','bote']) {
    const previous = name==='patrol' ? 'saloon' : priorModel(name);
    const old = baseline.batch(previous), next = current.batch(name);
    const car = traffic && !/ferry|catamaran/.test(name);
    function paint(batch,d,hex) {
      const {mesh}=batch;
      if (!car) return render(mesh,d,y);
      const attributes=mesh.geometry.attributes;
      attributes.lifeTint=attributes.aPaint;
      return render(mesh,d,.84,undefined,new THREE.Color(hex).toArray());
    }
    const y = /motorbike|tukTuk|compactTuk|marina/.test(name) ? .85 : name==='moliceiro' ? .58 : /ferry|catamaran/.test(name) ? 2.8 : 1.8;
    console.log(name,old.triangles,next.triangles,...[10,20,50,200].map(d=>{
      const a=paint(old,d,carPaint(11,previous)), b=paint(next,d,movingPaint(11,name));
      let union=0, changed=0;
      for(let j=0;j<a.length;j++) {
        if(a[j] || b[j]) union++;
        if(a[j]!==b[j]) changed++;
      }
      return changed+'/'+union+' ('+(100*changed/union).toFixed(2)+'%)';
    }));
  }
  current.dispose();
  baseline.dispose();
}
