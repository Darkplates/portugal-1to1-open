import { project, zoneForLonLat } from '../../shared/geo.js';
import { TILE_SIZE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { sampleTerrain } from '../engine/collision.js';

const tau = Math.PI * 2;
function metres(text) {
  const match = /^\s*(\d+(?:[.,]\d+)?)\s*m?\s*$/i.exec(text);
  return match && Number(match[1].replace(',', '.'));
}

export function turbine(row) {
  const zone = zoneForLonLat(row.lon, row.lat);
  const [e, n] = project(zone, row.lon, row.lat);
  const hub = Math.max(40, Math.min(140, metres(row['height:hub']) || metres(row.height) || 80));
  const diameter = metres(row['rotor:diameter']) || metres(row['rotor:diameter:horizontal']) || 90;
  const radius = Math.min(hub - 5, diameter / 2);
  return { zone, e, n, hub, radius, phase: tau * hash32(row.id) / 2 ** 32,
    rpm: 10 + 6 * hash32(row.id, 1) / 2 ** 32 };
}

export function rotorAngle(site, seconds) {
  return site.phase + seconds * site.rpm * tau / 60;
}

export function lod(distance) {
  return distance < 1500 ? 0 : distance < 6500 ? 1 : distance <= 26000 ? 2 : -1;
}

const keyOf = (zone, level, x, y) => [zone, level, x, y].join('/');
export function indexSites(rows) {
  const index = new Map();
  for (const row of rows) {
    const site = turbine(row);
    for (let level = 0; level < TILE_SIZE.length; level++) {
      const size = TILE_SIZE[level];
      const key = keyOf(site.zone, level, Math.floor(site.e / size), Math.floor(site.n / size));
      if (!index.has(key)) index.set(key, []);
      index.get(key).push(site);
    }
  }
  return index;
}

export function tileSites(index, tile) {
  const { zone, level, x, y, originX, originY, size, terrain, sea } = tile;
  const sites = index.get(keyOf(zone, level, x, y));
  if (!sites || (!sea && !terrain)) return [];
  return sites.map(site => ({ ...site, base: sea ? 0 :
    sampleTerrain(terrain, size, site.e - originX, site.n - originY) }));
}

// Part 0 uses fractional tower height. Parts 1 and 2 use metres relative
// to the base and hub respectively. Part 3 rotates in the local XY plane.
export function model(level) {
  const positions = [], parts = [];
  function quad(part, a, b, c, d) {
    for (const p of [a, b, c, a, c, d]) {
      positions.push(...p);
      parts.push(part);
    }
  }
  function tube(part, y0, y1, r0, r1, count) {
    const point = (i, y, r) => [r * Math.cos(tau * i / count), y, r * Math.sin(tau * i / count)];
    for (let i = 0; i < count; i++) {
      const a = point(i, y0, r0), b = point(i + 1, y0, r0);
      const c = point(i + 1, y1, r1), d = point(i, y1, r1);
      quad(part, a, b, c, d);
      if (part === 1 || y0 > 0) {
        positions.push(...d,...c,0,y1,0);
        parts.push(part,part,part);
        if (y0 > 0) {
          positions.push(...a,...b,0,y0,0);
          parts.push(part,part,part);
        }
      }
    }
  }
  // The far silhouette widens narrow sections to keep subpixel edges
  // visible on ridges without extending the blade tips or the hub height.
  tube(0, 0, 1, level === 2 ? 5 : 2.45, level === 2 ? 3.8 : 1.35, [16, 8, 4][level]);
  if (level < 2) {
    tube(1, -3, 0.55, 4, 3.8, level ? 8 : 12);
    // Chamfered generator housing, dark cooling belt and spinner.
    const section = (z,w,h) => [[-w,-h*.67],[-w*.69,-h],[w*.69,-h],[w,-h*.67],
      [w,h*.67],[w*.69,h],[-w*.69,h],[-w,h*.67]].map(([x,y])=>[x,y,z]);
    const profile = level ? [[-7,1.8,1.7],[3,2,2],[5.8,.7,.7]] :
      [[-9.2,1.58,1.37],[-8.3,2.19,1.97],[-6.45,2.19,1.97],[2.25,2.02,1.83],
        [3.1,1.48,1.48],[4.95,1.87,1.87],[6.75,.41,.41]];
    const rings = profile.map(args=>section(...args));
    for (const end of [rings[0],rings.at(-1)])
      for (let i=1;i<7;i+=2) quad(2,end[0],end[i],end[i+1],end[i+2]);
    for (let i=1;i<rings.length;i++) {
      const a=rings[i-1], b=rings[i];
      for (let j=0;j<8;j++) {
        const k=(j+1)%8;
        const vent=i===2 || i===4 || (i===3 && (j===3||j===7));
        quad(!level && vent ? 5 : 2,a[j],a[k],b[k],b[j]);
      }
    }
    if (!level) {
      tube(1,.52,2.1,2.66,2.61,8);
      tube(0,.935,.96,1.54,1.54,8);
    }
  }
  // Taper, swept tips and a raised leading ridge on the near blades.
  const profile = level === 0 ? [[0,.85,0],[.09,.93,0],[.23,1.9,.56],
    [.53,1.21,.65],[.86,.53,.18],[1,.09,-.86]]
    : level === 1 ? [[0,.93,0],[.23,1.9,.56],[.72,.88,.44],[1,.17,-.86]]
      : [[0,2.25,0],[.28,2.65,.45],[1,.69,-.55]];
  for (let i = 0; i < 3; i++) {
    const angle = tau * i / 3;
    const edge = ([length, width, sweep], side) => {
      const x = sweep + side * width;
      // Swept tip corners must stay within the surveyed rotor disc.
      const y = length===1 ? Math.sqrt(45*45-(Math.abs(sweep)+width)**2) : length*45;
      return [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle),
        4.5 + (side === 0 ? width * 0.26 : 0)];
    };
    for (let j = 1; j < profile.length; j++) {
      const a = profile[j-1], b = profile[j];
      for (const side of level ? [-1] : [-1, 0]) {
        const next = level ? 1 : side + 1;
        quad(3, edge(a, side), edge(a, next), edge(b, next), edge(b, side));
      }
      if(!level)quad(3,edge(a,1),edge(a,-1),edge(b,-1),edge(b,1));
    }
    if(!level){
      for(const side of [-1,0,1])positions.push(...edge(profile.at(-1),side));
      parts.push(3,3,3);
    }
  }
  quad(4, [-1,-1,0], [1,-1,0], [1,1,0], [-1,1,0]);
  return { positions: new Float32Array(positions), parts: new Float32Array(parts) };
}
