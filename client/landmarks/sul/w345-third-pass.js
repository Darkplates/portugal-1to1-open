import { bellRecess, carvedDoor, sash, semedoCrown, steppedCap } from './w345-r27.js';
import { Masonry, mix } from './w240-masonry.js';
import { body, section, frame, roof, pyramid, bays } from './w345-dedicated.js';
import { panel, course } from './w345-monuments.js';
import { entrance, oculus, pier } from './w345-squares.js';
import { light } from './w345-towers.js';
import { gable } from './w345-southern.js';
import { cinemaSign, inscriptions } from './w345-fronts.js';

function bells(g,ring,base,top,tier,withBell=false,ember57=false,ember58=false) {
  body(g,section(ring),base,top,'white',tier,f=>{
    const x=f.w/2;
    course(f,top-5.8,'lioz',.42);
    course(f,top-.86,'lioz',.57);
    // Ember S0 R57 (Olhao tower only): a centre corbel on each
    // face below the top course, clear of the bell recess (near
    // tier).
    if (ember57 && !tier) panel(f,'lioz',x-.17,top-1.55,.34,.45,.12);
    // Ember S0 R58 (Albufeira tower only): centre corbel below the
    // top course on each face, clear of the bell recess (near tier).
    if (ember58 && !tier) panel(f,'lioz',x-.17,top-1.55,.34,.45,.12);
    if(withBell) bellRecess(f,x,top-4.94,Math.min(1.13,f.w*.235),2.02,.92,tier);
    else light(f,x,top-4.92,Math.min(2,f.w*.46),3.12,!tier,'lioz','dark',true);
    if (top-base>8) light(f,x,base+1.23,.65,1.52,!tier,'lioz','dark');
    if (!tier && f.w>4.5) for (const u of [.51,f.w-.51]) pier(f,u,top-5.24,4.23);
  });
}

