import { roofSection } from './w344-round19.js';
import { shell } from './w344-faces.js';
import { archCurve } from '../geometry.js';
import { quad } from '../lisboa/geometry.js';

function row(f, y, pitch, w, h, rise=0) {
  const count = Math.max(1, Math.floor(2*f.half/pitch));
  const spacing = 2*f.half/count;
  for (let i=0; i<count; i++) f.opening((i-(count-1)/2)*spacing,y,Math.min(w,spacing-0.8),h,rise);
}

function course(f,y,h=0.16,depth=0.09) {
  f.box(f.stone,0,y,2*f.half,h,depth);
}

// A solid triangular screen, with a second stepped rake on the close presets.
function pediment(f, half, base, rise) {
  const peak = [[-half,base],[0,base+rise],[half,base]];
  f.ribbon(f.stone,peak.map(([x])=>[x,base-0.13]),peak,0.13,true);
  if (f.detail) f.ribbon(f.stone,peak.map(([x,y])=>[x,y-0.12]),peak,0.045,true);
  f.box(f.stone,0,base-0.22,half*2+0.27,0.19,0.04);
}

function finial(f,y,h) {
  f.box(f.stone,0,y-0.13,0.15,h+0.13,0.09);
  f.box(f.stone,0,y+h*0.58,0.55,0.13,0.065);
}

export function idanhaCathedral(g, part) {
  shell(g,part,6.6,0,[0,1],{
    0:{draw(f) {
      course(f,.22,.52,.18);
      for(const x of [-10.12,-4.99,2.97,9.81]){
        f.pilaster(x,.31,5.87,.66);
        f.box(f.stone,x,.27,1.08,1.3,.054,1);
      }
      f.box(f.stone,-1.97,4.14,4.54,.38,.09);
      f.box(f.stone,-1.97,4.51,3.54,.18,.13,1);
      f.opening(-1.97,5.03,.82,.62,.37);
      f.opening(-1.97,0.32,2.39,2.32,0.97,true);
      for (const x of [-7.3,1.68]) f.opening(x,4.35,0.47,1.12,0.21);
      // The short bell wall rises from the masonry rather than the roof.
      f.box(f.stone,6.4,0.2,4.3,7.36,0.16);
      f.box(f.wall,6.4,0.31,3.83,6.97,0.135);
      for (const x of [5.56,7.24]) {
        f.box(f.dark,x,5.75,0.87,1.23,0.10);
        if (f.detail) {
          f.box(f.stone,x,6.12,0.38,0.55,0.066);
          f.box(f.stone,x,6.07,0.55,0.10,0.045);
        }
      }
      f.ribbon(f.stone,[[4.28,7.49],[6.4,7.49],[8.52,7.49]],
        [[4.28,7.54],[6.4,8.52],[8.52,7.54]],.13,true);
      for(const s of [-1,1]){
        const x=6.4+s*1.73;
        f.box(f.stone,x,5.29,.29,1.96,.073);
        f.box(f.stone,x,7.47,.36,.53,.084,1);
      }
      f.box(f.stone,6.4,7.29,4.54,0.29,0.035);
      // Ember R2 / s2-r76: one grounded portal threshold step remains
      // within the superseding Round 26 budget.
      f.box(f.stone,-1.97,0.04,3.7,0.24,0.08,1);
      if (f.detail) for (const sign of [-1,1]) {
        f.pilaster(-1.97+sign*1.65,0.2,2.6,0.33);
        for (let i=0;i<8;i++) f.box(f.stone,sign*(f.half-0.45),0.23+i*0.76,
          i%2 ? 0.53 : 0.82,0.72,0.14);
      }
    }},
  }, f => {
    row(f,3.85,7,.55,1.16,.27);
    course(f,.21,.6,.15);
    course(f,6.02,.27,.12);
    if(f.half>5) for(const s of [-1,1]) f.pilaster(s*(f.half-.68),.49,5.58,.73);
  },{openRoof:true});
  // Side aisles fall away from the raised central nave.
  roofSection(g,part,[0,1,3,4],6.6,[[0,6.6],[.29,7.49],[.29,8.15],
    [.5,9.5],[.71,8.15],[.71,7.49],[1,6.6]]);
}

