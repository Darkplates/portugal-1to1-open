import { cross, quad, triangle } from './geometry.js';
import { facades } from './wave4-architecture.js';
import { archedBay, bays, block, storey } from './w343-recesses.js';
import { balcony, crown, hip, sash, turned } from './w343-orders.js';
import { pediment } from './w343-sanctuaries.js';
import { roundel } from './w343-squares.js';

const steps = tier => [14,8,4][tier];

// Five rows of three-bit strokes. Each stroke cuts into its backing
// rather than sitting in a separate billboard above the pavement.
const type = {
  A:'25755', B:'65656', C:'34443', D:'65556', E:'74647', H:'55755',
  I:'72227', J:'11152', L:'44447', M:'57555', N:'57775', O:'75557',
  P:'75744', R:'65655', S:'34716', T:'72222', ' ':'00000',
};
function inscription({panel},word,u,y,size,stone) {
  for (let i=0;i<word.length;i++) {
    const x=u+(i-(word.length-1)/2)*4*size;
    for (let row=0;row<5;row++) {
      const mask=Number(type[word[i]][row]);
      for (let j=0;j<3;j++) {
        if (!(mask & (4>>j))) continue;
        const start=j;
        while (j<2 && (mask & (2>>j))) j++;
        panel(stone,x+((start+j)/2-1)*size,y+(4-row)*size,(j-start+1)*size,size,.262);
      }
    }
  }
}

function ledge({panel,width},y,h=.31) {
  panel('granite',0,y,width,h,.247);
}

function pier({panel},u,y,h,w,fine) {
  panel('granite',u,y,w,h,.166);
  for (const v of [y,y+h-.29]) panel('granite',u,v,w+.23,.29,.232);
  if (fine) for (const v of [y+.33,y+h-.49]) panel('granite',u,v,w+.11,.12,.204);
}

// A short stone plinth keeps every measured vertex below the continuous
// wall plane. Chords bridge only the nearly collinear frontage segments.
function base(g,part,material,ring,top,decorate) {
  storey(g,part,material,-.53,.16,()=>false);
  storey(g,{rings:[ring]},material,.16,top,decorate,'tile');
}

