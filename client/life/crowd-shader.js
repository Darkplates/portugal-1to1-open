import { DRESS, EXTRA_SHAPE_STEPS, FEMININE, LONG_JACKET, SHOE_COLORS, SHOE_SHIFT } from './appearance.js';
import { ANKLE, HIP, LEG_LENGTH, crowdHipShiftGLSL } from './crowd-gait.js';
import { KNEE, UMBRELLA_GRIP, UMBRELLA_TOP } from './crowd-geometry.js';

export const crowdVertex = `
  attribute vec4 lifePartData; // tint, signed joint and shoulder pivot XY or hairstyle ID
  attribute vec3 lifeWalk; // walking cycle or signed idle seed, hip drop, LOD fade
  attribute vec4 lifeLook; // flags, bottom RGB, hair RGB, style and RGB555 trim
  attribute vec4 lifeFeet;
  attribute vec4 lifeRain; // canopy colour, signed lean (negative for a hood), local wind tilt
  uniform float lifeUmbrellaOpen, lifeCrowdTime;
  const vec3 lifeGrip = vec3(${UMBRELLA_GRIP.join(', ')});
  const vec3 lifeCanopyTop = vec3(${UMBRELLA_TOP.join(', ')});

  float lifeExtra() { return fract(lifeLook.x) * ${EXTRA_SHAPE_STEPS}.0; }
  float lifeFlag(float bit) { return mod(floor(lifeLook.x / bit), 2.0); }
  float lifeExtraFlag(float bit) { return mod(floor(lifeExtra() / bit), 2.0); }
  vec3 lifeRotate(vec3 v, float a) {
    float s = sin(a), c = cos(a);
    return vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z);
  }
  vec2 lifeYaw(vec2 v, float a) {
    float s = sin(a), c = cos(a);
    return vec2(c * v.x + s * v.y, c * v.y - s * v.x);
  }
  vec3 lifeTiltUmbrella(vec3 v) {
    v = lifeRotate(v, -lifeRain.w);
    float s = sin(lifeRain.z), c = cos(lifeRain.z);
    return vec3(c * v.x - s * v.y, s * v.x + c * v.y, v.z);
  }
  vec2 lifeTurn(vec2 down, vec2 v) {
    return -down * v.x + vec2(down.y, -down.x) * v.y;
  }
  ${crowdHipShiftGLSL}

  void lifeDeform(inout vec3 transformed, inout vec3 n) {
    float tint = lifePartData.x, joint = lifePartData.y, part = abs(joint);
    float style = lifeLook.x > 0.0 ? mod(lifeLook.w, 8.0) : 2.0;
    float hair = lifePartData.z;
    bool shell = lifeRain.y < 0.0, canopy = tint == 11.0 || tint == 13.0;
    float skirt = lifeFlag(8.0);
    float venue = 0.0;
    #ifdef LIFE_VENUE
      venue = mod(floor(lifeLook.x / 32.0), 4.0);
    #endif
    bool hairMatch = hair < 8.0 ? style == hair : style < 4.0;
    if ((tint == 3.0 && (shell || !hairMatch)) || (tint == 5.0 && skirt == 0.0) ||
        (tint == 16.0 && lifeExtraFlag(${LONG_JACKET / SHOE_SHIFT}.0) == 0.0) ||
        (tint == 17.0 && (shell || lifeFlag(2.0) == 0.0)) ||
        (tint == 12.0 && !shell) || (canopy && lifeRain.x == 0.0) ||
        (tint == 8.0 && venue == 0.0) || (tint == 9.0 && venue < 2.0) || (tint == 10.0 && venue != 3.0)) {
      transformed = vec3(0.0);
      return;
    }
    if (tint == 9.0 || tint == 10.0) return;

    bool sitting = lifeWalk.x <= -2.0 && venue == 0.0;
    bool idle = lifeWalk.x < 0.0 && !sitting && venue == 0.0;
    float cycle = max(0.0, lifeWalk.x);
    float pace = lifeWalk.x < 0.0 || venue != 0.0 ? 0.0 : cos(6.28318530718 * cycle);
    float bob = venue >= 2.0 ? -0.46 : lifeWalk.y;
    float hipZ = lifeWalk.x < 0.0 || venue != 0.0 ? 0.0 : (lifeFeet.y + lifeFeet.w) * 0.5 * lifeHipShift(cycle);
    float idleSeed = -lifeWalk.x - 1.0;
    float idleClock = lifeCrowdTime * (0.74 + 0.58 * idleSeed) + idleSeed * 19.0;
    float weight = idle ? 0.015 * sin(idleClock) : 0.0;
    vec2 foot = joint < 0.0 ? lifeFeet.xy : lifeFeet.zw;
    if (part == 1.0) {
      vec2 hip = vec2(${HIP} + bob, hipZ), ankle = vec2(${ANKLE}, 0.0) + foot;
      vec2 leg = ankle - hip;
      vec2 down = normalize(leg);
      float bend = sqrt(max(0.0, ${(LEG_LENGTH / 2) ** 2} - dot(leg, leg) * 0.25));
      vec2 knee = (hip + ankle) * 0.5 + vec2(-down.y, down.x) * bend;
      vec2 upper = normalize(knee - hip), lower = normalize(ankle - knee);
      vec2 axis = normalize(mix(lower, upper, smoothstep(${KNEE - .09}, ${KNEE + .09}, transformed.y)));
      vec2 centre = transformed.y < ${KNEE}
        ? mix(ankle, knee, (transformed.y - ${ANKLE}) / ${KNEE - ANKLE})
        : mix(knee, hip, (transformed.y - ${KNEE}) / ${HIP - KNEE});
      transformed.x += weight * smoothstep(${ANKLE}, ${HIP}, transformed.y);
      transformed.yz = centre + lifeTurn(axis, vec2(0.0, transformed.z));
      n.yz = lifeTurn(axis, n.yz);
      return;
    }
    if (part == 2.0) { transformed.yz += foot; return; }

    float jacket = shell ? 1.0 : lifeFlag(1.0);
    float feminine = lifeExtraFlag(${FEMININE / SHOE_SHIFT}.0);
    if (tint == 1.0 || tint == 4.0 || tint == -2.0 || tint == 15.0 || tint == 16.0 || tint == 17.0) {
      float waist = 1.0 - smoothstep(0.0, 0.27, abs(transformed.y - 1.09));
      float shoulders = smoothstep(1.20, 1.45, transformed.y);
      float hips = 1.0 - smoothstep(0.93, 1.14, transformed.y);
      transformed.x *= (1.0 + jacket * 0.10) * (1.0 + feminine * (0.08 * hips - 0.16 * waist - 0.12 * shoulders));
      if (tint == 1.0) transformed.z -= feminine * (1.0 - smoothstep(0.0, 0.11, abs(transformed.y - 1.30))) * max(0.0, -transformed.z) * 0.22;
    }
    bool armJoint = part == 3.0 && lifePartData.w > 0.0;
    if (armJoint) {
      vec3 lifePivot = vec3(lifePartData.zw, 0.0);
      float arm = idle ? sign(joint) * 0.11 + 0.052 * sin(idleClock + joint) : sign(joint) * pace * 0.29;
      if (venue != 0.0) arm = joint < 0.0 ? 0.85 + lifeWalk.x : 0.29;
      if (joint > 0.0 && lifeRain.x != 0.0) arm = 1.00;
      float elbow = 0.25 + 0.13 * clamp(arm / 0.29, 0.0, 1.0) * float(venue == 0.0 && !idle);
      if (joint > 0.0 && lifeRain.x != 0.0) elbow = 0.50;
      vec3 pivot = vec3(0.0, 1.17, 0.015);
      float flex = elbow * (1.0 - smoothstep(1.125, 1.225, transformed.y));
      transformed = pivot + lifeRotate(transformed - pivot, flex);
      transformed = lifePivot + lifeRotate(transformed - lifePivot, arm);
      n = lifeRotate(n, arm + flex);
    }
    if (tint == 5.0) {
      float stride = max(abs(lifeFeet.y), abs(lifeFeet.w));
      transformed.z *= 1.0 + stride * (1.0 - smoothstep(0.65, 1.06, transformed.y));
      transformed.x *= 1.0 + 0.06 * feminine;
    }
    if (tint == 16.0) {
      float stepReach = smoothstep(0.0, 0.40, max(abs(lifeFeet.y), abs(lifeFeet.w)));
      transformed.z *= 1.0 + 0.40 * stepReach * (1.0 - smoothstep(0.75, 0.94, transformed.y));
    }
    if (canopy) {
      if (tint == 11.0) {
        transformed.xz = mix(lifeCanopyTop.xz, transformed.xz, lifeUmbrellaOpen);
        transformed.y -= (lifeCanopyTop.y - position.y) * (1.0 - lifeUmbrellaOpen) * 2.0;
      }
      transformed = lifeGrip + lifeTiltUmbrella(transformed - lifeGrip);
      n = lifeTiltUmbrella(n);
    } else {
      if (idle && !shell && (transformed.y > 1.49 || tint == 3.0)) {
        float turnPeriod = mix(9.0, 4.0, idleSeed);
        float turn = 0.4363 * sin(lifeCrowdTime * (6.28318530718 / turnPeriod) + idleSeed * 19.0);
        transformed.xz = lifeYaw(transformed.xz, turn);
        n.xz = lifeYaw(n.xz, turn);
      }
      float counter = (idle ? 0.025 * sin(idleClock) : -0.0698 * pace) *
        smoothstep(${HIP}, 1.39, armJoint ? lifePartData.w : transformed.y);
      transformed.xz = lifeYaw(transformed.xz, counter);
      n.xz = lifeYaw(n.xz, counter);
    }
    transformed += vec3(weight, bob, hipZ);
    float lean = abs(lifeRain.y);
    if (!canopy && lean > 0.0 && transformed.y > ${HIP}) {
      vec3 waist = vec3(0.0, ${HIP} + bob, hipZ);
      transformed = waist + lifeRotate(transformed - waist, -lean);
      n = lifeRotate(n, -lean);
    }
  }
`;

