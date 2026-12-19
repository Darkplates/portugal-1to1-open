import { R18_PLANS } from '../../client/landmarks/norte/w343-r18-plans.js';
import { surveySites } from '../../client/landmarks/norte/w343-survey.mjs';
import { W343_PLANS } from '../../client/landmarks/norte/w343-plans.js';
import { W286_PLANS } from '../../client/landmarks/norte/w286-plans.js';
import { WAVE8_PLACEMENTS } from '../../client/landmarks/norte/placements-wave8.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { surveyFrame } from '../../client/landmarks/norte/w249-survey.mjs';
import { readNearby } from '../../client/landmarks/norte/inspect-osm.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { within, attached, digest, epsilon } from './w343-checks.mjs';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/norte/index.js';
import { PLACEMENTS } from '../../client/landmarks/norte/placements.js';
import { WAVE4_PLACEMENTS } from '../../client/landmarks/norte/placements-wave4.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { adapter as THREE, bounds3, partsFor, meshStats } from '../landmarks/elevations.mjs';

const sites = {
  'serra-do-pilar': ['granite', 8, b => b.bottom > 23 && b.top < 27.1],
  'palacio-de-mateus': ['dark', 50, b => b.bottom > 5 && b.top < 6.4],
  'paco-dos-duques': ['granite', 12, b => b.bottom >= 7 && b.top <= 10.1],
  'coliseu-do-porto': ['white', 80, b => b.bottom > 21.5],
  'palacio-do-raio': ['dark', 80, b => b.bottom > 5 && b.top < 6.4],
  'sameiro': ['granite', 32, b => b.bottom > 20 && b.top < 27.4],
};

const round4 = {
  'sao-goncalo-amarante': ['dark', 4, b => b.bottom > 7 && b.top < 12 && b.maxY > 22],
  'igreja-de-santa-clara-porto': ['lioz', 7, b => b.bottom >= 8.49 && b.minX < -6],
  'igreja-da-lapa-porto': ['lioz', 8, b => b.bottom > 24 && b.top < 31.28],
  'casino-da-povoa': ['granite', 34, b => b.top > 12 && b.maxY > 22.97],
  'santuario-dos-remedios': ['dark', 8, b => b.bottom > 18 && b.top < 25],
  'basilica-de-torre-de-moncorvo': ['dark', 8, b => b.bottom > 20 && b.top < 28],
};

const round5 = {
  'camara-porto': ['lioz', 8, b => b.bottom > 27 && b.top > 50],
  'igreja-dos-santos-passos': ['dark', 8, b => b.bottom > 19 && b.top < 26.31],
  'se-de-lamego': ['dark', 8, b => b.bottom > 20 && b.top < 26.88],
  'matriz-vila-do-conde': ['dark', 8, b => b.bottom > 22 && b.top < 28.56],
  'se-de-viana-do-castelo': ['granite', 32, b => b.bottom > 20.38 && b.top > 21.7],
  'matriz-barcelos': ['lioz', 4, b => b.bottom > 13.37 && b.top < 20.02],
};

const round6 = {
  'bom-jesus-de-matosinhos': ['dark', 8, b => b.bottom > 17 && b.top < 24.34],
  'sao-miguel-do-castelo': ['granite', 30, b => b.bottom > 3.5 && b.top < 4.1],
  'igreja-dos-grilos': ['dark', 8, b => b.bottom > 20 && b.top < 27.28],
  'igreja-do-bonfim': ['dark', 8, b => b.bottom > 17 && b.top < 23.79],
  'reitoria-universidade-porto': ['lioz', 8, b => b.bottom > 16 && b.maxY > 44.9],
  'theatro-circo': ['dark', 40, b => b.bottom > 6 && b.top < 7.5 && b.maxX < -25],
};

const round7 = {
  'capela-do-senhor-da-pedra': ['granite',4,b=>b.minY>3 && b.bottom>=.17 && b.top<.83],
  'se-de-miranda-do-douro': ['dark',16,b=>b.bottom>22 && b.top<28.96],
  'igreja-de-santa-marinha-gaia': ['dark',4,b=>b.bottom>15 && b.top<21.86],
  'carmo-carmelitas': ['azulejo',2,b=>b.minX>6 && b.top>15],
  'palacio-dos-carrancas': ['dark',40,b=>b.minY>37 && b.bottom>6 && b.top<7.3],
  'torre-de-lapela': ['granite',24,b=>b.bottom>32.9 && b.top>34.7],
};

const round8 = {
  'paco-arquiepiscopal-braga': ['granite',24,b=>b.bottom>20.43 && b.top>21.99],
  'palacio-da-brejoeira': ['dark',36,b=>b.bottom>13 && b.top<16.52],
  'santo-ildefonso': ['azulejo',3,b=>b.minY>15 && b.top>15],
  'congregados-porto': ['azulejo',3,b=>b.minY>18 && b.bottom>8],
  'paco-episcopal-do-porto': ['dark',80,b=>b.minY>8 && b.bottom>7 && b.top<8],
  'santa-luzia-viana': ['dark',16,b=>b.bottom>18 && b.top<26.67],
};

const round9 = {
  'castelo-de-lamego': ['granite',20,b=>b.bottom>18.5 && b.top>19.99],
  'torre-da-porta-nova-barcelos': ['dark',9,b=>b.minX>5 && b.top-b.bottom>1.8],
  'torre-de-menagem-chaves': ['granite',24,b=>b.bottom>26.5 && b.top>27.99],
  'igreja-de-sao-nicolau-porto': ['azulejo',1,b=>b.minY>7 && b.top>11],
  'congregados-braga': ['lioz',4,b=>b.maxY<-16 && b.bottom>5],
  'capela-das-almas': ['granite',8,b=>b.minX>4 && b.bottom>1 && b.top<7],
};

const round10 = {
  'castelo-do-queijo': ['dark',20,b=>b.bottom>7.44 && b.top<8.26],
  'teatro-nacional-sao-joao': ['lioz',4,b=>b.minY>30 && b.bottom>21],
  'estacao-de-campanha': ['dark',90,b=>b.minY>8 && b.bottom>5 && b.top<6],
  'cafe-majestic': ['lioz',40,b=>b.minY>11 && b.bottom>4.6 && b.top<5.2],
  'perola-do-bolhao': ['white',80,b=>b.minY>5 && b.bottom>4.1 && b.top<4.7],
  'igreja-romanica-cedofeita': ['dark',4,b=>b.maxX<-3 && b.bottom>8],
};

const round11 = {
  'castelo-de-braganca': ['granite',24,b=>b.bottom>31.8 && b.top>32.99],
  'mosteiro-de-grijo': ['lioz',4,b=>b.minY>29.8 && b.bottom>7 && b.top<10],
  'casa-do-infante': ['dark',28,b=>b.minY>32 && b.bottom>7 && b.top>9],
  'torre-do-relogio-caminha': ['granite',4,b=>b.bottom>15.9 && b.top>17],
  'capela-de-sao-frutuoso': ['dark',4,b=>b.bottom>5 && b.top<7],
  'farol-de-leca': ['red',12,b=>b.bottom>40 && b.top>43],
};

const round12 = {
  'terminal-de-cruzeiros-de-leixoes': ['glass',1,b=>b.bottom<4 && b.top>30],
  'hospital-de-santo-antonio': ['lioz',1,b=>b.minY<30 && b.maxY>31 && b.top>23],
  'convento-de-sao-francisco-guimaraes': ['dark',4,b=>b.minX>2 && b.bottom>13 && b.top>17],
  'convento-de-corpus-christi': ['dark',8,b=>b.bottom>10 && b.top<12.5],
  'mosteiro-de-salzedas': ['dark',3,b=>b.minY>23 && b.bottom<.2],
  'igreja-da-trindade-porto': ['dark',4,b=>b.bottom>25 && b.top>29],
};

const round13 = {
  'piscina-das-mares':['glass',2,b=>b.bottom>3 && b.top<5],
  'alfandega-do-porto':['dark',3,b=>b.minY>26 && b.top>8 && b.bottom<1],
  'forte-de-sao-joao-da-foz':['dark',32,b=>b.bottom>7 && b.top<8.5],
  'mosteiro-santa-clara-vila-do-conde':['dark',30,b=>b.minX>30 && b.bottom>11],
  'mosteiro-de-rendufe':['dark',8,b=>b.bottom>16 && b.top>19],
  'igreja-de-castro-de-avelas':['tile',7,b=>b.bottom>3.7 && b.maxY<-4],
};

const sub = (a,b) => a.map((v,i) => v-b[i]);
const cross = ([x,y,z],[u,v,w]) => [y*w-z*v,z*u-x*w,x*v-y*u];
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const edges = ([a,b,c]) => [sub(a,b),sub(b,c),sub(c,a)];

// Triangle separating axes, including in-plane axes for flush contacts.
function intersects(a,b) {
  const ae = edges(a), be = edges(b);
  const an = cross(ae[0],ae[1]), bn = cross(be[0],be[1]);
  const axes = [an,bn,...ae.map(e => cross(an,e)),...be.map(e => cross(bn,e))];
  for (const e of ae) for (const f of be) axes.push(cross(e,f));
  for (const axis of axes) {
    const tolerance = epsilon * Math.hypot(...axis);
    const x = a.map(v => dot(v,axis)), y = b.map(v => dot(v,axis));
    if (Math.max(...x)+tolerance < Math.min(...y) || Math.max(...y)+tolerance < Math.min(...x)) return false;
  }
  return true;
}

function verifySurfaceContacts(parts, requireSingleBody=false,ground=0) {
  // A merged material may contain many isolated pieces. Join shared
  // vertices first, then test actual surface intersections across seams.
  const owner = new Map(), parents = [], faces = [];
  function root(i) {
    while (i !== parents[i]) i = parents[i] = parents[parents[i]];
    return i;
  }
  for (const p of parts) {
    if (p.instance !== undefined) continue;
    for (const face of p.triangles) {
      const i = faces.length;
      parents.push(i);
      faces.push({face, box:bounds3([{points:face}])});
      for (const v of face) {
        const key = v.map(x=>Math.round(x*1e5)).join('/');
        if (owner.has(key)) parents[root(i)] = root(owner.get(key));
        else owner.set(key,i);
      }
    }
  }
  const groups = new Map();
  for (const [i,f] of faces.entries()) {
    const key = root(i);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(f);
  }
  const components = [...groups.values()].map(list => ({
    list, box:bounds3(list.map(f=>({points:f.face}))),
  }));
  function overlaps({box:a},{box:b}) {
    return a.maxX+epsilon >= b.minX && b.maxX+epsilon >= a.minX &&
      a.maxY+epsilon >= b.minY && b.maxY+epsilon >= a.minY &&
      a.top+epsilon >= b.bottom && b.top+epsilon >= a.bottom;
  }
  // A grounded ramp pier must still meet its deck. For Leixoes start
  // with only the tall terminal and trace contacts to every other surface.
  const fixed = components.filter(g=>g.box.bottom <= ground && (!requireSingleBody || g.box.top>39));
  const pending = new Set(components.filter(g=>!fixed.includes(g)));
  let previous;
  do {
    previous = pending.size;
    for (const a of pending) {
      if (fixed.some(b => overlaps(a,b) && a.list.some(f => overlaps(f,b) &&
        b.list.some(h => overlaps(f,h) && intersects(f.face,h.face))))) {
        pending.delete(a);
        fixed.push(a);
      }
    }
  } while (pending.size && pending.size < previous);
  assert.equal(pending.size,0,'detached surfaces '+JSON.stringify([...pending].slice(0,3).map(p=>p.box)));
}

