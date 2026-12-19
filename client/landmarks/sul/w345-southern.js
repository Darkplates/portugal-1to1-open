import { segmentedCrown, theatreWindow } from './w345-r28.js';
import { bellRecess, carvedDoor, sash, steppedCap } from './w345-r27.js';
import { Masonry, mix } from './w240-masonry.js';
import { body, section, frame, roof, pyramid, bays, at } from './w345-dedicated.js';
import { panel, course } from './w345-monuments.js';
import { entrance, oculus } from './w345-squares.js';
import { light } from './w345-towers.js';
import { Face, arched, rectangle } from './w345-faces.js';
import { cinemaSign, inscriptions } from './w345-fronts.js';
import { traceRingFootings } from './wall-foundations.js';

function recess(f,path,d=.38) {
  f.opening([[path,0],[path,d,'lioz']],'dark');
}

// Vertical gable on the front and back edges of an inset rectangle.
export function gable(mesh,[a,b,c,d],y,peak) {
  const p=at(mix(a,b,.5),peak),q=at(mix(c,d,.5),peak);
  mesh.triangle('white',at(a,y),at(b,y),p);
  mesh.triangle('white',at(c,y),at(d,y),q);
  mesh.quad('tile',at(b,y),at(c,y),q,p);
  mesh.quad('tile',at(d,y),at(a,y),p,q);
}

function espinheiro(g,{main},tier) {
  const [r]=main.rings, mesh=new Masonry(g);
  body(g,main,-2.9,8,'white',tier,(f,i,court)=>{
    if (f.w<5) return;
    course(f,7.36,'lioz',.39);
    // Ember S1 R70: a lioz plinth course along the foot of the four
    // longest outer ranges, clear of the ground-floor openings, and
    // a string course above the cloister arches on its two long faces.
    if (!tier && !court && f.w>28) course(f,.10,'lioz',.32);
    if (!tier && court && f.w>15) course(f,3.72,'lioz',.24);
    const n=i===14 && !court ? 9 : Math.max(1,Math.floor(f.w/(court?3.5:5)));
    bays(f,n,(x,j)=>{
      if (!court && i===14 && j===4) {
        const arch=arched(x,.46,1.64,2.44,1.28,tier?6:10);
        const lining=arched(x,.51,1.43,2.34,1.16,tier?6:10);
        f.opening([[arch,0],[lining,.21,'lioz'],[lining,1.36,'white']],'dark');
        const sill=5.19;
        for (const sign of [-1,1]) {
          const pediment=[[x+sign*.52,sill+.50],[x+sign*2.15,sill],
            [x+sign*2.12,sill+.23],[x+sign*.59,sill+.73]];
          f.opening([[pediment,0],[pediment,.08,'lioz']],'lioz');
          panel(f,'lioz',x+sign*1.94-.13,.46,.26,4.54,.065);
        }
        oculus(f,x,6.27,.53,!tier);
        return;
      }
      if (court) recess(f,arched(x,.24,1.28,2.14,1.18,tier?5:10));
      else if (!tier || i===14) recess(f,rectangle(x-.53,1,1.06,1.9));
      recess(f,rectangle(x-.61,4.7,1.22,1.93));
      if (!tier) panel(f,'lioz',x-.77,4.4,1.54,.21);
      // Ember R5: lioz lintels over the ground-floor recesses.
      if (!court && (!tier || i===14)) panel(f,'lioz',x-.68,3.02,1.36,.24);
    });
  });
  // Cover the outer ranges independently, leaving the central cloister clear.
  roof(mesh,[r[31],r[0],r[1],r[30]],8,10.7);
  roof(mesh,[r[2],r[3],[-9,-7.7],[-10,-17]],8,10.3);
  roof(mesh,[[-19,3],[-18,16],[-9,15],[-10,3]],8,10.2);
  const [a,b,c,d]=frame(r[14],r[15]).rect(5,38,0,4.5);
  roof(mesh,[b,c,d,a],8,9.7);
  const nave=frame(r[16],r[17]).rect(.35,7.24,0,37);
  body(g,section(nave),8,10.6,'white',tier,(f,i)=>{
    if (i%2) {
      bays(f,6,x=>recess(f,arched(x,8.35,.65,1.04,.59,6)));
      // Ember R5: lioz buttress strips between the nave windows.
      for (let j=1;j<6;j++) panel(f,'lioz',f.w*j/6-.28,8.15,.56,2.3,.18);
    }
  });
  roof(mesh,nave,10.6,13);
  const tower=frame(r[16],r[17]).rect(.65,5.46,38,42.7);
  body(g,section(tower),8,14.4,'white',tier,f=>{
    light(f,f.w/2,11,1.7,2,!tier,'lioz','dark',true);
    course(f,13.95,'lioz',.32);
    // Ember R5: a lit slit and lioz corner quoins on the tower faces.
    if (!tier) {
      panel(f,'lioz',f.w/2-.28,8.6,.56,1.6,.1);
      for (const x of [.18,f.w-.54]) panel(f,'lioz',x,8.2,.36,5.5,.08);
    }
  });
  pyramid(mesh,tower,14.4,16);
  mesh.finish();
}

