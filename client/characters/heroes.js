import { seededAppearance } from './appearance.js';

// Fictional people placed beside public OSM features from the local bake.
// Positions are PT-TM06 metres and may be shifted slightly within a feature for clearance.
const locations = [
  { id: 'camoes-tourist', feature: 'way/97306179', outfit: 5, seed: 874, e: -87872.4, n: -105829.2, yaw: 2.45 },
  { id: 'camoes-tram-driver', feature: 'node/3293540992', outfit: 7, seed: 281, e: -87904.2, n: -105837.5, yaw: 1.40 },
  { id: 'ribeira-fishmonger', feature: 'relation/9592062', outfit: 8, seed: 454, e: -87992.4, n: -106261.3, yaw: -0.75 },
  { id: 'carcavelos-lifeguard', feature: 'node/6208253400', outfit: 9, seed: 687, e: -103947.66, n: -109405.84, yaw: 2.75 },
];
export const HEROES = Object.freeze(locations.map(location => Object.freeze({ zone: 0, ...location })));

function findGround(world, { e, n }) {
  for (const [de, dn] of [[0, 0], [1.25, 0], [0, 1.25], [-1.25, 0], [0, -1.25], [2, 2], [-2, 2]]) {
    const east = e + de, north = n + dn;
    const sample = world.ground(east, north);
    if (!sample || sample.water || !Number.isFinite(sample.h)) continue;
    if (world.collideCircle?.(east, north, 0.39, sample.h, sample.h + 2.1)?.hit) continue;
    return { e: east, n: north, h: sample.h };
  }
  return null;
}

export function createHeroCast(world, player, spawn) {
  const active = new Map(), pending = new Map();
  let time = 0;
  return {
    update(dt) {
      if (world?.mock || typeof world?.ground !== 'function') return;
      time += Number.isFinite(dt) ? Math.max(0, dt) : 0;
      for (const hero of HEROES) {
        const distance = hero.zone === player.zone ? Math.hypot(hero.e - player.e, hero.n - player.n) : Infinity;
        let entry = active.get(hero.id);
        if (distance > (entry ? 112 : 94) || player.spawning) {
          entry?.actor.dispose();
          active.delete(hero.id);
          pending.delete(hero.id);
          continue;
        }
        if (!entry) {
          if ((pending.get(hero.id) ?? -Infinity) > time) continue;
          const ground = findGround(world, hero);
          if (!ground) {
            pending.set(hero.id, time + 0.35);
            continue;
          }
          const actor = spawn(seededAppearance(hero.seed, hero.outfit));
          entry = { actor, ground, greeted: false };
          active.set(hero.id, entry);
          pending.delete(hero.id);
        }
        const facePlayer = distance < 5.5;
        const { e, n, h } = entry.ground;
        const yaw = facePlayer ? Math.atan2(e - player.e, player.n - n) : hero.yaw;
        entry.actor.setPose({ zone: hero.zone, e, n, h, yaw, mode: 'walk', speed: 0, grounded: true });
        if (distance < 3.75 && !entry.greeted) {
          entry.actor.emote('wave');
          entry.greeted = true;
        } else if (distance > 10) entry.greeted = false;
      }
    },
    dispose() {
      for (const { actor } of active.values()) actor.dispose();
      active.clear();
      pending.clear();
    },
  };
}
