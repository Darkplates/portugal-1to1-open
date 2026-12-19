class Param {
  constructor(value = 0) { this.value = value; this.events = []; }
  cancelScheduledValues(at) { this.events.push(['cancel', at]); }
  setTargetAtTime(value, at, tau) { this.value = value; this.events.push(['target', value, at, tau]); }
  setValueAtTime(value, at) { this.value = value; this.events.push(['set', value, at]); }
  linearRampToValueAtTime(value, at) { this.value = value; this.events.push(['ramp', value, at]); }
}

class Node {
  outputs = new Set();
  connect(node) { this.outputs.add(node); }
  disconnect() { this.outputs.clear(); }
}

const position = ['positionX', 'positionY', 'positionZ'];
const orientation = ['forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ'];
const makeParams = (names, defaults = {}) => Object.fromEntries(names.map(name => [name, new Param(defaults[name])]));

export class FakeAudioContext {
  currentTime = 0;
  sampleRate = 22_050;
  state = 'suspended';
  destination = new Node();
  listener = makeParams([...position, ...orientation]);
  sources = [];
  panners = [];
  gains = [];
  filters = [];
  rooms = [];
  resumes = 0;
  async resume() { this.resumes++; this.state = 'running'; }
  async close() { this.state = 'closed'; }
  createGain() {
    const node = Object.assign(new Node(), { gain: new Param(1) });
    this.gains.push(node);
    return node;
  }
  createDynamicsCompressor() {
    return Object.assign(new Node(), makeParams(['threshold', 'knee', 'ratio', 'attack', 'release']));
  }
  createConvolver() {
    const node = new Node();
    this.rooms.push(node);
    return node;
  }
  createBiquadFilter() {
    const node = Object.assign(new Node(), makeParams(['frequency', 'Q']));
    this.filters.push(node);
    return node;
  }
  createPanner() {
    const node = Object.assign(new Node(), makeParams(position));
    this.panners.push(node);
    return node;
  }
  createBuffer(channels, length, rate) {
    const data = new Float32Array(length);
    return { duration: length / rate, length, data, copyToChannel: source => data.set(source) };
  }
  createBufferSource() {
    const node = Object.assign(new Node(), {
      playbackRate: new Param(1), stopAt: Infinity,
      start: (at, offset) => { node.startAt = at; node.offset = offset; },
      stop: (at = this.currentTime) => { node.stopAt = at; },
    });
    this.sources.push(node);
    return node;
  }
  advance(dt) {
    this.currentTime += dt;
    for (const source of this.sources) {
      const naturalEnd = source.loop ? Infinity : source.startAt + source.buffer.duration / source.playbackRate.value;
      if (Math.min(naturalEnd, source.stopAt) <= this.currentTime) source.onended?.();
    }
  }
  playing() {
    return this.sources.filter(source => source.outputs.size && source.startAt <= this.currentTime);
  }
}
