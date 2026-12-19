import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FEATURED_KINDS, FEATURED_PLACES, FEATURED_REGIONS, featuredGroups } from '../../client/engine/featured-places.js';
import { keyHints } from '../../client/engine/key-hints.js';
import { mapTileRequests, tileBoundsFor } from '../../client/engine/map-data.js';
import {
  MAX_SCALE, MINI_DEFAULT, MINI_SCALES, MIN_SCALE, REGIONS, ZOOM_STEP, clampScale, easeInOutCubic, fitView,
  formatCoordinates, formatDistance, haversine, nearestLabel, regionBounds, regionForZone, scaleBar, spotTitle, viewTransition,
  zoomAbout,
} from '../../client/engine/map-view.js';
import { MODES } from '../../client/engine/player.js';
import { project, unproject, zoneForLonLat } from '../../shared/geo.js';

const html = readFileSync(new URL('../../client/index.html', import.meta.url), 'utf8');
const controls = html.slice(html.indexOf('<dl class="controls-list">'), html.indexOf('</dl>'));
const inside = (bounds, e, n) => e >= bounds.west && e <= bounds.east && n >= bounds.south && n <= bounds.north;

test('zoom is clamped and keeps the point under the cursor fixed', () => {
  assert.equal(clampScale(0.1), MIN_SCALE);
  assert.equal(clampScale(1e9), MAX_SCALE);
  assert.equal(clampScale(Number.NaN), MIN_SCALE);
  const view = { zone: 0, e: 1000, n: -500, scale: 20 };
  const before = [view.e + (700 - 400) * view.scale, view.n - (150 - 300) * view.scale];
  const next = zoomAbout(view, 0.5, 700, 150, 800, 600);
  assert.equal(next.scale, 10);
  assert.deepEqual([next.e + (700 - 400) * next.scale, next.n - (150 - 300) * next.scale], before);
  assert.equal(next.zone, 0);
  const capped = zoomAbout({ ...view, scale: MIN_SCALE }, ZOOM_STEP, 100, 100, 800, 600);
  assert.deepEqual(capped, { ...view, scale: MIN_SCALE }, 'zooming past the limit does not drift the view');
});

test('every region frames its island group, and the whole mainland fits a small window at the far limit', () => {
  assert.deepEqual(REGIONS.map(region => region.zone), [0, 1, 2, 3, 4]);
  for (const region of REGIONS) {
    assert.equal(regionForZone(region.zone), region);
    const bounds = regionBounds(region);
    const view = fitView(region.zone, bounds, 1400, 900);
    assert.ok(view.scale > MIN_SCALE && view.scale < MAX_SCALE, region.id);
    assert.ok(inside(bounds, view.e, view.n));
  }
  const mainland = regionBounds(REGIONS[0]);
  // The map above its bottom sheet on an 800 × 600 screen is roughly 780 × 300 pixels.
  const small = (mainland.north - mainland.south) / (300 * 0.88);
  assert.ok(small <= MAX_SCALE, `the mainland needs ${Math.round(small)} m/px`);
});

test('the view transition eases between the two views, zooms out on long moves and honours reduced motion', () => {
  const from = { zone: 0, e: -87_000, n: -106_000, scale: 10 };
  const to = { zone: 0, e: -40_000, n: 164_000, scale: 10 };
  const move = viewTransition(from, to, 1200);
  assert.ok(move.duration >= 320 && move.duration <= 1600);
  const start = move.at(0), end = move.at(1), middle = move.at(0.5);
  assert.ok(Math.abs(start.e - from.e) < 1e-6 && Math.abs(start.n - from.n) < 1e-6 && Math.abs(start.scale - 10) < 1e-9);
  assert.deepEqual(end, to);
  assert.ok(middle.scale > 100, 'a 275 km move zooms out on the way');
  assert.equal(viewTransition(from, to, 1200, { reduced: true }).duration, 0);
  assert.deepEqual(viewTransition(from, to, 1200, { reduced: true }).at(0), to);
  assert.equal(viewTransition(from, { ...to, zone: 1 }, 1200).duration, 0, 'different projections are never interpolated');
  assert.equal(viewTransition(from, from, 1200).duration, 0);
  const zoomOnly = viewTransition(from, { ...from, scale: 40 }, 1200);
  assert.ok(zoomOnly.at(0.5).scale > 10 && zoomOnly.at(0.5).scale < 40);
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(1), 1);
  assert.equal(easeInOutCubic(0.5), 0.5);
});