export const crowdTints = `
  attribute vec3 lifeSkin;
  varying float vLifeSkinCut;
  varying vec3 vLifeSkin;
  varying float vLifeFade;

  vec3 lifeLinear(vec3 srgb) {
    return mix(srgb / 12.92, pow((srgb + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), srgb));
  }
  vec3 lifeLinearColor(float rgb) {
    return lifeLinear(mod(floor(rgb / vec3(65536.0, 256.0, 1.0)), 256.0) / 255.0);
  }
`;

export const crowdColors = `
  float lifeTint = lifePartData.x;
  float lifeStyle = mod(lifeLook.w, 8.0);
  vec3 hairColor = lifeLook.x == 0.0 ? vec3(0.089, 0.055, 0.039) : lifeLinearColor(lifeLook.z);
  if (lifeTint < 0.0) vColor.xyz *= lifeSkin;
  if (lifeTint == 1.0 || lifeTint == 4.0 || lifeTint == 16.0) vColor.xyz *= instanceColor.xyz;
  if (lifeTint == 7.0 || lifeTint == 3.0) {
    vColor.xyz *= lifeStyle == 0.0 && lifeLook.x > 0.0 ? mix(lifeSkin, hairColor, 0.35) : hairColor;
    if (lifeTint == 7.0 && lifeRain.y < 0.0) vColor.xyz = lifeSkin;
  }
  if (lifeTint == 18.0) vColor.xyz *= hairColor * 0.72;
  if (lifeLook.x > 0.0) {
    if (lifeTint == 2.0 || lifeTint == 5.0) vColor.xyz = lifeLinearColor(lifeLook.y);
    if (lifeTint == 14.0) {
      float shoe = mod(lifeExtra(), 4.0);
      vColor.xyz = lifeLinearColor(shoe < 1.0 ? ${SHOE_COLORS[0]}.0 : shoe < 2.0 ? ${SHOE_COLORS[1]}.0 :
        shoe < 3.0 ? ${SHOE_COLORS[2]}.0 : ${SHOE_COLORS[3]}.0);
    }
  }
  if (lifeTint == 15.0 || lifeTint == 17.0) {
    vec3 trim = lifeLinear(mod(floor(lifeLook.w / vec3(8192.0, 256.0, 8.0)), 32.0) / 31.0);
    vColor.xyz = lifeLook.x == 0.0 || lifeExtraFlag(${DRESS / SHOE_SHIFT}.0) > 0.0 ? instanceColor.xyz * 0.84 :
      mix(instanceColor.xyz, trim, lifeTint == 15.0 ? 0.33 : 0.46);
  }
  if (lifeTint == 12.0 && lifeRain.y < 0.0) vColor.xyz *= instanceColor.xyz;
  if (lifeTint == 11.0) {
    vec3 canopy = lifeLinearColor(abs(lifeRain.x));
    vColor.xyz = lifeRain.x < 0.0 ? vColor.xyz * canopy : canopy;
  }
`;

