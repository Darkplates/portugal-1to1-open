import { cross, quad, triangle } from './geometry.js';
import { facades } from './wave4-architecture.js';
import { archedBay, bays, block, foundedStorey, storey } from './w343-recesses.js';
import { balcony, crown, finial, hip, sash, turned } from './w343-orders.js';
import { drum, pediment } from './w343-sanctuaries.js';
import { roundel } from './w343-squares.js';

const steps=tier=>[12,8,4][tier];
const solid=()=>false;

function belt({panel,width},y,h=.44) {
  panel('granite',0,y,width,h,.245);
}

function pier({panel},u,y,h,w,tier,stone='granite') {
  panel(stone,u,y,w,h,.166);
  if (tier<2) for (const v of [y,y+h-.45]) panel(stone,u,v,w+.32,.45,.245);
}

// Orient a tiled range to the axis of its wing. None of the four
// roof planes extend past the supporting wall or across a courtyard.
export function range(g,x,z,width,depth,base,rise,angle=0) {
  if (!angle) return hip(g,x,z,width,depth,base,rise);
  const c=Math.cos(angle),s=Math.sin(angle);
  const at=(u,v,h=0)=>[x+u*c-v*s,base+h,z+u*s+v*c];
  const a=at(-width/2,-depth/2),b=at(-width/2,depth/2);
  const d=at(width/2,-depth/2),e=at(width/2,depth/2);
  const p=at(0,-depth*.36,rise),q=at(0,depth*.36,rise);
  quad(g,'tile',a,b,q,p);
  triangle(g,'tile',b,e,q);
  quad(g,'tile',e,d,p,q);
  triangle(g,'tile',d,a,p);
}

function windows(wall,bottom,top,tier,spacing=5.1) {
  if (wall.width<2.1) return false;
  const h=top-bottom;
  bays(wall.width,Math.max(1,Math.round(wall.width/spacing)),(u,pitch)=>{
    const w=Math.min(1.71,pitch*.45);
    for (const y of [.14,.58]) {
      if (tier===1) {
        wall.panel('dark',u,bottom+h*y,w,h*.24,.046);
        wall.panel('granite',u,bottom+h*y-.22,w+.39,.23,.21);
      } else sash(wall,u,bottom+h*y,w,h*.24,tier,false);
    }
  });
  belt(wall,top-.84);
  return true;
}

function wing(g,part,top,tier,material='white',extra) {
  const base=part.at[1]-.65;
  storey(g,part,material,base,top,wall=>{
    const ok=windows(wall,base,top,tier);
    if (ok && extra) extra(wall,base,top);
    return ok;
  },'tile');
}

