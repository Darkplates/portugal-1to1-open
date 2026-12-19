// Scan only the batches that carry balcony slabs. Test triangle bounds in
// the awning's own frame, including the housing, arms and hanging fabric.
export function checkCanopies(items, meshes) {
  const grid = new Map(), cell = 16;
  for (const item of items) {
    if (!item.extend) continue;
    const { anchor: a } = item;
    const test = { item, c: Math.cos(a.yaw), s: Math.sin(a.yaw) };
    for (let j = Math.floor((a.y-2)/cell); j <= Math.floor((a.y+2)/cell); j++) {
      for (let i = Math.floor((a.x-2)/cell); i <= Math.floor((a.x+2)/cell); i++) {
        const key = i + j*128;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(test);
      }
    }
  }
  if (!grid.size) return;
  for (const mesh of meshes) {
    const key = mesh.userData?.meshKey;
    if (key !== 'bld.detail' && key !== 'bld.roof.tile') continue;
    const p = mesh.geometry?.attributes?.position?.array, indices = mesh.geometry?.index?.array;
    if (!p || !indices) continue;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i]*3, b = indices[i+1]*3, d = indices[i+2]*3;
      const west = Math.floor(Math.min(p[a],p[b],p[d])/cell);
      const east = Math.floor(Math.max(p[a],p[b],p[d])/cell);
      const south = Math.floor(-Math.max(p[a+2],p[b+2],p[d+2])/cell);
      const north = Math.floor(-Math.min(p[a+2],p[b+2],p[d+2])/cell);
      for (let y = Math.max(-1,south); y <= Math.min(32,north); y++) {
        for (let x = Math.max(-1,west); x <= Math.min(32,east); x++) {
          const bucket = grid.get(x+y*128);
          if (!bucket) continue;
          for (const { item, c, s } of bucket) {
            if (!item.extend) continue;
            const o = item.anchor, top = o.h + item.top;
            if (Math.min(p[a+1],p[b+1],p[d+1]) > top+.09 ||
                Math.max(p[a+1],p[b+1],p[d+1]) < top-.54) continue;
            const ax = p[a]-o.x, az = p[a+2]+o.y, bx = p[b]-o.x, bz = p[b+2]+o.y;
            const dx = p[d]-o.x, dz = p[d+2]+o.y;
            const u = ax*c-az*s, v = bx*c-bz*s, w = dx*c-dz*s;
            if (Math.min(u,v,w) > item.width/2+.03 || Math.max(u,v,w) < -item.width/2-.03) continue;
            const r = ax*s+az*c, t = bx*s+bz*c, q = dx*s+dz*c;
            if (Math.max(r,t,q) >= -.18 && Math.min(r,t,q) <= item.frontEdge+.05) {
              item.extend = false;
              item.concealed = true;
            }
          }
        }
      }
    }
  }
}
