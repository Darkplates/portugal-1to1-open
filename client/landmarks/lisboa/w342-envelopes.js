import { cap, quad, shells, triangle, TAU } from './geometry.js';
import { recessedCourse } from './w342-relief.js';
import { groundedBase } from './wall-terrain.js';
import { FACADE_FOOTINGS } from './facade-footings.js';

const wallMaterials=new Set([
  'white','lioz','marble','sandstone','granite','concrete','ochre','rosePlaster','pink','brick','straw','ceramic',
]);

// Walk the original contours (including courtyard returns). Width runs along
// an edge and depth runs into the building, regardless of the site rotation.
export function walls(g, part, draw) {
  for (const rings of shells(part)) for (const ring of rings) {
    for (const [i, [x,z]] of ring.entries()) {
      const [u,v] = ring[(i+1)%ring.length];
      const w = Math.hypot(u-x,v-z);
      if (w < .001) continue;
      const c = (u-x)/w, s = (v-z)/w;
      const point = (a,y,d=0) => [x+c*a+s*d, y, z+s*a-c*d];
      const rawRect = (key,a,b,y,h,d=0) => {
        if (b>a && h>y) quad(g,key,point(a,y,d),point(b,y,d),point(b,h,d),point(a,h,d));
      };
      // Courtyard rings also enclose open ground. The same fitted plinth
      // is required on both sides of an occupied range.
      const fit = g.geographicElevation && FACADE_FOOTINGS[g.landmarkId]?.includes(part.id);
      const panels = fit ? new Map() : null;
      let collecting = fit;
      function emit(key,a,b,low,high,d) {
          const plinth=wallMaterials.has(key) || part.id===-8872281 && key==='tile' ||
            part.id===-18097507 && key==='azulejo' ||
            (part.id===96390844 || part.id===236583783) && key==='silver';
        if(Math.abs(low)<1e-8 && d===0 && plinth)
          groundedBase(g,{w,point,rect:rawRect},key,part,low,high,a,b);
        else rawRect(key,a,b,low,high,d);
      }
      const rect = fit ? (key,a,b,y,h,d=0)=>{
        // Frontage may retain a face and emit a continuous portal after
        // visiting its separate survey edges.
        if (!collecting) return emit(key,a,b,y,h,d);
        if (b<=a || h<=y) return;
        const index=[key,a,b,d].join('|');
        if(!panels.has(index)) panels.set(index,{key,a,b,d,ranges:[]});
        panels.get(index).ranges.push([y,h]);
      } : rawRect;
      // Connect the perimeter at the wall plane to all four edges of the pane.
      function recess(key,trim,a,b,y,h,depth,mullions=0) {
        const d = g.detail ? depth : 0;
        if (d) {
          const frame = t => [point(a,y,t),point(b,y,t),point(b,h,t),point(a,h,t)];
          const front = frame(0), back = frame(d);
          for (let j=0; j<4; j++) {
            const k = (j+1)%4;
            quad(g,trim,front[j],front[k],back[k],back[j]);
          }
        }
        const count = g.detail >= 2 ? mullions+1 : 1;
        const pitch = (b-a)/count;
        for (let j=0; j<count; j++) {
          const end = a+pitch*(j+1);
          rect(key,a+pitch*j,end-(j<count-1 ? .09 : 0),y,h,d);
          if (j<count-1) rect(trim,end-.09,end,y,h,d);
        }
      }
      function bays(wall,glass,trim,y,h,pitch,fraction,depth,mullions=0) {
        if (w < pitch*.61) return rect(wall,0,w,y,h);
        const count = Math.max(1,Math.floor(w/pitch)), step = w/count;
        const margin = Math.max(depth*1.1, step*(1-fraction)/2);
        for (let j=0; j<count; j++) {
          const a = step*j, b = a+step;
          rect(wall,a,a+margin,y,h);
          recess(glass,trim,a+margin,b-margin,y,h,depth,mullions);
          rect(wall,b-margin,b,y,h);
        }
      }
      draw({ i, w, point, rect, recess, bays, outer:ring===rings[0] });
      collecting=false;
      if (panels) for(const {key,a,b,d,ranges} of panels.values()) {
        const merged=[];
        for(const [low,high] of ranges.sort((a,b)=>a[0]-b[0])) {
          const last=merged.at(-1);
          if(last && Math.abs(last[1]-low)<1e-8) last[1]=high;
          else merged.push([low,high]);
        }
        for (const [low,high] of merged) emit(key,a,b,low,high,d);
      }
    }
  }
}

