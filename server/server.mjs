import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { open, realpath, stat } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { performance } from 'node:perf_hooks';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createGzip, gzipSync } from 'node:zlib';
import { TILE_SIZE, ZONE } from '../shared/enums.js';
import { moduleGraph, preloadLinks } from './module-graph.mjs';
import { createMultiplayer } from './multiplayer.mjs';
import { createPlaceSearch, MAP_PLACE_LIMIT, placeFilters, readTileMetadata } from './places.mjs';
import { TileBodyCache } from './tile-cache.mjs';
import { handshakeStatus, WebSocketPeer } from './websocket.mjs';

const MIME_TYPES = new Map([
  ['.js', 'text/javascript; charset=utf-8'], ['.mjs', 'text/javascript; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'], ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'], ['.map', 'application/json; charset=utf-8'],
  ['.txt', 'text/plain; charset=utf-8'], ['.svg', 'image/svg+xml'],
  ['.wasm', 'application/wasm'], ['.png', 'image/png'], ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'], ['.webp', 'image/webp'], ['.ico', 'image/x-icon'],
  ['.woff', 'font/woff'], ['.woff2', 'font/woff2'],
]);
const ZONES = new Set(Object.values(ZONE));
const TILE_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Expose-Headers': 'ETag, Content-Encoding',
};
const missing = new Set(['ENOENT', 'ENOTDIR', 'ELOOP']);

function isInside(base, target) {
  const suffix = relative(base, target);
  return suffix && suffix !== '..' && !suffix.startsWith('..' + sep) && !isAbsolute(suffix);
}

function requestTarget(url) {
  const boundary = url.indexOf('?');
  const rawPath = boundary === -1 ? url : url.slice(0, boundary);
  if (!rawPath.startsWith('/') || rawPath.startsWith('//') || /%2f|%5c/i.test(rawPath)) return null;
  let pathname;
  try {
    pathname = decodeURIComponent(rawPath);
  } catch {
    return null;
  }
  const parts = pathname.split('/').filter(Boolean);
  if (parts.some((part) => /[\x00-\x1f\x7f\\:*?"<>|#]|[. ]$/u.test(part) ||
      /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]|conin\$|conout\$)(?:\.|$)/iu.test(part))) {
    return null;
  }
  return { pathname, parts, query: new URLSearchParams(boundary === -1 ? '' : url.slice(boundary + 1)) };
}

async function openFile(base, parts, root = null) {
  if (!parts.length) return null;
  try {
    const canonicalBase = await realpath(base);
    if (root && !isInside(root, canonicalBase)) return null;
    const candidate = resolve(canonicalBase, ...parts);
    if (!isInside(canonicalBase, candidate)) return null;
    const canonicalPath = await realpath(candidate);
    if (!isInside(canonicalBase, canonicalPath)) return null;
    if (!(await stat(canonicalPath)).isFile()) return null;
    const handle = await open(canonicalPath, 'r');
    try {
      const stat = await handle.stat({ bigint: true });
      if (stat.isFile()) return { handle, stat };
    } catch (error) {
      await handle.close();
      throw error;
    }
    await handle.close();
    return null;
  } catch (error) {
    if (missing.has(error.code)) return null;
    throw error;
  }
}

function textResponse(request, response, status, value, headers = {}) {
  const bytes = Buffer.from(value);
  response.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': bytes.length, ...headers,
  });
  response.end(request.method === 'HEAD' ? undefined : bytes);
}

function jsonResponse(request, response, value) {
  textResponse(request, response, 200, JSON.stringify(value), {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
  });
}

function acceptsGzip(header = '') {
  let gzip;
  let wildcard = 0;
  for (const entry of header.toLowerCase().split(',')) {
    const [encoding, ...parameters] = entry.trim().split(';');
    const quality = parameters.map((item) => item.trim()).find((item) => item.startsWith('q='));
    const value = quality === undefined ? 1 : Number(quality.slice(2));
    const allowed = value > 0 && value <= 1 ? value : 0;
    if (encoding.trim() === 'gzip') gzip = allowed;
    if (encoding.trim() === '*') wildcard = allowed;
  }
  return (gzip ?? wildcard) > 0;
}

