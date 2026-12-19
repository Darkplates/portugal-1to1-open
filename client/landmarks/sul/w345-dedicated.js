import { bulbCap, horseshoeGallery } from './w345-r28.js';
import { carvedDoor, sash } from './w345-r27.js';
import { Masonry, distance, mix } from './w240-masonry.js';
import { Face, rectangle, arched, shellFaces } from './w345-faces.js';
import { panel, course } from './w345-monuments.js';
import { light } from './w345-towers.js';
import { entrance, oculus } from './w345-squares.js';
import { horseshoe } from './w345-halls.js';

// The surveys are clockwise in X/Z. Slice towers and roofs directly
// from shared vertices so that adjoining volumes keep the same seams.
export const section = ring => ({rings:[ring]});
export const at = ([x,z],h) => [x,h,z];
export const centre = ring => [0,1].map(k=>ring.reduce((s,p)=>s+p[k],0)/ring.length);

export function body(g,part,low,top,wall,tier,decorate) {
  shellFaces(g,part,low,top,wall,(f,i,k)=>{
    if (tier<2) decorate(f,i,k);
  });
}

export function pyramid(mesh,ring,y,peak,material='tile') {
  const apex = at(centre(ring),peak);
  ring.forEach((p,i)=>mesh.triangle(material,at(p,y),at(ring[(i+1)%ring.length],y),apex));
}

// First and third sides are the short ends of a hipped roof.
export function roof(mesh,[a,b,c,d],y,peak) {
  const u=mix(a,b,.5), v=mix(c,d,.5);
  const p=at(mix(u,v,.17),peak), q=at(mix(u,v,.83),peak);
  mesh.triangle('tile',at(a,y),at(b,y),p);
  mesh.quad('tile',at(b,y),at(c,y),q,p);
  mesh.triangle('tile',at(c,y),at(d,y),q);
  mesh.quad('tile',at(d,y),at(a,y),p,q);
}

export function bays(f,count,draw) {
  for (let i=0;i<count;i++) draw(f.w*(i+.5)/count,i);
}

function palace(g,{main},tier) {
  const r=main.rings[0], mesh=new Masonry(g);
  body(g,main,-.5,8.8,'white',tier,(f,i)=>{
    if (f.w<4) return;
    course(f,4.14,'lioz',.36);
    course(f,8.16,'lioz',.38);
    // Ember R11: lioz plinth course below the ground-floor gallery,
    // sill panels under the upper sash and lights, and a dentil row
    // under the top course (trim only; recessed into the white faces).
    course(f,-.05,'lioz',.34);
    if (f.w>18) {
      // Pilasters and corner quoins are segmented at the 4.14 course
      // and stop below the dentil row, so no panels overlap.
      if (!tier) {
        for (let j=1;j<5;j++) panel(f,'lioz',j*f.w/5-.24,4.6,.48,3.0,.16);
        for (const u of [.1,f.w-.44]) {
          panel(f,'lioz',u,.95,.34,3.09,.16);
          panel(f,'lioz',u,4.6,.34,3.0,.16);
        }
      }
    } else if (i!==4) {
      const nb=Math.max(1,Math.floor(f.w/3.6));
      for (let j=0;j<nb;j++) panel(f,'lioz',f.w*(j+.5)/nb-.85,4.76,1.7,.18,.12);
    }
    if (f.w>18) for (let u=.7;u<f.w-.6;u+=(tier?3.2:1.6)) {
      if (i===4 && Math.abs(u-f.w/2)<1.7) continue;
      panel(f,'lioz',u-.15,7.72,.3,.26,.14);
    }
    if (f.w>18) {
      bays(f,5,(x,j)=>{
        horseshoeGallery(f,x,.64,j>0 && j<4 ? 1.43 : 1.21,tier);
        if (j>0 && j<4) sash(f,x,4.76,2.12,2.51,tier,{depth:.65,rail:true});
        else sash(f,x,5.11,1.24,1.83,tier,{depth:.44});
      });
    } else if (i===4) {
      horseshoeGallery(f,f.w/2,.83,1.41,tier);
      horseshoe(f,f.w/2,4.65,.72,!tier);
    } else {
      bays(f,Math.max(1,Math.floor(f.w/3.6)),x=>light(f,x,5.21,1.34,1.73,!tier,'lioz','dark',true));
    }
  });
  roof(mesh,[r[1],r[2],r[3],r[0]],8.8,11.45);
  roof(mesh,[r[8],r[9],r[10],r[7]],8.8,11.45);
  const turret=r.slice(11).concat([r[0]]);
  body(g,section(turret),8.8,11.75,'white',tier,(f,i)=>{
    // Ember R11: lioz string course at the turret base.
    if (f.w>1) course(f,8.98,'lioz',.2);
    if (i%2 && f.w>1) light(f,f.w/2,9.43,.44,1.32,false,'lioz','dark');
  });
  pyramid(mesh,turret,11.75,13.55);
  const lantern=[r[0],r[3],r[6],r[11]];
  body(g,section(lantern),8.8,12.25,'white',tier,f=>{
    course(f,11.71,'lioz',.33);
    // Ember R11: plinth course at the lantern base (trim only,
    // clear of the three lights).
    course(f,8.9,'lioz',.16);
    bays(f,3,x=>light(f,x,9.31,1.03,1.51,!tier,'lioz','dark',true));
  });
  pyramid(mesh,lantern,12.25,15.2);
  roof(mesh,[r[3],r[4],r[5],r[6]],8.8,10.36);
  mesh.finish();
}

