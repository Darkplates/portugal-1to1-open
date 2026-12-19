import { views as eleventh } from './w345-r11-cameras.mjs';
import { views as tenth } from './w345-r10-cameras.mjs';
import { views as ninth } from './w345-r9-cameras.mjs';
import { views as eighth } from './w345-r8-cameras.mjs';
import { layouts as bejaLayouts } from '../../client/landmarks/sul/wave7-survey.js';
import { archedDoor, pointFrame } from '../../client/landmarks/sul/wave4-geometry.js';
import { archBay } from '../../client/landmarks/sul/structures.js';
import { series } from '../../client/landmarks/geometry.js';
import { views as seventh } from './w345-r7-cameras.mjs';
import { frame, windowRow } from '../../client/landmarks/sul/structures.js';
import { views as sixth } from './w345-r6-cameras.mjs';
import { views as fifth } from './w345-r5-cameras.mjs';
import { views as fourth } from './w345-r4-cameras.mjs';
import { views as third } from './w345-r3-cameras.mjs';
import { figure, portal, rose, ModelBuilder } from '../../client/landmarks/geometry.js';
import { regionalMaterials } from '../../client/landmarks/sul/materials.js';
import { layouts } from '../../client/landmarks/sul/wave8-survey.js';
import { church, civic } from '../../client/landmarks/sul/wave8-building.js';
import { adapter } from '../landmarks/elevations.mjs';
import { HEADLESS_THREE } from '../landmarks/headless-three.js';
import { modelFootprint } from '../../client/landmarks/audit/geometry.mjs';
import { LANDMARKS, createLandmark, countTriangles, disposeLandmark } from '../../client/landmarks/sul/index.js';
import { SURVEY } from '../../client/landmarks/sul/survey-data.js';
import { WAVE4_SURVEY } from '../../client/landmarks/sul/wave4-survey.js';
import { axes, position, box, window, roof, shell, squareTower, wall } from '../../client/landmarks/sul/wave4-geometry.js';
import { views } from './w345-r2-cameras.mjs';

// Inventory of architectural features in the original builders. O = aperture,
// R = shaped roof, M = projecting trim, T = tower. No credit for painted lines.
const groups = {
  ORT: 'forte-de-sao-clemente fortaleza-de-sagres',
  ORMT: 'castelo-de-sines forte-da-ponta-da-bandeira castelo-de-alcoutim sao-francisco-evora se-de-evora colegio-do-espirito-santo mesquita-igreja-de-mertola igrejas-do-castelo-de-tavira se-de-faro mercado-de-loule se-de-silves se-de-portalegre ermida-de-sao-bras-evora se-de-elvas igreja-de-santo-antonio-lagos igreja-matriz-de-portimao igreja-do-carmo-faro igreja-matriz-de-cacela-velha largo-da-igreja-de-querenca igreja-matriz-de-alvor convento-da-conceicao-beja igreja-de-sao-mamede-evora igreja-de-santa-maria-beja igreja-de-sao-lourenco-almancil igreja-de-sao-clemente-loule loios-e-palacio-cadaval mosteiro-de-flor-da-rosa',
  ORM: 'paco-ducal-vila-vicosa mercados-de-olhao igreja-da-misericordia-de-tavira mercado-de-escravos-lagos enseada-do-carvoeiro capela-dos-ossos-faro praca-marques-de-pombal-vrsa ermida-de-nossa-senhora-de-guadalupe palacio-de-estoi convento-da-graca-evora teatro-garcia-de-resende igreja-da-misericordia-evora teatro-pax-julia mae-soberana-loule praca-gil-eanes misericordia-de-beja coreto-manuel-bivar praca-da-republica-tavira jardim-do-coreto-tavira capela-de-nossa-senhora-da-rocha',
  OMT: 'castelo-de-montemor-o-novo castelo-de-castro-marim castelo-de-noudar arco-da-vila torre-de-estremoz torre-de-beja castelo-de-evoramonte castelo-de-sao-joao-do-arade castelo-de-marvao castelo-de-vide castelo-de-mertola castelo-de-silves castelo-de-loule',
  OM: 'forte-de-nossa-senhora-da-queimada muralhas-seiscentistas-de-elvas fortaleza-de-santa-catarina aqueduto-agua-de-prata aqueduto-da-amoreira ponte-antiga-de-tavira ponte-romana-de-vila-formosa porta-nova-faro',
  OT: 'monsaraz muralhas-de-lagos ponte-internacional-do-guadiana muralhas-e-aqueduto-de-serpa',
  OR: 'forte-de-sao-sebastiao aldeia-da-culatra aldeia-da-armona cais-palafitico-da-carrasqueira',
  O: 'barragem-de-alqueva anta-grande-do-zambujeiro ponta-da-piedade arco-natural-da-albandeira arco-natural-do-camilo algar-de-benagil algar-seco praia-da-marinha',
  RMT: 'torre-do-relogio-albufeira farol-de-alfanzina farol-do-cabo-de-santa-maria farol-da-ponta-da-piedade farol-da-ponta-do-altar',
  RT: 'mina-de-sao-domingos castelo-de-alcacer-do-sal castelo-de-viana-do-alentejo castelo-de-arraiolos castelo-de-moura forte-da-graca forte-de-santa-luzia forte-de-cacela-velha',
  M: 'fonte-do-giraldo pelourinho-de-beja fontes-de-alte',
  T: 'castelo-de-santiago-do-cacem fortaleza-de-juromenha castelo-de-paderne castelo-de-tavira castelo-de-aljezur foia falesia-do-peneco',
};
const flags = new Map(Object.entries(groups).flatMap(([code, ids]) => ids.split(' ').map(id => [id, code])));
for (const id of ['palacio-de-dom-manuel','forte-de-santo-antonio-de-belixe',
  'santuario-do-senhor-jesus-da-piedade','teatro-das-figuras']) flags.set(id,'ORMT');
