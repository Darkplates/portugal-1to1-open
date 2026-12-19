import { scaleProfiles } from '../engine/quality-budgets.js';
import { LC, TILE_SIZE, ZONE } from '../../shared/enums.js';
import { hash32, mulberry32 } from '../../shared/hash.js';
import { CLIFF_SITES } from './cliff-survey.js';
import { BENAGIL_EYE, benagilBed } from '../landmarks/sul/benagil-site.js';
import { indexArray } from '../ground/buffers.js';
import { BEACH_HEIGHT, MARINHA_FACE_GRADE, addSeaStack, hasMarinhaSurvey, marinhaSurface } from './marinha.js';
import { CLIFF_ROCK, TIDAL_SURFACE, cliffAppearance, cliffColor, tidalRockAppearance,
  espichelLimestone, jointedCapeField, jointedCapeWeight, vicentinaFabric, vicentinaWeight,
  volcanicCliffZone } from './cliff-lithology.js';
import { cliffDepth, crestWeathering, fitSurveyShelf, shelfFraction, jointRelief,
  jointedCapeRelief, vicentinaRelief } from './cliff-relief.js';
import { triangleNormal, unitNormal } from './rock-geometry.js';
import { CLIFF_REACH as REACH } from './coastal-profiles.js';
import { addCoastalFormation, coastalFeatures, coastalShards } from './coastal-survey.js';
import { headlandCliff, headlandHeight, headlandSurface } from './headlands.js';
import { intersectsSagresRock, sagresBedHeight, sagresRockAt } from './sagres-shore.js';

const TOE = -1.35;
const BIN = 32;
const FACE_DETAIL = scaleProfiles({
  low: { step: Infinity, cap: 1 },
  medium: { step: 5.2, cap: 6 },
  high: { step: 3.2, cap: 12 },
  ultra: { step: 2.4 },
}, ['cap']);
const SEAM_BANDS = 4;
const MAX_ADDED_TRIANGLES = 3198; // Existing L0 allowance is strictly below 3,200.
const mix = (a, b, t) => a + (b - a) * t;
const clamp = t => Math.max(0, Math.min(1, t));
const smooth = t => { const s = clamp(t); return s * s * (3 - 2 * s); };
const binKey = (x, y) => x + '/' + y;
const COAST_TILE = TILE_SIZE[0];
const managedCover = new Set([LC.BUILTUP, LC.RESIDENTIAL, LC.ROAD_SURFACE, LC.PLAZA, LC.INDUSTRIAL,
  LC.FARMLAND, LC.VINEYARD, LC.ORCHARD, LC.OLIVE_GROVE, LC.SAND, LC.WATER, LC.WETLAND, LC.QUARRY]);

// Keep national profiles continuous through the apron around authored
// grottoes and stacks. Measure in zone metres on both sides of tile seams.
const grottoBounds = CLIFF_SITES.map(({lines}) => {
  const east = lines.flat().map(p=>p[0]), north = lines.flat().map(p=>p[1]);
  return [Math.min(...east), Math.max(...east), Math.min(...north), Math.max(...north)];
});
function naturalCoast(e,n) {
  let nearest = Infinity;
  for (const [w,r,s,t] of grottoBounds)
    nearest = Math.min(nearest, Math.max(w-e, e-r, s-n, n-t));
  return smooth((nearest - 2*COAST_TILE) / COAST_TILE);
}

const curated = [];
for (const { id, lines } of CLIFF_SITES) {
  for (const line of lines) for (let i = 1; i < line.length; i++) {
    const [x, y, a, toeA = TOE] = line[i - 1];
    const [ex, ey, b, toeB = TOE] = line[i];
    const span = Math.hypot(ex - x, ey - y);
    if (span < 0.05) continue;
    const ux = (ex - x) / span, uy = (ey - y) / span;
    curated.push({ id, x, y, ux, uy, span, a, b, toeA, toeB, shelf: line[i].length === 4, rock: CLIFF_ROCK.CALCARENITE });
  }
}

const districts = new WeakMap();
function district(survey, zone) {
  if (districts.has(survey)) return districts.get(survey);
  const bins = new Map(), tiles = new Set();
  function register(minX, minY, maxX, maxY) {
    for (let j = Math.floor(minY / 512); j <= Math.floor(maxY / 512); j++) {
      for (let i = Math.floor(minX / 512); i <= Math.floor(maxX / 512); i++) tiles.add(binKey(i, j));
    }
  }
  function index(section) {
    const { x, y, ux, uy, span } = section;
    const ex = x + ux * span, ey = y + uy * span;
    const west = Math.min(x, ex) - REACH, east = Math.max(x, ex) + REACH;
    const south = Math.min(y, ey) - REACH, north = Math.max(y, ey) + REACH;
    register(west, south, east, north);
    for (let j = Math.floor(south / BIN); j <= Math.floor(north / BIN); j++) {
      for (let k = Math.floor(west / BIN); k <= Math.floor(east / BIN); k++) {
        const key = binKey(k, j);
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key).push(section);
      }
    }
  }
  survey.profiles.forEach(index);
  for (const { e, n } of survey.formations) register(e, n, e, n);
  for (const { bounds: [w, s, e, n] } of survey.sand) register(w - REACH, s - REACH, e + REACH, n + REACH);
  const raster = new Set();
  if (zone === ZONE.MAINLAND) for (const key of tiles) {
    const [x, y] = key.split('/').map(Number);
    if (!espichelLimestone((x + 0.5) * COAST_TILE, (y + 0.5) * COAST_TILE, COAST_TILE)) continue;
    // The DEM slope can extend hundreds of metres upslope from a surveyed
    // toe or crest. Include the neighbouring detailed tiles.
    for (let j = y - 1; j <= y + 1; j++) for (let i = x - 1; i <= x + 1; i++) raster.add(binKey(i, j));
  }
  const indexed = { bins, tiles, raster };
  districts.set(survey, indexed);
  return indexed;
}

const curatedSurvey = { profiles: curated, formations: [], sand: [] };
export function hasAuthoredCliffTerrain(tile) {
  const { zone, originX, originY, level } = tile;
  return zone === ZONE.MAINLAND && level === 0 && (hasMarinhaSurvey(tile) ||
    district(curatedSurvey, zone).tiles.has(binKey(Math.floor(originX / COAST_TILE), Math.floor(originY / COAST_TILE))));
}

function coastalDistricts(tile, shards) {
  if (!shards) return [];
  const result = shards.map(shard => district(shard, tile.zone));
  if (tile.zone === ZONE.MAINLAND) result.unshift(district(curatedSurvey, tile.zone));
  return result;
}

const sectionOrder = (a, b) => Math.floor(a.x / COAST_TILE) - Math.floor(b.x / COAST_TILE) || a.y - b.y || a.x - b.x;
function bucketLookup(districts) {
  if (districts.length === 1) return key => districts[0].bins.get(key);
  const resolved = new Map();
  return key => {
    if (resolved.has(key)) return resolved.get(key);
    let authored, sections;
    for (const { bins } of districts) {
      const bucket = bins.get(key);
      if (!bucket) continue;
      if (bucket[0].id !== 'coastal') authored = bucket;
      else sections = sections ? sections.concat(bucket).sort(sectionOrder) : bucket;
    }
    const bucket = authored && sections ? authored.concat(sections) : authored ?? sections;
    resolved.set(key, bucket);
    return bucket;
  };
}

/** Nearest directed surveyed coast. Positive distance is landward. */
export function cliffProfileAt(x, y, zone = 0) {
  const tile = { zone, level: 0, originX: x, originY: y, size: 1 };
  const lookup = bucketLookup(coastalDistricts(tile, coastalShards(tile)));
  return profileAt(lookup, x, y);
}

function profileAt(lookup, x, y, fadeTallBasalt) {
  const bucket = lookup(binKey(Math.floor(x / BIN), Math.floor(y / BIN)));
  return bucket && nearestProfile(bucket, x, y, fadeTallBasalt);
}

function nearestProfile(bucket, x, y, fadeTallBasalt) {
  let nearest, distance2 = REACH ** 2, along, cross;
  for (const section of bucket) {
    const { x: e, y: n, ux, uy, span } = section;
    const dx = x - e, dy = y - n;
    const s = Math.min(span, Math.max(0, dx * ux + dy * uy));
    const d2 = (dx - s * ux) ** 2 + (dy - s * uy) ** 2;
    if (d2 >= REACH ** 2) continue;
    const priority = Number(section.id !== 'coastal');
    const previousPriority = Number(nearest != null && nearest.id !== 'coastal');
    if (priority < previousPriority || priority === previousPriority && d2 >= distance2) continue;
    nearest = section;
    distance2 = d2;
    along = s / span;
    cross = dy * ux - dx * uy;
  }
  if (!nearest) return undefined;
  const { id, a, b, ux, uy, toeA, toeB, shelf, rock } = nearest;
  let weight = mix(Number(a > 0), Number(b > 0), along);
  let crest = mix(a || b, b || a, along);
  const toe = mix(a ? toeA : toeB, b ? toeB : toeA, along);
  crest += crestWeathering(rock, x, y) * smooth((crest - toe) / 9);
  // The tall Madeira scarps already span many DEM samples. Extruding a
  // surveyed breakline to their sampled crest creates a second foreground face.
  if (fadeTallBasalt && rock === CLIFF_ROCK.BASALT) weight *= 1 - smooth((crest - 135) / 80);
  return { id, rock, distance: Math.max(0.00001, Math.sqrt(distance2)) * (cross < 0 ? -1 : 1),
    crest, toe, shelf, weight, nx: -uy, nz: -ux, cross };
}

