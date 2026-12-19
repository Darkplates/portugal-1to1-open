import { damFoot, damSection, damStations, projectDam } from './dam-sites.js';
import { triangulateRings } from '../../ground/polygons.js';
import { prism, quad, triangle } from './geometry.js';

const concrete = 'concrete', asphalt = 'dark', steel = 'damGate', water = 'damWater';
const lerp = (a, b, t) => a + (b - a) * t;

function frame(site, station) {
  const { x, z, nx, nz } = damSection(site, station);
  return (offset, elevation) => [x + nx * offset, elevation - site.groundM, z + nz * offset];
}

function strip(g, material, profiles, reverse = false) {
  for (let i = 1; i < profiles.length; i++) {
    const [a, b] = profiles[i - 1], [c, d] = profiles[i];
    if (reverse) quad(g, material, a, c, d, b);
    else quad(g, material, a, b, d, c);
  }
}

function beam(g, material, a, b, base, height, width, datum) {
  const yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]);
  g.box(material, (a[0] + b[0]) / 2, base - datum, (a[1] + b[1]) / 2,
    Math.hypot(b[0] - a[0], b[1] - a[1]), height, width, yaw);
}

function deck(g, site, stations, tier) {
  const { crest, halfWidth, groundM } = site;
  const sections = stations.map(s => frame(site, s));
  strip(g, asphalt, sections.map(p => [p(-halfWidth, crest), p(halfWidth, crest)]));
  for (const sign of [-1, 1]) {
    const edge = sign * halfWidth, inner = sign * (halfWidth - .28);
    strip(g, concrete, sections.map(p => [p(edge, crest - 1.1), p(edge, crest + .86)]), sign > 0);
    strip(g, concrete, sections.map(p => [p(inner, crest), p(inner, crest + .86)]), sign < 0);
    strip(g, concrete, sections.map(p => [p(Math.min(edge, inner), crest + .86), p(Math.max(edge, inner), crest + .86)]));
  }
  strip(g, concrete, sections.map(p => [p(-halfWidth, crest - 1.1), p(halfWidth, crest - 1.1)]), true);
  if (tier === 2 || site.width < 6.2) return;
  for (let station = 8; station < site.length - 4; station += tier === 0 ? 13 : 26) {
    const a = damSection(site, station), b = damSection(site, station + 2.8);
    beam(g, concrete, [a.x, a.z], [b.x, b.z], crest + .01, .012, .12, groundM);
  }
}

function closeEnds(g, profiles, material = concrete) {
  const [a, b, c, d] = profiles[0], [e, f, h, i] = profiles.at(-1);
  quad(g, material, a, b, c, d);
  quad(g, material, e, i, h, f);
}

// Each profile runs counterclockwise in the downstream/elevation plane.
function volume(g, profiles, material = concrete, cap = true) {
  for (let j = 0; j < profiles[0].length; j++) {
    const next = (j + 1) % profiles[0].length;
    strip(g, material, profiles.map(p => [p[j], p[next]]), true);
  }
  if (cap) closeEnds(g, profiles, material);
}

function gateOpening(site, centre, i) {
  const neighbours = [site.gates[i - 1], site.gates[i + 1]].filter(Number.isFinite);
  const space = Math.min(...neighbours.map(other => Math.abs(centre - other)));
  const half = Math.min(site.gateWidth / 2, (space - 2.15) / 2);
  return [centre - half, centre + half];
}

