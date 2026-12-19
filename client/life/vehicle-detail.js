// Smooth adjacent triangles across bends in the same material. Preserve
// edges between sections such as the window frame and the glass.
export function smoothVehicleGeometry(T, geometry) {
  const { position, color, normal, aVehicleSurface, aPaint, lifeTint, lifeGlow } = geometry.attributes;
  const points = position.array, normals = normal?.array ?? new Float32Array(points.length);
  if (!normal) for (let i = 0; i < points.length; i += 9) {
    const ax = points[i + 3] - points[i], ay = points[i + 4] - points[i + 1], az = points[i + 5] - points[i + 2];
    const bx = points[i + 6] - points[i], by = points[i + 7] - points[i + 1], bz = points[i + 8] - points[i + 2];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
    const length = Math.hypot(x, y, z) || 1;
    for (let j = 0; j < 9; j += 3) normals.set([x / length, y / length, z / length], i + j);
  }
  const grouped = new Map(), keys = [];
  for (let i = 0; i < position.count; i++) {
    const offset = i * 3;
    const values = position.array.subarray(offset, offset + 3);
    const rgb = color.array.subarray(offset, offset + 3);
    const key = Array.from(values, v => Math.round(v * 100000)).join('/') + '/' +
      Array.from(rgb, v => Math.round(v * 255)).join('/') + '/' +
      (aVehicleSurface?.array[i] ?? lifeGlow?.array[i] ?? 0) + '/' + (aPaint?.array[i] ?? lifeTint?.array[i] ?? 0);
    let directions = grouped.get(key);
    if (!directions) grouped.set(key, directions = new Map());
    const direction = normals.subarray(offset, offset + 3);
    directions.set(Array.from(direction, v => Math.round(v * 1000)).join('/'), direction);
    keys.push(directions);
  }
  const output = new Float32Array(normals.length);
  for (let i = 0; i < keys.length; i++) {
    const offset = i * 3, nx = normals[offset], ny = normals[offset + 1], nz = normals[offset + 2];
    let x = 0, y = 0, z = 0;
    for (const [a, b, c] of keys[i].values()) {
      if (a * nx + b * ny + c * nz < .57) continue;
      x += a; y += b; z += c;
    }
    const length = Math.hypot(x, y, z);
    output.set(length > 0 ? [x / length, y / length, z / length] : [nx, ny, nz], offset);
  }
  geometry.setAttribute('normal', new T.Float32BufferAttribute(output, 3));
  return geometry;
}

const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// Match the exact edge vertices of neighbouring patches. The callback bows
// the surface in metres between those edges.
export function vehiclePatch(face, [a, b, c, d], across, along, curve = point => point) {
  const rows = Array.from({ length: along + 1 }, (_, j) => {
    const v = j / along, left = lerp(a, d, v), right = lerp(b, c, v);
    return Array.from({ length: across + 1 }, (_, i) => curve(lerp(left, right, i / across), i / across, v));
  });
  for (let j = 0; j < along; j++) for (let i = 0; i < across; i++) {
    face([rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]]);
  }
}

export const bow = t => Math.sin(Math.PI * t);

export const VEHICLE_CLOSE_DISTANCE = 25;

// Every instance has the same index range in a WebGL instanced draw. For a
// mixed batch, keep the selected triangles and zero the clip-space area of
// the other range per instance. Shadow draws use only the base range.
export function patchMixedVehicle(material) {
  const compile = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      attribute float aVehicleSection;
      attribute float aVehicleNear;`).replace('#include <beginnormal_vertex>', `
      if (abs(aVehicleSection - aVehicleNear) > 0.5) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }
      #include <beginnormal_vertex>`);
  };
  material.customProgramCacheKey = () => key + '.vehicleMixed';
  return material;
}

// Sweep a rounded rectangular profile from face to face, including the
// bevel at both ends. The face is in the caller's outward-facing frame.
export function vehicleBevel(face, [x, y, z], w, h, depth, corner, detail, front, sides = front) {
  const broad = corner >= .05;
  const steps = broad ? (detail === 2 ? 4 : 2) : detail;
  const direction = Math.sign(depth);
  const radius = Math.min(w * .47, h * .47, corner);
  const bevel = Math.min(radius * .58, Math.abs(depth) * .33);
  const profile = broad && detail === 2 ? [[0, bevel], [.16, 0], [.77, 0], [.92, bevel * .29], [1, bevel]] :
    detail === 2 ? [[0, bevel], [.25, 0], [.78, 0], [1, bevel]] : [[0, bevel], [.68, 0], [1, bevel]];
  const rings = profile.map(([fraction, inset]) => {
    const points = [];
    for (let i = 0; i < 4; i++) {
      const mid = i * Math.PI / 2 + Math.PI / 4;
      const cx = x + Math.sign(Math.cos(mid)) * (w * .5 - radius);
      const cy = y + Math.sign(Math.sin(mid)) * (h * .5 - radius);
      for (let j = 0; j <= steps; j++) {
        const angle = (i + j / steps) * Math.PI / 2;
        points.push([cx + (radius - inset) * Math.cos(angle), cy + (radius - inset) * Math.sin(angle), z + fraction * depth]);
      }
    }
    return points;
  });
  const emit = (points, color) => face(direction > 0 ? points : points.reverse(), color);
  for (let r = 1; r < rings.length; r++) {
    const a = rings[r - 1], b = rings[r];
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      emit([a[i], a[j], b[j], b[i]], sides);
    }
  }
  const tip = rings.at(-1), centre = [x, y, z + depth];
  for (let i = 0; i < tip.length; i++) emit([centre, tip[i], tip[(i + 1) % tip.length]], front);
}

