import { crowdGeometry } from '../life/crowd-geometry.js';

// Match the near silhouette with rounder limbs and the same umbrella outline.
export function crowdMidGeometry(THREE) {
  return crowdGeometry(THREE, 'walkerMid', true, { matchNear: true });
}
