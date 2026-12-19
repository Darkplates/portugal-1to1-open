import { hash32, mulberry32 } from '../../shared/hash.js';
import { SURF } from '../../shared/enums.js';
import { BELL_RANGE } from './schedule.js';

export const SAMPLE_RATE = 22050;
const TAU = Math.PI * 2;
const sin = Math.sin;
const hz = note => 440 * 2 ** ((note - 69) / 12);
const smooth = (x) => {
  const y = Math.max(0, Math.min(1, x));
  return y * y * (3 - 2 * y);
};
const envelope = (t, duration, attack, release) =>
  smooth(t / attack) * smooth((duration - t) / release);

export const SOUNDS = Object.freeze({
  traffic: { duration: 7, loop: true, range: 520, gain: 0.32 },
  wind: { duration: 8, loop: true, range: 0, gain: 0.16 },
  waves: { duration: 12, loop: true, range: 335, gain: 0.38, priority: 2 },
  rain: { duration: 6, loop: true, range: 0, gain: 0.27, priority: 2 },
  tramMotor: { duration: 3.2, loop: true, range: 125, gain: 0.32, priority: 3 },
  tramBell: { duration: 1.25, range: 155, gain: 0.59, priority: 6, duck: 0.28 },
  tramCurve: { duration: 1.44, range: 105, gain: 0.31, priority: 5, duck: 0.1 },
  footstep: { duration: 0.32, range: 0, gain: 0.64, priority: 5 },
  gull: { duration: 2.45, range: 300, gain: 0.39, priority: 4 },
  horn: { duration: 4.35, range: 680, gain: 0.53, priority: 7, duck: 0.35 },
  church: { duration: 5.4, range: BELL_RANGE, refDistance: 86, rolloff: 0.86, gain: 0.65, priority: 8, duck: 0.38 },
  cicadas: { duration: 5.2, loop: true, range: 0, gain: 0.14 },
  crickets: { duration: 5.1, loop: true, range: 0, gain: 0.11 },
  bird: { duration: 2.8, range: 160, gain: 0.41, priority: 3 },
  frog: { duration: 2.8, range: 150, gain: 0.38, priority: 3 },
  thunder: { duration: 6.7, range: 1200, gain: 0.71, priority: 9, duck: 0.52 },
  guitar: { duration: 0, loop: true, range: 72, gain: 0.31, lowpass: 1250, priority: 3 },
  funicularCable: { duration: 4.8, loop: true, range: 100, gain: 0.27, priority: 3 },
  ferryHorn: { duration: 3.8, range: 850, refDistance: 120, gain: 0.57, priority: 7, duck: 0.3 },
  crowd: { duration: 9.6, loop: true, range: 220, gain: 0.38, priority: 2 },
  rigging: { duration: 7.3, loop: true, range: 175, gain: 0.28 },
  forestWind: { duration: 6.4, loop: true, range: 175, gain: 0.31 },
  sheepBells: { duration: 2.85, range: 230, gain: 0.38, priority: 3 },
  cattle: { duration: 3.3, range: 260, gain: 0.49, priority: 3 },
  levada: { duration: 5.5, loop: true, range: 72, gain: 0.46, priority: 2 },
  accordion: { duration: 0, loop: true, range: 205, gain: 0.47, priority: 3 },
  grill: { duration: 4.1, loop: true, range: 55, gain: 0.26, priority: 2 },
});

export const SURFACE_NAMES = Object.freeze({
  [SURF.CALCADA]: 'Calçada', [SURF.SETT]: 'Sett', [SURF.ASPHALT]: 'Asphalt', [SURF.GRASS]: 'Grass',
  [SURF.WOOD]: 'Wood', [SURF.SAND]: 'Sand', [SURF.DIRT]: 'Dirt', [SURF.GRAVEL]: 'Gravel',
  [SURF.METAL]: 'Metal', [SURF.CONCRETE]: 'Concrete',
});

