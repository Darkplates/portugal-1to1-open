import { LOOKS } from '../render/looks.js';

export const CREDITS = Object.freeze([
  '© OpenStreetMap contributors (ODbL).',
  'Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA.',
]);

export function sourceCredits(manifests) {
  const seen = new Set(), credits = [];
  const published = Array.isArray(manifests)
    ? manifests.flatMap(manifest => Array.isArray(manifest?.credits) ? manifest.credits : [])
    : [];
  for (const text of [...CREDITS, ...published]) {
    if (typeof text !== 'string' || !text.trim()) continue;
    const key = text.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    if (seen.has(key)) continue;
    seen.add(key);
    credits.push(text.trim());
  }
  return credits;
}

const LOOK_LABELS = Object.freeze({ natural: 'Natural', current: 'Plain', anime: 'Anime' });

// Auto, Natural, Plain and Anime first, then every other preset exported by looks.js under "More looks".
export function lookOptions(looks = LOOKS) {
  const option = (value, label) => ({ value, label });
  const others = Object.keys(looks).filter(name => !Object.hasOwn(LOOK_LABELS, name));
  return {
    main: [option('auto', 'Auto'), ...Object.entries(LOOK_LABELS).filter(([name]) => Object.hasOwn(looks, name))
      .map(([name, label]) => option(name, label))],
    more: others.map(name => option(name, name)),
  };
}

export function createSettingsMenu({ update, setDate, setTime, settings, preferences, services, getLook }) {
  const dialog = document.getElementById('settings');
  const credits = document.getElementById('source-credits');
  const form = dialog.querySelector('.settings-grid');
  const fields = form.elements;
  const weatherField = dialog.querySelector('[data-weather]');
  const audioField = dialog.querySelector('[data-audio]');

  function setServices() {
    const weather = services.weather;
    const presets = weather?.names ?? weather?.presets;
    weatherField.hidden = typeof weather?.setPreset !== 'function' || !presets;
    audioField.hidden = typeof services.audio?.setVolume !== 'function';
    fields.muted.disabled = typeof services.audio?.setMuted !== 'function';
    if (!weatherField.hidden) {
      const entries = Array.isArray(presets)
        ? presets.map(preset => typeof preset === 'string' ? [preset, preset] : [preset.id, preset.label ?? preset.name])
        : Object.entries(presets).map(([id, preset]) => [id, typeof preset === 'string' ? preset : preset?.label ?? preset?.name]);
      if (typeof weather.setAuto === 'function') entries.unshift(['auto', 'Automatic']);
      fields.weather.replaceChildren(...entries.filter(([id]) => id).map(([id, label]) => {
        const option = document.createElement('option');
        option.value = id;
        option.textContent = label && label !== id ? label : id.replaceAll('_', ' ').replace(/^./, c => c.toUpperCase());
        return option;
      }));
      const state = weather.getState?.();
      fields.weather.value = state?.mode === 'auto' ? 'auto' : state?.preset ?? preferences.weather ?? weather.getPreset?.() ?? '';
      if (fields.weather.selectedIndex < 0 && fields.weather.options.length) fields.weather.selectedIndex = 0;
    }
  }

  function buildLooks() {
    const { main, more } = lookOptions();
    const make = ({ value, label }) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      return option;
    };
    const group = document.createElement('optgroup');
    group.label = 'More looks';
    group.replaceChildren(...more.map(make));
    fields.look.replaceChildren(...main.map(make), group);
  }
  buildLooks();

  function sync() {
    fields.quality.value = settings.quality;
    fields.look.value = getLook?.() ?? preferences.look ?? 'auto';
    fields.renderScale.value = Math.round(preferences.renderScale * 100);
    fields.fov.value = preferences.fov;
    fields.timeScale.value = settings.timeScale;
    fields.volume.value = Math.round(preferences.volume * 100);
    fields.muted.checked = preferences.muted;
  }

  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('change', ({ target }) => {
    if (target.name === 'day') setDate(target.value);
    else if (target.name === 'time') {
      if (!target.value) return;
      const [hour, minute] = target.value.split(':').map(Number);
      setTime(hour + minute / 60);
    } else if (target.name === 'quality' || target.name === 'weather' || target.name === 'look') update(target.name, target.value);
    else if (target.name === 'muted') update(target.name, target.checked);
    else if (target.name) update(target.name,
      target.name === 'renderScale' || target.name === 'volume' ? target.valueAsNumber / 100 : target.valueAsNumber);
    sync();
  });
  return {
    dialog,
    sync,
    open() { setServices(); sync(); dialog.showModal(); },
    setTime(day, hour) {
      const minutes = Math.round(hour * 60);
      const value = [Math.floor(minutes / 60), minutes % 60].map(part => String(part).padStart(2, '0')).join(':');
      if (document.activeElement !== fields.day) fields.day.value = day;
      if (document.activeElement !== fields.time) fields.time.value = value;
    },
    credits(lines) {
      credits.replaceChildren(...lines.map(line => {
        const row = document.createElement('li');
        row.textContent = line;
        return row;
      }));
    },
  };
}
