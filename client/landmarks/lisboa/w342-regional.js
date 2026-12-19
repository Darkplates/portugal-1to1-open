import { quad, triangle, TAU } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { doors, crest, sash } from './w342-courts.js';
import { box, foot, hip, storey } from './w342-complexes.js';
import { recessedCourse } from './w342-relief.js';

// Revolve contiguous courses around the vertical axis. Each course starts
// at the preceding radius so the drum, roof and lantern share their seams.
function courses(g,x,z,y,r,n,profile) {
  const at=(k,d,t)=>[x+d*Math.cos(TAU*k/n),t,z-d*Math.sin(TAU*k/n)];
  for (const [key,h,u] of profile) {
    for (let k=0;k<n;k++) {
      quad(g,key,at(k,r,y),at(k+1,r,y),at(k+1,u,h),at(k,u,h));
    }
    y=h;
    r=u;
  }
}

// The south edge is the low end of the single roof plane. The north
// vertex of the rounded triangle carries the full mapped height.
function monsanto(g,[p],h) {
  const base=foot(g,p), eave=h-20;
  const height=z=>h-20*(z+15.99)/31.89;
  walls(g,p,({i,w,rect,bays,point})=>{
    rect('concrete',0,w,base,.9);
    if (g.detail===2) {
      rect('concrete',0,w,.9,1.08);
      recessedCourse(g,{w,point,rect},{wall:'concrete',lining:'slateBlue',sill:1.08,head:1.3,margin:.45,depth:.2});
    } else rect('concrete',0,w,.9,1.3);
    bays('silver','slateBlue','silver',1.3,7,3.8,.78,g.detail===2 ? .78 : .42,g.detail===2 ? 3 : 2);
    rect('silver',0,w,7,8);
    const count=g.detail ? 16 : 8;
    for (let j=0;j<count;j++) {
      const b=8+(eave-8.72)*j/count,t=8+(eave-8.72)*(j+1)/count;
      if (i===6 || i===15) {
        rect('silver',0,w*.3,b,t);
        rect('slateBlue',w*.3,w*.7,b,t);
        rect('silver',w*.7,w,b,t);
      } else {
        // Every sixth office band carries a recessed shadow joint
        // under its blue spandrel, breaking the ribbon into the
        // sixteen storeys read from the Alcântara approach.
        if (g.detail===2 && j%6===2) {
          recessedCourse(g,{w,point,rect},{wall:'blue',lining:'slateBlue',sill:b,head:b+(t-b)*.21,margin:.5,depth:.18});
        } else rect('blue',0,w,b,b+(t-b)*.21);
        if (g.detail) bays('silver','slateBlue','blue',b+(t-b)*.21,t,2.7,.89,g.detail===2 ? .3 : 0,1);
        else rect('slateBlue',0,w,b+(t-b)*.21,t);
      }
    }
    const a=point(0,eave), b=point(w,eave);
    const c=point(w,height(b[2])),d=point(0,height(a[2]));
    const lip=v=>[v[0],v[1]-.72,v[2]];
    quad(g,'slateBlue',point(0,eave-.72),point(w,eave-.72),lip(c),lip(d));
    quad(g,'silver',lip(d),lip(c),c,d);
    triangle(g,'silver',d,c,[0,height(0),0]);
  });
}

// A square parapet on the supporting wall with full-depth stone merlons.
function parapet(g,x,z,u,v,y,key) {
  const block=(a,b,c,d,base,h)=>{
    const p=box(a,b,c,d);
    walls(g,p,({w,rect})=>rect(key,0,w,base,h));
    roof(g,p,key,h);
  };
  for (const [a,b] of [[z,z+.46],[v-.46,v]]) {
    block(x,a,u,b,y,y+.54);
    for (let i=0;i<5;i++) {
      const t=x+(u-x-.74)*i/4;
      block(t,a,t+.74,b,y+.54,y+1.24);
    }
  }
  for (const [a,b] of [[x,x+.46],[u-.46,u]]) {
    block(a,z+.46,b,v-.46,y,y+.54);
    for (let i=1;i<4;i++) {
      const t=z+(v-z)*i/4;
      block(a,t-.37,b,t+.37,y+.54,y+1.24);
    }
  }
}