const STEPS = {
  [SURF.CALCADA]: [0.09, 0.59, 290, 0.15, 2],
  [SURF.SETT]: [0.075, 0.48, 204, 0.23, 3],
  [SURF.ASPHALT]: [0.055, 0.22, 126, 0.32, 2],
  [SURF.GRASS]: [0.055, 0.11, 92, 0.51, 4],
  [SURF.WOOD]: [0.16, 0.31, 169, 0.14, 2],
  [SURF.SAND]: [0.04, 0.05, 78, 0.62, 5],
  [SURF.DIRT]: [0.06, 0.07, 89, 0.48, 4],
  [SURF.GRAVEL]: [0.06, 0.35, 122, 0.6, 6],
  [SURF.METAL]: [0.14, 0.42, 460, 0.16, 2],
  [SURF.CONCRETE]: [0.078, 0.31, 211, 0.24, 2],
};

function stepVoice(surface, variant, random) {
  const [ring, click, base, scuff, grains] = STEPS[surface] ?? STEPS[SURF.ASPHALT];
  const freq = base * (0.92 + random() * 0.18);
  const toe = 0.105 + 0.009 * variant;
  const grit = Array.from({ length: grains }, () => [0.016 + random() * 0.15, 0.012 + random() * 0.012]);
  return (t, noise, low) => {
    const heel = smooth(t / 0.004) * Math.exp(-t / 0.036);
    const toeEnvelope = t > toe ? smooth((t - toe) / 0.005) * Math.exp(-(t - toe) / 0.032) : 0;
    let crunch = 0;
    for (const [at, width] of grit) if (t > at && t < at + width) crunch += envelope(t - at, width, 0.003, 0.008);
    const body = sin(TAU * freq * t) + 0.32 * sin(TAU * freq * 2.77 * t);
    return 0.29 * low * (heel + toeEnvelope) + ring * body * Math.exp(-t / (ring * 0.32))
      + click * noise * Math.exp(-t / 0.011) * 0.67
      + (noise * 0.63 + low * 1.2) * scuff * (crunch / 3 + toeEnvelope * 0.35);
  };
}

export const BELL_PARTIALS = Object.freeze([0.497, 1, 1.196, 1.504, 2.003, 2.416, 2.66, 3.02, 4.17]);
const BELL_LEVELS = [0.26, 0.36, 0.42, 0.17, 0.34, 0.105, 0.089, 0.055, 0.03];
const BELL_DECAY = [2.4, 1.65, 1.25, 0.92, 0.74, 0.39, 0.28, 0.20, 0.13];

function bellVoice(variant, rate) {
  const prime = [218, 241, 276, 302, 354, 389, 428, 474][variant % 8];
  const modes = new Float64Array(BELL_PARTIALS.length * 8);
  for (let i = 0; i < BELL_PARTIALS.length; i++) {
    const omega = TAU * prime * BELL_PARTIALS[i] / rate;
    const decay = Math.exp(-1 / (rate * BELL_DECAY[i]));
    for (let side = 0; side < 2; side++) {
      const offset = i * 8 + side * 4;
      const angle = omega * (side ? 1.0035 : 1);
      modes[offset + 1] = -Math.sin(angle) / decay * BELL_LEVELS[i] * (side ? 0.13 : 1);
      modes[offset + 2] = 2 * Math.cos(angle) * decay;
      modes[offset + 3] = decay ** 2;
    }
  }
  return (t, noise) => {
    let chord = 0;
    for (let i = 0; i < modes.length; i += 4) {
      const current = modes[i];
      chord += current;
      modes[i] = modes[i + 2] * current - modes[i + 3] * modes[i + 1];
      modes[i + 1] = current;
    }
    return 0.57 * chord + noise * 0.17 * Math.exp(-t * 58);
  };
}

