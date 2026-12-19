import { sampleTerrain } from '../engine/collision.js';

// Local X runs along the crossarms. All six suspension points follow the
// tower orientation, including at a change of heading between spans.
const arms=[27,34,41];
const reach=7.6, drop=2.6;
const steel=0x5f6b70, light=0xb3bab8, ceramic=0x265758;

export function gridModel(kind){
  const positions=[], colors=[], indices=[];
  function ring(color,points){
    const first=positions.length/3;
    for(const p of points){
      positions.push(...p);
      for(const shift of [16,8,0])colors.push(((color>>shift&255)/255)**2.2);
    }
    return first;
  }
  function join(a,b){
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      indices.push(a+i,a+j,b+j,a+i,b+j,b+i);
    }
  }
  function cap(a,b){
    indices.push(a,a+2,a+1,a,a+3,a+2,b,b+1,b+2,b,b+2,b+3);
  }
  const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
  function beam(a,b,r,color=steel){
    const [x,y,z]=b.map((v,i)=>v-a[i]);
    const len=Math.hypot(x,y,z), horizontal=Math.hypot(x,z);
    const u=horizontal?[z/horizontal,0,-x/horizontal]:[1,0,0];
    const v=[y*u[2]/len,(z*u[0]-x*u[2])/len,-y*u[0]/len];
    const end=p=>ring(color,corners.map(([s,t])=>p.map((w,i)=>w+r*(s*u[i]+t*v[i]))));
    const start=end(a), finish=end(b);
    join(start,finish);
    cap(start,finish);
  }
  if(kind==='wire'){
    // Unit span and unit midspan sag. The instance matrix restores metres.
    const a=4, sag=t=>a*(Math.cosh((t-.5)/a)-Math.cosh(.5/a));
    const depth=-sag(.5);
    let last;
    for(let i=0;i<=12;i++){
      const t=i/12;
      const next=ring(0x28343b,corners.map(([x,y])=>[x*.115,sag(t)/depth+y*.021,t]));
      if(i)join(last,next);
      last=next;
    }
    cap(0,last);
  }else{
    const near=kind==='tower';
    const levels=near?[-3,5,12,19,26,34,42]:[-3,12,26,42];
    const point=(i,h)=>corners[i].map(s=>s*(1.04+Math.max(0,26-h)*.115));
    const leg=(i,h)=>{const [x,z]=point(i,h);return [x,h,z];};
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      for(let k=1;k<levels.length;k++){
        const lo=levels[k-1],hi=levels[k];
        beam(leg(i,lo),leg(i,hi),near?.19:.32);
        beam(leg(i,lo),leg(j,hi),near?.11:.23,light);
        if(near)beam(leg(j,lo),leg(i,hi),.105);
        if(near||k===levels.length-1)beam(leg(i,hi),leg(j,hi),.14);
      }
    }
    for(const y of arms){
      beam([-8,y,0],[8,y,0],.28);
      for(const sign of [-1,1]){
        const x=sign*reach;
        const foot=1.04+Math.max(0,29-y)*.115;
        beam([sign*foot,y-3,foot],[x,y,0],.19,light);
        if(near)beam([sign*foot,y-3,-foot],[x,y,0],.19,light);
        beam([x,y,0],[x,y-drop,0],.23,ceramic);
        if(near)for(const d of [.7,1.4,2.1])beam([x,y-d,0],[x,y-d-.23,0],.42,ceramic);
      }
    }
  }
  return {positions,colors,indices};
}

// Ground coordinates along each arm are perpendicular to the route.
export function spanMatrix(a,b,side,h){
  const x=side*reach;
  const end=Math.cos(a.angle-b.angle)<0?-x:x;
  const dx=b.e-a.e+end*Math.cos(b.angle)-x*Math.cos(a.angle);
  const dz=a.n-b.n-end*Math.sin(b.angle)+x*Math.sin(a.angle);
  const length=Math.hypot(dx,dz);
  if(!(length>15 && length<=750))return null;
  const sag=Math.max(2,Math.min(11,length/32));
  return [dz/length,0,-dx/length,0, 0,sag,0,0, dx,b.base-a.base,dz,0,
    a.e+x*Math.cos(a.angle),a.base+h-drop,-a.n-x*Math.sin(a.angle),1];
}