for (const [id,[key,min,predicate]] of Object.entries({...sites, ...round4, ...round5, ...round6, ...round7, ...round8, ...round9, ...round10, ...round11, ...round12, ...round13})) {
  test(id+' preserves wall and court outlines, seats ornaments and rebuilds all tiers', () => {
    const plans = (PLACEMENTS[id] ?? WAVE4_PLACEMENTS[id] ?? WAVE8_PLACEMENTS[id]).parts
      // Exclude the leisure site boundary and open convent grounds. Neither may support geometry.
      .filter(p=>!(id==='piscina-das-mares' && p.id===101311936))
      .filter(p=>!(id==='mosteiro-santa-clara-vila-do-conde' && p.id===1572268603))
      .filter(p=>id!=='torre-do-relogio-caminha' || !p.line); // The passage line is checked separately.
    const [plan] = plans;
    const record = LANDMARKS.find(r => r.id === id);
    // Pilar has five exterior shells. Mateus and the Paço have inner rings.
    const shells = ['serra-do-pilar','paco-arquiepiscopal-braga'].includes(id) ? plan.rings.map(r => ({rings:[r]})) : [...plans];
    // Test the convent and Casa Escondida independently. Their mapped
    // overlap would otherwise conceal pieces straddling the shared wall.
    if (id === 'carmo-carmelitas') shells[1] = {rings:[plans[1].rings[0].slice(2,17)]};
    const ctx = { THREE, settings:{quality:'high'} };
    const root = createLandmark(id,ctx);
    try {
      assert.equal(root.levels.length,3);
      assert.ok(meshStats(root).triangles <= 60000);
      let previous = Infinity, materials;
      for (const [tier,{object}] of root.levels.entries()) {
        const stats = meshStats(object);
        assert.ok(stats.triangles < previous && stats.draws <= 8);
        previous = stats.triangles;
        const parts = partsFor(object,false);
        const palette = new Set(parts.map(p=>p.material));
        materials ??= palette;
        assert.deepEqual(palette,materials);
        assert.ok(Math.abs(bounds3(parts).top-record.heightM)<epsilon);
        for (const part of parts) for (const face of part.triangles) {
          // Only grounded wet rock may extend into the gap between basins.
          if (id==='piscina-das-mares' && part.material.endsWith('.dark') &&
              face.every(([,y])=>y<=2.12) && within(WAVE4_PLACEMENTS[id].parts[0],face)) continue;
          if (!shells.some(p => within(p,face))) assert.fail('outside survey: '+JSON.stringify(face));
        }
        for (const ring of plans.flatMap(p=>p.rings)) for (const [x,z] of ring) {
          assert.ok(parts.some(m=>m.points.some(([u,,v])=>Math.hypot(u-x,v-z)<epsilon)), 'missing perimeter vertex');
        }
        verifySurfaceContacts(parts,id==='terminal-de-cruzeiros-de-leixoes');
        attached(parts);
        if (id === 'hospital-de-santo-antonio') {
          const columns=parts.filter(p=>p.material.endsWith('.lioz')).flatMap(p=>p.points)
            .filter(([,y,z])=>Math.abs(y-7.6)<epsilon && z>29.7);
          for (let i=0;i<6;i++) {
            const x=.79+(i-2.5)*3.42;
            assert.ok(columns.some(([u,,v])=>Math.abs(Math.hypot(u-x,v-30.39)-.61)<epsilon),
              'shaft missing at '+x);
          }
        }
        if (id === 'torre-do-relogio-caminha') {
          const [[centre],[exit]] = WAVE4_PLACEMENTS[id].parts[1].line;
          assert.equal(centre,exit);
          for (const part of parts) for (const points of part.triangles) {
            const b = bounds3([{points}]);
            assert.ok(b.bottom >= 2.8 || b.maxX <= centre-1.4 || b.minX >= centre+1.4,
              'keep the surveyed passage open through the full depth');
          }
        }
        if (id === 'torre-de-lapela') {
          const entry = parts.filter(p=>p.material.endsWith('.dark') && p.instance !== undefined)
            .map(p=>bounds3([p])).filter(b=>b.minX>5 && Math.abs(b.bottom-6)<epsilon);
          assert.equal(entry.length,1);
        }
        if (id === 'carmo-carmelitas') {
          const doors = parts.filter(p=>p.material.endsWith('.dark') && p.instance !== undefined)
            .map(p=>bounds3([p])).filter(b=>b.minX>-10.19 && b.maxX<-7.43 && b.minY>16 && b.bottom<1);
          assert.equal(doors.length,2,'two leaves of the narrow house entrance');
        }
        if (id === 'se-de-viana-do-castelo') {
          const merlons = parts.filter(p=>p.instance !== undefined).map(p=>bounds3([p]))
            .filter(b=>Math.abs(b.bottom-20.39)<epsilon && b.top>21.7);
          for (const side of [-1,1]) {
            const tower = merlons.filter(b=>side*b.x>0);
            assert.equal(tower.length,16);
            assert.ok(Math.max(...tower.map(b=>b.maxX))-Math.min(...tower.map(b=>b.minX))>5.4);
          }
        }
        if (id === 'matriz-vila-do-conde') {
          const yokes = parts.filter(p=>p.material.endsWith('.granite') && p.instance !== undefined)
            .map(p=>bounds3([p])).filter(b=>Math.abs(b.bottom-26.49)<epsilon);
          assert.equal(yokes.length,8,'two bell supports per face');
          const pane = parts.filter(p=>p.material.endsWith('.dark')).flatMap(p=>p.points);
          for (const x of [-1.5,0,1.5]) {
            const peak = x ? 4.67 : 5.58;
            assert.ok(pane.some(([a,y,z])=>z>24.5 && Math.abs(a-x)<.12 && Math.abs(y-peak)<epsilon));
          }
        }
        if (id === 'matriz-barcelos') {
          const stone = parts.filter(p=>p.material.endsWith('.lioz')).flatMap(p=>p.points);
          assert.ok(stone.some(([x,y,z])=>z>20 && Math.abs(x+5.095)<.01 && Math.abs(y-(9.53+2.37*.94))<epsilon));
          const bells = parts.filter(p=>p.material.endsWith('.dark') && p.instance !== undefined)
            .map(p=>bounds3([p])).filter(b=>b.bottom>15 && b.top<18 && b.x>3);
          assert.equal(bells.length,4);
        }
        if (id === 'se-de-lamego') {
          // All three doors face the square on local +X, not the longer cloister wing.
          const doors = parts.filter(p=>p.material.endsWith('.dark') && p.instance !== undefined)
            .map(p=>bounds3([p])).filter(b=>b.minX>39 && b.bottom<.2 && b.top>3);
          assert.equal(doors.length,3);
        }
        if (id === 'camara-porto') {
          const clock = parts.filter(p=>p.material.endsWith('.dark')).flatMap(p=>p.points);
          for (const sign of [-1,1]) {
            assert.ok(clock.some(([x,y])=>y>44 && y<49 && sign*x>5.9), 'side dial hands');
            assert.ok(clock.some(([,y,z])=>y>44 && y<49 && sign*(z-14.84)>5.9), 'end dial hands');
          }
        }
        if (!tier) {
          const count = parts.filter(p=>p.material.endsWith('.'+key) && predicate(bounds3([p]))).length;
          assert.ok(count >= min,'signature count '+count);
        }
        if (id === 'serra-do-pilar') {
          const stone = parts.filter(p=>p.instance === undefined && p.material.endsWith('.lioz')).flatMap(p=>p.points);
          for (const x of [-2.44,-1.92,1.92,2.44]) {
            assert.ok(stone.some(([u,y,z]) => Math.abs(u-x)<.25 && z>15.54 && y>5 && y<5.4), 'Ionic shaft');
          }
          assert.ok(stone.some(([x,y,z]) => Math.abs(x)<.03 && Math.abs(y-9.45)<epsilon && z>15.65), 'pediment apex');
        }
        if (id === 'paco-dos-duques') {
          const pots = parts.filter(p=>p.material.endsWith('.red')).flatMap(p=>p.points);
          const bases = pots.filter(([,y])=>Math.abs(y-13.5)<epsilon);
          // Each side quad has three lower-edge vertices after triangulation.
          assert.equal(bases.length,39*3*[12,8,6][tier]);
          const centres = [];
          for (const [x,,z] of bases) {
            if (!centres.some(([u,v]) => Math.hypot(u-x,v-z) < 1.13)) centres.push([x,z]);
          }
          assert.equal(centres.length,39);
        }
        const again = createLandmark(id,ctx,tier);
        try { assert.equal(digest(parts),digest(partsFor(again))); }
        finally { disposeLandmark(again); }
      }
    } finally { disposeLandmark(root); }
  });
}

test('round three has six complete cameras', () => {
  const file = new URL('../../tools/qa/cameras/polish-w343-r3.json',import.meta.url);
  const shots = validateCameras(JSON.parse(readFileSync(file,'utf8')), {complete:true});
  assert.deepEqual(shots.map(c=>c.name.slice(3)).sort(), Object.keys(sites).sort());
});

test('round four covers six new buildings and the corrected Pilar entrance', () => {
  const file = new URL('../../tools/qa/cameras/polish-w343-r4.json',import.meta.url);
  const shots = validateCameras(JSON.parse(readFileSync(file,'utf8')), {complete:true});
  assert.deepEqual(shots.map(c=>c.name.slice(3)).sort(), [...Object.keys(round4),'serra-do-pilar'].sort());
});