function tramBell(t, variant) {
  let tone = 0;
  const pitch = variant === 1 ? 0.94 : 1;
  for (const offset of [0, 0.22]) {
    const s = t - offset;
    if (s >= 0) tone += smooth(s / 0.004) * (0.48 * sin(TAU * 912 * pitch * s) * Math.exp(-8 * s)
      + 0.28 * sin(TAU * 1513 * pitch * s) * Math.exp(-12 * s) + 0.16 * sin(TAU * 2035 * pitch * s) * Math.exp(-18 * s));
  }
  return 0.78 * tone;
}

function wildlifeVoice(name, variant, random) {
  const bird = name === 'bird';
  const gull = name === 'gull';
  const birdPitch = [2140, 2960, 3780, 2590, 4320, 3210][variant];
  const count = bird ? 5 + variant % 3 : gull ? 3 : 4;
  const calls = Array.from({ length: count }, (_, i) => {
    const f = bird ? birdPitch * (0.8 + random() * 0.34) : gull ? 670 + i * 172 : 125 + 29 * variant;
    return [i * (bird ? 0.39 : gull ? 0.58 : 0.49) + random() * 0.08,
      bird ? 0.12 + random() * 0.15 : gull ? 0.31 + random() * 0.15 : 0.20, f];
  });
  return (t, noise) => {
    let value = 0;
    for (const [offset, duration, f] of calls) {
      const s = t - offset;
      if (s <= 0 || s >= duration) continue;
      const env = envelope(s, duration, gull ? 0.068 : 0.014, 0.075);
      const sweep = f * (s + (bird ? (variant % 2 ? -0.75 : 0.64) : gull ? -0.48 : -0.18) * s * s);
      const phase = TAU * sweep + (gull ? 1.9 * sin(TAU * 12 * s) : 0.35 * sin(TAU * 9 * s));
      const tone = sin(phase) + (bird ? 0.1 : 0.38) * sin(2 * phase) + (gull ? 0.15 * sin(3 * phase) : 0);
      const pulse = bird ? 1 : gull ? 0.68 + 0.32 * sin(TAU * 23 * s) : 0.27 + 0.73 * sin(TAU * 32 * s) ** 2;
      value += env * pulse * (0.57 * tone + (bird ? 0.015 : 0.14) * noise);
    }
    return value;
  };
}

