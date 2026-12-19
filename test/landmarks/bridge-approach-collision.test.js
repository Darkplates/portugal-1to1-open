import assert from 'node:assert/strict';
import { bakeReader, test } from './bake.mjs';
import { RF, ROAD } from '../../shared/enums.js';
import { createLandmarkBridgeService } from '../../client/engine/landmarks.js';
import { profiledBridgeRoad } from '../../client/ground/bridge-roads.js';
import { bridgeRoadParts, ROAD_LIFT } from '../../client/ground/roads.js';
import { bridgeDeckHeight, bridgeForLine, bridgeStation } from '../../client/landmarks/bridge-decks.js';
import { build } from '../../client/landmarks/norte/build.js';

const read = bakeReader();
const close = (actual, expected) => assert.ok(Math.abs(actual-expected)<.00001,
  'expected '+expected+' m, got '+actual+' m');

function sample(x, y, id) {
  const tile = read(0,x,y);
  const road = tile.roads.find(line=>line.id===id);
  assert.ok(road, 'missing way '+id);
  return { ...tile, roads: [road] };
}

const access = [
  ['Ponte 25 de Abril north viaduct', [[-178,-214,438739985],[-178,-214,683823411]]],
  ['Luiz I', [[-79,319,31572903],[-79,319,98835848]]],
  ['Arrábida', [[-84,321,221369281],[-84,320,460839286]]],
  ['Vasco da Gama', [[-164,-191,344085224],[-162,-191,344085225]]],
  ['Infante', [[-77,320,14327274],[-77,319,173072135]]],
  ['Freixo', [[-74,320,29036547],[-74,318,839842700]]],
  ['Edgar Cardoso', [[-118,103,278457025],[-118,104,144100228]]],
  ['Lezíria', [[-137,-142,346357915],[-135,-142,346357918]]],
  ['Guadiana', [[122,-527,514922413],[124,-527,15235584]]],
  ['Marechal Carmona', [[-145,-153,870944935],[-143,-155,23686957]]],
];

for (const [bridge, ways] of access) test(bridge+' includes both profiled approach ways in collision', () => {
  for (const coords of ways) {
    const tile=sample(...coords), [line]=tile.roads;
    const profile=profiledBridgeRoad(tile,line);
    assert.ok(profile.parts.some(part=>part.graded));
    assert.ok(!bridgeForLine(0,line.id),'approach-only way');
    const parts=bridgeRoadParts(tile,line);
    const decks=build(tile).data?.decks;
    assert.equal(decks?.length,parts.length);
    for (const [i, { road, owner }] of parts.entries()) {
      assert.equal(owner,undefined);
      assert.equal(decks[i].boarding,undefined);
      assert.equal(decks[i].axis,undefined);
      assert.equal(decks[i].drive,line.cls<ROAD.PEDESTRIAN || line.cls===ROAD.LINK);
      assert.ok(decks[i].width>0);
      assert.deepEqual(decks[i].pts,Float32Array.from(road.pts));
      assert.deepEqual(decks[i].z,Float32Array.from(road.z, h=>h+ROAD_LIFT));
    }
    const position=parts[0].road.pts;
    const x=tile.originX + (position[0]+position[2])/2, y=tile.originY + (position[1]+position[3])/2;
    const service=createLandmarkBridgeService();
    service.onTileAdded('test',{ children:[] },{...tile,plugins:{'landmarks-norte':{decks}}});
    const proposal=decks[0], h=(proposal.z[0]+proposal.z[1])/2;
    const terrain={h:h-2,water:false};
    const contact=service.deckGround(0,x,y,h,terrain,'walk');
    assert.ok(contact,bridge+' way '+line.id);
    close(contact.h,h);
    assert.equal(Boolean(service.deckGround(0,x,y,h,terrain,'drive')),proposal.drive);
    service.dispose();
  }
});

test('native Carmona keeps its owned variable grade, approach lift and boarding axis', () => {
  const tile=sample(-143,-155,29103113), [line]=tile.roads, deck=bridgeForLine(0,line.id);
  const parts=bridgeRoadParts(tile,line,deck), { decks }=build(tile).data;
  assert.ok(parts.some(p=>p.owner) && parts.some(p=>!p.owner));
  assert.equal(decks.length,parts.length);
  for (const [i, { road, owner }] of parts.entries()) {
    const proposal=decks[i];
    assert.deepEqual(proposal.boarding,deck.range);
    assert.equal(proposal.axis,deck.axis);
    for (const [j,h] of road.z.entries()) {
      const station=bridgeStation(deck.axis,tile.originX+road.pts[2*j],tile.originY+road.pts[2*j+1]);
      close(proposal.z[j],owner ? bridgeDeckHeight(deck.profile,station) : h+ROAD_LIFT);
    }
  }
});

test('collision excludes non-L0, tunnels, rail, malformed and unregistered lines', () => {
  const tile=sample(-77,320,14327274), [road]=tile.roads;
  assert.deepEqual(build(tile,{level:1}),{});
  assert.deepEqual(build({...tile,roads:[{...road,flags:road.flags | RF.TUNNEL}]}),{});
  assert.deepEqual(build({...tile,roads:[{...road,z:road.z.slice(1)}]}),{});
  assert.deepEqual(build({...tile,roads:[{...road,pts:[NaN,...road.pts.slice(1)]}]}),{});
  assert.deepEqual(build({...tile,roads:[{...road,z:[NaN,...road.z.slice(1)]}]}),{});
  assert.deepEqual(build({...tile,roads:[{...road,pts:road.pts.slice(0,2),z:road.z.slice(0,1)}]}),{});
  assert.deepEqual(build({...tile,roads:[{...road,id:0}]}),{});
  const rail=sample(-178,-214,22281159);
  assert.ok(bridgeForLine(0,rail.roads[0].id));
  assert.deepEqual(build(rail),{});
});