function alvito(g,{main},tier) {
  const r=main.rings[0], mesh=new Masonry(g);
  body(g,main,-1.7,9.45,'white',tier,(f,i,court)=>{
    if (f.w<6) return;
    course(f,8.77,'sandstone',.38);
    const gate=!court && i===25;
    bays(f,gate?7:Math.max(1,Math.floor(f.w/4.5)),(x,j)=>{
      if (gate && j===3) {
        entrance(f,x,.53,2.85,2.91,1.16,true,!tier);
        panel(f,'sandstone',x-.75,5.38,1.5,1.64);
        return;
      }
      light(f,x,5.5,1.26,1.83,!tier,'sandstone','dark',true);
      if (court || !tier) light(f,x,1.95,court?2.36:.52,1.48,!tier,'sandstone','dark',!!court);
    });
  });
  for (const [first,last,h] of [[0,11,13],[12,15,18],[16,25,13],[26,34,13],[35,43,13]]) {
    const ring=r.slice(first,last+1), keep=first===12;
    body(g,section(ring),9.45,h-.85,'sandstone',tier,(f,i)=>{
      if (f.w<1.13) return;
      course(f,h-1.6,'lioz',.26);
      if (keep) {
        bays(f,2,x=>light(f,x,12.25,1.11,1.94,!tier,'lioz','dark',true));
      } else if (i%2===0) light(f,f.w/2,10.01,.31,.98,false,'lioz','dark');
    });
    const mid=centre(ring);
    ring.forEach((a,i)=>{
      const b=ring[(i+1)%ring.length];
      const count=Math.max(1,Math.round(distance(a,b)/1.62));
      for (let j=0;j<count;j++) {
        const c=mix(a,b,(j+.22)/count),d=mix(a,b,(j+.78)/count);
        mesh.solid('sandstone',[c,d,mix(d,mid,.16),mix(c,mid,.16)],()=>h-.85,h);
      }
    });
  }
  mesh.finish();
}

