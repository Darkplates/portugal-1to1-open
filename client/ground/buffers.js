export function indexArray(vertexCount, length) {
  return vertexCount <= 65536 ? new Uint16Array(length) : new Uint32Array(length);
}

export const ROAD_DATA_SCALE = Object.freeze([16, 128, 8, 128]);
const STYLE_COMPONENT = { 'gnd.calcada': 2, 'gnd.sett': 2, 'gnd.kerb': 2, 'gnd.rail': 3, 'gnd.grass': 3, 'gnd.bank': 3,
  'gnd.platform': 2, 'gnd.dirt': 2, 'gnd.sand': 2 };
const spareWriters = new Map();
const littleEndian = new Uint8Array(Uint16Array.of(1).buffer)[0] === 1;

function compactOrigin(x, y) {
  return Number.isInteger(x / 512) && Math.abs(x / 512) <= 32767 &&
    Number.isInteger(y / 512) && Math.abs(y / 512) <= 32767;
}

class MeshWriter {
  constructor(key, originX, originY, attribute) {
    this.key = key;
    this.originX = originX;
    this.originY = originY;
    this.attribute = attribute;
    this.dataSize = attribute?.[1] ?? 0;
    this.styleFromTint = STYLE_COMPONENT[key] === 3;
    this.compactNormals = key !== 'gnd.water';
    this.compactOrigin = key !== 'gnd.solar' && this.compactNormals && compactOrigin(originX, originY);
    this.positions = new Float32Array(768);
    this.normals = this.compactNormals ? new Int8Array(768) : new Float32Array(768);
    this.uvs = this.compactOrigin || key === 'gnd.solar' ? null : new Float32Array(512);
    this.indices = new Uint16Array(768);
    this.data = attribute && new (attribute[0] === 'aGroundStyle' ? Uint8Array : Float32Array)(256 * attribute[1]);
    this.vertexCount = 0;
    this.indexCount = 0;
    this.streetPoolRanges = undefined;
    this.pavingRibbons = undefined;
    this.ribbonClip = undefined;
  }

  allocateVertex() {
    const i = this.vertexCount++;
    if (i * 3 === this.positions.length) {
      this.positions = grow(this.positions);
      this.normals = grow(this.normals);
      if (this.uvs) this.uvs = grow(this.uvs);
      if (this.data) this.data = grow(this.data);
      if (i === 65536) this.indices = new Uint32Array(this.indices);
    }
    return i;
  }

  allocatePair() {
    const first = this.vertexCount;
    if ((first + 1) * 3 >= this.positions.length) {
      this.allocateVertex();
      this.allocateVertex();
    } else this.vertexCount += 2;
    return first;
  }

  reserveAreaCells(count) {
    // Each intact cell needs two faces. A regular group of such cells has
    // roughly one vertex per cell. Grow once for large areas.
    const vertices = Math.min(65536, this.vertexCount + count);
    if (vertices * 3 > this.positions.length) {
      const capacity = 2 ** Math.ceil(Math.log2(vertices));
      this.positions = grow(this.positions, capacity * 3);
      this.normals = grow(this.normals, capacity * 3);
      if (this.uvs) this.uvs = grow(this.uvs, capacity * 2);
      if (this.data) this.data = grow(this.data, capacity * this.dataSize);
    }
    const indices = this.indexCount + count * 6;
    if (indices > this.indices.length) this.indices = grow(this.indices, 3 * 2 ** Math.ceil(Math.log2(indices / 3)));
  }

  vertex(x, y, z, nx = 0, ny = 1, nz = 0, a = 0, b = 0, c = 0, d = 0) {
    const i = this.allocateVertex(), p = i * 3;
    this.positions[p] = x;
    this.positions[p + 1] = z;
    this.positions[p + 2] = -y;
    if (this.compactNormals) {
      this.normals[p] = Math.round(nx * 127);
      this.normals[p + 1] = Math.round(ny * 127);
      this.normals[p + 2] = Math.round(nz * 127);
    } else {
      this.normals[p] = nx;
      this.normals[p + 1] = ny;
      this.normals[p + 2] = nz;
    }
    if (this.uvs) {
      this.uvs[i * 2] = x + this.originX;
      this.uvs[i * 2 + 1] = y + this.originY;
    }
    const size = this.dataSize;
    if (size === 1) this.data[i] = this.styleFromTint ? d : c;
    else if (size) {
      const offset = i * size;
      this.data[offset] = a;
      this.data[offset + 1] = b;
      this.data[offset + 2] = c;
      if (size === 4) this.data[offset + 3] = d;
    }
    return i;
  }

