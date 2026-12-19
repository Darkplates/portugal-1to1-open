import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { insidePolygon } from '../../client/decor/sites.js';
import { bathingZones, inBathingZone } from '../../client/life/beach-access.js';
import { roadClearance } from '../../client/life/civic-sites.js';
import { surfable } from '../../client/life/surf-group.js';
import { createCoastAtlas } from '../../client/ocean/atlas.js';
import { filterLegacyWater, lowerSeaFloor } from '../../client/ocean/build.js';
import { surfExposure } from '../../client/ocean/surf-exposure.js';
import { seaWeights, smooth } from '../../client/ocean/regions.js';
import { stormSeaState } from '../../client/ocean/storm-sea.js';
import { localSwell, seaWeather, swellSnapshot, verticalWave, visualTide } from '../../client/ocean/waves.js';
import { AREA, LC, RF } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { encodePng } from '../../tools/qa/png.mjs';
import { bakeReader } from '../bake.mjs';
import { makeClientProbe, withBundle } from './civic-client.mjs';
import { LINEAR_THREE } from './civic-matrix.mjs';
import { layerFor } from './civic-scene.mjs';
import { waveMesh } from './coast-scene.mjs';
import { instanceCounts } from './rural-client.mjs';

const readTile = bakeReader();
const baseRevision = '291e79b';
const workerIds = ['decor', 'life', 'landscape', 'ocean'];
const kinds = {
  beach: /^(parasol|canopy|towel)$/, swim: /^swimmer$/, guard: /^coast-(tower|flag)$/, boat: /^xavega$/,
  'dry-fish': /^coast-(rack|skirts)$/, haul: /^coast-(tractor|net|hauler|tow-rope)$/, board: /^coast-board$/,
  surf: /^local-(surf|paddle)/, walk: /^coast-walk$/, run: /^(local-run-|coast-run)/,
  ride: /^(local-ride-|coast-ride)/, ice: /^coast-ice-(kiosk|person)$/,
};

export function readCoastalViews() {
  return JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w358-r19.json', import.meta.url), 'utf8'));
}

class Texture { addLayerUpdate() {} dispose() {} }

export function oceanBeforeFrame(swellOverride) {
  return (ctx, tiles) => {
    const atlas = createCoastAtlas({ DataTexture: Texture, DataArrayTexture: Texture, Vector2: class { set() {} } });
    for (const tile of tiles) if (tile.plugins.ocean) {
      atlas.set(tile.key, tile);
      tile.meshes = filterLegacyWater(tile.meshes, tile.plugins.ocean, tile.size);
      tile.meshes = tile.meshes.map(m => m.key === 'gnd.terrain' ? { ...m,
        positions: lowerSeaFloor(m.positions, tile.plugins.ocean, tile.size) } : m);
    }
    atlas.update(ctx.player.zone, ctx.player.e, ctx.player.n);
    let previous, ambient;
    function at(zone,e,n,f) {
      const air=ctx.services.weather.getState(), wind=ctx.uniforms.uWindSpeed.value, date=ctx.settings.date;
      const key=[air.wind,air.storm,air.rain,wind,date.getTime()].join('/');
      if (key!==previous) {
        const sea=seaWeather(air,wind,date,swellOverride);
        ambient={ ...sea, tide:visualTide(date), energy:stormSeaState(air,wind,sea.swell).energy };
        previous=key;
      }
      const region=seaWeights(zone,e,n,-1);
      return { ...ambient,
        swell:localSwell(ambient.swell,ambient.focus,region.nazare,region.algarve,f.shelter??0),
        estuary:Math.max(region.estuary,(f.tidal??0)*.9), focus:region.nazare*smooth(.6,3,ambient.focus),
        exposure:surfExposure(e,n,f,atlas.sample) };
    }
    ctx.services.ocean = {
      sampleSurface(e,n) {
        const f = atlas.sample(e,n);
        if (!f?.wet) return null;
        const sea=at(ctx.player.zone,e,n,f);
        return sea.tide+verticalWave(e,n,8.76667,{ ...f,...sea,count:8 });
      },
      getSwell(zone,e,n) {
        const f = atlas.sample(e,n);
        if (!f?.wet || zone !== ctx.player.zone) return;
        const sea=at(zone,e,n,f);
        return swellSnapshot(sea.swell,sea.estuary,f.shore,f.slope,f.beach,sea.exposure,sea.energy,f.shelter,sea.focus);
      },
    };
    return () => atlas.dispose();
  };
}