export function shops(g,{parts:[part]},{heightM:h,id},tier=0) {
  const cafe=id==='cafe-majestic', fine=!tier && g.detail>0;
  const stone=cafe?'lioz':'white', top=cafe?12.74:10.47;
  const ring=part.rings[0].map(p=>[...p]);
  if (cafe) {
    ring.pop();
    ring[0][0]-=.014;
    ring[0][1]-=.04;
    ring[3][1]-=.04;
  }
  base(g,part,stone,ring,top,face=>{
    const wall=cafe?face:{...face,panel:(key,...args)=>face.panel(key==='granite'?'white':key,...args)};
    const {edge,width,panel}=wall;
    if (width<3.6) return false;
    const front=edge.z>(cafe?11:5);
    if (!front) {
      if (edge.dx>-.8) return false;
      bays(width,3,(u,pitch,i)=>{
        for (const y of [1,6.14]) sash(wall,u,y,pitch*.45,2.38,tier,fine);
        // Ember r11: white sills and lintels on the side sashes of the
        // Pérola do Bolhão, with pilasters on the side bay divisions
        // (Pérola branch only; Café Majestic unchanged).
        if (!cafe && tier<2) {
          panel('white',u,.62,pitch*.58,.18,.25);
          panel('white',u,3.44,pitch*.58,.18,.24);
          panel('white',u,5.7,pitch*.58,.16,.25);
          if (i>0) panel('white',u-pitch/2+.15,.8,.3,7.9,.2);
        }
        // Ember r10: lioz sill ledges and a hood lintel on the
        // side sashes, a string course between the rows and
        // pilaster strips on the side bay divisions (Café
        // Majestic side elevation only).
        if (cafe && tier<2) {
          panel('lioz',u,.62,pitch*.58,.18,.25);
          panel('lioz',u,3.44,pitch*.58,.18,.24);
          panel('lioz',u,5.7,pitch*.58,.16,.25);
          if (i>0) panel('lioz',u-pitch/2+.15,.8,.3,7.9,.2);
        }
      });
      if (cafe && tier<2) panel('lioz',0,4.82,width,.22,.23);
      // Ember s0 r57: lioz capital blocks on the side pilasters
      // and a granite dentil row under the top of the side wall
      // (Café Majestic side elevation only; Pérola unchanged).
      if (cafe && !tier) {
        for (const u of [-width/6+.15,width/6+.15])
          panel('lioz',u,8.32,.44,.26,.24);
        bays(width,7,u=>panel('granite',u,12.08,.24,.3,.23));
      }
      if (cafe && tier===2) bays(width,3,u=>panel('granite',u,12.08,.28,.3,.23));
      return true;
    }
    const half=width/2;
    if (cafe) {
      archedBay(g,wall,'granite','dark',0,.35,5.43,2.95,1.14,steps(tier),.23);
      for (const s of [-1,1]) {
        pier(wall,s*3.48,.36,4.76,.58,fine);
        panel('lioz',s*1.11,.36,.13,3.54,.16);
        // Paired carved figures and wing sweeps within the marble jambs.
        if (tier<2) {
          const x=s*3.42;
          panel('lioz',x,3.01,.41,.82,.22);
          panel('lioz',x,3.84,.32,.39,.245);
          crown(g,wall,x,3.48,1.06,.78,fine);
        }
      }
      panel('lioz',0,2.79,5.43,.11,.14);
      panel('dark',0,4.51,5.08,.72,.148);
      if (tier<2) inscription(wall,'MAJESTIC',0,4.61,.101,'lioz');
      crown(g,wall,0,5.07,6.42,.82,fine);
      // Ember r10: granite threshold ledge under the entrance
      // arch, a lioz keystone at its apex, a lioz plinth course
      // and corner quoins on the front.
      if (tier<2) {
        panel('granite',0,.14,5.9,.24,.26);
        panel('lioz',0,4.18,.5,.55,.26);
      }
      panel('lioz',0,.16,width,.3,.24);
      for (const s of [-1,1]) panel('lioz',s*(width/2-.2),.35,.4,12.0,.22);
    } else {
      panel('azulejo',0,.35,width,4.76,.035);
      for (const s of [-1,1]) {
        const x=s*2.35;
        panel('white',x,.68,.82,3.15,.095);
        archedBay(g,wall,'white','azulejo',x,.89,.61,2.38,.35,steps(tier),.07);
        if (fine) {
          panel('white',x,1.14,.28,1.28,.153);
          panel('white',x,2.51,.22,.29,.16);
        }
      }
      panel('dark',0,.36,3.42,3.41,.074);
      for (const s of [-1,1]) panel('white',s*.83,.36,.082,3.39,.146);
      panel('white',0,2.93,3.42,.095,.15);
      panel('dark',0,3.97,5.36,.74,.15);
      if (tier<2) {
        inscription(wall,'A PEROLA DO BOLHAO',0,4.13,.073,'white');
        panel('white',-1.606,4.51,.09,.077,.26);
        panel('white',2.19,4.51,.19,.061,.26);
      }
      // Ember r11: white thresholds and pilasters on the azulejo front,
      // sills and lintels on the ground arched windows and a plinth
      // course at the foot of the front (Pérola branch only).
      if (tier<2) {
        panel('white',0,.14,3.9,.24,.26);
        for (const s of [-1,1]) {
          panel('white',s*1.82,.35,.2,4.6,.2);
          panel('white',s*2.35,.62,1.25,.2,.24);
          panel('white',s*2.35,3.62,1.15,.18,.23);
        }
      }
      if (tier!==1) for (const s of [-1,1]) panel('white',s*2.35,3.62,.28,.32,.265);
      if (!tier) {
        for (const s of [-1,1]) {
          for (const e of [-1,1]) panel('white',s*2.35+e*.38,3.20,.18,.16,.24);
          panel('white',s*(half-.14),5.35,.25,4.25,.24);
        }
        panel('white',0,7.46,width*.86,.13,.23);
      }
      panel('white',0,.16,width,.3,.23);
    }
    ledge(wall,cafe?6.01:5.11);
    // Ember s0 r57: granite dentil row under the middle front
    // ledge, sparser at the farther tiers (Café Majestic front
    // only; Pérola unchanged).
    if (cafe) bays(width,tier===2?3:tier?5:13,u=>panel('granite',u,5.62,.24,.3,.24));
    for (const y of cafe?[6.72,9.86]:[5.69,8.02]) {
      bays(width-.34,3,(u,pitch,i)=>{
        sash(wall,u,y,pitch*.51,cafe?2.16:1.55,tier,fine);
        if (tier<2 && (cafe || y<6)) balcony(wall,u,y,pitch*.69,fine);
        // Ember r10: lioz pilaster strips between the upper
        // front lights (Café Majestic only, first row only),
        // corbels under each balcony and hood lintels over the
        // lower-row sashes.
        if (cafe && tier<2 && y<7 && i>0) panel('lioz',u-pitch/2+.14,6.45,.28,5.6,.2);
        if (cafe && tier<2) {
          panel('lioz',u,y-.52,pitch*.6,.18,.25);
          if (y<7) panel('lioz',u,9.0,pitch*.62,.18,.24);
          // Ember s0 r57: granite corbels under every balcony
          // sill (three at the near tier, the centre one at the
          // middle tier) and, at the near tier, capital blocks
          // on the front pilaster strips (Café Majestic only).
          for (const c of tier ? [0] : [-.3,0,.3])
            panel('granite',u+c*pitch*.62,y-.82,.2,.26,.25);
          if (!tier && y>7 && i>0) panel('lioz',u-pitch/2+.14,11.8,.44,.26,.24);
        }
        // Ember r11: white sills and lintels on both upper sash rows
        // of the Pérola front (Pérola branch only).
        if (!cafe && tier<2) {
          panel('white',u,y-.33,pitch*.62,.18,.24);
          panel('white',u,y+1.63,pitch*.6,.18,.23);
        }
        if (!cafe && y>7) {
          const balconyWidth=pitch*.69;
          panel('white',u,y-.28,balconyWidth+.24,.26,.265);
          panel('dark',u,y+.81,balconyWidth,.085,.27);
          if (!tier) panel('dark',u,y+.07,balconyWidth,.075,.26);
          if (tier<2) {
            const bars=tier?1:3;
            for (let j=0;j<=bars;j++)
              panel('dark',u+balconyWidth*(j/bars-.5),y,.045,.84,.25);
          }
        }
        if (!cafe && tier<2 && y<6)
          for (const c of tier?[0]:[-.3,.3]) panel('white',u+c*pitch*.62,y-.82,.2,.26,.25);
        if (!cafe && !tier && y>7 && i>0) panel('white',u-pitch/2+.14,5.35,.26,4.18,.2);
      });
    }
    ledge(wall,top-.62);
    if (fine) bays(half*2,15,u=>panel('granite',u,top-.85,.16,.25,.19));
    // Ember r10: sparser granite dentils under the top ledge at
    // the middle tier (Café Majestic front only).
    else if (tier===1 && cafe) bays(half*2,9,u=>panel('granite',u,top-.85,.18,.25,.19));
    // Ember r11: sparser white dentils under the top ledge at the
    // middle tier (Pérola front only).
    else if (tier===1 && !cafe) bays(half*2,9,u=>panel('white',u,top-.85,.18,.25,.19));
    return true;
  });
  if (cafe) hip(g,-.62,-.69,6.04,24.49,top,h-top);
  else hip(g,-.03,0,6.49,11.06,top,h-top);
}