function sintra(g,[p],h) {
  const base=foot(g,p);
  walls(g,p,f=>{
    const {w,i,outer,rect}=f;
    rect('lioz',0,w,base,2.1);
    if (outer && i===8) {
      doors(g,f,'lioz','lioz',3,2.1,6.6,1.06);
      rect('lioz',0,w,6.6,6.81);
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:6.81,head:7.15,margin:.42,depth:.19});
      doors(g,f,'lioz','lioz',3,7.15,11.8,.72);
      crest(g,f,w-.6,12.5,16.9,'lioz','lioz',true);
    } else {
      storey(g,f,'lioz',2.1,6.8,3.8);
      storey(g,f,'lioz',6.8,11.8,3.8);
    }
    rect('lioz',0,w,11.8,12.5);
  });
  roof(g,p,'tile',12.5);
  // Four pitched wings stop at the survey courtyard and the corner tower.
  hip(g,-14.45,-19.2,-.54,-7,12.5,16.8);
  hip(g,-16.5,-6.9,-1.2,3.25,12.5,15.9);
  hip(g,-1.12,-6.9,16.94,2.21,12.5,15.6);
  hip(g,7.6,2.31,16.94,11.99,12.5,15.32);
  hip(g,-7.51,8.26,7.47,15.97,12.5,15.42);
  const tower=box(7.98,12.1,13.87,19.73);
  walls(g,tower,f=>{
    const {w,rect}=f;
    rect('lioz',0,w,12.5,16.1);
    rect('lioz',0,w,16.1,16.8);
    doors(g,f,'lioz','lioz',2,16.8,21,.58);
    rect('lioz',0,w,21,21.8);
  });
  roof(g,tower,'lioz',21.8);
  parapet(g,7.98,12.1,13.87,19.73,21.8,'lioz');
  // Faceted polychrome spire, coloured courses and smaller corner pinnacles.
  const profile=[];
  for (let j=1;j<=10;j++) profile.push([j%2 ? 'tile' : 'green',21.8+j*(h-23)/10,2.43-.222*j]);
  courses(g,10.92,15.91,21.8,2.43,8,[...profile,['lioz',h,0]]);
  for (const x of [8.52,13.33]) for (const z of [12.69,19.15])
    courses(g,x,z,21.8,.42,8,[['lioz',23.52,.42],['green',25.7,0]]);
}

function planetarium(g,[p,dome],h) {
  const base=foot(g,p);
  walls(g,p,face=>{
    const {i,w,rect,bays}=face;
    const front=i===2 || i===3;
    if (front && g.detail===2) {
      rect('concrete',0,w,base,base+.12);
      recessedCourse(g,face,{wall:'concrete',lining:'silver',sill:base+.12,head:base+.32,margin:.3,depth:.28});
      rect('concrete',0,w,base+.32,.43);
    } else rect('concrete',0,w,base,.43);
    if (front) {
      const shoulder=Math.max(.31,w*.16);
      rect('white',0,shoulder,.43,4.7);
      rect('white',w-shoulder,w,.43,4.7);
      face.recess('slateBlue','silver',shoulder,w-shoulder,.43,3.55,.85,4);
      rect('concrete',shoulder,w-shoulder,3.55,3.75);
      face.recess('slateBlue','silver',shoulder,w-shoulder,3.75,4.7,.85,2);
    }
    else {
      rect('white',0,w,.43,2.54);
      bays('white','slateBlue','silver',2.54,4.7,3.3,.55,g.detail===2 ? .5 : 0,1);
    }
    if (front && g.detail===2) {
      rect('silver',0,w,4.7,4.8);
      recessedCourse(g,face,{wall:'silver',lining:'concrete',sill:4.8,head:5.08,margin:.3,depth:.25});
    } else rect('silver',0,w,4.7,5.08);
    if(front || i===1 || i===4 || (g.detail===2 && w>4.5)) {
      rect('white',0,w,5.08,6.74);
      recessedCourse(g,face,{wall:'white',lining:'concrete',sill:6.74,head:7.08,margin:.29,depth:.34});
      rect('white',0,w,7.08,7.4);
    } else rect('white',0,w,5.08,7.4);
    rect('concrete',0,w,7.4,8);
  });
  roof(g,p,'silver',8);
  // Scale each surveyed radial sample about the dome centre to retain
  // its non-regular nineteen-sided base and its exact footprint.
  const {x,z}=dome,n=[4,8,14][g.detail];
  walls(g,dome,({point,w})=>{
    const at=(u,j)=>{
      const [a,,b]=point(u,8),angle=j*Math.PI/(2*n);
      const baseInset=j===1 ? .987 : 1;
      return [x+(a-x)*Math.cos(angle)*baseInset,8+(h-8)*Math.sin(angle),z+(b-z)*Math.cos(angle)*baseInset];
    };
    for(let j=0;j<n;j++) quad(g,j===0 ? 'silver' : 'white',at(0,j),at(w,j),at(w,j+1),at(0,j+1));
  });
}