export function coastalLayer(view, furniture) {
  const decor = layerFor(view, furniture);
  function layer(ctx, draw, matrixPose, input) {
    decor(ctx, draw, matrixPose, input);
    waveMesh(ctx.services.ocean, ctx, draw, view);
  }
  return Object.assign(layer, decor, {
    range:265,threshold:1,ruralLabels:true,
    inspectFrame(buffers,subjects) {
      decor.inspectFrame(buffers,subjects);
      if(view.coastal.kind!=='surf')return;
      const {labels}=buffers;
      for(let i=0;i<labels.length;i++) {
        const subject=subjects[labels[i]];
        if(subject?.name!=='local-surf')continue;
        const x=i%1280;
        subject.left=Math.min(subject.left??1280,x);
        subject.right=Math.max(subject.right??0,x);
      }
    },
  });
}

function locate(payloads, zone, e, n) {
  return payloads.find(tile => tile.zone === zone && e >= tile.originX && e < tile.originX + tile.size &&
    n >= tile.originY && n < tile.originY + tile.size);
}

function assertPlace(life, view, tiles, witnesses) {
  const observer = life.models.observer ?? life.ctx.player;
  const ocean = life.ctx.services.ocean, zone = life.ctx.player.zone;
  const cache = new Map();
  const raw = payload => {
    if (!cache.has(payload.key)) {
      const decoded = readTile(payload.zone,payload.x,payload.y);
      const road = roadClearance(decoded.roads.map(r => r.flags & RF.BRIDGE ? { ...r, flags:r.flags & ~RF.BRIDGE } : r), 4.2);
      cache.set(payload.key,{ decoded, road });
    }
    return cache.get(payload.key);
  };
  function dry(p, payload, radius) {
    const { decoded, road } = raw(payload);
    const x = p.e - payload.originX, y = p.n - payload.originY;
    const { cls, n } = decoded.landcover;
    assert.ok(!road(x,y,.19+radius,true), view.name + ' entered carriageway at ' + [x,y]);
    for (const [e,k] of [[0,0],[.707,.707],[-.707,.707],[.707,-.707],[-.707,-.707]]) {
      const a = x + radius * e, b = y + radius * k;
      assert.ok(![LC.WATER,LC.SEA,LC.WETLAND,LC.ROCK].includes(cls[Math.floor(a*n/512)+n*Math.floor(b*n/512)]));
      assert.ok(!payload.colliders.some(o=>insidePolygon([o.ring,...(o.holes??[])],a,b)), view.name + ' intersects mounted building');
      assert.ok(!decoded.areas.some(o=>[AREA.ROAD_AREA,AREA.PARKING].includes(o.cls)&&insidePolygon(o.rings,a,b)));
    }
    const water = ocean.sampleSurface(p.e,p.n);
    assert.ok(!Number.isFinite(water) || p.h>=water+.21, view.name + ' dry pose in water');
  }
  for (const q of witnesses) {
    const p = locate(tiles,zone,q.at.e,q.at.n);
    assert.ok(p && Math.hypot(q.at.e-observer.e,q.at.n-observer.n,q.at.h-observer.h)<=250.002);
    const batch = life.models.batches.get(q.model), a = batch.mesh.instanceMatrix.array, i = 16*q.index;
    assert.ok(batch.mesh.visible && q.index<batch.mesh.count);
    const world = life.ctx.origin.absolute(a[i+12],a[i+13],a[i+14]);
    assert.ok(Math.hypot(world[0]-q.at.e,world[1]-q.at.n,world[2]-q.at.h)<.085);
    if (q.role === 'surf') assert.ok(Number.isFinite(ocean.sampleSurface(q.at.e,q.at.n)) && surfable(ocean.getSwell(zone,q.at.e,q.at.n)));
    else dry(q.at,p,Math.min(.38,q.p?.radius??.35));
    if (q.site.kind === 'haul' && q.role === 'tow-rope') {
      const endpoints = [-.5,.5].map(t=>life.ctx.origin.absolute(a[i+12]+t*a[i+8],a[i+13]+t*a[i+9],a[i+14]+t*a[i+10]));
      for (const [j, end] of [q.p.hitch,q.p.lead].entries())
        assert.ok(Math.hypot(endpoints[j][0]-end.x-p.originX,endpoints[j][1]-end.y-p.originY,endpoints[j][2]-end.h)<.015);
    } else if (q.site.kind === 'haul') {
      const member=q.site.items.find(item=>item.seed===q.seed);
      assert.ok(member);
      for (let i=0;i<=10;i++) {
        const x=member.x+member.dx*(i/10), y=member.y+member.dy*(i/10);
        assert.ok(!raw(p).road(x,y,member.radius+.2,true));
      }
    }
  }
  const swimmers = [...life.models.batches].filter(([model])=>model.startsWith('swimmer'));
  for (const [,batch] of swimmers) for (let i=0;i<batch.mesh.count;i++) {
    const m=batch.mesh.instanceMatrix.array,[e,n,h]=life.ctx.origin.absolute(m[i*16+12],m[i*16+13],m[i*16+14]);
    const tile=locate(tiles,zone,e,n), water=ocean.sampleSurface(e,n);
    assert.ok(tile && Number.isFinite(water) && Math.abs(h-water)<.025, view.name + ' has a dry swimmer');
    assert.ok(inBathingZone(bathingZones(tile),e-tile.originX,n-tile.originY), view.name + ' has an unmarked swimmer');
  }
}

