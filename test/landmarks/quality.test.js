import {createHash} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createLandmark,prepareLandmarkLevels,disposeLandmark} from '../../client/landmarks/models.js';
import poses from '../../tools/qa/cameras/polish-w341-r13.json' with {type:'json'};
import round17 from '../../tools/qa/cameras/polish-w341-r17.json' with {type:'json'};
import round16 from '../../tools/qa/cameras/polish-w341-r16.json' with {type:'json'};
import round15 from '../../tools/qa/cameras/polish-w341-r15.json' with {type:'json'};
import round14 from '../../tools/qa/cameras/polish-w341-r14.json' with {type:'json'};
import {views} from './icon-pixels.mjs';
import {adapter,meshStats,bounds3,partsFor} from './elevations.mjs';
import {raster} from './landmark-raster.mjs';

const cameras=views([...poses,...round14,...round15,...round16,...round17.slice(0,6)]);
const targets=[
  ['casa-da-musica',18,6],['castelo-de-guimaraes',14,3],['torre-vasco-da-gama',73,9],
  ['se-de-lisboa',18,15],['se-do-porto',19,30],['mosteiro-dos-jeronimos',20,48],
  ['arco-da-rua-augusta',15,14],['monumento-a-luis-de-camoes',6,12],
  ['padrao-dos-descobrimentos',25,12],['cristo-rei',60,36],
  ['aqueduto-das-aguas-livres',72,6],['basilica-do-bom-jesus',16,23],
  ['farol-do-cabo-de-sao-vicente',12,26],['ponte-vasco-da-gama',68,3],
  ['ponte-da-arrabida',46,2],['convento-de-cristo',11,69],
  ['bom-jesus-do-monte',0,10],['basilica-de-fatima',21,48],
  ['templo-romano-de-evora',6,20],['castelo-dos-mouros',3,31],
  ['ponte-dom-luis-i',33,3],['ponte-25-de-abril',83,4],
  ['convento-de-cristo-charola',12,20],['elevador-de-santa-justa',23,9],
  ['torre-da-universidade-de-coimbra',20,18],['torre-dos-clerigos',43,19],
];

// Pre-pass local bounds, rounded to centimetres, including the foundations.
const envelopes={
  'torre-da-universidade-de-coimbra':[-4.11,-4.11,4.11,4.11,-.55,33.41],
  'torre-dos-clerigos':[-5.47,-5.47,5.47,5.47,0,75.6],
  'templo-romano-de-evora':[-7.6,-12.55,7.6,12.55,0,11.5],
  'castelo-dos-mouros':[-69.2,-57.76,91.66,66.55,-25.57,17.68],
  'ponte-dom-luis-i':[-203.95,-7,207.55,7,0,63.8],
  'ponte-25-de-abril':[-1138.5,-26.6,1138.5,26.6,0,190.47],
  'convento-de-cristo-charola':[-13.12,-12.82,12.82,12.82,-.4,25.49],
  'elevador-de-santa-justa':[-26.04,-4.1,4.75,4.1,0,45],
  'farol-do-cabo-de-sao-vicente':[-39.76,-42.76,11.82,15.87,-.65,28],
  'ponte-vasco-da-gama':[-418.8,-20.2,418.8,20.2,0,150],
  'ponte-da-arrabida':[-249.33,-14,249.33,14,0,72],
  'convento-de-cristo':[-139.3,-48.12,79.82,73.59,-11.6,23.65],
  'bom-jesus-do-monte':[-12.5,-177.99,12.5,174.74,-68.75,53],
  'basilica-de-fatima':[-92.89,-36.7,96.01,557.71,-9.7,63.4],
  'arco-da-rua-augusta':[-12.5,-5.1,12.5,6.02,0,30],
  'monumento-a-luis-de-camoes':[-4.43,-4.43,4.43,4.43,0,11],
  'padrao-dos-descobrimentos':[-10,-23,10,23,0,56],
  'cristo-rei':[-14,-12.59,14,15.01,-4.34,110],
  'aqueduto-das-aguas-livres':[-453.11,-59.53,460.79,59.95,33.49,102.85],
  'basilica-do-bom-jesus':[-17.02,-30.83,17.30,27.96,-6.35,37.05],
};
test('national quality cameras use absolute heights and three exact slant ranges',()=>{
  assert.deepEqual(cameras.map(v=>v.camera.name),targets.flatMap(([id])=>[20,80,300].map(m=>id+'-'+m+'m')));
});

const limitsBySite = {
  'torre-da-universidade-de-coimbra':[9000,5600,2500],
  'torre-dos-clerigos':[12667,8000,4800],
  'templo-romano-de-evora':[19000,9000,3200],
  'castelo-dos-mouros':[30000,9000,2500],
  'ponte-dom-luis-i':[40000,23000,16000],
  'ponte-25-de-abril':[45000,38000,27000],
  'convento-de-cristo-charola':[13000,6500,3500],
  'elevador-de-santa-justa':[24000,9500,4500],
  'farol-do-cabo-de-sao-vicente':[7000,4700,3000],
  'ponte-vasco-da-gama':[12500,7600,3600],
  'ponte-da-arrabida':[14500,9100,7300],
  'convento-de-cristo':[45000,12000,3000],
  'bom-jesus-do-monte':[46000,31000,27000],
  'basilica-de-fatima':[34000,21000,6000],
};

function fingerprint(object) {
  const hash=createHash('sha256');
  object.updateMatrixWorld(true);
  object.traverse(m=>{
    if(!m.isMesh) return;
    hash.update(m.material.name);
    hash.update(JSON.stringify(m.matrixWorld.elements));
    for(const attr of [...Object.values(m.geometry.attributes),m.geometry.index,m.instanceMatrix,m.instanceColor]){
      if(attr?.array) hash.update(attr.array);
    }
  });
  return hash.digest('hex');
}

