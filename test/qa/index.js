import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import { access, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join, win32 } from 'node:path';
import { performance } from 'node:perf_hooks';
import { test } from 'node:test';
import { crc32, deflateSync } from 'node:zlib';
import { acceptKey } from '../../server/websocket.mjs';
import { buildBrowserArgs, devToolsEndpoint, startBrowser } from '../../tools/qa/browser.mjs';
import { Cdp } from '../../tools/qa/cdp.mjs';
import { decodePng, encodePng } from '../../tools/qa/png.mjs';
import { consoleEntry, exitCode, performanceWarnings, scenePerformance } from '../../tools/qa/report.mjs';
import { run, runPage, visualChecks } from '../../tools/qa/run.mjs';
import { compareImages } from '../../tools/qa/visual.mjs';
import { connectWebSocket, encodeFrame, FrameReader } from '../../tools/qa/websocket.mjs';
import { createMaterialRegistry } from '../../client/engine/plugins.js';
import { MODEL, STRIDE } from '../../client/landscape/build.js';
import { parseProgramLogs, watchPrograms } from '../../client/qa/diagnostics.js';
import { fixtureMeshes, indexMeshFixtures, landscapeModelFixture } from '../../client/qa/fixtures.js';
import { enumerateObjects, trackRegistry } from '../../client/qa/probes.js';
import { LOCATIONS, SCENE_CONFIG, sceneState } from '../../client/qa/scenes.js';

test('outgoing frames mask payloads and encode both extended lengths', () => {
  const mask = Buffer.from([1, 5, 9, 0x80]);
  for (const length of [0, 5, 125, 126, 65535, 65536, 200_000]) {
    const text = 'm'.repeat(length);
    const frame = encodeFrame(1, text, { mask });
    const header = length < 126 ? 2 : length < 65536 ? 4 : 10;
    assert.equal(frame[0], 0x81);
    assert.equal(frame[1], 0x80 | (header === 2 ? length : header === 4 ? 126 : 127));
    assert.deepEqual(frame.subarray(header, header + 4), mask);
    if (length) assert.equal(frame[header + 4], 'm'.charCodeAt(0) ^ mask[0]);
    const received = [];
    const reader = new FrameReader((op, payload) => received.push([op, payload]), { masked: true });
    for (let i = 0; i < frame.length; i += 107) reader.push(frame.subarray(i, i + 107));
    assert.deepEqual(received, [[1, text]]);
  }
});

test('unmasked fragmented text survives zero-length fragments, embedded ping and split UTF-8', () => {
  const text = Buffer.from('Atlântico 🌊');
  const data = Buffer.concat([
    encodeFrame(1, '', { mask: null, fin: false }),
    encodeFrame(0, text.subarray(0, 4), { mask: null, fin: false }),
    encodeFrame(9, 'echo', { mask: null }),
    encodeFrame(0, text.subarray(4), { mask: null }),
    encodeFrame(8, Buffer.alloc(0), { mask: null }),
  ]);
  const received = [];
  const reader = new FrameReader((opcode, value) => received.push([opcode, value.toString()]));
  for (const byte of data) reader.push(Buffer.from([byte]));
  assert.deepEqual(received, [[9, 'echo'], [1, text.toString()], [8, '']]);
});

test('invalid framing, oversized messages and invalid UTF-8 produce a transport failure', () => {
  for (const frame of [
    encodeFrame(1, 'mask'),
    encodeFrame(0, 'stray continuation', { mask: null }),
    encodeFrame(9, '', { mask: null, fin: false }),
    encodeFrame(1, Buffer.from([0xff]), { mask: null }),
    Buffer.from([0x81, 126, 0, 2]),
  ]) {
    assert.throws(() => new FrameReader(() => {}).push(frame));
  }
  const reader = new FrameReader(() => {}, { maxMessage: 8 });
  reader.push(encodeFrame(1, '12345', { fin: false, mask: null }));
  assert.throws(() => reader.push(encodeFrame(0, '6789', { mask: null })), /payload length/);
});

