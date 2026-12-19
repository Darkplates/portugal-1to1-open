import { quad, triangle, TAU } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { doors, sash } from './w342-courts.js';
import { recessedCourse } from './w342-relief.js';
import { arch } from './w342-industrial.js';

// A roof skirt or upper storey always starts on a closed lower deck.
// Coordinates are metres in the survey frame, including courtyard returns.
export function box(x,z,u,v) {
  return {points:[[[x,z],[x,v],[u,v],[u,z]]]};
}

export function hip(g,x,z,u,v,y,h,key='tile') {
  const d=.47*Math.min(u-x,v-z);
  const a=[[x,y,z],[x,y,v],[u,y,v],[u,y,z]];
  const b=[[x+d,h,z+d],[x+d,h,v-d],[u-d,h,v-d],[u-d,h,z+d]];
  for (let i=0;i<4;i++) {
    const j=(i+1)%4;
    quad(g,key,a[i],a[j],b[j],b[i]);
  }
  quad(g,key,...b);
}

export function foot(g,p) {
  return g.geographicElevation ? Math.min(...p.vertexGround)-.4 : 0;
}

// Keep the opening rhythm at middle distance. Only near views have
// individual cut reveals, jambs and rails on the secondary elevations.
export function storey(g,f,key,b,t,pitch=5,trim='lioz',depth=.29,sillShare=.23) {
  const {w,rect,bays}=f;
  if (!g.detail || w<3.12) return rect(key,0,w,b,t);
  const sill=b+(t-b)*sillShare, lintel=t-(t-b)*.21;
  rect(key,0,w,b,sill);
  bays(key,'dark',trim,sill,lintel,pitch,.47,g.detail===2 ? depth : 0,1);
  rect(key,0,w,lintel,t-.28);
  rect(trim,0,w,t-.28,t);
}

export function noble(g,f,key,b,t,n,balcony=false,sashDepth=.45,balconyDepth=.77) {
  const {w,rect,recess}=f;
  for (let j=0;j<n;j++) {
    const a=j*w/n,c=(j+1)*w/n,m=(c-a)*.22;
    rect('lioz',a,a+.32,b,t);
    rect('lioz',c-.32,c,b,t);
    if (!balcony) sash(g,f,key,'lioz',a+.32,c-.32,b,t,sashDepth);
    else {
      rect(key,a+.32,a+m,b,t);
      rect(key,c-m,c-.32,b,t);
      rect('lioz',a+m,c-m,b,b+.34);
      recess('dark','lioz',a+m,c-m,b+.34,t-.38,balconyDepth,2);
      rect('lioz',a+m,c-m,t-.38,t);
      if (g.detail) {
        rect('dark',a+m,c-m,b+1.24,b+1.46,.12);
        if (g.detail===2) for (let k=1;k<7;k++) {
          const u=a+m+(c-a-2*m)*k/7;
          rect('dark',u-.06,u+.06,b+.34,b+1.24,.12);
        }
      }
    }
  }
}

function belfry(g,p,b,h,key) {
  const [[x,z],,[u,v]]=p.points[0];
  const sill=h-8.47,top=h-3.54;
  walls(g,p,f=>{
    const {w,rect}=f;
    rect('lioz',0,w,b,b+.47);
    if (sill>b+4) {
      rect(key,0,w,b+.47,sill-3.51);
      noble(g,f,key,sill-3.51,sill-.42,1);
    } else rect(key,0,w,b+.47,sill-.42);
    rect('lioz',0,w,sill-.42,sill);
    doors(g,f,key,'lioz',1,sill,top-.54,1.05);
    rect('lioz',0,w,top-.54,top);
  });
  roof(g,p,'lioz',top);
  hip(g,x+.19,z+.19,u-.19,v-.19,top,h-.84,'lioz');
  g.cylinder('lioz',(x+u)/2,h-.84,(z+v)/2,.39,.84,8,.35);
}

function dormer(g,x,z0,y0,y1) {
  const a=x-.9,b=x+.9,d=2.2,rise=.55;
  const wa=x-.52,wb=x+.52,wy0=y0+.24,wy1=y1-.22;
  const south=(u,v,y,h,z)=>quad(g,'lioz',[v,y,z],[u,y,z],[u,h,z],[v,h,z]);
  south(a,wa,y0,y1,z0); south(wb,b,y0,y1,z0);
  south(wa,wb,y0,wy0,z0); south(wa,wb,wy1,y1,z0);
  const p=(u,y,t)=>[u,y,z0+t];
  quad(g,'dark',p(wb,wy0,.14),p(wa,wy0,.14),p(wa,wy1,.14),p(wb,wy1,.14));
  quad(g,'lioz',p(wa,wy0,0),p(wb,wy0,0),p(wb,wy0,.14),p(wa,wy0,.14));
  quad(g,'lioz',p(wb,wy1,0),p(wa,wy1,0),p(wa,wy1,.14),p(wb,wy1,.14));
  quad(g,'lioz',p(wa,wy1,0),p(wa,wy0,0),p(wa,wy0,.14),p(wa,wy1,.14));
  quad(g,'lioz',p(wb,wy0,0),p(wb,wy1,0),p(wb,wy1,.14),p(wb,wy0,.14));
  triangle(g,'lioz',[b,y1,z0],[a,y1,z0],[x,y1+rise,z0]);
  quad(g,'tile',[a,y1,z0+d],[a,y1,z0],[x,y1+rise,z0],[x,y1+rise,z0+d]);
  quad(g,'tile',[b,y1,z0+d],[b,y1,z0],[x,y1+rise,z0],[x,y1+rise,z0+d]);
  triangle(g,'lioz',[a,y1,z0+d],[b,y1,z0+d],[x,y1+rise,z0+d]);
  quad(g,'lioz',[a,y0,z0],[a,y0,z0+d],[a,y1,z0+d],[a,y1,z0]);
  quad(g,'lioz',[b,y0,z0+d],[b,y0,z0],[b,y1,z0],[b,y1,z0+d]);
}

