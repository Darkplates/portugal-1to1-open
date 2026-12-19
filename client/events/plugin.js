import { EVENT, createCalendar } from './calendar.js';
import { eventQuality } from './build.js';
import { makeBalloons, makeFireworks, makeSmoke, makeSmokeMaterial } from './particles.js';
import { scenery } from './scenery.js';
import { BLOOM_AREA, FUNCHAL, JOAO_SITES, near, overlaps } from './sites.js';

// Renderer hook: W26 currently labels W08 instance batches with userData.meshKey.
export function isJacarandaBatch(mesh) {
  const key = mesh.userData?.meshKey;
  return mesh.isInstancedMesh && (key === 'prop.jacaranda' || key === 'prop.jacaranda@far');
}

export function floweringMaterial(source, explicitMask = false) {
  const material = source.clone();
  material.name = 'events.jacaranda';
  const original = source.onBeforeCompile;
  const cacheKey = source.customProgramCacheKey();
  material.onBeforeCompile = function (shader, renderer) {
    original.call(this, shader, renderer);
    if (explicitMask) shader.vertexShader = 'attribute float aJacarandaFoliage;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', `
      #include <color_vertex>
      #if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
        float foliage = ${explicitMask ? 'aJacarandaFoliage' : 'step(0.008, color.b - max(color.r, color.g))'};
        vec3 flowers = mix(vec3(0.25, 0.095, 0.49), vec3(0.58, 0.30, 0.78), clamp(color.r * 2.8, 0.0, 1.0));
        vColor.rgb = mix(vColor.rgb, flowers, foliage);
      #endif
    `);
  };
  material.customProgramCacheKey = () => `${cacheKey}|events.jacaranda:${Number(explicitMask)}`;
  return material;
}

function distance(record, e, n, h) {
  const { originX, originY, size } = record.data;
  return Math.hypot(Math.max(originX - e, 0, e - originX - size),
    Math.max(originY - n, 0, n - originY - size), Math.max(0, Math.abs(h - record.height) - 36));
}

function representativeHeight(data) {
  return data.spans?.[4] ?? data.trees?.[2] ?? data.stalls?.[3] ?? data.panes?.[2] ?? data.petals?.[2] ?? 0;
}