async function sendFile(request, response, file, headers, compress = false) {
  try {
    if (!compress) headers['Content-Length'] = String(file.stat.size);
    response.writeHead(200, headers);
    if (request.method === 'HEAD') {
      response.end();
    } else if (compress) {
      await pipeline(file.handle.createReadStream(), createGzip(), response);
    } else {
      await pipeline(file.handle.createReadStream(), response);
    }
  } finally {
    await file.handle.close();
  }
}

async function serveTile(request, response, pathname, directories, bodies, tileProfile) {
  const started = tileProfile && performance.now();
  const match = /^\/tiles\/(\d)\/(\d)\/(-?\d{1,10})\/(-?\d{1,10})\.bin$/.exec(pathname);
  if (match) {
    const [zone, level, x, y] = match.slice(1).map(Number);
    if (ZONES.has(zone) && level < TILE_SIZE.length && x === (x | 0) && y === (y | 0)) {
      for (const directory of directories) {
        const file = await openFile(directory, [String(zone), String(level), String(x), `${y}.bin.gz`]);
        if (!file) continue;
        const { dev, ino, mtimeNs, ctimeNs, size } = file.stat;
        const etag = `W/"${[dev, ino, mtimeNs, ctimeNs, size].map(part => part.toString(36)).join('-')}"`;
        const headers = {
          ...TILE_CORS, ETag: etag, 'Cache-Control': 'public, max-age=86400',
        };
        const opened = tileProfile && performance.now();
        const timing = tileProfile && `lookup;dur=${(opened - started).toFixed(3)}, compression;dur=0`;
        if (request.headers['if-none-match']?.split(',').some((tag) =>
          tag.trim() === '*' || tag.trim().replace(/^W\//, '') === etag.slice(2))) {
          await file.handle.close();
          if (timing) headers['Server-Timing'] = timing;
          response.writeHead(304, headers).end();
          return;
        }
        headers['Content-Type'] = 'application/octet-stream';
        headers['Content-Encoding'] = 'gzip';
        let body;
        if (request.method === 'GET') {
          try {
            // ctime is kept in the cache fingerprint to distinguish writes
            // even when a publisher preserves mtime and the byte count.
            body = await bodies.read(etag, Number(size), () => file.handle.readFile());
          } catch (error) {
            await file.handle.close();
            throw error;
          }
        }
        if (timing) headers['Server-Timing'] = body
          ? `${timing}, read;dur=${(performance.now() - opened).toFixed(3)}` : timing;
        if (body) {
          await file.handle.close();
          response.writeHead(200, { ...headers, 'Content-Length': body.length }).end(body);
        } else {
          await sendFile(request, response, file, headers);
        }
        tileProfile?.({ pathname, bodyMs: performance.now() - opened, bytes: Number(size) });
        return;
      }
    }
  }
  textResponse(request, response, 404, 'Tile not found\n', {
    ...TILE_CORS, 'Cache-Control': 'no-store',
    ...(tileProfile && { 'Server-Timing': `lookup;dur=${(performance.now() - started).toFixed(3)}, compression;dur=0` }),
  });
}

// index.html with one modulepreload link per statically reachable module, inserted
// before </head>. The page is small, so the finished bytes are kept per file version.
async function sendPreloadPage(request, response, file, headers, compress, preload) {
  let page;
  try {
    const { dev, ino, mtimeNs, ctimeNs, size } = file.stat;
    const version = [dev, ino, mtimeNs, ctimeNs, size].join(':');
    if (preload.version !== version) {
      const html = (await file.handle.readFile('utf8'));
      const end = html.search(/<\/head\s*>/i);
      const plain = Buffer.from(end === -1 ? html : html.slice(0, end) + preloadLinks(preload.urls) + html.slice(end));
      Object.assign(preload, { version, plain, gzip: gzipSync(plain) });
    }
    page = preload;
  } finally {
    await file.handle.close();
  }
  const body = compress ? page.gzip : page.plain;
  response.writeHead(200, { ...headers, 'Content-Length': String(body.length) });
  response.end(request.method === 'HEAD' ? undefined : body);
}

async function serveStatic(request, response, target, root, preload) {
  const { pathname, parts } = target;
  const folder = parts[0] === 'shared' ? 'shared' : 'client';
  const asset = pathname === '/' || pathname === '/client/' || pathname === '/client'
    ? ['index.html'] : ['shared', 'client'].includes(parts[0]) ? parts.slice(1) : parts;
  const file = await openFile(join(root, folder), asset, root);
  if (!file) {
    textResponse(request, response, 404, 'File not found\n');
    return;
  }
  const name = asset.at(-1);
  const type = MIME_TYPES.get(name.slice(name.lastIndexOf('.')).toLowerCase()) ?? 'application/octet-stream';
  const textAsset = type.startsWith('text/') || ['application/json; charset=utf-8', 'image/svg+xml'].includes(type);
  const compress = textAsset && acceptsGzip(request.headers['accept-encoding']);
  const headers = { 'Content-Type': type };
  if (textAsset) headers.Vary = 'Accept-Encoding';
  if (compress) headers['Content-Encoding'] = 'gzip';
  if (preload && folder === 'client' && asset.length === 1 && name === 'index.html') {
    await sendPreloadPage(request, response, file, headers, compress, preload);
    return;
  }
  await sendFile(request, response, file, headers, compress);
}

export async function createGameServer({
  root = '.', tiles = ['data/tiles'], idleMs = 30_000, logger = console, tileProfile, preload = false,
} = {}) {
  const started = performance.now();
  const canonicalRoot = await realpath(resolve(root));
  const directories = tiles.map((directory) => resolve(directory));
  let preloadPage = null;
  if (preload) {
    const urls = await moduleGraph(canonicalRoot);
    preloadPage = { urls, version: null, plain: null, gzip: null };
    logger.log(`preload: ${urls.length} modules`);
  }
  const warn = (message) => logger.warn(message);
  const [manifests, lists] = await Promise.all([
    Promise.all(directories.map((directory) => readTileMetadata(directory, 'manifest.json', warn))),
    Promise.all(directories.map((directory) => readTileMetadata(directory, 'places.json', warn))),
  ]);
  const places = createPlaceSearch(lists);
  const sources = manifests.map((manifest) => manifest
    ? { version: manifest.version, generated: manifest.generated, zones: manifest.zones, credits: manifest.credits }
    : null);
  const multiplayer = createMultiplayer({ idleMs });
  const tileBodies = new TileBodyCache();
  const sockets = new Set();
  let requests = 0;
  let loggedAt = performance.now();
  let shutdown;

  async function handle(request, response) {
    const target = requestTarget(request.url);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    if (!target) {
      textResponse(request, response, 400, 'Invalid path\n');
      return;
    }
    const tile = target.pathname.startsWith('/tiles/');
    if (tile && request.method === 'OPTIONS') {
      response.writeHead(204, {
        ...TILE_CORS, 'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'If-None-Match',
      }).end();
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      textResponse(request, response, 405, 'Method not allowed\n', { Allow: 'GET, HEAD' });
      return;
    }
    if (tile) {
      await serveTile(request, response, target.pathname, directories, tileBodies, tileProfile);
    } else if (target.pathname === '/api/places') {
      const query = target.query.get('q') ?? '';
      const filters = placeFilters(target.query);
      if (query.length > 256) textResponse(request, response, 400, 'Query too long\n');
      else if (!filters) textResponse(request, response, 400, 'Invalid zone or bounds\n');
      else jsonResponse(request, response, places.search(query,
        target.query.get('limit') ?? (filters.zone === undefined ? 10 : MAP_PLACE_LIMIT), filters));
    } else if (target.pathname === '/api/status') {
      jsonResponse(request, response, {
        tiles: { sources, places: places.count }, uptime: (performance.now() - started) / 1000,
        players: multiplayer.playerCount, cpu: process.cpuUsage(),
      });
    } else if (target.pathname === '/ws') {
      textResponse(request, response, 426, 'WebSocket upgrade required\n', { Upgrade: 'websocket' });
    } else if (target.pathname.startsWith('/api/')) {
      textResponse(request, response, 404, 'API route not found\n');
    } else {
      await serveStatic(request, response, target, canonicalRoot, preloadPage);
    }
  }

  const server = createServer({ headersTimeout: 10_000, requestTimeout: 15_000 }, (request, response) => {
    requests++;
    handle(request, response).catch((error) => {
      if (response.destroyed) return;
      logger.error(error);
      if (response.headersSent) response.destroy();
      else textResponse(request, response, 500, 'Internal server error\n');
    });
  });
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  server.on('upgrade', (request, socket, head) => {
    requests++;
    const target = requestTarget(request.url);
    const status = shutdown ? 503 : !target ? 400 : target.pathname === '/ws' ? handshakeStatus(request) : 404;
    if (status !== 101) {
      const reason = { 400: 'Bad Request', 403: 'Forbidden', 404: 'Not Found',
        426: 'Upgrade Required', 503: 'Service Unavailable' }[status];
      const version = status === 426 ? 'Sec-WebSocket-Version: 13\r\n' : '';
      socket.on('error', () => socket.destroy());
      socket.end(`HTTP/1.1 ${status} ${reason}\r\n${version}Connection: close\r\nContent-Length: 0\r\n\r\n`);
      return;
    }
    const peer = new WebSocketPeer(socket, request.headers['sec-websocket-key']);
    multiplayer.attach(peer);
    if (head.length) peer.feed(head);
  });

  const timer = setInterval(() => {
    const now = performance.now();
    logger.log(`Players: ${multiplayer.playerCount}; requests/s: ${(requests * 1000 / (now - loggedAt)).toFixed(2)}`);
    requests = 0;
    loggedAt = now;
  }, 60_000);
  timer.unref();

  function close() {
    shutdown ??= new Promise((resolveClose, reject) => {
      clearInterval(timer);
      multiplayer.stop();
      const deadline = setTimeout(() => {
        for (const socket of sockets) socket.destroy();
      }, 1500);
      deadline.unref();
      server.close((error) => {
        clearTimeout(deadline);
        if (error && error.code !== 'ERR_SERVER_NOT_RUNNING') reject(error);
        else resolveClose();
      });
    });
    return shutdown;
  }

  return { server, close };
}

async function main() {
  const { values } = parseArgs({
    options: {
      port: { type: 'string', default: '8080' }, host: { type: 'string', default: 'localhost' },
      root: { type: 'string', default: '.' }, tiles: { type: 'string', multiple: true },
      open: { type: 'boolean', default: false }, preload: { type: 'boolean', default: false },
    },
  });
  const port = Number(values.port);
  if (!/^\d+$/.test(values.port) || !Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('Port must be an integer from 0 to 65535.');
  }
  if (!values.host) throw new Error('Host must not be empty.');
  if (values.open && process.platform !== 'win32') throw new Error('--open requires Windows.');
  for (const directory of values.tiles ?? ['data/tiles']) {
    if (!existsSync(resolve(directory))) {
      console.warn(`No map data in ${resolve(directory)}: the world will be empty. See the README section "Map data".`);
    }
  }
  const game = await createGameServer({ root: values.root, tiles: values.tiles, preload: values.preload });
  try {
    await new Promise((resolveListen, reject) => {
      game.server.once('error', reject);
      game.server.listen(port, values.host, () => {
        game.server.off('error', reject);
        resolveListen();
      });
    });
  } catch (error) {
    await game.close();
    throw error;
  }
  const address = game.server.address();
  console.log(`Portugal 1:1 listening on ${listeningURL(values.host, address.port)}`);
  if (values.open) {
    const browserHost = ['0.0.0.0', '::'].includes(values.host) ? 'localhost' : values.host;
    const opener = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'rundll32.exe');
    execFile(opener, ['url.dll,FileProtocolHandler', listeningURL(browserHost, address.port)], { windowsHide: true }, (error) => {
      if (error) console.warn(`Could not open the browser: ${error.message}`);
    });
  }
  const stop = () => game.close().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

export function listeningURL(host, port) {
  return `http://${host.includes(':') ? `[${host}]` : host}:${port}/`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