function namedInstances(life, view) {
  const [e,n]=project(life.ctx.player.zone,view.target.lon,view.target.lat), kind=view.coastal.kind;
  const dist=kind==='surf'?48:kind==='swim'?22:kind==='beach'?13:kind==='boat'?21:12;
  const result = [];
  for (const [model,batch] of life.models.batches) {
    const name=model.split('@')[0];
    if (!kinds[kind].test(name)) continue;
    const m=batch.mesh.instanceMatrix.array;
    for (let i=0;i<batch.mesh.count;i++) {
      const [x,y,z]=life.ctx.origin.absolute(m[i*16+12],m[i*16+13],m[i*16+14]);
      if (Math.hypot(x-e,y-n)<=dist) result.push({name,e:x,n:y,h:z});
    }
  }
  return result;
}

export async function inspectCoast(views,{baseline,raster=false,report,swell}={}) {
  return withBundle(true,async base=>{
    const probe=await makeClientProbe(base,LINEAR_THREE,{ workerIds, frameLayer:coastalLayer, beforeFrame:oceanBeforeFrame(swell) });
    const results=[];
    for (const view of views) {
      let result;
      const frame=await probe(view,raster&&!baseline,({life,tiles})=>{
        const metrics=instanceCounts(life);
        if (baseline) {
          result={name:view.name,...metrics};
          return;
        }
        const witnesses=life.coastal.witnesses.slice(), group=namedInstances(life,view);
        assertPlace(life,view,tiles,witnesses);
        const ruralCost=witnesses.reduce((sum,p)=>sum+life.models.batches.get(p.model).triangles,0);
        assert.equal(life.coastal.triangles,ruralCost);
        assert.ok(ruralCost<=4500);
        assert.ok(group.length>=({haul:4,'dry-fish':3,ice:3,surf:2,beach:2}[view.coastal.kind]??1),
          view.name+' has insufficient submitted target instances. '+JSON.stringify(group));
        if (view.coastal.kind==='beach') assert.ok(group.some(p=>p.name==='towel')&&group.some(p=>['parasol','canopy'].includes(p.name)),view.name);
        const swells = view.coastal.kind==='surf' ? group.map(p=>life.ctx.services.ocean.getSwell(life.ctx.player.zone,p.e,p.n)?.height) : [];
        result={name:view.name,...metrics,coastalTriangles:ruralCost,group,swells,roles:witnesses.map(w=>[w.site.place,w.site.kind,w.role])};
      });
      if (raster&&!baseline) {
        const seen=result.group.flatMap(p=>frame.subjects.filter(s=>s.name===p.name&&Math.hypot(s.e-p.e,s.n-p.n)<.09&&s.pixels>=45));
        const minimum={haul:3,'dry-fish':3,ice:3,surf:2,beach:2}[view.coastal.kind]??1;
        assert.ok(seen.length>=minimum,view.name+' has occluded target instances. '+JSON.stringify(seen));
        if (view.coastal.kind==='haul') assert.ok(seen.some(p=>p.name==='coast-tractor')&&seen.some(p=>p.name==='coast-net'));
        if (view.coastal.kind==='ice') assert.ok(seen.some(p=>p.name==='coast-ice-kiosk'),view.name+' lacks a visible kiosk');
        if (view.name==='supertubos-surf') {
          const standing=seen.find(p=>p.name==='local-surf'&&p.left>=45&&p.right<=1235);
          assert.ok(standing,view.name+' crops the standing surfer. '+JSON.stringify(seen));
          result.standing=[standing.left,standing.right,standing.pixels];
        }
        result.seen=seen.map(p=>[p.name,p.pixels]);
        const dir=new URL('r19/',import.meta.url);
        mkdirSync(dir,{recursive:true});
        writeFileSync(new URL(view.name+'.png',dir),encodePng({width:1280,height:720,rgba:frame.rgba}));
      }
      report?.(result);
      results.push(result);
    }
    return results;
  },{baseRevision,transitSurfaces:true,landscape:true,lifeTree:baseline});
}

if (import.meta.main) {
  const args=process.argv.slice(2), baseline=args.find(a=>a.startsWith('--baseline='))?.slice(11);
  const names=args.filter(s=>!s.startsWith('--'));
  await inspectCoast(readCoastalViews().filter(v=>!names.length||names.includes(v.name)),{
    baseline,raster:args.includes('--png'),report:r=>console.log(JSON.stringify(r)),
  });
}
