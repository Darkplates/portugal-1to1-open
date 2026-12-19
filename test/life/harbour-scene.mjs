import { mkdirSync,writeFileSync } from 'node:fs';
import { streetCapture } from './traffic-scene.mjs';
import { THREE } from './three.mjs';
import { encodePng } from '../../tools/qa/png.mjs';
import { createInfrastructure } from '../../client/infrastructure/plugin.js';
import { madeiraHarbour } from '../../client/landmarks/ilhas/madeira-harbour.js';
import { harbour } from '../../client/landmarks/ilhas/madeira-survey.js';
import { Mesh } from '../../client/props/mesh.js';
import views from '../../tools/qa/cameras/polish-w358-r6.json' with {type:'json'};

// Let infrastructure apply its own distance, draw and triangle limits.
function surrounding(ctx,draw,matrixPose) {
  const {player,origin}=ctx;
  const scene=new THREE.Group(),plugin=createInfrastructure();
  const T={...THREE,InstancedMesh:class extends THREE.InstancedMesh{
    constructor(g,m,n){
      super(g,m,n);
      this.count=n;
      this.position={set:(...p)=>{this.offset=p;}};
    }
  }};
  plugin.init({THREE:T,scene});
  try {
    plugin.update(0,{origin,player,settings:ctx.settings});
    for(const mesh of scene.children) {
      if(!mesh.offset)continue;
      const name=mesh.name.split('.')[1].split('-')[0];
      for(let i=0;i<mesh.count;i++) {
        const pose=matrixPose(mesh.instanceMatrix.array,16*i,mesh.offset);
        const [e,n]=origin.absolute(...pose);
        const d=Math.round(Math.hypot(e-player.e,n-player.n));
        if(d>360)continue;
        draw({name,geometry:mesh.geometry,pose,d,parked:true});
      }
    }
  } finally { plugin.dispose(); }

  // The bay has an exclusive landmark-owned fleet. Exercise the actual
  // slipway and xavelha builder, including all of its coloured hull panels.
  const [e,n]=harbour.anchor;
  if(player.zone!==1 || Math.hypot(player.e-e,player.n-n)>300)return;
  const colours={white:0xf8f2e3,blue:0x2999ff,red:0xe63a2b,yellow:0xf4bc24,basalt:0x4b4945,slipway:0x83786c};
  const pieces=[];
  const pose=origin.local(e,n,0);
  pose.transform=[0,0,1];
  function box(material,x,y,z,w,h,d,yaw=0) {
    const mesh=new Mesh();
    mesh.box(0,-h/2,0,w,h,d,colours[material]);
    const p=origin.local(e+x,n-z,y);
    p.transform=[yaw,0,1];
    draw({pose:p,geometry:mesh.toGeometry(THREE)});
  }
  madeiraHarbour({THREE,mesh(material,geometry){
    const piece={material,geometry};
    pieces.push(piece);
    return piece;
  },box,beam(material,a,b,w,h){
    const [x,y,z]=a.map((v,i)=>(v+b[i])/2);
    box(material,x,y,z,w,h,Math.hypot(a[0]-b[0],a[2]-b[2]),Math.atan2(b[0]-a[0],b[2]-a[2]));
  }},null,null,0);
  for(const piece of pieces){
    const v=piece.geometry.attributes.position.array;
    const d=Math.round(Math.hypot(e+v[0]-player.e,n-v[2]-player.n));
    draw({name:piece.name?.includes('xavelha')?'xavelha':undefined,
      geometry:piece.geometry,pose,flat:colours[piece.material],d,parked:true});
  }
}

export const harbourCapture=(view,reverse=false)=>streetCapture(view,reverse,surrounding);
export function expected(view) {
  if(view.name.endsWith('airport'))return ['jet','wide','prop'];
  if(view.name.endsWith('taxi'))return ['apronProp'];
  if(view.name.endsWith('leisure'))return ['marinaCruiser'];
  return [{'gaia-moored':'mooredRabelo','gaia-quay':'mooredRabelo','camara-de-lobos':'xavelha','rabo-de-peixe':'bote',
    'nazare-xavegas':'xavega'}[view.name]??'seiner'];
}
if(import.meta.main)for(const view of views) {
  const names=process.argv.slice(2).filter(s=>!s.startsWith('--'));
  if(names.length && !names.includes(view.name))continue;
  const {subjects,rgba}=await harbourCapture(view);
  const hits=subjects.filter(v=>expected(view).includes(v.name));
  console.log(view.name,hits.length,JSON.stringify(hits.slice(0,2)));
  if(process.argv.includes('--png')){
    const dir=new URL('r6/',import.meta.url);
    mkdirSync(dir,{recursive:true});
    writeFileSync(new URL(view.name+'.png',dir),encodePng({width:1280,height:720,rgba}));
  }
}
