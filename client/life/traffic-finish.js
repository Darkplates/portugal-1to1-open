import { hash32 } from '../../shared/hash.js';
import { Mesh } from '../props/mesh.js';
import { linearRGB } from '../props/catalog.js';
import { streetCarGeometry } from './street-cars.js';

// Sixteen neutral slots, four accent colours. Keep the parked fleet's
// original dark green swatch and the light commercial majority.
const paints = [0xf5f4ed,0xe9ebe9,0xffffff,0xdfdfdb,0xd1d3d4,0xc0c6c9,0xb5babf,0xa9afb6,
  0x919497,0x787e85,0x5c6268,0x42484e,0x303235,0x27292d,0x1e2022,0x191b1d,
  0x275686,0x9e3034,0x204538,0x20354e];
const linear = paints.map(linearRGB);
function slot(seed,model) {
  const h=hash32(seed,358);
  return model==='van' && h%4!==0 ? h%3 : (h>>>3)%paints.length;
}
export function movingPaint(seed,model) {
  if(model==='patrol') return seed&1 ? 0x155695 : 0x166347;
  return paints[slot(seed,model)];
}
export function kerbPaint(seed,model) {
  return linear[slot(seed,model)];
}

// The smaller shell fits inside the original reservation on the road
// or kerb. Keep one stable choice through fades and origin shifts.
export function compactBody(model,seed) {
  return model==='crossover' && hash32(seed,55)%3===0 ? 'hatchback' : model;
}

export function fleetGeometry(T,model,lod,detail) {
  const patrol=model==='patrol', taxi=model.startsWith('taxi');
  const g=streetCarGeometry(T,patrol?'saloon':model,lod,detail);
  if(!taxi && !patrol) return g;
  const {position,aPaint}=g.attributes;
  if(patrol) aPaint.array.fill(0);
  if(taxi && !lod) {
    // Scale complete lettering and board triangles together above the roof.
    const v=position.array;
    // The final sign consists of one box and sixteen letter quads.
    for(let i=v.length-44*9;i<v.length;i+=3) {
      v[i]*=1.28;
      v[i+1]=1.417+(v[i+1]-1.417)*1.33;
    }
  }
  if(taxi) {
    const {color}=g.attributes;
    const source=linearRGB(model==='taxiGreen'?0x32826c:0xd9c8a9);
    const target=linearRGB(model==='taxiGreen'?0x1b9768:0xe9d2a7);
    for(let i=0;i<color.array.length;i+=3) {
      if(source.every((v,k)=>Math.abs(color.array[i+k]-v)<1e-6)) color.array.set(target,i);
    }
    return g;
  }
  const trim=new Mesh();
  trim.box(0,1.40,.07,1.06,.15,.235,0x196be8);
  for(const s of [-1,1]) trim.box(s*.897,.475,0,.076,.204,2.01,0xffffff,1);
  const extra=trim.toGeometry(T,'aPaint');
  for(const [key,a] of Object.entries(g.attributes)) {
    const b=extra.attributes[key]?.array ?? new Float32Array(trim.paint.length*a.itemSize);
    const joined=new Float32Array(a.array.length+b.length);
    joined.set(a.array);
    joined.set(b,a.array.length);
    g.setAttribute(key,new T.Float32BufferAttribute(joined,a.itemSize));
  }
  g.computeBoundingSphere();
  return g;
}
