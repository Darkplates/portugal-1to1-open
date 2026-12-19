// node --import ./test/ground/w354-survey.mjs test/ground/w354-roadside-audit.mjs
// Read-only check of the national snapshot against the local OSM extract.
import assert from 'node:assert/strict';
import { readPbf } from '../../pipeline/osm/pbf.js';
import { project } from '../../shared/geo.js';
import { ROAD } from '../../shared/enums.js';
import { specialLane } from '../../client/ground/roadside-paint.js';

const path = 'data/raw/portugal-latest.osm.pbf';
const nodes = new Map(), ways = new Map(), red = new Set(), green = new Set();
for await (const block of readPbf(path,{threads:3})) {
  for (const n of block.nodes ?? []) for (const {tags,index:i} of n.tagged) {
    const via = tags['payment:via_verde'];
    const only = via === 'only' || (via === 'yes' && tags['payment:cash'] === 'no');
    if (!only && tags.barrier !== 'toll_booth') continue;
    const [x,y] = project(0,n.lons[i]/1e7,n.lats[i]/1e7).map(v => v-512*Math.floor(v/512));
    nodes.set(n.ids[i],{x,y,only,distance:0});
  }
  for (const {id,tags,refs} of block.ways ?? []) {
    if (tags.highway === 'cycleway') {
      const colour = tags['surface:colour'] ?? tags.colour;
      if (colour !== 'red' && colour !== 'green') continue;
      assert.equal(specialLane({id,cls:ROAD.CYCLEWAY}),colour === 'red' ? 48 : 51);
      (colour === 'red' ? red : green).add(id);
    }
    if (tags.lanes !== '1' || !/^(motorway|trunk)(_link)?$/.test(tags.highway)) continue;
    for (const node of refs) {
      const gate = nodes.get(node);
      if (gate && (!ways.has(id) || gate.only)) ways.set(id,gate);
    }
  }
}
let exclusive=0;
for (const [id,gate] of ways) {
  const mode=specialLane({id,cls:ROAD.LINK,lanes:1},{points:[gate]});
  assert.equal(mode,gate.only ? 3952 : 3904,'Way '+id);
  if (gate.only) exclusive++;
}
const counts = [red.size,green.size,exclusive,ways.size-exclusive];
assert.deepEqual(counts,[19,14,79,136]);
console.log('OSM cycle red, cycle green, exclusive Via Verde, other booths',counts);
