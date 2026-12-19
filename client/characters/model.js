import { encodeAppearance, normalizeAppearance } from './appearance.js';
import { lookAngles, newMotion, playEmote, solveTwoBone, stepMotion } from './animation.js';
import { buildHumanoid } from './geometry.js';
import { bakeImpostor, impostorView, seatImpostor, IMPOSTOR_ASPECT, IMPOSTOR_HEIGHT, IMPOSTOR_HEIGHT_SCALE, IMPOSTOR_VIEWS } from './impostor.js';

const presets = {
  low: { near: 8, mid: 27, nearHz: 30, midHz: 10, ik: 9, shadow: 0 },
  medium: { near: 16, mid: 48, nearHz: 40, midHz: 15, ik: 15, shadow: 10 },
  high: { near: 27, mid: 78, nearHz: 60, midHz: 20, ik: 22, shadow: 18 },
  ultra: { near: 42, mid: 120, nearHz: 90, midHz: 30, ik: 38, shadow: 35 },
};
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export function selectLod(distance, quality = 'high', previous) {
  const { near, mid } = Object.hasOwn(presets, quality) ? presets[quality] : presets.high;
  const nearLimit = near * (previous === 'near' ? 1.12 : 1);
  const midLimit = mid * (previous === 'far' ? 1 : 1.12);
  return distance <= nearLimit ? 'near' : distance <= midLimit ? 'mid' : 'far';
}

export function createCharacterMaterial(THREE) {
  return new THREE.MeshStandardMaterial({ name: 'Character cloth and skin', vertexColors: true, roughness: 0.86 });
}

function skinnedModel(THREE, data, material, scale) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(data.skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(data.skinWeight, 4));
  geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
  geometry.computeVertexNormals();
  const bones = data.bones.map((description, index, list) => {
    const bone = new THREE.Bone();
    bone.name = description.name;
    const from = list[description.parent]?.position ?? [0, 0, 0];
    bone.position.set(...description.position.map((value, axis) => value - from[axis]));
    return bone;
  });
  for (let i = 1; i < bones.length; i++) bones[data.bones[i].parent].add(bones[i]);
  const mesh = new THREE.SkinnedMesh(geometry, material);
  const skeleton = new THREE.Skeleton(bones);
  mesh.add(bones[0]);
  mesh.bind(skeleton);
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9 * scale, 0), 1.28 * scale);
  mesh.receiveShadow = true;
  return {
    mesh, bones: Object.fromEntries(bones.map(bone => [bone.name, bone])),
    triangles: data.indices.length / 3,
    bufferBytes: data.positions.byteLength * 3 + data.indices.byteLength + data.skinIndex.byteLength + data.skinWeight.byteLength,
    dispose() { mesh.removeFromParent(); skeleton.dispose(); geometry.dispose(); },
  };
}

function spriteModel(THREE, mesh, height) {
  const image = bakeImpostor(mesh, height);
  const texture = new THREE.DataTexture(image.pixels, image.width, image.height);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.repeat.set(1 / IMPOSTOR_VIEWS, 1);
  texture.needsUpdate = true;
  const material = new THREE.SpriteMaterial({ map: texture, alphaTest: 0.44, transparent: false });
  const sprite = new THREE.Sprite(material);
  const padding = 2 / IMPOSTOR_HEIGHT;
  const size = height * IMPOSTOR_HEIGHT_SCALE / (1 - 2 * padding);
  sprite.scale.set(size * IMPOSTOR_ASPECT, size, 1);
  return {
    mesh: sprite, size, baseY: size * (0.5 - padding), texture,
    triangles: 2, bufferBytes: image.pixels.byteLength,
    dispose() { sprite.removeFromParent(); material.dispose(); texture.dispose(); },
  };
}

export class Character {
  #model;
  #motion = newMotion();
  #pose;
  #lastDraw = -Infinity;
  #lod;
  #lookYaw = 0;
  #lookPitch = 0;
  #ownedMaterial;
  #disposed = false;

