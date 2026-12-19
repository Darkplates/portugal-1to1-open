import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  CREEP_CAP, DISPLAY_CAP, ESCAPE_AFTER_MS, LOADING_STAGES, createLoadingProgress, escapeAvailable, loadingReady,
  mapFraction, shaderFraction, stageSpan,
} from '../../client/engine/loading-progress.js';
import { createLoadingScreen } from '../../client/engine/loading-screen.js';

test('loading stages share the whole bar in boot order', () => {
  assert.deepEqual(LOADING_STAGES.map(stage => stage.id), ['code', 'benchmark', 'modules', 'shaders', 'map']);
  const total = LOADING_STAGES.reduce((sum, stage) => sum + stage.weight, 0);
  assert.ok(Math.abs(total - 1) < 1e-9);
  assert.equal(stageSpan('code').start, 0);
  assert.ok(Math.abs(stageSpan('map').end - 1) < 1e-9);
  assert.ok(Math.abs(stageSpan('shaders').start - stageSpan('modules').end) < 1e-9);
  assert.throws(() => stageSpan('nope'), RangeError);
});

test('a stage without measurable progress creeps towards its end without reaching it', () => {
  const progress = createLoadingProgress({ now: 0 });
  const { end } = stageSpan('code');
  let previous = 0;
  for (let at = 100; at <= 600_000; at += 100) {
    const value = progress.tick(at);
    assert.ok(value >= previous, `moved backwards at ${at} ms`);
    previous = value;
  }
  assert.ok(previous < end, 'reached the end of the stage on creep alone');
  assert.ok(previous > end * CREEP_CAP * 0.95, 'froze far short of the stage end');
});

test('the bar never moves backwards: earlier stages, smaller measurements and a high start are ignored', () => {
  const progress = createLoadingProgress({ now: 0, initial: 0.1 });
  assert.equal(progress.tick(0), 0.1);
  assert.equal(progress.enter('modules', 10), true);
  assert.equal(progress.enter('benchmark', 20), false);
  assert.equal(progress.enter('modules', 20), false);
  assert.equal(progress.stage.id, 'modules');
  progress.measure(0.8);
  const high = progress.tick(5_000);
  progress.measure(0.2);
  assert.ok(progress.tick(5_100) >= high);
  // Entering a stage whose start lies below the current value holds the bar rather than dropping it.
  const late = createLoadingProgress({ now: 0, initial: 0.5 });
  late.enter('modules', 0);
  assert.ok(late.tick(16) >= 0.5);
});

test('the bar eases towards its target instead of jumping, and only shows 100% when complete', () => {
  const progress = createLoadingProgress({ now: 0 });
  progress.enter('map', 0);
  progress.measure(1);
  const first = progress.tick(16);
  assert.ok(first > 0 && first < stageSpan('map').start, 'jumped straight to the target');
  for (let at = 32; at < 60_000; at += 16) progress.tick(at);
  assert.ok(progress.value <= DISPLAY_CAP);
  assert.ok(progress.value < 1);
  progress.complete();
  for (let at = 60_000; at < 70_000; at += 16) progress.tick(at);
  assert.equal(progress.value, 1);
});

test('a skipped benchmark hands its share to the next stage', () => {
  const progress = createLoadingProgress({ now: 0 });
  progress.enter('modules', 1_000);
  assert.ok(progress.target(1_000) >= stageSpan('modules').start);
});

test('the screen is dismissed once the occupied tile is visible and shader warm-up has finished', () => {
  assert.equal(loadingReady({}), false);
  assert.equal(loadingReady({ startup: { firstVisibleL0Ms: null } }), false);
  assert.equal(loadingReady({ startup: { firstVisibleL0Ms: 0 } }), true, 'zero milliseconds still counts as visible');
  assert.equal(loadingReady({ startup: { firstVisibleL0Ms: 900 }, programsPending: true }), false);
  assert.equal(loadingReady({ startup: { firstVisibleL0Ms: 900, firstVisible9Ms: null } }), true);
  assert.equal(loadingReady({ startup: { firstVisibleL0Ms: null, groundUnavailable: true } }), true);
});

test('the escape button becomes available after twenty seconds on screen', () => {
  assert.equal(ESCAPE_AFTER_MS, 20_000);
  assert.equal(escapeAvailable(0, 19_999), false);
  assert.equal(escapeAvailable(0, 20_000), true);
  assert.equal(escapeAvailable(5_000, 24_000), false);
});

test('map and shader progress are measured against the largest pending count seen', () => {
  const seen = {};
  assert.equal(mapFraction(null, seen), 0);
  assert.equal(mapFraction({ pending: 16, nearbyPending: 9, firstL0Ms: null, firstVisibleL0Ms: null }, seen), 0);
  assert.equal(mapFraction({ pending: 8, nearbyPending: 9, firstL0Ms: null, firstVisibleL0Ms: null }, seen), 0.3);
  assert.equal(mapFraction({ pending: 8, nearbyPending: 9, firstL0Ms: 400, firstVisibleL0Ms: null }, seen), 0.75);
  assert.equal(mapFraction({ pending: 8, nearbyPending: 9, firstL0Ms: 400, firstVisibleL0Ms: 450 }, seen), 1);
  const programs = {};
  assert.equal(shaderFraction(40, programs), 0);
  assert.equal(shaderFraction(10, programs), 0.75);
  assert.equal(shaderFraction(undefined, programs), 0);
});

