import { block } from './survey-fronts.js';
import { masonry, bay, pane } from './frontages.js';
import { crossAt } from './parish-fronts.js';
import { roof, walls, box, seatedWalls } from './w346-coast.js';

const stone = 'basalt';
const historic = ['white',stone,'dark','tile'];
const modern = ['white',stone,'dark','accent'];

export const publicSites = {
  'aerogare-civil-das-lajes': [terminal,modern,{}, { accent:0x326895,dark:0x294351 }],
  'hospicio-da-princesa-dona-maria-amelia': [hospice,historic,{}, { basalt:0x857867,white:0xfff2d2,dark:0x592c31 }],
  'igreja-de-sao-martinho-funchal': [martinho,historic,{}, { basalt:0x918b80,dark:0x553b2d }],
  'pacos-do-concelho-de-velas': [velas,historic,{}, { dark:0x992d2c }],
  'sociedade-amor-da-patria': [theatre,modern,{}, { accent:0xcfbb95,dark:0x314147 }],
  'octant-ponta-delgada': [marina,modern,{}, { accent:0x528994,dark:0x243b43 }],
};

// A rectangular roof seated on the surveyed slab. The ridge follows
// the longer side, with the same four hips at every viewing distance.
export function hip(batch,l,r,b,f,y,h,material='tile') {
  const face = batch.face({at:(x,v,t)=>[x,v,-t]});
  const a=[l,y,f], u=[r,y,f], c=[r,y,b], d=[l,y,b];
  const x=(l+r)/2, z=(f+b)/2;
  if (r-l>f-b) {
    const p=[l+(f-b)*.42,h,z], q=[r-(f-b)*.42,h,z];
    face.quad(material,a,u,q,p);
    face.quad(material,c,d,p,q);
    face.triangle(material,u,c,q);
    face.triangle(material,d,a,p);
  } else {
    const p=[x,h,f-(r-l)*.42], q=[x,h,b+(r-l)*.42];
    face.quad(material,u,c,q,p);
    face.quad(material,d,a,p,q);
    face.triangle(material,a,u,p);
    face.triangle(material,c,d,q);
  }
}

// Front and back pediments close the same pitched planes. Sink the
// foot of the cross into the ridge so both arms remain supported.
export function gable(batch,w,back,front,y,h,trim,frontCross=false,oculus=false) {
  const face = batch.face({at:(x,v,t)=>[x,v,front+t]});
  const d=front-back;
  for (const [a,b,p,q] of [[-w,0,y,h],[0,w,h,y]]) {
    face.quad(trim,[a,p],[b,q],[b,q+.24],[a,p+.24]);
    face.quad('tile',[a,p+.24],[b,q+.24],[b,q+.24,d],[a,p+.24,d]);
  }
  if (frontCross) {
    const centre=y+(h-y)*.51;
    const rows=[
      [y,centre-1.42,0],
      [centre-1.42,centre-.13,.14],
      [centre-.13,centre+.13,.82],
      [centre+.13,centre+1.23,.14],
      [centre+1.23,h,0],
    ];
    const width=v=>w*(h-v)/(h-y);
    for (const [low,high,arm] of rows) {
      if (!arm) {
        if (high===h) face.triangle('white',[-width(low),low],[width(low),low],[0,h]);
        else face.quad('white',[-width(low),low],[width(low),low],[width(high),high],[-width(high),high]);
        continue;
      }
      face.quad('white',[-width(low),low],[-arm,low],[-arm,high],[-width(high),high]);
      face.quad('white',[arm,low],[width(low),low],[width(high),high],[arm,high]);
      face.rect(trim,-arm,arm,low,high);
    }
  } else if (oculus) {
    // Ember R71: recess the tympanum behind a stone-framed round light.
    const depth=.06, face2=face;
    face2.triangle('white',[-w,y,depth],[w,y,depth],[0,h,depth]);
    const cy=y+(h-y)*.43, inner=.40, outer=.60, seg=16, z=.02;
    for(let j=0;j<seg;j++){
      const a=j*Math.PI*2/seg, b=(j+1)*Math.PI*2/seg;
      face.quad(trim,[inner*Math.cos(a),cy+inner*Math.sin(a),z],
        [outer*Math.cos(a),cy+outer*Math.sin(a),z],
        [outer*Math.cos(b),cy+outer*Math.sin(b),z],
        [inner*Math.cos(b),cy+inner*Math.sin(b),z]);
      face.triangle('dark',[0,cy,z-.002],
        [inner*Math.cos(a),cy+inner*Math.sin(a),z-.002],
        [inner*Math.cos(b),cy+inner*Math.sin(b),z-.002]);
    }
    face.rect(trim,-.16,.16,cy+outer,cy+outer+.18,z);
    face.rect(trim,-outer-.08,outer+.08,cy-outer-.14,cy-outer,z);
  } else face.triangle('white',[-w,y],[w,y],[0,h]);
  face.triangle('white',[w,y,d],[-w,y,d],[0,h,d]);
  face.quad(trim,[w,y,d],[0,h,d],[0,h+.24,d],[w,y+.24,d]);
  face.quad(trim,[0,h,d],[-w,y,d],[-w,y+.24,d],[0,h+.24,d]);
  face.quad(trim,[-w,y,d],[-w,y],[-w,y+.24],[-w,y+.24,d]);
  face.quad(trim,[w,y],[w,y,d],[w,y+.24,d],[w,y+.24]);
  if (!frontCross) crossAt(face,stone,0,h+.12,.88);
}