test('round five has one checked camera per site', () => {
  const file = new URL('../../tools/qa/cameras/polish-w343-r5.json',import.meta.url);
  const shots = validateCameras(JSON.parse(readFileSync(file,'utf8')), {complete:true});
  assert.deepEqual(shots.map(c=>c.name.slice(3)).sort(), Object.keys(round5).sort());
});

test('round six has one camera per new site', () => {
  const file = new URL('../../tools/qa/cameras/polish-w343-r6.json',import.meta.url);
  const shots = validateCameras(JSON.parse(readFileSync(file,'utf8')), {complete:true});
  assert.deepEqual(shots.map(c=>c.name.slice(3)).sort(), Object.keys(round6).sort());
});

test('round seven has a complete pose for each new building', () => {
  const file = new URL('../../tools/qa/cameras/polish-w343-r7.json',import.meta.url);
  const shots = validateCameras(JSON.parse(readFileSync(file,'utf8')), {complete:true});
  assert.deepEqual(shots.map(c=>c.name.slice(3)).sort(), Object.keys(round7).sort());
});

test('round eight has one checked pose per new site', () => {
  const file = new URL('../../tools/qa/cameras/polish-w343-r8.json',import.meta.url);
  const shots = validateCameras(JSON.parse(readFileSync(file,'utf8')), {complete:true});
  assert.deepEqual(shots.map(c=>c.name.slice(3)).sort(), Object.keys(round8).sort());
});

test('round nine has a complete pose per new site', () => {
  const file = new URL('../../tools/qa/cameras/polish-w343-r9.json',import.meta.url);
  const shots = validateCameras(JSON.parse(readFileSync(file,'utf8')), {complete:true});
  assert.deepEqual(shots.map(c=>c.name.slice(3)).sort(), Object.keys(round9).sort());
});

test('round ten has a complete pose per new site', () => {
  const file = new URL('../../tools/qa/cameras/polish-w343-r10.json',import.meta.url);
  const shots = validateCameras(JSON.parse(readFileSync(file,'utf8')), {complete:true});
  assert.deepEqual(shots.map(c=>c.name.slice(4)).sort(), Object.keys(round10).sort());
});

test('round eleven has a complete pose per new site', () => {
  const file = new URL('../../tools/qa/cameras/polish-w343-r11.json',import.meta.url);
  const shots = validateCameras(JSON.parse(readFileSync(file,'utf8')), {complete:true});
  assert.deepEqual(shots.map(c=>c.name.slice(4)).sort(), Object.keys(round11).sort());
});

test('round twelve cameras target the six new sites at architectural scale', () => {
  const file = new URL('../../tools/qa/cameras/polish-w343-r12.json',import.meta.url);
  const shots = validateCameras(JSON.parse(readFileSync(file,'utf8')), {complete:true});
  assert.deepEqual(shots.map(c=>c.name.slice(4)).sort(), Object.keys(round12).sort());
  for (const shot of shots) {
    const id = shot.name.slice(4);
    const ground = (WAVE4_PLACEMENTS[id] ?? WAVE8_PLACEMENTS[id]).groundM;
    const record = LANDMARKS.find(r=>r.id===id);
    assert.ok(shot.h>ground && shot.target.h>ground && shot.target.h<ground+record.heightM,id);
    const dx = (shot.lon-shot.target.lon)*111320*Math.cos(shot.lat*Math.PI/180);
    const dz = (shot.lat-shot.target.lat)*111320;
    const distance = Math.hypot(dx,dz);
    assert.ok(distance>=50 && distance<=200,id);
  }
});

test('round thirteen cameras target the six new sites at architectural scale', () => {
  const file = new URL('../../tools/qa/cameras/polish-w343-r13.json',import.meta.url);
  const shots = validateCameras(JSON.parse(readFileSync(file,'utf8')), {complete:true});
  assert.deepEqual(shots.map(c=>c.name.slice(4)).sort(), Object.keys(round13).sort());
  for (const shot of shots) {
    const id = shot.name.slice(4);
    const ground = (WAVE4_PLACEMENTS[id] ?? WAVE8_PLACEMENTS[id]).groundM;
    const record = LANDMARKS.find(r=>r.id===id);
    assert.ok(shot.h>ground && shot.target.h>ground && shot.target.h<ground+record.heightM,id);
    const dx = (shot.lon-shot.target.lon)*111320*Math.cos(shot.lat*Math.PI/180);
    const dz = (shot.lat-shot.target.lat)*111320;
    const distance = Math.hypot(dx,dz);
    assert.ok(distance>=50 && distance<=200,id);
  }
});

// Round 14 includes line and point surveys. Use the existing masonry
// widths and point-model plans independently of the generated meshes.
const round14 = {
  'forte-santiago-da-barra':14.99,
  'caves-de-gaia':16.74,
  'castelo-de-lindoso':12.99,
  'arco-da-porta-nova-braga':11.98,
  'castelo-de-mogadouro':10,
  'farolim-de-felgueiras':10,
};

const rect=(x,z,w,d)=>({rings:[[[-1,-1],[-1,1],[1,1],[1,-1]].map(([a,b])=>[x+a*w/2,z+b*d/2])]});

function ribbon(line,r,miter=false) {
  function pair(i,j) {
    const [x,z]=line[i], [a,b]=line[j===undefined?Math.max(i-1,0):j-1];
    const [u,v]=line[j===undefined?Math.min(i+1,line.length-1):j];
    const scale=r/Math.hypot(u-a,v-b);
    return [-scale,scale].map(k=>[x+(v-b)*k,z-(u-a)*k]);
  }
  return line.slice(1).map((_,i)=>{
    const j=miter?undefined:i+1;
    return {rings:[[...pair(i,j),...pair(i+1,j).reverse()]]};
  });
}

function plansFor(id,parts) {
  switch (id) {
    case 'forte-santiago-da-barra':
      return [parts.at(-1),...parts.slice(0,-1).flatMap(p=>ribbon(p.line,1.75))];
    case 'castelo-de-mogadouro':
      return [parts[0],...parts.slice(1).flatMap(p=>ribbon(p.line,.52,true))];
    case 'castelo-de-lindoso':
      return [parts[0],rect(5.9,4.5,9.4,9.1),rect(-9.1,-6.5,7.6,12),...ribbon(parts[1].line,.6)];
    case 'arco-da-porta-nova-braga':
      return [rect(0,0,8.8,3.45)];
    case 'farolim-de-felgueiras':
      return [{rings:[Array.from({length:6},(_,i)=>[3*Math.sin(i*Math.PI/3),3*Math.cos(i*Math.PI/3)])]}];
    case 'caves-de-gaia': {
      // The unchanged rabelos have independent hull, oar and mast envelopes.
      const [x,,z]=parts.at(-1).at;
      const boats=[0,1,2].map(i=>{
        const length=14.5-i*.6,c=Math.cos(-.19),s=Math.sin(-.19);
        return {rings:[rect(.0875*length,0,length*1.175+.28,length*.222+.24).rings[0]
          .map(([u,v])=>[x+i*18.5+u*c+v*s,z+4.5+i*.8+v*c-u*s])]};
      });
      return [...parts.slice(0,-1),...boats];
    }
  }
}

function signature14(id,parts) {
  const count=(mat,filter)=>parts.filter(p=>p.instance!==undefined && p.material.endsWith('.'+mat))
    .map(p=>bounds3([p])).filter(filter).length;
  switch (id) {
    case 'forte-santiago-da-barra':
      assert.equal(count('dark',b=>b.bottom>12),12,'two six-sided sentry boxes');
      break;
    case 'caves-de-gaia':
      const doors=parts.filter(p=>p.instance!==undefined && p.material.endsWith('.dark'))
        .filter(p=>bounds3([p]).top-bounds3([p]).bottom>2.4);
      for (const shed of PLACEMENTS[id].parts.slice(0,-1)) {
        assert.equal(doors.filter(door=>door.triangles.every(f=>within(shed,f))).length,1,'door '+shed.id);
      }
      break;
    case 'castelo-de-lindoso':
      assert.equal(count('dark',b=>b.bottom>7),4,'upper keep openings');
      break;
    case 'arco-da-porta-nova-braga':
      for (const sign of [-1,1]) assert.equal(count('lioz',b=>sign*b.z>1 && b.top-b.bottom>7),sign<0?4:2);
      for (const part of parts) for (const face of part.triangles) {
        const b=bounds3([{points:face}]);
        assert.ok(b.bottom>3 || b.maxX<-2 || b.minX>2,'open passage');
      }
      break;
    case 'castelo-de-mogadouro':
      assert.equal(count('dark',b=>Math.abs(b.bottom-2.96)<epsilon),2,'raised doors');
      break;
    case 'farolim-de-felgueiras':
      assert.equal(count('red',b=>b.bottom>8.2 && b.top>9.3),12,'lantern uprights');
      break;
  }
}

for (const [id,top] of Object.entries(round14)) {
  test(id+' retains the round 14 plan, contacts and deterministic tiers',()=>{
    const ctx={THREE,settings:{quality:'high'}};
    const survey=(PLACEMENTS[id]??WAVE4_PLACEMENTS[id]??WAVE8_PLACEMENTS[id]).parts;
    const plans=plansFor(id,survey);
    const root=createLandmark(id,ctx);
    try {
      assert.equal(root.levels.length,3);
      assert.ok(meshStats(root).triangles<=60000);
      let previous=Infinity;
      for (const [tier,{object}] of root.levels.entries()) {
        const parts=partsFor(object,false),stats=meshStats(object);
        assert.ok(stats.triangles<previous && stats.draws<=8);
        previous=stats.triangles;
        assert.ok(Math.abs(bounds3(parts).top-top)<epsilon,String(bounds3(parts).top));
        for (const part of parts) for (const face of part.triangles) {
          const [a,b,c]=face;
          assert.ok(Math.hypot(...cross(sub(b,a),sub(c,a)))>1e-8,'degenerate face');
          if (!plans.some(p=>within(p,face))) assert.fail('outside survey: '+JSON.stringify(face));
        }
        for (const ring of survey.flatMap(p=>p.rings??[])) for (const [x,z] of ring) {
          assert.ok(parts.some(m=>m.points.some(([u,,v])=>Math.hypot(u-x,v-z)<epsilon)),'missing perimeter vertex');
        }
        signature14(id,parts);
        // Keep the existing waterborne props out of masonry contact checks.
        const cellars=id==='caves-de-gaia';
        const buildings=cellars?parts.map(p=>({...p,triangles:p.triangles.filter(f=>f.every(([,,z])=>z<0))}))
          .filter(p=>p.triangles.length):parts;
        verifySurfaceContacts(buildings,false,cellars?Math.max(...survey.slice(0,-1).map(p=>p.at[1]-.78))+epsilon:0);
        attached(buildings);
        const again=createLandmark(id,ctx,tier);
        try { assert.equal(digest(parts),digest(partsFor(again))); }
        finally { disposeLandmark(again); }
      }
    } finally { disposeLandmark(root); }
  });
}

