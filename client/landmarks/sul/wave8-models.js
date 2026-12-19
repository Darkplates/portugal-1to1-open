import { gracaAtlante } from './w345-r26.js';
import { gracaFront, gracaAttic } from './w345-courts.js';
import { aradeTower } from './w345-keeps.js';
import { Masonry } from './w240-masonry.js';
import { Face, rectangle, shellFaces } from './w345-faces.js';
import { course, panel } from './w345-monuments.js';
import { light } from './w345-towers.js';
import { parish, theatre } from './w345-fronts.js';
import { aljezurTower, brokenCurtain } from './w345-towers.js';
import { finial } from '../geometry.js';
import { cross, outline } from './structures.js';
import { axes, box, position, roof, shell } from './wave4-geometry.js';
import { court, facade, lowWing } from './wave8-building.js';
import { camilo, coastalPalette, marinha } from './geology.js';

function sanctuary(g,x,z,r,steps,tier) {
  const mesh = new Masonry(g);
  const station = (i,radius) => [x+radius*Math.sin(i*2*Math.PI/steps),z+radius*Math.cos(i*2*Math.PI/steps)];
  for (let i=0; i<steps; i++) {
    const facet = (start,end,low,high) => {
      const f = new Face(mesh,station(i,start*r),station(i+1,start*r),low,high);
      const point = f.point;
      f.point = (u,h,d) => {
        const [px,,pz] = point(u,h,d);
        const scale = 1+(end/start-1)*(h-low)/(high-low);
        return [x+(px-x)*scale,h,z+(pz-z)*scale];
      };
      return f;
    };
    const base = facet(.58,.76,0,2.35);
    mesh.triangle('white',[x,0,z],base.point(base.w,0),base.point(0,0));
    const sector = i%(steps/4);
    if (sector===0 || sector===steps/4-1) {
      const door = rectangle(.08,.09,base.w-.16,2.12);
      base.opening([[door,0],[door,.17,'concrete']],'glass');
      if (!tier) base.bar('white',base.w/2-.035,.09,.07,2.12,.17,.04);
    }
    base.finish('white');
    const slope = facet(.76,.93,2.35,4.1);
    if (!tier && i%2===0) panel(slope,'concrete',.07,2.44,.14,1.56);
    slope.finish('white');
    const lip = facet(.93,1,4.1,5.45);
    panel(lip,'concrete',.025,4.92,lip.w-.05,.19);
    lip.finish('white');
    const ribbon = facet(1,.982,5.3,6.55);
    const pane = rectangle(.076,5.57,ribbon.w-.152,.84);
    ribbon.opening([[pane,0],[pane,.105,'white']],'glass');
    if (!tier) {
      ribbon.bar('white',ribbon.w/2-.038,5.57,.076,.84,.105,.018);
      ribbon.bar('concrete',.076,6.15,ribbon.w-.152,.046,.105,.035);
    }
    ribbon.finish('concrete');
  }
  mesh.finish();
}

function altarFaces(g,main,quarters,tier) {
  const top = quarters.center[2]+5-1.53;
  const base = Math.min(...quarters.rings[0].map(p => p[2]))-.19;
  shellFaces(g,quarters,base,top,'white',(f,i) => {
    const n = i%2 ? 3 : 5;
    course(f,top-.31,'red',.16);
    for (let j=0; j<n; j++) {
      const x = (j+.5)*f.w/n, door = i===1 && j===1;
      light(f,x,top-(door ? 3.04 : 2.26),door ? 1.34 : .96,door ? 1.92 : 1.39,!tier,'red','glass',door);
      if (!tier && !door) {
        for (const sign of [-1,1]) panel(f,'red',x+sign*.82-.12,top-2.27,.24,1.42);
      }
    }
    if (!tier) course(f,top-3.42,'red',.16);
  });
  shellFaces(g,main,-.2,7.82,'white',f => {
    light(f,f.w/2,4.73,.65,1.33,!tier,'red','glass');
    course(f,7.02,'red',.21);
    if (!tier) for (const u of [.09,f.w-.26]) panel(f,'red',u,3.52,.17,3.27);
  });
}

const churchPalette = ['white', 'lioz', 'dark', 'tile'];
function graca(g, { main, church: marker }, tier) {
  if (tier<2) gracaFront(g,main,tier);
  else shell(g, 'white', main, 8.5);
  roof(g, 'tile', main, 8.5, 2.3);
  const [x, z] = marker.center;
  const front = { x, z, yaw: 0 };
  box(g, 'lioz', front, 0, 0, 0, 13.6, 12.6, 1.05);
  box(g, 'lioz', front, 0, 12.1, 0.29, 14.7, 0.68, 0.98);
  for (const [u, atlas] of [[-5.8, true], [-3.6, true], [-2.3, false],
    [2.3, false], [3.6, true], [5.8, true]]) {
    const [px, , pz] = position(front, u, 0.84, 0);
    g.cylinder('lioz', px, 1, pz, 0.33, 10.7, g.detail < 2 ? 6 : 12);
    if (!atlas) continue;
    gracaAtlante(g,px,pz,Math.sign(u));
  }
  if (tier<2) gracaAttic(g,front,tier);
  else box(g, 'lioz', front, 0, 12.75, 0.02, 5.7, 4.65, 0.8);
  cross(g, 'lioz', x, 17.4, z, 1.6);
}