  // Draped areas have packed normals and a constant style for the entire
  // feature. Their asphalt lane attributes are the buffer's default zeroes.
  areaVertex(x, y, z, nx, ny, nz) {
    const i = this.allocateVertex(), p = i * 3;
    this.positions[p] = x;
    this.positions[p + 1] = z;
    this.positions[p + 2] = -y;
    this.normals[p] = nx;
    this.normals[p + 1] = ny;
    this.normals[p + 2] = nz;
    if (this.uvs) {
      this.uvs[i * 2] = x + this.originX;
      this.uvs[i * 2 + 1] = y + this.originY;
    }
    return i;
  }

  // Detail faces use packed normals and one style byte per vertex. Copy
  // corners from the caller's workspace without boxing each coordinate.
  styledQuad(a, b, c, d, style, faceUp = false, minArea = 1e-7) {
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
    const u = d[0] - a[0], v = d[1] - a[1], h = d[2] - a[2];
    const nx = y * h - z * v, ny = z * u - x * h, nz = x * v - y * u;
    const length = Math.hypot(nx, ny, nz);
    if (length < minArea) return;
    const sign = faceUp && nz < 0 ? -1 : 1;
    const east = Math.round(sign * nx / length * 127);
    const up = Math.round(sign * nz / length * 127);
    const south = Math.round(-sign * ny / length * 127);
    const first = this.allocatePair(), third = this.allocatePair();
    this.styledPoint(first, a, east, up, south, style);
    this.styledPoint(first + 1, sign < 0 ? d : b, east, up, south, style);
    this.styledPoint(third, c, east, up, south, style);
    this.styledPoint(third + 1, sign < 0 ? b : d, east, up, south, style);
    this.quad(first, first + 1, third, third + 1);
  }

  styledPoint(i, corner, nx, ny, nz, style) {
    const p = i * 3, x = corner[0], y = corner[1];
    this.positions[p] = x;
    this.positions[p + 1] = corner[2];
    this.positions[p + 2] = -y;
    this.normals[p] = nx;
    this.normals[p + 1] = ny;
    this.normals[p + 2] = nz;
    if (this.uvs) {
      this.uvs[i * 2] = x + this.originX;
      this.uvs[i * 2 + 1] = y + this.originY;
    }
    this.data[i] = style;
  }

  // Road clipping already has Float64 coordinates and interpolants in a
  // workspace. Load them here instead of passing eight boxed scalars.
  roadVertex(vertices, at, a, b) {
    const i = this.allocateVertex(), p = i * 3;
    const x = vertices[at], y = vertices[at + 1];
    this.positions[p] = x;
    this.positions[p + 1] = vertices[at + 2];
    this.positions[p + 2] = -y;
    this.normals[p] = Math.round(vertices[at + 3] * 127);
    this.normals[p + 1] = Math.round(vertices[at + 4] * 127);
    this.normals[p + 2] = Math.round(vertices[at + 5] * 127);
    if (this.uvs) {
      this.uvs[i * 2] = x + this.originX;
      this.uvs[i * 2 + 1] = y + this.originY;
    }
    // A negative second component on a one-byte ribbon selects a lateral
    // coordinate in sixteenths of a metre, centred on the style byte.
    if (this.dataSize === 1) this.data[i] = b < 0 ? a + Math.round(vertices[at + 7] * 16) : this.styleFromTint ? b : a;
    else if (this.dataSize === 4) {
      const offset = i * 4;
      this.data[offset] = vertices[at + 6];
      this.data[offset + 1] = vertices[at + 7];
      this.data[offset + 2] = a;
      this.data[offset + 3] = b;
    }
    return i;
  }

