import { Mesh } from '../props/mesh.js';
import { CAR_BODIES } from '../props/vehicle-fleet.js';
import { createVehicleGeometry } from '../props/vehicle-geometry.js';
import { bow, detailedWheel, smoothVehicleGeometry, vehicleBevel, vehiclePatch } from './vehicle-detail.js';

// Local scale also applies to the shadow pass and both sides of each fade.
const small = [.95, .97, .94], compact = [1.02, 1, 1.05];
const combi = [.96, .93, .93], panel = [1, 1.075, 1.075];
export function bodyScale(model, seed) {
  if (model === 'hatchback') return seed & 1 ? small : compact;
  if (model === 'van') return seed & 1 ? combi : panel;
}

const rubber = 0x202429, glass = 0x1d3442, silver = 0xb7bdc0;
const head = 0xe9eff0, led = 0xf6fbff, stop = 0xf23429;

class Coachwork extends Mesh {
  surfaces = [];
  tri(a, b, c, color, paint) {
    super.tri(a, b, c, color, paint);
    const tag = color === glass ? 1 : color === head || color === led ? 2 :
      color === stop ? 3 : paint ? -1 : 0;
    while (this.surfaces.length < this.paint.length) this.surfaces.push(tag);
  }
}

// A swept housing tapering outwards, with a bright rear face.
function mirror(mesh, s, w, belt, z, body, paint, detail) {
  if (detail) {
    mesh.box(s * (w + .033), belt + .018, z - .048, .17, .044, .079, rubber);
    vehicleBevel((points, color) => cheek(mesh, points, color, color === body ? paint : 0),
      [s * (w + .087), belt + .085, z - .092], .207, .115, .181, .055, detail, silver, body);
    return;
  }
  const ring = (x, y, depth, height) => [
    [s * x, y, z - depth], [s * x, y + height, z - depth * .6],
    [s * x, y + height, z + .064], [s * x, y, z + .064],
  ];
  const root = ring(w - .08, belt + .01, .067, .092);
  const tip = ring(w + .14, belt + .037, .033, .058);
  const face = (points, color, mask) => mesh.quad(...(s > 0 ? points : points.reverse()), color, mask);
  face(tip, body, paint);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    face([root[i], root[j], tip[j], tip[i]], i === 2 ? silver : body, i === 2 ? 0 : paint);
  }
}

// Build the reveal from four strips. The pane sits behind the frame plane.
function windowPanel(mesh, corners, inset, color, paint, detail) {
  const centre = inset.map((_, i) => corners.reduce((sum, p) => sum + p[i], 0) / 4);
  const inner = corners.map(p => p.map((v, i) => v + .12 * (centre[i] - v) + inset[i]));
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    mesh.quad(corners[i], corners[j], inner[j], inner[i], color, paint);
  }
  if (!detail) mesh.quad(...inner, glass);
  else {
    const pane = inner.map(p => p.map((v, i) => v + .043 * (centre[i] - v) + inset[i] * .64));
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      mesh.quad(inner[i], inner[j], pane[j], pane[i], 0x10171c);
    }
    const segments = detail === 2 ? 5 : 3;
    const length = Math.hypot(...inset);
    const lens = inset.map(v => -v / length * (inset[0] ? .019 : .073));
    vehiclePatch(points => mesh.quad(...points, glass), pane, segments, segments,
      (point, u, v) => point.map((p, i) => p + lens[i] * bow(u) * bow(v)));
  }
}

function taxiBoard(mesh, roof, z) {
  mesh.box(0, roof, z, .46, .14, .16, head);
  // T, A, X, I in sign-local metres. Reverse the reading direction at the rear.
  for (const end of [-1, 1]) {
    const p = (x, y) => [end * x, roof + y, z + end * .082];
    const stroke = (x, dx) => mesh.quad(p(x, .02), p(x + .018, .02),
      p(x + dx + .018, .12), p(x + dx, .12), rubber);
    stroke(-.16, 0);
    mesh.quad(p(-.20, .102), p(-.10, .102), p(-.10, .12), p(-.20, .12), rubber);
    stroke(-.086, .032);
    stroke(-.008, -.032);
    mesh.quad(p(-.067, .053), p(-.009, .053), p(-.009, .069), p(-.067, .069), rubber);
    stroke(.027, .081);
    stroke(.108, -.081);
    stroke(.16, 0);
  }
}

