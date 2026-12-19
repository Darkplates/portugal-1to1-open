import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { request } from 'node:http';
import { join } from 'node:path';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { collectModuleUrls, moduleGraph, preloadLinks } from '../../server/module-graph.mjs';
import { createGameServer } from '../../server/server.mjs';

const INDEX = '<script type="importmap">{"imports":{"three":"https://cdn.example/three.js"}}</script>\n' +
  '<script type="module" src="/client/main.js"></script>';

function graph(files, entryHtml = INDEX) {
  return collectModuleUrls({ readSource: async (url) => files[url] ?? null, entryHtml });
}

test('follows static imports, side-effect imports and re-exports', async () => {
  assert.deepEqual(await graph({
    '/client/main.js': "import a from './a.js';\nimport '/client/b.js';\nexport * from './c.js';\n",
    '/client/a.js': "import {\n  x,\n  y,\n} from '../shared/s.js';\nexport {x} from './d.js'; export const z = 'q';",
    '/client/b.js': '', '/client/c.js': '', '/client/d.js': '', '/shared/s.js': '',
  }), ['/client/a.js', '/client/b.js', '/client/c.js', '/client/d.js', '/client/main.js', '/shared/s.js']);
});

test('follows dynamic imports with a string literal and module workers started from import.meta.url', async () => {
  assert.deepEqual(await graph({
    '/client/main.js': "const t = await import('./lazy.js');\nnew Worker(new URL('./workers/w.js', import.meta.url), { type: 'module' });",
    '/client/lazy.js': 'export default 1;', '/client/workers/w.js': "import '../dep.js';", '/client/dep.js': '',
  }), ['/client/dep.js', '/client/lazy.js', '/client/main.js', '/client/workers/w.js']);
});

test('ignores bare specifiers, non-literals, missing files, other URLs and non-script files', async () => {
  const urls = await graph({
    '/client/main.js': [
      "import * as THREE from 'three';", "import { OrbitControls } from 'three/addons/controls/OrbitControls.js';",
      'import(base + "x.js");', 'import(`./tpl.js`);', "import('./band/' + id + '.js');",
      "import './missing.js';", "import 'https://cdn.example/x.js';", "import './style.css';",
      "new URL('./data.json', import.meta.url);", "new URL(name, import.meta.url);",
      "import '../server/outside.js';", "import './ok.js';",
    ].join('\n'),
    '/client/ok.js': '', '/client/tpl.js': '', '/client/style.css': '', '/client/data.json': '{}',
    '/server/outside.js': '',
  });
  assert.deepEqual(urls, ['/client/main.js', '/client/ok.js']);
});

test('handles import cycles and lists each module once', async () => {
  assert.deepEqual(await graph({
    '/client/main.js': "import './a.js'; import './b.js';", '/client/a.js': "import './b.js';",
    '/client/b.js': "import './a.js'; import './main.js';",
  }), ['/client/a.js', '/client/b.js', '/client/main.js']);
});

test('spells shared modules as the browser resolves them, however they are written', async () => {
  const urls = await graph({
    '/client/main.js': "import '../shared/a.js'; import './engine/x.js'; import '/shared/b.js';",
    '/client/engine/x.js': "import '../../shared/a.js'; import '../../shared/./sub/../b.js';",
    '/shared/a.js': "import './b.js';", '/shared/b.js': '',
  });
  assert.deepEqual(urls, ['/client/engine/x.js', '/client/main.js', '/shared/a.js', '/shared/b.js']);
});

test('leaves out files nothing reaches', async () => {
  const urls = await graph({
    '/client/main.js': "import './used.js';", '/client/used.js': '',
    '/client/unused.test.js': "import './used.js';", '/client/preview.js': "import './used.js';",
  });
  assert.deepEqual(urls, ['/client/main.js', '/client/used.js']);
});

