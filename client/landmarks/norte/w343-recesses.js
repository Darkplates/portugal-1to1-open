import { quad, triangle, rectangle } from './geometry.js';
import { facades } from './wave4-architecture.js';
import { triangulateRings } from '../../ground/polygons.js';
import { wallBase, wallFoot } from './wall-ground.js';
import { improveCap } from './cap-mesh.js';

export const block = (x, z, width, depth) => ({ rings: [rectangle(x, z, width, depth)] });

export function foundedStorey(g, part, material, base, top, decorate, cap, margin, minWidth) {
  return storey(g, part, material, base, top, decorate, cap, margin, minWidth, true);
}

function foundationStations(g, a, b, topA, topB, spare, raisedSill) {
  const samples = g.wallGround.stations(a,b);
  const point = (t,y) => [a[0]+(b[0]-a[0])*t,y,a[2]+(b[2]-a[2])*t];
  const stops = [[0,a[1]],[1,b[1]]];
  // Spend buried underside triangles on bends at terrain changes.
  // The straight decorative sill remains fixed above the support.
  while (spare >= 2 && samples.length > 2) {
    let best, error = .95;
    for (let i=1;i<stops.length;i++) {
      const [l,low] = stops[i-1], [r,high] = stops[i];
      for (const t of samples) {
        if (t<=l+1e-8 || t>=r-1e-8) continue;
        const chord=low+(high-low)*(t-l)/(r-l);
        const [x,,z]=point(t,chord), soil=g.wallGround(x,z);
        if (!Number.isFinite(soil)) continue;
        const ceiling=raisedSill ?? (topA+(topB-topA)*t-.024);
        const y=Math.min(ceiling,soil-g.wallGround.bedDepth);
        const residual=Math.abs(y-chord);
        if (residual>error) { error=residual; best=[i,t,y]; }
      }
    }
    if (!best) break;
    stops.splice(best[0],0,best.slice(1));
    spare-=2;
  }
  return stops.map(([t,y])=>[t,point(t,y)]);
}

// Keep the surveyed perimeter at the corners, plinth and eaves. Retreat the
// wall between them so the outermost moulding stays inside its own edge.
// Each relief starts just behind the backing plane, even the glazing bars.
export function storey(g, part, material, base, top, decorate, cap = material, margin, minWidth = 1.1, founded = false) {
  const foot = (x, z) => founded ? wallFoot(g, x, z, base, top - .24) : base;
  const { points, indices: plan } = triangulateRings(part.rings.map(ring => ring.flat()));
  const indices = founded && g.wallGround ? improveCap(points, plan) : plan;
  const refit = founded && !!g.wallGround;
  const underside = [];
  let spent = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3).map(index => points[index]);
    if (cap) triangle(g, cap, [a[0], top, a[1]], [c[0], top, c[1]], [b[0], top, b[1]]);
    const bottom = [a, b, c].map(([x, z]) => [x, foot(x, z), z]);
    if (refit) underside.push(bottom);
    else triangle(g, material, ...bottom);
  }
  // Courtyard rings run the opposite way, so the same recess points into
  // the masonry on both the street and the court.
  for (const edge of part.rings.flatMap(ring => facades({ rings: [ring] }))) {
    const half = edge.w / 2;
    const at = (u, y, depth = 0) => {
      const [x, z] = edge.at(u, -depth);
      const localY = founded && y === base ? foot(x, z) :
        founded && y === base + .18 ? foot(x, z) + .18 : y;
      return [x, localY, z];
    };
    const face = (a, b, low, high, from = 0, to = from) => {
      // The azulejo texture has four tiles per repeat. Use wall metres
      // so the pattern stays level even on the angled Braga frontage.
      const uvs = (l,r) => material === 'azulejo' ? [[l,low],[r,low],[r,high],[l,high]]
        .map(([u,y]) => [u/.64, y/.64]) : undefined;
      const before = at(a,low,from), after = at(b,low,to);
      const left = at(a,high,from), right = at(b,high,to);
      const bearing = founded && low===base && a!==b && from===0 && to===0;
      const raisedSill = high===base+.18 ? top-.42 : undefined;
      const stops = refit && bearing ? foundationStations(g,before,after,left[1],right[1],underside.length-spent,raisedSill) :
        [[0,before],[1,after]];
      if (stops.length===2) {
        if (bearing) wallBase(g,before,after);
        quad(g,material,before,after,right,left,uvs(a,b));
        return;
      }
      spent += 2*(stops.length-2);
      const sill = (t,p) => {
        const q=left.map((v,i)=>v+(right[i]-v)*t);
        if (raisedSill!==undefined) q[1]=Math.max(q[1],p[1]+.18);
        return q;
      };
      for (let i=1;i<stops.length;i++) {
        const [s,p]=stops[i-1], [t,q]=stops[i];
        if (bearing) wallBase(g,p,q);
        quad(g,material,p,q,sill(t,q),sill(s,p),uvs(a+(b-a)*s,a+(b-a)*t));
      }
    };
    const end = half - (margin ? margin(edge) : .44);
    const depth = .28;
    const panel = (key, u, y, width, height, relief) => {
      const thick = relief + .012;
      edge.box(g, key, u, y, relief - depth - thick / 2, width, height, thick);
    };
    const low = base + .18, high = top - .18;
    if (2 * end < minWidth || !decorate({ edge, width: 2 * end, panel, at, low, high })) {
      face(-half, half, base, top);
      continue;
    }
    face(-half, -end, base, top);
    face(end, half, base, top);
    face(-end, end, base, low);
    face(-end, end, high, top);
    face(-end, -end, low, high, 0, depth);
    face(end, end, low, high, depth, 0);
    face(-end, end, low, high, depth);
    for (const y of [low, high]) {
      const a = y === low ? -end : end;
      quad(g, material, at(a, y), at(-a, y), at(-a, y, depth), at(a, y, depth));
    }
  }
  for (const bottom of underside.slice(spent)) triangle(g,material,...bottom);
}

