import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtempDisposable, realpath, rename, symlink, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { connect } from 'node:net';
import { join, relative, sep } from 'node:path';
import { test } from 'node:test';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createPlaceSearch } from '../../server/places.mjs';
import { createGameServer, listeningURL } from '../../server/server.mjs';
import { acceptKey, encodeFrame, FrameDecoder, handshakeStatus, MAX_MESSAGE_BYTES } from '../../server/websocket.mjs';
import { encodeAppearance, seededAppearance } from '../../client/characters/appearance.js';

const place = (n, k, p, x = 1) => ({ n, k, p, z: 0, x, y: -2, lat: 40.9, lon: -8.5 });

test('place search ranks Unicode-normalized prefixes, word starts, kind and population', () => {
  const expected = place('São João da Madeira', 'town', 22_000);
  const small = place('São João da Serra', 'town', 950, 2);
  const square = place('São João, Praça', 'square', 100_000, 3);
  const word = place('Vila de São João', 'city', 100_000, 4);
  const search = createPlaceSearch([
    [small, square, word, expected, place('São Joãozinho', 'village', 0, 5)],
    [place('SAO JOAO DA MADEIRA', 'town', 100_000), { n: 'invalid' }],
  ]);
  assert.deepEqual(search.search('SÃO  JOÃO', 4), [expected, small, square, place('São Joãozinho', 'village', 0, 5)]);
  assert.deepEqual(search.search('de sao joa'), [word]);
  assert.deepEqual(search.search('joao mad'), [expected]);
  assert.deepEqual(search.search('ao joa'), []);
  assert.deepEqual(search.search('sao joao da madeira'), [expected]);
  assert.equal(search.count, 5);
  const many = createPlaceSearch([
    Array.from({ length: 30 }, (_, i) => place(`Porto ${i}`, 1, i, i)),
  ]);
  assert.equal(many.search('porto', 300).length, 20);
  const labels = many.search('porto', 300, { zone: 0, bounds: [0, -2, 29, -2] });
  assert.equal(labels.length, 30);
  assert.deepEqual(labels.slice(0, 3).map(place => place.p), [29, 28, 27]);
});

function get(port, path, { method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (value) => chunks.push(value));
      res.once('end', () => resolve({
        code: res.statusCode, headers: res.headers, body: Buffer.concat(chunks),
      }));
      res.once('error', reject);
    });
    req.once('error', reject);
    req.setTimeout(3000, () => req.destroy(new Error('HTTP request timed out')));
    req.end();
  });
}

