import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ARCH, BF, LC, PLACE, PT, ROAD, STYLE } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { build } from '../../client/decor/build.js';
import { rectangle } from '../../client/decor/demo.js';
import { fitDecor } from '../../client/decor/placement.js';
import { closeup } from '../../client/decor/closeup.js';
import { PRESETS } from '../../client/decor/batches.js';

function square(style = STYLE.ALENTEJO_WHITE) {
  const tile = emptyTile(0,0,-15,-40);
  tile.terrain.heights.fill(70);
  tile.landcover.cls.fill(LC.BUILTUP);
  tile.points.push({ kind:PT.PLACE_LABEL, attr:PLACE.VILLAGE, id:2, x:100, y:94, z:70, name:'Vila' });
  tile.buildings.push({ id:1, flags:BF.HAS_SHOPS, name:'Café', seed:1, style,
    archetype:ARCH.TERRACED_HOUSE, height:7, levels:2, baseZ:70, groundZ:70,
    ring:rectangle(80,100,34,10) });
  tile.roads.push({ id:3, name:'Largo', cls:ROAD.PEDESTRIAN, width:4,
    pts:Float32Array.of(71,94,120,94), z:Float32Array.of(70,70) });
  return tile;
}

const commercial = p => ['front','villageSign','villagePlaque'].includes(p.kind);

test('a square, a shop flag, names and noncommercial points do not create village shops', () => {
  const tile = square();
  tile.points.push({ id:4, kind:PT.POI_OTHER, x:88, y:102, z:70, name:'Talho do Bairro', tags:{ tourism:'museum' } },
    { id:5, kind:PT.POI_SHOP, x:95, y:102, z:70, name:'Minimercado', tags:{ shop:'vacant' } });
  const d = build(tile).data;
  assert.ok(!d?.placements?.some(commercial));
  assert.ok(!d?.labels.some(l => l.theme.startsWith('village')));
});

test('one awning, named enamel, blank fascia, southern strips and a fitted bench', () => {
  for (const style of [STYLE.ALENTEJO_WHITE, STYLE.ALGARVE, STYLE.MINHO_GRANITE]) {
    const tile = square(style);
    tile.points.push({ id:6, kind:PT.POI_FOOD, attr:2, name:'', x:89, y:102, z:70 },
      { id:7, kind:PT.POI_SHOP, attr:9, name:'Casa Rosa', x:105, y:102, z:70 });
    const d = build(tile).data;
    const fronts = d.placements.filter(p => p.kind === 'front');
    assert.equal(fronts.length,2);
    assert.equal(d.counts.awning,1);
    assert.ok(d.counts.doorBench >= 1);
    assert.deepEqual(d.labels.filter(l => l.theme.startsWith('village')).map(l => [l.theme,l.title,l.subtitle]),
      [['villageEnamel','Casa Rosa','']]);
    for (const item of fronts) {
      assert.equal(item.strips,style !== STYLE.MINHO_GRANITE);
      const n = closeup(item,d.batches).parts.length;
      assert.equal(n-closeup({ ...item, strips:false },d.batches).parts.length,item.strips ? 13 : 0);
    }
    const fitted = fitDecor(d, x => 70 + x*.02);
    const bench = d.placements.find(p => p.kind === 'doorBench');
    for (const [b,i] of bench.refs.slice(0,2)) {
      const m = fitted.batches[b].matrices, k = i*16;
      assert.ok(Math.abs(m[k+13]-m[k+5]/2-(70+m[k+12]*.02-.004)) < 1e-4);
    }
    assert.equal(fitDecor(d, undefined, () => false).counts.doorBench,0);
  }
});

test('a source without a host gets a grounded sign, never a building or a floating label', () => {
  const tile = square();
  tile.buildings = [];
  tile.points.push({ id:8, kind:PT.PHARMACY, name:'Santa Luzia', x:100, y:102, z:70 });
  const data = build(tile).data;
  assert.equal(data.counts.villageSign,1);
  assert.ok(!data.counts.pharmacy);
  const sign = data.placements.find(p => p.kind === 'villageSign');
  assert.equal(sign.pointId,8);
  assert.equal(sign.refs.filter(([i]) => data.batches[i].model === 'lamp').length,2);
  assert.equal(fitDecor(data, () => 71).labels.find(l => l.title === 'Santa Luzia').h,72.5);
  assert.ok(!fitDecor(data, undefined, () => false).labels.some(l => l.title === 'Santa Luzia'));
  tile.landcover.cls.fill(LC.WATER);
  assert.ok(!build(tile).data?.counts.villageSign);
});

const villages=[['lordelo',41.2346057,-8.4146751],
  ['soajo',41.8745404,-8.262651],
  ['piodao',40.2295511,-7.824757],
  ['monsaraz',38.4439897,-7.3803765],
  ['mertola',37.642043,-7.6606447],
  ['querenca',37.1987834,-7.9871865],
  ['sete-cidades',37.8619828,-25.7968809],
  ['porto-moniz',32.8669649,-17.1666328],
  ['provesende',41.2174864,-7.5664083],
  ['favaios',41.2674081,-7.5005228],
  ['ucanha',41.0457659,-7.7444528]];
const root = 'data/tiles-v10';
test('v10 commercial nodes within 350 m of village centres are represented once', {
  skip: !existsSync(root+'/manifest.json') && 'No local v10 fixtures',
}, t => {
  const read = tileReader(root);
  for (const [name,lat,lon] of villages) {
    const z = zoneForLonLat(lon,lat), [e,n] = project(z,lon,lat), [tx,ty] = tileOf(0,e,n);
    let sources = 0, fronts = 0, plaques = 0;
    for (let x=tx-1; x<=tx+1; x++) for (let y=ty-1; y<=ty+1; y++) {
      const tile = read(z,x,y);
      if (!tile) continue;
      const nearby = tile.points.filter(p => [PT.POI_SHOP,PT.POI_FOOD,PT.PHARMACY].includes(p.kind) &&
        Math.hypot(tile.originX+p.x-e,tile.originY+p.y-n)<350);
      if (!nearby.length && (x !== tx || y !== ty)) continue;
      const data = build(tile).data;
      assert.ok((data?.triangles ?? 0) <= PRESETS.high.triangles && (data?.draws ?? 0) <= 20);
      const rows = data?.placements?.filter(commercial) ?? [];
      for (const p of nearby) {
        const matches = rows.filter(r => r.pointId === p.id);
        assert.equal(matches.length,1,name+' '+p.id);
        const row = matches[0];
        if (row.labelCount) assert.equal(data.labels[row.labelStart].title,p.name.trim());
        sources++;
        fronts += Number(row.kind === 'front');
        plaques += Number(row.kind === 'villagePlaque');
      }
      if (name === 'piodao') assert.ok(!rows.some(p => p.shop !== 'atm'));
    }
    t.diagnostic(JSON.stringify({name,sources,fronts,plaques,posts:sources-fronts-plaques}));
  }
});
