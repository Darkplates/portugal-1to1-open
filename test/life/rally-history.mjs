import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { withArchivedRevision } from '../shared/paired-timing.mjs';
import views from '../../tools/qa/cameras/polish-w358-r11.json' with { type: 'json' };

const root = new URL('../../', import.meta.url);
const client = new URL('client/', root).href;
const shared = new URL('shared/', root).href;
const args = process.argv.slice(2);
const revision = args.find(s => s.startsWith('--revision='))?.split('=')[1];
const currentGround = args.includes('--working-ground');
const withoutSwash = args.includes('--without-swash');
const withoutProfile = args.includes('--without-terrain-profile');
const rendered = args.includes('--rendered-shore');
const withoutFit=args.includes('--without-fit');
const trace = args.includes('--trace');
const selected=args.filter(s=>!s.startsWith('--'));

async function replay(base) {
  const normalise = url => url.replaceAll('%7E','~');
  const prefix = base && normalise(base.href);
  const fallback = new Set();
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (base && context.parentURL && specifier.startsWith('.')) {
        const proposed = normalise(new URL(specifier,context.parentURL).href);
        if (proposed.startsWith(prefix)&&!existsSync(new URL(proposed))) {
          const path=proposed.slice(prefix.length);
          const original=new URL(path,root);
          if(existsSync(original)) {
            fallback.add(path);
            return { url:original.href,shortCircuit:true };
          }
        }
      }
      const result = next(specifier, context);
      const actual = normalise(result.url);
      const old = base && actual.startsWith(prefix) ? actual.slice(prefix.length) : undefined;
      const source = result.url.startsWith(client) ? 'client/' + result.url.slice(client.length) :
        result.url.startsWith(shared) ? 'shared/' + result.url.slice(shared.length) : old;
      if (!base || !source) return result;
      if (source==='client/life/measure-crowd-weather.mjs') return { url:new URL(source,root).href,shortCircuit:true };
      const missing = !existsSync(new URL(source,base));
      if (missing) fallback.add(source);
      const current = currentGround && ['ground','landmarks','props'].includes(source.split('/')[1]);
      const target = missing || current ? root : base;
      return { url:new URL(source,target).href,shortCircuit:true };
    },
    load(url, context, next) {
      const result = next(url, context);
      if(rendered&&url.endsWith('client/life/outdoor-placement.js')){
        const source=String(result.source),anchor='beachShore(tile,true),heightAt';
        assert.ok(source.includes(anchor));
        return {...result,source:source.replace(anchor,'undefined,heightAt')};
      }
      if(withoutFit&&url.endsWith('client/life/plugin.js')){
        const source=String(result.source),anchor='fitShorePlay(fitRanks(data,payload),payload)';
        assert.ok(source.includes(anchor));
        return {...result,source:source.replace(anchor,'fitRanks(data,payload)')};
      }
      if(withoutProfile&&url.endsWith('client/ground/terrain.js')){
        const source=String(result.source), hook='const beach = beachTerrain(tile);';
        assert.ok(source.includes(hook));
        return {...result,source:source.replace(hook,'const beach = tile;')};
      }
      if (!withoutSwash || !url.endsWith('client/life/beach-rows.js')) return result;
      const source = String(result.source), old = /const coast = coastForTile\(tile(?:, \{ raw \})?\);/;
      assert.match(source,old);
      return { ...result, source:source.replace(old,match=>match.includes('{ raw }') ?
        'const coast = coastForTile(tile, { raw, swash: false });':'const coast = coastForTile(tile, { swash: false });') };
    },
  });
  try {
    const { coastScene } = await import('./coast-scene.mjs');
    for (const view of views.filter(v=>selected.length?selected.includes(v.name):v.name.startsWith('rally-'))) {
      const { hits } = await coastScene(view, trace?life=>{
        const {e,n,h}=life.ctx.player,tiles=[];
        for(const [key,tile] of life.outdoor.tiles){
          const sites=(tile.play??[]).flatMap(p=>{
            const east=tile.originX+p.x,north=tile.originY+p.y,d=Math.hypot(east-e,north-n);
            return d>520?[]:[{...p,d,water:life.ctx.services.ocean.sampleSurface(east,north)}];
          });
          if(sites.length)tiles.push({key,sites});
        }
        console.log(JSON.stringify({view:view.name,camera:[e,n,h],tiles}));
      }:undefined);
      const subjects = hits.filter(p=>/^local-(bat|ball|stroll|parent|child)/.test(p.name));
      console.log(JSON.stringify({ revision:revision??'working',currentGround,withoutSwash,withoutProfile,view:view.name,subjects,fallback:[...fallback] }));
    }
  } finally { hook.deregister(); }
}

if (revision) await withArchivedRevision(revision,'life-rally-history-',replay);
else await replay();
