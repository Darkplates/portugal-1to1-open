import { anchors, boneca, carrasqueira } from './w345-r20.js';
import { troia } from './w345-r18.js';
import { estoi } from './w345-r17.js';
import { islandHouse, clockWall } from './w345-halls.js';
import { archivolt, traceriedParapet } from './w345-r26.js';
import { industrialWall, mineTower } from './w345-arches.js';
import { block, cella, mosaic, course, panel } from './w345-monuments.js';
import { rectangle, shellFaces } from './w345-faces.js';
import { light } from './w345-towers.js';
import { finial } from '../geometry.js';
import { cross, outline } from './structures.js';
import { archedDoor, axes, baseOf, box, crown, position, roof, shell, window } from './wave4-geometry.js';
import { archRim, brokenWall, openingHead } from './wave7-geometry.js';




function coastalHouse(g, part, index, flat, height, tier) {
  const frame = axes(part), { y, w, d } = frame;
  const trim = index % 3 ? 'blue' : 'white';
  if (tier<2) islandHouse(g,part,y+height,tier);
  else shell(g, 'white', part, y + height);
  if (flat) {
    crown(g, trim, part, y + height - 0.05, false);
  } else {
    roof(g, 'tile', part, y + height, Math.min(1.3, Math.min(w, d) * 0.19));
  }
}

function village(g, parts, tier, armona = false) {
  const ticket = armona ? parts.main : parts.ticket;
  coastalHouse(g, ticket, 0, true, 2.55,tier);
  Object.entries(parts).filter(([role]) => role.startsWith('home')).forEach(([, part], index) => {
    coastalHouse(g, part, index, armona ? index % 3 !== 2 : index % 3 === 1,
      index === 1 && armona ? 4.15 : 2.6 + index % 4 * 0.32,tier);
  });
  const quay = parts.quay;
  const frame = axes(quay);
  // The mapped pier is drawn by ground. Add its painted edge bollards only.
  for (const side of [-1, 1]) {
    for (const t of [-0.21, 0.05, 0.33, 0.45]) {
      const [x, , z] = position(frame, side * Math.min(frame.w * 0.26, 4.2), t * frame.d, 0);
      g.cylinder('blue', x, frame.y + 0.65, z, 0.16, 0.65, 8);
    }
  }
  if (armona) return;
  coastalHouse(g, parts.sacristy, 2, false, 3.2,tier);
  const chapel = parts.main;
  const chapelFrame = axes(chapel);
  const { w, d } = chapelFrame;
  if (tier<2) islandHouse(g,chapel,4.8,tier,true);
  else shell(g, 'white', chapel, 4.8);
  roof(g, 'tile', chapel, 4.8, 1.65);
  const [x, , z] = position(chapelFrame, 0, d * 0.43, 0);
  g.box('white', x, 4.8, z, 2.1, 2.03, 1.02);
  g.box('dark', x, 5.37, z + 0.53, 0.54, 0.84, 0.08);
  cross(g, 'blue', x, 6.8, z, Math.min(1.05, w * 0.1));
}

function milreu(g, { main, ...ruins }, tier = 0) {
  const frame = axes(main);
  const stone = 'sandstone';
  const { w, d } = frame;
  const depth = d * 0.81;
  const width = w * 0.65;
  if (tier<2) block(g,frame,0,-.2,0,w*.98,1.08,d*.98,stone,(f,i) => {
    if (!i || tier===0) mosaic(f,tier===0 && g.detail>=2);
  });
  else box(g, stone, frame, 0, -0.20, 0, w * 0.98, 1.08, d * 0.98);
  box(g, 'brick', frame, 0, 0.85, -depth * 0.48, width, 5.95, 0.86);
  for (const side of [-1, 1]) {
    if (tier<2) block(g,frame,width*side*.47,.85,0,.85,5.95,depth,'brick',
      (f,i) => cella(f,i,side,tier===0 && g.detail>=2));
    else box(g, 'brick', frame, width * side * 0.47, 0.85, 0, 0.85, 5.95, depth);
    box(g, stone, frame, width * side * 0.42, 0.86, depth * 0.46, width * 0.16, 5.7, 0.85);
    box(g, stone, frame, width * side * 0.3, 0.85, 0, 0.31, 0.66, depth * 0.78);
  }
  openingHead(g, 'brick', frame, { z: depth * 0.46, spring: 3.15, rise: 1.7,
    opening: width * 0.53, width, top: 6.5, depth: 0.9 });
  archRim(g, stone, frame, 0, depth * 0.46 + 0.48, 3.15, width * 0.53, 1.7, 0.24);
  box(g, stone, frame, 0, 6.55, -depth * 0.47, width * 1.06, 0.34, 1.03);
  for (const [role, part] of Object.entries(ruins)) {
    brokenWall(g, role === 'baths' ? 'brick' : stone, part, role === 'mausoleum' ? 2.45 : 1.3);
  }
}

function montemor(g, { main, badHour, angel }, tier) {
  const frame = axes(main);
  const { w, d } = frame;
  const opening = w * 0.36;
  const wing = (w - opening) / 2;
  const floor = g.rawFoundations ? -1.2 : -.91;
  for (const side of [-1, 1]) {
    const u = side * (opening + wing) / 2;
    g.traceFoundation?.({ role: 'arch jamb', a: position(frame, u, -d / 2, floor),
      b: position(frame, u, d / 2, floor), gate: true });
    box(g, 'granite', frame, u, floor, 0, wing, 5 - floor, d);
  }
  openingHead(g, 'granite', frame, { spring: 2.7, rise: 1.85, opening, width: w, top: 6.2, depth: d });
  archRim(g, 'lioz', frame, 0, d / 2 + 0.1, 2.7, opening, 1.85, 0.3);
  if (tier<2) clockWall(g,main,tier);
  else outline(g, 'granite', main, 6.19, 7.0);
  crown(g, 'granite', main, 13.2);
  for (const [part, height] of [[badHour, 7.8], [angel, 6.4]]) {
    brokenWall(g, 'granite', part, height, 1.33);
  }
}