test('round fourteen cameras target the six new sites at architectural scale', () => {
  const file = new URL('../../tools/qa/cameras/polish-w343-r14.json',import.meta.url);
  const shots = validateCameras(JSON.parse(readFileSync(file,'utf8')), {complete:true});
  assert.deepEqual(shots.map(c=>c.name.slice(4)).sort(), Object.keys(round14).sort());
  for (const shot of shots) {
    const id = shot.name.slice(4);
    const placement = PLACEMENTS[id] ?? WAVE4_PLACEMENTS[id] ?? WAVE8_PLACEMENTS[id];
    const ground = placement.datumM ?? placement.groundM;
    const record = LANDMARKS.find(r=>r.id===id);
    assert.ok(shot.h>ground && shot.target.h>ground && shot.target.h<ground+record.heightM,id);
    const dx = (shot.lon-shot.target.lon)*111320*Math.cos(shot.lat*Math.PI/180);
    const dz = (shot.lat-shot.target.lat)*111320;
    const distance = Math.hypot(dx,dz);
    assert.ok(distance>=50 && distance<=200,id);
  }
});

// Round 15 has long line surveys and separate sloping sites. Test the
// masonry width of each span and exclude the general park boundary.
const round15 = {
  'fortaleza-de-valenca':18.257532,
  'muralhas-fernandinas':17.81,
  'paco-dos-condes-barcelos':5.58,
  'palacio-de-cristal-porto':30,
  'espigueiros-de-lindoso':3.265,
  'espigueiros-de-soajo':3.7555,
};

function plans15(id,survey) {
  switch (id) {
    case 'fortaleza-de-valenca':
      return survey.flatMap(p=>ribbon(p.line,[110154942,187311935].includes(p.id)?2.4:1.525));
    case 'muralhas-fernandinas':
      return survey.flatMap(p=>p.line?ribbon(p.line,p.id===459911510 ? .855:.53):[p]);
    case 'paco-dos-condes-barcelos': {
      const [x,z]=survey[0].line[3];
      return [...ribbon(survey[0].line,.68),...ribbon(survey[1].line,.73),
        rect(x-1.55,z,1.05,5.2),rect(x+.65,z-1.62,4.7,1),rect(x+1.35,z+1.62,5.1,.85)];
    }
    case 'palacio-de-cristal-porto':
      return survey.filter(p=>p.id!==244599647);
    default:
      return survey.filter(p=>p.type==='b');
  }
}

function indexPlans(plans) {
  return plans.map(plan=>{
    const ring=plan.rings[0];
    const x=ring.map(p=>p[0]),z=ring.map(p=>p[1]);
    return {plan,x0:Math.min(...x)-epsilon,x1:Math.max(...x)+epsilon,
      z0:Math.min(...z)-epsilon,z1:Math.max(...z)+epsilon};
  });
}
function inside15(index,f) {
  const [x,,z]=f[0];
  return index.some(b=>x>=b.x0 && x<=b.x1 && z>=b.z0 && z<=b.z1 && within(b.plan,f));
}

function signature15(id,parts,tier) {
  const count=(mat,predicate)=>parts.filter(p=>p.instance!==undefined && p.material.endsWith('.'+mat))
    .map(p=>bounds3([p])).filter(predicate).length;
  if (id==='fortaleza-de-valenca') {
    assert.ok(count('bronze',b=>b.top-b.bottom>.79)>=64,'sentry box openings');
  }
  if (id==='muralhas-fernandinas') {
    const returns=parts.filter(p=>p.material.endsWith('.granite')).flatMap(p=>p.points)
      .filter(([x,y,z])=>x<3 && z>-11 && z<2 && y>10.5);
    assert.ok(returns.length>12,'upper Guindais tower');
  }
  if (id==='paco-dos-condes-barcelos') {
    assert.ok(count('dark',b=>b.top-b.bottom>1.45)>=7,'palace windows and doorway');
  }
  if (id==='palacio-de-cristal-porto') {
    const glass=parts.filter(p=>p.material.endsWith('.glass') && p.instance===undefined)
      .flatMap(p=>p.triangles).filter(f=>f.every(([,y])=>y>8 && y<29));
    assert.equal(glass.length,[768,288,192][tier]*8,'roof glazing');
  }
}

for (const [id,top] of Object.entries(round15)) {
  test(id+' round 15 preserves the survey, contacts, envelope and reproducible tiers',()=>{
    const ctx={THREE,settings:{quality:'high'}};
    const survey=(PLACEMENTS[id]??WAVE4_PLACEMENTS[id]).parts;
    const plans=plans15(id,survey),index=indexPlans(plans);
    const root=createLandmark(id,ctx);
    try {
      assert.equal(root.levels.length,3);
      assert.ok(meshStats(root).triangles<=120000);
      let previous=Infinity;
      for (const [tier,{object}] of root.levels.entries()) {
        const parts=partsFor(object,false),stats=meshStats(object);
        assert.ok(stats.triangles<previous && stats.draws<=8);
        previous=stats.triangles;
        let highest=-Infinity;
        for (const part of parts) for (const f of part.triangles) {
          const [a,b,c]=f;
          assert.ok(Math.hypot(...cross(sub(b,a),sub(c,a)))>1e-8,'degenerate face');
          if (!inside15(index,f)) assert.fail('outside survey: '+JSON.stringify(f));
          highest=Math.max(highest,a[1],b[1],c[1]);
        }
        assert.ok(Math.abs(highest-top)<epsilon,String(highest));
        signature15(id,parts,tier);
        if (id.startsWith('espigueiros-')) {
          // Check every shed separately. A neighbouring roof cannot
          // support a cross, or a nearby platform a detached stone pier.
          const groups=plans.map(()=>[]);
          for (const p of parts) for (const f of p.triangles) {
            const [x,,z]=f[0];
            const i=index.findIndex(b=>x>=b.x0 && x<=b.x1 && z>=b.z0 && z<=b.z1 && within(b.plan,f));
            groups[i].push(f);
          }
          for (const [i,triangles] of groups.entries()) {
            const p=plans[i],base=p.at[1];
            const ground=id.endsWith('soajo')?Math.max(-1.3,Math.min(.95,base*.55)):base;
            const points=triangles.flat();
            const peak=ground+3.2-(p.id%7)*.095;
            assert.equal(points.filter(([,y])=>Math.abs(y-peak)<epsilon).length,36,'two ridge crosses '+p.id);
            verifySurfaceContacts([{triangles,points}],false,ground-.25+epsilon);
          }
        } else {
          const terrain=Math.max(0,...survey.flatMap(p=>p.profile?.map(a=>a[2])??[]));
          verifySurfaceContacts(parts,false,terrain);
          attached(parts);
        }
        const again=createLandmark(id,ctx,tier);
        try { assert.equal(digest(parts),digest(partsFor(again))); }
        finally { disposeLandmark(again); }
      }
    } finally { disposeLandmark(root); }
  });
}

test('round fifteen cameras target the six new sites at architectural scale', () => {
  const file = new URL('../../tools/qa/cameras/polish-w343-r15.json',import.meta.url);
  const shots = validateCameras(JSON.parse(readFileSync(file,'utf8')), {complete:true});
  assert.deepEqual(shots.map(c=>c.name.slice(4)).sort(), Object.keys(round15).sort());
  for (const shot of shots) {
    const id = shot.name.slice(4);
    const placement = PLACEMENTS[id] ?? WAVE4_PLACEMENTS[id] ?? WAVE8_PLACEMENTS[id];
    const ground = placement.datumM ?? placement.groundM;
    const record = LANDMARKS.find(r=>r.id===id);
    assert.ok(shot.h>ground && shot.target.h>ground && shot.target.h<ground+record.heightM,id);
    const dx = (shot.lon-shot.target.lon)*111320*Math.cos(shot.lat*Math.PI/180);
    const dz = (shot.lat-shot.target.lat)*111320;
    const distance = Math.hypot(dx,dz);
    assert.ok(distance>=50 && distance<=200,id);
  }
});

// Round 16 includes the exact hull polygon, three courtyard holes,
// the two tracks through the loop and the point-based terminal pads.
const round16={
  'gil-eannes':20.95,
  'mosteiro-de-arouca':26.65,
  'jardim-de-santa-barbara':4.5,
  'aqueduto-santa-clara-vila-do-conde':25.885365,
  'funicular-dos-guindais':11.79,
  'she-changes':50.03567,
};

function plans16(id,placement) {
  if (placement.body) return [placement.body];
  const {parts}=placement;
  if (id==='aqueduto-santa-clara-vila-do-conde') {
    // At 4304 m a stored float32 coordinate can round by 0.244 mm.
    // Test against each individual convex strip with that allowance.
    const line=parts[0].line;
    return line.slice(1).map(([x,z],i)=>{
      const [u,v]=line[i],len=Math.hypot(x-u,z-v);
      const margin=.00025/len,dx=margin*(x-u),dz=margin*(z-v);
      return ribbon([[u-dx,v-dz],[x+dx,z+dz]],.61025)[0];
    });
  }
  if (id!=='funicular-dos-guindais') return parts;
  const rotated=(x,z,w,d,a)=>{
    const c=Math.cos(a),s=Math.sin(a);
    return {rings:[rect(0,0,w,d).rings[0].map(([u,v])=>[x+c*u+s*v,z-s*u+c*v])]};
  };
  const tunnel=parts[5].profile;
  const [tx,tz]=tunnel.at(-1),[ux,uz]=tunnel[0],[lx,lz]=parts[0].profile[0];
  const cars=parts.slice(2,4).map(({profile})=>{
    const i=Math.floor(profile.length/2),[x,z]=profile[i],[u,v]=profile[i+1];
    return rotated(x,z,1.96,4.04,Math.atan2(u-x,v-z));
  });
  return [parts[6],...parts.slice(0,5).flatMap(p=>ribbon(p.profile,.88)),
    rect(lx,lz,6,7.3),rect(ux,uz,6,7.3),rotated(tx,tz+1.7,5.4,2.25,.48),...cars];
}

