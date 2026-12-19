import { EventEmitter } from 'node:events';

export class Cdp extends EventEmitter {
  #nextId = 0;
  #pending = new Map();
  #closed;

  constructor(peer) {
    super();
    this.peer = peer;
    peer.on('message', text => this.#route(text));
    peer.on('close', error => this.#stop(error));
  }

  send(method, params = {}, { sessionId, timeout = 15000 } = {}) {
    if (this.#closed) return Promise.reject(this.#closed);
    const id = ++this.#nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`CDP ${method} timed out`));
      }, timeout);
      this.#pending.set(id, { resolve, reject, timer, method, sessionId });
      try { this.peer.send(JSON.stringify({ id, method, params, sessionId })); }
      catch (error) { this.#pending.delete(id); clearTimeout(timer); reject(error); }
    });
  }

  #route(text) {
    let message;
    try { message = JSON.parse(text); }
    catch {
      this.#stop(new Error('Invalid CDP JSON'));
      this.peer.close();
      return;
    }
    const { id, method, params, sessionId, result, error } = message ?? {};
    if (id === undefined) {
      if (typeof method === 'string') this.emit('event', { method, params, sessionId });
      return;
    }
    const pending = this.#pending.get(id);
    if (!pending || pending.sessionId !== sessionId) return;
    clearTimeout(pending.timer);
    this.#pending.delete(id);
    if (error) pending.reject(new Error(`CDP ${pending.method}: ${error.message}`));
    else pending.resolve(result);
  }

  #stop(error = new Error('CDP connection closed')) {
    this.#closed = error;
    for (const { reject, timer } of this.#pending.values()) {
      clearTimeout(timer);
      reject(error);
    }
    this.#pending.clear();
  }

  close() {
    this.#stop();
    this.peer.close();
  }
}