flags.set('castelo-de-alvito','OMT');
flags.set('museu-da-tapecaria-de-portalegre','ORM');
flags.set('farol-do-cabo-de-sines','OMT');
flags.set('matriz-de-reguengos-de-monsaraz','ORMT');
flags.set('se-catedral-de-beja','ORMT');
flags.set('estacao-ferroviaria-de-evora','ORM');
flags.set('torre-do-esporao','OMT');
flags.set('convento-das-bernardas','ORM');
flags.set('convento-do-espinheiro','ORMT');
flags.set('santa-maria-da-devesa','ORMT');
flags.set('forte-de-santo-antonio-da-pedra-da-gale','ORMT');
flags.set('casino-de-monte-gordo','ORM');
flags.set('teatro-bernardim-ribeiro','ORM');
flags.set('forte-de-almadena','OM');
flags.set('matriz-de-olhao','ORMT');
flags.set('igreja-matriz-de-albufeira','ORMT');
flags.set('estacao-ferroviaria-de-faro','ORM');
flags.set('praca-de-touros-de-beja','OM');
flags.set('torre-das-aguias','OMT');
flags.set('cine-teatro-curvo-semedo','ORM');
flags.set('sao-sebastiao-de-lagos','ORMT');
flags.set('casino-de-troia','ORM');
flags.set('camara-municipal-de-evora','ORM');
flags.set('camara-municipal-de-silves','ORM');
flags.set('palacio-fialho','ORM');
flags.set('matriz-de-santa-barbara-de-nexe','ORMT');
export const templates = 'teatro-garcia-de-resende igreja-de-sao-mamede-evora igreja-da-misericordia-evora igreja-de-santa-maria-beja teatro-pax-julia igreja-de-sao-lourenco-almancil igreja-de-sao-clemente-loule'.split(' ');

// Shared primary massing families with site-specific accessories.
const shared = new Set([
  'aldeia-da-culatra', 'aldeia-da-armona', 'castelo-de-aljezur', 'castelo-de-sao-joao-do-arade',
  'castelo-de-alcoutim', 'castelo-de-sines', 'castelo-de-mertola', 'castelo-de-marvao',
  'castelo-de-vide', 'castelo-de-tavira', 'castelo-de-noudar', 'castelo-de-paderne',
  'castelo-de-santiago-do-cacem', 'castelo-de-arraiolos', 'castelo-de-moura',
  'castelo-de-viana-do-alentejo', 'castelo-de-alcacer-do-sal', 'forte-de-cacela-velha',
  'forte-da-graca', 'forte-de-santa-luzia', 'farol-da-ponta-da-piedade', 'farol-de-alfanzina',
  'farol-do-cabo-de-santa-maria', 'torre-de-beja', 'torre-de-estremoz',
]);

export function original(id) {
  const options = [
    {height: 17, doors: 3},
    {height: 16, eave: 8.1, towers: [-1], towerStyle: 'flat', crest: 'gable'},
    {height: 12, eave: 7.2, rise: 2.1, towers: [], crest: 'gable'},
    {height: 19, eave: 9.5, arch: 'pointed', crest: 'gable', portalWidth: 3.25},
    {height: 16, rise: 2.1, trim: 'ochre', doors: 3, style: 'deco'},
    {height: 11, eave: 6.9, rise: 2.35, towerStyle: 'dome', arch: 'square'},
    {height: 23, eave: 9.5, towerStyle: 'flat', arch: 'pointed', crest: 'gable'},
  ];
  const settings = options[templates.indexOf(id)];
  const palette = ['white', settings.trim ?? 'lioz', 'tile', 'dark'];
  const g = new ModelBuilder(adapter, regionalMaterials({THREE: adapter}, palette), id);
  g.detail = 2;
  const {parts} = layouts[id];
  if (id.startsWith('teatro')) civic(g, parts.main, settings);
  else church(g, parts, settings);
  return g.finish();
}