function olhao(g,{main},tier) {
  const [r]=main.rings,mesh=new Masonry(g), {w,rect,point}=frame(r[0],r[1]);
  body(g,main,-.84,12.85,'white',tier,(f,i)=>{
    if (f.w<3) return;
    course(f,12.15,'lioz',.45);
    if (i===0) {
      carvedDoor(f,{x:w/2,y:.27,half:1.55,spring:3.64,rise:1.43,depth:.88,tier});
      for (const side of [-1,1]) {
        panel(f,'lioz',w/2+side*2.18-.19,.28,.38,4.96,.14);
        panel(f,'lioz',w/2+side*2.18-.37,5.30,.74,.36,.19);
      }
      panel(f,'lioz',w/2-2.40,5.75,4.80,.48,.19);
      const x=w/2;
      const apron=[[x-1.42,6.70],[x+1.42,6.70],[x+1.22,7.10],[x-1.22,7.10]];
      f.opening([[apron,0],[apron,.16,'lioz']],'lioz');
      for (const u of [3,x,w-3]) sash(f,u,7.24,u===x ? 2.04 : 1.68,2.94,tier,{depth:.53});
      for (const x of [.63,w-.63]) {
        if (tier) panel(f,'lioz',x-.49,.29,.98,11.67);
        else for (let j=0;j<15;j++) panel(f,'lioz',x-.49,.29+j*.78,.98,.71);
      }
      // Ember R8: dentil row under the front eave course (near
      // tier), clear of the segmented corner quoins.
      if (!tier) for (let u=2;u<f.w-2;u+=2.3) {
        if (Math.abs(u-.63)<1 || Math.abs(u-(f.w-.63))<1) continue;
        panel(f,'lioz',u-.16,11.45,.32,.26,.14);
      }
      // Ember S0 R57: pilaster strips between the front sash
      // lights, clear of the lintel band and the sash heads
      // (near tier).
      if (!tier) for (const u of [(3+x)/2,(x+w-3)/2])
        panel(f,'lioz',u-.24,6.45,.48,4.25,.14);
    } else if (i===6) {
      entrance(f,f.w/2,.19,2.08,2.32,1.07,false,!tier);
      oculus(f,f.w/2,7.69,1.15,!tier);
      // Ember S0 R57: pilasters flanking the rear entrance plus
      // a sill panel below the oculus (trim only on this plain
      // rear face).
      if (tier<2) {
        for (const u of [f.w/2-2.6,f.w/2+2.6])
          panel(f,'lioz',u-.2,1.85,.4,8.6,.12);
        if (!tier) panel(f,'lioz',f.w/2-.85,5.95,1.7,.3,.12);
      }
    } else {
      const nb=Math.max(1,Math.floor(f.w/6));
      bays(f,nb,x=>light(f,x,7.81,1.37,2.31,!tier,'lioz','dark',true));
      // Ember R8: ground floor under the upper lights on the plain
      // side faces — plinth course, bay pilasters and ground lights
      // (alternating in the middle tier).
      if (tier<2) {
        course(f,1.05,'lioz',.42);
        // Ember S0 R57: string course below the eave course on
        // the plain side faces, clear of the pilaster tops.
        course(f,11.0,'lioz',.3);
        for (let j=1;j<nb;j++) {
          if (tier || j%2) continue;
          panel(f,'lioz',j*f.w/nb-.2,1.85,.4,8.6,.12);
        }
        bays(f,nb,(x,j)=>{
          if (j%2) return;
          light(f,x,1.9,1.37,2.0,!tier,'lioz','dark');
        });
      }
    }
  });
  roof(mesh,rect(.41,w-.5,1.64,39),12.85,15.92);
  // A rising scroll profile, extruded back to the nave roof.
  const profile=[0,.09,.19,.28,.35,.42,.5,.58,.65,.72,.81,.91,1];
  const heights=[13.43,13.63,14.18,15.9,16.21,17.33,17.74,17.33,16.21,15.9,14.18,13.63,13.43];
  for (let i=1;i<profile.length;i++) {
    const [a,b,c,d]=rect(profile[i-1]*w,profile[i]*w,0,1.64);
    const y=heights[i-1],z=heights[i];
    mesh.course('white',a,b,d,c,12.85,12.85,y,z,i===1||i===profile.length-1);
    mesh.course('lioz',a,b,d,c,y,z,y+.35,z+.35,true);
  }
  const [cx,cz]=point(w/2,.71);
  g.box('lioz',cx,18,cz,.22,1.62,.22);
  g.box('lioz',cx,18.96,cz,1.1,.19,.2,-Math.atan2(r[1][1]-r[0][1],r[1][0]-r[0][0]));
  // The small projection contains OSM bell tower node 8316625214.
  const t=frame(r[2],r[3]), tower=t.rect(.15,t.w-.36,0,3.98);
  bells(g,tower,12.85,22.17,tier,true,true);
  pyramid(mesh,tower,22.17,25,'white');
  // Ember R8: lioz pinnacle finials at the bell-tower corners
  // (existing lioz cylinder batch, tops below the pyramid peak),
  // and capped chimney stacks on both nave roof slopes.
  if (tier<2) {
    const tc=tower.reduce((s,p)=>[s[0]+p[0]/4,s[1]+p[1]/4],[0,0]);
    if (!tier) for (const p of tower) {
      const [u,v]=mix(p,tc,.22);
      g.cylinder('lioz',u,22.17,v,.3,1.5,10);
    }
    for (const s of [-1,1]) {
      const cu=w/2+s*3.4;
      mesh.solid('lioz',rect(cu-.5,cu+.5,17,18.4),()=>14.4,15.35);
      mesh.solid('lioz',rect(cu-.62,cu+.62,16.88,18.52),()=>15.35,15.52);
    }
  }
  const [x,z]=point(w-1.11,.82);
  g.cylinder('lioz',x,13.5,z,.62,1.3,10);
  g.cylinder(tier===2?'lioz':'dark',x,14.8,z,.49,.79,10);
  g.cylinder('white',x,15.59,z,.63,.61,10,.17);
  mesh.finish();
}

