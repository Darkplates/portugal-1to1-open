// three.js r170 uses different program keys for the linear world target and
// the canvas. Compile representatives against the lights of the actual pass.
const LIGHT_TYPE = ['isDirectionalLight', 'isPointLight', 'isSpotLight', 'isRectAreaLight',
  'isHemisphereLight', 'isLightProbe'];
const MAPS = ['map', 'alphaMap', 'aoMap', 'lightMap', 'bumpMap', 'normalMap', 'displacementMap',
  'emissiveMap', 'metalnessMap', 'roughnessMap', 'anisotropyMap', 'clearcoatMap', 'clearcoatNormalMap',
  'clearcoatRoughnessMap', 'iridescenceMap', 'iridescenceThicknessMap', 'sheenColorMap',
  'sheenRoughnessMap', 'specularMap', 'specularColorMap', 'specularIntensityMap', 'transmissionMap',
  'thicknessMap', 'gradientMap', 'matcap'];
const FEATURES = ['precision', 'side', 'shadowSide', 'fog', 'flatShading', 'vertexColors',
  'transparent', 'blending', 'premultipliedAlpha', 'dithering', 'toneMapped', 'alphaHash',
  'alphaToCoverage', 'forceSinglePass', 'sizeAttenuation', 'depthPacking', 'normalMapType',
  'combine', 'glslVersion', 'index0AttributeName'];
const ENABLED = ['alphaTest', 'anisotropy', 'clearcoat', 'dispersion', 'iridescence', 'sheen', 'transmission'];

function textureMode(texture) {
  return texture ? [texture.mapping, texture.image?.height, texture.isCubeTexture] : null;
}

function geometryMode(object, geometry, material) {
  const { color, tangent, uv } = geometry.attributes;
  const { position, normal, color: morphColor } = geometry.morphAttributes;
  // Twelve flags in the low bits, followed by the number of morph targets.
  const flags = Number(Boolean(object.isInstancedMesh)) |
    (Number(object.instanceColor != null) << 1) | (Number(object.morphTexture != null) << 2) |
    (Number(Boolean(object.isBatchedMesh)) << 3) | (Number(object._colorsTexture != null) << 4) |
    (Number(Boolean(object.isSkinnedMesh)) << 5) |
    (Number(Boolean(material.vertexColors && color?.itemSize === 4)) << 6) |
    (Number(Boolean(tangent && (material.normalMap || material.anisotropy > 0))) << 7) |
    (Number(Boolean(object.isPoints && uv && (material.map || material.alphaMap))) << 8) |
    (Number(Boolean(position)) << 9) | (Number(Boolean(normal)) << 10) | (Number(Boolean(morphColor)) << 11);
  return flags + 4096 * ((position ?? normal ?? morphColor)?.length ?? 0);
}