function gate(g, site, a, b, tier) {
  const bottom = site.gateBottom, top = Math.min(site.crest - 2.2, Math.max(site.upstream + 1.2, bottom + 12.5));
  const rowCount = site.gateStyle === 'wagon' ? 2 : [6, 4, 2][tier];
  const profiles = [frame(site, a + .17), frame(site, b - .17)];
  const point = (p, t) => p(site.gateStyle === 'wagon' ? 2 : -1.65 + 3.8 * (1 - (2 * t - 1) ** 2),
    lerp(bottom, top, t));
  for (let row = 1; row <= rowCount; row++) {
    const low = (row - 1) / rowCount, high = row / rowCount;
    strip(g, steel, profiles.map(p => [point(p, low), point(p, high)]), true);
    strip(g, steel, profiles.map(p => [point(p, low).map((v, i) => i === 2 ? v - .11 : v),
      point(p, high).map((v, i) => i === 2 ? v - .11 : v)]));
  }
  if (tier === 2) return;
  for (const t of tier === 0 ? [.17, .49, .81] : [.49]) {
    const [p, q] = profiles.map(at => point(at, t));
    beam(g, steel, [p[0], p[2]], [q[0], q[2]],
      p[1] + site.groundM - .25, .48, .55, site.groundM);
  }
  if (tier === 0 && site.gateStyle !== 'wagon') for (const station of [a + 1, b - 1]) {
    const point = frame(site, station);
    strip(g, steel, [point(1.7, bottom + 2.7), point(6, top - 1.4)].map(([x, y, z]) =>
      [[x - .26, y, z], [x + .26, y, z]]), true);
  }
}

function barrage(g, site, stations, openings, tier) {
  const { lock, crest, halfWidth } = site;
  const gap = lock?.gap;
  const wall = (s, top) => {
    const floor = damFoot(site, s);
    const p = frame(site, s);
    return [p(-halfWidth - 3.4, floor), p(halfWidth + 9.2, floor),
      p(halfWidth + 1.6, Math.max(top, floor + .04)), p(-halfWidth, Math.max(top, floor + .04))];
  };
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i - 1], b = stations[i], mid = (a + b) / 2;
    if (gap && mid > gap[0] && mid < gap[1]) continue;
    const open = openings.some(([lo, hi]) => mid > lo && mid < hi);
    const top = open ? site.gateBottom + .12 : crest - 1.1;
    volume(g, [wall(a, top), wall(b, top)], concrete, false);
  }
  for (const station of [0, site.length, ...(gap ?? [])]) {
    const [a, b, c, d] = wall(station, crest - 1.1);
    if (station === 0 || station === gap?.[1]) quad(g, concrete, a, b, c, d);
    else quad(g, concrete, a, d, c, b);
  }
  for (const [a, b] of openings) {
    gate(g, site, a, b, tier);
    // Close the exposed sides of the tall concrete piers at the spillway openings.
    const face = (station, reverse) => {
      const p = frame(site, station);
      const corners = [p(-halfWidth, site.gateBottom), p(halfWidth + 2, site.gateBottom),
        p(halfWidth + 1.6, crest - 1.1), p(-halfWidth, crest - 1.1)];
      quad(g, concrete, ...(reverse ? corners.reverse() : corners));
    };
    face(a, true);
    face(b, false);
  }
}

function lockChamber(g, site, tier) {
  const { lock, tail, crest, groundM } = site;
  const { x, z, dx, dz, span, width } = lock;
  const at = (u, v) => [x + dx * v + dz * u, z + dz * v - dx * u];
  const wallHeight = Math.min(crest - .8, tail + site.lockFall + 5);
  const half = span / 2, edge = width / 2;
  const [nw, ne, sw, se] = [at(-edge, -half), at(edge, -half), at(-edge, half), at(edge, half)];
  for (const sign of [-1, 1]) {
    beam(g, concrete, at(sign * (edge + 1), -half), at(sign * (edge + 1), half + 9),
      tail - 3, wallHeight - tail + 3, 2, groundM);
    beam(g, concrete, at(sign * (edge + 3.4), -half - 7), at(sign * (edge + 1), -half),
      tail - 3, Math.min(7.5, wallHeight - tail + 3), 1.6, groundM);
    if (tier !== 2) beam(g, steel, at(sign * (edge + 1), -half), at(sign * (edge + 1), half),
      wallHeight, .52, .19, groundM);
  }
  const level = tail + .11 - groundM;
  quad(g, water, [nw[0], level, nw[1]], [sw[0], level, sw[1]],
    [se[0], level, se[1]], [ne[0], level, ne[1]]);
  for (const v of [-half, half]) {
    const [a, b, c] = [at(-edge, v), at(0, v - 1.8), at(edge, v)];
    for (const [from, to] of [[a, b], [b, c]]) {
      const top = v < 0 ? wallHeight - 1.5 : Math.min(wallHeight, tail + site.lockFall + 1.7);
      beam(g, steel, from, to, tail - 1.5, top - tail + 1.5, .82, groundM);
      if (tier === 0) for (let h = tail + 2; h < top; h += 3.1) {
        beam(g, steel, from, to, h, .44, 1.13, groundM);
      }
    }
  }
  const tower = at(edge + 3.6, -half + 5);
  g.box(concrete, tower[0], wallHeight - groundM, tower[1], 5.2, 5.3, 4.8);
  g.box(steel, tower[0], wallHeight + 4.0 - groundM, tower[1] + 2.4, 3.12, .98, .16);
}