// Canonical wheel coordinates. Small grooves break up the curved tread,
// rim spokes leave gaps over a darker brake disc, and the tyre touches Y=0.
export function detailedWheel(face, centre, side, radius, width, detail, rail = false) {
  const [outside, y, z] = centre, sides = detail === 2 ? 32 : 24;
  const rubber = 0x22252a, tread = 0x1a1c20, groove = 0x101115, rim = 0xa2adb7, spoke = 0xc3ccd2;
  const point = (i, x, r) => {
    const a = i * 2 * Math.PI / sides;
    return [outside + side * x, y - radius * r * Math.cos(a), z + radius * r * Math.sin(a)];
  };
  const emit = (points, color) => face(side > 0 ? points : points.reverse(), color);
  // X is expressed as a fraction of section width. Grooves are deep enough
  // to read at street distance without moving the physics-grade contact line.
  const profile = rail ? [[-1,.88,tread],[-.90,1,rim],[-.80,1,rim],[-.62,.965,rim],
    [-.17,.958,rim],[-.08,.93,rim],[0,.88,rim],[.016,.71,0x646c76],[-.14,.65,0x5a6068]] : [
    [-1,.84,rubber],[-.91,.956,rubber],[-.77,.99,rubber],[-.65,1,tread],
    [-.35,1,tread],[-.20,.988,rubber],[-.04,.94,rubber],[.039,.851,rubber],
    [.04,.768,rubber],[.009,.677,rubber],[-.01,.651,0x141619],[-.022,.628,rim],
    [-.09,.600,rim],[-.20,.569,0x505b64],
  ];
  if (!rail && detail === 2) profile.splice(4, 0,
    [-.585,1,tread],[-.552,.986,groove],[-.51,.986,groove],[-.475,1,tread],
    [-.431,.986,groove],[-.386,1,tread]);
  for (let i = 0; i < sides; i++) {
    const j = i + 1;
    for (let r = 1; r < profile.length; r++) {
      const [x0, r0] = profile[r - 1], [x1, r1, color] = profile[r];
      emit([point(i,x0*width,r0),point(i,x1*width,r1),point(j,x1*width,r1),point(j,x0*width,r0)],color);
    }
    const [x, r] = profile.at(-1), disc = -.38 * width;
    emit([point(i,x*width,r),point(i,disc,r*.96),point(j,disc,r*.96),point(j,x*width,r)],0x58616a);
    emit([point(0,disc,0),point(j,disc,r*.96),point(i,disc,r*.96)],0x343b42);
    if (!rail && i % (sides / 8) === 0) {
      const bar = (a, shift) => [point(a-.62,shift-.043,.168),point(a-.37,shift,.56),
        point(a+.49,shift,.56),point(a+.51,shift-.043,.168)];
      const a = bar(i, 0), b = bar(i, -.023);
      emit(a.slice().reverse(),spoke);
      for (const k of [0,2]) emit([a[k],b[k],b[k+1],a[k+1]],rim);
    }
    const inner = rail ? .51 : .19;
    emit([point(i,0,inner),point(i,.013,inner*.85),point(j,.013,inner*.85),point(j,0,inner)],rim);
    emit([point(0,.013,0),point(j,.013,inner*.85),point(i,.013,inner*.85)],spoke);
  }
}

export function withVehicleShadow(T, colour, shadow) {
  const combined = new T.BufferGeometry();
  for (const [name, attribute] of Object.entries(colour.attributes)) {
    const caster = shadow.attributes[name]?.array;
    const array = new Float32Array(attribute.array.length + shadow.attributes.position.count * attribute.itemSize);
    array.set(attribute.array);
    if (caster) array.set(caster, attribute.array.length);
    combined.setAttribute(name, new T.Float32BufferAttribute(array, attribute.itemSize));
  }
  const offset = colour.attributes.position.count;
  // The vehicle builders emit triangle soup. Separate index ranges let the
  // same instanced mesh submit its existing caster in the shadow pass.
  const indices = Array.from({ length: offset + shadow.attributes.position.count }, (_, i) => i);
  combined.setIndex(indices);
  combined.vehicleShadow = { start: offset, count: indices.length - offset };
  combined.setAttribute('aVehicleSection', new T.Float32BufferAttribute(new Float32Array(indices.length).fill(1,0,offset), 1));
  combined.setDrawRange(0, offset);
  colour.dispose();
  return combined;
}