function albufeira(g,{main},tier) {
  const [r]=main.rings,mesh=new Masonry(g), {w,rect}=frame(r[7],r[8]);
  const nave=w-5.36;
  body(g,main,-5.95,11.3,'white',tier,(f,i)=>{
    if (f.w<3) return;
    course(f,10.48,'lioz',.51);
    if (i===7) {
      const x=nave/2;
      carvedDoor(f,{x,y:-3.39,half:1.51,spring:3.74,rise:1.25,depth:1.03,tier});
      for(const u of [x-2.04,x+2.04]) panel(f,'lioz',u-.25,-3.22,.50,5.08,.16);
      panel(f,'lioz',nave/2-2.34,2.21,4.68,.54);
      sash(f,nave/2,4.42,2.11,3.27,tier,{depth:.57});
      for (const x of [.69,nave-.63,w-.68]) pier(f,x,-3.83,14.1);
      for (const y of [-2.95,2.2,6.53]) light(f,w-2.68,y,1.08,2.12,!tier,'lioz','dark',true);
      // Ember R9: dentil row under the front eave course (near
      // tier), clear of the pier caps.
      if (!tier) for (let u=1.4;u<f.w-1.2;u+=1.5) {
        if ([.69,nave-.63,w-.68].some(px=>Math.abs(u-px)<.85)) continue;
        panel(f,'lioz',u-.17,9.82,.34,.26,.14);
      }
      // Ember S0 R58: interleaved dentils between the R9 row
      // (near tier, same pier clearances).
      if (!tier) for (let u=2.15;u<f.w-1.2;u+=3) {
        if ([.69,nave-.63,w-.68].some(px=>Math.abs(u-px)<.85)) continue;
        panel(f,'lioz',u-.17,9.82,.34,.26,.14);
      }
    } else if (i===3) {
      oculus(f,f.w/2,7.6,1.05,!tier);
      // Ember R9: plinth course and corner quoins on the rear face.
      if (tier<2) {
        course(f,-2.9,'lioz',.42);
        if (!tier) for (const u of [.12,f.w-.6]) panel(f,'lioz',u,-2.3,.48,12.2,.16);
        // Ember S0 R58: pilasters flanking the oculus and a sill
        // panel below it on this plain rear face (near tier).
        if (!tier) {
          for (const u of [f.w/2-2.6,f.w/2+2.6]) panel(f,'lioz',u-.2,-2.3,.4,12.2,.12);
          panel(f,'lioz',f.w/2-.85,5.95,1.7,.3,.12);
        }
      }
    } else {
      const nb=Math.max(1,Math.floor(f.w/5));
      bays(f,nb,x=>light(f,x,6.2,1.17,2.29,!tier,'lioz','dark',true));
      // Ember R9: plinth course, bay pilasters and sill panels
      // under the side lights on the plain long faces.
      if (tier<2) {
        course(f,-2.9,'lioz',.42);
        if (!tier) {
          for (let j=1;j<nb;j++) panel(f,'lioz',j*f.w/nb-.24,-2.3,.48,12.2,.16);
          for (const u of [.12,f.w-.6]) if (f.w>9) panel(f,'lioz',u,-2.3,.48,12.2,.16);
          bays(f,nb,x=>panel(f,'lioz',x-.95,5.5,1.9,.3,.14));
        } else for (let j=1;j<nb;j+=2) panel(f,'lioz',j*f.w/nb-.24,-2.3,.48,12.2,.16);
        // Ember S0 R58: segmented string panels below the eave
        // course between the pilasters (near tier; alternate bays
        // in the middle tier), and sill panels in the middle tier.
        bays(f,nb,(x,j)=>{
          if ((!tier && j%2) || (tier===1 && !(j%4))) panel(f,'lioz',x-.6,9.5,1.2,.26,.14);
          if (tier===1 && !(j%2)) panel(f,'lioz',x-.95,5.5,1.9,.3,.14);
        });
      }
    }
  });
  gable(mesh,rect(.21,nave,0,21.6),11.3,14.75);
  roof(mesh,frame(r[3],r[4]).rect(.42,12.35,0,15.9),11.3,13.89);
  const tower=rect(nave,w-.17,0,5.13);
  bells(g,tower,11.3,23.71,tier,true,false,true);
  const cap=rect(nave+.29,w-.49,.32,4.8);
  mesh.solid('lioz',cap,()=>23.71,24.38);
  steppedCap(mesh,cap,24.38,28,'white');
  // Ember R9: capped lioz chimney stacks breaking the side roof
  // slope, tops below its 13.89 m ridge (near and middle tiers).
  if (tier<2) {
    const side=frame(r[3],r[4]);
    for (const u of [3.2,8.6]) {
      mesh.solid('lioz',side.rect(u-.5,u+.5,3,4.5),()=>11.6,13.15);
      mesh.solid('lioz',side.rect(u-.62,u+.62,2.88,4.62),()=>13.15,13.32);
    }
    // Ember S0 R58: a third capped stack between the R9 pair
    // (near tier only, to hold the middle-tier R28 cap).
    if (!tier) for (const u of [5.9]) {
      mesh.solid('lioz',side.rect(u-.5,u+.5,3,4.5),()=>11.6,13.15);
      mesh.solid('lioz',side.rect(u-.62,u+.62,2.88,4.62),()=>13.15,13.32);
    }
  }
  mesh.finish();
}

