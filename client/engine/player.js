export const MODES = Object.freeze(['walk', 'drive', 'fly']);
export const WALK_HEIGHT = 1.8;
export const WALK_RADIUS = 0.32;
export const WALK_SPEED = 3.2;
export const RUN_SPEED = 8;
// Shift multiplies the flight speed chosen with the wheel.
export const FLY_BOOST = 4;
const DRIVE_RADIUS = 0.95;
const MAX_DRIVE_SPEED = 120 / 3.6;
const REVERSE_SPEED = 8;
// Response rates in 1/s: how quickly the velocity follows the keys.
const WALK_RESPONSE = 14, AIR_RESPONSE = 2.5, FLY_RESPONSE = 6;
const JUMP_SPEED = 5.2, GRAVITY = 16;
// A lower floor than this starts a fall; a smaller step is walked down.
const LEDGE = 0.7;
// Longest step the vehicle is integrated with, so slow frames steer the same way as fast ones.
const DRIVE_STEP = 1 / 40;
// Directions tried, in radians from the wanted one, when a step has no clear correction.
const DETOURS = [0.45, 0.9, 1.3];
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const approach = (x, to, delta) => x + clamp(to - x, -delta, delta);
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Free distance from a pose along `heading`, in metres, up to `reach`. */
function clearance(world, pose, heading, radius, reach) {
  let { h } = pose;
  for (let d = 1; d <= reach; d++) {
    const e = pose.e - Math.sin(heading) * d, n = pose.n + Math.cos(heading) * d;
    const ground = world.ground(e, n);
    if (!ground || ground.water || Math.abs(ground.h - h) > 0.6) return d - 1;
    h = ground.h;
    if (world.collideCircle(e, n, radius, h, h + WALK_HEIGHT, true).hit) return d - 1;
  }
  return reach;
}

/** Heading for a car placed at `pose`: the wanted one, or the nearest long run of free road when that faces a wall. */
export function openHeading(world, pose, wanted, radius = DRIVE_RADIUS) {
  const reach = 24;
  let best = wanted, score = clearance(world, pose, wanted, radius, reach);
  if (score >= 12) return wanted;
  for (let i = 1; i <= 8; i++) for (const side of [1, -1]) {
    const heading = wrap(wanted + side * i * Math.PI / 8);
    const value = clearance(world, pose, heading, radius, reach) - i * 0.5;
    if (value > score) { best = heading; score = value; }
  }
  return best;
}

export class Player {
  #waitingForTeleport = false;
  // Metres per second along east, north and up while walking or flying.
  #ve = 0;
  #vn = 0;
  #vh = 0;
  #airborne = false;
  #detour = 1;
  // Camera height left over from the last step or kerb; it fades so that stairs do not jolt the view.
  #settle = 0;
  #sinceLook = Infinity;

  constructor() {
    Object.assign(this, {
      zone: 0, e: 0, n: 0, h: 0, yaw: 0, pitch: 0, mode: 'walk', speed: 0,
      flySpeed: 60, driveSpeed: 0, steer: 0, keys: new Set(), spawning: true, azimuth: 0, verticalSpeed: 0,
      chase: true,
    });
  }

