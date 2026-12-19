import { model as infrastructureModel } from '../infrastructure/models.js';
﻿import { hash32 } from '../../shared/hash.js';
import { crowdMidGeometry } from '../characters/crowd-lod-geometry.js';
import { carBody, isFleetVehicle } from '../props/vehicle-fleet.js';
import { linearRGB } from '../props/catalog.js';
import { compactBody, movingPaint, kerbPaint, fleetGeometry } from './traffic-finish.js';
import { bodyScale } from './street-cars.js';
import { bow, detailedWheel, patchMixedVehicle, smoothVehicleGeometry, VEHICLE_CLOSE_DISTANCE,
  vehicleBevel, vehiclePatch, withVehicleShadow } from './vehicle-detail.js';
import { scale as qualityScale } from '../engine/quality-budgets.js';
import { visitVehicleLods } from '../props/vehicle-material.js';
import { crowdFeet, crowdHipDrop, HIP } from './crowd-gait.js';
import { crowdGeometry, crowdImpostorGeometry, SHOE_SIDE, SOLE_OFFSET } from './crowd-geometry.js';
import { crowdColors, crowdFragment, crowdNormal, crowdPosition, crowdShadowPosition, crowdSurface,
  crowdTints, crowdVertex as baseCrowdVertex } from './crowd-shader.js';
import { rainShellColor, umbrellaColor } from './crowd-weather.js';
import { BOAT_MODELS, fishingBoatColor, fishingBoatGeometry } from './fishing-geometry.js';
import { MARINA_BOAT_DIMENSIONS, marinaBoatColor, marinaBoatGeometry } from './marina-geometry.js';
import { activityGeometry } from './context-geometry.js';
import { civicGeometry } from './civic-geometry.js';
import { ANIMAL_MODELS, animalGeometry, birdGeometry, BEACH_MODELS, beachGeometry } from './outdoor-geometry.js';
import { createLifeVehicleMaterial, PARKED_FADE_OFFSET } from './parked-vehicles.js';
import { CONSISTS } from './transit.js';
import { VEHICLES, QUALITY } from './simulation.js';
import { ruralGeometry } from './rural-geometry.js';
import { coastGeometry } from './coast-geometry.js';
import { festivalGeometry } from './festival-geometry.js';
import { fitBridgeRoadWheels } from './bridge-road-contact.js';
import { MAX_WALKER_SHADOWS, WalkerLod, WALKER_MID, WALKER_MID_END, WALKER_MID_FULL, WALKER_NEAR, WALKER_NEAR_END } from './walker-lod.js';
import { pedestrianBypass } from './walker-clearance.js';
import { NARROW_WALKER_SPACE, WALKER_SPACE } from './walker-space.js';

// Use the same visibility predicate in the colour, depth and distance passes.
const crowdVertex = baseCrowdVertex.replace('bool hairMatch =', `
    if (tint == 19.0 && (venue != 0.0 || lifeWalk.x <= -2.0 || mod(lifeLook.w, 5.0) != 1.0)) {
      transformed = vec3(0.0);
      return;
    }
    bool hairMatch =`);

export { WALKER_MID_FULL, WALKER_NEAR_END } from './walker-lod.js';

const TYRE = 0x24252a, METAL = 0x737b81, GLASS = 0x324653, WINDSCREEN = 0x405964;
const LIGHT = 0xffe6b1, BRAKE = 0xb72622, WHITE = 0xf2eee3, YELLOW = 0xf2b51f;
const TRAFFIC_PAINT = [0x9b273b, 0x304c67, 0x46534c, 0xa0a5a8, 0x55585a, 0x535348, 0xd8d1c4, 0x748c91, 0xf6f1e2];
const BEACH_PAINT = [0xb53746, 0x1b638d, 0x18928b, 0xce7d28, 0x3f79b6, 0xd7ae39, 0x8462a2];
const MARINA_MODELS = MARINA_BOAT_DIMENSIONS.map(({ model }) => model);
const CLOTHES = [0x426369, 0x8c1f3a, 0x977342, 0x6a677f, 0xca9f73, 0x4d5650, 0x3f4e76, 0xc3b89f, 0x567787, 0x494547];
const SKIN = [0xe8b58c, 0xd6aa82, 0xb67c59, 0x956346, 0x794b3a, 0xb58a6a];
const ZERO = Object.freeze([0, 0, 0]);
const trafficModel = model => model === 'patrol' || isFleetVehicle(model);
const closeTransit = new Set(['bus', 'busStcp', 'expressBus', 'regionalBus', 'tukTuk',
  'compactTuk', 'tram', 'portoTram', 'articulatedCab', 'articulatedCoach', 'metroPortoCab', 'metroPortoCoach']);
// Dedicated colour-only source budgets for the 25 m vehicle meshes. The
// shared quality scale and the original caster budgets apply separately.
const FLEET_CLOSE_BUDGET = { high: 3_000 };
const TRANSIT_CLOSE_BUDGET = { high: 4_500 };
const scaleOne = Object.freeze([1, 1, 1]);
const slatePaint = new Float32Array(linearRGB(0x566367));
const greenPaint = linearRGB(0x204538);
const vehicleSuffix = ['', '@mid', '@far'];
const SHADOW_ATTRIBUTES = ['gait', 'look', 'feet', 'rain'];

// Geometry uses metres, with Y up, vehicle noses at -Z and road contact at Y=0.
class Form {
  constructor(THREE, detail = 0, rail = false) {
    Object.assign(this, { THREE, detail, rail, points: [], colors: [], tint: [], glow: [], pivots: [], joints: [], palette: new Map() });
  }

  triangle(points, color, tint, glow, pivot, joint) {
    if (!this.palette.has(color)) this.palette.set(color, new this.THREE.Color(color).toArray());
    const rgb = this.palette.get(color);
    for (const point of points) {
      this.points.push(...point); this.colors.push(...rgb);
      this.tint.push(tint); this.glow.push(glow);
      this.pivots.push(...pivot); this.joints.push(joint);
    }
  }

  face(points, color, tint = 0, glow = 0, pivot = ZERO, joint = 0) {
    for (let i = 2; i < points.length; i++) this.triangle([points[0], points[i - 1], points[i]], color, tint, glow, pivot, joint);
  }

  box(x, y, z, w, h, d, color, tint = 0, glow = 0, pivot = ZERO, joint = 0) {
    const a = x - w / 2, b = x + w / 2, c = y - h / 2, e = y + h / 2, f = z - d / 2, g = z + d / 2;
    const faces = [
      [[a,c,f],[a,e,f],[b,e,f],[b,c,f]], [[a,c,g],[b,c,g],[b,e,g],[a,e,g]],
      [[a,c,f],[a,c,g],[a,e,g],[a,e,f]], [[b,c,f],[b,e,f],[b,e,g],[b,c,g]],
      [[a,e,f],[a,e,g],[b,e,g],[b,e,f]], [[a,c,f],[b,c,f],[b,c,g],[a,c,g]],
    ];
    for (const face of faces) this.face(face, color, tint, glow, pivot, joint);
  }

  // Each cross section is clockwise when viewed from the nose.
  shell(rows, color, tint = 0, bevel = 0, crown = 0) {
    const ring = ([z, lowerWidth, upperWidth, base, top]) => {
      const lower = lowerWidth / 2, upper = upperWidth / 2;
      const corners = [[-lower,base,z],[-upper,top,z],[upper,top,z],[lower,base,z]];
      if (!this.detail || !bevel) return corners;
      const radius = Math.min(bevel, (top - base) * .19, lower * .27, upper * .27);
      const segments = this.detail === 2 ? 6 : 3;
      const quarter = corners.map((p,i) => {
        const trim = corner => {
          const length = Math.hypot(corner[0]-p[0],corner[1]-p[1]);
          return p.map((v,k) => v+(corner[k]-v)*radius/length);
        };
        const a = trim(corners[(i+3)%4]), b = trim(corners[(i+1)%4]);
        return Array.from({length:segments+1},(_,j) => {
          const t = j/segments, u = 1-t;
          return p.map((v,k) => u*u*a[k]+2*u*t*v+t*t*b[k]);
        });
      });
      if (!crown) return quarter.flat();
      const left = quarter[1].at(-1), right = quarter[2][0], spans = this.detail === 2 ? 18 : 10;
      const bows = Array.from({length:spans-1},(_,i) => {
        const t = (i+1)/spans;
        return [left[0]+(right[0]-left[0])*t,top+crown*bow(t)**2,z];
      });
      return [...quarter[0],...quarter[1],...bows,...quarter[2],...quarter[3]];
    };
    const bows = rows.flatMap((a,i) => {
      const b = rows[i+1];
      if (!this.detail || !bevel || !b || a.slice(1).every((v,k) => v === b[k+1])) return [a];
      const count = this.detail === 2 ? 6 : 3;
      return Array.from({length:count},(_,j) => {
        const t = j/count, curved = t + .28*bow(t)*Math.sign(b[1]-a[1]);
        return a.map((v,k) => v+(b[k]-v)*(k === 0 ? t : curved));
      });
    });
    const rings = bows.map(ring);
    this.face(rings[0], color, tint);
    this.face(rings.at(-1).slice().reverse(), color, tint);
    for (let i = 1; i < rings.length; i++) {
      const a = rings[i - 1], b = rings[i];
      for (let j = 0; j < a.length; j++) {
        const k = (j + 1) % a.length;
        this.face([a[j], b[j], b[k], a[k]], color, tint);
      }
    }
  }

  wheel(x, y, z, width, radius, sides = 8) {
    if (this.detail) {
      const near = (points, color) => this.face(points, color);
      const positions = x ? [Math.sign(x)] : [-1, 1];
      for (const side of positions) {
        const outer = x + side * width / 2;
        detailedWheel(near, [outer,y,z], side, radius, Math.min(.25, x ? width : width / 2), this.detail, this.rail);
      }
      return;
    }
    const a = [], b = [];
    for (let i = 0; i < sides; i++) {
      const angle = 2 * Math.PI * i / sides;
      const yy = y + Math.sin(angle) * radius, zz = z + Math.cos(angle) * radius;
      a.push([x - width / 2, yy, zz]); b.push([x + width / 2, yy, zz]);
    }
    this.face(a, TYRE); this.face(b.slice().reverse(), TYRE);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      this.face([a[i], b[i], b[j], a[j]], TYRE);
    }
  }

  fitting(x, y, z, w, h, depth, corner, colour, sides = colour, glow = 0) {
    vehicleBevel((points, tone) => this.face(points, tone, 0, tone === colour ? glow : 0),
      [x,y,z], w,h,depth,corner,this.detail,colour,sides);
  }

  sideFitting(side, x, y, z, w, h, depth, corner, colour, sides = colour) {
    vehicleBevel((points,tone) => this.face(points.map(([u,v,t]) => [side*t,v,-side*u]),tone),
      [-side*z,y,x],w,h,depth,corner,this.detail,colour,sides);
  }

  geometry() {
    const T = this.THREE, result = new T.BufferGeometry();
    for (const [name, values, stride] of [
      ['position', this.points, 3], ['color', this.colors, 3], ['lifeTint', this.tint, 1],
      ['lifeGlow', this.glow, 1], ['lifePivot', this.pivots, 3], ['lifeJoint', this.joints, 1],
    ]) result.setAttribute(name, new T.Float32BufferAttribute(values, stride));
    result.computeVertexNormals();
    return this.detail ? smoothVehicleGeometry(T, result) : result;
  }
}

function lights(form, width, z, h, lightWidth = 0.3) {
  for (const sign of [-1, 1]) {
    form.box(sign * width * 0.34, h, -z, lightWidth, 0.15, 0.045, LIGHT, 0, 1);
    form.box(sign * width * 0.36, h, z, lightWidth * 0.65, 0.13, 0.045, BRAKE, 0, 0.64);
  }
}

function blankPlate(f, end, depth, y, width = .52) {
  f.fitting(0,y,end*depth,width+.064,.148,end*.042,.038,TYRE);
  f.box(0,y,end*(depth+.046),width,.105,.005,0xf1f1e9);
  f.box(-end*width*.458,y,end*(depth+.049),width*.08,.105,.004,0x164697);
}

function framedWindscreen(f, end, depth, y, w, h) {
  const depthAt = d => end * (depth + d);
  const contour = [[-w/2,-h/2],[-w/2+.065,h/2],[w/2-.065,h/2],[w/2,-h/2]];
  const face = (ring, color) => f.face(end > 0 ? [...ring].reverse() : ring, color);
  const rim = contour.map(([x, v]) => [x, y + v, depthAt(.049)]);
  const pane = contour.map(([x, v]) => [x * .938, y + v * .911, depthAt(.029)]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    face([rim[i],rim[j],pane[j],pane[i]], 0x18202a);
  }
  vehiclePatch(points => face(points,0x142533),pane,f.detail === 2 ? 8 : 5,f.detail === 2 ? 12 : 7,
    ([x,v,z],u,t) => [x,v,z + end * .065*bow(u)*bow(t)]);
}

// Closed square sections along the vertical/longitudinal plane.
function strut(f, x, y, z, top, end, size, color = TYRE) {
  const scale = size / (2 * Math.hypot(top - y, end - z));
  const dy = (end - z) * scale, dz = (y - top) * scale;
  const ring = (a, b) => [[x-size/2,a-dy,b-dz],[x-size/2,a+dy,b+dz],
    [x+size/2,a+dy,b+dz],[x+size/2,a-dy,b-dz]];
  const a = ring(y, z), b = ring(top, end);
  f.face(a, color);
  f.face([...b].reverse(), color);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    f.face([a[i], b[i], b[j], a[j]], color);
  }
}

// A deep frame with a bevel back to the body. The panes replace the
// front of the solid instead of sitting on another face.
function surround(f, side, x, y, z, height, length, color, rim = TYRE, glow = 0) {
  const ring = (depth, inset) => {
    const a = side * (x + depth), b = height / 2 - inset, c = length / 2 - inset;
    const points = [[a,y-b,z-c],[a,y+b,z-c],[a,y+b,z+c],[a,y-b,z+c]];
    return side > 0 ? points : points.reverse();
  };
  const base = ring(-.016, 0), pane = ring(.041, .047);
  if (!f.detail) f.face(pane, color, 0, glow);
  else vehiclePatch(points => f.face(points, color, 0, glow),pane,f.detail + 1,f.detail + 1,
    ([x,y,z],u,v) => [x + side*.016*bow(u)*bow(v),y,z]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    f.face([base[i],base[j],pane[j],pane[i]], rim);
  }
}

