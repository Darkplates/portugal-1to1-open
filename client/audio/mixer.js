import { SAMPLE_RATE, SOUNDS, impulse, synthesize } from './synthesis.js';

export const MAX_VOICES = 32;
const ROOM_GAIN = { alley: 0.32, plaza: 0.22, country: 0.076 };
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));

function target(param, value, now, tau) {
  param.cancelScheduledValues(now);
  param.setTargetAtTime(value, now, tau);
}

function params(object, names, values, now) {
  for (let i = 0; i < names.length; i++) object[names[i]].setValueAtTime(values[i], now);
}

function bufferOf(context, data, rate) {
  const buffer = context.createBuffer(1, data.length, rate);
  buffer.copyToChannel(data, 0);
  return buffer;
}

const POSITION = ['positionX', 'positionY', 'positionZ'];
const ORIENTATION = ['forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ'];
const validPoint = point => point?.length === 3 && point.every(Number.isFinite);
const cutoff = (spec, occluded) => occluded ? Math.min(940, (spec.lowpass ?? 14_000) * 0.65) : spec.lowpass ?? 14_000;

export class AudioMixer {
  #voices = new Map();
  #buffers = new Map();
  #rooms = new Map();
  #duck = 0;
  #lastPosition;
  #lastOrientation;
  #volume = 0.7;
  #muted = false;
  #limit = MAX_VOICES;
  #sampleWorker;
  #requests = new Map();

