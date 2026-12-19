import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { W342_SURVEY } from '../../client/landmarks/lisboa/w342-survey.js';
import { collectWave8Survey } from '../../client/landmarks/lisboa/wave8-survey.mjs';
import { indexLandmarkRegistries, matchLandmark } from '../../pipeline/bake/inputs.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { BF } from '../../shared/enums.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { measure } from './w342-audit.mjs';

const sites = [
  ["palacio-das-necessidades","Palácio das Necessidades",38.707042,-9.170398,210,28,[["b",-12988834,"main"],["b",-12988833,"chapel"]]],
  ["mesquita-central-de-lisboa","Mesquita Central de Lisboa",38.735579,-9.158492,180,35,[["b",-12687531,"main"],["b",940705830,"library-dome"],["b",1240194497,"prayer-dome"],["b",1367318284,"entrance-dome"],["b",1420989246,"minaret"],["b",1420989247,"musalla"],["b",1420989248,"steps"],["b",1420989250,"porch"],["b",1420989251,"library"],["b",1420989252,"link"],["b",1420989255,"school"]]],
  ["mosteiro-de-odivelas","Mosteiro de Odivelas",38.791295,-9.182609,165,22,[["b",-6032573,"main"]]],
  ["museu-nacional-de-historia-natural-e-da-ciencia","Museu Nacional de História Natural e da Ciência",38.717833,-9.150689,215,18,[["b",-1396247,"main"]]],
  ["palacio-do-grilo","Palácio do Grilo",38.732515,-9.106623,210,16,[["b",-3239629,"main"]]],
  ["gare-maritima-da-rocha-do-conde-de-obidos","Gare Marítima da Rocha do Conde de Óbidos",38.701627,-9.161953,165,20.16,[["b",155614402,"main"]]],
  ["teatro-da-trindade","Teatro da Trindade",38.711921,-9.142572,180,18,[["b",96592820,"main"]]],
  ["torre-sao-rafael","Torre São Rafael",38.768355,-9.096415,180,110,[["b",240817325,"main"]]],
  ["torre-sao-gabriel","Torre São Gabriel",38.767114,-9.097257,180,110,[["b",1015870543,"main"]]],
  ["armazens-do-chiado","Armazéns do Chiado",38.710961,-9.139316,180,24,[["b",96321698,"main"],["b",902462748,"garrett"]]],
  ["arquivo-nacional-da-torre-do-tombo","Arquivo Nacional da Torre do Tombo",38.754889,-9.156514,180,21,[["b",54753984,"main"],["b",1491913344,"archive"]]],
  ["torre-vts-de-alges","Torre VTS de Algés",38.694049,-9.234309,147,38,[["b",98742837,"main"]]],
  ["restaurante-panoramico-de-monsanto","Restaurante Panorâmico de Monsanto",38.728619,-9.184577,180,13,[["b",171140206,"main"]]],
  ["torre-de-monsanto","Torre de Monsanto",38.715726,-9.22191,180,120,[["b",193025303,"main"]]],
  ["pacos-do-concelho-de-sintra","Paços do Concelho de Sintra",38.799047,-9.388224,135,35,[["b",-18903368,"main"]]],
  ["planetario-de-marinha","Planetário de Marinha",38.698066,-9.208889,180,20,[["b",156207910,"main"],["b",661321335,"dome"]]],
  ["chalet-barros","Chalet Barros",38.702595,-9.397723,180,24,[["b",544203194,"main"]]],
  ["casino-lisboa","Casino Lisboa",38.764784,-9.096438,180,22,[["b",39735035,"main"]]],
  ["igreja-da-memoria","Igreja da Memória",38.702985,-9.20199,270,36,[["b",375312003,"main"]]],
  ["infinity","Infinity",38.737143,-9.168708,180,80,[["b",1054302774,"main"]]],
  ["sheraton-lisboa-hotel-spa","Sheraton Lisboa Hotel & Spa",38.731609,-9.146936,180,91,[["b",-18448365,"main"],["b",96749134,"tower"],["b",96749136,"podium"]]],
  ["torre-da-galp","Torre da Galp",38.758627,-9.096207,180,90,[["b",151780623,"main"]]],
  ["fpm41","FPM41",38.732113,-9.146294,215,70,[["b",551527646,"main"]]],
  ["monumental","Monumental",38.733312,-9.145659,180,48.4,[["b",96884728,"main"]]],
  ["atrium-saldanha","Atrium Saldanha",38.733027,-9.14462,180,44.1,[["b",97280706,"main"]]],
  ["palacio-seixas","Palácio Seixas",38.697494,-9.418693,220,22,[["b",147322725,"main"]]],
  ["vila-sassetti","Vila Sassetti",38.794363,-9.391513,180,19,[["b",638603584,"main"]]],
  ["fabrica-das-palavras","Fábrica das Palavras",38.952054,-8.988243,219,25,[["b",508440914,"main"]]],
  ["estacao-ferroviaria-de-sintra","Estação Ferroviária de Sintra",38.799389,-9.385564,138,13,[["b",515660351,"main"],["b",1136982075,"canopy"]]],
  ["cineteatro-capitolio","Cineteatro Capitólio – Teatro Raúl Solnado",38.718807,-9.146708,180,18,[["b",-18129628,"main"]]],
  ["praca-de-toiros-palha-blanco","Praça de Toiros Palha Blanco",38.949836,-8.991146,180,15,[["b",-2085920,"main"]]],
];