function fakeDocument({ classes = [] } = {}) {
  const frames = [], timers = [];
  let now = 0;
  const element = (extra = {}) => ({
    hidden: false, textContent: '', style: {}, attributes: {}, listeners: {},
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    classList: classSet(),
    ...extra,
  });
  function classSet(initial = []) {
    const set = new Set(initial);
    return { add: name => set.add(name), contains: name => set.has(name) };
  }
  const bar = element();
  const elements = {
    'loading-screen': element({ querySelector: () => bar, contains: () => false }),
    'loading-fill': element(), 'loading-stage': element(), 'loading-percent': element(),
    'loading-enter': element({ hidden: true }), 'loading-error': element({ hidden: true }),
  };
  const view = {
    performance: { now: () => now },
    requestAnimationFrame(fn) { frames.push(fn); return frames.length; },
    cancelAnimationFrame() {},
    setTimeout(fn) { timers.push(fn); },
    getComputedStyle: () => ({ transform: 'none' }),
    matchMedia: () => ({ matches: false }),
  };
  const doc = { getElementById: id => elements[id] ?? null, documentElement: { classList: classSet(classes) },
    defaultView: view, activeElement: null };
  return {
    doc, elements,
    advance(ms) {
      now += ms;
      const pending = frames.splice(0);
      for (const fn of pending) fn(now);
    },
    flushTimers() { for (const fn of timers.splice(0)) fn(); },
  };
}

test('QA modes leave the loading screen inert', () => {
  const page = fakeDocument({ classes: ['no-loading-screen'] });
  const screen = createLoadingScreen(page.doc);
  assert.equal(screen.active, false);
  screen.update({ startup: { firstVisibleL0Ms: 1 } });
  assert.equal(page.elements['loading-screen'].hidden, false, 'an inert screen must not touch the page');
  assert.equal(createLoadingScreen({ getElementById: () => null }).active, false);
});

test('the loading screen follows the stages, offers an escape and fades out when the world stands', () => {
  const page = fakeDocument();
  const screen = createLoadingScreen(page.doc);
  const html = page.doc.documentElement.classList;
  page.advance(16);
  assert.equal(page.elements['loading-stage'].textContent, 'Loading the game code…');
  screen.enter('modules');
  screen.enter('shaders');
  screen.update({ programsPending: true, programs: 20, startup: { firstVisibleL0Ms: 300 } });
  page.advance(16);
  assert.equal(page.elements['loading-stage'].textContent, 'Compiling shaders…');
  assert.equal(screen.active, true, 'dismissed while shaders were still warming');
  assert.equal(page.elements['loading-enter'].hidden, true);
  page.advance(ESCAPE_AFTER_MS);
  assert.equal(page.elements['loading-enter'].hidden, false);
  screen.update({ programsPending: false, startup: { firstVisibleL0Ms: null, pending: 4, nearbyPending: 9 } });
  page.advance(16);
  assert.equal(page.elements['loading-stage'].textContent, 'Building the map around you…');
  assert.equal(screen.active, true);
  screen.update({ programsPending: false, startup: { firstVisibleL0Ms: 1_200 } });
  page.advance(16);
  assert.equal(screen.active, false);
  assert.equal(html.contains('loading-leaving'), true);
  assert.equal(page.elements['loading-percent'].textContent, '100%');
  page.flushTimers();
  assert.equal(html.contains('loading-done'), true);
  assert.equal(page.elements['loading-screen'].hidden, true);
});

test('the escape button and a failure are handled on the loading screen', () => {
  const page = fakeDocument();
  const screen = createLoadingScreen(page.doc);
  screen.fail('The world could not start. Check the browser console for details.');
  assert.equal(page.elements['loading-error'].hidden, false);
  assert.equal(page.elements['loading-error'].textContent, 'The world could not start. Check the browser console for details.');
  screen.update({ startup: { firstVisibleL0Ms: 5 } });
  page.advance(16);
  assert.equal(screen.active, true, 'a failed start must not fade into a broken world');
  page.elements['loading-enter'].listeners.click();
  assert.equal(screen.active, false);
});

test('the static page keeps the QA hooks and hides the loading screen for capture modes before first paint', () => {
  const html = readFileSync(new URL('../../client/index.html', import.meta.url), 'utf8');
  const head = html.slice(0, html.indexOf('</head>'));
  assert.match(head, /manual'\) === '1'/);
  assert.match(head, /selftest'\) === '1'/);
  assert.match(head, /classList\.add\('no-loading-screen'\)/);
  assert.ok(head.indexOf('no-loading-screen') < head.indexOf('hud.css'), 'the class must be set before the stylesheet paints');
  assert.match(html, /id="boot-state"[^>]*role="status"/);
  // tools/qa/capture.mjs reads the first [role=status] in the page.
  assert.ok(!/role="status"/.test(html.slice(0, html.indexOf('id="boot-state"'))), 'boot-state must be the first status element');
  for (const id of ['place-name', 'coordinates', 'open-search', 'open-settings', 'open-map', 'mini-map', 'local-time',
    'time-of-day', 'sky-date', 'debug', 'stats', 'frame-stats', 'mode', 'speed', 'loading-screen']) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  assert.match(html, /href="https:\/\/github\.com\/Darkplates\/portugal-1to1-open#run" target="_blank" rel="noopener"/);
  const css = readFileSync(new URL('../../client/engine/hud.css', import.meta.url), 'utf8');
  assert.match(css, /\.no-loading-screen \.loading-screen/);
  assert.match(css, /prefers-reduced-motion/);
});
