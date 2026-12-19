// Faces store integer offsets into one coordinate buffer. List lengths are
// independent of capacity so resetting the workspace keeps the storage.
class ClipList {
  constructor() {
    this.items = [];
    this.length = 0;
  }

  push(item) {
    this.items[this.length++] = item;
  }
}

export class RibbonClip {
  constructor() {
    this.coords = new Float64Array(64);
    this.runs = new Int32Array(8).fill(-1);
    this.indices = new Uint32Array(8);
    this.sides = [];
    this.boundaries = new ClipList();
    this.empty = new ClipList();
    this.lists = [];
    this.reset();
  }

  reset() {
    this.length = 32; // four input vertices, eight attributes per vertex
    this.listCount = 0;
  }

  list() {
    const list = this.lists[this.listCount] ??= new ClipList();
    this.listCount++;
    list.length = 0;
    return list;
  }

  triangle(a, b, c) {
    const face = this.list();
    face.push(a); face.push(b); face.push(c);
    return face;
  }

  crossing(from, to, t, size) {
    const at = this.length;
    let data = this.coords;
    if (at === data.length) {
      data = new Float64Array(at * 2);
      data.set(this.coords);
      this.coords = data;
      const runs = new Int32Array(at / 4);
      runs.set(this.runs);
      this.runs = runs;
      const indices = new Uint32Array(at / 4);
      indices.set(this.indices);
      this.indices = indices;
    }
    this.length += 8;
    this.runs[at >>> 3] = -1;
    for (let k = 0; k < size; k++) data[at + k] = data[from + k] + t * (data[to + k] - data[from + k]);
    return at;
  }
}
