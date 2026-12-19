import { readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
import { posix } from 'node:path';

// Works out which JavaScript modules the page can reach statically, so the
// server can emit one <link rel="modulepreload"> per module instead of letting
// the browser discover them one import level at a time.

const MOUNTS = ['client', 'shared'];
const PLAIN_PATH = /^\/[\w.@+~-]+(?:\/[\w.@+~-]+)*$/;
const SCRIPT_TAG = /<script\b[^>]*>/gi;
const IMPORT_EXPORT = /(?:^|[^\w$.])(?:import|export)\s+(?:[\w$*{][^'"`;]*?\s*from\s*)?(['"])([^'"\n]+)\1/g;
const DYNAMIC_IMPORT = /(?:^|[^\w$.])import\s*\(\s*(['"])([^'"\n]+)\1\s*[,)]/g;
const WORKER_URL = /\bnew\s+URL\(\s*(['"])([^'"\n]+\.m?js)\1\s*,\s*import\.meta\.url\b/g;
const PLUGIN_PATHS = /\bPLUGIN_PATHS\s*=\s*(?:Object\.freeze\(\s*)?\{([^}]*)\}/;
const PLUGIN_FILE_CALL = /\b(?:importPlugin|importer)\(\s*[\w$.]+\s*,\s*(['"])([^'"\n]+\.m?js)\1/g;
const PLUGIN_DEFAULT_FILE = 'plugin.js';
const PLUGIN_MANIFEST = '/client/plugins.js';
const ENTRY_PAGE = '/client/index.html';

const isScript = (url) => /\.m?js$/.test(url);

/** Resolves a specifier against the importing module URL; null when it is out of scope. */
export function resolveSpecifier(specifier, from) {
  const clean = specifier.replace(/[?#].*$/, '');
  let resolved;
  if (clean.startsWith('./') || clean.startsWith('../')) resolved = posix.resolve(posix.dirname(from), clean);
  else if (clean.startsWith('/client/') || clean.startsWith('/shared/')) resolved = posix.normalize(clean);
  else return null;
  const mount = resolved.split('/')[1];
  return MOUNTS.includes(mount) && PLAIN_PATH.test(resolved) && isScript(resolved) ? resolved : null;
}

/** Specifiers found in one module's source text, as they were written. */
export function scanSpecifiers(source) {
  const found = [];
  for (const pattern of [IMPORT_EXPORT, DYNAMIC_IMPORT, WORKER_URL]) {
    for (const match of source.matchAll(pattern)) found.push(match[2]);
  }
  return found;
}

function entryScripts(html) {
  const entries = [];
  for (const [tag] of html.matchAll(SCRIPT_TAG)) {
    if (!/\btype\s*=\s*["']?module\b/i.test(tag)) continue;
    const src = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    const url = src && resolveSpecifier(src[1] ?? src[2], ENTRY_PAGE);
    if (url) entries.push(url);
  }
  return entries;
}

// The plugin loader builds `${PLUGIN_PATHS[id]}/${file}` at run time, so read the
// real id table and the file names the client asks for instead of listing them here.
function pluginEntries(sources) {
  const manifest = sources.get(PLUGIN_MANIFEST);
  const table = manifest && PLUGIN_PATHS.exec(manifest);
  if (!table) return [];
  const directories = [...table[1].matchAll(/:\s*(['"])(\.\.?\/[^'"\n]*)\1/g)]
    .map((match) => posix.resolve(posix.dirname(PLUGIN_MANIFEST), match[2]));
  const files = new Set([PLUGIN_DEFAULT_FILE]);
  for (const source of sources.values()) {
    for (const match of source.matchAll(PLUGIN_FILE_CALL)) files.add(match[2]);
  }
  return directories.flatMap((directory) => [...files].map((file) => posix.join(directory, file)));
}

/**
 * Sorted URL paths of every module reachable from the entry page.
 * `readSource(urlPath)` returns the file text, or null when the file does not exist.
 */
export async function collectModuleUrls({ readSource, entryHtml }) {
  const sources = new Map();
  const queue = [];
  const queued = new Set();
  const enqueue = (url) => {
    if (url && !queued.has(url)) { queued.add(url); queue.push(url); }
  };
  const html = entryHtml ?? await readSource(ENTRY_PAGE);
  for (const url of entryScripts(html ?? '')) enqueue(url);

  const drain = async () => {
    while (queue.length) {
      const batch = queue.splice(0);
      const texts = await Promise.all(batch.map((url) => readSource(url)));
      batch.forEach((url, index) => {
        if (texts[index] === null || texts[index] === undefined) return;
        sources.set(url, texts[index]);
        for (const specifier of scanSpecifiers(texts[index])) enqueue(resolveSpecifier(specifier, url));
      });
    }
  };
  await drain();
  // Plugin files can name further plugin files, so repeat until nothing new appears.
  for (let seen = -1; seen !== queued.size;) {
    seen = queued.size;
    for (const url of pluginEntries(sources)) enqueue(url);
    await drain();
  }
  return [...sources.keys()].sort();
}

function inside(base, target) {
  const suffix = relative(base, target);
  return suffix !== '' && suffix !== '..' && !suffix.startsWith('..' + sep) && !isAbsolute(suffix);
}

/** Reads `/client/...` and `/shared/...` URL paths from a repository root on disk. */
export function diskReader(root) {
  const bases = new Map();
  const base = (mount) => {
    if (!bases.has(mount)) bases.set(mount, realpath(join(root, mount)).catch(() => null));
    return bases.get(mount);
  };
  return async (urlPath) => {
    const [, mount, ...rest] = urlPath.split('/');
    const folder = MOUNTS.includes(mount) && await base(mount);
    if (!folder) return null;
    try {
      const real = await realpath(join(folder, ...rest));
      if (!inside(folder, real) || !(await stat(real)).isFile()) return null;
      return await readFile(real, 'utf8');
    } catch (error) {
      if (['ENOENT', 'ENOTDIR', 'ELOOP', 'EISDIR'].includes(error.code)) return null;
      throw error;
    }
  };
}

export const moduleGraph = (root) => collectModuleUrls({ readSource: diskReader(root) });

export function preloadLinks(urls) {
  return urls.map((url) => `<link rel="modulepreload" href="${url}">`).join('\n  ') + '\n';
}
