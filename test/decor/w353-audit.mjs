import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { tileReader, createWorld } from '../../tools/qa/pose/world.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import * as buildings from '../../client/buildings/build.js';
import { build } from '../../client/decor/build.js';
import { PRESETS, TRIANGLES } from '../../client/decor/batches.js';
import { closeup, historicParts, closedParts } from '../../client/decor/closeup.js';
import { shutterClosed, shutterShare } from '../../client/decor/plugin.js';
import { dimDisplay } from '../../client/decor/trading.js';
import { roomType, roomVariants } from '../../client/decor/shop-glass.js';
import { createFurnitureClearance } from '../../client/decor/furniture-clearance.js';
import { decorSurface, fitDecor } from '../../client/decor/placement.js';
import { buildProps } from '../../client/props/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import * as ground from '../../client/ground/build.js';
import { prepareCoast } from '../../client/ground/coast-source.js';
import { prepareLakes } from '../../client/ocean/lake-mesh.js';

const read = tileReader('data/tiles-v10');
const round2 = process.argv.includes('--daylight');
const towns = process.argv.includes('--towns');
const villages = process.argv.includes('--villages');
const historic = process.argv.includes('--historic');
const streets = process.argv.includes('--streets');
const upper = process.argv.includes('--upper');
const art = process.argv.includes('--art');
const variants = process.argv.includes('--variants');
const interiors = variants || process.argv.includes('--interiors');
const suffix = variants ? '-r10' : interiors ? '-r9' : art ? '-r8' : upper ? '-r7' : streets ? '-r6' : historic ? '-r5' : villages ? '-r4' : towns ? '-r3' : round2 ? '-r2' : '';
const cameras = JSON.parse(readFileSync('tools/qa/cameras/polish-w353' + suffix + '.json'));
// The eight requested street poses do not contain a Decor-owned kiosk.
if (!suffix) cameras.push(
  { name: 'lisbon-modern', lat: 38.71134372330708, lon: -9.154636839744011,
    h: 37.54395, yaw: 2.649655, pitch: -.077197 },
  { name: 'lisbon-cast-iron', lat: 38.715511089763964, lon: -9.144716391757536,
    h: 76.45942, yaw: -1.129583, pitch: -.228721 },
);
const quality = 'high';

function checkTownTiles(world) {
  const seen = new Set(), maxima = {}, totals = {};
  let painted = 0, blank = 0, tiled = 0;
  for (const camera of cameras) {
    const zone = zoneForLonLat(camera.lon, camera.lat);
    const [e, n] = project(zone, camera.lon, camera.lat);
    assert.ok(Math.abs(camera.h - world.ground(zone, e, n).h - 1.68) < .01);
    const [x, y] = tileOf(0, e, n), key = [zone, x, y].join('/');
    if (seen.has(key)) continue;
    seen.add(key);
    const tile = read(zone, x, y);
    for (const [quality, preset] of Object.entries(PRESETS)) {
      const { data } = build(tile, { quality });
      assert.ok(data.triangles <= preset.triangles && data.draws <= 20 && data.labels.length <= preset.labels);
      const max = maxima[quality] ??= { triangles: 0, draws: 0, labels: 0 };
      max.triangles = Math.max(max.triangles, data.triangles);
      max.draws = Math.max(max.draws, data.draws);
      max.labels = Math.max(max.labels, data.labels.length);
      if (quality !== 'high') continue;
      const shuffled = { ...tile, points: [...tile.points].reverse(), roads: [...tile.roads].reverse(),
        buildings: [...tile.buildings].reverse() };
      assert.deepEqual(build(shuffled, { quality }).data, data, key);
      for (const kind of ['curtain', 'flowerPot', 'laundry', 'estendal', 'airConditioner','windowLine','satelliteDish','marquise','shutter',
        'barber', 'butcher', 'pharmacy', 'cafe', 'pastry', 'grocery'])
        totals[kind] = (totals[kind] ?? 0) + (data.counts[kind] ?? 0);
      for (const item of data.placements ?? []) {
        if (item.kind !== 'front' || item.shop === 'atm') continue;
        assert.ok(item.width >= 2.32);
        if (item.tiled) tiled++;
        if (!item.labelCount) { blank++; continue; }
        const source = tile.points.find(point => point.id === item.pointId);
        const label = data.labels[item.labelStart];
        assert.ok(source.name.includes(label.title) && !label.subtitle);
        if (label.neutral) { blank++; continue; }
        painted++;
      }
    }
  }
  console.log({ tiles: seen.size, maxima, totals, painted, blank, tiled });
}