function devesa(g,{main,west,south},tier) {
  const [r]=main.rings, mesh=new Masonry(g), {rect,w}=frame(r[1],r[2]);
  body(g,main,-3.2,12,'white',tier,(f,i)=>{
    if (f.w<4) return;
    course(f,11.19,'lioz',.53);
    if (i===1) {
      const x=w/2;
      carvedDoor(f,{x,y:-1.62,half:1.88,spring:3.94,rise:1.48,depth:.94,tier});
      for(const u of [x-2.37,x+2.37]) {
        panel(f,'lioz',u-.27,-1.56,.54,4.54,.15);
        panel(f,'lioz',u-.39,3.05,.78,.51,.21);
      }
      panel(f,'lioz',x-2.99,4.31,5.98,.49,.21);
      sash(f,x,5.38,2.79,3.91,tier,{depth:.72,rail:true});
      for(const u of [2.4,w-2.4]) sash(f,u,6,1.62,3.29,tier);
      for (const x of [.83,w-.83]) panel(f,'lioz',x-.31,-1.84,.62,12.81);
      for (const u of [2.4,w-2.4]) light(f,u,-1.24,1.72,3,!tier,'lioz','dark',true);
      // Ember S0 R55: pilaster strips continuing the lower front
      // pilasters up between the sash windows (near/middle tiers).
      if (tier<2) for(const u of [x-2.37,x+2.37]) panel(f,'lioz',u-.25,5.5,.5,3.6,.15);
      // Ember S0 R56: segmented lioz string course across the front
      // at the door-head panel level, clear of the corner pilasters,
      // the centre panel and the side sash windows (near/middle).
      if (tier<2 && x-4.65>1.55) {
        panel(f,'lioz',1.55,4.95,x-3.1-1.55,.22,.14);
        panel(f,'lioz',x+3.1,4.95,w-1.55-(x+3.1),.22,.14);
      }
      // Ember S0 R56: the Ember R7 front dentil row repeated in
      // the middle tier.
      if (tier===1) for (let u=2.6; u<w-2.6 && u<f.w-2.6; u+=3.4) panel(f,'lioz',u-.19,10.62,.38,.28,.18);
      // Ember R7: dentils under the front eave course (near tier).
      if (!tier) for (let u=1.8; u<w-1.8 && u<f.w-1.8; u+=2.2) panel(f,'lioz',u-.19,10.62,.38,.28,.18);
      // Ember S1 R70: lioz sill panels under the two side sashes,
      // clear of the corner pilasters and the R56 string course.
      if (!tier) for (const u of [2.4,w-2.4]) panel(f,'lioz',u-.95,5.58,1.9,.26,.16);
    } else {
      const count=Math.max(1,Math.floor(f.w/6));
      bays(f,count,x=>light(f,x,6.6,1.37,2.8,!tier,'lioz','dark',true));
      // Ember R7: on the long side faces, recessed ground-floor lights
      // under the upper windows, a sill course between the levels, and
      // pilaster strips between the bays.
      if (f.w>12) {
        bays(f,count,x=>recess(f,rectangle(x-.55,1.7,1.1,2.1),.34));
        course(f,6.08,'lioz',.22);
        if (!tier) for (let j=1;j<count;j++) panel(f,'lioz',f.w*j/count-.25,2.1,.5,3.7,.18);
        if (!tier) for (let j=1;j<count;j++) panel(f,'lioz',f.w*j/count-.25,6.55,.5,3.9,.18);
        // Ember S0 R55: the same pilaster strips in the middle
        // tier, and dentils above the upper pilasters under the
        // eave course (near tier).
        if (tier===1) {
          for (let j=1;j<count;j++) panel(f,'lioz',f.w*j/count-.25,2.1,.5,3.7,.18);
          for (let j=1;j<count;j++) panel(f,'lioz',f.w*j/count-.25,6.55,.5,3.9,.18);
        }
        if (!tier) bays(f,count,x=>panel(f,'lioz',x-.19,10.62,.38,.28,.18));
        // Ember S0 R56: lioz corner quoins at the foot of the
        // longest side faces (near tier).
        if (!tier && f.w>16) for (const u of [.12,f.w-.6]) panel(f,'lioz',u,1.9,.48,3.85,.16);
        // Ember S1 R70: lioz hood panels over the central upper
        // light on the two longest flanks, clear of the bay
        // pilasters and the dentil row.
        if (!tier && f.w>21) panel(f,'lioz',f.w/2-1.0,10.06,2.0,.24,.16);
      }
    }
  });
  gable(mesh,rect(0,w,0,34),12,16.3);
  roof(mesh,rect(2,w-2,34,48),12,14.5);
  for (const part of [west,south]) {
    body(g,part,12,20,'white',tier,f=>{
      if (f.w<3) return;
      course(f,13.1,'lioz',.42);
      course(f,19.1,'lioz',.6);
      bellRecess(f,f.w/2,14.4,1.25,2.26,1.02,tier);
      if (!tier && f.w>5.9) for (const x of [.62,f.w-.62]) panel(f,'lioz',x-.19,13.6,.38,5.36);
      // Ember R7: dentils under the tower crown course (near tier).
      if (!tier && f.w>5) for (let u=2.2; u<f.w-2.2; u+=3.4) panel(f,'lioz',u-.17,18.52,.34,.26,.18);
      // Ember S0 R56: a lioz string course panel above the bell
      // arch, between the corner panels (near tier).
      if (!tier && f.w>5.9) panel(f,'lioz',1.0,18.05,f.w-2.0,.26,.15);
    });
    steppedCap(mesh,part.rings[0],20,23,'white');
  }
  mesh.finish();
}