export function leiriaCathedral(g, [nave,cloister], h) {
  shell(g,nave,h-4.5,3.8,[0,1],{
    33:{span:2,draw(f) {
      course(f,0.2,0.36);
      course(f,8.35,0.24);
      course(f,18.62,0.37);
      for (const x of [-9.68,-3.69,3.69,9.68]) f.pilaster(x,0.56,18.06,0.8);
      for (const x of [-6.65,0,6.65]) {
        const w=x ? 2.45 : 3.46;
        f.opening(x,0.68,w,3.37,w/2,true);
        const sill=9.91, windowWidth=w*.72;
        // The three stone portal orders are distinct from their round
        // door heads. The higher curved window surrounds use the same stone.
        f.opening(x,10.38,windowWidth,3.51,w*0.36);
        for (const sign of [-1,1]) f.pilaster(x+sign*(w/2+0.66),0.57,5.28,0.34);
        f.box(f.stone,x,5.85,w+2.03,0.32,0.058);
        if(x){
          const cap=archCurve(w+1.79,1.08,false,f.detail?10:6).map(([u,y])=>[x+u,y+6.17]);
          f.ribbon(f.stone,cap.map(([u])=>[u,6.17]),cap,0.082,true);
          f.ribbon(f.stone,cap,cap.map(([u,y])=>[u,y+.18]),0.04,true);
          finial({...f,box:(key,u,...args)=>f.box(key,u+x,...args)},7.29,.34);
        }else{
          f.box(f.stone,x,6.15,w+2.18,.27,.12);
          f.box(f.stone,x,6.43,w+1.89,.16,.09);
        }
        f.box(f.stone,x,sill,windowWidth+.76,.26,.12);
        const head=archCurve(windowWidth+.44,w*.38,false,f.detail?10:6)
          .map(([u,y])=>[x+u,y+13.99]);
        f.ribbon(f.stone,head,head.map(([u,y])=>[u,y+.18]),.075,true);
        if (f.detail) {
          for(const s of [-1,1]) f.box(f.stone,x+s*(windowWidth*.5+.19),sill-.28,.24,.34,.10,1);
        }
        // Ember s0-r57: threshold steps under the three mannerist
        // portals, pilaster bases and capitals in the recess plane,
        // and a corbel row carrying the portal band at close range.
        f.box(f.stone,x,0.36,w+0.9,0.18,0.07,1);
        f.box(f.stone,x,0.52,w+0.5,0.16,0.06,1);
        // Ember s0-r61: a grounded third step widens the portal
        // flight, a sill lip steps below the upper-window sills, and
        // a keystone closes the central portal arch.
        if(f.detail) {
          f.box(f.stone,x,0.1,w+1.15,0.16,0.06,1);
          f.box(f.stone,x,9.58,windowWidth+0.92,0.16,0.065,1);
          if(!x) f.box(f.stone,x,5.62,0.4,0.42,0.07,1);
        }
        for(const s of [-1,1]) {
          f.box(f.stone,x+s*(w/2+0.66),0.57,0.5,0.3,0.09,1);
          f.box(f.stone,x+s*(w/2+0.66),5.52,0.52,0.3,0.09,1);
        }
      }
      // Ember s0-r57: corbels carry the sill band over the portals.
      if (f.detail>=2) for(let i=-7;i<=7;i++)
        f.box(f.stone,i*1.15,9.55,0.34,0.3,0.09,0);
      pediment(f,10.12,h-4.69,3.91);
      finial(f,h-0.78,0.78);
    }},
  }, f => {
    row(f,9.45,6.8,1.27,3.1,0.63);
    // Ember s0-r57: sills under the nave lights, granite division
    // strips between them, a plinth course and an eaves string course
    // with corbels at close range on every nave face.
    const count=Math.max(1,Math.floor(2*f.half/6.8)), spacing=2*f.half/count;
    for(let i=0;i<count;i++){
      const x=(i-(count-1)/2)*spacing;
      f.box(f.stone,x,9.18,1.7,0.24,0.09,1);
      f.box(f.stone,x-spacing/2+0.3,0.55,0.4,16.9,0.09,1);
      // Ember s0-r61: dressed lintels over the nave lights of the
      // long faces.
      if(f.detail && f.half>7) f.box(f.stone,x,12.78,1.7,0.22,0.08,1);
    }
    // Ember s0-r61: a permanent mid-height string course binds the
    // nave division strips on every long face.
    if(f.detail) f.box(f.stone,0,5.3,2*f.half,0.3,0.08);
    f.box(f.stone,0,0.18,2*f.half,0.42,0.09,1);
    f.box(f.stone,0,17.95,2*f.half,0.3,0.09,1);
    if(f.detail>=2){ const n=Math.max(2,Math.floor(2*f.half/2.8));
      for(let i=0;i<n;i++){ const x=(i-(n-1)/2)*(2*f.half/n);
        f.box(f.stone,x,17.5,0.34,0.4,0.09,0); } }
  });
  shell(g,cloister,6.35,1.7,[1,0],{0:{},1:{},13:{},14:{}},
    f => {
      row(f,0.43,3.34,1.62,2.68,0.81);
      // Ember s0-r57: sills under the cloister lights and a coping
      // course over the arcade band.
      const count=Math.max(1,Math.floor(2*f.half/3.34)), spacing=2*f.half/count;
      for(let i=0;i<count;i++){
        const x=(i-(count-1)/2)*spacing;
        f.box(f.stone,x,0.16,2.0,0.22,0.09,1);
      }
      f.box(f.stone,0,5.95,2*f.half,0.28,0.09,1);
      // Ember s0-r61: a string course over the cloister arch heads.
      if(f.detail) f.box(f.stone,0,3.32,2*f.half,0.24,0.08,1);
    });
}

