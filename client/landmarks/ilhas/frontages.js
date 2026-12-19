import { fortFootings } from './rampart-surveys.js';
import { frieze } from './inscriptions.js';
import { footingPanel, rebaseFooting } from './fort-footings.js';
import { edgeFrame } from './civic.js';
import { emit, footprint } from './mesh.js';
import { roof } from '../sul/wave4-geometry.js';

// Face indices refer to the unmodified outer ring, in survey order.
// Split faces stay split even when adjacent segments look collinear.
export const elevations = {
  'forte-de-sao-bras': { kind: 'fort', front: [21], wall: 'basalt', stone: 'white', rise: 2.15 },
  'hotel-monte-palace-sete-cidades': { kind: 'hotel', front: [2], wall: 'ruin', stone: 'concrete', rise: 0 },
  'quinta-vigia': { kind: 'quinta', front: [4], wall: 'accent', stone: 'white', rise: 2.8 },
  'mercado-da-graca': { kind: 'market', front: [11], wall: 'white', stone: 'trim', rise: 2.86 },
  'palacio-de-santana': { kind: 'palace', front: [5, 6], wall: 'accent', stone: 'white', rise: 2.7 },
  'teatro-baltazar-dias': { kind: 'theatre', front: [10, 11], wall: 'white', stone: 'trim', rise: 2.88 },
};

// All relief is negative. The surface tessellation replaces the wall at
// each opening, including its reveal, so no overlay or polygon offset is needed.
// Guarita and Madalena have a surveyed vertex in the middle of the
// entrance. Split any spanning panel there before mapping it to the two
// wall planes. Their depth direction is shared so the reveal stays shut.
function splitPanel(points, side) {
  const panel = [];
  for (let i=0; i<points.length; i++) {
    const [x,y,z=0] = points[i], [u,v,w=0] = points[(i+1)%points.length];
    if (side*x>=0) panel.push(points[i]);
    if (x*u<0) {
      const t = x/(x-u);
      panel.push([0,y+t*(v-y),z+t*(w-z)]);
    }
  }
  return panel;
}

function masonry(g, dark = 'dark', wall = 'white') {
  const buffers = new Map();
  function face(frame) {
    let arrises;
    function polygon(material, points) {
      if (material==='dark') material = dark;
      if (material==='white') material = wall;
      if (!buffers.has(material)) buffers.set(material, { positions: [], uvs: [] });
      const buffer = buffers.get(material);
      const { positions, uvs } = buffer;
      if (frame.w >= 1.65 && g.materials?.[material]?.userData?.islandCoursedStone) {
        arrises ??= frame.arrises?.();
        if (arrises?.some(Boolean) && !buffer.corners)
          buffer.corners = new Array(uvs.length).fill(100);
      }
      for (const [x, y, depth = 0] of points) {
        positions.push(...frame.at(x, y, -depth));
        uvs.push(x / 4, y / 4);
        buffer.corners?.push(arrises?.[0] ? x + frame.w/2 : 100, arrises?.[1] ? frame.w/2 - x : 100);
      }
    }
    function panelFace(m,panel) {
      if (frame.split) {
        // A semicircle's midpoint can differ from zero by a few ulps.
        // Snap before clipping to avoid slivers that collapse in Float32.
        panel = panel.map(p=>Math.abs(p[0])<1e-8 ? [0,p[1],p[2]] : p);
        if (panel.some(p=>p[0]<0) && panel.some(p=>p[0]>0)) {
          for (const sign of [-1,1]) {
            const cut = splitPanel(panel,sign);
            for (let i=2; i<cut.length; i++) polygon(m,[cut[0],cut[i-1],cut[i]]);
          }
          return;
        }
      }
      const [a,b,c,d] = panel;
      polygon(m, d ? [a,b,c,a,c,d] : panel);
    }
    const triangle = (m,a,b,c) => panelFace(m,[a,b,c]);
    const quad = (m,a,b,c,d) => panelFace(m,[a,b,c,d]);
    function rect(m, l, r, bottom, top, z = 0) {
      if (r - l > 1e-5 && top - bottom > 1e-5) {
        quad(m, [l, bottom, z], [r, bottom, z], [r, top, z], [l, top, z]);
      }
    }
    return { quad, rect, triangle };
  }
  return { face, finish() {
    for (const [material, { positions, uvs, corners }] of buffers) {
      const mesh = emit(g, material, positions, uvs);
      if (corners) mesh.geometry.setAttribute('islandStoneCorner', new g.THREE.Float32BufferAttribute(corners, 2));
    }
  } };
}

