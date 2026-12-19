const area2 = ([ax, az], [bx, bz], [cx, cz]) => (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
const pair = (a, b) => a < b ? a + '/' + b : b + '/' + a;

/** Improve nearly collinear long triangles through convex interior edge flips. */
export function improveCap(points, indices) {
  const faces = Array.from({ length: indices.length / 3 }, (_, i) =>
    Array.from(indices.slice(i * 3, i * 3 + 3)));
  const height = ([a, b, c]) => {
    const length = (i, j) => Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]);
    const edge = Math.max(length(a, b), length(b, c), length(c, a));
    return edge <= 80 ? Infinity : Math.abs(area2(points[a], points[b], points[c])) / edge;
  };
  for (let i = 0; i < faces.length; i++) {
    let best = height(faces[i]);
    if (best >= .35) continue;
    const old = faces[i];
    for (let k = 0; k < 3; k++) {
      const a = old[k], b = old[(k + 1) % 3], c = old[(k + 2) % 3];
      const j = faces.findIndex((f, index) => index !== i && f.includes(a) && f.includes(b));
      if (j < 0) continue;
      const adjacent = faces[j];
      const d = adjacent.find(index => index !== a && index !== b);
      if (d === undefined || c === d) continue;
      const sign = Math.sign(area2(points[a], points[b], points[c]));
      const n = [c, a, d], m = [c, d, b];
      const first = area2(...n.map(index => points[index]));
      const second = area2(...m.map(index => points[index]));
      if (Math.sign(first) !== sign || Math.sign(second) !== sign) continue;
      const minimum = Math.min(height(n), height(m));
      if (minimum <= Math.max(.35, best, Math.min(1, height(adjacent)))) continue;
      // This also rejects changes to a boundary or holes in an invalid cap.
      if (faces.some((f, index) => index !== i && index !== j &&
        f.some((id, p) => pair(id, f[(p + 1) % 3]) === pair(c, d)))) continue;
      faces[i] = n;
      faces[j] = m;
      break;
    }
  }
  return faces.flat();
}