// Assemble windows from adjacent opaque panes and frames. No hidden
// coloured backing plane at the same depth as the glass.
function passengerBays(f, w, start, end, count, sill, top, door, trim, timber = false) {
  const pitch = (end - start) / count;
  for (const s of [-1, 1]) for (let i = 0; i < count; i++) {
    const z = start + pitch * (i + .5);
    if (door(i, s)) {
      if (!f.detail) f.box(s*w/2, (top+.45)/2, z, .13, top-.35, pitch-.045, trim);
      else f.sideFitting(s,w/2-.065,(top+.45)/2,z,pitch-.045,top-.35,.145,.096,trim);
      for (const leaf of [-1, 1]) {
        surround(f, s, w/2+.065, (top+.82)/2, z+leaf*pitch*.235,
          top-.9, pitch*.425, 0x142932, timber ? 0xb0753f : 0x151d27);
        if (f.detail) {
          const handleZ = z + leaf*pitch*.092;
          f.sideFitting(s,w/2+.112,1.14,handleZ,.068,.206,.038,.031,timber ? 0xb69b77 : 0x9ca5ae,0x26303a);
        }
      }
    } else {
      const rail = timber ? 0x613418 : 0x101b23;
      const edge = timber ? .085 : .065;
      const span = pitch-(timber ? .112 : .085);
      const x = s*(w/2 + .046);
      const pane = (bottom, high, color) => {
        const half = span/2;
        const quad = [[x,bottom,z-half],[x,high,z-half],[x,high,z+half],[x,bottom,z+half]];
        if (!f.detail || high-bottom < .15) f.face(s === 1 ? quad : quad.reverse(), color);
        else vehiclePatch(points => f.face(s === 1 ? points : points.reverse(),color),quad,f.detail + 1,f.detail + 2,
          ([x,y,z],u,v) => [x + s*.031*bow(u)*bow(v),y,z]);
      };
      // The top strip is part of the window solid, an opening vent above
      // the larger fixed pane and a deep timber or rubber reveal.
      const transom = top - (timber ? .32 : .38);
      pane(sill,transom-edge, i % 3 === 1 ? 0x385d70 : 0x162f3d);
      pane(transom-edge,transom,rail);
      pane(transom,top, timber ? 0x729196 : 0x537a89);
      const left = z-span/2, right = z+span/2;
      const corners = [[sill,left],[top,left],[top,right],[sill,right]];
      for (let k=0;k<4;k++) {
        const [y0,z0] = corners[k], [y1,z1] = corners[(k+1)%4];
        const back = (y,t) => [s*(w/2-.012), y+(y===top ? edge : -edge), t+(t===left ? -edge/2 : edge/2)];
        const quad = [back(y0,z0),back(y1,z1),[x,y1,z1],[x,y0,z0]];
        f.face(s === 1 ? quad : quad.reverse(), timber ? 0x88451b : rail);
      }
    }
  }
}

function sillPanels(f, half, width, colour, coach = false) {
  for (const side of [-1,1]) for (const fraction of [-.22,.02,.26]) {
    const z = half*fraction, y = coach ? .96 : .888;
    f.sideFitting(side,width-.016,y,z,half*.204,.46,.033,.075,colour,TYRE);
    f.sideFitting(side,width+.017,y+.123,z-.14,.252,.069,.032,.031,0x54636e,TYRE);
    if (coach && fraction > .2) for (let i=0;i<5;i++) {
      f.sideFitting(side,width+.016,y-.159+i*.054,z,.64,.029,.012,.014,0x37434d);
    }
  }
}

function railSuspension(f, side, x, z) {
  f.sideFitting(side,x,.475,z,.474,.42,.056,.084,0x45474d,0x242931);
  for (const offset of [-.146,.146]) {
    f.sideFitting(side,x+.056,.47,z+offset,.12,.246,.043,.052,0x5d6164,0x373f44);
    for (let i=0;i<(f.detail===2 ? 6 : 4);i++) {
      const y = .389+i*(f.detail===2 ? .032 : .050);
      f.box(side*(x+.094),y,z+offset,.041,.016,.144,0x777e81);
    }
  }
}

// A three by five grid forms the front of the destination blind. Negative
// tint indices select one bit in either digit of the per-instance route.
const NUMERALS = ['111101101101111','010110010010111','111001111100111','111001111001111',
  '101101111001001','111100111001111','111100111101111','111001010010010',
  '111101111101111','111101111001111'].map(bits => parseInt(bits,2));

function blind(f, end, z, porto) {
  const wood = porto ? 0x472512 : 0x673417;
  f.box(0,2.794,end*(z+.066),1.52,.5,.195,wood);
  const dark = 0x182021;
  // Replace the face of the insert with a tiled, gap-free number field.
  const cell = (x,y,w,h,tint=0) => {
    const p = [[x,y],[x,y+h],[x+w,y+h],[x+w,y]].map(([u,v])=>[end*u,v,end*(z+.195)]);
    f.face(end > 0 ? p : p.reverse(), tint ? 0xffe8a4 : dark,tint,tint ? .4 : 0);
  };
  const lower = 2.594;
  for (let digit=0;digit<2;digit++) {
    for (let i=0;i<15;i++) {
      cell(-.253+digit*.266+i%3*.08,lower+(4-Math.floor(i/3))*.08,.08,.08,-1-i-digit*15);
    }
  }
  cell(-.013,lower,.026,.4);
  for (const side of [-1,1]) {
    const x = side < 0 ? -.694 : .253;
    cell(x,lower,.441,.4);
  }
  // Fold a frame back into the larger case.
  const a = [[-.694,lower],[-.694,lower+.4],[.694,lower+.4],[.694,lower]];
  for (let j=0;j<4;j++) {
    const front = ([x,y])=>[end*x,y,end*(z+.195)];
    const base = ([x,y])=>[end*x*1.04,2.794+(y-2.794)*1.12,end*(z+.151)];
    const next = a[(j+1)%4], quad = [base(a[j]),base(next),front(next),front(a[j])];
    f.face(end > 0 ? quad : quad.reverse(),0xd39b52);
  }
}

function board(f, z, y, width, end = -1) {
  f.box(0, y, z, width, .29, .096, 0x1b201f);
  // Amber route block and two rows of destination lights. The same
  // vehicle can run several services, so do not bake in a route number.
  for (const [x, dy, w, h] of [[.33,0,.18,.17],[-.12,.05,.54,.055],[-.18,-.045,.42,.045]])
    f.box(x*width*end, y+dy, z+end*.05, w*width, h, .032, 0xffb33e, 0, .6);
}

// A continuous casing with two staggered rows of raised amber segments.
// Several lines share a mesh, so the marks do not encode a route number.
function destinationLED(f, z, y, width) {
  f.box(0, y, z, width, .36, .12, 0x101619);
  const led = (x, dy, w, h) => f.box(x*width, y+dy, z-.062, w*width, h, .04, 0xffce52, 0, 1);
  for (const x of [-.407,-.328]) led(x, 0, .057, .225);
  for (const [x,w] of [[-.16,.18],[.055,.2],[.316,.24]]) led(x, .054, w, .074);
  led(-.104, -.065, .29, .068);
  led(.163, -.065, .17, .068);
}

function collector(f, roof, z, height) {
  const joint = (roof + height) / 2;
  f.box(0, roof, z, 1.17, .24, .45, METAL);
  for (const s of [-1,1]) {
    strut(f, s*.51, roof+.08, z, joint, z+1.65, .133);
    strut(f, s*.51, joint, z+1.65, height, z-.32, .11);
  }
  f.box(0, joint, z+1.65, 1.18, .13, .14, METAL);
  f.box(0, height, z-.32, 1.87, .125, .19, TYRE);
}

// Tapered arch lips across the upper half of the wheel, recessed
// into the metal skirt at the outer edge.
function wheelArch(f, side, z) {
  function arc(radius, x, angle) {
    return [side*x, .48+radius*Math.sin(angle), z+radius*Math.cos(angle)];
  }
  const count = f.detail ? (f.detail === 2 ? 22 : 14) : 6;
  for (let j=0;j<count;j++) {
    const a=j*Math.PI/count, b=(j+1)*Math.PI/count;
    const rim=[arc(.485,1.318,a),arc(.485,1.318,b),arc(.607,1.244,b),arc(.607,1.244,a)];
    const well=[arc(.485,1.318,b),arc(.485,1.318,a),arc(.485,1.226,a),arc(.485,1.226,b)];
    f.face(side > 0 ? rim : rim.reverse(),0x17222a);
    f.face(side > 0 ? well : well.reverse(),TYRE);
  }
}

function busFront(f, half, trim, touring) {
  const y = touring ? .56 : .54;
  for (const side of [-1,1]) {
    f.fitting(side*.685,y,-half+.031,.86,.27,-.157,.104,trim);
    f.fitting(side*.845,touring ? .927 : .823,-half-.059,.412,.153,-.065,.047,0x1d2328);
    f.fitting(side*.81,touring ? .939 : .835,-half-.123,.212,.088,-.020,.029,LIGHT,0xa9b8bd,1);
    f.fitting(side*1.013,touring ? .914 : .81,-half-.121,.091,.092,-.020,.024,0xefaf4b,TYRE,.5);
    f.fitting(side*.973,.96,half+.068,.23,.57,.076,.061,0x492024);
    for (const [h, color, glow] of [[.84,BRAKE,.69],[1.022,0xf5c273,.42],[1.145,0xe3e6e2,.12]]) {
      f.fitting(side*.975,h,half+.143,.157,.082,.030,.023,color,0x4a3339,glow);
    }
  }
  blankPlate(f,-1,half+.066,y);
  blankPlate(f,1,half+.085,y+.05);
}

function touringBus(f, express) {
  const stripe = express ? 0x17446b : 0x117c74, accent = express ? 0xef6c28 : 0xf3bd25;
  const roof = express ? 3.65 : 3.33;
  f.shell([[-5.25,2.24,2.18,.32,roof-.55],[-4.74,2.47,2.41,.32,roof],
    [4.87,2.47,2.41,.32,roof],[5.25,2.32,2.26,.32,roof-.17]],WHITE,0,.125,.095);
  f.shell([[-5.3,2.17,2.17,1.08,roof-.52],[-4.82,2.47,2.45,1.14,roof-.08],
    [4.96,2.46,2.43,1.53,roof-.12],[5.29,2.16,2.12,1.72,roof-.31]],0x111f30,0,.13);
  f.shell([[-5.33,2.04,2,1.26,roof-.56],[-5.12,2.19,2.07,1.26,roof-.35]],0x365364);
  destinationLED(f,-5.30,roof-.72,1.82);
  f.box(0,.58,0,2.49,.53,9.79,stripe);
  f.box(0,1.52,0,2.5,.19,9.62,accent);
  f.box(0,roof+.07,.3,1.85,.21,4.27,METAL);
  f.box(0,.56,-5.21,2.25,.4,.19,stripe);
  f.box(0,1.1,5.23,1.76,.66,.11,TYRE);
  for (const y of [.91,1.1,1.29]) f.box(0,y,5.293,1.75,.061,.035,METAL);
  passengerBays(f,2.46,-4.75,4.84,8,1.68,roof-.18,(i,s)=>s===1 && (!i || i===4),stripe);
  for (const s of [-1,1]) {
    f.box(s*1.23,roof-.67,-4.92,.55,.09,.13,TYRE);
    f.box(s*1.455,roof-.87,-5.14,.13,.51,.5,TYRE);
    f.box(s*.982,1.05,5.23,.19,.91,.126,BRAKE,0,1);
    // Recessed luggage bays between axles, clear of the folding door.
    for (const i of [-1,0,1]) {
      if (s===1 && i===0) continue;
      const z = i*1.23+.6;
      surround(f,s,1.249,1.04,z,.77,1.2,WHITE,stripe);
      f.box(s*1.295,1.276,z,.043,.083,.32,TYRE);
    }
    for (const z of [-2.97,3.04]) {
      wheelArch(f,s,z);
      f.wheel(s*1.16,.48,z,.29,.48,10);
      if (!f.detail) f.box(s*1.31,.48,z,.06,.43,.43,METAL);
    }
    f.box(s*.85,.91,-5.236,.46,.188,.105,LIGHT,0,1);
  }
  if (f.detail) {
    framedWindscreen(f,-1,5.337,(roof+.87)/2,2.025,roof-2.17);
    busFront(f,5.26,stripe,true);
    sillPanels(f,5.25,1.252,0xeee9dc,true);
  }
  return f.geometry();
}

function tricycle(f, compact) {
  const paint = compact ? 0x127879 : 0xc33628;
  for (const x of [-.535,.535]) {
    f.wheel(x,.28,.84,.19,.28,10);
    if (!f.detail) f.box(x,.28,.84,.213,.25,.25,METAL);
    f.box(x,.59,.84,.25,.13,.75,paint);
    f.box(x,.42,.13,.25,.09,.73,TYRE);
    f.box(x,1.17,.54,.067,.117,1.38,0xd18d42);
    for (const z of [-.54,-.11,1.19]) f.box(x,1.24,z,.062,1.07,.062,0x263336);
    f.box(x,.72,1.29,.135,.18,.091,BRAKE,0,1);
    f.box(x,1.39,-.56,.39,.066,.062,TYRE);
    f.box(x*1.32,1.42,-.57,.14,.204,.091,TYRE);
  }
  f.wheel(0,.275,-1.03,.185,.275,12);
  for (const x of [-.114,.114]) strut(f,x,.27,-1.03,.86,-.72,.083,METAL);
  f.shell([[-1.32,.23,.33,.46,.67],[-.99,.53,.42,.51,.76],
    [-.56,1.13,1.12,.34,.96],[1.31,1.1,1.15,.34,.83]],paint,0,.075);
  f.shell([[-.83,.81,1.04,.83,.97],[-.52,1.13,1.15,.81,1.67],
    [-.46,1.08,1.13,.91,1.69]],0x3e6273);
  strut(f,0,.91,-.82,1.68,-.52,.057,WHITE);
  f.box(0,1.24,1.21,1.095,.92,.109,0x21353b);
  f.box(0,1.34,1.27,.87,.41,.054,WINDSCREEN);
  f.shell([[-.715,1.27,1.21,1.65,1.76],[-.32,1.33,1.27,1.64,1.89],
    [1.08,1.33,1.27,1.64,1.89],[1.34,1.27,1.21,1.65,1.76]],0x15353f,0,.053);
  f.box(0,1.66,.33,1.344,.083,1.97,0xffcb51);
  f.box(0,.932,.724,1.041,.19,.65,0xaf622b);
  f.box(0,1.12,1.026,1.02,.37,.14,0x784226);
  f.box(0,.745,-.988,.36,.25,.21,TYRE);
  f.box(0,.755,-1.105,.255,.152,.068,LIGHT,0,1);
  // Seated driver behind the windscreen.
  f.box(0,1.14,-.138,.39,.55,.33,0x265f8b);
  f.box(0,1.484,-.183,.225,.236,.227,0x9f613f);
  f.box(0,1.596,-.182,.243,.082,.241,0x382a26);
  for (const x of [-.191,.191]) strut(f,x,1.32,-.13,1.107,-.463,.104,0xb87e59);
  if (f.detail) {
    framedWindscreen(f,-1,.548,1.32,.82,.59);
    blankPlate(f,1,1.343,.63,.36);
    for (const side of [-1,1]) {
      f.box(side*.69,1.42,-.557,.067,.135,.041,0x84959d);
    }
  }
  if (compact) for (let i=2;i<f.points.length;i+=3) f.points[i]*=.75;
  return f.geometry();
}

