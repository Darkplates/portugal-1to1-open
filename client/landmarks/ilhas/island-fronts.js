import { rebaseFooting } from './fort-footings.js';
import { fortFootings } from './rampart-surveys.js';
import { turned } from './w346-models.js';
import { frieze } from './inscriptions.js';
import { parishFronts } from './parish-fronts.js';
import { waterfront, parish, praia, pitched, entranceFrame, madalena } from './survey-fronts.js';
import { stations, lightStation } from './light-stations.js';
import { edgeFrame } from './civic.js';
import { masonry, bay, buildPart } from './frontages.js';
import { footprint } from './mesh.js';

// These nine entries are points in the source survey. Keep the existing
// 3.60 x 4.70 m envelope, entrance direction and height of each chapel.
const chapels = {
  'imperio-de-santo-amaro-terceira-2385379036': ['1885', 0x215b7a, .53, [0,.28,.14,.64,.81,1]],
  'imperio-do-meio-da-rua-terceira-2386873535': ['1898', 0x247563, .41, [0,.26,.12,.48,.88,1]],
  'imperio-das-merces-terceira-2386895937': ['1928', 0xb03d39, .59, [0,.32,.16,.51,.69,1]],
  'imperio-da-ribeira-do-testo-terceira-2386903190': ['1933', 0x455b91, .44, [0,.22,.11,.44,.78,1]],
  'imperio-do-porto-judeu-de-baixo-terceira-2386906049': ['1916', 0x266896, .38, [0,.16,.17,.48,.54,1]],
  'imperio-do-galinho-terceira-2386906366': ['1933', 0xb33437, .82, [0,.33,.31,.52,.86,1]],
  'imperio-da-fonte-bastardo-terceira-2386919700': ['1913', 0x15705c, .35, [0,.20,.40,.60,.80,1]],
  'imperio-do-cabo-da-praia-terceira-2386923327': ['1853', 0x365196, .49, [0,.24,.31,.64,.91,1]],
  'imperio-das-tronqueiras-terceira-2386926255': ['1930', 0xb55329, .41, [0,.13,.34,.36,.83,1]],
};

// Convex surveys with the entrance edge recorded in ring order.
// Map the full chapel, including the roof and the recessed steps, between
// the two surveyed end walls. The corner pairs need not be parallel.
const surveyed = {
  // Entrance, inscription, paint, platform height, gable, half-width and side bays.
  'imperio-da-freguesia-da-ladeira-grande-terceira-202522409': [1, '1924', 0x23518f, 0.68, [0,0.33,0.23,0.48,0.96,1], 1.8, 3],
  'imperio-dos-remedios-terceira-671153729': [0, '1959', 0x187564, 0.78, [0,0.23,0.15,0.65,0.6,1], 1.8, 4],
  'imperio-do-cantinho-terceira-699927364': [2, '1857', 0x983f2e, 0.86, [0,0.35,0.33,0.55,0.79,1], 2.96, 4],
  'imperio-do-espirito-santo-do-outeiro-terceira-864090228': [1, '1670', 0x305b93, 0.45, [0,0.16,0.13,0.61,0.92,1], 3.54, 2],
  'imperio-do-parada-terceira-1087406993': [1, 'PARADA', 0x377356, 0.36, [0,0.21,0.23,0.42,0.71,1], 1.8, 2],
  'imperio-da-ribeira-seca-terceira-833230536': [1, '1889', 0xb84b27, 0.53, [0,0.26,0.38,0.55,0.88,1], 1.8, 2],
  'imperio-do-terreiro-de-sao-bartolomeu-terceira-649155734': [1, '1875', 0x2068a1, .52, [0,.28,.26,.55,.72,1]],
  'imperio-dos-regatos-terceira-853386102': [1, '1958', 0x23705b, .36, [0,.19,.15,.43,.84,1]],
  'imperio-de-sao-sebastiao-terceira-922939705': [1, '1918', 0xa3332a, .72, [0,.36,.33,.62,.94,1]],
  'imperio-do-espirito-santo-dos-altares-terceira-792588933': [0, '1903', 0x324988, .48, [0,.23,.17,.48,.73,1]],
};