  roadPair(rx, ry, rh, lx, ly, lh, nx, ny, nz, distance, right, left, a, b) {
    const data = this.pairWorkspace ??= new Float64Array(16);
    data[0] = rx; data[1] = ry; data[2] = rh;
    data[3] = nx; data[4] = ny; data[5] = nz;
    data[6] = distance; data[7] = right;
    data[8] = lx; data[9] = ly; data[10] = lh;
    data[15] = left;
    return this.roadPairFrom(data, a, b);
  }

  roadPairFrom(data, a, b) {
    const rx = data[0], ry = data[1], rh = data[2];
    const nx = data[3], ny = data[4], nz = data[5];
    const distance = data[6], right = data[7], left = data[15];
    const lx = data[8], ly = data[9], lh = data[10];
    const first = this.allocatePair(), second = first + 1;
    const r = first * 3, l = r + 3;
    const positions = this.positions, normals = this.normals;
    positions[r] = rx; positions[r + 1] = rh; positions[r + 2] = -ry;
    positions[l] = lx; positions[l + 1] = lh; positions[l + 2] = -ly;
    normals[r] = normals[l] = Math.round(nx * 127);
    normals[r + 1] = normals[l + 1] = Math.round(ny * 127);
    normals[r + 2] = normals[l + 2] = Math.round(nz * 127);
    if (this.uvs) {
      this.uvs[first * 2] = rx + this.originX;
      this.uvs[first * 2 + 1] = ry + this.originY;
      this.uvs[second * 2] = lx + this.originX;
      this.uvs[second * 2 + 1] = ly + this.originY;
    }
    if (this.dataSize === 1 && b < 0) {
      this.data[first] = a + Math.round(right * 16);
      this.data[second] = a + Math.round(left * 16);
    } else if (this.dataSize === 1) this.data[first] = this.data[second] = this.styleFromTint ? b : a;
    else if (this.dataSize === 4) {
      const offset = first * 4;
      this.data[offset] = this.data[offset + 4] = distance;
      this.data[offset + 1] = right;
      this.data[offset + 5] = left;
      this.data[offset + 2] = this.data[offset + 6] = a;
      this.data[offset + 3] = this.data[offset + 7] = b;
    }
    return first;
  }

  // Kerbs and rails share positions in plan and already have their packed
  // normals for the joint test. The first pair can also start a sharp corner.
  roadWallPair(x, y, low, high, nx, nz, style) {
    const first = this.allocatePair(), i = first * 3;
    const positions = this.positions, normals = this.normals;
    positions[i] = positions[i + 3] = x;
    positions[i + 1] = low;
    positions[i + 4] = high;
    positions[i + 2] = positions[i + 5] = -y;
    normals[i] = normals[i + 3] = nx;
    normals[i + 1] = normals[i + 4] = 0;
    normals[i + 2] = normals[i + 5] = nz;
    if (this.uvs) {
      const offset = first * 2;
      this.uvs[offset] = this.uvs[offset + 2] = x + this.originX;
      this.uvs[offset + 1] = this.uvs[offset + 3] = y + this.originY;
    }
    if (this.dataSize === 1 && !this.styleFromTint) this.data[first] = this.data[first + 1] = style;
    return first;
  }

  styleArea(start, pattern, tint) {
    if (this.dataSize === 1) this.data.fill(this.styleFromTint ? tint : pattern, start, this.vertexCount);
  }

  triangle(a, b, c) {
    const i = this.indexCount;
    if (i + 3 > this.indices.length) this.indices = grow(this.indices);
    this.indices[i] = a;
    this.indices[i + 1] = b;
    this.indices[i + 2] = c;
    this.indexCount += 3;
  }

  quad(a, b, c, d) {
    const i = this.indexCount;
    if (i + 6 > this.indices.length) this.indices = grow(this.indices);
    this.indices[i] = a;
    this.indices[i + 1] = b;
    this.indices[i + 2] = c;
    this.indices[i + 3] = a;
    this.indices[i + 4] = c;
    this.indices[i + 5] = d;
    this.indexCount += 6;
  }

