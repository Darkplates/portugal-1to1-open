import { cross, quad, triangle } from './geometry.js';
import { facades } from './wave4-architecture.js';
import { archedBay, bays, block, foundedStorey, storey } from './w343-recesses.js';
import { balcony, finial, hip, sash, turned } from './w343-orders.js';
import { pediment } from './w343-sanctuaries.js';
import { roundel } from './w343-squares.js';

const steps = tier => [12,8,4][tier];
const solid = () => false;

function course({panel,width},y,h=.38) {
  panel('granite',0,y,width,h,.251);
}

function battlements(g,part,base,height,count,tier) {
  for (const edge of facades(part)) {
    bays(edge.w-.19,count,(u,pitch)=>{
      edge.box(g,'granite',u,base,-.46,pitch*.61,height,.75);
      if (tier<2) edge.box(g,'granite',u,base+height-.19,-.46,pitch*.68,.19,.85);
    });
  }
}

function polygon(x,z,radius,count) {
  return {rings:[Array.from({length:count},(_,i)=>{
    const a=-2*Math.PI*i/count;
    return [x+radius*Math.cos(a),z+radius*Math.sin(a)];
  })]};
}

export function braganca(g,{parts:[part]},{heightM:h},tier=0) {
  const fine=!tier && g.detail>0;
  // Retain every court, including the small shaft through the keep.
  foundedStorey(g,part,'granite',-.6,8.1,wall=>{
    const {edge,width,panel}=wall;
    if (edge.w<6 || Math.max(Math.abs(edge.x),Math.abs(edge.z))<18) return false;
    if (edge.z<-28 && edge.w>15) {
      archedBay(g,wall,'granite','dark',0,.12,3.56,3.58,2.14,steps(tier),.46,true);
      panel('granite',0,6.42,2.21,.81,.21);
    } else bays(width,Math.ceil(width/4.7),u=>{
      panel('dark',u,4.48,.3,1.51,.06);
      if (fine) panel('granite',u,4.26,.78,.22,.21);
    });
    course(wall,7.36,.41);
    return true;
  });
  // Lift the rounded projections above the adjoining curtain. Follow each
  // survey chord rather than fitting circles through the narrow courtyards.
  const turrets=[[3,11,11.44],[12,19,12.37],[20,29,11.42],[30,38,12.83],
    [40,47,11.61],[49,57,12.29],[58,66,11.61],[82,87,10.82]];
  for (const [j,edge] of facades(part).entries()) {
    const turret=turrets.find(([start,end])=>j>=start && j<end);
    if (turret) {
      const top=turret[2];
      const at=(s,d,y)=>{
        const [x,z]=edge.at(s*edge.w/2,-d);
        return [x,y,z];
      };
      const a=at(-1,0,8.1),b=at(1,0,8.1),c=at(1,0,top),d=at(-1,0,top);
      const e=at(-1,.98,8.1),f=at(1,.98,8.1),p=at(1,.98,top),q=at(-1,.98,top);
      quad(g,'granite',a,b,c,d);
      quad(g,'granite',f,e,q,p);
      quad(g,'granite',d,c,p,q);
      quad(g,'granite',a,d,q,e);
      quad(g,'granite',c,b,f,p);
      edge.box(g,'granite',0,top,-.43,edge.w*.53,1.07,.69);
      if (fine) edge.box(g,'granite',0,top+.91,-.43,edge.w*.61,.18,.77);
      continue;
    }
    if (edge.w<1.38) continue;
    bays(edge.w-.44,Math.ceil(edge.w/2.26),(u,pitch)=>{
      edge.box(g,'granite',u,8.1,-.44,Math.min(.94,pitch*.65),1.04,.71);
    });
  }
  const keep=block(-1.85,17,13.78,13.12);
  const upper=block(-1.85,17,12.12,11.44);
  for (const body of [keep,upper]) body.rings.push(part.rings.at(-1));
  storey(g,keep,'granite',8.1,25.58,wall=>{
    const {edge,width,panel}=wall;
    if (width<8) return false;
    archedBay(g,wall,'granite','dark',0,17.64,2.1,2.36,1.14,steps(tier),.32,true);
    panel('granite',0,17.28,3.35,.38,.258);
    // Paired lights and a recessed stone shield beneath the Gothic window.
    panel('granite',0,17.64,.21,2.52,.17);
    if (tier<2) {
      panel('granite',0,19.94,1.97,.16,.18);
      panel('dark',0,15.03,1.94,1.83,.046);
      panel('granite',0,15.24,1.56,1.49,.22);
      if (fine) panel('granite',0,15.09,.94,.18,.18);
    }
    if (edge.z>23) archedBay(g,wall,'granite','dark',0,8.44,1.82,2.75,1.06,steps(tier),.32,true);
    for (const u of [-4.06,4.06]) {
      panel('dark',u,12.74,.34,1.98,.063);
      panel('dark',u,13.87,1.1,.24,.086);
      if (fine) for (const y of [12.49,14.74]) panel('granite',u,y,.86,.24,.205);
    }
    course(wall,24.61,.71);
    if (tier<2) bays(width,8,u=>panel('granite',u,23.54,.59,1.08,.19));
    return true;
  });
  storey(g,upper,'granite',25.58,30.6,wall=>{
    if (wall.width<8) return false;
    for (const u of [-2.32,0,2.32]) {
      wall.panel('dark',u,26.65,.32,1.86,.049);
      wall.panel('dark',u,27.61,1.12,.27,.078);
    }
    course(wall,29.88);
    return true;
  });
  battlements(g,{rings:[upper.rings[0]]},30.6,1.37,7,tier);
  for (const x of [-7.21,3.51]) for (const z of [11.99,22.01]) {
    const n=[16,12,8][tier];
    turned(g,'granite',x,25.58,z,[[0,1.19],[.94,1.49],[5.49,1.49],[5.83,1.51],[6.02,1.51]],n);
    storey(g,polygon(x,z,1.51,n),'granite',31.6,31.82,solid);
    for (const edge of facades(polygon(x,z,1.39,6))) {
      edge.box(g,'granite',0,31.82,-.24,.81,h-31.82,.54);
    }
  }
}