function surveyedChapel(g, layout, entry, tier, ctx) {
  const ring = layout.parts[0].rings[0];
  const [i,,,platform,,width = 1.8,bays] = surveyed[entry.id];
  const [a,b,c,d] = ring.map((_,j) => ring[(i+j)%4]);
  const length = (Math.hypot(a[0]-d[0],a[1]-d[1])+Math.hypot(b[0]-c[0],b[1]-c[1]))/2;
  const mapped = {
    THREE: g.THREE,
    mesh(material, geometry) {
      const p = geometry.attributes.position.array;
      for (let k=0; k<p.length; k+=3) {
        const u = (p[k]+Math.fround(width))/(2*Math.fround(width));
        // Preserve the tread heights on taller houses. Scale only the
        // masonry above the raised platform, including the tiled ridge.
        if (bays && p[k+1]>platform) {
          p[k+1] = platform+(p[k+1]-platform)*(entry.heightM-platform)/(5.2-platform);
        }
        const v = (Math.fround(2.35)-p[k+2])/(2*Math.fround(2.35));
        for (const axis of [0,1]) {
          const front = a[axis]*(1-u)+b[axis]*u;
          const rear = d[axis]*(1-u)+c[axis]*u;
          p[k+2*axis] = front*(1-v)+rear*v;
        }
      }
      geometry.computeVertexNormals();
      return g.mesh(material,geometry);
    },
  };
  chapel(mapped,layout,bays ? {...entry,heightM:5.2} : entry,tier,ctx,width,bays,bays ? 4.7/length : 1);
}

// These houses retain each survey edge, including the returning ranges
// behind Santa Barbara and Lameirinho. Widths are half spans in metres.
const houses = {
  'imperio-do-porto-martins-terceira-688731275': [2, '1902', 0x29648f, 0.68, 2.95, [0,0.26,0.23,0.55,0.72,1]],
  'imperio-do-espirito-santo-do-lameirinho-terceira-693515510': [0, '1991', 0x247460, 0.99, 3.54, [0,0.18,0.12,0.43,0.68,1]],
  'imperio-de-santa-barbara-terceira-699940534': [6, '1876', 0x963622, 0.84, 3.28, [0,0.38,0.26,0.51,0.89,1]],
  'imperio-da-caridade-terceira-763262395': [3, '1895', 0x284892, 0.85, 2.83, [0,0.08,0.21,0.6,0.81,1]],
  'imperio-dos-inocentes-da-guarita-terceira-769365762': [2, '1901', 0x1e6e81, 0.81, 2.74, [0,0.31,0.23,0.61,0.72,1]],
  'imperio-do-espirito-santo-terceira-1086460225': [2, 'ESPIRITO SANTO', 0x397141, 0.34, 2.59, [0,0.18,0.33,0.41,0.76,1]],
  'imperio-da-serra-terceira-1084487880': [5, '1911', 0xb13c2a, 0.53, 2.2, [0,0.24,0.31,0.56,0.88,1]],
};

function pinnacle(face, x, y) {
  const {rect,quad,triangle} = face;
  rect('accent',x-.15,x+.15,y,y+.23);
  quad('accent',[x-.15,y+.23],[x+.15,y+.23],[x+.15,y+.23,.08],[x-.15,y+.23,.08]);
  quad('accent',[x+.15,y,.08],[x-.15,y,.08],[x-.15,y+.23,.08],[x+.15,y+.23,.08]);
  for (const sign of [-1,1]) {
    const u = x+sign*.15, d = sign<0 ? .08 : 0;
    quad('accent',[u,y,d],[u,y,.08-d],[u,y+.23,.08-d],[u,y+.23,d]);
  }
  const corners = [[x-.15,0],[x+.15,0],[x+.15,.08],[x-.15,.08]];
  for (let i=0; i<4; i++) {
    const [a,b] = corners[i], [c,d] = corners[(i+1)%4];
    triangle('white',[a,y+.23,b],[c,y+.23,d],[x,y+.84,.04]);
  }
}