function belixe(g,{main,quarters,magazine,battery,north,east},tier) {
  const r=main.rings[0],mesh=new Masonry(g);
  const foundation = (a, b, low, high) =>
    g.traceFoundation?.({role:'Belixe curtain',a:[a[0],low,a[1]],b:[b[0],high,b[1]]});
  // Retain the narrow approach out to the SW battery. Each parapet
  // is inset from its own surveyed span. Omit building frontage.
  function curtain(i,h0,h1,width) {
    const a=r[i], b=r[(i+1)%r.length];
    const f=new Face(mesh,a,b,0,1);
    const back=u=>{const [x,,z]=f.point(u,0,width);return [x,z];};
    foundation(a,b,Math.min(a[2]-2,h0-2),Math.min(b[2]-2,h1-2));
    mesh.course('sandstone',a,b,back(.24),back(f.w-.24),
      Math.min(a[2]-2,h0-2),Math.min(b[2]-2,h1-2),h0,h1,true);
  }
  for (const [i,a,b,w] of [[3,4,4,.65],[4,4,3,.65],[11,4,4,.7],[16,4,6,.6],[17,6,6,.6],
    [18,6,7,.6],[30,6,6,.6],[31,6,6,.6]]) curtain(i,a,b,w);
  const spur=r.slice(38,44);
  mesh.solid('sandstone',spur,p=>p[2]-2,-2.36);
  // The trace to the outwork is only about a metre wide. Its two
  // edges belong to the same wall, descending towards the battery.
  mesh.course('sandstone',r[37],r[38],r[44],r[43],-6,-12,4,-2.36,true);
  foundation(r[37],r[38],-6,-12);
  const link=north.rings[0][4];
  mesh.course('sandstone',link,r[30],mix(link,north.rings[0][5],.15),
    mix(r[30],r[4],.16),-.6,-.6,6,6,true);
  foundation(link,r[30],-.6,-.6);
  const gate=[...r.slice(32,37),r[4],r[30]];
  body(g,section(gate),-1,8.1,'sandstone',tier,(f,i)=>{
    if (i!==0) return;
    entrance(f,4.24,3.54,2.22,2.13,1.04,false,!tier);
    panel(f,'lioz',3.4,7.36,1.68,.54);
  });
  // The v10 cliff drops through the eastern end of the range.
  // Bed the stone foot below the lowest sample, then start the
  // limewashed storey at the same elevation as the adjoining range.
  for (const part of [north,east]) {
    const ring=part.rings[0];
    mesh.solid('sandstone',ring,p=>p[2]-3,9.25);
    body(g,part,9.25,part===north?15.7:14,'white',tier,f=>{
      if (f.w<3) return;
      course(f,part===north?15.05:13.33,'sandstone',.31);
      bays(f,Math.max(1,Math.floor(f.w/4)),x=>light(f,x,12,.87,.96,!tier,'sandstone','dark'));
    });
  }
  const n=north.rings[0];
  roof(mesh,[n[4],n[5],n[6],n[3]],15.7,17);
  // White domical vault over the small eastern chapel.
  const bands=tier===2 ? 2 : 5;
  for (let j=0;j<bands;j++) {
    const radius=k=>1.87*Math.sqrt(1-(k/bands)**2);
    g.cylinder('white',34.31,14+1.91*j/bands,-26.49,radius(j),1.91/bands,
      tier===0 ? 16 : 8,radius(j+1)/radius(j));
  }
  for (const [part,h] of [[quarters,6.45],[magazine,3],[battery,1.5]]) {
    body(g,part,Math.min(...part.rings[0].map(p=>p[2]))-2,h,'white',tier,f=>{
      if (f.w<3) return;
      course(f,h-.53,'sandstone',.26);
      bays(f,Math.max(1,Math.floor(f.w/3.6)),x=>light(f,x,h-2.63,.69,1.08,!tier,'sandstone','dark'));
    });
  }
  pyramid(mesh,magazine.rings[0],3,4.52);
  mesh.finish();
}

// Map a local rectangle into a surveyed frontage, inward along depth.
export function frame(a,b) {
  const w=distance(a,b),dx=(b[0]-a[0])/w,dz=(b[1]-a[1])/w;
  const point=(u,v)=>[a[0]+u*dx+v*dz,a[1]+u*dz-v*dx];
  return {w,point,rect:(l,r,v,d)=>[point(l,v),point(r,v),point(r,d),point(l,d)]};
}

