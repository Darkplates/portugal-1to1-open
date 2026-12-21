// Mirror glass shows the far side of its street, which usually lies behind the camera and so in
// no screen buffer. The probe keeps a small cube of the real surroundings of the camera for it.
// One face is drawn per turn into a second cube, and the two cubes swap when all six are done,
// so a pane never reads a cube that is half old and half new.

export const STREET_PROBE = Object.freeze({
  size: Object.freeze({ high: 256, ultra: 512 }),
  // Frames from one face to the next while a cube is being drawn. A face draws the whole surroundings again (about
  // 900 draws in Lisbon), so a short stride is felt as a stutter on every walk.
  stride: 12,
  // Frames a finished cube is kept while the camera stays where it was drawn.
  rest: 600,
  // Metres the camera may cover in one frame and still have a cube started (about 130 km/h at 60 frames a second).
  fast: 0.6,
  // Metres the camera may move from a finished cube before the next one is started at once.
  move: 9,
  // Metres from a finished cube beyond which panes stop reading it.
  lose: 45,
});

export function probesStreet(quality) {
  return (quality === 'high' || quality === 'ultra') && globalThis.PORTUGAL_STREET_PROBE !== 0;
}

export function createStreetProbe(THREE, { size, pace = STREET_PROBE } = {}) {
  const cubes = [0, 1].map(() => new THREE.WebGLCubeRenderTarget(size, {
    type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  }));
  // The rig only lends its six face cameras; each face is drawn on its own turn.
  const rig = new THREE.CubeCamera(0.1, 1000, cubes[0]);
  // Tiles are masked per view by their ground boxes (engine/frame.js); a face needs the walls above it too.
  for (const camera of rig.children) camera.userData.wholeScene = true;
  const eye = new THREE.Vector3(), last = new THREE.Vector3(Infinity, 0, 0), centre = new THREE.Vector3(), drawn = new THREE.Vector3();
  const viewport = new THREE.Vector4();
  const state = { texture: null, x: 0, y: 0, z: 0, on: 0 };
  let back = 0, face = 6, ready = false, busy = false, faceFrame = -Infinity, doneFrame = -Infinity, faces = 0;

  function draw(renderer, scene, index) {
    const oldTarget = renderer.getRenderTarget();
    const oldFace = renderer.getActiveCubeFace(), oldMip = renderer.getActiveMipmapLevel();
    renderer.getCurrentViewport(viewport);
    const xr = renderer.xr.enabled;
    const shadow = renderer.shadowMap.autoUpdate, shadowNeeds = renderer.shadowMap.needsUpdate;
    busy = true;
    try {
      renderer.xr.enabled = false;
      // The shadow maps of the frame stay as the view fitted them.
      renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
      renderer.setRenderTarget(cubes[back], index);
      renderer.state.buffers.depth.setMask(true);
      if (!renderer.autoClear) renderer.clear();
      renderer.render(scene, rig.children[index]);
    } finally {
      renderer.setRenderTarget(oldTarget, oldFace, oldMip);
      renderer.state.viewport(viewport);
      renderer.xr.enabled = xr;
      renderer.shadowMap.autoUpdate = shadow;
      renderer.shadowMap.needsUpdate = shadowNeeds;
      busy = false;
    }
    faces++;
  }

  function begin(renderer, view) {
    centre.copy(eye);
    rig.position.copy(centre);
    rig.layers.mask = view.layers.mask;
    if (rig.coordinateSystem !== renderer.coordinateSystem) {
      rig.coordinateSystem = renderer.coordinateSystem;
      rig.updateCoordinateSystem();
    }
    for (const camera of rig.children) {
      camera.near = view.near;
      camera.far = view.far;
      camera.updateProjectionMatrix();
    }
    rig.updateMatrixWorld(true);
    face = 0;
  }

  return {
    size,
    get busy() { return busy; },
    get faces() { return faces; },
    // Called once per frame with the view the player sees. Draws at most one face.
    tick(renderer, scene, view, frame) {
      if (busy) return state;
      view.getWorldPosition(eye);
      const step = eye.distanceTo(last);
      last.copy(eye);
      if (ready && eye.distanceTo(drawn) > pace.lose) ready = false;
      // In fast flight a cube would be out of date before its sixth face: none is started.
      if (face === 6 && step <= pace.fast && (!ready || eye.distanceTo(drawn) > pace.move || frame - doneFrame >= pace.rest)) {
        begin(renderer, view);
        faceFrame = -Infinity;
      }
      if (face < 6 && frame - faceFrame >= pace.stride) {
        draw(renderer, scene, face++);
        faceFrame = frame;
        if (face === 6) {
          back = 1 - back;
          drawn.copy(centre);
          ready = eye.distanceTo(drawn) <= pace.lose;
          doneFrame = frame;
        }
      }
      state.texture = ready ? cubes[1 - back].texture : null;
      state.x = drawn.x;
      state.y = drawn.y;
      state.z = drawn.z;
      state.on = Number(ready);
      return state;
    },
    dispose() {
      for (const cube of cubes) cube.dispose();
      state.texture = null;
      state.on = 0;
      ready = false;
    },
  };
}
