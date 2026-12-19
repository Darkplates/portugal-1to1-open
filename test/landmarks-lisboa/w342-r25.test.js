import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/lisboa/index.js';
import { adapter as THREE } from '../landmarks/elevations.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { auditLisbon, footingRange, SURVEYS, terrainFrame } from './w342-r25-audit.mjs';
import { frontage } from '../../client/landmarks/lisboa/w342-parishes.js';
import { walls } from '../../client/landmarks/lisboa/w342-envelopes.js';
import { polishLimit } from './w342-r26-budget.mjs';
import { polishLimit as currentPolishLimit } from './w342-r27-budget.mjs';
import { polishLimit as round29Limit } from './w342-r29-budget.mjs';
import { polishLimit as round28Limit } from './w342-r28-budget.mjs';
import { polishLimit as emberLimit } from './ember-lisboa-r1-budget.mjs';

const hasTiles=existsSync('data/tiles-v10/0');
// Full geographic High triangles and draw calls before Round 25.
const budgets=new Map([
  ["basilica-da-estrela",[[5852,10],[2940,9],[1524,9]]],
  ["panteao-nacional",[[6944,7],[3256,6],[1280,5]]],
  ["sao-vicente-de-fora",[[10539,6],[4585,6]]],
  ["convento-do-carmo",[[10266,11],[4970,9]]],
  ["igreja-de-santo-antonio",[[1786,6],[1178,6],[488,6]]],
  ["casa-dos-bicos",[[4731,4],[2599,4],[721,4]]],
  ["conceicao-velha",[[1370,5],[1066,5],[372,5]]],
  ["basilica-dos-martires",[[2398,5],[522,5]]],
  ["igreja-de-sao-roque",[[718,5],[502,5],[308,5]]],
  ["teatro-d-maria-ii",[[5229,10],[2757,10],[1253,10]]],
  ["pacos-do-concelho-lisboa",[[4152,7],[2424,7],[1330,7]]],
  ["palacio-de-sao-bento",[[16150,10],[7190,10]]],
  ["palacio-da-ajuda",[[13760,7],[5830,7]]],
  ["palacio-de-belem",[[3765,4],[811,4]]],
  ["palacio-fronteira",[[7624,6],[2046,4]]],
  ["gulbenkian",[[12730,4],[4246,4]]],
  ["estacao-do-rossio",[[6916,9],[3486,8],[1548,7]]],
  ["gare-do-oriente",[[19916,7],[12236,7]]],
  ["elevador-da-gloria",[[3912,5],[2188,5],[1260,4]]],
  ["elevador-da-bica",[[4080,5],[2272,5],[1308,4]]],
  ["elevador-da-lavra",[[3250,5],[2008,5],[1096,4]]],
  ["castelo-de-sao-jorge",[[6372,4],[3382,4],[1442,3]]],
  ["estatua-de-dom-jose-i",[[4597,17],[4173,17],[2301,15]]],
  ["rossio-coluna-e-fontes",[[4772,24],[2220,20],[1348,18]]],
  ["monumento-marques-de-pombal",[[5425,14],[2617,14],[1569,13]]],
  ["obelisco-dos-restauradores",[[1634,11],[1474,11],[810,11]]],
  ["maat",[[15323,4],[5133,4]]],
  ["centro-cultural-de-belem",[[31685,4],[13717,4]]],
  ["torres-das-amoreiras",[[20955,7],[3097,6]]],
  ["campo-pequeno",[[19809,4],[6819,4]]],
  ["estadio-da-luz",[[20938,7],[7906,7]]],
  ["estadio-jose-alvalade",[[17760,8],[7124,7]]],
  ["palacio-nacional-de-sintra",[[5449,8],[4243,8],[3406,5]]],
  ["quinta-da-regaleira",[[7312,15],[2580,13],[1408,12]]],
  ["palacio-de-monserrate",[[4959,8],[1718,8],[1334,7]]],
  ["convento-dos-capuchos",[[1803,5],[1435,5],[649,5]]],
  ["palacio-de-queluz",[[16235,4],[6517,4]]],
  ["palacio-de-mafra",[[7236,5],[3118,5],[1592,5]]],
  ["farol-do-cabo-da-roca",[[5032,16],[3136,16],[1060,13]]],
  ["cidadela-de-cascais",[[14447,6],[6337,6]]],
  ["farol-de-santa-marta",[[4979,9],[2647,8]]],
  ["forte-de-sao-juliao-da-barra",[[9601,10],[4653,9]]],
  ["farol-do-bugio",[[4197,5],[2867,5],[1571,4]]],
  ["castelo-de-palmela",[[5107,4],[3263,4],[1885,3]]],
  ["fortaleza-de-sao-filipe",[[3235,4],[2163,4]]],
  ["santuario-do-cabo-espichel",[[15716,6],[5832,6]]],
  ["casa-da-cerca",[[1861,4],[769,4]]],
  ["palacio-de-seteais",[[5119,6],[2791,6],[1459,6]]],
  ["convento-de-jesus-setubal",[[7159,6],[1871,6]]],
  ["mercado-do-livramento",[[3412,5],[1122,5]]],
  ["mercado-da-ribeira",[[12094,8],[3798,7]]],
  ["estacao-do-cais-do-sodre",[[5431,5],[2411,5]]],
  ["estacao-de-santa-apolonia",[[9154,5],[3678,4]]],
  ["museu-nacional-dos-coches",[[3733,6],[1549,6]]],
  ["museu-nacional-de-arte-antiga",[[9387,4],[3271,4]]],
  ["lx-factory",[[21373,7],[6233,7]]],
  ["oceanario-de-lisboa",[[15746,8],[8166,8]]],
  ["pavilhao-de-portugal",[[4492,6],[1896,6]]],
  ["pavilhao-do-conhecimento",[[1991,5],[263,5]]],
  ["altice-arena",[[15176,4],[5054,4]]],
  ["telecabine-lisboa",[[5312,10],[3440,10],[2064,10]]],
  ["igreja-e-miradouro-da-graca",[[6560,6],[3472,6],[1220,6]]],
  ["miradouro-de-santa-luzia",[[3350,10],[2330,10],[1850,10]]],
  ["miradouro-de-sao-pedro-de-alcantara",[[3337,10],[2763,10],[2279,10]]],
  ["igreja-de-sao-domingos",[[2052,5],[1116,5]]],
  ["teatro-nacional-de-sao-carlos",[[2616,5],[244,4]]],
  ["coliseu-dos-recreios",[[7656,8],[2706,7]]],
  ["palacio-foz",[[6240,4],[2208,4]]],
  ["cinema-sao-jorge",[[1450,5],[322,5]]],
  ["tecnico-pavilhao-central",[[6015,6],[1899,4]]],
  ["mae-de-agua-das-amoreiras",[[909,3],[479,3]]],
  ["cemiterio-dos-prazeres",[[2805,8],[1669,8],[961,8]]],
  ["casino-estoril",[[3222,7],[694,5]]],
  ["boca-do-inferno",[[1644,3],[1020,3],[840,3]]],
  ["farol-da-guia",[[3899,5],[1545,5],[725,4]]],
  ["museu-condes-de-castro-guimaraes",[[4931,9],[3171,9],[1993,9]]],
  ["casa-das-historias-paula-rego",[[682,6],[190,6]]],
  ["ericeira-igreja-e-arriba",[[4488,5],[2908,5],[1448,5]]],
  ["praca-do-bocage",[[2608,12],[1438,12]]],
  ["fortaleza-de-santiago",[[3656,8],[2098,8]]],
  ["elevador-da-boca-do-vento",[[3304,6],[2300,6],[864,6]]],
  ["cordoaria-nacional",[[16501,4],[6229,4]]],
  ["central-tejo",[[10602,9],[3658,9]]],
  ["fundacao-champalimaud",[[7691,5],[2843,5]]],
  ["estacao-fluvial-sul-e-sueste",[[3670,8],[1526,7]]],
  ["pavilhao-carlos-lopes",[[1327,6],[955,6]]],
  ["aquario-vasco-da-gama",[[3781,4],[2623,4]]],
  ["palacio-marques-de-pombal-oeiras",[[4933,4],[2053,4]]],
  ["forte-de-sao-bruno",[[1576,4],[872,4]]],
  ["castelo-de-sesimbra",[[2748,4],[1610,4],[972,4]]],
  ["santuario-da-peninha",[[2588,4],[1296,4]]],
  ["museu-nacional-do-azulejo",[[6422,4],[2524,4]]],
  ["fragata-dom-fernando-ii-e-gloria",[[2650,9],[2016,9],[1232,9]]],
  ["palacio-biester",[[4670,4],[3694,4],[1382,4]]],
  ["chalet-da-condessa-d-edla",[[1333,6],[765,6],[321,6]]],
  ["estufa-fria-de-lisboa",[[18853,5],[6965,4]]],
  ["museu-do-oriente",[[6060,4],[2768,4]]],
  ["hotel-palacio-estoril",[[14624,4],[4944,4]]],
  ["casa-de-santa-maria-cascais",[[3624,6],[1976,6],[930,6]]],
  ["se-de-setubal",[[2599,5],[1535,5],[799,5]]],
  ["biblioteca-nacional-de-portugal",[[12768,4],[4402,4]]],
  ["forte-de-santo-antonio-da-barra",[[4430,10],[2182,9]]],
  ["gare-maritima-de-alcantara",[[4590,3],[1876,3]]],
  ["palacio-pimenta",[[4957,4],[1577,4]]],
  ["museu-do-fado",[[2782,5],[1084,4]]],
  ["museu-militar-de-lisboa",[[8158,5],[3876,4]]],
  ["museu-da-marioneta",[[4882,4],[876,4]]],
  ["museu-do-aljube",[[2122,4],[1242,4],[362,4]]],
  ["igreja-da-madalena-lisboa",[[2001,5],[1249,5],[577,5]]],
  ["igreja-de-sao-nicolau-lisboa",[[1664,4],[534,4]]],
  ["museu-nacional-de-etnologia",[[8544,4],[2674,3]]],
  ["museu-nacional-do-traje",[[4383,5],[1565,4]]],
  ["mercado-de-campo-de-ourique",[[6350,7],[2458,7]]],
  ["museu-da-carris-nucleo-ii",[[3323,4],[1087,4]]],
  ["convento-do-beato",[[6081,4],[2073,4],[619,4]]],
  ["museu-do-neo-realismo",[[1194,4],[538,4]]],
  ["igreja-de-benfica",[[1871,6],[765,6]]],
  ["sinagoga-shaare-tikva",[[3102,5],[1718,5],[864,5]]],
  ["farol-do-cabo-raso",[[1688,5],[1126,5],[444,4]]],
  ["convento-da-arrabida",[[3002,8],[1370,7],[770,5]]],
  ["convento-velho-da-arrabida",[[1256,9],[1160,9],[1016,7]]],
  ["portinho-da-arrabida",[[2500,10],[724,10],[520,7]]],
  ["palacio-das-necessidades",[[8195,5],[4195,5],[1677,5]]],
  ["mesquita-central-de-lisboa",[[10158,9],[5641,9],[2258,9]]],
  ["mosteiro-de-odivelas",[[16040,5],[7736,5],[2844,5]]],
  ["museu-nacional-de-historia-natural-e-da-ciencia",[[5024,4],[2360,4],[628,4]]],
  ["palacio-do-grilo",[[3434,4],[1866,4],[710,4]]],
  ["gare-maritima-da-rocha-do-conde-de-obidos",[[3703,4],[2239,4],[1207,4]]],
  ["teatro-da-trindade",[[3399,4],[2051,4],[911,4]]],
  ["torre-sao-rafael",[[16196,4],[7922,4],[2238,4]]],
  ["torre-sao-gabriel",[[16196,4],[7922,4],[2238,4]]],
  ["armazens-do-chiado",[[13631,4],[8287,4],[1777,4]]],
  ["arquivo-nacional-da-torre-do-tombo",[[3479,3],[1967,3],[1455,3]]],
  ["torre-vts-de-alges",[[702,4],[682,4],[322,3]]],
  ["restaurante-panoramico-de-monsanto",[[2731,4],[2251,4],[1291,4]]],
  ["torre-de-monsanto",[[8217,4],[3433,4],[857,4]]],
  ["pacos-do-concelho-de-sintra",[[4054,4],[2454,4],[1254,4]]],
  ["planetario-de-marinha",[[1450,4],[702,4],[534,4]]],
  ["chalet-barros",[[8280,4],[4816,4],[2716,4]]],
  ["casino-lisboa",[[5913,4],[3281,4],[1041,4]]],
  ["igreja-da-memoria",[[5077,5],[3009,5],[1703,5]]],
  ["infinity",[[13311,4],[7631,4],[1959,4]]],
  ["sheraton-lisboa-hotel-spa",[[13469,4],[5413,4],[1277,4]]],
  ["torre-da-galp",[[2520,6],[2184,6],[696,6]]],
  ["fpm41",[[12898,4],[3826,4],[820,4]]],
  ["monumental",[[11762,4],[4694,4],[922,4]]],
  ["atrium-saldanha",[[13242,4],[6410,4],[2258,4]]],
  ["palacio-seixas",[[4388,7],[2392,7],[1236,7]]],
  ["vila-sassetti",[[3286,4],[2018,4],[1094,4]]],
  ["fabrica-das-palavras",[[1440,4],[672,4],[412,4]]],
  ["estacao-ferroviaria-de-sintra",[[4897,8],[3177,8],[1401,5]]],
  ["cineteatro-capitolio",[[1700,6],[1040,6],[656,6]]],
  ["praca-de-toiros-palha-blanco",[[9985,4],[5957,4],[1925,4]]],
]);