export function hospital(g,{parts:[main,...porches]},{heightM:h},tier=0) {
  const top=17.32;
  // A continuous foundation preserves the slight change of bearing
  // halfway across the six-column portico.
  foundedStorey(g,main,'granite',-1.11,.16,solid);
  const ring=main.rings[0].filter(([x,z])=>!(z>31 && Math.abs(x)<1))
    .map(([x,z])=>z>31?[x*.992,28.02]:[x,z]);
  storey(g,{rings:[ring]},'granite',.16,top,wall=>{
    const {edge,width,panel}=wall;
    if (width<2.5) return false;
    const central=edge.z>28 && edge.z<28.1 && Math.abs(edge.x)<1;
    const street=edge.z>23 && edge.dx>.92;
    const n=central?5:Math.max(1,Math.round(width/(street?4.12:5.82)));
    bays(width,n,(u,pitch)=>{
      const w=Math.min(pitch*.56,2.38);
      if (central) panel('dark',u,.43,w,4.52,.059);
      else if (street) archedBay(g,wall,'granite','dark',u,.43,w,3.54,w*.47,steps(tier),.23);
      else panel('dark',u,1.52,w,3.02,.049);
      sash(wall,u,7.49,w,4.35,tier,false,'lioz');
      if (tier<2 || street) panel('dark',u,13.43,w,1.96,.07);
    });
    belt(wall,5.89,.59);
    belt(wall,15.92,.88);
    if (!tier && street) for (const y of [1,2.5,4]) {
      for (const s of [-1,1]) panel('lioz',s*(width/2-.23),y,.41,1.27,.184);
    }
    return true;
  },'tile');
  // Three metres of open depth behind the colonnade give the portico
  // a readable shadow even when the small window surrounds drop out.
  const podium=block(.79,29.69,19.12,3.35);
  storey(g,podium,'granite',.16,6.43,wall=>{
    if (wall.edge.dx<.9) return false;
    bays(wall.width,5,u=>archedBay(g,wall,'lioz','dark',u,.44,2.18,3.48,1.14,steps(tier),.25));
    belt(wall,5.63,.57);
    return true;
  });
  storey(g,podium,'granite',15.74,top,wall=>{
    if (wall.edge.dx<.9) return false;
    wall.panel('lioz',0,16.56,wall.width,.48,.225);
    pediment(g,wall.edge,0,top,18.86,5.87,'lioz',.14);
    return true;
  });
  for (let i=0;i<6;i++) {
    const x=.79+(i-2.5)*3.42;
    storey(g,block(x,30.39,1.66,1.66),'lioz',6.43,7.12,solid);
    turned(g,'lioz',x,7.12,30.39,[[0,.76],[.32,.76],[.48,.61],[7.54,.56],[7.72,.76],[7.98,.76]],tier?8:16);
    storey(g,block(x,30.39,1.68,1.68),'lioz',15.1,15.74,solid);
  }
  for (const p of porches) {
    // Foundation follows the lower edge of the adjacent raised pavement.
    storey(g,p,'granite',Math.min(-.2,p.at[1]-.34),6.36,wall=>{
      if (wall.edge.dx<.9 || wall.width<4) return false;
      bays(wall.width,Math.round(wall.width/4.15),u=>
        archedBay(g,wall,'granite','dark',u,1.79,2.31,2.29,1.15,steps(tier),.24));
      return true;
    });
  }
  hip(g,.08,12.95,132.54,20.51,top,3.11);
  for (const sign of [-1,1]) {
    const x=sign<0?-76.43:78.17;
    hip(g,x,-14.13,20.63,75.12,top,3.18);
    storey(g,block(x,22.64,18.98,8.52),'granite',top,20.75,wall=>{
      if (wall.edge.dx<.9) return false;
      bays(wall.width,3,u=>wall.panel('dark',u,17.92,2.3,1.93,.047));
      for (const u of [-8,-2.67,2.67,8]) pier(wall,u,17.57,2.85,.88,tier,'lioz');
      pediment(g,wall.edge,0,20.75,18.42,3.22,'lioz');
      return true;
    });
    const px=sign<0?-22.98:24.83;
    storey(g,block(px,23.08,7.49,10.8),'granite',top,22.53,wall=>{
      if (wall.width<4) return false;
      archedBay(g,wall,'lioz','dark',0,17.83,2.23,2.32,1.16,steps(tier),.31);
      belt(wall,21.79);
      return true;
    });
    hip(g,px,23.08,7.49,10.8,22.53,h-22.53,.1);
  }
}

