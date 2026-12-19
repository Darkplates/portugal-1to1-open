import { quad, triangle } from './geometry.js';
import { bays, block, light, storey } from './w343-recesses.js';
import { hip } from './w343-orders.js';

export function pinhao(g, { parts: [part] }, { heightM }, tier = 0) {
  const fine = !tier && g.detail > 0;
  // The colonnade occupies the platform edge of the survey. Keep the
  // recessed ticket windows behind it and the two lower ranges distinct.
  storey(g, part, 'white', -.4, .14, () => false);
  function range(x, w, back, main) {
    const top = main ? 7.34 : 5.19;
    const d = 2.92 - back, z = back + d / 2;
    storey(g, block(x, z, w, d), 'white', .14, top, ({ edge, width, panel }) => {
      if (Math.abs(edge.dx) < .9) {
        if (main || Math.sign(edge.x) !== Math.sign(x)) return false;
        bays(width, 3, (u,p) => panel('azulejo',u,1,p*.88,2.77,.079));
      } else {
        const step = width / (main ? 5 : 3);
        for (let i = main ? -2 : -1; i <= (main ? 2 : 1); i++) {
          const u = i * step;
          if ((i + (main ? 0 : 1)) % 2 === 0) {
            panel('azulejo',u,1,step*.94,2.77,.075);
            if (fine) for (const y of [.84,3.77]) panel('white',u,y,step,.16,.22);
          } else {
            panel('dark',u,.34,1.43,3.48,.04);
            if (tier < 2) {
              for (const sign of [-1,1]) panel('white',u+sign*.8,.34,.17,3.56,.24);
              panel('white',u,3.81,1.92,.23,.26);
              panel('white',u,2.92,1.44,.12,.13);
              if (fine) panel('white',u,.34,.084,3.47,.14);
            }
          }
        }
        if (main) bays(width,3,u=>{
          panel('dark',u,5.02,1.41,1.54,.043);
          if (tier<2) panel('white',u,4.84,1.83,.18,.24);
          if (fine) panel('white',u,5.02,.08,1.54,.14);
        });
        else panel('azulejo',0,4.52,3,.43,.09);
      }
      panel('white',0,top-.48,width,.29,.26);
      return true;
    });
    if (main) {
      hip(g,x,z,w,d,top,heightM-top,.52);
    } else {
      // Three slopes. The inner end dies into the central storey.
      const sign=Math.sign(x), end=x+sign*w/2, join=x-sign*w/2;
      const a=[join,top,back], b=[join,top,2.92], c=[end,top,2.92], e=[end,top,back];
      const p=[join,top+1.48,z], q=[end-sign*3.1,top+1.48,z];
      for (const face of [[b,c,q,p],[c,e,q],[e,a,p,q]]) {
        if (sign<0) face.reverse();
        (face.length===4?quad:triangle)(g,'tile',...face);
      }
      g.box('white',join+sign*1.04,top,z,.74,2.83,.77);
      g.box('white',join+sign*1.04,top+2.83,z,.91,.26,.95);
      if (tier<2) g.box('white',q[0],q[1]-.12,z,.23,.54,.23);
    }
  }
  range(.74,11.56,-5.27,true);
  range(-9.92,9.76,-4.06,false);
  range(10.63,8.22,-4.06,false);
  g.box('dark',0,4.15,3.66,29.3,.24,1.83);
  bays(28.6,8,u=>{
    g.box('dark',u,.14,4.24,.15,4.03,.15);
    if (tier<2) for (const sign of [-1,1]) {
      g.beam('dark',[u,3.16,4.24],[u+sign*1.12,4.18,4.24],.11);
      if (fine) g.beam('dark',[u+sign*.53,3.61,4.24],[u+sign*.53,4.17,4.24],.075);
    }
  });
}