export function windows(f,l,r,y,h,n,tier,doors=[],arched=false,trim=stone) {
  for (let j=0;j<n;j++) {
    const u=l+(r-l)*j/n, v=l+(r-l)*(j+1)/n;
    bay(f,{wall:'white',stone:trim},u,v,y,h,doors.includes(j),!tier,!tier,arched && tier!==2);
  }
}

function glazing(f,w,y,h,n,tier,depth) {
  for (let j=0;j<n;j++) {
    const l=w*(2*j/n-1), r=w*(2*(j+1)/n-1);
    const jamb=Math.min(.32,(r-l)*.15);
    f.rect('white',l,l+jamb,y,h);
    f.rect('white',r-jamb,r,y,h);
    pane(f,l+jamb,r-jamb,y,h,tier ? 0 : depth,stone,false,false);
  }
}

function terminal(g,layout,entry,tier) {
  const batch=masonry(g);
  roof(batch,layout.parts.main.rings,()=>8,'accent');
  seatedWalls(batch,layout,entry,-4.25,6.42,(f,i,w,a,b,hole,plinth)=>{
    const hall=i===16 || i===30 || i===28 || i===20;
    const arrivals=i===16 || i===20;
    plinth(stone,.48);
    if (!tier) {
      // Panelled fascia under the blue barrel vault, with pale
      // expansion joints breaking the long accent band. The two
      // arrivals fronts carry a finer panel rhythm.
      const segs = Math.max(1, Math.ceil(2*w/(arrivals ? 5.5 : 11)));
      for (let j=0;j<segs;j++) {
        const a=-w+2*w*j/segs, b=-w+2*w*(j+1)/segs;
        f.rect('accent',a,b-(j<segs-1?.12:0),7.36,8);
        if (j<segs-1) f.rect('white',b-.12,b,7.36,8);
      }
    } else f.rect('accent',-w,w,7.36,8);
    if (w<3 || (!hall && tier===2)) return f.rect('white',-w,w,.48,7.36);
    const n=tier===2 ? 2 : Math.ceil(w/2.5);
    if (hall) {
      // Recessed arrivals frontage below the pale canopy fascia.
      if (arrivals) {
        glazing(f,w,.48,3.8,n,tier,.86);
        if (!tier) {
          // Volcanic-stone portal framing the central entrance bay.
          const step=2*w/n, jamb=Math.min(.32,step*.15);
          const central=(n%2 ? .5 : 1)*step;
          const outer=central-.32-.02, inner=outer-.34;
          for (const s of [-1,1]) {
            const x0=Math.min(s*outer,s*inner), x1=Math.max(s*outer,s*inner);
            f.rect(stone,x0,x1,.48,3.05);
          }
          if (n%2===0) {
            for (const s of [-1,1]) {
              const x0=Math.min(s*inner,s*.32), x1=Math.max(s*inner,s*.32);
              f.rect(stone,x0,x1,3.05,3.32);
            }
          } else f.rect(stone,-inner,inner,3.05,3.32);
          for (let j=0;j<n;j++) {
            const l=w*(2*j/n-1), r=w*(2*(j+1)/n-1);
            const dj=Math.min(jamb,(r-l)*.15);
            f.rect('white',l+dj,r-dj,5.92,6.10);
          }
        }
        const l=-w+.22,r=w-.22;
        f.rect('white',-w,l,3.8,4.6);
        f.rect('white',r,w,3.8,4.6);
        f.quad('white',[l,3.8],[r,3.8],[r,4.43,.34],[l,4.43,.34]);
        f.quad('accent',[l,4.43,.34],[r,4.43,.34],[r,4.6],[l,4.6]);
        glazing(f,w,4.6,7.36,n,Math.max(1,tier),.46);
      } else {
        glazing(f,w,.48,7.36,n,tier,.58);
        if (!tier) {
          // Transom bar dividing the tall hall glazing at first-floor level.
          const jamb=Math.min(.32,2*w/n*.15);
          for (let j=0;j<n;j++) {
            const l=w*(2*j/n-1), r=w*(2*(j+1)/n-1);
            f.rect('white',l+jamb,r-jamb,3.90,4.12);
          }
        }
      }
    }
    else {
      if (!tier) {
        // Board-marked concrete panels below the ribbon glazing,
        // divided by a shadowed horizontal joint. The long elevations
        // carry a dressed volcanic-stone sill under the glazing.
        f.rect('white',-w,w,.48,2.02);
        f.rect('dark',-w,w,2.02,2.14);
        const sill = w>12 ? 3.68 : 3.8;
        const segs = Math.max(1, Math.ceil(2*w/11));
        for (let j=0;j<segs;j++) {
          const a=-w+2*w*j/segs, b=-w+2*w*(j+1)/segs;
          f.rect('white',a,b-(j<segs-1?.1:0),2.14,sill);
          if (j<segs-1) f.rect(stone,b-.1,b,2.14,sill);
        }
        if (sill < 3.8) f.rect(stone,-w,w,sill,3.8);
      } else f.rect('white',-w,w,.48,3.8);
      glazing(f,w,3.8,6.42,n,tier,.17);
      f.rect('white',-w,w,6.42,7.36);
    }
  });
  // Blue barrel vault over the central hall. The fan ends share every
  // roof sample and stop short of the narrow return beside the entrance.
  const f=batch.face({at:(x,y,t)=>[x,y,46+t]});
  const count=[24,12,6][tier], depth=53;
  const point=(j,d)=>[-28+45*j/count,8+(entry.heightM-8)*Math.sin(Math.PI*j/count),d];
  for (let j=0;j<count;j++) {
    f.quad('accent',point(j,0),point(j+1,0),point(j+1,depth),point(j,depth));
    const glazing=j%(tier ? 3 : 4)===0 ? 'white' : 'dark';
    f.triangle(glazing,[-5.5,8],point(j+1,0),point(j,0));
    f.triangle(glazing,[-5.5,8,depth],point(j,depth),point(j+1,depth));
  }
  box(batch,26,65,35,42,8,9.12,'white');
  batch.finish();
}

