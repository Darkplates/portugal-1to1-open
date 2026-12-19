import { ARCH, BF, RF, ROAD, STYLE } from '../../shared/enums.js';
import { decodeAppearanceCode } from '../../shared/appearance-code.js';

// The low nibble remains MAT. Utility shells use high nibbles 1 and 2.
// Values 4..12 select three generations with three street conditions each.
export const MAIN = 1, SIDE = 2;

export function generation(building, finish) {
  const year = parseInt(building.tags?.start_date, 10);
  if (Number.isFinite(year)) return year < 1980 ? 0 : year < 2000 ? 1 : 2;
  const era = building.appearanceCode ? decodeAppearanceCode(building.appearanceCode)?.appearanceEra : building.appearanceEra;
  if (era === '1990+' || finish.profile.massing.type === 'offset-volumes' ||
      finish.arch !== ARCH.MODERN_APARTMENT) return 2;
  if (finish.style === STYLE.LISBOA_AVENIDAS) return 0;
  if (finish.style === STYLE.LISBOA_MODERN) return finish.seed < .68 ? 0 : 1;
  return finish.seed < .16 ? 0 : finish.seed > .87 && !era ? 2 : 1;
}

// Index draped local segments once, including neighbours at the tile edge.
// Query only the cell containing the wall midpoint. Ignore elevated roads,
// tunnels, the wrong side of the wall and roughly perpendicular streets.
export function frontageIndex(tile, neighbours = [], pedestrian = false, exposure = false) {
  const cells = new Map();
  const cell = v => Math.floor(v / 32);
  for (const source of [tile, ...neighbours]) {
    if (source.level !== 0 || source.zone !== tile.zone) continue;
    const dx = (source.originX ?? 0) - (tile.originX ?? 0);
    const dy = (source.originY ?? 0) - (tile.originY ?? 0);
    for (const road of source.roads ?? []) {
      const cls = road.cls;
      if (!(cls >= ROAD.PRIMARY && cls <= (pedestrian ? ROAD.STEPS : ROAD.SERVICE)) ||
          road.flags & (RF.TUNNEL | RF.BRIDGE)) continue;
      const half = Math.min(12, Math.max(1.5, (road.width || 6) / 2));
      const kind = cls <= ROAD.TERTIARY || (cls === ROAD.UNCLASSIFIED && road.width >= 7) ? MAIN : SIDE;
      const walk = cls >= ROAD.PEDESTRIAN && cls !== ROAD.CYCLEWAY;
      const priority = cls === ROAD.PEDESTRIAN ? 3 : kind === MAIN ? 2 : 1;
      const reach = half + (exposure ? walk ? 36 : 28 : kind === MAIN ? 16 : 9);
      const points = road.pts;
      for (let i = 2; i < points.length; i += 2) {
        const x = points[i-2] + dx, y = points[i-1] + dy;
        const u = points[i] + dx - x, v = points[i+1] + dy - y;
        const len = Math.hypot(u, v);
        if (!(len > .01 && len < 1024) || !(Math.abs(x) < 4096 && Math.abs(y) < 4096)) continue;
        const segment = { x, y, ux: u/len, uy: v/len, len, kind, half, reach, walk, priority, road };
        const right = cell(Math.max(x, x+u) + reach), top = cell(Math.max(y, y+v) + reach);
        for (let a = cell(Math.min(x, x+u) - reach); a <= right; a++) {
          for (let b = cell(Math.min(y, y+v) - reach); b <= top; b++) {
            const key = a * 65536 + b;
            if (!cells.has(key)) cells.set(key, []);
            cells.get(key).push(segment);
          }
        }
      }
    }
  }
  return ({ a, ux, uy, len }, setback = false) => {
    const x = a[0] + ux * len/2, y = a[1] + uy * len/2;
    let best = Infinity, kind = 0, priority = 0, road, setbackMetres;
    for (const s of cells.get(cell(x) * 65536 + cell(y)) ?? []) {
      const angle=Math.abs(s.ux * ux + s.uy * uy);
      if (!exposure && angle < (pedestrian && s.walk ? .57 : .75)) continue;
      const t = Math.max(0, Math.min(s.len, (x-s.x)*s.ux + (y-s.y)*s.uy));
      const dx = s.x + t*s.ux - x, dy = s.y + t*s.uy - y;
      const d = Math.hypot(dx, dy);
      const shortest = pedestrian && s.walk ? .30 : s.half+.65;
      const forward=dx*uy-dy*ux;
      if (d > s.reach || forward < Math.max((exposure ? .44 : .8)*d, shortest)) continue;
      const setback=d-s.half;
      const gap = exposure ? setback+(1-angle)*4-8*Number(s.walk) :
        setback-(pedestrian ? s.priority*2 : 0);
      if (gap < best) {
        best = gap;
        kind = s.kind;
        priority = exposure ? (s.walk ? 3 : s.priority===2 ? 2 : 1.8) : s.priority;
        road = s.road;
        setbackMetres=setback;
      }
    }
    if (pedestrian) return kind ? { setback:exposure ? setbackMetres : best+priority*2,priority,road } : undefined;
    return setback === true ? best : kind;
  };
}

