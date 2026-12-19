import { hash32 } from '../../shared/hash.js';

export const ROOF_MAP_SIZE = 128;
export const ROOF_MAP_LAYERS = 4;
const clamp = x => Math.max(0, Math.min(1, x));
const byte = x => Math.round(clamp(x) * 255);
const srgb = x => x <= .0031308 ? 12.92*x : 1.055*x**(1/2.4)-.055;
const fract = x => x-Math.floor(x);
const smooth = (a,b,x) => {
  const t=clamp((x-a)/(b-a));
  return t*t*(3-2*t);
};

export function roofTileMaps(seed=0x74656c68) {
  const side=ROOF_MAP_SIZE;
  const data=new Uint8Array(side*side*ROOF_MAP_LAYERS*4);
  const surface=(layer,x,y) => {
    const u=((x+.5)/side)*4, v=((y+.5)/side)*4;
    const row=(Math.floor(v)+4)%4;
    const stagger=layer>=2 ? .5*(row%2) : 0;
    const column=(Math.floor(u+stagger)+4)%4;
    const s=fract(u+stagger), t=fract(v);
    const joint=smooth(.03,.15,Math.min(s,1-s));
    const course=smooth(.015,.14,t);
    const rib=layer===1 ? .5-.5*Math.cos(s*Math.PI*2) :
      layer===3 ? joint*(.85+.15*Math.sin((s+t)*Math.PI*2)) : joint;
    const height=layer===1 ? .066*rib+.019*course : layer===0 ? .032*rib+.018*course : .018*joint+.016*course;
    const variation=hash32(seed,layer,row,column)/4294967296-.5;
    const grit=.012*Math.sin(u*19*Math.PI)*Math.sin(v*17*Math.PI);
    const tone=.45+.17*rib+.24*course+.075*variation+grit;
    return [height,tone,.71+.14*(1-rib)+.10*variation];
  };
  for(let layer=0;layer<ROOF_MAP_LAYERS;layer++) for(let y=0;y<side;y++) for(let x=0;x<side;x++){
    const [h,tone,roughness]=surface(layer,x,y);
    const dx=(h-surface(layer,(x+side-1)%side,y)[0])*13;
    const dy=(h-surface(layer,x,(y+side-1)%side)[0])*13;
    data.set([byte(srgb(tone)),byte(srgb(clamp(.5-dx))),byte(srgb(clamp(.5-dy))),byte(roughness)],
      ((layer*side+y)*side+x)*4);
  }
  return data;
}

export function roofTileTexture(three) {
  if (!three.DataArrayTexture) return;
  const texture=new three.DataArrayTexture(roofTileMaps(),ROOF_MAP_SIZE,ROOF_MAP_SIZE,ROOF_MAP_LAYERS);
  texture.wrapS=texture.wrapT=three.RepeatWrapping;
  texture.magFilter=three.LinearFilter;
  texture.minFilter=three.LinearMipmapLinearFilter;
  texture.colorSpace=three.SRGBColorSpace;
  texture.generateMipmaps=true;
  texture.needsUpdate=true;
  return texture;
}