// Profile stations run from the nose (-Z) to the tail. Heights are metres,
// eave width and rear roof station are fractions of body half dimensions.
const profiles = {
  hatchback: { sill: .155, cowl: .815, rear: .94, rake: 28, eave: .714, back: .55, fall: .118 },
  saloon:    { sill: .145, cowl: .795, rear: .91, rake: 26, eave: .70, back: .29, fall: .135 },
  estate:    { sill: .165, cowl: .85, rear: .95, rake: 29, eave: .738, back: .66, fall: .075 },
  crossover: { sill: .26, cowl: .965, rear: 1.09, rake: 33, eave: .755, back: .60, fall: .10 },
  van:       { sill: .205, cowl: 1.04, rear: 1.12, rake: 47, eave: .843, back: .756, fall: .045 },
};

function flank(mesh, s, points, color, paint = 0) {
  if (s < 0) points.reverse();
  cheek(mesh, points, color, paint);
}

function cheek(mesh, points, color, paint = 0) {
  if (points.length === 3) mesh.tri(...points, color, paint);
  else mesh.quad(...points, color, paint);
}

function bodyPatch(mesh, s, points, car, height, length, bulge, color = car.body, paint = car.paint) {
  if (!car.detail) return flank(mesh, s, points, color, paint);
  const across = car.detail === 2 ? height + 1 : height;
  const along = car.detail === 2 ? length + 1 : length;
  vehiclePatch(p => flank(mesh, s, p, color, paint), points, across, along,
    ([x,y,z], u,v) => [x + s * bulge * bow(u) * bow(v), y, z]);
}

// Only the lower tread is exposed. The inset arch liner hides the upper
// tread. Keep a ten-sided contact outline and a separate dished alloy face.
function wheel(mesh, s, w, z, r) {
  const ring = (i, x, radius) => {
    const a = i * Math.PI / 5;
    return [s * x, r - radius * Math.cos(a), z + radius * Math.sin(a)];
  };
  const outside = i => ring(i, w * .948, r);
  const inside = i => ring(i, w * .948 - .19, r);
  const rim = i => ring(i * 1.25, w * .948 + .005, r * .645);
  const hub = [s * (w * .948 + .016), r, z];
  for (let i = -3; i < 3; i++) {
    flank(mesh, s, [inside(i), outside(i), outside(i + 1), inside(i + 1)], 0x191b1d);
  }
  // The far wheel is visible under the bumper from low viewing angles.
  flank(mesh, -s, [inside(-2), inside(-1), inside(1), inside(2)].reverse(), 0x191b1d);
  for (let i = 1; i < 9; i++) flank(mesh, s, [outside(0), outside(i + 1), outside(i)], 0x222326);
  for (let i = 0; i < 8; i++) flank(mesh, s, [hub, rim(i + 1), rim(i)], i % 2 ? 0x737a82 : silver);
}