function signature16(id,parts,tier,placement) {
  const count=(mat,predicate)=>parts.filter(p=>p.instance!==undefined && p.material.endsWith('.'+mat))
    .map(p=>bounds3([p])).filter(predicate).length;
  const faces=mat=>parts.filter(p=>p.material.endsWith('.'+mat) && p.instance===undefined)
    .flatMap(p=>p.triangles);
  switch (id) {
    case 'gil-eannes':
      assert.equal(count('red',b=>b.bottom>8 && b.top<10.6),4,'cross on each side');
      assert.ok(count('glass',b=>b.bottom>11 && b.minY>15)>4,'wheelhouse');
      break;
    case 'mosteiro-de-arouca':
      assert.equal(count('iron',b=>Math.abs(b.bottom-21.57)<epsilon),4,'bell hangers');
      assert.ok(count('dark',b=>b.minY<-45 && b.bottom<1 && b.top>4)>0,'north portal');
      break;
    case 'jardim-de-santa-barbara':
      assert.equal(faces('red').filter(f=>f.every(([,y])=>Math.abs(y-.62)<epsilon)).length,16*6,'parterres');
      for (const f of faces('glass')) assert.ok(within(placement.parts[1],f),'water inside basin');
      break;
    case 'funicular-dos-guindais':
      assert.equal(faces('red').filter(f=>f.every(([,y])=>Math.abs(y-3.06)<epsilon)).length,2,'uphill cabin');
      assert.equal(faces('red').filter(f=>f.every(([,y])=>Math.abs(y-2.16)<epsilon)).length,2,'downhill cabin');
      break;
    case 'she-changes':
      for (const mat of ['red','white']) assert.ok(faces(mat).some(f=>f.every(([x,y,z])=>
        Math.hypot(x,z)<16 && y<19)),'inner '+mat+' mesh');
      break;
    case 'aqueduto-santa-clara-vila-do-conde': {
      const caps=faces('granite').filter(f=>f.every(([x,,z])=>z<-330) &&
        Math.max(...f.map(v=>v[1]))-Math.min(...f.map(v=>v[1]))<.31);
      assert.ok(caps.length>20,'town arcade');
      const [x,z]=placement.parts[0].line.at(-1);
      assert.ok(parts.every(p=>p.points.every(([a,,b])=>Math.hypot(a-x,b-z)>10)),'apse clearance');
      break;
    }
  }
}

for (const [id,top] of Object.entries(round16)) {
  test(id+' round 16 preserves its footprint, height and deterministic tiers',()=>{
    const ctx={THREE,settings:{quality:'high'}};
    const placement=W286_PLANS[id]??WAVE4_PLACEMENTS[id];
    const index=indexPlans(plans16(id,placement));
    const root=createLandmark(id,ctx);
    try {
      assert.equal(root.levels.length,3);
      assert.ok(meshStats(root).triangles<=(id==='gil-eannes'?60000:120000));
      let previous=Infinity;
      for (const [tier,{object}] of root.levels.entries()) {
        const parts=partsFor(object,false),stats=meshStats(object);
        assert.ok(stats.triangles<previous && stats.draws<=8);
        previous=stats.triangles;
        let highest=-Infinity;
        for (const part of parts) for (const f of part.triangles) {
          const [a,b,c]=f;
          assert.ok(Math.hypot(...cross(sub(b,a),sub(c,a)))>1e-8,'degenerate face');
          if (!inside15(index,f)) assert.fail('outside survey: '+JSON.stringify(f));
          highest=Math.max(highest,a[1],b[1],c[1]);
        }
        assert.ok(Math.abs(highest-top)<epsilon,String(highest));
        signature16(id,parts,tier,placement);
        if (!id.startsWith('aqueduto')) {
          verifySurfaceContacts(parts,false,id==='funicular-dos-guindais'?8.5:0);
          attached(parts);
        }
        const again=createLandmark(id,ctx,tier);
        try { assert.equal(digest(parts),digest(partsFor(again))); }
        finally { disposeLandmark(again); }
      }
    } finally { disposeLandmark(root); }
  });
}

test('round sixteen cameras target the six new sites at architectural scale', () => {
  const file = new URL('../../tools/qa/cameras/polish-w343-r16.json',import.meta.url);
  const shots = validateCameras(JSON.parse(readFileSync(file,'utf8')), {complete:true});
  assert.deepEqual(shots.map(c=>c.name.slice(4)).sort(), Object.keys(round16).sort());
  for (const shot of shots) {
    const id = shot.name.slice(4);
    const placement = W286_PLANS[id] ?? WAVE4_PLACEMENTS[id];
    const ground = placement.datumM ?? placement.groundM;
    const record = LANDMARKS.find(r=>r.id===id);
    assert.ok(shot.h>ground && shot.target.h>ground && shot.target.h<ground+record.heightM,id);
    const dx = (shot.lon-shot.target.lon)*111320*Math.cos(shot.lat*Math.PI/180);
    const dz = (shot.lat-shot.target.lat)*111320;
    const distance = Math.hypot(dx,dz);
    assert.ok(distance>=50 && distance<=200,id);
  }
});

const inlandIds=[533214373,183927962,183090733,682680465];
for (const [i,[id,p]] of Object.entries(W343_PLANS).entries()) {
  test(id+' round 17 exact survey and deterministic tiers',()=>{
    const record=LANDMARKS.find(r=>r.id===id);
    assert.equal(record.buildingIds[0],inlandIds[i]);
    assert.deepEqual(record.buildingIds,i===1?[183927962,809916464,809916465,809916466,809916467]:[inlandIds[i]]);
    assert.equal(record.mode,'replace');
    const ctx={THREE,settings:{quality:'high'}},root=createLandmark(id,ctx);
    try {
      assert.equal(root.levels.length,3);
      let previous=Infinity;
      for (const [tier,{object}] of root.levels.entries()) {
        const parts=partsFor(object,false),stats=meshStats(object);
        assert.ok(stats.triangles<previous && stats.draws<=8);
        previous=stats.triangles;
        assert.ok(Math.abs(bounds3(parts).top-record.heightM)<epsilon);
        for (const part of parts) for (const f of part.triangles) {
          if (!within(p.body,f)) assert.fail('outside '+id+JSON.stringify(f));
          const [a,b,c]=f;
          assert.ok(Math.hypot(...cross(sub(b,a),sub(c,a)))>1e-8,'degenerate '+JSON.stringify(f));
        }
        for (const [x,z] of p.body.rings[0]) {
          assert.ok(Math.hypot(x,z)<record.radius);
          assert.ok(parts.some(m=>m.points.some(([u,,v])=>Math.hypot(u-x,v-z)<epsilon)),'missing corner '+[x,z]);
        }
        verifySurfaceContacts(parts);
        attached(parts);
        const boxes=parts.filter(m=>m.instance!==undefined).map(m=>bounds3([m]));
        if (i===0) assert.equal(boxes.filter(b=>b.minX<-19 && b.maxY-b.minY>2 && Math.abs(b.bottom-3.18)<epsilon).length,3);
        if (i===1) for (const [j,tower] of p.towers.entries()) {
          const y=[27,14.64,14.64,21.34][j];
          assert.ok(parts.some(m=>m.triangles.some(f=>f.every(v=>Math.abs(v[1]-y)<epsilon) && within(tower,f))) ||
            j===0 && parts.some(m=>m.triangles.some(f=>f.some(v=>v[1]===27) && within(tower,f))));
        }
        if (i===2) assert.equal(boxes.filter(b=>b.top>49.99).length,2);
        if (i===3) assert.equal(boxes.filter(b=>b.minX>40 && b.maxY-b.minY>5 && b.top<5.2 && b.bottom>1).length,3);
        const again=createLandmark(id,ctx,tier);
        try { assert.equal(digest(parts),digest(partsFor(again))); }
        finally { disposeLandmark(again); }
      }
    } finally { disposeLandmark(root); }
  });
}

test('round 17 cameras cover the three corrections and the four new plans',()=>{
  const shots=validateCameras(JSON.parse(readFileSync(new URL(
    '../../tools/qa/cameras/polish-w343-r17.json',import.meta.url),'utf8')),{complete:true});
  assert.deepEqual(shots.map(c=>c.name.slice(4)),
    ['piscina-das-mares','farolim-de-felgueiras','caves-de-gaia',...Object.keys(W343_PLANS)]);
  for (const c of shots) {
    const id=c.name.slice(4),p=W343_PLANS[id]??PLACEMENTS[id]??WAVE4_PLACEMENTS[id];
    const dist=Math.hypot((c.lon-c.target.lon)*111320*Math.cos(c.lat*Math.PI/180),(c.lat-c.target.lat)*111320);
    assert.ok(c.h>c.target.h && c.target.h>(p.datumM??p.groundM),id);
    assert.ok(id==='caves-de-gaia'?Math.abs(dist-300)<5:dist>=50 && dist<=200,id);
  }
});

test('round 17 local OSM names and all eight building rings agree with the dedicated plans',
  {skip:!existsSync(new URL('../../data/features-v4/0/',import.meta.url)) && 'Local feature buckets absent'},()=>{
    const features=fileURLToPath(new URL('../../data/features-v4/',import.meta.url));
    for (const p of Object.values(W343_PLANS)) {
      const {world,local}=surveyFrame(p);
      const near=readNearby(features,...world(0,0),180,new Map());
      const controls=[p.body,...(p.towers??[])];
      for (const [i,id] of p.buildingIds.entries()) {
        const source=near.find(a=>a.id===id && a.t==='b');
        assert.ok(source,String(id));
        if (!i) assert.equal(source.tags.name,p.name);
        const ring=controls[i].rings[0];
        assert.equal(source.rings[0].length,ring.length);
        for (const [j,point] of source.rings[0].entries()) {
          const [x,z]=local(...point);
          assert.ok(Math.hypot(x-ring[j][0],z-ring[j][1])<.001,String(id));
        }
      }
    }
  });

test('round 17 wet rocks, slender white shaft and white gables survive at distance',()=>{
  const ctx={THREE,settings:{quality:'high'}};
  for (const id of ['piscina-das-mares','farolim-de-felgueiras','caves-de-gaia']) {
    const root=createLandmark(id,ctx,2);
    try {
      const parts=partsFor(root);
      const faces=key=>parts.filter(m=>m.instance===undefined && m.material.endsWith('.'+key)).flatMap(m=>m.triangles);
      if (id==='piscina-das-mares') {
        const [,,small,large]=WAVE4_PLACEMENTS[id].parts;
        for (const basin of [small,large]) assert.ok(faces('glass').some(f=>within(basin,f)));
        assert.ok(faces('dark').some(f=>f.every(([x,y,z])=>x>0 && z>-7 && z<4 && y>0)));
      } else if (id==='farolim-de-felgueiras') {
        const shaft=faces('white').flat().filter(([,y])=>y>1 && y<7.4);
        assert.ok(shaft.length && shaft.every(([x,,z])=>Math.hypot(x,z)<2.03));
        assert.ok(bounds3(parts).bottom<=-2);
      } else {
        for (const shed of PLACEMENTS[id].parts.slice(0,-1)) {
          const gables=faces('white').filter(f=>within(shed,f)&&f.every(v=>v[1]>shed.at[1]+4.8));
          assert.ok(gables.some(f=>Math.max(...f.map(v=>v[1]))-Math.min(...f.map(v=>v[1]))>2),String(shed.id));
        }
      }
    } finally { disposeLandmark(root); }
  }
});