// The surveyed line marks the path beneath the clock. Split the ground
// floor at its jambs and span it with an open, pointed stone soffit.
export function caminha(g,{parts:[part,path]},{heightM:h},tier=0) {
  const fineWindow=!tier && g.detail>0;
  const x=path.line[0][0],radius=1.46, spring=2.86, top=5.39;
  const [a,b,,d,e,f,,i]=part.rings[0];
  const left=x-radius,right=x+radius;
  const end=(p,q,u)=>[u,p[1]+(q[1]-p[1])*(u-p[0])/(q[0]-p[0])];
  const c=part.rings[0][2],j=part.rings[0][6];
  for (const ring of [[d,e,f,end(f,j,left),end(d,c,left)],[end(c,b,right),end(j,i,right),i,a,b]]) {
    storey(g,{rings:[ring]},'granite',-.51,top,solid);
  }
  const count=steps(tier)*2;
  const curve=(k,side,extra=0)=>{
    const t=2*k/count-1;
    return [x+(radius+extra)*t,spring+(1.93+extra)*Math.sqrt(1-Math.abs(t)),side*3.94];
  };
  for (let k=0;k<count;k++) {
    quad(g,'granite',curve(k,-1),curve(k+1,-1),curve(k+1,1),curve(k,1));
    for (const s of [-1,1]) {
      const l=s>0?k:k+1,r=s>0?k+1:k;
      const p=curve(l,s),q=curve(r,s);
      quad(g,'granite',p,q,[q[0],top,q[2]],[p[0],top,p[2]]);
      if (tier<2) {
        const rim=t=>curve(t,s,.33).map((v,n)=>n===2?v+s*.059:v);
        quad(g,'granite',p,q,rim(r),rim(l));
      }
    }
  }
  const ring=[a,d,f,i].map(([u,z])=>[u-Math.sign(u)*.042,Math.sign(z)*(Math.abs(z)-.055)]);
  storey(g,part,'granite',top,5.71,solid);
  const body={rings:[ring]};
  storey(g,body,'granite',5.71,15.92,wall=>{
    const {edge,panel}=wall;
    if (edge.z>3) {
      roundel(g,wall,0,12.53,1.62,tier,true);
      archedBay(g,wall,'granite','dark',-.81,6.03,1.21,1.56,.63,steps(tier),.21);
      panel('lioz',-.81,6.14,.62,1.28,.173);
      panel('granite',-.81,8.48,1.89,1.71,.16);
      panel('lioz',-.81,8.68,1.28,1.28,.224);
    } else if (edge.z<-3) {
      sash(wall,.57,6.46,1.52,2.94,tier,fineWindow);
      balcony(wall,.57,6.41,2.43,fineWindow);
    } else for (const y of [7.03,11.34]) sash(wall,0,y,.42,1.61,tier,false);
    course(wall,15.09,.54);
    return true;
  });
  battlements(g,body,15.92,1.14,5,tier);
  for (const u of [-1.34,1.34]) for (const z of [-1.34,1.34]) {
    storey(g,block(u,z,.59,.59),'granite',15.92,19.12,solid);
  }
  storey(g,block(0,0,3.56,3.56),'granite',19.12,19.48,solid);
  turned(g,'dark',0,16.91,0,[[0,.96],[.23,.96],[.83,.63],[1.6,.57],[1.91,.24],[2.21,.24]],tier?10:20);
  hip(g,0,0,3.56,3.56,19.48,h-19.48,.018);
}