test('wall survey and projected geometry cover the complete Lisbon registry', { skip: !hasTiles }, () => {
  const world=createWorld(tileReader('data/tiles-v10'));
  const report=auditLisbon(world);
  assert.deepEqual(report.map(r=>r.id),LANDMARKS.map(r=>r.id));
  const rawHeightExceptions=[];
  for(const entry of report) {
    for(const [tier,level] of entry.levels.entries()) {
      const limit=emberLimit(entry.id,tier) ?? round29Limit(entry.id,tier) ?? round28Limit(entry.id,tier) ?? currentPolishLimit(entry.id,tier) ??
        polishLimit(entry.id,tier) ?? budgets.get(entry.id)?.[tier];
      assert.ok(level.triangles<=limit[0] && level.draws<=limit[1], [entry.id,tier,level.triangles,level.draws,limit].join(' '));
      assert.equal(level.slivers.length,0,entry.id+' stretched triangles');
      assert.deepEqual(level.unreviewedWalls,[],entry.id+' unreviewed wall terrain candidates');
      if(!level.aboveRegistered) continue;
      const record=LANDMARKS.find(r=>r.id===entry.id);
      const [x,y,z]=level.peak,frame=terrainFrame(world,record);
      assert.ok(y-frame.ground(x,z)<=record.heightM+1,entry.id+' elevated peak');
      if(tier===0) rawHeightExceptions.push(entry.id);
    }
    assert.deepEqual(entry.footingProblems,[],entry.id+' ground fit');
  }
  assert.deepEqual(rawHeightExceptions.sort(),[
    'convento-da-arrabida','estufa-fria-de-lisboa','portinho-da-arrabida','quinta-da-regaleira',
  ]);
  assert.ok(report.reduce((sum,r)=>sum+r.footingSpans,0)>1000);
  assert.ok(report.reduce((sum,r)=>sum+r.levels[0].facadeSegments,0)>1000);
});

