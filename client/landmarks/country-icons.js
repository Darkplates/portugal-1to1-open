import { archedBay } from './tower-bays.js';
import { surfaceBatch } from './landmark-surfaces.js';
import { recessedBays } from './recessed-bays.js';
import { archCurve, finial, series } from './geometry.js';
import {
  clock, cross, dressedArch, facade, gabledRoof, openArch,
  outerWalls, parapet, ring,
} from './icon-geometry.js';

function bell(g, material, x, y, z, radius, sides) {
  g.lathe(material, x, y, z, [[.98, 0], [1, .09], [.75, .25], [.60, .51],
    [.54, .89], [.40, 1.16], [.18, 1.24]].map(([r, h]) => [r * radius, h * radius]), sides);
}

// Return each pointed opening through the drum to its inset dark backing.
function drumBay(stone,glass,wall,open,detail) {
  const p=wall.point, w=wall.width/2;
  const panel=(a,b,y,h)=>stone.face(p(a,y),p(b,y),p(b,h),p(a,h));
  stone.face([0,17.75,0],p(-w,17.75),p(w,17.75));
  stone.face([0,-.4,0],p(w,-.4),p(-w,-.4));
  if(!open) return panel(-w,w,-.4,17.75);
  const width=.54, half=width/2;
  panel(-w,-half,-.4,17.75);
  panel(half,w,-.4,17.75);
  panel(-half,half,-.4,9.15);
  const head=archCurve(width,.48,true,[10,6,4][detail]).map(([u,h])=>[u,12.6+h]);
  for(let j=1;j<head.length;j++){
    const a=head[j-1],b=head[j];
    stone.face(p(...a),p(...b),p(b[0],17.75),p(a[0],17.75));
  }
  const loop=[[-half,9.15],[half,9.15],...head.reverse()];
  const back=loop.map(([u,h])=>p(u,h,-.62));
  glass.face(...back);
  for(const [i,a] of loop.entries()){
    const j=(i+1)%loop.length;
    stone.face(p(...a),p(...loop[j]),back[j],back[i]);
  }
}