function festivalHouse(g, {parts:[part]}, entry, tier, ctx) {
  const [index,label,,platform,w,shape] = houses[entry.id];
  const split = part.id===769365762;
  const ring = part.rings[0], axis = entranceFrame(ring,index,split);
  const batch = masonry(g), front = batch.face(axis);
  const fine = !tier && !['low','medium'].includes(ctx.settings?.quality);
  const design = {wall:'white',stone:'accent'};
  const height = entry.heightM, base = height*.70;
  const eave = base-.72, head = eave-.16;
  const inset = Math.max(.69,platform*1.52);
  const behind = batch.face({split,at:(x,y,z)=>axis.at(x,y,z-inset)});
  const entryEdges = split ? [index,index+1] : [index];
  pitched(batch,part,index,-.8,eave,.70,w,(face,i,half,y,top)=>{
    if (entryEdges.includes(i)) return;
    const {rect} = face;
    if (tier===2) return rect('white',-half,half,y,top);
    rect('accent',-half,half,y,platform);
    rect('accent',-half,half,head,top);
    if (half<1.38) {
      rect('white',-half,half,platform,head);
      return;
    }
    const n = Math.max(1,Math.floor(half/1.53));
    const step = (2*half-.36)/n;
    rect('accent',-half,-half+.18,platform,head);
    rect('accent',half-.18,half,platform,head);
    for (let j=0; j<n; j++) {
      const l = j*step-half+.18;
      bay(face,design,l,l+step,platform,head,false,!tier,false,false);
    }
  },split ? axis.left/2 : 0,entryEdges);

  // The door, cheeks and steps share the same 1.16 m opening. All
  // treads run inward from the survey line, including the lowest riser.
  stair(front,inset,platform,head,tier);
  bay(behind,design,-.58,.58,platform,head,true,!tier,fine,tier!==2);
  for (const sign of [-1,1]) {
    const end = sign<0 ? axis.left : axis.right;
    const range = (l,r) => sign<0 ? [-r,-l] : [l,r];
    front.rect('accent',...range(.58,end),-.8,platform);
    front.rect('accent',...range(.58,.73),platform,head);
    front.rect('accent',...range(w-.2,w),platform,head);
    bay(front,design,...range(.73,w-.2),platform,head,false,!tier,fine,!tier);
    // The wider halls have a pair of flanking ranges and a horizontal
    // fascia. The corner strips remain solid on short segments.
    const extra = end-w;
    if (extra>1.8) {
      const n = Math.ceil(extra/3);
      for (let j=0; j<n; j++) {
        const a = w+j*extra/n;
        bay(front,design,...range(a,a+extra/n),platform,head,false,!tier,false,false);
      }
    } else front.rect('accent',...range(w,end),platform,head);
    const [a,b] = range(w,end);
    front.rect('white',a,b,eave,base-.12);
    front.rect('accent',a,b,base-.12,base);
    // Close the parapet behind the front. Taper only the outer return
    // to the corner to avoid projecting past an oblique neighbour.
    const x = sign*end, u = sign*w;
    const l = sign<0 ? x : u, r = sign<0 ? u : x;
    const p = sign<0 ? 0 : .16, q = .16-p;
    front.triangle('accent',[l,base],[r,base],[u,base,.16]);
    front.quad('white',[r,eave,q],[l,eave,p],[l,base,p],[r,base,q]);
    if (part.id===688731275 && tier!==2) pinnacle(front,sign*(w+.34),base);
  }
  front.rect('accent',-axis.left,axis.right,head,eave);
  if (fine) frieze(front,-w,w,eave,base,label,'white','accent',0);
  else front.rect('white',-w,w,eave,base);
  front.quad('white',[w,eave,.16],[-w,eave,.16],[-w,base,.16],[w,base,.16]);
  // Use the rolled crown only over the ceremonial bay. The side
  // returns meet the raised fascia at the eave.
  const scale = w/1.8;
  crest(batch.face({split,at:(x,y,z)=>axis.at(scale*x,y,z)}),base,height,shape,fine,tier);
  batch.finish();
}

export const islandFronts = {
  ...parishFronts,
  ...Object.fromEntries(Object.entries(houses).map(([id,[,,accent]]) =>
    [id, { build: festivalHouse, colors:{accent}, distances:[70,195] }])),
  'igreja-de-santa-maria-madalena': {build:madalena, distances:[160,440]},
  'igreja-matriz-praia-da-vitoria': { build: praia, distances: [160,440] },
  ...Object.fromEntries(Object.entries(surveyed).map(([id, [, ...profile]]) =>
    [id, { build: surveyedChapel, profile, colors: { accent: profile[1] }, distances: [65,170] }])),
  'aquario-da-madeira': { build: waterfront, distances: [105,280] },
  'museu-dos-baleeiros': { build: waterfront, distances: [125,350] },
  'igreja-matriz-santa-cruz-graciosa': { build: parish, distances: [145,420] },
  'vila-do-porto-matriz': { build: parish, distances: [145,420] },
  ...Object.fromEntries(Object.keys(stations).map(id => [id, { build: lightStation, distances: [145,420] }])),
  ...Object.fromEntries(Object.entries(chapels).map(([id, profile]) =>
    [id, { build: chapel, profile, colors: { accent: profile[1] }, distances: [55,155] }])),
  'portas-da-cidade': { build: gates, distances: [95,270] },
  'peter-cafe-sport': { build: cafe, distances: [75,205] },
  'forte-de-santa-cruz-horta': { build: pousada, distances: [155,440] },
};

