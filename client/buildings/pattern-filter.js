// Positions and widths are in periods. The footprint is the full pixel width.
export function periodicLine(coordinate, halfWidth, footprint, enabled = true, limit = .5) {
  const phase = Math.abs(coordinate - Math.floor(coordinate + .5));
  const duty = 2 * halfWidth;
  if (!enabled) return Number(phase <= halfWidth);
  if (footprint >= limit) return duty;
  const box = lineCoverage(phase, halfWidth, footprint) + lineCoverage(1 - phase, halfWidth, footprint);
  const t = Math.max(0, Math.min(1, (footprint - .7 * limit) / (.3 * limit)));
  return box + (duty - box) * (t * t * (3 - 2 * t));
}

function lineCoverage(distance, halfWidth, footprint) {
  const pixel = Math.max(footprint, .00001);
  return Math.max(0, Math.min(1, 2 * halfWidth / pixel, .5 + (halfWidth - distance) / pixel));
}

// A tent footprint has continuous coverage and slope as a thin edge crosses a
// pixel. Its integral is one, so even subpixel bars retain their mean ink.
function tentCoverage(distance, halfWidth, footprint) {
  const radius = Math.max(footprint, .00001);
  const near = (distance - halfWidth) / radius;
  const far = (distance + halfWidth) / radius;
  return tentTail(near) - tentTail(far);
}

function tentTail(x) {
  const t = Math.max(0, 1 - Math.abs(x));
  const tail = .5 * t * t;
  return x < 0 ? 1 - tail : tail;
}

const fineRepeatLimit = .25;

export function fineRepeat(coordinate, halfWidth, footprint, limit = fineRepeatLimit) {
  const duty = 2 * halfWidth;
  if (footprint >= limit) return duty;
  const phase = Math.abs(coordinate - Math.floor(coordinate + .5));
  const ink = tentCoverage(phase, halfWidth, footprint) + tentCoverage(1 - phase, halfWidth, footprint);
  const t = Math.max(0, (footprint - .7 * limit) / (.3 * limit));
  return ink + (duty - ink) * (t * t * (3 - 2 * t));
}

export const patternFilterGLSL = `
uniform float uBldAA;

float bldVisibility(float footprint, float limit) {
  return 1.0 - uBldAA * smoothstep(0.7 * limit, limit, footprint);
}

float bldVisibility(float footprint) {
  return bldVisibility(footprint, 0.5);
}

float bldLess(float x, float threshold, float footprint) {
  if (uBldAA < 0.5) return step(x, threshold);
  return clamp(0.5 + (threshold - x) / max(footprint, 0.00001), 0.0, 1.0);
}

float bldLine(float coordinate, float halfWidth, float footprint) {
  if (uBldAA < 0.5) return step(abs(coordinate), halfWidth);
  float pixel = max(footprint, 0.00001);
  return clamp(0.5 + (halfWidth - abs(coordinate)) / pixel, 0.0, min(1.0, 2.0 * halfWidth / pixel));
}

float bldBox(vec2 position, vec2 halfSize, vec2 footprint) {
  return bldLine(position.x, halfSize.x, footprint.x) * bldLine(position.y, halfSize.y, footprint.y);
}

float bldPeriodicLine(float coordinate, float halfWidth, float footprint, float limit) {
  float duty = 2.0 * halfWidth;
  if (uBldAA > 0.5 && footprint >= limit) return duty;
  float phase = abs(coordinate - floor(coordinate + 0.5));
  if (uBldAA < 0.5) return step(phase, halfWidth);
  // Integrate neighbouring pulses in the local period, avoiding cancellation
  // when a thin footprint is subtracted from a long run of courses or slats.
  float box = bldLine(phase, halfWidth, footprint) + bldLine(1.0 - phase, halfWidth, footprint);
  return mix(duty, box, bldVisibility(footprint, limit));
}

float bldPeriodicLine(float coordinate, float halfWidth, float footprint) {
  return bldPeriodicLine(coordinate, halfWidth, footprint, 0.5);
}

float bldTentTail(float x) {
  float t = max(0.0, 1.0 - abs(x));
  float tail = 0.5 * t * t;
  return x < 0.0 ? 1.0 - tail : tail;
}

float bldFineLine(float coordinate, float halfWidth, float footprint) {
  float distance = abs(coordinate);
  if (uBldAA < 0.5) return step(distance, halfWidth);
  float radius = max(footprint, 0.00001);
  return bldTentTail((distance - halfWidth) / radius) - bldTentTail((distance + halfWidth) / radius);
}

float bldFineRepeat(float coordinate, float halfWidth, float footprint, float limit) {
  float duty = 2.0 * halfWidth;
  if (uBldAA > 0.5 && footprint >= limit) return duty;
  float phase = abs(coordinate - floor(coordinate + 0.5));
  if (uBldAA < 0.5) return step(phase, halfWidth);
  float ink = bldFineLine(phase, halfWidth, footprint) + bldFineLine(1.0 - phase, halfWidth, footprint);
  return mix(duty, ink, bldVisibility(footprint, limit));
}

float bldFineRepeat(float coordinate, float halfWidth, float footprint) {
  return bldFineRepeat(coordinate, halfWidth, footprint, ${fineRepeatLimit});
}

// Spread the mean pigment across the opening as a sash or door seam
// shrinks from about two pixels to 1.4.
float bldOpeningLine(float coordinate, float halfWidth, float footprint, float span) {
  float stroke = 2.0 * halfWidth;
  float visible = bldVisibility(footprint / stroke, 0.70);
  float average = min(stroke / span, 1.0);
  if (visible <= 0.0) return average;
  return mix(average, bldFineLine(coordinate, halfWidth, footprint), visible);
}
`;