export function charola(g, detail = 0) {
  // The mapped external diameter is 24.3 m. Keep the sixteen physical faces
  // and alternate the narrow openings with masonry bays at every distance.
  const radius = 11.85;
  const theta = Math.PI / 8;
  const outline = ring(0, 0, radius, 16, -theta / 2);
  g.weathering={sandstone:.25,marble:.15};
  const masonry=surfaceBatch(), recesses=surfaceBatch();
  g.cylinder('tile', 0, 17.4, 0, 11.3, 3.2, 16, .085, -theta / 2);
  const sides = outerWalls(g, outline);
  if(!detail) {
    // Radial tile hips stop on the existing conical roof, inside the parapet.
    for(const [x,z] of outline) g.beam('tile',[x*.847,17.78,z*.847],[x*.08,20.56,z*.08],.14);
  }
  for (const [i, wall] of sides.entries()) {
    drumBay(masonry,recesses,wall,i%2===0,detail);
    wall.box('sandstone', 0, 0, .11, wall.width + .10, 1.18, .45);
    wall.box('marble', 0, 16.65, .15, wall.width + .17, .24, .45);
    wall.box('sandstone', 0, 17.12, .17, wall.width + .20, .43, .52);
    parapet(wall, 'sandstone', 17.56, 1.86, .86, .57);
    const pier = facade(g, ...outline[i], -theta / 2 + i * theta);
    pier.box('sandstone', 0, 0, .23, 1.55, 11.4, 1.63);
    pier.box('marble', 0, 10.83, .21, 1.61, .38, 1.71);
    pier.box('sandstone', 0, 11.12, .13, 1.06, 5.84, 1.30);
    if(i%2===0) dressedArch(wall,'marble',null,{
      y: 9.15, width: .54, spring: 3.45, rise: .48, pointed: true, depth: .09, trim: .20,
      segments: [10,6,4][detail],
    });
    if (detail === 2) continue;
    for (const x of [-1.6, -.81, 0, .81, 1.6]) {
      wall.box('marble', x, 16.16, .19, .23, .48, .48);
      if (detail === 0) wall.box('sandstone', x, 16.05, .26, .13, .17, .42);
    }
    if (detail === 0) {
      for (let y = .47; y < 16; y += 1.14) pier.box('marble', 0, y, 1.04 - .25 * Number(y > 11),
        y > 11 ? 1.04 : 1.50, .031, .05);
    }
  }

  masonry.finish(g,'charola wall','sandstone');
  recesses.finish(g,'Deep drum lancets','dark');
  // The paired open bell arches sit on the south-east side of the rotunda.
  const tower = facade(g, 7.24, 7.54, .78);
  tower.box('sandstone', 0, 0, .55, 4.77, 20.25, 2.44);
  tower.box('marble', 0, 19.87, .59, 5.03, .38, 2.57);
  for (const x of [-2.10, 0, 2.10]) tower.box('sandstone', x, 20.25, .56, .63, 2.52, 1.47);
  for (const x of [-1.05, 1.05]) {
    openArch(tower, 'sandstone', { x, y: 22.7, depth: .56, width: 1.46, rise: .89, bay: 2.12,
      top: 1.12, thickness: 1.52, segments: detail === 0 ? 12 : 6 });
    const [px, y, pz] = tower.point(x, 21.1, .55);
    if (detail !== 2) bell(g, 'dark', px, y, pz, .54, detail === 0 ? 16 : 8);
  }
  tower.box('marble', 0, 23.82, .56, 5.12, .31, 1.8);
  tower.profile('sandstone', 0, 24.1, .56, [[-2.25, 0], [0, .87], [2.25, 0]], 1.26);
  cross(g, 'marble', ...tower.point(0, 24.91, .56), .58, .08, .78);

  // The Manueline south portal is at the junction with the separate convent model.
  const portal = facade(g, -9.7, 9.05, -.30);
  for (const x of [-2.66, 2.66]) portal.box('sandstone', x, .85, .27, .65, 7.85, .82);
  for (let i = 0; i < 6; i++) portal.box('sandstone', 0, -.16, 2.7 - .31 * i,
    5.4 - .10 * i, .16 * (i + 1), .32);
  const mouldings = detail === 2 ? [[2.5, .55, .62]] : [[3.5, .61, .73], [2.93, .30, .52], [2.5, .23, .32]];
  for (const [width, trim, depth] of mouldings) {
    dressedArch(portal, 'marble', width === 2.5 ? 'dark' : null,
      { y: .9, width, spring: 3.1, rise: 2.05, depth, trim, pointed: true, segments: detail === 2 ? 6 : 14 });
  }
  if (detail === 2) return;
  for (const x of [-2.16, 2.16]) {
    portal.box('marble', x, .85, .76, .28, 5.89, .32);
    const [px, y, pz] = portal.point(x, 6.7, .76);
    finial(g, 'marble', px, y, pz, 1.92, .37);
    if (!detail) {
      // Continuous archivolt with raised bosses following its actual curve.
      const curve=archCurve(4.05,2.4,true,24);
      const path=curve.slice(x<0 ? 0 : 12,x<0 ? 13 : 25)
        .map(([u,h])=>portal.point(u,4+h,.84));
      g.chain('marble',path,.17,.23);
      for(let j=1;j<path.length;j+=2){
        const [u,h]=curve[(x<0 ? 0 : 12)+j];
        portal.box('marble',u,3.88+h,.94,.29,.26,.38);
      }
    }
  }
  portal.box('sandstone',0,6.42,.61,1.02,.52,.65);
  for(const s of [-1,1]){
    portal.beam('marble',[s*2.15,5.87,.74],[0,6.84,.74],.22,.28);
    portal.box('marble',s*.58,.9,.31,.12,3.11,.16);
  }
  portal.box('marble',0,.9,.31,.095,5.02,.18);
  portal.box('marble', 0, 6.85, .64, .89, .69, .36);
  cross(g, 'marble', ...portal.point(0, 7.54, .67), 1.1, .13, -.30);
}