export function createProgramCompiler({ THREE, renderer, scene, camera, services }, {
  schedule = run => setTimeout(run, 0), warn = console.warn,
} = {}) {
  if (typeof renderer.compileAsync !== 'function' ||
      !renderer.extensions?.has('KHR_parallel_shader_compile')) return null;
  const target = new THREE.WebGLRenderTarget(1, 1);
  const empty = new THREE.Scene();
  let signatures = new WeakMap(), seen = new WeakMap();
  const entries = new Map(), queue = new Map();
  const inFlight = new Set(), jobs = new Set();
  const lodPasses = new WeakMap();
  let scheduled = false, closed = false, lost = false, epoch = 0;

  function pass(lightScene, view, linear, suppressShadow) {
    const source = lightScene?.isScene ? lightScene : empty;
    const lights = [], modes = [];
    function collect(object) {
      if (!object.visible || object.userData?.tileKey) return;
      if (object.isLight && object.layers.test(view.layers)) {
        const shadow = object.castShadow && object !== suppressShadow;
        modes.push([LIGHT_TYPE.findIndex(type => object[type]), Number(shadow), Number(Boolean(object.map))].join(':'));
        lights.push(Object.assign(Object.create(object), { castShadow: shadow }));
      }
      for (const child of object.children) collect(child);
    }
    collect(source);
    const { environment, fog } = source;
    const { enabled: shadowEnabled, type: shadowType } = renderer.shadowMap;
    const { toneMapping } = renderer;
    const key = JSON.stringify([linear, linear ? null : renderer.outputColorSpace,
      linear ? 0 : toneMapping, shadowEnabled, shadowType,
      fog ? Boolean(fog.isFogExp2) : null,
      textureMode(environment), modes.sort(), renderer.clippingPlanes.length, renderer.localClippingEnabled,
      renderer.state.buffers.depth.getReversed()]);
    return { key, environment, fog, lights, view, linear, shadowEnabled, shadowType, toneMapping };
  }

  function materialSignature(material) {
    let ref = signatures.get(material);
    if (ref?.version === material.version) return ref;
    const key = JSON.stringify([material.type, material.customProgramCacheKey(),
      material.vertexShader, material.fragmentShader, material.defines, material.extensions,
      textureMode(material.envMap), material.clippingPlanes?.length, material.clipIntersection,
      FEATURES.map(name => material[name]), ENABLED.map(name => material[name] > 0),
      MAPS.map(name => material[name] ? [material[name].channel, Boolean(material[name].isVideoTexture),
        material[name].isVideoTexture ? material[name].colorSpace : null] : null)]);
    ref = { version: material.version, key, passes: new Map() };
    signatures.set(material, ref);
    return ref;
  }

  function submit() {
    scheduled = false;
    if (closed || lost || !queue.size) return;
    // Limit how much GL submission can happen in one event-loop task.
    const [compilePass, items] = queue.entries().next().value;
    // A batch is ready only when all of its programs have linked, so a slow
    // program that has a stand-in goes alone and holds nothing else back.
    const batch = [items.shift()];
    while (!batch[0].solo && batch.length < 3 && items.length && !items[0].solo) batch.push(items.shift());
    if (!items.length) queue.delete(compilePass);
    const group = new THREE.Group();
    for (const { object } of batch) group.add(object);
    const context = new THREE.Scene();
    context.environment = compilePass.environment;
    context.fog = compilePass.fog;
    context.traverseVisible = visit => compilePass.lights.forEach(visit);
    const saved = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    const { enabled, type } = renderer.shadowMap;
    const { toneMapping } = renderer;
    const submittedEpoch = epoch;
    let compiled;
    try {
      renderer.shadowMap.enabled = compilePass.shadowEnabled;
      renderer.shadowMap.type = compilePass.shadowType;
      renderer.toneMapping = compilePass.toneMapping;
      renderer.setRenderTarget(compilePass.linear ? target : null);
      compiled = renderer.compileAsync(group, compilePass.view, context);
    } catch (error) {
      compiled = Promise.reject(error);
    } finally {
      renderer.setRenderTarget(saved, face, mip);
      renderer.shadowMap.enabled = enabled;
      renderer.shadowMap.type = type;
      renderer.toneMapping = toneMapping;
    }
    for (const entry of batch) inFlight.add(entry);
    const job = Promise.resolve(compiled).then(() => finish(), error => {
      if (!closed && submittedEpoch === epoch) warn('Shader program preparation:', error);
      finish(true);
    });
    jobs.add(job);
    job.finally(() => jobs.delete(job));
    function finish(failed) {
      if (!closed && !lost && submittedEpoch === epoch && !failed) {
        // r170 only polls currentProgram, including for double-sided transparent
        // materials. Wait for the back face too, then initialize reflection data
        // outside the render call that would otherwise pay onFirstUse.
        const programs = batch.flatMap(({ object }) =>
          [...(renderer.properties.get(object.material).programs?.values() ?? [])]);
        if (programs.some(program => !program.isReady())) {
          schedule(() => finish());
          return;
        }
        try {
          for (const program of programs) program.getUniforms();
        } catch (error) {
          warn('Shader program reflection:', error);
        }
      }
      for (const entry of batch) {
        inFlight.delete(entry);
        const { object } = entry;
        const material = object.material;
        // Keep only the program reference. The representative may have come
        // from a tile already evicted while the driver was linking.
        object.geometry = object.instanceColor = object.morphTexture = object._colorsTexture = null;
        material.onBeforeCompile = () => {};
        for (const slot of MAPS) if (material[slot]) material[slot] = null;
        if (material.envMap) material.envMap = null;
        if (material.uniforms) material.uniforms = {};
        if (submittedEpoch === epoch && !closed) renderer.properties.get(material).uniforms = null;
        entry.ready = true;
        entry.resolve();
        if (closed || submittedEpoch !== epoch || failed) material.dispose();
      }
    }
    dispatch();
  }

  function dispatch() {
    if (!scheduled && queue.size && !lost && !closed) {
      scheduled = true;
      schedule(submit);
    }
  }

  function getVariant(object, geometry, material, compilePass, mode) {
    const signature = materialSignature(material);
    let variants = signature.passes.get(compilePass.key);
    if (!variants) signature.passes.set(compilePass.key, variants = new Map());
    const known = variants.get(mode);
    if (known) return known;
    const key = JSON.stringify([signature.key, mode, compilePass.key]);
    let entry = entries.get(key);
    if (!entry) {
      const alias = material.clone();
      const callback = material.onBeforeCompile;
      const cacheKey = material.customProgramCacheKey();
      alias.onBeforeCompile = (shader, gl) => callback.call(material, shader, gl);
      alias.customProgramCacheKey = () => cacheKey;
      const sample = Object.assign(new THREE.Object3D(), {
        geometry, material: alias, isMesh: object.isMesh, isLine: object.isLine,
        isSprite: object.isSprite, isPoints: object.isPoints, isSkinnedMesh: object.isSkinnedMesh,
        isInstancedMesh: object.isInstancedMesh, instanceColor: object.instanceColor, morphTexture: object.morphTexture,
        isBatchedMesh: object.isBatchedMesh, _colorsTexture: object._colorsTexture ?? null,
      });
      entry = { object: sample, ready: false, solo: Boolean(material.standIn) };
      entry.promise = new Promise(resolve => { entry.resolve = resolve; });
      entries.set(key, entry);
      if (!queue.has(compilePass)) queue.set(compilePass, []);
      queue.get(compilePass).push(entry);
      dispatch();
    }
    variants.set(mode, entry);
    return entry;
  }

  function getEntry(object, geometry, material, compilePass) {
    if (closed || lost || !geometry) return undefined;
    let refs = seen.get(object);
    if (!refs) seen.set(object, refs = new WeakMap());
    let ref = refs.get(material);
    const colored = object.instanceColor != null;
    if (!ref || ref.version !== material.version || ref.geometry !== geometry || ref.colored !== colored) {
      ref = { version: material.version, geometry, colored,
        mode: geometryMode(object, geometry, material), passes: new Map() };
      refs.set(material, ref);
    }
    let entry = ref.passes.get(compilePass.key);
    if (!entry) {
      entry = getVariant(object, geometry, material, compilePass, ref.mode);
      ref.passes.set(compilePass.key, entry);
    }
    return entry;
  }

  function worldPass() {
    const render = services.render;
    return pass(scene, camera, Boolean(render?.hdr), render?.compiledSun?.(camera));
  }

  function onLevelChildAdded({ target: parent, child }) {
    if (closed || lost) return;
    const isLevel = parent.isLOD && parent.levels.some(level => level.object === child);
    if (!isLevel && (parent.isLOD || child.visible === false)) return;
    for (const compilePass of lodPasses.get(parent).values()) {
      prepare(child, compilePass ?? worldPass(), !compilePass, isLevel);
    }
  }

  function prepare(root, compilePass, world = false, levelRoot = false) {
    if (closed || lost) return;
    const pending = new Set();
    function watch(object) {
      if (!object.addEventListener) return;
      let passes = lodPasses.get(object);
      if (!passes) {
        passes = new Map();
        lodPasses.set(object, passes);
        object.addEventListener('childadded', onLevelChildAdded);
      }
      passes.set(world ? null : compilePass.key, world ? null : compilePass);
    }
    function collectMaterial(object, material) {
      const { geometry } = object;
      if (!material?.visible || !geometry) return;
      // Staging needs one representative per variant. Build the per-draw
      // memo only when a mesh reaches the frame gate.
      const entry = getVariant(object, geometry, material, compilePass, geometryMode(object, geometry, material));
      if (entry.ready) return;
      // A stand-in carries the surface while the full program links, so the
      // tile only waits for the lighter of the two.
      const standIn = material.standIn;
      if (!standIn) {
        pending.add(entry.promise);
        return;
      }
      const light = getVariant(object, geometry, standIn, compilePass, geometryMode(object, geometry, standIn));
      if (!light.ready) pending.add(light.promise);
    }
    function collect(object) {
      const material = object.material;
      if (Array.isArray(material)) {
        for (const slot of material) collectMaterial(object, slot);
      } else if (material) {
        collectMaterial(object, material);
      }
      if (object.isLOD) {
        watch(object);
        for (const level of object.levels) {
          if (!level.object) continue;
          watch(level.object);
          collect(level.object);
        }
        for (const child of object.children) {
          if (child.visible !== false && !object.levels.some(level => level.object === child)) collect(child);
        }
      } else {
        for (const child of object.children) if (child.visible !== false) collect(child);
      }
    }
    // The detached staging root and LOD level roots can be hidden. All
    // other nodes keep their visibility rules, including suppressed sea.
    if (levelRoot) watch(root);
    collect(root);
    if (pending.size) return Promise.all(pending);
  }

  function reset() {
    epoch++;
    // r170's compileAsync polls renderer.properties on every tick. On
    // restoration those properties have been replaced, so let old polls exit.
    for (const entry of inFlight) {
      const properties = renderer.properties.get(entry.object.material);
      properties.currentProgram = { isReady: () => true };
    }
    for (const entry of entries.values()) {
      if (!inFlight.has(entry)) entry.object.material.dispose();
      entry.resolve();
    }
    queue.clear();
    entries.clear();
    signatures = new WeakMap();
    seen = new WeakMap();
  }
  const onLoss = () => { lost = true; };
  const onRestore = () => { reset(); lost = false; };
  renderer.domElement?.addEventListener('webglcontextlost', onLoss);
  renderer.domElement?.addEventListener('webglcontextrestored', onRestore);

  return {
    pass,
    prepare: (root, compilePass) => prepare(root, compilePass),
    get pending() {
      let total = 0;
      for (const entry of entries.values()) if (!entry.ready) total++;
      return total;
    },
    prepareWorld(root) {
      return prepare(root, worldPass(), true);
    },
    accepts(object, geometry, material, compilePass) {
      const entry = getEntry(object, geometry, material, compilePass);
      return !entry || entry.ready;
    },
    close() {
      closed = true;
      const completed = jobs.size ? Promise.allSettled(jobs) : undefined;
      reset();
      renderer.domElement?.removeEventListener('webglcontextlost', onLoss);
      renderer.domElement?.removeEventListener('webglcontextrestored', onRestore);
      target.dispose();
      return completed;
    },
  };
}
