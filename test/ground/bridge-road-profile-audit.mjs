// Read-only coverage check of the Level 2 national road records in the v10 bake.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../shared/tilecodec.js';
import { RF } from '../../shared/enums.js';
import { bridgeTrafficProfile } from '../../client/landmarks/bridge-line-profile.js';
import { profiledBridgeRoad } from '../../client/ground/bridge-roads.js';

const root = process.argv[2] ?? 'data/tiles-v10';
let tiles = 0, bridges = 0, changed = 0, profiledBridges = 0, unmatched = 0;
const ways = new Set(), changedWays = new Set();
for (const zone of [0, 1, 2, 3, 4]) {
  const base = root + '/' + zone + '/2/';
  for (const x of readdirSync(base).filter(entry => /^-?\d+$/.test(entry))) {
    for (const file of readdirSync(base + x).filter(entry => /^-?\d+\.bin\.gz$/.test(entry))) {
      const tile = decodeTile(gunzipSync(readFileSync(base + x + '/' + file)));
      tiles++;
      for (const source of tile.roads) {
        const profile = bridgeTrafficProfile(zone, source.id);
        const graded = profiledBridgeRoad(tile, source);
        if (source.flags & RF.BRIDGE) {
          bridges++;
          ways.add(zone + '/' + source.id);
          if (!profile) unmatched++;
          else profiledBridges++;
        }
        if (!profile) assert.equal(graded, undefined, 'No Ground change on ' + zone + '/' + source.id);
        if (!graded || graded.road === source) continue;
        changed++;
        changedWays.add(zone + '/' + source.id);
        assert.ok(profile && zone === 0);
        assert.equal(graded.road.flags, source.flags);
        assert.equal(graded.road.layer, source.layer);
      }
    }
  }
}
console.log(JSON.stringify({ tiles, bridges, bridgeWays: ways.size, unmatched, profiledBridges,
  changed, changedWays: [...changedWays].sort() }));