function pane({ rect, quad }, l, r, y, h, z, stone, divided, door, arched = false) {
  if (z) {
    const jamb = arched ? h+.09 : h;
    quad(stone, [l,y], [l,y,z], [l,jamb,z], [l,jamb]);
    quad(stone, [r,y,z], [r,y], [r,jamb], [r,jamb,z]);
    quad(stone, [l,y], [r,y], [r,y,z], [l,y,z]);
    if (!arched) quad(stone, [l,h,z], [r,h,z], [r,h], [l,h]);
  }
  if (!divided) return rect('dark', l, r, y, h, z);
  const mid = (l + r) / 2, transom = y + (h - y) * (door ? .76 : .57);
  rect(stone, l, r, transom, transom + .085, z);
  rect(stone, mid - .045, mid + .045, y, transom, z);
  rect('dark', l, mid - .045, y, transom, z);
  rect('dark', mid + .045, r, y, transom, z);
  rect('dark', l, r, transom + .085, h, z);
}

// The fanlight, voussoirs and wall above share the same sampled curve.
function fanlight({ quad }, x, y, radius, rise, top, surround, wall, depth, sections) {
  for (let i = 0; i < sections; i++) {
    const t = i * Math.PI / sections, u = (i + 1) * Math.PI / sections;
    const a = x - radius * Math.cos(t), b = x - radius * Math.cos(u);
    const p = y + rise * Math.sin(t), q = y + rise * Math.sin(u);
    const sill = y - .09;
    quad('dark', [a,sill,depth], [b,sill,depth], [b,q,depth], [a,p,depth]);
    if (depth) quad(surround, [a,p,depth], [b,q,depth], [b,q], [a,p]);
    quad(surround, [a,p], [b,q], [b,q+.24], [a,p+.24]);
    quad(wall, [a,p+.24], [b,q+.24], [b,top], [a,top]);
  }
}

export { masonry, pane, bay, frieze, buildPart };

function bay(face, design, l, r, bottom, top, door, ornate, fine, arched) {
  const { wall, stone, kind } = design, { rect } = face;
  const x = (l + r) / 2, w = r - l, h = top - bottom;
  const half = Math.min(w * (door ? .33 : .245), door ? 2 : 1.12);
  const trim = Math.min(.22, w * .06);
  const y = bottom + (door ? .04 : h * .21);
  const head = bottom + h * (arched ? .62 : .82);
  const a = x - half, b = x + half;
  const depth = ornate ? (door ? .34 : .18) : 0;
  if (!ornate && !arched) {
    rect(wall, l, a, bottom, top);
    rect(wall, b, r, bottom, top);
    rect(stone, a, b, bottom, y);
    rect('dark', a, b, y, head);
    rect(wall, a, b, head, top);
    return;
  }
  const sill = Math.max(bottom, y - .15);
  for (const [u, v] of [[l, a-trim], [b+trim, r]]) {
    if (fine && kind === 'quinta' && !door) {
      const slat = (head-y) / 8;
      rect(wall, u, v, bottom, y);
      rect(wall, u, v, head, top);
      for (let j = 0; j < 8; j++) {
        rect(j % 2 ? 'dark' : stone, u, v, y+j*slat, y+(j+1)*slat);
      }
    } else rect(wall, u, v, bottom, top);
  }
  if (fine && !door && (kind === 'palace' || kind === 'theatre')) {
    const step = (b-a+2*trim) / 13;
    for (let i = 0; i < 13; i++) {
      rect(i % 2 ? wall : stone, a-trim+i*step, a-trim+(i+1)*step, bottom, sill);
    }
  } else rect(wall, a-trim, b+trim, bottom, sill);
  rect(stone, a-trim, b+trim, sill, y);
  rect(stone, a-trim, a, y, head+.24);
  rect(stone, b, b+trim, y, head+.24);
  rect(wall, a-trim, a, head+.24, top);
  rect(wall, b, b+trim, head+.24, top);
  pane(face, a, b, y, head, depth, stone, fine, door, arched);
  if (arched) {
    fanlight(face, x, head+.09, half, Math.min(half, h*.24), top, stone, wall, depth, fine ? 10 : 5);
  } else {
    rect(stone, a, b, head, head+.24);
    if (kind === 'palace' && fine) {
      const peak = head + .24 + (top-head-.24)*.68;
      for (const [u,v,p,q] of [[a,x,head+.24,peak], [x,b,peak,head+.24]]) {
        face.quad(stone, [u,p], [v,q], [v,q+.12], [u,p+.12]);
        face.quad(wall, [u,p+.12], [v,q+.12], [v,top], [u,top]);
      }
      face.triangle(wall, [a,head+.24], [b,head+.24], [x,peak]);
    } else rect(wall, a, b, head+.24, top);
  }
}