export function necessidades(g,[p,chapel],h) {
  const key='rosePlaster',low=foot(g,p);
  // The Largo is about eight metres below the interior anchor. Keep
  // the entrance at the surveyed street grade, not at courtyard height.
  const entrance=g.geographicElevation ? -7.65 : .16;
  walls(g,p,f=>{
    const {i,w,outer,rect}=f;
    if (outer && i===83) {
      rect('lioz',0,w,low,entrance+.38);
      doors(g,f,'lioz','lioz',1,entrance+.38,entrance+6.6,1.7);
      rect('lioz',0,w,entrance+6.6,5.51);
      noble(g,f,'lioz',5.51,9.25,1,false,.8);
      // The stone chapel entrance is crowned by a low terrace rail.
      // Keep even the outer edge behind the surveyed frontage.
      const {point}=f,a=.49,b=w-.49,d=.22;
      const beam=(u,v,base,top)=>{
        rect('lioz',u,v,base,top,d);
        quad(g,'lioz',point(v,base,d+.19),point(u,base,d+.19),point(u,top,d+.19),point(v,top,d+.19));
        quad(g,'lioz',point(u,top,d),point(v,top,d),point(v,top,d+.19),point(u,top,d+.19));
        quad(g,'lioz',point(u,base,d),point(u,top,d),point(u,top,d+.19),point(u,base,d+.19));
        quad(g,'lioz',point(v,base,d+.19),point(v,top,d+.19),point(v,top,d),point(v,base,d));
      };
      beam(a,b,9.25,9.42);
      beam(a,b,10.05,10.2);
      const count=[4,6,9][g.detail];
      for(let j=0;j<count;j++){
        const x=a+.12+(b-a-.24)*j/(count-1);
        beam(x-.11,x+.11,9.42,10.05);
      }
      return;
    }
    if (outer && [0,2,3,4,5,7,9,81].includes(i)) {
      if (g.detail===2) {
        rect('lioz',0,w,low,entrance+.1);
        recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:entrance+.1,head:entrance+.52,margin:.3,depth:.3});
      } else rect('lioz',0,w,low,entrance+.52);
      const n=({0:4,2:3,3:1,4:1,5:3,7:4,9:5,81:3})[i];
      const belt=entrance+(9.25-entrance)*.45;
      if (i===3 || i===4) doors(g,f,key,'lioz',1,entrance+.52,belt,1.3);
      else storey(g,f,key,entrance+.52,belt,4.54,'lioz',.68);
      if (g.detail) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:belt,head:belt+.43,margin:.3,depth:.38});
      else rect('lioz',0,w,belt,belt+.43);
      noble(g,f,key,belt+.43,8.07,n,true,.78,1.28);
      rect(key,0,w,8.07,8.78);
      rect('lioz',0,w,8.78,8.89);
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:8.89,head:9.06,margin:.26,depth:.38});
      rect('lioz',0,w,9.06,9.25);
    } else {
      const start=g.geographicElevation ? Math.min(7.84,Math.max(-7,1-f.point(w/2,0)[2]*.13)) : .18;
      rect('lioz',0,w,low,start+.24);
      if (start<1) {
        storey(g,f,key,start+.24,4.7,5.2,'lioz',.64);
        storey(g,f,key,4.7,9.25,5.2,'lioz',.64);
      } else rect(key,0,w,start+.24,9.25);
    }
  });
  roof(g,p,'tile',9.25);
  // The chapel apse and nave share the main podium. Its front projection
  // occupies the narrow western spur of the palace relation.
  walls(g,chapel,f=>{
    f.rect('lioz',0,f.w,9.25,10.06);
    storey(g,f,'lioz',10.06,13.95,6,'lioz',.64);
    if (g.detail) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:13.95,head:14.4,margin:.3,depth:.36});
    else f.rect('lioz',0,f.w,13.95,14.4);
  });
  roof(g,chapel,'tile',14.4);
  hip(g,-36.92,36.64,-31.85,50.1,14.4,17.35);
  belfry(g,box(-41.51,53.35,-34.95,61.78),14.4,h,'lioz');
  hip(g,-26.91,46.84,28,58.74,9.25,13.43);
  hip(g,-26.85,12.41,-14.5,46.6,9.25,13.74);
  hip(g,11,12.4,24.84,46.5,9.25,13.74);
  hip(g,-45.9,-3.69,47.5,3.54,9.25,12.82);
  if (g.detail) {
    // Rose-plaster chimneys with lioz caps break the hipped roofs behind
    // the Largo front; the chapel chimney is dressed lioz throughout.
    for (const [cx,cz,top,stack] of [
      [-34.39,43.37,17.35,'lioz'],[0.55,52.79,13.43,key],[17.92,29.45,13.74,key],
      [-20.68,29.51,13.74,key],[0.8,-0.08,12.82,key],
      [9.5,52.79,13.43,key],[-20.7,22,13.74,key]]) {
      const a=.5,b=.62,y0=top-1.3,y1=top+1.05,y2=top+1.3;
      quad(g,stack,[cx+a,y0,cz-a],[cx-a,y0,cz-a],[cx-a,y1,cz-a],[cx+a,y1,cz-a]);
      quad(g,stack,[cx-a,y0,cz+a],[cx+a,y0,cz+a],[cx+a,y1,cz+a],[cx-a,y1,cz+a]);
      quad(g,stack,[cx+a,y0,cz+a],[cx+a,y0,cz-a],[cx+a,y1,cz-a],[cx+a,y1,cz+a]);
      quad(g,stack,[cx-a,y0,cz-a],[cx-a,y0,cz+a],[cx-a,y1,cz+a],[cx-a,y1,cz+a]);
      quad(g,'lioz',[cx+a,y1,cz-a],[cx-a,y1,cz-a],[cx-b,y2,cz-b],[cx+b,y2,cz-b]);
      quad(g,'lioz',[cx-a,y1,cz+a],[cx+a,y1,cz+a],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
      quad(g,'lioz',[cx+a,y1,cz+a],[cx+a,y1,cz-a],[cx+b,y2,cz-b],[cx+b,y2,cz+b]);
      quad(g,'lioz',[cx-a,y1,cz-a],[cx-a,y1,cz+a],[cx-b,y2,cz+b],[cx-b,y2,cz+b]);
      quad(g,'lioz',[cx-b,y2,cz-b],[cx+b,y2,cz-b],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
    }
  }
  // Upper convent range follows the hill behind the palace.
  for (const [x,z,u,v] of [[-54.1,-75.1,5.5,-65.7],[-53.45,-65.6,-38,-18.96],
    [-26.77,-65.51,5.61,-36.51],[6.24,-75.32,41.45,-64.58]]) {
    const block=box(x,z,u,v);
    walls(g,block,f=>{
      if (g.detail===2) {
        storey(g,f,key,9.25,14.75,5.45,'lioz',.72);
        recessedCourse(g,f,{wall:key,lining:'lioz',sill:14.75,head:15.1,margin:.4,depth:.3});
        f.rect(key,0,f.w,15.1,15.2);
      } else if (g.detail) {
        storey(g,f,key,9.25,14.82,5.45,'lioz',.66);
        f.rect('lioz',0,f.w,14.82,15.2);
      } else {
        storey(g,f,key,9.25,14.82,5.45,'lioz',.66);
        f.rect('lioz',0,f.w,14.82,15.2);
      }
    });
    roof(g,block,'tile',15.2);
    hip(g,x,z,u,v,15.2,18.75);
  }
  if (g.detail) for (const x of [-20,-9,2,13,21]) dormer(g,x,48.4,10.3,12.1);
  if (g.detail) {
    // Rose-plaster chimneys with lioz caps on the upper convent ranges.
    for (const [cx,cz] of [[-45.72,-42.28],[-10.58,-51],[23.84,-69.95],
      [-45.5,-32],[30,-70]]) {
      const a=.5,b=.62,y0=17.4,y1=19.55,y2=19.8;
      quad(g,key,[cx+a,y0,cz-a],[cx-a,y0,cz-a],[cx-a,y1,cz-a],[cx+a,y1,cz-a]);
      quad(g,key,[cx-a,y0,cz+a],[cx+a,y0,cz+a],[cx+a,y1,cz+a],[cx-a,y1,cz+a]);
      quad(g,key,[cx+a,y0,cz+a],[cx+a,y0,cz-a],[cx+a,y1,cz-a],[cx+a,y1,cz+a]);
      quad(g,key,[cx-a,y0,cz-a],[cx-a,y0,cz+a],[cx-a,y1,cz+a],[cx-a,y1,cz+a]);
      quad(g,'lioz',[cx+a,y1,cz-a],[cx-a,y1,cz-a],[cx-b,y2,cz-b],[cx+b,y2,cz-b]);
      quad(g,'lioz',[cx-a,y1,cz+a],[cx+a,y1,cz+a],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
      quad(g,'lioz',[cx+a,y1,cz+a],[cx+a,y1,cz-a],[cx+b,y2,cz-b],[cx+b,y2,cz+b]);
      quad(g,'lioz',[cx-a,y1,cz-a],[cx-a,y1,cz+a],[cx-b,y2,cz+b],[cx-b,y2,cz+b]);
      quad(g,'lioz',[cx-b,y2,cz-b],[cx+b,y2,cz-b],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
    }
  }
}

// Revolve the mapped dome outlines about their own centres. An angular
// subset of the original ring is enough for the two more distant levels.
function cupola(g,p,y,rise,key) {
  const ring=p.points[0].filter((_,i)=>!(i%[4,2,1][g.detail]));
  const n=[4,6,10][g.detail];
  const at=(i,k)=>{
    const [x,z]=ring[i%ring.length], a=TAU*k/(4*n);
    return [p.x+(x-p.x)*Math.cos(a),y+rise*Math.sin(a),p.z+(z-p.z)*Math.cos(a)];
  };
  for (let i=0;i<ring.length;i++) for (let k=0;k<n;k++) {
    if (k===n-1) triangle(g,key,at(i,k),at(i+1,k),at(i,k+1));
    else quad(g,key,at(i,k),at(i+1,k),at(i+1,k+1),at(i,k+1));
  }
}

export function mosque(g,[p,libraryDome,prayerDome,entryDome,tower,hall,steps,porch,library,link,school],h) {
  const bottom=foot(g,p),base=.41;
  walls(g,p,f=>{
    const {w,rect}=f;
    rect('straw',0,w,bottom,base);
    if (f.outer && (f.i===7 || f.i===8)) {
      // Both short entrance edges meet the mapped stair strip.
      const {point,recess}=f,margin=.42,depth=steps.d*.76;
      rect('straw',0,margin,base,4.65);
      rect('straw',w-margin,w,base,4.65);
      recess('dark','straw',margin,w-margin,base,4.65,depth,3);
      if (g.detail) {
        const n=g.detail===2 ? 8 : 4;
        const at=(a,k,j)=>point(a,base+1.27*k/n,depth*j/n);
        for (let k=0;k<n;k++) {
          quad(g,'straw',at(margin,k,k),at(w-margin,k,k),at(w-margin,k+1,k),at(margin,k+1,k));
          quad(g,'straw',at(margin,k+1,k),at(w-margin,k+1,k),at(w-margin,k+1,k+1),at(margin,k+1,k+1));
        }
      }
    } else storey(g,f,'ochre',base,4.65,4.51,'straw',.29,.30);
    if(f.outer && (f.i===7 || f.i===8) && w>4.5) {
      const centre=w/2,r=Math.min(1.43,w*.28),rim=.36;
      rect('ochre',0,centre-r-rim,4.65,9.31);
      rect('ochre',centre+r+rim,w,4.65,9.31);
      arch(g,f,'ochre','straw','dark',centre,r,4.65,7.07,1.62,9.31,rim,.72,true);
    } else if (w>4.5 && f.outer) doors(g,f,'ochre','straw',Math.max(1,Math.floor(w/4.55)),4.65,9.31,.57);
    else rect('ochre',0,w,4.65,9.31);
    rect('straw',0,w,9.31,9.79);
  });
  roof(g,p,'straw',9.79);
  for (const [part,b,t] of [[school,9.79,11.44],[library,11.44,15.2],
    [link,9.79,12.16],[hall,9.79,14.71],[porch,9.79,12.84]]) {
    walls(g,part,f=>{
      const {rect,w,bays}=f;
      if (t-b>3 && g.detail) bays('straw','dark','ochre',b,t-.49,3.16,.33,.15,1);
      else rect('straw',0,w,b,t-.49);
      rect('ochre',0,w,t-.49,t);
    });
    roof(g,part,'ochre',t);
  }
  cupola(g,libraryDome,15.2,4.68,'turquoise');
  cupola(g,prayerDome,14.71,7.44,'turquoise');
  cupola(g,entryDome,12.84,2.77,'turquoise');
  const {x,z}=tower,n=[8,12,16][g.detail];
  walls(g,tower,f=>{
    const {w,rect,bays}=f;
    rect('ochre',0,w,11.44,17.53);
    bays('straw','dark','ochre',17.53,24.34,3,.32,.28);
    rect('ochre',0,w,24.34,25.32);
  });
  roof(g,tower,'straw',25.32);
  g.cylinder('straw',x,25.32,z,3.21,1.12,n);
  g.cylinder('ochre',x,26.44,z,2.21,4.24,n);
  g.cylinder('dark',x,30.68,z,2.36,.41,n);
  g.cylinder('turquoise',x,31.09,z,2.32,h-32.21,n,.09);
  g.cylinder('dark',x,h-1.12,z,.15,1.12,n,.32);
}

export function odivelas(g,[p],h) {
  const low=foot(g,p);
  walls(g,p,f=>{
    const {w,i,rect,outer}=f;
    if (g.detail===2) {
      const mid=low+(.43-low)*.45;
      rect('lioz',0,w,low,mid);
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:mid,head:.43,margin:.3,depth:.28});
    } else rect('lioz',0,w,low,.43);
    if (!outer && w>7) doors(g,f,'white','lioz',Math.floor(w/4.35),.43,5.06,1.0);
    else if (outer && i===26) {
      const step=w/5;
      const bay=j=>({...f,w:step,point:(u,y,d)=>f.point(j*step+u,y,d),
        rect:(k,a,b,y,t,d)=>rect(k,j*step+a,j*step+b,y,t,d)});
      // Keep the side arcade and give the south doorway a pointed stone
      // surround on its own plane, as in the surviving medieval portal.
      for (const j of [0,1,3,4]) doors(g,bay(j),'white','lioz',1,.43,4.79,1.45);
      const centre=2.5*step,r=Math.min(1.46,step*.27),rim=.36;
      rect('white',2*step,centre-r-rim,.43,4.79);
      rect('white',centre+r+rim,3*step,.43,4.79);
      arch(g,f,'white','lioz','dark',centre,r,.43,2.52,1.67,4.79,rim,1.6,true);
      recessedCourse(g,f,{wall:'white',lining:'lioz',sill:4.79,head:5.06,margin:.31,depth:.42});
    }
    else storey(g,f,'white',.43,5.06,5,'lioz',.62);
    if (outer && g.detail) {
      storey(g,f,'white',5.06,9.85,4.51,'lioz',.68);
      recessedCourse(g,f,{wall:'white',lining:'lioz',sill:9.85,head:10.31,margin:.31,depth:.38});
    } else storey(g,f,'white',5.06,10.31,4.51,'lioz',.68);
  });
  roof(g,p,'tile',10.31);
  // Long south nave, projecting belfry, and paired cloister ranges.
  const nave=box(-7.65,68.15,56.9,91.74);
  walls(g,nave,f=>{
    if (f.i===1) {
      f.rect('white',0,f.w,10.31,11.27);
      doors(g,f,'white','lioz',9,11.27,15.54,.95);
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:15.54,head:15.76,margin:.34,depth:.38});
    } else if (g.detail) {
      storey(g,f,'white',10.31,15.35,5,'lioz',.65);
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:15.35,head:15.76,margin:.32,depth:.36});
    } else storey(g,f,'white',10.31,15.76,5,'lioz',.65);
  });
  roof(g,nave,'tile',15.76);
  hip(g,-7.65,68.15,56.9,91.74,15.76,19.84);
  const belfryPart=box(43.2,96.75,53.37,107.61);
  belfry(g,belfryPart,10.31,h,'white');
  if (g.detail) {
    // Whitewashed chimneys with lioz caps on the nave hip and the
    // cloister ranges nearest the south front.
    for (const [cx,cz,y0,y1,y2] of [
      [16.6,79.95,18.3,20.75,21.0],[32.6,79.95,18.3,20.75,21.0],
      [19.46,26.56,12.2,14.65,14.9],[38.89,26.0,12.2,14.65,14.9],
      [16.8,65.55,12.2,14.65,14.9],[58.72,35.69,12.2,14.65,14.9],
      [57.3,-28.05,12.2,14.65,14.9],[-38.37,-85.97,12.2,14.65,14.9]]) {
      const a=.5,b=.62;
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
  for (const [x,z,u,v] of [[-20.9,-27.1,1.8,82.31],[2,-27.3,36.8,-10.54],
    [2,18.67,36.92,34.45],[32.29,-10.13,45.48,62.12],[2,63.14,31.6,67.96],
    [-15.44,-91.33,-4.43,-27.47],[-61.02,-91.35,-15.73,-80.6],[-60.7,-60.2,-16.46,-49.61],
    [46.51,29.7,70.93,41.68],[45.81,-37.32,68.8,-18.79]]) {
    hip(g,x,z,u,v,10.31,13.63);
  }
  // Additional whitewashed chimneys with lioz caps on the cloister
  // range ridges carry the monastery silhouette at every distance.
  for (const [cx,cz] of [[-9.55,20],[-9.55,55],[15,-18.9],[25,-18.9],[19,26.5],[-10,-45]]) {
    const a=.5,b=.62,y0=12.2,y1=14.65,y2=14.9;
    quad(g,'white',[cx+a,y0,cz-a],[cx-a,y0,cz-a],[cx-a,y1,cz-a],[cx+a,y1,cz-a]);
    quad(g,'white',[cx-a,y0,cz+a],[cx+a,y0,cz+a],[cx+a,y1,cz+a],[cx-a,y1,cz+a]);
    quad(g,'white',[cx+a,y0,cz+a],[cx+a,y0,cz-a],[cx+a,y1,cz-a],[cx+a,y1,cz+a]);
    quad(g,'white',[cx-a,y0,cz-a],[cx-a,y0,cz+a],[cx-a,y1,cz+a],[cx-a,y1,cz-a]);
    quad(g,'lioz',[cx+a,y1,cz-a],[cx-a,y1,cz-a],[cx-b,y2,cz-b],[cx+b,y2,cz-b]);
    quad(g,'lioz',[cx-a,y1,cz+a],[cx+a,y1,cz+a],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
    quad(g,'lioz',[cx+a,y1,cz+a],[cx+a,y1,cz-a],[cx+b,y2,cz-b],[cx+b,y2,cz+b]);
    quad(g,'lioz',[cx-a,y1,cz-a],[cx-a,y1,cz+a],[cx-b,y2,cz+b],[cx-b,y2,cz-b]);
    quad(g,'lioz',[cx-b,y2,cz-b],[cx+b,y2,cz-b],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
  }
  // Three lioz ridge crosses over the raised nave, kept below the
  // belfry crest, give the monastery roof its devotional skyline.
  for (const cx of [7,25,42]) {
    const cz=80.0, a=.34, s=.13;
    quad(g,'lioz',[cx+a,19.78,cz-a],[cx-a,19.78,cz-a],[cx-a,20.32,cz-a],[cx+a,20.32,cz-a]);
    quad(g,'lioz',[cx-a,19.78,cz+a],[cx+a,19.78,cz+a],[cx+a,20.32,cz+a],[cx-a,20.32,cz+a]);
    quad(g,'lioz',[cx+a,19.78,cz+a],[cx+a,19.78,cz-a],[cx+a,20.32,cz-a],[cx+a,20.32,cz+a]);
    quad(g,'lioz',[cx-a,19.78,cz-a],[cx-a,19.78,cz+a],[cx-a,20.32,cz+a],[cx-a,20.32,cz-a]);
    for (const [u,v] of [[-s,s],[s,s],[s,-s],[-s,-s]]) {
      // Vertical shaft and cross arm share the same small square section.
      void u; void v;
    }
    quad(g,'lioz',[cx+s,20.32,cz-s],[cx-s,20.32,cz-s],[cx-s,21.65,cz-s],[cx+s,21.65,cz-s]);
    quad(g,'lioz',[cx-s,20.32,cz+s],[cx+s,20.32,cz+s],[cx+s,21.65,cz+s],[cx-s,21.65,cz+s]);
    quad(g,'lioz',[cx+s,20.32,cz+s],[cx+s,20.32,cz-s],[cx+s,21.65,cz-s],[cx+s,21.65,cz+s]);
    quad(g,'lioz',[cx-s,20.32,cz-s],[cx-s,20.32,cz+s],[cx-s,21.65,cz+s],[cx-s,21.65,cz-s]);
    const yb=20.75, yt=21.05, arm=.55;
    quad(g,'lioz',[cx+arm,yb,cz+s],[cx-arm,yb,cz+s],[cx-arm,yt,cz+s],[cx+arm,yt,cz+s]);
    quad(g,'lioz',[cx-arm,yb,cz-s],[cx+arm,yb,cz-s],[cx+arm,yt,cz-s],[cx-arm,yt,cz-s]);
    quad(g,'lioz',[cx+arm,yt,cz-s],[cx-arm,yt,cz-s],[cx-arm,yt,cz+s],[cx+arm,yt,cz+s]);
    quad(g,'lioz',[cx-arm,yb,cz-s],[cx+arm,yb,cz-s],[cx+arm,yb,cz+s],[cx-arm,yb,cz+s]);
    quad(g,'lioz',[cx+arm,yb,cz+s],[cx+arm,yb,cz-s],[cx+arm,yt,cz-s],[cx+arm,yt,cz+s]);
    quad(g,'lioz',[cx-arm,yb,cz-s],[cx-arm,yb,cz+s],[cx-arm,yt,cz+s],[cx-arm,yt,cz-s]);
  }
  if (g.detail) {
    // Gothic tracery in the nine tall bays of the raised south nave and
    // stepped lioz buttresses on the piers between them, projecting into
    // the forecourt inside the surveyed monastery plan.
    const bays=9, span=56.9-(-7.65), step=span/bays;
    walls(g,nave,f=>{
      if (f.i!==1) return;
      for (let j=0;j<bays;j++) {
        const x=(j+.5)*step, r=step*.31, sill=11.27, spring=15.54-1.1529-.35-.18;
        if (g.detail===2) {
          f.rect('lioz',x-r*.52-.09,x-r*.52+.09,sill,13.24,.55);
          f.rect('lioz',x+r*.52-.09,x+r*.52+.09,sill,13.24,.55);
          f.rect('lioz',x-.14,x+.14,sill,spring+.84,.55);
          f.rect('lioz',x-r+.16,x+r-.16,13.25,13.47,.55);
        } else {
          f.rect('lioz',x-.15,x+.15,sill,spring+.55,.55);
          f.rect('lioz',x-r+.2,x+r-.2,13.32,13.5,.55);
        }
      }
      const stages=g.detail===2 ?
        [[.58,.30,10.31,13.1,.5],[.40,.22,13.05,14.35,.35]] :
        [[.54,.28,10.31,13.8,.55]];
      const at=(u,y,d)=>f.point(u,y,d);
      for (let j=1;j<bays;j++) {
        const a=j*step;
        for (const [hw,proj,y0,y1,rise] of stages) {
          quad(g,'lioz',at(a-hw,y0,-proj),at(a+hw,y0,-proj),at(a+hw,y1,-proj),at(a-hw,y1,-proj));
          quad(g,'lioz',at(a-hw,y0,0),at(a-hw,y0,-proj),at(a-hw,y1,-proj),at(a-hw,y1+rise,0));
          quad(g,'lioz',at(a+hw,y0,-proj),at(a+hw,y0,0),at(a+hw,y1+rise,0),at(a+hw,y1,-proj));
          quad(g,'lioz',at(a-hw,y1,-proj),at(a+hw,y1,-proj),at(a+hw,y1+rise,0),at(a-hw,y1+rise,0));
        }
      }
    });
    // Tile-roofed lioz dormers on the south slope of the raised nave.
    const roofAt=z=>15.76+(19.84-15.76)*(91.74-z)/(91.74-80.65);
    for (const cx of [3.5, 10, 16.5, 23, 29.5, 36, 42.5, 49]) {
      const zf=87.0, zb=zf-1.8, yBase=roofAt(zf)-.1;
      if (g.detail===2) {
        const hw=.72, yE=yBase+1.05, yP=yBase+1.55, wy0=yBase+.28, wy1=yE-.22, ww=.42;
        const panel=(u,v,y,h,z)=>quad(g,'lioz',[u,y,z],[v,y,z],[v,h,z],[u,h,z]);
        panel(cx-hw,cx+ww,yBase,wy0,zf); panel(cx-hw,cx+ww,wy1,yE,zf);
        panel(cx-hw,cx-ww,wy0,wy1,zf); panel(cx+ww,cx+hw,wy0,wy1,zf);
        quad(g,'dark',[cx-ww,wy0,zf-.08],[cx+ww,wy0,zf-.08],[cx+ww,wy1,zf-.08],[cx-ww,wy1,zf-.08]);
        triangle(g,'lioz',[cx-hw,yE,zf],[cx+hw,yE,zf],[cx,yP,zf]);
        quad(g,'lioz',[cx-hw,yBase,zf],[cx-hw,yE,zf],[cx-hw,yE,zb],[cx-hw,yBase,zb]);
        quad(g,'lioz',[cx+hw,yBase,zb],[cx+hw,yE,zb],[cx+hw,yE,zf],[cx+hw,yBase,zf]);
        quad(g,'tile',[cx,yP,zf],[cx,yP,zb],[cx-hw,yE,zb],[cx-hw,yE,zf]);
        quad(g,'tile',[cx,yP,zb],[cx,yP,zf],[cx+hw,yE,zf],[cx+hw,yE,zb]);
      } else {
        const hw=.66, yE=yBase+.95, yP=yBase+1.4;
        quad(g,'lioz',[cx-hw,yBase,zf],[cx+hw,yBase,zf],[cx+hw,yE,zf],[cx-hw,yE,zf]);
        triangle(g,'lioz',[cx-hw,yE,zf],[cx+hw,yE,zf],[cx,yP,zf]);
        quad(g,'tile',[cx,yP,zf],[cx,yP,zb],[cx-hw,yE,zb],[cx-hw,yE,zf]);
        quad(g,'tile',[cx,yP,zb],[cx,yP,zf],[cx+hw,yE,zf],[cx+hw,yE,zb]);
      }
    }
    // Lioz parapet balustrade over the south nave eave: two rails and
    // square posts step in from the roof edge, inside the mapped fabric.
    {
      const x0=-6.4, x1=55.4, z0=91.29, z1=91.51, zc=91.4;
      const rail=(y,h)=>{
        quad(g,'lioz',[x0,y,z0],[x1,y,z0],[x1,y+h,z0],[x0,y+h,z0]);
        quad(g,'lioz',[x1,y,z1],[x0,y,z1],[x0,y+h,z1],[x1,y+h,z1]);
        quad(g,'lioz',[x0,y+h,z0],[x1,y+h,z0],[x1,y+h,z1],[x0,y+h,z1]);
        quad(g,'lioz',[x0,y,z1],[x1,y,z1],[x1,y,z0],[x0,y,z0]);
      };
      rail(15.82,.16); rail(16.72,.18);
      const posts=g.detail===2 ? 27 : 14, a=.075;
      for (let j=0;j<posts;j++) {
        const px=x0+(x1-x0)*j/(posts-1);
        quad(g,'lioz',[px+a,15.98,zc-a],[px-a,15.98,zc-a],[px-a,16.72,zc-a],[px+a,16.72,zc-a]);
        quad(g,'lioz',[px-a,15.98,zc+a],[px+a,15.98,zc+a],[px+a,16.72,zc+a],[px-a,16.72,zc+a]);
        quad(g,'lioz',[px+a,15.98,zc+a],[px+a,15.98,zc-a],[px+a,16.72,zc-a],[px+a,16.72,zc+a]);
        quad(g,'lioz',[px-a,15.98,zc-a],[px-a,15.98,zc+a],[px-a,16.72,zc+a],[px-a,16.72,zc-a]);
      }
    }
    // Louvre slats in the four belfry openings.
    const slats=g.detail===2 ? 5 : 3;
    walls(g,belfryPart,f=>{
      const cx=f.w/2, sill=h-8.47, top=h-3.54;
      for (let k=0;k<slats;k++) {
        const y=sill+1.15+k*1.55;
        if (y>top-2.0) break;
        f.rect('lioz',cx-1.62,cx+1.62,y,y+.22,.55);
      }
    });
    // Lioz corner pinnacles on the belfry roof.
    for (const [cx,cz] of [[43.75,97.3],[52.82,97.3],[43.75,107.06],[52.82,107.06]]) {
      const a=.34, y0=18.46, y1=19.35, y2=20.25;
      quad(g,'lioz',[cx+a,y0,cz-a],[cx-a,y0,cz-a],[cx-a,y1,cz-a],[cx+a,y1,cz-a]);
      quad(g,'lioz',[cx-a,y0,cz+a],[cx+a,y0,cz+a],[cx+a,y1,cz+a],[cx-a,y1,cz+a]);
      quad(g,'lioz',[cx+a,y0,cz+a],[cx+a,y0,cz-a],[cx+a,y1,cz-a],[cx+a,y1,cz+a]);
      quad(g,'lioz',[cx-a,y0,cz-a],[cx-a,y0,cz+a],[cx-a,y1,cz+a],[cx-a,y1,cz-a]);
      triangle(g,'lioz',[cx+a,y1,cz-a],[cx-a,y1,cz-a],[cx,y2,cz]);
      triangle(g,'lioz',[cx-a,y1,cz+a],[cx+a,y1,cz+a],[cx,y2,cz]);
      triangle(g,'lioz',[cx+a,y1,cz+a],[cx+a,y1,cz-a],[cx,y2,cz]);
      triangle(g,'lioz',[cx-a,y1,cz-a],[cx-a,y1,cz+a],[cx,y2,cz]);
    }
  }
  if (g.detail) {
    // Stone trumeau and lintel inside the pointed south portal.
    walls(g,p,f=>{
      if (f.i!==26) return;
      const step=f.w/5, centre=2.5*step, r=Math.min(1.46,step*.27);
      f.rect('lioz',centre-.12,centre+.12,.43,2.92,.55);
      f.rect('lioz',centre-r+.12,centre+r-.12,2.92,3.14,.55);
    });
  }
  // Stepped lioz pinnacles cap the eight buttress piers of the raised
  // nave at every distance, and three more whitewashed chimneys with lioz
  // caps continue the cloister roofline.
  for (let j=1;j<9;j++) {
    const cx=-7.65+j*(56.9+7.65)/9, z0=91.76, z1=92.00, x0=cx-.14, x1=cx+.14;
    const y0=14.42, y1=15.3, y2=15.9, zc=(z0+z1)/2;
    quad(g,'lioz',[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0]);
    quad(g,'lioz',[x1,y0,z1],[x0,y0,z1],[x0,y1,z1],[x1,y1,z1]);
    quad(g,'lioz',[x0,y0,z1],[x0,y0,z0],[x0,y1,z0],[x0,y1,z1]);
    quad(g,'lioz',[x1,y0,z0],[x1,y0,z1],[x1,y1,z1],[x1,y1,z0]);
    triangle(g,'lioz',[x0,y1,z0],[x1,y1,z0],[cx,y2,zc]);
    triangle(g,'lioz',[x1,y1,z1],[x0,y1,z1],[cx,y2,zc]);
    triangle(g,'lioz',[x1,y1,z0],[x1,y1,z1],[cx,y2,zc]);
    triangle(g,'lioz',[x0,y1,z1],[x0,y1,z0],[cx,y2,zc]);
  }
  for (const [cx,cz] of [[-9.55,40],[19.4,-18.9],[38.9,26]]) {
    const a=.5,b=.62,y0=12.2,y1=14.65,y2=14.9;
    quad(g,'white',[cx+a,y0,cz-a],[cx-a,y0,cz-a],[cx-a,y1,cz-a],[cx+a,y1,cz-a]);
    quad(g,'white',[cx-a,y0,cz+a],[cx+a,y0,cz+a],[cx+a,y1,cz+a],[cx-a,y1,cz+a]);
    quad(g,'white',[cx+a,y0,cz+a],[cx+a,y0,cz-a],[cx+a,y1,cz-a],[cx+a,y1,cz+a]);
    quad(g,'white',[cx-a,y0,cz-a],[cx-a,y0,cz+a],[cx-a,y1,cz+a],[cx-a,y1,cz-a]);
    quad(g,'lioz',[cx+a,y1,cz-a],[cx-a,y1,cz-a],[cx-b,y2,cz-b],[cx+b,y2,cz-b]);
    quad(g,'lioz',[cx-a,y1,cz+a],[cx+a,y1,cz+a],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
    quad(g,'lioz',[cx+a,y1,cz+a],[cx+a,y1,cz-a],[cx+b,y2,cz-b],[cx+b,y2,cz+b]);
    quad(g,'lioz',[cx-a,y1,cz-a],[cx-a,y1,cz+a],[cx-b,y2,cz+b],[cx-b,y2,cz-b]);
    quad(g,'lioz',[cx-b,y2,cz-b],[cx+b,y2,cz-b],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
  }
  if (g.detail===2) {
    // Lioz urn finials on every third baluster post of the south parapet.
    const x0=-6.4,x1=55.4,zc=91.4;
    for (let j=0;j<27;j+=3) {
      const px=x0+(x1-x0)*j/26, a=.11, y0=16.72, y1=17.04, y2=17.34;
      quad(g,'lioz',[px+a,y0,zc-a],[px-a,y0,zc-a],[px-a,y1,zc-a],[px+a,y1,zc-a]);
      quad(g,'lioz',[px-a,y0,zc+a],[px+a,y0,zc+a],[px+a,y1,zc+a],[px-a,y1,zc+a]);
      quad(g,'lioz',[px+a,y0,zc+a],[px+a,y0,zc-a],[px+a,y1,zc-a],[px+a,y1,zc+a]);
      quad(g,'lioz',[px-a,y0,zc-a],[px-a,y0,zc+a],[px-a,y1,zc+a],[px-a,y1,zc-a]);
      triangle(g,'lioz',[px-a,y1,zc-a],[px+a,y1,zc-a],[px,y2,zc]);
      triangle(g,'lioz',[px+a,y1,zc+a],[px-a,y1,zc+a],[px,y2,zc]);
      triangle(g,'lioz',[px+a,y1,zc+a],[px+a,y1,zc-a],[px,y2,zc]);
      triangle(g,'lioz',[px-a,y1,zc-a],[px-a,y1,zc+a],[px,y2,zc]);
    }
  }
}