// Each opening has a projecting eyebrow and a recessed, dark return.
// Fan the haunch into the crease without carrying the arc tessellation
// into the windows or the full length of the doors.
function arch(mesh, s, car, left, apex, right) {
  const { w, tyre, body, paint, suv, detail } = car;
  const z = apex.edge[2], radius = tyre + .067;
  if (detail) {
    const count = detail === 2 ? 20 : 12;
    const lip = Array.from({ length: count + 1 }, (_, i) => {
      const t = i / count, angle = (t - .5) * Math.PI;
      return [s * (w + (suv ? .043 : .028) * bow(t)),
        left.foot[1] + (tyre + radius - left.foot[1]) * Math.cos(angle),
        z + (left.foot[2] + (right.foot[2] - left.foot[2]) * t - z) * .11 + radius * Math.sin(angle)];
    });
    lip[0] = left.foot;
    lip[count] = right.foot;
    const top = lip.map((_, i) => {
      const a = i < count / 2 ? left.edge : right.edge, factor = Math.abs(i / count - .5) * 2;
      return apex.edge.map((v, k) => v + (a[k] - v) * factor);
    });
    const span = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
    const panel = lip.map((p,i) => span(p,top[i],.52));
    panel[0] = left.bulge;
    panel[count] = right.bulge;
    for (let i = 0; i < count; i++) {
      for (const [low,high,rings] of [[lip,panel,1],[panel,top,detail]]) {
        const rows = [low[i],high[i],high[i+1],low[i+1]];
        vehiclePatch(p => flank(mesh, s, p, body, paint), rows, rings, 1,
          ([x,y,z],u,v) => [x + s * .016 * bow(u) * bow((i+v)/count),y,z]);
      }
      const inner = p => [s * w * .89, ...p.slice(1)];
      const returnRing = p => span(p,inner(p),.53).map((v,k) => k === 1 ? v - .019 : v);
      const a = lip[i], b = lip[i+1], c = returnRing(a), d = returnRing(b);
      flank(mesh, s, [a,b,d,c], suv ? rubber : body, suv ? 0 : paint);
      flank(mesh, s, [c,d,inner(b),inner(a)], rubber);
      flank(mesh, s, [inner(a),inner(b),[s * w * .89, tyre, z]], 0x111215);
    }
    detailedWheel((points, colour) => cheek(mesh, points, colour), [s * w * .948, tyre, z], s, tyre, .19, detail);
    return;
  }
  const lip = [left.foot];
  for (let i = -2; i <= 2; i++) {
    const angle = i * Math.PI / 6;
    lip.push([s * (w + (suv ? .051 : .034)), tyre + radius * Math.cos(angle), z + radius * Math.sin(angle)]);
  }
  lip.push(right.foot);
  const inner = lip.map(([, y, a]) => [s * w * .91, y, a]);
  const triangle = (...points) => flank(mesh, s, points, body, paint);
  triangle(lip[0], left.bulge, lip[1]);
  triangle(left.bulge, left.edge, lip[1]);
  triangle(lip[1], left.edge, lip[2]);
  triangle(lip[2], left.edge, apex.edge);
  triangle(lip[2], apex.edge, lip[3]);
  triangle(lip[3], apex.edge, lip[4]);
  triangle(lip[4], apex.edge, right.edge);
  triangle(lip[4], right.edge, lip[5]);
  triangle(lip[5], right.edge, right.bulge);
  triangle(lip[5], right.bulge, lip[6]);
  for (let i = 0; i < 6; i++) {
    flank(mesh, s, [lip[i], lip[i + 1], inner[i + 1], inner[i]], rubber);
  }
  for (let i = 1; i < 6; i++) flank(mesh, s, [inner[0], inner[i], inner[i + 1]], 0x111215);
  wheel(mesh, s, w, z, tyre);
}

function shell(mesh, car) {
  const { w, half, tyre, shape, profile, body, paint, suv, detail } = car;
  const { sill, cowl, rear } = profile;
  const a = -half * .61, b = half * (shape === 'van' ? .64 : .61);
  const span = tyre + .092;
  const last = shape === 'saloon' ? 6 : shape === 'van' ? 8 : 7;
  const end = last === 6 ? b : last === 8 ? half - .146 : b + span;
  const belt = z => cowl + (rear - cowl) * (z - a) / (end - a);
  const stations = [
    [-half, cowl - .23, .73], [-half + .145, cowl - .148, .914],
    [a - span, cowl - .082, .983], [a, cowl, 1], [a + span, belt(a + span), 1],
    [b - span, belt(b - span), 1], [b, belt(b), 1],
    [b + span, last === 6 ? rear + .012 : belt(b + span), .99],
    [half - .146, last === 8 ? rear : rear - .018, .937], [half, rear - .113, .77],
  ];
  const section = (s, [z, y, breadth], i) => {
    const x = s * w * breadth;
    const cap = i === 0 || i === 9;
    const shoulder = y - .066;
    return {
      foot: [x * .91, sill + (cap ? .046 : 0), z * (cap ? .974 : 1)],
      bulge: [x * .989, sill + .18, z],
      edge: [x, shoulder, z],
      belt: [i >= 3 && i <= last ? s * w * .90 : x * .917, y, z * (cap ? .966 : 1)],
    };
  };
  const sides = [-1, 1].map(s => stations.map((row, i) => section(s, row, i)));
  for (const [j, s] of [-1, 1].entries()) {
    const rows = sides[j];
    for (let i = 1; i < rows.length; i++) {
      const l = rows[i - 1], r = rows[i];
      bodyPatch(mesh, s, [l.edge, l.belt, r.belt, r.edge], car, 2, 2, .019);
      if ([3, 4, 6, 7].includes(i)) continue;
      const trim = suv || i === 1 || i === 9;
      bodyPatch(mesh, s, [l.foot, l.bulge, r.bulge, r.foot], car, 2, 2, .012, trim ? rubber : body, trim ? 0 : paint);
      bodyPatch(mesh, s, [l.bulge, l.edge, r.edge, r.bulge], car, 2, 3, .020);
    }
    arch(mesh, s, car, rows[2], rows[3], rows[4]);
    arch(mesh, s, car, rows[5], rows[6], rows[7]);
    doors(mesh, s, rows[4], rows[5], car);
  }
  const [left, right] = sides;
  for (const i of [0, 9]) {
    const l = left[i], r = right[i], sign = i === 0 ? -1 : 1;
    flank(mesh, sign, [l.foot, r.foot, r.bulge, l.bulge], rubber);
    flank(mesh, sign, [l.bulge, r.bulge, r.edge, l.edge], body, paint);
    flank(mesh, sign, [l.edge, r.edge, r.belt, l.belt], body, paint);
    fascia(mesh, sign, car, r, right[i - sign]);
  }
  const spine = right.slice(0, 4).map(({ belt: [, y, z] }, i) => [0, y + [0, .026, .022, 0][i], z]);
  for (let i = 0; i < 9; i++) {
    if (i >= 3 && i < last) continue;
    if (i < 3) {
      const hood = index => {
        const [x,y,z] = right[index].belt, centre = spine[index];
        return [[-x,y,z],centre,[x,y,z]];
      };
      const a = hood(i), b = hood(i+1);
      if (!detail) for (let j = 1; j < a.length; j++) mesh.quad(a[j-1],b[j-1],b[j],a[j],body,paint);
      else vehiclePatch(p => mesh.quad(...p,body,paint), [a[0],b[0],b[2],a[2]],detail === 2 ? 4 : 2,detail === 2 ? 14 : 8,
        ([x,y,z],u,v) => {
          const crest = (a[1][1]-a[0][1])*(1-u)+(b[1][1]-b[0][1])*u+.008*bow(u);
          return [x,y+crest*bow(v)**.84,z];
        });
    } else if (detail) vehiclePatch(p => mesh.quad(...p,body,paint),
      [left[i].belt,left[i+1].belt,right[i+1].belt,right[i].belt],3,detail === 2 ? 8 : 4,
      ([x,y,z],u,v) => [x,y+.033*bow(v)*bow(u),z]);
    else mesh.quad(left[i].belt, left[i + 1].belt, right[i + 1].belt, right[i].belt, body, paint);
  }
  return [left, right].map(side => [side[3].belt, side[last].belt]);
}