function gale(g,{main,chapel,range},tier) {
  const [r]=main.rings,mesh=new Masonry(g);
  // Return the rampart around the bay, leaving the landward approach open.
  const inside=r.map(p=>mix(p,[0,0],.065));
  for (let i=0;i<8;i++) {
    const a=r[i], b=r[i+1], c=inside[i], d=inside[i+1];
    const h=p=>Math.max(1.15,p[2]+.92);
    g.traceFoundation?.({ role:'coastal rampart', a:[a[0],a[2]-1,a[1]], b:[b[0],b[2]-1,b[1]] });
    mesh.course('lioz',a,b,c,d,a[2]-1,b[2]-1,h(a),h(b),i===0||i===7);
  }
  body(g,range,-.9,4.34,'white',tier,f=>{
    bays(f,Math.floor(f.w/4),x=>light(f,x,1.16,1.2,1.95,!tier,'lioz','dark'));
  });
  roof(mesh,range.rings[0],4.34,6);
  body(g,chapel,-1.28,4.92,'white',tier,(f,i)=>{
    if (i===1) {
      entrance(f,f.w/2,-.18,1.81,2.06,.87,false,!tier);
      oculus(f,f.w/2,4.02,.41,!tier);
    } else if (i%2===0) bays(f,2,x=>{
      light(f,x,1.86,.71,1.23,!tier,'lioz','dark',true);
    });
  });
  const [,a,b]=chapel.rings[0],{rect,w}=frame(a,b);
  gable(mesh,rect(0,w,1.04,9.95),4.92,6.56);
  body(g,section(rect(w/2-1,w/2+1,0,1.04)),4.92,7.84,'white',tier,(f,i)=>{
    if (i%2!==0) return;
    if (!tier) {
      const outer=arched(1,6.16,.62,.8,.5,8), inner=arched(1,6.22,.5,.75,.44,8);
      f.opening([[outer,0],[inner,.13,'lioz'],[inner,.5,'lioz']],'dark');
    } else recess(f,arched(1,6.16,.5,.85,.46,8));
  });
  gable(mesh,rect(w/2-1,w/2+1,0,1.04),7.84,8.4);
  mesh.finish();
}

