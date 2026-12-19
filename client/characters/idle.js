// Blocking is measured relative to an actor facing local -Z.
// Each arm row is shoulder pitch, lateral spread, elbow bend and wrist motion.
const actions = {
  chestnuts: (beat, pulse) => [[0.35, 0.13, 1.08], [0.59 + pulse * 0.28, 0.16, 0.65, beat * 0.24], 0.11],
  newspaper: (beat, pulse) => [[0.51, 0.09, 1.06], [0.40 + pulse * 0.34, 0.09, 1.02, beat * 0.21], 0.16],
  varina: (beat, pulse) => [[0.45, 0.21, 0.92], [0.39 + pulse * 0.42, 0.19, 0.74, beat * 0.31], 0.12],
  cards: (beat, pulse) => [[0.43, 0.13, 0.93], [0.61 + pulse * 0.34, 0.12, 0.73, beat * 0.17], 0.20],
  nets: (beat, pulse) => [[0.55 + beat * 0.13, 0.15, 0.75], [0.62 - beat * 0.16, 0.10, 0.71, pulse * 0.25], 0.28],
  shoeshine: (beat, pulse) => [[0.91, 0.14, 0.24], [0.95 + beat * 0.22, 0.12, 0.35, beat * 0.20], 0.39 + pulse * 0.08],
  guitar: (beat, pulse, phase) => [[0.44, 0.46, 1.02], [0.36, -0.35, 1.35 + Math.sin(phase * 5) * 0.18, beat * 0.12], 0.08],
  cafe: (beat, pulse) => [[0.42, 0.14, 0.97], [0.48 - pulse * 0.31, 0.13, 0.85 + pulse * 0.66, beat * 0.14], 0.12],
  chat: (beat, pulse) => [[0.15, 0.13, 0.4], [pulse * 0.42, 0.15, 0.36 + pulse * 0.53, beat * 0.11], 0.07],
};

const rates = { chestnuts: 2.4, newspaper: 1.35, varina: 2.05, cards: 1.1, nets: 3.2,
  shoeshine: 5.2, guitar: 2.5, cafe: 0.85, chat: 1.4 };

export function applyIdlePerformance(pose, activity, time, seed = 0) {
  if (!Object.hasOwn(actions, activity)) return;
  const phase = time * rates[activity] + seed * 0.077;
  const beat = Math.sin(phase), pulse = (0.5 + 0.5 * beat) ** 4;
  const [left, right, lean] = actions[activity](beat, pulse, phase);
  for (const [i, [pitch, spread, elbow, wrist = 0]] of [left, right].entries()) {
    const sign = i === 0 ? 1 : -1;
    Object.assign(pose.arms[i], { pitch, spread: spread * sign, elbow, elbowSpread: 0, wrist, finger: 0.65 });
  }
  pose.label = activity;
  pose.lean = lean + beat * 0.015;
  pose.twist += beat * 0.055;
}
