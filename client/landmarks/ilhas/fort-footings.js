import { triangulatePolygon } from '../../buildings/polygon.js';

// Move an exterior wall toe to its terrain profile while keeping the
// coping, roof, wall plan and triangle count. Lower ornaments are lifted
// only where the former footing would have buried them.
export function rebaseFooting(frame, base, lock, heights) {
  if (!heights) return frame;
  return { ...frame, at(x,y,z) {
    if (y>=lock || y<base-1e-6) return frame.at(x,y,z);
    const t=Math.max(0,Math.min(1,x/frame.w+.5));
    const toe=Math.min(lock-.06,heights[0]+(heights[1]-heights[0])*t);
    const h=y+(toe-base)*(lock-y)/(lock-base);
    return frame.at(x,h,z);
  } };
}

// Join the certified terrain breaks to the original straight lintel. The
// face has the same wall plane and winding as the rectangle it replaces.
export function footingPanel(face,material,width,profile,left,right,base=0) {
  const toe=(t,h)=>[(2*t-1)*width,Math.min(h-base,left+(right-left)*t-.025)];
  const lower=[toe(0,profile[0])];
  for(let i=2;i<profile.length;i+=2) lower.push(toe(profile[i],profile[i+1]));
  lower.push(toe(1,profile[1]));
  const {points,indices}=triangulatePolygon([...lower,[width,right],[-width,left]]);
  for(let i=0;i<indices.length;i+=3)
    face.triangle(material,points[indices[i]],points[indices[i+1]],points[indices[i+2]]);
}