function hotel(face, width, eave, tier, fine, entrance, joined=false) {
  const { rect } = face, left = -width/2, right = width/2;
  if (tier === 2 || width < 2.5) {
    if(!joined) rect('ruin', left, right, 0, eave-.6);
    rect('concrete', left, right, eave-.6, eave);
    return;
  }
  const count = tier === 1 ? 1 : Math.max(1, Math.round(width / 4.75));
  for (let row = 0; row < 5; row++) {
    const y = eave * row / 5, h = eave * (row+1) / 5;
    const sill = y + (row ? .87 : .23);
    const arcade = entrance && tier === 0 && row < 2;
    if (!arcade) {
      if(!joined || row) rect('ruin', left, right, y, sill);
      rect('concrete', left, right, h-.42, h);
    }
    for (let i = 0; i < count; i++) {
      const l = left + width*i/count, r = left + width*(i+1)/count;
      // Double-height entrance between the central piers on the road side.
      const lobby = entrance && tier === 0 && Math.abs(i-(count-1)/2) < 1.6;
      const pier = lobby ? .56 : (i + row) % 4 === 1 ? .35 : .21;
      if (arcade && lobby) {
        if (row === 1) continue;
        const lintel = 2*eave/5 - .65;
        rect('concrete', l, l+pier, 0, lintel);
        rect('concrete', l, r, lintel, 2*eave/5);
        pane(face, l+pier, r, 0, lintel, .96, 'ruin', false, true);
        continue;
      }
      if (arcade) {
        rect('ruin', l, r, y, sill);
        rect('concrete', l, r, h-.42, h);
      }
      rect('concrete', l, l+pier, sill, h-.42);
      const end = i === count-1 ? r-.16 : r;
      rect('ruin', end, r, sill, h-.42);
      pane(face, l+pier, end, sill, h-.42, fine ? .48 : 0, 'ruin', false, false);
    }
  }
}

function fort(face, width, gate, courtyard, tier, fine) {
  const { rect } = face, l = -width/2, r = width/2;
  rect('basalt', l, r, 0, .28);
  if (gate) {
    rect('basalt', l, -3.2, .28, 7.55);
    rect('basalt', 3.2, r, .28, 7.55);
    bay(face, elevations['forte-de-sao-bras'], -3.2, 3.2, .28, 7.55, true, true, tier === 0, true);
  } else if (courtyard && tier !== 2) {
    const n = Math.floor(width / 5);
    for (let i = 0; i < n; i++) {
      bay(face, elevations['forte-de-sao-bras'], l+width*i/n, l+width*(i+1)/n,
        .28, 7.55, i === Math.floor(n/2), tier === 0, false, false);
    }
  } else if (width > 12 && tier === 0) {
    // Recesses cut into the upper wall. No freestanding detail outside the trace.
    const n = Math.floor(width / (fine ? 7 : 12));
    rect('basalt', l, r, .28, 5.85);
    rect('basalt', l, r, 6.56, 7.55);
    for (let i = 0; i < n; i++) {
      const a = l + i*width/n, b = l + (i+1)*width/n;
      const x = (a+b)/2;
      rect('basalt', a, x-.19, 5.85, 6.56);
      rect('basalt', x+.19, b, 5.85, 6.56);
      pane(face, x-.19, x+.19, 5.85, 6.56, .26, 'basalt', false, false);
    }
  } else rect('basalt', l, r, .28, 7.55);
  rect('white', l, r, 7.55, 7.79);
  rect('basalt', l, r, 7.79, 7.85);
}


