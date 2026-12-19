import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { project, unproject, zoneForLonLat } from '../../shared/geo.js';
import { LANDMARKS as national } from '../../client/landmarks/registry.js';
import { LANDMARKS as lisboa } from '../../client/landmarks/lisboa/registry.js';
import { LANDMARKS as islands } from '../../client/landmarks/ilhas/registry.js';
import { LANDMARKS as north } from '../../client/landmarks/norte/registry.js';
import { LANDMARKS as centre } from '../../client/landmarks/centro/registry.js';
import { LANDMARKS as south } from '../../client/landmarks/sul/registry.js';
import { createWorld, tileReader } from './pose/world.mjs';

const aliases = new Map([
  ['u-jeronimos-front','mosteiro-dos-jeronimos'], ['u-oceanario','oceanario-de-lisboa'],
  ['i-cabo-girao-sky','cabo-girao'], ['u-clerigos','torre-dos-clerigos'],
  ['u-cristo-rei-view','cristo-rei'], ['u-guimaraes-castelo','castelo-de-guimaraes']
]);
const landmarks = new Map([...national,...lisboa,...islands,...north,...centre,...south].map(l => [l.id,l]));

function location({lon,lat}) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lat)>90 || Math.abs(lon)>180)
    throw Error('Invalid camera or target coordinates');
  const zone=zoneForLonLat(lon,lat);
  return [zone,...project(zone,lon,lat)];
}

function targetFor(world,c,zone) {
  const l = c.target ?? landmarks.get(aliases.get(c.name) ?? c.name);
  if (!l) return null;
  const [z,x,y]=location(l);
  if (z!==zone) throw Error('Target outside camera zone');
  const base=l.groundM ?? (l.heightRef==='sea' ? 0 : world.ground(z,x,y).h);
  const h=c.target ? l.h : l.deckM ?? base+l.heightM;
  if (!Number.isFinite(h)) throw Error('Invalid target height');
  return {x,y,h,...(!c.target && {id:l.id,osmIds:l.osmIds})};
}

function inspect(world,c,z,x,y,target) {
  const {h:ground,water}=world.ground(z,x,y);
  const h=c.eye == null ? c.h : (water ? 0 : ground)+c.eye;
  const east=-Math.sin(c.yaw), north=Math.cos(c.yaw), horizontal=Math.cos(c.pitch);
  const insideBuilding=world.blocked(z,x,y,h,0,0,0,false,true);
  const belowTerrain=h-ground<.5;
  const facingWall=world.blocked(z,x,y,h,8*horizontal*east,8*horizontal*north,8*Math.sin(c.pitch));
  let targetOccluded=false, offTarget=false;
  if (target) {
    const dx=target.x-x, dy=target.y-y, dh=target.h-h;
    targetOccluded=world.blocked(z,x,y,h,dx,dy,dh,target);
    // A clear line to a named subject is insufficient if it is out of frame.
    if (!c.target) offTarget=(horizontal*(east*dx+north*dy)+Math.sin(c.pitch)*dh) <
      Math.cos(Math.PI/4)*Math.hypot(dx,dy,dh);
  }
  return {insideBuilding,belowTerrain,facingWall,targetOccluded,offTarget,overWater:water,
    bad:insideBuilding||belowTerrain||facingWall||targetOccluded||offTarget};
}

export function checkPose(world,c,fix=false) {
  if (![c.yaw,c.pitch,c.eye ?? c.h].every(Number.isFinite)) throw Error('Invalid yaw, pitch or height');
  const [z,x,y]=location(c);
  const target=targetFor(world,c,z);
  const before=inspect(world,c,z,x,y,target);
  if (fix && before.bad) {
    // One-metre rings, beginning directly behind the eye, at <=1 m arc spacing.
    for (let r=0;r<=60;r++) {
      const count=Math.max(1,Math.ceil(2*Math.PI*r));
      for (let i=0;i<count;i++) {
        const angle=c.yaw+i*2*Math.PI/count;
        const e=x+r*Math.sin(angle), n=y-r*Math.cos(angle);
        const [lon,lat]=unproject(z,e,n);
        const candidate={...c,lon,lat};
        const {h:g,water}=world.ground(z,e,n);
        const base=water ? 0 : g;
        if (before.belowTerrain) {
          if (c.eye!=null) candidate.eye=Math.max(c.eye,g+1.7-base);
          else candidate.h=Math.max(c.h,g+1.7);
        }
        if (target) {
          const dx=target.x-e, dy=target.y-n;
          candidate.yaw=Math.atan2(-dx,dy);
          candidate.pitch=Math.atan2(target.h-(candidate.eye==null ? candidate.h : base+candidate.eye),Math.hypot(dx,dy));
        }
        const after=inspect(world,candidate,z,e,n,target);
        if (!after.bad && !checkPose(world,candidate).before.bad)
          return {before,after,camera:candidate,metres:r};
      }
    }
  }
  return {before,after:before,camera:c,metres:0};
}

if (import.meta.main) {
  const {positionals,values}=parseArgs({allowPositionals:true,options:{
    tiles:{type:'string',default:'data/tiles-v10'}, fix:{type:'boolean'}, out:{type:'string'}
  }});
  if (positionals.length!==1 || (values.out && !values.fix))
    throw Error('Usage: node tools/qa/pose-check.mjs cameras.json [--tiles dir] [--fix [--out fixed.json]]');
  const data=JSON.parse(readFileSync(positionals[0],'utf8').replace(/^\uFEFF/,''));
  const cameras=Array.isArray(data) ? data : data.cameras;
  const world=createWorld(tileReader(values.tiles));
  const results=cameras.map(c=>checkPose(world,c,values.fix));
  console.table(results.map(({before,after,camera,metres})=>({name:camera.name,...before,
    ...(values.fix && {metres,remaining:after.bad})})));
  if (values.fix) {
    const fixed=results.map(r=>r.camera);
    writeFileSync(values.out ?? 'fixed.json',JSON.stringify(Array.isArray(data)?fixed:{...data,cameras:fixed},null,2)+'\n',{flag:'wx'});
    if (results.some(r=>r.after.bad)) process.exitCode=1;
  }
}
