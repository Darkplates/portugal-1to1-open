export class FloatingOrigin {
  constructor(e = 0, n = 0, threshold = 2_000) {
    this.e = e;
    this.n = n;
    this.threshold = threshold;
  }

  local(e, n, h = 0) {
    return [e - this.e, h, this.n - n];
  }

  absolute(x, y, z) {
    return [x + this.e, this.n - z, y];
  }

  rebase(e, n, force = false) {
    if (!force && Math.hypot(e - this.e, n - this.n) <= this.threshold) return false;
    this.e = e;
    this.n = n;
    return true;
  }
}
