import { arched, Face, rectangle } from './w345-faces.js';
import { mix } from './w240-masonry.js';

export function carvedDoor(f, {
  x,y,half,spring,rise,depth,tier,stone='lioz',stile=true,
}) {
  const shape=(d,base=0)=>arched(x,y+base,half-d,spring-base,rise-d,tier ? 6 : 12);
  const lip=Math.min(.16,half*.13), inner=lip+.093;
  const layers=[[shape(0),0],[shape(lip,.026),.136,stone]];
  if(!tier) layers.push([shape(inner,.055),.254,stone]);
  layers.push([shape(tier ? lip : inner,tier ? .026 : .055),depth,stone]);
  f.opening(layers,'dark');
  if(stile && !tier) {
    f.bar(stone,x-.047,y+.057,.094,spring+rise-inner-.069,depth,depth-.12);
  }
}

export function sash(f,x,y,width,height,tier,{
  stone='lioz', depth=.43, rail=false,
}={}) {
  const a=rectangle(x-width/2,y,width,height);
  const b=rectangle(x-width/2+.11,y+.08,width-.22,height-.18);
  f.opening([[a,0],[b,.14,stone],[b,depth,stone]],'dark');
  if(rail) {
    const w=width-.26;
    for(let i=0;i<5;i++){
      const u=x+w*((i+.5)/5-.5);
      f.bar('dark',u-.044,y+.08,.088,.83,depth,.16);
    }
    f.bar('dark',x-w/2,y+.91,w,.10,depth,.16);
  }
  if(!tier) {
    f.bar(stone,x-.051,y+.08,.102,height-.18,depth,depth-.12);
    f.bar(stone,x-width/2+.11,y+height*.56,width-.22,.095,depth,depth-.14);
  }
}

export function bellRecess(f,x,y,half,spring,rise,tier) {
  const n=tier ? 5 : 10, depth=.78;
  const arch=arched(x,y,half,spring,rise,n);
  const inner=arched(x,y+.075,half-.16,spring-.075,rise-.15,n);
  f.opening([[arch,0],[inner,.14,'lioz'],[inner,depth,'lioz']],'white');
  const w=Math.min(half*.78,.72), base=y+.48;
  const bell=[[x-w,base],[x+w,base],[x+w,base+.14],[x+w*.59,base+.53],
    [x+w*.40,base+1.23],[x+w*.22,base+1.38],[x-w*.22,base+1.38],
    [x-w*.40,base+1.23],[x-w*.59,base+.53],[x-w,base+.14]];
  f.bar('dark',x-half+.17,base+1.38,2*(half-.17),.16,depth,.30);
  f.relief('dark',bell,depth,.31);
  if(!tier) f.bar('dark',x-.086,base-.17,.172,.31,depth,.34);
}

export function nicheFigure(f,x,y,half,accent,tier) {
  const depth=.30;
  const arch=arched(x,y,half,1.19,.47,tier ? 5 : 9);
  const inner=arched(x,y+.07,half-.10,1.08,.38,tier ? 5 : 9);
  f.opening([[arch,0],[inner,.105,accent],[inner,depth,accent]],'dark');
  const robe=[[x-.26,y+.16],[x+.26,y+.16],[x+.18,y+.70],[x+.21,y+.91],
    [x+.095,y+1.02],[x+.10,y+1.18],[x,y+1.24],[x-.10,y+1.18],
    [x-.095,y+1.02],[x-.21,y+.91],[x-.18,y+.70]];
  f.relief(accent,robe,depth,.14);
}

export function semedoCrown(mesh,[a,b,c,d],eave,peak,tier) {
  const p=mix(a,b,.5),q=mix(c,d,.5);
  const xyz=([x,z],h)=>[x,h,z];
  const front=new Face(mesh,a,b,eave,peak);
  const u=front.w/2;
  const outline=[[0,eave],[front.w,eave],[u,peak]];
  if(tier<2) {
    const rise=peak-eave;
    sash(front,u,eave+.42,1.45,rise*.46,tier,{stone:'ochre',depth:.30});
    for(const side of [-1,1]) {
      const knee=[[u+side*.93,eave+.34],[u+side*(u-.94),eave+.34],
        [u+side*(u-1.42),eave+.57],[u+side*1.16,eave+.57]];
      front.opening([[knee,0],[knee,.115,'ochre']],'ochre');
    }
  }
  front.finish('white',outline);
  mesh.triangle('white',xyz(c,eave),xyz(d,eave),xyz(q,peak));
  mesh.quad('tile',xyz(b,eave),xyz(c,eave),xyz(q,peak),xyz(p,peak));
  mesh.quad('tile',xyz(d,eave),xyz(a,eave),xyz(p,peak),xyz(q,peak));
}

// The lower flare and the steeper crown share their actual roof ring.
export function steppedCap(mesh,ring,base,peak,material) {
  const centre=[0,1].map(axis=>ring.reduce((sum,p)=>sum+p[axis],0)/ring.length);
  const shoulder=base+(peak-base)*.23;
  const inner=ring.map(p=>mix(p,centre,.18));
  const point=([x,z],y)=>[x,y,z];
  const tip=point(centre,peak);
  ring.forEach((p,i)=>{
    const j=(i+1)%ring.length;
    mesh.quad(material,point(p,base),point(ring[j],base),point(inner[j],shoulder),point(inner[i],shoulder));
    mesh.triangle(material,point(inner[i],shoulder),point(inner[j],shoulder),tip);
  });
}