const chapelPlan = {
  x: 0, z: 0, box: [-1.8,-2.35,1.8,2.35],
  rings: [[[-1.8,-2.35],[-1.8,2.35],[1.8,2.35],[1.8,-2.35]]],
};

// An inlaid crown replaces the centre of the tympanum. Each row is
// tessellated into strips, including the negative space between the ribs.
function crown({ rect }, l, r, base, top) {
  const pattern = [
    '000010000','000111000','000010000','001111100','010010010',
    '100010001','110010011','011111110','010101010','011111110',
  ];
  const step = (r-l)/9, y = (base+top-10*step)/2;
  rect('white',l,r,base,y);
  rect('white',l,r,y+10*step,top);
  pattern.forEach((row,j) => {
    const bottom = y+(9-j)*step;
    for (let i=0; i<9;) {
      let end = i+1;
      while (row[end]===row[i]) end++;
      rect(row[i]==='0' ? 'white' : 'accent',l+i*step,l+end*step,bottom,bottom+step);
      i=end;
    }
  });
}

// Each shoulder rolls up from the outer corner and dips before the
// reverse curve climbs to the cross. The two sides share the crown seat.
function rake(shape, tier, half, edge, cap) {
  const path = [[-1.8,edge]];
  const end = (x,y) => [x,edge+(cap-edge)*y];
  function curve(n, b, c, d) {
    const a = path.at(-1);
    for (let j=1; j<=n; j++) {
      const t = j/n, u = 1-t;
      path.push(a.map((x,k) => u*u*u*x + 3*u*u*t*b[k] + 3*u*t*t*c[k] + t*t*t*d[k]));
    }
  }
  const n = [4,2,1][tier];
  const lip = .54+shape[1]*.6;
  const valley = .16+shape[2]*.16;
  curve(n, end(-1.79,lip), end(-1.35,lip), end(-1.28,valley+.05));
  curve(n, end(-1.26,valley-.11), end(-1.02,valley-.11), end(-.91,valley+.03));
  curve(n, end(-.61,shape[3]), end(-.74,.94+shape[4]*.09), [-half,cap]);
  return path;
}

// Partition the plaster under the rolled top into radial sectors with
// a tapered coloured spiral. The rim and the plaster share all vertices.
function scroll(face, x, y, side) {
  const n = 8, radius = .144;
  const point = (i,r) => [x+side*r*Math.cos(i*2*Math.PI/n),y+r*Math.sin(i*2*Math.PI/n)];
  const sector = (material, ...points) => {
    if (side<0) points.reverse();
    if (points.length===3) face.triangle(material,...points);
    else face.quad(material,...points);
  };
  const corners = i => {
    const t = i*2*Math.PI/n;
    return point(i,radius/Math.max(Math.abs(Math.cos(t)),Math.abs(Math.sin(t))));
  };
  for (let i=0; i<n; i++) {
    const a = .014+.077*i/n, b = .014+.077*(i+1)/n;
    sector('white',[x,y],point(i,a),point(i+1,b));
    sector('accent',point(i,a),point(i,a+.044),point(i+1,b+.044),point(i+1,b));
    sector('white',point(i,a+.044),corners(i),corners(i+1),point(i+1,b+.044));
  }
}