export function createEventsPlugin() {
  const tiles = new Map(), flowering = new Map(), active = new Set(), tinted = new Map();
  let context, calendar, materials, fire, balloons, selection, mask = 0, dirty = true;

  function unmount(record) {
    const node = record.node;
    if (!node) return;
    node.removeFromParent();
    for (const child of node.children) child.geometry.dispose();
    record.node = null;
    record.lights = null;
    active.delete(record);
  }

  function restoreTree(mesh) {
    const { source, variant } = tinted.get(mesh);
    if (mesh.material === variant) mesh.material = source;
    tinted.delete(mesh);
  }

  function releaseFlowering() {
    for (const [source, variants] of flowering) {
      for (const material of variants.values()) material.dispose();
      flowering.delete(source);
    }
  }

  function stopBloom() {
    for (const mesh of tinted.keys()) restoreTree(mesh);
    releaseFlowering();
  }

  function startBloom(record) {
    for (const mesh of record.jacarandas) {
      if (tinted.has(mesh)) continue;
      const source = mesh.material;
      const explicitMask = Boolean(mesh.geometry.getAttribute('aJacarandaFoliage'));
      if (!flowering.has(source)) flowering.set(source, new Map());
      const variants = flowering.get(source);
      if (!variants.has(explicitMask)) variants.set(explicitMask, floweringMaterial(source, explicitMask));
      const variant = variants.get(explicitMask);
      tinted.set(mesh, { source, variant });
      mesh.material = variant;
    }
  }

  function sway(material, time) {
    material.onBeforeCompile = shader => {
      shader.uniforms.uEventsTime = time;
      shader.vertexShader = 'attribute float aEventsPaint;\nuniform float uEventsTime;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float eventsSway = aEventsPaint * sin(uEventsTime * 1.35 + position.x * .73 + position.z * .91);
        transformed.x += eventsSway * .06;
        transformed.z += eventsSway * .035;`);
    };
    material.customProgramCacheKey = () => 'events.sway';
    return material;
  }

  function getMaterials() {
    if (materials) return materials;
    const { THREE, services } = context;
    const time = { value: 0 };
    const solid = sway(new THREE.MeshStandardMaterial({ name: 'events.scenery', vertexColors: true,
      side: THREE.DoubleSide, roughness: .87 }), time);
    const glow = sway(new THREE.MeshBasicMaterial({ name: 'events.lights', vertexColors: true,
      side: THREE.DoubleSide }), time);
    services?.sky?.patchMaterial?.(solid, context);
    services?.render?.registerMaterial?.(solid);
    materials = { solid, glow, time };
    return materials;
  }

  function releaseMaterials() {
    for (const [key, material] of Object.entries(materials ?? {})) {
      if (key !== 'time') material.dispose();
    }
    materials = undefined;
  }

  function mount(record, relevant, config) {
    const { THREE } = context;
    const { solid, glow, smoke } = scenery(record.data, relevant);
    const library = getMaterials();
    const node = new THREE.Group();
    node.name = 'events.tile';
    for (const [name, buffer] of [['solid', solid], ['glow', glow]]) {
      if (!buffer.positions.length) continue;
      const mesh = new THREE.Mesh(buffer.toGeometry(THREE, record.data.spans?.length ? 'aEventsPaint' : undefined),
        library[name]);
      mesh.name = library[name].name;
      mesh.receiveShadow = name === 'solid';
      node.add(mesh);
      if (name === 'glow') record.lights = mesh;
    }
    if (smoke.length) {
      library.smoke ??= makeSmokeMaterial(THREE);
      node.add(makeSmoke(THREE, library.smoke, smoke, config.sparks >= 64 ? 16 : 9));
    }
    record.relevant = relevant;
    record.config = config;
    record.node = node;
    record.group.add(node);
    active.add(record);
  }

  function retile(nextMask, zone, e, n, h, config) {
    if (!dirty && selection?.mask === nextMask && selection.config === config && selection.zone === zone &&
        Math.hypot(selection.e - e, selection.n - n, selection.h - h) < 24) return;
    dirty = false;
    selection = { mask: nextMask, config, zone, e, n, h };
    const candidates = [];
    for (const [key, record] of tiles) {
      if (record.zone !== zone) continue;
      const relevant = nextMask & (record.data?.mask ?? 0);
      if (relevant) {
        const d = distance(record, e, n, h);
        const limit = record.data.trees && relevant & EVENT.christmas ? 2_250 : config.distance;
        if (d <= limit + (record.node ? 32 : 0)) candidates.push({ key, record, relevant, d,
          tree: Boolean(record.data.trees && relevant & EVENT.christmas) });
      }
    }
    candidates.sort((a, b) => Number(b.tree) - Number(a.tree) || a.d - b.d || (a.key < b.key ? -1 : 1));
    const selected = new Map(candidates.slice(0, config.tiles).map(item => [item.record, item.relevant]));
    for (const record of active) {
      if (record.relevant !== selected.get(record) || record.config !== config) unmount(record);
    }
    for (const [record, relevant] of selected) if (!record.node) mount(record, relevant, config);
    if (!active.size) releaseMaterials();
  }

  function updateLighting(ctx, night) {
    if (!materials) return;
    materials.time.value = ctx.uniforms?.uTime?.value ?? 0;
    materials.glow.color.setScalar(.9 + 3.2 * night);
    for (const record of active) if (record.lights) record.lights.visible = night > .055;
    if (materials.smoke) {
      const uniforms = materials.smoke.uniforms;
      uniforms.uSmokeTime.value = ctx.uniforms?.uTime?.value ?? 0;
      uniforms.uPixelHeight.value = ctx.renderer.domElement.height;
      const wind = ctx.uniforms?.uWindDir?.value;
      const strength = Math.min(3.2, Math.max(.45, (ctx.uniforms?.uWindSpeed?.value ?? 2) * .32));
      uniforms.uDrift.value.set((wind?.x ?? .8) * strength, (wind?.y ?? .5) * strength);
    }
  }

  function stopFire() {
    if (!fire) return;
    fire.node.removeFromParent();
    fire.node.geometry.dispose();
    fire.node.material.dispose();
    fire = undefined;
  }

  function updateFire(ctx, seconds, config, zone, e, n) {
    if (seconds < 0 || zone !== FUNCHAL.zone || !near(FUNCHAL, e, n)) {
      stopFire();
      return;
    }
    const year = ctx.settings.date.getUTCFullYear();
    if (!fire || fire.config !== config || fire.year !== year) {
      stopFire();
      fire = { config, year, node: makeFireworks(ctx.THREE, year, config) };
      ctx.scene.add(fire.node);
    }
    fire.node.position.set(...ctx.origin.local(FUNCHAL.e, FUNCHAL.n));
    fire.node.material.uniforms.uShowTime.value = seconds;
    fire.node.material.uniforms.uPixelHeight.value = ctx.renderer.domElement.height;
  }

  function stopBalloons() {
    if (!balloons) return;
    balloons.node.removeFromParent();
    balloons.node.geometry.dispose();
    balloons.node.material.dispose();
    balloons = undefined;
  }

  function updateBalloons(ctx, active, night, config, zone, e, n, h) {
    const site = active ? JOAO_SITES.find(site => site.zone === zone &&
      Math.hypot(e - site.e, n - site.n) <= site.radius + 140) : undefined;
    if (!site || night <= .055) {
      stopBalloons();
      return;
    }
    if (!balloons || balloons.config !== config || balloons.zone !== zone) {
      stopBalloons();
      const count = Math.max(12, Math.round(config.sparks * .56));
      balloons = { config, zone, node: makeBalloons(ctx.THREE, count) };
      ctx.scene.add(balloons.node);
    }
    balloons.node.position.set(...ctx.origin.local(e, n, h - 5));
    balloons.node.material.uniforms.uTime.value = ctx.uniforms?.uTime?.value ?? 0;
    balloons.node.material.uniforms.uPixelHeight.value = ctx.renderer.domElement.height;
  }

  const plugin = {
    id: 'events',
    order: 43,
    init(ctx) {
      context = ctx;
      calendar = createCalendar();
      // Tells client/decor that June and December street dressing belongs to this plugin.
      ctx.services.events = { seasonalDecor: true };
    },
    onTileAdded(key, group, payload) {
      plugin.onTileRemoved(key);
      const data = payload?.plugins?.events;
      const zone = payload?.zone ?? data?.zone;
      const eligible = payload?.level <= 2 && overlaps(payload, BLOOM_AREA);
      const jacarandas = eligible ? group.children.filter(isJacarandaBatch) : [];
      if (!data && !jacarandas.length) return;
      const record = { group, data, zone, jacarandas, height: data ? representativeHeight(data) : 0 };
      tiles.set(key, record);
      if (mask & EVENT.bloom) startBloom(record);
      dirty = true;
    },
    onTileRemoved(key) {
      const record = tiles.get(key);
      if (!record) return;
      for (const mesh of record.jacarandas) if (tinted.has(mesh)) restoreTree(mesh);
      unmount(record);
      tiles.delete(key);
      dirty = true;
    },
    update(_dt, ctx = context) {
      const zone = ctx.player.zone;
      const { mask: nextMask, fireTime } = calendar(ctx.settings.date, zone);
      if (!nextMask && !mask) return;
      if (nextMask !== mask) {
        if (nextMask & EVENT.bloom && !(mask & EVENT.bloom)) {
          for (const record of tiles.values()) startBloom(record);
        } else if (mask & EVENT.bloom && !(nextMask & EVENT.bloom)) stopBloom();
        mask = nextMask;
      }
      if (!mask) {
        for (const record of active) unmount(record);
        if (materials) releaseMaterials();
        if (fire) stopFire();
        stopBalloons();
        selection = undefined;
        return;
      }
      const { x, y: h, z } = (ctx.services?.render?.photo?.camera ?? ctx.camera).position;
      const e = ctx.origin.e + x, n = ctx.origin.n - z;
      const config = eventQuality(ctx.settings.quality);
      retile(mask, zone, e, n, h, config);
      const night = Math.min(1, Math.max(0, ctx.uniforms?.uNight?.value ?? 0));
      updateLighting(ctx, night);
      updateFire(ctx, fireTime, config, zone, e, n);
      updateBalloons(ctx, mask & EVENT.joao, night, config, zone, e, n, h);
    },
    selftest() {
      let batches = 0, triangles = 0;
      for (const record of active) {
        for (const mesh of record.node.children) {
          if (!mesh.visible) continue;
          batches++;
          if (mesh.isMesh) triangles += mesh.geometry.getAttribute('position').count / 3;
        }
      }
      return { ok: true, mask, tiles: active.size, batches, triangles, tint: tinted.size,
        fireworks: fire?.node.geometry.getAttribute('position').count ?? 0,
        balloons: balloons?.node.geometry.getAttribute('position').count ?? 0 };
    },
    dispose() {
      for (const key of tiles.keys()) plugin.onTileRemoved(key);
      stopFire();
      stopBalloons();
      stopBloom();
      releaseMaterials();
      mask = 0;
      selection = undefined;
      context = calendar = undefined;
    },
  };
  return plugin;
}

export default createEventsPlugin();
