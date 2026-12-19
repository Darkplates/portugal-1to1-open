import { archCurve, finial } from '../geometry.js';
import { archBay } from './structures.js';
import { Masonry, mix } from './w240-masonry.js';
import { body, section, frame, roof, bays, at } from './w345-dedicated.js';
import { panel, course } from './w345-monuments.js';
import { entrance, oculus, pier } from './w345-squares.js';
import { light } from './w345-towers.js';
import { gable } from './w345-southern.js';
import { arched, rectangle } from './w345-faces.js';

function recess(f,x,y,w,h,trim,arch,fine,depth=.41) {
  const shape=m=>arch ? arched(x,y-m,w/2+m,h+m,w*.43+m,fine?9:5)
    : rectangle(x-w/2-m,y-m,w+2*m,h+2*m);
  f.opening([[shape(.17),0],[shape(0),.09,trim],[shape(0),depth,trim]],'dark');
  if (fine) f.bar(trim,x-w/2,y,w,.12,depth,.02);
}

function ridgeCross(g,m,x,z,base,top) {
  const h=top-base;
  g.box(m,x,base,z,.13,h,.13);
  g.box(m,x,base+h*.6,z,.14,.13,h*.65);
}

// Separate the detached outer polygons of relation 16084786 from the
// eight inner rings of the main palace. The long facade follows edge 44.
export function ducalPalace(g,{main},tier) {
  const [r,...rings]=main.rings,mesh=new Masonry(g),front=frame(r[44],r[45]);
  const palace={rings:[r,...rings.slice(0,8)]};
  body(g,palace,-6.02,13.8,'marble',tier,(f,i,hole)=>{
    if (hole || f.w<9) return;
    if (i===44) {
      for (const y of [.51,5.19,10.72,13.14]) course(f,y,'lioz',.39);
      bays(f,21,(x,j)=>{
        if (j===6||j===14) {
          recess(f,x,1.21,2.52,2.26,'lioz',true,!tier);
        } else recess(f,x,1.84,1.42,2.18,'lioz',false,!tier);
        recess(f,x,6.17,1.82,3.55,'lioz',false,!tier);
        if (!tier) {
          panel(f,'lioz',x-1.24,10.02,2.48,.29);
          f.bar('lioz',x-.91,6.98,1.82,.12,.41,.13);
        }
      });
      for (let j=1;j<21;j++) panel(f,'lioz',f.w*j/21-.21,5.73,.42,4.79);
    } else if (f.w>15 && i!==7) {
      course(f,12.95,'lioz',.39);
      bays(f,Math.floor(f.w/5),x=>{
        recess(f,x,7.23,1.58,2.75,'lioz',false,false);
        if (!tier) recess(f,x,2.03,1.21,2.16,'lioz',false,false);
      });
    }
  });
  const upper=front.rect(.5,front.w-.36,.09,7.04);
  // The palace body and hip roof already close the underside and top.
  body(g,{...section(upper),coveredCaps:true,splitLongSlivers:true},13.8,17.6,'marble',tier,(f,i)=>{
    if (i!==0 && i!==2) return;
    course(f,17.01,'lioz',.45);
    bays(f,21,x=>recess(f,x,14.23,1.51,2.23,'lioz',false,!tier));
  });
  roof(mesh,[upper[1],upper[2],upper[3],upper[0]],17.6,22);
  const wing=front.rect(13.45,95,7.04,16.63);
  roof(mesh,[wing[1],wing[2],wing[3],wing[0]],13.8,17);
  for (const ring of rings.slice(8)) {
    const top=ring.length===4?8.8:7.7;
    body(g,section(ring),-.75,top,'marble',tier,f=>{
      if (f.w>16) bays(f,Math.floor(f.w/6),x=>recess(f,x,3.45,1.49,2.05,'lioz',false,false));
    });
    if (ring.length===4) roof(mesh,[ring[1],ring[2],ring[3],ring[0]],top,11.8);
  }
  mesh.finish();
}