function barros(g,[p],h) {
  const base=foot(g,p);
  walls(g,p,f=>{
    const {w,i,point,rect}=f;
    rect('lioz',0,w,base,.46);
    if ([1,5,7].includes(i)) {
      const n=Math.round(w/4.5);
      doors(g,f,'sandstone','lioz',n,.46,6.11,1.12);
      rect('lioz',0,w,6.11,6.94);
      doors(g,f,'sandstone','lioz',2*n,6.94,11.67,g.detail===2 ? .72 : .43);
    } else {
      storey(g,f,'sandstone',.46,6.94);
      storey(g,f,'sandstone',6.94,11.67,3.8);
    }
    rect('lioz',0,w,11.67,12.4);
  });
  roof(g,p,'lioz',12.4);
  hip(g,-18.95,-10.65,18.42,-.45,12.4,15.78);
  hip(g,1.5,-.4,11.05,10.95,12.4,14.9);
  // Flank the sea arcade with two turrets. The tall campanile sits
  // on the central projection, recessed behind its seaward parapet.
  for (const [x,z,u,v,top] of [[-19.16,2,-12.5,8.7,16],[11.3,4,18.4,11,16],[-7,.2,1.06,8.3,h-1.24]]) {
    walls(g,box(x,z,u,v),f=>{
      const {w,rect}=f;
      if (top>17) {
        storey(g,f,'sandstone',12.4,17.6,3.8);
        rect('lioz',0,w,17.6,18.1);
      }
      doors(g,f,'sandstone','lioz',top>17 ? 3 : 2,top>17 ? 18.1 : 12.4,top-.58,.54);
      rect('lioz',0,w,top-.58,top);
    });
    roof(g,box(x,z,u,v),'lioz',top);
    parapet(g,x,z,u,v,top,'sandstone');
  }
  parapet(g,-7,8.48,1.04,17.12,12.4,'lioz');
}

// Inlay the two words into the dark street glazing. Glyph cells replace
// their backing glass, so there is no separate floating sign plane.
const letters={
  C:['111','100','100','100','111'], A:['010','101','111','101','101'],
  S:['111','100','111','001','111'], I:['111','010','010','010','111'],
  N:['1001','1101','1111','1011','1001'], O:['111','101','101','101','111'],
  L:['100','100','100','100','111'], B:['110','101','110','101','110'],
};
function word(f,text,y,h) {
  const {w,rect}=f, step=w/56;
  let left=step*2;
  rect('dark',0,left,y,h);
  for(const letter of text) {
    if (letter===' ') {
      rect('dark',left,left+4*step,y,h);
      left+=4*step;
      continue;
    }
    const glyph=letters[letter];
    for(const [j,row] of glyph.entries()) for(let k=0;k<row.length;k++) {
      const dx=3*step/row.length;
      rect(row[k]==='1' ? 'white' : 'dark',left+k*dx,left+(k+1)*dx,h-(h-y)*(j+1)/5,h-(h-y)*j/5);
    }
    rect('dark',left+3*step,left+4*step,y,h);
    left+=4*step;
  }
  rect('dark',left,w,y,h);
}

function casino(g,[p],h) {
  const base=foot(g,p);
  walls(g,p,f=>{
    const {w,rect,i,bays}=f;
    const curve=i<8, sign=i===10;
    if (g.detail===2 && w>3) {
      rect('silver',0,w,base,base+.22);
      recessedCourse(g,f,{wall:'silver',lining:'slateBlue',sill:base+.22,head:.48,margin:.3,depth:.3});
    } else rect('silver',0,w,base,.48);
    bays('dark','slateBlue','silver',.48,5.6,4.4,.83,g.detail===2 ? .95 : 0,2);
    if(curve && w>3) {
      rect('white',0,w,5.6,5.82);
      recessedCourse(g,f,{wall:'white',lining:'silver',sill:5.82,head:6.05,margin:.26,depth:g.detail===2 ? .32 : .19});
      rect('white',0,w,6.05,6.23);
    } else rect(curve ? 'white' : 'silver',0,w,5.6,6.23);
    for(let k=0;k<3;k++) {
      const b=6.23+k*2.7;
      if(g.detail) bays('dark','slateBlue','silver',b,b+2.6,3.3,.91,curve && w>2 ? (g.detail===2 ? .3 : .11) : 0,1);
      else rect('slateBlue',0,w,b,b+2.6);
      rect('dark',0,w,b+2.6,b+2.7);
    }
    if(sign && g.detail) word(f,'CASINO LISBOA',14.33,18.28);
    else rect(curve ? 'slateBlue' : 'dark',0,w,14.33,18.28);
    if(sign) {
      rect('dark',0,w,18.28,18.63);
      recessedCourse(g,f,{wall:'dark',lining:'silver',sill:18.63,head:19.03,margin:.48,depth:g.detail===2 ? .4 : .24});
      rect('dark',0,w,19.03,19.5);
    } else rect('dark',0,w,18.28,19.5);
    if (g.detail===2 && w>3) {
      recessedCourse(g,f,{wall:'silver',lining:'white',sill:19.5,head:19.82,margin:.3,depth:.28});
      rect('silver',0,w,19.82,20);
    } else rect('silver',0,w,19.5,20);
  });
  roof(g,p,'dark',20);
  // The cylindrical link is centred on the arc facing Alameda dos Oceanos.
  courses(g,-1.7,8.1,20,20.8,[16,28,44][g.detail],[
    ['slateBlue',h-.5,20.8],['silver',h,20.8],['silver',h,0]]);
}

