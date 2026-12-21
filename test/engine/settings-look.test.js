import assert from 'node:assert/strict';
import test from 'node:test';
import { createSettingsMenu, lookOptions } from '../../client/engine/settings-menu.js';
import { SETTINGS_KEY, loadSettings, saveSettings } from '../../client/engine/settings.js';
import { LOOKS } from '../../client/render/looks.js';

const element = tag => ({ tag, children: [], replaceChildren(...nodes) { this.children = nodes; } });

function fakeMenu({ getLook, preferences = { renderScale: 1, fov: 67, volume: 0.7, muted: false } } = {}) {
  const listeners = {}, calls = [];
  const fields = Object.fromEntries(['quality', 'renderScale', 'fov', 'timeScale', 'volume', 'muted', 'look', 'weather']
    .map(name => [name, { ...element('select'), name, value: '', checked: false }]));
  const form = { elements: fields, addEventListener: (type, fn) => { listeners[type] = fn; } };
  const weatherField = element('label'), audioField = element('label');
  const dialog = {
    querySelector: selector => selector === '.settings-grid' ? form : selector === '[data-weather]' ? weatherField : audioField,
    showModal() {},
  };
  globalThis.document = {
    getElementById: id => id === 'settings' ? dialog : element('ul'),
    createElement: element,
    activeElement: null,
  };
  const menu = createSettingsMenu({
    update: (name, value) => calls.push([name, value]), setDate() {}, setTime() {},
    settings: { quality: 'high', timeScale: 0 }, preferences, services: {}, getLook,
  });
  return { menu, fields, calls, change: target => listeners.change({ target }) };
}

test('look select lists Auto, Natural, Plain, Anime, then every other preset under More looks', () => {
  const { fields } = fakeMenu();
  const [auto, natural, plain, anime, group] = fields.look.children;
  assert.deepEqual([auto, natural, plain, anime].map(o => [o.value, o.textContent]),
    [['auto', 'Auto'], ['natural', 'Natural'], ['current', 'Plain'], ['anime', 'Anime']]);
  assert.equal(group.tag, 'optgroup');
  assert.equal(group.label, 'More looks');
  const rest = Object.keys(LOOKS).filter(name => !['natural', 'current', 'anime'].includes(name));
  assert.deepEqual(group.children.map(o => o.value), rest);
  assert.deepEqual(group.children.map(o => o.textContent), rest);
});

test('look options follow the presets passed in', () => {
  const { main, more } = lookOptions({ current: {}, anime: {}, neon: {} });
  assert.deepEqual(main.map(o => o.value), ['auto', 'current', 'anime']);
  assert.deepEqual(more.map(o => o.value), ['neon']);
});

test('changing the look select calls update with the chosen value, Auto included', () => {
  const { fields, calls, change } = fakeMenu();
  change({ name: 'look', value: 'anime' });
  change({ name: 'look', value: 'auto' });
  assert.deepEqual(calls, [['look', 'anime'], ['look', 'auto']]);
  assert.equal(fields.look.value, 'auto');
});

test('look select shows the look in effect: live choice, then saved, then Auto', () => {
  const live = fakeMenu({ getLook: () => 'ink' });
  live.menu.sync();
  assert.equal(live.fields.look.value, 'ink');
  const saved = fakeMenu({ preferences: { renderScale: 1, fov: 67, volume: 0.7, muted: false, look: 'toon' } });
  saved.menu.sync();
  assert.equal(saved.fields.look.value, 'toon');
});

test('saved look is validated on load and URL looks are never written by saveSettings', () => {
  const records = new Map(), storage = { getItem: key => records.get(key), setItem: (key, value) => records.set(key, value) };
  assert.equal(loadSettings(storage).look, null);
  records.set(SETTINGS_KEY, JSON.stringify({ quality: 'high', look: 'ink' }));
  assert.equal(loadSettings(storage).look, 'ink');
  records.set(SETTINGS_KEY, JSON.stringify({ quality: 'high', look: 'not-a-look' }));
  assert.equal(loadSettings(storage).look, null);
  records.set(SETTINGS_KEY, JSON.stringify({ quality: 'high', look: { evil: true } }));
  assert.equal(loadSettings(storage).look, null);
  // A URL look only changes the live choice; preferences.look stays as loaded and is what gets saved.
  const prefs = loadSettings(storage);
  saveSettings(storage, prefs);
  assert.equal(JSON.parse(records.get(SETTINGS_KEY)).look, null);
});
