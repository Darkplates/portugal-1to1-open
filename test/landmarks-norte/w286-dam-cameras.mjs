import { tileReader } from '../../client/landmarks/norte/w236-survey.mjs';
import { damWorld } from '../../client/landmarks/norte/dam-sites.js';

const profiles = {
  'barragem-da-valeira': { position: [0, 302], eye: 10, clear: 25, clearMargin: 7 },
  'barragem-do-carrapatelo': { position: [20, 350], eye: 30.5, clear: 25, clearMargin: 7 },
  'barragem-do-pocinho': { eye: 8, clear: 25, clearMargin: 7 },
  'barragem-do-alto-lindoso': { eye: 90, clear: 25, clearMargin: 23 },
  'barragem-do-alto-rabagao': { eye: 58, clear: 25, clearMargin: 19 },
};

const tiles = tileReader();

export function highestGround(e, n, radius, ground = tiles.ground) {
  let high = ground(e, n);
  const steps = Math.ceil(radius / 2);
  for (let j = -steps; j <= steps; j++) for (let i = -steps; i <= steps; i++) {
    if (i * i + j * j <= steps * steps) high = Math.max(high, ground(e + radius * i / steps, n + radius * j / steps));
  }
  return high;
}

export function relativeDamPose(site, at, original) {
  const profile = profiles[site.id];
  if (!profile) return;
  const { position, eye, clear, clearMargin } = profile;
  const [x, , z] = position ? at(position[0], 0, position[1]) : original;
  const [e, n] = damWorld(site, x, z);
  const h = Math.max(tiles.ground(e, n) + eye, highestGround(e, n, clear) + clearMargin);
  return { coordinates: [x, h, z], fields: { eye, clear, clearMargin } };
}