function cliffSurveyQuery(tile, shards = coastalShards(tile)) {
  const districts = coastalDistricts(tile, shards);
  const { originX, originY, level } = tile;
  const key = binKey(Math.floor(originX / COAST_TILE), Math.floor(originY / COAST_TILE));
  const surveyed = Boolean(shards && level === 0 && (hasMarinhaSurvey(tile) || districts.some(({ tiles }) => tiles.has(key))));
  const lookup = surveyed ? bucketLookup(districts) : undefined;
  return { districts, surveyed, lookup };
}

export function hasCliffSurvey(tile, shards) {
  return cliffSurveyQuery(tile, shards).surveyed;
}

export function cliffScatterFilter(tile, shards) {
  const { lookup } = cliffSurveyQuery(tile, shards);
  if (!lookup) return undefined;
  const fadeTallBasalt = tile.zone === ZONE.MADEIRA;
  return (e, n) => {
    const profile = profileAt(lookup, e, n, fadeTallBasalt);
    return profile?.weight > 0.25 && profile.distance < 9;
  };
}

function rasterCliff(tile, districts) {
  const { zone, level, originX, originY, size } = tile;
  const volcanic = volcanicCliffZone(zone);
  if (tile.sea || ![originX, originY, size].every(Number.isFinite) || !(size > 0)) return;
  // L3's render grid averages steep breaks over kilometres. Classify the
  // resulting escarpment by its gentler apparent slope.
  if ((level === 2 || level === 3) && volcanic) return {
    rock: CLIFF_ROCK.BASALT, grade2: level === 3 ? 0.24 ** 2 : MARINHA_FACE_GRADE ** 2,
  };
  // Near volcanic slopes use a continuous material on the live terrain.
  if ((level !== 0 && level !== 1) || !districts.length || zone !== ZONE.MAINLAND ||
      !espichelLimestone(originX + size / 2, originY + size / 2, size / 2)) return;
  const west = Math.floor(originX / COAST_TILE), south = Math.floor(originY / COAST_TILE);
  const stride = Math.ceil((originX + size) / COAST_TILE) - west;
  const rows = Math.ceil((originY + size) / COAST_TILE) - south;
  const coverage = new Uint8Array(stride * rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < stride; i++) {
    const key = binKey(west + i, south + j);
    coverage[j * stride + i] = districts.some(({ raster }) => raster.has(key));
  }
  if (!coverage.includes(1)) return;
  return { rock: CLIFF_ROCK.LIMESTONE, coverage, stride, west, south };
}

export function hasCliffMaterial(tile, shards) {
  const { districts, surveyed } = cliffSurveyQuery(tile, shards);
  return surveyed || Boolean(rasterCliff(tile, districts));
}

function rasterRockAt(raster, tile, e, n, grade2, h) {
  if (!raster || h <= BEACH_HEIGHT) return undefined;
  const { coverage, stride, west, south, rock } = raster;
  if (coverage && !coverage[(Math.floor(n / COAST_TILE) - south) * stride + Math.floor(e / COAST_TILE) - west] ||
      rock === CLIFF_ROCK.LIMESTONE && !espichelLimestone(e, n)) return undefined;
  const { originX, originY, size } = tile;
  const { n: side, cls } = tile.landcover ?? {};
  const kind = cls?.[Math.floor((n - originY) * side / size) * side + Math.floor((e - originX) * side / size)];
  // Keep the agricultural terraces above the crest and mapped sand at its
  // foot. Exposed rock/gravel at the foot can extend onto a gentler talus.
  if (managedCover.has(kind)) return undefined;
  const talus = rock === CLIFF_ROCK.BASALT && h < 68 && kind === LC.ROCK;
  return grade2 > (talus ? 0.43 ** 2 : raster.grade2 ?? MARINHA_FACE_GRADE ** 2) ? rock : undefined;
}

function triangleGrade(positions, a, b, c, normal) {
  const ax = positions[b] - positions[a], ay = positions[b + 1] - positions[a + 1], az = positions[b + 2] - positions[a + 2];
  const bx = positions[c] - positions[a], by = positions[c + 1] - positions[a + 1], bz = positions[c + 2] - positions[a + 2];
  const run = ax * bz - az * bx;
  if (!(Math.abs(run) > 0.00001)) return 0;
  const x = ay * bz - az * by, z = ax * by - ay * bx;
  if (normal) {
    normal[0] = x;
    normal[1] = -run;
    normal[2] = z;
  }
  return (x ** 2 + z ** 2) / run ** 2;
}

function rasterTriangleRock(raster, tile, positions, i, j, k, grade2) {
  if (!raster || grade2 <= (raster.grade2 === undefined ? 0.43 ** 2 : Math.min(raster.grade2, 0.43 ** 2))) return undefined;
  const e = tile.originX + (positions[i] + positions[j] + positions[k]) / 3;
  const n = tile.originY - (positions[i + 2] + positions[j + 2] + positions[k + 2]) / 3;
  return rasterRockAt(raster, tile, e, n, grade2, (positions[i + 1] + positions[j + 1] + positions[k + 1]) / 3);
}

function partitionRaster(mesh, tile, raster) {
  const { positions, indices, normals } = mesh;
  const { rock } = raster;
  const vertex = [], uv = [], colors = [], normal = [];
  const ground = indexArray(positions.length / 3, indices.length);
  let retained = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    if (rasterTriangleRock(raster, tile, positions, a, b, c, triangleGrade(positions, a, b, c)) === undefined) {
      ground[retained++] = indices[i];
      ground[retained++] = indices[i + 1];
      ground[retained++] = indices[i + 2];
      continue;
    }
    const fallback = normals ? undefined : unitNormal(...triangleNormal(positions, a, positions, b, positions, c));
    for (const p of [a, b, c]) {
      const x = positions[p], y = positions[p + 1], z = positions[p + 2];
      vertex.push(x, y, z);
      if (normals) normal.push(normals[p], normals[p + 1], normals[p + 2]);
      else normal.push(...fallback);
      cliffAppearance(rock, tile.originX + x, y, z - tile.originY, uv, colors);
    }
  }
  if (!vertex.length) return undefined;
  const face = { rock, positions: Float32Array.from(vertex), uv: Float32Array.from(uv),
    colors: Float32Array.from(colors), normals: Float32Array.from(normal), cutTriangles: 0 };
  return { rasterOnly: true, ground: { positions, uv: mesh.attrs?.aGroundUv?.array, indices: ground.slice(0, retained) },
    faces: [face], face };
}

function heightAtSide(raw, profile, dry, distance) {
  if (!profile?.weight) return raw;
  if (profile.headland) {
    if (dry) return raw;
    return mix(raw, Math.min(raw, profile.toe), 1 - smooth((-distance - 4) / 12));
  }
  if (dry) return mix(raw, profile.crest, profile.weight * (1 - smooth(distance / 12)));
  if (profile.shelf) return mix(raw, profile.toe, profile.weight * (1 - smooth((-distance - 2) / 9)));
  const toeWeight = smooth(profile.weight / 0.7);
  return mix(raw, Math.min(raw, profile.toe), toeWeight * (1 - smooth((-distance - 7) / 11)));
}

