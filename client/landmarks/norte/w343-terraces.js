import { prism, quad, triangle } from './geometry.js';
import { facades } from './wave4-architecture.js';
import { bays, block, storey } from './w343-recesses.js';
import { hip, turned } from './w343-orders.js';

const mix=(a,b,t)=>a+(b-a)*t;
const blend=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
const distance=([x,z],[a,b])=>Math.hypot(x-a,z-b);

// Each granary is a surveyed quadrilateral. Interpolate between its
// two long edges so even the end caps fit the narrower end of the shed.
export function granaries(g,{parts},record,tier=0) {
  const soajo=record.id==='espigueiros-de-soajo';
  for (const part of parts) {
    if (part.type!=='b') continue;
    const ring=part.rings[0];
    const start=distance(ring[0],ring[1])>distance(ring[1],ring[2])?0:1;
    const [a,b,c,d]=[0,1,2,3].map(i=>ring[(i+start)%4]);
    const length=distance(a,b);
    const at=(u,v)=>blend(blend(a,b,u),blend(d,c,u),v);
    const pt=(u,v,h)=>{const [x,z]=at(u,v);return [x,h,z]};
    const y=soajo?Math.max(-1.3,Math.min(.95,part.at[1]*.55)):part.at[1];
    const top=y+3.2-(part.id%7)*.095,ridge=top-.38,eave=ridge-.46;
    const stone=(u,v,w,t,low,high,key='granite')=>{
      const l=u-w/2,r=u+w/2,f=v-t/2,k=v+t/2;
      prism(g,key,[[at(l,f),at(r,f),at(r,k),at(l,k)]],low,high);
    };
    const supports=length>5.35?[.15,.5,.85]:[.17,.83];
    for (const u of supports) for (const v of [.25,.75]) {
      stone(u,v,.33/length,.21,y-.25,y+.62);
      if (tier<2) stone(u,v,.66/length,.37,y+.62,y+.82);
      else stone(u,v,.55/length,.32,y+.62,y+.82);
    }
    stone(.5,.5,1,1,y+.82,y+1.04);
    stone(.5,.5,.91,.78,y+1.04,eave,'dark');
    // Vertical ventilation gaps between granite uprights. Keep strong
    // corner posts and wider rhythms at a distance.
    const count=Math.max(4,Math.round(length*[2.75,1.58,.85][tier]));
    for (const v of [.114,.886]) {
      for (let i=0;i<=count;i++) {
        const w=(i===0 || i===count) ? Math.min(.106,.32/length) : .61/count;
        stone(.055+.89*i/count,v,w,.129,y+1.04,eave);
      }
    }
    for (const s of [0,1]) {
      const u=s ? .95 : .05;
      for (const v of [.235,.765]) stone(u,v,.061,.28,y+1.04,eave);
      if (tier<2) {
        stone(u,.5,.051,.3,y+1.04,eave-.08,soajo?'dark':'granite');
        stone(u,.5,.075,.49,eave-.14,eave);
      }
      const gable=[pt(s,0,eave+.09),pt(s,.5,ridge),pt(s,1,eave+.09)];
      triangle(g,'granite',...(s?gable.reverse():gable));
      // Cross shafts penetrate the ridge. Both bars stay in the end bay.
      stone(u,.5,.096/length,.076,ridge-.13,top);
      stone(u,.5,.104/length,.23,top-.21,top-.115);
    }
    stone(.5,.5,1,1,eave,eave+.09);
    for (const v of [0,1]) {
      const roof=[pt(0,v,eave+.09),pt(1,v,eave+.09),pt(1,.5,ridge),pt(0,.5,ridge)];
      quad(g,'granite',...(v?roof.reverse():roof));
    }
  }
}