// Work in the church's oblique street frame. The gable, circular
// opening and entrance share the portal axis, with the spire to its right.
export function francisco(g,{parts:[part]},{heightM:h},tier=0) {
  const top=11.76;
  const front=facades(part)[21];
  const facade=wall=>{
    const {edge,panel,width}=wall;
    if (edge.z<29 || edge.z>31 || edge.x>0) {
      const ok=windows(wall,-.3,top,tier,5.75);
      // Ember r5: granite plinth and dressed corner quoins on
      // the convent ranges (near and middle tiers).
      if (ok && tier<2) {
        panel('granite',0,-.08,width,.55,.22);
        if (width>12) for (const s of [-1,1])
          panel('granite',s*(width/2-.42),-.1,.84,11.5,.2);
        // Ember s0 r52: mid-height string course between the
        // window rows and pilaster strips on the divisions of
        // the long convent ranges.
        if (width>16) belt(wall,5.35,.42);
        if (width>34) bays(width,Math.max(1,Math.round(width/5.75)),(u,pitch)=>
          panel('granite',u-pitch/2+.25,.1,.46,10.9,.2));
        // Ember s0 r59: granite dentil row under the eaves belt
        // on the long convent ranges (near tier).
        if (!tier && width>28) bays(width,Math.max(3,Math.floor(width/2.6)),
          u=>panel('granite',u,10.36,.26,.3,.23));
        // Ember s0 r61: granite hood lintels over the upper
        // windows of the long convent ranges (near tier).
        if (!tier && width>42) bays(width,Math.max(1,Math.round(width/5.75)),
          u=>panel('granite',u,9.62,2.15,.22,.22));
      }
      // Ember s0 r61 (far tier): granite plinth course at the foot
      // of the convent ranges and a sparse dentil row under the
      // eaves belt, keeping the granite rhythm at distance.
      if (ok && tier===2 && width>16) {
        panel('granite',0,-.08,width,.55,.2);
        bays(width,Math.max(2,Math.floor(width/7.5)),
          u=>panel('granite',u,10.36,.26,.3,.2));
      }
      return ok;
    }
    for (const u of [-5.47,5.47]) pier(wall,u,.04,11.44,1.38,tier);
    archedBay(g,wall,'granite','dark',0,.08,3.41,3.24,2.25,steps(tier),.63,true);
    if (tier<2) for (const u of [-2.64,2.64]) pier(wall,u,.08,3.31,.45,tier);
    // The original tracery is gone. Keep this oculus unbarred.
    roundel(g,wall,0,8.78,1.97,2);
    // Ember r5: portal threshold, plinth, a granite string course and
    // an oculus sill on the west front.
    panel('granite',0,-.32,5.4,.34,.27);
    panel('granite',0,6.18,width,.34,.22);
    panel('granite',0,6.52,4.8,.3,.24);
    if (tier<2) panel('granite',0,-.14,width,.5,.22);
    // Ember s0 r52: dentil row under the gable eave of the west front.
    if (!tier) bays(width-4,9,u=>panel('granite',u,11.18,.4,.34,.24));
    // Ember s0 r59: tall granite-framed lancet lights flanking the
    // west portal, below the string course (near tier).
    if (!tier) for (const s of [-1,1]) {
      panel('dark',s*3.95,1.3,1.15,4.6,.1);
      panel('granite',s*3.95,1.02,1.6,.26,.24);
      for (const sd of [-1,1]) panel('granite',s*3.95+sd*.72,1.3,.24,4.6,.2);
    }
    return true;
  };
  storey(g,part,'granite',-.3,top,facade,'tile');
  pediment(g,front,0,top,13.99,5.05,'granite',.08);
  const [x,z]=front.at(0,-.8);
  cross(g,'granite',x,18.36,z,1.79);
  range(g,-5.16,10.39,12.98,38.04,top,4.84,-.032);
  hip(g,-4.47,-13.36,5.48,7.07,top,3.44);
  range(g,5.64,5.95,9.41,33.28,top,2.45,-.08);
  range(g,36.98,12.32,10.03,44.01,top,3.02,-.149);
  range(g,31.43,-26.91,6.44,31.62,top,2.42,-.151);
  hip(g,21.96,31.29,36.87,7.34,top,2.73);
  hip(g,5.14,49.29,30.99,10.04,top,2.83);
  hip(g,6.48,75.78,30.01,9.32,top,2.44);
  hip(g,-5.96,62.88,7.64,16.96,top,2.12);
  hip(g,16.69,62.49,8.47,16.98,top,2.12);
  // Ember s0 r52: granite chimney stacks with caps on the long
  // convent roof ridges (near tier).
  if (!tier) for (const [x,z,y,yaw] of [[-5.16,10.39,15.35,-.032],[5.64,5.95,13.05,-.08],[36.98,12.32,13.65,-.149]]) {
    g.box('granite',x,y,z,1.05,1.85,1.05,yaw);
    g.box('granite',x,y+1.85,z,1.4,.22,1.4,yaw);
  }
  storey(g,block(6.23,29.03,6.37,8.46),'granite',top,20.37,wall=>{
    archedBay(g,wall,'granite','dark',0,13.82,2.69,3.56,1.43,steps(tier),.34);
    belt(wall,12.91,.56);
    belt(wall,19.36,.71);
    // Ember r5: granite sill under the belfry opening and dressed
    // corner strips on the tower faces.
    wall.panel('granite',0,13.38,3.5,.32,.24);
    if (tier<2) for (const s of [-1,1])
      wall.panel('granite',s*(wall.width/2-.46),12.05,.92,7.1,.2);
    // Ember s0 r52: dentil row under the tower cornice belt
    // at the near tier.
    if (!tier) bays(wall.width-1,6,u=>wall.panel('granite',u,18.88,.4,.42,.24));
    // Ember s0 r61: granite capital blocks on the tower corner
    // strips under the cornice belt (nearer tiers) and impost
    // blocks at the belfry arch springs (near tier).
    if (tier<2) for (const s of [-1,1])
      wall.panel('granite',s*(wall.width/2-.46),18.65,.98,.55,.24);
    if (!tier) for (const s of [-1,1])
      wall.panel('granite',s*1.6,17.05,.5,.45,.24);
    return true;
  });
  hip(g,6.23,29.03,6.37,8.46,20.37,h-20.37,.018);
}

