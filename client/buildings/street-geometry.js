import { ARCH, BF, STYLE } from '../../shared/enums.js';
import { scale } from '../engine/quality-budgets.js';
import { RICH_REVEAL_FRONT } from './facade-relief.js';
import { STREET_PERIOD } from './historic-streets.js';
import { heroOpeningsEnabled } from './hero-openings.js';
import { frontageIndex } from './modern-frontage.js';
import { wallPoint } from './vernacular-details.js';

const protectedFlags = BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
const streetTriangleLimit = { low: 0, medium: 0, high: 1600 };
const streetTriangleShare = { low: 0, medium: 0, high: .065 };
const trims = { granite: 0xb3a99a, limestone: 0xddcdb3, paint: 0xdfd7c7, iron: 0x383c3c, aluminium: 0x565c5c };

export function streetGeometry(tile, opts, street) {
  if ((tile.level ?? opts.level ?? 0) !== 0 || !opts.nearWindowReveals ||
      (opts.quality !== 'high' && opts.quality !== 'ultra')) return;
  const searchRoads = frontageIndex(tile, opts.neighbours, true, true);
  const hosts = new WeakMap();
  const jobs = { balconies: [], roofEdges: [], doors: [], bands: [] };
  const ultra = opts.quality === 'ultra';
  // Hero openings build their own doorways and balconies.
  const heroOpenings = heroOpeningsEnabled(opts);
  const farEnough = (edge, u0, u1, z, out, building) =>
    !street().partyRanges(edge, z, building, out).some(([a,b]) => a < u1 && b > u0);

  function add(host, edge, kind, z, cost, emit, priority = 0) {
    const road = searchRoads(edge);
    if (!road) return;
    const score = road.priority*20 - Math.abs(road.setback-5)*.8 + Math.min(edge.len,18)*.4 + priority;
    const [x,y] = wallPoint(edge, edge.len*.5, 0);
    jobs[kind].push({ host, edge, z, cost, emit, score, sector: `${Math.floor(x/64)}/${Math.floor(y/64)}` });
  }

  function collect(building, geometry, roof, color, gradeAt) {
    const { ring, finish, min, pitch, ground, eave, top } = geometry;
    if (building.landmark || building.heritage || building.flags & protectedFlags ||
        finish.key !== 'bld.facade' || finish.utility || geometry.roofOnly || geometry.estateRoof !== undefined ||
        min > .02 || finish.historicStreet === STREET_PERIOD.projectedTimber || !roof.roofDetail ||
        finish.roof?.covering === 'thatch') return;
    const historic = Boolean(finish.historicStreet) || finish.porto || finish.arch === ARCH.POMBALINE_BLOCK;
    const masonry = finish.historicStreet >= STREET_PERIOD.granite && finish.historicStreet <= STREET_PERIOD.timber ||
      finish.style === STYLE.PORTO_HISTORIC || finish.style === STYLE.MINHO_GRANITE || finish.style === STYLE.BEIRA_GRANITE;
    const host = { building, geometry, roof, gradeAt, historic, tone: masonry ? trims.granite : historic ? trims.limestone : trims.paint };
    hosts.set(building, host);
    for (let i=0; i<ring.length; i++) {
      const a = ring[i], b = ring[(i+1)%ring.length];
      const dx = b[0]-a[0], dy = b[1]-a[1], len = Math.hypot(dx,dy);
      if (len < 2.8) continue;
      const edge = { a,b,len,ux:dx/len,uy:dy/len };
      const first = .08, last = len-.08;
      const middle = wallPoint(edge,len*.5,0);
      const seat = pitch?.heightAt ? Math.min(eave, pitch.heightAt(a), pitch.heightAt(b), pitch.heightAt(middle)) :
        Math.min(top, eave);
      if (!(seat > ground+2)) continue;
      if (pitch && pitch.heightAt?.(middle) <= eave+.08 && !geometry.minho) {
        add(host,edge,'roofEdges',seat,20,({ ledge, face }) => {
          if (!farEnough(edge,first,last,seat-.10,.35,building)) return;
          ledge(roof,face,edge,first,last,.275,seat-.133,.085,color,color,.025);
          ledge(roof,face,edge,first,last,.338,seat-.145,.083,0x646060,0x9b9792,-.25);
        });
      }
      const cornice = historic || !pitch;
      if (cornice || finish.floor >= 2.3 && finish.ground+1 < seat-ground) {
        add(host,edge,'bands',seat,cornice ? 20 : 10,({ ledge, face }) => {
          if (cornice && farEnough(edge,first,last,seat-.22,.18,building))
            ledge(roof,face,edge,first,last,historic ? .162 : .116,seat-.298,.105,host.tone,host.tone,.024);
          const stringZ = ground+finish.ground+.028;
          if (stringZ+.45 < seat && farEnough(edge,first,last,stringZ,.10,building))
            ledge(roof,face,edge,first,last,historic ? .089 : .064,stringZ,.068,host.tone,host.tone,.018);
        });
      }
    }
  }

  function opening(building, wall, aperture, range) {
    const host = hosts.get(building);
    if (!host || heroOpenings) return;
    const { roof, geometry, historic, gradeAt, tone } = host;
    const { finish, ground } = geometry;
    const { a,b,length:len,nx,nz } = wall;
    const edge = { a,b,len,ux:nz,uy:nx };
    const { x0,x1,z0,z1,storey,kind } = aperture;
    const width = x1-x0;
    const centre = (x0+x1)*.5;
    if (kind === 'door' && storey === 0 && width > .58 && gradeAt) {
      const border = historic ? .082 : .056;
      if (x0 < border+.03 || x1 > len-border-.03) return;
      add(host,edge,'doors',ground+z0,40,({ box }) => {
        const base = ground+z0, head = ground+z1;
        if (!farEnough(edge,x0-border,x1+border,base+.14,.37,building)) return;
        const put = (u, out, z, w, d, h) => {
          const [x,y] = wallPoint(edge,u,out);
          box(roof,x,y,z,edge.ux,edge.uy,w,d,h,tone);
        };
        put(x0-border*.5,.014,base,border,.065,head-base);
        put(x1+border*.5,.014,base,border,.065,head-base);
        put(centre,.014,head,width+2*border,.065,border);
        const at = (u,d) => gradeAt(...wallPoint(edge,u,d).slice(0,2));
        const samples = [at(x0,.04),at(x1,.04),at(x0,.30),at(x1,.30)];
        const foot = Math.min(...samples)-.04;
        if (Number.isFinite(foot) && base-foot >= .06 && base-foot <= .24 && base-Math.max(...samples)>.012)
          put(centre,.122,foot,width+2*border,.36,base-foot);
      });
    }
    if (kind !== 'window' || storey < 1 || width < .58 || x0 < .1 || x1 > len-.1) return;
    const floor = ground+finish.ground+(storey-1)*finish.floor;
    const french = historic && finish.historicStreet < STREET_PERIOD.algarve &&
      (finish.historicStreet || finish.porto) && z1-z0 > 1.35 && ground+z0-floor < .32;
    if (!aperture.loggia && !french || finish.porto && storey === 1) return;
    const lowest = aperture.loggia ? floor+.025 : ground+z0-.028;
    const projection = french ? .48 : .82;
    const first = Math.max(.05,x0-(french ? .19 : .25)), last = Math.min(len-.05,x1+(french ? .19 : .25));
    const bars = Math.max(3,Math.min(ultra ? 12 : 7,Math.round((last-first)/(ultra ? .14 : .22))));
    // A pitched wall fragment inherits the original bay grid. Keep its
    // low French-window balcony competitive with the unsplit frontages.
    const priority = french && storey===1 && len<6 && wall.frontageWidth-len>.25 ? 25 : 0;
    add(host,edge,'balconies',lowest,22+bars*2,({ ledge, face, box }) => {
      if (!farEnough(edge,first,last,lowest+.16,projection,building)) return;
      ledge(roof,face,edge,first,last,projection,lowest-.125,.125,tone,tone,.035);
      const rail = french ? trims.iron : trims.aluminium;
      const out = projection-.048, high = lowest+(french ? .89 : .96);
      const [x,y] = wallPoint(edge,(first+last)*.5,out);
      box(roof,x,y,high,edge.ux,edge.uy,last-first,.048,.045,rail);
      for (let j=0; j<bars; j++) {
        const u = first+.035+j*(last-first-.07)/(bars-1);
        const w = french ? .018 : .023;
        face(roof,[wallPoint(edge,u-w,out,lowest),wallPoint(edge,u+w,out,lowest),
          wallPoint(edge,u+w,out,high),wallPoint(edge,u-w,out,high)],rail);
      }
      if (ultra) {
        const z = lowest+.12;
        face(roof,[wallPoint(edge,first,out,z-.019),wallPoint(edge,last,out,z-.019),
          wallPoint(edge,last,out,z+.019),wallPoint(edge,first,out,z+.019)],rail);
      }
      if (range?.mesh && Number.isInteger(range.backingFirst)) {
        const words = range.mesh.attrs.aAppearance.array;
        for (let i=range.backingFirst; i<range.backingFirst+4; i++) words[i*4] |= RICH_REVEAL_FRONT;
      }
    }, priority);
  }

  function emit(triangles, draw, mark) {
    const additional = table => scale(table,opts.quality)-table.high;
    const allowance = Math.floor(Math.min(additional(streetTriangleLimit),triangles*additional(streetTriangleShare)));
    if (allowance < 10) return;
    let spare = allowance;
    const usage = {};
    for (const [kind, share] of [['balconies',.42],['roofEdges',.23],['doors',.18],['bands',1]]) {
      const selected = jobs[kind];
      const usedBySector = new Map();
      const claimed = new Set();
      let available = Math.min(spare, Math.floor(allowance*share)), used = 0;
      while (available >= 10) {
        let best, highest = -Infinity;
        for (const job of selected) {
          if (claimed.has(job) || job.cost > available) continue;
          const score = job.score - 2*job.z/100 - 36*(usedBySector.get(job.sector) ?? 0);
          if (score > highest || score === highest && job.host.building.id < best.host.building.id) {
            best = job;
            highest = score;
          }
        }
        if (!best) break;
        claimed.add(best);
        const { roof,building } = best.host;
        const first = roof.indexCount, start = roof.count;
        best.emit(draw);
        const added = (roof.indexCount-first)/3;
        if (!added) continue;
        mark(roof,start);
        usedBySector.set(best.sector,(usedBySector.get(best.sector) ?? 0)+1);
        available -= added;
        used += added;
        opts.onStreetGeometry?.(building, kind, { key:roof.key,first,end:roof.indexCount });
      }
      spare -= used;
      usage[kind] = used;
    }
    opts.onStreetGeometryBudget?.({ allowance, used:allowance-spare, ...usage });
  }

  return { collect, opening, emit };
}
