import { importPlugin, PLUGIN_IDS } from '../plugins.js';

export function createUniforms(THREE) {
  const values = {
    uTime: 0, uNight: 0,
    uSunDir: new THREE.Vector3(0, 1, 0), uSunColor: new THREE.Color(0xffffff), uSunIntensity: 2,
    uMoonDir: new THREE.Vector3(0, -1, 0), uSkyAmbient: new THREE.Vector3(0.55, 0.63, 0.72),
    uFogColor: new THREE.Color(0xb9cbd3), uFogDensity: 0.000054,
    uWetness: 0, uCloudCover: 0, uWindDir: new THREE.Vector2(0, 1), uWindSpeed: 0, uSeason: 0,
    tTransmittance: null, tSkyView: null, tAerialPerspective: null, tCloudShadow: null,
    uCloudShadowMatrix: new THREE.Matrix4(),
    // Made here, before any material: building glass takes these two when its materials are built, which is
    // before the sky module that fills them has loaded (see sky/street-probe.js).
    tStreetProbe: null, uStreetProbe: new THREE.Vector4(),
  };
  return Object.fromEntries(Object.entries(values).map(([name, value]) => [name, { value }]));
}

export function createMaterialRegistry() {
  const materials = new Map(), models = new Map();
  function register(entries, key, value) {
    if (typeof key !== 'string' || !key || !value) throw new TypeError('Invalid tile asset');
    if (entries.has(key) && entries.get(key) !== value) throw new Error(`Tile asset already registered: ${key}`);
    entries.set(key, value);
    return () => { if (entries.get(key) === value) entries.delete(key); };
  }
  return {
    register: (key, material) => register(materials, key, material),
    get: key => materials.get(key),
    registerModel: (key, model) => register(models, key, model),
    getModel: key => models.get(key),
    checkpoint() {
      const savedMaterials = new Map(materials), savedModels = new Map(models);
      return () => {
        materials.clear();
        models.clear();
        for (const [key, value] of savedMaterials) materials.set(key, value);
        for (const [key, value] of savedModels) models.set(key, value);
      };
    },
  };
}

export async function loadPlugins(ctx, {
  ids = PLUGIN_IDS, importer = importPlugin, warn = console.warn,
} = {}) {
  const warned = new Set(), active = new Map(), visible = new Set();
  const warnOnce = (id, phase, error) => {
    if (warned.has(id)) return;
    warned.add(id);
    warn(`Plugin ${id} (${phase}):`, error);
  };
  const imported = await Promise.all(ids.map(async id => {
    try {
      const { default: plugin } = await importer(id);
      if (plugin?.id !== id || !Number.isFinite(plugin.order)) throw new TypeError('Invalid plugin id or order');
      return plugin;
    } catch (error) {
      warnOnce(id, 'load', error);
      return null;
    }
  }));
  const candidates = imported.filter(Boolean).sort((a, b) => a.order - b.order);

  function disposePlugin(plugin) {
    try { plugin.dispose?.(); } catch (error) { warnOnce(plugin.id, 'dispose', error); }
  }

  for (const plugin of candidates) {
    if (active.has(plugin.id)) continue;
    const services = { ...ctx.services };
    const restoreAssets = services.materials.checkpoint();
    const scene = ctx.scene;
    const objects = new Set(scene?.children);
    const { fog, environment, background } = scene ?? {};
    const uniforms = Object.entries(ctx.uniforms ?? {}).map(([key, uniform]) => {
      const value = uniform.value;
      const copy = value?.isColor || value?.isVector2 || value?.isVector3 || value?.isMatrix4 ? value.clone() : null;
      return { key, uniform, value, copy };
    });
    try {
      await plugin.init?.(ctx);
      active.set(plugin.id, plugin);
    } catch (error) {
      warnOnce(plugin.id, 'init', error);
      disposePlugin(plugin);
      restoreAssets();
      for (const key of Object.keys(ctx.services)) delete ctx.services[key];
      Object.assign(ctx.services, services);
      if (scene) {
        for (const child of [...scene.children]) if (!objects.has(child)) scene.remove(child);
        Object.assign(scene, { fog, environment, background });
      }
      for (const { key, uniform, value, copy } of uniforms) {
        if (copy) value.copy(copy);
        uniform.value = value;
        ctx.uniforms[key] = uniform;
      }
    }
  }

  function call(plugin, method, ...args) {
    const started = ctx.profile?.mark();
    let hook;
    try {
      hook = plugin[method];
      return hook?.apply(plugin, args);
    } catch (error) {
      warnOnce(plugin.id, method, error);
      active.delete(plugin.id);
      for (const key of visible) {
        try { plugin.onTileRemoved?.(key); } catch { /* Continue releasing tiles. */ }
      }
      disposePlugin(plugin);
      return undefined;
    } finally {
      if (hook && started !== undefined) ctx.profile.record(`plugin.${plugin.id}.${method}`, started);
    }
  }

  return {
    get plugins() { return [...active.values()]; },
    has: id => active.has(id),
    onTileAdded(key, group, payload) {
      if (visible.has(key)) return;
      visible.add(key);
      for (const plugin of active.values()) call(plugin, 'onTileAdded', key, group, payload);
    },
    onTileRemoved(key) {
      if (!visible.delete(key)) return;
      for (const plugin of active.values()) call(plugin, 'onTileRemoved', key);
    },
    update(dt) {
      for (const plugin of active.values()) call(plugin, 'update', dt, ctx);
    },
    render() {
      const plugin = active.get('render');
      return plugin ? call(plugin, 'render', ctx) === true : false;
    },
    async selftest() {
      const results = [];
      for (const plugin of [...active.values()]) {
        if (typeof plugin.selftest !== 'function') {
          results.push({ id: plugin.id, status: 'skip' });
          continue;
        }
        try {
          const result = await plugin.selftest(ctx);
          results.push({ id: plugin.id, status: result === false || result?.ok === false ? 'fail' : 'pass', result });
        } catch (error) {
          results.push({ id: plugin.id, status: 'fail', error: error?.message ?? String(error) });
        }
      }
      return { ok: results.every(result => result.status !== 'fail'), results };
    },
    dispose() {
      for (const key of visible) this.onTileRemoved(key);
      for (const plugin of [...active.values()].reverse()) disposePlugin(plugin);
      active.clear();
    },
  };
}

export function drawFrame(ctx, plugins) {
  if (!plugins.render()) ctx.renderer.render(ctx.scene, ctx.services?.render?.photo?.camera ?? ctx.camera);
}
