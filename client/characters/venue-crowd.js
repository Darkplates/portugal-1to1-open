import { LifeModels } from '../life/models.js';
import { buildSceneProps } from './scene-props.js';

const MODE = 32; // Outfit flags use the first five bits of lifeLook.x.
const cup = () => buildSceneProps('cup');
const chair = () => buildSceneProps('chair', [{ x: 0, z: 0, yaw: 0, back: true }]);
const table = () => buildSceneProps('cafe');

function extendGeometry(THREE, source) {
  const { position, color, lifePartData } = source.attributes;
  const xyz = Array.from(position.array), rgb = Array.from(color.array);
  const parts = Array.from(lifePartData.array);
  const indices = Array.from(source.index.array);
  for (const [part, tint, z, arm] of [[cup(), 8, 0, true], [chair(), 9, 0, false], [table(), 10, -.72, false]]) {
    const base = xyz.length / 3;
    for (let i = 0; i < part.positions.length; i += 3) {
      xyz.push(part.positions[i], part.positions[i + 1], part.positions[i + 2] + z);
      parts.push(tint, arm ? -3 : 0, arm ? -.182 : 0, arm ? 1.398 : 0);
    }
    rgb.push(...part.colors);
    for (const index of part.indices) indices.push(base + index);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  for (const [name, values, size] of [['position', xyz, 3], ['color', rgb, 3], ['lifePartData', parts, 4]]) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
  }
  geometry.computeVertexNormals();
  for (const name of ['lifeSkin', 'lifeWalk', 'lifeLook', 'lifeFeet', 'lifeRain']) {
    geometry.setAttribute(name, source.attributes[name]);
  }
  source.dispose(); // Release the attributes previously uploaded for the daytime batch.
  return geometry;
}

function enableVenuePoses(material) {
  if (!material || material.defines?.LIFE_VENUE) return;
  material.defines = { ...material.defines, LIFE_VENUE: 1 };
  material.needsUpdate = true;
}

// Reuse Shopping's three batches for seated guests and standing groups. The
// prop vertices share the character draw, and the base index range is restored
// in batches that contain only ordinary walkers.
export class VenueCrowdModels extends LifeModels {
  putEncounter({ pose, look, seed, mode }) {
    const { e, n, h } = this.observer;
    const distance = Math.hypot(pose.e - e, pose.n - n, (h ?? pose.h) - pose.h - .9);
    if (!this.venuePoses) {
      this.venuePoses = true;
      enableVenuePoses(this.walkMaterial);
    }
    const lod = distance < 25 ? 'walkerNear' : distance < 75 ? 'walkerMid' : 'walkerFar';
    const batch = this.batch(lod);
    enableVenuePoses(batch.mesh.customDepthMaterial);
    enableVenuePoses(batch.mesh.customDistanceMaterial);
    const slot = batch.used;
    if (slot >= batch.max) return;
    if (batch.walkIndexCount === undefined) {
      const { geometry } = batch.mesh;
      batch.walkIndexCount = geometry.index.count;
      batch.mesh.geometry = extendGeometry(this.ctx.THREE, geometry);
    }
    this.put(lod, pose, pose.yaw, 0, seed, 0, 0, look);
    batch.look.array[slot * 4] += MODE * mode;
    batch.gait.array[slot * 3] = .12 * Math.sin(pose.activityTime * .85 + seed % 31);
    if (mode >= 2) {
      batch.feet.array[slot * 4 + 1] = -.39;
      batch.feet.array[slot * 4 + 3] = -.39;
    }
    batch.hasVenues = true;
  }

  end() {
    for (const batch of this.batches.values()) {
      if (batch.walkIndexCount === undefined) continue;
      const { geometry } = batch.mesh;
      batch.indexEnd = batch.hasVenues ? geometry.index.count : batch.walkIndexCount;
      batch.hasVenues = false;
    }
    super.end();
  }
}
