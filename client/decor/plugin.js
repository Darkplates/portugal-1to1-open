import { hash32, mulberry32 } from '../../shared/hash.js';
import { createAzulejoLibrary, makeCanvas } from './azulejo.js';
import { patchLamp, roomType, roomVariants } from './shop-glass.js';
import { shopClock, shutterClosed } from './trading.js';
export { shutterClosed } from './trading.js';
import { closeup, historicParts, closedParts } from './closeup.js';
import { matrix, preset } from './batches.js';
import { createFurnitureClearance } from './furniture-clearance.js';
import { createModels } from './models.js';
import { decorSurface, fitDecor, statueMask } from './placement.js';
import { createTextAtlas, patchTextMaterial } from './text.js';

const monthFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', month: 'numeric' });

export function seasonForDate(date) {
  const timestamp = date instanceof Date ? date.getTime() : NaN;
  if (!Number.isFinite(timestamp)) return '';
  const month = monthFormat.format(timestamp);
  return month === '6' ? 'june' : month === '12' ? 'december' : '';
}

const weekday = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', weekday: 'short' });
export function shutterShare(date, night) {
  const sunday = date instanceof Date && Number.isFinite(date.getTime()) && weekday.format(date) === 'Sun';
  return (sunday ? 28 : 8) + (night >= .58 ? 31 : 0);
}

function bounds(data) {
  const result = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  const add = (x, y, z, r) => {
    result[0] = Math.min(result[0], x - r); result[3] = Math.max(result[3], x + r);
    result[1] = Math.min(result[1], y - r); result[4] = Math.max(result[4], y + r);
    result[2] = Math.min(result[2], z - r); result[5] = Math.max(result[5], z + r);
  };
  for (const { matrices } of data.batches) {
    for (let i = 0; i < matrices.length; i += 16) {
      const r = .5 * Math.hypot(matrices[i], matrices[i + 1], matrices[i + 2],
        matrices[i + 4], matrices[i + 5], matrices[i + 6], matrices[i + 8], matrices[i + 9], matrices[i + 10]);
      add(matrices[i + 12], matrices[i + 13], matrices[i + 14], r);
    }
  }
  for (const { x, y, h, w, height } of data.labels) add(x, h, -y, .5 * Math.hypot(w, height));
  return result;
}

function distanceTo(b, p, tilePosition) {
  const x = p.x - tilePosition.x, y = p.y - tilePosition.y, z = p.z - tilePosition.z;
  return Math.hypot(Math.max(0, b[0] - x, x - b[3]), Math.max(0, b[1] - y, y - b[4]),
    Math.max(0, b[2] - z, z - b[5]));
}