const COIMBRA_YAW = 21.2 * Math.PI / 180; // Local alignment of OSM way 115574903.

export function coimbraTower(g, detail = 0) {
  const root = facade(g, 0, 0, COIMBRA_YAW);
  g.weathering={lioz:.19,marble:.13};
  const stone=surfaceBatch(),shadow=surfaceBatch();
  root.box('lioz',0,-.55,0,5.86,detail===2?19.48:.96,5.86);
  for (const [y, w, h] of [[.05, 6.02, .38], [15.2, 5.99, .32], [18.43, 6.08, .51],
    [19.25, 6.01, .30], [25.0, 6.08, .50], [29.8, 6.34, .57], [30.64, 6.0, .28]]) {
    root.box('marble', 0, y, 0, w, h, w);
  }
  root.box('lioz', 0, 18.94, 0, 5.55, .81, 5.55);
  root.box('lioz', 0, 24.75, 0, 5.54, 6.06, 5.54);
  for (const x of [-2.25, 2.25]) for (const z of [-2.25, 2.25]) {
    root.box('lioz', x, 19.62, z, 1.28, 5.34, 1.28);
    root.box('marble', x, 30.91, z, .77, .97, .77);
    finial(g, 'marble', ...root.point(x, 31.88, z), 1.53, .36);
  }
  for (let side = 0; side < 4; side++) {
    const yaw = COIMBRA_YAW + Math.PI / 2 * side;
    const wall = facade(g, 2.64 * Math.sin(yaw), 2.64 * Math.cos(yaw), yaw);
    const shaft=facade(g,2.93*Math.sin(yaw),2.93*Math.cos(yaw),yaw);
    if(detail!==2){
      const windows=[9.24,13.07,16];
      for(const [j,base] of windows.entries()){
        const n=detail?4:8;
        archedBay(shaft,stone,shadow,5.86,[.4,11.65,15.2][j],[11.65,15.2,18.48][j],
          base,.72,base+1.1,.36,.48,n);
        shaft.box('marble',0,base-.12,.06,1.05,.14,.35);
        if(!detail) {
          dressedArch(shaft,'marble',null,{y:base,width:.72,spring:1.1,rise:.36,
            trim:.12,depth:.04,segments:n});
          shaft.box('dark',0,base,-.32,.06,1.1,.09);
          shaft.box('dark',0,base+.85,-.32,.72,.07,.09);
        }
      }
    }
    openArch(wall, 'lioz', { y: 22.92, width: 3.22, rise: 1.32,
      bay: 5.16, top: 2.10, thickness: .85, segments: [10,6,4][detail] });
    dressedArch(wall, 'marble', null, { y: 19.68, depth: .55, width: 3.22,
      spring: 3.24, rise: 1.32, trim: .19, segments: [10,6,4][detail] });
    wall.box('marble', 0, 19.68, .69, 3.58, .28, .77);
    wall.box('marble', 0, 20.85, .95, 3.46, .10, .11);
    clock(wall, 'bronze', 'marble', 'dark', { y: 27.68, radius: 1.19, depth: .25, detail });
    if (detail !== 2) {
      const [x, y, z] = wall.point(0, 20.58, -.84);
      bell(g, 'bronze', x, y, z, side === 0 ? 1.05 : .75, detail === 0 ? 12 : 9);
      wall.beam('bronze', [-1.52, 22.08, -.84], [1.52, 22.08, -.84], .2);
      for (const u of series(detail === 0 ? 13 : 7, -1.6, detail === 0 ? .2667 : .5333)) {
        wall.box('dark', u, 19.96, .95, .045, .93, .06);
      }
      // Double cornice above the dial and keystone over the bell arch.
      wall.box('marble',0,29.24,.23,4.52,.17,.48);
      wall.box('marble',0,24.09,.46,.56,.63,.36);
      if(!detail) {
        wall.box('bronze',0,20.23,-.84,.16,1.87,.16);
        wall.box('marble',0,29.41,.2,3.02,.16,.53);
      }
      for (const u of [-2.35, 2.35]) wall.box('marble', u, 25.49, .27, .41, 4.28, .36);
    }
    if(detail===2) {
      // Retain a bronze bell silhouette within the distant opening.
      const [x,y,z]=wall.point(0,20.58,-.84);
      g.cylinder('bronze',x,y,z,side ? .74 : 1.04,1.5,6,.35);
      wall.box('bronze',0,21.98,-.84,3.36,.18,.22);
    }
    wall.box('dark', 0, 31.88, .18, 5.02, .09, .09);
    wall.box('dark', 0, 31.11, .18, 5.02, .075, .075);
    for (const u of series(detail === 0 ? 15 : 5, -2.05, detail === 0 ? .293 : 1.025)) {
      wall.box('dark', u, 30.91, .18, .043, .99, .045);
    }
  }
  stone.finish(g,'Coimbra shaft reveals','lioz');
  shadow.finish(g,'Coimbra inset windows','dark');
}

