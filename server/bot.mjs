import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';

// Praça Luís de Camões, projected to PT-TM06 and rounded to centimetres.
const LISBON_E = -87_856.81;
const LISBON_N = -105_822.92;
const WALK_SPEED = 1.4;
const INTERVAL_MS = 100;

function positiveInteger(value, name) {
  const number = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return number;
}

async function status(url) {
  const response = await fetch(new URL('/api/status', url), { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`Status endpoint returned HTTP ${response.status}.`);
  const result = await response.json();
  if (![result.cpu?.user, result.cpu?.system, result.uptime, result.players].every(Number.isFinite)) {
    throw new Error('Status endpoint does not expose server CPU, uptime and player counts.');
  }
  return result;
}

function startBot(url, index, benchmark) {
  const socket = new WebSocket(url);
  const radius = 30 + index % 30;
  const angle0 = index * 2.399963229728653;
  const bot = { socket, snapshots: 0, bytes: 0, ready: null, departed: false, sendState: null };
  const started = performance.now();
  bot.sendState = (now) => {
    if (socket.readyState !== WebSocket.OPEN) return;
    const angle = angle0 + (now - started) * WALK_SPEED / (1000 * radius);
    socket.send(JSON.stringify({
      type: 'state', zone: 0, e: LISBON_E + radius * Math.cos(angle),
      n: LISBON_N + radius * Math.sin(angle), h: 28, yaw: angle,
      mode: 'walk', t: now,
    }));
  };
  bot.ready = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Bot ${index + 1} timed out connecting.`)), 10_000);
    socket.addEventListener('open', () => socket.send(JSON.stringify({ type: 'hello', name: `Bot ${index + 1}` })));
    socket.addEventListener('message', ({ data }) => {
      if (typeof data !== 'string') return;
      if (data.startsWith('{"type":"snap",')) {
        if (benchmark.measuring) {
          bot.snapshots++;
          bot.bytes += Buffer.byteLength(data);
        }
      } else if (data.startsWith('{"type":"welcome",')) {
        clearTimeout(timeout);
        bot.sendState(performance.now());
        resolve();
      }
    });
    socket.addEventListener('error', () => {
      clearTimeout(timeout);
      reject(new Error(`Bot ${index + 1} WebSocket connection failed.`));
    });
    socket.addEventListener('close', ({ code }) => {
      clearTimeout(timeout);
      bot.departed = true;
      reject(new Error(`Bot ${index + 1} disconnected with code ${code}.`));
    });
  });
  return bot;
}

async function main() {
  const { values } = parseArgs({
    options: {
      url: { type: 'string', default: 'http://localhost:8080' },
      bots: { type: 'string', default: '200' },
      seconds: { type: 'string', default: '10' },
      warmup: { type: 'string', default: '2' },
    },
  });
  const url = new URL(values.url);
  if (url.protocol === 'ws:' || url.protocol === 'wss:') url.protocol = url.protocol === 'ws:' ? 'http:' : 'https:';
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('URL must use HTTP or WebSocket.');
  const socketUrl = new URL('/ws', url);
  socketUrl.protocol = url.protocol === 'http:' ? 'ws:' : 'wss:';
  const count = positiveInteger(values.bots, 'Bots');
  const seconds = positiveInteger(values.seconds, 'Seconds');
  const warmup = positiveInteger(values.warmup, 'Warmup');
  await status(url);

  const benchmark = { measuring: false };
  const bots = [];
  let interval;
  try {
    for (let i = 0; i < count; i++) bots.push(startBot(socketUrl, i, benchmark));
    await Promise.all(bots.map((bot) => bot.ready));
    interval = setInterval(() => {
      const now = performance.now();
      for (const bot of bots) bot.sendState(now);
    }, INTERVAL_MS);
    await delay(warmup * 1000);
    const before = await status(url);
    if (before.players < count) throw new Error('Some bots disconnected before the sample.');
    const started = performance.now();
    benchmark.measuring = true;
    await delay(seconds * 1000);
    benchmark.measuring = false;
    const elapsed = (performance.now() - started) / 1000;
    const after = await status(url);
    if (bots.some((bot) => bot.departed || !bot.snapshots)) {
      throw new Error('At least one bot disconnected or did not receive any snapshots.');
    }

    const cpuSeconds = ((after.cpu.user - before.cpu.user) + (after.cpu.system - before.cpu.system)) / 1e6;
    const serverElapsed = after.uptime - before.uptime;
    const rates = bots.map((bot) => bot.snapshots / elapsed);
    const total = bots.reduce((totals, bot) => ({
      snapshots: totals.snapshots + bot.snapshots,
      bytes: totals.bytes + bot.bytes,
    }), { snapshots: 0, bytes: 0 });
    console.log(JSON.stringify({
      bots: count, serverPlayers: after.players, elapsedSeconds: elapsed, snapshots: total.snapshots,
      snapshotHzPerClient: total.snapshots / (count * elapsed),
      minSnapshotHz: rates.reduce((a, b) => Math.min(a, b), Infinity),
      maxSnapshotHz: rates.reduce((a, b) => Math.max(a, b), 0),
      snapshotBytes: total.bytes, snapshotBytesPerSecondPerClient: total.bytes / (count * elapsed),
      cpuSampleSeconds: serverElapsed,
      serverCpuSeconds: cpuSeconds, serverCpuPercentOfOneCore: 100 * cpuSeconds / serverElapsed,
    }, null, 2));
  } finally {
    clearInterval(interval);
    for (const bot of bots) bot.socket.close(1000, 'Benchmark complete');
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