function hospice(g,layout,entry,tier) {
  const batch=masonry(g);
  roof(batch,layout.parts.main.rings,()=>12,'tile');
  seatedWalls(batch,layout,entry,-3,.58,(f,i,w,a,b,hole,plinth)=>{
    plinth(stone,.58);
    if (!tier) {
      // Ember R54: ashlar-segmented eave course closing every elevation,
      // partitioned in place on the surveyed plane. Ember R60: finer
      // 2.6 m ashlar blocks on the same course.
      const segs=Math.max(1,Math.ceil(2*w/2.6));
      for(let j=0;j<segs;j++){
        const l=-w+2*w*j/segs, r=l+2*w/segs, e=j<segs-1?r-.1:r;
        f.rect(stone,l,e,11.51,12);
        if(j<segs-1) f.rect('white',r-.1,r,11.51,12);
      }
    } else f.rect(stone,-w,w,11.51,12);
    // Two collinear survey edges form one central chapel opening.
    if (i===10 || i===11) return;
    if (w<2 || (tier===2 && i!==8 && i!==13)) return f.rect('white',-w,w,.58,11.51);
    const n=Math.max(1,Math.round(w/2));
    if (!tier && w>2.5) {
      // Ember R54: coursed corner pilasters (stone blocks with pale
      // joints running through the string course) inset the window
      // rows, and the string course itself is ashlar-segmented.
      const pilaster=(x0,x1)=>{
        let foot=.58;
        // Ember R60: two extra coursed joints divide the corner
        // pilaster shafts into shorter ashlar blocks.
        for(const level of [2.42,3.34,4.26,6.04,7.9,8.82,9.74]){
          f.rect(stone,x0,x1,foot,level);
          f.rect('white',x0,x1,level,level+.16);
          foot=level+.16;
        }
        f.rect(stone,x0,x1,foot,11.51);
      };
      pilaster(-w,-w+.34); pilaster(w-.34,w);
      windows(f,-w+.34,w-.34,.58,5.7,n,tier);
      if(i===8 || i===9 || i===12 || i===13) {
        const a=-w+.34,b=w-.34;
        f.quad(stone,[a,5.7],[b,5.7],[b,5.92,.17],[a,5.92,.17]);
        f.quad('white',[a,5.92,.17],[b,5.92,.17],[b,6.04],[a,6.04]);
      } else {
        // Ember R60: finer 2.1 m ashlar blocks on the string course.
        const segs=Math.max(1,Math.ceil(2*w/2.1));
        for(let j=0;j<segs;j++){
          const a=-w+.34+2*(w-.34)*j/segs, b=a+2*(w-.34)/segs, e=j<segs-1?b-.1:b;
          f.rect(stone,a,e,5.7,6.04);
          if(j<segs-1) f.rect('white',b-.1,b,5.7,6.04);
        }
      }
      windows(f,-w+.34,w-.34,6.04,11.51,2*n,tier);
      return;
    }
    windows(f,-w,w,.58,5.7,n,tier);
    if(i===8 || i===9 || i===12 || i===13) {
      const a=-w+.3,b=w-.3;
      f.rect(stone,-w,a,5.7,6.04);
      f.rect(stone,b,w,5.7,6.04);
      f.quad(stone,[a,5.7],[b,5.7],[b,5.92,.17],[a,5.92,.17]);
      f.quad('white',[a,5.92,.17],[b,5.92,.17],[b,6.04],[a,6.04]);
    } else f.rect(stone,-w,w,5.7,6.04);
    windows(f,-w,w,6.04,11.51,2*n,tier);
  });
  const ring=layout.parts.main.rings[0];
  const f=batch.face({at:(x,y,t)=>{
    x+=ring[11][0];
    const [a,b]=x<ring[11][0] ? [ring[10],ring[11]] : [ring[11],ring[12]];
    return [x,y,a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0])+t];
  },split:true});
  const left=ring[10][0]-ring[11][0],right=ring[12][0]-ring[11][0],jamb=.44;
  for(const [a,b] of [[left,left+jamb],[right-jamb,right]]) {
    f.rect(stone,a,b,.58,5.78);
    f.rect('white',a,b,5.78,6.02);
    f.rect(stone,a,b,6.02,11.51);
  }
  windows(f,left+jamb,right-jamb,.58,5.7,1,tier,[0],true);
  if (!tier) {
    // Ember R54: the chapel string course is segmented in place.
    const a=left+jamb,b=right-jamb,segs=3;
    for(let j=0;j<segs;j++){
      const l=a+(b-a)*j/segs, r=l+(b-a)/segs, e=j<segs-1?r-.1:r;
      f.rect(stone,l,e,5.7,6.04);
      if(j<segs-1) f.rect('white',r-.1,r,5.7,6.04);
    }
  } else f.rect(stone,left+jamb,right-jamb,5.7,6.04);
  windows(f,left+jamb,right-jamb,6.04,11.51,1,tier,[],true);
  for (const l of [-26.7,19.3]) hip(batch,l,l+7.5,-9.6,9.6,12,15.2);
  for (const l of [-19.2,3.98]) hip(batch,l,l+15.2,-8.6,8.1,12,14.4);
  box(batch,-3.98,3.98,10.8,19.3,12,14.6,'white');
  gable(batch,3.98,-8.5,10.8,14.6,entry.heightM-1,stone,false,!tier);
  if (!tier) {
    // Ember S1 R81: four limewashed chimney stacks with basalt caps rise
    // from the hipped wing ridges against the skyline.
    for (const [x,z,ridge] of [[-22.95,3.4,15.2],[23.05,3.2,15.2],
      [-11.6,.8,14.4],[11.58,.8,14.4]]) {
      const base=ridge-.45, top=ridge+1.05;
      box(batch,x-.3,x+.3,z+.3,.6,base,top,'white');
      box(batch,x-.42,x+.42,z+.4,.8,top,top+.14,stone);
    }
  }
  batch.finish();
}