export function corpus(g,{parts:[chapel,...wings]},{heightM:h},tier=0) {
  const fine=!tier && g.detail>0,top=9.74;
  // Ember s1 r74: granite plinth, string course, quoins, buttress
  // strips, hood lintels and eaves dentils on the convent ranges.
  const wingExtra=(wall,base,upper)=>{
    const {width,panel}=wall;
    if (width<4) return;
    panel('granite',0,base+.04,width,.56,.24);
    if (tier<2 && width>=6) {
      panel('granite',0,base+3.35,width,.34,.23);
      for (const s of [-1,1]) panel('granite',s*(width/2-.42),base+.08,.84,upper-base-.96,.22);
    }
    if (!tier && width>=6) {
      const height=upper-base;
      if (width>=8) bays(width,Math.max(2,Math.floor(width/3.6)),
        u=>panel('granite',u,upper-1.12,.34,.26,.23));
      bays(width,Math.max(1,Math.round(width/5.1)),(u,pitch)=>{
        const w=Math.min(1.71,pitch*.45);
        panel('granite',u,base+height*.82+.22,w+.52,.22,.23);
      });
    }
  };
  for (const [i,p] of wings.entries()) wing(g,p,p.at[1]+(i===3?11.6:8.5),tier,'white',wingExtra);
  range(g,-18.54,25.89,11.31,29.45,3.9,2.38,.161);
  hip(g,-35.61,-.41,6.17,7.94,5.21,1.58);
  range(g,5.72,22.72,7.53,19.36,4.39,1.82,.16);
  range(g,35.61,28.28,7.47,32.96,4.78,1.81,.16);
  range(g,21.23,11.13,7.77,18.42,4.78,2.16,-1.416);
  range(g,16.79,39.83,8.51,34.57,4.78,2.31,-1.42);
  storey(g,chapel,'granite',-.49,.27,solid);
  const ring=chapel.rings[0].filter((_,i)=>i!==21 && i!==22)
    .map(([x,z])=>z>10.2?[x*.996,z-.052]:[x,z]);
  storey(g,{rings:[ring]},'white',.27,top,wall=>{
    const {edge,width,panel}=wall;
    if (edge.z<11) {
      const ok=windows(wall,.27,top,tier);
      if (ok && width>=4) {
        panel('granite',0,.32,width,.55,.24);
        if (tier<2 && width>=6) {
          panel('granite',0,5.02,width,.3,.23);
          for (const s of [-1,1]) panel('granite',s*(width/2-.44),.38,.8,top-.7,.22);
        }
        if (!tier && width>=6) {
          if (width>=8) bays(width,Math.max(1,Math.floor(width/5.1)),(u,pitch)=>
            panel('granite',u-pitch/2,.45,.42,top-1.45,.23));
          const height=top-.27;
          if (width>=8) bays(width,Math.max(2,Math.floor(width/3.6)),
            u=>panel('granite',u,top-1.12,.34,.28,.23));
          bays(width,Math.max(1,Math.round(width/5.1)),(u,pitch)=>{
            const w=Math.min(1.71,pitch*.45);
            panel('granite',u,.27+height*.82+.22,w+.52,.22,.23);
          });
        }
      }
      return ok;
    }
    panel('granite',0,.52,8.24,8.42,.046);
    archedBay(g,wall,'granite','dark',0,.56,2.61,2.93,1.33,steps(tier),.32);
    // Ember s1 r74: portal threshold and dressed outer pilasters.
    panel('granite',0,.44,4.2,.18,.25);
    if (tier<2) for (const s of [-1,1])
      panel('granite',s*(width/2-.48),.42,.86,top-.82,.22);
    for (const sign of [-1,1]) {
      pier(wall,sign*2.35,.61,4.62,.65,tier);
      sash(wall,sign*6.48,4.47,1.44,2.69,tier,false);
    }
    crown(g,wall,0,5.18,6.68,1.23,fine);
    sash(wall,0,6.71,1.34,1.42,tier,false);
    belt(wall,8.85);
    if (!tier) bays(width-1.5,Math.max(4,Math.floor((width-1.5)/2.5)),
      u=>panel('granite',u,8.38,.32,.3,.23));
    return width>15;
  },'tile');
  hip(g,-13.02,-4.18,19.6,13.07,top,2.12);
  hip(g,11.24,-2.36,5.98,12.42,top,1.53);
  // Faceted octagon and lantern over the centralised chapel.
  drum(g,0,0,8.97,8,top,12.79,'granite',tier);
  turned(g,'tile',0,12.79,0,[[0,8.97],[1.87,5.24],[2.67,1.46]],8);
  storey(g,block(0,0,2.36,2.36),'white',15.21,16.18,solid);
  cross(g,'granite',0,h,0,.82);
  // Ember s1 r74: granite chimney stacks on the convent roof ridges.
  for (const [ci,[x,z,base,rise,yaw]] of [[-18.54,25.89,3.9,2.38,.161],
    [-35.61,-.41,5.21,1.58,0],[35.61,28.28,4.78,1.81,.16]].entries()) {
    if (tier===2 && ci!==1) continue;
    const y=base+rise-.45;
    g.box('granite',x,y,z,1.05,1.85,1.05,yaw);
    g.box('granite',x,y+1.85,z,1.4,.22,1.4,yaw);
  }
}