test('HTTP static, tile and metadata routes', async (t) => {
  const testDir = await realpath(import.meta.dirname);
  const fixture = await mkdtempDisposable(join(testDir, '.http-fixture-'));
  let game;
  t.after(async () => {
    await game?.close();
    const scope = relative(testDir, await realpath(fixture.path));
    assert.match(scope, /^\.http-fixture-/);
    assert.ok(!scope.includes(sep));
    await fixture.remove();
  });
  const root = fixture.path;
  const first = join(root, 'first');
  const second = join(root, 'second');
  await Promise.all(['client', 'shared', 'private', 'first/0/0/-1', 'second/0/0/-1'].map((dir) =>
    mkdir(join(root, dir), { recursive: true })));
  const primary = gzipSync('primary layer');
  const fallback = gzipSync('fallback layer');
  const manifest = { version: 1, generated: '2026-01-01', zones: { 0: { levels: { 0: { count: 1 } } } },
    credits: ['A published data source'] };
  await Promise.all([
    writeFile(join(root, 'client', 'index.html'), '<title>Portugal 1:1</title>'),
    writeFile(join(root, 'client', 'main.js'), 'export const start = () => true;'),
    writeFile(join(root, 'client', 'loader.mjs'), 'export {};'),
    writeFile(join(root, 'client', 'image.png'), Buffer.of(137, 80, 78, 71)),
    writeFile(join(root, 'client', 'module.wasm'), Buffer.of(0, 97, 115, 109)),
    writeFile(join(root, 'shared', 'data.json'), '{"ok":true}'),
    writeFile(join(root, 'private', 'sentinel.txt'), 'private content'),
    writeFile(join(first, '0', '0', '-1', '-2.bin.gz'), primary),
    writeFile(join(second, '0', '0', '-1', '-2.bin.gz'), fallback),
    writeFile(join(second, '0', '0', '-1', '-3.bin.gz'), fallback),
    writeFile(join(first, 'manifest.json'), JSON.stringify(manifest)),
    writeFile(join(first, 'places.json'), JSON.stringify([place('São João da Madeira', 'town', 22_000)])),
    writeFile(join(second, 'places.json'), JSON.stringify([place('Lisboa', 'city', 545_000, 8)])),
  ]);
  game = await createGameServer({ root, tiles: [first, second] });
  await new Promise((resolve) => game.server.listen(0, '127.0.0.1', resolve));
  const port = game.server.address().port;

  await t.test('queries ranked places in projected bounds and keeps the legacy query', async () => {
    const route = '/api/places?zone=0&bbox=0,-2,8,2';
    const result = await get(port, route);
    assert.equal(result.code, 200);
    assert.deepEqual(JSON.parse(result.body).map(place => place.n), ['Lisboa', 'São João da Madeira']);
    assert.deepEqual(JSON.parse((await get(port, '/api/places?zone=1')).body), []);
    assert.deepEqual(JSON.parse((await get(port, route + '&q=sao')).body).map(place => place.n), ['São João da Madeira']);
    for (const invalid of ['bbox=0,0,1,1', 'zone=5', 'zone=0&bbox=1,0,0,1', 'zone=0&bbox=0,,1,1']) {
      assert.equal((await get(port, '/api/places?' + invalid)).code, 400);
    }
    const status = JSON.parse((await get(port, '/api/status')).body);
    assert.deepEqual(status.tiles.sources[0].credits, manifest.credits);
    assert.equal(listeningURL('::1', port), `http://[::1]:${port}/`);
    assert.equal(listeningURL('localhost', port), `http://localhost:${port}/`);
  });

  await t.test('serves the client index, byte-for-byte assets, MIME types and negotiated gzip', async () => {
    const rootAsset = await get(port, '/?mock=1', { headers: { 'Accept-Encoding': 'br, gzip;q=0.8' } });
    assert.equal(rootAsset.code, 200);
    assert.match(rootAsset.headers['content-type'], /^text\/html/);
    assert.equal(rootAsset.headers['content-encoding'], 'gzip');
    assert.equal(rootAsset.headers.vary, 'Accept-Encoding');
    assert.equal(gunzipSync(rootAsset.body).toString(), '<title>Portugal 1:1</title>');
    const expected = new Map([
      ['/client/', 'text/html'], ['/main.js', 'text/javascript'], ['/client/loader.mjs', 'text/javascript'],
      ['/client/image.png', 'image/png'], ['/client/module.wasm', 'application/wasm'],
      ['/shared/data.json', 'application/json'],
    ]);
    for (const [url, type] of expected) {
      const asset = await get(port, url, { headers: { 'Accept-Encoding': '*;q=1, gzip;q=0' } });
      assert.equal(asset.code, 200);
      assert.equal(asset.headers['content-type'].split(';')[0], type);
      assert.equal(asset.headers['content-encoding'], undefined);
    }
    const head = await get(port, '/client/image.png', { method: 'HEAD' });
    assert.equal(head.headers['content-length'], '4');
    assert.equal(head.body.length, 0);
    assert.equal((await get(port, '/client/file.js', { method: 'POST' })).code, 405);
  });

  await t.test('blocks paths outside the static mounts', async () => {
    for (const path of ['/client/../private/sentinel.txt', '/shared/%2e%2e/private/sentinel.txt',
      '/client/%2e%2e%2fprivate/sentinel.txt', '/client/%2e%2e%5cprivate/sentinel.txt',
      '/client/aux.txt', '/client/index.html:stream', '/client/%00.html']) {
      const asset = await get(port, path);
      assert.equal(asset.code, 400, path);
      assert.doesNotMatch(asset.body.toString(), /private content/);
    }
    assert.equal((await get(port, '/private/sentinel.txt')).code, 404);
  });

  await t.test('blocks a symlink that leaves the mounted directory', async (subtest) => {
    try {
      await symlink(join(root, 'private'), join(root, 'client', 'external'), 'junction');
    } catch (error) {
      if (!['EPERM', 'EACCES', 'ENOSYS'].includes(error.code)) throw error;
      subtest.skip(`Filesystem does not permit creating the test link (${error.code})`);
      return;
    }
    assert.equal((await get(port, '/client/external/sentinel.txt')).code, 404);
  });

  await t.test('streams stored gzip, honors ETags and searches tile directories in order', async () => {
    const url = '/tiles/0/0/-1/-2.bin';
    const tile = await get(port, url);
    assert.equal(tile.code, 200);
    assert.equal(tile.headers['content-type'], 'application/octet-stream');
    assert.equal(tile.headers['content-encoding'], 'gzip');
    assert.equal(Number(tile.headers['content-length']), primary.length);
    assert.equal(tile.headers['access-control-allow-origin'], '*');
    assert.equal(tile.headers['cache-control'], 'public, max-age=86400');
    assert.deepEqual(tile.body, primary);
    assert.match(tile.headers.etag, /^W\/"[^"]+"$/);
    const cached = await get(port, url, { headers: { 'If-None-Match': `"old", ${tile.headers.etag.slice(2)}` } });
    assert.equal(cached.code, 304);
    assert.equal(cached.headers.etag, tile.headers.etag);
    assert.equal(cached.headers['cache-control'], tile.headers['cache-control']);
    assert.equal(cached.body.length, 0);
    const head = await get(port, url, { method: 'HEAD' });
    assert.equal(head.headers['content-encoding'], 'gzip');
    assert.equal(head.headers['content-length'], tile.headers['content-length']);
    assert.equal(head.headers.etag, tile.headers.etag);
    assert.equal(head.body.length, 0);
    assert.deepEqual((await get(port, url)).body, primary);
    assert.deepEqual((await get(port, '/tiles/0/0/-1/-3.bin')).body, fallback);
    for (const path of ['/tiles/0/0/-1/-4.bin', '/tiles/0/0/2147483648/0.bin', '/tiles/5/0/0/0.bin']) {
      const absent = await get(port, path);
      assert.equal(absent.code, 404);
      assert.equal(absent.headers['access-control-allow-origin'], '*');
      assert.equal(absent.headers['cache-control'], 'no-store');
    }
    assert.equal((await get(port, url, { method: 'OPTIONS' })).code, 204);
  });

  await t.test('a newly baked layer invalidates cached gzip bytes and the old validator', async () => {
    const url = '/tiles/0/0/-1/-2.bin';
    const before = await get(port, url);
    const replacement = gzipSync('edited  layer');
    assert.equal(replacement.length, primary.length);
    const target = join(first, '0', '0', '-1', '-2.bin.gz');
    await writeFile(target + '.new', replacement);
    await rename(target + '.new', target);
    const after = await get(port, url, { headers: { 'If-None-Match': before.headers.etag } });
    assert.equal(after.code, 200);
    assert.notEqual(after.headers.etag, before.headers.etag);
    assert.deepEqual(after.body, replacement);
  });

  await t.test('combines place indexes and exposes the manifest and live status', async () => {
    const results = await get(port, '/api/places?q=sao+joao&limit=1');
    assert.equal(JSON.parse(results.body)[0].n, 'São João da Madeira');
    assert.equal(JSON.parse((await get(port, '/api/places?q=lisb')).body)[0].n, 'Lisboa');
    const result = JSON.parse((await get(port, '/api/status')).body);
    assert.deepEqual(result.tiles, { sources: [manifest, null], places: 2 });
    assert.equal(result.players, 0);
    assert.ok(result.uptime >= 0);
    assert.ok(result.cpu.user >= 0 && result.cpu.system >= 0);
  });
});