// Round 2 keeps the original far builders except at Alcácer, where the
// detached OBB windows are retained only in this test reference.
export function beforeRound2(id, quality = 'high') {
  const ctx = { THREE: adapter, settings: { quality }, rawFoundations: true };
  if (id !== 'castelo-de-alcacer-do-sal') return createLandmark(id, ctx, 2);
  const p = WAVE4_SURVEY[id].parts;
  const g = new ModelBuilder(adapter, regionalMaterials(ctx, ['ochre','sandstone','white','tile']), id);
  g.detail = ['low','medium','high','ultra'].indexOf(quality);
  for (const section of [p.north, p.west, p.south, p.east, p.upper]) wall(g, 'ochre', section, 5.4, 1.75);
  for (const keep of [p.keep0, p.keep1, p.clock]) squareTower(g, keep, 'ochre', 'sandstone', 9.5, false);
  const top = p.convent.center[2] + 11.1;
  shell(g, 'white', p.convent, top);
  roof(g, 'tile', p.convent, top, 3.4);
  const f = axes(p.convent, 165);
  for (const u of [-.31,-.21,-.11,0,.11,.21,.31]) {
    box(g, 'ochre', f, u*f.w, top-4.2, f.d/2+.015, .82, 1.52, .13);
  }
  return g.finish();
}

// Restore only displaced details discarded from the far shells.
export function beforeRound3(id, quality = 'high') {
  const ctx = { THREE: adapter, settings: { quality }, rawFoundations: true };
  const root = createLandmark(id, ctx, 2);
  if (id==='ruinas-romanas-de-milreu' || id==='fortaleza-de-juromenha') return root;
  const p = (SURVEY[id] ?? WAVE4_SURVEY[id]).parts;
  const g = new ModelBuilder(adapter, regionalMaterials(ctx, ['white','sandstone','dark']), id);
  g.detail = ['low','medium','high','ultra'].indexOf(quality);
  if (id==='forte-da-graca') {
    const house = frame(p.governor);
    windowRow(g, 'sandstone', 'dark', house.x, 9.1, house.z + 9.12, 12, 3, 3.1, true);
  } else if (id==='forte-de-santa-luzia') {
    const b = frame(p.outer);
    portal(g, 'white', 'dark', b.x - 4, 0, b.z + 4.1, 3.2, 3.8, 1.5, false, 0.31);
  } else if (id==='castelo-de-arraiolos') {
    const gate = axes(p.clock);
    box(g, 'white', gate, 0, gate.y + 7, gate.d / 2 + 0.04, 0.83, 0.85, 0.15);
  } else {
    const f = axes(p.church, 258);
    const [x, y, z] = position(f, 0, f.d / 2 + 0.12, f.y + 3.5);
    figure(g, 'sandstone', x, y, z, 0.75);
    box(g, 'sandstone', f, 0, f.y + 0.1, f.d / 2 + 0.08, 2.4, 3.35, 0.18);
  }
  root.add(g.finish());
  return root;
}

function keepWindows(g, part, height, material = 'dark') {
  for (const facing of [0, 90, 180, 270]) {
    const f = axes(part, facing);
    box(g, material, f, 0, f.y + height * 0.39, f.d / 2 + 0.025, 0.29, height * 0.17, 0.1);
    if (g.detail >= 2) box(g, material, f, f.w * 0.18, f.y + height * 0.71, f.d / 2 + 0.025, 0.3, 0.86, 0.1);
  }
}

// The far tier preserves the load-bearing geometry. Restore the original
// window boxes and displaced Vide portal only for the historical audit.
export function beforeRound4(id, quality = 'high') {
  const ctx = { THREE: adapter, settings: { quality }, rawFoundations: true };
  const root = createLandmark(id, ctx, 2);
  if (!id.startsWith('castelo-') && id!=='farol-de-alfanzina') return root;
  const p = (SURVEY[id] ?? WAVE4_SURVEY[id]).parts;
  const g = new ModelBuilder(adapter, regionalMaterials(ctx, ['granite','sandstone','dark']), id);
  g.detail = ['low','medium','high','ultra'].indexOf(quality);
  if (id==='farol-de-alfanzina') {
    const [x,z,y] = p.tower.center;
    for (const h of [6.75,10.6,14.15]) g.box('granite',x,y+h,z+2.93,.41,1.16,.32);
  } else if (id==='castelo-de-noudar') {
    keepWindows(g,p.keep,17.5);
  } else {
    const vide = id==='castelo-de-vide', b = frame(vide ? p.keep : p.main);
    const [x,y,z,w,d,h] = vide ? [b.x,-1.1,b.z,b.w,b.d,14.25] :
      [b.x-19,-.3,b.z-10.9,12.5,11.6,29.5];
    for (const r of [.26,.52,.78]) {
      g.box('dark',x+(r-.5)*w,y+r*h,z+d/2+.03,.24,1.3,.11);
      g.box('dark',x-w/2-.03,y+r*h,z-(r-.5)*d,.11,1.25,.24);
    }
    if (vide) {
      const gate = frame(p.gate);
      portal(g,'sandstone','dark',gate.x,0,gate.z1+.04,2.4,2.9,1.4,true);
    }
  }
  root.add(g.finish());
  return root;
}