function casino(g,{main},tier) {
  const [r]=main.rings, {rect,w,point}=frame(r[8],r[9]);
  body(g,main,-.84,5.8,'white',tier,(f,i)=>{
    if (f.w<4) return;
    course(f,4.64,'lioz',.81);
    const n=i===8?11:Math.max(1,Math.floor(f.w/3.6));
    bays(f,n,(x,j)=>{
      const door=(i===8||i===15)&&Math.abs(j-(n-1)/2)<=1;
      const span=f.w/n-.45, y=door?0:.79;
      const path=rectangle(x-span/2,y,span,4.16-y);
      const setBack=door ? .97 : .49;
      f.opening([[path,0],[path,setBack,'dark']],door?'dark':'glass');
      if (door && i===8) f.bar('lioz',x-.075,y,.15,4.16-y,setBack,.22);
      if (!tier && !door) {
        f.bar('lioz',x-.07,y,.14,4.16-y,.49,.28);
        f.bar('lioz',x-span/2,3.3,span,.13,.49,.32);
      }
      // Ember R5: a lioz sill slab under each front glass bay.
      if ((i===8 || i===15) && tier<2 && !door) f.bar('lioz',x-span/2-.06,.62,span+.12,.14,.49,.18);
    });
    // Ember R5: entrance canopy over the three central door bays.
    if (i===8 && tier<2) {
      const group=3*f.w/n;
      f.bar('lioz',f.w/2-group/2,4.16,group,.18,.97,.14);
      for (const sign of [-1,1]) f.bar('lioz',f.w/2+sign*(group/2-.11),0,.22,4.16,.97,.12);
    }
    // Ember R52: lioz pilaster strips between the glass bays on the
    // front and the two long side faces (near tier only, clear of
    // the central door group; trim panels in the existing lioz batch).
    if (!tier && (i===8 || i===9 || i===7 || i===5 || i===11))
      for (let j=1;j<n;j++) {
        if (i===8 && j>=5 && j<=6) continue;
        panel(f,'lioz',j*f.w/n-.17,.85,.34,3.1,.1);
      }
  });
  body(g,section(rect(5,w-5,1.6,21)),5.8,9,'lioz',tier,(f,i)=>{
    if (i===0) return;
    course(f,6.4,'dark',1.3);
    if (i===2 && f.w>5) {
      bays(f,7,x=>panel(f,'dark',x-.52,8.05,1.04,.47,.17));
    }
    // Ember R5: pale panels breaking up the upper block's street face.
    if (!tier && (i===1 || i===3) && f.w>5) bays(f,5,x=>panel(f,'white',x-.45,7.85,.9,1.0,.08));
  });
  body(g,section(rect(8,w-8,1,1.6)),5.8,9,'white',tier,()=>{});
  if (!tier) {
    const [x,z]=point(w/2,1.49);
    cinemaSign(g,{x,z,yaw:Math.atan2(r[8][1]-r[9][1],r[9][0]-r[8][0])},6.66,inscriptions.monteGordo,1.84);
  }
  body(g,section(rect(10,w-10,7,19)),9,10.5,'white',tier,(f,i)=>{
    course(f,9.3,'dark',.57);
    // Ember R5: dark posts under the roof terrace crown.
    if (!tier && (i===0 || i===2) && f.w>5) bays(f,5,x=>panel(f,'dark',x-.3,9.92,.6,.5,.06));
  });
}