test('W342 reconstructs the Round 12 to 16 named OSM outlines and their replacement IDs', {
  skip: !existsSync('data/features-v4/0') || !existsSync('data/tiles-v10/0'),
},async()=>{
  const rebuilt=await collectWave8Survey(sites,{tilesDir:'data/tiles-v10'});
  for (const [i,row] of rebuilt.entries()) row.research='NOTES.md (W342, Round '+(i<7 ? 12 : 13+Math.floor((i-7)/6))+')';
  assert.deepEqual(rebuilt,W342_SURVEY);
  const index=indexLandmarkRegistries([LANDMARKS]),read=tileReader('data/tiles-v10');
  for (const row of rebuilt) {
    const [, ,x,y]=row.anchorTile.split('/').map(Number);
    const tile=read(0,x,y);
    const buildings=row.osmIds.map(id=>{
      assert.equal(matchLandmark(index,0,{id}),row.id);
      const b=tile.buildings.find(o=>o.id===id);
      assert.ok(b && b.height>0,row.id+' '+id);
      if (id===row.osmIds[0]) assert.equal(b.name,row.name);
      return {...b,flags:b.flags|BF.LANDMARK,landmark:row.id};
    });
    assert.equal(buildBuildings({...tile,buildings},{synthetic:false}).length,0);
  }
});

function contains(rings,x,z) {
  if (pointInPolygon(rings,x,z)) return true;
  return rings.some(ring=>ring.some(([a,b],i)=>{
    const [u,v]=ring[(i+1)%ring.length], dx=u-a, dz=v-b;
    const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz || 1)));
    return Math.hypot(x-a-dx*t,z-b-dz*t)<.001;
  }));
}

function digest(root) {
  const hash=createHash('sha256');
  root.traverse(o=>{
    if (!o.isMesh) return;
    hash.update(o.material.name).update(o.geometry.attributes.position.array);
    if (o.instanceMatrix) hash.update(o.instanceMatrix.array);
    if (o.geometry.index?.array) hash.update(o.geometry.index.array);
  });
  return hash.digest('hex');
}
// Material and elevation probes for the approaches and silhouettes of
// shortlist ranks 7–12. The containment loop below checks every tier.
const details={
  'palacio-seixas':['white',([x,y,z])=>z>12.9 && x>1.3 && Math.abs(y-11.58)<.001],
  'vila-sassetti':['sandstone',([x,y,z])=>Math.abs(y-12.98)<.001 && Math.hypot(x+.25,z+.73)>3.74],
  'fabrica-das-palavras':['concrete',([x,y])=>x>14 && x<14.1 && y>4 && y<22],
  'estacao-ferroviaria-de-sintra':['blue',([x,y,z])=>z< -7.9 && x> -7.4 && x< -7 && y>3.2 && y<3.36],
  'cineteatro-capitolio':['silver',([,y,z])=>Math.abs(y-11.97)<.001 && z>9],
  'praca-de-toiros-palha-blanco':['brick',([,y,z])=>Math.abs(y-4.82)<.001 && Math.abs(z-47.48)<.001],
};
const peaks=['lioz','dark','lioz','lioz','tile','white','tile',
  'silver','silver','tile','lioz','white','concrete',
  'silver','lioz','white','sandstone','silver','lioz',
  'white','silver','oxidized','iron','silver','silver',
  'lioz','tile','white','tile','white','brick'];