function roadModel(T, model, length, detail) {
  const f = new Form(T, detail), half = length / 2;
  if (model === 'motorbike') {
    for (const z of [-.71, .71]) {
      f.wheel(0, .32, z, .16, .32, 12);
      f.box(0, .32, z, .19, .21, .22, METAL);
    }
    f.shell([[-.6,.25,.32,.32,.79],[-.29,.43,.39,.27,.54],
      [.16,.34,.45,.26,.72],[.79,.24,.31,.52,.73]], WHITE, 1);
    f.box(0,.76,.39,.38,.12,.76,TYRE);
    f.box(0,.46,.63,.24,.31,.4,TYRE);
    f.box(0,.77,.78,.26,.09,.07,BRAKE,0,.64);
    f.box(0,.99,-.48,.67,.063,.085,METAL);
    for (const s of [-1,1]) {
      strut(f,s*.091,.32,-.71,1,-.48,.07,METAL);
      strut(f,s*.203,.81,.19,.61,-.12,.15,0x263344);
      strut(f,s*.203,.61,-.12,.35,.01,.13,0x263344);
      f.box(s*.203,.35,-.06,.15,.1,.25,TYRE);
      strut(f,s*.18,1.21,.04,.99,-.23,.12,0x825339);
      strut(f,s*.18,.99,-.23,1,-.46,.11,TYRE);
    }
    f.shell([[-.14,.18,.29,.86,1.29],[.12,.39,.43,.8,1.32],[.34,.27,.23,.8,1.1]],0x985732);
    f.box(0,1.33,.034,.18,.17,.19,TYRE);
    f.shell([[-.19,.21,.16,1.4,1.55],[-.02,.31,.25,1.34,1.66],[.17,.23,.21,1.38,1.57]],WHITE);
    f.box(0,1.51,-.153,.275,.109,.114,GLASS);
    f.box(0,.88,-.53,.32,.23,.22,WHITE,1);
    f.box(0,.88,-.64,.23,.13,.06,LIGHT,0,1);
    return f.geometry();
  }
  if (model === 'tukTuk' || model === 'compactTuk') return tricycle(f,model === 'compactTuk');
  if (model === 'expressBus' || model === 'regionalBus') return touringBus(f,model === 'expressBus');
  if (model === 'bus' || model === 'busStcp') {
    const stcp = model === 'busStcp';
    const stripe = stcp ? 0x175999 : 0xce5a22;
    f.shell([[-half,2.25,2.21,.35,3.01],[-half+.43,2.46,2.46,.35,3.13],
      [half-.41,2.46,2.46,.35,3.13],[half,2.31,2.26,.35,3.04]], stcp ? WHITE : YELLOW,0,.11,.08);
    f.box(0,1.95,-half,2.21,1.86,.082,0x112732);
    f.box(0,2.35,-half-.04,2.15,.22,.038,0x507883);
    destinationLED(f,-half-.05,2.79,2.08);
    f.box(0,1.81,-half-.055,.095,1.59,.055,TYRE);
    // Inset rear fascia. The grille and light stacks share the window surround.
    const rear = half+.055, edge = 1.055;
    const panel = (a,b,y,t,color,glow=0) =>
      f.face([[a,y,rear],[b,y,rear],[b,t,rear],[a,t,rear]],color,0,glow);
    const band = (y,t,color) => panel(-edge,edge,y,t,color);
    const rim = [[-edge,.43],[edge,.43],[edge,2.89],[-edge,2.89]];
    for (const [i,a] of rim.entries()) {
      const b = rim[(i+1)%4];
      f.face([[...a,half],[...b,half],[...b,rear],[...a,rear]],TYRE);
    }
    band(.43,.64,stripe);
    for (const sign of [-1,1]) {
      const x = sign*.935;
      panel(x-.12,x+.12,.64,1.18,BRAKE,1);
      panel(x-.12,x+.12,1.18,1.32,LIGHT);
    }
    panel(-.815,.815,.64,.79,TYRE);
    panel(-.815,.815,.79,.96,METAL);
    panel(-.815,.815,.96,1.1,TYRE);
    panel(-.815,.815,1.1,1.32,stripe);
    band(1.32,1.65,stcp ? WHITE : YELLOW);
    band(1.65,1.79,TYRE);
    band(1.79,2.46,GLASS);
    band(2.46,2.68,WINDSCREEN);
    band(2.68,2.89,TYRE);
    f.box(0,3.2,.62,1.71,.23,3.52,0xcacbc6);
    f.box(0,.5,0,2.49,.32,length-.72,stripe);
    f.box(0,.914,0,2.5,.54,length-.95,stcp ? stripe : YELLOW);
    f.box(0,2.047,0,2.478,1.68,length-.874,0x111921);
    f.box(0,.57,-half,2.24,.24,.12,stripe);
    f.box(0,.89,-half,1.04,.26,.1,TYRE);
    passengerBays(f,2.46,-half+.45,half-.43,8,1.294,2.81,(i,s) => s===1 && (i===0 || i===4),stcp ? 0x1468ba : 0xe9a11b);
    for (const s of [-1,1]) {
      // Forward mirror arms wrap past the windscreen. The glass faces aft.
      f.box(s*1.25,2.69,-half+.18,.49,.09,.11,TYRE);
      f.box(s*1.44,2.69,-half-.032,.09,.10,.46,TYRE);
      f.box(s*1.44,2.45,-half-.23,.174,.50,.153,TYRE);
      f.box(s*1.44,2.45,-half-.154,.134,.42,.045,0x829fa3);
      for (const z of [-half*.556,half*.59]) {
        wheelArch(f,s,z);
        f.wheel(s*1.16,.48,z,.29,.48,8);
        if (!detail) f.box(s*1.31,.48,z,.055,.38,.38,0xc0c7ca);
      }
    }
    const bay = (length-.88)/8;
    for (const i of [0,4]) {
      const centre = -half+.45+bay*(i+.5);
      f.box(1.295,.48,centre,.10,.11,bay-.04,0xffc635);
      for (const leaf of [-1,1]) {
        f.box(1.333,1.42,centre+leaf*.085,.044,1.37,.043,0xf6b41a);
        f.box(1.293,.705,centre+leaf*bay*.235,.034,.15,bay*.39,stcp ? stripe : YELLOW);
      }
    }
    for (const s of [-1,1]) f.box(s*.836,.81,-half,.43,.15,.045,LIGHT,0,1);
    if (detail) {
      framedWindscreen(f,-1,half+.051,1.92,2.1,1.49);
      busFront(f,half,stripe,false);
      sillPanels(f,half,1.254,stcp ? stripe : YELLOW);
    }
    return f.geometry();
  }
  return f.geometry();
}

function tramBody(T, model, detail) {
  const porto = model === 'portoTram', funicular = model === 'funicular';
  const f = new Form(T, detail, true), z = funicular ? 3.94 : porto ? 4.25 : 4.1925, w = funicular ? 2.02 : 2.26;
  const paint = porto ? 0x753820 : YELLOW, cream = 0xffedc4;
  const rows = [[-z,.72],[-z+.27,.89],[-z+.78,1],[z-.78,1],[z-.27,.89],[z,.72]];
  f.shell(rows.map(([a,b]) => [a,b*w,b*w,.42,3.04]),paint,0,.074);
  f.shell(rows.map(([a,b]) => [a*1.003,b*w+.04,b*w+.04,1.58,3.08]),cream,0,.066);
  f.shell(rows.map(([a,b]) => [a*1.016,b*w+.19,b*w-.12,3,3.26]),0x473d35,0,.061,.123);
  f.shell([[-z+.35,.81,.62,3.2,3.3],[-z+1.24,1.42,1.14,3.2,3.47],
    [z-1.24,1.42,1.14,3.2,3.47],[z-.35,.81,.62,3.2,3.3]],porto ? 0x71563b : 0xe9dfc6);
  const bays = porto ? 9 : 8;
  passengerBays(f,w+.04,-z+.8,z-.8,bays,1.69,2.85,i => !i || i===bays-1,0x603622,true);
  f.box(0,.39,0,w*.71,.33,3.75,TYRE);
  for (const end of [-1,1]) {
    f.box(end*w/2,1.46,0,.09,.092,2*z-1.54,porto ? 0xe2a450 : 0x623620);
    f.box(end*w/2,.61,0,.09,.15,2*z-1.55,0x422d21);
    // Timber transom, varnished three-light cab and projecting blind box.
    f.box(end*(w/2+.05),1.585,0,.127,.144,(2*z-1.6)*(1-2/bays),0x915120);
    // Recessed cab glass shares edges with the varnished posts.
    const timber = 0x592c12;
    const pane = (x0,x1,y0,y1,color) => {
      const q = [[x0,y0],[x0,y1],[x1,y1],[x1,y0]].map(([x,y])=>[x,y,end*(z+.093)]);
      if (!detail || color === timber) f.face(end < 0 ? q : q.reverse(),color);
      else vehiclePatch(points => f.face(end < 0 ? points : points.reverse(),color),q,detail+3,detail+2,
        ([x,y,z],u,v) => [x,y,z+end*.047*bow(u)*bow(v)]);
    };
    const limits = [-.78,-.706,-.378,-.29,.29,.378,.706,.78];
    for (let i=0;i<7;i++) pane(limits[i],limits[i+1],1.61,2.52,
      i===3 ? 0x173949 : i%2 ? 0x50777e : timber);
    pane(-.78,.78,1.51,1.61,timber);
    pane(-.78,.78,2.52,2.61,timber);
    const cab = [[-.78,1.51],[-.78,2.61],[.78,2.61],[.78,1.51]];
    for (let i=0;i<4;i++) {
      const a = cab[i], b = cab[(i+1)%4];
      const q = [[...a,end*(z-.03)],[...b,end*(z-.03)],[...b,end*(z+.093)],[...a,end*(z+.093)]];
      f.face(end < 0 ? q : q.reverse(),timber);
    }
    if (funicular) board(f,end*(z+.063),2.834,1.22,end);
    else blind(f,end,z,porto);
    f.box(0,1.12,end*z,.47,.47,.17,0x482815);
    f.box(0,1.12,end*(z+.09),.34,.34,.09,LIGHT,0,1);
    if (detail) {
      const side = -end;
      f.box(side*(w*.43),2.15,end*(z-.185),.48,.06,.105,0x1d2121);
      f.box(side*(w*.52),2.10,end*(z-.185),.14,.24,.093,0x333735);
      f.box(side*(w*.52),2.10,end*(z-.245),.112,.183,.034,0x718086);
      f.fitting(0,1.12,end*(z+.09),.43,.433,end*.105,.195,0x483a28);
      f.fitting(0,1.12,end*(z+.191),.315,.315,end*.051,.148,LIGHT,0xb7a682,1);
      f.fitting(side*w*.24,.815,end*(z+.07),.13,.14,end*.045,.064,BRAKE,TYRE,.64);
      f.fitting(0,.82,end*(z+.071),.28,.085,end*.037,.033,0x39362b);
    }
    const buffer = [[z-.29,w*.94,w*.94,.34,.62],[z+.035,w*.84,w*.84,.34,.62],
      [z+.21,w*.61,w*.61,.37,.59]];
    if (end < 0) {
      buffer.reverse();
      for (const row of buffer) row[0] *= -1;
    }
    f.shell(buffer,TYRE,0,detail ? .092 : 0);
    f.wheel(0,.36,end*1.45,porto ? 1.13 : w*.64+.23,.36,6);
    for (const side of [-1,1]) {
      f.box(side*w*.45,.38,end*(z-1.19),.41,.15,.86,METAL);
      if (detail) railSuspension(f,side,w*.49,end*(z-1.08));
    }
  }
  if (!funicular) {
    const shoe = porto ? -3.09 : 3.47, pivot = porto ? 1.14 : -.89;
    f.box(0,3.49,pivot,.49,.19,.56,0x433528);
    strut(f,0,3.54,pivot,4.91,shoe,.116,0x342f2b);
    f.box(0,4.91,shoe,.25,.15,.51,0x524538);
  }
  return f.geometry();
}

function locomotive(f,z) {
  // Two driving ends, central equipment room and ribbed ventilation banks.
  const red = 0xba3025;
  f.shell([[-z,2.52,2.41,.63,3.33],[-z+.93,2.89,2.71,.55,3.94],
    [z-.93,2.89,2.71,.55,3.94],[z,2.52,2.41,.63,3.33]],red);
  f.box(0,3.965,0,2.46,.21,2*z-1.81,0x434d52);
  f.box(0,.63,0,2.82,.42,2*z-.97,0x263344);
  for (const s of [-1,1]) {
    f.box(0,2.64,s*z,2.31,.951,.13,0x152330);
    f.box(0,1.61,s*z,2.47,.72,.125,0xf5c03c);
    f.box(0,.86,s*z,2.54,.48,.176,TYRE);
    f.box(0,3.29,s*z,.53,.2,.16,LIGHT,0,1);
    f.box(0,.53,s*(z-3),2.52,.62,4.76,TYRE);
    for(const axle of [-1.45,0,1.45]) f.wheel(0,.421,s*(z-3)+axle,2.75,.421,8);
    for (const x of [-.61,.61]) {
      f.box(x,2.64,s*(z+.069),1.04,.79,.069,WINDSCREEN);
      f.box(x*1.5,1.56,s*(z+.072),.404,.26,.091,LIGHT,0,1);
      f.box(x*1.46,.87,s*(z+.124),.52,.29,.19,METAL);
      surround(f,s,1.398,2.71,x*16,1.01,1.46,GLASS);
      f.box(s*1.393,2.19,x*13,.14,2.75,1.04,0x862b27);
    }
    f.box(s*1.412,2.77,0,.108,1.35,13.8,0x25323a);
    for (let i=0;i<5;i++) f.box(s*1.474,2.26+i*.25,0,.061,.092,13.62,METAL);
    f.box(s*1.437,1.225,0,.081,.205,2*z-1.82,WHITE);
    collector(f,4.16,s*6.28,5.4);
  }
  // Match a shorter locomotive body while retaining the trailing coupling.
  for (let i=2;i<f.points.length;i+=3) f.points[i]=z+(f.points[i]-z)*.79;
  return f.geometry();
}

