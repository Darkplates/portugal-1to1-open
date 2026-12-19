import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createRenderPlugin } from './plugin.js';
import { DEFAULT_PASSES, PRESETS } from './settings.js';

const byId = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
const PASS_LABELS = {
  shadows: 'Cascaded shadows', ao: 'SSAO', contact: 'Contact shadows', aa: 'Anti-aliasing',
  bloom: 'Bloom', exposure: 'Auto exposure', toneMapping: 'Tone mapping', grade: 'Luz de Lisboa',
  vignette: 'Vignette', sharpen: 'Sharpening', chromatic: 'Chromatic aberration (photo)',
  dof: 'Bokeh (photo)', shafts: 'Light shafts', reflections: 'Reflections (SSR)',
};

function cityBlock(scene) {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const materials = new Map();
  function cube(color, x, y, z, w, h, d, { cast = true, emissive = 0 } = {}) {
    const key = `${color}/${emissive}`;
    if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({
      color, roughness: 0.79, emissive: emissive ? color : 0, emissiveIntensity: emissive,
    }));
    const mesh = new THREE.Mesh(box, materials.get(key));
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  cube(0x9b8e79, 0, -0.5, 0, 900, 1, 900, { cast: false });
  cube(0x5e5954, 0, 0.022, 10, 290, 0.04, 13, { cast: false });
  cube(0x5e5954, 7, 0.024, -35, 10, 0.04, 300, { cast: false });
  const facadeColors = [0xf3d7ab, 0xd89069, 0xf0e3c9, 0xb4bdad, 0xd6ac91, 0xcbb981];
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 10; column++) {
      if ((column === 4 || column === 5) && row === 0) continue;
      const x = (column - 4.5) * 9.2, z = -row * 24 - 5;
      const height = 11 + (column * 7 + row * 3) % 10;
      cube(facadeColors[(column + row * 2) % facadeColors.length], x, height / 2, z, 9.1, height, 12);
      cube(0xeee0bf, x, height - 0.25, z, 9.45, 0.42, 12.35);
      for (const sign of [-1, 1]) {
        const roof = cube(0xac573d, x, height + 1.15, z + sign * 2.92, 9.45, 0.22, 6.46);
        roof.rotation.x = sign * 0.31;
      }
      cube(0xd0a188, x + 2.4, height + 2.1, z - 1.5, 0.65, 2.25, 0.75);
      for (let floor = 0; floor < Math.floor(height / 3.25); floor++) {
        for (let bay = -1; bay <= 1; bay++) {
          const xx = x + bay * 2.5;
          const yy = 2.05 + floor * 3.0;
          const zz = z + 6.04;
          cube(0xefe7d2, xx, yy, zz, 1.45, 2.13, 0.16, { cast: false });
          const lit = floor === 0 && (column + bay + row) % 5 === 0;
          cube(lit ? 0xffc679 : 0x283a41, xx, yy, zz + 0.105, 1.13, 1.8, 0.08,
            { cast: false, emissive: lit ? 3.2 : 0 });
          cube(0x665848, xx, yy - 1.04, zz + 0.13, 1.58, 0.15, floor % 2 ? 0.76 : 0.25, { cast: false });
        }
      }
    }
  }
  cube(0xe4dec7, 0, 0.065, 27, 24, 0.12, 16, { cast: false });
  cube(0xb4a995, 0, 0.75, 27, 4.2, 1.5, 4.2);
  cube(0xd1c4a8, 0, 2.05, 27, 2.4, 1.2, 2.4);
  const tree = new THREE.IcosahedronGeometry(1, 2);
  const leaves = new THREE.MeshStandardMaterial({ color: 0x496b41, roughness: 0.92 });
  for (let x = -39; x <= 39; x += 13) {
    cube(0x6a4832, x, 1.6, 18, 0.38, 3.2, 0.38);
    const crown = new THREE.Mesh(tree, leaves);
    crown.position.set(x, 4.6, 18);
    crown.scale.set(2.2, 2.55, 2.2);
    crown.castShadow = crown.receiveShadow = true;
    scene.add(crown);
  }
}

