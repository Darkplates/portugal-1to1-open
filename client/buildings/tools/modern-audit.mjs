import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, zoneForLonLat, tileOf } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { ARCH, STYLE, ROOF } from '../../../shared/enums.js';
import { buildBuildings } from '../build.js';

export function* cameraTiles(polish = false) {
  const cameras = JSON.parse(readFileSync(polish ? 'tools/qa/cameras/polish-w340-r2.json' :
    'tools/qa/cameras/basic-buildings-w89.json'));
  cameras.push({ name: 'Camoes', lat: 38.7107, lon: -9.1432 });
  for (const camera of cameras) {
    const { lon, lat } = camera;
    const zone = zoneForLonLat(lon, lat);
    const [x, y] = tileOf(0, ...project(zone, lon, lat));
    const tile = decodeTile(gunzipSync(readFileSync(`data/tiles-v10/${zone}/0/${x}/${y}.bin.gz`)));
    yield { camera, tile };
  }
}

if (import.meta.main) {
  const polish = process.argv.includes('--polish');
  const counts = {};
  for (const { camera, tile } of cameraTiles(polish)) {
    const spans = [], styles = new Set(), selected = new Set();
    for (const b of tile.buildings) {
      if (b.levels < 4) continue;
      styles.add(Object.keys(STYLE).find(k => STYLE[k] === b.style));
      const key = Object.keys(ARCH).find(k => ARCH[k] === b.archetype);
      counts[key] = (counts[key] ?? 0) + 1;
    }
    const meshes = buildBuildings(tile, { detail: 1, quality: 'high', onGeometry(b, key, start, end) {
      if (key === 'bld.detail' || key === 'bld.roof.tile') spans.push({b,key,start,end});
      if (key === 'bld.detail') selected.add(b.id);
    } });
    const tris = meshes.reduce((n, m) => n + m.indices.length / 3, 0);
    let extra = (meshes.find(m => m.key === 'bld.detail')?.indices.length ?? 0) / 3;
    for (const mesh of meshes) if (mesh.attrs?.aRoofDetail) {
      for (let i=0; i<mesh.indices.length; i+=3) if (mesh.attrs.aRoofDetail.array[mesh.indices[i]] >= 128) extra++;
    }
    if (polish) {
      const before = buildBuildings(tile, { detail: 1, quality: 'high', modernPolish: false });
      const walls = [0,0,0], eras = [0,0,0];
      const target = b => b.levels >= 4 && b.roofShape === ROOF.FLAT &&
        [ARCH.MODERN_APARTMENT,ARCH.TOWER,ARCH.CONTEMPORARY].includes(b.archetype);
      const flat = tile.buildings.filter(target).length, cores = new Set(), bands = new Set();
      for (const {b,key,start,end} of spans) {
        const mesh = meshes.find(m => m.key === key);
        for (let i=start;i<end;i++) {
          const v = mesh.indices[i];
          if (key !== 'bld.detail' && mesh.attrs.aRoofDetail.array[v] < 128) continue;
          if (!(mesh.uvs[2*v] > 4096)) continue;
          const z = mesh.positions[v*3+1] - b.groundZ;
          if (z > b.height+.2 && target(b)) cores.add(b.id);
          if (z < b.height-1) bands.add(b.id);
        }
      }
      for (const m of meshes) {
        const words = m.attrs?.aFinish?.array;
        // Count wall quads, including separate pitched fragments.
        for (let i=0; i<words?.length; i+=4) {
          const code = (words[i] >> 4) - 4;
          if (code < 0) continue;
          walls[code % 3]++;
          eras[Math.floor(code / 3)]++;
        }
      }
      console.log(JSON.stringify({ camera: camera.name, walls, eras, flat, cores:cores.size, bands:bands.size, extra, tris,
        before: before.reduce((n,m) => n + m.indices.length/3,0), groups: [before.length,meshes.length] }));
    } else console.log(camera.name, tile.buildings.length, [...styles].join(','), tris - extra, extra, selected.size);
  }
  console.log(counts);
}
