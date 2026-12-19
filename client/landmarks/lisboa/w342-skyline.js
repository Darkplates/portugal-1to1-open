import { recessedCourse } from './w342-relief.js';
import { quad } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { foot, hip, noble, storey } from './w342-complexes.js';
import { doors } from './w342-courts.js';

// Join horizontal rectangular sections. Used for the raking sail frames
// and for the inclined control room. Every section stays inside the plan.
function section(g,key,x,z,w,d,y,X,Z,W,D,h) {
  const ring=(a,b,u,v,t)=>[[a-u,t,b-v],[a-u,t,b+v],[a+u,t,b+v],[a+u,t,b-v]];
  const lower=ring(x,z,w,d,y), upper=ring(X,Z,W,D,h);
  for (let i=0;i<4;i++) {
    const j=(i+1)%4;
    quad(g,key,lower[i],lower[j],upper[j],upper[i]);
  }
  quad(g,key,...upper);
}

// The two residential towers share an architect and a floor plan, but
// follow their own curved OSM edges and local terrain.
function sail(g,[p],h) {
  const base=foot(g,p), top=h-19;
  walls(g,p,({i,w,point,rect,bays,recess})=>{
    const end=w<2.1, spine=i===6 || i===30;
    rect('white',0,w,base,4.4);
    bays('white','slateBlue','silver',4.4,9,3,.74,g.detail===2 ? .72 : .34,g.detail===2 ? 3 : 2);
    rect('silver',0,w,9,10);
    if (spine) {
      if (g.detail) {
        rect('white',0,w,10,10.45);
        recessedCourse(g,{w,point,rect},{wall:'white',lining:'silver',sill:10.45,head:10.9,margin:.42,depth:.18});
        rect('white',0,w,10.9,top);
      } else rect('white',0,w,10,top);
      return;
    }
    const count=g.detail ? 23 : 8;
    for (let j=0;j<count;j++) {
      const a=10+(top-11)*j/count,b=10+(top-11)*(j+1)/count;
      const rim=g.detail ? .68 : 1.64;
      // Selected slab edges step back into the wall, giving the long
      // residential faces a regular shadow rhythm at street distance.
      if (g.detail===2 && !end && w>3.5 && j%4===2)
        recessedCourse(g,{w,point,rect},{wall:'white',lining:'silver',sill:a,head:a+rim,margin:.5,depth:.18});
      else rect('white',0,w,a,a+rim);
      if (!g.detail || end) rect(end ? 'blue' : 'slateBlue',0,w,a+rim,b);
      else {
        const d=g.detail===2 ? .59 : 0;
        rect('white',0,.22,a+rim,b);
        rect('white',w-.22,w,a+rim,b);
        recess('slateBlue','silver',.22,w-.22,a+rim,b,d,1);
        if (d) rect('blue',.22,w-.22,a+rim,a+rim+.84,.1);
      }
    }
    rect('white',0,w,top-1,top);
  });
  roof(g,p,'silver',top);
  // Raised service spine and paired open triangular metal trusses.
  section(g,'white',0,0,14,4,top,0,0,13,4,top+3);
  for (const z of [-3,3]) {
    section(g,'silver',-12,z,.54,.42,top+3,-12,z,.54,.42,h);
    section(g,'silver',25,z,.58,.43,top,-12,z,.53,.43,h);
    if (g.detail) for (let x=-8;x<=20;x+=4) {
      const y=x<13 ? top+3 : top;
      section(g,'silver',x,z,.19,.2,y,x,z,.19,.2,top+19*(25-x)/37);
      // Near views add a diagonal tie between neighbouring posts, so
      // the open sail frame reads as a braced truss from below.
      if (g.detail===2 && x<=16)
        section(g,'silver',x,z,.13,.15,y,x+4,z,.13,.15,top+19*(25-(x+4))/37);
    }
  }
  section(g,'silver',-12,0,.49,3,h-1,-12,0,.49,3,h-.14);
}