// The circular lights share edges with the copper panels. Both the
// opening and its glazing follow the local slope of each roof course.
function cupola(g,h,tier) {
  const fine=tier===0 && g.detail>0;
  const n=fine?64:32,rows=fine?12:tier===2?6:9;
  const radius=43.13,base=8,depth=h-base-.51;
  const sphere=(radius*radius+depth*depth)/(2*depth);
  const angle=Math.asin(radius/sphere);
  const at=(i,j)=>{
    const a=2*Math.PI*i/n,b=mix(angle,.16,j/rows);
    const r=sphere*Math.sin(b);
    return [r*Math.sin(a),h-.51-sphere*(1-Math.cos(b)),r*Math.cos(a)];
  };
  const copper = (...points) => quad(g,'bronze',...points,points.map(([x,,z])=>[x/5.6,z/5.6]));
  for (let i=0;i<n;i++) {
    for (let j=0;j<rows;j++) {
      const corners=[at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1)];
      const rim=corners.flatMap((p,k)=>[p,blend(p,corners[(k+1)%4],.5)]);
      const centre=blend(rim[1],rim[5],.5);
      const scale = 1 - .095 / sphere;
      const recess = ([x,y,z]) => [x*scale, y-(y-(h-.51-sphere))*(1-scale), z*scale];
      const light=rim.map(p=>recess(blend(centre,p,
        Math.min(.7,(fine ? .74:1.04)/Math.hypot(...p.map((v,k)=>v-centre[k]))))));
      for (let k=0;k<8;k++) {
        const next=(k+1)%8;
        copper(rim[k],rim[next],light[next],light[k]);
        triangle(g,'glass',light[k],light[next],recess(centre));
      }
    }
    const cap=k=>[3.14*Math.sin(k*2*Math.PI/n),h-.31,3.14*Math.cos(k*2*Math.PI/n)];
    copper(at(i,rows),at(i+1,rows),cap(i+1),cap(i));
    triangle(g,'glass',cap(i),cap(i+1),[0,h,0]);
  }
}

export function arena(g,{parts},{heightM:h},tier=0) {
  const [dome,,lake,chapel,stage,...garden]=parts;
  storey(g,dome,'concrete',-.4,8,({width,panel})=>{
    if (width<1.6) return false;
    panel('glass',0,.19,width,6.42,.057);
    bays(width,Math.ceil(width/7.9),(u,pitch)=>{
      const x=u-pitch/2;
      panel('concrete',x+.49,.18,.98,7.44,.19);
      panel('concrete',x+.7,5.83,1.4,1.89,.216);
      if (tier<2) {
        panel('bronze',u+.34,.23,.17,6.22,.13);
        panel('concrete',u,3.76,pitch,.34,.23);
      }
    });
    panel('concrete',0,6.51,width,.67,.26);
    return true;
  });
  cupola(g,h,tier);

  // The park boundary is not a support polygon. Seat each accessory
  // inside its own mapped chapel, band shell, pool or planting bed.
  const cy=chapel.at[1];
  storey(g,chapel,'concrete',cy,cy+6.7,({edge,panel,width})=>{
    if (width<2) return false;
    if (edge.dx>.9) panel('glass',0,cy+.18,1.66,3.14,.11);
    else bays(width,Math.ceil(width/5),u=>panel('glass',u,cy+2.47,.76,2.38,.078));
    return true;
  },'tile');
  hip(g,-86.42,-89.25,6.58,15.38,cy+6.7,2.3);
  const bell={rings:[[[-85.63,-88.93],[-85.63,-86.58],[-83.28,-86.58],[-83.28,-88.93]]]};
  prism(g,'concrete',bell.rings,cy+6.7,cy+9.6);
  hip(g,-84.455,-87.755,2.35,2.35,cy+9.6,1.23,.04);
  const sy=stage.at[1];
  prism(g,'concrete',stage.rings,sy-.12,sy+.42);
  for (const edge of facades(stage)) {
    const [a,b]=[-.5,.5].map(s=>{const [x,z]=edge.at(s*edge.w);return [x,sy+.42,z]});
    triangle(g,'concrete',a,b,[62,sy+2.98,-96.8]);
  }
  for (const [i,part] of [lake,...garden].entries()) {
    const [x,y,z]=part.at,water=i<5,level=y+(i===0 ? .01:water ? .18:.21);
    prism(g,water?'glass':'bronze',part.rings,y-.12,level);
    for (const edge of facades(part)) {
      if (edge.w<1.28) continue;
      edge.box(g,water?'concrete':'bronze',0,level,-.16,edge.w-.86,.25,.29);
    }
    if (i>0 && water) turned(g,'concrete',x,level,z,[[0,.26],[.22,.23],[.48,.57],[.52,0]],tier===2?6:12);
  }
}