  finish() {
    const indices = this.indices.slice(0, this.indexCount);
    const mesh = {
      key: this.key,
      positions: this.positions.slice(0, this.vertexCount * 3),
      normals: this.normals.slice(0, this.vertexCount * 3),
      indices,
    };
    const attrs = {};
    if (this.compactOrigin) {
      const xy = new Int16Array(this.vertexCount * 2);
      const east = this.originX / 512;
      const north = this.originY / 512;
      const packed = littleEndian ? (east & 65535) | (north << 16) : (east << 16) | (north & 65535);
      new Int32Array(xy.buffer).fill(packed);
      attrs.aGroundOrigin = { array: xy, itemSize: 2 };
    } else if (this.uvs) mesh.uvs = this.uvs.slice(0, this.vertexCount * 2);
    if (this.data) {
      const [name, itemSize] = this.attribute;
      const data = this.data.subarray(0, this.vertexCount * itemSize);
      if (name === 'aGround') {
        const packed = new Int16Array(data.length);
        let i = 0;
        const [along, across, markings, halfWidth] = ROAD_DATA_SCALE;
        for (; i < data.length; i += 4) {
          const a = Math.round(data[i] * along), b = Math.round(data[i + 1] * across);
          const c = Math.round(data[i + 2] * markings), d = Math.round(data[i + 3] * halfWidth);
          if (a < -32768 || a > 32767 || b < -32768 || b > 32767 ||
              c < -32768 || c > 32767 || d < -32768 || d > 32767) break;
          packed[i] = a;
          packed[i + 1] = b;
          packed[i + 2] = c;
          packed[i + 3] = d;
        }
        if (i === data.length) attrs.aGroundPacked = { array: packed, itemSize };
        else attrs.aGround = { array: data.slice(), itemSize };
      } else attrs[name] = { array: data.slice(), itemSize };
    }
    if (Object.keys(attrs).length) mesh.attrs = attrs;
    return mesh;
  }
}

function grow(array, length = array.length * 2) {
  const larger = new array.constructor(length);
  larger.set(array);
  return larger;
}

export class MeshBatch {
  constructor(tile, reuse = false, settRoadData = false) {
    this.tile = tile;
    this.reuse = reuse;
    this.settRoadData = settRoadData;
    this.writers = new Map();
  }

  get(key) {
    let writer = this.writers.get(key);
    if (!writer) {
      const historicSett = key === 'gnd.sett' && this.settRoadData;
      const attribute = key === 'gnd.water' ? ['aWater', 3] : key === 'gnd.solar' ? ['aSolar', 3]
        : key === 'gnd.asphalt' || historicSett ? ['aGround', 4]
        : Object.hasOwn(STYLE_COMPONENT, key) ? ['aGroundStyle', 1] : null;
      const { originX, originY } = this.tile;
      const x = Number.isFinite(originX) ? originX : 0, y = Number.isFinite(originY) ? originY : 0;
      if (this.reuse && !historicSett && compactOrigin(x, y)) writer = spareWriters.get(key);
      if (writer) {
        spareWriters.delete(key);
        writer.originX = x;
        writer.originY = y;
      } else writer = new MeshWriter(key, x, y, attribute);
      this.writers.set(key, writer);
    }
    return writer;
  }

  finish() {
    return Array.from(this.writers.values()).filter(writer => writer.indexCount > 0).map(writer => writer.finish());
  }

  // The mesh owns exact-length copies. Return workspace only after callers
  // have also finished reading the writer's road and paving metadata.
  release() {
    for (const [key, writer] of this.writers) {
      if (key === 'gnd.sett' && this.settRoadData) continue;
      if (!writer.compactOrigin || writer.positions.length > 3 * 65536 || writer.indices.length > 6 * 65536 ||
          writer.indices instanceof Uint32Array) continue;
      writer.data?.fill(0, 0, writer.vertexCount * writer.dataSize);
      writer.vertexCount = writer.indexCount = 0;
      writer.streetPoolRanges = writer.pavingRibbons = undefined;
      if (writer.ribbonClip?.coords.length > 8192) writer.ribbonClip = undefined;
      spareWriters.set(key, writer);
    }
    this.writers.clear();
  }
}
