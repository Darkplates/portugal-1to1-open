import { ARCH, BF, LC, MAT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { minhoTownProfile, modernVernacularEra, yearFromStartDate } from '../../shared/style-data.js';
import { industrialTileColor, profileRows, selectAzulejo, TOWN_SASH_FINISH } from './appearance.js';
import { GRANITE } from './farmsteads.js';
import { frontageIndex } from './modern-frontage.js';
import { minhoEdges } from './minho.js';
import { VILLA } from './north-fabric.js';
import { buildingCentre, nearestSettlement } from './settlement-heights.js';
import { corniceSeat, exteriorRunClear, wallPoint } from './vernacular-details.js';
import { openStoneStairSite } from './exterior-stairs.js';

const places = [
  ['braga', '0303', -8.4297, 41.5498, 820],
  ['viana-do-castelo', '1609', -8.8291, 41.6934, 750],
  ['barcelos', '0302', -8.6182, 41.5324, 760],
  ['ponte-de-lima', '1607', -8.5851, 41.7654, 690],
  ['guimaraes-outskirts', '0308', -8.3096, 41.4392, 780],
  ['amarante', '1301', -8.0807, 41.2694, 730],
  ['penafiel', '1311', -8.2832, 41.2073, 780],
  ['pacos-de-ferreira', '1309', -8.3759, 41.2767, 870],
  ['amadora', '1115', -9.2298, 38.7541, 800],
  ['odivelas', '1116', -9.1804, 38.7985, 800],
  ['loures', '1107', -9.1690, 38.8320, 830],
  ['almada', '1503', -9.1558, 38.6749, 800],
  ['seixal', '1510', -9.1009, 38.6312, 800],
  ['barreiro', '1504', -9.0722, 38.6589, 800],
  ['matosinhos', '1308', -8.6856, 41.1819, 800],
  ['maia', '1306', -8.6215, 41.2331, 800],
  ['gondomar', '1304', -8.5328, 41.1433, 850],
  ['gaia-interior', '1317', -8.6035, 41.1162, 900],
];

export const surveyPlaces = places.map(([name, code, lon, lat, reach], index) => {
  const [e, n] = project(ZONE.MAINLAND, lon, lat);
  return { name, code, lon, lat, e, n, reach, metro: index >= 8 };
});

// These wall bits belong to the party-cover word on Porto facades only.
export const NORTH_WALL = 512, BELT_WALL = 2048;
export const BELT_PAINT = 4096, BELT_SHOP = 8192, BELT_RECENT = 16384;
const houses = new Set([ARCH.GENERIC, ARCH.HISTORIC_TOWNHOUSE, ARCH.TERRACED_HOUSE,
  ARCH.DETACHED_HOUSE, ARCH.RURAL_HOUSE]);
const northernStyles = new Set([STYLE.MINHO_GRANITE, STYLE.PORTO_MODERN, STYLE.CENTRO_LITORAL,
  STYLE.SUBURBAN_GENERIC, STYLE.DEFAULT]);
const protectedFlags = BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
const lime = [0xf6f0e2, 0xeee7d9, 0xf3eddf, 0xe9e5d8];
const home = /^(yes|house|residential|detached|semidetached_house|terrace|farm|farmhouse|villa|cottage)$/i;
const farm = /^farm(house)?$/i;
const granary = /(?:espigueiro|canastro|granary)/i;
const roofTiles = /^(tiles?|roof_tiles|clay|terracotta|ceramic|ceramic_tiles|marselha|marseille|lusa)$/i;
const explicitPaint = tags => tags['building:colour'] || tags['building:color'] || tags.colour || tags.color;
const beltCodes = new Set(surveyPlaces.filter(p=>p.metro).map(p=>p.code));

function coverAt(tile, x, y) {
  const { n, cls } = tile.landcover ?? {};
  const i = Math.floor(x * n / tile.size), j = Math.floor(y * n / tile.size);
  return i >= 0 && i < n && j >= 0 && j < n ? cls[j * n + i] : LC.DEFAULT;
}

function northernHouse(b) {
  const tags = b.tags ?? {};
  return northernStyles.has(b.style) && houses.has(b.facadeArchetype ?? b.archetype) &&
    !(b.flags & protectedFlags) && !b.landmark && !b.structureKind && !b.userData?.synthetic &&
    b.levels >= 1 && b.levels <= 4 && !(b.minHeight > .02) &&
    (!tags.building || home.test(tags.building)) && !tags.historic && !tags.amenity && !tags.office &&
    !b.material && !(b.facadeColor >= 0) && !explicitPaint(tags) && !tags['building:material'] &&
    yearFromStartDate(tags.start_date ?? tags['building:start_date']) < 1960;
}

export function roofscapeContext(env, opts) {
  const { tile, detail } = env;
  if (opts.regionalRoofscapes === false || tile.zone !== ZONE.MAINLAND || tile.level !== 0 ||
      detail !== 1 || opts.quality !== 'high' && opts.quality !== 'medium' &&
      !(opts.quality === 'ultra' && opts.nearWindowReveals)) return;
  const nearby = surveyPlaces.map(p => ({...p, x:p.e-tile.originX,y:p.n-tile.originY}))
    .filter(({x,y,reach}) => x >= -reach && y >= -reach && x <= tile.size+reach && y <= tile.size+reach);
  const northern = nearby.filter(p=>!p.metro);
  const hasBelt = (tile.buildings ?? []).some(b=>beltCodes.has(b.caop?.municipalityCode));
  if (!northern.length && !hasBelt) return;
  let roads, sources, mappedGranaries;
  const chosenGranaries = [];
  function placeAt(b, metro) {
    const [x,y] = buildingCentre(b);
    const place = nearestSettlement(metro.filter(p =>
      (!b.caop?.municipalityCode || b.caop.municipalityCode === p.code)), x, y);
    return place && {place,x,y};
  }
  function farmland(x, y) {
    sources ??= [tile,...env.neighbours ?? []].filter(t=>t.zone===tile.zone && t.level===tile.level);
    return sources.some(t => coverAt(t,x+tile.originX-t.originX,y+tile.originY-t.originY)===LC.FARMLAND);
  }
  return {
    metro(b) {
      return beltCodes.has(b.caop?.municipalityCode) &&
        (b.caop.municipalityCode !== '1317' || !tile.landcover?.cls.includes(LC.SEA));
    },
    preserveHip(b, era) {
      return b.roofShape === ROOF.HIPPED && northern.length && northernHouse(b) &&
        !modernVernacularEra(era) && placeAt(b,northern);
    },
    northern(b, g, source) {
      const { finish:f, area, eave, ground } = g;
      const tags = b.tags ?? {};
      if (!northernStyles.has(b.style) || b.flags & protectedFlags || b.landmark || b.structureKind ||
          b.userData?.synthetic || g.min > .02 || b.minHeight > .02 || g.roofOnly ||
          f.key !== 'bld.facade' || f.porto || f.town || f.schist || f.fabric && f.fabric!==VILLA || f.utility ||
          f.village || f.inland || f.farm && f.farm !== GRANITE ||
          !(b.levels >= 1 && b.levels <= 4 && eave-ground >= 2.2 && area >= 20)) return;
      const location = placeAt(b,northern);
      if (!location) return;
      const solar = f.variant === 'minho-solar';
      if (solar) return { solar, ...location };
      if (!northernHouse(source) || area > 390 || f.variant ||
          modernVernacularEra(g.era) || modernVernacularEra(b.appearanceEra) ||
          f.explicitColor || f.appearance[2] & 0x3c00 && !f.farm) return;
      const {x,y} = location;
      const agriculture = [0,5,11].some(distance => distance === 0 ? farmland(x,y) :
        farmland(x+distance,y) || farmland(x-distance,y) ||
        farmland(x,y+distance) || farmland(x,y-distance));
      const rural = agriculture && b.levels >= 2 && b.levels <= 3 && area <= 240 &&
        !(b.flags & BF.HAS_SHOPS) && !tags.shop &&
        (b.archetype === ARCH.RURAL_HOUSE || farm.test(tags.building ?? '') ||
          b.archetype === ARCH.DETACHED_HOUSE && g.pitch && area >= 63 &&
          coverAt(tile,x,y) !== LC.BUILTUP);
      if (f.farm && !rural) return;
      return { rural, ...location };
    },
    attachments(b, g, plan, withStair, withEaves) {
      const {ground,eave,pitch} = g;
      const tags = b.tags ?? {};
      const edges = minhoEdges(g.ring).filter(e=>e.len>=3.7);
      const street = env.context.street();
      const clear = (edge,from,to,depth) =>
        exteriorRunClear(edge,from,to,depth,b,ground,tile,env.neighbours,street);
      roads ??= frontageIndex(tile,env.neighbours);
      edges.sort((a,b)=>roads(b)-roads(a) || b.len-a.len);
      if (plan.solar) {
        const edge = edges.find(e=>e.len>=7 && !street.partyRanges(e,ground,b,.12).length);
        return {panel:edge};
      }
      const stair = plan.rural && withStair && !g.holes.length && !tags.entrance && !tags['building:entrance']
        ? openStoneStairSite(g.ring,b,g.finish,g,env) : null;
      let bin;
      if (plan.rural && !g.holes.length && !tags.granary) {
        mappedGranaries ??= sources.flatMap(t=>(t.buildings ?? []).filter(record =>
          granary.test(record.name ?? record.tags?.name ?? '') ||
          granary.test(record.tags?.building ?? '')).map(record=>{
          const [x,y]=buildingCentre(record);
          return [x+t.originX-tile.originX,y+t.originY-tile.originY];
        }));
        for (const edge of edges) {
          if (roads(edge) || edge === stair?.edge ||
              stair && edge.a[0]===stair.edge.a[0] && edge.a[1]===stair.edge.a[1]) continue;
          const at=edge.len*.5, from=at-1.6, to=at+1.6;
          if (![2.3,3.8,5].every(depth=>clear(edge,from,to,depth))) continue;
          const [x,y] = wallPoint(edge,at,4);
          if (x<8 || y<8 || x>tile.size-8 || y>tile.size-8 || !farmland(x,y) ||
              [mappedGranaries,chosenGranaries].some(sites=>sites.some(([a,c])=>Math.hypot(x-a,y-c)<16))) continue;
          const grades = [from,at,to].flatMap(u=>[2.9,5].map(d=>{
            const [a,c]=wallPoint(edge,u,d);
            return env.sampleSynthetic?.(a,c) ?? ground;
          }));
          const low = Math.min(...grades), high = Math.max(...grades);
          if (high-low < .55) {
            bin={edge,at,low,high};
            break;
          }
        }
      }
      const cover = tags['roof:material'];
      const eaves = withEaves && pitch?.heightAt && !g.finish.slate &&
        (!cover || roofTiles.test(cover)) && edges.find(edge =>
          Math.max(pitch.heightAt(edge.a),pitch.heightAt(edge.b),
            pitch.heightAt(wallPoint(edge,edge.len*.5,0)))<=eave+.08 &&
          !street.partyRanges(edge,ground,b,.05).length &&
          !street.partyRanges(edge,eave-.29,b,.44).length);
      const seat = eaves && corniceSeat(pitch,eaves,eave)+.025;
      return {stair,bin,eaves:seat && eaves,seat};
    },
    reserveGranary({edge,at}) { chosenGranaries.push(wallPoint(edge,at,4)); },
  };
}

export function northWallFinish(g, plan, linearBytes, levels) {
  const f = g.finish;
  if (plan.solar) return;
  f.appearance[1] |= TOWN_SASH_FINISH;
  // Keep the existing render, ceramic placement and facade profile.
  // On a single-storey house the ashlar would cover the whole wall.
  const painted = !f.farm && (f.material === MAT.PLASTER || f.material === MAT.AZULEJO ||
    f.fabric === VILLA || f.appearance[3] & 7 || f.appearance[1] & 256);
  if (painted) {
    if (levels > 1) f.appearance[3] |= NORTH_WALL;
    return;
  }
  // The earlier bare masonry houses keep their approved granite lower
  // storey and plastered or tiled upper level.
  const seed = hash32(f.rawSeed,0x6d696e68);
  const profile = minhoTownProfile(MAT.PLASTER,seed);
  f.appearance[0] = profileRows.get(profile);
  f.appearance[1] &= ~64;
  if (levels >= 2 && !plan.rural && seed % 100 < 81) f.appearance[1] |= 64;
  const [motif, placement] = selectAzulejo(profile,seed,MAT.AUTO,f.arch,plan.rural ? 0 : .29);
  f.appearance[2] = (f.appearance[2] & 0xc000) | motif;
  f.appearance[3] = placement | NORTH_WALL;
  if (f.farm) f.farm = undefined;
  f.material = motif ? MAT.AZULEJO : MAT.PLASTER;
  const color = (motif && industrialTileColor(motif)) || lime[seed % lime.length];
  f.color = color;
  f.red = linearBytes[color >> 16];
  f.green = linearBytes[color >> 8 & 255];
  f.blue = linearBytes[color & 255];
}

export function domesticGranary(mesh, {edge,at,low,high}, face, box) {
  const {ux,uy} = edge;
  const [x,y] = wallPoint(edge,at,4);
  const deck = high+.67;
  for (const u of [-.99,.99]) {
    const [a,c]=wallPoint(edge,at+u,4);
    box(mesh,a,c,low-.16,ux,uy,.34,.93,deck-low+.16,0x868076,0);
    box(mesh,a,c,deck-.12,ux,uy,.49,1.30,.16,0xa39a88);
  }
  box(mesh,x,y,deck,ux,uy,2.77,1.06,1.19,0x574838,0);
  const p = (a,d,z) => wallPoint(edge,at+a,4+d,deck+z);
  for (const side of [-1,1]) {
    const invert = side < 0;
    for (let i=0;i<5;i++) {
      const a = -1.31+i*.55;
      const upright = [p(a,side*.568,.12),p(a+.27,side*.568,.12),
        p(a+.27,side*.568,1.17),p(a,side*.568,1.17)];
      face(mesh,invert ? upright.reverse() : upright,0x998365);
    }
    const roof = [p(-1.54,side*.65,1.16),p(1.54,side*.65,1.16),p(1.54,0,1.57),p(-1.54,0,1.57)];
    face(mesh,invert ? roof.reverse() : roof,0x9c5035);
  }
  face(mesh,[p(-1.39,-.53,1.17),p(-1.39,.53,1.17),p(-1.39,0,1.52)],0x76634e);
  face(mesh,[p(1.39,.53,1.17),p(1.39,-.53,1.17),p(1.39,0,1.52)],0x76634e);
}

export const roofscapeGLSL = {
  flags: `
  bool northWall = !porto && !regionalRow && (wall & ${NORTH_WALL}) != 0;
  bool beltWall = !porto && !regionalRow && (wall & ${BELT_WALL}) != 0;
  bool beltRecent = beltWall && (wall & ${BELT_RECENT}) != 0;`,
  north: `
  if (northWall) {
    float ashlar = bldLess(v,groundH-.095,footprint.y);
    vec3 granite = vec3(.408,.373,.319)*(.89+.25*seed);
    granite *= bldBrick(vBldMetres,vec2(.74,.355),footprint);
    paint = mix(paint,granite,ashlar);
    paint = mix(paint,vec3(.445,.414,.362),bldLine(v-groundH+.086,.067,footprint.y));
  }`,
  belt: `
  if (beltWall && (wall & ${BELT_PAINT}) != 0 && !wantsAtlas) {
    float wash = fract(seed*31.61+.17);
    vec3 render = wash < .22 ? vec3(.875,.807,.711) :
      wash < .44 ? vec3(.811,.713,.611) :
      wash < .63 ? vec3(.769,.566,.495) :
      wash < .83 ? vec3(.615,.713,.718) : vec3(.729,.771,.647);
    if (suburban <= 0.0) paint = mix(paint,render,bldLess(groundH+.09,v,footprint.y));
  }`,
  shop: `
  if (beltWall && (wall & ${BELT_SHOP}) != 0 && !entranceBay)
    shop = access && isGround>.5 && headroom>1.55 && (randomness < .78 || count < 3.0);`,
};