function martinho(g,layout,entry,tier) {
  const batch=masonry(g);
  roof(batch,layout.parts.main.rings,()=>7.5,'tile');
  seatedWalls(batch,layout,entry,-1,4.7,(f,i,w,a,b,hole,plinth)=>{
    plinth(stone,.3);
    if (!tier) {
      // Ashlar-segmented eave course with pale joints at street level.
      const segs=Math.max(2,Math.ceil(2*w/3));
      for(let j=0;j<segs;j++){
        const l=-w+2*w*j/segs, r=l+2*w/segs, e=j<segs-1?r-.1:r;
        f.rect(stone,l,e,7.21,7.5);
        if(j<segs-1) f.rect('white',r-.1,r,7.21,7.5);
      }
    } else f.rect(stone,-w,w,7.21,7.5);
    if (i===11) {
      // Three portals, each aligned with a round-headed upper light.
      for (let j=0;j<3;j++) {
        const l=-w+2*w*j/3,r=l+2*w/3,d=Math.min(.38,(r-l)*.11);
        if (!tier) {
          // Ember R54: coursed portal jambs with pale lime joints,
          // partitioned in place on the surveyed plane.
          for (const [a,b] of [[l,l+d],[r-d,r]]) {
            let foot=.3;
            for(const level of [2.6,4.9]){
              f.rect(stone,a,b,foot,level);
              f.rect('white',a,b,level,level+.18);
              foot=level+.18;
            }
            f.rect(stone,a,b,foot,7.21);
          }
        } else {
          f.rect(stone,l,l+d,.3,7.21);
          f.rect(stone,r-d,r,.3,7.21);
        }
        windows(f,l+d,r-d,.3,3.98,1,tier,[0],true);
        if (!tier) {
          // Ember R54: the portal string bands are segmented in place,
          // following the existing sloped quads.
          const a=l+d,b=r-d,segs=3;
          for(let s=0;s<segs;s++){
            const x0=a+(b-a)*s/segs, x1=x0+(b-a)/segs, e=s<segs-1?x1-.09:x1;
            f.quad(stone,[x0,3.98],[e,3.98],[e,4.11,.2],[x0,4.11,.2]);
            f.quad('white',[x0,4.11,.2],[e,4.11,.2],[e,4.21],[x0,4.21]);
            if(s<segs-1){
              f.quad('dark',[x1-.09,3.98],[x1,3.98],[x1,4.11,.2],[x1-.09,4.11,.2]);
              f.quad('dark',[x1-.09,4.11,.2],[x1,4.11,.2],[x1,4.21],[x1-.09,4.21]);
            }
          }
        } else {
          f.quad(stone,[l+d,3.98],[r-d,3.98],[r-d,4.11,.20],[l+d,4.11,.20]);
          f.quad('white',[l+d,4.11,.20],[r-d,4.11,.20],[r-d,4.21],[l+d,4.21]);
        }
        windows(f,l+d,r-d,4.21,7.21,1,tier,[],true);
      }
    } else if (w>3 && tier<2) {
      // Near tier: a denser rhythm of round-headed side lights at
      // street level (4.8 m pitch in place of 6 m).
      const n = tier===0 ? Math.ceil(w/2.8) + (w>10 ? 1 : 0) : Math.ceil(w/3);
      if (!tier) {
        // Ember R54: a segmented stone plinth band carries the side
        // lights, partitioned in place on the surveyed plane.
        const segs=Math.max(1,Math.ceil(2*w/3));
        for(let j=0;j<segs;j++){
          const a=-w+2*w*j/segs, b=a+2*w/segs, e=j<segs-1?b-.1:b;
          f.rect(stone,a,e,.3,.86);
          if(j<segs-1) f.rect('white',b-.1,b,.3,.86);
        }
        windows(f,-w,w,.86,7.21,n,tier,[],true);
      } else windows(f,-w,w,.3,7.21,n,tier,[],true);
    }
    else f.rect('white',-w,w,.3,7.21);
  });
  gable(batch,8.2,-30.45,29.119,7.5,entry.heightM-1,stone,false,!tier);
  for (const l of [-13.65,8.2]) for (const z of [.74,17.78])
    hip(batch,l,l+5.45,z,z+10.18,7.5,8.87);
  batch.finish();
}

