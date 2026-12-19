import { frontOf } from './wave8-geometry.js';
import { edgeBetween, footing, frontAt, grade, pitched, wallTrace } from './w233-geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { quad, triangle } from './geometry.js';
import { groundedBase } from './wall-terrain.js';

function bay(front, u, base, width, height, withTrim) {
  if (withTrim) front.box('granite', u, base - .10, width + .17, height + .21, .14, .065);
  front.box('dark', u, base, width, height, .083, .15);
}

function cross(g, x, y, z, height, key = 'granite') {
  g.box(key, x, y, z, height * .16, height, height * .16);
  g.box(key, x, y + height * .61, z, height * .62, height * .14, height * .15);
}

function downhillEdge(g, part) {
  const ring = part.points[0];
  // Split independent wings by their own façades, looking down towards the sea.
  const heading = g.siteYaw + 12 * Math.PI / 180;
  const east = Math.sin(heading), south = Math.cos(heading);
  let best, weight = -Infinity;
  for (const [i, a] of ring.entries()) {
    const edge = edgeBetween(a, ring[(i + 1) % ring.length]);
    const facing = east * Math.sin(edge.yaw) + south * Math.cos(edge.yaw);
    const score = edge.w * (facing + .15);
    if (score > weight) {
      best = {i,edge};
      weight = score;
    }
  }
  return best;
}

function downhillFront(g,p) {
  return frontOf(g,p,downhillEdge(g,p).edge);
}

function niche(g,face,low,top,width,head,depth) {
  const {w,rect,point}=face, mid=w/2, half=width/2, spring=head-half*.57;
  const at=(u,y,d=0)=>point(mid+u,y,d);
  rect('white',0,mid-half,low,top);
  rect('white',mid+half,w,low,top);
  const arc=[[-half,spring],[-half*.72,head-half*.16],[0,head],[half*.72,head-half*.16],[half,spring]];
  for(let i=1;i<arc.length;i++) {
    const [u,y]=arc[i-1],[v,t]=arc[i];
    quad(g,'white',at(u,y),at(v,t),at(v,top),at(u,top));
    quad(g,'white',at(v,t),at(u,y),at(u,y,depth),at(v,t,depth));
    triangle(g,'white',at(0,low,depth),at(v,t,depth),at(u,y,depth));
  }
  for(const s of [-1,1]) {
    const u=s*half;
    const jamb=[at(u,low),at(u,spring),at(u,spring,depth),at(u,low,depth)];
    quad(g,'white',...(s<0?jamb.reverse():jamb));
    const pane=[at(0,low,depth),at(u,low,depth),at(u,spring,depth)];
    triangle(g,'white',...(s<0?pane.reverse():pane));
  }
  quad(g,'white',at(-half,low),at(half,low),at(half,low,depth),at(-half,low,depth));
}

// The whitewashed espaldanha bell-gable and corner pinnacles of the
// ruined hillside chapels. Drawn on the shared envelope so every tier
// keeps the same silhouette.
function bellGable(e, front, { base, top, width }) {
  const hw = width / 2, pier = width * .24, d = -.16;
  const sill = base + .34, spring = top - .82, head = spring + .28;
  const panel = (a, b, y0, y1) => quad(e, 'white',
    front.point(a, y0, d), front.point(b, y0, d),
    front.point(b, y1, d), front.point(a, y1, d));
  panel(-hw, hw, base, sill);
  panel(-hw, -hw + pier, sill, spring);
  panel(hw - pier, hw, sill, spring);
  panel(-hw, hw, spring, head);
  quad(e, 'white', front.point(-hw, spring, .06), front.point(hw, spring, .06),
    front.point(hw, sill, .06), front.point(-hw, sill, .06));
  triangle(e, 'white', front.point(-hw, head, d), front.point(hw, head, d),
    front.point(0, top, d));
  for (const s of [-1, 1]) {
    quad(e, 'tile', front.point(s * (hw + .06), head, d - .03),
      front.point(0, top + .05, d - .03), front.point(0, top + .05, .03),
      front.point(s * (hw + .06), head, .03));
  }
}

function pinnacle(e, front, u, base, height, width) {
  const hw = width / 2, d = -.12, shoulder = base + height * .72;
  quad(e, 'white', front.point(u - hw, base, d), front.point(u + hw, base, d),
    front.point(u + hw, shoulder, d), front.point(u - hw, shoulder, d));
  triangle(e, 'white', front.point(u - hw, shoulder, d), front.point(u + hw, shoulder, d),
    front.point(u, base + height, d));
}

