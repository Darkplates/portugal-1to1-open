// Combine worker placements into bounded opaque instanced batches. Absolute
// inputs are translated at mesh level when the floating origin changes.
export function createCorridors(T,scene,material,geometry){
  const tiles=new Map(),meshes=new Map(),poles=new Set(),bundles=[],groups=new Map();
  let dirty=true,spacingDirty=true,lastE,lastN,zone;

  // Resolve overlapping evidence only on tile changes. Absolute ordering
  // keeps the survivor fixed as the player moves between nearby anchors.
  function spacing(){
    spacingDirty=false;
    const candidates=[],cells=new Map();
    for(const tile of tiles.values())for(const item of tile.items){
      if(item.family)candidates.push(item);
    }
    candidates.sort((a,b)=>a.e-b.e||a.n-b.n||b.height-a.height);
    for(const item of candidates){
      const {e,n,family,zone:z,angle}=item;
      const i=Math.floor(e/32),j=Math.floor(n/32);
      let clash=false;
      for(let x=i-1;x<=i&&!clash;x++)for(let y=j-1;y<=j&&!clash;y++){
        const group=cells.get(z+'/'+family+'/'+x+'/'+y);
        if(!group)continue;
        for(const other of group){
          const dx=e-other.e,dy=n-other.n;
          if(family==='platform'||family==='gantry'){
            const c=Math.cos(angle),s=Math.sin(angle);
            const along=Math.abs(dx*c+dy*s),across=Math.abs(dy*c-dx*s);
            clash=family==='platform'?along<20&&across<3.7:
              along<10&&across<(item.width+other.width)*.48&&Math.cos(angle-other.angle)>.8;
          }else clash=dx*dx+dy*dy<144;
          if(clash)break;
        }
      }
      item.hidden=clash;
      if(!clash){
        const key=z+'/'+family+'/'+i+'/'+j;
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key).push(item);
      }
    }
  }

  function instance([name,x,y,z,yaw,w,height,depth,rise,crossfall=0],key){
    const c=Math.cos(yaw),s=Math.sin(yaw);
    return {name,key,cost:geometry(name).index.count/3,
      matrix:new Float32Array([c*w,rise,-s*w,0,0,height,0,0,s*depth,crossfall,c*depth,0,x,z,-y,1])};
  }
  function compile(rows,zone){
    const items=[],access=[];
    for(const row of rows){
      const [kind,e,n,h,a,sx,,,grade]=row;
      if(kind==='access'){access.push(instance(row));continue;}
      const parts=[instance(row)];
      if(kind==='contact')for(const sign of [-1,1]){
        const x=e+sign*20*sx*Math.cos(a),y=n+sign*20*sx*Math.sin(a);
        const key=Math.round(x*10)+'/'+Math.round(y*10);
        parts.push(instance(['pole',x,y,h+sign*20*grade,a,1,1,1,0],key));
      }
      const range=kind==='mast'||kind==='waterTower'?1250:kind==='contact'?540:
        kind==='taxilight'||kind==='runlight'?320:
        kind==='buffer'||kind==='relay'||kind==='seating'?250:680;
      const item={parts,e,n,range2:range*range,d:0};
      if(['mast','platform','crossing','gantry','signgantry'].includes(kind)){
        item.family=kind==='signgantry'?'gantry':kind;
        item.zone=zone;item.angle=a;item.height=row[6];item.width=row[7]*4;
      }
      items.push(item);
    }
    if(access.length)items.push({parts:access,e:access[0].matrix[12],n:-access[0].matrix[14],range2:650**2,d:0});
    return items;
  }

  function refresh(player){
    if(spacingDirty)spacing();
    dirty=false;
    ({e:lastE,n:lastN,zone}=player);
    bundles.length=0;
    poles.clear();
    groups.clear();
    for(const tile of tiles.values()){
      if(tile.zone!==zone)continue;
      for(const item of tile.items){
        if(item.hidden)continue;
        item.d=(item.e-lastE)**2+(item.n-lastN)**2;
        if(item.d<=item.range2)bundles.push(item);
      }
    }
    bundles.sort((a,b)=>a.d-b.d||a.e-b.e||a.n-b.n);
    let remaining=24000;
    for(const {parts} of bundles){
      let cost=0,needsPole=false;
      for(const part of parts){
        if(part.key&&poles.has(part.key))continue;
        cost+=part.cost;
        if(part.key)needsPole=true;
      }
      if(cost>remaining)continue;
      const newKinds=Number(!groups.has(parts[0].name))+Number(needsPole&&!groups.has('pole'));
      if(groups.size+newKinds>8)continue;
      remaining-=cost;
      for(const {name,key,matrix} of parts){
        if(key&&poles.has(key))continue;
        if(key)poles.add(key);
        if(!groups.has(name))groups.set(name,[]);
        groups.get(name).push(matrix);
      }
    }
    for(const [name,m] of meshes)m.visible=groups.has(name);
    for(const [name,data] of groups){
      let m=meshes.get(name);
      if(!m||m.instanceMatrix.array.length<data.length*16){
        if(m){scene.remove(m);m.dispose();}
        m=new T.InstancedMesh(geometry(name),material,2**Math.ceil(Math.log2(data.length)));
        m.name='infrastructure.'+name;
        meshes.set(name,m);
        scene.add(m);
      }
      m.visible=true;
      m.count=data.length;
      for(let i=0;i<data.length;i++)m.instanceMatrix.array.set(data[i],16*i);
      m.instanceMatrix.needsUpdate=true;
      m.boundingSphere=null;
    }
  }
  return {
    add(key,tile){
      const rows=tile.plugins?.infrastructure;
      if(rows?.length){tiles.set(key,{zone:tile.zone,items:compile(rows,tile.zone)});dirty=spacingDirty=true;}
    },
    remove(key){if(tiles.delete(key))dirty=spacingDirty=true;},
    update(player,origin){
      if(dirty||zone!==player.zone||(player.e-lastE)**2+(player.n-lastN)**2>1600)refresh(player);
      for(const m of meshes.values())m.position.set(-origin.e,0,origin.n);
    },
    dispose(){
      for(const m of meshes.values()){scene.remove(m);m.dispose();}
      tiles.clear();meshes.clear();poles.clear();groups.clear();bundles.length=0;
    }
  };
}