function clientFrame(opcode, payload, fin = true) {
  const bytes = Buffer.from(payload);
  const unmasked = encodeFrame(opcode, bytes);
  const header = unmasked.subarray(0, unmasked.length - bytes.length);
  const mask = Buffer.from([0x16, 0x85, 0x24, 0x0f]);
  if (!fin) header[0] &= 0x7f;
  header[1] |= 0x80;
  for (let i = 0; i < bytes.length; i++) bytes[i] ^= mask[i & 3];
  return Buffer.concat([header, mask, bytes]);
}

test('validates the RFC 6455 handshake and key', () => {
  const key = 'dGhlIHNhbXBsZSBub25jZQ==';
  assert.equal(acceptKey(key), 's3pPLMBiTxaQ9kYGzzhZRbK+xOo=');
  const request = {
    method: 'GET', httpVersionMajor: 1, httpVersionMinor: 1,
    headers: {
      host: 'localhost:8080', connection: 'keep-alive, Upgrade', upgrade: 'websocket',
      'sec-websocket-key': key, 'sec-websocket-version': '13', origin: 'http://localhost:8080',
    },
  };
  assert.equal(handshakeStatus(request), 101);
  const changed = (headers) => handshakeStatus({ ...request, headers: { ...request.headers, ...headers } });
  assert.equal(changed({ 'sec-websocket-version': '12' }), 426);
  assert.equal(changed({ 'sec-websocket-key': 'invalid' }), 400);
  assert.equal(changed({ 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZR==' }), 400);
  assert.equal(changed({ connection: 'keep-alive' }), 400);
  assert.equal(changed({ origin: 'http://localhost:8081' }), 403);
});

test('decodes masked short, 16-bit and 64-bit frames split across TCP chunks', () => {
  const results = [];
  const decoder = new FrameDecoder((opcode, value) => results.push({ opcode, value }));
  const lengths = [0, 1, 125, 126, 65535, 65536, MAX_MESSAGE_BYTES];
  for (const length of lengths) {
    const frame = clientFrame(1, Buffer.alloc(length, 0x61));
    for (let start = 0; start < frame.length; start += start < 14 ? 1 : 581) {
      decoder.push(frame.subarray(start, start + (start < 14 ? 1 : 581)));
    }
  }
  assert.deepEqual(results.map(({ opcode, value }) => [opcode, value.length]), lengths.map((length) => [1, length]));
  assert.equal(results.at(-1).value, 'a'.repeat(MAX_MESSAGE_BYTES));
});

test('reassembles split UTF-8 while dispatching interleaved ping, pong and close frames', () => {
  const events = [];
  const decoder = new FrameDecoder((opcode, payload) => events.push([opcode, payload]));
  const text = Buffer.from('Olá, João');
  const close = Buffer.of(0x03, 0xe8);
  decoder.push(Buffer.concat([
    clientFrame(1, text.subarray(0, 3), false), clientFrame(9, 'test'), clientFrame(10, ''),
    clientFrame(0, text.subarray(3), true), clientFrame(8, close),
  ]));
  assert.deepEqual(events, [[9, Buffer.from('test')], [10, Buffer.alloc(0)], [1, 'Olá, João'], [8, close]]);
});

test('rejects invalid frames, invalid UTF-8 and messages larger than 1 MiB', () => {
  const cases = [
    [encodeFrame(1, 'unmasked'), 1002], [clientFrame(0, 'orphan continuation'), 1002],
    [clientFrame(9, 'fragmented control', false), 1002], [clientFrame(9, Buffer.alloc(126)), 1002],
    [clientFrame(1, Buffer.of(0xff)), 1007], [clientFrame(8, Buffer.of(0x03, 0xed)), 1002],
    [clientFrame(8, Buffer.of(0x03, 0xe8, 0xff)), 1007], [clientFrame(2, 'binary'), 1003],
    [Buffer.of(0x81, 0xfe, 0, 5, 0, 0, 0, 0), 1002],
    [Buffer.of(0x81, 0xff, 0x80, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0), 1002],
    [clientFrame(1, Buffer.alloc(MAX_MESSAGE_BYTES + 1)), 1009],
    [Buffer.concat([clientFrame(1, Buffer.alloc(MAX_MESSAGE_BYTES), false), clientFrame(0, '!')]), 1009],
  ];
  for (const [frame, code] of cases) assert.throws(() => new FrameDecoder(assert.fail).push(frame), { code });
});

async function listen(t, options) {
  const game = await createGameServer(options);
  t.after(() => game.close());
  await new Promise((resolve) => game.server.listen(0, '127.0.0.1', resolve));
  const port = game.server.address().port;
  return { ...game, port, ws: `ws://127.0.0.1:${port}/ws`, http: `http://127.0.0.1:${port}` };
}

function client(url, name, appearance) {
  const socket = new WebSocket(url);
  const closed = new Promise((resolve) => socket.addEventListener('close', resolve, { once: true }));
  const buffered = [];
  socket.addEventListener('message', ({ data }) => buffered.push(JSON.parse(data)));
  const send = (type, fields) => socket.send(JSON.stringify({ type, ...fields }));
  socket.addEventListener('open', () => send('hello', { name, appearance }), { once: true });

  async function next(type, matches = () => true) {
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline) {
      const index = buffered.findIndex((message) => message.type === type && matches(message));
      if (index !== -1) return buffered.splice(index, 1)[0];
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.fail(`Missing ${type} for ${name}. Received: ${JSON.stringify(buffered.slice(-5))}`);
  }

  let token = 0;
  async function sync() {
    const current = ++token;
    send('ping', { t: current });
    await next('pong', (message) => message.t === current);
  }

  return { socket, send, next, closed, sync, buffered };
}

function state(connection, zone, e, n, extra = {}) {
  connection.send('state', { zone, e, n, h: 25, yaw: 0, mode: 'walk', t: Date.now(), ...extra });
}

test('appearance round trips through welcome and join and rejects reserved fields', async t => {
  const { ws } = await listen(t, { tiles: [] });
  const observer = client(ws, 'Observer');
  await observer.next('welcome');
  const code = encodeAppearance(seededAppearance(29, 2));
  const dressed = client(ws, 'Dressed', code);
  const { id } = await dressed.next('welcome');
  assert.deepEqual(await observer.next('join'), { type: 'join', id, name: 'Dressed', appearance: code });
  const invalid = client(ws, 'Invalid code', 'p1________');
  const welcome = await invalid.next('welcome');
  assert.ok(welcome.players.some(player => player.id === id && player.appearance === code));
  const joined = await observer.next('join');
  assert.deepEqual(joined, { type: 'join', id: welcome.id, name: 'Invalid code' });
  const future = client(ws, 'Unknown version', 'p2' + code.slice(2));
  const futureRoster = await future.next('welcome');
  assert.deepEqual(await observer.next('join'), { type: 'join', id: futureRoster.id, name: 'Unknown version' });
  const legacy = client(ws, 'Legacy');
  assert.deepEqual((await legacy.next('welcome')).players.find(player => player.id === welcome.id),
    { id: welcome.id, name: 'Invalid code' });
  state(observer, 0, 0, 0);
  state(dressed, 0, 5, 5);
  const snap = await observer.next('snap', message => message.players.length > 0);
  assert.deepEqual(Object.keys(snap.players[0]).sort(), ['e', 'h', 'id', 'mode', 'n', 'yaw', 'zone']);
});

test('a ranked map request returns more than 20 labels over HTTP while legacy search keeps its cap', async t => {
  const fixture = await mkdtempDisposable(join(await realpath(import.meta.dirname), '.places-fixture-'));
  t.after(() => fixture.remove());
  const labels = Array.from({ length: 560 }, (_, i) => place(`Map place ${i}`, 'town', i, i - 275));
  const adjacentZone = { ...place('Map place island', 'city', 100_000), z: 1 };
  await writeFile(join(fixture.path, 'places.json'), JSON.stringify([adjacentZone, ...labels]));
  const { port } = await listen(t, { tiles: [fixture.path] });
  const map = JSON.parse((await get(port, '/api/places?zone=0&bbox=-99,-3,99,-2')).body);
  assert.equal(map.length, 199);
  assert.deepEqual(map.map(({ x }) => x), Array.from({ length: 199 }, (_, i) => 99 - i));
  const wide = JSON.parse((await get(port, '/api/places?zone=0&limit=900')).body);
  assert.equal(wide.length, 500);
  assert.equal(wide[0].p, 559);
  const legacy = JSON.parse((await get(port, '/api/places?q=map+place&limit=900')).body);
  assert.equal(legacy.length, 20);
  assert.deepEqual(legacy[0], adjacentZone);
});

test('real WebSockets enforce zone-aware snapshot and chat interest, with sanitized names and rate limiting',
  { timeout: 10_000 }, async (t) => {
    const game = await listen(t);
    const anchor = client(game.ws, '<Ágata>\u202e ');
    const welcome = await anchor.next('welcome');
    assert.deepEqual(welcome.players, []);
    const near = client(game.ws, 'Near');
    const edge = client(game.ws, 'Edge');
    const far = client(game.ws, 'Far');
    const island = client(game.ws, 'Island');
    const others = await Promise.all([near, edge, far, island].map((c) => c.next('welcome')));
    assert.deepEqual(others[0].players[0], { id: welcome.id, name: 'Ágata' });

    state(anchor, 0, -10, -10);
    state(near, 0, -2001, -10);
    state(edge, 0, 1990, -10);
    state(far, 0, 1991, -10);
    state(island, 1, -10, -10);
    await Promise.all([anchor, near, edge, far, island].map((c) => c.sync()));
    const t0 = Date.now();
    const snap = await anchor.next('snap', (message) => message.t >= t0);
    assert.deepEqual(snap.players.map(({ id }) => id).sort(), [others[0].id, others[1].id].sort());
    assert.deepEqual(snap.players.find(({ id }) => id === others[0].id), {
      id: others[0].id, zone: 0, e: -2001, n: -10, h: 25, yaw: 0, mode: 'walk',
    });
    assert.deepEqual((await island.next('snap', (message) => message.t >= t0)).players, []);

    for (let i = 0; i < 4; i++) anchor.send('chat', { text: `Olá \u0000${i}` });
    await anchor.sync();
    const messages = await Promise.all([anchor, near, edge].map((c) => c.next('chat', (m) => m.text === 'Olá 2')));
    for (const message of messages) {
      assert.deepEqual(message, { type: 'chat', id: welcome.id, name: 'Ágata', text: 'Olá 2' });
    }
    await Promise.all([near, edge, far, island].map((c) => c.sync()));
    for (const inRange of [anchor, near, edge]) {
      assert.deepEqual(inRange.buffered.filter((m) => m.type === 'chat').map((m) => m.text), ['Olá 0', 'Olá 1']);
    }
    for (const outOfRange of [far, island]) assert.ok(!outOfRange.buffered.some((m) => m.type === 'chat'));

    near.socket.close(1000);
    assert.equal((await near.closed).code, 1000);
    await anchor.next('leave', ({ id }) => id === others[0].id);
    const result = await fetch(game.http + '/api/status').then((r) => r.json());
    assert.equal(result.players, 4);
    await game.close();
    assert.equal((await anchor.closed).code, 1001);
  });

test('authoritative movement rejects impossible updates, accepts normal movement and allows flagged teleports',
  { timeout: 8000 }, async (t) => {
    const game = await listen(t);
    const mover = client(game.ws, 'Mover');
    const observer = client(game.ws, 'Observer');
    const across = client(game.ws, 'Across');
    const { id } = await mover.next('welcome');
    await Promise.all([observer.next('welcome'), across.next('welcome')]);
    state(mover, 0, 0, 0);
    state(observer, 0, 0, 5);
    state(across, 2, 300, 300);
    await Promise.all([mover, observer, across].map((c) => c.sync()));

    state(mover, 0, 100, 0, { t: Date.now() + 1_000_000 });
    state(mover, 0, 0, 0, { h: 60 });
    state(mover, 0, 99, 0, { mode: 'drive' });
    state(mover, 0, 950, 0, { mode: 'fly' });
    state(mover, 2, 300, 300);
    state(mover, 0, 1, 0, { h: 27 });
    await mover.sync();
    const afterMove = Date.now();
    const first = await observer.next('snap', (m) => m.t >= afterMove && m.players.some((p) => p.id === id));
    assert.ok(first.players.some((p) => p.id === id && p.e === 1 && p.h === 27));

    state(mover, 2, 300, 300, { teleport: true });
    state(mover, 0, 400, 400, { teleport: true });
    await mover.sync();
    const afterTeleport = Date.now();
    const lost = await observer.next('snap', (m) => m.t >= afterTeleport);
    assert.ok(!lost.players.some((p) => p.id === id));
    await across.next('snap', (m) => m.t >= afterTeleport && m.players.some((p) => p.id === id && p.e === 300));
  });

test('closes idle WebSockets with code 1008', { timeout: 4000 }, async (t) => {
  const game = await listen(t, { idleMs: 350 });
  const waiting = client(game.ws, 'Idle');
  await waiting.next('welcome');
  const event = await waiting.closed;
  assert.equal(event.code, 1008);
  assert.equal(event.reason, 'Idle timeout');
});

test('handles an upgrade with a buffered control frame and replies to a protocol error', { timeout: 4000 }, async (t) => {
  const game = await listen(t);
  const socket = connect(game.port, '127.0.0.1');
  t.after(() => socket.destroy());
  await once(socket, 'connect');
  const key = 'dGhlIHNhbXBsZSBub25jZQ==';
  const handshake = `GET /ws HTTP/1.1\r\nHost: localhost:${game.port}\r\nUpgrade: websocket\r\n` +
    `Connection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`;
  const ping = Buffer.of(0x89, 0x81, 1, 2, 3, 4, 97 ^ 1);
  const chunks = [];
  const response = new Promise((resolve, reject) => {
    socket.on('data', (data) => {
      chunks.push(data);
      const received = Buffer.concat(chunks);
      const end = received.indexOf('\r\n\r\n');
      if (end === -1 || received.length < end + 7) return;
      resolve(received);
    });
    socket.once('error', reject);
  });
  socket.write(Buffer.concat([Buffer.from(handshake), ping]));
  const received = await response;
  assert.match(received.toString('latin1'), /^HTTP\/1\.1 101 Switching Protocols/);
  assert.match(received.toString('latin1'), /Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK\+xOo=/);
  assert.deepEqual(received.subarray(-3), Buffer.of(0x8a, 0x01, 0x61));

  const reply = [];
  socket.on('data', (data) => reply.push(data));
  socket.write(encodeFrame(1, 'Unmasked message'));
  await once(socket, 'end');
  const frame = Buffer.concat(reply);
  assert.equal(frame[0], 0x88);
  assert.equal(frame.readUInt16BE(2), 1002);
});