function reliefColumn(point) {
  const { x, z, e, n, wet, dry, nx, nz, bands, seam, profile } = point;
  const karst = profile.id === 'coastal' && profile.rock === CLIFF_ROCK.CALCARENITE &&
    !profile.shelf && naturalCoast(e,n);
  const plateau = profile.rock === CLIFF_ROCK.LIMESTONE && n < -285000 && !profile.shelf;
  // Ease the new relief into the shared edge and leave its seam rows welded.
  const margin = Math.min(x,-z,COAST_TILE-x,COAST_TILE+z);
  const folded = seam ? 0 : vicentinaWeight(profile.rock,e,n)*smooth(margin/6);
  const jointed = folded ? jointedCapeWeight(profile.rock,e,n)*smooth(margin/6) : 0;
  const levels = Array.from({ length: bands + 1 }, (_, row) =>
    bands ? (plateau ? shelfFraction(row,bands,wet,dry,e,n) : (row / bands) ** 1.36) : 0);
  return levels.map((height,row) => {
    let fraction=height;
    if(folded && row>0 && row<bands) {
      // Keep the vertex order while biasing an existing row towards the
      // shoulder of the nearest dipping bed.
      const fit=Math.min(.62/(dry-wet),.32*(height-levels[row-1]),.32*(levels[row+1]-height));
      const {bed}=vicentinaFabric(e,n,mix(wet,dry,height));
      fraction += fit*folded*(1-.83*jointed)*Math.sin(2*Math.PI*(bed-.43));
    }
    const distance = cliffDepth(profile.rock, e, n, wet, dry, fraction, profile.shelf);
    let depth = profile.weight * (folded ? mix(distance,vicentinaRelief(e,n,wet,dry,fraction),folded) : distance);
    if(jointed && fraction>0 && fraction<1) {
      // Keep inherited low recesses and stronger vertical planes. The
      // constituent plates step against one another across the faults.
      const support=smooth((mix(wet,dry,fraction)-.22)/3.2);
      depth=mix(depth,.47*depth+profile.weight*jointedCapeRelief(profile.rock,e,n,wet,dry,fraction),
        jointed*support);
    }
    // National calcarenite breaklines outside the authored arch and cave
    // shells can carry broad flutes in addition to the narrower karst pockets.
    if (karst && fraction > 0 && fraction < 1)
      depth += .59 * karst * profile.weight * smooth((dry - wet) / 16) * jointRelief(e,n,mix(wet,dry,fraction),dry);
    return {
      fraction, position: [x + nx * depth, mix(wet, dry, fraction), z + nz * depth],
      // Shade only the back of an actual tidal recess. Downward faces on
      // the outer lip remain lit. Basalt uses the shared volcanic finish.
      shadow: (plateau || karst) && wet < 1 ? smooth((depth - 1.15) / 2.8) *
        (1 - smooth((mix(wet,dry,fraction)-2.4)/3.2)) : 0,
      sum: [0, 0, 0], nx, nz, seam,
    };
  });
}

// Seat groups on a real, gently sloping rock or sand facet below a scarp.
// Work only on the uncut seaward side of a grid cell. Never seed open water,
// the plateaux, a landmark grotto, a platform edge or a tile boundary.
function rockfalls(tile, edges, ground, profiles, n, step, beachAt) {
  const { originX, originY, size, landcover } = tile;
  const falls = [];
  if (!landcover?.cls || step < 3 || step > 6) return falls;
  for (const [a] of edges) {
    if (falls.length === 4) break;
    const { rock, nx, nz, weight } = a.profile;
    if (weight < .65 || a.dry < 8 || a.wet > 4 || rock === CLIFF_ROCK.GRANITE ||
        (rock === CLIFF_ROCK.LIMESTONE && a.n > -285000) ||
        (rock === CLIFF_ROCK.CALCARENITE && naturalCoast(a.e,a.n) < 1)) continue;
    // On the southwestern cliffs anchor the back block to the actual
    // submerged cut edge. A short cluster projects through the tide,
    // with its lower tips below the toe, never on a detached sea cell.
    if (rock === CLIFF_ROCK.LIMESTONE && a.n < -285000 && a.wet >= -3 && a.wet < .45 &&
        a.dry > 10 && Math.min(a.x,-a.z,size-a.x,size+a.z)>6 &&
        Math.sin(.131*a.e+.166*a.n+.88*Math.sin(.064*a.n))>.52 &&
        !falls.some(q=>Math.hypot(a.x-q.x,-a.z-q.y)<48)) {
      falls.push({x:a.x, y:-a.z, rock, low:a.wet, high:.28, nx, nz});
      continue;
    }
    // Narrow dry shelves can occupy just one grid cell. Prefer the
    // closest supported site along the seaward normal.
    for (const reach of [6, 10, 14, 17, 20]) {
      const i = Math.floor((a.x - nx*reach)/step), j = Math.floor((-a.z + nz*reach)/step);
      const x = (i+.5)*step, y = (j+.5)*step;
      if (Math.min(x,y,size-x,size-y) < 3 || falls.some(q => Math.hypot(x-q.x,y-q.y) < 22)) continue;
      const k = j*n+i, corners = [k,k+1,k+n,k+n+1];
      if (!corners.every(v => profiles[v]?.distance < -1)) continue;
      const heights = corners.map(v => ground[3*v+1]);
      const low = Math.min(...heights), high = Math.max(...heights);
      if (low < .05 || high > 3.6 || high-low > .43) continue;
      const { n: cells, cls } = landcover;
      const kind = cls[Math.floor(y*cells/size)*cells+Math.floor(x*cells/size)];
      if (kind !== LC.ROCK && kind !== LC.SAND) continue;
      if (kind === LC.SAND && !beachAt(originX+x,originY+y,0)) continue;
      falls.push({x,y,rock,low,high});
      break;
    }
  }
  return falls;
}

// Three angular, closed blocks. The lower apex sinks below the lowest
// ground corner, even on a diagonal slope. Eight triangles per block.
function apron({x,y,rock,low,high,nx,nz}, tile) {
  const data = {positions:[], normals:[], colors:[], uv:[]};
  const angle = (tile.originX+x)*.43 + (tile.originY+y)*.75;
  const c = Math.cos(angle), s = Math.sin(angle);
  function face(a,b,d) {
    const normal = unitNormal(...triangleNormal(a,0,b,0,d,0));
    for (const v of [a,b,d]) {
      data.positions.push(...v);
      data.normals.push(...normal);
      cliffAppearance(rock, tile.originX+v[0], v[1], v[2]-tile.originY, data.uv, data.colors);
    }
  }
  const tidal = nx !== undefined;
  const scale = tidal ? 1.94 + .51*s : 1;
  const pattern = tidal ? [[-.43,0,1.32],[-1.28,1.12,.84],[-1.52,-.79,.65]] :
    [[-.48,0,1.04],[.78,.53,.67],[.52,-.72,.47]];
  for (const [u,v,size] of pattern) {
    const r = scale*size;
    const px=x+(tidal ? scale*(nx*u-nz*v) : c*u-s*v);
    const pz=-y+(tidal ? scale*(nz*u+nx*v) : s*u+c*v);
    const top=[px+.21*r,high+r*(.9+.2*c),pz-.14*r], bottom=[px,low-.46,pz];
    const rim=Array.from({length:4},(_,i)=>{
      const t=angle + i*Math.PI/2 + r;
      return [px+Math.cos(t)*r,high+(.22+.12*Math.sin(t))*r,pz+Math.sin(t)*r*.89];
    });
    for (let i=0;i<4;i++) {
      const a=rim[i], b=rim[(i+1)%4];
      face(top,b,a);
      face(bottom,a,b);
    }
  }
  return data;
}

// Find the intersection of a transverse sample with the same cliff-foot
// branch. A normal check excludes the opposite wall in tight inlets.
function shelfFoot(section, shore, along) {
  const {x,z,nx,nz} = section;
  const tangent = p => (p.z-z)*nx-(p.x-x)*nz;
  let best, nearest = 7;
  for (const [a,b] of shore) {
    const start = tangent(a), end = tangent(b);
    if ((start-along)*(end-along)>0 || Math.abs(end-start)<.01) continue;
    const t = (along-start)/(end-start);
    const px = mix(a.x,b.x,t), pz = mix(a.z,b.z,t);
    const distance = Math.abs((px-x)*nx+(pz-z)*nz);
    if (distance>=nearest) continue;
    const head = t<.5 ? a.profile : b.profile;
    best = {x:px,z:pz,nx:head.nx,nz:head.nz,wet:mix(a.wet,b.wet,t)};
    nearest = distance;
  }
  return best;
}

