import { readdirSync, rmdirSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

export const STALE_RUN_MS = 60 * 60 * 1000;

// A run that is killed never reaches its own clean-up and leaves its working folder behind.
// Each new run therefore clears the folders of runs that ended that way. Only folders that
// carry the prefix and hold nothing but files are removed; anything else is left as it is.
export function removeStaleRuns(folder, prefix, { now = Date.now(), maxAgeMs = STALE_RUN_MS } = {}) {
  if (typeof prefix !== 'string' || prefix.length < 4) throw new TypeError('A run folder prefix is required');
  const removed = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith(prefix)) continue;
    const path = join(folder, entry.name);
    try {
      if (now - statSync(path).mtimeMs < maxAgeMs) continue;
      const files = readdirSync(path, { withFileTypes: true });
      if (!files.every(file => file.isFile())) continue;
      for (const file of files) unlinkSync(join(path, file.name));
      rmdirSync(path);
      removed.push(entry.name);
    } catch {
      // Another run may be clearing the same folder. The next run tries again.
    }
  }
  return removed;
}
