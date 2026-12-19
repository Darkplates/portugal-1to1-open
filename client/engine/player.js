export const MODES = Object.freeze(['walk', 'drive', 'fly']);
export const WALK_HEIGHT = 1.8;
export const WALK_RADIUS = 0.32;
const DRIVE_RADIUS = 0.95;
const MAX_DRIVE_SPEED = 120 / 3.6;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const approach = (x, to, delta) => x + clamp(to - x, -delta, delta);

export class Player {
  #waitingForTeleport = false;

  constructor() {
    Object.assign(this, {
      zone: 0, e: 0, n: 0, h: 0, yaw: 0, pitch: 0, mode: 'walk', speed: 0,
      flySpeed: 80, driveSpeed: 0, keys: new Set(), spawning: true, azimuth: 0, verticalSpeed: 0,
    });
  }

  get eye() { return this.mode === 'walk' ? 1.68 : this.mode === 'drive' ? 1.35 : 0; }
  get grounded() { return !this.spawning && this.mode !== 'fly'; }
  get teleportPending() { return this.#waitingForTeleport; }

  teleport(zone, e, n) {
    this.#waitingForTeleport = false;
    Object.assign(this, { zone, e, n, h: 0, mode: 'walk', speed: 0, driveSpeed: 0, verticalSpeed: 0, spawning: true });
  }

  holdTeleport(height) {
    this.#waitingForTeleport = true;
    this.h = height;
  }

  finishTeleport(target, { e, n, h, mode, yaw = this.yaw, pitch = this.pitch }) {
    this.#waitingForTeleport = false;
    if (!this.spawning || this.zone !== target.zone || this.e !== target.e || this.n !== target.n) return false;
    Object.assign(this, { e, n, h, mode, yaw, pitch, spawning: false });
    return true;
  }

  cycle() {
    if (this.#waitingForTeleport) return;
    this.mode = MODES[(MODES.indexOf(this.mode) + 1) % MODES.length];
    this.speed = this.driveSpeed = this.verticalSpeed = 0;
    if (this.mode === 'drive') {
      this.azimuth = this.yaw;
      this.spawning = true;
    }
    if (this.mode === 'fly') {
      this.h += WALK_HEIGHT;
      this.spawning = false;
    }
    if (this.mode === 'walk') this.spawning = true;
  }

  look(dx, dy) {
    this.yaw -= dx * 0.002;
    this.pitch = clamp(this.pitch - dy * 0.002, -1.54, 1.54);
    this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));
  }

  zoomSpeed(delta) {
    this.flySpeed = clamp(this.flySpeed * Math.exp(-delta * 0.002), 10, 2_000);
  }

  #axis(positive, negative) { return Number(this.keys.has(positive)) - Number(this.keys.has(negative)); }

  update(dt, world) {
    if (this.#waitingForTeleport) return;
    if (this.spawning && this.mode !== 'fly') {
      const driving = this.mode === 'drive';
      const location = world.spawn(this.e, this.n, driving ? DRIVE_RADIUS : WALK_RADIUS, driving);
      if (!location) return;
      Object.assign(this, location, { spawning: false });
    }
    const e = this.e, n = this.n, h = this.h;
    if (this.mode === 'drive') {
      this.#drive(dt, world);
    } else {
      this.#move(dt, world);
    }
    if (dt > 0) {
      this.verticalSpeed = (this.h - h) / dt;
      this.speed = Math.hypot(this.e - e, this.n - n, this.mode === 'fly' ? this.h - h : 0) / dt;
    }
  }

  #move(dt, world) {
    const forward = this.#axis('KeyW', 'KeyS'), right = this.#axis('KeyD', 'KeyA');
    const flying = this.mode === 'fly';
    const vertical = flying ? this.#axis('Space', 'KeyC') : 0;
    const speed = flying ? this.flySpeed : (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) ? 6 : 1.4;
    const yaw = this.yaw, pitch = flying ? this.pitch : 0;
    const localForward = forward * Math.cos(pitch);
    const localUp = vertical + forward * Math.sin(pitch);
    const travel = speed * dt / Math.max(1, Math.hypot(localForward, right, localUp));
    const de = (right * Math.cos(yaw) - localForward * Math.sin(yaw)) * travel;
    const dn = (-right * Math.sin(yaw) + localForward * Math.cos(yaw)) * travel;
    if (flying) {
      this.e += de;
      this.n += dn;
      this.h = clamp(this.h + localUp * travel, -500, 60_000);
    } else {
      this.#groundMove(de, dn, WALK_RADIUS, world);
    }
  }