function memoria(g,[p],h) {
  const base=foot(g,p);
  walls(g,p,f=>{
    const {w,i,rect}=f;
    rect('lioz',0,w,base,.55);
    if ([7,8].includes(i)) {
      // The midpoint of the west front is an OSM vertex. Continue
      // the same portal across both halves of the straight frontage.
      const a=i===7 ? w-2.32 : 0,b=i===7 ? w : 2.32;
      rect('lioz',0,a,.55,7);
      rect('lioz',b,w,.55,7);
      f.recess('dark','lioz',a,b,.55,6.36,.91,1);
      rect('lioz',a,b,6.36,7);
      sash(g,f,'white','lioz',0,w,7,12.56,.54);
    } else if (w>4.5) {
      rect('lioz',0,w,.55,2.4);
      rect('white',0,w,2.4,6);
      doors(g,f,'white','lioz',w>7 ? 2 : 1,6,12.56,.42);
    } else rect('lioz',0,w,.55,12.56);
    if([7,8].includes(i)) {
      // The classical entablature retains its stone metopes and the
      // lower shadow line below the existing triangular crest.
      const count=Math.max(2,Math.round(w/1.4)), pitch=w/count;
      rect('lioz',0,w,12.56,12.8);
      for(let j=0;j<count;j++){
        const a=j*pitch,b=(j+1)*pitch;
        rect('lioz',a,a+pitch*.43,12.8,13.21);
        f.recess('white','lioz',a+pitch*.43,b,12.8,13.21,.085);
      }
      rect('lioz',0,w,13.21,13.55);
    } else rect('lioz',0,w,12.56,13.55);
    if(i===7) crest(g,{point:f.point,w:9.55},9.25,13.55,17.4,'white','lioz',false);
  });
  roof(g,p,'tile',13.55);
  hip(g,-9.41,-6.44,9.42,12.88,13.55,17.24);
  hip(g,-3.6,-11.43,4.4,-6.49,13.55,15.3);
  const bell=box(-2.61,-17.05,2.58,-11.92);
  walls(g,bell,f=>{
    f.rect('lioz',0,f.w,13.55,15);
    doors(g,f,'white','lioz',1,15,19.7,.64);
    f.rect('lioz',0,f.w,19.7,20.29);
  });
  roof(g,bell,'lioz',20.29);
  hip(g,-2.61,-17.05,2.58,-11.92,20.29,22.64,'lioz');
  // Stone drum on the crossing with arched lights and a raised lantern.
  const n=[12,20,32][g.detail];
  const drum={points:[Array.from({length:12},(_,i)=>[6.1*Math.cos(i*TAU/12),3-6.1*Math.sin(i*TAU/12)])]};
  walls(g,drum,f=>{
    f.rect('lioz',0,f.w,13.55,18.1);
    doors(g,f,'white','lioz',1,18.1,22.4,.38);
    f.rect('lioz',0,f.w,22.4,23.12);
  });
  roof(g,drum,'lioz',23.12);
  courses(g,0,3,23.12,5.86,n,[
    ['lioz',23.75,5.86],['tile',26.14,5.45],['tile',28.42,4.39],
    ['tile',30.09,2.82],['lioz',30.67,1.58],['white',32.6,1.58],
    ['lioz',33.1,1.67],['lioz',34.1,.4],['lioz',34.1,0]]);
  g.box('lioz',0,34.1,3,.26,h-34.1,.26);
  g.box('lioz',0,h-.84,3,1.37,.24,.25);
}

export const SECOND_AUDIT = {
  'torre-de-monsanto': [monsanto,'silver concrete slateBlue blue',300,810],
  'pacos-do-concelho-de-sintra': [sintra,'lioz dark tile green',235,590],
  'planetario-de-marinha': [planetarium,'concrete white silver slateBlue',225,540],
  'chalet-barros': [barros,'sandstone lioz dark tile',235,580],
  'casino-lisboa': [casino,'dark white slateBlue silver',270,660],
  'igreja-da-memoria': [memoria,'lioz white dark tile',240,610],
};