// Parapet blocks start on the deck. Their ends are set back from the
// corners so the inward returns cannot cross the neighbouring bastion.
function parapet({ quad, rect }, width, tier, fine) {
  const count = Math.floor(width / (tier === 2 ? 21 : tier === 1 ? 12 : fine ? 5 : 8));
  const y = 7.85, top = 8.96, d = .66;
  for (let i = 0; i < count; i++) {
    const x = width * ((i+.5)/count-.5), l = x-1.04, r = x+1.04;
    rect('basalt', l, r, y, top);
    quad('basalt', [r,y,d], [l,y,d], [l,top,d], [r,top,d]);
    quad('basalt', [l,y,d], [l,y], [l,top], [l,top,d]);
    quad('basalt', [r,y], [r,y,d], [r,top,d], [r,top]);
    quad('white', [l,top], [r,top], [r,top,d], [l,top,d]);
  }
}

function elevation(face, design, width, eave, index, tier, fine) {
  const { kind, front, wall, stone } = design, { rect } = face;
  const primary = front.includes(index), l = -width/2, r = width/2;
  const theatre = kind === 'theatre', market = kind === 'market';
  if (tier === 2 && !primary) {
    rect(wall, l, r, 0, eave);
    return;
  }
  const peter = kind === 'peter';
  const sign = primary && (theatre || market || peter);
  const height = eave - (peter && sign ? 1.16 : sign ? 1.24 : .52);
  rect(stone, l, r, 0, .28);
  rect(stone, l, r, eave-.26, eave);
  if (sign && fine) {
    frieze(face, l, r, height, eave-.26, theatre ? 'TEATRO' : peter ? 'PETER CAFE SPORT' : 'MERCADO',
      wall, peter ? stone : 'dark', theatre ? (index === 10 ? r : l) : 0);
  } else rect(wall, l, r, height, eave-.26);
  if (width < 2.8 || (!primary && tier !== 0)) {
    rect(wall, l, r, .28, height);
    return;
  }
  const count = primary ? { quinta: 5, palace: 2, theatre: 4, market: 11, pavilion: 1, pousada: 9, peter: 3 }[kind]
    : Math.max(1, Math.floor(width / (market ? 9 : 5)));
  const rows = market || kind === 'pavilion' ? 1 : 2;
  const stride = width / count, pillar = Math.min(stride*.08, .31);
  for (let row = 0; row < rows; row++) {
    const base = .28 + (height-.28)*row/rows;
    const top = .28 + (height-.28)*(row+1)/rows;
    rect(stone, l, r, top-.2, top);
    for (let i = 0; i < count; i++) {
      const a = l + i*stride, b = a + stride;
      const door = primary && !row && (market || theatre ||
        (kind === 'palace' ? i === (index === 5 ? 1 : 0) : i === Math.floor(count/2)));
      const elaborate = tier === 0 && (primary || (fine && width > 15));
      const arch = door && tier < 2 && (market || theatre || kind === 'palace' || kind === 'pousada');
      if (elaborate) {
        for (const [u,v] of [[a,a+pillar], [b-pillar,b]]) {
          rect(stone, u, v, base, top-.2);
        }
      }
      bay(face, design, a+(elaborate ? pillar : 0), b-(elaborate ? pillar : 0),
        base, top-.2, door, elaborate, fine && primary, arch);
    }
  }
}