test('loopback WebSocket handshake routes a single real CDP request and echoes a ping', async t => {
  const server = createServer(socket => {
    socket.once('data', data => {
      const request = data.toString();
      const key = request.match(/Sec-WebSocket-Key: (\S+)/)?.[1];
      assert.match(request, /^GET \/devtools\/browser\/test HTTP\/1\.1/);
      const upgrade = Buffer.from('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n' +
        `Sec-WebSocket-Accept: ${acceptKey(key)}\r\n\r\n`);
      socket.write(Buffer.concat([upgrade, encodeFrame(9, 'echo', { mask: null })]));
      let pong = false, command;
      const read = new FrameReader((op, body) => {
        if (op === 10) pong = body.toString() === 'echo';
        else command = JSON.parse(body);
        if (!command || !pong) return;
        const response = JSON.stringify({ id: command.id, sessionId: command.sessionId, result: { pong } });
        socket.write(encodeFrame(1, response, { mask: null }));
      }, { masked: true });
      socket.on('data', body => read.push(body));
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const cdp = new Cdp(await connectWebSocket(`ws://127.0.0.1:${server.address().port}/devtools/browser/test`));
  try { assert.deepEqual(await cdp.send('Runtime.enable', {}, { sessionId: 'target' }), { pong: true }); }
  finally { cdp.close(); }
});

test('CDP routes out-of-order replies by session, events, errors, timeouts and disconnects', async () => {
  const peer = new EventEmitter(), writes = [];
  peer.send = text => writes.push(JSON.parse(text));
  peer.close = () => {};
  const client = new Cdp(peer), events = [];
  client.on('event', event => events.push(event));
  const first = client.send('Runtime.enable', {}, { sessionId: 'A' });
  const second = client.send('Log.enable', {}, { sessionId: 'B' });
  const incoming = data => peer.emit('message', JSON.stringify(data));
  incoming({ id: writes[1].id, sessionId: 'A', result: { wrong: true } });
  incoming({ sessionId: 'B', method: 'Log.entryAdded', params: { count: 1 } });
  incoming({ id: writes[1].id, sessionId: 'B', result: { ok: true } });
  incoming({ id: writes[0].id, sessionId: 'A', error: { message: 'denied' } });
  assert.deepEqual(await second, { ok: true });
  await assert.rejects(first, /Runtime.enable: denied/);
  assert.deepEqual(events, [{ sessionId: 'B', method: 'Log.entryAdded', params: { count: 1 } }]);
  await assert.rejects(client.send('No.reply', {}, { timeout: 10 }), /timed out/);
  const pending = client.send('Runtime.evaluate');
  peer.emit('close', new Error('test disconnect'));
  await assert.rejects(pending, /test disconnect/);
  await assert.rejects(client.send('After.close'), /test disconnect/);
});

test('material fixtures find all current base keys at all presets with production attributes', () => {
  const expected = ['gnd.terrain', 'gnd.asphalt', 'gnd.sett', 'gnd.calcada', 'gnd.dirt', 'gnd.kerb',
    'gnd.rail', 'gnd.grass', 'gnd.sand', 'gnd.water', 'bld.facade', 'bld.glass', 'bld.facade.far',
    'bld.roof.tile', 'bld.roof.tile.far', 'bld.roof.flat', 'bld.detail',
    'fallback.sea', 'fallback.terrain', 'fallback.buildings', 'fallback.blocks', 'fallback.roads'];
  for (const quality of ['low', 'medium', 'high', 'ultra']) {
    const meshes = indexMeshFixtures(fixtureMeshes(quality));
    for (const key of expected) assert.ok(meshes.has(key), `${quality}: ${key}`);
    const attrs = key => [...meshes.get(key).values()][0].attrs;
    assert.equal(attrs('bld.glass').aAppearance.itemSize, 4);
    assert.equal(attrs('gnd.terrain').aGroundUv.itemSize, 2);
    assert.equal(attrs('gnd.water').aWater.itemSize, 3);
    assert.equal(attrs('bld.roof.tile').aRoofDetail.itemSize, 1);
  }
  const { groups } = landscapeModelFixture(0, 0, 0, 8);
  assert.deepEqual(groups.map(group => group.model), Object.values(MODEL));
  assert.ok(groups.every(group => group.values.length === STRIDE && group.values.every(Number.isFinite)));
});

test('plugin enumeration follows registrations, rollback and material groups', () => {
  const registry = createMaterialRegistry(), audit = trackRegistry(registry);
  const ocean = { isMaterial: true, name: 'surface' }, glass = { isMaterial: true, name: 'glass' };
  const off = registry.register('ocean.surface', ocean);
  registry.registerModel('test.model', { material: glass });
  const rollback = registry.checkpoint();
  registry.register('plugin.rolled-back', glass);
  rollback();
  const geometry = { groups: [{ materialIndex: 1, start: 12 }] };
  const objects = { traverse: visit => visit({ name: '', userData: {}, geometry, material: [ocean, glass] }) };
  const aliases = new Map([...audit.materials()].map(([key, material]) => [material, key]));
  assert.deepEqual(enumerateObjects(objects, '', aliases).map(({ name, start }) => [name, start]),
    [['ocean.surface', 0], ['glass', 12]]);
  assert.deepEqual([...audit.models().keys()], ['test.model']);
  off();
  assert.equal(audit.materials().size, 0);
});

test('program parser selects GLSL errors and X4000 with source context', () => {
  const warning = parseProgramLogs({ linked: true, validated: true, logs: [{
    stage: 'fragment', log: 'warning X3595: derivative\nWARNING: 0:3: X4000: uninitialized',
    source: 'line 1\nline 2\nfloat sky;\nline 4\nline 5\nline 6',
  }] });
  assert.deepEqual(warning, {
    stage: 'fragment', message: 'WARNING: 0:3: X4000: uninitialized', line: 3,
    context: ['line 1', 'line 2', 'float sky;', 'line 4', 'line 5'].map((text, i) => ({ line: i + 1, text })),
  });
  assert.equal(parseProgramLogs({ linked: false, validated: false, logs: [
    { stage: 'vertex', log: '0(2) : error C0000: parse failure\nERROR: 0:5: another error' },
  ] }).line, 2);
  assert.equal(parseProgramLogs({ linked: true, validated: false, logs: [] }).message, 'VALIDATE_STATUS is false');
  assert.equal(parseProgramLogs({ linked: true, validated: true, logs: [{ stage: 'program', log: 'X3595' }] }), null);
});

test('program monitoring validates mixed samplers, restores GL state, and exposes cached diagnostics', () => {
  const glProgram = {}, previous = {}, writes = [], seen = [];
  let bound = previous;
  const gl = {
    VERTEX_SHADER: 1, SHADER_TYPE: 2, LINK_STATUS: 3, VALIDATE_STATUS: 4, ACTIVE_UNIFORMS: 5,
    SAMPLER_2D: 6, SAMPLER_3D: 7, CURRENT_PROGRAM: 8,
    linkProgram() {},
    getProgramParameter: (_program, flag) => flag === 5 ? 2 : true,
    getProgramInfoLog: () => '',
    getAttachedShaders: () => ['vertex', 'fragment'],
    getShaderParameter: shader => shader === 'vertex' ? 1 : 0,
    getShaderInfoLog: shader => shader === 'fragment' ? 'WARNING: 0:2: X4000: value' : '',
    getShaderSource: () => '#define USE_MAP\nfloat value;',
    getActiveUniform: (_, i) => ({ name: `texture${i}`, type: 6 + i, size: 2 }),
    getUniformLocation: (_, name) => name,
    getParameter: () => bound,
    useProgram: program => { bound = program; },
    uniform1iv: (location, values) => writes.push([location, ...values]),
    validateProgram: program => assert.equal(bound, program),
  };
  const renderer = { getContext: () => gl, properties: {
    get: () => ({ currentProgram: { program: glProgram } }),
  }, renderBufferDirect() {} };
  const original = gl.linkProgram;
  const monitor = watchPrograms(renderer, (record, source) => seen.push({ record, source }));
  const material = { name: 'bld.glass', defines: { CUSTOM: 1 } };
  try {
    monitor.withMaterial('fixture', material, () => gl.linkProgram(glProgram));
    monitor.withMaterial('cached fixture', material, () => {});
    assert.equal(bound, previous);
    assert.deepEqual(writes, [['texture0', 0, 0], ['texture1', 1, 1], ['texture0', 0, 0], ['texture1', 0, 0]]);
    assert.equal(seen[0].record.material, 'bld.glass');
    assert.equal(seen[0].record.error.line, 2);
    assert.deepEqual(seen[0].record.defines.fragment, ['USE_MAP']);
    assert.equal(seen.at(-1).record, seen[0].record);
    assert.equal(seen.at(-1).source, 'cached fixture');
  } finally { monitor.close(); }
  assert.equal(gl.linkProgram, original);
});

test('console errors, exceptions and shader issues fail CI while normal open-sea 404s do not', () => {
  const base = 'http://localhost:8080';
  const network = (url, status) => consoleEntry({ method: 'Log.entryAdded', params: {
    entry: { source: 'network', level: 'error', text: `HTTP ${status}`, url },
  } }, base);
  const sea = network(base + '/tiles/0/0/-100/10.bin', 404);
  assert.equal(sea.error, false);
  assert.equal(network(base + '/tiles/0/0/-100/10.bin', 500).error, true);
  assert.equal(network(base + '/client/qa/scenes.js', 404).error, true);
  const exception = consoleEntry({ method: 'Runtime.exceptionThrown', params: { exceptionDetails: {
    text: 'uncaught', exception: { description: 'TypeError: fixture' },
  } } }, base);
  assert.equal(exception.error, true);
  const assertion = consoleEntry({ method: 'Runtime.consoleAPICalled', params: {
    type: 'assert', args: [{ value: 'bad state' }],
  } }, base);
  assert.equal(assertion.error, true);
  const warning = consoleEntry({ method: 'Runtime.consoleAPICalled', params: {
    type: 'warning', args: [{ value: 'THREE.WebGLProgram: X4000: value is uninitialized' }],
  } }, base);
  assert.equal(warning.error, true);
  const page = { result: { status: 'done', ok: true }, entries: [sea] };
  assert.equal(exitCode([page, page]), 0);
  assert.equal(exitCode([page]), 1);
  assert.equal(exitCode([page, { ...page, result: { status: 'done', ok: false } }]), 1);
  assert.equal(exitCode([page, { ...page, result: { ...page.result, issues: [{ message: 'X4000' }] } }]), 1);
  assert.equal(exitCode([page, { ...page, entries: [exception] }]), 1);
  assert.equal(exitCode([page, { ...page, failure: 'screenshot timeout' }]), 1);
});

test('scene readiness requires the requested visible non-sea L0 and an idle stream', () => {
  const tile = { key: '0/0/-1/0', level: 0 };
  const frame = { pending: 0, tiles: { 0: 16 } };
  const game = { stats: () => frame, player: { spawning: false },
    world: { streamReady: true, adapter: { visibleTiles: () => [tile] } } };
  assert.equal(LOCATIONS.length, 6);
  assert.equal(sceneState(game, tile.key).ready, true);
  assert.equal(sceneState(game, '0/0/0/0').ready, false);
  frame.pending = 1;
  assert.equal(sceneState(game, tile.key).ready, false);
  frame.pending = 0;
  tile.sea = true;
  assert.equal(sceneState(game, tile.key).ready, false);
});

test('Windows CDP port files accept CRLF and require a complete local browser endpoint', () => {
  const path = '/devtools/browser/abc-42';
  assert.equal(devToolsEndpoint(`63300\r\n${path}\r\n`), `ws://127.0.0.1:63300${path}`);
  for (const invalid of ['', '63300', '63300\nhttps://example.test', `65536\n${path}`, `0\n${path}`]) {
    assert.equal(devToolsEndpoint(invalid), null);
  }
});

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PROFILE_ARG = '--user-data-dir=';

test('Windows argv defaults to a private port and preserves spaced and 8.3 profile paths', () => {
  for (const profile of ['C:\\Temp Folder\\ptqa-123456', 'C:\\Us' + 'ers\\SOMEON~1\\Temp\\ptqa-123456']) {
    const args = buildBrowserArgs(EDGE, profile, { platform: 'win32' });
    assert.deepEqual(args.filter(arg => arg.startsWith(PROFILE_ARG)), [PROFILE_ARG + profile]);
    assert.ok(args.includes('--headless=new'));
    assert.ok(args.includes('--no-startup-window'));
    assert.ok(args.includes('--no-first-run'));
    assert.ok(args.includes('--no-default-browser-check'));
    assert.ok(args.some(arg => arg.startsWith('--disable-features=msEdgeStartupBoost')));
    assert.ok(args.includes('--remote-debugging-port=0'));
    assert.ok(args.every(arg => arg.startsWith('--') && arg !== '--remote-debugging-pipe'));
  }
});

test('profiles that could be misread by Chromium fail before launch', () => {
  const prefix = 'C:\\Temp\\' + 'a'.repeat(240) + '\\';
  const maxPath = prefix + 'p'.repeat(259 - prefix.length);
  assert.equal(win32.isAbsolute(maxPath), true);
  assert.ok(buildBrowserArgs(CHROME, maxPath, { platform: 'win32' }).includes(PROFILE_ARG + maxPath));
  for (const profile of [maxPath + 'x', 'C:relative', 'C:\\Temp\\"quoted"', '\\root-relative']) {
    assert.throws(() => buildBrowserArgs(CHROME, profile, { platform: 'win32' }), /short, absolute/);
  }
});

test('port and SwiftShader options retain isolation flags and do not request the pipe', () => {
  const args = buildBrowserArgs(CHROME, 'C:\\Temp Folder\\ptqa-123456', {
    platform: 'win32', transport: 'port', software: true,
  });
  for (const arg of ['--headless=new', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0',
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']) assert.ok(args.includes(arg));
  assert.ok(!args.includes('--remote-debugging-pipe'));
  assert.ok(!args.some(arg => arg.includes('msEdgeStartupBoost') || arg === '--no-sandbox'));
});

// Node is the fixture executable, including on Windows, where .cmd needs a shell.
async function fakeBrowser() {
  const { createReadStream, existsSync, writeSync } = await import('node:fs');
  const [, mode, ...args] = process.argv;
  const profile = args.find(arg => arg.startsWith('--user-data-dir='))?.slice('--user-data-dir='.length);
  if (!profile || !existsSync(profile)) throw new Error('profile was not created before launch');
  writeSync(2, `fixture ${mode}\n`);
  if (mode === 'handoff') process.exit(0);
  if (mode === 'hang') { setInterval(() => {}, 1000); return; }
  const commands = createReadStream(null, { fd: 3, encoding: 'utf8' });
  let pending = '';
  const methods = [];
  commands.on('data', chunk => {
    pending += chunk;
    let end;
    while ((end = pending.indexOf('\0')) !== -1) {
      const { id, method, params, sessionId } = JSON.parse(pending.slice(0, end));
      pending = pending.slice(end + 1);
      methods.push(method);
      let result = {};
      if (method === 'Browser.getVersion') result.product = 'Fixture/1';
      if (method === 'Target.createTarget') {
        if (params.url !== 'about:blank') throw new Error('unexpected startup URL');
        result.targetId = 'target';
      }
      if (method === 'Target.attachToTarget') result.sessionId = 'session';
      if (method === 'Runtime.evaluate') {
        if (sessionId !== 'session' || !params.expression.includes('navigator.userAgent') ||
            !params.expression.includes('webgl2')) throw new Error('missing WebGL2 probe');
        result = { result: { value: { userAgent: 'Fixture/1', graphics: { renderer: 'SwiftShader 🌊', vendor: 'Fixture' } } } };
      }
      if (method === 'Fixture.history') result.methods = methods;
      const reply = Buffer.from(JSON.stringify({ id, sessionId, result }) + '\0');
      const split = reply.indexOf(Buffer.from('🌊')) + 1;
      writeSync(4, reply.subarray(0, split || 1));
      writeSync(4, reply.subarray(split || 1));
      if (method === 'Browser.close') {
        writeSync(2, 'closed through CDP\n');
        process.exit(0);
      }
    }
  });
}

const executable = join(dirname(process.execPath), process.platform === 'win32' ? 'chrome.exe' : 'chrome');

function launchFixture(mode, options, afterExit) {
  const launches = [];
  const started = performance.now();
  const ready = startBrowser(executable, options, (command, args, settings) => {
    assert.equal(settings.shell, false);
    assert.equal(settings.windowsHide, true);
    assert.ok(args.every(arg => arg.startsWith('--')));
    launches.push([command, ...args]);
    const child = spawn(process.execPath, ['--input-type=module', '--eval', `await (${fakeBrowser})();`, '--', mode, ...args], settings);
    if (afterExit) child.once('exit', () => afterExit(profileFrom(args)));
    return child;
  }, null);
  return { launches, ready, started };
}

function profileFrom(argv) {
  return argv.find(arg => arg.startsWith(PROFILE_ARG)).slice(PROFILE_ARG.length);
}

test('pipe startup opens an isolated WebGL2 probe and closes the fake browser via CDP', { timeout: 12000 }, async () => {
  const { launches, ready } = launchFixture('probe', { software: true, transport: 'pipe' });
  const browser = await ready;
  const profile = profileFrom(launches[0]);
  try {
    const info = browser.diagnostics();
    assert.equal(launches.length, 1);
    assert.deepEqual(info.argv, launches[0]);
    assert.equal(profile, await realpath(profile));
    assert.match(basename(profile), /^ptqa-/);
    assert.equal(info.transport, 'pipe');
    assert.equal(info.requestedRenderer, 'swiftshader');
    assert.equal(info.userAgent, 'Fixture/1');
    assert.equal(info.graphics.renderer, 'SwiftShader 🌊');
    assert.deepEqual((await browser.client.send('Fixture.history')).methods, [
      'Browser.getVersion', 'Target.createTarget', 'Target.attachToTarget', 'Runtime.evaluate',
      'Target.closeTarget', 'Fixture.history',
    ]);
  } finally { await Promise.all([browser.close(), browser.close()]); }
  assert.match(browser.diagnostics().stderr, /closed through CDP/);
  assert.equal(browser.diagnostics().exit.code, 0);
  assert.equal(browser.diagnostics().relaunchAccepted, false);
  assert.equal(browser.diagnostics().cleanup, null);
  await assert.rejects(access(profile), { code: 'ENOENT' });
});

test('exit zero before CDP is diagnosed as a probable hand-off without relaunching', { timeout: 12000 }, async () => {
  for (const transport of ['pipe', 'port']) {
    const { launches, ready } = launchFixture('handoff', { transport, startupTimeout: 2500 });
    await assert.rejects(ready, error => {
      assert.match(error.message, /Browser exited \(0\).*probable hand-off/);
      assert.match(error.diagnostics.stderr, /fixture handoff/);
      assert.equal(error.diagnostics.exit.code, 0);
      assert.equal(error.diagnostics.cleanup, null);
      assert.deepEqual(error.diagnostics.argv, launches[0]);
      return true;
    });
    assert.equal(launches.length, 1);
    await assert.rejects(access(profileFrom(launches[0])), { code: 'ENOENT' });
  }
});

test('a relaunched browser can publish its private CDP endpoint after the initial process exits', { timeout: 10000 }, async t => {
  const methods = [];
  const endpoint = '/devtools/browser/relaunched';
  const server = createServer(socket => {
    socket.once('data', data => {
      const request = data.toString();
      assert.ok(request.startsWith(`GET ${endpoint} HTTP/1.1`));
      const key = request.match(/Sec-WebSocket-Key: (\S+)/)?.[1];
      socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n' +
        `Sec-WebSocket-Accept: ${acceptKey(key)}\r\n\r\n`);
      const read = new FrameReader((opcode, body) => {
        if (opcode === 8) { socket.end(); return; }
        const { id, method, sessionId } = JSON.parse(body);
        methods.push(method);
        const results = {
          'Browser.getVersion': { product: 'Fixture/Relaunched' },
          'Target.createTarget': { targetId: 'target' },
          'Target.attachToTarget': { sessionId: 'session' },
          'Runtime.evaluate': { result: { value: { userAgent: 'Fixture/Relaunched', graphics: { renderer: 'Fixture' } } } },
        };
        socket.write(encodeFrame(1, JSON.stringify({ id, sessionId, result: results[method] ?? {} }), { mask: null }));
      }, { masked: true });
      socket.on('data', body => read.push(body));
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  let published;
  const { launches, ready } = launchFixture('handoff', { transport: 'port' }, profile => {
    published = writeFile(join(profile, 'DevToolsActivePort'), `${server.address().port}\r\n${endpoint}\r\n`);
  });
  const browser = await ready;
  try {
    await published;
    assert.equal(launches.length, 1);
    assert.equal(browser.diagnostics().exit.code, 0);
    assert.equal(browser.diagnostics().relaunchAccepted, true);
    assert.equal(browser.diagnostics().version, 'Fixture/Relaunched');
  } finally { await browser.close(); }
  assert.equal(methods.at(-1), 'Browser.close');
  await assert.rejects(access(profileFrom(launches[0])), { code: 'ENOENT' });
});

test('an unresponsive fake browser hits the startup budget, is terminated and loses its profile', { timeout: 10000 }, async () => {
  const { launches, ready, started } = launchFixture('hang', { startupTimeout: 2500, transport: 'port' });
  await assert.rejects(ready, error => {
    assert.match(error.message, /Startup deadline reached while waiting for DevToolsActivePort/);
    assert.match(error.diagnostics.stderr, /fixture hang/);
    assert.equal(error.diagnostics.exit.signal, 'SIGKILL');
    assert.equal(error.diagnostics.cleanup, null);
    return true;
  });
  assert.equal(launches.length, 1);
  assert.ok(performance.now() - started < 6000);
  await assert.rejects(access(profileFrom(launches[0])), { code: 'ENOENT' });
});

test('the v4 launcher check reports a primary bake mismatch before browser discovery', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'portugal-qa-manifest-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const manifest = join(folder, 'manifest.json');
  await writeFile(manifest, JSON.stringify({ generated: 'v4' }));
  const server = createHttpServer((req, res) => {
    assert.equal(req.url, '/api/status');
    res.end(JSON.stringify({ tiles: { sources: [{ generated: 'v3' }, { generated: 'v4' }] } }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const status = await run(['--out', folder, '--base', `http://127.0.0.1:${server.address().port}`,
    '--expect-manifest', manifest, '--browser', join(folder, 'unavailable.exe')]);
  assert.equal(status, 1);
  const [stamp] = await readdir(folder, { withFileTypes: true }).then(entries => entries.filter(entry => entry.isDirectory()));
  const report = JSON.parse(await readFile(join(folder, stamp.name, 'report.json'), 'utf8'));
  assert.match(report.failure, /primary bake does not match/);
  assert.equal(report.browser, undefined);
});

function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const length = Buffer.alloc(4), crc = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

test('PNG codec reads RGB and RGBA, reconstructs all filters and rejects damaged chunks', () => {
  const signature = Buffer.from('89504e470d0a1a0a', 'hex');
  const header = Buffer.from('00000002000000050802000000', 'hex');
  const rows = Buffer.from([
    0, 20, 40, 60,  80, 100, 120,
    1, 21, 41, 61,  60, 60, 60,
    2, 1, 1, 1,  1, 1, 1,
    3, 12, 22, 32,  32, 32, 32,
    4, 1, 1, 1,  1, 1, 1,
  ]);
  const png = Buffer.concat([signature, pngChunk('IHDR', header), pngChunk('IDAT', deflateSync(rows)),
    pngChunk('IEND', Buffer.alloc(0))]);
  const image = decodePng(png);
  assert.equal(image.width, 2);
  assert.equal(image.height, 5);
  assert.deepEqual([...image.rgba], [
    20, 40, 60, 255, 80, 100, 120, 255,
    21, 41, 61, 255, 81, 101, 121, 255,
    22, 42, 62, 255, 82, 102, 122, 255,
    23, 43, 63, 255, 84, 104, 124, 255,
    24, 44, 64, 255, 85, 105, 125, 255,
  ]);
  const encoded = encodePng(image);
  assert.deepEqual(decodePng(encoded), image);
  encoded[encoded.length - 1] ^= 0x80;
  assert.throws(() => decodePng(encoded), /CRC/);
  assert.throws(() => decodePng(png.subarray(0, -1)), /Incomplete PNG/);
});

function flatImage(width, height, level) {
  const rgba = Buffer.alloc(width * height * 4, level);
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
  return { width, height, rgba };
}

test('visual checks tolerate tiny changes and find both local and widespread regressions', () => {
  const expected = flatImage(960, 540, 40), actual = flatImage(960, 540, 42);
  assert.equal(compareImages(expected, actual).ok, true);
  for (let i = 0; i < 3200 * 4; i += 4) actual.rgba.fill(110, i, i + 3);
  const result = compareImages(expected, actual);
  assert.equal(result.ok, false);
  assert.equal(result.mismatchPixels, 3200);
  assert.deepEqual([...decodePng(encodePng(result.diff)).rgba.subarray(0, 4)], [255, 40, 85, 255]);
  assert.equal(compareImages(expected, flatImage(960, 540, 45)).ok, false);
  assert.throws(() => compareImages(expected, flatImage(20, 20, 40)), /PNG size differs/);
});

test('only a passing six-scene run updates goldens, and the next run produces diff PNGs', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'portugal-qa-visual-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const goldens = join(folder, 'goldens');
  await mkdir(goldens);
  const { width, height, preset } = SCENE_CONFIG;
  const png = encodePng(flatImage(width, height, 42));
  const scenes = LOCATIONS.map(({ id }) => ({ id, ok: true, camera: {}, screenshot: `${id}.png` }));
  const shader = { kind: 'shaders', result: { status: 'done', ok: false }, entries: [] };
  const scenePage = { kind: 'scenes', result: { status: 'done', ok: true, scenes }, entries: [] };
  const report = { stamp: 'fixture', pages: [shader, scenePage], warnings: [] };
  await Promise.all(scenes.map(scene => writeFile(join(folder, scene.screenshot), png)));

  await visualChecks(report, folder, true, goldens);
  assert.equal(report.warnings.length, 1);
  await assert.rejects(readFile(join(goldens, `${scenes[0].id}-${preset}.png`)), { code: 'ENOENT' });
  shader.result.ok = true;
  await visualChecks(report, folder, true, goldens);
  for (const scene of scenes) {
    assert.equal(scene.visual.status, 'updated');
    assert.deepEqual(await readFile(join(goldens, `${scene.id}-${preset}.png`)), png);
  }
  await writeFile(join(folder, scenes[0].screenshot), encodePng(flatImage(width, height, 100)));
  await visualChecks(report, folder, false, goldens);
  assert.equal(scenes[0].visual.status, 'fail');
  assert.equal(scenePage.result.ok, false);
  assert.match(scenes[0].failure, /Visual regression/);
  for (const scene of scenes.slice(1)) assert.equal(scene.visual.status, 'pass');
  const diff = decodePng(await readFile(join(folder, scenes[0].visual.diff)));
  assert.deepEqual([...diff.rgba.subarray(0, 4)], [255, 40, 85, 255]);
});

test('performance reporting uses bench medians and genuine GPU queries with warning thresholds', () => {
  const bench = { cpuMs: { p50: 12, p95: 90 }, draws: { p50: 200 } };
  const passes = [{ gpuMs: 1.5, samples: 9 }, { gpuMs: 8.5, samples: 6 }];
  const metrics = scenePerformance({ bench, renderTimings: { gpuSupported: true, passes } });
  assert.deepEqual(metrics, { cpuMs: 12, gpuMs: 10, draws: 200 });
  assert.equal(scenePerformance({ bench, renderTimings: { gpuSupported: false, passes } }).gpuMs, null);
  assert.equal(scenePerformance({ bench, renderTimings: { gpuSupported: true, passes: [{ gpuMs: null, samples: 0 }] } }).gpuMs, null);
  const warnings = performanceWarnings({ camoes: metrics }, {
    camoes: { cpuMs: 17, gpuMs: null, draws: 212 }, rossio: { cpuMs: 42, gpuMs: 32, draws: 100 },
  });
  assert.deepEqual(warnings, [{ kind: 'performance', id: 'camoes', metric: 'cpuMs', before: 12, after: 17 }]);
  const page = { result: { status: 'done', ok: true }, entries: [], warnings };
  assert.equal(exitCode([page, page]), 0);
});

test('the scene runner captures all six sites and assigns a post-capture error to its site', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'portugal-qa-test-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const image = flatImage(SCENE_CONFIG.width, SCENE_CONFIG.height, 42);
  const png = encodePng(image);
  const browser = new EventEmitter(), scenes = LOCATIONS.map(({ id }) => ({ id, ok: true }));
  const sessionId = 'scene-test';
  let index = 0;
  function mark() {
    if (index >= scenes.length) return;
    browser.emit('event', { sessionId, method: 'Runtime.bindingCalled',
      params: { name: '__qaSceneStarted', payload: scenes[index].id } });
  }
  browser.send = async (method, params) => {
    if (method === 'Target.createTarget') return { targetId: 'target-test' };
    if (method === 'Target.attachToTarget') return { sessionId };
    if (method === 'Emulation.setDeviceMetricsOverride') {
      assert.equal(params.width, 960);
      assert.equal(params.height, 540);
      assert.equal(params.deviceScaleFactor, 1);
    }
    if (method === 'Page.navigate') mark();
    if (method === 'Page.captureScreenshot') return { data: png.toString('base64') };
    if (method !== 'Runtime.evaluate') return {};
    if (params.expression.startsWith('window.__qa.resume')) {
      assert.equal(params.expression, `window.__qa.resume(${JSON.stringify(scenes[index].id)})`);
      if (index === 2) browser.emit('event', { sessionId, method: 'Runtime.consoleAPICalled',
        params: { type: 'error', args: [{ value: 'Benchmark rejected a frame' }] } });
      index++;
      mark();
      return { result: { value: true } };
    }
    const finished = index === scenes.length;
    const state = finished ? { status: 'done', ok: true, scenes }
      : { status: 'running', current: scenes[index].id, phase: 'capture', capture: scenes[index].id };
    return { result: { value: state } };
  };
  const page = await runPage(browser, folder, 'scenes', { base: 'http://127.0.0.1:8080', timeout: 1000 });
  assert.equal(page.result.status, 'done');
  assert.equal(page.result.ok, false);
  assert.deepEqual(page.captures, scenes.map(({ id }) => `${id}.png`));
  assert.deepEqual(page.result.scenes.filter(scene => !scene.ok).map(scene => scene.id), [scenes[2].id]);
  assert.match(page.result.scenes[2].errors[0].text, /Benchmark rejected a frame/);
  assert.deepEqual(await readFile(join(folder, page.captures.at(-1))), png);
});
