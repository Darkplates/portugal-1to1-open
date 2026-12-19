import { LANDMARKS } from './registry.js';
import { createLandmark, disposeLandmark } from './models.js';

const selector = document.querySelector('#landmark');
const night = document.querySelector('#night');
const viewport = document.querySelector('#viewport');
const status = document.querySelector('#status');
const formatter = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });

for (const { id, name } of LANDMARKS) selector.add(new Option(name, id));

function buildScaleFigure(THREE) {
  const person = new THREE.Group();
  person.name = '1.8 m scale figure';
  const material = new THREE.MeshStandardMaterial({ color: 0xeab650, roughness: 0.78 });
  const put = (geometry, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    person.add(mesh);
    return mesh;
  };
  put(new THREE.SphereGeometry(0.113, 12, 8), 0, 1.687, 0);
  put(new THREE.CylinderGeometry(0.164, 0.112, 0.61, 10), 0, 1.22, 0);
  for (const sign of [-1, 1]) {
    put(new THREE.CylinderGeometry(0.064, 0.053, 0.91, 8), sign * 0.072, 0.487, 0);
    put(new THREE.BoxGeometry(0.125, 0.09, 0.24), sign * 0.072, 0.045, 0.047);
    put(new THREE.CylinderGeometry(0.053, 0.043, 0.57, 8), sign * 0.202, 1.19, 0).rotation.z = sign * 0.10;
  }
  return person;
}

function triangleCount(model) {
  let total = 0;
  model.traverseVisible(object => {
    if (!object.isMesh) return;
    const geometry = object.geometry;
    total += (geometry.index?.count ?? geometry.attributes.position.count) / 3 *
      (object.isInstancedMesh ? object.count : 1);
  });
  return total;
}

async function start() {
  const [THREE, { OrbitControls }] = await Promise.all([import('three'), import('three/addons/controls/OrbitControls.js')]);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(43, 1, 0.05, 12000);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  viewport.prepend(renderer.domElement);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.515;
  controls.minDistance = 1.5;

  const ambient = new THREE.HemisphereLight(0xe4f0ff, 0x746e5f, 1.8);
  const sun = new THREE.DirectionalLight(0xffe6c6, 2.5);
  sun.position.set(-5, 9, 6);
  scene.add(ambient, sun);
  const uNight = { value: 0 };
  const ctx = { THREE, renderer, scene, uniforms: { uNight } };
  const person = buildScaleFigure(THREE);
  scene.add(person);
  let current, stage, displayedLevel;

  function setLighting() {
    const enabled = night.getAttribute('aria-pressed') === 'true';
    uNight.value = Number(enabled);
    ambient.intensity = enabled ? 0.35 : 1.8;
    sun.intensity = enabled ? 0.15 : 2.5;
    scene.background = new THREE.Color(enabled ? 0x131e2d : 0xc5d6d8);
  }

  function show() {
    if (current) {
      scene.remove(current, stage);
      disposeLandmark(current);
      stage.geometry.dispose();
      stage.material.dispose();
    }
    const record = LANDMARKS.find(item => item.id === selector.value) ?? LANDMARKS[0];
    current = createLandmark(record.id, ctx);
    current.rotation.y = -record.rotationDeg * Math.PI / 180;
    scene.add(current);
    const bounds = new THREE.Box3().setFromObject(current);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const sphere = bounds.getBoundingSphere(new THREE.Sphere());
    stage = new THREE.GridHelper(Math.max(20, sphere.radius * 5), 54, 0x678180, 0x8da6a6);
    stage.position.set(center.x, bounds.min.y - 0.03, center.z);
    scene.add(stage);
    person.position.set(center.x, bounds.min.y, bounds.max.z + Math.min(7, Math.max(2, size.z * 0.14)));
    controls.target.copy(center);
    controls.maxDistance = Math.max(80, sphere.radius * 9);
    frame(sphere);
    displayedLevel = undefined;
    document.querySelector('#height').textContent = formatter.format(size.y) + ' m';
    document.querySelector('#reference').textContent = record.notes;
  }

  function frame(sphere) {
    const halfV = THREE.MathUtils.degToRad(camera.fov / 2);
    const halfH = Math.atan(camera.aspect * Math.tan(halfV));
    const distance = Math.max(11, sphere.radius * 1.12 / Math.sin(Math.min(halfV, halfH)));
    controls.maxDistance = Math.max(controls.maxDistance, distance * 1.35);
    camera.position.copy(controls.target).addScaledVector(new THREE.Vector3(1.0, 0.61, 1.2).normalize(), distance);
    camera.far = Math.max(12000, distance * 4);
    camera.updateProjectionMatrix();
    controls.update();
  }

  let firstSize = true;
  function fit() {
    const { clientWidth: width, clientHeight: height } = viewport;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    if (firstSize && current) {
      frame(new THREE.Box3().setFromObject(current).getBoundingSphere(new THREE.Sphere()));
      firstSize = false;
    }
  }

  selector.addEventListener('change', show);
  night.addEventListener('click', () => {
    night.setAttribute('aria-pressed', night.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
    setLighting();
  });
  setLighting();
  show();
  fit();
  new ResizeObserver(fit).observe(viewport);
  status.hidden = true;
  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
    const level = current.isLOD ? current.getCurrentLevel() : 0;
    if (level !== displayedLevel) {
      displayedLevel = level;
      document.querySelector('#triangles').textContent = formatter.format(triangleCount(current));
    }
  });
}

start().catch(error => {
  status.textContent = 'The 3D viewer could not start. Check WebGL 2 and access to three.js.';
  console.error(error);
});