export function boaNova(g, { parts: [part] }, { heightM }, tier = 0) {
  const fine = !tier && g.detail > 0;
  storey(g,part,'white',-.24,4.34,({edge,width,panel})=>{
    if (width < 2) return false;
    const sea = edge.z > 6 && edge.dx > .9;
    if (sea || edge.x > 13) {
      panel('glass',0,.85,width,3.04,.034);
      panel('dark',0,.73,width,.17,.23);
      panel('dark',0,3.89,width,.26,.27);
      const n = tier===2 ? 3 : Math.ceil(width/1.94);
      for (let i=0;i<=n;i++) {
        const u=(i/n-.5)*(width-.16);
        panel('dark',u,.87,.15,3.07,.19);
        if (fine) panel('dark',u,3.65,.18,.26,.26);
        // Ember s0-r51: intermediate dark bars in the sea glazing
        // and a white sill ledge under it.
        if (tier<2 && sea && i<n && i%2===0) panel('dark',u+(width-.16)/n/2,.87,.09,3.07,.21);
      }
      if (tier<2 && sea) panel('white',0,.56,width,.17,.24);
      if (tier<2) panel('dark',0,3.35,width,.095,.15);
    } else {
      if (edge.z < -7 && width>9) {
        panel('dark',0,.04,2.44,3.09,.12);
        if (fine) panel('white',0,3.12,3,.29,.26);
        // Ember s0-r51: white pilasters framing the landward
        // door, a dark canopy slab and a white threshold.
        if (tier<2) for (const s of [-1,1]) panel('white',s*1.45,.04,.3,3.09,.24);
        if (tier<2) panel('dark',0,3.45,3.1,.2,.26);
        panel('white',0,-.04,3,.22,.26);
      } else {
        panel('glass',0,2.37,width*.76,.81,.04);
        // Ember s0-r51: dark sill under the landward slit lights.
        if (tier<2 && width>4.5) panel('dark',0,2.12,width*.84,.18,.22);
      }
      panel('dark',0,3.82,width,.32,.25);
    }
    return true;
  },'tile');
  // Fold each roof back to the valley between the two dining rooms.
  const ring=part.rings[0];
  const e=i=>[ring[i][0],4.34,ring[i][1]];
  const roof=(indices,p,q,split)=>{
    for (const [j,i] of indices.entries()) {
      const a=e(i), b=e(indices[(j+1)%indices.length]);
      if (j===0) quad(g,'tile',a,b,q,p);
      else if (j===split) quad(g,'tile',a,b,p,q);
      else triangle(g,'tile',a,b,j<split?q:p);
    }
  };
  roof([0,1,11,12,13,14,15],[-9,heightM,-1],[-3,heightM,-1],2);
  roof([1,2,3,4,11],[4,6.69,3],[10,6.69,4.7],3);
  roof([11,4,5,6,7,8],[3,5.89,-6.67],[8,5.89,-4.37],4);
  hip(g,3.98,-9.61,4.79,3.86,4.34,1.04);
  g.box('white',2.93,4.34,-6.7,1.53,2.29,1.24);
  g.box('dark',2.93,6.63,-6.7,1.29,.21,1.04);
  g.box('white',2.93,6.84,-6.7,1.71,.16,1.42);
  // Ember s0-r51: second white vent stack through the small
  // southern hip, with a dark cap.
  g.box('white',3.98,4.34,-9.61,1.2,1.6,1);
  g.box('dark',3.98,5.94,-9.61,1.4,.18,1.2);
}