function faro(g,{main},tier) {
  const [r]=main.rings,mesh=new Masonry(g);
  body(g,main,-1.89,5.16,'white',tier,(f,i)=>{
    if (f.w<3) return;
    course(f,4.57,'blue',.35);
    bays(f,Math.round(f.w/3.47),(x,j)=>{
      const door=i===1||i===2||((i===6||i===7)&&j%3===0);
      light(f,x,door ? .12:1.55,1.37,door?3.16:1.73,!tier,'blue','dark',true);
      if (!door) {
        panel(f,'blue',x-1.19,.14,2.38,1.13,.09);
        if (!tier) for (const y of [.29,.99]) f.bar('white',x-1.06,y,2.12,.11,.09,.02);
      }
    });
  });
  const {w,rect,point}=frame(r[1],r[3]), upper=rect(.19,w-.19,.06,11.07);
  body(g,section(upper),5.16,9.15,'white',tier,(f,i)=>{
    course(f,8.69,'blue',.25);
    bays(f,i%2?3:4,x=>light(f,x,6.42,1.24,1.81,!tier,'blue','dark'));
    if (!i) panel(f,'blue',f.w/2-1.68,5.24,3.36,.94,.13);
  });
  if (!tier) {
    const [x,z]=point(w/2,.7);
    cinemaSign(g,{x,z,yaw:Math.atan2(r[1][1]-r[3][1],r[3][0]-r[1][0])},5.38,inscriptions.faro,.83);
  }
  roof(mesh,[upper[1],upper[2],upper[3],upper[0]],9.15,10.8);
  for (const i of [5,8]) {
    const edge=frame(r[i],r[i+1]);
    roof(mesh,edge.rect(.14,edge.w-.14,0,12.54),5.16,7.08);
  }
  mesh.finish();
}