export function roof(g,part,key,h) {
  for (const rings of shells(part)) cap(g,key,rings,h);
}

export function groundBlock(g,part,wall,top,cap=wall) {
  walls(g,part,face=>{
    if(g.geographicElevation) groundedBase(g,face,wall,part,0,top);
    else face.rect(wall,0,face.w,0,top);
  });
  roof(g,part,cap,top);
}

function parapet(g,part,top,rise,thick,minWidth=1.6) {
  walls(g,part,({w,point,rect})=>{
    if(w<minWidth) return;
    rect('concrete',0,w,top,top+rise-thick);
    rect('white',0,w,top+rise-thick,top+rise);
    const m=Math.max(thick*2,.55);
    if(w<=m*2) return;
    quad(g,'white',point(m,top+rise),point(w-m,top+rise),point(w-m,top+rise,thick),point(m,top+rise,thick));
    quad(g,'white',point(w-m,top,thick),point(m,top,thick),point(m,top+rise,thick),point(w-m,top+rise,thick));
  });
}

function skylight(g,x,z,w,d,base,rise) {
  const a=x-w/2,b=x+w/2,c=z-d/2,e=z+d/2,y=base+rise;
  quad(g,'concrete',[b,base,c],[a,base,c],[a,y,c],[b,y,c]);
  quad(g,'concrete',[a,base,e],[b,base,e],[b,y,e],[a,y,e]);
  quad(g,'concrete',[a,base,c],[a,base,e],[a,y,e],[a,y,c]);
  quad(g,'concrete',[b,base,e],[b,base,c],[b,y,c],[b,y,e]);
  quad(g,'glass',[a,y,c],[a,y,e],[b,y,e],[b,y,c]);
}