function buildPart(g, batch, part, design, height, tier, fine, footing) {
  const { wall, rise, kind, front } = design;
  const base = part.center?.[2] ?? part.y;
  const eave = height - rise;
  const rings = part.rings;
  const flat = kind === 'fort' || kind === 'hotel';
  if (flat) {
    footprint(g, part, null, wall, base, base+eave);
  } else {
    // Preserve the original ridge and fill the gables to the exact boundary.
    const [left, near, right, far] = part.box;
    const alongX = right-left > far-near;
    const frame = part.center ? part : {
      rings, center: [part.x, part.z, base], box: [part.x+(left+right)/2, part.z+(near+far)/2],
      yaw: alongX ? 0 : 90, depth: alongX ? far-near : right-left,
    };
    roof(g, 'tile', frame, base+eave, rise);
  }
  for (const [shell, ring] of rings.entries()) {
    for (let i = 0; i < ring.length; i++) {
      const frame = edgeFrame(ring, i, i+1);
      const w = frame.w;
      const toe = part.center
        ? Math.min(-.4, ring[i][2]-base-.2, ring[(i+1)%ring.length][2]-base-.2)
        : kind === 'hotel' ? -2 : -1.2;
      const shifted={...frame,at:(x,y,z)=>frame.at(x,base+y,z)};
      const lock=kind==='hotel' ? eave-.21 : kind==='market' ? eave*.58 : .03;
      const profile=!shell ? footing?.[i] : undefined;
      const adjusted=rebaseFooting(shifted,toe,lock,profile);
      const face=batch.face(adjusted);
      const entrance=front.includes(i);
      const withKnots=kind==='hotel' && profile?.length>2;
      const joined=withKnots && !(tier===0 && entrance && w>=2.5);
      if(withKnots) {
        const top=joined ? (tier===2 || w<2.5 ? eave-.6 : .23) : 0;
        footingPanel(batch.face(shifted),wall,w/2,profile,
          adjusted.at(-w/2,top,0)[1]-base,adjusted.at(w/2,top,0)[1]-base);
      } else face.rect(wall,-w/2,w/2,toe,0);
      if(kind==='hotel') hotel(face,w,eave,tier,fine,entrance,joined);
      else if (kind === 'fort') {
        fort(face, w, !shell && front.includes(i), shell, tier, fine);
        if (!shell) parapet(face, w, tier, fine);
      } else elevation(face, design, w, eave, i, tier, fine);
    }
  }
}

function palacePediment(batch, ring, height) {
  const foot = height - 2.7;
  const [x,z] = ring[5], [u,v] = ring[7];
  const length = Math.hypot(u-x,v-z);
  // Taper both ends inward behind the surveyed re-entrant corners.
  for (const i of [5,6]) {
    const [a,b] = ring[i], [c,d] = ring[i+1];
    const { quad, triangle } = batch.face({
      at: (t,y,offset) => {
        const taper = (i-5+t-1) * offset * .25;
        return [a+(c-a)*t-(v-z)*offset/length+taper, y, b+(d-b)*t+(u-x)*offset/length];
      },
    });
    const left = i === 5 ? foot+.42 : height, right = i === 6 ? foot+.42 : height;
    quad('white', [0,foot], [1,foot], [1,foot+.18], [0,foot+.18]);
    triangle('accent', [0,foot+.18], [1,foot+.18], [i === 5 ? 1 : 0,height-.24]);
    quad('white', [0,left-.24], [1,right-.24], [1,right], [0,left]);
    quad('white', [0,left], [1,right], [1,right,.32], [0,left,.32]);
    quad('white', [1,foot,.32], [0,foot,.32], [0,left,.32], [1,right,.32]);
    const t = i === 5 ? 0 : 1, back = i === 5 ? .32 : 0;
    quad('white', [t,foot,back], [t,foot,.32-back], [t,foot+.42,.32-back], [t,foot+.42,back]);
  }
}

export function buildFrontage(g, { parts }, entry, tier, ctx) {
  const batch = masonry(g);
  const fine = tier === 0 && !['low', 'medium'].includes(ctx.settings?.quality);
  const design = elevations[entry.id];
  buildPart(g, batch, parts.main ?? parts[0], design, entry.heightM, tier, fine,fortFootings[entry.id]?.[0]);
  if (design.kind === 'palace') palacePediment(batch, parts.main.rings[0], entry.heightM);
  if (parts.pavilion) {
    buildPart(g, batch, parts.pavilion, { ...design, kind: 'pavilion', front: [2], rise: 1.28 }, 4.4, tier, fine);
  }
  batch.finish();
}