function bernardim(g,{main},tier) {
  const [r]=main.rings,mesh=new Masonry(g),edge=frame(r[3],r[4]),{rect,w}=edge;
  body(g,main,-.59,10.8,'white',tier,(f,i)=>{
    if (f.w<3) return;
    course(f,10.19,'lioz',.43);
    if (i===3) {
      for (const x of [w/2-2.57,w/2,w/2+2.57]) {
        carvedDoor(f,{x,y:.22,half:.99,spring:2.33,rise:.58,depth:.73,tier});
      }
      course(f,3.6,'lioz',.39);
      theatreWindow(f,w/2,4.72,tier);
      if(!tier) for(const x of [w/2-1.42,w/2,w/2+1.42]) {
        const y=x===w/2 ? 9.40 : 9.03;
        const mask=[[x-.21,y+.15],[x+.21,y+.15],[x+.17,y-.04],[x,y-.22],[x-.17,y-.04]];
        f.opening([[mask,0],[mask,.11,'lioz']],'lioz');
      }
      for (const x of [.6,w-.6]) panel(f,'lioz',x-.3,.1,.6,3.32);
      for (const x of [1,w-1]) light(f,x,4.92,.84,2.36,!tier,'lioz','dark',true);
      if (!tier) for (const x of [1.12,w-1.12]) oculus(f,x,9,.48,true);
      // Ember R9: sill panels under the front side lights and a
      // dentil row under the eave course (near tier), clear of
      // the masks and oculi.
      if (!tier) {
        for (const x of [1,w-1]) panel(f,'lioz',x-.8,4.35,1.6,.25,.12);
        for (let u=1;u<f.w-.8;u+=.95) {
          if ([w/2-1.42,w/2,w/2+1.42].some(mx=>Math.abs(u-mx)<.5)) continue;
          panel(f,'lioz',u-.17,9.78,.34,.26,.14);
        }
      }
    } else {
      const nb=Math.max(1,Math.floor(f.w/5));
      bays(f,nb,x=>{
        light(f,x,5.25,1.6,2.65,!tier,'lioz','dark',true);
        if (i===1||i===5) light(f,x,.46,1.62,2.44,!tier,'lioz','dark');
      });
      // Ember R9: plinth course, an inter-floor string course on
      // the faces with ground lights, and pilaster strips between
      // the bays (segmented at the string course on those faces).
      if (tier<2) {
        course(f,-.35,'lioz',.35);
        if (!tier) {
          if (i===1||i===5) course(f,3.55,'lioz',.3);
          for (let j=1;j<nb;j++) {
            const bx=j*f.w/nb;
            if (i===1||i===5) {
              panel(f,'lioz',bx-.24,.18,.48,3.12,.16);
              panel(f,'lioz',bx-.24,4.03,.48,5.67,.16);
            } else panel(f,'lioz',bx-.24,.18,.48,9.52,.16);
          }
          // Ember S0 R57: capital blocks over the pilasters on
          // the long side faces, below the eave course
          // (near tier).
          if (f.w>18) for (let j=1;j<nb;j++)
            panel(f,'lioz',j*f.w/nb-.3,9.8,.6,.32,.14);
          // Ember S1 R70: lioz corner quoins on both long side
          // faces, clear of the plinth course, lights and capitals,
          // and a sill panel under the central rear light.
          if (i===0||i===6) for (const u of [.16,f.w-.64])
            panel(f,'lioz',u,.28,.48,9.42,.16);
          if (i===7) panel(f,'lioz',f.w/2-1.0,4.85,2.0,.24,.16);
        } else for (let j=1;j<nb;j+=2) panel(f,'lioz',j*f.w/nb-.24,.18,.48,9.52,.16);
      }
    }
  });
  body(g,section(rect(.15,w-.15,0,1.65)),10.8,11.75,'lioz',tier,()=>{});
  segmentedCrown(mesh,edge,w,11.75,12.60,tier);
  roof(mesh,rect(-3.2,w+3.2,2,20),10.8,13);
  // Ember R9: capped lioz chimney stacks breaking the main roof
  // slope, tops below the 13 m ridge (near and middle tiers).
  if (tier<2) for (const u of [w*.3,w*.7]) {
    mesh.solid('lioz',edge.rect(u-.5,u+.5,6,7.5),()=>11.3,12.6);
    mesh.solid('lioz',edge.rect(u-.62,u+.62,5.88,7.62),()=>12.6,12.78);
  }
  // Ember S0 R57: a third capped stack at the centre (near tier).
  if (!tier) {
    mesh.solid('lioz',edge.rect(w*.5-.5,w*.5+.5,6,7.5),()=>11.3,12.6);
    mesh.solid('lioz',edge.rect(w*.5-.62,w*.5+.62,5.88,7.62),()=>12.6,12.78);
  }
  body(g,section(rect(-3,w+3,20,30)),10.8,14,'white',tier,(f,i)=>{
    course(f,13,'lioz',.57);
    // Ember R9: plinth course and pilasters on the blank stage-
    // house faces, between the two existing courses.
    if (tier<2) {
      course(f,11.4,'lioz',.35);
      if ((i===0||i===2) && f.w>10) {
        const nb=Math.max(1,Math.floor(f.w/5));
        for (let j=1;j<nb;j++) {
          if (tier && j%2===0) continue;
          panel(f,'lioz',j*f.w/nb-.24,11.93,.48,.95,.14);
        }
      }
    }
  });
  mesh.finish();
}