function doors(mesh, s, a, b, car) {
  const { w, profile, detail } = car;
  for (const fraction of [.025, .57, .975]) {
    const point = key => a[key].map((v, i) => v + (b[key][i] - v) * fraction);
    const middle = point('bulge'), high = point('edge'), low = point('foot');
    for (const [p, q, bulge] of [[low, middle, .012], [middle, high, .020]]) {
      if (!detail) {
        const offset = (v, dz) => [v[0] + s * .0035, v[1], v[2] + dz];
        flank(mesh,s,[offset(p,0),offset(q,0),offset(q,.01),offset(p,.01)],rubber);
        continue;
      }
      const count = 8;
      const offset = (t, dz) => [p[0] + (q[0] - p[0]) * t + s * (.0065 + bulge * bow(t) * bow(fraction)),
        p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t + dz];
      for (let i = 0; i < count; i++) {
        flank(mesh,s,[offset(i/count,0),offset((i+1)/count,0),offset((i+1)/count,.009),offset(i/count,.009)],rubber);
      }
    }
    if (fraction < .1) continue;
    if (detail) {
      const z = high[2] - .111, y = high[1] - .058;
      const emit = (points, color) => flank(mesh, -s, points.map(([u,v,x]) => [s * x,v,u]), color, color === car.body ? car.paint : 0);
      vehicleBevel(emit, [z,y,w+.007],.163,.057,.020,.023,detail,rubber);
      vehicleBevel(emit, [z,y+.004,w+.023],.132,.025,.014,.011,detail,car.body);
      continue;
    }
    const handle = (dz, dy) => [s * (w + .003), high[1] + dy, high[2] + dz];
    flank(mesh, s, [handle(-.185, -.071), handle(-.175, -.045),
      handle(-.035, -.045), handle(-.044, -.071)], rubber);
  }
  mirror(mesh, s, w, profile.cowl, a.edge[2] - .12, car.body, car.paint, detail);
}

