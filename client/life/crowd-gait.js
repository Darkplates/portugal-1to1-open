const TAU = 2 * Math.PI;
export const GAIT_PER_METRE = 5.25;
export const WALK_STRIDE = TAU / GAIT_PER_METRE;
export const STANCE = .58;
export const HIP = .94;
export const ANKLE = .085;
export const LEG_LENGTH = HIP - ANKLE;
const HIP_BLEND = .035;
const STANCE_REACH = LEG_LENGTH * Math.cos(.08);

// Each stance shoe travels back at the body's forward speed. A cubic return
// keeps position and velocity continuous at toe-off and heel strike.
function shoe(cycle, stride, feet, offset) {
  const swing = Math.max(0, (cycle - STANCE) / (1 - STANCE));
  const lift = swing * (1 - swing);
  feet[offset] = 1.72 * lift * lift;
  feet[offset + 1] = (cycle - STANCE / 2 - swing * swing * (3 - 2 * swing)) * stride;
}

export function crowdFeet(phase, width, feet) {
  const turns = phase / TAU;
  const cycle = turns - Math.floor(turns);
  const other = cycle + .5;
  const stride = WALK_STRIDE / width;
  shoe(cycle, stride, feet, 0);
  shoe(other < 1 ? other : other - 1, stride, feet, 2);
  return cycle;
}

function hipShiftWeight(cycle) {
  const half = cycle < .5 ? cycle : cycle - .5;
  const t = Math.max(0, Math.min(1, (STANCE - half - .5 + HIP_BLEND) / HIP_BLEND));
  const wrap = Math.max(0, (half - .5 + HIP_BLEND) / HIP_BLEND);
  return t * t * (3 - 2 * t) + wrap * wrap * (3 - 2 * wrap);
}

// During double support the pelvis moves towards the midpoint of the heels.
// During single support its height follows the planted leg's reach.
export function crowdHipDrop(cycle, feet) {
  const hipZ = (feet[1] + feet[3]) * .5 * hipShiftWeight(cycle);
  const other = cycle < .5 ? cycle + .5 : cycle - .5;
  const reach = Math.max(cycle <= STANCE ? Math.abs(feet[1] - hipZ) : 0,
    other <= STANCE ? Math.abs(feet[3] - hipZ) : 0);
  return Math.sqrt(Math.max(0, STANCE_REACH ** 2 - reach ** 2)) - LEG_LENGTH;
}

export function crowdKneeAngle(cycle, feet, offset, drop = crowdHipDrop(cycle, feet)) {
  const hipZ = (feet[1] + feet[3]) * .5 * hipShiftWeight(cycle);
  const leg = Math.hypot(LEG_LENGTH + drop - feet[offset], feet[offset + 1] - hipZ);
  return 2 * Math.acos(Math.min(1, leg / LEG_LENGTH));
}

export const crowdHipShiftGLSL = `
  float lifeHipShift(float cycle) {
    float halfCycle = mod(cycle, 0.5);
    return 1.0 - smoothstep(${STANCE - .5}, ${STANCE - .5 + HIP_BLEND}, halfCycle)
      + smoothstep(${.5 - HIP_BLEND}, 0.5, halfCycle);
  }
`;
