import { quad } from './geometry.js';

// Step a continuous course back into the surveyed wall. Leave short
// shoulders against the corners, so the reveal stays within the plan.
export function recessedCourse(g, face, { wall, lining, sill, head, margin, depth }) {
  const { w, point, rect } = face;
  const left = Math.max(margin, depth * 2);
  const right = w - left;
  if (right <= left) {
    rect(wall, 0, w, sill, head);
    return;
  }
  rect(wall, 0, left, sill, head);
  rect(wall, right, w, sill, head);
  rect(lining, left, right, sill, head, depth);
  quad(g, lining, point(left, sill), point(right, sill), point(right, sill, depth), point(left, sill, depth));
  quad(g, lining, point(right, head), point(left, head), point(left, head, depth), point(right, head, depth));
  quad(g, lining, point(left, sill), point(left, sill, depth), point(left, head, depth), point(left, head));
  quad(g, lining, point(right, sill, depth), point(right, sill), point(right, head), point(right, head, depth));
}
