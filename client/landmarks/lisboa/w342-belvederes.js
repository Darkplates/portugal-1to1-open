import { quad, solid } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { box, hip, storey } from './w342-complexes.js';
import { doors, crest } from './w342-courts.js';
import { frontage } from './w342-parishes.js';
import { roofed, railing } from './wave4-geometry.js';
import { groundedBase } from './wall-terrain.js';
import { recessedCourse } from './w342-relief.js';

// The stepped bell chamber starts on the church deck. All openings
// recede into its own walls, including those on the side elevations.
function bell(g,x,z,r,b,h,deep=.61) {
  const block=box(x-r,z-r,x+r,z+r);
  const lip=h-r*1.35;
  walls(g,block,f=>{
    const {w,rect}=f;
    const sill=b+(lip-b)*.42;
    rect('white',0,w,b,sill-.37);
    rect('lioz',0,w,sill-.37,sill);
    doors(g,f,'white','lioz',1,sill,lip-.38,deep);
    rect('lioz',0,w,lip-.38,lip);
  });
  roof(g,block,'tile',lip);
  hip(g,x-r,z-r,x+r,z+r,lip,h-.89);
  g.box('lioz',x,h-.89,z,.17,.89,.17);
  g.box('lioz',x,h-.46,z,.73,.14,.15);
}

export function ericeira(g,[church,fort,wall,...houses],h) {
  // São Pedro has two adjacent exterior contours, not a courtyard.
  const [nave,choir]=church.points.map(r=>({points:[r]}));
  for(const p of [nave,choir]) {
    const t=p===nave ? 11.74 : 9.83;
    walls(g,p,f=>{
      const {w,i,rect}=f;
      if(p===nave && i===0) {
        rect('lioz',0,w,0,.42);
        doors(g,f,'white','lioz',1,.42,6.31,.91);
        rect('lioz',0,w,6.31,6.77);
        doors(g,f,'white','lioz',1,6.77,t,.51);
        crest(g,f,9.42,t,15.29,'white','lioz',true);
      } else {
        rect('white',0,w,0,4.76);
        storey(g,f,'white',4.76,t,5);
      }
    });
    roof(g,p,'tile',t);
  }
  hip(g,-7.95,-12.58,7.89,6.43,11.74,15.55);
  hip(g,-7.89,-24.39,8.94,-13.02,9.83,13.07);
  hip(g,-2.36,-31.12,5.08,-24.58,9.83,12.76);
  bell(g,-5.95,9.61,2.1,11.74,h);
  bell(g,5.98,9.61,1.94,11.74,18.43);
  const grades=[-10.7,-12.2,-13.3,-11.9,-12.4,-11.4,-17.8,-17.1,-15.4,-14.4,-13.6,-12.7];
  for(const [j,p] of houses.entries()) {
    const b=g.geographicElevation ? grades[j] : 0,t=b+4.2+j%4*.72;
    walls(g,p,f=>{
      f.rect('lioz',0,f.w,b,b+.44);
      if(f.w>3.1 && g.detail) {
        f.rect('white',0,f.w,b+.44,b+1.43);
        f.bays('white','dark','lioz',b+1.43,t-.86,3.8,.4,g.detail===2 ? .27 : 0);
        f.rect('white',0,f.w,t-.86,t);
      } else f.rect('white',0,f.w,b+.44,t);
    });
    roofed(g,p,'white','tile',t,.16,1.52);
  }
  const b=g.geographicElevation ? -23.3 : 0;
  walls(g,fort,f=>{
    groundedBase(g,f,'lioz',fort,b,b+1.14);
    f.bays('white','dark','lioz',b+1.14,b+3.46,4.8,.38,.35);
    f.rect('lioz',0,f.w,b+3.46,b+4.74);
  });
  roof(g,fort,'lioz',b+4.74);
  const y=g.geographicElevation ? -28.65 : 0;
  walls(g,wall,f=>groundedBase(g,f,'lioz',wall,y,y+2.35));
  roof(g,wall,'lioz',y+2.35);
}