export function theatre(g,{parts:[part]},{heightM:h},tier=0) {
  const fine=!tier && g.detail>0;
  const ring=part.rings[0].filter((_,i)=>[0,6,7,15].includes(i))
    .map(([x,z])=>[x-Math.sign(x)*.012,z-Math.sign(z)*.06]);
  base(g,part,'lioz',ring,24.34,wall=>{
    const {edge,width,panel}=wall;
    if (edge.z>30) {
      for (const x of [-6.94,0,6.94]) {
        panel('dark',x,.37,3.23,4.06,.061);
        // Ember r9: granite threshold ledge under each front door.
        if (tier<2) panel('granite',x,.18,3.8,.24,.26);
        for (const s of [-1,1]) pier(wall,x+s*1.84,.37,4.23,.31,fine);
        pediment(g,edge,x,4.6,4.56,1.23,'granite',.07);
        archedBay(g,wall,'granite','dark',x,7.53,4.55,7.64,2.33,steps(tier),.34);
        if (tier<2) {
          balcony(wall,x,7.56,5.24,fine);
          for (const a of [-1.12,0,1.12]) panel('lioz',x+a,7.6,.107,7.56,.127);
          for (const y of [11.02,15.11]) panel('lioz',x,y,4.55,.14,.15);
        }
        // Ember s0 r56: granite balcony corbel strip under each
        // front arch sill.
        panel('granite',x,7.32,3.8,.22,.24);
        // Ember s1 r71: paired granite console brackets under the
        // three front balconies (nearer tiers).
        if (tier<2) for (const s of [-1,1])
          panel('granite',x+s*1.85,6.98,.36,.34,.24);
      }
      for (const x of [-10.41,-3.47,3.47,10.41]) {
        pier(wall,x,6.81,12.58,1.06,fine);
        if (fine) for (const dx of [-.32,0,.32]) panel('lioz',x+dx,7.52,.083,11.03,.185);
        for (const s of [-1,1]) panel('granite',x+s*.68,18.75,.41,.5,.246);
        // Ember r9: poster cases on the piers between the doors.
        if (tier<2 && Math.abs(x)<4) {
          panel('granite',x,.72,1.3,2.5,.19);
          panel('dark',x,.88,1.02,2.18,.23);
        }
        // Ember s0 r56: granite cap over each poster case.
        if (Math.abs(x)<4) panel('granite',x,3.22,1.5,.18,.25);
      }
      for (const x of [-8.79,-2.93,2.93,8.79]) {
        panel('granite',x,21.32,1.44,1.46,.136);
        panel('lioz',x,21.62,.87,.96,.223);
        if (fine) for (const dx of [-.2,.2]) panel('dark',x+dx,22.17,.145,.09,.246);
        // Ember r9: lioz sill under and lintel over each attic light.
        if (tier<2) {
          panel('lioz',x,21.02,1.8,.2,.24);
          panel('lioz',x,22.62,1.3,.2,.24);
        }
      }
      // Ember s0 r56: granite pilaster strips between the attic
      // lights, and a sparse dentil row under the top ledge in
      // the middle tier.
      for (const x of [-5.86,0,5.86]) panel('granite',x,21.32,.42,1.46,.22);
      if (tier===1) bays(width,9,u=>panel('granite',u,23.18,.34,.3,.21));
      // Ember s1 r71: sparse granite dentils under the top ledge on
      // the far front.
      if (tier===2) bays(width,5,u=>panel('granite',u,23.02,.34,.32,.22));
      ledge(wall,19.41,.71);
    } else {
      bays(width,edge.w>40?11:5,(u,pitch,i)=>{
        for (const y of [1.32,8.26,14.61]) sash(wall,u,y,1.78,3.64,tier,fine);
        if (tier<2) {
          pier(wall,u-pitch/2+.49,6.87,12.5,.51,fine);
          panel('granite',u,19.86,1.14,1.17,.139);
          if (fine) for (const dx of [-.23,.23]) panel('dark',u+dx,20.55,.21,.115,.22);
          // Ember r9: granite sill ledges under the ground and
          // middle sashes and a lintel over the top sashes.
          panel('granite',u,.98,2.38,.2,.25);
          panel('granite',u,7.92,2.38,.2,.25);
          panel('granite',u,18.32,2.3,.22,.24);
          // Ember s0 r56: granite sill under the top sashes.
          panel('granite',u,14.28,2.38,.2,.25);
        }
        // Ember s0 r56: granite lintel over the middle sashes
        // (near tier) and spaced top sills in the far tier.
        if (!tier) panel('granite',u,12.14,2.38,.2,.24);
        if (tier===2 && i%3===0) panel('granite',u,14.28,2.38,.2,.25);
        // Ember s1 r71: spaced granite lintels over the far top
        // sashes on the long side walls.
        if (tier===2 && edge.w>40 && i%3===0)
          panel('granite',u,18.32,2.3,.22,.24);
      });
      // Ember s0 r56: granite corner strips and a string course
      // between the middle and top sash rows (near tier).
      if (!tier) {
        for (const s of [-1,1]) panel('granite',s*(width/2-.3),1.32,.55,15.9,.24);
        panel('granite',0,12.95,width,.3,.24);
      } else if (tier===1) panel('granite',0,12.95,width,.3,.24);
      // Ember r9: lioz plinth course and a near-tier dentil row
      // under the top ledge on the side and rear walls.
      panel('lioz',0,.16,width,.55,.25);
      if (!tier) bays(width,Math.max(3,Math.floor(width/1.3)),
        u=>panel('granite',u,22.78,.32,.3,.21));
    }
    for (const y of [6.24,20.46,23.54]) ledge(wall,y,.46);
    if (fine) bays(width,Math.floor(width/.86),u=>panel('granite',u,23.18,.37,.38,.195));
    return true;
  });
  hip(g,0,0,23.89,60.61,24.34,h-24.34);
  // Ember s1 r71: four granite roof-corner finials on the hipped roof,
  // seated into the roof plane and kept below the ridge height.
  const sides=[8,6,4][tier];
  for (const sx of [-1,1]) for (const sz of [-1,1])
    turned(g,'granite',sx*11.7,24.32,sz*29.9,
      [[0,.32],[.18,.32],[.34,.19],[.5,0]],sides);
}