function piedade(g,{main},tier) {
  const r=main.rings[0],mesh=new Masonry(g), {w,point,rect}=frame(r[5],r[6]);
  body(g,main,-2.36,10.48,'white',tier,(f,i)=>{
    if (f.w<4) return;
    course(f,9.78,'ochre',.42);
    if (i===5) {
      const x=w/2;
      carvedDoor(f,{x,y:.67,half:1.46,spring:2.81,rise:1.14,depth:.84,tier,stone:'ochre'});
      const head=arched(x,5.16,1.95,.22,.59,tier ? 6 : 10);
      f.opening([[head,0],[head,.15,'ochre']],'ochre');
      sash(f,x,6.31,1.78,2.48,tier,{stone:'ochre',depth:.53});
      for (const sign of [-1,1]) {
        const x=w/2+sign*4.43;
        panel(f,'ochre',x-1.42,.51,.51,8.92);
        panel(f,'ochre',x+.91,.51,.51,8.92);
        light(f,x,4.7,1.05,2.05,!tier,'ochre','dark',true);
      }
    } else {
      // Ember R10: plinth course on the plain faces and pilasters
      // between the upper bays on the long faces (the lower
      // storey was blank shell).
      course(f,.75,'ochre',.45);
      const n=Math.max(1,Math.floor(f.w/5));
      bays(f,n,x=>light(f,x,5.5,1.3,2,!tier,'ochre','dark',true));
      if (!tier && f.w>9) {
        bays(f,n,x=>panel(f,'ochre',x-.85,4.95,1.7,.3,.14));
        for (let j=1;j<n;j++) panel(f,'ochre',j*f.w/n-.22,4.15,.44,5.25,.16);
      }
      // Ember S0 R58: middle-tier sill panels and alternate-bay
      // pilasters on the plain faces, and segmented string
      // panels below the eave course between the pilasters
      // (near tier; alternate bays in the middle tier).
      if (tier===1 && f.w>9) {
        bays(f,n,x=>panel(f,'ochre',x-.85,4.95,1.7,.3,.14));
        for (let j=1;j<n;j+=2) panel(f,'ochre',j*f.w/n-.22,4.15,.44,5.25,.16);
      }
      if (f.w>9) bays(f,n,(x,j)=>{
        if ((!tier || (tier===1 && !(j%2)))) panel(f,'ochre',x-.6,8.9,1.2,.26,.14);
      });
      // Ember S0 R59: corner quoins aligning with the pilasters
      // (near tier); quoins on the longest faces in the middle
      // tier.
      if (!tier && f.w>9) for (const u of [.14,f.w-.58])
        panel(f,'ochre',u,4.15,.44,5.25,.16);
      if (tier===1 && f.w>15) for (const u of [.14,f.w-.58])
        panel(f,'ochre',u,4.15,.44,5.25,.16);
    }
    // Ember R10: dentil row under the front eave course (near
    // tier, clear of the tall pier panels).
    if (!tier && i===5) for (let u=1.2;u<w-1.1;u+=2.2) {
      const pier=[w/2-5.6,w/2-3.27,w/2+3.27,w/2+5.6].some(p=>Math.abs(u-p)<.55);
      if (!pier) panel(f,'ochre',u-.17,9.3,.34,.26,.14);
    }
    // Ember S0 R58: interleaved front dentils (near tier) and a
    // spaced front row in the middle tier, same pier clearances.
    if (!tier && i===5) for (let u=2.3;u<w-1.1;u+=2.2) {
      const pier=[w/2-5.6,w/2-3.27,w/2+3.27,w/2+5.6].some(p=>Math.abs(u-p)<.55);
      if (!pier) panel(f,'ochre',u-.17,9.3,.34,.26,.14);
    }
    if (tier===1 && i===5) for (let u=1.2;u<w-1.1;u+=4.4) {
      const pier=[w/2-5.6,w/2-3.27,w/2+3.27,w/2+5.6].some(p=>Math.abs(u-p)<.55);
      if (!pier) panel(f,'ochre',u-.17,9.3,.34,.26,.14);
    }
  });
  roof(mesh,rect(1.47,w-1.47,6.45,15.95),10.48,13.07);
  // Ember R10: capped ochre chimney stacks breaking the main roof
  // slope (tops below the 13.07 m ridge).
  if (tier<2) for (const u of [w*.32,w*.68]) {
    mesh.solid('ochre',rect(u-.55,u+.55,9,10.4),()=>10.8,12.55);
    mesh.solid('ochre',rect(u-.68,u+.68,8.87,10.53),()=>12.55,12.72);
  }
  // Ember S0 R58: a third capped stack at the roof centre
  // (near tier only; top below the 13.07 m ridge).
  if (!tier) for (const u of [w*.5]) {
    mesh.solid('ochre',rect(u-.55,u+.55,9,10.4),()=>10.8,12.55);
    mesh.solid('ochre',rect(u-.68,u+.68,8.87,10.53),()=>12.55,12.72);
  }
  roof(mesh,[r[9],r[0],r[1],mix(r[9],r[8],.46)],10.48,13.07);
  const pediment=rect(w/2-2.44,w/2+2.44,.14,3.8);
  pyramid(mesh,pediment,10.48,14,'ochre');
  for (const u of [2.83,w-2.83]) {
    const right=u>w/2;
    const ring=[[-2.25,.84],[1.84,.16],[2.52,4.25],[-1.57,4.93]].map(([x,v])=>point(u+(right?-x:x),v));
    if (right) ring.reverse();
    body(g,section(ring),10.48,16.9,'white',tier,f=>{
      course(f,10.93,'ochre',.45);
      course(f,16.14,'ochre',.47);
      // Ember S0 R59: string course over the turret light
      // (near tier; clear of the light lip and the top course).
      if (!tier) course(f,15.55,'ochre',.26);
      light(f,f.w/2,12.08,1.82,2.67,!tier,'ochre','dark',true);
    });
    const [x,z]=centre(ring);
    g.cylinder('ochre',x,16.9,z,1.95,.62,8,.78);
    bulbCap(mesh,x,z,17.52,19.94,tier);
    g.cylinder('ochre',x,19.94,z,.21,1.06,8,.5);
  }
  mesh.finish();
}

