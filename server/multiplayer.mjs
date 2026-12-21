import { performance } from 'node:perf_hooks';
import { ZONE } from '../shared/enums.js';
import { decodeAppearance } from '../client/characters/appearance.js';

const RANGE = 2000;
const RANGE_SQUARED = RANGE ** 2;
const UPDATE_MS = 100;
const MOVEMENT_BURST_SECONDS = 0.35;
const MAX_GROUND_SLOPE = 2;
const SPEED = new Map([['walk', 8], ['drive', 120 / 3.6], ['fly', 2000]]);
const ZONES = new Set(Object.values(ZONE));

function nameFor(value, id) {
  const cleaned = typeof value === 'string'
    ? value.slice(0, 128).normalize('NFC').replace(/[^\p{L}\p{M}\p{N} ._'’\-]/gu, '')
      .replace(/ +/g, ' ').trim()
    : '';
  return Array.from(cleaned).slice(0, 24).join('') || `Player ${id}`;
}

function rosterEntry({ id, name, appearance }) {
  return { id, name, appearance };
}

function parseState(message, id) {
  const { zone, e, n, h, yaw, mode, t } = message;
  if (!ZONES.has(zone) || !SPEED.has(mode) || ![e, n, h, yaw, t].every(Number.isFinite) ||
      Math.abs(e) > 1_000_000 || Math.abs(n) > 1_000_000 || h < -12_000 || h > 120_000 ||
      Math.abs(yaw) > 1_000_000) return null;
  return { id, zone, e, n, h, yaw, mode };
}

function cellKey(zone, x, y) {
  return `${zone}/${x}/${y}`;
}

export function createMultiplayer({ idleMs = 30_000 } = {}) {
  const sessions = new Set();
  const players = new Map();
  const cells = new Map();
  let nextId = 1;
  let stopped = false;

  function removeFromCell(player) {
    if (!player.cell) return;
    const bucket = cells.get(player.cell);
    bucket.delete(player);
    if (!bucket.size) cells.delete(player.cell);
    player.cell = null;
  }

  function move(player, state, teleport, now) {
    const speed = SPEED.get(state.mode);
    const capacity = speed * MOVEMENT_BURST_SECONDS;
    let credit = capacity;
    if (player.state) {
      if (teleport) {
        if (now - player.teleportedAt < 1000) return false;
        player.teleportedAt = now;
      } else {
        const previous = player.state;
        if (previous.zone !== state.zone) return false;
        const elapsed = (now - player.movedAt) / 1000;
        credit = Math.min(capacity, player.credit + elapsed * speed);
        const planar = Math.hypot(previous.e - state.e, previous.n - state.n);
        const rise = Math.abs(previous.h - state.h);
        // Walk and drive speed is measured along the map. Vertical changes beyond the
        // terrain slope allowance, including jumps in place, spend movement credit.
        const vertical = state.mode === 'fly' ? rise : Math.max(0, rise - planar * MAX_GROUND_SLOPE);
        const distance = Math.hypot(planar, vertical);
        if (distance > credit + 1e-8) return false;
        credit -= distance;
      }
    }

    const key = cellKey(state.zone, Math.floor(state.e / RANGE), Math.floor(state.n / RANGE));
    if (key !== player.cell) {
      removeFromCell(player);
      if (!cells.has(key)) cells.set(key, new Set());
      cells.get(key).add(player);
      player.cell = key;
    }
    player.state = state;
    player.serialized = JSON.stringify(state);
    player.credit = credit;
    player.movedAt = now;
    return true;
  }

  function visitNearby(player, visit) {
    if (!player.state) return;
    const { zone, e, n } = player.state;
    const x = Math.floor(e / RANGE);
    const y = Math.floor(n / RANGE);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const bucket = cells.get(cellKey(zone, x + dx, y + dy));
        if (!bucket) continue;
        for (const other of bucket) {
          if (other !== player && !other.peer.closing &&
              (other.state.e - e) ** 2 + (other.state.n - n) ** 2 <= RANGE_SQUARED) visit(other);
        }
      }
    }
  }

  function send(peer, message) {
    peer.send(JSON.stringify(message));
  }

  function announce(message, except) {
    const serialized = JSON.stringify(message);
    for (const player of players.values()) {
      if (player !== except) player.peer.send(serialized);
    }
  }

  function chat(player, value, now) {
    if (!player.state || typeof value !== 'string') return false;
    const text = Array.from(value.slice(0, 1024).replace(/\s+/gu, ' ').replace(/\p{C}/gu, '').trim())
      .slice(0, 256).join('');
    if (!text) return false;
    player.chatCredit = Math.min(3, player.chatCredit + (now - player.chattedAt) / 1000);
    player.chattedAt = now;
    if (player.chatCredit < 1) return false;
    player.chatCredit--;
    const payload = JSON.stringify({ type: 'chat', id: player.id, name: player.name, text });
    player.peer.send(payload);
    visitNearby(player, (other) => other.peer.send(payload));
    return true;
  }

  function receive(player, text) {
    let message;
    try {
      message = JSON.parse(text);
    } catch {
      return;
    }
    if (!message || typeof message !== 'object') return;
    const now = performance.now();
    if (message.type === 'hello' && player.id === null) {
      player.id = String(nextId++);
      player.name = nameFor(message.name, player.id);
      if (decodeAppearance(message.appearance)) player.appearance = message.appearance;
      send(player.peer, {
        type: 'welcome', id: player.id, players: Array.from(players.values())
          .filter((other) => !other.peer.closing).map(rosterEntry),
      });
      players.set(player.id, player);
      announce({ type: 'join', ...rosterEntry(player) }, player);
    } else if (player.id === null) {
      return;
    } else if (message.type === 'state') {
      const state = parseState(message, player.id);
      if (!state || !move(player, state, message.teleport === true, now)) return;
    } else if (message.type === 'chat') {
      if (!chat(player, message.text, now)) return;
    } else if (message.type === 'ping' && Number.isFinite(message.t)) {
      send(player.peer, { type: 'pong', t: message.t });
    } else {
      return;
    }
    player.lastInput = now;
  }

  let nextSnapshot = performance.now() + UPDATE_MS;
  let timer;

  function snapshot() {
    const now = performance.now();
    for (const player of sessions) {
      if (now - player.lastInput >= idleMs) player.peer.close(1008, 'Idle timeout');
    }
    const prefix = `{"type":"snap","t":${Date.now()},"players":[`;
    for (const player of players.values()) {
      if (player.peer.closing) continue;
      const nearby = [];
      visitNearby(player, (other) => nearby.push(other.serialized));
      player.peer.send(prefix + nearby.join(',') + ']}', { snapshot: true });
    }
    const finished = performance.now();
    nextSnapshot += UPDATE_MS;
    if (nextSnapshot <= finished) nextSnapshot += (Math.floor((finished - nextSnapshot) / UPDATE_MS) + 1) * UPDATE_MS;
    timer = setTimeout(snapshot, nextSnapshot - finished);
    timer.unref();
  }

  timer = setTimeout(snapshot, UPDATE_MS);
  timer.unref();

  function attach(peer) {
    if (stopped) {
      peer.close(1001, 'Server shutting down');
      return;
    }
    const now = performance.now();
    const player = {
      peer, id: null, name: '', state: null, serialized: '', cell: null,
      movedAt: now, lastInput: now, teleportedAt: -Infinity, credit: 0,
      chattedAt: now, chatCredit: 3,
    };
    sessions.add(player);
    peer.on('text', (text) => receive(player, text));
    peer.once('close', () => {
      sessions.delete(player);
      removeFromCell(player);
      if (player.id === null) return;
      players.delete(player.id);
      if (!stopped) announce({ type: 'leave', id: player.id });
    });
  }

  function stop() {
    stopped = true;
    clearTimeout(timer);
    for (const player of sessions) player.peer.close(1001, 'Server shutting down');
  }

  return { attach, stop, get playerCount() { return players.size; } };
}