function crest(face, base, height, shape, fine, tier) {
  const { rect, quad } = face;
  const half = .23, cap = height-.44, edge = base+.24;
  const profile = rake(shape,tier,half,edge,cap);
  const scrollBase = base+.30;
  if (fine) for (const sign of [-1,1]) {
    const x = sign*1.54;
    scroll(face,x,base+.156,sign);
    rect('white',x-.144,x+.144,base,base+.012);
  }
  const points = [...profile, ...profile.slice().reverse().map(([x,y]) => [-x,y])];
  for (let i=1; i<points.length; i++) {
    const [l,p] = points[i-1], [r,q] = points[i];
    if (fine && l<0 && r>0) crown(face,l,r,base,p-.12);
    else if (fine && Math.abs(l)>1.24 && Math.abs(r)>1.24) {
      // Clip each sloping panel at the two sides of the spiral inlay.
      const cuts = [l,...[-1.684,-1.396,1.396,1.684].filter(x => x>l && x<r),r];
      const top = x => p+(q-p)*(x-l)/(r-l)-.12;
      for (let j=1; j<cuts.length; j++) {
        const a = cuts[j-1], b = cuts[j];
        const foot = Math.abs(Math.abs((a+b)/2)-1.54)<.144 ? scrollBase : base;
        quad('white',[a,foot],[b,foot],[b,top(b)],[a,top(a)]);
      }
    } else quad('white', [l,base], [r,base], [r,q-.12], [l,p-.12]);
    quad('accent', [l,p-.12], [r,q-.12], [r,q], [l,p]);
    quad('accent', [l,p], [r,q], [r,q,.16], [l,p,.16]);
    quad('white', [r,base,.16], [l,base,.16], [l,p,.16], [r,q,.16]);
  }
  for (const sign of [-1,1]) {
    const x = sign*1.8, d = sign < 0 ? .16 : 0;
    quad('accent',[x,base,d],[x,base,.16-d],[x,edge,.16-d],[x,edge,d]);
  }
  const cross = [[-.055,cap],[.055,cap],[.055,height-.24],[.19,height-.24],
    [.19,height-.15],[.055,height-.15],[.055,height],[-.055,height],
    [-.055,height-.15],[-.19,height-.15],[-.19,height-.24],[-.055,height-.24]];
  for (const depth of [0,.14]) {
    for (const [a,b,y,h] of [[-.055,.055,cap,height],[-.19,-.055,height-.24,height-.15],[.055,.19,height-.24,height-.15]]) {
      if (!depth) rect('accent',a,b,y,h);
      else quad('accent',[b,y,depth],[a,y,depth],[a,h,depth],[b,h,depth]);
    }
  }
  for (let i=1; i<cross.length; i++) {
    const a = cross[i], b = cross[(i+1)%cross.length];
    quad('accent', a, [...a,.14], [...b,.14], b);
  }
}

// The outer stair edge is the old front limit. Recess the portal and its
// landing instead of placing new treads across the pavement.
function stair(front, inset, height, head, tier) {
  const count = tier===2 ? 2 : Math.max(2,Math.round(height/.17));
  const w = .58, run = inset/count;
  for (let i=0; i<count; i++) {
    const y = height*(i+1)/count, d = i*run;
    front.rect('accent',-w,w,i ? height*i/count : -.8,y,d);
    front.quad('white',[-w,y,d],[w,y,d],[w,y,d+run],[-w,y,d+run]);
    for (const side of [-1,1]) {
      const x = w*side, a = side<0 ? d : d+run, b = 2*d+run-a;
      front.quad('accent',[x,y,a],[x,y,b],[x,head,b],[x,head,a]);
    }
  }
  front.quad('white',[-w,head,inset],[w,head,inset],[w,head],[-w,head]);
}

