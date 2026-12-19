import { FILTERS } from './grade.js';
import { clamp } from './settings.js';

const MOVEMENT = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyC', 'ShiftLeft', 'ShiftRight']);
const GAME_KEYS = new Set(['KeyF', 'KeyM', 'KeyT', 'F3']);
const CONTROLS = [
  ['fov', 'Field of view', 24, 105, 1],
  ['exposureEV', 'Exposure (EV)', -4, 4, 0.1],
  ['focusDistance', 'Focus distance (m)', 0.5, 200, 0.5],
  ['aperture', 'Bokeh strength', 0, 4, 0.1],
];

export class PhotoMode {
  constructor(ctx, renderFrame) {
    this.ctx = ctx;
    this.renderFrame = renderFrame;
    this.camera = null;
    this.options = { fov: 55, exposureEV: 0, autoExposure: true, focusDistance: 24, aperture: 0, filter: FILTERS[0] };
    this.keys = new Set();
    this.move = new ctx.THREE.Vector3();
    this.euler = new ctx.THREE.Euler(0, 0, 0, 'YXZ');
    this.canvas = ctx.renderer.domElement;
    this.document = this.canvas?.ownerDocument;
    if (this.document?.body) this.bind();
  }

  get active() {
    return Boolean(this.camera);
  }

  setOptions(options) {
    for (const [name, , min, max] of CONTROLS) {
      if (Number.isFinite(options[name])) this.options[name] = clamp(options[name], min, max);
    }
    if (FILTERS.includes(options.filter)) this.options.filter = options.filter;
    if (typeof options.autoExposure === 'boolean') this.options.autoExposure = options.autoExposure;
    if (this.camera) {
      this.camera.fov = this.options.fov;
      this.camera.updateProjectionMatrix();
    }
    for (const [name, input] of Object.entries(this.inputs ?? {})) {
      if (input.type === 'checkbox') input.checked = this.options[name];
      else input.value = this.options[name];
      if (input.nextElementSibling?.tagName === 'OUTPUT') input.nextElementSibling.value = input.value;
    }
    return { ...this.options };
  }

  setActive(active) {
    if (Boolean(active) === this.active) return this.active;
    const { camera, origin, events, player } = this.ctx;
    if (active && !camera.isPerspectiveCamera) return false;
    if (active) {
      this.camera = camera.clone();
      camera.updateWorldMatrix(true, false);
      camera.matrixWorld.decompose(this.camera.position, this.camera.quaternion, this.camera.scale);
      this.camera.rotation.order = 'YXZ';
      this.camera.clearViewOffset();
      this.originE = origin?.e ?? 0;
      this.originN = origin?.n ?? 0;
      this.setOptions(this.options);
      if (this.document?.pointerLockElement && this.document.pointerLockElement === this.canvas) {
        this.suppressUnlock = true;
        this.document.exitPointerLock();
      }
      this.hiddenHud = [...(this.document?.querySelectorAll('[data-game-hud], .overlay, #player-labels') ?? [])]
        .map(element => [element, element.style.visibility]);
      for (const [element] of this.hiddenHud) element.style.visibility = 'hidden';
    } else {
      this.camera = null;
      for (const [element, visibility] of this.hiddenHud) element.style.visibility = visibility;
      this.hiddenHud = [];
    }
    player?.keys?.clear();
    this.keys.clear();
    this.pointer = null;
    if (this.panel) this.panel.hidden = !this.camera;
    if (events && this.document?.defaultView) {
      events.dispatchEvent(new this.document.defaultView.CustomEvent('photomodechange', { detail: { active: this.active } }));
    }
    return this.active;
  }

  update(dt) {
    const camera = this.camera;
    if (!camera) return;
    const { origin } = this.ctx;
    const e = origin?.e ?? 0, n = origin?.n ?? 0;
    camera.position.x += this.originE - e;
    camera.position.z += n - this.originN;
    this.originE = e;
    this.originN = n;
    if (camera.aspect !== this.ctx.camera.aspect) {
      camera.aspect = this.ctx.camera.aspect;
      camera.updateProjectionMatrix();
    }
    const axis = (positive, negative) => Number(this.keys.has(positive)) - Number(this.keys.has(negative));
    const speed = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 42 : 9;
    this.move.set(axis('KeyD', 'KeyA'), 0, axis('KeyS', 'KeyW')).applyQuaternion(camera.quaternion);
    this.move.y += axis('Space', 'KeyC');
    if (this.move.lengthSq() > 0) camera.position.addScaledVector(this.move.normalize(), speed * dt);
  }

  capture() {
    if (!this.canvas?.toBlob) return Promise.reject(new Error('PNG capture is unavailable'));
    return new Promise((resolve, reject) => {
      this.renderFrame();
      this.canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG capture failed')), 'image/png');
    });
  }

