// Flat colour offscreen raster, 67 degree vertical field, 3/4 view.
// Clip oversized craft to the viewport without rescaling them.
export function render(mesh, distance, height, projector, tint = [1,1,1], layer, flat) {
  const {position, color, normal} = mesh.geometry.attributes;
  const sun = normal && layer?.localLight;
  const w = 1280, h = 720, focal = h/(2*Math.tan(33.5*Math.PI/180));
  const frame = layer?.frame ?? new Uint32Array(w*h), depth = layer?.depth ?? new Float32Array(w*h);
  const c = Math.cos(.9), s = Math.sin(.9);
  function project(i) {
    if (projector) return projector(position.array,i);
    const [x,y,z] = position.array.subarray(i,i+3);
    return [-x*c-z*s,y-height,distance+z*c-x*s];
  }
  function screen([x,y,z,light=1]) {
    const iz = 1/z;
    return [w/2 + focal*x*iz,h/2 - focal*y*iz,iz,light*iz];
  }
  const ids = mesh.geometry.index?.array;
  const count = ids?.length ?? position.array.length/3;
  const range = mesh.geometry.vehicleShadow && mesh.geometry.drawRange;
  const start = range?.start ?? 0, end = Math.min(count, start + (range?.count ?? count));
  const point = j => {
    const offset = ids ? 3*ids[j] : 3*j, p = project(offset);
    if (!sun) return p;
    const dot = sun[0]*normal.array[offset] + sun[1]*normal.array[offset+1] + sun[2]*normal.array[offset+2];
    return [...p, .58 + Math.max(0,dot)*.47];
  };
  for (let n=start;n<end;n+=3) {
    const i=ids ? ids[n]*3 : n*3;
    const section = mesh.geometry.attributes.aVehicleSection?.array[i/3];
    if (section !== undefined && layer?.vehicleNear !== undefined && section !== layer.vehicleNear) continue;
    // Clear weather hides rain shells and canopies in the vertex shader.
    if(layer?.labels && flat===0x494754) {
      const part=mesh.geometry.attributes.lifePartData?.array[i/3*4];
      if(part>=8 && part<=13) continue;
    }
    const polygon = [], vertices = [point(n),point(n+1),point(n+2)];
    if (vertices.every(p=>p[2]<.1) || vertices.every(p=>p[2]>(layer?.far??150) && layer)) continue;
    for (let j=0;j<3;j++) {
      const a=vertices[j], b=vertices[(j+1)%3];
      if (a[2]>=.1) polygon.push(a);
      if ((a[2]>=.1)!==(b[2]>=.1)) {
        const t=(.1-a[2])/(b[2]-a[2]);
        polygon.push(a.map((v,k)=>v+t*(b[k]-v)));
      }
    }
    for (let k=2;k<polygon.length;k++) draw(i,screen(polygon[0]),screen(polygon[k-1]),screen(polygon[k]));
  }
  function draw(i,[ax,ay,az,al],[bx,by,bz,bl],[cx,cy,cz,cl]) {
    const area=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay);
    if (area>=0) return;
    const minX=Math.max(0,Math.ceil(Math.min(ax,bx,cx))), maxX=Math.min(w-1,Math.max(ax,bx,cx));
    const minY=Math.max(0,Math.ceil(Math.min(ay,by,cy))), maxY=Math.min(h-1,Math.max(ay,by,cy));
    if (minX>maxX || minY>maxY) return;
    const surface = layer?.vehicleTrim && mesh.geometry.attributes.aVehicleSurface?.array[i/3];
    const panel = surface < -2.5 ? layer.vehicleTrim.quarterPanel : surface < -1.5 && layer.vehicleTrim.slidingDoor;
    const key=panel ? 1 : mesh.geometry.attributes.lifeTint?.array[i/3] ?? 0;
    const bit=-key-1;
    const unlit = key<0 && !(tint[Math.floor(bit/15)] & (1 << (14-bit%15)));
    let rgb=flat===undefined ? color.array.subarray(i,i+3).reduce((n,k,channel)=>{
      const factor = key>0 ? tint[channel] : unlit ? [.077,.105,.134][channel] : 1;
      return 256*n+Math.round((panel ? 1 : k)*255*factor);
    },1) : 0x1000000+flat;
    // CPU twilight approximation for night views. Retain the actual Life
    // emissive attribute so unlit flags and glowing lamps remain distinct.
    if(layer?.night){
      const glow=mesh.geometry.attributes.lifeGlow?.array[i/3]??0;
      const scale=(offset,ambient)=>Math.min(255,Math.round((rgb>>offset&255)*(ambient+2.2*glow)));
      rgb=0x1000000+65536*scale(16,.49)+256*scale(8,.53)+scale(0,.66);
    }
    for(let y=minY;y<=maxY;y++) for(let x=minX;x<=maxX;x++) {
      const u=((x-ax)*(cy-ay)-(y-ay)*(cx-ax))/area;
      const v=((bx-ax)*(y-ay)-(by-ay)*(x-ax))/area;
      if(u<0 || v<0 || u+v>1) continue;
      const iz=(az+u*(bz-az)+v*(cz-az))*(layer?.water?1.000001:1), j=y*w+x;
      if(layer?.fade) {
        const a=x&3,b=(h-1-y)&3;
        const threshold=(4*(2*((a^b)&1)+(b&1))+((a^b)&2)+(b>>1)+.5)/16;
        if(layer.fade>0 ? threshold<layer.fade : threshold>=-layer.fade)continue;
      }
      if(iz>depth[j]) {
        let lit=rgb;
        if (sun) {
          const light=(al+u*(bl-al)+v*(cl-al))/iz;
          const channel=shift=>Math.min(255,Math.round((rgb>>shift&255)*light));
          lit=0x1000000+65536*channel(16)+256*channel(8)+channel(0);
        }
        frame[j]=lit;
        if(layer?.labels) layer.labels[j]=layer.id;
        depth[j]=iz;
      }
    }
  }
  return frame;
}