async function measure({ name, lat, lon, h, date, time }) {
  const night = time>=21 || time<6 ? 1 : 0;
  const share = shutterShare(new Date(date), night);
  const clock = {day:new Date(date).getUTCDay(),minute:Math.round(time*60)};
  const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
  const [tx, ty] = tileOf(0, e, n);
  const clearance = createFurnitureClearance(), tiles = [];
  for (let x = tx-1; x <= tx+1; x++) for (let y = ty-1; y <= ty+1; y++) {
    const tile = read(zone, x, y);
    if (!tile) continue;
    const key = [zone, 0, x, y].join('/');
    const { instances } = buildProps(tile, { detail: 1, quality, yards: false });
    clearance.add(key, { children: [] }, { ...tile, instances });
    const { originX, originY, size } = tile;
    if (e >= originX-62 && n >= originY-62 && e <= originX+size+62 && n <= originY+size+62)
      tiles.push({ tile, key });
  }
  const totals = { name, fronts: 0, awnings: 0, terraces: 0, screens: 0, kiosks: 0,
    panes: 0, closed: 0, plain: 0, instances: 0, triangles: 0, draws: 0 };
  for (const { tile, key } of tiles) {
    const { x, y, originX, originY, size } = tile;
    const { data } = build(tile, { quality });
    if (!data?.placements) continue;
    await Promise.all([prepareCoast(tile), ground.prepareWaterfront(tile), prepareLakes(tile)]);
    const payload = await buildTilePayload({ key, zone, level: 0, x, y, quality }, tile, { ground, buildings });
    const meshes = payload.meshes.map(({ key, positions, indices }) => ({
      userData: { meshKey: key }, geometry: { attributes: { position: { array: positions } }, index: { array: indices } },
    }));
    const fitted = fitDecor(data, decorSurface(meshes, data.placements), (x, y, yaw, w, d, radius) => {
      const margin = Math.hypot(w, d) + (radius ?? 0) + 1.4;
      return x >= margin && y >= margin && x <= size-margin && y <= size-margin &&
        clearance.clear(zone, originX+x, originY+y, yaw, w, d, radius);
    }, meshes);
    if (art) for (const p of fitted.artwork??[]) {
      if (name.endsWith('-'+p.pointId+'-'+p.type) && Math.hypot(originX+p.anchor.x-e,originY+p.anchor.y-n)<22)
        totals[p.type]=(totals[p.type]??0)+1;
    }
    if (villages) {
      for (const kind of ['doorBench','villageSign','villagePlaque']) {
        totals[kind] = (totals[kind] ?? 0) + (fitted.counts[kind] ?? 0);
        const lost = kind === 'doorBench' ? 'lostBenches' : 'lostSigns';
        totals[lost] = (totals[lost] ?? 0) + (data.counts[kind] ?? 0) - (fitted.counts[kind] ?? 0);
      }
    }
    if (streets) {
      for (const awning of fitted.near.filter(p=>p.kind==='awning' && p.signId !== undefined)) {
        const p = data.placements.find(p=>p.kind==='front' && p.pointId===awning.signId);
        if (!p?.labelCount) continue;
        const label = fitted.labels.find(l=>l.title===data.labels[p.labelStart].title &&
          Math.hypot(l.x-awning.anchor.x,l.y-awning.anchor.y)<1.1 && l.fascia);
        assert.ok(label && label.w<=awning.width*.60 && label.height<=.13, name);
        if (Math.hypot(originX+label.x-e, originY+label.y-n)<12)
          totals.valances = (totals.valances ?? 0)+1;
      }
    }
    const keys = new Set(fitted.batches.map(b => b.season + ':' + b.model));
    const fronts=fitted.near.filter(item=>item.kind==='front');
    const layouts=roomVariants(fronts);
    if (variants) assert.deepEqual(layouts,roomVariants(fronts.reverse()));
    for (const item of fitted.near) {
      const a = item.anchor;
      if (Math.hypot(originX+a.x-e, originY+a.y-n, a.h-h) > (item.kind === 'doorway' ? 10 : 58)) continue;
      totals[item.kind + 's'] = (totals[item.kind + 's'] ?? 0)+1;
      if (streets && item.reveal) totals.reveals = (totals.reveals ?? 0)+1;
      if (streets && item.nightClose && time>=21) assert.ok(shutterClosed(item,share,1));
      if (villages && item.strips) totals.strips = (totals.strips ?? 0) + 1;
      if (item.screen) totals.screens++;
      const { panes, parts, stock } = closeup(item, fitted.batches);
      const distance=Math.hypot(originX+a.x-e,originY+a.y-n,a.h-h);
      const closed=shutterClosed(item,share,night,clock);
      if (interiors && item.kind==='front' && name.includes('-'+item.pointId+'-')) {
        assert.ok(!closed && panes.size===3 && stock.size>0 && distance<=6.5,name);
        assert.equal(roomType(item),['','pharmacy','pastry','grocery','books','clothing','cafe'].indexOf(name.split('-').at(-1)));
        totals.room=roomType(item);
        if (variants) {
          totals.layout=layouts.get(item.pointId);
          assert.ok([0,1,2].includes(totals.layout));
        }
      }
      if (interiors && name.includes('almedina') && item.kind==='terrace' &&
          distance<10 && item.pointId===(name.includes('nicola') ? 1803288234 : 2534386441)) {
        const host=fitted.near.find(p=>p.kind==='front' && p.pointId===item.pointId);
        assert.ok(host && !shutterClosed(host,share,night,clock) && item.people.length===2,name);
        totals.lanterns=parts.filter(p=>p[0]==='lamp').length;
      }
      if (item.frame && Math.hypot(originX+a.x-e, originY+a.y-n, a.h-h) <= 22) {
        parts.push(...historicParts(item));
        totals[item.frame] = (totals[item.frame] ?? 0) + 1;
      }
      if (item.plain) totals.plain++;
      if (upper && item.kind==='terrace' && Math.hypot(originX+a.x-e,originY+a.y-n)<16)
        totals.tables = (totals.tables??0)+1;
      for (let i=parts.length-1;i>=0;i--)
        if ((stock.has(i) && (closed || distance>39-Math.hypot(item.width*.45,item.fasciaY*.84,.14))) ||
            (closed && panes.has(i))) parts.splice(i,1);
      if (closed) {
        totals.closed++;
        if (dimDisplay(item)) totals.dim = (totals.dim??0)+1;
        parts.push(...closedParts(item));
      } else totals.panes += panes.size;
      for (const [model] of parts) {
        totals.instances++;
        totals.triangles += TRIANGLES[model];
        keys.add(':' + model);
      }
    }
    const draws = keys.size - fitted.batches.length;
    assert.ok(draws <= 2);
    totals.draws += draws;
  }
  if (streets) {
    if (name.endsWith('-door')) assert.ok(totals.doorways, name);
    if (name.endsWith('-night')) assert.ok(totals.closed, name);
    if (name.endsWith('-valance')) assert.ok(totals.valances, name);
    if (/lordelo|lousada/.test(name)) assert.ok(totals.reveals, name);
  }
  if (upper && name.includes('-square')) assert.ok(totals.tables>0,name);
  if (upper && name==='w353-lousada-night') assert.ok(totals.dim>0,name);
  if (art) assert.ok(totals[name.split('-').at(-1)],name);
  if (interiors && /-\d+-/.test(name)) assert.ok(totals.room,name);
  if (interiors && name.includes('almedina')) assert.equal(totals.lanterns,2,name);
  return totals;
}

const results = [];
const world = createWorld(read);
if (towns || villages || historic || streets || upper || art || interiors) checkTownTiles(world);
for (const camera of cameras) {
  assert.equal(checkPose(world, camera, false).before.bad, false, camera.name);
  results.push(await measure(camera));
}
console.table(results);
