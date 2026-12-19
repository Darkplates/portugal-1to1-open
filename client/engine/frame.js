// The tile root's visibility represents streaming outside the render call.
// Each render pass can suppress roots temporarily without notifying plugins.
export function hideTileNodes(tiles, intersects, shadow = false) {
  const hidden = [];
  for (const tile of tiles) {
    if (!tile.node.visible || (!(shadow && tile.level !== 0) && intersects(tile))) continue;
    tile.node.visible = false;
    hidden.push(tile.node);
  }
  return {
    restore() { for (const node of hidden) node.visible = true; },
    apply() { for (const node of hidden) node.visible = false; },
  };
}

function counts() { return { draws: 0, tris: 0 }; }

function add(target, draws, tris) {
  target.draws += draws;
  target.tris += tris;
}

function prefixOf(object, material, pass) {
  const name = object?.name;
  const key = object?.userData?.meshKey || (name?.includes('.') ? name : undefined) ||
    object?.material?.name || name || material?.name;
  return key ? key.split(/[. /]/, 1)[0] : pass === 'Post' || pass === 'SSAO' ? 'render' : 'scene';
}

function tileKeyOf(object) {
  for (let node = object; node; node = node.parent) {
    const key = node.userData?.tileKey;
    if (key !== undefined) return key;
  }
}

