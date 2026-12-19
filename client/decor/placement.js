import { checkCanopies } from './awning-clearance.js';
import { fitVillageFixture } from './village.js';
import { TRIANGLES, local, matrix, piece } from './batches.js';
import { fitKerb } from './kerb-stones.js';
import { fitTerrace } from './terrace.js';

const GROUND = new Set(['gnd.terrain', 'gnd.asphalt', 'gnd.calcada', 'gnd.sett', 'gnd.dirt']);
const CELL = 8;
const key = (x, y) => x + 128 * y;

/** Sample top faces of the live tile geometry at the pending furniture locations. */
export function decorSurface(meshes, placements) {
  const cells = new Map();
  for (const { kind, mounts, anchor, reveal, wallMounted } of placements) {
    if (wallMounted) continue;
    if (!reveal && !['kerb','terrace','doorBench','villageSign','doorway','publicArt'].includes(kind)) continue;
    const points = mounts ? mounts.map(mount => mount.anchor) : [anchor];
    for (const { x, y } of points) {
      for (let j = Math.floor((y - .6) / CELL); j <= Math.floor((y + .6) / CELL); j++) {
        for (let i = Math.floor((x - .6) / CELL); i <= Math.floor((x + .6) / CELL); i++) {
          if (!cells.has(key(i, j))) cells.set(key(i, j), []);
        }
      }
    }
  }
  if (!cells.size) return;
  const batches = [];
  for (const mesh of meshes) {
    const name = mesh.userData?.meshKey;
    if (!GROUND.has(name) || mesh.visible === false) continue;
    const positions = mesh.geometry?.attributes.position?.array, indices = mesh.geometry?.index?.array;
    if (!positions || !indices) continue;
    const batch = batches.push({ positions, indices, sidewalk: name === 'gnd.calcada' }) - 1;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
      const x = positions[a], y = -positions[a + 2];
      const bx = positions[b], by = -positions[b + 2], cx = positions[c], cy = -positions[c + 2];
      // Positive winding selects upward faces and excludes vertical kerbs.
      if ((bx - x) * (cy - y) - (by - y) * (cx - x) < 1e-8) continue;
      const west = Math.floor(Math.min(x, bx, cx) / CELL), east = Math.floor(Math.max(x, bx, cx) / CELL);
      const south = Math.floor(Math.min(y, by, cy) / CELL), north = Math.floor(Math.max(y, by, cy) / CELL);
      for (let row = south; row <= north; row++) for (let col = west; col <= east; col++) {
        cells.get(key(col, row))?.push(batch, i);
      }
    }
  }
  if (!batches.length) return;
  function sample(x, y, sidewalkOnly) {
    let height = -Infinity;
    const bin = cells.get(key(Math.floor(x / CELL), Math.floor(y / CELL)));
    if (!bin) return height;
    for (let i = 0; i < bin.length; i += 2) {
      const { positions, indices, sidewalk } = batches[bin[i]];
      if (sidewalkOnly && !sidewalk) continue;
      const start = bin[i + 1];
      const a = indices[start] * 3, b = indices[start + 1] * 3, c = indices[start + 2] * 3;
      const ax = positions[a], ay = -positions[a + 2];
      const bx = positions[b] - ax, by = -positions[b + 2] - ay;
      const cx = positions[c] - ax, cy = -positions[c + 2] - ay;
      const dx = x - ax, dy = y - ay, det = bx * cy - by * cx;
      const v = (dx * cy - dy * cx) / det, w = (bx * dy - by * dx) / det;
      if (v >= -1e-6 && w >= -1e-6 && v + w <= 1 + 1e-6) {
        height = Math.max(height, (1 - v - w) * positions[a + 1] + v * positions[b + 1] + w * positions[c + 1]);
      }
    }
    return height;
  }
  const surface = (x, y) => sample(x, y, false);
  surface.sidewalk = (x, y) => sample(x, y, true);
  return surface;
}

// The worker still admits the same seven panels and seven hems. Dress
// their fitted copies so the fabric starts 1 cm inside the supporting wall.
function fitAwning(item, batches) {
  const { top, frontEdge, width, anchor, refs, plain, extend, fasciaY } = item;
  const span = frontEdge + .18, stripe = width / 7;
  const [b, i] = refs[0], solid = batches[b].colors.subarray(i*3, i*3+3);
  for (const [j, [batch, slot]] of refs.entries()) {
    const { matrices, colors } = batches[batch];
    const x = (Math.floor(j/2)-3)*stripe;
    const hem = j%2 === 1;
    let spec;
    if (!extend) {
      // A folded valance against the fascia when a full canopy cannot clear the slab.
      const concealed = item.concealed || item.ceiling < fasciaY+.08;
      spec = concealed
        ? piece(anchor, 'box', x, fasciaY, -.06, stripe*.95, .04, .02, 0)
        : piece(anchor, 'box', x, fasciaY-.28, hem ? -.018 : -.103, stripe, hem ? .066 : .09, hem ? .04 : .145, 0);
    } else if (hem) {
      spec = piece(anchor, 'box', x, top-.24, frontEdge, stripe, .13, .028, 0);
    } else {
      spec = [...piece(anchor, 'box', x, top-.095, (frontEdge-.18)/2,
        stripe, .036, Math.hypot(span,.19), 0), 0, Math.atan2(.19,span)];
    }
    matrix(matrices, slot*16, spec);
    if (plain) colors.set(solid, slot*3);
  }
}

