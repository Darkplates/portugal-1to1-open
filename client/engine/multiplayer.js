const INTERPOLATION_MS = 140;
const SEND_MS = 100;

export function interpolatePose(a, b, amount) {
  if (!a || a.zone !== b.zone || Math.hypot(a.e - b.e, a.n - b.n) > 400) return b;
  const t = Math.max(0, Math.min(1, amount));
  const lerp = (x, y) => x + (y - x) * t;
  const yawDelta = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
  return { ...b, e: lerp(a.e, b.e), n: lerp(a.n, b.n), h: lerp(a.h, b.h), yaw: a.yaw + yawDelta * t };
}

export class Multiplayer {
  #socket;
  #id;
  #nextConnect = 0;
  #nextSend = 0;
  #retries = 0;
  #lastTeleport = -Infinity;
  #teleport = false;
  #names = new Map();
  #appearances = new Map();
  #avatars = new Map();
  #closed = false;

  constructor({ THREE, scene, camera, labelLayer, name = 'Explorer', getCharacters = () => undefined, prepareMaterial }) {
    Object.assign(this, { THREE, scene, camera, labelLayer, name, getCharacters, prepareMaterial });
    this.geometry = new THREE.CapsuleGeometry(0.31, 1.18, 5, 10);
    this.material = new THREE.MeshLambertMaterial({ color: 0x7dbaaf });
    this.markerGeometry = new THREE.BoxGeometry(0.18, 0.14, 0.18);
    this.markerMaterial = new THREE.MeshLambertMaterial({ color: 0x244249 });
    this.projected = new THREE.Vector3();
  }

