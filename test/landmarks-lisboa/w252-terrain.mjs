import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildTerrain } from '../../client/ground/terrain.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { tileAdapterContext } from '../engine/tile-adapter-fixture.mjs';

export const key = '0/0/-215/-188';
export const realTile = new URL(`../../data/tiles-v10/${key}.bin.gz`, import.meta.url);

export function terrainContext() {
  const ctx = tileAdapterContext();
  const { THREE } = ctx;
  class BufferAttribute extends THREE.Float32BufferAttribute {
    constructor(array, itemSize, normalized = false) {
      super([], itemSize);
      this.array = array;
      this.count = array.length / itemSize;
      this.normalized = normalized;
    }
  }
  class BufferGeometry extends THREE.BufferGeometry {
    events = new EventTarget();
    addEventListener(type, fn) { this.events.addEventListener(type, fn); }
    removeEventListener(type, fn) { this.events.removeEventListener(type, fn); }
    setIndex(attribute) {
      this.index = attribute.array ? attribute : new BufferAttribute(Uint32Array.from(attribute), 1);
    }
    dispose() {
      this.disposals = (this.disposals ?? 0) + 1;
      this.events.dispatchEvent(new Event('dispose'));
      super.dispose();
    }
  }
  class Mesh extends THREE.Mesh {
    matrixWorld = { copy() {} };
    removeFromParent() { this.parent?.remove(this); }
  }
  class Box3 extends THREE.Box3 {
    setFromObject(group) {
      group.traverse(object => {
        const { geometry } = object;
        if (!geometry) return;
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        this.union(geometry.boundingBox);
      });
      return this;
    }
  }
  ctx.THREE = { ...THREE, Box3, BufferAttribute, BufferGeometry, Mesh, MeshLambertMaterial: THREE.MeshStandardMaterial };
  return ctx;
}

export function readRegaleira() {
  return decodeTile(gunzipSync(readFileSync(realTile)));
}

export function tileWithTerrain(tile) {
  const { meshes } = buildTerrain(tile, { detail: 1, level: 0, quality: 'high' });
  const payload = { ...tile, meshes, instances: [], plugins: {} };
  return { ...payload, key, payload };
}