// Restore the old surface-mounted details on the preserved far bodies.
export function beforeRound5(id, quality = 'high') {
  const ctx = { THREE: adapter, settings: { quality }, rawFoundations: true };
  const root = createLandmark(id,ctx,2);
  const p = (SURVEY[id] ?? WAVE4_SURVEY[id] ?? layouts[id]).parts;
  const g = new ModelBuilder(adapter,regionalMaterials(ctx,['sandstone','marble','lioz','dark']),id);
  g.detail = ['low','medium','high','ultra'].indexOf(quality);
  if (id==='castelo-de-sao-joao-do-arade') {
    const f = axes(p.main);
    for (const [u,v,size] of [[-.22,-.13,9.3],[.23,-.07,6.1]]) {
      for (const a of [-.23,.23]) {
        window(g,'sandstone','dark',f,u*f.w+a*size,10.5,v*f.d+size*.45,.64,1.69);
      }
    }
  } else if (id==='muralhas-de-lagos') {
    const f = axes(p.palace,180);
    for (const a of [-.28,-.14,.14,.28]) {
      box(g,'dark',f,f.w*a,p.palace.center[2]+8.5-3.4,f.d/2+.04,.46,1.45,.13);
    }
  } else {
    const b = frame(p.keep ?? p.main);
    const [y,h] = {
      'castelo-de-marvao':[.7,20.3], 'torre-de-beja':[0,40],
      'castelo-de-sines':[.65,13.15], 'torre-de-estremoz':[-.1,27.1],
    }[id];
    const w = b.w || 10.9, d = b.d || 10.3;
    for (const r of [.26,.52,.78]) {
      g.box('dark',b.x+(r-.5)*w,y+r*h,b.z+d/2+.03,.24,1.3,.11);
      g.box('dark',b.x-w/2-.03,y+r*h,b.z-(r-.5)*d,.11,1.25,.24);
    }
    if (id==='castelo-de-sines') {
      for (const a of [-.62,.62]) portal(g,'sandstone','dark',b.x+a,8.8,b.z1+.04,1,1.5,.53,true,.17);
    } else if (id==='torre-de-beja') {
      portal(g,'marble','dark',b.x-1.2,8.1,b.z1+.08,2,2.88,1.15,true,.19);
    } else if (id==='torre-de-estremoz') {
      portal(g,'lioz','dark',b.x+.75,4,b.z1+.08,1.7,2.1,.9,true,.16);
    }
  }
  root.add(g.finish());
  return root;
}

// Restore the superseded surface treatments for the historical
// inventory. The structural hosts are the unchanged far-tier solids.
export function beforeRound6(id, quality = 'high') {
  const ctx = { THREE: adapter, settings: { quality }, rawFoundations: true };
  const root = createLandmark(id,ctx,2);
  if (id==='mina-de-sao-domingos') return root;
  const p = (SURVEY[id] ?? WAVE4_SURVEY[id]).parts;
  const g = new ModelBuilder(adapter,regionalMaterials(ctx,['sandstone','brick','lioz','dark']),id);
  g.detail = ['low','medium','high','ultra'].indexOf(quality);
  function slits(x,y,z,w,d,h) {
    for (const r of [.26,.52,.78]) {
      g.box('dark',x+(r-.5)*w,y+r*h,z+d/2+.03,.24,1.3,.11);
      g.box('dark',x-w/2-.03,y+r*h,z-(r-.5)*d,.11,1.25,.24);
    }
  }
  if (id==='porta-nova-faro') {
    const [a,b] = p.street.rings[0], [x,z,y] = p.gate.center;
    const yaw = -Math.atan2(b[1]-a[1],b[0]-a[0])+Math.PI/2;
    box(g,'lioz',{x,z,y,yaw},0,y+3.52,-1.32,.77,.41,.16);
  } else if (id==='castelo-de-alcoutim') {
    const b = frame(p.main);
    slits(b.x-21,-.1,b.z-13,9.5,8.6,9.2);
  } else if (id==='monsaraz') {
    const b = frame({rings:[p.castle.rings[0].filter(([x]) => x< -55)]});
    for (const [x,z,w,h] of [[b.x0+10,b.z+4,9.5,15],[b.x1-4,b.z-13,7,11],
      [b.x-7,b.z1-7,6.4,11],[b.x-1,b.z0+4,6.4,11]]) slits(x,-.5,z,w,w,h);
    const church = frame(p.mercy);
    portal(g,'sandstone','dark',church.x,0,church.z1+.04,2.2,2.3,1.05);
  } else if (id==='castelo-de-loule') {
    const f = axes(p.main);
    for (const [u,v,w,h] of [[-25,19,9,10.8],[-22,-9,8.2,13.6],[21,-16,8.8,12.2]]) {
      box(g,'dark',f,u,h-5,v+w*.43,.29,1.3,.15);
    }
  } else {
    const f = axes(p.main,180);
    box(g,'dark',f,0,2.2,f.d/2,1.6,2.55,.16);
  }
  root.add(g.finish());
  return root;
}