function railFinish(f,kind,isCab,w,h,z,start,end) {
  const metro = kind==='metroPorto', alfa = kind==='alfa', diesel = kind==='diesel';
  const band = metro ? 0xf6ca19 : diesel ? 0x318978 : alfa ? 0x992d41 : 0xb52725;
  const span=end-start, centre=(end+start)/2;
  f.box(0,2.378,centre,w+.024,1.852,span,metro ? 0x142331 : 0x243b4d);
  f.box(0,1.412,centre,w+.048,.221,span,band);
  f.box(0,.799,centre,w+.036,.47,span,metro ? 0x485d69 : 0x57616a);
  f.box(0,h-.291,centre,w+.026,.16,span,metro ? band : WHITE);
  if ((!isCab && !metro) || diesel) {
    f.box(0,h+.075,0,1.84,.265,metro?3.5:5.7,METAL);
    if (!isCab) for (const s of [-1,1]) f.box(0,2.09,s*z,w*.84,2.54,.25,TYRE);
    if (alfa) collector(f,h+.04,z*.6,5.31);
  }
  if (metro) {
    for (const s of [-1,1]) {
      if (!isCab || s>0) for (const offset of [-.2,-.08,.04])
        f.box(0,2.05,s*(z+offset),w*.974,2.77,.08,0x222934);
      if (isCab) f.box(s*.882,1.034,-z-.074,.354,.266,.119,LIGHT,0,1);
    }
    for (const side of [-1,1]) for (const offset of [-.61,.61]) {
      f.box(side*1.286,.497,z*offset,.114,.511,2.24,0x29363e);
      if (f.detail) railSuspension(f,side,1.338,z*offset);
      for (const axle of [-.64,.64]) {
        f.wheel(side*1.295,.346,z*offset+axle,.158,.346,6);
        if (!f.detail) f.box(side*1.369,.346,z*offset+axle,.067,.25,.25,METAL);
      }
    }
    if (isCab) {
      f.shell([[-z+.05,2.37,2.33,1.24,2.96],[-z+.54,2.597,2.574,1.22,3.21],
        [start,2.703,2.686,1.39,3.24]],0x152939,0,.068);
      f.shell([[-z+.17,2.491,2.416,1.56,2.76],[start-.13,2.695,2.684,1.62,2.974]],0x3e667a,0,.054);
      f.box(0,3.57,-z+2.18,1.98,.285,1.97,0x53616b);
      f.shell([[-z-.1,2.08,2.12,1.31,2.88],[-z+.24,2.43,2.27,1.19,3.14]],0x101c25,0,.115);
      f.shell([[-z-.162,1.82,1.84,1.59,2.56],[-z+.05,2.09,2.01,1.44,2.92]],0x386077,0,.069);
      board(f,-z-.158,2.811,1.64);
      f.box(0,.85,-z-.09,2.26,.243,.17,band);
      if (f.detail) {
        f.box(-1.156,1.987,-z+.259,.52,.06,.12,TYRE);
        f.box(-1.407,1.897,-z+.215,.139,.24,.082,TYRE);
        f.box(-1.407,1.897,-z+.264,.105,.191,.021,0x71868f);
        f.box(0,.87,-z-.19,.34,.094,.038,0x424950);
      }
    }
  } else if (isCab && alfa) {
    // Layered wedge skirts and wraparound glazing follow the cab slope.
    f.shell([[-z-.087,1.56,1.75,.62,1.06],[-z+.81,2.34,2.37,.52,1.31],
      [start,2.82,2.86,.52,1.42]],0x434e5e);
    f.shell([[-z,1.84,1.86,1.04,1.18],[-z+.81,2.36,2.41,1.18,1.37],
      [start,2.83,2.856,1.36,1.52]],band);
    f.shell([[-z+.62,1.95,1.98,1.78,2.03],[-z+2.67,2.56,2.427,2.16,3.35],
      [start-.06,2.83,2.73,2.28,3.41]],0x142433);
    f.shell([[-z+.84,1.64,1.68,2.04,2.21],[-z+2.61,2.24,2.17,3.08,3.393]],0x436575);
    for (const s of [-1,1]) f.box(s*.69,1.36,-z,.334,.156,.195,LIGHT,0,1);
  } else if (isCab) {
    f.shell([[-z-.11,2.34,2.22,1.92,2.99],[-z+.26,2.687,2.51,1.74,3.07],
      [start-.03,2.705,2.681,1.78,3.08]],0x182d3b);
    f.box(0,2.43,-z-.119,1.98,1.002,.087,WINDSCREEN);
    f.box(0,2.43,-z-.174,.114,1.3,.142,TYRE);
    f.box(0,1.594,-z-.055,2.28,.309,.16,band);
    f.box(0,.764,-z-.194,.57,.324,.321,TYRE);
  }
}

const RAIL_BODY = {
  intercity: { w: 2.85, h: 3.94, color: WHITE, stripe: 0xb52725, cab: 0.9 },
  alfa: { w: 2.82, h: 3.92, color: 0xf1f3f5, stripe: 0x545e68, cab: 3.6 },
  emuLisbon: { w: 2.85, h: 3.84, color: 0xc1bdb6, stripe: 0xb4272d, cab: 0.8 },
  emuPorto: { w: 2.85, h: 3.72, color: 0xc2c4bf, stripe: 0xc34331, cab: 1.2 },
  diesel: { w: 2.66, h: 3.65, color: WHITE, stripe: 0xe9b520, cab: 0.69 },
  metroPorto: { w: 2.65, h: 3.61, color: 0xc2c8c9, stripe: 0xf5c720, cab: 1.36 },
  metroLisbon: { w: 2.72, h: 3.35, color: WHITE, stripe: 0xbf2d36, cab: 0.9 },
  articulated: { w: 2.40, h: 3.42, color: YELLOW, stripe: 0x333b41, cab: 1.12 },
};

function railModel(T, kind, isCab, detail) {
  const { w, h, color, stripe, cab } = RAIL_BODY[kind];
  const f = new Form(T, detail, true), d = CONSISTS[kind === "intercity" ? "alfa" : kind].spacing, z = (d - 0.21) / 2;
  if (kind==='intercity' && isCab) return locomotive(f,z);
  const detailed = ['metroPorto','alfa','intercity','diesel'].includes(kind);
  const nose = isCab ? cab : 0.13, tapered = kind === 'alfa' && isCab;
  const modern = kind === 'articulated', suburban = kind.startsWith('emu');
  const urban = modern || kind.startsWith('metro');
  const endHeight = tapered ? 1.58 : h*.94;
  f.shell([[-z,w*(tapered ? .59 : .86),w*.79,.53,endHeight],
    [-z+nose,w,w,.53,h-.22],[z-.18,w,w,.53,h-.22],
    [z,w*.94,w*.91,.53,h-.3]],color,0,.074);
  f.shell([[-z+nose,w+.02,w*.88,h-.26,h],[z-.18,w+.02,w*.88,h-.26,h]],0x818b90,0,.082,.134);
  if (isCab) {
    if (tapered) {
      // The windscreen follows the cab slope and penetrates the roof at both ends.
      f.shell([[-z+.72,1.89,1.91,1.89,2.09],[-z+nose-.3,2.16,2.11,h-.63,h-.32]],0x193240);
    } else if (modern) {
      // Swept, full-width black mask with a narrower glazed upper deck.
      f.shell([[-z-.32,1.36,1.49,1.02,1.49],[-z-.19,1.94,1.88,.96,2.48],
        [-z+.09,2.06,1.72,.92,3.13]],0x172b32,0,.102);
      f.shell([[-z-.289,1.43,1.41,1.49,1.72],[-z-.165,1.76,1.72,1.46,2.81],
        [-z+.033,1.81,1.59,1.47,2.95]],0x416270,0,.094);
      destinationLED(f,-z-.094,2.865,1.57);
      f.box(0,.855,-z-.13,1.83,.24,.41,YELLOW);
      for (const side of [-1,1]) f.box(side*.751,1.21,-z-.271,.187,.141,.129,LIGHT,0,1);
      if (detail) {
        f.box(-w*.423,1.82,-z+.17,.40,.049,.097,TYRE);
        f.box(-w*.528,1.746,-z+.17,.122,.201,.074,TYRE);
        f.box(-w*.528,1.746,-z+.213,.099,.156,.025,0x71868f);
        f.box(0,.87,-z-.35,.265,.086,.029,0x424950);
      }
    } else if (suburban) {
      // Broad black mask, sloping windscreen with a full-height divider.
      f.shell([[-z-.235,w*.67,w*.69,1.46,1.85],[-z-.104,w*.82,w*.77,1.27,h*.8],
        [-z+.078,w*.86,w*.79,1.11,h*.88]],0x111e28);
      for (const side of [-1,1]) {
        const begin = f.points.length;
        f.shell([[-z-.248,.82,.86,1.74,1.85],[-z-.134,1.016,.944,1.67,h*.785],
          [-z-.083,1.039,.924,1.64,h*.795]],0x467283);
        for (let k=begin;k<f.points.length;k+=3) f.points[k]+=side*w*.197;
        f.box(side*w*.27,1.16,-z-.056,.36,.25,.12,0x243439);
      }
      destinationLED(f,-z-.093,h*.833,w*.625);
    } else if (kind!=='metroPorto') {
      f.box(0,h*.61,-z,w*.74,h*.335,.114,0x1d343f);
      board(f,-z-.035,h*.819,w*.61);
    }
    if (!modern && !tapered && kind!=='metroPorto') f.box(0,.92,-z,w*.79,.39,.18,stripe);
    f.box(0,.63,-z,.79,.42,.29,TYRE);
    if (suburban) {
      f.box(0,.704,-z-.321,.48,.279,.521,0x36434c);
      f.box(0,.714,-z-.607,.699,.39,.19,0x171b21);
      f.box(0,.72,-z-.71,.27,.198,.115,0xdbb845);
    }
    if (!modern && !tapered && kind!=='metroPorto') for (const s of [-1,1]) {
      f.box(s*w*.232,1.19,-z-(suburban ? .108 : 0),.29,.16,.17,LIGHT,0,1);
    }
  }
  const start = -z+nose+.08, end = z-.24;
  const count = modern ? 7 : Math.max(6,Math.round((end-start)/(urban ? 1.51 : 1.89)));
  if (suburban || modern) {
    // Continuous charcoal window band, red commuter waist and low-floor
    // door leaves framed in high-visibility yellow.
    f.box(0,(h+.84)/2,(start+end)/2,w+.019,h-1.6,end-start,0x101a24);
    f.box(0,1.24,(start+end)/2,w+.044,.496,end-start,modern ? YELLOW : stripe);
  } else if (detailed) railFinish(f,kind,isCab,w,h,z,start,end);
  else f.box(0,1.27,(start+end)/2,w+.044,.34,end-start,stripe);
  passengerBays(f,w,start,end,count,modern ? 1.34 : 1.49,h-.48,
    i => modern ? i===2 || i===count-3 : urban ? i===1 || i===count-2 : !i || i===count-1, modern ? YELLOW : kind==='alfa' ? 0x912831 : stripe);
  if (suburban || modern) {
    const centre = (start+end)/2;
    f.box(0,.78,centre,w+.053,.31,end-start,modern ? 0x252e34 : 0x293f56);
    f.box(0,h-.362,centre,w+.042,.19,end-start,modern ? 0x272e36 : stripe);
    f.box(0,h+.075,0,w*.7,.236,modern ? 3.26 : 4.8,0x666d70);
  }
  f.box(0,.41,0,w*.64,.45,z*.76,0x464d51);
  for (const offset of modern ? [-.71,.71] : [-.61,.61]) {
    f.box(0,.38,offset*z,w*.79,.38,2.31,TYRE);
    if (!modern && kind!=='metroPorto') for (const axle of [-.79,.79]) f.wheel(0,.35,offset*z+axle,w*.84,.35,8);
    if (modern) for (const side of [-1,1]) {
      f.box(side*w*.491,.472,offset*z,.132,.434,2.46,0x172128);
      if (detail) railSuspension(f,side,w*.513,offset*z);
      for (const axle of [-.64,.64]) {
        f.wheel(side*w*.492,.35,offset*z+axle,.179,.35,6);
        if (!detail) f.box(side*w*.53,.35,offset*z+axle,.103,.25,.25,0x849299);
      }
    }
  }
  // The centre vehicle supplies the collector on low-floor units.
  if (isCab && modern) {
    // Roof cable tray leads to the central module's pantograph.
    f.box(0,h+.075,z*.59,1.04,.23,z*.63,0x414f55);
  }
  if (!isCab && urban) {
    for (const s of [-1,1]) f.box(0,h*.53,s*z,w*.88,h*.79,.27,0x373e42);
    if (modern) {
      for (const sign of [-1,1]) for (const offset of [-.11,.025,.15]) {
        f.box(0,h*.53,sign*(z+offset),w*.96,h*.82,.064,0x151e24);
      }
    }
    if (kind !== 'metroLisbon') collector(f,h+(modern ? .18 : 0),-.62,5.08);
  } else if (isCab && suburban) {
    const base = z*.51;
    for (const side of [-1,1]) f.box(side*.43,h+.105,base,.185,.27,.25,0x713927);
    collector(f,h+.22,base,5.31);
    f.box(0,5.29,base-.32,1.98,.056,.072,0xb57b46);
  }
  return f.geometry();
}

// Concentric lozenges replace one patch of the hull. The painted motif
// shares its outer boundary with the strake instead of sitting above it.
function lozenge(f, corners, colors) {
  const centre = [0,1,2].map(k=>corners.reduce((sum,p)=>sum+p[k],0)/4);
  let edge = corners;
  for (const color of colors.slice(0,-1)) {
    const inner = edge.map((point,i)=>point.map((v,k)=>
      .39*v+.39*edge[(i+1)%4][k]+.22*centre[k]));
    for (let i=0;i<4;i++) {
      const j = (i+1)%4;
      f.face([edge[i],edge[j],inner[j],inner[i]],color);
    }
    edge = inner;
  }
  f.face(edge,colors.at(-1));
}