export function fitDecor(data, surface, clear = () => true, meshes = []) {
  if (!data?.placements) return data;
  const edits = new Map(), missingLabels = new Set(), counts = { ...data.counts }, terraces = [];
  const details = [], artwork = [];
  const signs = new Map();
  const lifts = new Map();
  let triangles = data.triangles;
  for (const placement of data.placements) {
    const { anchor, kind, refs, labelStart, labelCount } = placement;
    if (kind === 'villagePlaque') continue;
    const matrixAt = i => ({ matrix: data.batches[refs[i][0]].matrices, offset: refs[i][1] * 16 });
    if (kind === 'front' || kind === 'awning' || kind === 'doorway') {
      if (placement.town && labelCount) signs.set(placement.pointId, labelStart);
      if (kind === 'doorway' && surface) {
        const [x,y] = local(anchor,0,0,.06);
        const h = surface(x,y);
        if (Number.isFinite(h) && Math.abs(h-anchor.h) <= .24) {
          details.push({ ...placement, anchor: { ...anchor, h } });
          continue;
        }
      }
      if (placement.reveal && surface) {
        const [x,y] = local(anchor,0,0,.16);
        const rise = surface(x,y)-anchor.h;
        if (Number.isFinite(rise) && Math.abs(rise) <= .24) {
          details.push({ ...placement, rise });
          continue;
        }
      }
      details.push(placement);
      continue;
    }
    let changes;
    if (kind === 'publicArt') {
      const {type,pointId,hostId,width,depth,wallMounted,proxy}=placement;
      const item={type,pointId,hostId,width,depth,wallMounted,proxy,anchor};
      if (item.wallMounted) { artwork.push(item); continue; }
      const h=surface ? surface(anchor.x,anchor.y) : anchor.h;
      if (Number.isFinite(h) && clear(anchor.x,anchor.y,anchor.yaw,item.width/2,item.depth/2)) {
        const lift=h-anchor.h;
        artwork.push({...item,anchor:{...anchor,h}});
        changes=refs.map((_,i)=>{
          const {matrix,offset}=matrixAt(i);
          return {height:matrix[offset+13]+lift};
        });
        if (labelCount) lifts.set(labelStart,lift);
      }
    } else if (kind === 'doorBench' || kind === 'villageSign') {
      const fitted = fitVillageFixture(placement, matrixAt, surface, clear);
      if (fitted) {
        changes = fitted.changes;
        if (labelCount && fitted.lift) lifts.set(labelStart, fitted.lift);
      }
    } else if (kind === 'kerb') {
      const { matrix, offset } = matrixAt(0);
      const height = surface ? fitKerb(placement, surface) : matrix[offset + 13];
      if (Number.isFinite(height)) changes = [{ height }];
    } else if (kind === 'terrace') {
      const fitted = fitTerrace(placement.mounts, refs.length, matrixAt, surface, clear);
      if (fitted) {
        terraces.push(fitted.group);
        changes = fitted.changes;
        const { mounts, wide, parasol } = placement;
        const anchor = { ...mounts[0].anchor, h: changes[0].height - .72 };
        const screen = wide && clear(anchor.x, anchor.y, anchor.yaw, .84, .98) &&
          (!surface || [-.68, 0, .68].every(x => {
            const c = Math.cos(anchor.yaw), s = Math.sin(anchor.yaw);
            return Math.abs(surface(anchor.x + c*x + s*.86, anchor.y + s*x - c*.86) - anchor.h) < .035;
          }));
        details.push({ kind, anchor, refs, parasol, screen, people: fitted.group.people, pointId:placement.pointId });
      }
    } else if (clear(anchor.x, anchor.y, anchor.yaw, 0, 0, placement.radius)) {
      if (refs.length) details.push(placement);
      continue;
    }
    if (!changes) {
      counts[kind === 'kerb' ? 'calcadaKerb' : kind]--;
      triangles -= labelCount * 2;
      for (let i = 0; i < labelCount; i++) missingLabels.add(labelStart + i);
    }
    for (const [part, [batch, i]] of refs.entries()) {
      if (!edits.has(batch)) edits.set(batch, new Map());
      const change = changes?.[part];
      edits.get(batch).set(i, change);
      if (!change) triangles -= TRIANGLES[data.batches[batch].model];
    }
  }
  // Remap primitive references after rejected furniture has been compacted.
  const remap = [], copied = new Set();
  let next = 0;
  const batches = data.batches.flatMap((batch, index) => {
    const updates = edits.get(index);
    if (!updates) { remap[index] = { batch: next++ }; return [batch]; }
    const count = batch.matrices.length / 16 - [...updates.values()].filter(update => !update).length;
    if (!count) return [];
    const slots = new Uint32Array(batch.matrices.length / 16);
    copied.add(next);
    remap[index] = { batch: next++, slots };
    const matrices = new Float32Array(count * 16), colors = new Uint8Array(count * 3);
    for (let i = 0, at = 0; i < batch.matrices.length / 16; i++) {
      const update = updates.get(i);
      if (updates.has(i) && !update) continue;
      slots[i] = at;
      matrices.set(batch.matrices.subarray(i * 16, (i + 1) * 16), at * 16);
      colors.set(batch.colors.subarray(i * 3, (i + 1) * 3), at * 3);
      if (update) {
        matrices[at * 16 + 13] = update.height;
        if (update.scaleY !== undefined) matrices[at * 16 + 5] = update.scaleY;
      }
      at++;
    }
    return [{ ...batch, matrices, colors }];
  });
  const adjusted = lifts.size ? data.labels.map((label, i) =>
    lifts.has(i) ? { ...label, h: label.h+lifts.get(i) } : label) : data.labels;
  let signed = adjusted;
  const near = details.map(item => ({ ...item, refs: item.refs.map(([b, i]) =>
    [remap[b].batch, remap[b].slots?.[i] ?? i]) }));
  checkCanopies(near, meshes);
  for (const item of near) {
    if (item.kind !== 'awning' || item.extend === undefined) continue;
    const index = item.refs[0][0];
    if (!copied.has(index)) {
      const batch = batches[index];
      batches[index] = { ...batch, matrices: batch.matrices.slice(), colors: batch.colors.slice() };
      copied.add(index);
    }
    fitAwning(item, batches);
    const slot = signs.get(item.signId);
    if (slot !== undefined) {
      // Reuse the fascia slot after balcony clearance. A folded hem
      // cannot carry type, so keep its smaller name on the wall.
      if (signed === adjusted) signed = adjusted.slice();
      const sign = adjusted[slot], w = item.width*.60;
      const [x,y,h] = local(item.anchor,0,item.top-.24,item.frontEdge+.017);
      signed[slot] = item.extend
        ? { ...sign, x,y,h,w, height:.13*.86, theme:'painted' }
        : { ...sign, w, height:.235 };
    }
  }
  const labels = missingLabels.size ? signed.filter((_, i) => !missingLabels.has(i)) : signed;
  return { batches, labels, counts, triangles, near: near.filter(item => item.extend !== false), draws: batches.length + Number(labels.length > 0), terraces,
    ...(artwork.length && { artwork }) };
}