export const crowdNormal = `
  vec3 lifePosition = position;
  lifeDeform(lifePosition, objectNormal);
`;

export const crowdPosition = `
  transformed = lifePosition;
  bool shortSleeves = lifeRain.y >= 0.0 && lifeTint == 4.0 && lifeFlag(2.0) > 0.0;
  bool shorts = lifeTint == 2.0 && (lifeFlag(4.0) > 0.0 || lifeFlag(8.0) > 0.0);
  vLifeSkinCut = shortSleeves ? 1.277 - position.y : (shorts ? 0.69 - position.y : -1.0);
  vLifeSkin = lifeSkin;
  vLifeFade = lifeWalk.z;
`;

export const crowdShadowPosition = `
  // The positive fade belongs to the outgoing LOD. At the exact midpoint the incoming LOD owns the shadow.
  if (lifeWalk.z >= 0.5 || lifeWalk.z < -0.5) transformed = vec3(0.0);
  else {
    vec3 unusedNormal = vec3(0.0);
    lifeDeform(transformed, unusedNormal);
  }
`;

export const crowdFragment = `
  varying float vLifeSkinCut;
  varying vec3 vLifeSkin;
  varying float vLifeFade;
  float lifeBayer(vec2 pixel) {
    vec2 low = mod(pixel, 2.0), high = mod(floor(pixel * 0.5), 2.0);
    return (4.0 * (2.0 * mod(low.x + low.y, 2.0) + low.y) +
      2.0 * mod(high.x + high.y, 2.0) + high.y + 0.5) / 16.0;
  }
`;

export const crowdSurface = `
  if (abs(vLifeFade) > 0.0) {
    float threshold = lifeBayer(floor(gl_FragCoord.xy));
    if (vLifeFade > 0.0 ? threshold < vLifeFade : threshold >= -vLifeFade) discard;
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, vLifeSkin, smoothstep(-0.005, 0.005, vLifeSkinCut));
`;