function bedVoice(name, variant) {
  switch (name) {
    case 'traffic': return (t, noise, mid, deep) => {
      const pass = 0.5 + 0.22 * sin(TAU * 0.29 * t) + 0.2 * sin(TAU * 0.71 * t + 0.3);
      return mid * 0.69 + deep * 2.0 + pass * (sin(TAU * 63 * t + 1.2 * sin(4 * t)) * 0.12
        + sin(TAU * 104 * t + 1.5 * sin(3 * t)) * 0.055 + 0.09 * noise);
    };
    case 'wind': return (t, noise, mid, deep) => {
      const gust = 0.44 + 0.26 * sin(2.2 * t) + 0.18 * sin(0.78 * t + 0.8) + 0.09 * sin(5.2 * t);
      return gust * (mid * 1.28 + deep * 3.8 + noise * 0.09);
    };
    case 'waves': return (t, noise, mid, deep) => {
      const cycle = ((t + 0.8) % 12) / 12;
      const breaker = smooth((cycle - 0.17) / 0.20) * Math.exp(-11 * Math.max(0, cycle - 0.37));
      const wash = smooth((cycle - 0.32) / 0.18) * (1 - smooth((cycle - 0.65) / 0.33));
      return (0.18 + breaker * 1.44) * (mid * 1.15 + deep * 2.3) + noise * (breaker * 0.2 + wash * 0.32);
    };
    case 'rain': return (t, noise, mid, deep) => {
      const drops = (0.37 + 0.23 * sin(13 * t) ** 2 + 0.23 * sin(31 * t) ** 2);
      return (noise - mid) * drops * 0.62 + 0.69 * mid + 0.85 * deep;
    };
    case 'tramMotor': return (t, noise, mid) => {
      const phase = TAU * 113 * t + 1.2 * sin(TAU * 1.25 * t);
      return 0.24 * sin(phase) + 0.18 * sin(phase * 2 + 0.6 * sin(phase))
        + 0.095 * sin(phase * 5.02) + 0.06 * noise + mid * 0.48;
    };
    case 'funicularCable': return (t, noise, mid, deep) => {
      const sheave = 0.35 + sin(TAU * 6.4 * t) ** 8 * 0.65;
      const pitch = TAU * 47 * t + sin(t * 3);
      return sheave * (0.15 * sin(pitch) + 0.07 * sin(pitch * 8.13) + 0.25 * noise)
        + 0.62 * mid + 1.4 * deep;
    };
    case 'ferryHorn': return (t, noise) => {
      const phase = TAU * (112 + variant * 5) * (t - 0.024 * (1 - Math.exp(-t * 6)));
      return envelope(t, 3.71, 0.16, 0.68) * (sin(phase) * 0.44 + sin(phase * 1.445) * 0.34
        + sin(phase * 2.002) * 0.20 + 0.07 * sin(phase * 2.89) + noise * 0.035);
    };
    case 'crowd': return (t, noise, mid, deep) => {
      const babble = 0.64 + 0.16 * sin(8.7 * t) + 0.12 * sin(15.3 * t + 0.7);
      const lift = sin(1.94 * t) ** 8;
      const murmur = TAU * (141 + 7 * variant) * t + 4.2 * sin(4.4 * t);
      return babble * (mid * 0.92 + deep * 2.35 + noise * 0.095 + 0.058 * sin(murmur))
        + lift * (0.11 * sin(1.59 * murmur) + 0.06 * sin(3.21 * murmur));
    };
    case 'rigging': return (t, noise, mid) => {
      const rattle = Math.exp(-24 * ((t * 1.41 + 0.13 * sin(t * 4)) % 1));
      const clink = Math.exp(-32 * ((t * 2.39 + 0.14 * sin(t * 5)) % 1));
      return rattle * (0.37 * sin(TAU * 830 * t) + 0.17 * sin(TAU * 1337 * t) + 0.26 * noise)
        + 0.18 * clink * sin(TAU * 1945 * t) + mid * 0.12;
    };
    case 'forestWind': return (t, noise, mid, deep) => {
      const leaves = 0.58 + 0.25 * sin(3.1 * t) + 0.16 * sin(1.1 * t + 0.5);
      return variant === 0 ? leaves * (1.1 * mid + 0.84 * deep + 0.25 * (noise - mid))
        : leaves ** 2 * (0.8 * mid + 0.49 * (noise - mid) * (0.69 + 0.31 * sin(19 * t)));
    };
    case 'sheepBells': return (t, noise) => {
      let sum = 0;
      for (let i = 0; i < 4; i++) {
        const s = t - i * (0.53 + variant * 0.027) - (i % 2) * 0.08;
        if (s <= 0 || s >= 0.8) continue;
        const phase = TAU * (460 + 57 * i + variant * 16) * s;
        sum += smooth(s / 0.006) * Math.exp(-s * 8) * (0.3 * sin(phase)
          + 0.19 * sin(phase * 1.38) + 0.11 * sin(phase * 2.33) + 0.04 * noise);
      }
      return sum;
    };
    case 'cattle': return (t, noise, mid) => {
      const phase = TAU * ((78 + variant * 4) * t + 18 * Math.sin(t * 1.6));
      const voice = 0.41 * sin(phase) + 0.23 * sin(phase * 2) + 0.20 * sin(phase * 4) + 0.13 * sin(phase * 7);
      return envelope(t, 2.64 + variant * 0.13, 0.33, 0.67) * (voice * 0.68 + 0.12 * mid + 0.048 * noise);
    };
    case 'levada': return (t, noise, mid) => {
      const glints = sin(10.73 * t + 1.9 * sin(t * 13.3)) ** 6;
      return (0.14 + 0.31 * glints) * (noise - mid) + 0.62 * mid
        + 0.048 * sin(TAU * (1093 * t + 0.29 * sin(60 * t))) * glints;
    };
    case 'grill': return (t, noise, mid) => {
      const pop = sin(42.4 * t + 1.8 * sin(137 * t)) ** 16;
      return (noise - mid) * (0.26 + 0.52 * pop) + 0.2 * mid * (0.4 + pop);
    };
    case 'cicadas': return (t, noise) => {
      const rasp = 0.24 + 0.76 * sin(TAU * 52.7 * t) ** 6;
      const chorus = 0.56 + 0.23 * sin(2.9 * t) + 0.19 * sin(4.1 * t + 1.3);
      return chorus * rasp * (0.26 * sin(TAU * 3840 * t) + 0.26 * sin(TAU * 4387 * t) + 0.31 * noise);
    };
    case 'crickets': return (t, noise) => {
      const a = smooth((sin(TAU * 1.32 * t) - 0.27) * 2.4) * sin(TAU * 17.73 * t) ** 8;
      const b = smooth((sin(TAU * 1.09 * t + 2.4) - 0.39) * 2.4) * sin(TAU * 20.25 * t) ** 6;
      return a * (0.29 * sin(TAU * 4230 * t) + 0.05 * noise) + b * 0.24 * sin(TAU * 4971 * t);
    };
    case 'tramCurve': return (t, noise) => {
      const phase = TAU * (840 * t + 177 * t * t) + 3.2 * sin(TAU * 13 * t);
      return envelope(t, 1.44, 0.19, 0.28) * (0.31 * sin(phase) + 0.22 * sin(phase * 1.71) + 0.11 * noise)
        * (0.68 + 0.32 * sin(TAU * 4.8 * t) ** 2);
    };
    case 'horn': return (t, noise) => {
      const f = 126 + 14 * variant;
      const base = TAU * f * (t - 0.031 * (1 - Math.exp(-t * 5))) + 0.68 * sin(TAU * 4.5 * t);
      return envelope(t, 3.73, 0.22, 0.9) * (0.35 * sin(base) + 0.28 * sin(base * 1.24)
        + 0.23 * sin(base * 2 + 0.6 * sin(base)) + 0.115 * sin(base * 3.01) + 0.027 * noise);
    };
    case 'thunder': return (t, noise, mid, deep) => {
      const roll = Math.exp(-t * 0.46) * (0.54 + 0.23 * sin(7 * t) + 0.17 * sin(5.4 * t + 2));
      const knocks = Math.exp(-17 * Math.abs(t - 0.13)) + 0.7 * Math.exp(-11 * Math.abs(t - 0.74))
        + 0.3 * Math.exp(-5 * Math.abs(t - 1.48));
      return (mid * 1.43 + deep * 13 + 0.15 * sin(TAU * (37 * t - 0.54 * t * t))) * roll
        + noise * knocks * 0.57;
    };
    default: throw new RangeError(`Unknown voice: ${name} ${variant}`);
  }
}