function beja(g,{main},tier) {
  const [outer,inner]=main.rings,mesh=new Masonry(g);
  // Grow each tread from the surveyed 19-sided arena, independently
  // of the 28 outer bays. The central hole remains completely open.
  const band=s=>inner.map(p=>mix([1.32,-.87],p,s));
  const rows=[11,6,2][tier];
  body(g,main,-1.13,3.16,'white',tier,(f,i,hole)=>{
    if (hole) return;
    const y=outer[i][2]+.08, x=f.w/2;
    if ([4,12,19,25].includes(i)) {
      const height=3.03-y;
      carvedDoor(f,{x,y,half:i===4 ? 1.53 : 1.23,spring:height*.70,rise:height*.29,
        depth:i===4 ? .88 : .46,tier,stone:'ochre',stile:i===4});
      for(const u of [.28,x+1.73]) {
        const span=x-2.01;
        if(span>.18) panel(f,'ochre',u,y+.04,span,.32,.11);
      }
      // Ember R8: dark lantern panels flanking the principal gate
      // (near tier), clear of the existing ochre panels below.
      if (!tier && i===4) {
        for (const s of [-1,1]) panel(f,'dark',x+s*2.05-.2,y+.62,.4,.62,.14);
      }
    } else {
      panel(f,'ochre',.10,y+.04,f.w-.20,.32,.08);
      // Ember R8: small dark service slits between the perimeter
      // gates on the lower ring, skipped where the surveyed wall
      // head is close to the rising ground.
      if (tier<2 && 3.03-y>1.75) panel(f,'dark',x-.3,y+.8,.6,Math.min(.85,3.03-y-1.15),.12);
      // Ember S0 R60: ochre string panels above the service slits
      // on the principal-gate sector of the lower ring (near tier).
      if (!tier && [3,5].includes(i)) panel(f,'ochre',x-1.2,y+1.95,2.4,.24,.1);
    }
  });
  for (let i=0;i<rows;i++) {
    const a=band(1+.47*i/rows),b=band(1+.47*(i+1)/rows);
    const y=3.16+4.54*i/rows;
    a.forEach((v,j)=>{
      const k=(j+1)%a.length;
      mesh.course(i%2?'lioz':'white',v,a[k],b[j],b[k],y,y,y+4.54/rows,y+4.54/rows);
    });
  }
  body(g,{rings:[outer,band(1.47)]},3.16,8.37,'white',tier,(f,i,hole)=>{
    if (hole) return;
    course(f,7.67,'ochre',.47);
    const x=f.w/2;
    if(i===4) {
      sash(f,x,3.68,2.65,2.83,tier,{stone:'ochre',depth:.66});
      panel(f,'ochre',x-1.8,6.81,3.6,.53,.17);
    } else light(f,x,3.44,2.43,2.93,!tier,'ochre','dark',true);
    for (const u of [.55,f.w-.55]) panel(f,'ochre',u-.23,3.33,.46,4.18);
    // Ember R8: intermediate ochre pilasters dividing the longer
    // upper ring bays (both sides near tier, one side middle tier).
    if (tier<2 && f.w>6.4) {
      if (!tier) for (const s of [-1,1]) panel(f,'ochre',x+s*2.3-.18,3.5,.36,3.6,.1);
      else panel(f,'ochre',x-2.3-.18,3.5,.36,3.6,.1);
    }
    // Ember S0 R60: ochre dentils under the eave course, between
    // the centre lights and the corner pilasters, and sill panels
    // under the centre lights on the principal-gate sector
    // (faces 3-5; near tier only, leaving the middle tier's 13
    // triangles of headroom untouched). Face 4 carries the sash
    // panel above its gate, so it takes the sill panel only.
    if (!tier && [3,4,5].includes(i)) {
      if (i!==4) for (const s of [-1,1]) panel(f,'ochre',x+s*1.85-.17,7.18,.34,.24,.1);
      if (i===4) panel(f,'ochre',x-1.6,3.2,3.2,.22,.12);
    }
  });
  for (const i of [4,12,19,25]) {
    const {w,rect}=frame(outer[i],outer[(i+1)%outer.length]);
    mesh.solid('ochre',rect(.41,w-.41,.12,1.8),()=>8.37,9.03);
    mesh.solid('white',rect(1,w-1,.17,1.76),()=>9.03,10);
  }
  mesh.finish();
}

function aguias(g,{main},tier) {
  const [r]=main.rings, mesh=new Masonry(g);
  body(g,main,-.65,16.98,'lioz',tier,(f,i)=>{
    course(f,16.12,'tile',.39);
    if (i===2) entrance(f,f.w/2,.52,1.87,2.65,1.06,true,!tier);
    else light(f,f.w/2,2.13,.33,1.48,false,'white','dark');
    for (const y of [5.66,10.52]) {
      bays(f,f.w>15?3:1,x=>{
        light(f,x,y,1.12,2.14,!tier,'white','dark',true);
        panel(f,'tile',x-.92,y-.48,1.84,.22);
      });
    }
  });
  const corners=[r[1],r[2],r[3],r[4]];
  corners.forEach((v,i)=>{
    const [x,z]=mix(v,corners[(i+2)%4],.098);
    const sides=[14,9,7][tier];
    g.cylinder('white',x,16.98,z,1.06,.87,sides,1.29);
    g.cylinder('lioz',x,17.85,z,1.36,.99,sides);
    g.cylinder('tile',x,18.84,z,1.45,3.16,sides,.05);
  });
  corners.forEach((a,i)=>{
    const {w,rect}=frame(a,corners[(i+1)%4]);
    mesh.solid('lioz',rect(1.43,w-1.43,.12,.89),()=>16.98,17.68);
    for (let j=0;j<7;j++) {
      const x=w/2+(j-3)*2.09;
      mesh.solid('lioz',rect(x-.53,x+.53,.12,.89),()=>17.68,18.49);
    }
    const n=i%2?2:3;
    for (let j=0;j<n;j++) {
      const x=w*(j+1)/(n+1), cap=rect(x-.58,x+.58,3.21,4.31);
      mesh.solid('white',cap,()=>16.98,19.04);
      mesh.solid('tile',cap,()=>19.04,19.36);
    }
  });
  mesh.finish();
}