function velas(g,layout,entry,tier) {
  const batch=masonry(g);
  roof(batch,layout.parts.main.rings,()=>8.64,'tile');
  // Ember R53 second pass (near tier): ashlar-segment the existing eave
  // and floor bands with pale joints, on the surveyed plane.
  const segBand=(f,w,y0,y1)=>{
    const segs=Math.max(1,Math.ceil(2*w/3.8));
    for(let j=0;j<segs;j++){
      const l=-w+2*w*j/segs, r=l+2*w/segs, e=j<segs-1?r-.1:r;
      f.rect(stone,l,e,y0,y1);
      if(j<segs-1) f.rect('white',r-.1,r,y0,y1);
    }
  };
  seatedWalls(batch,layout,entry,-2.3,4.04,(f,i,w,a,b,hole,plinth)=>{
    plinth(stone,.67);
    const q = !tier && i===0 && !hole ? .52 : 0, ww = w-q;
    if (q) {
      // Ember R71: alternating basalt quoins clasp both ends of the
      // street front below the eave course.
      const courses=13, course=(8.18-.67)/courses;
      for (const sign of [-1,1]) {
        for (let c=0;c<courses;c++) {
          const y0=.67+course*c, y1=.67+course*(c+1), long=c%2===0;
          const a=sign<0 ? -w : w-q, b=sign<0 ? -w+q : w;
          const len=long ? q : q*.55, sb=sign<0 ? a+len : b-len;
          if (sign<0) {
            f.rect(stone,a,sb,y0,y1);
            if (sb<b) f.rect('white',sb,b,y0,y1);
          } else {
            f.rect(stone,sb,b,y0,y1);
            if (a<sb) f.rect('white',a,sb,y0,y1);
          }
        }
      }
    }
    if(!tier) segBand(f,w,8.18,8.64); else f.rect(stone,-w,w,8.18,8.64);
    if (hole || (tier===2 && i!==0)) return f.rect('white',-w,w,.67,8.18);
    const n=i===0 ? 9 : Math.ceil(w/2.5);
    if(i===0) {
      for(let j=0;j<n;j++) {
        const l=ww*(2*j/n-1),r=ww*(2*(j+1)/n-1);
        const edge=j===4 ? .28 : 0;
        if(edge) {
          f.rect(stone,l,l+edge,.67,4.04);
          f.rect(stone,r-edge,r,.67,4.04);
        }
        windows(f,l+edge,r-edge,.67,4.04,1,tier,j===4 ? [0] : [],j===4);
      }
    } else windows(f,-w,w,.67,4.04,n,tier);
    if(!tier) {
      if (q) {
        const segs=Math.max(1,Math.ceil(2*ww/3.8));
        for(let j=0;j<segs;j++){
          const l=-ww+2*ww*j/segs, r=l+2*ww/segs, e=j<segs-1?r-.1:r;
          f.rect(stone,l,e,4.04,4.36);
          if(j<segs-1) f.rect('white',r-.1,r,4.04,4.36);
        }
      } else segBand(f,w,4.04,4.36);
    } else f.rect(stone,-w,w,4.04,4.36);
    if (i!==0) return windows(f,-w,w,4.36,8.18,!tier?Math.ceil(w/2.05):n,tier);
    if (q) {
      // Ember R71: a stone pedimented civic frontispiece with a round
      // basalt medallion and finial crowns the central entrance bay.
      const half=2.35, y0=8.64, yBase=y0+.22, apex=y0+1.55, thick=.24, halfT=half-.12;
      const segs=5;
      for(let j=0;j<segs;j++){
        const l=-half+2*half*j/segs, r=-half+2*half*(j+1)/segs, e=j<segs-1?r-.08:r;
        f.rect(stone,l,e,y0,yBase);
        if(j<segs-1) f.rect('white',r-.08,r,y0,yBase);
      }
      f.triangle('white',[-halfT,yBase,.04],[halfT,yBase,.04],[0,apex,.04]);
      f.quad(stone,[-half,yBase],[0,apex],[0,apex-thick],[-half+thick,yBase]);
      f.quad(stone,[0,apex],[half,yBase],[half-thick,yBase],[0,apex-thick]);
      const cy=yBase+(apex-yBase)*.36, rad=.34, seg=10;
      for(let j=0;j<seg;j++){
        const a=j*Math.PI*2/seg, b=(j+1)*Math.PI*2/seg;
        f.triangle(stone,[0,cy,.02],[rad*Math.cos(a),cy+rad*Math.sin(a),.02],
          [rad*Math.cos(b),cy+rad*Math.sin(b),.02]);
      }
      f.rect(stone,-.16,.16,apex,apex+.22);
      f.triangle(stone,[-.16,apex+.22,0],[.16,apex+.22,0],[0,apex+.5,0]);
    }
    // Recessed red balcony doors with rails on the outer face.
    for (let j=0;j<n;j++) {
      const l=ww*(2*j/n-1), r=ww*(2*(j+1)/n-1);
      const u=l+.74, v=r-.74;
      f.rect('white',l,u,4.36,8.18);
      f.rect('white',v,r,4.36,8.18);
      f.quad(stone,[u,4.36],[v,4.36],[v,4.36,.3],[u,4.36,.3]);
      f.quad(stone,[u,7.26,.3],[v,7.26,.3],[v,7.26],[u,7.26]);
      for (const [x,p,q] of [[u,0,.3],[v,.3,0]])
        f.quad('dark',[x,4.36,p],[x,4.36,q],[x,7.26,q],[x,7.26,p]);
      f.rect('dark',u,v,4.36,7.26,.3);
      f.quad(stone,[u,7.26],[v,7.26],[v-.11,7.56,.14],[u+.11,7.56,.14]);
      f.triangle(stone,[u,7.26],[u+.11,7.56,.14],[u,7.56]);
      f.triangle(stone,[v,7.26],[v,7.56],[v-.11,7.56,.14]);
      f.rect('white',u,v,7.56,8.18);
      f.rect('dark',u,v,5.25,5.38);
      if (tier<2) for (let k=0;k<(tier===0?12:8);k++) {
        const x=u+(v-u)*(k+.5)/(tier===0?12:8);
        f.rect('dark',x-.041,x+.041,4.36,5.25);
      }
    }
  });
  hip(batch,-19,13.7,1.8,12.25,8.64,entry.heightM);
  hip(batch,-19,21.5,-10.65,-4.55,8.64,10.75);
  hip(batch,-19,-8.8,-4.55,1.8,8.64,10.73);
  hip(batch,4.4,13.7,-4.55,1.8,8.64,10.73);
  batch.finish();
}

