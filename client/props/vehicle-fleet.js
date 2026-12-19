import { hash32 } from '../../shared/hash.js';

// Metres, facing -Z. Cabin stations are fractions of the body half-length.
export const CAR_BODIES = Object.freeze({
  hatchback: { length: 4.06, width: 1.77, belt: .78, roof: 1.47, cabin: [-.51, -.18, .56, .86], tyre: .30 },
  saloon: { length: 4.61, width: 1.84, belt: .78, roof: 1.43, cabin: [-.49, -.18, .34, .64], tyre: .31 },
  estate: { length: 4.65, width: 1.87, belt: .83, roof: 1.53, cabin: [-.50, -.20, .66, .90], tyre: .32 },
  crossover: { length: 4.47, width: 1.92, belt: .95, roof: 1.68, cabin: [-.49, -.18, .60, .85], tyre: .35 },
  van: { length: 4.59, width: 1.87, belt: 1.04, roof: 1.94, cabin: [-.62, -.31, .82, .94], tyre: .33 },
});

export const CAR_SHARES = Object.freeze({ hatchback: 43, saloon: 9, estate: 14, crossover: 22, van: 12 });
const fleet = Object.entries(CAR_SHARES);
const paints = [0xe8e8e1, 0xd7d8d6, 0xa2a8ad, 0x7d8388, 0x4e555c, 0x373c42, 0x24282d,
  0x30475e, 0x25394f, 0x8c3639, 0x566367, 0xccccca];

export function carBody(seed) {
  let choice = hash32(seed, 160) / 0x100000000 * 100;
  for (const [model, share] of fleet) {
    choice -= share;
    if (choice < 0) return model;
  }
  return 'van';
}

export function carPaint(seed, model) {
  const index = hash32(seed, 35);
  return model === 'van' && index % 4 !== 0 ? 0xe8e8e1 : paints[index % paints.length];
}

export function isCarBody(model) {
  return Object.hasOwn(CAR_BODIES, model);
}

export function isFleetVehicle(model) {
  return isCarBody(model) || model === 'taxiGreen' || model === 'taxiBeige';
}
