const width=640, height=360, focal=height/2/Math.tan(Math.PI/6);
export function raster(view,distance,{positions,colors,indices},doubleSided=false,layer) {
  const [x,y,z,angle]=view, c=Math.cos(angle),s=Math.sin(angle);
  const up=Math.sin(view[4]??.24), flat=Math.cos(view[4]??.24);
  const depth=layer?.depth??new Float64Array(width*height).fill(Infinity);
  const pixels=layer?.pixels??new Uint32Array(width*height);
  const vertices=[];
  for(let i=0;i<positions.length;i+=3){
    const u=positions[i]-x,v=positions[i+1]-y,w=positions[i+2]-z;
    const along=s*u+c*w;
    vertices.push([u*c-w*s,v*flat-along*up,distance-v*up-along*flat]);
  }
  const project=([u,v,d])=>[width/2+u*focal/d,height/2-v*focal/d,1/d];
  for(let i=0;i<indices.length;i+=3){
    const tri=[vertices[indices[i]],vertices[indices[i+1]],vertices[indices[i+2]]];
    if(layer&&(tri.every(p=>p[2]<.1)||tri.every(p=>p[0]*focal>320*p[2])||
      tri.every(p=>p[0]*focal< -320*p[2])||tri.every(p=>p[1]*focal>180*p[2])||
      tri.every(p=>p[1]*focal< -180*p[2])))continue;
    const polygon=[];
    for(let j=0;j<3;j++){
      const a=tri[j],b=tri[(j+1)%3];
      if(a[2]>=.1)polygon.push(project(a));
      if((a[2]>=.1)!==(b[2]>=.1)){
        const t=(.1-a[2])/(b[2]-a[2]);
        polygon.push(project(a.map((v,k)=>v+t*(b[k]-v))));
      }
    }
    const rgb=colors.slice(indices[i]*3,indices[i]*3+3);
    const color=rgb.reduce((v,k)=>v*256+Math.round(k**(1/2.2)*255),1);
    for(let j=2;j<polygon.length;j++){
      const [[a,b,d],[e,f,g],[h,k,l]]=[polygon[0],polygon[j-1],polygon[j]];
      const det=(e-a)*(k-b)-(h-a)*(f-b);
      if(Math.abs(det)<1e-8 || (!doubleSided && det>=0))continue;
      const right=Math.min(width,Math.ceil(Math.max(a,e,h)));
      const bottom=Math.min(height,Math.ceil(Math.max(b,f,k)));
      for(let py=Math.max(0,Math.floor(Math.min(b,f,k)));py<bottom;py++){
        for(let px=Math.max(0,Math.floor(Math.min(a,e,h)));px<right;px++){
          const dx=px+.5-a,dy=py+.5-b;
          const u=(dx*(k-b)-dy*(h-a))/det, v=((e-a)*dy-(f-b)*dx)/det;
          if(u<0 || v<0 || u+v>1)continue;
          const index=py*width+px, dist=1/(d+u*(g-d)+v*(l-d));
          if(dist<depth[index]){
            depth[index]=dist;
            pixels[index]=color;
          }
        }
      }
    }
  }
  return pixels;
}

