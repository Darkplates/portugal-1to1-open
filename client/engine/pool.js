import { tileResultWeight } from './admissions.js';
import { urbanNeighbourhood } from './urban-neighbours.js';

const EMPTY_LANDMARKS = [];
const TILE_JOB_TIMEOUT_MS = 8_000;

function sameJob(a, b) {
  return a && a.revision === b.revision && Boolean(a.extension) === Boolean(b.extension);
}

export function workerCount(cores) {
  return Math.max(1, Math.min(6, (cores || 2) - 1));
}

export function compareTileRequests(a, b) {
  return (b.priority ?? 0) - (a.priority ?? 0) ||
    (a.distance ?? Infinity) - (b.distance ?? Infinity) || b.level - a.level;
}

export class TilePool {
  #slots = [];
  #queue = [];
  #serial = 0;
  #closed = false;
  #buffered = 0;
  #urbanKeys = new Set();
  #urbanPlans = new Map();
  #retries = new Map();

  constructor(count, createWorker, receive, { jobTimeoutMs = TILE_JOB_TIMEOUT_MS, warn = console.warn } = {}) {
    this.createWorker = createWorker;
    this.receive = receive;
    this.jobTimeoutMs = jobTimeoutMs;
    this.warn = warn;
    for (let i = 0; i < count; i++) this.#slots.push(this.#createSlot());
  }