function chiado(g,[p,tower],h) {
  const base=foot(g,p);
  walls(g,p,f=>{
    const {w,i,rect}=f;
    const main=i===51||i===52, uphill=i>=49 || i<5;
    rect('lioz',0,w,base,.4);
    if (uphill) storey(g,f,'lioz',.4,6.6,3.8);
    else {
      storey(g,f,'lioz',.4,4.2,3.8);
      rect('lioz',0,w,4.2,6.6);
    }
    if (main) {
      doors(g,f,'lioz','lioz',1,6.6,12.4,1.13);
      rect('lioz',0,w,12.4,12.53);
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:12.53,head:12.8,margin:.31,depth:.17});
      rect('lioz',0,w,12.8,13);
      noble(g,f,'straw',13,17.4,2,true);
    } else {
      if (w>3 && g.detail) doors(g,f,'straw','lioz',Math.max(1,Math.round(w/4)),6.6,11,.37);
      else storey(g,f,'straw',6.6,11,3.8);
      rect('lioz',0,w,11,11.44);
      if (w>3) noble(g,f,'straw',11.44,15.3,Math.max(1,Math.round(w/3.9)));
      else rect('straw',0,w,11.44,15.3);
      storey(g,f,'straw',15.3,17.4,3.9);
    }
    rect('lioz',0,w,17.4,18);
  });
  roof(g,p,'tile',18);
  // Raise the mapped Garrett entrance volume above both sloping streets.
  walls(g,tower,f=>{
    const {w,rect}=f;
    noble(g,f,'straw',18,21.5,Math.round(w/4));
    rect('lioz',0,w,21.5,22);
  });
  roof(g,tower,'tile',22);
  hip(g,-19,-6,1,2.9,22,h);
  hip(g,-21,-48,-2,-10,18,21.5);
  for (let k=0;k<4;k++) hip(g,-16+k*3,8+9*k,8+k*3,17+9*k,18,20.2);
  // Lioz parapet around the roof cornice and tiled chimneys on the
  // flat inner roof deck give the block its Pombaline skyline.
  walls(g,p,face=>{
    const {w,point}=face;
    if(w<4.2) return;
    const a=.07,b=w-.07,d0=.07,d1=.28;
    if(g.detail===2) {
      const y0=18,y1=18.62;
      quad(g,'lioz',point(a,y0,d0),point(b,y0,d0),point(b,y1,d0),point(a,y1,d0));
      quad(g,'lioz',point(b,y0,d1),point(a,y0,d1),point(a,y1,d1),point(b,y1,d1));
      quad(g,'tile',point(a,y1,d0),point(b,y1,d0),point(b,y1,d1),point(a,y1,d1));
      quad(g,'lioz',point(a,y0,d0),point(a,y1,d0),point(a,y1,d1),point(a,y0,d1));
      quad(g,'lioz',point(b,y0,d0),point(b,y1,d0),point(b,y1,d1),point(b,y0,d1));
    } else if(g.detail===1) {
      const y0=18,y1=18.52;
      quad(g,'lioz',point(a,y0,d0),point(b,y0,d0),point(b,y1,d0),point(a,y1,d0));
      quad(g,'tile',point(a,y1,d0),point(b,y1,d0),point(b,y1,d1),point(a,y1,d1));
    } else quad(g,'lioz',point(a,18,d0),point(b,18,d0),point(b,18.45,d0),point(a,18.45,d0));
  });
  const stacks=[[-10.5,12],[-13,-9],[0,25.5],[3,-12],[4.5,33],[7.5,24],[9,10.5],[1.5,-21]];
  for (const [cx,cz] of stacks) {
    const a=.34,b=.43,y0=18,y1=21.15,y2=21.55;
    quad(g,'lioz',[cx+a,y0,cz-a],[cx-a,y0,cz-a],[cx-a,y1,cz-a],[cx+a,y1,cz-a]);
    quad(g,'lioz',[cx-a,y0,cz+a],[cx+a,y0,cz+a],[cx+a,y1,cz+a],[cx-a,y1,cz+a]);
    quad(g,'lioz',[cx+a,y0,cz+a],[cx+a,y0,cz-a],[cx+a,y1,cz-a],[cx+a,y1,cz+a]);
    quad(g,'lioz',[cx-a,y0,cz-a],[cx-a,y0,cz+a],[cx-a,y1,cz+a],[cx-a,y1,cz-a]);
    quad(g,'tile',[cx+a,y1,cz-a],[cx-a,y1,cz-a],[cx-b,y2,cz-b],[cx+b,y2,cz-b]);
    quad(g,'tile',[cx-a,y1,cz+a],[cx+a,y1,cz+a],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
    quad(g,'tile',[cx+a,y1,cz+a],[cx+a,y1,cz-a],[cx+b,y2,cz-b],[cx+b,y2,cz+b]);
    quad(g,'tile',[cx-a,y1,cz-a],[cx-a,y1,cz+a],[cx-b,y2,cz+b],[cx-b,y2,cz-b]);
    quad(g,'tile',[cx-b,y2,cz-b],[cx+b,y2,cz-b],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
  }
  if (g.detail===2) {
    for (const [cx,cz] of [[12,15],[8,37],[3,27],[15,30]]) {
      const a=.26,b=.33,y0=18,y1=19.72,y2=20.02;
      quad(g,'lioz',[cx+a,y0,cz-a],[cx-a,y0,cz-a],[cx-a,y1,cz-a],[cx+a,y1,cz-a]);
      quad(g,'lioz',[cx-a,y0,cz+a],[cx+a,y0,cz+a],[cx+a,y1,cz+a],[cx-a,y1,cz+a]);
      quad(g,'lioz',[cx+a,y0,cz+a],[cx+a,y0,cz-a],[cx+a,y1,cz-a],[cx+a,y1,cz+a]);
      quad(g,'lioz',[cx-a,y0,cz-a],[cx-a,y0,cz+a],[cx-a,y1,cz+a],[cx-a,y1,cz-a]);
      quad(g,'dark',[cx+a+.02,y1,cz-a-.02],[cx-a-.02,y1,cz-a-.02],[cx-a-.02,y2,cz-a-.02],[cx+a+.02,y2,cz-a-.02]);
      quad(g,'dark',[cx-a-.02,y1,cz+a+.02],[cx+a+.02,y1,cz+a+.02],[cx+a+.02,y2,cz+a+.02],[cx-a-.02,y2,cz+a+.02]);
      quad(g,'dark',[cx+a+.02,y1,cz+a+.02],[cx+a+.02,y1,cz-a-.02],[cx+a+.02,y2,cz-a-.02],[cx+a+.02,y2,cz+a+.02]);
      quad(g,'dark',[cx-a-.02,y1,cz-a-.02],[cx-a-.02,y1,cz+a+.02],[cx-a-.02,y2,cz+a+.02],[cx-a-.02,y2,cz-a-.02]);
      quad(g,'tile',[cx+a,y2,cz-a],[cx-a,y2,cz-a],[cx-b,y2+.28,cz-b],[cx+b,y2+.28,cz-b]);
      quad(g,'tile',[cx-a,y2,cz+a],[cx+a,y2,cz+a],[cx+b,y2+.28,cz+b],[cx-b,y2+.28,cz+b]);
      quad(g,'tile',[cx+a,y2,cz+a],[cx+a,y2,cz-a],[cx+b,y2+.28,cz-b],[cx+b,y2+.28,cz+b]);
      quad(g,'tile',[cx-a,y2,cz-a],[cx-a,y2,cz+a],[cx-b,y2+.28,cz+b],[cx-b,y2+.28,cz-b]);
      quad(g,'tile',[cx-b,y2+.28,cz-b],[cx+b,y2+.28,cz-b],[cx+b,y2+.28,cz+b],[cx-b,y2+.28,cz+b]);
    }
  }
}

function coping(g,part,top,rise,thick,minWidth) {
  walls(g,part,f=>{
    const {w,point,rect}=f;
    if (w<minWidth) return;
    if(g.detail) {
      rect('concrete',0,w,top,top+rise-thick);
      rect('lioz',0,w,top+rise-thick,top+rise);
    } else rect('lioz',0,w,top,top+rise);
    const m=Math.max(thick*2,.55);
    if(w<=m*2) return;
    if(g.detail>=1) quad(g,'lioz',point(m,top+rise),point(w-m,top+rise),
      point(w-m,top+rise,thick),point(m,top+rise,thick));
    if(g.detail===2) quad(g,'lioz',point(w-m,top,thick),point(m,top,thick),
      point(m,top+rise,thick),point(w-m,top+rise,thick));
  });
}

function archive(g,[p,stacks],h) {
  const base=foot(g,p);
  walls(g,p,f=>{
    const {w,i,point,rect,bays,recess}=f;
    if(i===10) {
      // Recess the entrance behind the thick lower block of the archive.
      // The deep stone jambs survive below the suspended storage volume.
      const a=w*.19,b=w-a;
      rect('concrete',0,w,base,.12);
      rect('concrete',0,a-.62,.12,4.4);
      rect('lioz',a-.62,a,.12,3.54);
      rect('lioz',b,b+.62,.12,3.54);
      rect('concrete',b+.62,w,.12,4.4);
      recess('dark','lioz',a,b,.12,3.54,g.detail===2 ? 1.7 : 1.55,3);
      rect('lioz',a,b,3.54,4.4);
    } else rect('concrete',0,w,base,4.4);
    bays('lioz','dark','concrete',4.4,7.56,5.6,.71,g.detail===2 ? 1 : 0,2);
    if(g.detail===2) recessedCourse(g,{w,point,rect},{wall:'lioz',lining:'concrete',sill:7.68,head:8.02,margin:.45,depth:.24});
    else rect('lioz',0,w,7.56,8.2);
  });
  roof(g,p,'concrete',8.2);
  walls(g,stacks,(face)=>{
    const {i,w,point,rect,bays}=face;
    const cut=i>=6 && i<=12;
    rect('concrete',0,w,8.2,8.84);
    if (cut) {
      bays('lioz','dark','concrete',8.84,18.86,3.5,.78,.68,1);
    } else if (w>25) {
      rect('lioz',0,w,8.84,12.8);
      bays('lioz','dark','concrete',12.8,13.47,5.7,.69,.48);
      if (g.detail) {
        rect('lioz',0,w,13.47,15.75);
        bays('lioz','dark','concrete',15.75,16.45,g.detail===2 ? 10.5 : 13,.58,
          g.detail===2 ? .6 : .44,g.detail===2 ? 1 : 0);
        rect('lioz',0,w,16.45,18.86);
      } else rect('lioz',0,w,13.47,18.86);
    } else rect('lioz',0,w,8.84,18.86);
    if(g.detail===2 && w>25) recessedCourse(g,{w,point,rect},{wall:'concrete',lining:'lioz',sill:18.94,head:19.24,margin:.5,depth:.2});
    else rect('concrete',0,w,18.86,19.36);
    rect('lioz',0,w,19.36,20);
  });
  roof(g,stacks,'lioz',20);
  coping(g,p,8.2,.4,.32,2.5);
  coping(g,stacks,20,.52,.38,2.5);
  // Eight limestone guardians have individually stepped silhouettes.
  // Their low sockets meet the roof and the heads share its landmark height.
  for (const direction of [-1,1]) for (const [i,x] of [-38,-11,8,35].entries()) {
    const z=direction<0 ? -46 : 48.9;
    const step=[.14,.31,.11,.26][direction<0 ? 3-i : i];
    section(g,'concrete',x,z,1.1,1,20,x,z,1.06,.92,20.23);
    section(g,'lioz',x,z,1.03,.88,20.23,x+i*.027,z+direction*step,1.22,1.04,h-.26);
    section(g,'lioz',x+i*.027,z+direction*step,1.22,1.04,h-.26,
      x+direction*[.13,-.11,.19,-.17][i],z+direction*.22,.78+i*.08,.68,h);
  }
  if(g.detail===2) for(const [x,z] of [[-18,-22],[18,-22],[-18,22],[18,22]]) {
    // Concrete ventilators with lioz caps stand on the closed stack roof,
    // well inside the guardian crest and below the registered height.
    section(g,'concrete',x,z,.65,.65,20,x,z,.55,.55,20.7);
    section(g,'lioz',x,z,.55,.55,20.7,x,z,.48,.48,20.92);
  }
}

function vts(g,[p],h) {
  const base=foot(g,p);
  walls(g,p,({w,rect})=>rect('concrete',0,w,base,1));
  roof(g,p,'concrete',1);
  // Nine floors advance towards the estuary within the mapped outline.
  const at=y=>-4.05+(y-1)*.223;
  const band=(key,b,t,w,d)=>section(g,key,0,at(b),w,d,b,0,at(t),w,d,t);
  for (let i=0;i<9;i++) {
    const b=1+i*4, room=i>=6;
    band(room ? 'slateBlue' : 'concrete',b,b+3.46,room ? 6.14 : 5.85,5.48);
    band(room && g.detail ? 'silver' : 'white',b+3.46,b+4,6.21,5.54);
    if(i===8) band('slateBlue',b+.05,b+.32,6.16,5.52);
    for (const sign of [-1,1]) {
      if (!room) {
        const x=sign*5.86;
        section(g,'slateBlue',x,at(b),.08,.67,b,x,at(b+3.46),.08,.67,b+3.46);
      }
      if (g.detail && room) for (let x=-5;x<=5;x+=2) {
        section(g,'silver',x,at(b)+sign*5.48,.08,.05,b,x,at(b+3.46)+sign*5.48,.08,.05,b+3.46);
      }
    }
  }
  band(g.detail ? 'silver' : 'white',37,37.31,6.18,5.54);
  band('white',37.31,h,6.13,5.49);
  if (g.detail===2) for (const x of [-4,4]) {
    section(g,'silver',x,at(1)-5.49,.18,.1,1,x,at(25)-5.49,.18,.1,25);
  }
}

function panoramic(g,[p],h) {
  const base=foot(g,p);
  walls(g,p,({w,i,point,rect,bays,recess})=>{
    rect('concrete',0,w,base,.55);
    for (let j=0;j<4;j++) {
      const b=.55+j*3;
      rect(j===0 ? 'ochre' : 'white',0,w,b,b+.62);
      if (j===0 && g.detail===2 && i===20) {
        // The cut-back rear wall holds the recessed entrance below
        // the ochre ground-floor band, away from the panoramic glass.
        const m=w*.2;
        rect('concrete',0,m,b+.62,b+2.55);
        rect('concrete',w-m,w,b+.62,b+2.55);
        recess('dark','concrete',m,w-m,b+.62,b+2.3,.9,2);
        rect('concrete',m,w-m,b+2.3,b+2.55);
      }
      else if (w<2.6 || (i>=19 && i<=21)) rect('concrete',0,w,b+.62,b+2.55);
      // The top panoramic slit carries finer mullions than the floors
      // below, reading as a continuous observation band from the park.
      else bays('white','dark','concrete',b+.62,b+2.55,3,.84,g.detail===2 ? (j===3 ? 1.05 : .82) : .28,j===3 && g.detail===2 ? 3 : 1);
      if (g.detail===2 && (j===1 || j===2) && w>6) {
        rect('concrete',0,w,b+2.55,b+2.72);
        recessedCourse(g,{w,point,rect},{wall:'concrete',lining:'dark',sill:b+2.72,head:b+3,margin:.45,depth:.18});
      } else rect('concrete',0,w,b+2.55,b+3);
    }
    rect('concrete',0,w,12.55,h);
  });
  roof(g,p,'concrete',h);
}

export const REGIONAL_GAPS = {
  'torre-sao-rafael': [sail,'white slateBlue silver blue',320,840],
  'torre-sao-gabriel': [sail,'white slateBlue silver blue',320,840],
  'armazens-do-chiado': [chiado,'straw lioz dark tile',235,540],
  'arquivo-nacional-da-torre-do-tombo': [archive,'concrete lioz dark',270,660],
  'torre-vts-de-alges': [vts,'white concrete slateBlue silver',215,580],
  'restaurante-panoramico-de-monsanto': [panoramic,'concrete ochre white dark',205,530],
};