export function gulbenkian(g, parts, h) {
  for (const [i,part] of parts.entries()) {
    const top = [11,h,13][i];
    roof(g,part,i===2 ? 'white' : 'concrete',top);
    walls(g,part,({w,point,rect,bays,recess,outer,i:edge}) => {
      const cam = i===2 && outer && (edge===14 || edge===19);
      if (cam) {
        rect('concrete',0,w,0,.52);
        // Engawa: the facade steps back under the ceramic leading edge.
        // Leave the two end piers and cut a deep timber soffit between them.
        const d = 3.2;
        // Timber panels are recessed into the concrete end piers, leaving
        // a concrete frame on every side of the lined reveal.
        for (const [a,b] of [[0,d],[w-d,w]]) {
          rect('concrete',a,b,.52,.95);
          rect('concrete',a,b,5.55,6);
          rect('concrete',a,a+.35,.95,5.55);
          rect('concrete',b-.35,b,.95,5.55);
          recess('wood','concrete',a+.35,b-.35,.95,5.55,.38);
        }
        const count = Math.floor((w-2*d)/3.2);
        const curve=[[0,6],[1.16,6.12],[2.28,6.45],[d,7]];
        for (let j=0;j<count;j++) {
          const a=d+(w-2*d)*j/count, b=d+(w-2*d)*(j+1)/count;
          // The timber underside eases into the glazed wall through
          // two intermediate sections between the eave and the glass.
          const soffit = (u,v,key) => {
            for(let k=1;k<curve.length;k++) {
              const [l,h]=curve[k-1], [r,t]=curve[k];
              quad(g,key,point(v,h,l),point(u,h,l),point(u,t,r),point(v,t,r));
            }
          };
          soffit(a,b-.16,'wood');
          soffit(b-.16,b,'concrete');
          rect('glass',a,b-.16,.52,7,d);
          rect('wood',a,b-.16,3.35,3.57,d);
          rect('wood',b-.16,b,.52,7,d);
          quad(g,'concrete',point(a,.52),point(b,.52),point(b,.52,d),point(a,.52,d));
        }
        for (const a of [d,w-d]) {
          for(let k=1;k<curve.length;k++) {
            const [l,h]=curve[k-1], [r,t]=curve[k];
            const face = [point(a,.52,l),point(a,h,l),point(a,t,r),point(a,.52,r)];
            quad(g,'wood',...(a===d ? face.reverse() : face));
          }
        }
        rect('white',0,w,6,6.52);
        rect('concrete',0,w,6.52,8.6);
        if(g.detail===2) recessedCourse(g,{w,point,rect},{wall:'concrete',lining:'concrete',sill:8.6,head:8.9,margin:.5,depth:.22});
        else rect('concrete',0,w,8.6,8.9);
        rect('concrete',0,w,8.9,top-3);
      } else {
        if (g.detail===2 && w>2) {
          // Recessed concrete plinth course along the ground storeys.
          rect('concrete',0,w,0,.14);
          recessedCourse(g,{w,point,rect},{wall:'concrete',lining:'concrete',sill:.14,head:.52,margin:.38,depth:.28});
        } else rect('concrete',0,w,0,.52);
        const floors = i===1 ? 4 : 1, step=(top-3.52)/floors;
        for (let j=0;j<floors;j++) {
          const y=.52+step*j;
          bays('concrete','glass','wood',y,y+step-.65,6.1,.86,g.detail===2 ? .85 : .55,g.detail===2 ? 3 : 2);
          if(g.detail===2 && w>2) recessedCourse(g,{w,point,rect},{wall:'concrete',lining:'concrete',sill:y+step-.58,head:y+step-.28,margin:.5,depth:.22});
          else rect('concrete',0,w,y+step-.65,y+step);
        }
      }
      if (g.detail===2 && !cam) bays('concrete','glass','wood',top-3,top-.94,4.8,.89,.68,2);
      else bays('concrete','glass','wood',top-3,top-.94,4.8,.89,.42,1);
      if (g.detail===2 && i===1 && w>8) {
        rect('concrete',0,w,top-.94,top-.72);
        recessedCourse(g,{w,point,rect},{wall:'concrete',lining:'white',sill:top-.72,head:top-.48,margin:.45,depth:.26});
        rect('concrete',0,w,top-.48,top);
      } else rect('concrete',0,w,top-.94,top);
    });
    if(g.detail===2) {
      if(i===0) {
        parapet(g,part,11,.46,.34);
        for(const [x,z] of [[-18,-36],[18,-36],[-18,36],[18,36]])
          skylight(g,x,z,4.6,2.4,11,.66);
      }
      if(i===2) {
        parapet(g,part,13,.46,.34);
        for(const [x,z,w,d] of [[-70,181,3.6,2.2],[-95,181,3.6,2.2],[-150,182,3,1.8]])
          skylight(g,x,z,w,d,13,.62);
      }
    }
  }
}

function oculus(g,{w,point,rect}) {
  const centre=w/2, y=7.55, r=4.4, size=5.6;
  rect('white',0,centre-size,0,15.1);
  rect('white',centre+size,w,0,15.1);
  rect('white',centre-size,centre+size,0,y-size);
  rect('white',centre-size,centre+size,y+size,15.1);
  const count=g.detail ? 48 : 16;
  const centrePoint=point(centre,y,1.22);
  function ray(i) {
    const angle=i*TAU/count, x=Math.cos(angle), v=Math.sin(angle);
    const at=(s,d=0)=>point(centre+s*x,y+s*v,d);
    return [at(size/Math.max(Math.abs(x),Math.abs(v))),at(r+.47),at(r+.31,.23),
      at(r,.91),at(r,1.22)];
  }
  for (let i=0;i<count;i++) {
    const a=ray(i), b=ray(i+1);
    for (let j=0;j<4;j++) quad(g,j===2 ? 'concrete':'white',a[j],b[j],b[j+1],a[j+1]);
    triangle(g,'glass',centrePoint,a[4],b[4]);
  }
}

