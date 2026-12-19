import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildingColliders } from '../engine/collision.js';
import { FloatingOrigin } from '../engine/origin.js';
import { build as buildMarine } from '../ocean/build.js';
import { build } from './build.js';
import { Soundscape } from './plugin.js';

export const scenes = [
  { name: 'Camões', lon: -9.1432, lat: 38.7107, date: '2026-07-12T21:59:55+01:00' },
  { name: 'Alfama', lon: -9.1297, lat: 38.7117, date: '2026-06-12T21:59:55+01:00' },
];

async function fetchTile(x, y) {
  const response = await fetch(`/tiles/0/0/${x}/${y}.bin`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Tile server returned ${response.status} for ${x}/${y}`);
  return decodeTile(await response.arrayBuffer());
}

export async function createProfile(scene, loadTile = fetchTile, audioOptions) {
  const [e, n] = project(0, scene.lon, scene.lat);
  const origin = new FloatingOrigin(e, n);
  const player = { zone: 0, e, n, h: 0, mode: 'walk' };
  const initialTime = Date.parse(scene.date), date = new Date(initialTime);
  const ctx = {
    origin, player, settings: { date, quality: 'high' }, uniforms: { uNight: { value: 1 } },
    world: { sampleGround: () => player.h }, services: { weather: { wind: 6 } },
  };
  const sound = new Soundscape(ctx, audioOptions);
  try {
    const [tileX, tileY] = tileOf(0, e, n), pending = [];
    for (let x = tileX - 2; x <= tileX + 2; x++) {
      for (let y = tileY - 2; y <= tileY + 2; y++) pending.push(loadTile(x, y));
    }
    const tiles = (await Promise.all(pending)).filter(Boolean);
    const centre = tiles.find(tile => tile.x === tileX && tile.y === tileY);
    if (!centre) throw new Error(`The centre of ${scene.name} requires the national bake`);
    const { n: side, heights } = centre.terrain;
    const col = Math.round((e - centre.originX) / 4), row = Math.round((n - centre.originY) / 4);
    player.h = heights[row * side + col];
    for (const tile of tiles) {
      sound.addTile(`${tile.x}/${tile.y}`, { ...tile, colliders: buildingColliders(tile),
        plugins: { audio: build(tile).data, ocean: buildMarine(tile).data } });
    }
    return {
      sound, tiles: tiles.length,
      update(elapsed, dt) {
        date.setTime(initialTime + elapsed * 1_000);
        sound.update(dt);
      },
    };
  } catch (error) {
    sound.dispose();
    throw error;
  }
}

export async function recordProfile(index, scenario, seconds = 45) {
  try {
    if (!await scenario.sound.unlock()) throw new Error('Native audio did not unlock');
    const start = performance.now(), types = new Set();
    let last = start, peakVoices = 0, total = 0, frames = 0;
    while ((last - start) / 1000 < seconds) {
      const now = await new Promise(resolve => requestAnimationFrame(resolve));
      scenario.update((now - start) / 1000, (now - last) / 1000);
      last = now;
      const { activeVoices, voices } = scenario.sound.stats();
      for (const type of Object.keys(activeVoices)) types.add(type);
      peakVoices = Math.max(peakVoices, voices);
      total += voices;
      frames++;
    }
    return { ...scenes[index], quality: 'high', tiles: scenario.tiles, peakVoices, frames,
      voiceTypes: [...types].sort(), meanVoices: +(total / frames).toFixed(2) };
  } finally { scenario.sound.dispose(); }
}
