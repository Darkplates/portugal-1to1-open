import { quad, series, TAU } from './geometry.js';
import { ringAt, roofed } from './wave4-geometry.js';
import { walls } from './w342-envelopes.js';
import { groundedBase, groundedCoping } from './wall-terrain.js';

function lookout(g,x,z) {
  const sides=g.detail ? 15 : 7;
  g.cylinder('lioz',x,5.25,z,1.42,.34,sides,.92);
  g.cylinder('sandstone',x,5.59,z,1.22,2.1,sides);
  g.cylinder('lioz',x,7.69,z,1.39,.24,sides);
  g.cylinder('sandstone',x,7.93,z,1.33,.79,sides,.32);
  g.cylinder('lioz',x,8.72,z,.425,.29,sides,.17);
  if (g.detail) for (const a of series(4,0,TAU/4)) {
    g.box('lioz',x+Math.sin(a)*1.19,5.59,z+Math.cos(a)*1.19,.25,2.1,.12,a);
  }
}

export function barra(g,[outer,...houses],h) {
  walls(g,outer,face=>{
    const {i,w,point,rect,bays}=face;
    const ground=outer.vertexGround;
    const base=g.geographicElevation ? Math.min(-.2,ground[i],ground[i+1])-.4 : 0;
    const turret=[14,17,29].includes(i);
    const depth=Math.min(w*.14,turret ? 3.2 : 2.45);
    groundedBase(g,face,'sandstone',outer,base,4.14);
    rect('lioz',0,w,4.14,4.41);
    bays('sandstone','lioz','sandstone',4.41,5.12,3,.46,.12);
    rect('lioz',0,w,5.12,5.4);
    // Each coping follows the actual face and turns back at the corner.
    const inset=depth*2.35;
    groundedCoping(g,face,outer,'sandstone','lioz',base,5.4,depth,inset);
    if (turret) {
      const [x,,z]=point(i===14 ? inset+1.6 : w-inset-1.6,5.4,depth/2);
      lookout(g,x,z);
    }
  });
  for (const p of houses) {
    const base=g.geographicElevation ? Math.min(0,...p.vertexGround)-.35 : 0;
    walls(g,p,({w,rect,bays})=>{
      rect('sandstone',0,w,base,.87);
      bays('white','sandstone','lioz',.87,3.98,4.25,.48,.28,1);
      rect('white',0,w,3.98,5.07);
      rect('lioz',0,w,5.07,5.35);
    });
    roofed(g,p,'white','tile',5.35,.05,2.1);
  }
  // The upper room bears on the west range, inside its diagonal outline.
  const room={points:[ringAt(-15,-6,6.6,6.6)]};
  walls(g,room,({w,rect,bays})=>{
    rect('white',0,w,0,8.15);
    bays('white','sandstone','lioz',8.15,10.48,3,.45,.26);
    rect('white',0,w,10.48,11.06);
    rect('lioz',0,w,11.06,11.28);
  });
  roofed(g,room,'white','tile',11.28,.06,h-11.34);
}