for (const [j,row] of W342_SURVEY.entries()) test(row.id+' is deterministic and inside the parent OSM footprint at all three distances',()=>{
  const {id,heightM,parts:[p]}=row;
  const record=LANDMARKS.find(o=>o.id===id);
  assert.deepEqual(record.osmIds,row.osmIds);
  assert.deepEqual(record.footprint,row.footprint);
  for (const geographicElevation of [false,true]) {
    const ctx={THREE,geographicElevation,settings:{quality:'high'}};
    const root=createLandmark(id,ctx),again=createLandmark(id,ctx);
    try {
      assert.equal(digest(root),digest(again));
      const [a,b,c]=root.levels.map(l=>l.distance);
      assert.ok(a===0 && b>=150 && c>b);
      const counts=root.levels.map(l=>measure(l.object).triangles);
      assert.ok(counts[0]>counts[1] && counts[1]>counts[2],counts.join('/'));
      assert.ok(measure(root).triangles<=32000,counts.join('/'));
      for (const [level,{object}] of root.levels.entries()) {
        const standalone=createLandmark(id,ctx,level);
        try { assert.equal(digest(standalone),digest(object)); }
        finally { disposeLandmark(standalone); }
        let top=-Infinity,bottom=Infinity,peak=false;
        const roofSlopes=new Set(), treads=new Set();
        let canopyTop=false,detailFound=false;
        for (const mesh of partsFor(object,false)) for (const tri of mesh.triangles) {
          if(details[id] && mesh.material==='landmark.'+details[id][0] && tri.some(details[id][1])) detailFound=true;
          const high=Math.max(...tri.map(v=>v[1]));
          top=Math.max(top,high);
          bottom=Math.min(bottom,...tri.map(v=>v[1]));
          if (mesh.material==='landmark.'+peaks[j] && Math.abs(high-heightM)<.001) peak=true;
          const samples=tri.map(([x,,z],i)=>{
            const [u,,v]=tri[(i+1)%3];
            return [(x+u)/2,(z+v)/2];
          });
          samples.push(...tri.map(([x,,z])=>[x,z]));
          samples.push([0,2].map(k=>tri.reduce((sum,v)=>sum+v[k]/3,0)));
          if (id==='sheraton-lisboa-hotel-spa' && high>10.201) {
            assert.ok(samples.every(([x,z])=>contains(row.parts[1].points,x,z)),'outside hotel tower');
          }
          if (id==='atrium-saldanha' && high>heightM-.001 && mesh.material==='landmark.slateBlue') {
            const [[x,,z],[u,,v],[a,,b]]=tri;
            assert.ok((v-z)*(a-x)-(u-x)*(b-z)>0,'inverted glass roof');
            roofSlopes.add(Math.sign(samples.at(-1)[1]+5));
          }
          // The entrance roof has its own adjoining OSM polygon. Each
          // complete triangle must fit one survey part, including its edges.
          const plans=id==='estacao-ferroviaria-de-sintra' && high<=3.501 ? row.parts : [p];
          if (!plans.some(plan=>samples.every(([x,z])=>contains(plan.points,x,z)))) {
            assert.fail(level+' '+mesh.material+' outside '+JSON.stringify(tri));
          }
          if (id==='estacao-ferroviaria-de-sintra' && tri.every(v=>Math.abs(v[1]-3.5)<.001)
              && samples.every(([x,z])=>contains(row.parts[1].points,x,z))) canopyTop=true;
          // Outside the seating bowl the same white material also
          // forms downward-facing window heads on the perimeter wall.
          if (id==='praca-de-toiros-palha-blanco' && mesh.material==='landmark.white'
              && tri.every(([x,,z])=>Math.hypot(x-1.66,z-17.52)<25)
              && high>2.051 && high<9.551 && tri.every(v=>Math.abs(v[1]-high)<.001)) {
            const [[x,,z],[u,,v],[a,,b]]=tri;
            assert.ok((v-z)*(a-x)-(u-x)*(b-z)>0,'inverted arena tread');
            treads.add(high.toFixed(3));
          }
        }
        if (details[id] && level===0) assert.ok(detailFound,id+' missing architectural detail');
        if (id==='estacao-ferroviaria-de-sintra') assert.ok(canopyTop,'missing entrance canopy');
        if (id==='praca-de-toiros-palha-blanco') assert.equal(treads.size,[14,7,3][level]);
        if (id==='atrium-saldanha') assert.equal(roofSlopes.size,2);
        assert.ok(peak && Math.abs(top-heightM)<.001,'peak '+top);
        assert.ok(Math.abs(bottom-(geographicElevation ? Math.min(...p.vertexGround)-.4 : 0))<.001);
      }
    } finally { disposeLandmark(root); disposeLandmark(again); }
  }
});