// Keep Props as the distant fallback. Swap private attribute arrays only
// while the corresponding fitted Decor instances are actually displayed.
export function statueMask(group,artwork) {
  const claims=artwork?.filter(p=>p.proxy);
  if (!claims?.length) return;
  const swaps=[];
  for (const mesh of group.children) {
    if (mesh.userData?.meshKey!=='prop.statue' || !mesh.instanceMatrix) continue;
    const source=mesh.instanceMatrix.array, keep=[];
    for (let i=0;i<mesh.count;i++) {
      if (!claims.some(({proxy:p})=>Math.abs(p.x-source[i*16+12])<.01 &&
          Math.abs(p.y+source[i*16+14])<.01)) keep.push(i);
    }
    if (keep.length===mesh.count) continue;
    const count=mesh.count;
    const attributes=[mesh.instanceMatrix,mesh.instanceColor].filter(Boolean).map(attr=>{
      const original=attr.array, copy=original.slice(), size=attr.itemSize;
      keep.forEach((i,j)=>copy.set(original.subarray(i*size,(i+1)*size),j*size));
      return {attr,original,copy};
    });
    swaps.push(active=>{
      for (const {attr,original,copy} of attributes) {
        attr.array=active ? copy : original;
        attr.needsUpdate=true;
      }
      mesh.count=active ? keep.length : count;
    });
  }
  let visible=false;
  if (swaps.length) return active=>{
    if (active===visible) return;
    visible=active;
    for (const swap of swaps) swap(active);
  };
}
