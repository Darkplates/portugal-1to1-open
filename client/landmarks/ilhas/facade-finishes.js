import { mulberry32 } from '../../../shared/hash.js';

const finishes = {
  'igreja-do-porto-da-cruz': {white:'lime'},
  'museu-cr7': {red:'boards'},
  'igreja-de-sao-jose-ponta-delgada': {white:'lime'},
  'museu-da-baleia': {white:'panels',tile:'zinc'},
  'teatro-micaelense': {white:'lime'},
  'palacio-da-fonte-bela': {white:'lime'},
  'museu-de-angra-do-heroismo': {white:'lime'},
  'farol-da-ponta-do-pargo': {white:'lime',tile:'enamel'},
  'centro-das-artes-casa-das-mudas': {basalt:'ashlar',accent:'ashlar'},
  'aerogare-civil-das-lajes': {accent:'zinc',white:'panels'},
  'pestana-casino-park': {white:'lime'},
  'savoy-palace': {white:'lime',accent:'panels'},
  'sociedade-amor-da-patria': {white:'lime',accent:'ashlar'},
  'terra-nostra-garden-hotel': {white:'lime',accent:'lime'},
  'museu-carlos-machado-santo-andre': {white:'lime',basalt:'ashlar'},
  'museu-da-electricidade-casa-da-luz': {white:'lime'},
  'mercado-dos-lavradores': {white:'lime'},
  'assembleia-legislativa-dos-acores': {accent:'render',white:'lime'},
  'octant-ponta-delgada': {white:'panels',accent:'enamel'},
  'teatro-angrense': {white:'lime',accent:'render'},
  'igreja-de-sao-martinho-funchal': {white:'lime'},
  'igreja-da-misericordia-da-ribeira-grande': {white:'lime',basalt:'ashlar'},
  'torre-solmar': {white:'panels'},
  'igreja-matriz-da-ribeira-grande': {white:'lime',basalt:'ashlar',ruin:'ashlar'},
  'pacos-do-concelho-de-velas': {white:'lime',basalt:'ashlar'},
  'igreja-do-colegio-dos-jesuitas-ponta-delgada': {white:'lime',basalt:'ashlar'},
  'igreja-inglesa-do-funchal': {white:'lime'},
  'hospicio-da-princesa-dona-maria-amelia': {white:'lime',basalt:'ashlar'},
  'ermida-da-mae-de-deus': {white:'lime',basalt:'ashlar'},
  'igreja-das-angustias-horta': {white:'lime',basalt:'ashlar'},
  'capela-de-santa-catarina-funchal': {white:'lime',basalt:'ashlar'},
  'pacos-do-concelho-da-ribeira-grande': {white:'lime',basalt:'ashlar'},
};

export function facadeFinish(THREE,id,slot,detail) {
  const finish=finishes[id]?.[slot];
  if (!finish || !THREE.DataTexture) return;
  const size=detail<2 ? 32 : 64;
  const pixels=new Uint8Array(size*size*4), random=mulberry32(81143);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const u=x/size, v=y/size;
    const grain=(random()-.5)*(finish==='enamel' ? 3 : 14);
    let value=239+grain;
    if(finish==='boards') {
      const plank=u*16, seam=plank-Math.floor(plank);
      value+=Math.sin(Math.floor(plank)*2.34)*12-(seam<.18 ? 37 : 0);
    } else if(finish==='ashlar') {
      const row=Math.floor(v*7), joint=u*5+row*.43;
      value+=Math.sin(Math.floor(joint)*1.61+row*2.35)*11;
      if (joint-Math.floor(joint)<.045 || v*7-row<.065) value-=27;
    } else if(finish==='panels') {
      const row=Math.floor(v*4), joint=u*4+row*.5;
      if(joint-Math.floor(joint)<.07 || v*4-row<.065) value-=27;
    } else if(finish==='zinc') {
      const seam=u*8-Math.floor(u*8);
      if(seam<.14) value-=23;
    } else if(finish==='lime' || finish==='render') value+=Math.cos((u+v)*Math.PI*2)*4;
    const index=(y*size+x)*4;
    pixels[index]=pixels[index+1]=pixels[index+2]=Math.min(255,Math.round(value));
    pixels[index+3]=255;
  }
  const map=new THREE.DataTexture(pixels,size,size);
  map.name='landmarks-ilhas.'+finish;
  map.colorSpace=THREE.SRGBColorSpace;
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;
  map.generateMipmaps=true;
  map.anisotropy=detail<2 ? 2 : 4;
  map.needsUpdate=true;
  return map;
}
