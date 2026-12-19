export function createCapture(THREE) {
  const mirrored = new THREE.PerspectiveCamera();
  const up = new THREE.Vector3(0, 1, 0), normal = new THREE.Vector3(0, 1, 0);
  const eye = new THREE.Vector3(), look = new THREE.Vector3(), coplanar = new THREE.Vector3();
  const plane = new THREE.Plane(), clip = new THREE.Vector4(), farCorner = new THREE.Vector4();
  let busy = false;
  return {
    get busy() { return busy; },
    mirror(camera, height, matrix) {
      camera.getWorldPosition(eye);
      if (!camera.isPerspectiveCamera || eye.y - height < 0.035) return null;
      eye.y = 2 * height - eye.y;
      camera.getWorldDirection(look).reflect(normal).add(eye);
      mirrored.position.copy(eye);
      mirrored.up.copy(up).transformDirection(camera.matrixWorld).reflect(normal);
      mirrored.lookAt(look);
      mirrored.layers.mask = camera.layers.mask;
      mirrored.near = camera.near;
      mirrored.far = camera.far;
      mirrored.updateMatrixWorld(true);
      mirrored.projectionMatrix.copy(camera.projectionMatrix);
      matrix.multiplyMatrices(mirrored.projectionMatrix, mirrored.matrixWorldInverse);
      coplanar.set(0, height - 0.025, 0);
      plane.setFromNormalAndCoplanarPoint(normal, coplanar).applyMatrix4(mirrored.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const elements = mirrored.projectionMatrix.elements;
      farCorner.set(Math.sign(clip.x), Math.sign(clip.y), 1, 1).applyMatrix4(camera.projectionMatrixInverse);
      const dot = clip.dot(farCorner);
      if (Math.abs(dot) < 1e-6) return null;
      clip.multiplyScalar(2 / dot);
      elements[2] = clip.x;
      elements[6] = clip.y;
      elements[10] = clip.z + 1;
      elements[14] = clip.w;
      mirrored.projectionMatrixInverse.copy(mirrored.projectionMatrix).invert();
      return mirrored;
    },
    render(renderer, target, scene, camera, hidden) {
      if (busy) return;
      busy = true;
      const oldTarget = renderer.getRenderTarget();
      const oldFace = renderer.getActiveCubeFace(), oldMip = renderer.getActiveMipmapLevel();
      const viewport = renderer.getCurrentViewport(new THREE.Vector4());
      const xr = renderer.xr.enabled;
      const shadow = renderer.shadowMap.autoUpdate, shadowNeeds = renderer.shadowMap.needsUpdate;
      const visible = hidden.map(object => object.visible);
      try {
        for (const object of hidden) object.visible = false;
        renderer.xr.enabled = false;
        renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
        renderer.setRenderTarget(target);
        renderer.state.buffers.depth.setMask(true);
        if (!renderer.autoClear) renderer.clear();
        renderer.render(scene, camera);
      } finally {
        renderer.setRenderTarget(oldTarget, oldFace, oldMip);
        renderer.state.viewport(viewport);
        renderer.xr.enabled = xr;
        renderer.shadowMap.autoUpdate = shadow;
        renderer.shadowMap.needsUpdate = shadowNeeds;
        hidden.forEach((object, i) => { object.visible = visible[i]; });
        busy = false;
      }
    },
  };
}