function tidalBenches(tile, edges, beachAt, falls) {
  const {zone,originX,originY,size,landcover} = tile;
  const benches = [];
  if (zone !== ZONE.MAINLAND || originY > -191000 || !landcover?.cls) return benches;
  const {n,cls} = landcover;
  const water = (x,z) => x>0 && x<size && z<0 && z>-size &&
    cls[Math.floor(-z*n/size)*n+Math.floor(x*n/size)] === LC.SEA && !beachAt(originX+x,originY-z,2);
  const tidalEdge = ({profile,wet,dry}) => profile.id==='coastal' && profile.weight>=.7 &&
    dry>=7 && wet<=-.63;
  const shore = edges.filter(([a,b])=>tidalEdge(a)&&tidalEdge(b));
  const tried = [];
  for (const [a] of shore) {
    const {rock,nx,nz,weight} = a.profile;
    if (weight < .77 || a.dry < 8 || a.wet > -.8 ||
        Math.min(a.x,-a.z,size-a.x,size+a.z)<19) continue;
    if (rock === CLIFF_ROCK.SCHIST ? a.e > -49000 || a.n > -194000 :
        a.n > -278000 || ![CLIFF_ROCK.LIMESTONE, CLIFF_ROCK.MARL, CLIFF_ROCK.CALCARENITE].includes(rock) ||
        naturalCoast(a.e,a.n)<1) continue;
    const phase = a.e*.183 + a.n*.145;
    if (Math.sin(phase+.54*Math.cos(.17*a.n)) < .12 ||
        falls.some(q=>Math.hypot(a.x-q.x,-a.z-q.y)<17) ||
        tried.some(q=>Math.hypot(a.x-q.x,a.z-q.z)<6) ||
        benches.some(q=>Math.hypot(a.x-q.x,a.z-q.z)<52)) continue;
    if (![0,7,-7].every(d=>water(a.x-nx*7-nz*d,a.z-nz*7+nx*d)) ||
        !water(a.x-nx*12,a.z-nz*12)) continue;
    tried.push(a);
    const aligned = shore.filter(([p,q])=>p.profile.rock===rock &&
      p.profile.nx*nx+p.profile.nz*nz>.57 && q.profile.nx*nx+q.profile.nz*nz>.57 &&
      Math.hypot(p.x-a.x,p.z-a.z)<38);
    const seed = hash32(Math.round(a.e*4),Math.round(a.n*4));
    const random = mulberry32(seed);
    const step = 3.75 + 1.65*random();
    const exposure = clamp(nx*.7-nz*.3+.36);
    const span = 4;
    const strips = [];
    for(let i=-span;i<=span;i++) {
      const along = i*step + (i===0 ? 0 : (random()-.5)*step*.56);
      const foot = i===0 ? {x:a.x,z:a.z,nx,nz,wet:a.wet} : shelfFoot({x:a.x,z:a.z,nx,nz},aligned,along);
      if(!foot) { strips.push(null); continue; }
      // A seaward face follows the local foot and has space only where
      // the coast mask is wet. Exposed headlands have wider platforms.
      const gust = .5+.5*Math.sin(along*.61+phase);
      let reach = (4.8 + 4.1*exposure)*(1 + .68*gust + .27*random());
      while(reach>=3 && ![.43,1].every(f=>water(foot.x-foot.nx*reach*f,foot.z-foot.nz*reach*f))) reach-=1;
      strips.push(reach>=3 ? {...foot,reach} : null);
    }
    let left=span,right=span;
    if(!strips[span]) continue;
    while(left>0 && strips[left-1]) left--;
    while(right<strips.length-1 && strips[right+1]) right++;
    if (right-left<4) continue;
    const stations = strips.slice(left,right+1);
    // End the ledges in the toe. Deeper cuts between adjacent lobes
    // make open gullies with a tide-dependent connection to the sea.
    for(let i=0;i<stations.length;i++) {
      const s=stations[i];
      if(i===0 || i===stations.length-1) s.reach*=.36+.19*random();
      s.gully = i>0 && i<stations.length-1 && (i+Math.floor(phase))%3===0;
      if(s.gully) s.reach*=.49+.15*random();
    }
    const data=waveBench(rock,stations,seed,tile);
    // Keep the entire apron inside the tile, including the landward
    // seats, overhanging toes and the outermost boulder vertices.
    if(data.positions.some((value,i)=>i%3===0 ? value<0 || value>size :
        i%3===2 && (value>0 || value< -size))) continue;
    benches.push({x:a.x,z:a.z,rock,data});
    if (benches.length===2) break;
  }
  return benches;
}

function waveBench(rock,stations,seed,tile) {
  const data = {positions:[],normals:[],colors:[],uv:[]};
  const random = mulberry32(seed ^ 0x52613128);
  const surface = TIDAL_SURFACE.ROCK;
  const slabs = rock===CLIFF_ROCK.SCHIST;
  const point=({x,z,nx,nz},reach,h)=>[x-nx*reach,h,z-nz*reach];
  function face(a,b,c,kind,up,block) {
    let normal=unitNormal(...triangleNormal(a,0,b,0,c,0));
    if(up && normal[1]<0) {
      [b,c]=[c,b];
      normal=normal.map(v=>-v);
    }
    for(const p of [a,b,c]) {
      const east=tile.originX+p[0], south=p[2]-tile.originY;
      data.positions.push(...p);
      const tone=block ? .54+.67*smooth((p[1]-block.bottom)/(block.top-block.bottom)) : 1;
      const round=block?.round;
      const lighting=round ? unitNormal(p[0]-round[0],(p[1]-round[1])*1.15,p[2]-round[2]) : normal;
      data.normals.push(...lighting);
      data.uv.push(east,south);
      tidalRockAppearance(rock,east,south,tone,kind,data.colors);
    }
  }
  function quad(a,b,c,d,kind=surface,up=true) {
    face(a,c,b,kind,up);
    face(b,c,d,kind,up);
  }
  const ledges=stations.map(s=>{
    const lip=s.reach;
    const step=lip*(.37+.20*random());
    const height=s.gully ? -.8-.2*random() : -.10+.34*random();
    return [point(s,-3.3,height+.10),point(s,step,height),point(s,step+.35,height-.26),
      point(s,lip,s.gully ? -1.02 : -.54-.24*random()),point(s,lip+.28,Math.min(s.wet-.18,-1.7))];
  });
  const pointBetween=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
  function seatPool(a,b,c,d) {
    // A recessed water patch within the upper terrace, with a solid
    // apron around it and no coplanar water and rock triangles.
    const corners=[a,b,d,c];
    const uv=[[.18,.56],[.78,.49],[.91,.89],[.28,.94]];
    const pool=uv.map(([u,v])=>pointBetween(pointBetween(a,b,u),pointBetween(c,d,u),v));
    const height=Math.min(...pool.map(p=>p[1]))-.09;
    for(const p of pool) p[1]=height;
    for(let i=0;i<4;i++) {
      const j=(i+1)%4;
      quad(corners[i],corners[j],pool[i],pool[j]);
    }
    quad(pool[0],pool[1],pool[3],pool[2],TIDAL_SURFACE.POOL);
  }
  let pools=0;
  for(let i=1;i<ledges.length;i++) {
    const a=ledges[i-1], b=ledges[i];
    const wet=stations[i-1].gully || stations[i].gully;
    if(!wet && pools<2 && i%2===1 && i<ledges.length-1) {
      seatPool(a[0],b[0],a[1],b[1]);
      pools++;
    } else quad(a[0],b[0],a[1],b[1]);
    quad(a[1],b[1],a[2],b[2]);
    quad(a[2],b[2],a[3],b[3]);
    quad(a[3],b[3],a[4],b[4],surface,false);
  }
  // Close the visible ends of the rock apron.
  for(const [row,first] of [[ledges[0],true],[ledges.at(-1),false]]) {
    const foot=[row[0][0],row[4][1],row[0][2]];
    for(let i=1;i<row.length;i++) {
      if(first) face(foot,row[i],row[i-1],surface,false);
      else face(foot,row[i-1],row[i],surface,false);
    }
  }
  // Seed the dimensions, crown, orientation and outline independently.
  // Lower blocks extend through the water and back into the bench skirt.
  const count=6+Math.floor(random()*7);
  for(let i=0;i<count;i++) {
    const index=Math.min(ledges.length-2,Math.floor((i+.3)*(ledges.length-1)/count));
    const a=ledges[index], b=ledges[index+1];
    const t=.22+.58*random();
    const inner=pointBetween(a[2],b[2],t), outer=pointBetween(a[3],b[3],t);
    const lower=i%4===2;
    const centre=pointBetween(inner,outer,lower ? .82+.23*random() : .07+.73*random());
    if(lower) centre[1]-=.13+.22*random();
    const radius=(i%3===0 ? 1.45+1.32*random() : .61+1.05*random())*(slabs ? 1.07 : 1);
    const axis=random()*2*Math.PI;
    const stretch=.52+(slabs ? .24 : .47)*random();
    const height=radius*(slabs ? .48+.26*random() : .62+.42*random());
    const [x,y,z]=centre;
    const crest=[x+.14*radius*Math.cos(axis),y+height,z+.14*radius*Math.sin(axis)];
    const rim=[], base=[];
    const angular=slabs || i%3===0;
    const sides=angular ? 4 : 6;
    const c=Math.cos(axis), s=Math.sin(axis);
    for(let j=0;j<sides;j++) {
      const angle=j*2*Math.PI/sides + (random()-.5)*(angular ? .42 : .22);
      const r=radius*(.75+.48*random());
      const dx=Math.cos(angle)*r, dz=Math.sin(angle)*r*stretch;
      const sx=c*dx-s*dz, sz=s*dx+c*dz;
      rim.push([x+sx,y+height*(.35+.23*random()),z+sz]);
      base.push([x+sx*.88,y-height*.69-.18,z+sz*.88]);
    }
    const kind=TIDAL_SURFACE.BLOCK;
    const block={top:crest[1],bottom:base[0][1],round:angular ? undefined : [x,y+.24*height,z]};
    for(let j=0;j<sides;j++) {
      const k=(j+1)%sides;
      face(crest,rim[k],rim[j],kind,true,block);
      face(rim[j],rim[k],base[j],kind,false,block);
      face(rim[k],base[k],base[j],kind,false,block);
    }
  }
  return data;
}