export function createDecorPlugin({ canvasFactory = makeCanvas } = {}) {
  const records = new Map(), registrations = [];
  const mounted = new Set();
  const glassNight = { value: 0 };
  const clocks = new Map();
  let minuteStamp;
  let closedShare = 8;
  let clearance, streetFurniture;
  let context, models, materials, azulejo, skyPatch, eye, tilePosition, timestamp, season = '', color;

  function clearText(record) {
    const text = record.text;
    if (!text) return;
    text.mesh.removeFromParent();
    text.mesh.dispose();
    text.geometry.dispose();
    text.material.dispose();
    text.texture.dispose();
    record.text = null;
  }

  function clearModels(record) {
    record.mask?.(false);
    for (const { mesh } of record.meshes ?? []) {
      mesh.removeFromParent();
      mesh.dispose();
    }
    record.meshes = record.lod = null;
  }

  function materialFor(model) {
    if (model === 'lamp' || model === 'fish') return materials[model];
    if (model === 'cloth' || model === 'dish' || model === 'pennant' || model === 'leaves') return materials.folding;
    return materials.solid;
  }

  function attachModels(record) {
    const { THREE } = context;
    const batches = [...record.data.batches];
    const capacity = batches.map(() => 0);
    const indices = new Map();
    for (const [i, batch] of batches.entries()) if (!batch.season) indices.set(batch.model, i);
    record.lod = [];
    const fronts=new Map(record.data.near?.filter(p=>p.kind==='front').map(p=>[p.pointId,p]));
    const variants=roomVariants(fronts.values());
    for (const item of record.data.near ?? []) {
      const { parts, hidden, panes, stock } = closeup(item, batches);
      const host=item.kind==='terrace' && fronts.get(item.pointId);
      const extras = parts.map((spec, i) => {
        const model = spec[0];
        if (!indices.has(model)) {
          indices.set(model, batches.length);
          capacity.push(0);
          batches.push({ model, season: '', matrices: new Float32Array(), colors: new Uint8Array() });
        }
        const index = indices.get(model);
        capacity[index]++;
        return { index, spec, pane: panes.get(i) ?? 0, stock:stock.has(i),
          tableLight:host && model==='lamp', room:panes.has(i) ? roomType(item) : 0,
          layout:panes.has(i) ? variants.get(item.pointId) : 0 };
      });
      const { anchor, shutter } = item;
      const movable = shutter < 59 || item.nightClose || item.service || item.hours;
      record.lod.push({ anchor, hidden, extras: extras.filter(e=>!e.stock && !e.tableLight && (!movable || !e.pane)),
        doorway: item.kind === 'doorway', active: false });
      // Include the furthest stock corner in the 40 m cutoff.
      if (stock.size) record.lod.push({anchor,front:item,open:true,
        stockRadius:40-Math.hypot(item.width*.45,item.fasciaY*.84,.14),
        hidden:[],extras:extras.filter(e=>e.stock),active:false});
      if (host) record.lod.push({anchor,front:host,open:true,
        hidden:[],extras:extras.filter(e=>e.tableLight),active:false});
      if (item.frame) {
        const index = indices.get('box');
        const relief = historicParts(item).map(spec => ({ index, spec }));
        capacity[index] += relief.length;
        record.lod.push({ anchor, hidden: [], extras: relief, relief: true, active: false });
      }
      if (movable) {
        // Deactivate all three pane emitters whenever the shutter is down.
        record.lod.push({ anchor, front:item, open:true, hidden:[], extras:extras.filter(e=>e.pane), active:false });
        // The pharmacy cross belongs to the permanent group, not the panes.
        const slats = closedParts(item).map(spec => {
          const index = indices.get(spec[0]);
          capacity[index]++;
          return { index, spec, layout:spec[0]==='lamp' ? 3 : 0 };
        });
        record.lod.push({ anchor, front:item, hidden:[], extras:slats, active:false });
      }
    }
    record.meshes = batches.map((batch, index) => {
      const { matrices, colors, model } = batch;
      const count = matrices.length / 16;
      const mesh = new THREE.InstancedMesh(models[model], materialFor(model), count + capacity[index]);
      mesh.count = count;
      // Use a conservative tile bound for mutable batches. Rebuilding the
      // sphere from several thousand instances on every swap is expensive.
      if (capacity[index] && THREE.Sphere) {
        const [x, y, z, maxX, maxY, maxZ] = record.bounds;
        mesh.boundingSphere = new THREE.Sphere(
          new THREE.Vector3((x+maxX)/2, (y+maxY)/2, (z+maxZ)/2),
          Math.hypot(maxX-x, maxY-y, maxZ-z)/2 + 4);
      }
      mesh.name = `decor.${model}`;
      mesh.instanceMatrix.array.set(matrices);
      mesh.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < count; i++) {
        color.setRGB(colors[i * 3] / 255, colors[i * 3 + 1] / 255, colors[i * 3 + 2] / 255, THREE.SRGBColorSpace);
        mesh.setColorAt(i, color);
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.receiveShadow = true;
      record.group.add(mesh);
      return { mesh, season: batch.season, count, slots: [] };
    });
  }

  // Dense tails share the original primitive draws. A boundary crossing
  // touches only the entering item or the vacated slots of the leaving one.
  function writeSlot(batch, extra, slot) {
    const { mesh, count, slots } = batch;
    const i = count + slot, rgb = extra.spec[8];
    slots[slot] = extra;
    extra.slot = slot;
    matrix(mesh.instanceMatrix.array, i * 16, extra.spec);
    color.setRGB((rgb >>> 16) / 255, (rgb >> 8 & 255) / 255, (rgb & 255) / 255, context.THREE.SRGBColorSpace);
    // Linear RGB is in [0,1]. Encode pane flags above that interval.
    if (extra.pane) color.r += 2 * extra.pane;
    if (extra.room) color.g += 2 * extra.room;
    if (extra.layout) color.b += 2 * extra.layout;
    mesh.setColorAt(i, color);
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    mesh.instanceMatrix.addUpdateRange?.(i * 16, 16);
    mesh.instanceColor.addUpdateRange?.(i * 3, 3);
  }

  function updateDetail(record, x, y, z) {
    const clock = clocks.get(record.zone);
    for (const item of record.lod) {
      const a = item.anchor;
      const d2 = (a.x-x)**2 + (a.h-y)**2 + (a.y+z)**2;
      const radius = item.stockRadius ? item.stockRadius-(item.active ? 0 : 1) : item.doorway ? (item.active ? 13 : 10) :
        item.relief ? (item.active ? 26 : 22) : (item.active ? 62 : 58);
      const active = d2 <= radius**2 &&
        (!item.front || shutterClosed(item.front, closedShare, glassNight.value, clock) !== !!item.open);
      if (active === item.active) continue;
      item.active = active;
      for (const [index, slot] of item.hidden) {
        const { mesh } = record.meshes[index];
        const src = record.data.batches[index].matrices;
        const offset = slot * 16;
        mesh.instanceMatrix.array.set(src.subarray(offset, offset+16), offset);
        if (active) {
          // Collapse the distant proxy inside its replacement without expanding bounds.
          for (let k = 0; k < 12; k++) mesh.instanceMatrix.array[offset+k] *= .001;
        }
        mesh.instanceMatrix.addUpdateRange?.(offset, 16);
        mesh.instanceMatrix.needsUpdate = true;
      }
      for (const extra of item.extras) {
        const batch = record.meshes[extra.index];
        const { slots, mesh } = batch;
        if (active) writeSlot(batch, extra, slots.length);
        else {
          const last = slots.pop();
          if (last !== extra) writeSlot(batch, last, extra.slot);
        }
        mesh.count = batch.count + slots.length;
      }
    }
  }

  function attachText(record, config) {
    const { THREE } = context;
    const items = record.data.labels.slice(0, config.labels);
    const { texture, rects } = createTextAtlas(THREE, items, config.cell, canvasFactory);
    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.setAttribute('aDecorRect', new THREE.InstancedBufferAttribute(rects, 4));
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, map: texture, roughness: .8 });
    geometry.setAttribute('aDecorFascia', new THREE.InstancedBufferAttribute(
      Float32Array.from(items, item => item.fascia ? 1 : 0), 1));
    patchTextMaterial(material, glassNight);
    skyPatch?.(material, context);
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    const transform = new THREE.Object3D();
    items.forEach((item, i) => {
      transform.position.set(item.x, item.h, -item.y);
      transform.rotation.set(item.horizontal ? -Math.PI / 2 : 0, item.yaw, 0, 'YXZ');
      transform.scale.set(item.w, item.height, 1);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.name = 'decor.text';
    mesh.receiveShadow = true;
    record.group.add(mesh);
    record.text = { mesh, texture, material, geometry, cell: config.cell };
  }

  const plugin = {
    id: 'decor',
    order: 40,
    async init(ctx) {
      context = ctx;
      const { THREE, services } = ctx;
      eye = new THREE.Vector3();
      tilePosition = new THREE.Vector3();
      color = new THREE.Color();
      models = createModels(THREE);
      materials = {
        solid: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .83, metalness: .07 }),
        folding: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9, side: THREE.DoubleSide }),
        fish: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9, side: THREE.DoubleSide, vertexColors: true }),
        lamp: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .55, emissive: 0xffffff, emissiveIntensity: .16 }),
      };
      patchLamp(materials.lamp, glassNight);
      skyPatch = services.sky?.patchMaterial;
      if (!skyPatch && (ctx.uniforms?.tAerialPerspective?.value || ctx.uniforms?.uSkyAerialEnabled)) {
        try { ({ patchMaterial: skyPatch } = await import('../sky/chunks.js')); }
        catch { /* Standard lighting, fog and fallback wetness also work in standalone mode. */ }
      }
      for (const [name, material] of Object.entries(materials)) {
        skyPatch?.(material, ctx);
        const unregister = services.materials?.register?.(`decor.${name}`, material);
        if (typeof unregister === 'function') registrations.push(unregister);
      }
      azulejo = createAzulejoLibrary(THREE, canvasFactory);
      services.azulejo = azulejo;
      clearance = createFurnitureClearance();
      streetFurniture = {
        decor: key => records.get(key)?.data,
        benchClear(zone, e, n, yaw, id) {
          const scale = .97 + mulberry32(hash32(id))() * .06;
          return clearance.clear(zone, e + Math.sin(yaw) * .03 * scale, n - Math.cos(yaw) * .03 * scale,
            yaw, .905 * scale, .28 * scale);
        },
      };
      services.streetFurniture = streetFurniture;
    },
    onTileAdded(key, group, payload) {
      if (!group || !payload) return;
      plugin.onTileRemoved(key);
      clearance.add(key, group, payload);
      mounted.add(key);
      const { zone, originX, originY, size } = payload;
      const raw = payload.plugins?.decor;
      if (!raw?.draws) return;
      const surface = raw.placements && decorSurface(group.children, raw.placements);
      const clear = Number.isFinite(originX + originY) ? (x, y, yaw, w, d, radius) => {
        // The fit has a fixed tile owner. Keep its furniture and its clearance
        // inside that tile so admission is independent of neighbour arrival.
        const margin = Math.hypot(w, d) + (radius ?? 0) + 1.4;
        return x >= margin && y >= margin && x <= size - margin && y <= size - margin &&
          clearance.clear(zone, originX + x, originY + y, yaw, w, d, radius);
      } : undefined;
      const data = fitDecor(raw, surface, clear, group.children);
      records.set(key, { group, zone, data, bounds: bounds(data), meshes: null, text: null, mask:statueMask(group,data.artwork) });
    },
    onTileRemoved(key) {
      if (mounted.delete(key)) clearance.remove(key);
      const record = records.get(key);
      if (!record) return;
      clearText(record);
      clearModels(record);
      records.delete(key);
    },
    update(_dt, ctx = context) {
      const config = preset(ctx.settings?.quality);
      const date = ctx.settings?.date;
      const now = date instanceof Date ? date.getTime() : NaN;
      const minute = Math.floor(now/60000);
      if (!Object.is(minute,minuteStamp)) { clocks.clear(); minuteStamp = minute; }
      const dateStamp = timestamp;
      if (!Object.is(now, timestamp)) { timestamp = now; season = seasonForDate(date); }
      const night = Math.min(1, Math.max(0, ctx.uniforms?.uNight?.value || 0));
      if ((glassNight.value >= .58) !== (night >= .58) || !Object.is(dateStamp, now)) {
        closedShare = shutterShare(date, night);
      }
      glassNight.value = night;
      materials.lamp.emissiveIntensity = .15 + night * 1.45;
      if (!skyPatch) {
        const wet = Math.min(1, Math.max(0, ctx.uniforms?.uWetness?.value || 0));
        materials.solid.roughness = .83 - wet * .29;
      }
      ctx.camera.getWorldPosition(eye);
      for (const record of records.values()) {
        if (!clocks.has(record.zone)) clocks.set(record.zone,shopClock(date,record.zone));
        record.group.getWorldPosition(tilePosition);
        const distance = distanceTo(record.bounds, eye, tilePosition);
        if (distance <= config.distance && !record.meshes) attachModels(record);
        if (distance > config.distance + 38) clearModels(record);
        record.mask?.(!!record.meshes && distance<=config.distance);
        if (record.meshes) updateDetail(record, eye.x-tilePosition.x, eye.y-tilePosition.y, eye.z-tilePosition.z);
        for (const batch of record.meshes ?? []) {
          // The events plugin, when loaded, owns June and December dressing.
          const seasonal = batch.season === season && !context?.services?.events?.seasonalDecor;
          batch.mesh.visible = batch.mesh.count > 0 && distance <= config.distance && (!batch.season || seasonal);
        }
        const textDistance = config.labelRange * .62;
        if (record.text?.cell !== config.cell || distance > textDistance + 24) clearText(record);
        if (distance <= textDistance && record.data.labels.length && !record.text) attachText(record, config);
        if (record.text) record.text.mesh.visible = distance <= textDistance;
      }
    },
    selftest() {
      let batches = 0;
      for (const record of records.values()) batches += (record.meshes ?? []).filter(batch => batch.mesh.visible).length;
      const patterns = azulejo?.patterns.length ?? 0;
      return { ok: patterns >= 30, patterns, tiles: records.size, batches, season };
    },
    dispose() {
      for (const key of mounted) plugin.onTileRemoved(key);
      for (const unregister of registrations.splice(0)) unregister();
      for (const geometry of new Set(Object.values(models ?? {}))) geometry.dispose();
      for (const material of Object.values(materials ?? {})) material.dispose();
      if (context?.services.azulejo === azulejo && azulejo) delete context.services.azulejo;
      if (context?.services.streetFurniture === streetFurniture) delete context.services.streetFurniture;
      azulejo?.dispose();
      context = models = materials = azulejo = skyPatch = eye = tilePosition = color = timestamp = undefined;
      clearance = streetFurniture = undefined;
      season = '';
    },
  };
  return plugin;
}

export default createDecorPlugin();