export function marvila(g,[part],h) {
  shell(g,part,h-4.6,3.8,[0,1],{
    2:{span:2,draw(f) {
      f.opening(0,0.38,2.9,3.73,1.59,true,true);
      for (const sign of [-1,1]) {
        f.pilaster(sign*6.79,0.24,14.56,0.61);
        f.pilaster(sign*2.15,0.24,5.94,0.43);
        if (f.detail) {
          for (let j=0;j<7;j++) f.box(f.stone,sign*2.15,0.98+j*0.61,0.56,0.097,0.045);
          const x = sign*2.15;
          f.ribbon(f.stone,[[x-0.37,6.18],[x,6.18],[x+0.37,6.18]],
            [[x-0.37,6.2],[x,7.41],[x+0.37,6.2]],0.08);
        }
      }
      f.opening(0,9.34,1.82,2.64,0.91);
      course(f,14.82,0.27);
      pediment(f,7.1,15.1,4.1);
      finial(f,h-0.8,0.8);
    }},
  }, f => row(f,8.42,5.55,0.93,2.54,0.46));
}

function rail(f,w,y,n) {
  f.box(f.stone,0,y,w,0.17,0.048);
  f.box(f.stone,0,y+0.89,w,0.14,0.044);
  // Keep the parapet supported even on Low, above the eaves.
  if (!f.detail) n=Math.max(2,Math.ceil(w/2.5));
  for (let i=0; i<n; i++) {
    const x=(i-(n-1)/2)*w/n;
    f.box(f.stone,x,y+0.17,0.104,0.72,0.081);
    if (f.detail>=2) f.box(f.stone,x,y+0.34,0.17,0.23,0.066);
  }
}