// A continuous glazed lantern and a broad shadow beneath the service
// deck remain visible when the individual uprights disappear.
export function leca(g,{parts:[part]},{heightM:h},tier=0) {
  const sides=[32,24,16][tier];
  // Ember s1 r74: granite plinth course and a dressed landward entrance
  // beneath the white tower shaft.
  storey(g,part,'granite',-.42,.5,solid);
  storey(g,part,'white',.5,1.67,wall=>{
    const {edge,width,panel}=wall;
    if (tier===2 || edge.dz<.95 || width<.4) return false;
    panel('granite',0,.66,width,.14,.24);
    panel('glass',0,.78,.54,.62,.06);
    for (const s of [-1,1]) panel('granite',s*.35,.78,.16,.68,.24);
    panel('granite',0,1.4,.88,.12,.24);
    return true;
  },'white',()=>.18,.4);
  storey(g,polygon(0,0,3.11,12),'white',1.67,36.73,wall=>{
    const {edge,panel}=wall;
    if (Math.abs(edge.dx)<.95) return false;
    for (const y of [5,13,21,29]) {
      panel('glass',0,y,.76,1.78,.062);
      if (tier<2) for (const dy of [-.21,1.78]) panel('granite',0,y+dy,1.17,.23,.195);
    }
    return true;
  },'white',()=>.19);
  // Ember s1 r74: granite string courses marking the tower stages.
  for (const y of tier===0?[9.5,19.5,29.5]:tier===1?[9.5,25.5]:[25.5])
    turned(g,'granite',0,y,0,[[0,3.03],[.19,3.22],[.36,3.03]],12);
  turned(g,'white',0,36.73,0,[[0,2.99],[.54,3.24],[1.04,3.77],[1.4,3.77]],sides);
  // Ember s1 r74: granite corbel brackets under the gallery deck.
  const corbels=[12,8,4][tier];
  for (let i=0;i<corbels;i++) {
    const a=2*Math.PI*i/corbels;
    g.box('granite',3.28*Math.cos(a),36.5,3.28*Math.sin(a),.28,.4,.86,Math.PI/2-a);
  }
  storey(g,polygon(0,0,3.77,sides),'granite',38.13,38.52,solid);
  storey(g,polygon(0,0,2.39,sides),'red',38.52,40.34,solid);
  storey(g,polygon(0,0,2.08,sides),'glass',40.34,43.06,solid);
  // Ember s1 r74: red glazing transom around the lantern.
  turned(g,'red',0,41.45,0,[[0,2.03],[.12,2.16],[.25,2.08]],12);
  for (const edge of facades(polygon(0,0,2.08,tier===2?6:12))) {
    edge.box(g,'red',0,40.34,.067,.135,2.72,.21);
  }
  for (const edge of facades(polygon(0,0,3.54,tier===2?10:20))) {
    edge.box(g,'granite',0,38.52,0,.112,1.21,.112);
    for (const y of tier===2?[39.59]:[39.04,39.59]) edge.box(g,'granite',0,y,0,edge.w+.04,.14,.12);
  }
  turned(g,'red',0,43.06,0,[[0,2.03],[.22,2.41],[.57,2.41],[1.43,1.71],[2.02,.58],[2.33,.16],[h-43.06,0]],sides);
}

