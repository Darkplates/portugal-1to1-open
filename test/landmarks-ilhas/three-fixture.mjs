import { pathToFileURL } from 'node:url';
import { HEADLESS_THREE } from '../landmarks/headless-three.js';

export const local = process.env.PT1TO1_TEST_THREE;
class Shape extends HEADLESS_THREE.Shape {
  constructor(points) { super(points); this.holes = []; }
}
class BufferGeometry extends HEADLESS_THREE.BufferGeometry {
  setIndex(index) { this.index = index; }
  setDrawRange(start, count) { this.drawRange = { start, count }; }
}
export const THREE = local ? await import(pathToFileURL(local).href) : {
  ...HEADLESS_THREE, Shape, Path: HEADLESS_THREE.Shape, BufferGeometry,
  Uint32BufferAttribute: HEADLESS_THREE.Float32BufferAttribute,
  ShaderMaterial: HEADLESS_THREE.MeshStandardMaterial,
};