const FALL_COST = 24;

// Insert two columns astride a joint, reusing the original toe and crest
// triangles as anchors. The midpoint field is used to locate the cut,
// while the extra column rows follow the joint at their own elevations.
function planJointFacets(edges, quality, available, plans) {
  if ((quality!=='high' && quality!=='ultra') || available<24) return 0;
  const proposals=[];
  for(const edge of edges) {
    const [a,b]=edge, rock=a.profile.rock;
    if(a.seam || b.seam || a.profile.rock!==b.profile.rock || !a.bands || !b.bands) continue;
    const length=Math.hypot(a.x-b.x,a.z-b.z);
    const rise=Math.min(a.dry-a.wet,b.dry-b.wet);
    const e=(a.e+b.e)/2,n=(a.n+b.n)/2, weight=jointedCapeWeight(rock,e,n);
    if(length<1.90 || rise<12 || weight<.53 || Math.min(a.profile.weight,b.profile.weight)<.31) continue;
    const h=(a.wet+b.wet)/2+.52*rise;
    const slab=t=>jointedCapeField(rock,mix(a.e,b.e,t),mix(a.n,b.n,t),h).slab;
    if(slab(.13)===slab(.87)) continue;
    let lo=.13,hi=.87;
    const first=slab(lo);
    for(let i=0;i<8;i++){
      const mid=(lo+hi)/2;
      if(slab(mid)===first) lo=mid;
      else hi=mid;
    }
    const contact=(lo+hi)/2, reach=Math.min(.18,.48/length);
    if(contact<.15+reach || contact>.85-reach) continue;
    const bands=rise>=24 ? 6 : 5;
    const centre=rock===CLIFF_ROCK.LIMESTONE ? [-76640,-293350] : [-59524,-247795];
    const radius=Math.hypot(e-centre[0],n-centre[1]);
    proposals.push({edge,stops:[contact-reach,contact+reach],bands,cost:4*(bands-1),
      score:weight*rise*length/(1+radius*radius/6400)});
  }
  proposals.sort((a,b)=>b.score-a.score);
  const reserve=Math.min(196,Math.floor(available*.22));
  let used=0;
  for(const candidate of proposals) {
    if(used+candidate.cost>reserve) continue;
    plans.set(candidate.edge,candidate);
    used+=candidate.cost;
  }
  return used;
}

function cutColumns(edges, available, size, quality, falls, benches, plans) {
  const { step, cap } = FACE_DETAIL[quality] ?? FACE_DETAIL.high;
  const points = new Set();
  for (const [a, b] of edges) {
    // Accumulate the oriented shoreline direction at each shared vertex.
    const dx = a.x - b.x, dz = a.z - b.z;
    for (const point of [a, b]) {
      point.nx += -dz;
      point.nz += dx;
      point.uses++;
      points.add(point);
    }
  }
  let remaining = available;
  for (const point of points) {
    const { x, z, profile } = point;
    point.seam = Math.min(x, size - x, -z, size + z) < 1e-4;
    const length = Math.hypot(point.nx, point.nz);
    const blend = point.seam || length < 0.001 ? 0 : 1 / length;
    const facing = blend * (profile.nx * point.nx + profile.nz * point.nz);
    const surveyWeight = blend ? 0.4 * Math.max(0, facing) : 1;
    const [nx, , nz] = unitNormal(surveyWeight * profile.nx + blend * point.nx, 0,
      surveyWeight * profile.nz + blend * point.nz);
    point.nx = nx;
    point.nz = nz;
    point.bands = point.high === point.low ? 0 : point.seam ? SEAM_BANDS : 1;
    // Prioritise the paired lips on the southern limestone plateau.
    // The shared triangle allocator still has final say over every row.
    const plateau = profile.rock === CLIFF_ROCK.LIMESTONE && point.n < -285000;
    const bandStep = plateau ? step * .69 : step;
    point.target = point.seam || !point.bands ? point.bands : Math.min(cap, Math.ceil((point.dry - point.wet) / bandStep));
    remaining -= point.bands * point.uses;
  }
  // Allocate only from the surplus after every cut and seam has a face.
  falls.length = Math.min(falls.length, Math.max(0, Math.floor(remaining / FALL_COST)));
  remaining -= falls.length * FALL_COST;
  let accepted = 0;
  for(const bench of benches) {
    const cost=bench.data.positions.length/9;
    if(remaining<cost) break;
    remaining-=cost;
    accepted++;
  }
  benches.length=accepted;
  remaining-=planJointFacets(edges,quality,remaining,plans);
  // Spend the spare triangles where a vertical interval is longest. A
  // column's band count is shared by every strip touching it.
  const candidates = [...points].filter(point => point.bands < point.target);
  while (remaining > 0 && candidates.length) {
    candidates.sort((a, b) => (b.dry - b.wet) / b.bands - (a.dry - a.wet) / a.bands);
    let fitted = 0;
    for (const point of candidates) {
      if (point.bands >= point.target || point.uses > remaining) continue;
      point.bands++;
      remaining -= point.uses;
      fitted++;
    }
    if (!fitted) break;
  }
  if (remaining >= 0) for (const point of points) point.column = reliefColumn(point);
  return remaining;
}

function joinColumns(left, right, add) {
  // Advance the shallower of the next two rows. The zipper reuses every
  // boundary vertex even when adjoining columns have different heights.
  let i = 0, j = 0;
  while (i + 1 < left.length || j + 1 < right.length) {
    if (j + 1 < right.length && (i + 1 === left.length || right[j + 1].fraction <= left[i + 1].fraction)) {
      add(left[i], right[j], right[++j]);
    } else {
      add(left[i], right[j], left[++i]);
    }
  }
}

function reliefNormal(vertex) {
  const { sum, nx, nz, fraction, seam } = vertex;
  const [x, y, z] = unitNormal(...sum);
  if (seam) return unitNormal(-nx, fraction === 1 ? 0.25 : 0, -nz);
  // Prefer the coherent sea-facing frame in pinched coves. Where the
  // survey folds tightly enough to invert a triangle, downweight its normal.
  const weight = -x * nx - z * nz > 0 ? 0.68 : 0.28;
  return unitNormal(x * weight - nx * (1 - weight),
    y * weight + (fraction === 1 ? 0.20 : 0), z * weight - nz * (1 - weight));
}

function smoothCutNormals(faceData) {
  const welded = new Map();
  for (const { cut } of faceData.values()) for (const vertex of cut) {
    if (vertex.normal) continue;
    const [x, y, z] = vertex.position;
    const key = `${Math.fround(x)}/${Math.fround(y)}/${Math.fround(z)}`;
    let shared = welded.get(key);
    if (!shared) {
      shared = { normal: [0, 0, 0], count: 0 };
      welded.set(key, shared);
    }
    const normal = reliefNormal(vertex);
    for (let i = 0; i < 3; i++) shared.normal[i] += normal[i];
    shared.count++;
    vertex.normal = shared.normal;
  }
  for (const { normal, count } of welded.values()) if (count > 1) {
    const [x, y, z] = unitNormal(...normal);
    normal[0] = x;
    normal[1] = y;
    normal[2] = z;
  }
  // Relax only severe turns in the normal field. The surface still follows
  // the cut at narrow coves, where its tangent can double back in a cell.
  for (let pass = 0; pass < 5; pass++) {
    const updates = new Map();
    for (const { cut } of faceData.values()) for (let i = 0; i < cut.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const a = cut[i + j], b = cut[i + (j + 1) % 3];
        const u = a.normal, v = b.normal;
        if (u[0] * v[0] + u[1] * v[1] + u[2] * v[2] >= -0.15) continue;
        for (const [vertex, neighbour] of [[a, v], [b, u]]) {
          if (vertex.seam) continue;
          const normal = vertex.normal;
          const sum = updates.get(normal) ?? [0, 0, 0, 0];
          for (let k = 0; k < 3; k++) sum[k] += neighbour[k];
          sum[3]++;
          updates.set(normal, sum);
        }
      }
    }
    if (!updates.size) break;
    for (const [normal, [x, y, z, count]] of updates) {
      const factor = 0.66 / count;
      const next = unitNormal(normal[0] + x * factor, normal[1] + y * factor + 0.28, normal[2] + z * factor);
      for (let k = 0; k < 3; k++) normal[k] = next[k];
    }
  }
}