export function bays(width, count, draw) {
  const pitch = width / count;
  for (let i = 0; i < count; i++) draw((i + .5) * pitch - width / 2, pitch, i);
}

export function light(panel, trim, u, y, w, h, divisions, transom = .72) {
  panel('glass', u, y, w, h, .04);
  if (!divisions) return;
  for (const side of [-1, 1]) panel(trim, u + side * (w / 2 - .055), y, .11, h, .16);
  for (const dy of [0, h - .11]) panel(trim, u, y + dy, w, .11, .19);
  for (let i = 1; i < divisions; i++) panel(trim, u + w * (i / divisions - .5), y, .065, h, .11);
  if (transom) panel(trim, u, y + h * transom, w, .075, .14);
}

// Segmental arch cut into the apparent wall plane. The dark spandrel
// backing and the dressed stone or iron rim share the same sampled curve.
export function archedBay(g, wall, trim, pane, u, y, width, jamb, rise, segments, rim, pointed = false) {
  const { at, panel } = wall;
  panel(pane, u, y, width, jamb, .04);
  for (const side of [-1, 1]) panel(trim, u + side * (width + rim) / 2, y, rim, jamb, .19);
  const spring = y + jamb;
  const arc = (i, extra, depth) => {
    const angle = Math.PI * i / segments;
    const position = Math.cos(angle);
    const lift = pointed ? Math.sqrt(Math.max(0, 1 - Math.abs(position))) : Math.sin(angle);
    return at(u + (width / 2 + extra) * position, spring + (rise + extra) * lift, depth);
  };
  for (let i = 0; i < segments; i++) {
    const a = arc(i, 0, .09), b = arc(i + 1, 0, .09);
    const c = arc(i, rim, .09), d = arc(i + 1, rim, .09);
    triangle(g, pane, at(u, spring, .24), arc(i, 0, .24), arc(i + 1, 0, .24));
    quad(g, trim, a, c, d, b);
    quad(g, trim, a, b, arc(i + 1, 0, .28), arc(i, 0, .28));
    quad(g, trim, d, c, arc(i, rim, .28), arc(i + 1, rim, .28));
  }
}