export function guadalupe(g,{main},tier) {
  const [r]=main.rings,mesh=new Masonry(g),east=frame(r[8],r[10]);
  // One continuous plane for the pointed doorway across the centre seam.
  body(g,main,-1.19,-.37,'white',tier,()=>{});
  body(g,section(r.slice(0,8).concat([east.point(.01,.01),east.point(east.w-.01,.01)])),-.37,5.95,'white',tier,(f,i)=>{
    if (i===8) {
      entrance(f,f.w/2,.12,1.87,1.93,1.09,true,!tier);
      oculus(f,f.w/2,4.81,.69,!tier);
      for (const x of [.83,f.w-.83]) pier(f,x,.21,5.28);
    } else if (f.w>6) {
      const count=f.w>12?3:1;
      bays(f,count,x=>recess(f,x,3.05,.44,1.37,'lioz',true,!tier));
      for (let j=1;j<count;j++) {
        const x=f.w*j/count;
        const base=rectangle(x-.74,.12,1.48,5.06);
        f.opening([[base,0],[base,.37,'lioz']],'white');
        f.bar('lioz',x-.46,.12,.92,3.64,.37,0);
        f.bar('lioz',x-.35,3.76,.7,1.42,.37,.11);
      }
      course(f,5.42,'lioz',.24);
    }
  });
  gable(mesh,east.rect(.12,10.01,.04,13.74),5.95,7.95);
  roof(mesh,east.rect(2.51,9.69,13.74,21.55),5.95,7.41);
  roof(mesh,east.rect(10.24,12.9,13.97,18.19),5.95,6.92);
  ridgeCross(g,'lioz',10.22,.65,7.75,8.48);
  mesh.finish();
}

export function saoBras(g,{main},tier) {
  const [r]=main.rings,mesh=new Masonry(g);
  const nave=section([...r.slice(0,5),...r.slice(9)]);
  body(g,nave,-.38,8.8,'white',tier,(f,i)=>{
    course(f,8.31,'lioz',.28);
    if (i===4) {
      entrance(f,f.w/2,.19,1.88,2.16,1.09,true,!tier);
      oculus(f,f.w/2,7.28,.6,!tier);
    } else if (f.w>12) bays(f,4,x=>recess(f,x,5.51,.44,1.29,'lioz',true,!tier));
    else if (i===0) light(f,f.w/2,3.9,.93,2.02,!tier,'lioz','dark',true);
  });
  const west=frame(r[6],r[7]),n=tier===0?14:8;
  g.detail=Math.min(g.detail,2-tier);
  for (const z of [-3.72,-.18,3.36]) {
    archBay(g,'white',{x:-13.22,z,base:-.31,width:3.54,depth:.91,span:2.79,
      spring:3.03,rise:1.75,top:5.86,pointed:true,yaw:-Math.PI/2});
  }
  for (const z of [-4.87,4.89]) {
    archBay(g,'white',{x:-10.68,z,base:-.31,width:5.42,depth:.62,span:3.56,
      spring:3.03,rise:1.79,top:5.86,pointed:true});
  }
  const cap=west.rect(1.48,12.88,.18,5.61);
  mesh.solid('lioz',cap,()=>5.55,5.89);
  roof(mesh,[cap[1],cap[2],cap[3],cap[0]],5.89,6.47);
  for (const z of [-6.01,5.69]) {
    g.cylinder('white',-12.47,-.28,z,1.13,10.25,n);
    g.cylinder('lioz',-12.47,9.97,z,1.2,.27,n);
    g.cylinder('white',-12.47,10.24,z,1.03,1.51,n,.04);
  }
  const roofline=frame(r[4],r[9]);
  gable(mesh,roofline.rect(.16,10.11,.03,18.13),8.8,10.8);
  roof(mesh,frame(r[0],r[1]).rect(.18,6.69,.06,6.94),8.8,10.33);
  for (const z of [-4.56,4.56]) for (let j=0;j<5;j++) {
    const x=-7.19+j*4.12;
    g.cylinder('lioz',x,8.8,z,.56,.27,n);
    g.cylinder('white',x,9.07,z,.49,1.22,n,.06);
    if (j<4) for (const dx of [1.32,2.77]) {
      g.box('white',x+dx,8.8,z*1.074,.75,.68,.51);
    }
  }
  ridgeCross(g,'lioz',-7.63,0,10.68,11.85);
  mesh.finish();
}