// Two attached service ranges, the northern spur, and the detached west range
// follow the right-angled axes in ways 156529305 / 304565175. The lantern stays
// on node 199182482 in the registry's surveyed frame.
const LIGHTHOUSE_RANGES = [
  [-10.45, -4.96, 44.16, 10.94, -.65, 5.15],
  [-24.45, -16.57, 15.84, 12.62, .60, 6.5],
  [-28.43, -30.58, 7.08, 16.07, 2.0, 7.5],
  [-35.81, -40.71, 7.53, 3.78, 2.0, 7.5],
  [5.12, -14.04, 12.25, 7.28, .15, 5.6],
  [2.44, -24.85, 7.08, 12.95, .35, 5.9],
  [2.81, 3.62, 4.35, 6.18, -.4, 4.65],
  [-2.46, 5.53, 6.34, 2.38, -.4, 4.65],
  [-4.25, 9.13, 2.84, 4.95, -.4, 4.65],
  [-4.25, 13.59, 2.84, 3.91, -.4, 4.65],
];

export function lighthouse(g, detail = 0) {
  g.weathering={white:.12,granite:.26,lighthouseRed:.10};
  const plaster=surfaceBatch(), panes=surfaceBatch();
  for (const [k,[x,z,w,d,base,eaves]] of LIGHTHOUSE_RANGES.entries()) {
    const roof = facade(g,x,z,w>d ? Math.PI/2 : 0);
    gabledRoof(roof,'lighthouseRed',eaves,Math.min(w,d)+.32,Math.max(w,d)+.38,
      Math.min(1.95,Math.min(w,d)*.30));
    g.box('granite',x,base,z,w+.08,.58,d+.08);
    g.box('white',x,eaves-.22,z,w+.22,.22,d+.22);
    const corners=[[-1,1],[1,1],[1,-1],[-1,-1]].map(([u,v])=>[x+u*w/2,z+v*d/2]);
    for (const [i,wall] of outerWalls(g,corners).entries()) {
      // Only open the exposed faces. The main entry is below the pediment.
      const bays=[];
      if (i===0 && k===0) {
        for(const u of [-19,-15.7,-12.4,-9.1,-5.8,-2.45,.9,4.2,7.5,10.8,19.5]){
          bays.push(u===-2.45 ? [u,base+.58,1.72,eaves-base-1.42] : [u,eaves-3.1,1.06,1.82]);
        }
      } else if ((i===3 && [0,1,2].includes(k)) || (i===1 && [1,2,5].includes(k)) ||
                 (i===2 && [3,4,5].includes(k)) || (k>=6 && i===3)) {
        const n=Math.max(1,Math.floor(wall.width/3.3));
        for(let j=0;j<n;j++) bays.push([(j+.5-n/2)*wall.width/n,eaves-3.1,1.06,1.82]);
      }
      recessedBays(wall,plaster,panes,base+.56,eaves-.19,bays,.29);
      for(const [u,y,width,height] of bays) {
        if(detail===2) continue;
        wall.box('granite',u,y-.16,.045,width+.34,.16,.22);
        if(!detail && k===0) {
          wall.box('white',u,y+height*.62,-.22,width,.078,.15);
          wall.box('white',u,y,-.22,.073,height,.15);
          wall.box('granite',u,y+height,.04,width+.33,.15,.23);
        }
      }
    }
  }
  g.box('granite',-4.25,3.35,15.675,1.56,.19,.38);
  g.box('glass',-4.25,1.05,15.559,1.16,2.3,.04);
  plaster.finish(g,'Station walls and reveals','white');
  panes.finish(g,'Recessed station glazing','glass');
  const x = 5.1, z = -4.9, sides = [20, 16, 12][detail];
  g.cylinder('granite', x, -.55, z, 3.68, 20.88, sides, .88);
  g.cylinder('granite', x, 19.49, z, 3.37, .82, sides, 1.15);
  g.cylinder('lighthouseRed', x, 20.28, z, 3.92, .25, sides);
  g.cylinder('lighthouseRed', x, 20.52, z, 2.74, .55, sides);
  g.cylinder('glass', x, 21.07, z, 2.55, 3.45, sides);
  g.cylinder('lighthouseRed', x, 24.5, z, 2.83, .22, sides);
  g.lathe('lighthouseRed', x, 24.7, z, [[2.88, 0], [2.87, .30], [2.67, .82], [2.29, 1.30],
    [1.73, 1.75], [.95, 2.07], [.40, 2.28], [.13, 2.53], [0, 2.55]], sides);
  g.beam('granite', [x, 27.0, z], [x, 28.0, z], .045, .045, true);
  const columns = detail === 0 ? 16 : detail === 1 ? 12 : 8;
  for (const [px, pz] of ring(x, z, 2.57, columns)) g.box('lighthouseRed', px, 21.07, pz, .137, 3.46, .137);
  const railing = ring(x, z, 3.79, detail === 0 ? 24 : 12);
  for (const [i, wall] of outerWalls(g, railing).entries()) {
    const [px, pz] = railing[i];
    g.box('lighthouseRed', px, 20.52, pz, .086, 1.09, .086);
    wall.box('lighthouseRed', 0, 21.56, 0, wall.width + .06, .105, .092);
    if (detail === 0) wall.box('lighthouseRed', 0, 20.97, 0, wall.width + .06, .061, .07);
  }
  if (detail === 2) return;
  for (const a of [0, Math.PI * .5, Math.PI, Math.PI * 1.5]) {
    const wall = facade(g, x + Math.sin(a) * 3.6, z + Math.cos(a) * 3.6, a);
    for (const y of [8.4, 12.8, 16.55]) dressedArch(wall, 'white', 'glass',
      { y, depth: -.10 - y * .012, width: .66, spring: .96, rise: .34, trim: .14 });
  }
  if (detail === 0) {
    for (const a of series(16, 0, Math.PI / 8)) {
      const face = facade(g, x, z, a);
      face.beam('lighthouseRed', [0, 24.91, 2.86], [0, 25.56, 2.64], .055);
      face.beam('lighthouseRed', [0, 25.56, 2.64], [0, 26.48, 1.72], .054);
    }
    g.cylinder('lighthouseRed', x, 23.48, z, 2.59, .055, sides);
    g.cylinder('lighthouseRed', x, 22.11, z, 2.59, .066, sides);
    // Tie the little porch pediment into the eaves on the door axis.
    gabledRoof(facade(g, -12.9, .53), 'white', 4.43, 3.75, .30, .71);
  }
}