// The terrace wall, the three surviving returns and the opposite
// retaining wall have separate footprints. Keep the centre open.
export function palace(g,x,y,z,height,tier) {
  const lip=(wall,u,v,w)=>{
    wall.panel('granite',u,v-.18,w+.32,.19,.23);
    wall.panel('granite',u,v+1.49,w+.32,.21,.23);
    if (!tier) for (const s of [-1,1]) wall.panel('granite',u+s*(w+.15)/2,v,.15,1.49,.18);
    wall.panel('dark',u,v,w,1.49,.058);
  };
  const chimney=x-1.55;
  storey(g,block(chimney,z,1.05,5.2),'granite',y,y+7.61,wall=>{
    if (wall.edge.dz<.9) return false;
    const {at,panel}=wall;
    for (const u of [-1.57,-.52]) lip(wall,u,y+1.7,.64);
    panel('dark',1.04,y+.2,1.41,2.52,.06);
    const spring=y+2.72;
    triangle(g,'dark',at(.335,spring,.22),at(1.745,spring,.22),at(1.04,spring+.81,.22));
    for (const sign of [-1,1]) {
      panel('granite',1.04+sign*.82,y+.2,.23,2.52,.21);
      const a=at(1.04,spring+.81,.07),b=at(1.04+sign*.935,spring-.08,.07);
      const c=at(1.04+sign*.935,spring+.23,.07),d=at(1.04,spring+1.12,.07);
      quad(g,'granite',...(sign>0?[a,b,c,d]:[b,a,d,c]));
    }
    lip(wall,-.41,y+4.91,1.08);
    return true;
  });
  const stack=block(chimney,z-.39,1.05,1.56);
  prism(g,'granite',stack.rings,y+7.61,y+height-.43);
  prism(g,'granite',block(chimney,z-.39,1.05,1.89).rings,y+height-.43,y+height);
  for (const [cx,cz,w,d,h] of [[x+.65,z-1.62,4.7,1,7.92],[x+1.35,z+1.62,5.1,.85,4.21]]) {
    storey(g,block(cx,cz,w,d),'granite',y,y+h,wall=>{
      if (wall.edge.dx>-.9) return false;
      lip(wall,-1.02,y+1.48,.9);
      if (h>5) for (const u of [-1.02,.37]) lip(wall,u,y+4.86,.94);
      return true;
    });
    bays(w-1,5,(u,pitch,i)=>{
      const rise=[.68,.37,.45,.22,.59][i];
      prism(g,'granite',block(cx+u+.48,cz,pitch,d).rings,y+h,y+h+rise);
      if (tier<2 && i%2===0) prism(g,'granite',block(cx+u+.45,cz,pitch*.68,d*.86).rings,y+h+rise,y+h+rise+.24);
    });
  }
}

export function sentry(g,x,z,base,tier) {
  const ring=Array.from({length:8},(_,i)=>[x+1.28*Math.sin(i*Math.PI/4),z+1.28*Math.cos(i*Math.PI/4)]);
  storey(g,{rings:[ring]},'granite',base-.39,base+2.48,({panel})=>{
    panel('bronze',0,base+1.08,.29,.8,.08);
    return true;
  },'granite',()=>.09,.74);
  turned(g,'granite',x,base+2.48,z,tier===2?[[0,1.28],[1.14,0]]:
    [[0,1.28],[.43,1.13],[.93,.62],[1.14,0]],8);
}

// Build a short parapet directly on the sloping top face. The corners
// interpolate the same two section heights as the supporting wall.
export function parapet(g,a,b,c,d,start,end,rise,extent=1) {
  const side=(p,q,t)=>blend(blend(a,b,t),blend(p,q,t),extent);
  const floor=[blend(a,b,start),blend(a,b,end),side(d,c,end),side(d,c,start)];
  const cap=floor.map(([x,y,z])=>[x,y+rise,z]);
  quad(g,'granite',...cap);
  for (let i=0;i<4;i++) {
    const j=(i+1)%4;
    quad(g,'granite',floor[i],floor[j],cap[j],cap[i]);
  }
}