function almadena(g,{main},tier) {
  const [r]=main.rings,mesh=new Masonry(g), {w,rect}=frame(r[15],r[16]);
  traceRingFootings(g, 'coastal plinth', r, -.95);
  // One thin return survives along the south side. Preserve its concavities.
  body(g,main,-.95,1.57,'lioz',tier,(f,i)=>{
    if (i===15) recess(f,rectangle(w/2-1.07,.15,2.14,1.415));
  });
  body(g,section(rect(w/2-2.2,w/2+2.2,0,1.25)),1.57,4.5,'lioz',tier,(f,i)=>{
    if (i%2===0) entrance(f,2.2,2.02,2.14,.55,1.08,false,!tier);
  });
  for (const [i,j,height] of [[12,15,2.93],[16,20,3.36],[5,7,2.15]]) {
    const ring=r.slice(i,j+1);
    mesh.solid('lioz',ring,()=>1.57,height);
    if (tier===2) continue;
    const [a,b]=ring, c=mix(a,ring.at(-1),.18);
    const n=tier?3:7;
    for (let k=0;k<n;k++) {
      const l=k/n,h=(k+1)/n,top=t=>height+.19+.61*Math.abs(Math.sin(t*7.5+i));
      mesh.course('lioz',mix(a,b,l),mix(a,b,h),mix(c,mix(b,c,.06),l),mix(c,mix(b,c,.06),h),height,height,top(l),top(h));
    }
  }
  mesh.finish();
}

const classic=['white','tile','lioz','dark'];
export const southern = {
  'convento-do-espinheiro':[espinheiro,classic],
  'santa-maria-da-devesa':[devesa,classic],
  'forte-de-santo-antonio-da-pedra-da-gale':[gale,classic],
  'casino-de-monte-gordo':[casino,['white','glass','lioz','dark']],
  'teatro-bernardim-ribeiro':[bernardim,classic],
  'forte-de-almadena':[almadena,['lioz','dark']],
};
