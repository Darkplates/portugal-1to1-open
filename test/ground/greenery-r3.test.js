import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { AREA, LC } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { build } from '../../client/landscape/build.js';
import { COVER } from '../../client/landscape/biomes.js';
import { readBridgeTile } from './bridge-contact-screen.mjs';
import { nativeAngle } from './ground-programs.mjs';
import { contains, ringBounds } from '../../client/ground/water-footprint.js';
import cameras from '../../tools/qa/cameras/greenery-r1.json' with { type: 'json' };

const bake = 'data/tiles-v10';
const hasBake = existsSync(`${bake}/manifest.json`);

function coverAt(lon, lat) {
  const [e, n] = project(0, lon, lat);
  const tile = readBridgeTile(bake, [0, ...tileOf(0, e, n)].join('/'));
  const { side, mask } = build(tile).data;
  const x = Math.floor((e - tile.originX) * side / tile.size);
  const y = Math.floor((n - tile.originY) * side / tile.size);
  const i = 4 * (y * side + x);
  return { tile, e, n, cover: Array.from(mask.subarray(i, i + 2)) };
}

test('the Gerês camera looks across the mapped meadow at eye height', { skip: !hasBake }, () => {
  const { lon, lat, yaw, eye } = cameras.find(camera => camera.name === 'geres-meadow');
  const mapped = coverAt(lon, lat);
  const { tile, e, n } = mapped;
  const area = tile.areas.find(area => area.id === 183332357 && area.cls === AREA.GRASS);
  assert.ok(area);
  assert.equal(eye, 1.65);
  const shape = { ...ringBounds(area.rings), rings: area.rings };
  for (const distance of [0, 5, 10]) {
    assert.ok(contains(shape, e - tile.originX - distance * Math.sin(yaw),
      n - tile.originY + distance * Math.cos(yaw)));
  }
  assert.deepEqual(mapped.cover, [LC.GRASS, COVER.GRASS]);
});

test('Leonte is green in June and the mapped meadow only warms in late August', { skip: !nativeAngle || !hasBake }, t => {
  const output = execFileSync(process.execPath, ['test/ground/greenery-angle.mjs', 'geres-meadow'],
    { encoding: 'utf8' });
  const { frames } = JSON.parse(output.trim().split('\n').at(-1));
  const tone = name => frames.find(frame => frame.name === name).tone;
  const [reference, june] = tone('geres-meadow');
  const [, early] = tone('geres-meadow-early-august');
  const [, late] = tone('geres-meadow-late-august');
  assert.ok(june.green > 0.045 && june.green > reference.green + 0.02);
  assert.ok(Math.abs(early.green - june.green) < 0.01);
  assert.ok(late.green < early.green - 0.015);
  t.diagnostic(JSON.stringify({ june: [reference.green, june.green], early: early.green, late: late.green }));
});