test('the scale bar picks a round length that fits', () => {
  assert.deepEqual(scaleBar(10, 110), { meters: 1000, px: 100, label: '1 km' });
  assert.deepEqual(scaleBar(3, 110), { meters: 200, px: 200 / 3, label: '200 m' });
  assert.equal(scaleBar(2400, 110).label, '200 km');
  for (const scale of [3, 7.7, 30, 123, 999, 2400]) {
    const bar = scaleBar(scale, 110);
    assert.ok(bar.px <= 110 && bar.px > 110 / 5.01, `${scale}: ${bar.px}`);
    assert.match(String(bar.meters), /^[125]0*$/);
  }
});

test('distances and coordinates are formatted for the card', () => {
  assert.equal(formatDistance(0), '0 m');
  assert.equal(formatDistance(846), '850 m');
  assert.equal(formatDistance(4_240), '4.2 km');
  assert.equal(formatDistance(274_600), '275 km');
  assert.equal(formatDistance(1_234_567), '1,235 km');
  assert.equal(formatDistance(Number.NaN), '');
  assert.equal(formatCoordinates(38.70775, -9.13659), '38.70775° N · 9.13659° W');
  const lisbonPorto = haversine(38.70775, -9.13659, 41.15022, -8.61035);
  assert.ok(lisbonPorto > 270_000 && lisbonPorto < 276_000, String(lisbonPorto));
  assert.equal(haversine(1, 2, 1, 2), 0);
});

test('the nearest label is the closest named place of the same zone within reach', () => {
  const labels = [
    { name: 'Far', zone: 0, e: 900, n: 0 },
    { name: 'Near', zone: 0, e: 120, n: 50 },
    { name: 'Other zone', zone: 1, e: 1, n: 1 },
    { name: '', zone: 0, e: 0, n: 0 },
    null,
  ];
  assert.deepEqual(nearestLabel(labels, { zone: 0, e: 0, n: 0 }, 500), { name: 'Near', distance: 130 });
  assert.equal(nearestLabel(labels, { zone: 0, e: 0, n: 0 }, 100), null);
  assert.equal(nearestLabel(labels, { zone: 2, e: 0, n: 0 }, 1e9), null);
  assert.equal(spotTitle({ name: 'Near', distance: 130 }), 'Near');
  assert.equal(spotTitle({ name: 'Sintra', distance: 2_400 }), 'Near Sintra');
  assert.equal(spotTitle(null), 'Unnamed spot');
});

test('the key bar only shows bindings that exist, follows the mode and keeps the essentials at every width', () => {
  const known = new Set(['W', 'A', 'S', 'D', 'Shift', 'Space', 'C', 'F', 'T', 'M', 'Esc']);
  const listed = new Set([...controls.matchAll(/<kbd>([^<]+)<\/kbd>/g)].flatMap(match => match[1].split(' ')));
  assert.ok(listed.has('Space') && listed.has('W'));
  for (const mode of MODES) {
    const hints = keyHints(mode);
    assert.ok(hints.length >= 5 && hints.length <= 8, mode);
    for (const hint of hints) {
      assert.ok([1, 2, 3].includes(hint.tier), `${mode} ${hint.label}`);
      assert.ok(hint.label);
      for (const key of hint.keys ?? []) {
        assert.ok(known.has(key), key);
        assert.ok(listed.has(key), `${key} is in the Settings controls list`);
      }
      if (hint.mouse) assert.ok(['click', 'wheel'].includes(hint.mouse));
    }
    const essential = hints.filter(hint => hint.tier === 1).map(hint => hint.keys?.join(''));
    assert.ok(essential.includes('F') && essential.includes('M'), mode);
  }
  assert.deepEqual(keyHints('walk').find(hint => hint.keys?.[0] === 'F').label, 'Drive');
  assert.deepEqual(keyHints('drive').find(hint => hint.keys?.[0] === 'F').label, 'Fly');
  assert.deepEqual(keyHints('fly').find(hint => hint.keys?.[0] === 'F').label, 'Walk');
  assert.ok(keyHints('fly').some(hint => hint.keys?.includes('Space') && hint.keys.includes('C')));
  assert.ok(keyHints('fly').some(hint => hint.mouse === 'wheel'), 'the wheel changes flight speed');
  assert.ok(!keyHints('walk').some(hint => hint.keys?.includes('Space')), 'Space does nothing on foot');
  assert.deepEqual(keyHints('nonsense'), keyHints('walk'));
});

