const MAX_PENDING = 96;

export class PassTimers {
  constructor(gl, now = () => performance.now()) {
    this.gl = gl;
    this.now = now;
    this.ext = gl?.getExtension?.('EXT_disjoint_timer_query_webgl2') ?? null;
    this.pending = [];
    this.pool = [];
    this.gpu = new Map();
    this.cpu = new Map();
    this.active = new Set();
    // Passes drawn before the pipeline's frame begins, such as the sky's cloud march.
    this.ahead = new Set();
  }

  sample(series, name, value) {
    const previous = series.get(name);
    series.set(name, { ms: previous ? previous.ms * 0.85 + value * 0.15 : value,
      samples: (previous?.samples ?? 0) + 1 });
  }

  beginFrame() {
    this.active.clear();
    for (const name of this.ahead) this.active.add(name);
    this.ahead.clear();
    if (!this.ext) return;
    const { gl, ext } = this;
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
      for (const { query } of this.pending) gl.deleteQuery(query);
      this.pending.length = 0;
      this.gpu.clear();
      return;
    }
    let consumed = 0;
    for (const { name, query } of this.pending) {
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break;
      this.sample(this.gpu, name, gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
      this.pool.push(query);
      consumed++;
    }
    this.pending.splice(0, consumed);
  }

  start(name) {
    const start = this.now();
    const { gl, ext } = this;
    const query = ext && this.pending.length < MAX_PENDING
      ? this.pool.pop() ?? gl.createQuery() : null;
    this.active.add(name);
    if (query) gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
    return () => {
      if (query) {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        this.pending.push({ name, query });
      }
      this.sample(this.cpu, name, this.now() - start);
    };
  }

  measure(name, operation) {
    const finish = this.start(name);
    try {
      return operation();
    } finally {
      finish();
    }
  }

  // For a pass another plugin draws between frames: it is reported with the frame that follows.
  measureAhead(name, operation) {
    try {
      return this.measure(name, operation);
    } finally {
      this.ahead.add(name);
    }
  }

  snapshot() {
    return {
      gpuSupported: Boolean(this.ext),
      passes: [...this.active].map(name => ({ name,
        gpuMs: this.gpu.get(name)?.ms ?? null, cpuMs: this.cpu.get(name)?.ms ?? null,
        samples: this.gpu.get(name)?.samples ?? 0 })),
    };
  }

  reset() {
    for (const { query } of this.pending) this.gl.deleteQuery(query);
    this.pending.length = 0;
    this.gpu.clear();
    this.cpu.clear();
    this.active.clear();
    this.ahead.clear();
  }

  dispose() {
    this.reset();
    for (const query of this.pool) this.gl.deleteQuery(query);
    this.pool.length = 0;
  }
}
