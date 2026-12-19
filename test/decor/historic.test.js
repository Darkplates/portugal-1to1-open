import test from 'node:test';
import assert from 'node:assert/strict';
import { MAT, PT, STYLE } from '../../shared/enums.js';
import { makeDemoTile } from '../../client/decor/demo.js';
import { build } from '../../client/decor/build.js';
import { closeup, historicParts } from '../../client/decor/closeup.js';

function fixture(tags, material, style, name = 'Casa do Largo') {
  const { tile } = makeDemoTile('baixa');
  const point = tile.points.find(p => p.tags?.shop === 'florist');
  Object.assign(point, { tags, name, kind:PT.POI_SHOP, attr:0 });
  for (const b of tile.buildings) Object.assign(b, { material, style });
  const data = build(tile).data;
  const front = data.placements.find(p => p.pointId === point.id && p.kind === 'front');
  assert.ok(front);
  return { front, label: front.labelCount ? data.labels[front.labelStart] : null };
}

test('historic bays use the existing box batch, source name, stone and tagged tile panels', () => {
  for (const [material,frame,theme] of [[MAT.WOOD,'timber','gilt'],[MAT.METAL,'iron','shopEnamel']]) {
    const {front,label} = fixture({shop:'haberdashery'},material,STYLE.PORTO_HISTORIC);
    assert.deepEqual([front.frame,front.display,front.granite,front.tiled],[frame,'haberdashery',true,false]);
    assert.deepEqual([label.theme,label.title,label.subtitle,label.fascia],[theme,'Casa do Largo','',true]);
    const relief = historicParts(front);
    assert.deepEqual(relief,historicParts(front));
    assert.ok(relief.length <= 22 && relief.every(([model,...v]) =>
      model === 'box' && v.every(Number.isFinite) && v.slice(3,6).every(n => n>0)));
    const detail = closeup(front);
    assert.deepEqual([...detail.panes.values()],[1,1,2]);
    assert.notDeepEqual(detail.parts,closeup({...front,display:'shelves'}).parts);
  }
  const {front} = fixture({amenity:'pharmacy'},MAT.AZULEJO,STYLE.LISBOA_BAIXA_CHIADO);
  assert.equal(front.display,'apothecary');
  assert.ok(front.tiled && !front.granite);
  assert.equal(historicParts(front).filter(p => p[8]===0x295a84).length,6);
  assert.equal(closeup(front).parts.filter(p => p[0]==='lamp' && p[8]===0x33e875).length,2);
});

test('blank and brand-tagged signs stay unlettered and other districts keep their fittings', () => {
  for (const [name,tags] of [['',{shop:'sewing'}],['Casa™',{shop:'wool'}],
    ['Casa',{shop:'haberdashery',brand:'Casa'}]]) {
    const {front,label} = fixture(tags,MAT.WOOD,STYLE.PORTO_HISTORIC,name);
    assert.equal(label,null);
    assert.equal(front.display,'haberdashery');
  }
  const {front,label} = fixture({shop:'florist'},MAT.WOOD,STYLE.LISBOA_AVENIDAS);
  assert.equal(front.frame,undefined);
  assert.equal(label.theme,'painted');
  assert.ok(fixture(undefined,MAT.WOOD,STYLE.PORTO_HISTORIC,'Opaque').label.neutral);
  const local = fixture(undefined,MAT.WOOD,STYLE.PORTO_HISTORIC,'Retrosaria do Largo');
  assert.ok(!local.label.neutral);
  assert.equal(local.front.display,'haberdashery');
});