function moliceiro(f) {
  // Outer and inner stations turn through the tip together. Across the
  // hook the sections rotate from a downward edge to a horizontal one.
  // [keel Z, half beam, keel Y, sheer Y, optional sheer Z]
  const stations = [
    [-6.19,.073,3.28,3.06],[-6.48,.102,3.53,2.95,-6.49],[-7.05,.146,3.42,2.63,-6.66],
    [-7.44,.176,2.88,2.18,-6.54],[-7.43,.246,1.56,1.91,-6.12],[-7,.35,.43,1.62,-5.7],
    [-6.57,.51,-.15,1.38,-5.4],[-5.19,.696,-.31,1.06,-4.89],[-3.63,.88,-.36,.68],
    [-2,.935,-.39,.54],[1,.95,-.39,.54],[3.6,.89,-.35,.61],
    [5.15,.62,-.23,.89],[5.87,.44,.02,1.37],[6.38,.26,.38,1.97],[6.8,.095,.95,2.26],
  ];
  const rings = stations.map(([z,r,y0,y1,topZ=z]) => {
    const row = [[.57,0],[.85,.21],[.94,.37],[.98,.49],[1,.89],[1,1]].map(([flare,t])=>
      [r*flare,y0+(y1-y0)*t,z+(topZ-z)*t]);
    return [...row.map(([x,h,a])=>[-x,h,a]),...row.reverse()];
  });
  const strakes = [0x1a2324,0x094846,0xffdb40,0x941b19,0xe6391c,0x704128];
  f.face(rings[0],0xfad436);
  f.face([...rings.at(-1)].reverse(),0x092e42);
  for (let i=1;i<rings.length;i++) {
    const a=rings[i-1], b=rings[i];
    for (let j=0;j<a.length;j++) {
      const k=(j+1)%a.length, band=k===0 ? 0 : Math.min(j,a.length-2-j);
      const quad = [a[j],b[j],b[k],a[k]];
      if (band===3 && (i<=8 || i>=13)) {
        lozenge(f,quad,i%2 ? [0x062b58,0xfff3b5,0xc62012] : [0xffce16,0x002c41,0xfff1de]);
      } else f.face(quad,band===4 && i<6 ? 0xffe185 : strakes[band]);
    }
  }
  for (let j=-4;j<=4;j++) f.box(0,.61,j*.78,1.69,.2,.29,0xbc471e);
  // Stepped mast with a sloping yard and furled canvas.
  f.box(0,2.58,-.78,.145,4.29,.145,0x6a391c);
  f.box(0,.86,-.78,.35,.6,.34,0x362a1f);
  strut(f,0,3.53,-2.14,4.88,1.49,.126,0x6a391c);
  strut(f,0,3.62,-2.055,4.93,1.42,.206,0xf5ebca);
  return f.geometry();
}

// Solid octagonal life rings fixed to the exterior of the cabin.
function lifebuoy(f, x, y, z, end) {
  const point = (i,r,d) => [x+r*Math.cos(i*Math.PI/4),y+r*Math.sin(i*Math.PI/4),z+end*d];
  for (let i=0;i<8;i++) {
    const j=i+1, color=i%2 ? 0xff4b14 : WHITE;
    const a=point(i,.45,.16), b=point(j,.45,.16), c=point(j,.225,.16), d=point(i,.225,.16);
    for (const face of [[a,b,c,d],[b,a,point(i,.45,-.04),point(j,.45,-.04)],
      [d,c,point(j,.225,-.04),point(i,.225,-.04)]]) {
      f.face(end>0 ? face : face.reverse(),color);
    }
  }
}

function cask(f, x, z) {
  // Octagonal oak staves with two iron hoops sharing the same rings.
  let previous;
  for (const [offset,r] of [[-.64,.391],[-.44,.436],[-.35,.446],[0,.476],[.35,.446],[.44,.436],[.64,.391]]) {
    const ring = Array.from({length:8},(_,i)=>[x+r*Math.cos(i*Math.PI/4),1.01+r*Math.sin(i*Math.PI/4),z+offset]);
    if (!previous) f.face([...ring].reverse(),0xac6a32);
    else for (let i=0;i<8;i++) {
      const j = (i+1)%8;
      f.face([previous[i],previous[j],ring[j],ring[i]],
        offset===-.35 || offset===.44 ? 0x242c32 : i%2 ? 0xad6b35 : 0xcd8a46);
    }
    previous=ring;
  }
  f.face(previous,0xba7135);
}

function douroBoat(f, cruise, moored = false) {
  const hull = [[-8.5,.14,.21,.03,1.48],[-6.3,1.73,2.4,-.33,.89],
    [-3.61,2.44,3.54,-.48,.61],[3.86,2.51,3.58,-.48,.6],
    [6.9,1.68,2.49,-.3,.96],[8.5,.24,.46,.02,1.27]];
  if (cruise) {
    // Each transverse section flares above the waterline. The stem projects
    // progressively further forward through the boot stripe and sheer.
    const sections=[[-7.04,.10,1.58,1.46],[-5.96,2.92,1.22,.55],[-3.72,3.54,1.06,.08],
      [4.67,3.56,1.03,0],[7.94,3.18,1.09,-.46]];
    let last;
    for (const [z,w,h,rake] of sections) {
      const strip=[[.31,-.42,0],[.416,.19,.38],[.435,.34,.49],[.5,h,1],[.5,h+.111,1]];
      const side=s=>strip.map(([x,y,r])=>[s*x*w,y,z-r*rake]);
      const ring=side(-1).concat(side(1).reverse());
      const paint=[0x112237,0xf1ba52,0x102e4c,WHITE,WHITE,WHITE,0x102e4c,0xf1ba52,0x112237,0x102030];
      if(!last)f.face(ring,0x102e4c);
      else for(let j=0;j<10;j++){
        const k=(j+1)%10;
        f.face([last[j],ring[j],ring[k],last[k]],paint[j]);
      }
      last=ring;
    }
    f.face(last.reverse(),0x102e4c);
    // Stepped glass saloons with a swept windscreen and open aft terrace.
    for(const upper of [false,true]){
      const y=upper?2.99:1.13, a=upper?-4.46:-5.62, b=upper?.77:6.43, w=upper?2.84:3.14;
      const band=(l,h,width,paint)=>{
        const nose=(s,t)=>[s*width*.32,y+t,a+t*.47];
        const rim=t=>[nose(-1,t),[width*-.5,y+t,a+1.06+t*.29],
          [width*-.5,y+t,b],[width*.5,y+t,b],[width*.5,y+t,a+1.06+t*.29],nose(1,t)];
        const p=rim(l), q=rim(h);
        for(let i=0;i<6;i++)f.face([p[i],p[(i+1)%6],q[(i+1)%6],q[i]],paint);
      };
      band(0,.35,w,WHITE);
      band(.35,1.47,w,0x153847);
      band(1.47,1.65,w,WHITE);
      f.shell([[a+.41,w*.74,w*.76,y+1.62,y+1.84],[a+1.48,w+.28,w+.31,y+1.61,y+1.86],
        [b+.32,w+.19,w+.2,y+1.61,y+1.86]],upper?0xc84329:WHITE);
      for(const s of [-1,1])for(let z=a+1.52;z<b;z+=1.67)
        f.box(s*w*.5,y+.91,z,.073,1.17,.085,WHITE);
    }
    for(const s of [-1,1]){
      for(let j=0;j<6;j++) f.box(s*1.56,3.43,1+j*1.12,.071,.95,.07,WHITE);
      for(const y of [3.41,3.89]) f.box(s*1.56,y,3.71,.077,.077,5.91,WHITE);
      for(const z of [1.73,3.17,4.61,6.05])f.box(s*.84,3.21,z,.94,.46,.54,0x25698d);
      f.box(s*1.4,1.368,7.44,.073,.55,1.54,METAL);
    }
    for(const y of [3.41,3.89]) f.box(0,y,6.6,3.14,.083,.086,WHITE);
    f.box(0,5.19,-1.23,.118,.81,.115,METAL);
    f.box(0,5.54,-1.23,1.22,.15,.24,WHITE);
  } else {
    f.shell(hull,0x382723);
    f.shell(hull.map(([z,,w,,top])=>[z*1.001,w+.02,w+.045,top-.12,top+.036]),0xdb842d);
    f.box(0,.596,0,3.24,.099,7.63,0x94613a);
    for (const x of [-1,0,1]) for (const z of [-2.71,-1.23]) cask(f,x,z);
    f.box(0,4.16,.52,.196,7.23,.21,0x70412a);
    const yard = f.points.length;
    f.box(0,7.19,.53,5.72,.151,.166,0x66371f);
    // Closed, billowing square sail. The centre seam meets the mast.
    for (const s of [-1,1]) {
      const columns = moored
        ? [[0,.38,6.42],[1.44,.32,6.54],[2.614,.42,6.71]]
        : [[0,.468,2.09],[1.44,.019,2.22],[2.614,.537,2.43]];
      let previous;
      for (const [x,z,y] of columns) {
        const ring = [[s*x,y,z-.045],[s*x,7.18,.465],[s*x,7.18,.546],[s*x,y,z+.045]];
        if (previous) for (let i=0;i<4;i++) {
          const j=(i+1)%4;
          const face=[previous[i],previous[j],ring[j],ring[i]];
          f.face(s>0 ? face : face.reverse(),x>2 ? 0xf2dfa8 : 0xfff3d9);
        }
        previous=ring;
      }
      f.face(s>0 ? previous : previous.reverse(),0xf2dfa8);
    }
    // Brace the yard across the river breeze about the mast.
    for (let i=yard;i<f.points.length;i+=3) {
      const x=f.points[i], z=f.points[i+2]-.52;
      f.points[i]=x*Math.cos(.64)+z*Math.sin(.64);
      f.points[i+2]=.52-x*Math.sin(.64)+z*Math.cos(.64);
    }
    for (const s of [-1,1]) {
      for (const z of [3.12,4.81]) f.box(s*.899,1.372,z,.136,1.561,.14,0x804923);
      f.box(s*.899,2.16,3.97,.145,.145,2.18,0x663322);
    }
    f.box(0,1.54,3.95,2.14,.176,2.09,0xb47242);
    f.box(0,2.115,4.83,1.91,.15,.16,0x613419);
    strut(f,0,2.65,3.12,.21,11.01,.167,0x6a381b);
    strut(f,0,.664,9.54,.063,11.49,.358,0xbd7539);
  }
  return f.geometry();
}

function boat(T, model) {
  const f = new Form(T);
  if (model === 'moliceiro') return moliceiro(f);
  if (model === 'rabelo' || model === 'riverCruise') return douroBoat(f,model==='riverCruise');
  const catamaran = model === 'catamaran';
  const w = catamaran ? 10.1 : 8.5, d = catamaran ? 39.5 : 34.8;
  const hull = (x, breadth) => {
    const rows = [[-d/2,0.4,1.5,-0.62,1.1],[-d*0.36,breadth*0.8,breadth,-1.02,1.08],
      [d*0.36,breadth*0.8,breadth,-1.02,1.05],[d/2,breadth*0.6,breadth*0.67,-0.77,1.04]];
    if (!x) { f.shell(rows, 0x244a65); return; }
    const start = f.points.length;
    f.shell(rows, 0x244a65);
    for (let i = start; i < f.points.length; i += 3) f.points[i] += x;
  };
  if (catamaran) { hull(-3.3, 3.35); hull(3.3, 3.35); }
  else hull(0, w);
  const orange = catamaran ? 0x207798 : 0xe25b1d;
  f.shell([[-d*.43,w*.55,w*.55,.98,1.94],[-d*.32,w,w,.96,2.11],
    [d*.32,w,w,.96,2.11],[d*.43,w*.78,w*.76,.98,1.89]],orange);
  f.box(0,1.26,0,w+.14,.29,d*.652,TYRE);
  if (catamaran) {
    // Fine bow and a raked panoramic windscreen ahead of the main saloon.
    f.shell([[-d*.395,w*.58,w*.54,1.76,2.52],[-d*.31,w*.95,w*.95,1.96,4.2],
      [d*.31,w*.95,w*.95,1.96,4.2]],WHITE);
    f.shell([[-d*.384,w*.57,w*.56,2.56,2.78],[-d*.31,w*.93,w*.9,2.56,4.12]],0x13394c);
  } else f.box(0,3.09,0,w*.95,2.22,d*.62,WHITE);
  f.box(0,4.22,0,w,.29,d*.652,orange);
  for (const s of [-1,1]) {
    for (let i=-4;i<=4;i++) surround(f,s,w*.475,3.16,i*d*.067,1.16,d*.067-.23,GLASS);
    // Recessed glazing and white mullions on the passenger deck.
    if (!catamaran || s>0) {
      f.box(0,3.31,s*d*.31,w*.82,1.05,.17,0x132d3b);
      for (let i=-2;i<2;i++) {
        const x=(i+.5)*w*.166,z=s*(d*.31+.086);
        const point=(u,y)=>[x+s*u,y,z];
        f.face([point(-.07,2.78),point(.07,2.78),point(.07,3.84),point(-.07,3.84)],WHITE);
      }
    }
    // Upper deck rails sit on the overhang. Posts cross both rails.
    for (const h of [4.78,5.21]) f.box(s*w*.47,h,0,.115,.095,d*.626,WHITE);
    for (let j=0;j<6;j++) f.box(s*w*.47,4.76,(j-2.5)*d*.124,.104,.98,.131,WHITE);
    f.box(0,5.21,s*d*.31,w*.944,.095,.105,WHITE);
    for (const side of [-1,1]) lifebuoy(f,side*w*.374,2.36,s*d*.31,s);
  }
  const bridge = -d*(catamaran ? .228 : .192);
  f.shell([[bridge-3.04,w*.71,w*.80,4.27,6.42],[bridge+2.42,w*.72,w*.8,4.27,6.42]],WHITE);
  f.box(0,6.45,bridge-.25,w*.91,.263,6.15,orange);
  f.box(0,4.88,bridge-.25,w*.79,.42,5.81,orange);
  for (const s of [-1,1]) surround(f,s,w*.387,5.77,bridge-.25,1.04,4.86,0x102e40);
  for (let i=-2;i<=2;i++) {
    // Omit the face buried in the wheelhouse.
    const x=i*w*.145, half=w*.0645, z=bridge-3.04;
    const a=x-half,b=x+half,c=5.25,e=6.29,h=z-.09;
    f.face([[a,c,h],[a,e,h],[b,e,h],[b,c,h]],0x153845);
    f.face([[a,c,h],[a,c,z],[a,e,z],[a,e,h]],GLASS);
    f.face([[b,c,h],[b,e,h],[b,e,z],[b,c,z]],GLASS);
    f.face([[a,e,h],[a,e,z],[b,e,z],[b,e,h]],GLASS);
    f.face([[a,c,h],[b,c,h],[b,c,z],[a,c,z]],GLASS);
  }
  f.box(0,7.37,bridge,.23,1.95,.23,WHITE);
  f.box(0,8.16,bridge,2.16,.22,.33,METAL);
  if (catamaran) {
    // Paired aft uptakes over the two hulls and a long upper lounge.
    for(const s of [-1,1]) {
      const start=f.points.length;
      f.shell([[7.3,1.65,1.14,4.26,5.28],[9.24,1.65,1.14,4.26,6.27],
        [10.26,1.65,1.14,4.26,6.27]],orange);
      for(let j=start;j<f.points.length;j+=3) f.points[j]+=s*3.25;
      f.box(s*3.25,6.3,9.76,1.2,.23,1.1,TYRE);
    }
    f.shell([[-6.9,7.35,6.8,4.26,5.98],[4.66,7.35,6.8,4.26,5.98],
      [6.8,7.35,6.8,4.26,4.86]],WHITE);
    f.box(0,5.28,-1.16,7.31,.91,11.67,0x173b4d);
  } else {
    // The upper saloon ends at the funnel, leaving the aft deck open.
    f.box(0,5.19,-.55,6.35,1.76,7.44,WHITE);
    f.box(0,5.55,-.56,6.47,.84,7.24,0x243d48);
    f.box(0,6.15,-.58,6.89,.23,7.72,orange);
    f.shell([[3.28,2.12,1.65,4.28,7.21],[6.04,2.12,1.65,4.28,7.21]],orange);
    f.box(0,6.54,4.66,1.96,.367,2.85,WHITE);
    f.box(0,7.21,4.66,1.81,.496,2.86,TYRE);
    for(const side of [-1,1]) {
      f.box(side*1.94,2.14,-13.21,.38,.53,.42,TYRE);
      f.box(side*3.23,5.57,1.36,.14,1.15,.2,WHITE);
      f.box(side*2.7,4.68,6.52,.69,.66,6.4,0xba602d);
      f.box(side*3.23,5.57,-.56,.14,1.15,.2,WHITE);
    }
  }
  return f.geometry();
}