export function frontageCode(plan, edge) {
  const { finish } = plan.geometry;
  const kind = edge?.kind ?? 0;
  const garage = kind === SIDE && finish.arch === ARCH.MODERN_APARTMENT &&
    !plan.shops && !(finish.flags & BF.HAS_SHOPS) && edge.len >= 7;
  return (4 + 3 * plan.generation + (kind === MAIN ? MAIN : garage ? SIDE : 0)) << 4;
}

// Assign materials before the opening pass. No second window grid or
// translucent tint over the glass. Fractional coverage is edge AA only.
export const modernFacadeGLSL = `
vec3 bldModernPaint(vec3 wall, vec2 pixel, float width, float seed, int style) {
  int era = ((int(vBldSurface.x + .5) >> 4) - 4) / 3;
  float floorH = max(1.0, vBldGrid.x);
  float count = max(1.0, floor(width / max(1.0,vBldGrid.z) + .5));
  float span = width/count;
  float core = (floor(count*(.34+.32*seed)) + .5)*span;
  float x = vBldMetres.x;
  float y = vBldMetres.y;
  float course = (y-vBldGrid.y)/floorH;
  float py = pixel.y/floorH;
  float upper = bldLess(vBldGrid.y-.48,y,pixel.y);
  vec3 ceramic = style == ${STYLE.MADEIRA} ? vec3(.092,.10,.10) :
    style == ${STYLE.ALGARVE} ? vec3(.044,.17,.24) :
    (style == ${STYLE.PORTO_MODERN} || style == ${STYLE.MINHO_GRANITE}) ? vec3(.14,.16,.17) :
    seed < .51 ? vec3(.075,.135,.14) : vec3(.38,.095,.044);
  if (era == 2) ceramic = vec3(.045,.07,.092);
  float shaft = bldLine(x-core,.5*span,pixel.x)*step(3.0,count);
  vec3 body = mix(wall,ceramic,shaft);
  // A continuous deep spandrel, with an occluded underside and bright lip.
  float soffit = bldPeriodicLine(course+.113,.071,py);
  float slab = bldPeriodicLine(course-.036,era == 0 ? .105 : .087,py);
  vec3 trim = era == 1 ? vec3(.84,.72,.56) : vec3(.93,.90,.82);
  body = mix(body,vec3(.034,.033,.031),soffit);
  body = mix(body,era == 2 ? ceramic : trim,slab);
  float cap = bldLine(y-vBldSurface.y+.176,.176,pixel.y);
  return mix(mix(wall,body,upper),trim,cap);
}

BldSurface bldModern(BldSurface surface) {
  int code = (int(vBldSurface.x + .5) >> 4) - 4;
  if (code < 0) return surface;
  int street = code % 3;
  float seed = vBldIdentity.z;
  float width = vBldGrid.w;
  float ground = vBldGrid.y;
  float count = max(1.0, floor(width / max(1.0,vBldGrid.z) + .5));
  float span = width/count;
  vec2 p = vBldMetres;
  vec2 pixel = fwidth(p);
  vec3 tile = seed < .5 ? vec3(.052,.085,.092) : vec3(.25,.069,.032);
  #ifdef BLD_CURTAIN
    span = 1.52;
    count = width/span;
    ground = max(1.0,vBldGrid.x);
    float lintel = bldPeriodicLine(p.y/ground,.083,pixel.y/ground);
    surface.color = mix(surface.color,vec3(.69,.73,.75),lintel);
    surface.glazing *= 1.0-lintel;
    surface.emission *= 1.0-lintel;
  #endif
  float bx = p.x/span;
  float entry = floor(count*(.34+.32*seed))+.5;
  if (street == 1) {
    float fascia = bldLine(p.y-ground+.33,.26,pixel.y);
    surface.color = mix(surface.color,tile,fascia);
    surface.glazing *= 1.0-fascia;
    surface.emission *= 1.0-fascia;
  } else if (street == 2) {
    float centre = entry > count*.5 ? .5 : count-.5;
    float grade = mix(vBldSurface.z,vBldSurface.w,centre/count);
    float h = min(2.28,ground-grade-.26);
    vec2 door = vec2((bx-centre)*span,p.y-grade-h*.5);
    float mask = bldBox(door,vec2(min(1.38,span*.44),h*.5),pixel)*step(1.88,h);
    float ribs = bldPeriodicLine(door.y/.31,.065,pixel.y/.31);
    vec3 panel = mix(tile,vec3(.36,.36,.33),.65)*(.86-.34*ribs);
    surface.color = mix(surface.color, panel, mask);
    surface.glazing *= 1.0-mask;
    surface.emission *= 1.0-mask;
  }
  return surface;
}
`;