// watchedTiles() returns a set of tile keys, or nothing. Draws of those tiles that the program gate
// withholds are counted in the frame's withheldNear, and those it draws with a stand-in in standInNear.
export function createFrameRenderer({ THREE, renderer, scene, profile, services }, visibleTiles, { watchedTiles } = {}) {
  const projection = new THREE.Matrix4(), frustum = new THREE.Frustum(), bounds = new THREE.Box3();
  const shadowViews = [], singleView = [];
  const keep = () => null;

  function cull(camera, shadow, shadowFrustums) {
    if (!shadowFrustums) {
      camera.updateWorldMatrix(true, false);
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projection, camera.coordinateSystem);
    }
    return hideTileNodes(visibleTiles(), tile => {
      const box = tile.worldRenderBounds ?? tile.renderBounds;
      if (!box || box.isEmpty()) return true;
      const worldBox = tile.worldRenderBounds ?? bounds.copy(box).translate(tile.node.position);
      if (!shadowFrustums) return frustum.intersectsBox(worldBox);
      for (const view of shadowFrustums) if (view.intersectsBox(worldBox)) return true;
      return false;
    }, shadow);
  }

  return function renderFrame(draw, detailed = false) {
    const { info, shadowMap, render, renderBufferDirect } = renderer;
    const renderShadows = shadowMap.render;
    const autoReset = info.autoReset;
    const passes = {}, byPrefix = Object.create(null), total = counts();
    const compiler = services?.programs;
    let activePass, mask, nestedMs = 0, worldPass, depthPass;
    const watched = compiler ? watchedTiles?.() : undefined;
    let withheldNear = 0, standInNear = 0;
    const watches = object => Boolean(watched?.size) && watched.has(tileKeyOf(object));

    function flush() {
      if (!activePass) return;
      const { calls, triangles } = info.render;
      add(passes[activePass], calls, triangles);
      add(total, calls, triangles);
    }

    function pass(name, drawPass, hide = keep) {
      flush();
      const previousPass = activePass, previousMask = mask;
      const previousNestedMs = nestedMs;
      const started = profile?.mark();
      previousMask?.restore();
      activePass = name;
      nestedMs = 0;
      passes[name] ??= { ...counts(), byPrefix: Object.create(null) };
      info.reset();
      mask = null;
      try {
        const cullStarted = profile?.mark();
        mask = hide();
        if (hide !== keep) profile?.record('render.tileCull', cullStarted);
        return drawPass();
      } finally {
        flush();
        info.reset();
        mask?.restore();
        mask = previousMask;
        mask?.apply();
        nestedMs = previousNestedMs + (profile?.record(`render.pass.${name}`, started, nestedMs) ?? 0);
        activePass = previousPass;
      }
    }

    renderer.render = function (renderScene, camera) {
      const materialName = renderScene.children[0]?.material?.name;
      const name = renderScene === scene ? activePass ? 'Auxiliary scene' : 'Main'
        : materialName === 'render.occlusion' || materialName === 'render.applyOcclusion' ? 'SSAO' : 'Post';
      return pass(name, () => {
        const previous = worldPass;
        if (compiler && renderScene === scene) worldPass = compiler.pass(scene, camera, Boolean(renderer.getRenderTarget()));
        try { return render.call(this, renderScene, camera); }
        finally { worldPass = previous; }
      },
        // A view that asks for the whole streamed scene (the street probe's cube faces) skips the tile mask: the
        // tile boxes hold the ground, not the roofs, so a face that looks up from the street would lose every wall.
        renderScene === scene && !camera.userData?.wholeScene ? () => cull(camera, false) : keep);
    };
    shadowMap.render = function (lights, shadowScene, camera) {
      if (!this.enabled || (!this.autoUpdate && !this.needsUpdate) || !lights.length) {
        return renderShadows.call(this, lights, shadowScene, camera);
      }
      const needsUpdate = this.needsUpdate;
      // The parent render list already captured its visibility. Restore the
      // full streaming set once for the whole shadow stage, including casters
      // outside the main view, then reapply the main mask.
      const mainMask = mask;
      mainMask?.restore();
      mask = null;
      try {
        for (const light of lights) {
          const shadow = light.shadow;
          if (!shadow || (!shadow.autoUpdate && !shadow.needsUpdate)) continue;
          this.needsUpdate = needsUpdate;
          const cascade = /^render\.cascade(\d+)$/.exec(light.name);
          const name = cascade ? `Shadow ${cascade[1]}` : (light.name ? `Shadow ${light.name}` : 'Shadow');
          const faceCount = shadow.getViewportCount();
          let views = singleView;
          if (shadowScene === scene) {
            if (faceCount === 1) {
              shadow.updateMatrices(light, 0);
              singleView[0] = shadow.getFrustum();
            } else {
              // A point shadow borrows and mutates one Frustum for all faces.
              views = shadowViews;
              views.length = faceCount;
              for (let face = 0; face < faceCount; face++) {
                shadow.updateMatrices(light, face);
                (views[face] ??= new THREE.Frustum()).copy(shadow.getFrustum());
              }
            }
          }
          pass(name, () => renderShadows.call(this, [light], shadowScene, camera),
            shadowScene === scene ? () => cull(shadow.camera, true, views) : keep);
        }
      } finally {
        mask = mainMask;
        mask?.apply();
        this.needsUpdate = false;
      }
    };
    if (detailed || compiler) {
      renderer.renderBufferDirect = function (camera, renderScene, geometry, material, object, group) {
        if (compiler && (renderScene === scene || renderScene == null)) {
          const pass = renderScene === scene ? worldPass :
            (depthPass ??= compiler.pass(null, camera, Boolean(renderer.getRenderTarget())));
          if (pass && !compiler.accepts(object, geometry, material, pass)) {
            // Draw with the light stand-in while the full program links.
            const standIn = material.standIn;
            if (!standIn || !compiler.accepts(object, geometry, standIn, pass)) {
              if (watches(object)) withheldNear++;
              return;
            }
            if (watches(object)) standInNear++;
            material = standIn;
          }
        }
        const { calls, triangles } = info.render;
        renderBufferDirect.call(this, camera, renderScene, geometry, material, object, group);
        if (!detailed || !activePass) return;
        const key = prefixOf(object, material, activePass);
        const draws = info.render.calls - calls, tris = info.render.triangles - triangles;
        const keys = passes[activePass].byPrefix;
        add(keys[key] ??= counts(), draws, tris);
        add(byPrefix[key] ??= counts(), draws, tris);
      };
    }
    info.autoReset = false;
    try { draw(); }
    finally {
      info.autoReset = autoReset;
      renderer.render = render;
      renderer.renderBufferDirect = renderBufferDirect;
      shadowMap.render = renderShadows;
      // Retain full-frame totals for callers inspecting renderer.info after rendering.
      info.render.calls = total.draws;
      info.render.triangles = total.tris;
    }
    return { ...total, passes, byPrefix, ...(watched && { withheldNear, standInNear }) };
  };
}