  get eye() { return this.mode === 'walk' ? 1.68 + this.#settle : this.mode === 'drive' ? 1.35 + this.#settle : 0; }
  get grounded() { return !this.spawning && this.mode !== 'fly' && !this.#airborne; }
  get teleportPending() { return this.#waitingForTeleport; }

  #rest() {
    this.#ve = this.#vn = this.#vh = this.#settle = 0;
    this.#airborne = false;
    this.speed = this.driveSpeed = this.steer = this.verticalSpeed = 0;
  }

  teleport(zone, e, n) {
    this.#waitingForTeleport = false;
    this.#rest();
    Object.assign(this, { zone, e, n, h: 0, mode: 'walk', spawning: true });
  }

  holdTeleport(height) {
    this.#waitingForTeleport = true;
    this.h = height;
  }

  finishTeleport(target, { e, n, h, mode, yaw = this.yaw, pitch = this.pitch }) {
    this.#waitingForTeleport = false;
    if (!this.spawning || this.zone !== target.zone || this.e !== target.e || this.n !== target.n) return false;
    this.#rest();
    Object.assign(this, { e, n, h, mode, yaw, pitch, spawning: false });
    return true;
  }

  cycle() {
    if (this.#waitingForTeleport) return;
    this.mode = MODES[(MODES.indexOf(this.mode) + 1) % MODES.length];
    this.#rest();
    if (this.mode === 'drive') {
      this.azimuth = this.yaw;
      this.pitch = 0;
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
    this.yaw = wrap(this.yaw);
    this.#sinceLook = 0;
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
      if (driving) this.yaw = this.azimuth = openHeading(world, this, this.azimuth);
    }
    const e = this.e, n = this.n, h = this.h;
    this.#settle *= Math.exp(-12 * dt);
    this.#sinceLook += dt;
    if (this.mode === 'drive') {
      if (!(dt > 0)) return;
      const steps = Math.max(1, Math.ceil(dt / DRIVE_STEP - 1e-9));
      for (let i = 0; i < steps; i++) this.#drive(dt / steps, world);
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
    const fast = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const speed = flying ? Math.min(2_000, this.flySpeed * (fast ? FLY_BOOST : 1)) : fast ? RUN_SPEED : WALK_SPEED;
    const yaw = this.yaw, pitch = flying ? this.pitch : 0;
    const localForward = forward * Math.cos(pitch);
    const localUp = flying ? this.#axis('Space', 'KeyC') + forward * Math.sin(pitch) : 0;
    const scale = speed / Math.max(1, Math.hypot(localForward, right, localUp));
    const te = (right * Math.cos(yaw) - localForward * Math.sin(yaw)) * scale;
    const tn = (right * Math.sin(yaw) + localForward * Math.cos(yaw)) * scale;
    // Exact solution of an exponential approach, so the path does not depend on the frame rate.
    const rate = flying ? FLY_RESPONSE : this.#airborne ? AIR_RESPONSE : WALK_RESPONSE;
    const keep = Math.exp(-rate * dt), carry = (1 - keep) / rate;
    const de = te * dt + (this.#ve - te) * carry, dn = tn * dt + (this.#vn - tn) * carry;
    this.#ve = te + (this.#ve - te) * keep;
    this.#vn = tn + (this.#vn - tn) * keep;
    if (flying) {
      const th = localUp * scale, dh = th * dt + (this.#vh - th) * carry;
      this.#vh = th + (this.#vh - th) * keep;
      this.e += de;
      this.n += dn;
      this.h = clamp(this.h + dh, -500, 60_000);
      return;
    }
    if (!this.#airborne && this.keys.has('Space')) {
      this.#airborne = true;
      this.#vh = JUMP_SPEED;
    }
    if (this.#airborne) {
      this.h += this.#vh * dt - GRAVITY * dt * dt / 2;
      this.#vh -= GRAVITY * dt;
    }
    const { e, n } = this;
    if (this.#groundMove(de, dn, WALK_RADIUS, world) && dt > 0) {
      // Keep only the speed the obstacle left, so that walking off a wall starts at once.
      this.#ve = (this.e - e) / dt;
      this.#vn = (this.n - n) / dt;
    }
    if (this.#airborne) {
      // Also lands when a wall stops the horizontal movement.
      const ground = world.ground(this.e, this.n);
      if (ground) this.#land(ground.h, 0);
    }
  }

  #drive(dt, world) {
    const throttle = this.#axis('KeyW', 'KeyS'), steer = this.#axis('KeyA', 'KeyD');
    const speed = this.driveSpeed, handbrake = this.keys.has('Space');
    const target = handbrake ? 0 : throttle > 0 ? MAX_DRIVE_SPEED : throttle < 0 ? -REVERSE_SPEED : 0;
    const braking = handbrake || throttle && speed * throttle < 0;
    // Strong from a standstill and gentler near the top speed.
    const pull = 9 - 6 * Math.min(1, Math.abs(speed) / MAX_DRIVE_SPEED);
    this.driveSpeed = approach(speed, target, (braking ? 16 : throttle ? pull : 3) * dt);
    this.steer = approach(this.steer, steer, (steer ? 4 : 7) * dt);
    // Tight turns when slow; at speed the turn is limited by the grip of the tyres.
    const v = Math.abs(this.driveSpeed);
    const turn = this.steer * Math.min(v / 4.5, 8 / Math.max(v, 1e-6)) * Math.sign(this.driveSpeed) * dt;
    this.azimuth = wrap(this.azimuth + turn);
    this.yaw = wrap(this.yaw + turn);
    // The view returns behind the car once the mouse rests.
    if (this.#sinceLook > 1.2 && v > 1.5) {
      this.yaw = wrap(this.yaw + wrap(this.azimuth - this.yaw) * (1 - Math.exp(-2.5 * dt)));
      this.pitch *= Math.exp(-2.5 * dt);
    }
    const travel = this.driveSpeed * dt, { e, n } = this;
    if (!this.#groundMove(-Math.sin(this.azimuth) * travel, Math.cos(this.azimuth) * travel, DRIVE_RADIUS, world, true)) return;
    const moved = Math.hypot(this.e - e, this.n - n), sign = Math.sign(this.driveSpeed) || 1;
    if (moved < 1e-5) {
      this.driveSpeed = 0;
      return;
    }
    // A glancing contact scrapes: the car turns along the wall and keeps the speed it had in that direction.
    const along = Math.atan2(-(this.e - e) * sign, (this.n - n) * sign);
    const deflect = clamp(wrap(along - this.azimuth), -2.2 * dt, 2.2 * dt);
    this.azimuth = wrap(this.azimuth + deflect);
    this.yaw = wrap(this.yaw + deflect);
    this.driveSpeed = sign * Math.min(v, moved / dt);
  }

  #groundMove(de, dn, radius, world, vehicle = false) {
    const distance = Math.hypot(de, dn);
    const steps = Math.max(1, Math.ceil(distance / Math.min(radius * 0.8, 0.4)));
    const se = de / steps, sn = dn / steps;
    let hit = false;
    for (let i = 0; i < steps; i++) {
      const contact = this.#step(se, sn, radius, world, vehicle);
      if (contact !== null) {
        hit ||= contact;
        continue;
      }
      hit = true;
      if (!this.#sidestep(se, sn, radius, world, vehicle)) return true;
    }
    return hit;
  }

  // Slides around whatever stopped a step (an inside corner, a kerb of water, a post) instead of standing still.
  #sidestep(de, dn, radius, world, vehicle) {
    if (Math.hypot(de, dn) < 1e-6) return false;
    for (const angle of DETOURS) for (const side of [this.#detour, -this.#detour]) {
      const c = Math.cos(angle), s = Math.sin(angle) * side;
      if (this.#step((de * c - dn * s) * c, (de * s + dn * c) * c, radius, world, vehicle) === null) continue;
      this.#detour = side;
      return true;
    }
    // Streaming can put a wall where the player already stands: find free ground again.
    const { hit } = world.collideCircle(this.e, this.n, radius - 0.02, this.h, this.h + WALK_HEIGHT, vehicle);
    if (hit) this.spawning = true;
    return false;
  }

  // One short step. Returns whether it touched something, or null when the pose has to stay as it is.
  #step(de, dn, radius, world, vehicle) {
    const e = this.e + de, n = this.n + dn;
    const target = world.ground(e, n);
    if (!target || target.water) return null;
    const feet = Math.min(this.h, target.h), head = Math.max(this.h, target.h) + WALK_HEIGHT;
    const result = world.collideCircle(e, n, radius, feet, head, vehicle);
    // A depenetration can cross a wall or run out of iterations in a corner.
    // Keep the last clear pose if the proposed correction cannot be walked.
    if (result.hit && Math.hypot(result.e - e, result.n - n) > Math.hypot(de, dn) + 1e-4) return null;
    const resolved = world.ground(result.e, result.n);
    if (!resolved || resolved.water) return null;
    if (result.hit && world.collideCircle(result.e, result.n, radius, Math.min(feet, resolved.h),
      Math.max(head, resolved.h + WALK_HEIGHT), vehicle).hit) return null;
    this.e = result.e;
    this.n = result.n;
    this.#land(resolved.h, Math.hypot(de, dn));
    return result.hit;
  }

  #land(ground, distance) {
    if (this.#airborne) {
      if (this.h > ground) return;
      this.#airborne = false;
      this.#vh = 0;
    } else if (this.mode === 'walk' && this.h - ground > LEDGE + distance) {
      this.#airborne = true;
      this.#vh = 0;
      return;
    }
    const rise = ground - this.h;
    if (Math.abs(rise) > 0.05 + 0.5 * distance) this.#settle = clamp(this.#settle - rise, -0.7, 0.7);
    this.h = ground;
  }
}

const ARROWS = { ArrowUp: 'KeyW', ArrowDown: 'KeyS', ArrowLeft: 'KeyA', ArrowRight: 'KeyD' };
const TEXT_FIELDS = 'textarea, select, input:not([type=range], [type=checkbox], [type=radio], [type=button])';

export function bindPlayerInput(player, canvas, { openSearch, toggleDebug, isSearching }) {
  const movement = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'Space', 'KeyC']);
  // Only fields that take text keep the letter keys. A focused button or slider must not stop the player.
  const matches = (target, selector) => target instanceof HTMLElement && (target.matches(selector) || target.isContentEditable);
  document.addEventListener('keydown', event => {
    if (event.code === 'F3' && !event.repeat) {
      event.preventDefault();
      toggleDebug();
      return;
    }
    if (event.defaultPrevented || isSearching() || matches(event.target, TEXT_FIELDS) || event.ctrlKey && event.code.startsWith('Key')) return;
    if (ARROWS[event.code] && matches(event.target, 'input') || event.code === 'Space' && matches(event.target, 'button')) return;
    const code = ARROWS[event.code] ?? event.code;
    if (event.code === 'KeyT' && !event.repeat) openSearch();
    else if (event.code === 'KeyF' && !event.repeat) player.cycle();
    else if (movement.has(code)) {
      event.preventDefault();
      player.keys.add(code);
      // Give the keyboard back to the game after a click on the interface.
      if (event.target !== document.body && event.target instanceof HTMLElement) event.target.blur();
    }
  });
  document.addEventListener('keyup', event => player.keys.delete(ARROWS[event.code] ?? event.code));
  window.addEventListener('blur', () => player.keys.clear());
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement !== canvas) player.keys.clear();
  });
  document.addEventListener('mousemove', event => {
    // Some browsers report one huge jump when the pointer is captured.
    if (document.pointerLockElement === canvas && Math.abs(event.movementX) < 400 && Math.abs(event.movementY) < 400) {
      player.look(event.movementX, event.movementY);
    }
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
