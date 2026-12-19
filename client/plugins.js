// Paths are relative to this manifest in both the main thread and tile workers.
export const PLUGIN_PATHS = Object.freeze({
  render: './render',
  sky: './sky',
  ocean: './ocean',
  landscape: './landscape',
  decor: './decor',
  heritage: './heritage',
  events: './events',
  life: './life',
  characters: './characters',
  audio: './audio',
  energy: './energy',
  'landmarks-lisboa': './landmarks/lisboa',
  'landmarks-norte': './landmarks/norte',
  'landmarks-centro': './landmarks/centro',
  'landmarks-sul': './landmarks/sul',
  'landmarks-ilhas': './landmarks/ilhas',
  infrastructure: './infrastructure',
});

export const PLUGIN_IDS = Object.freeze(Object.keys(PLUGIN_PATHS));
export const importPlugin = (id, file = 'plugin.js') => import(`${PLUGIN_PATHS[id]}/${file}`);