function squareFront(g,part,target,height) {
  const f = axes(part, Math.atan2(target[0]-part.center[0],part.center[1]-target[1])*180/Math.PI);
  const top = part.center[2]+height;
  const across = Math.max(1, Math.round(f.w / 3.6));
  const z = f.d / 2 + 0.01;
  const floors = Math.max(1, Math.min(3, Math.round(height / 2.85)));
  for (let i = 0; i < across; i++) {
    const u = f.w * ((i + 0.5) / across - 0.5);
    for (let floor = 0; floor < floors; floor++) {
      window(g, 'lioz', 'dark', f, u, f.y + 0.56 + floor * 2.64, z, 0.83, floor ? 1.29 : 1.73);
      if (g.detail >= 2 && floor && i % 2 === 0) {
        box(g, 'lioz', f, u, f.y + 0.38 + floor * 2.64, z + 0.18, 1.4, 0.15, 0.51);
        box(g, 'dark', f, u, f.y + 0.53 + floor * 2.64, z + 0.42, 1.25, 0.46, 0.055);
      }
    }
  }
  for (const side of [-1, 1]) {
    box(g, 'lioz', f, side * (f.w / 2 - 0.2), f.y, z, 0.34, height, 0.17);
  }
  box(g, 'lioz', f, 0, top - 0.29, z, f.w, 0.28, 0.24);
}

// Restore only retired surface geometry over the original far solids.
export function beforeRound7(id, quality = 'high') {
  const ctx = { THREE: adapter, settings: { quality }, rawFoundations: true };
  const root = createLandmark(id,ctx,2);
  if (id==='farol-da-ponta-do-altar' || id==='fortaleza-de-sagres') return root;
  const p = (SURVEY[id] ?? WAVE4_SURVEY[id] ?? layouts[id]).parts;
  const g = new ModelBuilder(adapter,regionalMaterials(ctx,['granite','concrete','lioz','dark']),id);
  g.detail = ['low','medium','high','ultra'].indexOf(quality);
  if (id==='mae-soberana-loule') {
    const {x,z,w,d} = axes(p.main);
    const r = Math.min(w,d)*.5, steps = [20,32,48,64][g.detail];
    for (let i=0; i<steps; i+=g.detail<2 ? 1 : 2) {
      const a = i*2*Math.PI/steps;
      g.box('concrete',x+Math.cos(a)*r*.989,5.37,z+Math.sin(a)*r*.989,.19,1.25,.18);
    }
  } else if (id==='praca-marques-de-pombal-vrsa') {
    for (const part of [p.west0,p.west1,p.south,p.townHall,p.church]) {
      squareFront(g,part,p.square.center,part===p.church ? 9.2 : part===p.townHall ? 7.7 : 6.3);
    }
    const [x,z] = p.square.center;
    const c = axes(p.church,Math.atan2(x-p.church.center[0],p.church.center[1]-z)*180/Math.PI);
    window(g,'lioz','dark',c,c.w*.48,c.y+11.7,c.d/2-1.05,.77,1.7);
  } else if (id==='castelo-de-evoramonte') {
    const y = p.main.center[2];
    for (const sign of [-1,1]) {
      g.box('dark',0,y+.25,sign*8.21,1.25,2.45,.1);
      g.box('dark',0,y+17,sign*9.02,.54,1.7,.14);
    }
  } else {
    const b = frame(p.main);
    for (const sx of [-1,1]) for (const sz of [-1,1]) {
      g.box('dark',b.x+sx*(b.w/2-1.15),6.05,b.z+sz*(b.d/2-1.55)+sz*1.36,.16,.75,.17);
    }
    portal(g,'granite','dark',b.x,.38,b.z1-.18,3.1,2.9,1.5,false,.24);
  }
  root.add(g.finish());
  return root;
}