function chapel(g, layout, entry, tier, ctx, width=1.8, bays=2, depthScale=1) {
  const [year,, plinth, shape] = islandFronts[entry.id].profile;
  const fine = !tier && !['low','medium'].includes(ctx.settings?.quality);
  const plan = width===1.8 ? chapelPlan : {
    x:0, z:0, box:[-width,-2.35,width,2.35],
    rings:[[[-width,-2.35],[-width,2.35],[width,2.35],[width,-2.35]]],
  };
  const batch = masonry(g), ring = plan.rings[0], eave = 3.32;
  const design = { wall: 'white', stone: 'accent' };
  const front = batch.face(edgeFrame(ring,1,2));
  front.rect('accent',-1.8,-.58,-.8,plinth);
  front.rect('accent',.58,1.8,-.8,plinth);
  const inset = Math.max(.67,plinth*1.55)*depthScale;
  const portal = batch.face({ at: (x,y,z) => [x,y,2.35-inset+z] });
  const head = eave-.16;
  stair(front,inset,plinth,head,tier);
  // Keep the ceremonial front centred. The broad houses have two
  // additional bays under the same eaves, not a stretched doorway.
  if (width>1.8) for (const [l,r] of [[-width,-1.8],[1.8,width]]) {
    front.rect('accent',l,r,-.8,plinth);
    bay(front,design,l,r,plinth,head,false,!tier,fine,tier!==2);
    front.rect('accent',l,r,head,eave);
  }
  for (const i of [-1,0,1]) {
    const x = i*1.12, width = i ? .98 : 1.16;
    bay(i ? front : portal, design, x-width/2, x+width/2, plinth, head, !i, tier===0, fine, tier<2);
  }
  for (const side of [-1,1]) {
    const strip = (a,b,y,h,m) => front.rect(m, side<0?-b:a, side<0?-a:b, y,h);
    for (const [l,r] of [[.58,.63],[1.61,1.8]]) {
      strip(l,r,plinth,head,'accent');
    }
  }
  if (fine) {
    front.rect('accent',-1.8,1.8,head,head+.05);
    front.rect('tile',-1.8,1.8,head+.05,eave-.05);
    front.rect('accent',-1.8,1.8,eave-.05,eave);
  } else front.rect('accent',-1.8,1.8,head,eave);
  if (fine) frieze(front,-1.8,1.8,eave,eave+.42,year,'white','accent',0);
  else front.rect('white',-1.8,1.8,eave,eave+.42);
  crest(front,eave+.42,entry.heightM,shape,fine,tier);
  for (const i of [0,2,3]) {
    const frame = edgeFrame(ring,i,i+1), side = batch.face(frame), w = frame.w/2;
    side.rect('accent',-w,w,-.8,plinth);
    if (!tier && i!==3) {
      for (let j=0; j<bays; j++) bay(side, design, (2*j/bays-1)*w, (2*(j+1)/bays-1)*w,
        plinth, head, false, fine, false, false);
    } else side.rect('white',-w,w,plinth,head);
    side.rect('accent',-w,w,head,eave);
    if (i===3) side.triangle('white',[-w,eave],[w,eave],[0,eave+.69]);
  }
  // Fill the rear of the raised frieze above the gable roof.
  front.quad('white',[-1.8,eave+.42,.16],[1.8,eave+.42,.16],[1.8,eave,.16],[-1.8,eave,.16]);
  for (const side of [-1,1]) {
    const x=side*1.8, d=side < 0 ? .16 : 0;
    front.quad('accent',[x,eave,d],[x,eave,.16-d],[x,eave+.42,.16-d],[x,eave+.42,d]);
  }
  if (width>1.8) {
    // Close the exposed triangles at either end of the front roof.
    const tip = eave+.69*(1-1.8/width);
    front.triangle('white',[-width,eave],[-1.8,eave],[-1.8,tip]);
    front.triangle('white',[1.8,eave],[width,eave],[1.8,tip]);
  }
  footprint(g,plan,null,'tile',0,eave,.69);
  batch.finish();
}

// The awning is a separate surveyed object across the promenade, on a
// different datum. Its four end posts are bounded by its own wall segments.
function cafe(g, { parts }, entry, tier, ctx) {
  const batch = masonry(g);
  const fine = !tier && !['low','medium'].includes(ctx.settings?.quality);
  const design = { kind: 'peter', front: [3], wall: 'trim', stone: 'white', rise: 2.09 };
  buildPart(g,batch,parts[0],design,entry.heightM,tier,fine);
  const canopy = parts.find(p => p.role==='awning');
  const ring = canopy.rings[0], top = canopy.y + canopy.height;
  footprint(g,canopy,null,'trim',canopy.y,top);
  for (let i=0; i<ring.length; i++) {
    const frame = edgeFrame(ring,i,i+1), face = batch.face(frame), w = frame.w/2;
    face.rect('trim',-w,w,top-.24,top);
    face.rect('white',-w,w,top-.31,top-.24);
    for (const x of [-w,w-.12]) face.rect('dark',x,x+.12,canopy.y-.25,top-.31);
    if (tier===0 && w>5) {
      for (const x of [-w/3,w/3]) face.rect('dark',x-.05,x+.05,canopy.y-.25,top-.31);
    }
  }
  batch.finish();
}

