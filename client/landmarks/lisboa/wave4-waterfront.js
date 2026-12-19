import { joinery } from './w342-fronts.js';
import { rose } from '../geometry.js';
import {
  bands, bounds, choose, columns, dome, finial, one, portal,
  quad, series, shells, solid, steps, windows,
} from './geometry.js';
import { arcade, bays, boxPlan, front, railing, roofed, soffit } from './wave4-geometry.js';
import { recessedCourse } from './w342-relief.js';

export { ribeira } from './w342-riverfront.js';

export { sodre } from './w342-terminal.js';

export { apolonia } from './w342-frontages.js';

export function coches(g, parts, h) {
  const gallery = one(parts, 'gallery');
  const separate = shells(gallery).filter(rings => bounds(rings[0]).w > 15);
  for (const [i, points] of separate.entries()) {
    const block = { points }, plan = boxPlan(block);
    const underside = i === 1 ? 5.55 : 3.6;
    const top=i===1 ? h : 13.8;
    walls(g,block,({w,point,rect,outer})=>{
      if(!outer || w<12) return rect('white',0,w,underside,top);
      // Express the bearing and the deep perimeter joint in the suspended
      // concrete surface. Keep the two upper exhibition volumes windowless.
      rect('concrete',0,w,underside,underside+.55);
      if (g.detail===2) {
        // A recessed concrete formwork joint crosses the suspended volumes.
        const sill=underside+1.15, head=underside+1.47;
        rect('white',0,w,underside+.55,sill);
        recessedCourse(g,{w,point,rect},{wall:'white',lining:'concrete',sill,head,margin:.45,depth:.28});
        rect('white',0,w,head,top-.95);
      } else rect('white',0,w,underside+.55,top-.95);
      const depth=.34,a=.35,b=w-a,low=top-.95,high=top-.62;
      quad(g,'white',point(a,low),point(b,low),point(b,low,depth),point(a,low,depth));
      rect('concrete',a,b,low,high,depth);
      quad(g,'white',point(b,high),point(a,high),point(a,high,depth),point(b,high,depth));
      rect('white',0,a,low,high);
      rect('white',b,w,low,high);
      for (const u of [a,b]) {
        const q=[point(u,low),point(u,low,depth),point(u,high,depth),point(u,high)];
        quad(g,'white',...(u===a ? q : q.reverse()));
      }
      rect('white',0,w,top-.62,top);
    });
    roof(g,block,'white',top);
    soffit(g, block, 'concrete', underside);
    for (const x of series(6, plan.x0 + plan.w * 0.1, plan.w * 0.16)) {
      g.box('concrete', x, 0, plan.z, 0.85, underside, 1.85);
    }
    const face = front(block);
    const glass = { ...face, z: face.z - 0.95 };
    joinery(g, glass, 'concrete', i === 1 ? 12 : 5, .15, underside - .13, .85, 3);
    if (g.detail && i === 1) {
      // Transverse bearings and a recessed service spine under the exhibition box.
      for (const x of series(6, plan.x0 + plan.w*.1, plan.w*.16)) {
        g.box('concrete', x, underside-.56, plan.z, 1.7, .56, plan.d*.85);
        g.box('concrete', x, underside-1, plan.z, 1.45, .45, 3.6);
      }
      g.box('glass', plan.x, .1, plan.z-5, plan.w*.65, underside-.12, 4.1);
      g.box('concrete', plan.x, h-.32, plan.z1, face.w, .26, .24);
    }
    bays(g, glass, { count: i === 1 ? 12 : 5, base: 0.15, height: underside - 0.13, material: 'glass', width: 0.85 });
    if (g.detail === 2) {
      // Stand the concrete fins between the ground-floor glass bays in
      // front of the recessed glazing, under the suspended volume.
      const count = i === 1 ? 12 : 5;
      const c = Math.cos(glass.yaw), s = Math.sin(glass.yaw);
      for (const dx of series(count + 1, -glass.w * .45, glass.w * .9 / count)) {
        g.box('concrete', glass.x + c * dx + s * .32, .15, glass.z - s * dx + c * .32,
          .22, underside - .28, .18, glass.yaw);
      }
    }
  }
  const annex=one(parts,'annex');
  if(g.geographicElevation) groundBlock(g,annex,'concrete',9.3);
  else solid(g, annex, 'concrete', 0, 9.3);
  // The former riding-school annex stands apart from the windowless
  // suspended volumes: tall recessed openings with concrete surrounds
  // break its river frontage without leaving the surveyed plan.
  const annexFace = front(annex);
  const annexGlass = { ...annexFace, z: annexFace.z - .35 };
  bays(g, annexGlass, { count: 7, base: 1.2, height: 3.4, material: 'glass', trim: 'concrete', width: .55 });
  const link = one(parts, 'link');
  solid(g, link, 'glass', 6.2, 3.4, 'white');
  soffit(g, link, 'concrete', 6.2);
  if (g.detail) {
    const b = boxPlan(link);
    for (const x of [b.x0,b.x1]) for (const z of series(7,b.z0,b.d/6)) {
      g.box('white', x, 6.24, z, .18, 3.26, .1);
    }
  }
  bands(g, link, 'white', [6.24, 9.5], 0.19);
  if (g.detail===2) {
    // Tall framed openings with concrete surrounds line the other faces of
    // the former riding-school annex, and white mullions cross the glazed link.
    const ring=annex.points[0];
    for (let i=0;i<ring.length;i++) {
      const [x,z]=ring[i], [u,v]=ring[(i+1)%ring.length];
      const dx=u-x, dz=v-z, w=Math.hypot(dx,dz);
      if (w<3.2) continue;
      const mx=(x+u)/2, mz=(z+v)/2;
      if (Math.hypot(mx-annexFace.x,mz-annexFace.z)<.1) continue;
      const count=Math.max(1,Math.floor(w/5.4));
      bays(g,{x:mx,z:mz,w,yaw:-Math.atan2(dz,dx)},
        {count,base:1.2,height:3.4,material:'glass',trim:'concrete',width:.5});
    }
    const b=boxPlan(link);
    for (const t of [.2,.4,.6,.8]) for (const z of [b.z0,b.z1]) {
      g.box('white', b.x0+b.w*t, 6.24, z, .18, 3.26, .1);
    }
  }
}

