import { farmContext, farmCourt, farmFinish, MONTE, GRANITE, XISTO, BARROCAL } from './farmsteads.js';
import { ARCH, BF, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { ROOF_SURFACE } from './appearance.js';
import { minhoEdges } from './minho.js';
import { frontageIndex } from './modern-frontage.js';
import { corniceSeat, exteriorRunClear, terraceFixture, wallPoint } from './vernacular-details.js';
import { openStairTriangles } from './exterior-stairs.js';

const domestic = new Set([ARCH.DETACHED_HOUSE, ARCH.TERRACED_HOUSE, ARCH.RURAL_HOUSE]);
const regions = new Set([STYLE.MINHO_GRANITE, STYLE.BEIRA_GRANITE, STYLE.BEIRA_SCHIST,
  STYLE.TRAS_OS_MONTES, STYLE.CENTRO_LITORAL, STYLE.OESTE_RIBATEJO, STYLE.ALENTEJO_WHITE,
  STYLE.ALGARVE, STYLE.MADEIRA, STYLE.SUBURBAN_GENERIC, STYLE.LISBOA_MODERN, STYLE.PORTO_MODERN]);
const granite = new Set([STYLE.MINHO_GRANITE, STYLE.BEIRA_GRANITE, STYLE.TRAS_OS_MONTES]);

// Bit 14 is set only when a real balcony was emitted. Extend the central
// opening down to the slab without shifting its night bay.
export const PORCH = 1 << 14;
export const houseOpeningGLSL = `
  if ((finish & ${PORCH}) != 0 && row == 1.0 && column == floor(count*.5)) {
    center.y = story-.435;
    halfSize.y = .395;
  }
`;

// Occupy finish nibbles 13 and 15. The latter reuses the rolling garage
// door in bldModern. The single opening grid is still responsible for glass.
export const houseGLSL = `
vec3 bldHousePaint(vec3 paint, float edge, float grade, float height, float floorH,
                   float seed, int style, vec2 px) {
  bool south = style == ${STYLE.ALENTEJO_WHITE} || style == ${STYLE.ALGARVE};
  bool stone = style == ${STYLE.MINHO_GRANITE} || style == ${STYLE.BEIRA_GRANITE}
    || style == ${STYLE.TRAS_OS_MONTES};
  vec3 surround = south ? (seed < .57 ? vec3(.022,.102,.196) : vec3(.49,.218,.048))
    : style == ${STYLE.MADEIRA} ? vec3(.128,.065,.044)
    : stone ? vec3(.119,.112,.102) : vec3(.152,.105,.069);
  float y = vBldMetres.y;
  float plinth = 1.0-bldLess(south ? .56 : stone ? .89 : .64,grade,px.y);
  float corner = 1.0-bldLess(stone ? .41 : .27,edge,px.x);
  float belt = bldLine(y-floorH,.115,px.y)*step(floorH+1.6,height);
  vec3 wall = mix(paint,surround,max(max(plinth,corner),belt));
  float shade = bldLine(y-height+.39,.185,px.y);
  float lip = bldLine(y-height+.105,.105,px.y);
  wall = mix(wall,vec3(.049,.032,.022),shade);
  return mix(wall,south ? surround : vec3(.73,.63,.48),lip);
}
`;

function chimney(g, mesh, box) {
  const { pitch, ring, finish, eave } = g;
  const monte=finish.farm===MONTE;
  const site = terraceFixture(ring,.94,monte ? 1.99 : 1.34);
  if (!site || !pitch?.heightAt) return;
  const { x,y,ux,uy } = site;
  const samples = [];
  for (const a of monte ? [-.86,.86] : [-.54,.54]) for (const b of [-.36,.36])
    samples.push(pitch.heightAt([x+a*ux-b*uy,y+a*uy+b*ux]));
  // Sink the base into the pitch. The head clears the highest corner.
  const base = Math.min(eave,...samples)-.04;
  const top = Math.max(...samples)+(monte ? 2.04 : 1.38);
  const south = finish.style === STYLE.ALENTEJO_WHITE || finish.style === STYLE.ALGARVE;
  box(mesh,x,y,base,ux,uy,monte ? 1.72 : 1.08,.72,top-base,south ? 0xfff8e6 : 0xe7d5b9,0);
  box(mesh,x,y,top,ux,uy,monte ? 1.96 : 1.31,.92,.29,finish.slate ? 0x46474a : 0x853825,3);
}

function porch(g, edge, mesh, box) {
  const { finish, ground } = g;
  const u = edge.len * .5, width = Math.min(5.4,edge.len-.52);
  const [x,y] = wallPoint(edge,u,.58);
  const z = ground+finish.ground-.24;
  const { ux,uy } = edge;
  // Closed balcony slab intersects the bearing wall by 4 cm.
  // Align the cast front with the slab nose instead of leaving a 1 cm
  // ledge which quantises into the parapet at street-end distances.
  box(mesh,x,y,z,ux,uy,width,1.24,.24,finish.fabric ? 0xc6b79f : 0xf2e5cd,3);
  const [a,b] = wallPoint(edge,u,finish.fabric ? 1.125 : 1.115);
  box(mesh,a,b,z+.24,ux,uy,width,.15,.86,0xc6b79f,finish.fabric ? 0 : 1);
  for (const sign of [-1,1]) {
    const [l,r] = wallPoint(edge,u+sign*(width-.15)*.5,finish.fabric ? .52 : .51);
    box(mesh,l,r,z+.24,ux,uy,.15,1.06,.86,0xc6b79f);
  }
  // The flush rail shares its bottom perimeter with the open front
  // parapet. No interior cap or overlapping underside in the roof batch.
  if (finish.fabric) box(mesh,a,b,z+1.1,ux,uy,width,.15,.09,0x443933);
  else box(mesh,a,b,z+1.1,ux,uy,width+.04,.19,.09,0x443933,3);
}

// A small lean-to against a clear short side. The roof drops away from
// the house. The shared wall closes its back. No inferred parcel boundary.
function leanTo(g, edge, b, env, mesh, face) {
  const a = .48, end = a+3.1, d = 2.15;
  if (edge.len < end+.4 || g.eave-g.ground < (g.finish.farm===MONTE ? 2.68 : 3.2) ||
      !exteriorRunClear(edge,a,end,d,b,g.ground,env.tile,env.neighbours,env.context.street())) return;
  const at = (u,v,z) => wallPoint(edge,u,v,z);
  const samples = [a,end,(a+end)*.5].map(u => {
    const [x,y] = at(u,d);
    return env.sampleSynthetic?.(x,y) ?? g.ground;
  });
  if (samples.some(h => Math.abs(h-g.ground) > .55)) return;
  const base = Math.min(g.bottom,...samples)-.22;
  const high = Math.min(g.eave-.13,g.ground+2.94), low = high-.58;
  const l = at(a,d,low), r = at(end,d,low), p = at(a,0,high), q = at(end,0,high);
  const lime=g.finish.farm===MONTE ? 0xf6ebd6 : g.finish.color;
  face(mesh,[at(a,d,base),at(end,d,base),r,l],lime);
  face(mesh,[at(a,0,base),at(a,d,base),l,p],lime);
  face(mesh,[at(end,d,base),at(end,0,base),q,r],lime);
  face(mesh,[l,r,q,p],g.finish.slate ? 0x504e49 : 0xa4462b);
}

export function houseBatch(env, opts) {
  if (env.detail !== 1 || env.tile.level !== 0 || opts.houses === false ||
      !['high','medium'].includes(opts.quality) || env.tile.zone > 1) return;
  const plans = [];
  const farms=env.tile.zone===0 && opts.ruralPolish!==false ? farmContext(env.tile,env.neighbours) : null;
  let roads;
  return {
    // In predominantly low-rise tiles leave enough room for eaves even
    // if one apartment would otherwise consume the entire detail budget.
    get district() { return plans.length >= 10 && plans.length > env.tile.buildings.length*.4; },
    prepare(b,g) {
      const { finish:f, area, ring, holes, centre, ground, eave } = g;
      const x = ring.reduce((s,p)=>s+p[0],0)/ring.length;
      const y = ring.reduce((s,p)=>s+p[1],0)/ring.length;
      const farm = farms && b.caop && b.levels<=3 && farms(b,g,x,y);
      if (!farm && (!domestic.has(f.arch) || !regions.has(f.style) || f.arch !== b.archetype ||
          centre || f.variant || f.porto || f.town || f.schist || f.material === MAT.GLASS ||
          b.flags & (BF.HISTORIC | BF.PART | BF.LANDMARK | BF.HAS_SHOPS) ||
          b.landmark || b.tags?.shop || b.tags?.amenity || holes.length ||
          !(b.levels >= 1 && b.levels <= 3) || area < 35 || area > 550 ||
          g.roofShape === ROOF.NONE || eave-ground < 2.35)) return;
      const dist = opts.detailCenter ? Math.hypot(x-opts.detailCenter[0],y-opts.detailCenter[1]) : 0;
      const decorate = dist <= Math.min(800,opts.detailRadius ?? 800);
      // Keep the garage and farm wall recipes stable wherever the tile's
      // physical apertures are available.
      if (!decorate && !opts.nearWindowReveals) return;
      const edges = minhoEdges(ring).filter(e=>e.len>=4).sort((a,b)=>b.len-a.len);
      if (!edges.length) return;
      if (farm) {
        farmFinish(farm,b,g);
        const plan={b,g,edges,x,y,score:3*Math.sqrt(area)*(1+f.seed)/(1+dist)};
        if (decorate) plans.push(plan);
        return plan;
      }
      roads ??= frontageIndex(env.tile,env.neighbours);
      const front = edges.find(e=>roads(e) && !env.context.street().partyRanges(e,ground,b,.2).length);
      const garage = front && front.len >= 7 && f.arch !== ARCH.RURAL_HOUSE &&
        f.style !== STYLE.ALENTEJO_WHITE && f.ground >= 2.4 && f.rawSeed%4 !== 0;
      let code, bearing;
      f.house = (a,u,start,end) => {
        if (!u) {
          bearing = edges.find(e=>e.a[0] === a[0] && e.a[1] === a[1]);
          code = garage && bearing === front ? 240 : 208;
        }
        if (bearing) {
          bearing.first ??= start;
          bearing.end = end;
        }
        return code;
      };
      if (g.pitch && !f.slate && !f.roof?.covering?.includes('thatch'))
        f.clay = [0x99432c,0xc26840,0xb24b2a,0xd58455][(f.rawSeed>>>9)&3];
      const score = (front ? 1.2 : 1)*Math.sqrt(area)*(1+f.seed)/(1+dist);
      const plan = { b,g,edges,front,x,y,score };
      if (decorate) plans.push(plan);
      return plan;
    },
    emit(meshes,base,face,box,stair,ledge,pierced,facadeRelief = 0) {
      if (!plans.length) return;
      const total = [...meshes.values()].reduce((s,m)=>s+m.indexCount/3,0) - facadeRelief;
      // Subtract both previous batches, including any modern details
      // already merged into the roof. Small isolated tiles fit one house.
      const historicMinho = env.centres.some(c=>c.style === STYLE.MINHO_GRANITE);
      const limit = (historicMinho ? .05 : .14)*(opts.quality === 'medium' ? .5 : 1);
      let budget = Math.floor(Math.max(base*limit,base<120 ? 150*limit/.14 : 0))-(total-base);
      plans.sort((a,b)=>b.score-a.score || a.b.id-b.b.id);
      for (const plan of plans) {
        if (budget < 8) break;
        const { b,g,front,edges,x,y } = plan;
        const farm=g.finish.farm;
        if (!farm && (!g.pitch || plan.decorated)) continue;
        const mesh=meshes.get(g.pitch ? 'bld.roof.tile' : 'bld.roof.flat');
        if (!mesh) continue;
        const { finish:f, ground,eave,pitch } = g;
        const rural = f.arch === ARCH.RURAL_HOUSE;
        const start = mesh.count, first = mesh.indexCount;
        const seed = f.rawSeed;
        const street = env.context.street();
        const clear = (edge,d) => !street.partyRanges(edge,ground,b,d).length &&
          !street.partyRanges(edge,ground,b,.06).length;
        const wall = front ?? edges.find(e=>clear(e,.5));
        const full = plans.length <= 3;
        const multi = b.levels > 1 && eave-ground-f.ground > 1.85;
        const room = cost => budget-(mesh.indexCount-first)/3 >= cost && (full || start === mesh.count);
        if (farm) {
          const fits=cost=>budget-(mesh.indexCount-first)/3>=cost;
          if (farm===MONTE) {
            if (!plan.decorated && fits(20)) chimney(g,mesh,box);
            if (fits(40)) farmCourt(plan,env,mesh,box);
            const side=edges.find(e=>Math.abs(e.ux*edges[0].ux+e.uy*edges[0].uy)<.35);
            if (side && fits(8)) leanTo(g,side,b,env,mesh,face);
          } else if (farm===BARROCAL && !plan.decorated && fits(60) && (!pitch || pitch.heightAt)) {
            pierced(mesh,g.ring,pitch,plan.deck,f.seed,true,true,true);
          } else if ((farm===GRANITE || farm===XISTO) && multi && !plan.decorated && fits(76)) {
            const site=env.stairSite(g.ring,b,f,g);
            if (site && fits(site.open ? openStairTriangles(site) : 6*(site.steps+1)+28))
              stair(b,mesh,site,farm===XISTO ? 0x796351 : 0x999081,true,.065);
          }
        } else {
          if (rural && granite.has(f.style) && multi && room(110) && (seed%3 === 0 || full)) {
            const site = env.stairSite(g.ring,b,f,g);
            if (site && room(site.open ? openStairTriangles(site) : 6*(site.steps+1)+2)) {
              stair(b,mesh,site,0x989183,false,.065);
              plan.exteriorAccess = true;
            }
          }
          if (rural && mesh.count === start && room(8) && seed%4 === 1) {
            const side = wall && edges.find(e=>Math.abs(e.ux*wall.ux+e.uy*wall.uy)<.4);
            if (side) leanTo(g,side,b,env,mesh,face);
          }
          if (!rural && !f.village?.balcony && multi && wall?.first !== undefined && room(54) && (seed%5 === 1 || full) &&
              exteriorRunClear(wall,.2,wall.len-.2,1.21,b,ground,env.tile,env.neighbours,street)) {
            porch(g,wall,mesh,box);
            plan.exteriorAccess = true;
            const appearance = meshes.get('bld.facade').attrs.aAppearance.array;
            for (let i=wall.first;i<wall.end;i++) appearance[i*4+1] |= PORCH;
          }
          if (room(20) && (seed%3 === 0 || full || !wall)) chimney(g,mesh,box);
        }
        if (!f.village?.eaves && farm!==BARROCAL &&
            (farm ? budget-(mesh.indexCount-first)/3>=10 : room(10)) && pitch?.heightAt) {
          const run = edges.find(e=>clear(e,.54) &&
            pitch.heightAt(wallPoint(e,e.len*.5,0)) <= eave+.08);
          if (run) {
            const seat=opts.coastPolish===false ? eave : corniceSeat(pitch,run,eave)+.045;
            if (Number.isFinite(seat) && seat>ground+1.6)
              ledge(mesh,face,run,.015,run.len-.015,.52,seat-.27,.27,f.slate ? 0x474748 : 0x963c24,g.roofTone,
                opts.coastPolish===false ? 0 : .075);
          }
        }
        if (mesh.count === start) continue;
        budget -= (mesh.indexCount-first)/3;
        mesh.roofDetail?.fill(128 | ROOF_SURFACE.stack,start,mesh.count);
        if (mesh.uvs) mesh.roofFinish.fill(Math.min(65535,Math.max(32768,36864+Math.round((ground+g.top)*4))),start,mesh.count);
        if (mesh.uvs) for (let i=start;i<mesh.count;i++) {
          mesh.uvs[i*2] = x+8192;
          mesh.uvs[i*2+1] = -y;
        }
        opts.onGeometry?.(b,mesh.key,first,mesh.indexCount);
      }
    },
  };
}