export function createGrid({THREE:T,scene},rows){
  const index=new Map(), tiles=new Map(), batches=new Map();
  const neighbours=rows.map(()=>[]);
  rows.forEach((row,i)=>{
    for(const j of row[3]){
      neighbours[i].push(j);
      neighbours[j].push(i);
    }
  });
  const candidates=new Map(), selected=new Map(), sorted=[];
  const tower=[],distant=[],wire=[];
  const byDistance=(a,b)=>a.distance-b.distance || a.id-b.id;
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.84});
  const key=(x,y)=>x+'/'+y;
  rows.forEach(([e,n,angle,links],id)=>{
    const cell=key(Math.floor(e/8192),Math.floor(n/8192));
    if(!index.has(cell))index.set(cell,[]);
    index.get(cell).push({e,n,angle,links,id});
  });
  let dirty=true, lastE,lastN,zone;
  function submit(kind,data){
    let m=batches.get(kind);
    if(!data.length){if(m)m.visible=false;return;}
    if(!m || data.length>m.instanceMatrix.array.length){
      let geometry=m?.geometry;
      if(m){scene.remove(m);m.dispose();}
      else{
        const g=gridModel(kind);
        geometry=new T.BufferGeometry();
        geometry.setAttribute('position',new T.Float32BufferAttribute(g.positions,3));
        geometry.setAttribute('color',new T.Float32BufferAttribute(g.colors,3));
        geometry.setIndex(g.indices);
        geometry.computeVertexNormals();
      }
      m=new T.InstancedMesh(geometry,material,2**Math.ceil(Math.log2(data.length/16)));
      m.name='energy.'+kind;
      scene.add(m);
      batches.set(kind,m);
    }
    m.count=data.length/16;
    m.visible=true;
    m.instanceMatrix.array.set(data);
    m.instanceMatrix.needsUpdate=true;
    m.boundingSphere=null;
  }
  return {
    add(id,tile){
      const {originX:e,originY:n,size,terrain}=tile;
      if(tile.zone!==0||!terrain)return;
      const points=[];
      for(let x=Math.floor(e/8192);x*8192<e+size;x++)
        for(let y=Math.floor(n/8192);y*8192<n+size;y++)
          for(const s of index.get(key(x,y))??[]){
            const u=s.e-e,v=s.n-n;
            if(u>=0 && u<size && v>=0 && v<size){
              const base=sampleTerrain(terrain,size,u,v);
              if(Number.isFinite(base))points.push({...s,base,level:tile.level,distance:0});
            }
          }
      if(points.length){tiles.set(id,points);dirty=true;}
    },
    remove(id){if(tiles.delete(id))dirty=true;},
    update({player,origin}){
      if(dirty||zone!==player.zone||Math.hypot(lastE-player.e,lastN-player.n)>60){
        dirty=false;
        zone=player.zone;
        lastE=player.e;lastN=player.n;
        candidates.clear();selected.clear();
        sorted.length=tower.length=distant.length=wire.length=0;
        if(zone===0)for(const points of tiles.values())for(const s of points){
          const dx=s.e-lastE,dn=s.n-lastN;
          if(dx*dx+dn*dn>=4000000 || (candidates.get(s.id)?.level??4)<=s.level)continue;
          s.distance=dx*dx+dn*dn;
          candidates.set(s.id,s);
        }
        for(const s of candidates.values())sorted.push(s);
        sorted.sort(byDistance);
        // Dense substation approaches can have over a hundred towers in
        // range. Charge each complete six-wire span to its later endpoint.
        let remaining=30000;
        for(const a of sorted){
          let links=0;
          for(const j of neighbours[a.id])if(selected.has(j))links++;
          const near=a.distance<750*750 && tower.length<8*16;
          const cost=(near?1620:516)+600*links;
          if(cost>remaining)break;
          remaining-=cost;
          selected.set(a.id,a);
          const c=Math.cos(a.angle),s=Math.sin(a.angle);
          (near?tower:distant).push(c,0,-s,0,0,1,0,0,s,0,c,0,a.e,a.base,-a.n,1);
        }
        for(const a of selected.values()){
          for(const id of a.links){
            const b=selected.get(id);
            if(!b)continue;
            for(const h of arms)for(const side of [-1,1]){
              const matrix=spanMatrix(a,b,side,h);
              if(matrix)wire.push(...matrix);
            }
          }
        }
        submit('tower',tower);submit('distant',distant);submit('wire',wire);
      }
      for(const batch of batches.values())batch.position.set(-origin.e,0,origin.n);
    },
    dispose(){
      for(const m of batches.values()){scene.remove(m);m.geometry.dispose();m.dispose();}
      material.dispose();tiles.clear();batches.clear();
    }
  };
}
