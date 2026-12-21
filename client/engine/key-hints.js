// Which key bindings the bottom key bar shows for each movement mode. Every binding here exists in the input code
// (client/engine/player.js bindPlayerInput and Player, client/main.js) and in the Settings controls list.
// `tier` orders what to drop on smaller screens (hud.css): 1 always shows, 2 goes first on medium widths, 3 on wide
// screens only. `mouse` marks a mouse action instead of a key.
import { MODES } from './player.js';

const NEXT_MODE = { walk: 'Drive', drive: 'Fly', fly: 'Walk' };

const MODE_HINTS = {
  walk: [
    { keys: ['W', 'A', 'S', 'D'], label: 'Walk', tier: 1 },
    { keys: ['Shift'], label: 'Run', tier: 2 },
    { keys: ['Space'], label: 'Jump', tier: 3 },
    { mouse: 'click', label: 'Look', tier: 2 },
  ],
  drive: [
    { keys: ['W'], label: 'Accelerate', tier: 1 },
    { keys: ['S'], label: 'Brake', tier: 2 },
    { keys: ['A', 'D'], label: 'Steer', tier: 1 },
    { keys: ['Space'], label: 'Handbrake', tier: 3 },
  ],
  fly: [
    { keys: ['W', 'A', 'S', 'D'], label: 'Fly', tier: 1 },
    { keys: ['Space', 'C'], label: 'Climb / descend', tier: 1 },
    { keys: ['Shift'], label: 'Faster', tier: 2 },
    { mouse: 'wheel', label: 'Speed', tier: 2 },
  ],
};

const COMMON_HINTS = [
  { keys: ['M'], label: 'Map', tier: 1 },
  { keys: ['T'], label: 'Find a place', tier: 3 },
  { keys: ['Esc'], label: 'Settings', tier: 3 },
];

/** The hints for `mode`: the mode's own controls, the mode switch (named after the mode F leads to), then the rest. */
export function keyHints(mode) {
  const current = MODES.includes(mode) ? mode : 'walk';
  return [
    ...MODE_HINTS[current],
    { keys: ['F'], label: NEXT_MODE[current], tier: 1 },
    ...COMMON_HINTS,
  ];
}