export function champalimaud(g,parts,h) {
  for (const part of parts) {
    // The lower block is contained in the auditorium. Avoid coincident walls.
    if (part.role==='block') continue;
    if (part.role==='garden') {
      const [x,z]=part.at;
      for (const sign of [-1,1]) g.box('sandstone',x+sign*3.8,0,z+14,1.6,6.9+sign*.5,2.25,sign*.18);
      continue;
    }
    const hall=part.role==='auditorium', top=hall ? 15.1 : h;
    roof(g,part,'concrete',top);
    walls(g,part,face=>{
      const {i,w,point,rect,bays}=face;
      if (hall && i===2) return oculus(g,face);
      const glazed=hall ? i===1 : i>=4 && i<=13;
      if (g.detail===2) {
        // Recessed sandstone plinth course along every long face.
        rect('sandstone',0,w,0,.14);
        recessedCourse(g,{w,point,rect},{wall:'sandstone',lining:'sandstone',sill:.14,head:.54,margin:.35,depth:.28});
      } else rect('sandstone',0,w,0,.54);
      bays('white','glass','concrete',.54,4.65,5,glazed ? (g.detail===2 ? 1.25 : .86) : (g.detail===2 ? .62 : .4),.32,g.detail===2 && glazed ? 3 : 2);
      rect('white',0,w,4.65,5.25);
      bays('white','glass','concrete',5.25,glazed ? 10.95 : 7.25,4.5,glazed ? (g.detail===2 ? 1.35 : .91) : (g.detail===2 ? .88 : .68),.18,g.detail===2 && glazed ? 3 : 2);
      rect('white',0,w,glazed?10.95:7.25,11.3);
      rect('concrete',0,w,11.3,11.54);
      if (g.detail===2 && w>12) {
        // Shadow course cuts into the upper white band below the sandstone cap.
        const sill=top-1.15, head=top-.85;
        rect('white',0,w,11.54,sill);
        recessedCourse(g,{w,point,rect},{wall:'white',lining:'concrete',sill,head,margin:.5,depth:.28});
        rect('white',0,w,head,top-.44);
      } else rect('white',0,w,11.54,top-.44);
      rect('sandstone',0,w,top-.44,top);
    });
  }
}

export function ccb(g,parts,h) {
  const blocks=parts.filter(p=>p.role==='block');
  for (const part of parts) {
    if (part.role==='site') continue;
    const block=part.role==='block';
    const top=part.role==='base'||part===blocks.at(-1) ? 8.3 :
      block ? Math.min(h,(part.h??10)+7) : 13.2;
    const base=block ? 7.5 : 0;
    roof(g,part,'concrete',top);
    walls(g,part,({w,rect,bays})=>{
      if (block) {
        if (top>15 && w>7) {
          rect('sandstone',0,w,base,top-3.5);
          bays('sandstone','glass','lioz',top-3.5,top-1.6,4,.34,.22,1);
          rect('sandstone',0,w,top-1.6,top-.37);
        } else rect('sandstone',0,w,base,top-.37);
      } else {
        const portal=w>22;
        rect('lioz',0,w,0,.52);
        bays('sandstone','glass','lioz',.52,4.3,portal ? 9 : 5,portal ? .61 : .3,.51,portal ? 3 : 0);
        rect('sandstone',0,w,4.3,5.26);
        rect('lioz',0,w,5.26,5.54);
        bays('sandstone','glass','lioz',5.54,7.44,4.4,.32,.27,1);
        rect('sandstone',0,w,7.44,top-.37);
      }
      rect('lioz',0,w,top-.37,top);
    });
  }
}