function theatre(g,{main},tier) {
  const r=main.rings[0],mesh=new Masonry(g);
  const {w,rect}=frame(r[0],r[1]);
  shellFaces(g,main,-1.7,11.86,'white',(f,i)=>{
    if (f.w<4) return;
    if (tier===2) return;
    course(f,11.16,'granite',.36);
    if (i===0 || i===3) {
      const start=i===0?1.15:f.w-22.15;
      const glass=rectangle(start,1.1,21,6.4);
      f.opening([[glass,0],[glass,.64,'granite']],'glass');
      const leaves = tier ? 6 : 10;
      for (let j=1;j<leaves;j++) f.bar('dark',start+21*j/leaves-.105,1.1,.21,6.4,.64,.14);
      f.bar('dark',start,4.03,21,.25,.64,.16);
      panel(f,'granite',start,7.77,21,.58,.22);
      // Ember R5: three granite-framed entrance doors in the foyer glass.
      for (const dx of [3.5,10.5,17.5]) {
        if (tier===1 && dx>10) continue;
        const x=start+dx;
        for (const sign of [-1,1]) f.bar('granite',x+sign*.95-.09,1.1,.18,2.9,.64,.08);
        f.bar('granite',x-1.04,3.92,2.08,.22,.64,.08);
        if (!tier) f.bar('dark',x-.07,1.1,.14,2.9,.64,.34);
      }
      const run=i===0?26:2;
      const panels=tier ? 5 : 10;
      for (let j=0;j<panels;j++) {
        const span=54/panels;
        panel(f,'granite',run+j*span,1.42,span-.13,5.08,j%2 ? .14 : .055);
      }
    } else {
      bays(f,Math.max(1,Math.floor(f.w/3.2)),x=>light(f,x,1.26,1.9,3.44,!tier,'granite',i>3?'glass':'dark'));
      // Ember R5: granite pilasters at the bay joints of the long sides.
      if (!tier && i===1) {
        const count=Math.max(1,Math.floor(f.w/3.2));
        for (let j=1;j<count;j++) panel(f,'granite',f.w*j/count-.18,.9,.36,6.2,.12);
      }
    }
  });
  const d=distance(r[0],r[4]);
  const fly=rect(w-24,w-2,.66,d-.72);
  body(g,section(fly),11.86,21,'granite',tier,f=>{
    course(f,20.18,'white',.37);
    if (!tier) bays(f,6,x=>panel(f,'dark',x-.76,17.41,1.52,1.56));
    // Ember R5: white pilaster strips dividing the stage-house bays.
    if (!tier && f.w>25) for (let j=1;j<6;j++) f.bar('white',f.w*j/6-.14,16,.28,4.4,.3,.05);
  });
  // A rising auditorium roof between foyer and stage house.
  const [a,b,c,d1]=rect(22,w-24,1.42,d-1.48);
  mesh.quad('white',at(a,11.86),at(b,15.58),at(c,15.58),at(d1,11.86));
  mesh.triangle('granite',at(a,11.86),at(b,11.86),at(b,15.58));
  mesh.triangle('granite',at(c,15.58),at(c,11.86),at(d1,11.86));
  mesh.finish();
}