/** Split triangles of the regular ground grid at the coast break. */
export function buildCliffPatch(mesh, tile, quality = 'high', timings, shards, headland) {
  let started = timings && performance.now();
  const phase = name => {
    if (!timings) return;
    const now = performance.now();
    timings[name] = (timings[name] ?? 0) + now - started;
    started = now;
  };
  if (shards === undefined) shards = coastalShards(tile);
  const { districts, lookup } = cliffSurveyQuery(tile, shards);
  const raster = rasterCliff(tile, districts);
  if (headland === undefined) headland = headlandSurface(tile, shards);
  phase('coverage');
  if (lookup || headland) {
    const grid = {};
    const source = lookup ?? (() => undefined);
    const patch = prepareCliffPatch(mesh, tile, quality, false, raster, phase, source, shards, grid, headland) ??
      (grid.source && prepareCliffPatch(mesh, tile, quality, true, raster, phase, source, shards, grid, headland));
    if (patch) return patch;
  }
  const patch = raster ? partitionRaster(mesh, tile, raster) : undefined;
  phase('rasterOnly');
  return patch;
}

function prepareCliffPatch(mesh, tile, quality, dense, raster, phase, lookup, shards, grid, headland) {
  const { positions, indices, attrs } = mesh;
  const uv = attrs?.aGroundUv?.array;
  const { zone, originX, originY, size } = tile;
  const volcanic = volcanicCliffZone(zone);
  const fadeTallBasalt = zone === ZONE.MADEIRA;
  const step = positions[3];
  const n = Math.round(size / step) + 1;
  const gridCount = n * n;
  const regularCount = gridCount + 8 * n;
  const marinha = marinhaSurface(tile);
  if (!uv || !(step > 0) || positions.length < 3 * regularCount || uv.length * 3 !== positions.length * 2 ||
      positions[(n - 1) * 3] !== size || positions[(gridCount - 1) * 3 + 2] !== -size) return undefined;
  const { beachAt: nationalBeach, formations } = coastalFeatures(tile, shards);
  const sagres = headland && intersectsSagresRock(tile);
  function sampleGround(x, y) {
    const u = Math.max(0, Math.min(n - 1, x / step)), v = Math.max(0, Math.min(n - 1, y / step));
    const i = Math.min(n - 2, Math.floor(u)), j = Math.min(n - 2, Math.floor(v));
    const s = u - i, t = v - j, at = (j * n + i) * 3 + 1;
    const se = positions[at + 3], nw = positions[at + n * 3];
    return s + t <= 1 ? positions[at] * (1 - s - t) + se * s + nw * t :
      positions[at + n * 3 + 3] * (s + t - 1) + se * (1 - t) + nw * (1 - s);
  }
  // The grid-diagonal padding seats sand over low beach shoulders. High
  // ground outside the mapped sand can be a cliff directly behind the beach.
  const beachAt = (e, n, padding) => !(sagres && sagresRockAt(e, n)) &&
    (marinha?.beachAt(e, n, padding) || (nationalBeach(e, n, padding) &&
      (padding === 0 || sampleGround(e - originX, n - originY) <= 8 || nationalBeach(e, n, 0))));
  // In very dense tiles leave the bedded raster to carry the interior of
  // supplemental profiles. Preserve the authored cuts and the tile seam,
  // then fade the cut to the raster over adjacent grid cells.
  const cutProfile = (profile, x, y) => {
    if (!dense || profile?.id !== 'coastal') return profile;
    const edgeDistance = Math.min(x, size - x, y, size - y);
    return { ...profile, weight: profile.weight * (1 - smooth((edgeDistance - 4) / 20)) };
  };
  function shoreProfile(profile, guide) {
    if (!guide) return profile;
    if (Math.abs(guide.distance) < REACH) return headlandCliff(guide, profile);
    if (profile?.shelf && profile.rock === guide.rock) {
      return { ...profile, weight: profile.weight * (1 - smooth(guide.strength / 0.55)) };
    }
    return profile;
  }
  // Authored coasts already seat the break against their rock and shore models.
  const fitShelves = !headland && !hasAuthoredCliffTerrain(tile);
  const groundProfile = (profile, x, y) => fitShelves && profile?.shelf
    ? fitSurveyShelf(profile, x, y, size, step, sampleGround) : profile;
  const [eyeE, eyeN] = BENAGIL_EYE;
  const cave = zone === 0 && eyeE >= originX - 81 && eyeE <= originX + size + 81 &&
    eyeN >= originY - 81 && eyeN <= originY + size + 81;

  // Every regular triangle overlapping the mapped sand has all three
  // vertices within one grid diagonal of its boundary.
  const beachPadding = step * Math.SQRT2 + 0.08;
  const groundHeight = (e, north, raw) => {
    const height = cave ? benagilBed(e, north, raw) : raw;
    return beachAt(e, north, beachPadding) ? Math.min(height, BEACH_HEIGHT - 0.06) : height;
  };
  if (!grid.source) {
    const profiles = grid.profiles = new Array(positions.length / 3);
    const source = grid.source = new Float32Array(positions.length / 3);
    const guides = grid.guides = headland && new Array(gridCount);
    const sides = headland?.gridSides(n, step);
    for (let j = 0; j < n; j++) {
      const northing = originY + j * step, row = Math.floor(northing / BIN);
      let column, bucket;
      for (let i = 0; i < n; i++) {
        const k = j * n + i, e = originX + i * step;
        const bin = Math.floor(e / BIN);
        if (column !== bin) {
          column = bin;
          bucket = lookup(binKey(column, row));
        }
        const onBeach = beachAt(e, northing, beachPadding);
        const side = typeof sides === 'number' ? sides : sides?.[k];
        const guide = !onBeach && headland?.sample(e, northing, side);
        if (guides && guide?.distance > 0) guides[k] = guide;
        const surveyed = bucket && nearestProfile(bucket, e, northing, fadeTallBasalt);
        const profile = groundProfile(shoreProfile(surveyed, guide), i * step, j * step);
        if (profile && onBeach) profile.weight = 0;
        profiles[k] = profile;
        const raw = positions[3 * k + 1];
        const height = cave ? benagilBed(e, northing, raw) : sagres ? sagresBedHeight(raw, e, northing, side) : raw;
        source[k] = onBeach ? Math.min(height, BEACH_HEIGHT - 0.06) :
          headlandHeight(height, guide, profile?.headland ? profile : undefined);
      }
    }
    for (let i = regularCount; i < positions.length / 3; i++) {
      const e = originX + positions[3 * i], north = originY - positions[3 * i + 2];
      source[i] = groundHeight(e, north, positions[3 * i + 1]);
    }
  }
  const { source } = grid;
  const profiles = dense ? grid.profiles.map((profile, i) => cutProfile(profile, i % n * step, Math.floor(i / n) * step)) : grid.profiles;

  // Keep the coast intersections in double precision until the final pack.
  let ground = new Float64Array(positions.length + 512 * 3);
  ground.set(positions);
  let groundLength = positions.length;
  const extraUv = [];
  let groundIndices = new Uint32Array(indices.length + MAX_ADDED_TRIANGLES * 3);
  let groundIndexCount = 0;
  const faceData = new Map(), cutEdges = [];
  function batch(rock) {
    if (!faceData.has(rock)) faceData.set(rock, {
      rock, cut: [], rasterCount: 0, structures: [], structureCount: 0,
    });
    return faceData.get(rock);
  }
  const edges = new Map();
  const gridIndex = i => i < gridCount || i >= regularCount ? i :
    Math.round(-positions[3 * i + 2] / step) * n + Math.round(positions[3 * i] / step);
  for (let i = 0; i < positions.length / 3; i++) {
    const k = gridIndex(i), profile = profiles[k], y = source[k];
    ground[3 * i + 1] += heightAtSide(y, profile, profile?.distance > 0, profile?.distance) - positions[3 * k + 1];
  }
  phase('profileGrid');

  function appendGround(x, y, z, u, v) {
    const i = groundLength / 3;
    if (groundLength === ground.length) {
      const expanded = new Float64Array(ground.length * 2);
      expanded.set(ground);
      ground = expanded;
    }
    ground[groundLength++] = x;
    ground[groundLength++] = y;
    ground[groundLength++] = z;
    extraUv.push(Math.round(u), Math.round(v));
    return i;
  }

  function crossing(i, j, a, b) {
    if (!a || !b || !(a.weight || b.weight) || (a.distance > 0) === (b.distance > 0)) return undefined;
    const lo = Math.min(i, j), hi = Math.max(i, j);
    const key = lo * (positions.length / 3) + hi;
    if (edges.has(key)) return edges.get(key);
    const distance = i === lo ? a.distance : b.distance;
    const t = distance / (distance - (i === lo ? b.distance : a.distance));
    const x = mix(positions[3 * lo], positions[3 * hi], t);
    const z = mix(positions[3 * lo + 2], positions[3 * hi + 2], t);
    const raw = mix(positions[3 * lo + 1], positions[3 * hi + 1], t);
    const delta = raw - mix(positions[3 * gridIndex(lo) + 1], positions[3 * gridIndex(hi) + 1], t);
    const base = mix(source[gridIndex(lo)], source[gridIndex(hi)], t);
    const e = originX + x, n = originY - z;
    const guide = headland?.sample(e, n);
    const surveyed = shoreProfile(profileAt(lookup, e, n, fadeTallBasalt), guide);
    const near = cutProfile(groundProfile(surveyed, x, -z), x, -z) ?? a;
    // At a tight cove the nearest two sections may switch sides across an
    // inland edge. Keep only crossings close to the mapped break itself.
    const support = beachAt(e, n, beachPadding) ? 0 :
      1 - smooth((Math.abs(near.distance) / step - 0.30) / 0.42);
    const profile = { ...near, weight: support * near.weight };
    // At the inland handoff a shelf can change the sign used for a cut.
    // The rocky toe is fixed at sea level, so reject an unsupported cut
    // before applying it to the inland ground.
    if (profile.rocky && !profile.weight) {
      edges.set(key, undefined);
      return undefined;
    }
    const wet = (profile.rocky ? profile.toe : heightAtSide(base, profile, false, 0)) + delta;
    const dry = (profile.headland ? Math.max(base, profile.crest * profile.weight) :
      heightAtSide(base, profile, true, 0)) + delta;
    if (dry - wet < 0.0001) {
      // Both incident triangles retain this edge if there is no cliff here.
      edges.set(key, undefined);
      return undefined;
    }
    const u = mix(uv[2 * lo], uv[2 * hi], t);
    const v = mix(uv[2 * lo + 1], uv[2 * hi + 1], t);
    const p = { x, z, e, n, wet, dry, profile, nx: 0, nz: 0, uses: 0, low: appendGround(x, wet, z, u, v) };
    p.high = appendGround(x, dry, z, u, v);
    edges.set(key, p);
    return p;
  }

  const normal = new Float64Array(3);
  function rockForTriangle(a, b, c) {
    const guide = grid.guides && (grid.guides[a] ?? grid.guides[b] ?? grid.guides[c]);
    if (guide || raster || marinha || profiles[a] || profiles[b] || profiles[c] ||
        a * 3 >= positions.length || b * 3 >= positions.length || c * 3 >= positions.length) {
      const i = a * 3, j = b * 3, k = c * 3;
      const grade2 = triangleGrade(ground, i, j, k, normal);
      const groundRock = rasterTriangleRock(raster, tile, ground, i, j, k, grade2);
      if (guide?.strength > 0.22 && grade2 > 0.20 ** 2 &&
          Math.max(ground[i + 1], ground[j + 1], ground[k + 1]) > BEACH_HEIGHT) {
        const e = originX + (ground[i] + ground[j] + ground[k]) / 3;
        const n = originY - (ground[i + 2] + ground[j + 2] + ground[k + 2]) / 3;
        if (!headland.protectedAt(e, n, guide.rocky) && !beachAt(e, n, 0)) return guide.rock;
      }
      // Exclude edge skirts and fully submerged triangles. Move the original
      // triangles to the same material batch as the vertical cut strips.
      let rock;
      if (grade2 > MARINHA_FACE_GRADE ** 2 &&
          Math.max(ground[i + 1], ground[j + 1], ground[k + 1]) > BEACH_HEIGHT) {
        const e = originX + (ground[i] + ground[j] + ground[k]) / 3;
        const n = originY - (ground[i + 2] + ground[j + 2] + ground[k + 2]) / 3;
        const profile = marinha || profiles[a] || profiles[b] || profiles[c] ||
          a >= positions.length / 3 || b >= positions.length / 3 || c >= positions.length / 3 ?
          profileAt(lookup, e, n) : undefined;
        rock = profile?.weight > 0 ? profile.rock : marinha?.rockAt(e, n) ? CLIFF_ROCK.CALCARENITE : undefined;
      }
      return rock ?? groundRock;
    }
  }

  function groundTriangle(a, b, c) {
    if (groundIndexCount === groundIndices.length) {
      const expanded = new Uint32Array(groundIndices.length * 2);
      expanded.set(groundIndices);
      groundIndices = expanded;
    }
    groundIndices[groundIndexCount++] = a;
    groundIndices[groundIndexCount++] = b;
    groundIndices[groundIndexCount++] = c;
  }

  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    const ga = gridIndex(a), gb = gridIndex(b), gc = gridIndex(c);
    const pa = profiles[ga], pb = profiles[gb], pc = profiles[gc];
    if (!(pa?.weight || pb?.weight || pc?.weight) ||
        (pa && pb && pc && (pa.distance > 0) === (pb.distance > 0) && (pa.distance > 0) === (pc.distance > 0))) {
      groundTriangle(a, b, c);
      continue;
    }
    const crossings = [crossing(a, b, pa, pb), crossing(b, c, pb, pc), crossing(c, a, pc, pa)];
    const count = crossings.filter(Boolean).length;
    if (!count) {
      groundTriangle(a, b, c);
      continue;
    }
    const triangle = [a, b, c], profilesOnFace = [pa, pb, pc];
    let exit, entry;
    if (count === 1) {
      // Let the cut pinch out at the opposite vertex of a triangle on
      // the survey margin. The neighboring triangle still shares its cut edge.
      const j = crossings.findIndex(Boolean), point = crossings[j];
      const k = (j + 2) % 3, end = triangle[k];
      const x = ground[3 * end], y = ground[3 * end + 1], z = ground[3 * end + 2];
      const tip = { x, z, e: originX + x, n: originY - z, wet: y, dry: y,
        profile: point.profile, nx: 0, nz: 0, uses: 0, low: end, high: end };
      const dry = profilesOnFace[j].distance > 0;
      groundTriangle(triangle[j], dry ? point.high : point.low, end);
      groundTriangle(dry ? point.low : point.high, triangle[(j + 1) % 3], end);
      [exit, entry] = dry ? [point, tip] : [tip, point];
    } else {
      const land = [], sea = [];
      for (let j = 0; j < 3; j++) {
        const dry = profilesOnFace[j].distance > 0;
        (dry ? land : sea).push(triangle[j]);
        const point = crossings[j];
        if (!point) continue;
        land.push(point.high);
        sea.push(point.low);
        if (dry) exit = point;
        else entry = point;
      }
      for (const ring of [land, sea]) {
        groundTriangle(ring[0], ring[1], ring[2]);
        if (ring.length === 4) groundTriangle(ring[0], ring[2], ring[3]);
      }
    }
    if (a < gridCount && b < gridCount && c < gridCount) {
      cutEdges.push([exit, entry]);
    }
  }
  const splitTriangles = (groundIndexCount - indices.length) / 3;
  phase('partition');
  const detached = { positions: [], normals: [], uv: [], colors: [] };
  const calcareniteAppearance = (x, y, z, uv, colors) => cliffAppearance(CLIFF_ROCK.CALCARENITE, x, y, z, uv, colors);
  for (const stack of marinha?.stacks ?? []) {
    addSeaStack(stack, tile, quality, detached.positions, detached.uv, detached.colors, calcareniteAppearance, detached.normals);
  }
  const structures = [[CLIFF_ROCK.CALCARENITE, detached]];
  let structureTriangles = detached.positions.length / 9;
  for (const feature of formations) {
    const data = { positions: [], normals: [], uv: [], colors: [] };
    addCoastalFormation(feature, tile, quality, data);
    structures.push([feature.rock, data]);
    structureTriangles += data.positions.length / 9;
  }
  const falls = !dense && (quality === 'high' || quality === 'ultra')
    ? rockfalls(tile,cutEdges,ground,profiles,n,step,beachAt) : [];
  const benches = !dense && (quality === 'high' || quality === 'ultra')
    ? tidalBenches(tile,cutEdges,beachAt,falls) : [];

  const jointPlans=new Map();
  let remaining = cutColumns(cutEdges, MAX_ADDED_TRIANGLES - splitTriangles - structureTriangles,
    size, quality, falls, benches, jointPlans);
  for (const bench of benches) structures.push([bench.rock,bench.data]);
  for (const fall of falls) structures.push([fall.rock,apron(fall,tile)]);
  if (remaining < 0) {
    phase('cut');
    return undefined;
  }
  for (const edge of cutEdges) {
    const [a,b]=edge;
    const profile = a.profile.weight >= b.profile.weight ? a.profile : b.profile;
    const target = batch(profile.rock);
    const add = (p, q, r) => {
      const normal = triangleNormal(p.position, 0, q.position, 0, r.position, 0);
      if (Math.hypot(...normal) < 1e-8) return;
      for (const vertex of [p, q, r]) {
        for (let i = 0; i < 3; i++) vertex.sum[i] += normal[i];
        target.cut.push(vertex);
      }
    };
    const bands = Math.round((a.bands + b.bands) / 2);
    const extra = 2 * (bands - 1);
    const joint=jointPlans.get(edge);
    if(joint) {
      const centres=joint.stops.map(t=>reliefColumn({
        x:mix(a.x,b.x,t), z:mix(a.z,b.z,t), e:mix(a.e,b.e,t), n:mix(a.n,b.n,t),
        wet:mix(a.wet,b.wet,t),dry:mix(a.dry,b.dry,t),bands:joint.bands,profile,seam:false,
        nx:mix(a.nx,b.nx,t),nz:mix(a.nz,b.nz,t),
      }).slice(1,-1));
      const [left,right]=centres;
      joinColumns(a.column,left,add);
      joinColumns(left,right,add);
      joinColumns(right,b.column,add);
      add(a.column[0],b.column[0],right[0]);
      add(a.column[0],right[0],left[0]);
      add(a.column.at(-1),left.at(-1),right.at(-1));
      add(a.column.at(-1),right.at(-1),b.column.at(-1));
    } else if (!profile.rocky && quality !== 'low' && extra > 0 && remaining >= extra && Math.hypot(a.x - b.x, a.z - b.z) > 3.2 &&
        a.high !== a.low && b.high !== b.low) {
      const middle = reliefColumn({
        x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, e: (a.e + b.e) / 2, n: (a.n + b.n) / 2,
        wet: (a.wet + b.wet) / 2, dry: (a.dry + b.dry) / 2,
        bands, profile, seam: false,
        nx: (a.nx + b.nx) / 2, nz: (a.nz + b.nz) / 2,
      }).slice(1, -1);
      joinColumns(a.column, middle, add);
      joinColumns(middle, b.column, add);
      // Close the fan against the original ground edges, without placing
      // a hanging vertex in either the crest or toe edge.
      add(a.column[0], b.column[0], middle[0]);
      add(a.column.at(-1), middle.at(-1), b.column.at(-1));
      remaining -= extra;
    } else {
      joinColumns(a.column, b.column, add);
    }
  }
  smoothCutNormals(faceData);
  phase('cut');
  // Classify the committed cut once, after the triangle budget has accepted
  // it. Compact the terrain indices in place while preserving mesh order.
  const rockTriangles = volcanic ? undefined : new Uint32Array(groundIndexCount / 3 * 4);
  const rasterBatches = [];
  let retained = 0, rockIndexCount = 0, rasterNormals;
  for (let i = 0; !volcanic && i < groundIndexCount; i += 3) {
    const a = groundIndices[i], b = groundIndices[i + 1], c = groundIndices[i + 2];
    const rock = rockForTriangle(a, b, c);
    if (rock === undefined) {
      groundIndices[retained++] = a;
      groundIndices[retained++] = b;
      groundIndices[retained++] = c;
      continue;
    }
    rockTriangles[rockIndexCount++] = rock;
    rockTriangles[rockIndexCount++] = a;
    rockTriangles[rockIndexCount++] = b;
    rockTriangles[rockIndexCount++] = c;
    (rasterBatches[rock] ??= batch(rock)).rasterCount += 3;
    rasterNormals ??= new Float64Array(groundLength);
    for (let j = 0; j < 3; j++) {
      rasterNormals[a * 3 + j] += normal[j];
      rasterNormals[b * 3 + j] += normal[j];
      rasterNormals[c * 3 + j] += normal[j];
    }
  }
  if (!volcanic) groundIndexCount = retained;
  phase('lithology');
  // The raster corridor has indexed topology before it is moved to its
  // rock batch. Preserve its shared normals when emitting material vertices.
  const normalized = rockIndexCount ? new Uint8Array(groundLength / 3) : undefined;
  for (const [rock, data] of structures) {
    if (!data.positions.length) continue;
    const target = batch(rock);
    target.structures.push(data);
    target.structureCount += data.positions.length / 3;
  }
  const faces = [];
  const rasterTargets = [];
  for (const { rock, cut, rasterCount, structures, structureCount } of faceData.values()) {
    const count = cut.length + rasterCount + structureCount;
    if (!count) continue;
    const face = { rock, positions: new Float32Array(count * 3), normals: new Float32Array(count * 3),
      uv: new Float32Array(count * 2), colors: new Float32Array(count * 3), cutTriangles: cut.length / 3 };
    faces.push(face);
    // Keep smooth welded boundaries. On exposed vertical dolomite planes,
    // retain some of the geometric normal so side light catches the returns.
    const facet = rock === CLIFF_ROCK.LIMESTONE && originY + size < -285000;
    const foldedSchist = rock === CLIFF_ROCK.SCHIST && vicentinaWeight(rock,originX,originY)>0;
    let plane;
    for (let i = 0; i < cut.length; i++) {
      const { position, normal } = cut[i];
      if ((facet || foldedSchist) && i%3 === 0) plane = unitNormal(...triangleNormal(position,0,
        cut[i+1].position,0,cut[i+2].position,0));
      const e = originX + Math.fround(position[0]), n = Math.fround(position[2]) - originY;
      face.positions.set(position, i * 3);
      const faceWeight = facet ? .85 : foldedSchist ? .42*vicentinaWeight(rock,e,-n) : 0;
      if (faceWeight && !cut[i].seam && Math.abs(plane[1]) < .82 && position[1]>1 &&
          plane[0]*normal[0]+plane[1]*normal[1]+plane[2]*normal[2]>.32) {
        face.normals.set(unitNormal(normal[0]+faceWeight*plane[0],normal[1]+faceWeight*plane[1],
          normal[2]+faceWeight*plane[2]),i*3);
      } else face.normals.set(normal, i * 3);
      face.uv[i * 2] = e;
      face.uv[i * 2 + 1] = n;
      cliffColor(rock, e, position[1], n, face.colors, i * 3);
      if (cut[i].shadow) {
        const gain = 1 - .84 * cut[i].shadow;
        for (let j=0;j<3;j++) face.colors[i*3+j] *= gain;
      }
    }
    let tail = cut.length + rasterCount;
    for (const data of structures) {
      face.positions.set(data.positions, tail * 3);
      face.normals.set(data.normals, tail * 3);
      face.uv.set(data.uv, tail * 2);
      face.colors.set(data.colors, tail * 3);
      tail += data.positions.length / 3;
    }
    if (!rasterCount) continue;
    rasterTargets[rock] = { face, pigments: new Float32Array(groundLength), cursor: cut.length };
  }
  for (let i = 0; i < rockIndexCount; i += 4) {
    const rock = rockTriangles[i], target = rasterTargets[rock];
    const { face, pigments } = target;
    for (let j = 1; j <= 3; j++) {
      const index = rockTriangles[i + j], offset = 3 * index;
      if (!normalized[index]) {
        const x = rasterNormals[offset], y = rasterNormals[offset + 1], z = rasterNormals[offset + 2];
        const length = Math.hypot(x, y, z);
        rasterNormals[offset] = length > 1e-10 ? x / length : 0;
        rasterNormals[offset + 1] = length > 1e-10 ? y / length : 1;
        rasterNormals[offset + 2] = length > 1e-10 ? z / length : 0;
        normalized[index] = 1;
      }
      const { cursor } = target;
      const x = ground[offset], y = ground[offset + 1], z = ground[offset + 2];
      const e = originX + Math.fround(x), n = Math.fround(z) - originY;
      if (!pigments[offset]) cliffColor(rock, e, y, n, pigments, offset);
      const k = cursor * 3;
      face.positions[k] = x;
      face.positions[k + 1] = y;
      face.positions[k + 2] = z;
      face.normals[k] = rasterNormals[offset];
      face.normals[k + 1] = rasterNormals[offset + 1];
      face.normals[k + 2] = rasterNormals[offset + 2];
      face.uv[cursor * 2] = e;
      face.uv[cursor * 2 + 1] = n;
      face.colors[k] = pigments[offset];
      face.colors[k + 1] = pigments[offset + 1];
      face.colors[k + 2] = pigments[offset + 2];
      target.cursor++;
    }
  }
  phase('rasterFaces');
  const groundIndex = indexArray(groundLength / 3, groundIndexCount);
  groundIndex.set(groundIndices.subarray(0, groundIndexCount));
  const groundUv = new Uint16Array(uv.length + extraUv.length);
  groundUv.set(uv);
  groundUv.set(extraUv, uv.length);
  const patch = {
    ground: { positions: new Float32Array(ground.subarray(0, groundLength)), uv: groundUv, indices: groundIndex },
    faces,
    face: faces.find(target => target.rock === CLIFF_ROCK.CALCARENITE) ?? faces[0] ??
      { rock: CLIFF_ROCK.CALCARENITE, cutTriangles: 0, positions: new Float32Array(),
        normals: new Float32Array(), uv: new Float32Array(), colors: new Float32Array() },
  };
  phase('pack');
  return patch;
}