function faceOffset(site, s, t, sign) {
  const [left, right] = site.arch, wing = s < left - .001 || s > right + .001;
  const depth = 1 - t;
  const factor = Math.min(1, (s - left) / 28, (right - s) / 28);
  const toe = wing ? 24 : (sign === 1 ? 14 : 8) * (site.archRange ? .5 + .5 * Math.max(0, factor) : 1);
  return sign * (site.halfWidth + toe * depth ** (wing ? 1 : 1.65)) +
    Math.max(0, factor) * 7 * t * depth;
}

function arch(g, site, stations, tier) {
  const { crest } = site;
  const rows = site.archRange ? [6, 4, 2][tier] : [9, 5, 2][tier];
  const sample = (p, s, sign, t) => p(faceOffset(site, s, t, sign), lerp(damFoot(site, s), crest - .48, t));
  const shape = stations.map(s => [s, frame(site, s)]);
  for (const sign of [-1, 1]) {
    const positions = [], uvs = [], indices = [];
    for (let i = 0; i < shape.length; i++) {
      const [s, p] = shape[i];
      for (let j = 0; j <= rows; j++) {
        const point = sample(p, s, sign, j / rows);
        positions.push(...point);
        uvs.push(s / 12, (point[1] + site.groundM) / 12);
        if (!i || !j) continue;
        const d = i * (rows + 1) + j, c = d - 1, b = d - rows - 1, a = b - 1;
        if (sign > 0) indices.push(a, c, d, a, d, b);
        else indices.push(a, d, c, a, b, d);
      }
    }
    const { THREE } = g;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    g.mesh(concrete, geometry).name = sign > 0 ? 'Downstream arch' : 'Upstream arch';
  }
  closeEnds(g, [shape[0], shape.at(-1)].map(([s, p]) => [
    sample(p, s, -1, 0), sample(p, s, 1, 0), sample(p, s, 1, 1), sample(p, s, -1, 1),
  ]));
  if (site.archRange) {
    // The asymmetric arch sits between visible concrete transitions to the
    // two gravity wings. Preserve their silhouette in the far tier.
    for (const s of site.archRange) {
      const w = tier === 2 ? 11 : 9;
      const pair = [s - w / 2, s + w / 2].map(at => {
        const p = frame(site, at), floor = damFoot(site, at);
        return [p(site.halfWidth - 1, floor), p(site.halfWidth + 27, floor),
          p(site.halfWidth + 4.8, crest - 2), p(site.halfWidth - 1, crest - 2)];
      });
      volume(g, pair);
    }
  }
}

