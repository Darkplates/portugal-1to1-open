// A CPU Canvas2D subset for the Ground bitmap pipeline. Pixel centres match
// the worker texture layout. Edge coverage and mipmaps are simplified.
function channels(paint) {
  const match = /^#([0-9a-f]{6})$/i.exec(paint);
  if (!match) throw Error('Unsupported Ground paint ' + paint);
  const c = parseInt(match[1], 16);
  return [c >> 16, c >> 8 & 255, c & 255];
}

export class GroundBitmapCanvas {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = new Uint8ClampedArray(width * height * 4);
    this.state = new Context(this);
  }
  getContext() { return this.state; }
  transferToImageBitmap() { return { width: this.width, height: this.height, data: this.data }; }
}

class Context {
  constructor(canvas) {
    this.canvas = canvas;
    this.globalAlpha = 1;
    this.fillStyle = '#000000';
    this.transform = [1, 0, 0, 1, 0, 0];
    this.stack = [];
    this.beginPath();
  }
  save() {
    this.stack.push({ alpha: this.globalAlpha, paint: this.fillStyle, transform: this.transform, mask: this.mask });
  }
  restore() {
    const { alpha, paint, transform, mask } = this.stack.pop();
    Object.assign(this, { globalAlpha: alpha, fillStyle: paint, transform, mask });
  }
  createImageData(width, height) {
    return { width, height, data: new Uint8ClampedArray(width * height * 4) };
  }
  putImageData(image, x, y) {
    const { width } = this.canvas;
    for (let row = 0; row < image.height; row++) {
      const start = row * image.width * 4;
      this.canvas.data.set(image.data.subarray(start, start + image.width * 4), ((y + row) * width + x) * 4);
    }
  }
  drawImage(canvas, x, y, w, h, dx, dy, dw, dh) {
    const result = this.createImageData(dw, dh);
    for (let j = 0; j < dh; j++) for (let i = 0; i < dw; i++) {
      const start = ((y + Math.floor(j * h / dh)) * canvas.width + x + Math.floor(i * w / dw)) * 4;
      result.data.set(canvas.data.subarray(start, start + 4), (j * dw + i) * 4);
    }
    this.putImageData(result, dx, dy);
  }
  setTransform(a, b, c, d, x, y) { this.transform = [a, b, c, d, x, y]; }
  point(x, y) {
    const [a, b, c, d, e, f] = this.transform;
    return [a * x + c * y + e, b * x + d * y + f];
  }
  beginPath() { this.path = []; this.current = undefined; }
  moveTo(x, y) { this.path.push(this.current = [this.point(x, y)]); }
  lineTo(x, y) { this.current.push(this.point(x, y)); }
  closePath() {}
  rect(x, y, w, h) {
    this.moveTo(x, y);
    this.lineTo(x + w, y);
    this.lineTo(x + w, y + h);
    this.lineTo(x, y + h);
  }
  spans(callback, evenOdd) {
    const { width, height } = this.canvas;
    const rows = new Array(height);
    for (const ring of this.path) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x0, y0] = ring[j], [x1, y1] = ring[i];
      if (y0 === y1) continue;
      const start = Math.max(0, Math.ceil(Math.min(y0, y1) - 0.5));
      const stop = Math.min(height - 1, Math.ceil(Math.max(y0, y1) - 0.5) - 1);
      const slope = (x1 - x0) / (y1 - y0), delta = y1 > y0 ? 1 : -1;
      for (let row = start; row <= stop; row++) {
        (rows[row] ??= []).push([x0 + (row + 0.5 - y0) * slope, delta]);
      }
    }
    for (let y = 0; y < height; y++) {
      if (!rows[y]) continue;
      const stops = rows[y].sort((a, b) => a[0] - b[0]);
      let winding = 0;
      for (let j = 0; j + 1 < stops.length; j++) {
        winding += stops[j][1];
        if (evenOdd ? !(winding & 1) : !winding) continue;
        const start = Math.max(0, Math.ceil(stops[j][0] - 0.5));
        const stop = Math.min(width, Math.ceil(stops[j + 1][0] - 0.5));
        if (stop > start) callback(y * width + start, y * width + stop);
      }
    }
  }
  clip(rule) {
    const next = new Uint8Array(this.canvas.width * this.canvas.height);
    this.spans((a, b) => {
      for (let i = a; i < b; i++) if (!this.mask || this.mask[i]) next[i] = 1;
    }, rule === 'evenodd');
    this.mask = next;
  }
  fill(rule) {
    const [r, g, b] = channels(this.fillStyle), alpha = this.globalAlpha, inverse = 1 - alpha;
    const { data } = this.canvas;
    this.spans((a, end) => {
      for (let i = a; i < end; i++) {
        if (this.mask && !this.mask[i]) continue;
        const p = i * 4;
        data[p] = data[p] * inverse + r * alpha;
        data[p + 1] = data[p + 1] * inverse + g * alpha;
        data[p + 2] = data[p + 2] * inverse + b * alpha;
      }
    }, rule === 'evenodd');
  }
}