export function guitarPhrase(variant = 0) {
  const random = mulberry32(hash32(8723, variant));
  const root = [50, 52, 48, 55][variant % 4];
  const chords = [[0, 3, 7, 12], [7, 11, 14, 17], [7, 11, 14, 17], [0, 3, 7, 12]];
  const beat = 0.385 + random() * 0.05;
  const notes = [];
  for (let bar = 0; bar < 8; bar++) {
    const chord = chords[bar >> 1];
    const bass = root + chord[0] - (chord[0] > 4 ? 12 : 0);
    const last = bar === 7;
    for (let pulse = 0; pulse < 4; pulse++) {
      const t = (bar * 4 + pulse) * beat;
      const pitch = pulse === 0 ? bass : root + chord[1 + Math.floor(random() * 3)] + 12;
      notes.push({ t, note: last && pulse > 1 ? root + 12 : pitch, gain: pulse === 0 ? 0.69 : 0.48 });
      if (!last && pulse !== 0 && random() < 0.38) {
        notes.push({ t: t + beat * 0.49, note: root + chord[1 + Math.floor(random() * 3)] + 12, gain: 0.29 });
      }
    }
  }
  return { duration: 32 * beat, notes };
}

function pluck(note, variant, rate) {
  const random = mulberry32(hash32(0xface, variant, note));
  const samples = new Float32Array(Math.floor(rate * 0.83));
  const pair = hz(note + (note < 61 ? 12 : 0)) * (1.002 + random() * 0.0025);
  for (const [frequency, delay, factor, stiffness] of [[hz(note), 0, 1, 0.00006], [pair, 34, 0.53, 0.000085]]) {
    for (let h = 1; h <= 7; h++) {
      const angle = TAU * frequency * h * (1 + h * h * stiffness) / rate;
      if (angle > Math.PI) break;
      const decay = Math.exp(-(3.3 + h * 2) / rate);
      const coefficient = 2 * Math.cos(angle) * decay, loss = decay ** 2;
      let previous = -Math.sin(angle) * h ** -0.78 * factor / decay, current = 0;
      for (let i = delay; i < samples.length; i++) {
        samples[i] += current;
        const next = coefficient * current - loss * previous;
        previous = current;
        current = next;
      }
    }
  }
  for (let i = 0; i < samples.length; i++) {
    samples[i] = (0.35 * samples[i] + (2 * random() - 1) * 0.17 * Math.exp(-i / 46))
      * smooth(i / 69) * smooth((samples.length - i) / (rate * 0.045));
  }
  return samples;
}