  #connect(now) {
    const url = new URL('/ws', location.href);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(url);
    this.#socket = socket;
    socket.addEventListener('open', () => {
      this.#retries = 0;
      socket.send(JSON.stringify({ type: 'hello', name: this.name, appearance: this.getCharacters()?.appearanceCode }));
    });
    socket.addEventListener('message', ({ data }) => {
      try { this.#message(JSON.parse(data), performance.now()); } catch { /* Ignore malformed frames. */ }
    });
    socket.addEventListener('close', () => {
      if (this.#socket !== socket) return;
      this.#socket = undefined;
      this.#id = undefined;
      this.#names.clear();
      this.#appearances.clear();
      this.#nextConnect = Math.max(now, performance.now()) + Math.min(15_000, 1_000 * 2 ** this.#retries++);
      for (const id of this.#avatars.keys()) this.#remove(id);
    });
    socket.addEventListener('error', () => socket.close());
  }

  #remember({ id, name, appearance }) {
    this.#names.set(id, name);
    const code = typeof appearance === 'string' ? appearance : undefined;
    if (this.#appearances.get(id) === code) return;
    if (code === undefined) this.#appearances.delete(id);
    else this.#appearances.set(id, code);
    this.#avatars.get(id)?.actor?.setAppearance?.(code);
  }

  #message(message, now) {
    switch (message.type) {
      case 'welcome':
        this.#id = message.id;
        for (const player of message.players ?? []) this.#remember(player);
        break;
      case 'join':
        this.#remember(message);
        break;
      case 'leave':
        this.#names.delete(message.id);
        this.#appearances.delete(message.id);
        this.#remove(message.id);
        break;
      case 'snap': {
        const present = new Set();
        for (const state of message.players ?? []) {
          if (state.id === this.#id || ![state.e, state.n, state.h, state.yaw].every(Number.isFinite)) continue;
          present.add(state.id);
          if (!this.#avatars.has(state.id)) this.#add(state.id);
          const history = this.#avatars.get(state.id).history;
          history.push({ now, state });
          if (history.length > 6) history.shift();
        }
        for (const id of this.#avatars.keys()) if (!present.has(id)) this.#remove(id);
        break;
      }
    }
  }

  #add(id) {
    const node = new this.THREE.Group();
    const body = new this.THREE.Mesh(this.geometry, this.material);
    const marker = new this.THREE.Mesh(this.markerGeometry, this.markerMaterial);
    body.position.y = 0.9;
    marker.position.set(0, 1.16, -0.31);
    node.add(body, marker);
    this.scene.add(node);
    const label = document.createElement('span');
    label.className = 'player-label';
    this.labelLayer.append(label);
    this.#avatars.set(id, { node, label, history: [] });
  }

  #remove(id) {
    const avatar = this.#avatars.get(id);
    if (!avatar) return;
    avatar.node.removeFromParent();
    avatar.actor?.dispose();
    avatar.label.remove();
    this.#avatars.delete(id);
  }

  teleport() { this.#teleport = true; }

  *mapPlayers() {
    for (const [id, { history }] of this.#avatars) {
      const state = history.at(-1)?.state;
      if (state) yield { ...state, name: this.#names.get(id) ?? `Player ${id}` };
    }
  }

  tick(now, player, origin) {
    if (this.#closed) return;
    if (!this.#socket && now >= this.#nextConnect) this.#connect(now);
    if (this.#id && this.#socket?.readyState === WebSocket.OPEN && now >= this.#nextSend) {
      const { zone, e, n, h, yaw, mode } = player;
      const teleport = this.#teleport && now - this.#lastTeleport >= 1_025 && !player.spawning;
      if (teleport || !this.#teleport) {
        this.#socket.send(JSON.stringify({ type: 'state', zone, e, n, h, yaw, mode, t: Date.now(), teleport }));
        if (teleport) this.#lastTeleport = now;
        this.#teleport = false;
      }
      this.#nextSend = now + SEND_MS;
    }
    const sampleAt = now - INTERPOLATION_MS;
    const characters = this.getCharacters();
    for (const [id, avatar] of this.#avatars) {
      const { node, label, history } = avatar;
      while (history.length > 2 && history[1].now <= sampleAt) history.shift();
      const a = history[0], b = history[1] ?? a;
      const pose = interpolatePose(a.state, b.state, (sampleAt - a.now) / Math.max(1, b.now - a.now));
      if (avatar.characters !== characters) {
        avatar.actor?.dispose();
        avatar.actor = undefined;
        avatar.characters = characters;
        let actor;
        try {
          actor = characters?.createRemote?.(id, this.#appearances.get(id));
          actor?.object.traverse(child => this.prepareMaterial?.(child.material));
          avatar.actor = actor;
        } catch {
          actor?.dispose();
        }
      }
      avatar.actor?.setPose(pose);
      avatar.visible = pose.zone === player.zone;
      node.visible = avatar.visible && !avatar.actor;
      label.hidden = !avatar.visible;
      if (!avatar.visible) continue;
      node.position.set(...origin.local(pose.e, pose.n, pose.h));
      node.rotation.y = pose.yaw;
    }
  }

  projectLabels() {
    for (const [id, { node, label, actor, visible }] of this.#avatars) {
      if (!visible) continue;
      this.projected.copy(node.position);
      this.projected.y += actor ? actor.height + 0.25 : 2.1;
      this.projected.project(this.camera);
      const { x, y, z } = this.projected;
      label.hidden = z > 1 || z < -1 || Math.abs(x) > 1 || Math.abs(y) > 1;
      if (!label.hidden) {
        const text = this.#names.get(id) ?? `Player ${id}`;
        if (label.textContent !== text) label.textContent = text;
        label.style.left = `${(x * 0.5 + 0.5) * 100}%`;
        label.style.top = `${(0.5 - y * 0.5) * 100}%`;
      }
    }
  }

  close() {
    this.#closed = true;
    this.#socket?.close();
    this.#names.clear();
    this.#appearances.clear();
    for (const id of this.#avatars.keys()) this.#remove(id);
    for (const asset of [this.geometry, this.material, this.markerGeometry, this.markerMaterial]) asset.dispose();
  }
}