export function estoi(g,{main},tier) {
  const [r]=main.rings,mesh=new Masonry(g),garden=frame(r[5],r[6]);
  const fine=!tier && g.detail>=2;
  body(g,main,-3.04,9.82,'penaRed',tier,(f,i,hole)=>{
    if (hole||f.w<4) return;
    course(f,9.05,'white',.48);
    course(f,4.53,'white',.41);
    const count=i===5?5:Math.max(1,Math.floor(f.w/4.15));
    bays(f,count,(x,j)=>{
      if (i!==5 && i!==7 && (g.detail<2 || tier) && j%2) return;
      if (tier || !fine && i!==5) {
        for (const y of [.24,5.47]) {
          const opening=rectangle(x-.78,y,1.56,2.74);
          f.opening([[opening,0],[opening,.49,'white']],'dark');
        }
        return;
      }
      for (const y of [.24,5.47]) {
        const path=arched(x,y,.76,2.06,.77,fine?6:4);
        f.opening([[arched(x,y-.15,.93,2.21,.95,fine?6:4),0],[path,.12,'white'],[path,.55,'white']],'dark');
        if (fine || i===5 && !tier) {
          f.bar('white',x-.051,y,.102,2.79,.55,.42);
          f.bar('white',x-.76,y+.75,1.52,.11,.55,.15);
        }
      }
    });
    if (i===5) for (let j=1;j<5;j++) {
      const x=j*f.w/5;
      for (const y of [.11,5.11]) panel(f,'white',x-.22,y,.44,3.8);
    }
  });
  const central=garden.rect(.16,14.17,.09,15.18);
  body(g,section(central),9.82,11.18,'white',tier,(f,i)=>{
    if (i===0) bays(f,11,x=>panel(f,'penaRed',x-.41,10.02,.82,.83));
  });
  roof(mesh,central,11.18,13.85);
  for (const [l,h,a,b] of [[-5.31,-.02,3,30.85],[14.41,21.72,3,15.23],
    [16.57,22.43,15.23,30.8],[28,33.24,8.85,30.8]]) {
    roof(mesh,garden.rect(l,h,a,b),9.82,12.08);
  }
  if (fine) for (const u of [.55,13.8]) {
    const [x,z]=garden.point(u,.57);
    finial(g,'white',x,11.18,z,1.36,.33);
  }
  mesh.finish();
}

export function seElvas(g,{main},tier) {
  const [r]=main.rings,mesh=new Masonry(g);
  // Preserve the sloping footing and carry the broad west tower on its own bay.
  body(g,main,-6.13,-5.43,'lioz',tier,()=>{});
  const nave=section(r.slice(2,14).concat([[-27.03,-1.62]]));
  body(g,nave,-5.43,13.8,'white',tier,(f,i)=>{
    if (i===12||f.w<4) return;
    course(f,12.84,'lioz',.57);
    bays(f,Math.max(1,Math.floor(f.w/6)),(x,j)=>{
      light(f,x,7.61,1.35,3.33,!tier,'lioz','dark',true);
      if (i===1 && j===3) entrance(f,x,-1.61,2.4,2.91,1.57,true,!tier);
      else if (!tier && i===1) pier(f,x-2,-.18,12.66);
    });
  });
  const tower=frame([-28.96,-1.58],[-28.96,12.69]);
  body(g,section(tower.rect(0,14.27,0,5.86)),-5.43,13.78,'lioz',tier,(f,i)=>{
    if (i) return;
    entrance(f,7.14,-4.65,3.45,3.67,1.47,false,!tier);
    oculus(f,7.14,5.15,1.14,!tier);
    for (const x of [.67,13.59]) panel(f,'white',x-.28,-4.8,.56,12.77);
    for (const x of [3.11,11.14]) light(f,x,3.2,.71,2.07,!tier,'white','dark');
    course(f,8.52,'white',.46);
    course(f,12.96,'white',.4);
  });
  g.detail=Math.min(g.detail,2-tier);
  for (const z of [1.99,9.12]) {
    archBay(g,'lioz',{x:-26.55,z,base:13.78,width:7.13,depth:4.66,
      span:3.1,spring:1.6,rise:1.15,top:3.52,yaw:-Math.PI/2});
    g.lathe('dark',-28.04,14.22,z,[[.82,0],[.72,.21],[.52,1.04],[.32,1.3]],tier?8:14);
    g.cylinder('lioz',-28.04,15.48,z,.09,1.09,8);
  }
  mesh.solid('lioz',tower.rect(.04,14.23,.04,5.13),()=>17.3,17.64);
  gable(mesh,tower.rect(.05,14.22,.07,5.11),17.64,20.6916);
  roof(mesh,tower.rect(-.05,15.92,5.86,51.25),13.8,17.2);
  roof(mesh,frame(r[7],r[8]).rect(.26,16.58,.12,18.64),13.8,16.33);
  mesh.finish();
}