const newSites=surveySites.filter(s=>R18_PLANS[s.id]);
const peaks=[15,27,28,30,10.7,25,20,16,18];
function check18(id,parts) {
  const count=(mat,filter)=>parts.filter(p=>p.instance!==undefined && p.material.endsWith('.'+mat))
    .map(p=>bounds3([p])).filter(filter).length;
  const faces=key=>parts.filter(p=>p.instance===undefined && p.material.endsWith('.'+key)).flatMap(p=>p.triangles);
  switch (id) {
    case 'castelo-de-penedono':
      for (const t of R18_PLANS[id].towers) assert.ok(faces('granite').some(f=>
        f.every(([,y])=>y>12) && within(t,f)),'tower crown');
      break;
    case 'catedral-de-braganca':
      assert.equal(count('dark',b=>b.bottom>18 && b.top>22),3,'bells');
      assert.ok(count('granite',b=>b.maxY>45 && b.bottom<0)>10,'south arcade');
      break;
    case 'mosteiro-de-leca-do-balio':
      assert.ok(faces('lioz').some(f=>f.every(([x,y])=>x<-17 && y>10)),'west rose');
      assert.ok(faces('granite').some(f=>f.every(([,y,z])=>y>27 && z>8)),'keep');
      break;
    case 'torre-de-menagem-de-braga':
      assert.ok(count('dark',b=>b.bottom>21 && b.top>23)>=6,'paired openings');
      break;
    case 'museu-do-douro':
      assert.ok(faces('theatreRose').length && count('dark',b=>b.minY>17 && b.bottom>5)>9,'river facade');
      break;
    case 'mosteiro-de-santa-maria-de-pombeiro':
      assert.equal(count('dark',b=>b.top>24.99),2,'two crosses');
      break;
    case 'torre-de-ucanha':
      for (const p of parts) for (const f of p.triangles) {
        assert.ok(f.every(([,y])=>y>=3.13) || f.every(([,,z])=>z<-3.17) ||
          f.every(([,,z])=>z>1.35),'open bridge passage');
      }
      break;
    case 'sinagoga-kadoorie':
      assert.ok(faces('blue').some(f=>f.every(([x,y])=>x<-16 && y>8)),'star on the short west face');
      break;
    case 'castelo-de-lanhoso':
      assert.ok(faces('iron').length,'flagstaff');
      assert.ok(faces('tile').some(f=>f.some(([,y])=>Math.abs(y-11.5)<epsilon)),'keep roof');
      break;
  }
}

for (const [i,{id,refs}] of newSites.entries()) {
  test(id+' round 18 survey, structural contacts and deterministic tiers',()=>{
    const record=LANDMARKS.find(r=>r.id===id),p=R18_PLANS[id];
    assert.deepEqual(record.buildingIds,refs.map(r=>Number(r.slice(2))));
    assert.equal(record.mode,'replace');
    const ctx={THREE,settings:{quality:'high'}},root=createLandmark(id,ctx);
    try {
      assert.equal(root.levels.length,3);
      let previous=Infinity;
      for (const [tier,{object}] of root.levels.entries()) {
        const parts=partsFor(object,false),stats=meshStats(object);
        assert.ok(stats.triangles<previous && stats.draws<=8);
        previous=stats.triangles;
        assert.ok(Math.abs(bounds3(parts).top-peaks[i])<epsilon);
        for (const part of parts) for (const f of part.triangles) {
          if (!within(p.body,f)) assert.fail('outside '+id+JSON.stringify(f));
          const [a,b,c]=f;
          assert.ok(Math.hypot(...cross(sub(b,a),sub(c,a)))>1e-8,'degenerate '+JSON.stringify(f));
        }
        for (const [x,z] of p.body.rings.flat()) {
          assert.ok(Math.hypot(x,z)<record.radius);
          assert.ok(parts.some(m=>m.points.some(([u,,v])=>Math.hypot(u-x,v-z)<epsilon)),'missing corner '+[x,z]);
        }
        verifySurfaceContacts(parts);
        attached(parts);
        check18(id,parts);
        const again=createLandmark(id,ctx,tier);
        try { assert.equal(digest(parts),digest(partsFor(again))); }
        finally { disposeLandmark(again); }
      }
    } finally { disposeLandmark(root); }
  });
}

test('round 18 matches the original names, all rings and building parts in features-v4',
  {skip:!existsSync(new URL('../../data/features-v4/0/',import.meta.url)) && 'Local feature buckets absent'},()=>{
    const features=fileURLToPath(new URL('../../data/features-v4/',import.meta.url));
    assert.equal(newSites.length,9);
    for (const {id,radius} of newSites) {
      const p=R18_PLANS[id],{world,local}=surveyFrame(p);
      const near=readNearby(features,...world(0,0),radius,new Map());
      const sources=p.buildingIds.map(n=>near.find(a=>a.id===n && a.t==='b'));
      assert.ok(sources.every(Boolean),id);
      assert.equal(sources[0].tags.name,p.name);
      const controls=[p.body,...(p.towers??[])];
      const mapped=[sources[0],...sources.slice(1).filter(s=>s.tags.historic==='tower')];
      assert.equal(controls.length,mapped.length);
      for (const [i,part] of controls.entries()) {
        const rings=mapped[i].rings.map(r=>r.map(point=>local(...point).map(x=>+x.toFixed(3))));
        assert.deepEqual(rings,part.rings,id);
      }
    }
  });

test('round 18 eight checked views with absolute heights and architectural distances',()=>{
  const shots=validateCameras(JSON.parse(readFileSync(new URL(
    '../../tools/qa/cameras/polish-w343-r18.json',import.meta.url),'utf8')),{complete:true});
  // The ninth pose (Braga keep) is recorded in NOTES.
  assert.deepEqual(shots.map(c=>c.name.slice(4)),newSites.map(s=>s.id).filter(id=>id!=='torre-de-menagem-de-braga'));
  for (const c of shots) {
    const id=c.name.slice(4),p=R18_PLANS[id];
    const dist=Math.hypot((c.lon-c.target.lon)*111320*Math.cos(c.lat*Math.PI/180),(c.lat-c.target.lat)*111320);
    assert.ok(c.h>c.target.h && c.target.h>p.groundM && c.target.h<p.groundM+p.heightM,id);
    assert.ok(dist>=50 && dist<=200,id);
  }
});

import { R19_PLANS } from '../../client/landmarks/norte/w343-r19-plans.js';
import { splitPolygonRings } from '../../pipeline/bake/geometry.js';

const sites19=surveySites.filter(s=>R19_PLANS[s.id]);
const peaks19=[92,16,21,7.4,28,20,21,20];

function check19(id,parts) {
  const count=(mat,filter)=>parts.filter(p=>p.instance!==undefined && p.material.endsWith('.'+mat))
    .map(p=>bounds3([p])).filter(filter).length;
  const faces=key=>parts.filter(p=>p.instance===undefined && p.material.endsWith('.'+key)).flatMap(p=>p.triangles);
  const peak=(key,h)=>faces(key).some(f=>f.some(([,y])=>Math.abs(y-h)<epsilon));
  switch (id) {
    case 'torre-lidador':
      assert.ok(peak('iron',92) && peak('white',82),'two mapped upper volumes');
      break;
    case 'palacio-do-freixo':
      assert.ok(peak('granite',16),'corner finials');
      break;
    case 'vidago-palace-hotel':
      assert.ok(peak('iron',21) && peak('iron',20.43),'central and lateral mansards');
      break;
    case 'casa-do-penedo':
      for (const h of [6.62,5.86,7.4,6.94]) assert.ok(peak('granite',h),'boulder '+h);
      break;
    case 'farol-de-montedor':
      assert.ok(count('red',b=>b.top>25.7 && b.bottom>23)>=8,'lantern frame');
      break;
    case 'teatro-municipal-rivoli':
      assert.ok(count('white',b=>b.bottom>14.8 && b.top<17 && b.minX>30)>40,'RIVOLI lettering');
      break;
    case 'torre-de-quintela':
      assert.ok(peak('tile',21),'turret roofs');
      break;
    case 'mosteiro-de-travanca':
      assert.ok(count('granite',b=>b.top>19.9 && b.bottom>18)>=8,'detached tower parapet');
      break;
  }
}

import { R20_PLANS } from '../../client/landmarks/norte/w343-r20-plans.js';

const sites20=surveySites.filter(s=>R20_PLANS[s.id]);
const peaks20=[22,17,20,21];

function check20(id,parts) {
  const count=(mat,filter)=>parts.filter(p=>p.instance!==undefined && p.material.endsWith('.'+mat))
    .map(p=>bounds3([p])).filter(filter).length;
  const surfaces=key=>parts.filter(p=>p.instance===undefined && p.material.endsWith('.'+key))
    .flatMap(p=>p.points);
  const peak=(key,h)=>surfaces(key).some(([,y])=>Math.abs(y-h)<epsilon);
  switch (id) {
    case 'castelo-da-dona-chica':
      for (const h of [18.88,17.14,15.09,15.85]) assert.ok(peak('greenTile',h),'turret '+h);
      assert.ok(count('granite',b=>b.top>21.9)>=12,'crenellated tower');
      break;
    case 'santuario-de-nossa-senhora-da-graca':
      assert.ok(peak('granite',10.39),'octagonal stone roof');
      assert.ok(count('dark',b=>b.bottom>6 && b.top<12.5)>=8,'two stages of bells');
      break;
    case 'mosteiro-de-paco-de-sousa':
      assert.ok(peak('tile',20) && peak('tile',15.43),'crossing above nave');
      assert.ok(surfaces('dark').some(([x,y])=>x<-15 && y>11),'west rose window');
      assert.ok(count('dark',b=>b.minX<-15 && b.bottom<-2.69 && b.top>1),'west door reaches the local grade');
      break;
    case 'castelo-de-algoso':
      assert.ok(peak('granite',10.5),'upper ward');
      assert.ok(surfaces('granite').some(([,y,z])=>z>24 && y<0),'downhill curtain');
      assert.ok(count('granite',b=>b.top>20.9)>=10,'keep parapet');
      break;
  }
}

