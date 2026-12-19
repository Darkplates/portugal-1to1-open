// Shared CPU proof pass. Distances and coordinates are in metres.
import assert from 'node:assert/strict';
import { partsFor } from './elevations.mjs';

export const w=480, h=270, ss=3, width=w*ss, height=h*ss;
const {sin,cos,min,max} = Math;
export function raster(root, camera, yaw, east, north, base) {
  const depth = new Float32Array(width*height);
  const rgb = new Uint32Array(width*height).fill(0xc0d9eb);
  const focal = height/(2*Math.tan(67*Math.PI/360));
  function viewPoint([x,y,z]) {
    const e=east+x*cos(yaw)+z*sin(yaw), n=north+x*sin(yaw)-z*cos(yaw);
    const f=n*cos(camera.yaw)-e*sin(camera.yaw), up=base+y-camera.h;
    const d=f*cos(camera.pitch)+up*sin(camera.pitch);
    return [e*cos(camera.yaw)+n*sin(camera.yaw),up*cos(camera.pitch)-f*sin(camera.pitch),d];
  }
  const projectPoint = ([x,y,d]) => [width/2+focal*x/d,height/2-focal*y/d,1/d];
  // Clip before dividing by depth. The street camera is inside the
  // longitudinal extent of both decks and of the continuous handrails.
  function* triangles(mesh) {
    for (const part of partsFor(mesh,false)) for (const original of part.triangles) {
      const points=original.map(viewPoint), polygon=[];
      let a=points[2];
      for (const b of points) {
        if ((a[2]<.1)!==(b[2]<.1)) {
          const t=(.1-a[2])/(b[2]-a[2]);
          polygon.push(a.map((p,i)=>p+t*(b[i]-p)));
        }
        if (b[2]>=.1) polygon.push(b);
        a=b;
      }
      for (let i=2;i<polygon.length;i++) yield [original,[polygon[0],polygon[i-1],polygon[i]],part.instance];
    }
  }
  root.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const colour = mesh.material.color.value;
    assert.ok(Number.isInteger(colour));
    for (const [t,clipped,instance] of triangles(mesh)) {
      const [[a,b,c],[d,e,f],[g,j,k]] = clipped.map(projectPoint);
      const det=(e-j)*(a-g)+(g-d)*(b-j);
      if (Math.abs(det)<1e-8) continue;
      const u=t[1].map((v,i)=>v-t[0][i]), v=t[2].map((p,i)=>p-t[0][i]);
      const nx=u[1]*v[2]-u[2]*v[1], ny=u[2]*v[0]-u[0]*v[2], nz=u[0]*v[1]-u[1]*v[0];
      const shade=.52+.47*Math.abs(.31*nx+.83*ny-.46*nz)/Math.hypot(nx,ny,nz);
      const value = [16,8,0].reduce((r,s,k)=>{
        const tint=mesh.instanceColor?.array[3*instance+k] ?? 1;
        return r|(Math.round((colour>>s&255)*shade*Math.sqrt(tint))<<s);
      },0);
      const xl=max(0,Math.ceil(min(a,d,g))), xh=min(width-1,Math.floor(max(a,d,g)));
      const yl=max(0,Math.ceil(min(b,e,j))), yh=min(height-1,Math.floor(max(b,e,j)));
      for (let y=yl;y<=yh;y++) for (let x=xl;x<=xh;x++) {
        const l=((e-j)*(x-g)+(g-d)*(y-j))/det, m=((j-b)*(x-g)+(a-g)*(y-j))/det;
        if (min(l,m,1-l-m)<0) continue;
        const z=l*c+m*f+(1-l-m)*k, i=y*width+x;
        if (depth[i]<z) { depth[i]=z; rgb[i]=value; }
      }
    }
  });
  const pixels=new Uint8Array(w*h*3);
  for (let i=0;i<w*h;i++) for (let channel=0;channel<3;channel++) {
    let total=0;
    for (let y=0;y<ss;y++) for (let x=0;x<ss;x++) {
      const p=rgb[(Math.floor(i/w)*ss+y)*width+i%w*ss+x];
      total+=p>>(16-8*channel)&255;
    }
    pixels[i*3+channel]=Math.round(total/(ss*ss));
  }
  return pixels;
}
