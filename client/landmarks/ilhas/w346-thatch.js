import { emit } from './mesh.js';

// Each end is surveyed separately. The split in one of the short edges
// is the ridge station, not an extra corner of a bounding rectangle.
export function santana(g,{parts},entry,tier) {
  g.materials.thatch.vertexColors=true;
  for (const [index,part] of parts.entries()) {
    const house=new g.constructor(g.THREE,g.materials,part.role);
    const [a,b,c,d]=part.box, yaw=part.yaw+(c-a>d-b ? Math.PI/2 : 0);
    const height=entry.heightM;
    const ends=[-1,1].map(side=>{
      const points=part.rings[0].map(([x,z])=>[
        (x-part.x)*Math.cos(yaw)-(z-part.z)*Math.sin(yaw),
        (x-part.x)*Math.sin(yaw)+(z-part.z)*Math.cos(yaw)
      ]).filter(p=>p[1]*side>0).sort((a,b)=>a[0]-b[0]);
      const l=points[0],r=points.at(-1);
      return [l,points.length===3 ? points[1] : l.map((v,k)=>(v+r[k])/2),r];
    });
    const layers=new Map();
    function point(x,y,z) {
      const along=([l,m,r],k)=>m[k]+Math.abs(x)*((x<0 ? l : r)[k]-m[k]);
      const at=k=>((1-z)*along(ends[0],k)+(1+z)*along(ends[1],k))/2;
      return [at(0),y,at(1)];
    }
    function face(key,reverse,...vertices) {
      const name=key==='wood' ? 'thatch' : key;
      if (!layers.has(name)) layers.set(name,{pos:[],uv:[],col:[]});
      const {pos,uv,col}=layers.get(name);
      const [u,v,w,q]=vertices, list=q ? [u,v,w,u,w,q] : [u,v,w];
      for(const [x,y,z] of reverse ? list.reverse() : list) {
        pos.push(...point(x,y,z));
        uv.push(z*2.7,y/1.35);
        if(name==='thatch') {
          const shade=key==='wood' ? .13 : 1-.22*Math.sin(y*5)**2;
          col.push(shade,shade,shade);
        }
      }
    }
    const limit=y=>1-y/height;
    const courses=tier===2 ? 1 : tier===1 ? 3 : [4,7,10,10][g.detail];
    for(const sign of [-1,1]) {
      // Straw courses following the slope, with dark wood at the ridge.
      for(let j=0;j<courses;j++) {
        const y=4.31*j/courses, h=4.31*(j+1)/courses;
        const x=sign*limit(y), u=sign*limit(h);
        face('thatch',sign<0,[x,y,1],[x,y,-1],[u,h,-1],[u,h,1]);
      }
      face('wood',sign<0,[sign*limit(4.31),4.31,1],[sign*limit(4.31),4.31,-1],
        [0,height,-1],[0,height,1]);
      face('white',sign<0,[sign,-.45,1],[sign,-.45,-1],[sign,0,-1],[sign,0,1]);
    }
    for (const side of [-1,1]) {
      const front=(key,...points)=>face(key,side<0,...points.map(([x,y,d=0])=>[x,y,side*(1-d)]));
      const rect=(m,l,r,y,h,d=0)=>front(m,[l,y,d],[r,y,d],[r,h,d],[l,h,d]);
      const trim=index%2 ? 'red' : 'blue';
      for(const sign of [-1,1]) {
        const left=sign<0;
        rect('white',left?-1:0,left?0:1,-.45,0);
        const outer=(y,h,start)=>{
          const l=limit(y)-.04, r=limit(h)-.04;
          front('white',[left?-l:start,y],[left?-start:l,y],[left?-start:r,h],[left?-r:start,h]);
        };
        outer(0,.63,.24);
        outer(.63,1.31,.51);
        outer(1.31,1.95,.24);
        outer(1.95,2.38,0);
        outer(2.38,2.99,.145);
        const x=sign*(limit(2.99)-.04);
        front('white',[Math.min(0,x),2.99],[Math.max(0,x),2.99],[0,4.32]);
        const i=sign*.96;
        if(left) front(trim,[-1,0],[i,0],[0,4.32],[0,height]);
        else front(trim,[i,0],[1,0],[0,height],[0,4.32]);
        const l=left?-.51:.24, r=left?-.24:.51;
        const shutter=index%2 && left ? "blue" : trim;
        if(tier) rect(shutter,l,r,.63,1.31);
        else {
          const m=(l+r)/2;
          rect(shutter,l,m-.018,.63,1.31);
          rect('wood',m-.018,m+.018,.63,1.31);
          rect(shutter,m+.018,r,.63,1.31);
        }
      }
      // Three-sided reveals return to the recessed door and loft hatch.
      const recess=(l,r,y,h,m,depth)=>{
        for(const [u,v] of [[l,Math.min(r,0)],[Math.max(l,0),r]]) {
          if(v<=u) continue;
          rect(m,u,v,y,h,depth);
          if(depth) {
            front('wood',[u,y],[v,y],[v,y,depth],[u,y,depth]);
            front('wood',[u,h,depth],[v,h,depth],[v,h],[u,h]);
          }
        }
        if(depth) {
          front('wood',[l,y],[l,y,depth],[l,h,depth],[l,h]);
          front('wood',[r,y,depth],[r,y],[r,h],[r,h,depth]);
        }
      };
      for(const s of [-1,1]) {
        rect('blue',s<0?-.24:.19,s<0?-.19:.24,0,1.95);
        rect('blue',s<0?-.19:0,s<0?0:.19,1.78,1.95);
      }
      recess(-.19,.19,0,1.78,'red',tier===2?0:.044);
      recess(-.145,.145,2.38,2.99,index%2?'blue':'red',tier?0:.033);
    }
    for(const [key,{pos,uv,col}] of layers) {
      const mesh=emit(house,key,pos,uv);
      if(col.length) mesh.geometry.setAttribute('color',new g.THREE.Float32BufferAttribute(col,3));
    }
    const object=house.finish();
    object.position.set(part.x,part.y,part.z);
    object.rotation.y=yaw;
    g.group.add(object);
  }
}