// The open gallery and the gate below use through arches, not painted backs.
function rim(g,x,z,spring,span,rise,tier) {
  if (tier===2) return;
  const path=archCurve(span,rise,false,tier?8:16).map(([u,v])=>[x+u,spring+v,z]);
  g.chain('lioz',path,.24,.21);
}

export function bejaLoggia(g,{parts:{church}},tier) {
  const [r]=church.rings,mesh=new Masonry(g),front=frame(r[1],r[2]);
  const hall=section([r[0],[-8.78,-.2],[8.79,-.2],...r.slice(3)]);
  body(g,hall,-1.04,8,'white',tier,(f,i)=>{
    course(f,7.19,'lioz',.42);
    if (i===1) {
      entrance(f,f.w/2,.27,2.46,2.57,1.22,false,!tier);
      for (const x of [3.05,f.w-3.05]) light(f,x,1.43,1.61,2.45,!tier,'lioz','dark',true);
    }
    else if (f.w>5) bays(f,Math.floor(f.w/4),x=>light(f,x,3.74,1.21,1.69,!tier,'lioz','dark',true));
  });
  g.detail=Math.min(g.detail,2-tier);
  const bay=17.4/3;
  for (const x of [-bay,0,bay]) {
    archBay(g,'lioz',{x,z:9.43,base:-.4,width:bay,depth:1,span:4.32,spring:4.15,rise:2.16,top:6.72});
    rim(g,x,9.9,3.75,4.62,2.31,tier);
    archBay(g,'lioz',{x,z:2.58,base:-.4,width:bay,depth:.58,span:4.29,spring:4.15,rise:2.15,top:6.72});
  }
  for (const side of [-1,1]) for (const z of [2.26,7.23]) {
    archBay(g,'lioz',{x:side*8.15,z,base:-.4,width:4.98,depth:1.04,
      span:3.59,spring:4.35,rise:1.83,top:6.72,yaw:side*Math.PI/2});
  }
  for (const x of [-8.11,-2.9,2.9,8.11]) {
    g.box('lioz',x,3.46,9.46,1.24,.29,1.14);
    if (!tier) for (let j=0;j<6;j++) g.box('lioz',x,.51+j*.48,9.93,1.1,.36,.19);
  }
  body(g,section(front.rect(.08,17.53,0,10.26)),6.32,8,'white',tier,f=>{
    course(f,6.41,'lioz',.31);
    course(f,7.52,'lioz',.38);
    if (!tier) bays(f,Math.floor(f.w/.74),x=>panel(f,'lioz',x-.15,6.89,.3,.43));
  });
  roof(mesh,front.rect(.11,17.45,.09,19.93),8,10.05);
  mesh.finish();
}