export function station(g,{parts:[part,waiting]},{heightM:h},tier=0) {
  const fine=!tier && g.detail>0;
  // The waiting room survey overlaps the right wing. Its own outline
  // carries that wing, with the reveal inset clear of the common edge.
  storey(g,part,'granite',-.59,.33,()=>false);
  storey(g,waiting,'granite',.33,.58,()=>false);
  function range(x,z,w,d,top,count,central=false) {
    const bottom=.33;
    storey(g,block(x,z,w,d),'lioz',bottom,top,wall=>{
      const {edge,width,panel}=wall;
      const front=edge.dx>.9;
      const n=Math.abs(edge.dx)>.9?count:3;
      if (central && front) panel('granite',0,.61,width,top-1.11,.023);
      bays(width,n,(u,pitch,i)=>{
        const span=Math.min(2.31,pitch*.56);
        archedBay(g,wall,'granite','dark',u,.82,span,2.52,span*.48,steps(tier),.2);
        if (tier<2) {
          panel('lioz',u,3.28,span,.108,.13);
          panel('granite',u,.82,.087,2.47,.15);
        }
        if (top>8) {
          archedBay(g,wall,'granite','dark',u,6.41,span*.75,1.71,span*.37,steps(tier),.17);
          if (fine) panel('lioz',u,6.41,.077,1.71,.135);
        }
        if (central && front && Math.abs(i-3)<=1) {
          panel('lioz',u,5.25,3.76,.81,.19);
          if (tier<2) {
            inscription(wall,i===3?'CAMPANHA':'PORTO',u,5.38,.096,'dark');
            if (i===3) panel('dark',u+1.35,5.89,.23,.059,.257);
          }
        }
        if (fine) pier(wall,u-pitch/2+.33,.85,top-1.57,.32,true);
      });
      if (top>8) ledge(wall,4.81);
      ledge(wall,top-.69,.39);
      return true;
    },'tile');
    hip(g,x,z,w-.19,d-.19,top,central?1.39:1.55);
  }
  range(.1,1.11,30.6,15.31,9.96,7,true);
  range(-26.3,-.74,22.2,11.67,5.96,5);
  range(26.6,-.68,22.4,11.69,5.96,5);
  range(-44.25,-.34,13.7,12.37,9.83,3);
  range(44.6,-.46,13.6,12.11,9.83,3);
  storey(g,block(.1,7.44,4.21,2.53),'granite',9.96,h,wall=>{
    if (wall.edge.dx<.9) return false;
    roundel(g,wall,0,11.34,1.07,tier,true);
    crown(g,wall,0,11.86,3.12,.73,fine);
    return true;
  });
}