// Reconstruct the old free-standing decorations on the far solids.
export function beforeRound8(id, quality = 'high') {
  const ctx = { THREE: adapter, settings: { quality }, rawFoundations: true };
  const root = createLandmark(id,ctx,2);
  if (id==='castelo-de-castro-marim' || id==='igreja-da-misericordia-de-tavira') return root;
  const p = (SURVEY[id] ?? WAVE4_SURVEY[id] ?? layouts[id] ?? bejaLayouts[id]).parts;
  const g = new ModelBuilder(adapter,regionalMaterials(ctx,['lioz','white','dark']),id);
  g.detail = ['low','medium','high','ultra'].indexOf(quality);
  if (id==='colegio-do-espirito-santo') {
    for (const ring of p.main.rings.slice(1)) {
      const court = frame({rings:[ring]});
      if (court.w<18 || court.d<14) continue;
      const n = Math.round(court.w / 4.8);
      for (const side of [-1, 1]) {
        for (const px of series(n, court.x - court.w / 2 + court.w / (2 * n), court.w / n)) {
          archBay(g, 'lioz', { x: px, z: court.z + side * (court.d / 2 - 0.35), width: court.w / n,
            depth: 1.1, span: court.w / n * 0.73, spring: 2.4, rise: 1.0, top: 4.4 });
          if (g.detail >= 1) archBay(g, 'lioz', { x: px, z: court.z + side * (court.d / 2 - 0.35),
            base: 6.5, width: court.w / n, depth: 0.85, span: court.w / n * 0.67, spring: 2.2, rise: 0.85, top: 3.7 });
        }
      }
    }
  } else if (id==='torre-do-relogio-albufeira') {
    const b = pointFrame(p.tower.center,axes(p.main).yaw), top = b.y+16.9;
    for (const turn of [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2]) {
      const side = { ...b, yaw: b.yaw + turn };
      const h = top - 3.13, normal = [Math.sin(side.yaw), 0, Math.cos(side.yaw)];
      g.instance('dark', 'cylinder:18:1', position(side, 0, 2.41, h), [0.96, 0.19, 0.96], 0, normal);
      g.instance('white', 'cylinder:18:1', position(side, 0, 2.51, h), [0.82, 0.05, 0.82], 0, normal);
      g.beam('dark', position(side, 0, 2.56, h), position(side, 0.32, 2.56, h + 0.24), 0.062);
      g.beam('dark', position(side, 0, 2.56, h), position(side, -0.06, 2.56, h + 0.49), 0.062);
    }
  } else if (id==='convento-da-conceicao-beja') {
    const frame = axes(p.main), edge = frame.d/2;
    archedDoor(g, 'lioz', 'dark', frame, 0, 0.08, edge + 0.11, 3.2, 2.3, 3, true);
    archedDoor(g, 'lioz', 'dark', frame, 0, 7.5, edge + 0.11, 1.65, 1.15, 1.35, true);
  } else {
    const [x,z] = p.church.center, front = {x,z,yaw:0};
    archedDoor(g, 'lioz', 'dark', front, 0, 0.9, 0.66, 2.8, 3.2, 0.83);
    window(g, 'lioz', 'dark', front, 0, 8.65, 0.65, 1.9, 2.2);
  }
  root.add(g.finish());
  return root;
}

// The far tiers retain all structural solids. Recreate retired surface
// geometry separately so the original audit and High replay stay available.
export function beforeRound9(id, quality = 'high') {
  const ctx = { THREE: adapter, settings: { quality }, rawFoundations: true };
  const root = createLandmark(id,ctx,2);
  if (id==='mercados-de-olhao' || id==='mercado-de-escravos-lagos') return root;
  const p = (SURVEY[id] ?? WAVE4_SURVEY[id]).parts;
  const g = new ModelBuilder(adapter,regionalMaterials(ctx,['lioz','white','dark']),id);
  g.detail = ['low','medium','high','ultra'].indexOf(quality);
  if (id==='se-de-portalegre') {
    const f = {x:-38.25,z:-2.8,yaw:-Math.PI/2,y:-7};
    for (const s of [-1,1]) archedDoor(g,'lioz','dark',f,s*7.8,f.y+.32,.1,1.64,2.4,.78);
    box(g,'white',f,0,f.y,-.57,16.9,13.9-f.y-.4,1.08);
    archedDoor(g,'lioz','dark',f,0,f.y+.35,.13,3.35,4,1.48);
    for (const u of [-5.7,0,5.7]) window(g,'lioz','dark',f,u,4.8,.16,1.8,3.1);
  } else if (id==='se-de-faro') {
    const t = frame(p.tower);
    rose(g,'lioz','dark',t.x,11.7,t.z1+.09,1.15);
  } else if (id==='sao-francisco-evora') {
    rose(g,'lioz','dark',-9.1+4,15,2.45+28.5+.45,2.15);
  } else {
    for (const part of [p.santaMaria,p.santiago]) {
      const b = frame(part), first = part===p.santaMaria;
      portal(g,'lioz','dark',b.x-2,(first ? 0 : -2.4)+.35,b.z1-1.1,3.8,4.5,2,first);
    }
  }
  root.add(g.finish());
  return root;
}

// Restore the old projected rows and retired portals over the far shells.
function sideOpenings(g, part, y, height, count, trim = 'lioz') {
  const f = axes(part);
  for (const side of [-1, 1]) {
    const view = { ...f, yaw: f.yaw + (side < 0 ? Math.PI : 0) };
    for (let i = 0; i < count; i++) {
      const u = f.w * ((i + 1) / (count + 1) - 0.5);
      window(g, trim, 'dark', view, u, y, f.d / 2 + 0.01, 0.8, height);
    }
  }
}

function pilasters(g, frame, trim, y0, top, xs) {
  for (const x of xs) {
    box(g, trim, frame, x, y0, 0.2, 0.46, top - y0, 0.46);
    box(g, trim, frame, x, y0, 0.26, 0.78, 0.47, 0.65);
    box(g, trim, frame, x, top - 0.37, 0.28, 0.76, 0.37, 0.66);
  }
}