  #drive(dt, world) {
    const throttle = this.#axis('KeyW', 'KeyS'), steer = this.#axis('KeyA', 'KeyD');
    const target = throttle > 0 ? MAX_DRIVE_SPEED : throttle < 0 ? -8 : 0;
    this.driveSpeed = approach(this.driveSpeed, target, (throttle && Math.sign(target) === Math.sign(this.driveSpeed) ? 5 : 10) * dt);
    const turn = steer * Math.min(Math.abs(this.driveSpeed) / 5, 1) * Math.sign(this.driveSpeed) * 1.35 * dt;
    this.azimuth += turn;
    this.yaw += turn;
    const travel = this.driveSpeed * dt;
    const collision = this.#groundMove(-Math.sin(this.azimuth) * travel, Math.cos(this.azimuth) * travel, DRIVE_RADIUS, world, true);
    if (collision) this.driveSpeed *= 0.35;
  }

  #groundMove(de, dn, radius, world, vehicle = false) {
    const distance = Math.hypot(de, dn);
    const steps = Math.max(1, Math.ceil(distance / Math.min(radius * 0.8, 0.4)));
    let hit = false;
    for (let i = 0; i < steps; i++) {
      const e = this.e + de / steps, n = this.n + dn / steps;
      const target = world.ground(e, n);
      if (!target || target.water) return true;
      const feet = Math.min(this.h, target.h), head = Math.max(this.h, target.h) + WALK_HEIGHT;
      const result = world.collideCircle(e, n, radius, feet, head, vehicle);
      // A depenetration can cross a wall or run out of iterations in a corner.
      // Keep the last clear pose if the proposed correction cannot be walked.
      if (result.hit && Math.hypot(result.e - e, result.n - n) > distance / steps + 1e-4) return true;
      const resolved = world.ground(result.e, result.n);
      if (!resolved || resolved.water) return true;
      if (result.hit && world.collideCircle(result.e, result.n, radius, Math.min(feet, resolved.h),
        Math.max(head, resolved.h + WALK_HEIGHT), vehicle).hit) return true;
      this.e = result.e;
      this.n = result.n;
      this.h = resolved.h;
      hit ||= result.hit;
    }
    return hit;
  }
}

export function bindPlayerInput(player, canvas, { openSearch, toggleDebug, isSearching }) {
  const movement = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'Space', 'KeyC']);
  const typing = target => target instanceof HTMLElement && (target.matches('input, button, select, textarea') || target.isContentEditable);
  document.addEventListener('keydown', event => {
    if (event.code === 'F3' && !event.repeat) {
      event.preventDefault();
      toggleDebug();
      return;
    }
    if (event.defaultPrevented || isSearching() || typing(event.target) || event.ctrlKey && event.code.startsWith('Key')) return;
    if (event.code === 'KeyT' && !event.repeat) openSearch();
    else if (event.code === 'KeyF' && !event.repeat) player.cycle();
    else if (movement.has(event.code)) {
      event.preventDefault();
      player.keys.add(event.code);
    }
  });
  document.addEventListener('keyup', event => player.keys.delete(event.code));
  window.addEventListener('blur', () => player.keys.clear());
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement !== canvas) player.keys.clear();
  });
  document.addEventListener('mousemove', event => {
    if (document.pointerLockElement === canvas) player.look(event.movementX, event.movementY);
  });
  canvas.addEventListener('click', () => {
    if (!isSearching() && document.pointerLockElement !== canvas) canvas.requestPointerLock()?.catch?.(() => {});
  });
  canvas.addEventListener('wheel', event => {
    if (player.mode !== 'fly') return;
    event.preventDefault();
    player.zoomSpeed(event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1));
  }, { passive: false });
}