// Successive rings return into the recess at different depths. The upper
// slit and the gable stay centred on the surveyed western projection.
function archivolts(g,{panel,at},tier) {
  const count=steps(tier);
  for (let k=0;k<3;k++) {
    const radius=1.19+k*.31, depth=.17-k*.062;
    for (const sign of [-1,1]) {
      const x=sign*(radius+.116);
      panel('granite',x,.07,.224,2.44,.28-depth);
      for (const y of [.12,2.21]) panel('granite',x,y,.29,.26,.267);
    }
    const arc=(i,r,d)=>at(Math.cos(i*Math.PI/count)*r,2.51+Math.sin(i*Math.PI/count)*r,d);
    for (let i=0;i<count;i++) {
      const a=arc(i,radius,depth),b=arc(i+1,radius,depth);
      const c=arc(i,radius+.23,depth),d=arc(i+1,radius+.23,depth);
      quad(g,'granite',a,c,d,b);
      quad(g,'granite',a,b,arc(i+1,radius,.293),arc(i,radius,.293));
      quad(g,'granite',d,c,arc(i,radius+.23,.293),arc(i+1,radius+.23,.293));
      if (!k) triangle(g,'dark',at(0,2.51,.241),arc(i,radius,.241),arc(i+1,radius,.241));
    }
  }
  panel('dark',0,.07,2.38,2.44,.039);
}