function spillways(g, site, tier) {
  if (site.faceChutes) {
    faceChutes(g, site, tier);
    return;
  }
  const ref = [0, 0, 0];
  for (const { at: [x, z], count } of site.spillways ?? []) {
    const [station, offset, distance] = projectDam(site, x, z, ref);
    const remote = distance > 36 ** 2;
    const { nx, nz } = damSection(site, Math.min(site.length, Math.max(0, station)));
    const yaw = Math.atan2(nx, nz), width = count > 1 ? 10 : site.archRange ? 7 : 8.7;
    const sill = site.spillSill ?? site.crest - (site.archRange ? 20 : 6);
    const run = remote ? 16 : 17;
    const chute = (u, v, h) => [x + nz * u + nx * v, h - site.groundM, z - nx * u + nz * v];
    const stages = remote ? [[-run, sill], [run, sill - 2]] :
      [[-5, sill], [0, sill - 1.4], [run, Math.max(site.tail + 8, sill - 26)]];
    const half = count * width / 2;
    strip(g, concrete, stages.map(([v, h]) => [chute(half, v, h), chute(-half, v, h)]));
    for (let i = 0; i <= count; i++) {
      const u = -half + i * width;
      const [px, , pz] = chute(u, 1, sill);
      g.box(concrete, px, sill - site.groundM - 1.5, pz, 1.05, 7.4, 10.5, yaw);
      if (i === count) continue;
      const [gx, , gz] = chute(u + width / 2, -.8, sill);
      g.box(steel, gx, sill - site.groundM, gz, width - .9, site.crest - sill - .45, .72, yaw);
      if (tier !== 2 && offset > -60) {
        g.box(concrete, gx, site.crest - site.groundM + .22, gz, width, .75, 2.65, yaw);
      }
    }
  }
}

// The original Caniçada outlets are in the arch. Seat each channel back
// into the concrete and flare it downstream as it descends. The separate
// supplementary tunnel spillway is outside these four mapped outlets.
function faceChutes(g, site, tier) {
  const { width, drop } = site.faceChutes;
  const y0 = site.spillSill;
  const samples = [[0,.12,.32,.6,1],[0,.2,.49,1],[0,.66,1]][tier];
  for (const { at: [x,z] } of site.spillways) {
    const [centre] = projectDam(site,x,z,[0,0,0]);
    const station = u => centre + width*u;
    const at = (u, t, depth, rise = 0) => {
      const s = station(u);
      const y = y0 - drop*t;
      const foot = damFoot(site,s);
      const profile = (y-foot)/(site.crest-.48-foot);
      return frame(site,s)(faceOffset(site,s,profile,1)+depth,y+rise);
    };
    const out = t => .65 + 3.35*t*t;
    const bed = samples.map(t => [at(.42,t,out(t)),at(-.42,t,out(t))]);
    strip(g,concrete,bed);
    for (const sign of [-1,1]) {
      const profile = t => [
        at(sign*.42,t,out(t)),
        at(sign*.42,t,out(t),1.25),
        at(sign*.5,t,out(t),1.25),
        at(sign*.5,t,-.85,1.25),
      ];
      const side = samples.map(profile);
      for (let i=1;i<side.length;i++) {
        const [a,b] = [side[i-1],side[i]];
        for (const [j,k] of [[0,1],[1,2],[2,3]]) {
          const face = [a[j],a[k],b[k],b[j]];
          quad(g,concrete,...(sign>0 ? face.reverse() : face));
        }
      }
      for (const t of [0,1]) {
        const p = profile(t);
        const inner = at(sign*.42,t,-.85);
        const face=[p[0],p[1],p[2],inner], corner=[p[2],p[3],inner];
        if ((sign>0) === (t===1)) { face.reverse(); corner.reverse(); }
        quad(g,concrete,...face);
        triangle(g,concrete,...corner);
      }
    }
    const [left,right] = [at(-.42,0,.56),at(.42,0,.56)];
    beam(g,steel,[left[0],left[2]],[right[0],right[2]],y0,4.52,.46,site.groundM);
    if (tier<2) {
      const [a,b] = [at(-.46,0,.41,4.54),at(.46,0,.41,4.54)];
      beam(g,concrete,[a[0],a[2]],[b[0],b[2]],a[1]+site.groundM,.44,.77,site.groundM);
    }
  }
}