function checkReveals(object,glassName,walls,minCoordinates=24*12){
  const vertices=new Set();
  let pane;
  object.traverse(m=>{
    if(!m.isMesh)return;
    const points=m.geometry.attributes.position.array;
    if(m.name===glassName)pane=points;
    if(walls.includes(m.name))for(let i=0;i<points.length;i+=3){
      vertices.add(points.subarray(i,i+3).join());
    }
  });
  assert.ok(pane?.length>=minCoordinates);
  for(let i=0;i<pane.length;i+=3)assert.ok(vertices.has(pane.subarray(i,i+3).join()),glassName);
}

for(const [id,limits] of Object.entries(limitsBySite)) test(id+' preserves deterministic geometry within all three budgets',()=>{
  const make=()=>prepareLandmarkLevels(createLandmark(id,{THREE:adapter,settings:{quality:'high'}}));
  const root=make(), repeat=make();
  try {
    let previous=Infinity;
    for(const [tier,{object}] of root.levels.entries()){
      const {triangles}=meshStats(object);
      assert.ok(triangles<=limits[tier] && triangles<previous);
      previous=triangles;
      assert.equal(fingerprint(object),fingerprint(repeat.levels[tier].object));
      if(id==='torre-da-universidade-de-coimbra' && tier<2)checkReveals(object,'Coimbra inset windows',['Coimbra shaft reveals'],12*3*(tier?7:11));
      if(id==='torre-dos-clerigos')checkReveals(object,'Clerigos deep windows',['Clerigos returned arches'],12*3*([10,6,4][tier]+3));
      if(id==='convento-de-cristo-charola')checkReveals(object,'Deep drum lancets',['charola wall'],8*3*([10,6,4][tier]+3));
      if(id==='castelo-dos-mouros' && !tier)checkReveals(object,'Tower loop backs',['royal','keep','towerA','towerB','towerC'],12);
      if(id==='farol-do-cabo-de-sao-vicente')checkReveals(object,'Recessed station glazing',['Station walls and reveals']);
      if(id==='basilica-de-fatima')checkReveals(object,'Chapel stained glass',['nave','chapelNorth','chapelSouth']);
    }
  } finally { disposeLandmark(root); disposeLandmark(repeat); }
});

function silhouette(root,h,d) {
  const image=raster(root,{yaw:0,h,pitch:0},0,0,d,0);
  return Uint8Array.from({length:image.length/3},(_,i)=>
    Number(image[i*3]!==192 || image[i*3+1]!==217 || image[i*3+2]!==235));
}

for(const [id,h,draws] of targets) test(id+' keeps a single continuous silhouette at both LOD switches',t=>{
  const root=prepareLandmarkLevels(createLandmark(id,{THREE:adapter,settings:{quality:'high'}}));
  const camera=new adapter.Object3D();
  camera.zoom=1;
  root.updateMatrixWorld(true);
  function move(distance,tier){
    camera.position.set(0,0,distance);
    camera.updateMatrixWorld(true);
    root.update(camera);
    assert.equal(root.getCurrentLevel(),tier);
    assert.equal(root.levels.filter(l=>l.object.visible).length,1);
    assert.ok(meshStats(root.levels[tier].object).draws<=draws);
  }
  try {
    if(envelopes[id]){
      const {minX,minY,maxX,maxY,bottom,top}=bounds3(partsFor(root.levels[0].object,false));
      assert.deepEqual([minX,minY,maxX,maxY,bottom,top].map(v=>+v.toFixed(2)),envelopes[id]);
    }
    let previous;
    for (const [level,{object}] of root.levels.entries()) {
      const shades=new Map();
      object.traverse(mesh=>{
        if(!mesh.instanceColor)return;
        const colours=mesh.instanceColor.array;
        if(id==='ponte-25-de-abril') assert.equal(mesh.material.name,'landmark.concrete');
        const minimum=id==='ponte-25-de-abril'?.49:.61;
        assert.ok(colours.every(c=>c>=minimum && c<=1));
        for(let i=0;i<mesh.count;i++){
          const key=mesh.material.name+':'+mesh.instanceMatrix.array.subarray(i*16,i*16+16).join(',');
          shades.set(key,colours.subarray(i*3,i*3+3).join(','));
        }
      });
      if(id==='aqueduto-das-aguas-livres' && level===2) {
        // The remote aqueduct consists exclusively of indexed surfaces.
        assert.equal(shades.size,0);
        continue;
      }
      assert.ok(new Set(shades.values()).size>1);
      if(previous){
        const shared=[...shades.keys()].filter(k=>previous.has(k));
        assert.ok(shared.length>0);
        for(const key of shared)assert.equal(shades.get(key),previous.get(key));
      }
      previous=shades;
    }
    for (const i of [1,2]) {
      const d=root.levels[i].distance;
      move(d-1,i-1);
      const a=silhouette(root,h,d);
      move(d+1,i);
      const b=silhouette(root,h,d);
      let common=0,union=0;
      for(let j=0;j<a.length;j++) {
        common+=a[j]&b[j];
        union+=a[j]|b[j];
      }
      t.diagnostic(d+' m overlap '+(common/union).toFixed(4));
      assert.ok(union>0 && common/union>.94);
      move(d-1,i);
      move(.89*d,i-1);
      assert.deepEqual(silhouette(root,h,d),a);
    }
  } finally { disposeLandmark(root); }
});