test('the Sesimbra wall follows the open way and keeps its gate gap', { skip: !hasTiles }, () => {
  const id='castelo-de-sesimbra',r=LANDMARKS.find(r=>r.id===id);
  const world=createWorld(tileReader('data/tiles-v10')), frame=terrainFrame(world,r);
  const ring=SURVEYS.get(id).find(p=>p.id===139772291).points[0];
  const mid=ring[0].map((x,i)=>(x+ring.at(-1)[i])/2), spans=[];
  const root=createLandmark(id,{THREE,groundZ:frame.base,settings:{quality:'high'},wallAudit:s=>{
    if(s.source===139772291) spans.push(s);
  }});
  try {
    assert.ok(spans.length>=2*(ring.length-1));
    for(const {a,b} of spans) {
      const dx=b[0]-a[0],dz=b[2]-a[2];
      const t=Math.max(0,Math.min(1,((mid[0]-a[0])*dx+(mid[1]-a[2])*dz)/(dx*dx+dz*dz||1)));
      assert.ok(Math.hypot(a[0]+t*dx-mid[0],a[2]+t*dz-mid[1])>2,'wall across mapped opening');
    }
    const heights=spans.flatMap(({a,b})=>[a[1],b[1]]);
    assert.ok(Math.max(...heights)-Math.min(...heights)>20,'terraced hillside');
  } finally { disposeLandmark(root); }
});

