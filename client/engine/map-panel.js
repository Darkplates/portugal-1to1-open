// Side panel of the fast-travel map: search as you type and the featured destinations by region.
// It only builds the list DOM and reports picks; the map decides what a pick does.
import { featuredGroups } from './featured-places.js';
import { searchPlaces } from './hud.js';

const SVG = 'http://www.w3.org/2000/svg';
// Small line icons drawn for this panel (24 × 24, stroked with the text colour).
export const PLACE_ICONS = Object.freeze({
  city: 'M4 20V10l5-3v13M9 20V4h6v16M15 20v-9l5 2v7M3 20h18M12 8v1M12 12v1',
  town: 'M6 20V9h2V7h2v2h4V7h2v2h2v11M10 20v-4a2 2 0 0 1 4 0v4M4 20h16',
  coast: 'M3 16c2 0 2-1.5 4.5-1.5S10 16 12 16s2.5-1.5 4.5-1.5S19 16 21 16M3 20c2 0 2-1.5 4.5-1.5S10 20 12 20s2.5-1.5 4.5-1.5S19 20 21 20M8.5 12a3.5 3.5 0 0 1 7 0M12 5v1.5M6.5 7.5l1 1M17.5 7.5l-1 1',
  nature: 'M3 19 9 9l4 6 2-3 6 7zM9 9l1.8 3',
  place: 'M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
});

export function placeIcon(kind) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', PLACE_ICONS[kind] ?? PLACE_ICONS.place);
  svg.append(path);
  return svg;
}

function placeButton(place, onPick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'map-place';
  button.dataset.kind = place.kind ?? 'place';
  const text = document.createElement('span');
  text.className = 'map-place-text';
  const name = document.createElement('span');
  name.className = 'map-place-name';
  name.textContent = place.name;
  text.append(name);
  if (place.note) {
    const note = document.createElement('span');
    note.className = 'map-place-note';
    note.textContent = place.note;
    text.append(note);
  }
  button.append(placeIcon(place.kind), text);
  button.addEventListener('click', () => onPick(place));
  return button;
}

export function createMapPanel({ mock, onPick }) {
  const input = document.getElementById('map-query');
  const results = document.getElementById('map-results');
  const status = document.getElementById('map-search-status');
  const featured = document.getElementById('map-featured');
  let pending, timer, current = [];

  for (const group of featuredGroups()) {
    const section = document.createElement('section');
    section.className = 'map-group';
    const heading = document.createElement('h2');
    heading.textContent = group.label;
    const list = document.createElement('ul');
    list.setAttribute('aria-label', group.label);
    for (const place of group.places) {
      const item = document.createElement('li');
      item.append(placeButton(place, onPick));
      list.append(item);
    }
    section.append(heading, list);
    featured.append(section);
  }

  function showResults(list) {
    current = list;
    results.replaceChildren(...list.map(place => {
      const item = document.createElement('li');
      item.append(placeButton(place, onPick));
      return item;
    }));
  }

  async function search() {
    const query = input.value.trim();
    if (!query) return;
    const controller = new AbortController();
    pending = controller;
    try {
      const found = (await searchPlaces(query, mock, controller.signal)).slice(0, 8);
      if (controller.signal.aborted) return;
      status.textContent = found.length ? '' : 'No matching places';
      showResults(found);
    } catch {
      if (!controller.signal.aborted) status.textContent = 'Place search is unavailable';
    }
  }

  function reset() {
    pending?.abort();
    clearTimeout(timer);
    input.value = '';
    status.textContent = '';
    showResults([]);
    featured.hidden = false;
  }

  input.addEventListener('input', () => {
    pending?.abort();
    clearTimeout(timer);
    const typing = Boolean(input.value.trim());
    featured.hidden = typing;
    status.textContent = typing ? 'Searching…' : '';
    if (!typing) showResults([]);
    else timer = setTimeout(search, 160);
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      if (current.length) onPick(current[0]);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      (input.value.trim() ? results : featured).querySelector('button')?.focus();
    }
  });
  // Up and down move through the visible list.
  for (const list of [results, featured]) {
    list.addEventListener('keydown', event => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const buttons = [...list.querySelectorAll('button')];
      const index = buttons.indexOf(document.activeElement);
      if (index < 0) return;
      event.preventDefault();
      if (event.key === 'ArrowUp' && index === 0) input.focus();
      else buttons[Math.min(buttons.length - 1, Math.max(0, index + (event.key === 'ArrowDown' ? 1 : -1)))].focus();
    });
  }

  return { reset, close: reset };
}