function conventCasement(f,x,y,fine) {
  const opening = rectangle(x-.55,y,1.1,1.79);
  f.opening([[rectangle(x-.72,y-.17,1.44,2.13),0],[opening,.19,'lioz']],'dark');
  if (fine) f.bar('lioz',x-.044,y,.088,1.79,.19,.04);
}

function conventWalls(g,main,tier) {
  const rich = g.detail>=2;
  shellFaces(g,main,baseOf(main),12.3,'white',(f,i,k) => {
    const x = f.w/2;
    if (!k && !i) {
      archivolt(f,{x,y:.59,half:2.06,spring:2.42,rise:2.78,depth:.91,pointed:true,tier:tier || !rich});
      if (rich) light(f,x,7.49,1.59,1.82,!tier,'lioz','dark',true);
      else if (!tier) conventCasement(f,x,7.49,false);
    }
    if (!rich && (tier || !g.detail || k)) return;
    if (!k) course(f,10.87,'lioz',.24);
    course(f,.08,'lioz',.38);
    if (!k && i) course(f,4.9,'lioz',.26);
    const n = Math.floor(f.w/(k ? 4.3 : 5.2));
    for (let j=0; j<n; j++) {
      const u = (j+.5)*f.w/n;
      if (!k && !i && (Math.abs(u-x)<3 || Math.abs(Math.abs(u-x)-9.17)<1.65)) continue;
      conventCasement(f,u,6.87,rich && !tier);
    }
    if (rich && !k && (i===0 || i===1 && !tier) && f.w>=3) traceriedParapet(f,tier);
    if (!tier && !k && i===0) {
      for (let j=1;j<n;j++) {
        const u = j*f.w/n;
        if (Math.abs(u-x)<3.4) continue;
        panel(f,'lioz',u-.09,1.0,.18,3.2,.16);
      }
      for (let j=0;j<n;j++) {
        const u = (j+.5)*f.w/n;
        if (Math.abs(u-x)<3 || Math.abs(Math.abs(u-x)-9.17)<1.65) continue;
        panel(f,'lioz',u-.55,6.15,1.1,.22,.16);
      }
    }
  });
}

function conceicao(g, { main }, tier) {
  const frame = axes(main), { w, d } = frame;
  if (tier<2) conventWalls(g,main,tier);
  else shell(g, 'white', main, 12.3);
  roof(g, 'tile', main, 12.3, 3.05);
  const edge = d / 2;
  for (const side of [-1, 1]) {
    box(g, 'lioz', frame, side * w * 0.29, -0.12, edge - 0.32, 1.35, 13, 1.7);
    const [x, , z] = position(frame, side * w * 0.29, edge - 0.32, 0);
    finial(g, 'lioz', x, 12.75, z, 4.6, 0.71);
  }
  for (const x of [-w * 0.36, -w * 0.21, w * 0.21, w * 0.36]) {
    const [cx, , cz] = position(frame, x, edge, 0);
    finial(g, 'lioz', cx, 11.95, cz, 2.6, 0.45);
  }
}

function mina(g, { main, clock, workshops, ruin }, tier = 0) {
  brokenWall(g, 'brick', main, 8.1, 1.2, tier<2 ? industrialWall(g,tier) : undefined);
  brokenWall(g, 'schist', workshops, 3.4, 0.9);
  brokenWall(g, 'schist', ruin, 3.9);
  const frame = axes(clock);
  const top = frame.y + 10.4;
  if (tier<2) mineTower(g,clock,top-1.25,tier);
  else shell(g, 'schist', clock, top - 1.25);
  roof(g, 'brick', clock, top - 1.25, 1.15);
  // The original tower sill defines the northern extent of this site.
  window(g, 'brick', 'dark', frame, 0, top - 3.25, frame.d * 0.5, 0.85, 1.08);
  const power = axes(main);
  const [x, , z] = position(power, power.w * 0.4, -power.d * 0.35, 0);
  g.cylinder('brick', x, power.y, z, 1.38, 13.8, g.detail < 2 ? 10 : 16, 0.66);
  g.cylinder('brick', x, power.y + 13.52, z, 1.01, 0.41, g.detail < 2 ? 10 : 16);
}

const villagePalette = ['white', 'blue', 'dark', 'tile'];
export const wave7Models = {
  'cais-palafitico-da-carrasqueira': [carrasqueira, ['timber', 'paleTimber', 'tile'], [165,410]],
  'algar-seco': [boneca, ['strata', 'timber'], [130,350]],
  'palacio-de-estoi': [estoi, ['penaRed', 'white', 'tile', 'dark'], [140,330]],
  'cemiterio-das-ancoras-do-barril': [anchors, ['rust'], [110,285]],
  'aldeia-da-culatra': [village, villagePalette, [105,265]],
  'ruinas-romanas-de-milreu': [milreu, ['sandstone', 'brick', 'blue'], [90, 225]],
  'castelo-de-montemor-o-novo': [montemor, ['granite', 'lioz', 'dark', 'white'], [135,320]],
  'aldeia-da-armona': [(g, parts, tier) => village(g, parts, tier, true), villagePalette, [105,265]],
  'ruinas-romanas-de-troia': [troia, ['sandstone', 'brick', 'dark'], [130,330]],
  'convento-da-conceicao-beja': [conceicao, ['white', 'lioz', 'dark', 'tile'], [112,265]],
  'mina-de-sao-domingos': [mina, ['brick', 'schist', 'dark'], [244, 420]],
};
