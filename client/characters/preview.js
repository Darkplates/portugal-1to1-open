import { seededAppearance } from './appearance.js';
import { mountCreator } from './creator.js';
import { encounterDefinition } from './encounters.js';
import { Character } from './model.js';
import { appearanceForLook } from './population.js';
import { createSceneProps } from './scene-props.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const selftest = params.get('selftest') === '1';
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

async function lisbonSurface() {
  const [{ decodeTile }, { terrainSampler }] = await Promise.all([
    import('../../shared/tilecodec.js'), import('../ground/terrain.js'),
  ]);
  const response = await fetch('/tiles/0/0/-172/-207.bin');
  if (!response.ok) throw new Error(`Lisbon tile returned HTTP ${response.status}`);
  const tile = decodeTile(await response.arrayBuffer());
  const sample = terrainSampler(tile);
  const baseline = sample(256, 256);
  return (x, z) => sample(256 + x, 256 - z) - baseline;
}

async function preview() {
  const THREE = await import('three');
  const stage = $('stage'), status = $('status');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  const shaderErrors = [];
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    shaderErrors.push([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)].join('\n'));
    console.error('Character preview WebGL shader failure', shaderErrors.at(-1));
  };
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.11;
  stage.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9ab8bd);
  scene.fog = new THREE.Fog(0x9ab8bd, 18, 60);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.06, 110);
  scene.add(new THREE.HemisphereLight(0xfff0d7, 0x7d91a3, 2.0));
  const sun = new THREE.DirectionalLight(0xffe6c6, 2.5);
  sun.position.set(-5.4, 8, -4);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.25, far: 24 });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.024;
  scene.add(sun);

  let realHeight = null, tileMessage = '';
  if (params.get('tiles') === '1') {
    try { realHeight = await lisbonSurface(); $('surface').add(new Option('Lisbon tile', 'lisbon')); }
    catch (error) { tileMessage = ' · Lisbon tile unavailable'; console.warn(error.message); }
  }
  const appearance = seededAppearance(14, 1);
  const character = new Character(THREE, appearance);
  scene.add(character.object);
  const creator = mountCreator($('creator'), appearance, value => character.setAppearance(value));
  let street;
  function setStreet(role) {
    street?.props?.dispose();
    for (const actor of street?.actors ?? []) actor.dispose();
    street = undefined;
    const definition = encounterDefinition(role);
    if (!definition) return;
    const { members, handheld } = definition;
    const actors = members.map(({ x, z, yaw, look }, index) => {
      const avatar = new Character(THREE, { ...appearanceForLook(372 + index * 17, look ?? 'commuter-warm'), handheld },
        character.material);
      avatar.object.position.set(x, 0, z);
      avatar.object.rotation.y = yaw;
      scene.add(avatar.object);
      return avatar;
    });
    const props = createSceneProps(THREE, character.material, scene, role, members.filter(member => member.sit), 372);
    street = { definition, actors, props };
  }
  $('encounter').addEventListener('change', () => setStreet($('encounter').value));
  const stone = new THREE.MeshStandardMaterial({ color: 0x8e9b90, roughness: 0.93 });
  const ramp = new THREE.MeshStandardMaterial({ color: 0xa68063, roughness: 0.88, side: THREE.DoubleSide });
  const stepsA = new THREE.MeshStandardMaterial({ color: 0xc3b295, roughness: 0.88 });
  const stepsB = new THREE.MeshStandardMaterial({ color: 0xaa967b, roughness: 0.92 });
  const border = new THREE.MeshStandardMaterial({ color: 0x665b52, roughness: 0.89 });
  const bench = new THREE.Group();
  const demo = new THREE.Group();
  const surfaces = [];
  scene.add(demo, bench);
  function box(group, material, x, y, z, width, height, depth, contact = false) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    mesh.castShadow = !contact || width < 4;
    group.add(mesh);
    if (contact) surfaces.push(mesh);
    return mesh;
  }
  box(demo, stone, 0, -0.115, 0, 52, 0.2, 52, true);
  box(demo, stepsA, 0, -0.052, 0, 1.4, 0.104, 7.8, true);
  const incline = box(demo, ramp, -2.05, 0.56, 0, 1.64, 0.17, 4.18, true);
  incline.rotation.x = 0.29;
  box(demo, ramp, -2.05, 1.14, -2.46, 1.64, 0.30, 0.94, true);
  for (let i = 0; i < 10; i++) {
    const rise = (i + 1) * 0.155;
    box(demo, i % 2 ? stepsA : stepsB, 2.05, rise * 0.5 - 0.02,
      1.75 - i * 0.4, 1.65, rise + 0.04, 0.405, true);
    box(demo, border, 2.05, rise - 0.009, 1.939 - i * 0.4, 1.65, 0.018, 0.026);
  }
  box(demo, stepsA, 2.05, 0.76, -2.41, 1.65, 1.54, 0.75, true);
  box(bench, border, 0, 0.432, 0.27, 0.79, 0.082, 0.45);
  box(bench, border, 0, 0.72, 0.49, 0.79, 0.26, 0.072);
  for (const x of [-0.29, 0.29]) box(bench, border, x, 0.22, 0.28, 0.065, 0.45, 0.39);
  bench.visible = false;
  let real = null;
  if (realHeight) {
    const geometry = new THREE.PlaneGeometry(90, 90, 40, 40);
    geometry.rotateX(-Math.PI / 2);
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, realHeight(p.getX(i), p.getZ(i)));
    p.needsUpdate = true;
    geometry.computeVertexNormals();
    real = new THREE.Mesh(geometry, stone);
    real.visible = false;
    real.receiveShadow = true;
    scene.add(real);
  }
  scene.updateMatrixWorld(true);
  const rays = new THREE.Raycaster();
  const rayOrigin = new THREE.Vector3(), down = new THREE.Vector3(0, -1, 0);
  const normal = new THREE.Vector3(), normalMatrix = new THREE.Matrix3(), hits = [];
  function probe(x, z, feet, broad = false) {
    const top = broad ? 6 : feet + 0.49;
    rays.set(rayOrigin.set(x, top, z), down);
    rays.near = 0; rays.far = broad ? 16 : 1.10;
    hits.length = 0;
    if (real?.visible) rays.intersectObject(real, false, hits);
    else rays.intersectObjects(surfaces, false, hits);
    const hit = hits[0];
    if (!hit?.face) return null;
    normal.copy(hit.face.normal).applyNormalMatrix(normalMatrix.getNormalMatrix(hit.object.matrixWorld));
    return { y: hit.point.y, nx: normal.x, ny: normal.y, nz: normal.z };
  }

  let time = 0, pathZ = 1.64, direction = 1, yaw = 0, orbit = 0.52, elevation = 0.20, zoom = 4.27;
  let jump = -1;
  const speeds = { idle: 0, walk: 1.36, run: 3.72, sprint: 6, turn: 0, sit: 0 };
  const resize = new ResizeObserver(() => {
    camera.aspect = stage.clientWidth / Math.max(1, stage.clientHeight);
    camera.updateProjectionMatrix();
    renderer.setSize(stage.clientWidth, stage.clientHeight, false);
  });
  resize.observe(stage);
  $('surface').addEventListener('change', () => { pathZ = 1.64; direction = 1; });
  $('jump').addEventListener('click', () => { jump = 0; });
  $('wave').addEventListener('click', () => character.emote('wave'));
  $('point').addEventListener('click', () => character.emote('point'));
  const canvas = renderer.domElement;
  let pointer = null;
  canvas.addEventListener('pointerdown', event => {
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
  });
  canvas.addEventListener('pointermove', event => {
    if (event.pointerId !== pointer) return;
    orbit -= event.movementX * 0.009;
    elevation = clamp(elevation + event.movementY * 0.007, -0.15, 1.10);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(name, () => { pointer = null; });
  }
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    zoom = clamp(zoom * Math.exp(event.deltaY * 0.001), 2.25, 10);
  }, { passive: false });

  function frame(dt) {
    time += dt;
    character.object.visible = !street;
    if (street) {
      demo.visible = true;
      bench.visible = false;
      if (real) real.visible = false;
      const zoomStreet = zoom * 1.18;
      camera.position.set(Math.sin(orbit) * Math.cos(elevation) * zoomStreet,
        0.9 + Math.sin(elevation) * zoomStreet, -Math.cos(orbit) * Math.cos(elevation) * zoomStreet);
      camera.lookAt(0, 0.9, 0);
      street.props?.update(time, 0.34, 0.23);
      let triangles = street.props?.triangles ?? 0;
      for (let i = 0; i < street.actors.length; i++) {
        const actor = street.actors[i];
        actor.update(dt, { sit: street.definition.members[i].sit, activity: street.definition.activity, activitySeed: i * 29 },
          { lod: $('detail').value, distance: zoomStreet, camera: camera.position });
        triangles += actor.renderCost.triangles;
      }
      renderer.render(scene, camera);
      const text = `${street.actors.length} characters · ${triangles.toLocaleString('en')} tris`;
      if (status.textContent !== text) status.textContent = text;
      return;
    }
    const surface = $('surface').value;
    const movement = $('movement').value;
    demo.visible = surface !== 'lisbon';
    if (real) real.visible = !demo.visible;
    const x = surface === 'slope' ? -2.05 : surface === 'stairs' ? 2.05 : 0;
    const speed = speeds[movement];
    const walkSpeed = surface === 'stairs' ? Math.min(speed, 2.1) : speed;
    pathZ -= direction * dt * walkSpeed;
    if (pathZ < -2.3 || pathZ > 1.7) {
      pathZ = clamp(pathZ, -2.3, 1.7);
      direction *= -1;
    }
    const ground = probe(x, pathZ, 0, true)?.y ?? 0;
    if (movement === 'turn') yaw += dt * 1.95;
    else {
      const desiredYaw = direction > 0 ? 0 : Math.PI;
      const diff = desiredYaw - yaw;
      yaw += Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-dt * 13));
    }
    bench.visible = movement === 'sit';
    bench.position.set(x, ground, pathZ);
    bench.rotation.y = yaw;
    if (jump >= 0) jump += dt;
    const air = jump >= 0 ? Math.max(0, 4.25 * jump - 5.2 * jump * jump) : 0;
    const verticalSpeed = jump >= 0 ? 4.25 - 10.4 * jump : 0;
    if (jump > 0.83) jump = -1;
    character.object.position.set(x, ground + air, pathZ);
    character.object.rotation.y = yaw;
    const target = ground + Math.max(0.94, character.height * 0.55) + air * 0.50;
    const cx = Math.sin(orbit) * Math.cos(elevation) * zoom;
    const cz = -Math.cos(orbit) * Math.cos(elevation) * zoom;
    camera.position.set(x + cx, target + Math.sin(elevation) * zoom, pathZ + cz);
    camera.lookAt(x, target, pathZ);
    const look = $('look').checked ? [cx * Math.cos(yaw) - cz * Math.sin(yaw),
      camera.position.y - ground - air - character.height * 0.92,
      cx * Math.sin(yaw) + cz * Math.cos(yaw)] : undefined;
    character.update(dt, { speed: walkSpeed, grounded: air <= 0, verticalSpeed, sit: movement === 'sit' && air <= 0,
      turn: movement === 'turn' ? 1.95 : 0, look }, {
      lod: $('detail').value, distance: zoom, camera: camera.position, quality: 'ultra',
      probe: $('ik').checked ? probe : undefined,
    });
    renderer.render(scene, camera);
    const mesh = character.object.children[0];
    const triangles = mesh?.isSprite ? 2 : (mesh?.geometry.index.count ?? 0) / 3;
    const text = `${character.animation} · ${triangles.toLocaleString('en')} tris${tileMessage}`;
    if (status.textContent !== text) status.textContent = text;
  }

  if (selftest) {
    if (THREE.REVISION !== '170') throw new Error(`Expected Three.js r170, received r${THREE.REVISION}`);
    const stair = probe(2.05, -0.22, 0, true), inclineHit = probe(-2.05, 0.42, 0, true);
    if (!stair || stair.y < 0.5 || !inclineHit || Math.abs(inclineHit.nz) < 0.18) {
      throw new Error('Preview stairs or slope failed ray contact');
    }
    $('movement').value = 'walk';
    for (const surface of ['flat', 'slope', 'stairs']) {
      $('surface').value = surface;
      for (const lod of ['near', 'mid', 'far']) {
        $('detail').value = lod;
        for (let i = 0; i < 6; i++) frame(1 / 60);
        const mesh = character.object.children[0];
        let drewCharacter = false;
        if (mesh) mesh.onAfterRender = () => { drewCharacter = true; };
        frame(1 / 60);
        if (character.lod !== lod || (lod === 'far' ? !mesh.isSprite : !mesh.isSkinnedMesh) ||
          !drewCharacter) throw new Error(`Preview failed on ${surface} at ${lod}`);
      }
    }
    for (const { value: role } of $('encounter').options) {
      if (!role) continue;
      setStreet(role);
      $('detail').value = 'near';
      frame(1 / 60);
      let draws = 0;
      for (const actor of street.actors) actor.object.children[0].onAfterRender = () => { draws++; };
      for (const child of street.props?.object.children ?? []) child.onAfterRender = () => { draws++; };
      frame(1 / 60);
      if (draws < street.actors.length + (street.props?.draws ?? 0)) throw new Error(`No render for street scene: ${role}`);
      $('detail').value = 'far';
      frame(1 / 60);
      if (street.actors.some(actor => actor.lod !== 'far')) throw new Error(`No impostor for street scene: ${role}`);
    }
    setStreet('');
    if (shaderErrors.length) throw new Error('WebGL shader compilation failed');
    $('surface').value = 'slope';
    $('detail').value = 'near';
    console.log('SELFTEST OK');
  }
  let previous = performance.now(), handle;
  function animate(now) {
    frame(clamp((now - previous) / 1000, 0, 0.05));
    previous = now;
    handle = requestAnimationFrame(animate);
  }
  handle = requestAnimationFrame(animate);
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    cancelAnimationFrame(handle);
    resize.disconnect();
    setStreet('');
    creator.dispose();
    character.dispose();
    const materials = new Set();
    scene.traverse(object => {
      object.geometry?.dispose();
      if (object.material) materials.add(object.material);
    });
    for (const material of materials) material.dispose();
    sun.shadow.dispose();
    renderer.dispose();
  });
}

preview().catch(error => {
  $('status').textContent = selftest ? 'SELFTEST FAILED' : 'Preview unavailable';
  console.error(selftest ? 'SELFTEST FAILED' : 'Character preview unavailable', error);
});