function semedo(g,{main},tier) {
  const [r]=main.rings, mesh=new Masonry(g), {w,rect}=frame(r[2],r[3]);
  body(g,main,-1.13,10.51,'white',tier,(f,i)=>{
    if (f.w<3.6) return;
    course(f,9.82,'ochre',.47);
    if (i===2) {
      course(f,4.74,'ochre',.39);
      bays(f,3,x=>{
        carvedDoor(f,{x,y:.23,half:1.74,spring:2.38,rise:1.63,depth:1.49,tier,stone:'ochre'});
        sash(f,x,5.56,2.43,2.91,tier,{stone:'ochre',depth:.55,rail:true});
        panel(f,'ochre',x-1.50,8.84,3,.62,.18);
        // Ember R5: brackets carrying the entrance canopy line.
        if (!tier) for (const sign of [-1,1]) f.bar('ochre',x+sign*1.9-.09,3.6,.18,.68,.3,.12);
      });
      // Ember R5: canopy band over the three foyer doors, kept inside
      // the surveyed face so the plan containment check still passes.
      if (!tier) f.bar('ochre',.5,4.28,f.w-1,.18,.3,.1);
      // Ember S1 R70: an ochre frieze band above the R5 canopy,
      // between its top and the 4.74 m string course.
      if (!tier) panel(f,'ochre',.6,4.52,f.w-1.2,.19,.12);
    } else if (i===7||i===13) {
      bays(f,6,x=>light(f,x,6.15,1.2,2.14,!tier,'ochre','dark'));
      // Ember S1 R70: an ochre string course across the long side
      // elevations between the ground and upper light stages.
      if (!tier) panel(f,'ochre',.45,4.62,f.w-.9,.24,.14);
      // Ember R5: ground-floor lights under the side windows.
      if (!tier) bays(f,6,x=>light(f,x,1.6,1.2,2.14,false,'ochre','dark'));
      if (tier===1) bays(f,2,x=>light(f,x,1.6,1.2,2.14,false,'ochre','dark'));
    } else if (i!==10) {
      light(f,f.w/2,2.06,1.38,2.48,!tier,'ochre','dark',true);
      // Ember R5: ochre corner pilasters on the plain side faces.
      if (!tier && f.w>8) for (const x of [.35,f.w-.75]) panel(f,'ochre',x,.2,.4,8.5,.1);
    }
  });
  const [a,b,c,d]=rect(.16,w-.16,0,4.15);
  semedoCrown(mesh,[a,b,c,d],10.51,13.88,tier);
  const auditorium=rect(-2.31,w+2.31,5,36);
  roof(mesh,auditorium,10.51,13.91);
  const rear=frame(r[10],r[11]);
  body(g,section(rear.rect(.19,rear.w-.19,0,13.85)),10.51,15.5,'white',tier,f=>{
    course(f,14.59,'ochre',.57);
    if (!tier) bays(f,5,x=>panel(f,'dark',x-.64,12.73,1.28,.68));
  });
  mesh.finish();
}

const church=['white','tile','lioz','dark'];
export const thirdPass = {
  'matriz-de-olhao':[olhao,church],
  'igreja-matriz-de-albufeira':[albufeira,church],
  'estacao-ferroviaria-de-faro':[faro,['white','tile','blue','dark']],
  'praca-de-touros-de-beja':[beja,['white','ochre','lioz','dark']],
  'torre-das-aguias':[aguias,church],
  'cine-teatro-curvo-semedo':[semedo,['white','ochre','tile','dark']],
};