function guitarPcm(variant, rate) {
  const { duration, notes } = guitarPhrase(variant);
  const out = new Float32Array(Math.round(duration * rate));
  const bank = new Map();
  for (const { t, note, gain } of notes) {
    const start = Math.round(t * rate);
    if (!bank.has(note)) bank.set(note, pluck(note, variant, rate));
    const samples = bank.get(note);
    for (let i = 0; i < samples.length; i++) out[(start + i) % out.length] += gain * samples[i];
  }
  return out;
}

export function accordionPhrase(variant = 0) {
  const random = mulberry32(hash32(1266, variant));
  const tonic = 58 + variant % 4;
  const beat = 0.315 + random() * 0.045;
  const notes = [];
  for (let bar = 0; bar < 8; bar++) {
    const root = tonic + [0, 0, 5, 0, 7, 5, 7, 0][bar];
    const chord = [0, 4, 7].map(offset => root + offset);
    notes.push({ t: bar * 2 * beat, note: root - 24, length: 0.67 * beat, gain: 0.33 });
    for (const note of chord) {
      notes.push({ t: (bar * 2 + 1) * beat, note: note - 12, length: 0.58 * beat, gain: 0.12 });
    }
    for (let pulse = 0; pulse < 4; pulse++) {
      if (pulse === 3 && random() < 0.65 && bar < 7) continue;
      const pitch = bar === 7 ? tonic + 12 : chord[Math.floor(random() * chord.length)] + 12 + (pulse === 1 ? 2 : 0);
      notes.push({ t: (bar * 2 + pulse * 0.5) * beat, note: pitch, length: 0.47 * beat, gain: 0.42 - pulse * 0.035 });
    }
  }
  return { duration: 16 * beat, notes };
}