function tapestry(g,{main},tier) {
  const r=main.rings[0],mesh=new Masonry(g);
  body(g,main,-5.24,7.55,'white',tier,(f,i)=>{
    if (f.w<4.2) return;
    course(f,6.97,'granite',.36);
    if (i===3) {
      const x=f.w*.58;
      // Ember R8: plinth course and pilasters flanking the sash window.
      if (tier<2) {
        course(f,.85,'granite',.42);
        if (!tier) for (const u of [f.w*.30,f.w*.78]) panel(f,'granite',u-.15,1.5,.3,5.2,.14);
      }
      sash(f,x,1.35,3.88,3.80,tier,{stone:'granite',depth:.76});
      panel(f,'granite',x-2.16,5.39,4.32,.42,.12);
      for(const y of [2.1,3.31,4.53]) {
        panel(f,'granite',.30,y,2.04,.71,.06);
        panel(f,'granite',f.w-2.19,y,1.89,.71,.06);
      }
      return;
    }
    const front=i===4;
    // Ember R8: granite plinth course below the ground-floor openings
    // and pilaster strips at the bay boundaries (front face also in
    // the middle tier). Recessed panels in the existing granite batch.
    if (tier<2 && (tier===0 || f.w>9)) {
      course(f,.85,'granite',.42);
      const nb=front?5:Math.max(1,Math.floor(f.w/3.8));
      // Front boundaries j=2,3 flank the door bay and its piers; skip them.
      if (!tier || front) for (let j=1;j<nb;j++) {
        if (front && (j===2||j===3)) continue;
        panel(f,'granite',f.w*j/nb-.15,1.5,.3,5.2,.14);
      }
    }
    bays(f,front?5:Math.max(1,Math.floor(f.w/3.8)),(x,j)=>{
      if (front && j===2) {
        carvedDoor(f,{x,y:1.91,half:1.32,spring:2.22,rise:.55,depth:.93,tier,stone:'granite'});
        for (const sign of [-1,1]) {
          panel(f,'granite',x+sign*1.73-.20,1.91,.40,2.77,.16);
          const lintel=[[x+sign*.63,5.12],[x+sign*1.96,4.79],[x+sign*1.96,5.06],
            [x+sign*1.15,5.46],[x+sign*.64,5.39]];
          f.opening([[lintel,0],[lintel,.14,'granite']],'granite');
        }
        const shield=[[x-.76,6.60],[x-.70,5.89],[x-.46,5.52],[x,5.31],
          [x+.46,5.52],[x+.70,5.89],[x+.76,6.60]];
        f.opening([[shield,0],[shield,.24,'granite']],'granite');
        f.relief('white',shield.map(([u,v])=>[x+(u-x)*.72,5.98+(v-5.98)*.73]),.24,.105);
        if(!tier) f.bar('granite',x-.07,5.69,.14,.67,.105,.043);
      } else {
        light(f,x,4.29,1.19,1.96,!tier,'granite','dark');
        if (!tier && front) f.bar('granite',x-.72,3.82,1.44,.2,.1,.04);
        if (i!==3 && !tier) light(f,x,1.45,.92,1.52,false,'granite','dark');
      }
    });
  });
  // Follow the shallow dogleg in Rua da Figueira. A straight eave
  // between vertices 4 and 7 would span the outside of the bend.
  const p=at([6,-10],10),q=at([-3.5,2],10);
  const e=i=>at(r[i],7.55);
  mesh.triangle('tile',e(7),e(0),p);
  mesh.quad('tile',e(0),e(1),q,p);
  mesh.triangle('tile',e(1),e(2),e(3));
  mesh.triangle('tile',e(1),e(3),q);
  mesh.triangle('tile',e(3),e(4),q);
  mesh.triangle('tile',e(4),e(5),q);
  mesh.quad('tile',e(5),e(6),p,q);
  mesh.triangle('tile',e(6),e(7),p);
  mesh.finish();
}

const classic=['white','tile','lioz','dark'];
export const dedicated = {
  'palacio-de-dom-manuel':[palace,classic],
  'castelo-de-alvito':[alvito,['white','sandstone','lioz','dark']],
  'forte-de-santo-antonio-de-belixe':[belixe,['white','sandstone','lioz','dark','tile']],
  'santuario-do-senhor-jesus-da-piedade':[piedade,['white','tile','ochre','dark','lioz']],
  'teatro-das-figuras':[theatre,['white','granite','glass','dark']],
  'museu-da-tapecaria-de-portalegre':[tapestry,['white','tile','granite','dark']],
};