function fascia(mesh, sign, car, row, corner) {
  const { half, w, profile, detail, body, paint } = car;
  const z = half + .005, y = row.edge[1];
  const face = (points, color) => mesh.quad(...points.map(([x, h, depth = z]) => [sign * x, h, sign * depth]), color);
  const rectangle = (x1, x2, low, high, color, depth) =>
    face([[x1, low, depth], [x2, low, depth], [x2, high, depth], [x1, high, depth]], color);
  const mid = sign < 0 ? profile.sill + .194 : y - .208;
  if (detail) {
    const trim = sign < 0 ? 0x18202a : 0x292c33;
    const bumper = (x,h,width,height,z0,depth,radius,color) => vehicleBevel(
      (points,tone) => cheek(mesh,points,tone,tone === body ? paint : 0),
      [x,h,sign*z0],width,height,sign*depth,radius,detail,color);
    const inset = (x,h,width,height,depth,rim,inner) => {
      const z0 = half + depth;
      const outline = [[-.5,-.29],[-.46,-.5],[.4,-.5],[.5,-.26],[.5,.27],[.43,.5],[-.41,.5],[-.5,.26]];
      const outer = outline.map(([u,v]) => [x+width*u,h+height*v,z0]);
      const lens = outline.map(([u,v]) => [x+width*u*.85,h+height*v*.67,z0+.008]);
      for (let i = 0; i < outer.length; i++) {
        const j = (i+1)%outer.length;
        face([outer[i],outer[j],lens[j],lens[i]],rim);
      }
      for (let i = 2; i < lens.length; i++) {
        mesh.tri(...[lens[0],lens[i-1],lens[i]].map(([u,v,d]) => [sign*u,v,sign*d]),inner);
      }
    };
    const tail = sign > 0;
    for (const side of [-1,1]) {
      const x = side * w * .489;
      bumper(x,mid-.005,w*.68,.187,half-.053,.124,.082,body);
      inset(x,mid-.068,w*.63,.058,.068,trim,trim);
      const lamp = side * w * .557, h = y - .030;
      inset(lamp,h,w*.347,.107,.033,0x1e2329,tail ? stop : head);
      inset(lamp+side*w*.095,h-.010,w*.096,.031,.042,tail ? stop : head,tail ? 0xe4c3aa : 0xe7a863);
      inset(lamp-side*w*.040,h+.011,w*.151,.034,.045,tail ? stop : head,tail ? 0xff5142 : led);
    }
    // The plate sits behind the surrounding painted bumper, inside a dark recess.
    inset(0,mid,.595,.141,.032,trim,trim);
    rectangle(-.259,.259,mid-.053,mid+.053,0xf1f1e9,half+.043);
    rectangle(-.259,-.218,mid-.053,mid+.053,0x164697,half+.045);
    if (!tail) {
      bumper(0,y-.027,w*.744,.075,half-.015,.046,.033,rubber);
      for (const h of [y-.042,y-.021,y-.005]) rectangle(-w*.32,w*.32,h,h+.006,silver,half+.032);
    }
    return;
  }
  if (sign < 0) {
    face([[-w * .36, y - .087], [w * .36, y - .087], [w * .435, y - .006], [-w * .435, y - .006]], rubber);
    rectangle(-w * .39, w * .39, y - .037, y - .026, silver, z + .002);
  }
  for (const side of [-1, 1]) {
    const lens = [[.399, sign > 0 ? -.109 : -.082], [.73, -.064], [.73, .001], [.436, -.009]];
    if (side < 0) lens.reverse();
    face(lens.map(([x, h]) => [side * w * x, y + h]), sign < 0 ? led : stop);
    const [x, height, depth] = corner.edge;
    const wrap = [[side * w * .73, y - .064], [side * (x + .004), height - .04, Math.abs(depth) + .008],
      [side * (x + .004), height, Math.abs(depth) + .008], [side * w * .73, y + .001]];
    face(side > 0 ? wrap : wrap.reverse(), sign < 0 ? led : stop);
  }
  // White 520 x 110 mm plate with the EU band on the viewer's left.
  rectangle(-.26, .26, mid - .055, mid + .055, 0xf1f1e9, z + .004);
  rectangle(-.26, -.218, mid - .055, mid + .055, 0x164697, z + .006);
}

