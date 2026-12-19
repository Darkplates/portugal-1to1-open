export const EDGE_STRIDE = 6;
export const WALK = Object.freeze({ CENTRE: 1, LEFT: 2, RIGHT: 4, PLAZA: 8 });

export const WALK_SIDES = [WALK.CENTRE, WALK.LEFT, WALK.RIGHT];

export function walkOffset(side, width) {
  return (side === WALK.CENTRE ? 0 : side === WALK.LEFT ? -1 : 1) * (width / 2 + 0.65);
}