export function graca(g,[church,convent,view],h) {
  walls(g,convent,f=>{
    const {rect,w,outer}=f;
    if(!g.detail || (!outer && g.detail===1) || w<4.2) return rect('white',0,w,0,15.4);
    for(const y of [0,5,10]) {
      rect('white',0,w,y,y+1.21);
      f.bays('white','dark','lioz',y+1.21,y+3.7,7,.45,outer && g.detail===2 && y===5 ? .72 : 0);
      rect('white',0,w,y+3.7,y+5);
    }
    if (g.detail===2 && outer && w>26)
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:15,head:15.4,margin:.35,depth:.28});
    else rect('lioz',0,w,15,15.4);
  });
  roof(g,convent,'tile',15.4);
  for(const a of [[-50.12,-104,-30,-20.3],[-34,-104,-1.7,-96],
    [-29.1,-67.29,3.32,-54.39],[-49.82,-142.47,-36.64,-105.4],
    [3.75,-73.8,25,-31.99],[15.65,-104.5,24.02,-74.26],[-25.51,-24.45,3.4,-20.35]])
    hip(g,...a,15.4,19.5);
  if (g.detail) {
    // White chimneys with lioz caps on the convent hip plateaus.
    for (const [cx,cz] of [[-40.06,-60],[14.37,-52]]) {
      const a=.5,b=.62,y0=18.1,y1=20.35,y2=20.6;
      quad(g,'white',[cx+a,y0,cz-a],[cx-a,y0,cz-a],[cx-a,y1,cz-a],[cx+a,y1,cz-a]);
      quad(g,'white',[cx-a,y0,cz+a],[cx+a,y0,cz+a],[cx+a,y1,cz+a],[cx-a,y1,cz+a]);
      quad(g,'white',[cx+a,y0,cz+a],[cx+a,y0,cz-a],[cx+a,y1,cz-a],[cx+a,y1,cz+a]);
      quad(g,'white',[cx-a,y0,cz-a],[cx-a,y0,cz+a],[cx-a,y1,cz+a],[cx-a,y1,cz+a]);
      quad(g,'lioz',[cx+a,y1,cz-a],[cx-a,y1,cz-a],[cx-b,y2,cz-b],[cx+b,y2,cz-b]);
      quad(g,'lioz',[cx-a,y1,cz+a],[cx+a,y1,cz+a],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
      quad(g,'lioz',[cx+a,y1,cz+a],[cx+a,y1,cz-a],[cx+b,y2,cz-b],[cx+b,y2,cz+b]);
      quad(g,'lioz',[cx-a,y1,cz-a],[cx-a,y1,cz+a],[cx-b,y2,cz+b],[cx-b,y2,cz+b]);
      quad(g,'lioz',[cx-b,y2,cz-b],[cx+b,y2,cz-b],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
    }
  }
  walls(g,church,f=>{
    const {w,i,rect}=f;
    if(i===16) {
      // The galilee occupies the central and right part of this long wall.
      const offset=14,span=w-offset-7;
      const frame={w:span,point:(u,y,d)=>f.point(offset+u,y,d),
        rect:(k,a,b,y,t,d)=>rect(k,offset+a,offset+b,y,t,d)};
      rect('white',0,offset,0,16.9);
      rect('white',offset+span,w,0,16.9);
      doors(g,frame,'lioz','white',5,0,8.33,2.6);
      rect('lioz',offset,offset+span,8.33,9.15);
      doors(g,frame,'white','lioz',5,9.15,16.9,1.18);
      crest(g,frame,19.42,17.42,22.26,'white','lioz',false);
    } else {
      storey(g,f,'white',0,8.4,6,'lioz',.52);
      if (!g.detail) storey(g,f,'white',8.4,16.9,6);
      else {
        if (w>14) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:8.4,head:8.68,margin:.35,depth:.3});
        else rect('lioz',0,w,8.4,8.68);
        storey(g,f,'white',8.68,16.9,6,'lioz',.52);
      }
    }
    rect('lioz',0,w,16.9,17.42);
  });
  roof(g,church,'tile',17.42);
  hip(g,-40.12,-11.32,-6.58,9.91,17.42,22.09);
  hip(g,-5.63,-19.58,30.99,10.48,17.42,23.05);
  hip(g,-20.48,10.69,30.79,18.62,17.42,20.68);
  bell(g,-26.44,14.82,4.15,17.42,h,1.1);
  const [x,z]=view.at,b=g.geographicElevation ? -8 : 0;
  railing(g,'dark',[[x-3.8,z-13],[x-4.8,z],[x-2,z+13]],b);
}

export function luzia(g,[garden,church,basin,wall,,,bust],h) {
  const b=g.geographicElevation ? 1.85 : 0;
  walls(g,church,f=>{
    const {i,w,rect}=f;
    rect('white',0,w,b,b+.8);
    if(i===4 || i===6) {
      // The tile panels replace portions of the actual church wall.
      const c=w*(i===4 ? .31 : .6);
      rect('white',0,w,b+.8,b+1.31);
      rect('white',0,c-2,b+1.31,b+3.71);
      f.recess('azulejo','white',c-2,c+2,b+1.31,b+3.71,.12,2);
      rect('white',c+2,w,b+1.31,b+3.71);
      rect('white',0,w,b+3.71,b+5.25);
    } else if(i===2) doors(g,f,'white','azulejo',1,b+.8,b+5.25,.68);
    else rect('white',0,w,b+.8,b+5.25);
    storey(g,f,'white',b+5.25,b+11.21,5,'azulejo');
  });
  roof(g,church,'tile',b+11.21);
  hip(g,6.41,-19.06,21.09,-5.92,b+11.21,b+14.28);
  hip(g,-1.88,-19.26,5.74,-12.13,b+11.21,b+13.79);
  g.box('white',13.79,b+11.21,-12.5,.18,h-11.21,.18);
  g.box('white',13.79,b+h-.34,-12.5,.83,.14,.16);
  walls(g,garden,face=>groundedBase(g,face,'white',garden,0,.17));
  roof(g,garden,'white',.17);
  for(const z of [3.91,7.84]) {
    for(let i=0;i<7;i++) {
      const x=-9+3.33*i;
      g.cylinder('white',x,.17,z,.32,.38,8);
      g.cylinder('white',x,.55,z,.22,2.59,g.detail ? 10 : 6);
      g.box('white',x,3.14,z,.61,.32,.61);
    }
    g.box('dark',.99,3.46,z,21,.19,.28);
  }
  const n=[9,15,25][g.detail];
  for(let i=0;i<n;i++) g.box('dark',-9.36+20.7*i/(n-1),3.65,5.88,.18,.23,4.95);
  const [x,z]=bust.at;
  g.cylinder('white',x,.17,z,.45,1.31,8);
  g.cylinder('white',x,1.48,z,.34,.49,8,.7);
  g.ball('white',x,2.07,z,.21,.26,.23);
  solid(g,basin,'white',g.geographicElevation ? -4 : 0,.22,'azulejo');
  railing(g,'white',wall.points[0].slice(5,8),.17);
}