function greenhouse(mesh, car, feet) {
  const { w, half, roof, profile, top, body, paint, shape, detail } = car;
  const { cowl, rake, eave, fall, back } = profile;
  const van = shape === 'van', hatch = shape === 'hatchback';
  const rise = roof - cowl - (van ? .075 : .135);
  const start = feet[0][0][2] + rise / Math.tan(rake * Math.PI / 180);
  const finish = half * back;
  const lower = hatch ? [0, .498, .813, 1] : [0, van ? .42 : .5, 1];
  const upper = hatch ? [0, .38, .79, 1] : [0, van ? .32 : .48, 1];
  const rails = feet.map(([front, rear], j) => {
    const s = j ? 1 : -1;
    const points = lower.map((t, i) => {
      const u = upper[i], end = u === 0 || u === 1;
      const base = front.map((v, k) => v + (rear[k] - v) * t);
      const height = u === 0 ? cowl + rise : u === 1 ? roof - fall : roof - .043;
      return [base, [s * w * (eave - (end ? .028 : 0)), height, start + (finish - start) * u]];
    });
    for (let i = 1; i < points.length; i++) {
      const panel = [...points[i - 1], ...points[i].slice().reverse()];
      const first = mesh.surfaces.length;
      windowPanel(mesh, s > 0 ? panel : panel.reverse(), [-s * .014, 0, 0], body, paint, detail);
      // The material resolves the van's sliding panel and the compact's
      // rear quarter pane from the existing per-instance body scale.
      const patch = detail ? mesh.surfaces.indexOf(1, first) : mesh.surfaces.length - 6;
      if (van && i === 2) mesh.surfaces.fill(-2, patch);
      if (hatch && i === 3) mesh.surfaces.fill(-3, patch);
    }
    return points;
  });
  const [left, right] = rails;
  const [a, b] = left[0], [c, d] = right[0];
  const [e, f] = left.at(-1), [g, h] = right.at(-1);
  windowPanel(mesh, [a, b, d, c], [0, -.009, .012], body, paint, detail);
  if (van) mesh.quad(g, h, f, e, body, paint);
  else windowPanel(mesh, [g, h, f, e], [0, -.009, -.012], body, paint, detail);

  // The roof curves both ways. Add intermediate bows between pillars,
  // leaving the header and tail edges flush with the glazing.
  const bows = left.map(([, p], i) => [p, right[i][1]]);
  const roofBow = (l, r, lift) => [l, [l[0] * .72, l[1] + lift, l[2]],
    [r[0] * .72, r[1] + lift, r[2]], r];
  const rows = [];
  for (let i = 0; i < bows.length; i++) {
    const [l, r] = bows[i];
    if (i === 1 || i === bows.length - 1) {
      const previous = bows[i - 1];
      const bend = van ? .006 : .021;
      const middle = bows[i].map((p, k) => [
        (p[0] + previous[k][0]) * .5, (p[1] + previous[k][1]) * .5 + bend,
        (p[2] + previous[k][2]) * .5,
      ]);
      rows.push(roofBow(...middle, van ? .024 : .033));
      for (const k of [0, 1]) flank(mesh, k ? 1 : -1,
        [previous[k], middle[k], bows[i][k]], top, paint);
    }
    rows.push(roofBow(l, r, i === 0 || i === bows.length - 1 ? 0 : .043));
  }
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    for (let j = 0; j < 3; j++) {
      const panel = [a[j], b[j], b[j+1], a[j+1]];
      if (!detail) mesh.quad(...panel,top,paint);
      else vehiclePatch(p => mesh.quad(...p,top,paint),panel,detail===2 ? 5 : 2,detail===2 ? 4 : 2,
        ([x,y,z],u,v) => [x,y+.020*bow(u)*bow(v),z]);
    }
  }
  if (car.taxi) taxiBoard(mesh, roof - .013, bows[1][0][2]);
}

export function streetCarGeometry(T, model, lod = 0, detail = 0) {
  if (lod) return createVehicleGeometry(T, model, lod);
  const taxi = model.startsWith('taxi'), shape = taxi ? 'saloon' : model;
  const { width, length, roof, tyre } = CAR_BODIES[shape];
  const body = !taxi ? 0xffffff : model === 'taxiGreen' ? 0x15191a : 0xd9c8a9;
  const car = { shape, profile: profiles[shape], taxi, suv: shape === 'crossover', detail,
    w: width / 2, half: length / 2, roof, tyre, body, paint: Number(!taxi),
    top: model === 'taxiGreen' ? 0x32826c : body };
  const mesh = new Coachwork();
  greenhouse(mesh, car, shell(mesh, car));
  const result = mesh.toGeometry(T, 'aPaint');
  result.setAttribute('aVehicleSurface', new T.Float32BufferAttribute(mesh.surfaces, 1));
  return detail ? smoothVehicleGeometry(T, result) : result;
}