export function createLifeMaterial(THREE, uniforms = {}, walking = false, sky, umbrellaOpen = { value: 0 }, grazingTime) {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.78 });
  const skyPatch = typeof sky?.patchMaterial === 'function';
  material.name = walking ? 'life.crowd' : grazingTime ? 'life.grazing' : 'life.transport';
  material.onBeforeCompile = shader => {
    shader.uniforms.lifeNight = uniforms.uNight ?? { value: 0 };
    if (grazingTime) {
      shader.uniforms.lifeGrazingTime = grazingTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float lifeGrazingTime;
          attribute vec3 lifePivot;
          attribute float lifeJoint;
          vec2 lifeNod(vec2 a, float angle) {
            float c = cos(angle), s = sin(angle);
            return mat2(c, s, -s, c) * a;
          }`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          float grazePhase = lifeGrazingTime * 0.41;
          #ifdef USE_INSTANCING_COLOR
            grazePhase = lifeGrazingTime * (0.32 + 0.19 * instanceColor.r) + 6.2831853 * instanceColor.g;
          #endif
          float grazeAngle = -1.09 * smoothstep(-0.67, 0.45, sin(grazePhase)) * lifeJoint;
          objectNormal.yz = lifeNod(objectNormal.yz, grazeAngle);`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          transformed.yz = lifePivot.yz + lifeNod(transformed.yz - lifePivot.yz, grazeAngle);
          transformed.xz += .24 * vec2(sin(grazePhase * .43), sin(grazePhase * .37 + 1.0));`);
    }
    if (walking) {
      shader.uniforms.lifeUmbrellaOpen = umbrellaOpen;
      shader.uniforms.lifeCrowdTime = uniforms.uTime ?? { value: 0 };
    }
    if (!skyPatch) shader.uniforms.lifeWetness = uniforms.uWetness ?? { value: 0 };
    const colors = THREE.ShaderChunk.color_vertex.replace(
      /vColor\.xyz\s*\*=\s*instanceColor\.xyz\s*;/,
      walking ? crowdColors : `
        if (lifeTint < 0.0) {
          float index = -lifeTint - 1.0;
          float digit = index < 15.0 ? instanceColor.r : instanceColor.g;
          float bit = exp2(14.0 - mod(index, 15.0));
          vColor.xyz *= mix(vec3(.006,.011,.018), vec3(1.0), mod(floor(digit/bit), 2.0));
        } else {
          vColor.xyz *= mix(vec3(1.0), instanceColor.xyz, lifeTint);
        }`,
    );
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      ${walking ? crowdVertex + crowdTints : 'attribute float lifeTint; attribute float lifeGlow; varying float vLifeGlow;'}`)
      .replace('#include <color_vertex>', walking ? colors : colors + '\n vLifeGlow = lifeGlow;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      uniform float lifeNight;
      ${skyPatch ? '' : 'uniform float lifeWetness;'}
      ${walking ? crowdFragment : 'varying float vLifeGlow;'}`);
    if (walking) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + crowdNormal)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + crowdPosition);
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\n' + crowdSurface);
    } else {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vLifeGlow * max(0.0, lifeNight) * 2.2;');
    }
    if (!skyPatch) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\n roughnessFactor *= 1.0 - 0.24 * clamp(lifeWetness, 0.0, 1.0);');
    }
  };
  material.customProgramCacheKey = () => material.name;
  if (skyPatch) sky.patchMaterial(material);
  return material;
}

export function createCrowdShadowMaterial(THREE, uniforms, umbrellaOpen, point = false) {
  const material = point ? new THREE.MeshDistanceMaterial()
    : new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  material.name = point ? 'life.crowd.distance' : 'life.crowd.depth';
  material.customProgramCacheKey = () => material.name;
  material.onBeforeCompile = shader => {
    shader.uniforms.lifeUmbrellaOpen = umbrellaOpen;
    shader.uniforms.lifeCrowdTime = uniforms?.uTime ?? { value: 0 };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + crowdVertex)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + crowdShadowPosition);
  };
  return material;
}

// Same airframe and wheel contacts as the parked fleet. Use the economical
// indexed model, with the two per-vertex inputs of the Life transport shader.
function apronGeometry(T) {
  const {positions,colors,indices}=infrastructureModel('prop',0,false);
  // Cabin glazing and the coloured waist break up the far airframe's
  // blank fuselage. All solids intersect the flat sides of the hexagonal tube.
  const detail=new Form(T);
  for(const s of [-1,1]) {
    for(let i=0;i<24;i++) {
      const z=-9.16+i*.645;
      if(Math.abs(z+1)<1.9) continue;
      detail.box(s*1.35,3.2,z,.28,.31,.38,0x203447);
    }
    detail.box(s*1.24,2.52,-1.34,.27,.17,15.88,0xffffff,1);
  }
  const first=positions.length/3;
  for(let i=0;i<detail.points.length/3;i++) indices.push(first+i);
  positions.push(...detail.points);
  for(const tint of detail.tint)colors.push(...(tint?[1,1,1]:linearRGB(0x203447)));
  const g=new T.BufferGeometry();
  const paint=new Float32Array(positions.length/3);
  paint.set(detail.tint,first);
  const teal=[0x19,0x7e,0x96].map(c=>(c/255)**2.2);
  for(let i=0;i<first*3;i+=3) {
    if(teal.every((v,k)=>Math.abs(colors[i+k]-v)<1e-6)) {
      paint[i/3]=1;
      colors[i]=colors[i+1]=colors[i+2]=1;
    }
  }
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setAttribute('lifeTint',new T.Float32BufferAttribute(paint,1));
  g.setAttribute('lifeGlow',new T.Float32BufferAttribute(new Float32Array(paint.length),1));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function modelGeometry(T, model, detail = 0) {
  if (model.startsWith('festival-')) return festivalGeometry(new Form(T), model);
  if (model.startsWith('coast-')) return coastGeometry(new Form(T), model);
  if (model.startsWith('rural-')) return ruralGeometry(new Form(T), model);
  if(model.startsWith('local-'))return activityGeometry(new Form(T),model);
  if (model.startsWith('civic-')) return civicGeometry(new Form(T), model);
  if(model==='apronProp')return apronGeometry(T);
  if(model==='mooredRabelo')return douroBoat(new Form(T),false,true);
  const [name, lod] = model.split('@');
  if (['gull','gullUp','gullDown','pigeon'].includes(name)) return birdGeometry(new Form(T), name, lod === 'card');
  const fishingBoat = BOAT_MODELS.indexOf(name);
  if (fishingBoat !== -1) return fishingBoatGeometry(new Form(T), fishingBoat, lod === 'far');
  const marinaBoat = MARINA_MODELS.indexOf(name);
  if (marinaBoat !== -1) return marinaBoatGeometry(new Form(T), marinaBoat, lod === 'far');
  if (ANIMAL_MODELS.includes(name)) return animalGeometry(new Form(T), ANIMAL_MODELS.indexOf(name), lod === 'far', lod === 'card');
  if (BEACH_MODELS.includes(name)) return beachGeometry(new Form(T), BEACH_MODELS.indexOf(name), lod === 'far', lod === 'reader');
  if (trafficModel(name)) return fleetGeometry(T, name, lod === 'mid' ? 1 : lod === 'far' ? 2 : 0, detail);
  if (model==='expressBus' || model==='regionalBus' || model==='compactTuk') return roadModel(T,model,VEHICLES.bus,detail);
  if (model in VEHICLES) return roadModel(T, model, VEHICLES[model], detail);
  if (model === 'tram' || model === 'portoTram' || model === 'funicular') return tramBody(T, model, detail);
  if (['ferry', 'catamaran', 'rabelo', 'riverCruise', 'moliceiro'].includes(model)) return boat(T, model);
  if (model.startsWith('walker')) return crowdGeometry(T, model === 'walkerShadow' ? 'walkerMid' : model, true, { bags: true });
  const end = model.endsWith('Cab') ? 'Cab' : 'Coach';
  return railModel(T, model.slice(0, -end.length), end === 'Cab', detail);
}

export class LifeModels {
  batches = new Map();

  constructor(ctx, { walkerCapacity = QUALITY.ultra.walkers, budgetWalkers } = {}) {
    this.ctx = ctx;
    this.walkerCapacity = walkerCapacity;
    this.primaryWalkers = ctx.services?.life?.models;
    if (budgetWalkers ?? Boolean(this.primaryWalkers?.walkerLod)) this.walkerLod = new WalkerLod();
    const { THREE: T, uniforms, scene } = ctx;
    this.group = new T.Group();
    this.group.name = 'Life';
    scene.add(this.group);
    this.roadMaterial = createLifeMaterial(T, uniforms, false, ctx.services?.sky);
    this.outdoorTime = { value: 0 };
    this.umbrellaOpen = { value: 0 };
    this.walkMaterial = createLifeMaterial(T, uniforms, true, ctx.services?.sky, this.umbrellaOpen);
    ctx.services?.render?.registerMaterial?.(this.walkMaterial);
    this.temp = new T.Object3D();
    this.color = new T.Color();
    this.feet = new Float32Array(4);
    this.view = {};
  }

  batch(model) {
    if (this.batches.has(model)) return this.batches.get(model);
    const T = this.ctx.THREE, walk = model.startsWith('walker');
    const fleet = trafficModel(model.split('@')[0]);
    const animal = ANIMAL_MODELS.includes(model.split('@')[0]);
    const beach = BEACH_MODELS.includes(model.split('@')[0]);
    const marina = MARINA_MODELS.includes(model.split('@')[0]);
    const shadowOnly = model === 'walkerShadow';
    const max = model.startsWith('civic-') ? 48 : model.startsWith('local-') ? 16 : shadowOnly ? MAX_WALKER_SHADOWS :
      walk ? this.walkerCapacity : fleet ? 32 : marina ? 768 : model in VEHICLES || ['expressBus','regionalBus','compactTuk'].includes(model) ? QUALITY.ultra.vehicles :
      model === 'canopy@far' ? 3200 : beach ? 320 : 128;
    const geometry = model === 'walkerFar' && this.walkerLod?.compactFar ? crowdImpostorGeometry(T) :
      model === 'walkerMid' && this.walkerLod ? crowdMidGeometry(T) : modelGeometry(T, model);
    const mesh = this.makeInstances(model, geometry,
      walk ? this.walkMaterial : fleet ? this.getVehicleMaterial() : animal ? this.getGrazingMaterial() :
        model.startsWith('festival-smoke') ? this.getFestivalSmokeMaterial() : this.roadMaterial, max);
    if (animal || beach || marina || model.startsWith('local-') || model.startsWith('civic-') || model.startsWith('rural-') ||
        model.startsWith('coast-') || model.startsWith('festival-'))
      mesh.receiveShadow = true;
    if (walk && mesh.castShadow) {
      if (T.MeshDepthMaterial) this.walkDepth ??= createCrowdShadowMaterial(T, this.ctx.uniforms, this.umbrellaOpen);
      if (T.MeshDistanceMaterial) {
        this.walkDistance ??= createCrowdShadowMaterial(T, this.ctx.uniforms, this.umbrellaOpen, true);
      }
      mesh.customDepthMaterial = this.walkDepth;
      mesh.customDistanceMaterial = this.walkDistance;
    }
    const attributes = [mesh.instanceMatrix, mesh.instanceColor];
    let gait, skin, look, feet, rain, vehicleFade;
    if (fleet) {
      vehicleFade = new T.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(T.DynamicDrawUsage);
      geometry.setAttribute('aVehicleFade', vehicleFade);
      attributes.push(vehicleFade);
    }
    if (walk) {
      skin = new T.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3).setUsage(T.DynamicDrawUsage);
      gait = new T.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(T.DynamicDrawUsage);
      look = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(T.DynamicDrawUsage);
      feet = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(T.DynamicDrawUsage);
      rain = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(T.DynamicDrawUsage);
      geometry.setAttribute('lifeSkin', skin);
      geometry.setAttribute('lifeWalk', gait);
      geometry.setAttribute('lifeLook', look);
      geometry.setAttribute('lifeFeet', feet);
      geometry.setAttribute('lifeRain', rain);
      attributes.push(skin, gait, look, feet, rain);
    }
    const triangles = (geometry.index ?? geometry.attributes.position).count / 3;
    const batch = { mesh, max, used: 0, skin, gait, look, feet, rain, vehicleFade, attributes, triangles, parked: 0,
      rainIndexCount: geometry.rainIndexCount ?? 0, hasRainGear: false, shadowOnly };
    if (trafficModel(model) || closeTransit.has(model)) {
      batch.baseGeometry = geometry;
      batch.baseTriangles = triangles;
      batch.baseMaterial = mesh.material;
      batch.closeGeometry = new Map();
      batch.closeCount = 0;
      batch.vehicleNear = new T.InstancedBufferAttribute(new Float32Array(max),1).setUsage(T.DynamicDrawUsage);
      attributes.push(batch.vehicleNear);
    }
    this.batches.set(model, batch);
    return batch;
  }

  getVehicleMaterial() {
    if (!this.vehicleMaterial) {
      const { THREE, uniforms, services } = this.ctx;
      this.vehicleMaterial = createLifeVehicleMaterial(THREE, uniforms);
      services?.sky?.patchMaterial?.(this.vehicleMaterial);
      services?.render?.registerMaterial?.(this.vehicleMaterial);
    }
    return this.vehicleMaterial;
  }

  getMixedVehicleMaterial(fleet) {
    const { THREE, uniforms, services } = this.ctx;
    if (fleet) {
      if (!this.mixedFleetMaterial) {
        const material = patchMixedVehicle(createLifeVehicleMaterial(THREE, uniforms));
        services?.sky?.patchMaterial?.(material);
        services?.render?.registerMaterial?.(material);
        this.mixedFleetMaterial = material;
      }
      return this.mixedFleetMaterial;
    }
    return this.mixedRoadMaterial ??= patchMixedVehicle(createLifeMaterial(THREE, uniforms, false, services?.sky));
  }

  getGrazingMaterial() {
    const { THREE, uniforms, services } = this.ctx;
    return this.grazingMaterial ??= createLifeMaterial(THREE, uniforms, false, services?.sky, undefined, this.outdoorTime);
  }

  getFestivalSmokeMaterial() {
    if (!this.festivalSmokeMaterial) {
      const {THREE,uniforms,services}=this.ctx;
      const material=createLifeMaterial(THREE,uniforms,false,services?.sky);
      material.transparent=true;
      material.opacity=.34;
      material.depthWrite=false;
      this.festivalSmokeMaterial=material;
    }
    return this.festivalSmokeMaterial;
  }

  makeInstances(model, geometry, material, max) {
    const T = this.ctx.THREE;
    const mesh = new T.InstancedMesh(geometry, material, max);
    mesh.name = 'Life ' + model;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3).setUsage(T.DynamicDrawUsage);
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    if (model.startsWith('walker')) {
      const shadowOnly = model === 'walkerShadow';
      mesh.receiveShadow = !shadowOnly;
      mesh.castShadow = shadowOnly || !this.walkerLod && model !== 'walkerFar';
      if (shadowOnly) {
        // r170 skips the colour draw for a zero instance count.
        mesh.onBeforeShadow = () => { mesh.count = mesh.shadowInstances; };
        mesh.onAfterShadow = () => { mesh.count = 0; };
      }
    } else if (material === this.vehicleMaterial) {
      mesh.receiveShadow = true;
      mesh.castShadow = !model.endsWith('@far');
      if (trafficModel(model)) {
        mesh.onBeforeShadow = () => {
          const geometry = mesh.geometry, shadow = geometry.vehicleShadow;
          if (shadow) geometry.setDrawRange(shadow.start, shadow.count);
        };
        mesh.onAfterShadow = () => {
          const geometry = mesh.geometry, shadow = geometry.vehicleShadow;
          if (shadow) geometry.setDrawRange(0, geometry.vehicleColourCount ?? shadow.start);
        };
      }
    } else if (BOAT_MODELS.includes(model.split('@')[0])) {
      mesh.receiveShadow = true;
      mesh.castShadow = model === 'xavega';
    }
    this.group.add(mesh);
    return mesh;
  }

  vehicleSlot(model, lod, fade) {
    const name = model + vehicleSuffix[lod], batch = this.batch(name);
    if (batch.used === batch.max) {
      const old = batch.mesh;
      batch.max *= 2;
      const mesh = this.makeInstances(name, old.geometry, old.material, batch.max);
      mesh.instanceMatrix.array.set(old.instanceMatrix.array);
      mesh.instanceColor.array.set(old.instanceColor.array);
      // Replacing a geometry attribute requires releasing its previous GPU buffer.
      old.geometry.dispose();
      const T = this.ctx.THREE;
      const attr = new T.InstancedBufferAttribute(new Float32Array(batch.max), 1).setUsage(T.DynamicDrawUsage);
      attr.array.set(batch.vehicleFade.array);
      mesh.geometry.setAttribute('aVehicleFade', attr);
      for (const close of batch.closeGeometry?.values() ?? []) {
        if (!close) continue;
        close.geometry.dispose();
        close.geometry.setAttribute('aVehicleFade', attr);
      }
      batch.mesh = mesh;
      batch.vehicleFade = attr;
      batch.attributes = [mesh.instanceMatrix, mesh.instanceColor, attr];
      if (batch.vehicleNear) {
        const near = new T.InstancedBufferAttribute(new Float32Array(batch.max),1).setUsage(T.DynamicDrawUsage);
        near.array.set(batch.vehicleNear.array);
        batch.vehicleNear = near;
        for (const close of batch.closeGeometry.values()) close?.geometry.setAttribute('aVehicleNear', near);
        batch.attributes.push(near);
      }
      this.group.remove(old);
      old.dispose();
    }
    batch.vehicleFade.array[batch.used++] = fade;
    return batch;
  }

  begin(weather) {
    for (const batch of this.batches.values()) {
      batch.used = batch.parked = 0;
      batch.hasRainGear = false;
      if (batch.baseGeometry) {
        batch.mesh.geometry = batch.baseGeometry;
        batch.mesh.material = batch.baseMaterial;
        batch.triangles = batch.baseTriangles;
        batch.closeCount = 0;
      }
    }
    this.weather = weather;
    this.umbrellaOpen.value = weather?.opening ?? 0;
    const { camera, origin, player, services } = this.ctx;
    const quality = this.ctx.settings?.quality;
    this.vehicleDetail = quality === 'ultra' ? 2 : quality === 'high' ? 1 : 0;
    const viewCamera = services?.render?.photo?.camera ?? camera;
    const position = viewCamera?.position;
    this.observer = player;
    if (position && Number.isFinite(position.x + position.y + position.z + origin.e + origin.n)) {
      this.view.e = origin.e + position.x;
      this.view.n = origin.n - position.z;
      this.view.h = position.y;
      this.observer = this.view;
    }
    const compactFar = this.walkerLod?.compactFar;
    this.walkerLod?.begin(this.observer, viewCamera, this.ctx.settings?.quality,
      this.ctx.renderer?.shadowMap?.enabled !== false, this.primaryWalkers?.walkerSubmission);
    const previousFar = this.batches.get('walkerFar');
    if (previousFar && compactFar !== this.walkerLod?.compactFar) {
      this.batches.delete('walkerFar');
      previousFar.mesh.removeFromParent();
      previousFar.mesh.dispose();
      previousFar.mesh.geometry.dispose();
    }
  }

  vehicleDistance2(at) {
    const eye = this.observer;
    if (!eye) return 0;
    const height = Number.isFinite(eye.h) ? eye.h - at.h - .8 : 0;
    return (at.e - eye.e) ** 2 + (at.n - eye.n) ** 2 + height ** 2;
  }

  markVehicleDetail(batch, distance2) {
    if (!this.vehicleDetail || !batch.vehicleNear) return;
    const close = Number(distance2 <= VEHICLE_CLOSE_DISTANCE ** 2);
    batch.vehicleNear.array[batch.used - 1] = close;
    batch.closeCount += close;
  }

  putParked(model, distance2, matrices, offset, colors, shiftX, shiftZ) {
    const seed = hash32(Math.round(matrices[offset + 12] * 100), Math.round(matrices[offset + 14] * 100));
    model = compactBody(model,seed);
    const scale = bodyScale(model,seed);
    const rgb = offset / 16 * 3;
    const green = colors[rgb] === slatePaint[0] && colors[rgb + 1] === slatePaint[1] && colors[rgb + 2] === slatePaint[2];
    visitVehicleLods(distance2, (lod, fade) => {
      const batch = this.vehicleSlot(model, lod, fade + PARKED_FADE_OFFSET);
      this.markVehicleDetail(batch, distance2);
      const target = batch.mesh.instanceMatrix.array;
      const base = (batch.used - 1) * 16;
      target.set(matrices.subarray(offset, offset + 16), base);
      if (scale) for (let axis = 0; axis < 3; axis++) {
        for (let j = 0; j < 3; j++) target[base + axis * 4 + j] *= scale[axis];
      }
      target[base + 12] += shiftX;
      target[base + 14] += shiftZ;
      if (green) batch.mesh.instanceColor.setXYZ(batch.used - 1, ...greenPaint);
      else batch.mesh.instanceColor.setXYZ(batch.used - 1, ...kerbPaint(seed,model));
      batch.parked++;
    });
  }

  putVehicle(model, at, yaw, grade, seed, bridgeFloor) {
    const { origin } = this.ctx;
    this.temp.position.set(...origin.local(at.e, at.n, at.h + .067));
    this.temp.rotation.set(Number.isFinite(grade) ? grade : 0, yaw, at.roll ?? 0, 'YXZ');
    this.temp.scale.set(...(bodyScale(model, hash32(seed, 350)) ?? scaleOne));
    this.temp.updateMatrix();
    this.color.setHex(movingPaint(seed,model));
    const distance2 = this.vehicleDistance2(at);
    visitVehicleLods(distance2, (lod, fade) => {
      const batch = this.vehicleSlot(model, lod, fade);
      this.markVehicleDetail(batch, distance2);
      if (bridgeFloor) {
        fitBridgeRoadWheels(this.temp, batch.baseGeometry ?? batch.mesh.geometry, at, bridgeFloor);
        bridgeFloor = undefined;
      }
      batch.mesh.setMatrixAt(batch.used - 1, this.temp.matrix);
      batch.mesh.setColorAt(batch.used - 1, this.color);
    });
  }

  putFishingBoat(type, far, at, yaw, scale, seed) {
    const batch = this.batch(BOAT_MODELS[type] + (far ? '@far' : ''));
    if (batch.used === batch.max) return;
    const i = batch.used++;
    this.temp.position.set(...this.ctx.origin.local(at.e, at.n, at.h));
    this.temp.rotation.set(0, yaw, 0, 'YXZ');
    this.temp.scale.set(scale, scale, scale);
    this.temp.updateMatrix();
    batch.mesh.setMatrixAt(i, this.temp.matrix);
    this.color.setHex(fishingBoatColor(type, seed, at.region));
    batch.mesh.setColorAt(i, this.color);
  }

  putMarinaBoat(type, far, at, yaw, scale, width, seed, pitch, roll) {
    const batch = this.batch(MARINA_MODELS[type] + (far ? '@far' : ''));
    if (batch.used === batch.max) return;
    const i = batch.used++;
    this.temp.position.set(...this.ctx.origin.local(at.e, at.n, at.h));
    this.temp.rotation.set(pitch, yaw, roll, 'YXZ');
    this.temp.scale.set(width, scale, scale);
    this.temp.updateMatrix();
    batch.mesh.setMatrixAt(i, this.temp.matrix);
    this.color.setHex(marinaBoatColor(seed));
    batch.mesh.setColorAt(i, this.color);
  }

  putOutdoor(animal, kind, far, at, yaw, scale, seed, grade) {
    const name = (animal ? ANIMAL_MODELS : BEACH_MODELS)[kind];
    const variant = !far && name === 'parasol' && seed % 3 === 1 ? '@reader' : '';
    const batch = this.batch(name + (far === 'card' ? '@card' : far ? '@far' : variant));
    if (batch.used === batch.max) return;
    const i = batch.used++;
    this.temp.position.set(...this.ctx.origin.local(at.e, at.n, at.h));
    this.temp.rotation.set(grade, yaw, 0, 'YXZ');
    this.temp.scale.set(scale, scale, scale);
    this.temp.updateMatrix();
    batch.mesh.setMatrixAt(i, this.temp.matrix);
    if (animal) {
      batch.mesh.instanceColor.setXYZ(i, (seed & 255) / 255, (seed >>> 8 & 255) / 255, 1);
    } else {
      this.color.setHex(BEACH_PAINT[hash32(seed, 253) % BEACH_PAINT.length]);
      batch.mesh.setColorAt(i, this.color);
    }
  }

  // Thousands of distant umbrellas share the same transform layout. Write
  // the Y rotation directly without rebuilding Object3D and Color per site.
  putCanopies(sites, count) {
    const batch = this.batch('canopy@far');
    const { instanceMatrix, instanceColor } = batch.mesh;
    const a = instanceMatrix.array, [x, , z] = this.ctx.origin.local(0, 0, 0);
    const palette = this.beachPalette ??= BEACH_PAINT.map(hex => new this.ctx.THREE.Color(hex));
    batch.used = Math.min(count, batch.max);
    for (let i = 0; i < batch.used; i++) {
      const { e, n, h, yaw, scale, seed } = sites[i], k = i * 16;
      const c = Math.cos(yaw) * scale, s = Math.sin(yaw) * scale;
      a[k] = c; a[k + 2] = -s; a[k + 5] = scale; a[k + 8] = s; a[k + 10] = c;
      a[k + 12] = x + e; a[k + 13] = h; a[k + 14] = z - n; a[k + 15] = 1;
      const color = palette[hash32(seed, 253) % palette.length];
      instanceColor.setXYZ(i, color.r, color.g, color.b);
    }
  }

  walkerDistance2(at) {
    const observer = this.observer;
    const height = Number.isFinite(observer.h) ? observer.h - at.h - 0.9 : 0;
    return (at.e - observer.e) ** 2 + (at.n - observer.n) ** 2 + height ** 2;
  }

  putWalker(at, yaw, seed, gait, speed, look, surface, canWalk, seat, queue, groundPlaza = false, localPlaza = false) {
    const distance2 = this.walkerDistance2(at);
    const life = this.ctx.services?.life;
    
    const original = at;
    let slot;
    if (!seat && distance2 < 64 ** 2 && life?.walkerSpace) {
      slot = life.walkerSpace.place(at, yaw, seed, this === life.models ? 0 : 1, surface, canWalk, queue, localPlaza);
      if (!slot) return;
      at = slot;
    }
    const clearance = life?.walkerClearance;
    if (clearance) {
      const { e, n, h } = at, zone = this.ctx.player.zone;
      const floor = clearance.surface(zone, e, n);
      if (floor) {
        const height = floor(e, n, h);
        // Ground plazas can have a baked route below a raised paved surface.
        // On layered routes keep using the authored floor.
        if ((groundPlaza || height - h < 2.5) && height - h > -1.15) {
          surface = floor;
          if (!seat) {
            at = this.walkerFooting ??= {};
            at.e = e; at.n = n; at.h = height;
          }
        }
      }
      const blocked = clearance.blocked(zone, e, n, at.h, seat);
      const civic = life.civic;
      if (blocked && (seat || !this.ctx.services.streetFurniture || clearance.blocked(zone, e, n, at.h, true))) return;
      if (blocked || !seat && civic?.blocked(e, n, at.h)) {
        const bypass = pedestrianBypass(at, yaw, seed, (e, n, hint) => {
          const ground = clearance.surface(zone, e, n) ?? surface;
          const h = ground?.(e, n, hint) ?? hint;
          const offset = queue && ((e - original.e) * queue.dn - (n - original.n) * queue.de);
          const separation = queue ? NARROW_WALKER_SPACE : WALKER_SPACE;
          if (Math.abs(h - hint) > .25 || queue && Math.abs(queue.lateral + offset) > queue.bound ||
              canWalk && !canWalk(e, n, h) || life.walkerSpace?.canOccupy?.(e, n, h) === false ||
              clearance.blocked(zone, e, n, h, false) || civic?.blocked(e, n, h) ||
              life.visible?.({ e, n, h }, .64) === false ||
              slot && life.walkerSpace.clearance(e, n, h, separation) < separation ** 2) return;
          const midpoint = clearance.blocked(zone, (at.e + e) / 2, (at.n + n) / 2, (hint + h) / 2, true);
          if (!midpoint) return h;
        }, blocked ? .8 : 1.6);
        if (!bypass && blocked) return;
        if (bypass) {
          if (slot) life.walkerSpace.relocate(slot, bypass);
          at = bypass;
          surface = clearance.surface(zone, bypass.e, bypass.n) ?? surface;
        }
      }
    }
    if (this.walkerLod) {
      if (!this.walkerLod.add(at, distance2, yaw, seed, gait, speed, look, surface, seat)) {
        this.put('walkerFar', at, yaw, 0, seed, gait, speed, look, 0, surface, this.weather, seat);
      }
      return;
    }
    if (distance2 <= 21 ** 2) this.put('walkerNear', at, yaw, 0, seed, gait, speed, look, 0, surface, this.weather, seat);
    else if (distance2 < WALKER_NEAR_END ** 2) {
      const fade = (Math.sqrt(distance2) - 21) / 8;
      this.put('walkerNear', at, yaw, 0, seed, gait, speed, look, fade, surface, this.weather, seat);
      this.put('walkerMid', at, yaw, 0, seed, gait, speed, look, -fade, surface, this.weather, seat);
    } else if (distance2 <= WALKER_MID_FULL ** 2) this.put('walkerMid', at, yaw, 0, seed, gait, speed, look, 0, surface, this.weather, seat);
    else if (distance2 < WALKER_MID_END ** 2) {
      const fade = (Math.sqrt(distance2) - WALKER_MID_FULL) / (WALKER_MID_END - WALKER_MID_FULL);
      this.put('walkerMid', at, yaw, 0, seed, gait, speed, look, fade, surface, this.weather, seat);
      this.put('walkerFar', at, yaw, 0, seed, gait, speed, look, -fade, surface, this.weather, seat);
    } else this.put('walkerFar', at, yaw, 0, seed, gait, speed, look, 0, surface, this.weather, seat);
  }

  put(model, at, yaw, grade, seed = 0, gait = 0, speed = 0, look, fade = 0, surface, weather, seat, shadow = false) {
    if (model === 'car' || trafficModel(model)) {
      this.putVehicle(model === 'car' ? carBody(seed) : model, at, yaw, grade, seed, at.bridgeFloor);
      return;
    }
    const batch = this.batch(model);
    if (batch.used >= batch.max) return;
    const i = batch.used++, walking = Boolean(batch.gait);
    if (batch.vehicleNear) this.markVehicleDetail(batch, this.vehicleDistance2(at));
    const { origin } = this.ctx;
    const exactContact = model === 'pigeon' || model === 'pigeon@card' || model.startsWith('local-') ||
      model.startsWith('civic-') || model.startsWith('rural-') || model.startsWith('coast-') || model.startsWith('festival-');
    const position = origin.local(at.e, at.n, at.h + (walking ? 0.022 : exactContact ? 0 : 0.067));
    this.temp.position.set(position[0], position[1], position[2]);
    this.temp.rotation.set(Number.isFinite(grade) ? grade : 0, yaw, at.tilt ?? 0, 'YXZ');
    let shell = false;
    if (walking) {
      const stature = look?.stature ?? 0.87 + (hash32(seed, 72) & 255) / 255 * 0.19;
      const width = look?.width ?? 0.88 + (hash32(seed, 90) & 255) / 255 * 0.22;
      this.temp.scale.set(width, stature, width);
      this.color.setHex(look?.skin ?? SKIN[hash32(seed, 12) % SKIN.length]);
      batch.skin.setXYZ(i, this.color.r, this.color.g, this.color.b);
      const moving = speed > 0 && Number.isFinite(gait);
      const cycle = moving ? crowdFeet(gait, width, this.feet) : 0;
      const drop = moving ? crowdHipDrop(cycle, this.feet) : 0;
      if (!moving) this.feet.fill(0);
      if (seat) this.feet[1] = this.feet[3] = -.39 / width;
      if (surface) {
        const east = Math.cos(yaw), north = Math.sin(yaw);
        for (let foot = 0; foot < 4; foot += 2) {
          const x = (foot - 1) * SHOE_SIDE * width;
          const z = (this.feet[foot + 1] + SOLE_OFFSET) * width;
          const floor = surface(at.e + x * east + z * north, at.n + x * north - z * east, at.h);
          this.feet[foot] += (floor - at.h) / stature;
        }
      }
      batch.feet.array.set(this.feet, i * 4);
      const motion = seat ? -2 : moving ? cycle : -1 - (hash32(seed, 459) & 1023) / 1024;
      batch.gait.setXYZ(i, motion, seat ? (seat + .04 - .022) / stature - HIP : drop, fade);
      const base = i * 4;
      batch.look.array[base] = look?.packedShape ?? look?.shape ?? 0;
      batch.look.array[base + 1] = look?.bottom ?? 0;
      batch.look.array[base + 2] = look?.hair ?? 0;
      batch.look.array[base + 3] = look?.packedStyle ?? look?.hairstyle ?? 0;
      const { opening = 0, hunch = 0, windE = 0, windS = 0 } = (!seat && weather) || {};
      const canopy = opening > 0 ? umbrellaColor(seed) : 0;
      shell = !canopy && hunch > .028;
      const cos = canopy ? Math.cos(yaw) : 0, sin = canopy ? Math.sin(yaw) : 0;
      batch.rain.array[base] = canopy;
      batch.rain.array[base + 1] = shell ? -hunch : hunch;
      batch.rain.array[base + 2] = windE * cos - windS * sin;
      batch.rain.array[base + 3] = windE * sin + windS * cos;
      if (canopy || shell) batch.hasRainGear = true;
    } else if (model.startsWith('civic-passenger') && Number.isFinite(look?.stature)) {
      this.temp.scale.set(1, look.stature, 1);
    } else if (model.startsWith('coast-tow-rope') && Number.isFinite(look?.length)) {
      this.temp.scale.set(1, 1, look.length);
    } else if (model.startsWith('festival-') && look?.scale?.length === 3) {
      this.temp.scale.set(...look.scale);
    } else this.temp.scale.set(...scaleOne);
    this.temp.updateMatrix();
    if (!walking && at.bridgeFloor) fitBridgeRoadWheels(this.temp, batch.baseGeometry ?? batch.mesh.geometry, at, at.bridgeFloor);
    batch.mesh.setMatrixAt(i, this.temp.matrix);
    const palette = walking ? CLOTHES : TRAFFIC_PAINT;
    this.color.setHex(shell ? rainShellColor(seed) : look?.top ?? palette[hash32(seed, 35) % palette.length]);
    if (model==='apronProp') this.color.setHex([0x227e97,0xc35336,0x166c60][seed%3]);
    if (model === 'tram' || model === 'portoTram') {
      const route = Number.isInteger(seed) && seed > 0 && seed < 100 ? seed : 0;
      this.color.r = route >= 10 ? NUMERALS[Math.floor(route/10)] : 0;
      this.color.g = route ? NUMERALS[route%10] : 0;
      this.color.b = 0;
    }
    batch.mesh.setColorAt(i, this.color);
    if (shadow) {
      const caster = this.batch('walkerShadow'), slot = caster.used++;
      caster.mesh.setMatrixAt(slot, this.temp.matrix);
      for (const key of SHADOW_ATTRIBUTES) {
        const { array, itemSize } = batch[key];
        const target = caster[key].array;
        for (let k = 0; k < itemSize; k++) target[slot * itemSize + k] = array[i * itemSize + k];
      }
      caster.hasRainGear ||= batch.rain.array[i * 4] !== 0 || shell;
    }
  }

  submitWalkerLods() {
    const lod = this.walkerLod;
    if (!lod) return;
    if (!lod.count) {
      lod.clear();
      return;
    }
    const wet = this.weather?.opening > 0 || this.weather?.hunch > .028;
    const cost = model => {
      const batch = this.batch(model);
      const { mesh, rainIndexCount } = batch;
      return ((batch.indexEnd ?? mesh.geometry.index.count) - (wet || batch.hasRainGear ? 0 : rainIndexCount)) / 3;
    };
    const near = cost('walkerNear'), mid = cost('walkerMid'), far = cost('walkerFar');
    const fixedNear = this.batches.get('walkerNear').used;
    const fixedMid = this.batches.get('walkerMid').used;
    const fixedFar = this.batches.get('walkerFar').used - lod.far;
    const fixedCost = fixedNear * near + fixedMid * mid + fixedFar * far;
    for (const pose of lod.select({ near, mid, far, shadow: mid }, fixedCost, fixedNear)) {
      const model = pose.level === WALKER_NEAR ? 'walkerNear' : pose.level === WALKER_MID ? 'walkerMid' : 'walkerFar';
      this.put(model, pose, pose.yaw, 0, pose.seed, pose.gait, pose.speed, pose.look,
        0, pose.surface, this.weather, pose.seat, pose.shadow);
      pose.look = pose.surface = undefined;
    }
  }

  end() {
    this.submitWalkerLods();
    let triangles = 0, near = 0, shadows = 0;
    for (const [model, batch] of this.batches) {
      const { mesh, used, attributes } = batch;
      mesh.visible = used > 0;
      mesh.count = batch.shadowOnly ? 0 : used;
      if (!used) continue;
      if (batch.closeCount) this.promoteVehicle(model, batch);
      if (batch.rain) {
        const start = batch.hasRainGear ? 0 : batch.rainIndexCount;
        const count = (batch.indexEnd ?? mesh.geometry.index.count) - start;
        mesh.geometry.setDrawRange(start, count);
        batch.triangles = count / 3;
        if (batch.shadowOnly) {
          mesh.shadowInstances = used;
          shadows = used;
          triangles += used * batch.triangles * this.walkerLod.cascades;
        } else {
          triangles += used * batch.triangles;
          if (batch === this.batches.get('walkerNear')) near = used;
        }
      }
      for (const attr of attributes) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, used * attr.itemSize);
        attr.needsUpdate = true;
      }
    }
    if (this.walkerLod) this.walkerSubmission = { triangles, near, shadows };
  }

  promoteVehicle(model, batch) {
    const level = this.vehicleDetail, { mesh, baseGeometry, baseTriangles } = batch;
    if (!batch.closeGeometry.has(level)) {
      const T = this.ctx.THREE;
      let geometry = modelGeometry(T, model, level);
      const triangles = geometry.attributes.position.count / 3;
      const limit = qualityScale(trafficModel(model) ? FLEET_CLOSE_BUDGET : TRANSIT_CLOSE_BUDGET, level === 2 ? 'ultra' : 'high');
      if (triangles > limit) {
        geometry.dispose();
        geometry = undefined;
      } else {
        geometry = withVehicleShadow(T, geometry, baseGeometry);
        geometry.setAttribute('aVehicleNear', batch.vehicleNear);
        if (batch.vehicleFade) geometry.setAttribute('aVehicleFade', batch.vehicleFade);
      }
      batch.closeGeometry.set(level, geometry && { geometry, triangles });
    }
    const close = batch.closeGeometry.get(level);
    if (!close) return;
    const mixed = batch.closeCount < batch.used;
    mesh.geometry = close.geometry;
    batch.triangles = close.triangles + (mixed ? baseTriangles : 0);
    close.geometry.vehicleColourCount = batch.triangles * 3;
    close.geometry.setDrawRange(0, close.geometry.vehicleColourCount);
    if (mixed) mesh.material = this.getMixedVehicleMaterial(Boolean(batch.vehicleFade));
  }

  stats() {
    let draws = 0, triangles = 0, instances = 0;
    for (const batch of this.batches.values()) {
      if (!batch.used || batch.shadowOnly) continue;
      draws++;
      instances += batch.used;
      triangles += batch.triangles * batch.used;
    }
    return { draws, triangles, instances };
  }

  dispose() {
    for (const { mesh, baseGeometry, closeGeometry } of this.batches.values()) {
      mesh.dispose();
      (baseGeometry ?? mesh.geometry).dispose();
      for (const close of closeGeometry?.values() ?? []) close?.geometry.dispose();
    }
    this.roadMaterial.dispose();
    this.grazingMaterial?.dispose();
    this.festivalSmokeMaterial?.dispose();
    this.walkMaterial.dispose();
    this.walkDepth?.dispose();
    this.walkDistance?.dispose();
    this.vehicleMaterial?.dispose();
    this.mixedFleetMaterial?.dispose();
    this.mixedRoadMaterial?.dispose();
    this.group.removeFromParent();
    this.batches.clear();
  }
}