test('terrain section separates rising, buried and bridging footings', () => {
  const frame={position:(x,z)=>[x,z],ground:x=>x<=4 ? 3-2*x : -5+2*(x-4)};
  const result=footingRange(frame,{a:[0,0,0],b:[8,0,0]});
  assert.deepEqual(result,{low:-3,high:5,interior:5});
});

test('a late segmented frontage keeps both faces of its portal', () => {
  const g={geographicElevation:true,landmarkId:'panteao-nacional',surfaces:new Map()};
  const plan={id:9253917,points:[[[0,0],[0,2],[4,2],[4,0]]]};
  frontage(g,plan,[0,1],face=>face.rect('lioz',.5,3,1,3));
  assert.equal(g.surfaces.get('lioz').positions.length,36);
});

test('Mafra courtyard walls extend to the surveyed local grade', () => {
  const marks=[];
  const g={geographicElevation:true,landmarkId:'palacio-de-mafra',surfaces:new Map(),wallAudit:span=>marks.push(span)};
  const plan=SURVEYS.get(g.landmarkId).find(p=>p.id===-2124974);
  walls(g,plan,face=>face.rect('lioz',0,face.w,0,22));
  assert.ok(plan.points.slice(1).some(ring=>ring.some(([x,z])=>
    marks.some(({a,b})=>[a,b].some(([u,y,v])=>Math.hypot(u-x,v-z)<.001 && y<-2)))));
});