  bind() {
    const doc = this.document;
    const win = doc.defaultView;
    const add = (tag, text) => {
      const element = doc.createElement(tag);
      if (text) element.textContent = text;
      return element;
    };
    this.controller = new AbortController();
    const signal = this.controller.signal;
    const panel = this.panel = add('section');
    panel.setAttribute('aria-label', 'Photo mode');
    panel.dataset.renderPhoto = '';
    panel.hidden = true;
    panel.style.cssText = 'position:fixed;inset:auto 16px 16px auto;z-index:100;padding:14px;' +
      'border:1px solid #6f8581;border-radius:8px;color:#f4f4ed;background:#152523f5;' +
      'font:13px/1.5 system-ui,sans-serif;max-width:calc(100vw - 32px);pointer-events:auto';
    panel.append(add('strong', 'Photo mode'), add('div', 'WASD move · drag to look · Space / C climb or descend'));
    this.inputs = {};
    for (const [name, title, min, max, step] of CONTROLS) {
      const row = add('label', title);
      row.style.cssText = 'display:grid;grid-template-columns:125px minmax(80px,1fr) 32px;gap:8px;margin:6px 0';
      const input = add('input');
      Object.assign(input, { type: 'range', min, max, step, value: this.options[name] });
      this.inputs[name] = input;
      row.append(input, add('output', input.value));
      panel.append(row);
      input.addEventListener('input', () => this.setOptions({ [name]: Number(input.value) }), { signal });
    }
    const filterLabel = add('label', 'Filter ');
    const select = this.inputs.filter = add('select');
    ['Luz de Lisboa', 'Neutral', 'Atlantic', 'Monochrome'].forEach((label, index) => {
      const option = add('option', label);
      option.value = FILTERS[index];
      select.append(option);
    });
    select.addEventListener('change', () => this.setOptions({ filter: select.value }), { signal });
    filterLabel.append(select);
    const autoLabel = add('label', ' Auto exposure');
    const auto = this.inputs.autoExposure = add('input');
    auto.type = 'checkbox';
    auto.checked = this.options.autoExposure;
    auto.addEventListener('change', () => this.setOptions({ autoExposure: auto.checked }), { signal });
    autoLabel.prepend(auto);
    panel.append(filterLabel, ' ', autoLabel);
    const buttons = add('div');
    buttons.style.marginTop = '10px';
    const capture = add('button', 'Save PNG');
    const exit = add('button', 'Exit photo mode');
    const status = add('output');
    status.setAttribute('role', 'status');
    buttons.append(capture, ' ', exit, ' ', status);
    panel.append(buttons);
    doc.body.append(panel);
    exit.addEventListener('click', () => this.setActive(false), { signal });
    capture.addEventListener('click', async () => {
      capture.disabled = true;
      try {
        const url = win.URL.createObjectURL(await this.capture());
        const link = add('a');
        link.download = 'portugal-photo.png';
        link.href = url;
        link.click();
        win.setTimeout(() => win.URL.revokeObjectURL(url), 1000);
        status.value = 'PNG ready';
      } catch {
        status.value = 'PNG capture failed';
      } finally {
        capture.disabled = false;
      }
    }, { signal });

    win.addEventListener('keydown', event => {
      const editing = event.target?.matches?.('input, select, textarea, [contenteditable]');
      if (!event.repeat && ((!editing && event.code === 'KeyP' && !event.ctrlKey && !event.metaKey &&
          !event.altKey && !doc.querySelector('dialog[open]')) ||
          (this.active && event.code === 'Escape'))) {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.setActive(!this.active);
      } else if (this.active && GAME_KEYS.has(event.code)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      } else if (this.active && !editing && MOVEMENT.has(event.code)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.keys.add(event.code);
      }
    }, { capture: true, signal });
    win.addEventListener('keyup', event => this.keys.delete(event.code), { signal });
    win.addEventListener('blur', () => { this.keys.clear(); this.pointer = null; }, { signal });
    doc.addEventListener('pointerlockchange', event => {
      if (!this.suppressUnlock) return;
      this.suppressUnlock = false;
      // Entering photo mode releases game pointer lock without opening the Escape menu.
      if (!doc.pointerLockElement) event.stopImmediatePropagation();
    }, { capture: true, signal });

    const listen = (type, handler) => this.canvas.addEventListener(type, event => {
      if (!this.active) return;
      event.stopImmediatePropagation();
      handler(event);
    }, { capture: true, signal });
    listen('pointerdown', event => {
      if (event.button !== 0) return;
      this.pointer = event.pointerId;
      this.canvas.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    listen('pointermove', event => {
      if (event.pointerId !== this.pointer) return;
      this.euler.setFromQuaternion(this.camera.quaternion, 'YXZ');
      this.euler.x = clamp(this.euler.x - event.movementY * 0.003, -1.55, 1.55);
      this.euler.y -= event.movementX * 0.003;
      this.camera.quaternion.setFromEuler(this.euler);
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      listen(event, () => { this.pointer = null; });
    }
    listen('click', event => event.preventDefault());
    listen('wheel', event => event.preventDefault());
  }

  dispose() {
    this.setActive(false);
    this.controller?.abort();
    this.panel?.remove();
  }
}