export function salzedas(g,{parts:[church,...wings]},{heightM:h},tier=0) {
  const top=14.45;
  // Ember s1 r74: granite plinth, string course, quoins, hood lintels
  // and eaves dentils on the Cistercian convent ranges.
  const wingExtra=(wall,base,upper)=>{
    const {width,panel}=wall;
    if (width<5) return;
    panel('granite',0,base+.04,width,.56,.24);
    if (tier<2 && width>=8) {
      panel('granite',0,base+3.35,width,.34,.23);
      for (const s of [-1,1]) panel('granite',s*(width/2-.42),base+.08,.84,upper-base-.96,.22);
    }
    if (!tier && width>=8) {
      const height=upper-base;
      if (width>=12) bays(width,Math.max(2,Math.floor(width/5.2)),
        u=>panel('granite',u,upper-1.12,.34,.26,.23));
      bays(width,Math.max(1,Math.round(width/6.5)),(u,pitch)=>{
        const w=Math.min(1.71,pitch*.45);
        panel('granite',u,base+height*.82+.22,w+.52,.22,.23);
      });
    }
  };
  for (const [i,p] of wings.entries()) wing(g,p,p.at[1]+(i?8.6:8.8),tier,'white',wingExtra);
  const [court,north,east,returnWing,south,annex]=wings.map((p,i)=>p.at[1]+(i?8.6:8.8));
  hip(g,25.38,11.58,27.34,4.68,court,1.47);
  hip(g,13.98,-.19,4.2,22.34,court,1.53);
  hip(g,26.14,-9.61,19.92,3.75,court,1.37);
  range(g,38.61,.14,3.26,25.23,court,1.29,.078);
  hip(g,15.22,-38.99,9.71,31.89,north,2.48);
  hip(g,27.19,-18.57,12.38,12.76,east,2.14);
  hip(g,16.28,18.86,9.42,8.67,returnWing,2.17);
  hip(g,52.95,39.74,80.39,7.33,south,2.18);
  hip(g,43.63,28.49,9.82,13.54,annex,2.51);
  storey(g,church,'granite',-.42,top,wall=>{
    const {edge,width,panel}=wall;
    if (edge.z<23) {
      const ok=windows(wall,0,top,tier,5.67);
      if (ok && width>=4) {
        panel('granite',0,-.28,width,.62,.24);
        if (!tier && width>=6) {
          const h=top,count=Math.max(1,Math.round(width/5.67));
          bays(width,count,(u,pitch)=>
            panel('granite',u-pitch/2+.22,.16,.44,top-1.05,.23));
          bays(width,count,(u,pitch)=>{
            const w=Math.min(1.71,pitch*.45);
            panel('granite',u,h*.82+.22,w+.52,.24,.23);
          });
        }
        if (tier===2 && width>=8) bays(width,Math.max(1,Math.round(width/5.67)),(u,pitch)=>{
          const w=Math.min(1.71,pitch*.45);
          for (const y of [.14,.58]) panel('granite',u,top*y-.28,w+.4,.2,.22);
        });
        if (!tier && width>=8) bays(width,Math.max(2,Math.floor(width/4.6)),
          u=>panel('granite',u,top-1.12,.32,.28,.23));
      }
      return ok;
    }
    for (const u of [-7.36,0,7.36]) {
      const centre=!u;
      archedBay(g,wall,'granite','dark',u,.17,centre?3.46:2.31,centre?4.13:3.34,centre?1.56:1.04,steps(tier),.37);
      sash(wall,u,7.68,centre?2.89:1.69,centre?4.41:2.94,tier,false);
      if (tier<2) crown(g,wall,u,centre?12.43:11.05,centre?4.94:3.12,.91,!tier);
      // Ember s1 r74: dressed threshold steps under the three portals.
      panel('granite',u,.04,centre?4.4:3.4,.24,.25);
    }
    for (const u of [-10.36,-4.32,4.32,10.36]) {
      pier(wall,u,.17,13.56,.91,tier);
      if (tier<2) panel('granite',u,.08,1.18,.4,.24);
    }
    belt(wall,6.39,.46);
    belt(wall,13.69);
    panel('granite',0,5.95,5.12,.43,.23);
    // Ember s1 r74: outer corner pilasters and eaves dentils on the west front.
    if (tier<2) for (const s of [-1,1])
      panel('granite',s*(width/2-.5),.2,.9,top-1.05,.23);
    if (!tier) bays(width-1.6,Math.max(5,Math.floor((width-1.6)/3.1)),
      u=>panel('granite',u,13.3,.3,.28,.22));
    return true;
  },'tile');
  hip(g,-.15,3.04,22.27,31.42,top,3.65);
  hip(g,-.21,-17.29,31.42,10.73,top,3.23);
  hip(g,-.84,-33.95,13.03,22.54,top,2.91);
  // Both tower bases terminate abruptly. Keep the unbuilt upper
  // stages out of the skyline, with only the middle bay rising higher.
  for (const x of [-7.83,7.32]) {
    storey(g,block(x,19.72,6.87,7.48),'granite',top,17.42,wall=>{
      belt(wall,16.64);
      if (tier<2) wall.panel('dark',0,15.02,1.16,1.27,.065);
      // Ember s1 r74: dressed corner strips, sills and lintels on the
      // two unfinished west tower bases.
      const {edge,width,panel}=wall;
      if (!tier) {
        for (const s of [-1,1]) panel('granite',s*(width/2-.44),top+.06,.82,2.2,.22);
        if (edge.z>22) {
          panel('granite',0,14.8,1.62,.2,.24);
          panel('granite',0,16.3,1.62,.2,.24);
        }
      }
      return true;
    });
    // Granite corner pinnacles seated on the tower tops.
    for (const dx of [-2.25,2.25]) {
      turned(g,'granite',x+dx,17.42,19.72+2.35,
        [[0,.3],[.16,.3],[.24,.16],[.88,.075],[1.02,0]],[6,4,4][tier]);
    }
  }
  storey(g,block(-.25,21.38,8.16,4.15),'granite',top,h,wall=>{
    if (wall.edge.dx<.9) return false;
    crown(g,wall,0,15.25,6.84,2.47,!tier);
    belt(wall,18.19);
    if (tier<2) for (const s of [-1,1])
      wall.panel('granite',s*(wall.width/2-.44),15.1,.78,h-15.7,.22);
    return true;
  });
  // Ember s1 r74: granite chimney stacks with caps on the convent ridges.
  for (const [ci,[x,z,base,rise]] of [[15.22,-38.99,north,2.48],
    [27.19,-18.57,east,2.14],[52.95,39.74,south,2.18],[43.63,28.49,annex,2.51]].entries()) {
    if (tier===2 && ci>1) continue;
    const y=base+rise-.45;
    g.box('granite',x,y,z,1.05,1.85,1.05);
    g.box('granite',x,y+1.85,z,1.4,.22,1.4);
  }
}