export function beforeRound10(id,quality='high') {
  const ctx = { THREE: adapter, settings: { quality }, rawFoundations: true };
  const root = createLandmark(id,ctx,2);
  if (id==='igreja-do-carmo-faro') return root;
  const p = WAVE4_SURVEY[id].parts, {main} = p;
  const g = new ModelBuilder(adapter,regionalMaterials(ctx,['lioz','dark']),id);
  g.detail = ['low','medium','high','ultra'].indexOf(quality);
  const front = (part,x,z,w,yaw) => ({x,z,w,yaw:yaw*Math.PI/180,y:part.center[2]});
  if (id==='igreja-matriz-de-portimao') {
    const f = front(main, 18.65, 1.5, 19.6, 90);
    const top = f.y+10;
    pilasters(g, f, 'lioz', f.y, top, [-8.9, 8.9]);
    archedDoor(g, 'lioz', 'dark', f, 0, f.y + 0.15, 0.15, 2.92, 3.13, 1.63, true);
    archedDoor(g, 'lioz', 'dark', f, 0, f.y + 0.15, 0.05, 3.57, 3.32, 1.84, true);
    window(g, 'lioz', 'dark', f, 0, f.y + 7.1, 0.07, 1.35, 2.1);
  } else if (id==='capela-dos-ossos-faro') {
    const f = front(main, 0.15, 3.17, 7.3, 0);
    const y = f.y;
    archedDoor(g, 'lioz', 'dark', f, 0, y + 0.11, 0, 1.72, 1.94, 0.81);
    box(g, 'lioz', f, 0, y + 3.23, 0.17, 0.91, 0.42, 0.21);
  } else if (id==='igreja-matriz-de-alvor') {
    const f = front(p.main, -16.3, -0.1, 15.6, -90);
    const y = f.y, top = y+8.7;
    archedDoor(g, 'lioz', 'dark', f, 0, y + 0.15, 0.17, 2.54, 2.61, 1.4, true);
    pilasters(g, f, 'lioz', y, top - 0.1, [-6.16, -2.0, 2.0, 6.16]);
    for (const side of [-1, 1]) window(g, 'lioz', 'dark', f, side * 4.15, y + 2.8, 0.13, 0.89, 1.58);
  } else if (id==='igreja-matriz-de-cacela-velha') {
    const f = front(p.main, -13.1, 2.65, 11.45, -90);
    const y = f.y;
    archedDoor(g, 'lioz', 'dark', f, 0, y, 0.63, 2.08, 2.82, 0.9);
    pilasters(g, f, 'lioz', y, y + 4.52, [-1.71, 1.71]);
    window(g, 'lioz', 'dark', f, 0, y + 4.7, 0.4, 0.72, 1.08);
  } else if (id==='largo-da-igreja-de-querenca') {
    const f = front(main, -14.55, 0, 11.62, -90);
    const y = f.y;
    archedDoor(g, 'lioz', 'dark', f, 1.4, y, 0.16, 1.88, 2.32, 0.94, true);
    window(g, 'lioz', 'dark', f, 1.4, y + 4.45, 0.1, 0.98, 1.82);
    for (const part of [p.parish,p.touristOffice]) sideOpenings(g,part,part.center[2]+1.9,1.7,3);
  } else if (id==='igreja-de-santo-antonio-lagos') {
    const [x,z,y] = p.marker.center;
    const f = pointFrame([x-8.1,z-1.9,y+.12],-.57-Math.PI/2);
    archedDoor(g, 'lioz', 'dark', f, 0, y, 0.13, 2.12, 3.03, 0.9);
    window(g, 'lioz', 'dark', f, 0, y + 5.25, 0.02, 1.25, 1.85);
  }
  root.add(g.finish());
  return root;
}

// Restore the retired rows over the unchanged shells for the historical audit.
function oldIslandRow(g,part,index,height) {
  const frame = axes(part), { y, w, d } = frame;
  const trim = index % 3 ? 'blue' : 'white';
  const opening = Math.max(0.5, Math.min(w * 0.27, 1.15));
  const front = d / 2;
  window(g, trim, 'dark', frame, 0, y + 0.05, front, opening, Math.min(height - 0.37, 2.05));
  if (w >= 4.3) {
    for (const side of [-1, 1]) {
      window(g, trim, 'dark', frame, w * side * 0.27, y + 1.03, front, opening * 0.9, 0.98);
    }
  }
}

