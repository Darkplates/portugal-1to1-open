function fromTriangles(THREE, positions, indices) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function dish(THREE) {
  const positions = [0, 0, -.38], indices = [];
  for (const [radius, z] of [[.28, -.24], [.5, 0]]) {
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      positions.push(radius * Math.cos(a), radius * Math.sin(a), z);
    }
  }
  for (let i = 0; i < 12; i++) {
    const a = 1 + i, b = 1 + (i + 1) % 12;
    indices.push(0, a, b, a, a + 12, b + 12, a, b + 12, b);
  }
  return fromTriangles(THREE, positions, indices);
}

function fish(THREE) {
  const points = [
    [-.18, -.10], [.13, -.46], [.42, -.28], [.50, -.02], [.41, .26],
    [.10, .45], [-.20, .12], [-.50, .40], [-.46, -.39],
  ];
  const geometry = fromTriangles(THREE, [0, 0, 0, ...points.flatMap(([x, y]) => [x, y, 0])],
    points.flatMap((_, i) => [0, i + 1, (i + 1) % points.length + 1]));
  // Two tones make the fish readable in silhouette and under flat daylight.
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(
    [[.82, .85, .90], ...points.map(([, y]) => y >= 0 ? [1, 1, 1] : [.55, .63, .73])].flat(), 3));
  return geometry;
}

// Foliage is a clump of six irregular leaf cards in crossed planes, not a
// closed polyhedron: an instanced ball reads as a faceted lollipop at street
// distance, while overlapping cards read as a plant from every angle. The
// cards are open, so the leaves batch is drawn with the double-sided material.
function foliage(THREE) {
  const cards = [
    [0, 0, 0, 1.00, .82, .18, .22],
    [-.10, .12, .05, .80, .64, .92, -.48],
    [.12, -.06, -.04, .86, .68, 1.86, .74],
    [.04, .20, .02, .70, .54, 2.74, .10],
    [-.08, -.16, .04, .74, .56, 3.92, 1.16],
    [.14, .03, -.02, .62, .48, 1.14, -1.08],
  ];
  const outline = [[-1, -.58], [.78, -.82], [1, .46], [-.72, .92]];
  const positions = [], indices = [];
  for (const [cx, cy, cz, w, h, yaw, roll] of cards) {
    const c = Math.cos(yaw), s = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll);
    const ux = cr * c, uy = sr, uz = -cr * s;
    const vx = -sr * c, vy = cr, vz = sr * s;
    const start = positions.length / 3;
    for (const [px, py] of outline) {
      positions.push(cx + (ux * px * w + vx * py * h) / 2,
        cy + (uy * px * w + vy * py * h) / 2,
        cz + (uz * px * w + vz * py * h) / 2);
    }
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  return fromTriangles(THREE, positions, indices);
}

export function createModels(THREE) {
  const cloth = new THREE.PlaneGeometry(1, 1, 4, 1);
  const positions = cloth.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    positions.setZ(i, Math.sin((positions.getX(i) + .5) * Math.PI * 4 + .54) * (positions.getY(i) < 0 ? .37 : .06));
    if (positions.getY(i) < 0) positions.setY(i, -.47 + .065 * Math.cos(i * 2));
  }
  cloth.computeVertexNormals();
  const block = new THREE.BoxGeometry(1, 1, 1);
  return {
    box: block,
    lamp: block,
    cylinder: new THREE.CylinderGeometry(.5, .5, 1, 8),
    cone: new THREE.ConeGeometry(.5, 1, 8),
    leaves: foliage(THREE),
    cloth,
    dish: dish(THREE),
    pennant: fromTriangles(THREE, [-.5, .5, 0, 0, -.5, 0, .5, .5, 0], [0, 1, 2]),
    fish: fish(THREE),
  };
}
