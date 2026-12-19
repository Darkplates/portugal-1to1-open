import { Masonry, distance, mix, ordered } from './w240-masonry.js';
import { baseOf } from './wave4-geometry.js';

// The curtain is a centreline. The albarrana is a surveyed exterior face.
// Follow the same 12 m terrain stations as merlonWall, including its stepped toe.
export function earthwork(g, { perimeter, albarrana }, tier) {
  const mesh = new Masonry(g);
  function face(a, b, base, height, setback, tower) {
    const length = distance(a, b);
    if (length < .5) return;
    const dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length;
    const at = (u, depth) => [a[0] + dx * u + dz * (setback + depth),
      a[1] + dz * u - dx * (setback + depth)];
    function patch(material, u, y, w, h, depth) {
      const [x, z] = at(u, depth), [r, s] = at(u+w, depth);
      mesh.quad(material, [x, y, z], [x, y+h, z], [r, y+h, s], [r, y, s]);
    }
    const bays = Math.ceil(length / 2.45), width = length / bays;
    const lifts = Math.round(height / .86), lift = height / lifts;
    // Surviving lime joints and the paired dark sockets left by timber ties.
    for (let j = 1; j < lifts; j++) {
      const y = base + j * lift;
      if (j % 2 || !tier) patch('sandstone', .04, y, length - .08, .045, .035);
      if (tier || g.detail < 1) continue;
      for (let i = 0; i < bays; i++) {
        const u = (i + (j % 2 ? .5 : 0)) * width;
        if (u > .1 && (i + j) % 3) patch('sandstone', u, y+.05, .035, lift-.08, .033);
        for (const fraction of [.21, .76]) {
          if ((i + j * 3) % 7 === 0 && !tower) continue;
          patch('dark', (i + fraction) * width, y-.135, .12, .102, .042);
        }
      }
    }
    if (tower) return;
    const pieces = bays * (tier ? 1 : 3);
    const top = base + height;
    const crest = i => top + .14 + .41 * Math.sin(a[0] + a[1] + i * 5.3 / pieces) ** 2
      + .14 * Math.sin(i * 3.8) ** 2;
    for (let i = 0; i < pieces; i++) {
      const u = length * i / pieces, v = length * (i+1) / pieces;
      mesh.course('ochre', at(u, -.08), at(v, -.08), at(u, -1.56), at(v, -1.56),
        top-.05, top-.05, crest(i), crest(i+1));
    }
    for (const i of [0, pieces]) {
      const u = i ? length : 0;
      const [x, z] = at(u, i ? -.08 : -1.56), [r, s] = at(u, i ? -1.56 : -.08);
      mesh.quad('ochre', [x, top, z], [x, crest(i), z], [r, crest(i), s], [r, top, s]);
    }
  }

  const ring = ordered(perimeter.rings[0]);
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i-1], b = ring[i];
    const count = Math.ceil(distance(a, b) / 12);
    for (let k = 0; k < count; k++) {
      face(mix(a, b, k/count), mix(a, b, (k+1)/count), mix(a, b, (k+.5)/count)[2], 6.25, .825, false);
    }
  }
  const tower = ordered(albarrana.rings[0]);
  const base = baseOf(albarrana);
  tower.forEach((a, i) => face(a, tower[(i+1)%tower.length], base,
    albarrana.center[2] + 8.89 - base, 0, true));
  mesh.finish();
}