export function beforeRound11(id,quality='high') {
  const ctx = {THREE:adapter,settings:{quality},rawFoundations:true};
  const root = createLandmark(id,ctx,2);
  if (id==='muralhas-e-aqueduto-de-serpa') return root;
  const p = (bejaLayouts[id] ?? SURVEY[id]).parts;
  const g = new ModelBuilder(adapter,regionalMaterials(ctx,['lioz','white','dark','blue','ochre']),id);
  g.detail = ['low','medium','high','ultra'].indexOf(quality);
  if (id.startsWith('aldeia-')) {
    const armona = id==='aldeia-da-armona';
    oldIslandRow(g,armona ? p.main : p.ticket,0,2.55);
    Object.entries(p).filter(([role]) => role.startsWith('home')).forEach(([, part], index) => {
      oldIslandRow(g,part,index,index===1 && armona ? 4.15 : 2.6+index%4*.32);
    });
    if (!armona) {
      oldIslandRow(g,p.sacristy,2,3.2);
      const f = axes(p.main);
      archedDoor(g,'blue','dark',f,0,.04,f.d/2,1.35,1.4,.55);
    }
  } else if (id==='castelo-de-montemor-o-novo') {
    const frame = axes(p.main), {w,d} = frame;
    for (const x of [-w * 0.21, w * 0.21]) {
      box(g, 'dark', frame, x, 8.9, d / 2 + 0.09, 0.25, 1.45, 0.09);
    }
    const [x, , z] = position(frame, 0, d / 2 + 0.1, 0);
    g.beam('white', [x, 11.6, z], [x + Math.sin(frame.yaw) * 0.18, 11.6, z + Math.cos(frame.yaw) * 0.18],
      1.07, 0.17, true);
    box(g, 'dark', frame, 0.09, 11.25, d / 2 + 0.22, 0.066, 0.37, 0.06);
  } else if (id==='mesquita-igreja-de-mertola') {
    const b = frame(p.main);
    portal(g, 'lioz', 'dark', b.x + b.w * 0.18, 0, b.z1, 2.25, 2.6, 1.34);
    g.aperture('dark', [[-1.0, 0], [-1.0, 1.9], [-1.35, 2.3], [-1.15, 3.0],
      [-0.62, 3.55], [0, 3.72], [0.62, 3.55], [1.15, 3.0], [1.35, 2.3],
      [1.0, 1.9], [1.0, 0]], b.x - b.w * 0.29, 0, b.z1 + 0.04, ['mertola-horseshoe']);
  } else {
    const b = frame(p.main);
    for (const side of [-1,1]) {
      const face = b.z+side*(b.d/2+.03);
      g.box('ochre',b.x,.34,face,b.w-8,.64,.23);
      windowRow(g,'ochre','dark',b.x,1.8,face,b.w*.81,18,2.55,true);
    }
    portal(g,'ochre','dark',b.x,.16,b.z1+.31+.6,5.2,4,2.3,false,.39);
  }
  root.add(g.finish());
  return root;
}

export function measure(id) {
  const fallback = ['paco-ducal-vila-vicosa', 'ermida-de-sao-bras-evora'].includes(id);
  const THREE = fallback ? { ...adapter, ExtrudeGeometry: HEADLESS_THREE.ExtrudeGeometry } : adapter;
  const root = eleventh.some(([name]) => name === id) ? beforeRound11(id) :
    tenth.some(([name]) => name === id) ? beforeRound10(id) :
    ninth.some(([name]) => name === id) ? beforeRound9(id) :
    eighth.some(([name]) => name === id) ? beforeRound8(id) :
    seventh.some(([name]) => name === id) ? beforeRound7(id) :
    sixth.some(([name]) => name === id) ? beforeRound6(id) :
    fifth.some(([name]) => name === id) ? beforeRound5(id) :
    fourth.some(([name]) => name === id) ? beforeRound4(id) :
    third.some(([name]) => name === id) ? beforeRound3(id) : views.some(([name]) => name === id) ? beforeRound2(id) : templates.includes(id) ? original(id) : createLandmark(id,
    { THREE, settings: { quality: 'high' } }, id === 'castelo-de-paderne' ? 2 : undefined);
  const model = root.levels?.[0].object ?? root;
  const triangles = countTriangles(model), materials = new Set();
  const expanded = new Set();
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    materials.add(mesh.material.name);
    const geo = mesh.geometry;
    if (!geo.elevationTriangles || expanded.has(geo)) return;
    expanded.add(geo);
    const points = geo.elevationTriangles.flat();
    geo.index = null;
    geo.attributes.position = { count: points.length, getX: i => points[i][0], getY: i => points[i][1], getZ: i => points[i][2] };
  });
  let area;
  if (fallback) {
    const [outer] = (SURVEY[id] ?? WAVE4_SURVEY[id]).parts.main.rings;
    area = Math.abs(outer.reduce((sum, [x, z], i) => {
      const [u, v] = outer[(i+1)%outer.length];
      return sum+x*v-z*u;
    }, 0))/2;
  } else {
    const {box:{minX: a, minY: b, maxX: c, maxY: d}, overlap} = modelFootprint(model);
    area = overlap([[[a, b], [c, b], [c, d], [a, d]]], -Infinity, Infinity).plan;
  }
  disposeLandmark(root);
  if (!(area > 0)) throw Error(id);
  const features = flags.get(id) ?? '';
  const generic = templates.includes(id) ? 1 : shared.has(id) ? .5 : 0;
  const density = triangles/area;
  const score = 35*(1-generic)+20*Math.min(1, Math.log1p(density)/Math.log(11))+
    5*Math.min(4, materials.size)+6.25*features.length;
  return {id, score:+score.toFixed(2), triangles, area:+area.toFixed(2), density:+density.toFixed(3),
    materials: materials.size, features, generic};
}

if (import.meta.main) {
  const rows = LANDMARKS.map(({id}) => measure(id)).sort((a, b) => a.score-b.score);
  console.log(JSON.stringify(rows, null, 2));
}