function theatre(g,layout,entry,tier) {
  const batch=masonry(g);
  roof(batch,layout.parts.main.rings,()=>16.7,stone);
  seatedWalls(batch,layout,entry,-2,3.8,(f,i,w,a,b,hole,plinth)=>{
    plinth(stone,.35);
    if (!tier) {
      // Segmented crown band with pale joints over the theatre walls.
      const segs = Math.max(1, Math.ceil(2*w/6));
      for (let j=0;j<segs;j++) {
        const a=-w+2*w*j/segs, b=-w+2*w*(j+1)/segs;
        f.rect('accent',a,b-(j<segs-1?.12:0),15.92,16.7);
        if (j<segs-1) f.rect('white',b-.12,b,15.92,16.7);
      }
    } else f.rect('accent',-w,w,15.92,16.7);
    if (i!==0) {
      if (w<3 || tier===2) return f.rect('white',-w,w,.35,15.92);
      if (!tier) {
        // Side elevations: segmented stone pilasters between the
        // window bays and a three-band string course at the old
        // floor line, all partitioned into the surveyed plane.
        const n = Math.ceil(w/3.3), rows = [[.35,6.2],[6.5,15.92]];
        for (let j=0;j<=n;j++) {
          const x=-w+2*w*j/n, a=Math.max(-w,x-.17), b=Math.min(w,x+.17);
          for (const [y,h] of rows) {
            f.rect(stone,a,b,y,y+.85);
            f.rect('white',a,b,y+.85,h-.6);
            f.rect(stone,a,b,h-.6,h);
          }
        }
        for (const [y,h] of rows) {
          for (let j=0;j<n;j++) {
            const a=-w+2*w*j/n+.17, b=-w+2*w*(j+1)/n-.17;
            windows(f,a,b,y,h,1,tier);
          }
        }
        f.rect(stone,-w,w,6.2,6.32);
        f.rect('dark',-w,w,6.32,6.41);
        f.rect(stone,-w,w,6.41,6.5);
      } else for (const [y,h] of [[.35,6.32],[6.32,15.92]])
        windows(f,-w,w,y,h,Math.ceil(w/3.3),tier);
      return;
    }
    for (const [l,r] of [[-w,-7],[7,w]]) {
      windows(f,l,r,.35,6.3,3,tier);
      if (!tier) {
        f.rect(stone,l,r,6.3,6.36);
        f.rect('dark',l,r,6.36,6.41);
        f.rect('accent',l,r,6.41,6.46);
      } else f.rect('accent',l,r,6.3,6.46);
      const n=[6,4,2][tier];
      for (let j=0;j<n;j++) {
        const a=l+(r-l)*j/n,b=l+(r-l)*(j+1)/n,x=(a+b)/2;
        const p=Math.min(.46,(b-a)*.24);
        const u=x-p,v=x+p,y=6.46,h=6.9,m=(y+h)/2;
        f.rect('white',a,u,y,h);
        f.rect('white',v,b,y,h);
        f.triangle('white',[u,y],[x,y],[u,m]);
        f.triangle('white',[x,y],[v,y],[v,m]);
        f.triangle('white',[u,m],[x,h],[u,h]);
        f.triangle('white',[v,m],[v,h],[x,h]);
        f.quad('accent',[u,m],[x,y],[v,m],[x,h]);
      }
      windows(f,l,r,6.9,15.92,3,tier,[],true);
    }
    if (!tier) {
      // Near tier: white stone parapet coping over the street wings and
      // a dressed attic above the central box, with corner and flanking
      // pilasters, a dentil course, a round medallion and a pediment.
      f.rect('white',-w,w,16.7,16.95);
      const attic=batch.face({at:(u,y,t)=>[u,y,21.23+t]});
      for (const [a,b] of [[-5.3,-4.92],[8.22,8.6],[.45,.76],[2.56,2.87]]) {
        attic.rect('white',a-.05,b+.05,16.95,17.14);
        attic.rect('white',a,b,17.14,18.35);
        attic.rect('white',a-.05,b+.05,18.35,18.55);
      }
      attic.rect('white',-5.3,8.6,18.58,18.75);
      const dentils=14, span=12.8, pitch=span/dentils;
      for (let j=0;j<dentils;j++) {
        const a=-4.75+j*pitch, b=a+pitch*.58;
        attic.rect('white',a,b,18.38,18.54);
      }
      const cx=1.66, cy=17.55, ro=.56, ri=.40, seg=16;
      for (let j=0;j<seg;j++) {
        const t0=j*Math.PI*2/seg, t1=(j+1)*Math.PI*2/seg;
        const ox=cx+ro*Math.cos(t0), oy=cy+ro*Math.sin(t0);
        const ux=cx+ro*Math.cos(t1), uy=cy+ro*Math.sin(t1);
        const ix=cx+ri*Math.cos(t1), iy=cy+ri*Math.sin(t1);
        const vx=cx+ri*Math.cos(t0), vy=cy+ri*Math.sin(t0);
        attic.quad('white',[ox,oy],[ux,uy],[ix,iy],[vx,vy]);
        attic.triangle('dark',[cx,cy],[vx,vy],[ix,iy]);
      }
      const xL=-4.42, xR=7.54, baseY=18.95, apexY=20.06, px=1.56;
      attic.rect('white',xL,xR,18.75,baseY);
      attic.quad('white',[xL,baseY],[xL+.24,baseY],[px,apexY-.18],[px,apexY]);
      attic.quad('white',[xR-.24,baseY],[xR,baseY],[px,apexY],[px,apexY-.18]);
      attic.triangle('accent',[xL+.24,baseY],[xR-.24,baseY],[px,apexY-.18]);
    }
    // A recessed loggia leaves the whole double stair inside the site.
    const inset=3.3;
    const back=batch.face({at:(u,y,t)=>[1.6665+u,y,21.245-inset+t]});
    for (const x of [-7,7]) {
      const a=x<0 ? 0 : inset, b=inset-a;
      f.quad('accent',[x,.35,a],[x,.35,b],[x,15.92,b],[x,15.92,a]);
    }
    f.quad(stone,[-7,15.92,inset],[7,15.92,inset],[7,15.92],[-7,15.92]);
    const n=[10,5,2][tier];
    for (const sign of [-1,1]) for (let j=0;j<n;j++) {
      const a=sign*(7-5*j/n), b=sign*(7-5*(j+1)/n);
      block(f,stone,Math.min(a,b),Math.max(a,b),.35,.35+2.7*(j+1)/n,inset);
    }
    block(f,stone,-2,2,.35,3.05,inset);
    // The full-width arch spans the landing and both top steps.
    for (const [l,r] of [[-7,-5],[5,7]]) {
      const x=l<0 ? r-.54 : l;
      back.rect('white',l<0 ? l : x+.54,l<0 ? x : r,10,15.92);
      back.rect('white',l<0 ? l : x+.54,l<0 ? x : r,3.05,10);
      back.rect('accent',x,x+.54,3.05,10);
    }
    glazing(back,5,3.05,10,3,tier,.34);
    const segments=[20,10,6][tier];
    const x=k=>-5.54*Math.cos(Math.PI*k/segments);
    const y=k=>10+4.42*Math.sin(Math.PI*k/segments);
    for (let j=0;j<segments;j++) {
      const a=x(j), b=x(j+1), p=y(j), q=y(j+1);
      if (j) back.triangle('dark',[a,10],[b,10],[a,p]);
      if (j+1<segments) back.triangle('dark',[a,p],[b,10],[b,q]);
      back.quad('accent',[a,p],[b,q],[b,q+.27,.14],[a,p+.27,.14]);
      back.quad('white',[a,p+.27,.14],[b,q+.27,.14],[b,15.92],[a,15.92]);
    }
  });
  box(batch,-12,12,8,26,16.7,entry.heightM,'white');
  box(batch,-5.3,8.6,21.2,4.3,16.7,18.75,'accent');
  for (const x of [-4.94,7.54]) box(batch,x,x+.52,20.72,.52,18.74,19.65,'white');
  batch.finish();
}