function pousada(g, { parts: { main, rampart } }, entry, tier, ctx) {
  const batch = masonry(g);
  const design = { kind: 'pousada', front: [2], wall: 'white', stone: 'basalt', rise: 2.16 };
  const fine = !tier && !['low','medium'].includes(ctx.settings?.quality);
  buildPart(g,batch,main,design,entry.heightM,tier,fine);
  const ring = rampart.rings[0];
  const top = 1.65;
  for (let i=0; i<ring.length; i++) {
    const frame=edgeFrame(ring,i,i+1), l=-frame.w/2, r=-l;
    const toe=Math.min(top-4.15,ring[i][2],ring[(i+1)%ring.length][2])-.28;
    const rebased=rebaseFooting(frame,toe,top-1.34,fortFootings[entry.id][0][i]);
    const {rect,quad,triangle}=batch.face(rebased);
    if (tier===0 && frame.w > 7 && toe < -4) {
      // Open the existing gun embrasures at the seaward parapet.
      // Fewer, wider merlons replace the old alternating dark panels.
      const shelf=top-.52, inset=1.42, a=l+1.44, b=r-1.44;
      rect('basalt',l,r,toe,shelf);
      quad('basalt',[b,toe,inset],[a,toe,inset],[a,shelf,inset],[b,shelf,inset]);
      quad('basalt',[l,toe],[a,toe,inset],[a,shelf,inset],[l,shelf]);
      quad('basalt',[b,toe,inset],[r,toe],[r,shelf],[b,shelf,inset]);
      // The inner part of the continuous crown stays free for the walk.
      quad('basalt',[l,shelf],[r,shelf],[b,shelf,inset],[a,shelf,inset]);
      const n=Math.max(1,Math.floor(frame.w/9.25)), d=.28;
      for(let j=0;j<n;j++) {
        const x=l+(j+.5)*frame.w/n, half=Math.min(1.75,frame.w/n*.29);
        const a=x-half,b=x+half;
        rect('basalt',a,b,shelf,top);
        quad('basalt',[b,shelf,d],[a,shelf,d],[a,top,d],[b,top,d]);
        quad('basalt',[a,shelf,d],[a,shelf],[a,top],[a,top,d]);
        quad('basalt',[b,shelf],[b,shelf,d],[b,top,d],[b,top]);
        quad('white',[a,top],[b,top],[b,top,d],[a,top,d]);
      }
      continue;
    } else rect('basalt',l,r,toe,top-.28);
    rect('white',l,r,top-.28,top);
    if (tier===2) continue;
    const a = l+.42, b = r-.42, d = .36;
    quad('basalt',[a,top],[b,top],[b,top,d],[a,top,d]);
    quad('basalt',[b,toe,d],[a,toe,d],[a,top,d],[b,top,d]);
    if (tier===0) {
      quad('basalt',[l,toe],[a,toe,d],[a,top,d],[l,top]);
      quad('basalt',[b,toe,d],[r,toe],[r,top],[b,top,d]);
      triangle('white',[l,top],[a,top],[a,top,d]);
      triangle('white',[b,top],[r,top],[b,top,d]);
    }
  }
  batch.finish();
}