async function lisbonTiles(ctx) {
  const [{ decodeTile }, { buildBuildings }, ground, { createTileAdapter }, { project }] = await Promise.all([
    import('../../shared/tilecodec.js'), import('../buildings/build.js'), import('../ground/build.js'),
    import('../engine/render.js'), import('../../shared/geo.js'),
  ]);
  const [e, n] = project(0, -9.1432, 38.7107);
  ctx.origin.e = e;
  ctx.origin.n = n;
  const origin = { local: (x, y) => [x - e, 0, n - y] };
  const adapter = await createTileAdapter(ctx, true);
  const tiles = [[-172, -207], [-171, -207], [-172, -206], [-171, -206]];
  const results = await Promise.all(tiles.map(async ([x, y]) => {
    const response = await fetch(`/tiles/0/0/${x}/${y}.bin`);
    if (!response.ok) return null;
    const tile = decodeTile(await response.arrayBuffer());
    const opts = { detail: 1, level: 0 };
    const terrain = ground.buildTerrain(tile, opts);
    const payload = {
      ...tile, key: `0/0/${x}/${y}`,
      meshes: [...terrain.meshes, ...buildBuildings(tile, opts),
        ...ground.buildRoads(tile, opts), ...ground.buildAreas(tile, opts), ...ground.buildWater(tile, opts)],
    };
    adapter.mount(payload, origin);
    adapter.show(payload, true);
    return payload;
  }));
  const loaded = results.filter(Boolean);
  if (!loaded.length) throw new Error('No Lisbon tiles. Start the server with --tiles data/tiles-lisbon-flat.');
  byId('preview-title').textContent = 'Baixa–Chiado · Render preview';
  byId('controls').textContent += ' · © OpenStreetMap contributors (ODbL) · Copernicus DEM';
  return () => { loaded.forEach(tile => adapter.dispose(tile)); adapter.close(); };
}

function previewShafts(renderer, direction) {
  const scene = new THREE.Scene();
  const camera = new THREE.Camera();
  const sun = new THREE.Vector3();
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { tDepth: { value: null }, uSun: { value: new THREE.Vector2() } },
    vertexShader: `
      varying vec2 uv0;
      void main() { uv0 = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      varying vec2 uv0;
      uniform sampler2D tDepth;
      uniform vec2 uSun;
      void main() {
        vec2 delta = uSun - uv0;
        float visibility = 0.0;
        for (int i = 0; i < 12; i++) {
          vec2 uv = uv0 + delta * (float(i) / 12.0);
          visibility += step(0.999999, texture2D(tDepth, uv).r);
        }
        float beam = exp(-3.5 * length(delta)) * visibility / 12.0;
        gl_FragColor = vec4(vec3(1.0, 0.62, 0.29) * beam, 1.0);
      }`,
  });
  const screen = new THREE.Mesh(geometry, material);
  screen.frustumCulled = false;
  scene.add(screen);
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  return {
    render({ depth, camera: view, width, height }) {
      sun.setFromMatrixPosition(view.matrixWorld).addScaledVector(direction, 2_000).project(view);
      if (sun.z > 1 || Math.abs(sun.x) > 1.35 || Math.abs(sun.y) > 1.35) return null;
      target.setSize(Math.max(1, width >> 2), Math.max(1, height >> 2));
      material.uniforms.tDepth.value = depth;
      material.uniforms.uSun.value.set(sun.x * 0.5 + 0.5, sun.y * 0.5 + 0.5);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      return { texture: target.texture, strength: 0.22 };
    },
    dispose() { target.dispose(); material.dispose(); geometry.dispose(); },
  };
}