const velhoCrosses = new Set([677906808, 677906800, 1080206727, 1080206728, 1080206730]);

function ridgeChimney(e, x, z, base, top, half) {
  const b = half * 1.28, c = b * .45, t = top + .18;
  quad(e, 'white', [x + half, base, z - half], [x - half, base, z - half],
    [x - half, top, z - half], [x + half, top, z - half]);
  quad(e, 'white', [x - half, base, z + half], [x + half, base, z + half],
    [x + half, top, z + half], [x - half, top, z + half]);
  quad(e, 'white', [x + half, base, z + half], [x + half, base, z - half],
    [x + half, top, z - half], [x + half, top, z + half]);
  quad(e, 'white', [x - half, base, z - half], [x - half, base, z + half],
    [x - half, top, z + half], [x - half, top, z - half]);
  quad(e, 'tile', [x + b, top, z - b], [x - b, top, z - b], [x - c, t, z - c], [x + c, t, z - c]);
  quad(e, 'tile', [x - b, top, z + b], [x + b, top, z + b], [x + c, t, z + c], [x - c, t, z + c]);
  quad(e, 'tile', [x + b, top, z + b], [x + b, top, z - b], [x + c, t, z - c], [x + c, t, z + c]);
  quad(e, 'tile', [x - b, top, z - b], [x - b, top, z + b], [x - c, t, z + c], [x - c, t, z - c]);
}

function conventRange(g, part, widthClass) {
  const y = grade(g, part);
  const eave = widthClass === 2 ? 5.85 : widthClass === 1 ? 4.35 : 2.85;
  const roof = widthClass === 2 ? 1.53 : widthClass === 1 ? 1.24 : .93;
  pitched(g, part, 'white', 'tile', footing(g, part), y + eave, roof);
  if (!g.detail) return;
  const front = downhillFront(g, part);
  const count = Math.max(1, Math.round(front.w / (g.detail === 2 ? 3.25 : 5.30)));
  if (front.w < 1.5) return;
  for (let i = 0; i < count; i++) {
    const u = ((i + .5) / count - .5) * front.w;
    const isDoor = i === Math.floor(count / 2);
    bay(front, u, y + (isDoor ? .07 : 1.31), isDoor ? .77 : .49, isDoor ? 1.90 : .72, g.detail === 2);
    if (widthClass === 2 && g.detail === 2) bay(front, u, y + 3.65, .61, .85, true);
  }
  if (g.landmarkId === 'convento-da-arrabida') {
    const band = widthClass === 2 ? 3.42 : widthClass === 1 ? 3.28 : 2.40;
    if (g.detail === 2 || widthClass >= 1) front.box('granite', 0, y + band, front.w * .86, .14, .12, .10);
    if (g.detail === 2) {
      if (widthClass === 2) {
        for (const s of [-1, 1]) front.box('granite', s * (front.w / 2 - .24), y + .28, .36, 2.75, .14, .09);
        front.box('granite', -.58, y + .07, .17, 1.92, .13, .09);
        front.box('granite', .58, y + .07, .17, 1.92, .13, .09);
      } else if (widthClass === 1) {
        for (const s of [-1, 1]) front.box('granite', s * (front.w / 2 - .22), y + .2, .32, 2.2, .13, .09);
      }
    }
  }
}