export function trindade(g,{parts:[church,nave,dome,hospital]},{heightM:h},tier=0) {
  const top=19.83,fine=!tier && g.detail>0;
  wing(g,hospital,14.3,tier,'lioz');
  range(g,-17.16,23.75,12.29,31.76,14.3,2.56,-.021);
  hip(g,16.09,23.57,13.64,32.54,14.3,2.61);
  hip(g,19.05,-1.19,7.86,16.87,14.3,2.07);
  hip(g,-20.35,-1.24,8.94,16.86,14.3,2.18);
  hip(g,-.13,-38.24,35.79,6.17,14.3,2.14);
  hip(g,16.63,-27.72,12.31,23.16,14.3,2.42);
  range(g,-22.37,-32.32,8.61,45.46,14.3,2.21,-.064);
  foundedStorey(g,church,'granite',-.38,.17,solid);
  storey(g,nave,'granite',.17,.36,solid);
  const ring=church.rings[0].filter((_,i)=>i!==14)
    .map(([x,z])=>z>43?[x*.998,43.79]:[x,z]);
  storey(g,{rings:[ring]},'granite',.17,top,wall=>{
    if (wall.edge.z<43) return windows(wall,0,top,tier,6.12);
    for (const u of [-5.47,0,5.47]) {
      archedBay(g,wall,'granite','dark',u,.46,3.24,4.32,1.65,steps(tier),.4);
      sash(wall,u,9.14,2.42,4.94,tier,fine,'lioz');
      if (u) crown(g,wall,u,14.57,3.99,1.29,fine);
      else {
        pediment(g,wall.edge,0,14.49,4.76,1.67,'lioz',.086);
        if (tier<2) balcony(wall,0,9.09,3.8,fine);
        wall.panel('lioz',0,6.54,1.47,1.28,.217);
      }
    }
    for (const u of [-7.99,-2.74,2.74,7.99]) pier(wall,u,.38,17.38,.82,tier);
    belt(wall,7.89,.59);
    belt(wall,18.41,.84);
    return true;
  },'tile');
  hip(g,-.46,22.18,17.43,29.93,top,3.27);
  hip(g,-.21,-22.38,17.44,24.57,top,3.16);
  hip(g,-.31,-1.28,29.32,16.54,top,3.19);
  storey(g,dome,'granite',top,23.72,solid);
  turned(g,'tile',-.28,23.72,-1.25,[[0,8.68],[2.63,7.39],[4.92,4.39],[5.87,1.29],[6.26,0]],tier?12:24);
  cross(g,'granite',-.28,31.67,-1.25,1.98);
  storey(g,block(-.49,38.99,9.53,9.43),'granite',top,32.87,wall=>{
    archedBay(g,wall,'granite','dark',0,25.36,3.08,4.03,1.62,steps(tier),.4);
    if (wall.edge.dx>.9) roundel(g,wall,0,22.55,2.05,tier,true);
    belt(wall,24.78);
    belt(wall,31.79,.67);
    return true;
  });
  hip(g,-.49,38.99,9.53,9.43,32.87,2.04,.08);
  finial(g,-.49,34.84,38.99,h-34.84,fine);
}
