import { quad } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { roofed } from './wave4-geometry.js';
import { doors, sash } from './w342-courts.js';
import { bell } from './w342-sanctuaries.js';
import { groundedBase, groundedCoping, wallGrade } from './wall-terrain.js';

export function cidadela(g,[site,tower,palace,chapel,...houses],height) {
  walls(g,site,face=>{
    const {w,i,rect}=face;
    // The coastal stronghold already supplies this length of outer wall.
    if (i<6 || i>=31) return;
    if (i===14) {
      groundedBase(g,face,'sandstone',site,0,.15);
      doors(g,face,'sandstone','white',1,.15,5.57,.79);
      rect('sandstone',0,w,5.57,6.42);
    } else {
      if (g.geographicElevation) groundedBase(g,face,'sandstone',site,0,6.42);
      else {
        rect('sandstone',0,w,0,4.76);
        rect('white',0,w,4.76,4.93);
        rect('sandstone',0,w,4.93,6.42);
      }
    }
    rect('white',0,w,6.42,6.9);
    const d=Math.min(2.25,w*.12);
    groundedCoping(g,face,site,'sandstone','sandstone',0,6.9,d,2.7*d);
  });
  walls(g,tower,face=>{
    const {w,rect,bays}=face;
    groundedBase(g,face,'sandstone',tower,0,6.74);
    rect('white',0,w,6.74,7.04);
    rect('sandstone',0,w,7.04,8.48);
    bays('sandstone','dark','white',8.48,10.43,4.26,.28,.21,1);
    rect('sandstone',0,w,10.43,12.41);
    rect('white',0,w,12.41,12.7);
    rect('sandstone',0,w,12.7,13.3);
    rect('white',0,w,13.3,13.5);
  });
  roof(g,tower,'sandstone',13.5);
  for (const p of houses) {
    const eave=5.2+p.id%3;
    const ground=wallGrade(g,...p.at);
    const base=ground < -2 ? ground : 0;
    walls(g,p,face=>{
      const {w,rect,bays}=face;
      groundedBase(g,face,'sandstone',p,base,base+.74);
      bays('white','dark','sandstone',base+.74,base+3.54,4.12,.42,.18,1);
      rect('white',0,w,base+3.54,base+eave-.27);
      rect('sandstone',0,w,base+eave-.27,base+eave);
    });
    roofed(g,p,'white','tile',base+eave,.06,1.53);
  }
  for (const p of [palace,chapel]) {
    const eave=p===palace ? 8.1 : 9.5;
    walls(g,p,face=>{
      const {i,w,rect,bays}=face;
      rect('sandstone',0,w,0,.27);
      if (p===palace ? i===0 : i===2) doors(g,face,'white','sandstone',p===palace ? 3 : 1,.27,4.42);
      else {
        rect('white',0,w,.27,1.16);
        bays('white','dark','sandstone',1.16,4.42,3.8,.46,.22,1);
      }
      rect('sandstone',0,w,4.42,4.75);
      const n=Math.max(1,Math.floor(w/4.14));
      if (w>2.6) for (let j=0;j<n;j++) sash(g,face,'white','sandstone',w*j/n,w*(j+1)/n,4.75,7.52);
      else rect('white',0,w,4.75,7.52);
      rect('white',0,w,7.52,eave-.35);
      rect('sandstone',0,w,eave-.35,eave);
    });
    roofed(g,p,'white','tile',eave,.06,2.1);
  }
  // Whitewashed chimneys with dressed sandstone caps ride the ridges of
  // the nine clearest house roofs, breaking the tiled silhouette.
  for (const p of houses) {
    if (![556173652,556173653,556173656,556173665,556173655,
      556173660,556173663,556173654,556173650].includes(p.id)) continue;
    const eave=5.2+p.id%3;
    const ground=wallGrade(g,...p.at);
    const base=ground < -2 ? ground : 0;
    let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;
    for (const ring of p.points) for (const [x,z] of ring) {
      x0=Math.min(x0,x); x1=Math.max(x1,x);
      z0=Math.min(z0,z); z1=Math.max(z1,z);
    }
    const cx=(x0+x1)/2, cz=(z0+z1)/2, a=.42, b=.52;
    const y0=base+eave+1.0, y1=base+eave+2.55, y2=y1+.27;
    quad(g,'white',[cx+a,y0,cz-a],[cx-a,y0,cz-a],[cx-a,y1,cz-a],[cx+a,y1,cz-a]);
    quad(g,'white',[cx-a,y0,cz+a],[cx+a,y0,cz+a],[cx+a,y1,cz+a],[cx-a,y1,cz+a]);
    quad(g,'white',[cx+a,y0,cz+a],[cx+a,y0,cz-a],[cx+a,y1,cz-a],[cx+a,y1,cz+a]);
    quad(g,'white',[cx-a,y0,cz-a],[cx-a,y0,cz+a],[cx-a,y1,cz+a],[cx-a,y1,cz-a]);
    quad(g,'sandstone',[cx+a,y1,cz-a],[cx-a,y1,cz-a],[cx-b,y2,cz-b],[cx+b,y2,cz-b]);
    quad(g,'sandstone',[cx-a,y1,cz+a],[cx+a,y1,cz+a],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
    quad(g,'sandstone',[cx+a,y1,cz+a],[cx+a,y1,cz-a],[cx+b,y2,cz-b],[cx+b,y2,cz+b]);
    quad(g,'sandstone',[cx-a,y1,cz-a],[cx-a,y1,cz+a],[cx-b,y2,cz+b],[cx-b,y2,cz-b]);
    quad(g,'sandstone',[cx-b,y2,cz-b],[cx+b,y2,cz-b],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
  }
  bell(g,47,-40,3.8,9.5,height,'sandstone');
}