test('Santa Apolónia train shed retains a grounded silver plinth', () => {
  const marks=[];
  const root=createLandmark('estacao-de-santa-apolonia',{
    THREE,geographicElevation:true,settings:{quality:'high'},wallAudit:span=>marks.push(span),
  });
  try {
    const shed=marks.filter(span=>span.source===236583783);
    assert.ok(shed.length>0);
    assert.ok(shed.some(({a,b})=>Math.min(a[1],b[1]) < -4));
    assert.ok(shed.every(({topA,topB})=>topA===topB && topA>=.51 && topA<=8.42));
  } finally { disposeLandmark(root); }
});

test('São Jorge gate, low tower and narrow masonry range use local elevations', () => {
  const marks=[];
  const root=createLandmark('castelo-de-sao-jorge',{
    THREE,geographicElevation:true,settings:{quality:'high'},wallAudit:span=>marks.push(span),
  });
  try {
    const tops=id=>marks.filter(mark=>mark.source===id).flatMap(mark=>[mark.topA,mark.topB]);
    const gate=tops(-19072287), tower=tops(591833135), range=tops(-19072295);
    assert.ok(gate.length && Math.max(...gate)< -3,'gateway retains a local arch height');
    assert.ok(tower.length && Math.max(...tower)< -17,'lower tower follows the lower wall');
    assert.ok(range.length && Math.min(...range)< -19 && Math.max(...range)>9,'coping follows the mapped slope');
  } finally { disposeLandmark(root); }
});
