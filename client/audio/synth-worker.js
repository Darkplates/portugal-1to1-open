import { synthesize } from './synthesis.js';

self.addEventListener('message', ({ data: { id, name, variant, surface } }) => {
  try {
    const pcm = synthesize(name, variant, surface);
    self.postMessage({ id, pcm }, [pcm.buffer]);
  } catch {
    self.postMessage({ id });
  }
});