export function batalha(g, { parts: [part] }, { heightM }, tier = 0) {
  const fine = !tier && g.detail > 0;
  storey(g,part,'white',-.32,20.72,({edge,width,panel})=>{
    if (width<3) return false;
    const foyer=edge.z>11 && width>20, corner=edge.x>17;
    panel('granite',0,.01,width,3.98,.045);
    if (foyer || corner) {
      panel('red',0,4,width,.54,.27);
      if (tier<2 && corner) panel('red',width*.32,5.3,.85,12.4,.25);
      if (tier<2 && foyer) {
        // Ember r5: marquee slab over the entrance glazing, with a
        // red fascia and a granite threshold below. Relief stays
        // inside the surveyed recess face.
        panel('white',0,3.88,width*.84,.2,.27);
        panel('red',0,3.62,width*.84,.26,.26);
        panel('granite',0,-.3,width*.42,.28,.26);
        // Ember s0-r51: wider granite threshold step (near tier).
        if (!tier) panel('granite',0,-.3,width*.58,.28,.27);
      }
      // Ember s0-r51: continuous sill course under the tall lights
      // replaces the per-bay sills in the far tier.
      if (tier===2) panel('granite',0,5.42,foyer?width*.82:width*.48,.3,.22);
      // Ember s0 r61 (far tier): continuous lintel strip over the
      // tall lights, a sill course under the ground glass and a
      // sparse dentil row under the top band.
      if (tier===2 && foyer) {
        panel('granite',-.09*width,18.58,width*.82,.26,.22);
        panel('granite',-.09*width,-.16,width*.82,.26,.22);
        bays(width,3,u=>panel('granite',u,19.56,.34,.34,.23));
      }
      // Ember s0-r51: granite dentils under the top band of the
      // foyer and corner fronts.
      if (tier<2) bays(width,Math.ceil(width/4.9),u=>panel('granite',u,19.56,.34,.34,.24));
      const n=foyer?5:3, span=foyer?width*.82:width*.48;
      bays(span,n,(u,p,i)=>{
        const x=u+(foyer?-.09:-.26)*width;
        light(panel,'white',x,5.73,p*.86,12.85,tier===2?0:fine?3:1,0);
        panel('glass',x,.13,p*.86,3.68,.083);
        // Ember r5: granite sills under the tall foyer lights and
        // poster vitrines in the end ground-floor bays.
        if (tier<2) panel('granite',x,5.42,p*.9,.3,.22);
        if (tier<2 && foyer && (i===0||i===n-1)) {
          panel('granite',x,1.3,p*.78,2.3,.15);
          panel('glass',x,1.46,p*.6,1.98,.18);
          // Ember s0-r51: granite cap on each poster vitrine.
          if (!tier) panel('granite',x,3.62,p*.82,.18,.2);
        }
        // Ember s0-r51: granite corbels carrying the foyer marquee.
        if (!tier && foyer) panel('granite',x-p*.47,3.3,.24,.58,.22);
        // Ember s0 r61: matching granite corbels at the other edge
        // of every foyer bay under the marquee (near tier; the
        // centre bay also at the middle tier), and granite hood
        // lintels over the tall foyer lights (near tier).
        if (!tier && foyer) panel('granite',x+p*.47,3.3,.24,.58,.22);
        if (tier===1 && foyer && i===2) panel('granite',x+p*.47,3.3,.24,.58,.22);
        if (!tier && foyer) panel('granite',x,18.58,p*.9,.26,.22);
        if (tier<2) {
          for (const y of [8.8,12,15.2]) panel('granite',x,y,p*.88,.16,.17);
          panel('white',x+p*.47,4.55,p*.06,15.53,.26);
          for (const dx of [-.42,0,.42]) panel('granite',x+p*dx,.09,.13,3.85,.21);
          if (fine) panel('granite',x,2.77,p*.86,.12,.19);
        }
      });
      if (foyer) {
        // Shallow stepped stone silhouettes on the solid end of the foyer.
        const u=width*.404;
        for (let i=0;i<3;i++) {
          const y=6+i*4.24, s=i===1?-1:1;
          panel('granite',u+.25*s,y+2.67,.67,.76,.19);
          panel('granite',u,y+1.04,.92,1.58,.23);
          for (const sign of [-1,1]) {
            panel('granite',u+sign*.44,y,.4,1.21,.17);
            panel('granite',u+sign*.87,y+1.94+sign*s*.33,1.05,.34,.15);
            if (fine) panel('granite',u+sign*1.35,y+1.82+sign*s*.57,.32,.6,.21);
          }
        }
      }
    } else if (width>10) {
      panel('glass',0,15,width*.78,1.52,.04);
      if (tier<2) bays(width*.78,6,u=>panel('white',u,15,.24,1.52,.18));
      // Ember s0-r51: granite sill and lintel for the side slit
      // (sill only in the far tier).
      panel('granite',0,14.58,width*.86,.28,.22);
      if (tier<2) panel('granite',0,16.72,width*.86,.28,.22);
    }
    panel('granite',0,19.96,width,.36,.25);
    return true;
  });
  // Raised auditorium and lower foyer roof meet at the side of the lobby.
  storey(g,block(5,-2,16,22),'white',20.72,heightM,({panel,width})=>{
    panel('granite',0,21.08,width,.73,.11);
    // Ember s0-r51: granite sill course at the auditorium foot.
    panel('granite',0,20.72,width,.18,.22);
    if (tier<2) panel('white',0,20.82,width,.26,.2);
    if (fine) bays(width,8,u=>panel('white',u,21.07,.23,.77,.24));
    return true;
  });
}