export function vidro(g,[part],h) {
  const [a,b]=[part.points[0][5],part.points[0][0]];
  shell(g,part,8.5,2.65,[b[0]-a[0],b[1]-a[1]],{
    5:{draw(f) {
      for (const x of [-22.65,-7.41,7.41,22.65]) f.pilaster(x,0.22,8.03,0.74);
      for (const x of [-19.55,-15,-10.51,-4.98,4.98,10.51,15,19.55]) {
        f.opening(x,1.11,1.57,2.06);
        f.opening(x,5.03,1.57,2.29);
        // Ember R7: lioz sills under both sash rows of the Stephens
        // residence frontage.
        f.box(f.stone,x,0.85,1.98,0.22,0.07,1);
        f.box(f.stone,x,4.77,1.98,0.22,0.07,1);
        // Ember R7: stone mullions cross the front sash rows at close range.
        if(f.detail>=2){
          f.box(f.stone,x,1.11,0.083,2.06,0.17,0);
          f.box(f.stone,x,5.03,0.083,2.29,0.17,0);
        }
      }
      // Ember R7: pier strips between the outer window bays.
      for (const x of [-13,-17.3,13,17.3]) f.box(f.stone,x,0.85,0.4,6.6,0.09,1);
      course(f,4.09,0.23,0.14);
      f.opening(0,0.32,2.38,2.79,0.79,true);
      // Ember R7: grounded threshold steps at the classical porch door
      // and a keystone over the central upper light.
      f.box(f.stone,0,0.04,2.9,0.2,0.06,1);
      f.box(f.stone,0,0.2,2.55,0.16,0.05,1);
      f.opening(0,4.48,2.11,2.85,0.37);
      if(f.detail>=2) f.box(f.stone,0,7.42,0.36,0.62,0.08,0);
      // Ember R7: corbels carry the roofline balustrade course.
      if(f.detail>=2) for(let i=0;i<19;i++) f.box(f.stone,-21.15+i*2.35,7.92,0.42,0.3,0.08,0);
      for (const x of [-2.38,2.38]) f.pilaster(x,0.2,3.89,0.54);
      rail(f,5.94,4.13,13);
      rail(f,46,8.26,58);
      pediment(f,7.69,9.31,h-9.31);
    }},
  },f=>{
    row(f,1.15,4.47,1.44,2.03);
    row(f,5.09,4.47,1.44,2.17);
    // Ember R7: sills under both window rows on the secondary fronts,
    // following the same bay count as the row helper above.
    {
      const count=Math.max(1,Math.floor(2*f.half/4.47)), spacing=2*f.half/count;
      for(let i=0;i<count;i++){
        const x=(i-(count-1)/2)*spacing;
        f.box(f.stone,x,0.89,1.8,0.22,0.07,1);
        f.box(f.stone,x,4.83,1.8,0.22,0.07,1);
      }
    }
    course(f,4.09);
    rail(f,2*f.half,8.26,Math.ceil(f.half*1.9));
  });
}

