// Cut the outer skin into piers and spandrels. The glass is behind the
// wall plane, with a returned sill, soffit and two jambs on every opening.
export function recessedBays(wall, stone, glass, low, high, bays, depth) {
  const p = wall.point;
  const panel = (a,b,y,h) => {
    if (b>a && h>y) stone.face(p(a,y),p(b,y),p(b,h),p(a,h));
  };
  let start = -wall.width/2;
  for (const [x,y,width,height] of bays) {
    const a=x-width/2, b=x+width/2, h=y+height;
    panel(start,a,low,high);
    panel(a,b,low,y);
    panel(a,b,h,high);
    const corners=[[a,y],[b,y],[b,h],[a,h]];
    const back=corners.map(([u,v])=>p(u,v,-depth));
    glass.face(...back);
    for (let i=0;i<4;i++) {
      const j=(i+1)%4;
      stone.face(p(...corners[i]),p(...corners[j]),back[j],back[i]);
    }
    start=b;
  }
  panel(start,wall.width/2,low,high);
}