  constructor(THREE, appearance, material) {
    this.THREE = THREE;
    this.object = new THREE.Group();
    this.object.name = 'Procedural character';
    this.material = material ?? createCharacterMaterial(THREE);
    this.#ownedMaterial = !material;
    this.appearance = normalizeAppearance(appearance);
    this.#computeHeight();
    this.math = {
      hip: new THREE.Vector3(), direction: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0),
      down: new THREE.Vector3(0, -1, 0), normal: new THREE.Vector3(),
      upper: new THREE.Quaternion(), lower: new THREE.Quaternion(), foot: new THREE.Quaternion(),
      tilt: new THREE.Quaternion(), pelvisInverse: new THREE.Quaternion(), inverse: new THREE.Quaternion(),
    };
  }

  #computeHeight() {
    this.scale = this.appearance.height / 175;
    this.height = this.appearance.height * 0.01;
  }

  get lod() { return this.#lod; }
  get animation() { return this.#pose?.label ?? 'idle'; }
  get renderCost() {
    return { lod: this.#lod, triangles: this.#model?.triangles ?? 0, bufferBytes: this.#model?.bufferBytes ?? 0 };
  }

  setAppearance(value) {
    const appearance = normalizeAppearance(value);
    if (this.#disposed || appearance.wardrobe === this.appearance.wardrobe && appearance.handheld === this.appearance.handheld &&
        encodeAppearance(appearance) === encodeAppearance(this.appearance)) return false;
    this.#model?.dispose();
    this.#model = undefined;
    this.#lod = undefined;
    this.appearance = appearance;
    this.#computeHeight();
    return true;
  }

  emote(name) { return !this.#disposed && playEmote(this.#motion, name); }

  #farSitting = false;

  #select(lod, allowBuild, sit) {
    if ((this.#lod !== lod || lod === 'far' && sit !== this.#farSitting) && (!allowBuild || allowBuild(lod))) {
      const data = buildHumanoid(this.appearance, lod === 'far' ? 'mid' : lod);
      const model = lod === 'far' ? spriteModel(this.THREE, sit ? seatImpostor(data, this.scale) : data, this.height)
        : skinnedModel(this.THREE, data, this.material, this.scale);
      this.#model?.dispose();
      this.#model = model;
      this.object.add(model.mesh);
      this.#lod = lod;
      this.#farSitting = lod === 'far' && sit;
      this.#lastDraw = -Infinity;
    }
    return this.#model;
  }

  update(dt, input = {}, view = {}) {
    if (this.#disposed) return;
    this.#pose = stepMotion(this.#motion, dt, input);
    const q = Object.hasOwn(presets, view.quality) ? presets[view.quality] : presets.high;
    const distance = Math.max(0, view.distance ?? 0);
    const target = view.lod ?? selectLod(distance, view.quality, this.#lod);
    if (target !== 'near' && target !== 'mid' && target !== 'far') throw new RangeError('Unknown character LOD');
    const model = this.#select(target, view.allowBuild, Boolean(input.sit));
    if (!model) return;
    const lod = this.#lod;
    const yaw = this.object.rotation.y;
    if (lod === 'far') {
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      const x = view.camera ? view.camera.x - this.object.position.x : 0;
      const z = view.camera ? view.camera.z - this.object.position.z : -1;
      const frame = impostorView(x * cos - z * sin, x * sin + z * cos);
      model.texture.offset.x = frame / IMPOSTOR_VIEWS;
      model.mesh.position.y = model.baseY + (this.#farSitting ? 0 : this.#pose.pelvisY * 0.32);
      return;
    }
    model.mesh.castShadow = lod === 'near' && distance <= q.shadow && q.shadow > 0;
    const frequency = lod === 'near' ? q.nearHz : q.midHz;
    const elapsed = this.#motion.time - this.#lastDraw;
    if (elapsed < 1 / frequency - 1e-6) return;
    this.#lastDraw = this.#motion.time;
    const probe = lod === 'near' && distance <= q.ik ? view.probe : undefined;
    this.#apply(model.bones, this.#pose, input.look, probe, Math.min(0.1, elapsed), yaw);
  }

  #apply(bones, pose, look, probe, dt, yaw) {
    const { pelvis, chest, neck, head } = bones;
    const scale = this.scale;
    pelvis.rotation.set(-pose.lean * 0.40, pose.twist * 0.60, pose.tilt * 0.45, 'YXZ');
    chest.rotation.set(-pose.lean * 0.60, -pose.twist * 1.35, -pose.tilt * 0.66, 'YXZ');
    const [lookYaw, lookPitch] = look ? lookAngles(look[0], look[1], look[2]) : [0, 0];
    const snap = 1 - Math.exp(-dt * 11);
    this.#lookYaw += (lookYaw - this.#lookYaw) * snap;
    this.#lookPitch += (lookPitch - this.#lookPitch) * snap;
    neck.rotation.set(this.#lookPitch * 0.27, this.#lookYaw * 0.28, 0, 'YXZ');
    head.rotation.set(this.#lookPitch * 0.73 + pose.lean * 0.62, this.#lookYaw * 0.72, pose.tilt * 0.37, 'YXZ');
    const cosine = Math.cos(yaw), sine = Math.sin(yaw);
    const point = this.object.position;
    const feet = pose.legs.map((leg, index) => {
      const thigh = bones[index === 0 ? 'thighL' : 'thighR'];
      const x = thigh.position.x + leg.offsetX * scale;
      const z = -leg.forward * scale;
      const sampleZ = z - 0.056 * scale;
      const hit = probe && leg.contact > 0.05
        ? probe(point.x + x * cosine + sampleZ * sine, point.z - x * sine + sampleZ * cosine, point.y) : null;
      const slope = hit?.ny > 0.35 ? (hit.nx * sine + hit.nz * cosine) / hit.ny : 0;
      const slopeOffset = Number.isFinite(slope) ? slope * 0.056 * scale : 0;
      const ground = Number.isFinite(hit?.y)
        ? clamp(hit.y - point.y - slopeOffset, -0.48 * scale, 0.48 * scale) * leg.contact : 0;
      return { x, z, ground, hit, leg };
    });
    const pelvisShift = clamp((feet[0].ground + feet[1].ground) * 0.40, -0.21 * scale, 0.23 * scale);
    pelvis.position.y = (0.91 + pose.pelvisY) * scale + pelvisShift;
    const math = this.math;
    math.pelvisInverse.copy(pelvis.quaternion).invert();
    for (let i = 0; i < feet.length; i++) {
      const side = i === 0 ? 'L' : 'R';
      const thigh = bones['thigh' + side], shin = bones['shin' + side], foot = bones['foot' + side];
      const { x, z, ground, hit, leg } = feet[i];
      const arm = pose.arms[i];
      bones['arm' + side].rotation.set(arm.pitch, 0, arm.spread, 'ZXY');
      bones['forearm' + side].rotation.set(arm.elbow, 0, arm.elbowSpread, 'ZXY');
      bones['hand' + side].rotation.set(0, 0, arm.wrist, 'ZXY');
      bones['index' + side].rotation.x = arm.finger;
      const hip = math.hip.copy(thigh.position).applyQuaternion(pelvis.quaternion).add(pelvis.position);
      const toePivot = Math.max(0, -Math.sin(leg.plantar) * 0.18) * leg.contact;
      const footY = (0.075 + leg.lift + toePivot) * scale + ground;
      const { knee, ankle } = solveTwoBone([hip.x, hip.y, hip.z], [x, footY, z], -shin.position.y, -foot.position.y);
      math.direction.set(knee[0] - hip.x, knee[1] - hip.y, knee[2] - hip.z).normalize();
      math.upper.setFromUnitVectors(math.down, math.direction);
      thigh.quaternion.copy(math.pelvisInverse).multiply(math.upper);
      math.direction.set(ankle[0] - knee[0], ankle[1] - knee[1], ankle[2] - knee[2]).normalize();
      math.lower.setFromUnitVectors(math.down, math.direction);
      shin.quaternion.copy(math.inverse.copy(math.upper).invert()).multiply(math.lower);
      math.tilt.setFromAxisAngle(math.direction.set(1, 0, 0), leg.plantar);
      math.foot.identity();
      if (hit && [hit.nx, hit.ny, hit.nz].every(Number.isFinite) && hit.ny > 0.35) {
        math.normal.set((hit.nx * cosine - hit.nz * sine) * leg.contact,
          hit.ny + (1 - hit.ny) * (1 - leg.contact), (hit.nx * sine + hit.nz * cosine) * leg.contact).normalize();
        math.foot.setFromUnitVectors(math.up, math.normal);
      }
      foot.quaternion.copy(math.inverse.copy(math.lower).invert()).multiply(math.foot).multiply(math.tilt);
    }
  }

  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#model?.dispose();
    this.#model = undefined;
    this.object.removeFromParent();
    if (this.#ownedMaterial) this.material.dispose();
  }
}