// Map both elevations and the intrados to the four surveyed corners.
// The tiny shear between the two faces is intentional.
function gates(g, { parts: [part] }, entry, tier) {
  const batch = masonry(g), ring = part.rings[0];
  const half = (ring[2][0]-ring[1][0])/2, depth = ring[1][1]-ring[0][1];
  function at(x,y,z) {
    const t = (x+half)/(2*half), u = -z/depth;
    return [ring[1][0]+2*half*t+(ring[0][0]-ring[1][0])*u,y,ring[1][1]+z];
  }
  const front = batch.face({ at });
  const back = batch.face({ at: (x,y,z) => at(-x,y,-depth-z) });
  const n = [18,10,6][tier];
  const center = 3.43;
  for (const sign of [-1,0,1]) {
    const x = sign*(half+center)/2, w = sign ? (half-center)/2 : center;
    const r = sign ? 1.94 : 2.45, spring = sign ? 3.86 : 4.62;
    const top = sign ? 6.93 : 8.6, rim = .33;
    // Inlay the three thresholds between the jambs. The paving edge
    // returns to the bottom of the plinth on both sides of the arch.
    if (tier!==2) {
      const count=tier ? 1 : 3;
      const at=(u,v)=>[x+r*(2*u/count-1),.065,v*depth];
      for (let j=0;j<count;j++) {
        const a=at(j,0),b=at(j+1,0),c=at(j+1,1),d=at(j,1);
        const p=at(j+.5,0),q=at(j+1,.5),t=at(j+.5,1),u=at(j,.5);
        front.quad('basalt',p,q,t,u);
        front.triangle('white',a,p,u);
        front.triangle('white',b,q,p);
        front.triangle('white',c,t,q);
        front.triangle('white',d,u,t);
      }
      for(const f of [front,back]) f.rect('basalt',x-r,x+r,-.15,.065);
    }
    for (const face of [front,back]) {
      const { rect, quad } = face;
      for (const side of [-1,1]) {
        const a = x+side*r, b = x+side*w;
        const l = Math.min(a,b), h = Math.max(a,b);
        rect('basalt',l,h,-.15,.62);
        const width = tier===2 ? .24 : rim;
        const split = a+side*width;
        rect('basalt',Math.min(a,split),Math.max(a,split),.62,spring-.31);
        const left=Math.min(split,b),right=Math.max(split,b);
        if(tier===2) rect('white',left,right,.62,spring-.31);
        else {
          // A recessed lime panel between the stone piers on each face.
          const l=left+.09,r=right-.09,y=.62,h=spring-.31,d=tier ? .09:.18;
          rect('basalt',left,l,y,h);
          rect('basalt',r,right,y,h);
          rect('white',l,r,y,h,d);
          quad('basalt',[l,y],[l,y,d],[l,h,d],[l,h]);
          quad('basalt',[r,y,d],[r,y],[r,h],[r,h,d]);
          quad('basalt',[l,y],[r,y],[r,y,d],[l,y,d]);
          quad('basalt',[l,h,d],[r,h,d],[r,h],[l,h]);
        }
        rect('basalt',l,h,spring-.31,spring);
        rect('white',Math.min(b,a+side*rim),Math.max(b,a+side*rim),spring,top-.36);
      }
      for (let j=0; j<n; j++) {
        const t = j*Math.PI/n, u = (j+1)*Math.PI/n;
        const arc = (angle, radius) => [x-radius*Math.cos(angle),spring+radius*Math.sin(angle)];
        const a = arc(t,r), b = arc(u,r), c = arc(u,r+rim), d = arc(t,r+rim);
        quad('basalt',a,b,c,d);
        quad('white',d,c,[c[0],top-.36],[d[0],top-.36]);
        if (face===front) quad('basalt',[...a,depth],[...b,depth],b,a);
      }
      rect('basalt',x-w,x+w,top-.36,top-.13);
      rect('white',x-w,x+w,top-.13,top);
    }
    for (const side of [-1,1]) {
      const a = x+side*r, d = side<0 ? 0 : depth;
      front.quad('basalt',[a,-.15,d],[a,-.15,depth-d],[a,spring,depth-d],[a,spring,d]);
    }
    if (sign) {
      front.quad('basalt',[x-w,top],[x+w,top],[x+w,top,depth],[x-w,top,depth]);
      const d = sign<0 ? depth : 0;
      for (const [a,y,h] of [[x+sign*w,-.15,top],[sign*center,top,9.48]]) {
        front.quad('basalt',[a,y,d],[a,y,depth-d],[a,h,depth-d],[a,h,d]);
      }
    }
  }
  // Finials bear on the solid shoulder of each outer arch.
  for(const s of [-1,1]) {
    const [x,,z]=at(s*(half-.64),6.93,-depth/2);
    turned(batch,x,z,tier?4:8,[[6.93,.48],[7.34,.48,'basalt'],
      [7.47,.35,'white'],[7.93,.26,'basalt'],[8.24,0,'basalt']]);
  }
  // Twin armorial fields are inlaid in the centre above the through arch.
  for (const face of [front,back]) {
    const { rect, quad, triangle } = face;
    for (const sign of [-1,1]) {
      const l = sign<0 ? -center : 0, r = l+center, x = sign*.67;
      rect('white',l,x-.52,8.6,9.25);
      rect('white',x+.52,r,8.6,9.25);
      triangle('basalt',[x-.52,8.82],[x,8.6],[x+.52,8.82]);
      triangle('white',[x-.52,8.6],[x,8.6],[x-.52,8.82]);
      triangle('white',[x,8.6],[x+.52,8.6],[x+.52,8.82]);
      if (!tier) {
        for (let j=0;j<5;j++) rect(j%2 ? 'white':'basalt',x-.52+j*.208,x-.52+(j+1)*.208,8.82,9.25);
      } else rect('basalt',x-.52,x+.52,8.82,9.25);
      const a = sign<0 ? 9.48 : entry.heightM, b = sign<0 ? entry.heightM : 9.48;
      quad('basalt',[l,9.25],[r,9.25],[r,b],[l,a]);
      if (face===front) quad('basalt',[l,a],[r,b],[r,b,depth],[l,a,depth]);
    }
  }
  batch.finish();
}
