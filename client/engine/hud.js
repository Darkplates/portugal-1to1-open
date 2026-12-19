import { createKeyBar } from './key-bar.js';
import { MOCK_PLACES } from './mock.js';

const byId = id => document.getElementById(id);
const normalize = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const coord = (value, positive, negative) => `${Math.abs(value).toFixed(5)}° ${value < 0 ? negative : positive}`;

export function formatFrameStats({ passes = {} }) {
  const line = ([key, { draws, tris }]) => `${key}  ${draws} / ${tris.toLocaleString('en-GB')}`;
  return [
    'Passes · draws / triangles',
    ...Object.entries(passes).flatMap(entry => [
      line(entry),
      ...Object.entries(entry[1].byPrefix).sort((a, b) => b[1].draws - a[1].draws).map(prefix => `  ${line(prefix)}`),
    ]),
  ].join('\n');
}

export async function searchPlaces(query, mock, signal) {
  if (mock) {
    const words = normalize(query.trim()).split(/\s+/);
    return MOCK_PLACES.filter(place => words.every(word => normalize(place.name).includes(word)));
  }
  const params = new URLSearchParams({ q: query, limit: 10 });
  const response = await fetch(`/api/places?${params}`, { signal });
  if (!response.ok) throw new Error(`Place search returned HTTP ${response.status}`);
  const results = await response.json();
  return results.filter(place => Number.isFinite(place.lat) && Number.isFinite(place.lon))
    .map(place => ({ lat: place.lat, lon: place.lon, name: place.n }));
}

export function createHud({ mock, selectPlace, changeTime, changeDate }) {
  const date = byId('sky-date'), time = byId('time-of-day'), clock = byId('local-time');
  const dialog = byId('search'), input = byId('place-query'), list = byId('search-results');
  const searchStatus = byId('search-status'), debug = byId('debug'), boot = byId('boot-state');
  const location = byId('place-name'), coordinates = byId('coordinates'), modeName = byId('mode'), speedName = byId('speed');
  const statsText = byId('stats');
  const clockGlyph = byId('clock-glyph');
  const passes = byId('frame-stats');
  // The bottom key bar follows the movement mode; it is rebuilt only when the mode changes.
  const keyBar = createKeyBar(byId('key-bar'));
  let pending = null, timer = null, current = [], groundMessage;

  async function search() {
    if (!dialog.open) return;
    const controller = new AbortController();
    pending = controller;
    try {
      const results = await searchPlaces(input.value, mock, controller.signal);
      if (controller.signal.aborted) return;
      current = results;
      searchStatus.textContent = results.length ? '' : 'No matching places';
      list.replaceChildren(...results.map(place => {
        const row = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = place.name;
        button.addEventListener('click', () => choose(place));
        row.append(button);
        return row;
      }));
    } catch (error) {
      if (!controller.signal.aborted) searchStatus.textContent = 'Place search is unavailable';
    }
  }

  function choose(place) {
    dialog.close();
    selectPlace(place);
  }

  function openSearch() {
    if (dialog.open) return;
    document.exitPointerLock();
    dialog.showModal();
    input.value = '';
    input.focus();
    search();
  }

  byId('open-search').addEventListener('click', openSearch);
  // The map pill in the top-right row opens the same dialog as the mini-map card.
  byId('open-map-button')?.addEventListener('click', () => byId('open-map')?.click());
  dialog.addEventListener('close', () => {
    pending?.abort();
    clearTimeout(timer);
    list.replaceChildren();
    searchStatus.textContent = '';
    current = [];
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  input.addEventListener('input', () => {
    pending?.abort();
    clearTimeout(timer);
    list.replaceChildren();
    searchStatus.textContent = 'Searching…';
    current = [];
    timer = setTimeout(search, 160);
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && current.length) {
      event.preventDefault();
      choose(current[0]);
    } else if (event.key === 'ArrowDown') list.querySelector('button')?.focus();
  });
  time.addEventListener('input', () => changeTime(Number(time.value) / 60));
  date.addEventListener('change', () => { if (date.value) changeDate(date.value); });

  return {
    openSearch,
    isSearching: () => dialog.open,
    showDebug: shown => { debug.hidden = !shown; },
    setTime(hour, day) {
      const minutes = Math.round(hour * 60);
      time.value = minutes;
      clock.textContent = `${Math.floor(minutes / 60).toString().padStart(2, '0')}:${(minutes % 60).toString().padStart(2, '0')}`;
      date.value = day;
      // Sun or moon glyph in the time pill; a fixed civil-time split is enough for an icon.
      clockGlyph?.setAttribute?.('data-phase', minutes >= 6 * 60 + 30 && minutes < 20 * 60 + 30 ? 'day' : 'night');
    },
    ready(message = '') {
      message = groundMessage ?? message;
      boot.hidden = !message;
      boot.textContent = message;
    },
    update({ lat, lon, name, player, metrics }) {
      if (player.teleportPending) groundMessage = 'Loading ground…';
      else if (metrics.startup?.groundUnavailable) {
        groundMessage = player.spawning ? 'Ground unavailable here · F to change mode' : '';
      } else groundMessage = metrics.startup?.firstVisibleL0Ms === null ? 'Loading ground…' : undefined;
      location.textContent = name || 'Portugal';
      coordinates.textContent = `${coord(lat, 'N', 'S')} · ${coord(lon, 'E', 'W')} · ${Math.round(player.h)} m`;
      modeName.textContent = player.mode[0].toUpperCase() + player.mode.slice(1);
      keyBar.show(player.mode);
      speedName.textContent = `${(player.speed * 3.6).toFixed(1)} km/h`;
      statsText.textContent = `${metrics.fps.toFixed(1)} FPS · ${metrics.draws} draws\n${metrics.tris.toLocaleString('en-GB')} triangles\n` +
        `Tiles  ${Object.values(metrics.tiles).join(' / ')}\n${metrics.pending} pending · ${metrics.memMB.toFixed(1)} MiB`;
      if (!debug.hidden && passes) {
        passes.textContent = formatFrameStats(metrics);
        if (metrics.startup) {
          const ms = value => value === null ? '—' : `${Math.round(value)} ms`;
          const { firstL0Ms, firstVisibleL0Ms, ringMs } = metrics.startup;
          statsText.textContent += `\nSpawn L0  ${ms(firstL0Ms)} ready / ${ms(firstVisibleL0Ms)} visible\n16 L0 tiles  ${ms(ringMs)}`;
        }
      }
    },
  };
}