export function cedofeita(g,{parts:[part]},{heightM:h},tier=0) {
  const fine=!tier && g.detail>0;
  storey(g,part,'granite',-.47,8.15,wall=>{
    const {edge,width,panel}=wall;
    if (edge.z>12) {
      archivolts(g,wall,tier);
      archedBay(g,wall,'granite','dark',0,5.26,.61,1.25,.34,steps(tier),.24);
      for (const x of [-2.31,2.31]) pier(wall,x,.12,4.72,.27,fine);
      panel('granite',0,4.78,4.97,.28,.23);
      pediment(g,edge,0,8.15,6.48,2.38,'granite',.11);
      // Ember r11: granite threshold step under the west portal, a sill
      // ledge under the gable light, plinth segments flanking the door
      // and a dentil row under the eaves ledge (near tier).
      panel('granite',0,-.3,width,.42,.24);
      if (tier<2) {
        panel('granite',0,-.12,3.6,.25,.26);
        panel('granite',0,4.95,1.25,.22,.25);
        for (const s of [-1,1]) panel('granite',s*1.35,4.45,.72,.3,.24);
      }
      if (!tier) bays(width,Math.max(4,Math.floor(width/1.3)),
        u=>panel('granite',u,7.38,.28,.28,.23));
      // Ember s0 r57: granite impost blocks at the portal
      // spring and corner pilaster strips on the west front.
      if (tier<2) {
        for (const s of [-1,1]) {
          panel('granite',s*1.93,2.32,.5,.3,.27);
          panel('granite',s*(width/2-.25),.15,.42,7.2,.22);
        }
      }
      if (!tier) for (let x=-width/2+.55;x<width/2-.3;x+=1.05)
        if (Math.abs(x)>2.1) panel('granite',x,4.42,.26,.26,.24);
      // Ember s0-r72: engaged granite nook shafts with base and capital
      // blocks flanking the west portal (near tier).
      if (!tier) for (const s of [-1,1]) {
        panel('granite',s*1.72,.12,.34,.28,.26);
        panel('granite',s*1.72,.4,.16,4.05,.23);
        panel('granite',s*1.72,4.45,.38,.28,.25);
      }
      if (tier===2) bays(width,2,u=>panel('granite',u,7.38,.3,.28,.23));
    } else if (width>1.46) {
      if (Math.abs(edge.z-3.3)<.6) archedBay(g,wall,'granite','dark',0,.05,1.31,2.37,.68,steps(tier),.24);
      archedBay(g,wall,'granite','dark',0,5.13,.37,1.32,.19,steps(tier),.16);
      if (fine) bays(width,Math.ceil(width/.69),u=>panel('granite',u,7.4,.24,.31,.18));
      // Ember r11: granite plinth course at the foot of the side walls,
      // thresholds under the side door arch, sills under the upper
      // side lights and stacked corner quoins (nearer tiers).
      panel('granite',0,-.3,width,.42,.24);
      if (tier<2) {
        panel('granite',0,4.82,1.0,.2,.24);
        if (Math.abs(edge.z-3.3)<.6) panel('granite',0,-.1,2.2,.24,.26);
        // Ember s0 r57: granite lintel over the upper side
        // light and buttress strips on the long nave walls.
        panel('granite',0,6.58,1.05,.2,.24);
        if (width>9) for (const u of [-width/4,width/4])
          panel('granite',u,.1,.55,6.9,.21);
        if (!tier && width>9) for (const u of [-width/4,width/4])
          panel('granite',u,4.55,.72,.28,.25);
      }
      // Ember s0 r57: a centre buttress strip and spaced eave
      // dentils on the side walls at the far tier.
      if (tier===2) {
        if (width>9) panel('granite',0,.1,.55,6.9,.21);
        bays(width,Math.max(2,Math.floor(width/4)),u=>panel('granite',u,7.4,.26,.28,.23));
      }
      // Ember s0-r72: granite string course across every decorated
      // nave wall panel and quoin strips closing the rear corners
      // (near tier).
      if (!tier) {
        panel('granite',0,4.68,width,.22,.23);
        if (edge.z < -13) for (const s of [-1,1])
          panel('granite',s*(width/2-.2),.1,.32,7.4,.21);
      }
    } else return false;
    ledge(wall,7.72,.19);
    return true;
  },'tile');
  hip(g,0,2.42,8.47,18.02,8.15,2.36,.98);
  hip(g,-.06,-10.31,6.78,6.84,8.15,1.47);
  // Ember r11: granite chimney stack with cap on the main nave roof
  // ridge, below the gable cross at 12 m.
  g.box('granite',0,9.5,2.42,.9,1.8,.9);
  g.box('granite',0,11.3,2.42,1.16,.22,1.16);
  cross(g,'granite',.17,h,11.46,1.77);
  storey(g,block(-4.42,9.73,1.86,3.47),'granite',8.15,11.38,wall=>{
    if (Math.abs(wall.edge.dz)<.9) return false;
    for (const x of [-.61,.61]) {
      archedBay(g,wall,'granite','dark',x,8.59,.78,1.54,.42,steps(tier),.124);
      if (tier<2) {
        wall.panel('granite',x,9.46,.36,.68,.155);
        wall.panel('granite',x,9.36,.55,.13,.185);
        // Ember r11: sill ledge under each belfry opening.
        wall.panel('granite',x,8.3,1.25,.22,.24);
      }
    }
    // Ember r11: string course under the belfry openings.
    if (tier<2) wall.panel('granite',0,8.18,wall.width,.24,.24);
    // Ember s0 r57: granite corner strips and lintels over the
    // belfry arches, with near-tier dentils under the belfry eave.
    if (tier<2) {
      for (const s of [-1,1])
        wall.panel('granite',s*(wall.width/2-.18),8.18,.3,2.95,.22);
      if (!tier) for (const s of [-1,1])
        wall.panel('granite',s*.61,10.7,1.1,.18,.22);
    }
    if (!tier) bays(wall.width,3,u=>wall.panel('granite',u,10.98,.24,.26,.23));
    return true;
  });
  hip(g,-4.42,9.73,1.86,3.47,11.38,.59);
}