export { antiga } from './w342-manors.js';

export { oceanario } from './w342-docks.js';

export { portugal } from './w342-civic.js';

export function conhecimento(g, parts, h) {
  const hall = one(parts, 'hall'), volume = one(parts, 'volume');
  const b = boxPlan(volume);
  walls(g,hall,face=>{
    const {w,i,rect,point}=face;
    if(i!==0) {
      if(g.geographicElevation) groundedBase(g,face,'white',hall,0,8.9);
      else rect('white',0,w,0,8.9);
      return;
    }
    if(g.geographicElevation) groundedBase(g,face,'white',hall,0,6.8);
    else rect('white',0,w,0,6.8);
    const a=w*.015,c=w-a,d=.85;
    rect('white',0,a,6.8,7.58);
    rect('white',c,w,6.8,7.58);
    for (const [low,high] of [[6.8,6.8],[7.58,7.58]]) {
      const q=[point(a,low),point(c,high),point(c,high,d),point(a,low,d)];
      quad(g,'concrete',...(low===6.8 ? q : q.reverse()));
    }
    for (const u of [a,c]) {
      const q=[point(u,6.8),point(u,6.8,d),point(u,7.58,d),point(u,7.58)];
      quad(g,'concrete',...(u===a ? q : q.reverse()));
    }
    rect('white',0,w,7.58,8.9);
  });
  roof(g,hall,'concrete',8.9);
  roof(g,volume,'white',h);
  walls(g,volume,face=>{
    const {w,rect,bays}=face;
    if(g.detail===2) {
      // Recessed roofline shadow band and deep framed lights along the
      // two long elevations of the white upper volume.
      const sill=h-1.52,head=h-1.22;
      rect('white',0,w,7.2,sill);
      recessedCourse(g,face,{wall:'white',lining:'concrete',sill,head,margin:.5,depth:.3});
      rect('white',0,w,head,h);
      if(w>40) bays('white','concrete','white',15.4,17.1,w/4.4,.58,.72,1);
    } else rect('white',0,w,7.2,h);
  });
  soffit(g, volume, 'concrete', 7.2);
  g.box('concrete', b.x, 0, b.z - b.d * 0.29, b.w, 7.3, b.d * 0.38);
  const face = { ...front(hall) };
  joinery(g, face, 'concrete', 14, .35, 3.5, .87, 3);
  const slit = { ...face, w: face.w * .97 };
  g.box('slateBlue', slit.x, 6.8, slit.z-.78, slit.w, .78, .16);
  g.box('concrete', slit.x, 7.59, slit.z-.3, slit.w+.16, .15, .24);
  if (g.detail) {
    for (const x of series(23, slit.x-slit.w/2, slit.w/22)) g.box('concrete', x, 6.8, slit.z-.62, .08, .78, .12);
    for (const x of series(15, face.x-face.w*.45, face.w*.9/14)) g.box('concrete', x, 3.96, face.z+.82, .13, .15, 1.72);
    bands(g, volume, 'concrete', [h-.22], .14);
    for (const x of [b.x0,b.x1]) {
      g.box('slateBlue', x, 9.16, b.z, .16, .74, b.d*.9);
      g.box('concrete', x, 9.92, b.z, .36, .12, b.d*.9);
    }
  }
  bays(g, face, { count: 14, base: 0.35, height: 3.5, material: 'slateBlue', width: 0.87 });
  g.box('white', face.x, 4.1, face.z + 0.6, face.w * 0.9, 0.42, 2.2);
  if (g.detail === 2) {
    // Concrete fins between the ground-floor glass bays stand proud of
    // the glazing, and a dark entrance slab marks the centre bay below
    // the white canopy band.
    const c = Math.cos(face.yaw), s = Math.sin(face.yaw);
    for (const dx of series(15, -face.w*.45, face.w*.9/14)) {
      g.box('concrete', face.x + c*dx + s*.32, .35, face.z - s*dx + c*.32, .22, 3.5, .18, face.yaw);
    }
    g.box('slateBlue', face.x + s*.18, .35, face.z + c*.18, 3.2, 3.5, .14, face.yaw);
    // Technical vents rise from the exposed hall roof west of the
    // elevated volume, capped in slate blue.
    for (const z of [-16, 16]) {
      g.box('concrete', -32, 8.9, z, 3.2, 1.7, 2.2);
      g.box('slateBlue', -32, 10.6, z, 3.5, .28, 2.5);
    }
  }
}

export { tejo } from './w342-riverfront.js';

export { champalimaud } from './w342-envelopes.js';

export { arena, fluvial } from './w342-river.js';
export { lx, cordoaria } from './w342-industrial.js';
import { groundBlock, walls, roof } from './w342-envelopes.js';
import { groundedBase } from './wall-terrain.js';
