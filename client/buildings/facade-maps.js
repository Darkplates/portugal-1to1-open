import { ARCH, MAT, STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { scale } from '../engine/quality-budgets.js';

export const FACADE_MAP_SIZE = 256;
export const FACADE_MAP_SEED = 0x6c696d65;
export const FACADE_MAP_ANISOTROPY = 4;
export const limePatch = Object.freeze({
  atlasAmplitude:.025, weatherAmplitude:.140, cellMetres:.73,
});
export const facadeMapLayers = Object.freeze([
  {name:'lime-plaster', metres:[2.6,2.6]},
  {name:'modern-render', metres:[3.6,3.0]},
  {name:'granite-ashlar', metres:[4.6,3.0]},
  {name:'limestone', metres:[2.8,2.4]},
  {name:'exposed-brick', metres:[2.16,.96]},
  {name:'concrete', metres:[3.4,2.8]},
  {name:'schist-courses', metres:[2.64,1.30]},
]);

const fract = x => x-Math.floor(x);
const clamp = (x,lo=0,hi=1) => Math.min(hi,Math.max(lo,x));
const lerp = (a,b,t) => a+(b-a)*t;
const ease = t => t*t*(3-2*t);
const smooth = (lo,hi,x) => ease(clamp((x-lo)/(hi-lo)));
const linearToSRGB = x => x<=.0031308 ? 12.92*x : 1.055*x**(1/2.4)-.055;
const byte = x => Math.round(clamp(x)*255);
const random = (seed,x,y) => hash32(seed,x,y)/4294967296;
const srgbByte=Uint8Array.from({length:256},(_,i)=>byte(linearToSRGB(i/255)));

function noise(seed,nx,ny) {
  const lattice = Float32Array.from({length:nx*ny},(_,i)=>random(seed,i%nx,Math.floor(i/nx)));
  return (u,v) => {
    const x=fract(u)*nx, y=fract(v)*ny, i=Math.floor(x), j=Math.floor(y);
    const a=nx*j, b=nx*((j+1)%ny), n=(i+1)%nx;
    const sx=ease(x-i), sy=ease(y-j);
    return lerp(lerp(lattice[a+i],lattice[a+n],sx),lerp(lattice[b+i],lattice[b+n],sx),sy);
  };
}

function trowelRelief(seed, cells) {
  const patches = Array.from({length:cells*cells}, (_, i) => {
    const angle = 2*Math.PI*random(seed,i,0);
    return [Math.cos(angle),Math.sin(angle),random(seed,i,1)-.5,
      .34+.32*random(seed,i,2),.34+.32*random(seed,i,3)];
  });
  const wrap = i => (i+cells)%cells;
  return (u,v) => {
    const x=fract(u)*cells, y=fract(v)*cells;
    const i=Math.floor(x), j=Math.floor(y);
    let relief=0;
    for (let b=j-1; b<=j+1; b++) for (let a=i-1; a<=i+1; a++) {
      const [c,s,height,px,py]=patches[wrap(b)*cells+wrap(a)];
      const dx=x-a-px, dy=y-b-py;
      const along=(c*dx+s*dy)/.74, across=(c*dy-s*dx)/.51;
      const envelope=Math.max(0,1-along*along-across*across);
      relief+=height*envelope*envelope;
    }
    return relief;
  };
}

function lime(seed) {
  const broad=trowelRelief(seed+2,8), fine=trowelRelief(seed+4,15);
  const repairs=noise(seed+3,5,6);
  return (u,v) => {
    const strokes=.88*broad(u,v)+.27*fine(u,v);
    const patch=smooth(.42,.78,repairs(u,v));
    // Fine-grain albedo is zero at all viewing distances. The wide trowel
    // strokes change the normal rather than creating bright pigment flecks.
    return [limePatch.atlasAmplitude*patch, .037*strokes, .81+.09*strokes-.020*patch];
  };
}

function render(seed, concrete) {
  const sand=noise(seed,104,97), porous=noise(seed+1,47,51), wash=noise(seed+2,14,12);
  const joins=noise(seed+3,11,13), flaw=noise(seed+4,17,14);
  return (u,v) => {
    const grain=sand(u,v)-.5, stipple=porous(u,v)-.5, batch=wash(u,v)-.5;
    const panelU=fract(u*(concrete ? 3 : 2)), panelV=fract(v*(concrete ? 2 : 1));
    const edge=Math.min(panelU,1-panelU,panelV,1-panelV);
    const seam=(1-smooth(.002,.010,edge))*(.67+.33*joins(u,v));
    const holes=smooth(.75,.95,porous(u,v))*smooth(.43,.64,flaw(u,v));
    if (!concrete) return [
      .12*grain+.075*stipple+.026*batch-.115*seam-.018*holes,
      .0010*grain+.0011*stipple-.0022*seam-.0004*holes,
      .73+.07*stipple+.09*grain+.11*seam];
    const tone = .24*grain+.38*stipple+.25*batch;
    return [tone-.19*seam-.15*holes,
      .0015*grain+.0025*stipple+.0016*batch-.003*seam-.0021*holes,
      .79+.16*stipple+.14*grain+.11*seam];
  };
}

function limestone(seed) {
  const grains=noise(seed,84,79), pores=noise(seed+1,37,35), clouds=noise(seed+2,9,7), seams=noise(seed+3,8,11);
  return (u,v) => {
    const dust=grains(u,v)-.5, body=clouds(u,v)-.5;
    const veinField=seams(u+v,v)+.14*clouds(u,v);
    const vein=(1-smooth(.012,.065,Math.abs(veinField-.54)))*smooth(.20,.64,clouds(u,v));
    return [.22*dust+.27*body+.11*vein-.07*pores(u,v),.0014*dust+.0019*body-.0007*vein,
      .72+.11*dust+.13*body-.065*vein];
  };
}

function masonry(seed,columns,rows,type) {
  const fine=noise(seed,100,95), mineral=noise(seed+1,67,61), pits=noise(seed+2,41,38);
  const warp=noise(seed+3,13,16), weather=noise(seed+4,9,21), chips=noise(seed+5,37,40);
  const granite=type==='granite', schist=type==='schist';
  const crystals=granite && noise(seed+7,211,197);
  const bonds=Array.from({length:rows},(_,j)=>Array.from({length:columns},(_,i)=>random(seed+6,i,j)));
  const column = i => (i%columns+columns)%columns;
  return (u,v) => {
    const rock=fine(u,v)-.5, mica=mineral(u,v)-.5;
    const cleft=schist ? .37 : .09;
    const yy=v*rows+(granite ? .026*(pits(u,v)-.5) : cleft*(warp(u,v)-.5));
    const course=Math.floor(yy), row=(course%rows+rows)%rows;
    const skew=granite ? .048*(chips(u,v)-.5) : (schist ? .30 : .12)*(weather(u,v)-.5);
    const xx=u*columns+(row%2)*.5+(bonds[row][0]-.5)*.37+skew;
    const x=Math.floor(xx), f=fract(xx), bond=bonds[row];
    const naturalWidth=granite ? .36 : schist ? .28 : .09;
    const left=naturalWidth*(bond[column(x)]-.5), right=1+naturalWidth*(bond[column(x+1)]-.5);
    const col=column(x+(f<left ? -1 : f>right ? 1 : 0));
    const edgeX=Math.min(Math.abs(f-left),Math.abs(right-f)), edgeY=Math.min(fract(yy),1-fract(yy));
    const chip=smooth(.53,.86,chips(u,v))*smooth(.35,.73,pits(u,v));
    const jointWidth=granite ? .033 : .055;
    const bevel=(granite ? .036 : .031)+.075*chip;
    const face=smooth(jointWidth,jointWidth+bevel,Math.min(edgeX*1.6,edgeY));
    const bed=bonds[row][col]-.5;
    if (crystals) {
      // Dressed granite is flat within a block. Only centimetre-scale
      // crystals and occasional discrete spots interrupt the block tone.
      // Keep structural relief in the chipped arrises, not the stone face.
      const grain=crystals(u,v);
      const salt=smooth(.56,.93,grain), pepper=smooth(.56,.93,1-grain);
      const speckle=.115*salt-.125*pepper;
      const spot=.046*smooth(.76,.94,pits(u,v))*smooth(.69,.85,chips(u,v));
      const stone=.54*bed+speckle-spot;
      return [lerp(-.24+.11*rock,stone,face),.018*face+.00056*(grain-.5),
        lerp(.95,.76+.19*bed+.035*(grain-.5),face)];
    }
    const crust=(weather(u,v)-.5)*.32;
    const joints=-.27+.11*rock;
    const stone=.45*bed+.27*rock+.17*mica+crust-.11*chip;
    const depth=schist ? .013 : .009;
    return [lerp(joints,stone,face),depth*face+.0041*rock+.0018*mica-.003*chip,
      lerp(.95,.76+.19*bed+.13*rock,face)];
  };
}

const generators = [
  lime, seed=>render(seed,false), seed=>masonry(seed,5,8,'granite'), limestone,
  seed=>masonry(seed,8,10,'brick'), seed=>render(seed,true), seed=>masonry(seed,6,12,'schist'),
];

function rasterFacadeMaps(seed,size,write) {
  const texels=size*size, offsetMask=size-1;
  const tones=new Float32Array(texels), heights=new Float32Array(texels), roughness=new Float32Array(texels);
  for (const [layer,{metres}] of facadeMapLayers.entries()) {
    const sample=generators[layer](hash32(seed,layer));
    let mean=0;
    for (let j=0; j<size; j++) for (let i=0; i<size; i++) {
      const k=j*size+i;
      const [tone,height,rough]=sample((i+.5)/size,(j+.5)/size);
      tones[k]=tone;
      heights[k]=height;
      roughness[k]=rough;
      mean+=tone;
    }
    mean/=texels;
    const dx=size/(2*metres[0]), dy=size/(2*metres[1]);
    for (let j=0; j<size; j++) for (let i=0; i<size; i++) {
      const k=j*size+i, p=(layer*texels+k)*4;
      const x=-dx*(heights[j*size+((i+1)&offsetMask)]-heights[j*size+((i-1)&offsetMask)]);
      const y=-dy*(heights[((j+1)&offsetMask)*size+i]-heights[((j-1)&offsetMask)*size+i]);
      const z=1/Math.hypot(x,y,1);
      const tone=byte(linearToSRGB(clamp(.43+tones[k]-mean)));
      write(p,tone,byte(.5+.5*x*z),byte(.5+.5*y*z),byte(.5+.5*z),byte(roughness[k]));
    }
  }
}

export function generateFacadeMaps(seed=FACADE_MAP_SEED) {
  const size=FACADE_MAP_SIZE, layers=facadeMapLayers.length;
  const albedo=new Uint8Array(size*size*4*layers), normalRoughness=new Uint8Array(albedo.length);
  rasterFacadeMaps(seed,size,(p,tone,nx,ny,nz,rough)=>{
    albedo[p]=albedo[p+1]=albedo[p+2]=tone;
    albedo[p+3]=255;
    normalRoughness[p]=nx;
    normalRoughness[p+1]=ny;
    normalRoughness[p+2]=nz;
    normalRoughness[p+3]=rough;
  });
  return {size,layers,albedo,normalRoughness};
}

export function facadeMapBytes(size=FACADE_MAP_SIZE, layers=facadeMapLayers.length) {
  let bytes=0;
  for (let side=size; side; side=Math.floor(side/2)) bytes+=side*side*layers*4;
  return bytes;
}

export function packFacadeMaps({size,layers,albedo,normalRoughness}) {
  // The R, G and B channels all pass through the hardware sRGB decoder.
  // Encode the normal components accordingly so filtering sees linear
  // values. Alpha bypasses the sRGB transfer and retains linear roughness.
  const data=new Uint8Array(albedo.length);
  for (let i=0; i<data.length; i+=4) {
    data[i]=albedo[i];
    data[i+1]=srgbByte[normalRoughness[i]];
    data[i+2]=srgbByte[normalRoughness[i+1]];
    data[i+3]=normalRoughness[i+3];
  }
  return {size,layers,data};
}

export function facadeMapSize(quality) {
  return ['high','ultra'].includes(quality) ? scale({high:FACADE_MAP_SIZE},quality) : FACADE_MAP_SIZE;
}

const pixelsBySize=new Map();
function packedPixels(size) {
  if (pixelsBySize.has(size)) return pixelsBySize.get(size);
  const data=new Uint8Array(size*size*4*facadeMapLayers.length);
  rasterFacadeMaps(FACADE_MAP_SEED,size,(p,tone,nx,ny,_nz,rough)=>{
    data[p]=tone;
    data[p+1]=srgbByte[nx];
    data[p+2]=srgbByte[ny];
    data[p+3]=rough;
  });
  pixelsBySize.set(size,data);
  return data;
}

export function createFacadeMaps(three, renderer, settings) {
  if (!three.DataArrayTexture) return;
  let map, currentSize, disposed=false;
  const materialMap = { get value() {
    if (disposed) return null;
    const size=facadeMapSize(settings?.quality);
    if (size===currentSize) return map;
    const next=new three.DataArrayTexture(packedPixels(size),size,size,facadeMapLayers.length);
    next.colorSpace=three.SRGBColorSpace;
    next.wrapS=next.wrapT=three.RepeatWrapping;
    next.magFilter=three.LinearFilter;
    next.minFilter=three.LinearMipmapLinearFilter;
    next.anisotropy=Math.min(FACADE_MAP_ANISOTROPY,renderer?.capabilities?.getMaxAnisotropy?.() || 1);
    next.generateMipmaps=true;
    next.needsUpdate=true;
    map?.dispose();
    map=next;
    currentSize=size;
    return map;
  }};
  return {uniforms:{uBldMaterialMap:materialMap},dispose(){disposed=true;map?.dispose();map=undefined;}};
}

const metreGLSL=facadeMapLayers.map(({metres})=>`vec2(${metres.map(x=>x.toFixed(3)).join(',')})`).join(', ');
export const facadeMapsGLSL = `
#ifdef BLD_MATERIAL_MAPS
uniform highp sampler2DArray uBldMaterialMap;
uniform vec3 uBldSunDir;
uniform float uBldSunIntensity;
const vec2 bldMaterialMetres[7] = vec2[7](${metreGLSL});
vec3 bldWallResponse = vec3(0.0);
float bldMapCoverage = 0.0;
vec3 bldMapInput = vec3(0.0); // Layer, stable phase, view depth.
vec4 bldMapGradients = vec4(0.0);

int bldMaterialLayer(int material, int style, int arch) {
  if (material == ${MAT.PLASTER}) {
    bool modern = style == ${STYLE.LISBOA_MODERN} || style == ${STYLE.LISBOA_AVENIDAS} ||
      style == ${STYLE.PORTO_MODERN} || style == ${STYLE.SUBURBAN_GENERIC} ||
      arch == ${ARCH.MODERN_APARTMENT} || arch == ${ARCH.CONTEMPORARY};
    return modern ? 1 : 0;
  }
  if (material == ${MAT.GRANITE} || material == ${MAT.STONE} || material == ${MAT.BASALT}) return 2;
  if (material == ${MAT.LIMESTONE}) return 3;
  if (material == ${MAT.BRICK}) return 4;
  if (material == ${MAT.CONCRETE}) return 5;
  if (material == ${MAT.SCHIST}) return 6;
  return -1;
}

float bldMapWeight(vec2 footprint, float distance, bool modern, bool lime) {
  if (lime) return (1.0-smoothstep(13.5,20.5,distance)) *
    (1.0-smoothstep(.026,.086,max(footprint.x,footprint.y)));
  if (modern) return (1.0-smoothstep(14.0,24.0,distance)) *
    (1.0-smoothstep(.029,.11,max(footprint.x,footprint.y)));
  return (1.0-smoothstep(36.0,108.0,distance)) *
    (1.0-smoothstep(.038,.24,max(footprint.x,footprint.y)));
}

float bldAtlasPatina(vec2 p, float seed, float pavement, float roofline, float weather, vec4 climate) {
  // Packed albedo carries the grain, wash and repaint patches. Keep the
  // remaining weather only where it follows the actual pavement or eave.
  float damp = 0.0;
  if (pavement < 1.30) {
    float waterline = .58+.38*seed;
    float wet = 1.0-smoothstep(.04,waterline,pavement);
    float splash = 1.0-smoothstep(.18,1.30,pavement);
    damp=climate.y*(1.07*wet+.25*splash);
  }
  float underEave = roofline-p.y;
  float eaveRain = 0.0;
  if (underEave>=0.0 && underEave<1.10)
    eaveRain = (1.0-smoothstep(.08,1.10,underEave))*(.35+.40*seed);
  return 1.0-weather*(.8*damp+.49*climate.z*eaveRain);
}

float bldModernDepth(float distance, vec2 footprint) {
  return smoothstep(13.0,29.0,distance)*(1.0-smoothstep(83.0,130.0,distance)) *
    (1.0-smoothstep(.37,.99,max(footprint.x,footprint.y)));
}

float bldModernPanelling(vec2 p, vec2 footprint, float seed, float ground, float storey,
    float width, float roofline, bool balconies, float weather) {
  vec2 span = vec2(width/max(1.0,round(width/max(vBldGrid.z,1.2))),storey);
  vec2 cells = (p-vec2(0.0,ground))/span;
  vec2 px = footprint/span;
  float face = bldHash(floor(cells)+seed*13.0)-.5;
  float floorTone = bldHash(vec2(floor(cells.y),17.0*seed))-.5;
  float joint = bldFineRepeat(cells.x,.034/span.x,px.x,.30);
  float ledge = bldFineRepeat(cells.y,.048/span.y,px.y,.30);
  float below = fract(-cells.y)*span.y;
  float balconyWidth = .23+.10*face;
  float belowBalcony = bldFineRepeat(cells.x-.5,balconyWidth,px.x,.30);
  float slabSoil = float(balconies)*belowBalcony*smoothstep(.0,.09,below)*(1.0-smoothstep(.13,.59,below));
  float crest = roofline-p.y;
  float parapet = 0.0;
  if (crest>=.025 && crest<.80)
    parapet = (1.0-smoothstep(.13,.80,crest))*(.47+.53*bldSurfaceNoise(vec2(p.x*.73+seed*27.0,seed*33.0)));
  float above = bldLess(ground-.07,p.y,footprint.y);
  return 1.0+above*(.13*face+.087*floorTone-.22*joint-.24*ledge) -
    weather*(above*.13*slabSoil+.20*parapet);
}

vec4 bldMapTexture(int layer, float seed, vec2 uvDx, vec2 uvDy) {
  vec2 period = bldMaterialMetres[layer];
  vec2 p = vBldMetres/period + fract(vec2(13.71,31.05)*seed);
  // Keep the gradients unwrapped across repeats. Masonry uses directional
  // filtering for the joints. Fine grain uses a conservative isotropic
  // footprint so the wall texture stays even on grazing surfaces.
  vec2 dx = uvDx/period*1.19, dy = uvDy/period*1.19;
  if (layer==0) {
    // Break repeat alignment across long walls without introducing pigment bands.
    vec2 phase = vBldMetres*vec2(.73,.59) + seed*6.28;
    p += .11*sin(phase.yx);
    vec2 slope = .11*cos(phase.yx)*vec2(.59,.73);
    dx += 1.19*slope*uvDx.yx;
    dy += 1.19*slope*uvDy.yx;
  }
  bool directional = layer==2 || layer==4 || layer==6;
  float footprint = .78*max(length(dx),length(dy));
  return textureGrad(uBldMaterialMap,vec3(p,float(layer)),
    directional ? dx : vec2(footprint,0.0),directional ? dy : vec2(0.0,footprint));
}

vec3 bldMapPaint(vec3 paint, int layer, float weight, float seed, vec2 uvDx, vec2 uvDy, int style, float distance) {
  vec4 surface = bldMapTexture(layer,seed,uvDx,uvDy);
  // Bright limewash exaggerates the mapped relief even when the pigment is
  // nearly flat. Keep it subdued while allowing edge dirt and drips.
  bool whiteLime = layer == 0 && (style == ${STYLE.COIMBRA} || style == ${STYLE.ALENTEJO_WHITE} ||
    style == ${STYLE.EVORA_HISTORIC} || style == ${STYLE.ALGARVE} || style == ${STYLE.MADEIRA} ||
    style == ${STYLE.AZORES});
  float clean = whiteLime ? .66 : style == ${STYLE.LISBOA_AVENIDAS} ? .67 : 1.0;
  float gain = layer == 0 ? 1.0 : layer == 1 ? 1.37 : layer == 2 ? 2.58 : layer == 5 ? 1.51 : 2.13;
  float response = weight*(1.0-smoothstep(.019,.084,max(length(uvDx),length(uvDy)))) *
    (1.0-smoothstep(26.0,43.0,distance));
  if (response > .008) {
    float textureDepth = layer == 0 ? .85 : layer == 1 ? .35 : layer == 3 ? .70 : layer == 5 ? .62 : 1.0;
    // Code 188 decodes to 0.50288646, the flat component in the packed map.
    bldWallResponse = response*vec3((surface.gb-vec2(.50288646))*2.0*textureDepth*clean,(surface.a-.84)*.55);
  }
  vec2 range = layer == 0 ? vec2(.68,1.39) : layer == 1 ? vec2(.71,1.30) :
    layer == 5 ? vec2(.66,1.43) : vec2(.24,1.75);
  if (layer==0) range.y = min(range.y,max(1.0,.994/max(max(paint.r,paint.g),max(paint.b,.001))));
  float tone=clamp(1.0+(surface.r-.43)*gain*clean,range.x,range.y);
  return paint*mix(1.0,tone,weight);
}

vec3 bldMapNormal(vec3 normal, vec3 up) {
  if (bldMapCoverage > .008 && bldMapInput.x == 0.0 && uBldSunIntensity > .20) {
    float incidence = max(0.0,dot(normal,mat3(viewMatrix)*uBldSunDir));
    bldWallResponse.xy *= mix(1.0,.55,smoothstep(.22,.80,incidence*uBldSunIntensity));
  }
  float tilt = dot(bldWallResponse.xy,bldWallResponse.xy);
  if (tilt < 1e-7) return normal;
  // u follows the CCW contour and v rises vertically on the building shell.
  vec3 tangent = cross(up,normal);
  float lengthSquared = dot(tangent,tangent);
  if (lengthSquared < .0001) return normal;
  tangent *= inversesqrt(lengthSquared);
  vec3 bitangent = cross(normal,tangent);
  float z = sqrt(max(.03,1.0-tilt));
  return normal*z+tangent*bldWallResponse.x+bitangent*bldWallResponse.y;
}
#endif
`;