export function queijo(g,{parts:[part]},{heightM:h},tier=0) {
  const fine=!tier && g.detail>0;
  storey(g,part,'granite',-1.05,5.83,wall=>{
    const {edge,width,panel}=wall;
    if (width<3) return false;
    if (edge.x>-9 && edge.x<-7 && edge.z<0) {
      archedBay(g,wall,'granite','dark',0,.07,2.58,2.51,1.29,steps(tier),.38);
      for (const u of [-2.13,2.13]) pier(wall,u,.05,4.18,.41,fine);
      panel('granite',0,4.12,5.23,.33,.23);
      panel('dark',0,4.55,1.03,.82,.071);
      panel('granite',0,4.71,.61,.53,.18);
      crown(g,wall,0,4.56,3.18,.83,fine);
    } else {
      ledge(wall,4.85,.29);
      if (fine) bays(width,Math.ceil(width/3.67),u=>panel('granite',u,4.56,.36,.29,.14));
    }
    return true;
  });
  for (const edge of facades(part)) {
    if (edge.w<4) continue;
    edge.box(g,'granite',0,5.83,-.57,edge.w-2.2,.39,.74);
    bays(edge.w-2.45,Math.ceil(edge.w/3.8),(u,pitch)=>{
      edge.box(g,'granite',u,6.22,-.57,pitch*.71,.79,.74);
      if (tier<2) edge.box(g,'granite',u,6.94,-.57,pitch*.73,.13,.86);
    });
  }
  // Polygonal sentry boxes stand directly on the terrace, just inside
  // the measured corners, including the narrow northern salient.
  for (const [x,z] of [[-6.1,27.61],[12.68,16.56],[4.61,-18.95],[-21.45,-20.08]]) {
    const ring=Array.from({length:5},(_,i)=>[x+1.24*Math.cos(i*2*Math.PI/5),z-1.24*Math.sin(i*2*Math.PI/5)]);
    storey(g,{rings:[ring]},'granite',5.83,9.48,({panel,width})=>{
      panel('dark',0,7.46,.19,.79,.067);
      if (fine) panel('granite',0,7.36,.43,.115,.22);
      return true;
    },'granite',()=>.15);
    turned(g,'granite',x,9.48,z,[[0,.99],[.23,.99],[.94,.69],[1.18,.2],[h-9.48,0]],tier?6:15);
  }
  storey(g,block(1.4,2,8.79,11.31),'granite',5.83,8.11,wall=>{
    bays(wall.width,3,u=>sash(wall,u,6.52,.83,1.06,tier,fine));
    return true;
  },'tile');
  hip(g,1.4,2,8.79,11.31,8.11,1.99);
  // A narrower chapel return, with a separate pitched roof, adjoins
  // the governor's range and leaves the entrance side open.
  const chapel=block(1.4,-9.17,6.24,11.03);
  storey(g,chapel,'granite',5.83,8.58,wall=>{
    const {edge,width,panel}=wall;
    if (edge.z>-4) return false;
    if (edge.z<-14) {
      archedBay(g,wall,'granite','dark',0,6.04,1.21,1.41,.63,steps(tier),.21);
      if (tier<2) panel('granite',0,6.04,.09,1.36,.14);
    } else bays(width,3,u=>sash(wall,u,6.83,.72,1.12,tier,fine));
    panel('granite',0,8.12,width,.24,.25);
    return true;
  });
  hip(g,1.4,-9.17,6.24,11.03,8.58,1.89,.59);
}