export function arcoDaVila(g,{main},tier) {
  const [r]=main.rings,x=-2.02;
  g.detail=Math.min(g.detail,2-tier);
  archBay(g,'white',{ foundation: true, x,z:0,base:-.49,width:6.19,span:4.15,depth:13.61,
    spring:4.72,rise:2.08,top:9.21});
  // Follow the skewed roadside walls independently of the straight passage.
  for (const [ring,front] of [
    [[r[0],r[1],[-5.11,6.81],[-5.11,-7.07]],3],
    [[[1.07,-6.87],[1.07,6.87],r[4],r[5]],3],
  ]) body(g,section(ring),-.49,9.21,'white',tier,(f,i)=>{
    if (i!==front) return;
    course(f,8.44,'lioz',.44);
    if (f.w>3) {
      pier(f,f.w-.64,.07,8.23);
      if (!tier) panel(f,'lioz',.46,.33,2.97,.56);
    } else pier(f,f.w/2,.07,8.23);
  });
  rim(g,x,-6.79,4.23,4.47,2.25,tier);
  for (const u of [x-2.73,x+2.73]) {
    g.box('lioz',u,-.49,-6.76,.77,9.03,.22);
    for (const y of [.11,4.12,8.13]) g.box('lioz',u,y,-6.735,.97,.32,.28);
    if (!tier) for (let i=0;i<5;i++) g.box('lioz',u,.77+i*.64,-6.825,.73,.47,.12);
    finial(g,'lioz',u,9.78,-6.05,1.27,.29);
  }
  g.box('lioz',-.04,9.21,-.01,12.66,.57,13.38);
  g.box('white',x,9.78,-5.88,3.64,1.45,2.1);
  g.ball('dark',x,10.47,-6.939,.66,.66,.025);
  g.box('lioz',x,10.43,-6.88,1.24,.11,.13);
  if (!tier) {
    g.box('white',x,10.45,-6.965,.052,.44,.03);
    g.box('white',x,10.44,-6.965,.39,.052,.03);
  }
  archBay(g,'lioz',{x,z:-5.54,base:11.23,width:3.43,depth:1.95,
    span:1.59,spring:1.57,rise:.83,top:2.92});
  g.lathe('bronze',x,11.95,-5.91,[[.58,0],[.53,.16],[.27,1.03],[.09,1.71]],tier?8:16);
  finial(g,'lioz',x,14.15,-5.54,1.85,.61);
  if (tier<2) {
    // The recess liner sits against the passage spandrel behind the statue.
    g.box('dark',x,6.83,-6.81,1.66,1.98,.058);
    g.box('lioz',x,6.72,-6.8,1.61,.22,.33);
    g.cylinder('lioz',x,6.94,-6.69,.29,1.31,10,.63);
    g.ball('lioz',x,8.41,-6.71,.23,.27,.23);
    for (let i=0;i<7;i++) g.box('lioz',1.72+i*.67,9.78,-6.33,.24,.71,.24);
    g.box('lioz',3.73,10.46,-6.33,4.46,.18,.35);
  }
}

export function santaRanges(g,{chapel,eastRange},tier) {
  for (const [part,name,top] of [[chapel,'Ermida de Santa Catarina',1.56],[eastRange,'East barrack range',3.6]]) {
    const mesh=new Masonry(g);
    const [r]=part.rings,church=part===chapel,start=g.group.children.length;
    body(g,part,Math.min(...r.map(p=>p[2]))-.4,top,'white',tier,(f,i)=>{
      if (f.w<4) return;
      course(f,top-.56,'lioz',.34);
      const n=Math.max(1,Math.floor(f.w/4.7));
      bays(f,n,(x,j)=>{
        const gate=church ? i===2 : i===1&&j===2;
        const y=gate ? top-3.54:top-2.66;
        const path=arched(x,y,gate ? .85:.53,gate?1.83:1.01,.57,tier?5:9);
        f.opening([[path,0],[path,.43,'lioz']],'sandstone');
        if (!tier) f.bar('lioz',x-.055,y,.11,gate?2.36:1.56,.43,.21);
      });
    });
    const edge=frame(r[church?0:1],r[church?1:2]);
    for (const [l,h,a,b] of church?[[5.31,17.5,.16,9.1],[17.5,33.96,.14,6.52]]:
      [[-4.18,11,.16,10.72],[11,25.89,.16,5.82]]) {
      const [p,q,u,v]=edge.rect(l,h,a,b);
      roof(mesh,[q,u,v,p],top,top+1.18);
    }
    mesh.finish();
    for (const child of g.group.children.slice(start)) child.name=name;
  }
}