function arade(g, { main }, tier = 0) {
  court(g, main, 'ochre', 5.2, 1.5, 7.6, true);
  const f = axes(main), { w, d } = f;
  for (const [u, v, size] of [[-0.22, -0.13, 9.3], [0.23, -0.07, 6.1]]) {
    if (tier<2) aradeTower(g, f, u*w, v*d, size, tier);
    else box(g, 'ochre', f, u * w, -0.6, v * d, size, 14.45, size * 0.9);
    box(g, 'sandstone', f, u * w, 13.85, v * d, size + 0.24, 0.5, size * 0.91);
    for (const side of [-1, 1]) {
      for (const across of [-0.36, 0, 0.36]) {
        box(g, 'ochre', f, u * w + across * size, 14.35, v * d + side * size * 0.43,
          size * 0.21, 0.65, 0.55);
      }
    }
  }
}

function altar(g, { main, quarters }, tier = 0) {
  if (tier<2) {
    altarFaces(g,main,quarters,tier);
    roof(g,'tile',quarters,quarters.center[2]+5-1.53,1.53);
  } else {
    lowWing(g, quarters, 'white', 5, 1.53);
    outline(g, 'white', main, -0.2, 8.02);
  }
  const f = axes(main);
  box(g, 'red', f, 0, 7.6, 0, f.w + 0.53, 0.36, f.d + 0.53);
  const radius = Math.min(f.w, f.d) * 0.4;
  g.cylinder('glass', f.x, 7.96, f.z, radius, 1.35, g.detail < 2 ? 8 : 12);
  g.cylinder('red', f.x, 9.31, f.z, radius * 1.1, 0.64, 12, 0.10);
  g.cylinder('red', f.x, 9.95, f.z, radius * 0.069, 0.05, 6, 0.35);
}

function soberana(g, { main }, tier = 0) {
  const { x, z, w, d } = axes(main);
  const r = Math.min(w, d) * 0.5;
  const steps = [20, 32, 48, 64][g.detail];
  if (tier<2) sanctuary(g,x,z,r,steps,tier);
  else g.lathe('white', x, 0, z, [[0, 0], [r * 0.58, 0], [r * 0.76, 2.35], [r * 0.93, 4.1], [r, 5.45]], steps);
  if (tier===2) g.lathe('glass', x, 0, z, [[r, 5.30], [r * 0.982, 6.55]], steps);
  g.lathe('white', x, 0, z, [[r, 6.5], [r * 0.988, 7.2], [r * 0.92, 9.8],
    [r * 0.79, 12], [r * 0.58, 14.05], [r * 0.34, 15.3], [r * 0.12, 15.8], [0, 15.95]], steps);
  cross(g, 'white', x, 15.95, z, 1.05);
}

function aljezur(g, { main, cistern, southTower }, tier = 0) {
  const curtain = tier < 2 ? brokenCurtain(g, tier) : null;
  court(g, main, 'sandstone', 2.5, 1.65, 3.2, false, curtain?.span);
  curtain?.finish();
  const [x, z] = southTower.center;
  const size = Math.min(southTower.width, southTower.depth) * 0.5;
  if (tier < 2) aljezurTower(g, southTower, tier);
  else g.cylinder('sandstone', x, -3.2, z, size, 10.2, g.detail < 2 ? 10 : 16, 0.98);
  outline(g, 'ochre', cistern, cistern.center[2] - 0.3, 0.84);
  const f = facade(cistern);
  const [u, , v] = position(f, 0, -cistern.depth * 0.12);
  finial(g, 'sandstone', u, cistern.center[2] + 0.5, v, 0.51, 0.35);
}

export const wave8Models = {
  'convento-da-graca-evora': [graca, churchPalette, [105,250]],
  'teatro-garcia-de-resende': theatre({ height: 17, rows: 2, bays: 5, doors: 3, emberR5: true, emberR51: true, emberR52: true }),
  'igreja-de-sao-mamede-evora': parish('mamede', { height: 16, eave: 8.1, towers: [-1], towerStyle: 'flat', crest: 'gable' }),
  'igreja-da-misericordia-evora': parish('misericordia', { height: 12, eave: 7.2, rise: 2.1, towers: [], arch: 'round', crest: 'gable' }),
  'igreja-de-santa-maria-beja': parish('beja', { height: 19, eave: 9.5, towers: [1], towerStyle: 'pyramid',
    arch: 'pointed', crest: 'gable', portalWidth: 3.25 }),
  'teatro-pax-julia': theatre({ height: 16, rise: 2.1, trim: 'ochre', rows: 2, bays: 5, doors: 3, style: 'deco', emberR5: true, emberR51: true }),
  'castelo-de-sao-joao-do-arade': [arade, ['ochre', 'sandstone', 'dark'], [105, 240]],
  'farol-da-ponta-do-altar': [altar, ['white', 'tile', 'red', 'glass'], [85, 205]],
  'igreja-de-sao-lourenco-almancil': parish('almancil', { height: 11, eave: 6.9, rise: 2.35,
    towerStyle: 'dome', towers: [1], arch: 'square', crest: 'scrolled' }),
  'mae-soberana-loule': [soberana, ['white', 'concrete', 'glass'], [110, 255]],
  'igreja-de-sao-clemente-loule': parish('loule', { height: 23, eave: 9.5, towers: [1], towerStyle: 'flat',
    arch: 'pointed', crest: 'gable' }),
  'castelo-de-aljezur': [aljezur, ['sandstone', 'ochre'], [100, 245]],
  'arco-natural-do-camilo': [camilo, coastalPalette],
  'praia-da-marinha': [marinha, coastalPalette],
};