export function infante(g,{parts:[part]},{heightM:h},tier=0) {
  const fine=!tier && g.detail>0;
  // The long customs elevation spans two almost collinear edges.
  foundedStorey(g,part,'granite',-.62,.32,solid);
  const [outside,court]=part.rings;
  const front=outside.filter((_,i)=>i!==3).map(([x,z])=>[x,z>32?32.65:z]);
  storey(g,{rings:[front,court]},'white',.32,13.4,wall=>{
    const {edge,width,panel}=wall;
    if (width<2.44) return false;
    const main=edge.z>32;
    const count=main?14:Math.max(1,Math.floor(width/3.45));
    bays(width,count,(u,pitch,i)=>{
      if (main && (i===6 || i===7)) {
        if (i===6) {
          archedBay(g,wall,'granite','dark',0,.52,3.25,2.88,1.29,steps(tier),.46);
          panel('granite',0,5.08,4.76,.49,.254);
        }
      } else {
        const gate=edge.x>31 && edge.w>8;
        if (gate) archedBay(g,wall,'granite','dark',u,.52,2.23,2.59,1.17,steps(tier),.23,true);
        else sash(wall,u,1.24,1.16,2.13,tier,false);
        if (main || tier<2) sash(wall,u,4.42,1.11,1.75,tier,false);
      }
      for (const y of [7.03,10.15]) sash(wall,u,y,Math.min(1.43,pitch*.52),2.13,tier,fine);
      if (fine && main) balcony(wall,u,7.01,1.79,false);
    });
    course(wall,12.76);
    if (tier<2) course(wall,6.45,.29);
    return true;
  },'tile');
  hip(g,13.51,26.37,35.67,12.08,13.4,2.93);
  hip(g,1.91,-.23,24.32,24.24,13.4,3.18);
  hip(g,-6.09,16.23,8.12,8.07,13.4,1.85);
  hip(g,13.14,16.38,10.7,7.65,13.4,1.86);
  for (const [x,z,top] of [[-5.73,6.74,16.42],[11.68,6.74,15.83]]) {
    storey(g,block(x,z,7.9,8.39),'granite',13.4,top,wall=>{
      for (const u of [-1.6,1.6]) sash(wall,u,top-1.91,1.16,1.31,tier,fine);
      return true;
    });
    hip(g,x,z,7.9,8.39,top,h-16.42,.19);
  }
}

function blindArcade(g,wall,base,span,tier) {
  const {panel,at,width}=wall;
  const count=width>4?3:1;
  bays(width,count,(u,pitch,i)=>{
    const r=Math.min(pitch*.39,1.12), y=base+span;
    const angular=i===1;
    const n=angular?2:steps(tier);
    function point(k,extra,depth) {
      const t=k*Math.PI/n;
      return at(u+(r+extra)*Math.cos(t),y+(r*.81+extra)*Math.sin(t),depth);
    }
    for (const sign of [-1,1]) panel('granite',u+sign*r,base,.21,span,.217);
    for (let k=0;k<n;k++) {
      const a=point(k,-.1,.063),b=point(k+1,-.1,.063);
      const c=point(k,.1,.063),d=point(k+1,.1,.063);
      quad(g,'granite',a,c,d,b);
      quad(g,'granite',a,b,point(k+1,-.1,.29),point(k,-.1,.29));
      quad(g,'granite',d,c,point(k,.1,.29),point(k+1,.1,.29));
    }
    if (i===1) panel('dark',u,base+.42,.29,span*.69,.046);
  });
}

export function frutuoso(g,{parts:[part]},{heightM:h},tier=0) {
  storey(g,part,'granite',-.4,4.42,wall=>{
    if (wall.width<1.46) return false;
    blindArcade(g,wall,.39,2.31,tier);
    course(wall,3.91,.27);
    if (wall.width>4) pediment(g,wall.edge,0,4.42,wall.width+.42,1.29,'granite',.12);
    // Ember r11: granite plinth course at the foot of the lower walls,
    // impost blocks at the blind-arcade springing, a step under each
    // central slit light and dentils under the eaves course (near tier).
    wall.panel('granite',0,-.28,wall.width,.45,.24);
    if (!tier && wall.width>4) bays(wall.width,3,(u,pitch,i)=>{
      wall.panel('granite',u,2.55,pitch*.5,.24,.25);
      if (i===1) wall.panel('granite',u,.18,pitch*.42,.22,.24);
    });
    if (!tier && wall.width>4) bays(wall.width,Math.max(2,Math.floor(wall.width/2.9)),
      u=>wall.panel('granite',u,3.55,.28,.3,.23));
    return true;
  },'tile');
  hip(g,.18,4.55,5.77,3.54,4.42,1.32,.08);
  hip(g,-.16,-5.01,5.76,3.57,4.42,1.32,.08);
  hip(g,4.78,-.31,4.11,5.88,4.42,1.32,.08);
  hip(g,-3.61,-.19,1.69,6.12,4.42,1.32,.08);
  storey(g,block(0,-.22,5.57,5.83),'granite',4.42,7.58,wall=>{
    blindArcade(g,wall,4.91,1.36,tier);
    course(wall,7.09,.25);
    // Ember r11: string course at the upper-storey foot, impost blocks
    // at the springing and dentils under the top course (near tier).
    wall.panel('granite',0,4.5,wall.width,.3,.24);
    if (!tier) bays(wall.width,wall.width>4?3:1,(u,pitch)=>{
      wall.panel('granite',u,6.13,pitch*.5,.22,.25);
    });
    if (!tier) bays(wall.width,Math.max(2,Math.floor(wall.width/2.2)),
      u=>wall.panel('granite',u,6.78,.28,.26,.23));
    return true;
  });
  hip(g,0,-.22,5.57,5.83,7.58,1.67,.02);
  cross(g,'granite',0,h,-.22,.93);
}