function conventChapel(g, part, upper = false) {
  const y = grade(g, part), [x, z] = part.at;
  const eave = upper ? 3.65 : 5.46, rise = upper ? 1.25 : 1.61;
  const base=footing(g,part), {i,edge}=downhillEdge(g,part), front=frontOf(g,part,edge);
  const width=Math.min(.99,edge.w*.47);
  pitched(g, part, 'white', 'tile', base, y + eave, rise, undefined,true);
  if(g.commonEnvelopes!==false) {
    const envelope=g.commonEnvelopes??g;
    walls(envelope,part,face=>{
      const {w,rect}=face;
      if(face.i!==i || !face.outer) return rect('white',0,w,base,y+eave);
      rect('white',0,w,base,y+.09);
      niche(envelope,face,y+.09,y+eave,width,y+2.29,.19);
    });
    if (upper) {
      if (part.id === 677906804) {
        bellGable(envelope, front, { base: y + eave - .06, top: y + eave + 1.72, width: 1.46 });
      } else {
        for (const s of [-1, 1]) pinnacle(envelope, front, s * (edge.w * .5 - .36), y + eave - .08, .96, .42);
      }
    } else if (part.id === 251058870) {
      bellGable(envelope, front, { base: y + eave - .06, top: y + eave + 2.34, width: 1.82 });
      for (const s of [-1, 1]) pinnacle(envelope, front, s * (edge.w * .5 - .42), y + eave - .08, 1.06, .46);
    }
  }
  const [dx, , dz] = front.point(0, 0, -.62);
  cross(g, dx, y + eave + .61, dz, upper ? .74 : 1.0, 'white');
  if (!g.detail) return;
  // The door sits behind the plaster arch. The stone step is inside
  // the measured wall thickness and reaches the bottom of the reveal.
  front.box('dark',0,y+.10,width*.88,1.88,.04,-.16);
  front.box('granite',0,y+.06,width,.07,.17,-.095);
  if (upper) {
    if (part.id === 677906804) {
      // The bell hangs in the espaldanha opening; dressed granite jambs
      // and lintel frame the portal below at near distance.
      front.box('dark', 0, y + eave + .68, .34, .58, .09, .04);
      if (g.detail === 2) {
        front.box('granite', -.66, y + .42, .16, 2.02, .13, .08);
        front.box('granite', .66, y + .42, .16, 2.02, .13, .08);
        front.box('granite', 0, y + 2.44, 1.48, .16, .15, .08);
      }
    } else front.box('dark', 0, y + eave + .36, .28, .46, .08, .04);
    return;
  }
  bay(front, 0, y + 3.31, .49, .69, true);
  front.box('granite', -.93, y + 2.67, .39, .64, .18, .16);
  if (g.detail === 2) {
    g.box('white', x, y + eave + .44, z, .92, 1.28, .62);
    g.box('dark', x, y + eave + 1.10, z + .34, .41, .47, .09);
    g.box('tile', x, y + eave + 1.70, z, .99, .14, .76);
  }
  if (part.id === 251058870) {
    front.box('granite', 0, y + eave - .86, front.w * .8, .16, .13, .10);
    if (g.detail === 2) {
      for (const s of [-1, 1]) front.box('granite', s * .74, y + .1, .18, 2.15, .14, .09);
      front.box('granite', 0, y + 2.42, 1.8, .17, .16, .09);
    }
  }
}

function roofedOratory(g, part) {
  const [x, z] = part.at, y = grade(g, part), base = footing(g, part);
  const ring = part.points[0], radius = Math.max(...ring.map(p => Math.hypot(p[0] - x, p[1] - z)));
  pitched(g, part, 'white', 'white', base, y + 1.88, 0);
  const ruined = part.id === 1080206730;
  if (ruined) {
    g.cylinder('white', x, y + 1.81, z, radius * .83, .31, 8, .89);
  } else if (g.commonEnvelopes!==false) {
    // The white Passion oratories have a rounded cap on a low cornice.
    // Adjacent rings share their edges, avoiding the old overlapping cones.
    const envelope=g.commonEnvelopes??g;
    const profile=[[.78,1.87],[.86,1.93],[.8,2.1],[.62,2.36],[.36,2.58],[.18,2.72],[0,2.81]];
    const point=(j,k)=>{
      const a=j*Math.PI/4,[r,h]=profile[k];
      return [x+radius*r*Math.cos(a),y+h,z-radius*r*Math.sin(a)];
    };
    for(let i=0;i<8;i++) for(let k=1;k<profile.length;k++)
      quad(envelope,'white',point(i,k-1),point(i+1,k-1),point(i+1,k),point(i,k));
  }
  if (g.detail) bay(downhillFront(g, part), 0, y + .34, .42, 1.12, g.detail === 2);
  if (velhoCrosses.has(part.id)) cross(g, x, y + (ruined ? 2.07 : 2.70), z, .64, 'white');
}

export function conventNovo(g, parts) {
  if (g.commonEnvelopes !== false) {
    const envelope = g.commonEnvelopes ?? g;
    for (const [id, x, z, eave, rise] of [
      [246548842, -25, -86, 5.85, 1.53], [246548842, -10, -94, 5.85, 1.53],
      [251058881, 207, 50.6, 4.35, 1.24], [251058871, 124, 42.3, 4.35, 1.24],
    ]) {
      const part = parts.find(p => p.id === id), y = grade(g, part);
      ridgeChimney(envelope, x, z, y + eave + rise * .18, y + eave + rise + .92, .34);
    }
  }
  for (const part of parts) {
    switch (part.role) {
      case 'precinct':
        break;
      case 'church':
        conventChapel(g, part);
        break;
      case 'refectory': {
        conventRange(g, part, 1);
        const [x, z] = part.at, y = grade(g, part);
        g.cylinder('white', x, y + 4.98, z, 1.02, 2.3, 10, .45);
        g.cylinder('tile', x, y + 7.25, z, .53, .21, 10);
        break;
      }
      default:
        conventRange(g, part, part.role === 'guesthouse' ? 2 : part.role === 'range' ? 1 : 0);
    }
  }
}