function plantFacade(g, site, tier) {
  const {plant,plantHeight,plantFacade:design,groundM} = site;
  const low = plant.floor - groundM, top = low + plantHeight, eave = top - design.roofRise;
  const ring = plant.ring.filter(([x,z],i) =>
    i === 0 || Math.hypot(x-plant.ring[i-1][0],z-plant.ring[i-1][1]) > .01);
  if (Math.hypot(ring[0][0]-ring.at(-1)[0],ring[0][1]-ring.at(-1)[1]) < .01) ring.pop();
  const signedArea = ring.reduce((sum,[x,z],i) => {
    const [a,b] = ring[(i+1)%ring.length];
    return sum + x*b-a*z;
  },0);
  const axis = Math.sign(signedArea);
  const edges = ring.map(([x,z],i) => {
    const [a,b] = ring[(i+1)%ring.length];
    const w = Math.hypot(a-x,b-z), dx = (a-x)/w, dz = (b-z)/w;
    const at = (u,h,inset=0) => [x+u*dx-axis*dz*inset,h,z+u*dz+axis*dx*inset];
    const trial = at(w/2,0,-6);
    const [,offset] = projectDam(site,trial[0],trial[2],[0,0,0]);
    const centre = at(w/2,0);
    const [,mid] = projectDam(site,centre[0],centre[2],[0,0,0]);
    return {i,w,at,offset,facesRiver:offset-mid>3};
  });
  const ranked = edges.filter(e=>e.w>10).sort((a,b)=>b.w-a.w || a.i-b.i);
  const intakes = [...ranked].sort((a,b)=>a.offset-b.offset).find(e=>e.w>15);
  const downstream = ranked.find(edge=>edge.facesRiver);
  const facades = downstream ? [downstream,...ranked.filter(edge=>edge!==downstream)] : ranked;
  const glazed = new Set(facades.slice(0,tier===2 ? 2 : 3).map(e=>e.i));
  const cx = ring.reduce((sum,p)=>sum+p[0],0)/ring.length;
  const cz = ring.reduce((sum,p)=>sum+p[1],0)/ring.length;
  const roof = ring.map(([x,z])=>[lerp(cx,x,.9),lerp(cz,z,.9)]);
  const caps = (points,y,upper) => {
    const mesh = triangulateRings([points.flat()]);
    for (let i=0;i<mesh.indices.length;i+=3) {
      const face=mesh.indices.slice(i,i+3).map(index=>[mesh.points[index][0],y,mesh.points[index][1]]);
      triangle(g,concrete,...(upper ? face.reverse() : face));
    }
  };
  caps(ring,low,false);
  caps(roof,top,true);
  const ref = p => [p[0],top,p[1]];
  for (const edge of edges) {
    const {at,w,i} = edge;
    const panel = (a,b,y,z,inset=0,material=concrete) => {
      if (b-a<.02 || z-y<.02) return;
      const face=[at(a,y,inset),at(b,y,inset),at(b,z,inset),at(a,z,inset)];
      const uv=[[a/4,y/4],[b/4,y/4],[b/4,z/4],[a/4,z/4]];
      if (axis>0) { face.reverse(); uv.reverse(); }
      quad(g,material,...face,uv);
    };
    const rim=[at(0,eave),at(w,eave),ref(roof[(i+1)%ring.length]),ref(roof[i])];
    quad(g,concrete,...(axis<0 ? rim : rim.reverse()));
    // Both the glazing and screened lower bays sit behind the plinth face.
    const recess = (a,b,y,z,shade) => {
      const d = .66;
      panel(a,b,y,z,d,shade);
      const reveal = (...face) => quad(g,concrete,...(axis<0 ? face.reverse() : face));
      reveal(at(a,y),at(a,z),at(a,z,d),at(a,y,d));
      reveal(at(b,y,d),at(b,z,d),at(b,z),at(b,y));
      reveal(at(a,y,d),at(b,y,d),at(b,y),at(a,y));
      reveal(at(a,z),at(b,z),at(b,z,d),at(a,z,d));
    };
    const row = (y,z,count,share,shade) => {
      const pitch=w/count, margin=pitch*(1-share)/2;
      panel(0,margin,y,z);
      for (let j=0;j<count;j++) {
        const a=j*pitch+margin,b=(j+1)*pitch-margin;
        recess(a,b,y,z,shade);
        panel(b,Math.min(w,b+2*margin),y,z);
      }
    };
    let base=low;
    if (intakes?.i===i) {
      const y=low+plantHeight*.10,z=low+plantHeight*.34;
      panel(0,w,low,y);
      row(y,z,tier===2?1:3,.66,steel);
      base=z;
    }
    if (glazed.has(i)) {
      const y=low+plantHeight*design.sill,z=low+plantHeight*design.head;
      panel(0,w,base,y);
      row(y,z,tier===2?1:Math.min(tier===0?5:3,Math.max(1,Math.round(w/design.windowPitch))),.72,steel);
      base=z;
    }
    panel(0,w,base,eave);
  }
}