test('seeds plugin entries from the id table and the file names the client asks for', async () => {
  const urls = await graph({
    '/client/main.js': "import { PLUGIN_IDS } from './plugins.js'; importPlugin(id, 'build.js');",
    '/client/plugins.js': "export const PLUGIN_PATHS = Object.freeze({\n  sky: './sky',\n  'landmarks-a': './landmarks/a',\n});\n" +
      'export const importPlugin = (id, file = "plugin.js") => import(`${PLUGIN_PATHS[id]}/${file}`);',
    '/client/sky/plugin.js': "import './deep.js';", '/client/sky/deep.js': '', '/client/sky/build.js': '',
    '/client/landmarks/a/plugin.js': '', '/client/landmarks/a/index.js': '',
  });
  assert.deepEqual(urls, ['/client/landmarks/a/plugin.js', '/client/main.js', '/client/plugins.js',
    '/client/sky/build.js', '/client/sky/deep.js', '/client/sky/plugin.js']);
});

test('renders one modulepreload link per module', () => {
  assert.equal(preloadLinks(['/a.js', '/b.js']),
    '<link rel="modulepreload" href="/a.js">\n  <link rel="modulepreload" href="/b.js">\n');
});

test('the real tree lists the entry points, plugins and workers, and only files that exist', async () => {
  const root = join(import.meta.dirname, '..', '..');
  const urls = await moduleGraph(root);
  assert.deepEqual(urls, [...new Set(urls)].sort());
  for (const url of ['/client/main.js', '/client/workers/tile-worker.js', '/client/ground/grass-worker.js',
    '/client/audio/synth-worker.js', '/client/sky/plugin.js', '/client/ocean/build.js', '/shared/hash.js']) {
    assert.ok(urls.includes(url), url);
  }
  for (const url of urls) assert.ok(existsSync(join(root, url)), url);
  assert.ok(!urls.some((url) => /(?:\.test|preview)\.m?js$/.test(url)));
});

function get(port, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (value) => chunks.push(value));
      res.once('end', () => resolve({ code: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.once('error', reject);
    req.end();
  });
}

test('the server adds the links to index.html only with preload enabled', async (t) => {
  const root = join(import.meta.dirname, '..', '..');
  const original = await readFile(join(root, 'client', 'index.html'));
  const quiet = { log() {}, warn() {}, error() {} };
  const logs = [];
  const plain = await createGameServer({ root, tiles: [], logger: { ...quiet, log: (line) => logs.push(line) } });
  t.after(() => plain.close());
  await new Promise((resolve) => plain.server.listen(0, '127.0.0.1', resolve));
  assert.deepEqual(logs, []);

  const off = await get(plain.server.address().port, '/');
  assert.deepEqual(off.body, original);
  assert.equal(off.headers['content-length'], String(original.length));

  const enabled = await createGameServer({ root, tiles: [], logger: { ...quiet, log: (line) => logs.push(line) }, preload: true });
  t.after(() => enabled.close());
  await new Promise((resolve) => enabled.server.listen(0, '127.0.0.1', resolve));
  assert.match(logs[0], /^preload: \d+ modules$/);
  const port = enabled.server.address().port;
  const urls = await moduleGraph(root);
  for (const path of ['/', '/client/']) {
    const page = await get(port, path);
    assert.equal(page.code, 200);
    assert.match(page.headers['content-type'], /^text\/html/);
    assert.equal(page.headers['content-length'], String(page.body.length));
    const html = page.body.toString();
    const links = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((match) => match[1]);
    assert.deepEqual(links, urls);
    assert.ok(html.indexOf('modulepreload') < html.indexOf('</head>'));
    assert.equal(html.replace(/<link rel="modulepreload"[^>]*>\n(?:  )?/g, ''), original.toString());
  }
  const zipped = await get(port, '/', { 'Accept-Encoding': 'gzip' });
  assert.equal(zipped.headers['content-encoding'], 'gzip');
  assert.equal(zipped.headers.vary, 'Accept-Encoding');
  assert.equal(zipped.headers['content-length'], String(zipped.body.length));
  assert.equal(gunzipSync(zipped.body).toString(), (await get(port, '/')).body.toString());
  const script = await get(port, '/client/main.js');
  assert.deepEqual(script.body, await readFile(join(root, 'client', 'main.js')));
});