import { R21_PLANS } from '../../client/landmarks/norte/w343-r21-plans.js';

const sites21=surveySites.filter(s=>R21_PLANS[s.id]);
const peaks21=[17,15,18,22,14,15];

function check21(id,parts) {
  const count=(mat,filter)=>parts.filter(p=>p.instance!==undefined && p.material.endsWith('.'+mat))
    .map(p=>bounds3([p])).filter(filter).length;
  const surfaces=key=>parts.filter(p=>p.instance===undefined && p.material.endsWith('.'+key))
    .flatMap(p=>p.points);
  const peak=(key,h)=>surfaces(key).some(([,y])=>Math.abs(y-h)<epsilon);
  switch (id) {
    case 'mercado-municipal-de-matosinhos':
      for (const [x,z] of R21_PLANS[id].secondary[0].rings[0]) {
        assert.ok(surfaces('white').some(([u,y,v])=>Math.hypot(u-x,y-6,v-z)<epsilon),'vault spring');
      }
      assert.ok(peak('white',17) && peak('glass',17),'transverse roof lights');
      break;
    case 'estacao-de-viana-do-castelo':
      assert.ok(peak('lioz',14.12),'broken pediment');
      assert.ok(surfaces('dark').some(([x,y,z])=>Math.abs(x)<1.6 && y>9 && z>7),'station clock');
      break;
    case 'torre-da-cadeia':
      assert.ok(new Set(surfaces('lioz').filter(([,y])=>y===18).map(p=>p.join())).size>=20,'pyramidal merlons');
      break;
    case 'farol-de-regufe':
      assert.ok(peak('red',22) && peak('glass',20.56),'lantern');
      assert.equal(new Set(surfaces('red').filter(([x,y,z])=>Math.abs(y-.31)<epsilon && Math.hypot(x,z)>1.3)
        .map(p=>p.join())).size,18,'three hexagonal stays');
      break;
    case 'torre-de-vilar':
      assert.equal(count('dark',b=>b.bottom>9 && b.maxX-b.minX+b.maxY-b.minY>1),2,'upper windows');
      assert.ok(peak('granite',14) && peak('schist',13.89),'terrace parapet');
      break;
    case 'cine-teatro-de-fafe':
      assert.equal(count('dark',b=>b.minX>25 && Math.abs(b.bottom-2.13)<epsilon),6,'six doors');
      assert.ok(peak('lioz',15) && peak('theatreRose',15),'pink facade with raised crest');
      break;
  }
}

import { R22_PLANS } from '../../client/landmarks/norte/w343-r22-plans.js';

const sites22=surveySites.filter(s=>R22_PLANS[s.id]);
const peaks22=[17,15,57,8.4,18,10];

function check22(id,parts) {
  const count=(mat,filter)=>parts.filter(p=>p.instance!==undefined && p.material.endsWith('.'+mat))
    .map(p=>bounds3([p])).filter(filter).length;
  const surfaces=key=>parts.filter(p=>p.instance===undefined && p.material.endsWith('.'+key))
    .flatMap(p=>p.points);
  const peak=(key,h)=>surfaces(key).some(([,y])=>Math.abs(y-h)<epsilon);
  switch (id) {
    case 'castelo-de-numao':
      for (const h of [17,14.4,5.1,1.05,-5.7,2.4]) assert.ok(peak('schist',h),'tower '+h);
      assert.ok(parts.every(p=>p.points.every(([x,,z])=>Math.hypot(x,z)>2.8)),'open cistern');
      for (const part of [R22_PLANS[id].body,R22_PLANS[id].secondary[0]]) {
        const rise=part.grade.length===6?2.54:5.72;
        for (const [j,[x,z]] of part.rings[0].entries()) {
          const y=part.grade[j][0]+rise;
          assert.ok(surfaces('schist').some(([u,h,v])=>Math.hypot(u-x,h-y,v-z)<epsilon),'graded wall');
        }
      }
      break;
    case 'museu-dos-biscainhos':
      assert.ok(surfaces('dark').some(([x,y])=>x>18 && y>10),'oval street lights');
      assert.ok(peak('tile',15),'south roof');
      break;
    case 'hotel-dom-henrique':
      assert.ok(peak('iron',57),'roof plant');
      assert.ok(count('glass',b=>b.bottom>51)>=8,'glazed upper floor');
      break;
    case 'forte-do-cao':
      assert.ok(peak('tile',4.59),'low courtyard ranges');
      assert.ok(new Set(surfaces('schist').filter(([,y])=>Math.abs(y-8.4)<epsilon).map(p=>p.join())).size===2);
      assert.ok(parts.every(p=>p.points.every(([x,,z])=>x<0 || x>10 || Math.abs(z)>1.9)),'open court');
      break;
    case 'teatro-jordao':
      assert.equal(count('glass',b=>b.minX<-26 && Math.abs(b.bottom-4.43)<epsilon),3,'foyer lights');
      assert.ok(peak('dark',18) && peak('dark',15.48),'stage and glazed upper storey');
      break;
    case 'casa-museu-de-camilo-castelo-branco':
      assert.equal(count('dark',b=>b.maxY<-4 && b.top<3),6,'two doors and four ground windows');
      assert.equal(count('dark',b=>b.bottom>7),3,'dormers');
      break;
  }
}

for (const [round,sites,plans,peaks,check] of [
  [19,sites19,R19_PLANS,peaks19,check19],
  [20,sites20,R20_PLANS,peaks20,check20],
  [21,sites21,R21_PLANS,peaks21,check21],
  [22,sites22,R22_PLANS,peaks22,check22],
]) {
  for (const [i,{id,refs}] of sites.entries()) {
    test(id+' round '+round+' survey, structural contacts and deterministic tiers',()=>{
      const record=LANDMARKS.find(r=>r.id===id),p=plans[id];
      assert.deepEqual(record.buildingIds,refs.map(r=>Number(r.slice(2))));
      assert.equal(record.mode,'replace');
      const ctx={THREE,settings:{quality:'high'}},root=createLandmark(id,ctx);
      try {
        assert.equal(root.levels.length,3);
        let previous=Infinity;
        for (const [tier,{object}] of root.levels.entries()) {
          const parts=partsFor(object,false),stats=meshStats(object);
          assert.ok(stats.triangles<previous && stats.draws<=8);
          previous=stats.triangles;
          assert.ok(Math.abs(bounds3(parts).top-peaks[i])<epsilon);
          for (const part of parts) for (const f of part.triangles) {
            if (!within(p.body,f) && !((id==='mosteiro-de-travanca' || id==='forte-do-cao') && within(p.secondary[0],f))) assert.fail('outside '+id+JSON.stringify(f));
            const [a,b,c]=f;
            assert.ok(Math.hypot(...cross(sub(b,a),sub(c,a)))>1e-8,'degenerate '+JSON.stringify(f));
          }
          for (const [x,z] of p.body.rings.flat()) {
            assert.ok(Math.hypot(x,z)<record.radius);
            assert.ok(parts.some(m=>m.points.some(([u,,v])=>Math.hypot(u-x,v-z)<epsilon)),'missing corner '+[x,z]);
          }
          verifySurfaceContacts(parts);
          attached(parts);
          check(id,parts);
          const again=createLandmark(id,ctx,tier);
          try { assert.equal(digest(parts),digest(partsFor(again))); }
          finally { disposeLandmark(again); }
        }
      } finally { disposeLandmark(root); }
    });
  }

  test('round '+round+' matches the original names, all rings and building parts in features-v4',
    {skip:!existsSync(new URL('../../data/features-v4/0/',import.meta.url)) && 'Local feature buckets absent'},()=>{
      const features=fileURLToPath(new URL('../../data/features-v4/',import.meta.url));
      assert.equal(sites.length,peaks.length);
      for (const {id,radius} of sites) {
        const p=plans[id],{world,local}=surveyFrame(p);
        const near=readNearby(features,...world(0,0),radius,new Map());
        const sources=p.buildingIds.map(n=>near.find(a=>a.id===n && a.t==='b'));
        assert.ok(sources.every(Boolean),id);
        assert.equal(sources[0].tags.name,p.name);
        const controls=[p.body,...(p.secondary??[])];
        const mapped=sources.flatMap(a=>splitPolygonRings(a.rings));
        assert.equal(controls.length,mapped.length);
        for (const [i,part] of controls.entries()) {
          const rings=mapped[i].map(r=>r.map(point=>local(...point).map(x=>+x.toFixed(3))));
          assert.deepEqual(rings,part.rings,id);
        }
      }
    });

  test('round '+round+' checked views with absolute heights and architectural distances',()=>{
    const shots=validateCameras(JSON.parse(readFileSync(new URL(
      '../../tools/qa/cameras/polish-w343-r'+round+'.json',import.meta.url),'utf8')),{complete:true});
    assert.deepEqual(shots.map(c=>c.name.slice(4)),sites.flatMap(s=>round!==20?[s.id]:[s.id,s.id+'-overview']));
    for (const c of shots) {
      const id=c.name.slice(4).replace(/-overview$/,''),p=plans[id];
      const dist=Math.hypot((c.lon-c.target.lon)*111320*Math.cos(c.lat*Math.PI/180),(c.lat-c.target.lat)*111320);
      assert.ok(c.h>c.target.h && c.target.h>p.groundM && c.target.h<p.groundM+p.heightM,id);
      assert.ok(dist>=50 && dist<=200,id);
    }
  });
}

// Each mass or opening survives the far tier. Probe actual transformed vertices.
const round23Sites = {
  'casa-de-cha-da-boa-nova': ['tile', (x,y,z)=>x>9 && z>4 && y>6.6],
  'batalha-centro-de-cinema': ['white', (x,y,z)=>x<14 && z<0 && y>22.9],
  'estacao-do-pinhao': ['dark', (x,y)=>Math.abs(x)<5 && y>6.5],
  'capela-do-senhor-da-pedra': ['tile', (x,y,z)=>x>2 && z>6 && y>4.7],
  'edificio-transparente': ['concrete', (x,y,z)=>Math.abs(z)>6 && y>17.9],
  'museu-de-serralves': ['glass', (x,y)=>x<0 && y>12.7],
  'santuario-da-penha': ['glass', (x,y)=>x<0 && y>14],
  'sao-miguel-do-castelo': ['tile', (x,y,z)=>z<-10 && y<4],
};