function crane(g, site, opening, tier) {
  // The travelling gantry bears on the pier heads, beyond the road edge.
  const [a,b] = opening, offset = site.halfWidth+.86;
  const floor = site.crest-1.11, top = floor+4.4;
  const at = (s,y,d=offset) => frame(site,s)(d,y);
  const ends = [a-.67,b+.67];
  for (const s of ends) {
    const [x,y,z] = at(s,floor);
    g.box(steel,x,y,z,.62,4.4,.7);
    if (tier===0) g.box(steel,x,y,z,1.34,.48,1.16);
  }
  const [p,q] = ends.map(s=>at(s,top));
  beam(g,steel,[p[0],p[2]],[q[0],q[2]],top-1.02,1.02,.76,site.groundM);
  if (tier<2) {
    const [x,y,z] = at(lerp(a,b,.38),top-.38);
    g.box(steel,x,y,z,2.1,1.07,1.19);
  }
}

function powerhouse(g, site, tier) {
  if (site.plantFacade) {
    plantFacade(g,site,tier);
    return;
  }
  const { plant: { ring, floor }, plantHeight: height, groundM } = site;
  const roof = floor + height;
  prism(g, concrete, [ring], floor - groundM, roof - groundM);
  const [a, b] = ring.map((point, i) => [point, ring[(i + 1) % ring.length]])
    .reduce((best, edge) => Math.hypot(edge[0][0] - edge[1][0], edge[0][1] - edge[1][1]) >
      Math.hypot(best[0][0] - best[1][0], best[0][1] - best[1][1]) ? edge : best);
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length;
  const count = tier === 2 ? 2 : Math.max(3, Math.ceil(length / (tier === 0 ? 8 : 15)));
  for (let i = 0; i < count; i++) {
    const t = (i + .5) / count;
    g.box(steel, lerp(a[0], b[0], t) - dz * .07, roof - groundM - height * .38,
      lerp(a[1], b[1], t) + dx * .07, length / count * .65, height * .19, .23, -Math.atan2(dz, dx));
  }
}

export function buildDam(g, site, _record, tier) {
  const openings = site.gates?.map((centre, i) => gateOpening(site, centre, i));
  const step = (site.archRange ? [14, 26, 48] : [7, 17, 38])[tier];
  const stations = damStations(site, step * [1.35, 1.15, 1, .84][g.detail],
    [site.valley, ...site.arch, ...(openings?.flat() ?? []), ...(site.lock?.gap ?? [])]);
  if (openings) {
    barrage(g, site, stations, openings, tier);
    lockChamber(g, site, tier);
    if (site.plantFacade) crane(g,site,openings[site.plantFacade.craneGate],tier);
  } else {
    arch(g, site, stations, tier);
    spillways(g, site, tier);
  }
  deck(g, site, stations, tier);
  powerhouse(g, site, tier);
}
