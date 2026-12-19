import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { createProfile, scenes } from '../../client/audio/profile.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { FakeAudioContext } from './fake-audio.js';

async function loadTile(x, y) {
  const url = new URL(`../../data/tiles-v2/0/0/${x}/${y}.bin.gz`, import.meta.url);
  const bytes = await readFile(url).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  return bytes && decodeTile(gunzipSync(bytes));
}

for (const scene of scenes) {
  const audio = new FakeAudioContext();
  const profile = await createProfile(scene, loadTile, { createContext: () => audio });
  const { sound, tiles } = profile;
  try {
    await sound.unlock();
    const types = new Set(), timings = [];
    let peakVoices = 0, totalVoices = 0;
    for (let frame = 0; frame < 60 * 45; frame++) {
      audio.advance(1 / 60);
      const start = performance.now();
      profile.update(frame / 60, 1 / 60);
      if (frame >= 60) timings.push(performance.now() - start);
      const { activeVoices, voices } = sound.stats();
      totalVoices += voices;
      peakVoices = Math.max(peakVoices, voices);
      for (const type of Object.keys(activeVoices)) types.add(type);
    }
    timings.sort((a, b) => a - b);
    console.log(JSON.stringify({ ...scene, quality: 'high', tiles, peakVoices,
      voiceTypes: [...types].sort(), meanVoices: +(totalVoices / (60 * 45)).toFixed(2),
      schedulerP95ms: +timings[Math.floor(0.95 * timings.length)].toFixed(4) }));
  } finally { sound.dispose(); }
}