export function grijo(g,{parts:[church,east,convent]},{heightM:h},tier=0) {
  const fine=!tier && g.detail>0;
  for (const part of [east,convent]) {
    storey(g,part,'lioz',-.39,10.73,wall=>{
      if (wall.width<2.54) return false;
      const {width,panel}=wall;
      // Ember s1 r74: granite plinth and string course on the Lioz
      // convent ranges, with dressed corner quoins and eaves dentils.
      panel('granite',0,-.28,width,.56,.24);
      if (tier<2) {
        panel('granite',0,5.5,width,.32,.23);
        for (const s of [-1,1]) panel('granite',s*(width/2-.42),-.18,.84,10.24,.22);
      }
      if (!tier) bays(width,Math.max(2,Math.floor(width/6)),
        u=>panel('granite',u,9.55,.34,.26,.23));
      bays(width,Math.ceil(width/4.55),(u,pitch)=>{
        if (pitch>2.9) {
          archedBay(g,wall,'granite','dark',u,.13,pitch*.68,2.95,1.21,steps(tier),.23);
          if (tier<2) panel('granite',u,4.14,.44,.46,.24);
        } else sash(wall,u,.3,1.13,3.54,tier,false);
        sash(wall,u,6.14,1.43,2.34,tier,fine);
        if (!tier) panel('granite',u,8.74,Math.min(1.43,pitch*.55)+.58,.22,.23);
      });
      course(wall,9.95);
      return true;
    },'tile');
  }
  hip(g,24.36,23.68,29.62,12.54,10.73,2.64);
  hip(g,37.23,7.14,4.07,19.84,10.73,1.51);
  hip(g,31.12,-11.78,16.76,16.69,10.73,2.73);
  hip(g,15.57,-14.42,13.22,4.24,10.73,1.63);
  hip(g,14.95,2.41,2.49,28.76,10.73,1.31);
  storey(g,church,'granite',-.62,.2,solid);
  const ring=church.rings[0].slice(1).map(([x,z])=>[x,z>30?30.15:z]);
  storey(g,{rings:[ring]},'granite',.2,15.77,wall=>{
    const {edge,width,panel}=wall;
    if (width<2.2) return false;
    // Ember s1 r74: granite plinth course along the church walls.
    if (width>=4) panel('granite',0,.28,width,.56,.24);
    if (edge.z>30) {
      for (const u of [-4.94,0,4.94]) {
        archedBay(g,wall,'granite','dark',u,.41,3.84,3.12,1.87,steps(tier),.37);
        // Ember s1 r74: dressed portal thresholds and keystones.
        if (tier<2) {
          panel('granite',u,.36,4.36,.22,.25);
          panel('granite',u,5.32,.48,.44,.24);
        }
      }
      course(wall,5.94,.56);
      sash(wall,0,7.12,2.91,5.68,tier,fine);
      for (const u of [-4.94,4.94]) {
        archedBay(g,wall,'granite','dark',u,7.2,1.82,2.28,.97,steps(tier),.24);
        panel('lioz',u,7.23,.78,1.94,.177);
        panel('lioz',u,9.14,.47,.54,.207);
        sash(wall,u,11.38,1.64,1.65,tier,fine);
      }
      for (const u of [-7.36,-2.46,2.46,7.36]) {
        panel('granite',u,.52,.56,13.53,.184);
        if (tier<2) {
          panel('granite',u,.44,1.02,.44,.24);
          panel('granite',u,12.98,1.02,.48,.24);
        }
      }
      course(wall,13.91,.54);
      if (tier<2) {
        balcony(wall,0,14.5,14.91,fine);
        for (const s of [-1,1]) panel('granite',s*(width/2-.48),.42,.88,13.9,.22);
        panel('granite',0,12.86,3.36,.26,.23);
      }
      if (!tier) bays(width-1.5,Math.max(4,Math.floor((width-1.5)/4)),
        u=>panel('granite',u,13.44,.3,.28,.22));
      pediment(g,edge,0,15.77,14.11,4.14,'granite',.78);
    } else {
      const count=Math.ceil(width/6);
      bays(width,count,(u,pitch)=>sash(wall,u,8.85,Math.min(1.47,pitch*.55),3.84,tier,fine));
      // Ember s1 r74: buttress strips and window hoods on the side walls.
      if (tier<2 && width>=6) bays(width,count,(u,pitch)=>{
        panel('granite',u-pitch/2+.24,.5,.46,14.7,.23);
        if (!tier) panel('granite',u,12.88,Math.min(1.47,pitch*.55)+.55,.22,.23);
      });
      if (tier===2 && width>=8) bays(width,Math.max(1,Math.round(width/6)),(u,pitch)=>{
        const w=Math.min(1.47,pitch*.55);
        panel('granite',u,8.66,w+.44,.22,.22);
        panel('granite',u,12.84,w+.44,.2,.22);
      });
    }
    course(wall,15.21,.34);
    return true;
  },'tile');
  hip(g,1.14,16.14,15.77,27.23,15.77,3.58);
  hip(g,1.08,-3.22,22.57,15.89,15.77,2.84);
  hip(g,2.59,-21.76,11.72,20.48,15.77,2.53);
  storey(g,block(.9,28.59,4.96,2.98),'granite',15.77,20.27,wall=>{
    if (wall.edge.z<30) return false;
    roundel(g,wall,0,17.92,1.74,tier,true);
    return true;
  });
  cross(g,'granite',.9,22.43,29,2.16);
  for (const sign of [-1,1]) for (const offset of [5.51,7.32]) finial(g,.9+sign*offset,15.77,29.53,2.45,fine);
  // The belfry stands behind the left return, clear of the main gable.
  storey(g,block(-7.68,6.14,6.24,6.47),'granite',15.77,23.76,wall=>{
    archedBay(g,wall,'granite','dark',0,17.64,2.71,3.11,1.36,steps(tier),.33);
    course(wall,16.74,.56);
    course(wall,22.84,.59);
    if (tier<2) {
      wall.panel('granite',0,19.28,1.07,1.54,.162);
      wall.panel('granite',0,19.06,1.56,.36,.19);
      // Ember s1 r74: dressed corner strips, belfry louvres and impost blocks.
      for (const s of [-1,1]) wall.panel('granite',s*(wall.width/2-.42),16.3,.8,6.9,.22);
      for (const u of [-.58,0,.58]) wall.panel('granite',u,18.1,.18,2.56,.14);
      wall.panel('granite',0,19.5,2.35,.16,.14);
      for (const s of [-1,1]) wall.panel('granite',s*1.78,20.22,.42,.34,.24);
    }
    if (!tier) bays(wall.width-1,5,u=>wall.panel('granite',u,22.3,.32,.32,.23));
    return true;
  });
  // Granite corner pinnacles on the belfry roof.
  for (const dx of [-2.3,2.3]) for (const dz of [-2.35,2.35])
    turned(g,'granite',-7.68+dx,23.9,6.14+dz,
      [[0,.26],[.16,.26],[.24,.13],[.78,.065],[.94,0]],4);
  hip(g,-7.68,6.14,6.24,6.47,23.76,h-23.76,.05);
  // Ember s1 r74: granite chimney stacks on the convent roof ridges.
  for (const [ci,[x,z,base,rise]] of [[24.36,23.68,10.73,2.64],
    [37.23,7.14,10.73,1.51],[31.12,-11.78,10.73,2.73]].entries()) {
    if (tier===2 && ci>0) continue;
    const y=base+rise-.45;
    g.box('granite',x,y,z,1.0,1.8,1.0);
    g.box('granite',x,y+1.8,z,1.32,.2,1.32);
  }
}