  constructor(context, { sampleWorker } = {}) {
    this.context = context;
    this.#sampleWorker = sampleWorker;
    if (sampleWorker) {
      sampleWorker.addEventListener('message', this.#sampleResult);
      sampleWorker.addEventListener('error', this.#sampleError);
      sampleWorker.addEventListener('messageerror', this.#sampleError);
    }
    this.ambient = context.createGain();
    this.foreground = context.createGain();
    this.master = context.createGain();
    this.master.gain.value = this.#volume ** 2;
    this.limiter = context.createDynamicsCompressor();
    this.limiter.threshold.value = -12;
    this.limiter.knee.value = 12;
    this.limiter.ratio.value = 8;
    this.limiter.attack.value = 0.004;
    this.limiter.release.value = 0.21;
    this.limiter.connect(this.master);
    this.master.connect(context.destination);
    this.ambient.connect(this.limiter);
    this.foreground.connect(this.limiter);
    this.roomBus = context.createGain();
    this.ambient.connect(this.roomBus);
    this.foreground.connect(this.roomBus);
    this.setRoom('country');
  }

  get count() { return this.#voices.size; }
  get limit() { return this.#limit; }
  get volume() { return this.#volume; }
  get muted() { return this.#muted; }

  activeVoices() {
    const counts = {};
    for (const voice of this.#voices.values()) counts[voice.name] = (counts[voice.name] ?? 0) + 1;
    return counts;
  }

  setVolume(value) {
    if (!Number.isFinite(value)) return;
    this.#volume = clamp(value, 0, 1);
    this.#syncVolume();
  }

  setMuted(muted) {
    this.#muted = Boolean(muted);
    this.#syncVolume();
  }

  #syncVolume() {
    target(this.master.gain, this.#muted ? 0 : this.#volume ** 2, this.context.currentTime, 0.025);
  }

  #lowest() {
    let weakest;
    for (const voice of this.#voices.values()) {
      if (!weakest || voice.priority < weakest.priority ||
        (voice.priority === weakest.priority && voice.importance < weakest.importance)) weakest = voice;
    }
    return weakest;
  }

  setLimit(count) {
    this.#limit = Number.isFinite(count) ? clamp(Math.round(count), 1, MAX_VOICES) : MAX_VOICES;
    while (this.#voices.size > this.#limit) this.#retire(this.#lowest());
  }

  setRoom(room) {
    if (!Object.hasOwn(ROOM_GAIN, room) || this.room === room) return;
    this.room = room;
    const now = this.context.currentTime;
    if (!this.#rooms.has(room)) {
      const { context } = this;
      const send = context.createGain();
      const convolver = context.createConvolver();
      send.gain.value = 0;
      convolver.buffer = bufferOf(context, impulse(room, context.sampleRate), context.sampleRate);
      this.roomBus.connect(send);
      send.connect(convolver);
      convolver.connect(this.limiter);
      this.#rooms.set(room, { send, convolver });
    }
    for (const [name, { send }] of this.#rooms) target(send.gain, name === room ? ROOM_GAIN[name] : 0, now, 0.16);
  }

  setListener(position, forward = [0, 0, -1], up = [0, 1, 0]) {
    if (!validPoint(position) || !validPoint(forward) || !validPoint(up)) return;
    const { listener, currentTime: now } = this.context;
    const orientation = [...forward, ...up];
    if (!this.#lastPosition || position.some((v, i) => v !== this.#lastPosition[i])) {
      if (listener.positionX) params(listener, POSITION, position, now);
      else listener.setPosition(...position);
      this.#lastPosition = [...position];
    }
    if (!this.#lastOrientation || orientation.some((v, i) => v !== this.#lastOrientation[i])) {
      if (listener.forwardX) params(listener, ORIENTATION, orientation, now);
      else listener.setOrientation(...orientation);
      this.#lastOrientation = orientation;
    }
  }

  #store(key, pcm) {
    this.#buffers.set(key, bufferOf(this.context, pcm, SAMPLE_RATE));
    if (this.#buffers.size > 48) this.#buffers.delete(this.#buffers.keys().next().value);
  }

  #sampleResult = ({ data: { id, pcm } }) => {
    const pending = this.#requests.get(id);
    if (!pending) return;
    this.#requests.delete(id);
    if (pcm instanceof Float32Array && pcm.length) this.#store(id, pcm);
    pending.resolve();
  };

  #sampleError = () => {
    this.#sampleWorker?.terminate();
    this.#sampleWorker = undefined;
    for (const { resolve } of this.#requests.values()) resolve();
    this.#requests.clear();
  };

  prepare(name, variant = 0, surface) {
    const id = `${name}/${variant}/${surface ?? 0}`;
    if (!this.#sampleWorker || this.#buffers.has(id)) return null;
    if (!this.#requests.has(id)) {
      let resolve;
      const promise = new Promise(done => { resolve = done; });
      this.#requests.set(id, { promise, resolve });
      try { this.#sampleWorker.postMessage({ id, name, variant, surface }); }
      catch { this.#sampleError(); }
      return promise;
    }
    return this.#requests.get(id).promise;
  }

  #sample(name, variant, surface) {
    const key = `${name}/${variant}/${surface ?? 0}`;
    if (!this.#buffers.has(key)) {
      this.#store(key, synthesize(name, variant, surface));
    }
    return this.#buffers.get(key);
  }

  play(name, options = {}) {
    if (!Object.hasOwn(SOUNDS, name)) return false;
    const spec = SOUNDS[name];
    const {
      key = Symbol(name), variant = 0, surface, position, gain = 1, rate = 1, occluded = false,
      priority = spec.priority ?? 1, ambient = Boolean(spec.loop), delay = 0,
      loop = Boolean(spec.loop), duration, phase = 0,
    } = options;
    if (this.#voices.has(key)) return false;
    if (this.#voices.size >= this.#limit) {
      const candidate = this.#lowest();
      if (candidate.priority > priority || (candidate.priority === priority && candidate.importance >= gain)) return false;
      this.#retire(candidate);
    }
    const { context } = this;
    const now = context.currentTime, begin = now + Math.max(0, delay);
    const source = context.createBufferSource();
    source.buffer = this.#sample(name, variant, surface);
    source.loop = loop;
    source.playbackRate.value = rate;
    const level = context.createGain();
    level.gain.setValueAtTime(0, begin);
    level.gain.linearRampToValueAtTime(gain * spec.gain * (occluded ? 0.38 : 1), begin + (loop ? 0.24 : 0.012));
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff(spec, occluded);
    filter.Q.value = 0.3;
    source.connect(filter);
    filter.connect(level);
    let panner;
    if (validPoint(position)) {
      panner = context.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = spec.refDistance ?? Math.max(2, spec.range * 0.17);
      panner.maxDistance = Math.max(panner.refDistance, spec.range);
      panner.rolloffFactor = spec.rolloff ?? 0.64;
      this.#position(panner, position, now);
      level.connect(panner);
    }
    (panner ?? level).connect(ambient ? this.ambient : this.foreground);
    const voice = {
      key, name, source, filter, level, panner, priority, importance: gain, position: position && [...position],
      gain, rate, occluded, spec, begin,
      duckEnd: begin + Math.min(duration ?? source.buffer.duration / rate, name === 'church' ? 1.85 : 3.8),
    };
    this.#voices.set(key, voice);
    source.onended = () => this.#retire(voice);
    source.start(begin, loop ? clamp(phase, 0, 0.99999) * source.buffer.duration : 0);
    if (Number.isFinite(duration) && duration > 0) this.stop(key, duration);
    this.tick();
    return key;
  }

  #position(panner, position, now) {
    if (panner.positionX) params(panner, POSITION, position, now);
    else panner.setPosition(...position);
  }

  adjust(key, { gain, rate, position, occluded } = {}) {
    const voice = this.#voices.get(key);
    if (!voice) return false;
    const now = this.context.currentTime;
    if (validPoint(position) && voice.panner && position.some((v, i) => v !== voice.position[i])) {
      this.#position(voice.panner, position, now);
      voice.position = [...position];
    }
    if (voice.stopAt !== undefined) return false;
    if (Number.isFinite(rate) && Math.abs(rate - voice.rate) > 0.01) {
      voice.rate = rate;
      target(voice.source.playbackRate, rate, now, 0.1);
    }
    const muffled = occluded !== undefined && Boolean(occluded) !== voice.occluded;
    if (muffled) {
      voice.occluded = Boolean(occluded);
      target(voice.filter.frequency, cutoff(voice.spec, voice.occluded), now, 0.10);
    }
    if (muffled || (Number.isFinite(gain) && Math.abs(gain - voice.gain) > 0.005)) {
      if (Number.isFinite(gain)) voice.gain = voice.importance = gain;
      target(voice.level.gain, voice.gain * voice.spec.gain * (voice.occluded ? 0.38 : 1), now, 0.12);
    }
    return true;
  }

  stop(key, delay = 0) {
    const voice = this.#voices.get(key);
    if (!voice) return;
    const start = this.context.currentTime + Math.max(0, delay), end = start + 0.22;
    if (voice.stopAt !== undefined && voice.stopAt <= end) return;
    voice.stopAt = end;
    target(voice.level.gain, 0, start, 0.046);
    voice.source.stop(end);
  }

  #retire(voice) {
    if (this.#voices.get(voice.key) !== voice) return;
    this.#voices.delete(voice.key);
    voice.source.onended = null;
    voice.source.disconnect();
    voice.filter.disconnect();
    voice.level.disconnect();
    voice.panner?.disconnect();
    try { voice.source.stop(); } catch { /* The source has already ended. */ }
  }

  tick() {
    const now = this.context.currentTime;
    let strongest = 0;
    for (const voice of this.#voices.values()) {
      if (now >= voice.begin && now < voice.duckEnd && (voice.stopAt === undefined || now < voice.stopAt)) {
        strongest = Math.max(strongest, (voice.spec.duck ?? 0) * clamp(voice.gain, 0, 1));
      }
    }
    if (strongest === this.#duck) return;
    target(this.ambient.gain, 1 - strongest, now, strongest > this.#duck ? 0.055 : 0.32);
    this.#duck = strongest;
  }

  clear() {
    for (const voice of this.#voices.values()) this.#retire(voice);
    this.tick();
  }

  dispose() {
    this.clear();
    this.#sampleError();
    this.#buffers.clear();
    for (const { send, convolver } of this.#rooms.values()) { send.disconnect(); convolver.disconnect(); }
    this.#rooms.clear();
    for (const node of [this.master, this.limiter, this.ambient, this.foreground, this.roomBus]) node.disconnect();
  }
}