function reedNote(note, length, rate) {
  const frequency = hz(note), pcm = new Float32Array(Math.ceil(rate * length));
  const harmonics = Math.min(7, Math.floor(rate / (2.018 * frequency)));
  for (const [tuning, gain] of [[1, 1], [1.009, 0.53]]) {
    for (let h = 1; h <= harmonics; h++) {
      const angle = TAU * h * frequency * tuning / rate;
      const coefficient = 2 * Math.cos(angle);
      let previous = -sin(angle) * gain / (h * 1.8), current = 0;
      for (let i = 0; i < pcm.length; i++) {
        pcm[i] += current;
        const next = coefficient * current - previous;
        previous = current;
        current = next;
      }
    }
  }
  for (let i = 0; i < pcm.length; i++) {
    const t = i / rate;
    pcm[i] *= envelope(t, length, 0.028, 0.044) * (0.90 + 0.10 * sin(TAU * 6 * t));
  }
  return pcm;
}

function accordionPcm(variant, rate) {
  const { duration, notes } = accordionPhrase(variant);
  const out = new Float32Array(Math.round(duration * rate)), bank = new Map();
  for (const { t, note, length, gain } of notes) {
    const first = Math.round(t * rate), key = `${note}/${length}`;
    if (!bank.has(key)) bank.set(key, reedNote(note, length, rate));
    const pcm = bank.get(key);
    for (let i = 0; i < pcm.length && first + i < out.length; i++) out[first + i] += pcm[i] * gain;
  }
  return out;
}

export function synthesize(name, variant = 0, surface = SURF.ASPHALT, rate = SAMPLE_RATE) {
  const voice = SOUNDS[name];
  if (!voice || !Object.hasOwn(SOUNDS, name)) throw new RangeError(`Unknown sound: ${name}`);
  if (name === 'guitar') return guitarPcm(variant, rate);
  if (name === 'accordion') return accordionPcm(variant, rate);
  const index = Object.keys(SOUNDS).indexOf(name);
  const random = mulberry32(hash32(0x155a, index, variant, surface));
  const signal = name === 'footstep' ? stepVoice(surface, variant, random)
    : name === 'church' ? bellVoice(variant, rate) : name === 'tramBell' ? t => tramBell(t, variant)
      : ['bird', 'gull', 'frog'].includes(name) ? wildlifeVoice(name, variant, random) : bedVoice(name, variant);
  const length = Math.round(voice.duration * rate);
  const overlap = voice.loop ? Math.round(rate * 0.13) : 0;
  const data = new Float32Array(length + overlap);
  let mid = 0, deep = 0;
  for (let i = 0; i < data.length; i++) {
    const noise = 2 * random() - 1;
    mid += (noise - mid) * 0.12;
    deep += (noise - deep) * 0.009;
    const t = i / rate;
    const fade = voice.loop ? 1 : envelope(t, voice.duration, 0.004, 0.045);
    data[i] = Math.max(-1, Math.min(1, fade * signal(t, noise, mid, deep)));
  }
  for (let i = 0; i < overlap; i++) {
    const mix = smooth(i / overlap);
    data[i] = data[length + i] * (1 - mix) + data[i] * mix;
  }
  if (!voice.loop) data[0] = data[length - 1] = 0;
  return data.subarray(0, length);
}

export function impulse(room, rate) {
  const [duration, decay, early] = {
    alley: [0.76, 6.9, [0.026, 0.047, 0.071, 0.108]],
    plaza: [1.01, 5.7, [0.049, 0.087, 0.141, 0.203]],
    country: [0.30, 12.5, [0.018, 0.071]],
  }[room];
  const random = mulberry32(hash32(4413, duration * 1000));
  const out = new Float32Array(Math.round(rate * duration));
  let low = 0;
  for (let i = Math.round(rate * 0.016); i < out.length; i++) {
    const t = i / rate;
    const white = 2 * random() - 1;
    low += 0.24 * (white - low);
    out[i] = (white * 0.17 + low * 0.48) * Math.exp(-t * decay) * smooth((duration - t) / 0.08);
  }
  early.forEach((delay, i) => { out[Math.round(rate * delay)] += 0.8 / (i + 1); });
  return out;
}