for (const [id,[material,match]] of Object.entries(round23Sites)) {
  test(id+' keeps its rebuilt profile, supported relief and surveyed outline at every tier',()=>{
    const plan=PLACEMENTS[id] ?? WAVE4_PLACEMENTS[id] ?? WAVE8_PLACEMENTS[id];
    const record=LANDMARKS.find(r=>r.id===id);
    const ctx={THREE,settings:{quality:'high'}};
    const root=createLandmark(id,ctx);
    try {
      assert.equal(root.levels.length,3);
      let limit=60000;
      for (const [tier,{object}] of root.levels.entries()) {
        const {triangles,draws}=meshStats(object);
        assert.ok(triangles<limit && draws<=8);
        limit=triangles;
        const parts=partsFor(object,false);
        assert.ok(Math.abs(bounds3(parts).top-record.heightM)<epsilon);
        assert.ok(parts.some(p=>p.material.endsWith('.'+material) && p.points.some(v=>match(...v))));
        for (const p of parts) for (const face of p.triangles) {
          assert.ok(plan.parts.some(part=>within(part,face)),JSON.stringify(face));
        }
        attached(parts);
        verifySurfaceContacts(parts);
        const streamed=createLandmark(id,ctx,tier);
        try { assert.equal(digest(parts),digest(partsFor(streamed))); }
        finally { disposeLandmark(streamed); }
      }
    } finally { disposeLandmark(root); }
  });
}

test('round 23 covers all rebuilt sites with absolute-altitude cameras',()=>{
  const file=new URL('../../tools/qa/cameras/polish-w343-r23.json',import.meta.url);
  const shots=validateCameras(JSON.parse(readFileSync(file,'utf8')),{complete:true});
  assert.deepEqual(shots.map(c=>c.name.slice(4)).sort(),Object.keys(round23Sites).sort());
});

// Round 24. Existing per-site tests exercise the complete survey (including
// wall ribbons, the quay props and secondary roofs), contacts and streamed
// rebuilds. These probes require the new profiles even in the far mesh.
const profiles24 = {
  'terminal-de-cruzeiros-de-leixoes': ['glass', (x,y,z)=>y>36 && Math.hypot(x,z)>22],
  'museu-do-coa': ['glass', (x,y,z)=>x>10 && z<0 && y>8.5],
  'catedral-de-braganca': ['tile', (x,y,z)=>x>15 && z<-20 && y>20],
  'mercado-municipal-de-matosinhos': ['white', (x,y,z)=>z<-44 && y>15],
  'teatro-jordao': ['lioz', (x,y)=>x<-27 && y>14.5],
  'caves-de-gaia': ['dark', (x,y,z)=>z<-60 && y>14],
  'castelo-de-mogadouro': ['granite', (x,y,z)=>x<-10 && z<-21 && y>2.25],
  'museu-do-douro': ['granite', (x,y,z)=>Math.abs(x)<4 && Math.abs(z)<5.1 && y>10.65],
};
for (const [id,[key,match]] of Object.entries(profiles24)) {
  test(id+' retains the round 24 silhouette and contrast at distance',()=>{
    const root=createLandmark(id,{THREE,settings:{quality:'high'}});
    try {
      assert.equal(root.levels.length,3);
      for (const [tier,{object}] of root.levels.entries()) {
        const parts=partsFor(object,false);
        assert.ok(parts.some(p=>p.material.endsWith('.'+key) &&
          p.points.some(point=>match(...point))),id+' tier '+tier);
      }
    } finally { disposeLandmark(root); }
  });
}

test('round 24 views cover the eight ranked sites at architectural distances',()=>{
  const file=new URL('../../tools/qa/cameras/polish-w343-r24.json',import.meta.url);
  const shots=validateCameras(JSON.parse(readFileSync(file,'utf8')),{complete:true});
  assert.deepEqual(shots.map(c=>c.name.slice(4)).sort(),Object.keys(profiles24).sort());
  for (const c of shots) {
    const dx=(c.lon-c.target.lon)*111320*Math.cos(c.lat*Math.PI/180);
    const dz=(c.lat-c.target.lat)*111320;
    const d=Math.hypot(dx,dz);
    assert.ok(c.h>c.target.h && d>=50 && d<=200,c.name);
  }
});

// In addition to the survey, support and streamed digest checks above,
// inspect the new profiles independently at each viewing distance.
const profiles25 = {
  'castelo-de-numao': ['schist', (x,y)=>Math.abs(y-15.58)<epsilon],
  'castelo-de-braganca': ['granite', (x,y,z)=>z>32 && y>13.8],
  'castelo-do-queijo': ['tile', (x,y,z)=>z<-8 && y>10.4],
  'forte-do-cao': ['schist', (x,y)=>x<-12 && y>3.7 && y<4.4],
  'teatro-municipal-rivoli': ['dark', (x,y)=>x>20 && Math.abs(y-19.39)<epsilon],
  'cine-teatro-de-fafe': ['lioz', (x,y,z)=>x>25 && z>6 && y>13],
  'castelo-de-lanhoso': ['granite', (x,y,z)=>x>8 && z<4 && Math.abs(y-4.46)<epsilon],
  'castelo-de-lindoso': ['granite', (x,y,z)=>x<-7 && z<-14 && y>8.3],
};
for (const [id,[key,match]] of Object.entries(profiles25)) {
  test(id+' retains its round 25 architectural profile through the far tier',()=>{
    const root=createLandmark(id,{THREE,settings:{quality:'high'}});
    try {
      assert.equal(root.levels.length,3);
      for (const [tier,{object}] of root.levels.entries()) {
        const parts=partsFor(object,false);
        assert.ok(parts.some(p=>p.material.endsWith('.'+key) &&
          p.points.some(point=>match(...point))),id+' tier '+tier);
      }
    } finally { disposeLandmark(root); }
  });
}

test('round 25 absolute-altitude cameras cover the eight rebuilt sites',()=>{
  const file=new URL('../../tools/qa/cameras/polish-w343-r25.json',import.meta.url);
  const shots=validateCameras(JSON.parse(readFileSync(file,'utf8')),{complete:true});
  assert.deepEqual(shots.map(c=>c.name.slice(4)).sort(),Object.keys(profiles25).sort());
  for (const c of shots) {
    const dx=(c.lon-c.target.lon)*111320*Math.cos(c.lat*Math.PI/180);
    const dz=(c.lat-c.target.lat)*111320;
    const d=Math.hypot(dx,dz);
    assert.ok(c.h>c.target.h && d>=50 && d<=200,c.name);
  }
});

import { tileReader } from '../../client/landmarks/norte/w236-survey.mjs';

// The gap report predates the dedicated builders. A tile awaiting the
// integrated bake can have an empty landmark key and still match exactly.
const cells26=[[138,311],[-49,408],[-78,322],[-121,462],[-27,384],[-54,375]];
const tileRoot26=new URL('../../data/tiles-v10/',import.meta.url);
test('round 26 ranks 7-12 have unique registered owners and match the v10 L0 outlines',{
  skip:!cells26.every(([x,y])=>existsSync(new URL('0/0/'+x+'/'+y+'.bin.gz',tileRoot26))) && 'Local Norte tiles absent',
},()=>{
  const reader=tileReader(fileURLToPath(tileRoot26));
  assert.equal(sites22.length,cells26.length);
  for (const [i,{id}] of sites22.entries()) {
    const [x,y]=cells26[i],tile=reader.tile(x*512+1,y*512+1);
    const plan=R22_PLANS[id], {world}=surveyFrame(plan);
    const record=LANDMARKS.find(a=>a.id===id);
    assert.equal(record.heightM,plan.heightM);
    for (const [j,part] of [plan.body,...(plan.secondary??[])].entries()) {
      const n=plan.buildingIds[j];
      assert.deepEqual(LANDMARKS.filter(a=>a.buildingIds?.includes(n)).map(a=>a.id),[id]);
      const b=tile.buildings.find(o=>o.id===n);
      assert.ok(b && b.height>0,id);
      if (!j) assert.equal(b.name,plan.name);
      const rings=[b.ring,...b.holes];
      assert.equal(rings.length,part.rings.length);
      for (const [k,ring] of part.rings.entries()) {
        const vertices=rings[k];
        assert.equal(vertices.length,2*ring.length);
        for (const point of ring) {
          const [e,north]=world(...point);
          let offset=Infinity;
          for (let m=0;m<vertices.length;m+=2) offset=Math.min(offset,
            Math.hypot(tile.originX+vertices[m]-e,tile.originY+vertices[m+1]-north));
          assert.ok(offset<.02,id+' corner residual '+offset);
        }
      }
    }
  }
});

// Existing survey, support and streamed digest tests exercise all tiers.
// Require the new distinctive features to survive the far mesh as well.
const profiles26={
  'carmo-carmelitas':['granite',(x,y,z)=>Math.abs(x)<1 && z>14 && y>21.1],
  'castelo-de-algoso':['schist',(x,y,z)=>z>25 && Math.abs(y+.82)<epsilon],
  'igreja-de-santa-clara-porto':['tile',(x,y,z)=>z>22.8 && y>13.95],
  'igreja-de-santa-marinha-gaia':['tile',(x,y,z)=>x>28 && z>11 && y>15.7],
  'sinagoga-kadoorie':['white',(x,y)=>x<-13 && y>15.6],
  'castelo-de-montalegre':['white',(x,y,z)=>z>17 && y>11.45],
  'congregados-porto':['granite',(x,y,z)=>z>18 && Math.abs(y-23.36)<epsilon],
  'basilica-de-sao-bento-da-porta-aberta':['tile',(x,y)=>Math.abs(x-7.9)<epsilon && y>15],
};
for (const [id,[key,match]] of Object.entries(profiles26)) {
  test(id+' retains the round 26 profile at every distance',()=>{
    const root=createLandmark(id,{THREE,settings:{quality:'high'}});
    try {
      assert.equal(root.levels.length,3);
      for (const [tier,{object}] of root.levels.entries()) {
        const parts=partsFor(object,false);
        assert.ok(parts.some(p=>p.material.endsWith('.'+key) &&
          p.points.some(point=>match(...point))),id+' tier '+tier);
      }
    } finally { disposeLandmark(root); }
  });
}

test('round 26 covers the eight quality sites with absolute-altitude cameras',()=>{
  const file=new URL('../../tools/qa/cameras/polish-w343-r26.json',import.meta.url);
  const shots=validateCameras(JSON.parse(readFileSync(file,'utf8')),{complete:true});
  assert.deepEqual(shots.map(c=>c.name.slice(4)).sort(),Object.keys(profiles26).sort());
  for (const c of shots) {
    const dx=(c.lon-c.target.lon)*111320*Math.cos(c.lat*Math.PI/180);
    const dz=(c.lat-c.target.lat)*111320;
    const d=Math.hypot(dx,dz);
    assert.ok(c.h>c.target.h && d>=50 && d<=200,c.name);
  }
});