export function conventVelho(g, parts) {
  for (const part of parts) {
    if (part.role === 'oratory') roofedOratory(g, part);
    else if (part.role === 'upper-chapel') conventChapel(g, part, true);
    else {
      conventRange(g, part, 0);
      if (part.role === 'hermitage') {
        const [x, z] = part.at;
        cross(g, x, grade(g, part) + 3.52, z, .74, 'white');
      }
    }
  }
}

function fort(g, part) {
  const [x, z] = part.at, y = grade(g, part), bottom = footing(g, part);
  const deck = y + 2.14;
  if (g.geographicElevation) {
    if (g.commonEnvelopes !== false) {
      const envelope = g.commonEnvelopes ?? g;
      walls(envelope,part,face=>groundedBase(envelope,face,'granite',part,bottom,deck));
      envelope.flattenSurveyRings = true;
      roof(envelope,part,'granite',deck);
    }
  } else pitched(g, part, 'granite', 'granite', bottom, deck, 0);
  const ring = part.points[0];
  const outer = ring.map(([x, z]) => [x, z, deck + .42]);
  // Open the road-facing approach while keeping the surveyed seaward circuit.
  const through = [2, 1, 0, 11, 10, 9, 8, 7, 6, 5, 4, 3].map(index => outer[index]);
  wallTrace(g, through, 'white', .72, .82, .44);
  const keepPlan = [[6.0, -7.5], [12.4, -4.3], [16.4, -12.4], [10.0, -15.6]]
    .map(([dx, dz]) => [x + dx, z + dz]);
  const keep = { at: [x + 11.2, z - 10.1], points: [keepPlan] };
  pitched(g, keep, 'white', 'tile', deck, deck + 3.66, 1.65);
  const approach = frontAt(g, keep, 0);
  if (g.detail) {
    bay(approach, .60, deck + .13, 1.35, 2.26, true);
    approach.box('granite', .60, deck + 2.75, .48, .54, .23, .16);
    for (const u of [-2.03, 2.46]) bay(approach, u, deck + 1.45, .54, .82, g.detail === 2);
    if (g.detail === 2) approach.box('granite', -1.02, deck + 2.76, .64, .28, .22, .18);
  }
  const [tx, tz] = ring[7];
  const cx = tx + (x - tx) * .10, cz = tz + (z - tz) * .10;
  g.cylinder('white', cx, deck - .20, cz, .92, 1.99, 8);
  g.cylinder('granite', cx, deck + 1.73, cz, 1.04, .20, 8);
  g.cylinder('white', cx, deck + 1.90, cz, .91, .79, 8, .08);
}

function coveHouse(g, part) {
  const y = grade(g, part), restaurant = part.role === 'restaurant';
  const floors = part.id === 423141991 || restaurant ? 1 : 2;
  const eave = floors === 2 ? 5.65 : 3.35;
  pitched(g, part, 'white', 'tile', footing(g, part), y + eave, floors === 2 ? 1.28 : .95);
  if (!g.detail || (g.detail === 1 && !restaurant)) return;
  const front = downhillFront(g, part);
  const count = Math.max(1, Math.round(front.w / 3.4));
  for (let i = 0; i < count; i++) {
    const u = ((i + .5) / count - .5) * front.w;
    const door = i === 0;
    bay(front, u, y + (door ? .05 : 1.04), restaurant ? 1.54 : .80, door ? 2.21 : 1.22, door);
    if (floors === 2) bay(front, u, y + 3.40, .78, 1.25, g.detail === 2);
    if (g.detail === 2 && !door && floors === 2) front.box('granite', u, y + 3.22, .98, .15, .31, .22);
  }
  if (restaurant) front.box('tile', 0, y + 2.41, front.w * .91, .16, .64, .32);
}

export function portinho(g, parts) {
  for (const part of parts) {
    if (part.role === 'fort') fort(g, part);
    else if (part.type === 'b') coveHouse(g, part);
  }
}