function marina(g,layout,entry,tier) {
  const batch=masonry(g);
  roof(batch,layout.parts.main.rings,()=>15.84,stone);
  seatedWalls(batch,layout,entry,-.68,3.52,(f,i,w,a,b,hole,plinth)=>{
    plinth(stone,.22);
    const sea=i<=2;
    const count=Math.ceil(w/(tier===2 ? 10 : tier===0 ? 2.05 : 2.25));
    glazing(f,w,.22,3.52,count,tier,.58);
    for (let j=0;j<4;j++) {
      const y=3.52+j*3.08;
      if (!tier) {
        // Near tier: ashlar-segmented white floor bands with basalt
        // joints over the marina-front glazing.
        const segs=Math.max(2,Math.ceil(2*w/7));
        for(let s=0;s<segs;s++){
          const l=-w+2*w*s/segs, r=l+2*w/segs, e=s<segs-1?r-.1:r;
          f.rect('white',l,e,y,y+.36);
          if(s<segs-1) f.rect(stone,r-.1,r,y,y+.36);
        }
      } else f.rect('white',-w,w,y,y+.36);
      if (!sea && tier===2) f.rect(stone,-w,w,y+.36,y+3.08);
      else {
        if (sea && tier!==2 && w>2) {
          // Balcony nosing tapers before the two surveyed corner joints.
          const a=-w+.36,b=w-.36, low=y+.36, top=y+1.12;
          f.rect('white',-w,a,low,top);
          f.rect('white',b,w,low,top);
          f.quad('accent',[a,low],[b,low],[b,top,.26],[a,top,.26]);
          f.quad(stone,[a,top,.26],[b,top,.26],[b,top],[a,top]);
          f.triangle('white',[a,low],[a,top,.26],[a,top]);
          f.triangle('white',[b,low],[b,top],[b,top,.26]);
        } else if (!sea && !tier) {
          // Landward floors: the teal spandrel band split by a shadow
          // groove under the recessed glazing.
          f.rect('accent',-w,w,y+.36,y+.62);
          f.rect('dark',-w,w,y+.62,y+.74);
          f.rect('accent',-w,w,y+.74,y+1.12);
        } else f.rect('accent',-w,w,y+.36,y+1.12);
        glazing(f,w,y+1.12,y+3.08,count,tier,sea ? .74 : .16);
      }
    }
  });
  // Panorama pool and a separate setback roof pavilion.
  box(batch,-38,-14,6,12,15.84,entry.heightM,'white');
  box(batch,14,39,7,10,15.84,16.36,'white');
  box(batch,14.4,38.6,6.6,9.2,16.36,16.42,'accent');
  batch.finish();
}