test('featured destinations cover every region and island group with finite coordinates inside their zone', () => {
  const groups = featuredGroups();
  assert.deepEqual(groups.map(group => group.id), FEATURED_REGIONS.map(region => region.id));
  const names = new Set();
  for (const place of FEATURED_PLACES) {
    assert.ok(Object.isFrozen(place));
    assert.ok(place.name && !names.has(place.name), place.name);
    names.add(place.name);
    assert.ok(FEATURED_KINDS.includes(place.kind), place.name);
    assert.ok(Number.isFinite(place.lat) && Number.isFinite(place.lon), place.name);
    assert.equal(zoneForLonLat(place.lon, place.lat), place.zone, `${place.name} is in zone ${place.zone}`);
    const [e, n] = project(place.zone, place.lon, place.lat);
    assert.ok(inside(regionBounds(regionForZone(place.zone)), e, n), `${place.name} is inside its region frame`);
    const [lon, lat] = unproject(place.zone, e, n);
    assert.ok(Math.abs(lon - place.lon) < 1e-6 && Math.abs(lat - place.lat) < 1e-6);
  }
  for (const zone of [0, 1, 2, 3, 4]) assert.ok(FEATURED_PLACES.some(place => place.zone === zone), `zone ${zone}`);
  for (const group of groups) assert.ok(group.places.length >= 2, group.id);
  for (const name of ['Lisboa', 'Porto', 'Coimbra', 'Faro', 'Funchal', 'Ponta Delgada', 'Angra do Heroísmo']) {
    assert.ok(names.has(name), name);
  }
});

test('far zoom-out tile requests stay inside the known tiles and under the cap', () => {
  const status = { tiles: { sources: [
    { zones: { 0: { levels: { 2: { minX: -15, maxX: 23, minY: -47, maxY: 45 }, 3: { minX: -4, maxX: 5, minY: -12, maxY: 11 } } } } },
    { zones: { 0: { levels: { 3: { minX: -5, maxX: 4, minY: -12, maxY: 10 } } }, 1: { levels: { 3: { minX: -8, maxX: 8, minY: -15, maxY: 7 } } } } },
    { zones: { 0: { levels: { 3: { minX: 'x' } } } } },
  ] } };
  const bounds = tileBoundsFor(status, 0);
  assert.deepEqual(bounds[3], { minX: -5, maxX: 5, minY: -12, maxY: 11 });
  assert.equal(tileBoundsFor(status, 4), undefined);
  assert.equal(tileBoundsFor(null, 0), undefined);
  const view = fitView(0, regionBounds(REGIONS[0]), 780, 300);
  view.scale = MAX_SCALE;
  const unbounded = mapTileRequests(view, 1920, 1080);
  const requests = mapTileRequests(view, 1920, 1080, { bounds, limit: 288 });
  assert.ok(unbounded.length > requests.length);
  assert.equal(requests.length, 11 * 24);
  assert.ok(requests.every(({ level, x, y }) => level === 3 && x >= -5 && x <= 5 && y >= -12 && y <= 11));
  const capped = mapTileRequests(view, 1920, 1080, { limit: 50 });
  assert.equal(capped.length, 50);
  assert.deepEqual(capped, unbounded.slice(0, 50), 'the cap keeps the tiles nearest the centre');
});

test('mini-map zoom levels are ordered and the default is the middle detail', () => {
  assert.ok(MINI_SCALES.every((scale, i) => i === 0 || scale > MINI_SCALES[i - 1]));
  assert.equal(MINI_SCALES[MINI_DEFAULT], 12, 'the default keeps the old fixed mini-map scale');
});

test('the page keeps the map ids and puts the new map controls and key bar in the markup', () => {
  for (const id of ['map', 'map-zone', 'map-center', 'map-in', 'map-out', 'map-scale', 'full-map', 'open-map', 'mini-map',
    'open-map-button', 'key-bar', 'map-query', 'map-results', 'map-featured', 'map-regions', 'map-card', 'map-travel',
    'map-card-title', 'map-card-close', 'mini-map-scale', 'map-scale-bar']) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  assert.match(html, /name="arrival" value="walk"/);
  assert.match(html, /name="arrival" value="fly"/);
  assert.match(html, /<h1 id="map-title">Explore Portugal<\/h1>/);
  assert.ok(!html.includes('class="controls"'), 'the old hint line is replaced by the key bar');
});