export function malhoa(g,[part,entry],h) {
  // The mapped entrance is also included in the building outline. Stop
  // the lower wing at its rear seam so its walls cannot mask the portico.
  const ring=part.points[0];
  const wings={...part,points:[[...ring.slice(0,5),...ring.slice(9)]]};
  function gallery(f) {
    row(f,2.38,2.19,1.29,3.14);
    course(f,1.97,0.25);
    course(f,6.57,0.33);
    // Ember s0-r57: lioz sills under the gallery lights, a plinth
    // course at the foot of the gallery faces, and corbels carrying
    // the top course at close range.
    { const count=Math.max(1,Math.floor(2*f.half/2.19)), spacing=2*f.half/count;
      for(let i=0;i<count;i++){
        const x=(i-(count-1)/2)*spacing;
        f.box(f.stone,x,2.1,1.7,0.22,0.09,1);
      } }
    f.box(f.stone,0,0.22,2*f.half,0.4,0.09,1);
    if(f.detail>=2){ const n=Math.max(2,Math.floor(2*f.half/5.0));
      for(let i=0;i<n;i++){ const x=(i-(n-1)/2)*(2*f.half/n);
        f.box(f.stone,x,6.16,0.32,0.36,0.09,0); } }
  }
  shell(g,wings,7.95,1.4,[1,0],{1:{draw:gallery},4:{},7:{draw:gallery}},f=>{
    row(f,4.36,4,1.13,1.56);
    course(f,0.68,0.25);
    course(f,6.59,0.21);
    // Ember s0-r57: sills under the upper lights, pier strips
    // between the bays, and corbels under the top course at
    // close range on the secondary fronts.
    { const count=Math.max(1,Math.floor(2*f.half/4)), spacing=2*f.half/count;
      for(let i=0;i<count;i++){
        const x=(i-(count-1)/2)*spacing;
        f.box(f.stone,x,4.08,1.55,0.22,0.09,1);
        if(i%2===0) f.box(f.stone,x-spacing/2+0.24,0.85,0.34,5.4,0.09,1);
      } }
    if(f.detail>=2){ const n=Math.max(2,Math.floor(2*f.half/6.0));
      for(let i=0;i<n;i++){ const x=(i-(n-1)/2)*(2*f.half/n);
        f.box(f.stone,x,6.2,0.32,0.34,0.09,0); } }
  });
  shell(g,entry,h-1.75,1.75,[1,0],{
    4:{span:2,recess:1.26,draw(f) {
      // The museum has a flat entablature on six round supports, with
      // shallow relief panels framing the recessed, rectangular entry.
      f.box(f.dark,0,.62,3.7,3.2,1.14);
      f.box(f.stone,0,3.14,3.7,.12,1.02);
      for (const x of [-4,-2.4,-.8,.8,2.4,4]) {
        const point=(i,y)=>f.point(x+.23*Math.cos(i*Math.PI/4),y,.46+.23*Math.sin(i*Math.PI/4));
        for(let i=0;i<8;i++){
          const a=point(i,.21), b=point(i,4.44), c=point(i+1,4.44), d=point(i+1,.21);
          quad(g,f.stone,b,a,d,c);
        }
        f.box(f.stone,x,.21,.56,.14,.18);
        f.box(f.stone,x,4.3,.51,.14,.18);
        // Ember s0-r57: square plinths under the portico columns and
        // wider abacus slabs over their capitals.
        f.box(f.stone,x,0.02,0.78,0.2,0.66,1);
        f.box(f.stone,x,4.42,0.72,0.16,0.6,1);
      }
      f.box(f.stone,0,4.35,8.97,.63,.08);
      // Ember s0-r57: a dentil row under the portico architrave and
      // threshold steps at the recessed museum entry.
      if(f.detail>=2) for(let i=0;i<9;i++)
        f.box(f.stone,-4.2+i*1.05,4.06,0.3,0.26,0.09,0);
      f.box(f.stone,0,0.02,4.4,0.22,0.08,1);
      f.box(f.stone,0,0.2,3.9,0.18,0.07,1);
      course(f,5.07,.2,.04);
      course(f,8.48,.34);
      for(const sign of [-1,1]) for(let i=0;i<4;i++){
        const x=sign*(2.18+.58*i);
        f.box(f.stone,x,1.22,.39,2.35,1.12);
        f.box(f.stone,x,1.49,.18,1.56,1.06,1);
        // Ember s0-r57: capitals closing the relief panels.
        f.box(f.stone,x,3.42,0.55,0.24,0.09,1);
      }
    }},
  });
}

