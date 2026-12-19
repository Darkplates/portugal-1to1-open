import { visualTide } from '../ocean/waves.js';
import { sites } from './sites.js';
import { model } from './models.js';
import { equipment } from './equipment.js';
import { createCorridors } from './corridor.js';

const districts = sites.map(({z,objects}) => {
  const [,e,n] = objects[0];
  const radius = Math.max(...objects.map(([,x,y])=>Math.hypot(x-e,y-n)));
  return {z,e,n,radius,objects};
});
// Keep fixed equipment separate from the original stand and berth inventory.
for(const objects of Object.values(Object.groupBy(equipment,o=>
  [o[8],Math.floor(o[1]/2048),Math.floor(o[2]/2048)].join('/')))){
  districts.push({z:objects[0][8],e:objects[0][1],n:objects[0][2],radius:2900,objects});
}

function geometry(T, kind, variant, close) {
  const {positions,colors,indices} = model(kind,variant,close);
  const g = new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function createInfrastructure() {
  const batches = new Map(), geometries = new Map();
  const fittings = new Map();
  let scene, T, material, lastE, lastN, zone, corridors;
  const previousDetail=new WeakMap();

  function remove(mesh) {
    scene.remove(mesh);
    mesh.dispose();
  }

  function refresh(e,n) {
    lastE=e;
    lastN=n;
    const groups=new Map(),visible=[],counts=new Map();
    let triangles=0;
    function detail(item,close){
      const [kind,,,,,paint]=item;
      const variant=kind==='crane'||kind==='van'?0:kind==='stack'&&!close?paint&1:paint;
      const key=kind+'-'+variant+'-'+close;
      if(!geometries.has(key))geometries.set(key,geometry(T,kind,variant,close));
      return {key,close,cost:geometries.get(key).index.count/3};
    }
    function account({key,cost},delta){
      triangles+=cost*delta;
      const count=(counts.get(key)??0)+delta;
      if(count)counts.set(key,count);
      else counts.delete(key);
    }
    for (const site of districts) {
      if (zone!==site.z || Math.hypot(site.e-e,site.n-n)>site.radius+3600) continue;
      for (const item of site.objects) {
        const [kind,x,y] = item;
        const distance = Math.hypot(x-e,y-n);
        const vessel = kind==='ship'||kind==='tanker';
        const range = vessel||kind==='crane'?3600:kind==='van'?700:
          kind==='beacon'?900:kind==='jetway'?1100:kind==='tank'?1800:2300;
        if (distance>range) continue;
        const limit=kind==='stack'?300:kind==='tank'?325:550;
        const fixed=kind==='beacon'||kind==='jetway'||kind==='van';
        const priority=distance-(previousDetail.get(item)?20:0);
        const lod=detail(item,fixed||priority<limit);
        visible.push({item,vessel,priority,lod,fixed});
        account(lod,1);
      }
    }
    // Reduce distant detail before sacrificing any silhouettes. Preserve
    // catalogue order so movement alone does not recreate instance buffers.
    if(triangles>=30000||counts.size>12){
      const order=visible.slice().sort((a,b)=>b.priority-a.priority);
      for(const row of order){
        if(triangles<30000&&counts.size<=12)break;
        if(!row.lod.close||row.fixed)continue;
        const far=detail(row.item,false);
        if(triangles<30000&&!counts.has(far.key))continue;
        account(row.lod,-1);
        row.lod=far;
        account(far,1);
      }
      for(const row of order){
        if(triangles<30000&&counts.size<=12)break;
        account(row.lod,-1);
        row.lod=null;
      }
    }
    for(const {item,vessel,lod} of visible){
      if(!lod)continue;
      const {key,close}=lod;
      if(!groups.has(key))groups.set(key,{kind:item[0],vessel,items:[]});
      groups.get(key).items.push(item);
      previousDetail.set(item,close);
    }
    for (const [key,batch] of batches) {
      if (!groups.has(key)) {
        remove(batch.mesh);
        batches.delete(key);
      }
    }
    for (const [key,{kind,vessel,items}] of groups) {
      const previous = batches.get(key);
      if (previous && items.length===previous.items.length &&
          items.every((item,i)=>item===previous.items[i])) continue;
      if (previous) remove(previous.mesh);
      const mesh = new T.InstancedMesh(geometries.get(key),material,items.length);
      mesh.name='infrastructure.'+key;
      const [,baseE,baseN] = items[0];
      const data = mesh.instanceMatrix.array;
      items.forEach(([,x,y,a,h,,dx=0,dz=0],i)=>{
        const c=Math.cos(a), s=Math.sin(a);
        if(kind==='beacon'){dx=0;dz=0;}
        if(kind==='tank'||kind==='jetway'){
          const depth=kind==='tank'?dx:1;
          data.set([c*dx,0,-s*dx,0, 0,dz,0,0, s*depth,0,c*depth,0, x-baseE,h,baseN-y,1],16*i);
          return;
        }
        data.set([c,dx,-s,0, 0,1,0,0, s,dz,c,0, x-baseE,h,baseN-y,1],16*i);
      });
      mesh.instanceMatrix.needsUpdate=true;
      scene.add(mesh);
      batches.set(key,{mesh,baseE,baseN,vessel,items});
    }
  }

  // Life owns the timetable and visibility. Copy only its submitted transforms
  // into our own buffers so disposal never releases another plugin's resources.
  function syncFittings(kind, source) {
    let mesh=fittings.get(kind);
    if(!source?.visible || !source.count){
      if(mesh)mesh.visible=false;
      return;
    }
    const data=source.instanceMatrix.array;
    if(!mesh || mesh.instanceMatrix.array.length<data.length){
      if(mesh)remove(mesh);
      if(!geometries.has(kind))geometries.set(kind,geometry(T,kind,0,true));
      mesh=new T.InstancedMesh(geometries.get(kind),material,data.length/16);
      mesh.name='infrastructure.'+kind+'-fittings';
      mesh.frustumCulled=false;
      fittings.set(kind,mesh);
      scene.add(mesh);
    }
    mesh.visible=true;
    mesh.count=source.count;
    mesh.instanceMatrix.array.set(data.subarray(0,source.count*16));
    mesh.instanceMatrix.needsUpdate=true;
  }

  return {
    id:'infrastructure', order:51,
    init(ctx) {
      T=ctx.THREE;
      scene=ctx.scene;
      material=new T.MeshStandardMaterial({vertexColors:true,roughness:.78});
      corridors=createCorridors(T,scene,material,kind=>{
        if(!geometries.has(kind))geometries.set(kind,geometry(T,kind,0,true));
        return geometries.get(kind);
      });
    },
    onTileAdded(key,group,payload){corridors.add(key,payload);},
    onTileRemoved(key){corridors.remove(key);},
    update(dt,{origin,player,settings,services}) {
      corridors.update(player,origin);
      const fleet=services?.life?.models?.batches;
      syncFittings('ferry',fleet?.get('ferry')?.mesh);
      syncFittings('catamaran',fleet?.get('catamaran')?.mesh);
      const {e,n}=player;
      if (zone!==player.zone || lastE===undefined || Math.hypot(e-lastE,n-lastN)>40) {
        zone=player.zone;
        refresh(e,n);
      }
      if (!batches.size) return;
      const tide=visualTide(settings?.date);
      for (const {mesh,baseE,baseN,vessel} of batches.values()) {
        mesh.position.set(baseE-origin.e,vessel?tide:0,origin.n-baseN);
      }
    },
    dispose() {
      corridors?.dispose();
      for(const mesh of fittings.values())remove(mesh);
      fittings.clear();
      for (const {mesh} of batches.values()) remove(mesh);
      for (const g of geometries.values()) g.dispose();
      batches.clear();
      geometries.clear();
      material?.dispose();
      lastE=undefined;
      scene=material=T=null;
    },
  };
}

export default createInfrastructure();