  get pending() {
    let count = this.#queue.length;
    for (const slot of this.#slots) if (slot.job && !slot.cancelled) count++;
    return count;
  }

  get queued() { return this.#queue.length; }

  sync(requests, buffered = 0, urbanKeys = new Set()) {
    if (this.#closed) return;
    this.#buffered = buffered;
    for (const [key, request] of this.#retries) {
      if (!sameJob(requests.get(key), request)) this.#retries.delete(key);
    }
    for (const slot of this.#slots) {
      const next = slot.job && requests.get(slot.job.request.key);
      if (slot.job && !slot.cancelled && !sameJob(next, slot.job.request)) {
        slot.cancelled = true;
        this.#fallbackPlan(slot);
        slot.worker.postMessage({ type: 'cancel', id: slot.job.id });
      }
    }
    if (urbanKeys.size !== this.#urbanKeys.size || [...urbanKeys].some(key => !this.#urbanKeys.has(key))) {
      this.#urbanKeys = new Set(urbanKeys);
      for (const key of this.#urbanPlans.keys()) {
        if (!urbanKeys.has(key)) this.#urbanPlans.delete(key);
      }
      for (const slot of this.#slots) {
        if (!urbanKeys.has(slot.urbanKey)) slot.urbanKey = undefined;
        slot.worker?.postMessage({ type: 'urban-scope', keys: [...urbanKeys] });
      }
    }
    const running = new Set(this.#slots.filter(slot => slot.job && !slot.cancelled)
      .map(slot => slot.job.request.key));
    this.#queue = [...requests.values()].filter(request => !running.has(request.key)).sort(compareTileRequests);
    this.#pump();
  }

  #createSlot() {
    const worker = this.createWorker();
    const slot = { worker, job: null, cancelled: false };
    if (this.#urbanKeys.size) worker.postMessage({ type: 'urban-scope', keys: [...this.#urbanKeys] });
    worker.addEventListener('message', ({ data }) => {
      if (slot.job?.id !== data.id) {
        data.payload?.bitmap?.close();
        return;
      }
      if (data.type === 'urban-plan') {
        const plan = slot.plan;
        if (!slot.cancelled && plan?.state === 'planning' && this.#urbanPlans.get(plan.key) === plan) {
          if (data.owners instanceof Map && Array.isArray(data.missing)) {
            plan.state = 'ready';
            plan.owners = data.owners;
            plan.missing = data.missing;
          } else this.#fallbackPlan(slot);
          this.#pump();
        }
        return;
      }
      if (!slot.cancelled && (data.type === 'error' || data.type === 'cancelled')) {
        this.#replaceSlot(slot, data.message || 'Tile worker cancelled the active job');
        return;
      }
      const { request } = slot.job;
      clearTimeout(slot.timer);
      slot.job = null;
      if (slot.plan?.state === 'planning') this.#fallbackPlan(slot);
      slot.plan = undefined;
      if (slot.cancelled) {
        data.payload?.bitmap?.close();
      } else {
        this.#retries.delete(request.key);
        this.#buffered += tileResultWeight(data);
        this.receive(request, data);
      }
      this.#pump();
    });
    worker.addEventListener('error', event => {
      event.preventDefault?.();
      this.#replaceSlot(slot, event.message || 'Tile worker failed');
    });
    worker.addEventListener('messageerror', () => this.#replaceSlot(slot, 'Tile worker reply could not be decoded'));
    return slot;
  }

  #replaceSlot(slot, message) {
    const index = this.#slots.indexOf(slot);
    if (index < 0 || this.#closed) return;
    const { job, plan, cancelled } = slot;
    const phase = plan?.state === 'planning' ? 'urban plan' : job?.request.extension ? 'extension' :
      job?.request.baseOnly ? 'base build' : 'tile build';
    clearTimeout(slot.timer);
    slot.job = null;
    this.#fallbackPlan(slot);
    slot.worker.terminate();
    // An entry point that fails at import must not start a respawn loop while idle.
    this.#slots[index] = { job: null };
    if (job && !cancelled) {
      const { request } = job;
      if (this.#retries.has(request.key)) {
        this.#retries.delete(request.key);
        this.#buffered++;
        this.receive(request, { type: 'error', message: `${phase}: ${message}`, reported: true });
      } else {
        this.warn(`Tile stream: ${request.key} (${phase}): ${message}. Retrying once.`);
        this.#retries.set(request.key, request);
        this.#queue.push(request);
        this.#queue.sort(compareTileRequests);
      }
    }
    this.#pump();
  }

  #fallbackPlan(slot) {
    const plan = slot.plan;
    if (!plan || this.#urbanPlans.get(plan.key) !== plan) return;
    plan.state = 'fallback';
    plan.owners = plan.missing = undefined;
  }

  #urbanJob(request) {
    if (this.#retries.has(request.key)) return {};
    const key = this.#urbanKeys.size && !request.mock ? urbanNeighbourhood(request)?.key : undefined;
    if (!this.#urbanKeys.has(key)) return {};
    if (request.extension || request.neighbours !== undefined || request.landmarkFootprints !== undefined) return { key };
    const landscape = request.pluginIds?.includes('landscape') ?? true;
    const landmarks = request.landmarkIds ?? EMPTY_LANDMARKS;
    const plan = this.#urbanPlans.get(key);
    const matches = plan && plan.landscape === landscape && (plan.landmarks === landmarks ||
      plan.landmarks.length === landmarks.length && landmarks.every((id, i) => id === plan.landmarks[i]));
    return { key, landscape, landmarks, plan: matches ? plan : undefined, lead: !plan };
  }

  #pump() {
    if (this.#buffered >= this.#slots.length) return;
    const idle = this.#slots.filter(slot => !slot.job);
    while (idle.length && this.#queue.length) {
      // Only siblings with a pending plan wait. Other requests keep their
      // priority and can immediately take any available worker.
      let urban;
      const index = this.#queue.findIndex(request => {
        urban = this.#urbanJob(request);
        return urban.plan?.state !== 'planning';
      });
      if (index < 0) break;
      const [request] = this.#queue.splice(index, 1);
      const { key: urbanKey, landscape, landmarks, plan, lead } = urban;
      const preferred = urbanKey ? idle.findIndex(slot => slot.urbanKey === urbanKey) : -1;
      let [slot] = idle.splice(Math.max(0, preferred), 1);
      if (!slot.worker) {
        const index = this.#slots.indexOf(slot);
        slot = this.#slots[index] = this.#createSlot();
      }
      if (urbanKey) slot.urbanKey = urbanKey;
      slot.cancelled = false;
      slot.job = { id: ++this.#serial, request };
      let urbanPlan;
      if (lead) {
        slot.plan = { key: urbanKey, landscape, landmarks, state: 'planning' };
        this.#urbanPlans.set(urbanKey, slot.plan);
        urbanPlan = true;
      } else if (plan?.state === 'ready' && plan.owners.has(request.key)) {
        urbanPlan = { houses: plan.owners.get(request.key), missing: plan.missing };
      }
      const workerMessage = { type: 'load', ...slot.job, ...(urbanPlan && { urbanPlan }) };
      slot.timer = setTimeout(() => this.#replaceSlot(slot, `No reply within ${this.jobTimeoutMs} ms`), this.jobTimeoutMs);
      try { slot.worker.postMessage(workerMessage); }
      catch (error) {
        // A synchronous transport failure invalidates this pump's idle list.
        this.#replaceSlot(slot, error.message);
        return;
      }
    }
  }

  close() {
    this.#closed = true;
    for (const slot of this.#slots) {
      clearTimeout(slot.timer);
      slot.job = null;
      slot.worker?.terminate();
    }
    this.#slots = [];
    this.#queue = [];
    this.#urbanPlans.clear();
    this.#retries.clear();
  }
}
