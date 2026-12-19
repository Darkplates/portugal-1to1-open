import { ZONE } from '../../shared/enums.js';

const LANDMARK = 'fabrica-de-cha-gorreana';
const CROWN = 'Clipped Camellia hedge crowns';
const SKIRT = 'Clipped Camellia hedge skirts';

// Reuse the surveyed shoulders and row stations from the landmark. The
// skirt already conforms to its ground lattice; the extra crest strip
// rounds the top without moving the footprint or rebuilding the survey.
export function camelliaCrest(positions) {
  if (!positions.length || positions.length % 18 !== 0) return undefined;
  const output = new Float32Array(positions.length * 2);
  const normals = new Float32Array(output.length), uv = new Float32Array(output.length / 3 * 2);
  const stations = new Map(), sections = [];
  for (let i = 0; i < positions.length; i += 18) {
    const al = positions.subarray(i, i + 3), bl = positions.subarray(i + 3, i + 6);
    const br = positions.subarray(i + 6, i + 9), ar = positions.subarray(i + 15, i + 18);
    if (!al.every((x, axis) => x === positions[i + 9 + axis]) ||
        !br.every((x, axis) => x === positions[i + 12 + axis])) return undefined;
    const rib = (left, right) => {
      const key = `${left[0]},${left[1]},${left[2]},${right[0]},${right[2]}`;
      if (stations.has(key)) return stations.get(key);
      const x = (left[0] + right[0]) * 0.5, z = (left[2] + right[2]) * 0.5;
      const y = (left[1] + right[1]) * 0.5;
      const width = Math.hypot(right[0] - left[0], right[2] - left[2]);
      if (!(width > 0.05)) return undefined;
      const signX = (right[0] - left[0]) / width, signZ = (right[2] - left[2]) / width;
      const crest = [x, y + 0.20 + 0.026 * Math.sin(x * 2.4 + z * 1.8), z];
      const ring = [[left, [-0.64 * signX, 0.768375, -0.64 * signZ]], [crest, [0, 1, 0]],
        [right, [0.64 * signX, 0.768375, 0.64 * signZ]]];
      stations.set(key, ring);
      return ring;
    };
    const a = rib(al, ar), b = rib(bl, br);
    if (!a || !b) return undefined;
    sections.push([a, b]);
  }
  let at = 0, tex = 0;
  for (const [a, b] of sections) for (let i = 0; i < 2; i++) {
    for (const [p, normal] of [a[i], b[i], b[i + 1], a[i], b[i + 1], a[i + 1]]) {
      output.set(p, at);
      normals.set(normal, at);
      at += 3;
      uv[tex++] = p[0] * 0.38;
      uv[tex++] = (p[1] + p[2]) * 0.38;
    }
  }
  return { positions: output, normals, uv };
}

function teaMaterial(source) {
  const material = source.clone();
  const key = source.customProgramCacheKey();
  material.customProgramCacheKey = () => `${key}/landscape-camellia`;
  material.onBeforeCompile = function (shader, renderer) {
    source.onBeforeCompile.call(this, shader, renderer);
    shader.vertexShader = 'varying vec3 lsTeaPoint;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nlsTeaPoint = position;');
    shader.fragmentShader = 'varying vec3 lsTeaPoint;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 pTea = lsTeaPoint * vec3(24.0, 18.0, 27.0);
      vec3 cellTea = fract(floor(pTea) * vec3(0.1031, 0.1137, 0.1379));
      cellTea += dot(cellTea, cellTea.zxy + 19.19);
      float grainTea = fract((cellTea.x + cellTea.y) * cellTea.z);
      vec3 leafTea = fract(pTea) - 0.5;
      leafTea.x += leafTea.z * 0.45;
      float bladeTea = 1.0 - smoothstep(0.18, 0.42, length(leafTea * vec3(0.78, 0.55, 1.3)));
      float detailTea = 1.0 - smoothstep(0.32, 1.5, length(fwidth(pTea)));
      diffuseColor.rgb *= mix(0.87, 0.66 + bladeTea * (0.25 + 0.34 * grainTea), detailTea);`);
  };
  return material;
}

export function trackCamellia(THREE, group, zone) {
  if (zone !== ZONE.AZORES_E) return undefined;
  const root = group.children.find(child => child.userData?.landmark === LANDMARK);
  if (!root) return undefined;
  const seen = new WeakSet(), replacements = [], materials = new Map();
  let count = 0;
  return {
    update() {
      if (root.levels?.length === count) return;
      root.traverse(mesh => {
        const crown = mesh.name === CROWN;
        if ((!crown && mesh.name !== SKIRT) || !mesh.isMesh || seen.has(mesh)) return;
        const { geometry, material } = mesh;
        if (crown) {
          const crest = !geometry.index && camelliaCrest(geometry.getAttribute('position').array);
          if (!crest) return;
          const round = new THREE.BufferGeometry();
          round.setAttribute('position', new THREE.BufferAttribute(crest.positions, 3));
          round.setAttribute('normal', new THREE.BufferAttribute(crest.normals, 3));
          round.setAttribute('uv', new THREE.BufferAttribute(crest.uv, 2));
          mesh.geometry = round;
          count++;
        }
        if (!materials.has(material)) materials.set(material, teaMaterial(material));
        mesh.material = materials.get(material);
        replacements.push({ mesh, geometry, material });
        seen.add(mesh);
      });
    },
    dispose() {
      for (const { mesh, geometry, material } of replacements) {
        if (mesh.geometry !== geometry) mesh.geometry.dispose();
        mesh.geometry = geometry;
        mesh.material = material;
      }
      for (const material of materials.values()) material.dispose();
    },
  };
}
