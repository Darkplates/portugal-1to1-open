import { compactBody } from './traffic-finish.js';
import { ROAD, STYLE } from '../../shared/enums.js';

// Choose the skin once per simulated vehicle. A lane change or tile seam
// must not turn a coach into a city bus. Never change the simulated length.
const variants = new WeakMap();
export function roadSkin(car) {
  if (car.service) return car.service;
  if (car.model === 'saloon' && car.seed % 11 === 0) return 'patrol';
  if (car.model === 'crossover') return compactBody(car.model,car.seed);
  if (car.model !== 'bus' && car.model !== 'motorbike') return car.model;
  if (variants.has(car)) return variants.get(car);
  const { cls, style } = car.lane.path;
  let skin = car.model;
  if (car.model === 'bus') {
    if (cls === ROAD.MOTORWAY || cls === ROAD.TRUNK || cls === ROAD.LINK) {
      if (car.seed & 1) skin = 'expressBus';
      else if (style === STYLE.SUBURBAN_GENERIC) skin = 'regionalBus';
    } else if (style === STYLE.SUBURBAN_GENERIC) skin = 'regionalBus';
  } else if (style === STYLE.PORTO_HISTORIC && cls >= ROAD.TERTIARY &&
      cls <= ROAD.RESIDENTIAL && (car.seed & 3) === 0) {
    // A compact tricycle variant on the short two-wheeler footprint.
    skin = 'compactTuk';
  }
  variants.set(car,skin);
  return skin;
}

// The ordinal is shared by all vehicles of a departure in both replay and
// live simulation. Service IDs, collision positions and dwell times survive.
export function departureSkin(pose) {
  if (pose.route !== 'Alfa-Norte' && pose.route !== 'Douro-Rabelo') return pose.model;
  const alternate = Number(pose.id?.slice(pose.id.lastIndexOf('/')+1)) % 2 === 1;
  if (alternate && pose.route === 'Alfa-Norte') return pose.index ? 'intercityCoach' : 'intercityCab';
  if (alternate && pose.route === 'Douro-Rabelo') return 'riverCruise';
  return pose.model;
}

// Use the angular change between neighbouring car centres to estimate
// curvature. Account for the rear cab facing against the direction of travel.
export function pendularRoll(poses, i) {
  const p = poses[i];
  const a = poses[i-1]?.id === p.id ? poses[i-1] : p;
  const b = poses[i+1]?.id === p.id ? poses[i+1] : p;
  if (a === b) return 0;
  const heading = v => v.yaw + (v.index === 5 ? Math.PI : 0);
  const span = Math.hypot(a.at.e-b.at.e,a.at.n-b.at.n);
  if (span < 1) return 0;
  const lean = Math.sin(heading(a)-heading(b))*p.speed**2/(span*9.81)*.52;
  return (p.index === 5 ? -1 : 1)*Math.max(-.085,Math.min(.085,lean));
}