async function main() {
  const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance', antialias: false });
  const errors = [];
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    const log = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)]
      .filter(Boolean).join('\n');
    errors.push(log);
    console.error(log);
  };
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  const skyColor = new THREE.Color(0x9dbbd2).multiplyScalar(1.45);
  scene.background = skyColor;
  scene.fog = new THREE.FogExp2(new THREE.Color(0xb8c9d2), 0.0015);
  const camera = new THREE.PerspectiveCamera(54, 1, 0.15, 1800);
  const events = new EventTarget();
  const settings = { quality: 'high', renderScale: 1, date: new Date('2026-06-21T18:00:00Z'), timeScale: 1 };
  const sun = new THREE.DirectionalLight(0xffe6be, 3.6);
  sun.position.set(-68, 34, -85);
  sun.castShadow = true;
  scene.add(sun, sun.target, new THREE.HemisphereLight(0xb3d2ee, 0xa97755, 0.95));
  const lightDirection = sun.position.clone().normalize();
  const ctx = { THREE, renderer, scene, camera, settings, events, origin: { e: 0, n: 0 },
    services: { sky: { sun } }, uniforms: { uSunDir: { value: lightDirection },
      uTime: { value: 0 }, uNight: { value: 0 }, uFogColor: { value: scene.fog.color },
      uFogDensity: { value: scene.fog.density } } };
  const real = params.get('tiles') === '1';
  let releaseTiles;
  if (real) releaseTiles = await lisbonTiles(ctx);
  else cityBlock(scene);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxDistance = real ? 680 : 190;
  controls.maxPolarAngle = Math.PI * 0.49;
  camera.position.set(...(real ? [35, 38, 44] : [46, 26, 73]));
  controls.target.set(...(real ? [4, 5, -12] : [0, 7, -8]));
  controls.update();
  const resize = () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / Math.max(1, innerHeight);
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();
  const plugin = createRenderPlugin();
  await plugin.init(ctx);
  const service = ctx.services.render;
  const shafts = service.hdr ? previewShafts(renderer, lightDirection) : null;
  if (shafts) service.setLightShafts(shafts.render);
  else byId('status').textContent = 'This WebGL context cannot render to HalfFloat targets.';
  events.addEventListener('photomodechange', event => { controls.enabled = !event.detail.active; });
  byId('photo').disabled = !service.photo;
  byId('photo').onclick = () => service.photo?.setActive(!service.photo.active);
  function setQuality(quality) {
    settings.quality = quality;
    settings.renderScale = PRESETS[quality].scale;
    events.dispatchEvent(new Event('qualitychange'));
  }
  byId('quality').onchange = event => setQuality(event.target.value);
  byId('tone').onchange = event => service.setToneMapping(event.target.value);
  for (const [name, title] of Object.entries(PASS_LABELS)) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = DEFAULT_PASSES[name];
    input.onchange = () => service.setPass(name, input.checked);
    label.append(input, title);
    byId('passes').append(label);
  }
  window.addEventListener('keydown', event => {
    if (event.code === 'F3') { event.preventDefault(); byId('debug').open = !byId('debug').open; }
  });
  function draw(dt) {
    if (controls.enabled) controls.update(dt);
    ctx.uniforms.uTime.value += dt;
    plugin.update(dt);
    if (!plugin.render(ctx)) renderer.render(scene, camera);
  }

  if (params.get('selftest') === '1') {
    if (!service.hdr) throw new Error('HalfFloat render targets unavailable');
    const gl = renderer.getContext();
    service.setPass('contact', true);
    for (const quality of Object.keys(PRESETS)) {
      setQuality(quality);
      const expected = ['Cascaded shadows', 'HDR scene', 'Auto exposure', 'Bloom downsample',
        'Display transform', quality === 'ultra' ? 'TAA' : 'SMAA'];
      if (quality !== 'low') expected.push('SSAO + contact', 'Occlusion resolve');
      for (let i = 0; i < 60; i++) {
        draw(1 / 60);
        const { gpuSupported, passes } = service.timings();
        const visible = expected.every(name => passes.some(pass => pass.name === name));
        if (visible && i >= 3 && (!gpuSupported || passes.every(pass => pass.samples >= 6))) break;
        await frame();
      }
      const timings = service.timings();
      const names = timings.passes.map(pass => pass.name);
      if (!expected.every(name => names.includes(name))) throw new Error(`${quality}: missing pass (${names})`);
      if (gl.getError() !== gl.NO_ERROR || errors.length) throw new Error(`${quality}: WebGL error`);
      console.table(timings.passes.map(pass => ({ quality, ...pass })));
    }
    service.setToneMapping('aces');
    service.photo.setActive(true);
    service.photo.setOptions({ aperture: 2.4, focusDistance: 13, filter: 'atlantic' });
    const png = new Uint8Array(await (await service.photo.capture()).arrayBuffer());
    if (png.length < 1_000 || png.slice(0, 8).join() !== '137,80,78,71,13,10,26,10' ||
        !service.timings().passes.some(pass => pass.name === 'Bokeh depth of field') || errors.length ||
        gl.getError() !== gl.NO_ERROR) throw new Error('Photo pipeline or PNG failed');
    service.photo.setActive(false);
    setQuality(byId('quality').value);
    service.setToneMapping(byId('tone').value);
    service.setPass('contact', false);
    console.log('SELFTEST OK', service.timings());
    byId('status').textContent = 'SELFTEST OK';
  }
  let previous;
  renderer.setAnimationLoop(time => {
    draw(previous === undefined ? 1 / 60 : Math.min(0.05, (time - previous) / 1000));
    previous = time;
  });
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    renderer.setAnimationLoop(null);
    plugin.dispose();
    shafts?.dispose();
    controls.dispose();
    releaseTiles?.();
    renderer.dispose();
  });
}

main().catch(error => {
  byId('status').textContent = error.message;
  console.error('Render preview:', error);
});