export function luso(g,[part],h) {
  const [a,b]=part.points[0].slice(11);
  shell(g,part,h-2.65,2.65,[b[0]-a[0],b[1]-a[1]],{
    11:{draw(f) {
      // Stop the stone plinth at each of the three entrance thresholds.
      for (const sign of [-1,1]) {
        f.box(f.stone,sign*18.72,0.68,6.42,0.23,0.09);
        f.box(f.stone,sign*7.42,0.68,10.36,0.23,0.09);
      }
      course(f,4.51,0.31);
      course(f,8.88,0.21);
      for (let i=-4;i<=4;i++) {
        const x=i*4.68;
        f.opening(x,5.69,1.41,2.01,0.37);
        if (i===0 || Math.abs(i)===3) f.opening(x,0.34,i ? 1.94 : 3.12,2.79,0.89,true);
        else f.opening(x,1.17,1.48,1.92,0.55);
        if (f.detail>=2) f.box(f.stone,x,5.39,2.02,0.18,0.079);
        // Ember R3: lioz sills under the ground-floor spa windows and
        // grounded threshold steps at the three framed doors.
        if (i===0 || Math.abs(i)===3) {
          f.box(f.stone,x,0.02,i?2.4:3.6,0.24,0.07,1);
          f.box(f.stone,x,0.2,i?1.9:2.8,0.16,0.05,1);
        } else f.box(f.stone,x,0.9,1.85,0.22,0.08,1);
      }
      for (const x of [-20.95,-3.07,3.07,20.95]) f.pilaster(x,0.25,8.59,0.53);
      // Ember R3: pilaster strips between every spa bay on the long
      // oblique front, under the existing string courses.
      for (const x of [-16.38,-11.7,-7.02,-2.34,2.34,7.02,11.7,16.38])
        f.pilaster(x,0.25,8.59,0.38);
      f.box(f.stone,0,4.17,7.31,0.34,0.048);
      if (f.detail) for (const x of [-2.39,2.39]) f.box(f.stone,x,3.71,0.37,0.46,0.071);
      // Ember s0 r80: a crowning eaves cornice with a corbel table over
      // the top string course, a fillet above the lower string course,
      // rival keystones and imposts at the three framed doors, hood caps
      // over the upper windows, consoles under the central projecting
      // course, corner quoins, door pedestals and upper sill brackets.
      f.box(f.stone,0,9.09,2*f.half,0.26,0.09,2);
      f.box(f.stone,0,4.82,2*f.half,0.12,0.07,1);
      for(let i=0;i<16;i++)
        f.box(f.stone,-19.5+i*2.6,8.63,0.38,0.25,0.085,0);
      for(const i of [-3,0,3]){
        const x=i*4.68, w=i?1.94:3.12, hw=w/2+0.11;
        f.box(f.stone,x,i?3.91:3.92,0.38,0.58,0.095,1);
        for(const s of [-1,1]){
          f.box(f.stone,x+s*hw,3.02,0.31,0.22,0.09,1);
          f.box(f.stone,x+s*(w/2+0.38),0.16,0.42,0.50,0.085,0);
        }
      }
      for(let i=-4;i<=4;i++){
        const x=i*4.68;
        f.box(f.stone,x,7.66,1.75,0.22,0.085,1);
        f.box(f.stone,x,5.24,0.78,0.16,0.075,0);
      }
      for(const x of [-2.8,-1.4,0,1.4,2.8])
        f.box(f.stone,x,3.91,0.34,0.25,0.085,1);
      for(let j=0;j<9;j++)
        for(const s of [-1,1])
          f.box(f.stone,s*(f.half-0.30),0.34+j*0.95,j%2?0.42:0.54,0.52,0.075,0);
    }},
  },f=>{
    row(f,1.29,4.53,1.27,1.9);
    row(f,5.58,4.53,1.27,2.19);
    // Ember R3: sills under both window rows and pier strips between
    // the bays on the secondary spa elevations.
    { const count=Math.max(1,Math.floor(2*f.half/4.53)), spacing=2*f.half/count;
      for(let i=0;i<count;i++){
        const x=(i-(count-1)/2)*spacing;
        f.box(f.stone,x,1.02,1.6,0.22,0.08,1);
        f.box(f.stone,x,5.31,1.6,0.22,0.08,1);
        f.box(f.stone,x-spacing/2+0.24,0.25,0.34,8.4,0.09,1);
      } }
    // Ember s0 r80: the main cornice returns along the long secondary
    // elevations at close range.
    if(f.half>6) f.box(f.stone,0,9.09,2*f.half,0.26,0.085,0);
  });
}
