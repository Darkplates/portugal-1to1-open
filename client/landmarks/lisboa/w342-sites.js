import { CIVIC_GAPS } from './w342-civic-gaps.js';
import { THIRD_AUDIT } from './w342-avenues.js';
import { SECOND_AUDIT } from './w342-regional.js';
import { REGIONAL_GAPS } from './w342-skyline.js';
import { quad, triangle, TAU } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { doors, crest } from './w342-courts.js';
import { box, foot, hip, noble, storey, necessidades, odivelas } from './w342-complexes.js';
import { recessedCourse } from './w342-relief.js';
import { arch } from './w342-industrial.js';

function museum(g,[p],h) {
  const base=foot(g,p);
  walls(g,p,f=>{
    const {w,i,outer,rect}=f;
    if (g.detail===2 && outer && base<.14) {
      rect('lioz',0,w,base,.14);
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:.14,head:.42,margin:.3,depth:.3});
      rect('lioz',0,w,.42,.68);
    } else rect('lioz',0,w,base,.68);
    if (outer && (i===2 || i===3)) {
      doors(g,f,'lioz','lioz',2,.68,5.84,1.75);
      rect('lioz',0,w,5.84,6.05);
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:6.05,head:6.29,margin:.31,depth:.42});
      rect('lioz',0,w,6.29,6.51);
      noble(g,f,'straw',6.51,12.76,2,false,.82);
      rect('lioz',0,w,12.76,13.43);
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:13.43,head:13.74,margin:.28,depth:.36});
      rect('lioz',0,w,13.74,14.4);
    } else {
      if (g.detail) {
        storey(g,f,'straw',.68,6.2,5,'lioz',.68);
        recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:6.2,head:6.51,margin:.3,depth:.34});
      } else storey(g,f,'straw',.68,6.51,5,'lioz',.68);
      if (outer && (i===0 || i===5)) {
        noble(g,f,'straw',6.51,12.76,6,false,.82);
        rect('straw',0,w,12.76,14.4);
      } else storey(g,f,'straw',6.51,14.4,5,'lioz',.68);
    }
    if (g.detail===2 && outer) {
      rect('lioz',0,w,14.4,14.55);
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:14.55,head:14.83,margin:.3,depth:.32});
      rect('lioz',0,w,14.83,14.95);
    } else rect('lioz',0,w,14.4,14.95);
  });
  roof(g,p,'tile',14.95);
  // Return the tiled ranges around the three distinct courtyard cuts.
  for (const [x,z,u,v] of [[-40.22,9.12,40.31,25.39],[-39.27,-48.3,-26.01,8.9],
    [-25.7,-12.44,15.88,8.83],[26.35,-48.3,40.19,8.92],[-38.8,-66.24,39.86,-48.73],
    [-38.61,-76.55,-6,-66.45],[7,-76.55,39.84,-66.52]]) {
    hip(g,x,z,u,v,14.95,17.4);
  }
  if (g.detail) {
    // Straw chimneys with lioz caps break the hip plateaus behind the
    // entrance front, kept below the 18 m crest peak.
    for (const [cx,cz] of [[-12,17.26],[12,17.26],[-32.64,-19.7],[33.27,-19.69]]) {
      const a=.5,b=.62,y0=16.0,y1=17.55,y2=17.8;
      quad(g,'straw',[cx+a,y0,cz-a],[cx-a,y0,cz-a],[cx-a,y1,cz-a],[cx+a,y1,cz-a]);
      quad(g,'straw',[cx-a,y0,cz+a],[cx+a,y0,cz+a],[cx+a,y1,cz+a],[cx-a,y1,cz+a]);
      quad(g,'straw',[cx+a,y0,cz+a],[cx+a,y0,cz-a],[cx+a,y1,cz-a],[cx+a,y1,cz+a]);
      quad(g,'straw',[cx-a,y0,cz-a],[cx-a,y0,cz+a],[cx-a,y1,cz+a],[cx-a,y1,cz+a]);
      quad(g,'lioz',[cx+a,y1,cz-a],[cx-a,y1,cz-a],[cx-b,y2,cz-b],[cx+b,y2,cz-b]);
      quad(g,'lioz',[cx-a,y1,cz+a],[cx+a,y1,cz+a],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
      quad(g,'lioz',[cx+a,y1,cz+a],[cx+a,y1,cz-a],[cx+b,y2,cz-b],[cx+b,y2,cz+b]);
      quad(g,'lioz',[cx-a,y1,cz-a],[cx-a,y1,cz+a],[cx-b,y2,cz+b],[cx-b,y2,cz+b]);
      quad(g,'lioz',[cx-b,y2,cz-b],[cx+b,y2,cz-b],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
    }
  }
  if (g.detail===2) {
    // Two more straw chimneys with lioz caps on the courtyard hip
    // plateaus at near level, kept below the 18 m crest peak.
    for (const [cx,cz] of [[0,17.26],[-32.64,-35]]) {
      const a=.5,b=.62,y0=16.0,y1=17.55,y2=17.8;
      quad(g,'straw',[cx+a,y0,cz-a],[cx-a,y0,cz-a],[cx-a,y1,cz-a],[cx+a,y1,cz-a]);
      quad(g,'straw',[cx-a,y0,cz+a],[cx+a,y0,cz+a],[cx+a,y1,cz+a],[cx-a,y1,cz+a]);
      quad(g,'straw',[cx+a,y0,cz+a],[cx+a,y0,cz-a],[cx+a,y1,cz-a],[cx+a,y1,cz+a]);
      quad(g,'straw',[cx-a,y0,cz-a],[cx-a,y0,cz+a],[cx-a,y1,cz+a],[cx-a,y1,cz-a]);
      quad(g,'lioz',[cx+a,y1,cz-a],[cx-a,y1,cz-a],[cx-b,y2,cz-b],[cx+b,y2,cz-b]);
      quad(g,'lioz',[cx-a,y1,cz+a],[cx+a,y1,cz+a],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
      quad(g,'lioz',[cx+a,y1,cz+a],[cx+a,y1,cz-a],[cx+b,y2,cz-b],[cx+b,y2,cz+b]);
      quad(g,'lioz',[cx-a,y1,cz-a],[cx-a,y1,cz+a],[cx-b,y2,cz+b],[cx-b,y2,cz+b]);
      quad(g,'lioz',[cx-b,y2,cz-b],[cx+b,y2,cz-b],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
    }
  }
  // Two outer straw-and-lioz chimney stacks continue the rhythm along the
  // front ridge in every tier, well below the 18 m pediment crest.
  for (const cx of [-24,24]) {
    const cz=17.26, a=.5, b=.62, y0=16.0, y1=17.55, y2=17.8;
    quad(g,'straw',[cx+a,y0,cz-a],[cx-a,y0,cz-a],[cx-a,y1,cz-a],[cx+a,y1,cz-a]);
    quad(g,'straw',[cx-a,y0,cz+a],[cx+a,y0,cz+a],[cx+a,y1,cz+a],[cx-a,y1,cz+a]);
    quad(g,'straw',[cx+a,y0,cz+a],[cx+a,y0,cz-a],[cx+a,y1,cz-a],[cx+a,y1,cz+a]);
    quad(g,'straw',[cx-a,y0,cz-a],[cx-a,y0,cz+a],[cx-a,y1,cz+a],[cx-a,y1,cz-a]);
    quad(g,'lioz',[cx+a,y1,cz-a],[cx-a,y1,cz-a],[cx-b,y2,cz-b],[cx+b,y2,cz-b]);
    quad(g,'lioz',[cx-a,y1,cz+a],[cx+a,y1,cz+a],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
    quad(g,'lioz',[cx+a,y1,cz+a],[cx+a,y1,cz-a],[cx+b,y2,cz-b],[cx+b,y2,cz+b]);
    quad(g,'lioz',[cx-a,y1,cz-a],[cx-a,y1,cz+a],[cx-b,y2,cz+b],[cx-b,y2,cz+b]);
    quad(g,'lioz',[cx-b,y2,cz-b],[cx+b,y2,cz-b],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
  }
  // Gabled stone dormers break the front roof slope in the three tiers.
  const facing=(key,x0,x1,y0,y1,z)=>quad(g,key,[x0,y0,z],[x1,y0,z],[x1,y1,z],[x0,y1,z]);
  const dormer=(cx)=>{
    const zF=23.2, low=15.45, shoulder=16.72, apex=17.28, half=.92, back=1.0;
    facing('lioz',cx-half,cx+half,low,shoulder,zF);
    facing('dark',cx-.45,cx+.45,low+.22,shoulder-.16,zF+.02);
    triangle(g,'lioz',[cx-half-.06,shoulder,zF],[cx+half+.06,shoulder,zF],[cx,apex,zF]);
    quad(g,'tile',[cx-half-.06,shoulder,zF+.03],[cx,apex,zF+.03],[cx,apex,zF-back],[cx-half-.06,shoulder,zF-back]);
    quad(g,'tile',[cx+half+.06,shoulder,zF+.03],[cx+half+.06,shoulder,zF-back],[cx,apex,zF-back],[cx,apex,zF+.03]);
    quad(g,'lioz',[cx-half,low,zF],[cx-half,shoulder,zF],[cx-half,shoulder,zF-back],[cx-half,low,zF]);
    quad(g,'lioz',[cx+half,low,zF],[cx+half,low,zF-back],[cx+half,shoulder,zF-back],[cx+half,shoulder,zF]);
  };
  for (const cx of g.detail===2 ? [-31,-21,-15,15,21,31] : g.detail ? [-31,-21,21,31] : [-21,21]) dormer(cx);
  // A lioz oculus in the pediment tympanum.
  {
    const n=g.detail===2 ? 16 : g.detail ? 12 : 8;
    const x0=.1, y0=16.1, z0=26.8, r=.85, rim=.22;
    const at=(rad,ang)=>[x0+rad*Math.cos(ang),y0+rad*Math.sin(ang),z0];
    for (let k=0;k<n;k++) {
      const A=k*TAU/n, B=(k+1)*TAU/n;
      triangle(g,'dark',[x0,y0,z0-.01],at(r,A),at(r,B));
      quad(g,'lioz',at(r,A),at(r+rim,A),at(r+rim,B),at(r,B));
    }
  }
  // Stone finials crown the two ends of the pediment base.
  for (const cx of [-10.1,10.3]) {
    const cz=26.86, s=.2, top=16.05;
    const c=[[cx-s,cz-s],[cx+s,cz-s],[cx+s,cz+s],[cx-s,cz+s]];
    for (let i=0;i<4;i++) triangle(g,'lioz',[c[i][0],14.95,c[i][1]],[c[(i+1)%4][0],14.95,c[(i+1)%4][1]],[cx,top,cz]);
  }
  // Lightweight stone balustrade along the front roof edge at near level,
  // with a plain lioz parapet band at middle distance.
  if (g.detail===2) {
    for (const [x0,x1] of [[-39.6,-11.6],[11.8,39.8]]) {
      const z=25.55;
      facing('lioz',x0,x1,14.95,15.2,z);
      facing('lioz',x0,x1,15.55,15.72,z);
      const count=Math.max(1,Math.round((x1-x0)/.78));
      const step=(x1-x0)/count;
      for (let k=0;k<count;k++) {
        const x=x0+step*(k+.5);
        facing('lioz',x-.11,x+.11,15.2,15.55,z);
      }
    }
  } else if (g.detail) {
    for (const [x0,x1] of [[-39.6,-11.6],[11.8,39.8]])
      facing('lioz',x0,x1,14.95,15.6,25.55);
  }
  crest(g,{w:21,point:(u,v,d)=>[u-10.4,v,26.86-d]},20.94,14.95,h,'straw','lioz',false);
}

function grilo(g,[p],h) {
  const floor=foot(g,p);
  walls(g,p,f=>{
    const {w,i,rect,outer}=f;
    const y=g.geographicElevation ? Math.max(-4.52,Math.min(3,-.13*f.point(w/2,0)[0])) : .3;
    const street=outer && (i===20 || i===22);
    if(street && y+.39>floor+.6) {
      rect('lioz',0,w,floor,y-.27);
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:y-.27,head:y-.10,margin:.26,depth:g.detail===2 ? .22 : .11});
      rect('lioz',0,w,y-.10,y+.39);
    } else if (g.detail===2 && outer && y+.39>floor+.55) {
      rect('lioz',0,w,floor,y+.02);
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:y+.02,head:y+.3,margin:.26,depth:.25});
      rect('lioz',0,w,y+.3,y+.39);
    } else rect('lioz',0,w,floor,y+.39);
    if (outer && (i===20 || i===22)) {
      const n=i===20 ? 5 : 3;
      doors(g,f,'lioz','lioz',n,y+.39,4.96,1.35);
      rect('lioz',0,w,4.96,5.49);
      noble(g,f,'straw',5.49,10.89,n,true,.68,1.05);
      const step=w/n;
      rect('straw',0,w,10.89,10.98);
      for(let j=0;j<n;j++) {
        const a=j*step,b=a+step;
        // The pale caps pick out each balcony against the continuous render.
        rect('straw',a,a+step*.18,10.98,11.2);
        rect('lioz',a+step*.18,b-step*.18,10.98,11.2);
        rect('straw',b-step*.18,b,10.98,11.2);
      }
      rect('straw',0,w,11.2,11.43);
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:11.43,head:11.67,margin:.29,depth:g.detail===2 ? .3 : .15});
    } else {
      storey(g,f,'straw',y+.39,6.81,5.7,'lioz',.5);
      storey(g,f,'straw',6.81,11.67,5.7,'lioz',.5);
    }
    if (g.detail===2 && w>3) {
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:11.67,head:11.98,margin:.29,depth:.3});
      rect('lioz',0,w,11.98,12.19);
    } else rect('lioz',0,w,11.67,12.19);
  });
  roof(g,p,'tile',12.19);
  hip(g,-4.58,6.37,22.26,21.04,12.19,15.53);
  hip(g,23.08,-.16,41.45,22.55,12.19,h);
  hip(g,-14.18,-32.84,11.28,-19.79,12.19,15.45);
  hip(g,-16.52,-19.27,-7.84,5.92,12.19,14.89);
  hip(g,-3.39,-19.06,4.43,6.05,12.19,14.71);
  crest(g,{w:12,point:(u,v,d)=>[u+2.7,v,21.33-d]},11.96,12.19,15.36,'straw','lioz',true);
  if (g.detail===2) {
    // Straw chimneys with lioz caps break the south hips at near
    // level, kept below their 15.53 m and 15.45 m plateaus.
    for (const [mx,mz,y0,y1,y2] of [[8,11,13.8,15,15.25],[-1.5,-29,13.6,14.9,15.15]]) {
      const a=.45, b=.56;
      quad(g,'straw',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'straw',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'straw',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'straw',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
  }
}

function terminal(g,[p],h) {
  const base=foot(g,p);
  walls(g,p,f=>{
    const {i,w,rect,bays,point}=f;
    rect('concrete',0,w,base,.79);
    if (w<3.12) return rect('white',0,w,.79,11.54);
    const quay=i===3 || i===5 || i===7;
    // The quay arcade lies within the survey, behind the edge of the
    // continuous deck. The landward lobby retains its curved ends.
    if(i===33 && w>8) {
      // Two wide vestibule panes are recessed beyond the end piers and
      // share a continuous beam under the passenger deck.
      const a=.72,b=w-.72,m=w/2;
      rect('white',0,a,.79,4.45);
      rect('white',b,w,.79,4.45);
      rect('white',m-.39,m+.39,.79,4.45);
      f.recess('dark','white',a,m-.39,.79,4.45,g.detail===2 ? 1.85 : 1.43,5);
      f.recess('dark','white',m+.39,b,.79,4.45,g.detail===2 ? 1.85 : 1.43,5);
      rect('concrete',0,w,4.45,4.93);
    } else bays('concrete','dark','white',.79,4.93,quay ? 6.4 : 4.9,quay ? .82 : .48,quay ? 1.7 : (g.detail===2 ? .65 : .36),2);
    if (g.detail===2 && (quay || i===33) && w>3) {
      recessedCourse(g,f,{wall:'white',lining:'silver',sill:4.93,head:5.3,margin:.38,depth:.3});
      rect('white',0,w,5.3,5.65);
    } else rect('white',0,w,4.93,5.65);
    rect('concrete',0,w,5.65,5.81);
    if(quay || i===33) recessedCourse(g,f,{wall:'concrete',lining:'silver',sill:5.81,head:6.06,margin:.38,depth:g.detail===2 ? .34 : .22});
    else rect('concrete',0,w,5.81,6.06);
    rect('white',0,w,6.06,6.24);
    bays('white','dark','silver',6.24,10.29,5.5,.87,quay ? (g.detail===2 ? 1 : .82) : (g.detail===2 ? .85 : .61),4);
    if(i===33) {
      // Round portholes punctuate the otherwise long glazed elevations.
      const centre=w*.5,mid=10.705,half=.415,n=g.detail ? 12 : 8;
      rect('white',0,centre-half,10.29,11.12);
      rect('white',centre+half,w,10.29,11.12);
      const at=(k,r,d=0)=>{
        const angle=TAU*k/n,x=Math.cos(angle),y=Math.sin(angle);
        const extent=r ?? half/Math.max(Math.abs(x),Math.abs(y));
        return point(centre+x*extent,mid+y*extent,d);
      };
      for(let j=0;j<n;j++){
        quad(g,'white',at(j),at(j+1),at(j+1,.32),at(j,.32));
        quad(g,'silver',at(j,.32),at(j+1,.32),at(j+1,.26,.13),at(j,.26,.13));
        triangle(g,'dark',point(centre,mid,.13),at(j,.26,.13),at(j+1,.26,.13));
      }
    } else rect('white',0,w,10.29,11.12);
    if (g.detail===2 && w>3) {
      recessedCourse(g,f,{wall:'concrete',lining:'silver',sill:11.12,head:11.42,margin:.38,depth:.28});
      rect('concrete',0,w,11.42,11.54);
    } else rect('concrete',0,w,11.12,11.54);
  });
  roof(g,p,'concrete',11.54);
  const lobby=box(17.68,-17.67,33.66,16.98);
  walls(g,lobby,f=>{
    const {w,rect,bays}=f;
    if (g.detail===2 && w>3) {
      rect('white',0,w,11.54,11.78);
      recessedCourse(g,f,{wall:'white',lining:'silver',sill:11.78,head:12.1,margin:.3,depth:.25});
      rect('white',0,w,12.1,12.41);
    } else rect('white',0,w,11.54,12.41);
    bays('white','dark','silver',12.41,15.57,4.3,.82,g.detail===2 ? .7 : .39,3);
    rect('white',0,w,15.57,16.01);
  });
  roof(g,lobby,'silver',16.01);
  // A barrel over the raised vestibule, with closed end lunettes.
  const n=[6,12,24][g.detail];
  const at=(k,z)=>[25.67-7.99*Math.cos(Math.PI*k/n),16.01+(h-16.01)*Math.sin(Math.PI*k/n),z];
  for (let k=0;k<n;k++) {
    quad(g,'white',at(k,16.98),at(k+1,16.98),at(k+1,-17.67),at(k,-17.67));
    for (const z of [-17.67,16.98]) {
      const fan=[[25.67,16.01,z],at(k+1,z),at(k,z)];
      triangle(g,'silver',...(z>0 ? fan : fan.reverse()));
    }
  }
  const clerestory=box(-41.51,3.8,12.91,12.17);
  walls(g,clerestory,({w,rect,bays})=>{
    bays('white','dark','silver',11.54,13.55,5.1,.76,g.detail===2 ? .55 : .28,2);
    rect('white',0,w,13.55,14.02);
  });
  roof(g,clerestory,'silver',14.02);
}

function trindade(g,[p],h) {
  const base=foot(g,p);
  walls(g,p,f=>{
    const {i,w,rect}=f;
    if(g.detail && w>2) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:base,head:.43,margin:.3,depth:g.detail===2 ? .16 : .11});
    else rect('lioz',0,w,base,.43);
    // The theatre faces Largo da Trindade, on the negative-z side.
    if ([6,11,13,14,16].includes(i)) {
      const n=Math.max(1,Math.round(w/4.64));
      doors(g,f,'pink','lioz',n,.43,4.91,1.03);
      if(g.detail===2) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:4.91,head:5.55,margin:.3,depth:.16});
      else rect('lioz',0,w,4.91,5.55);
      noble(g,f,'pink',5.55,10.26,n,true);
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:10.26,head:10.62,margin:.34,depth:.17});
      rect('lioz',0,w,10.62,10.75);
      noble(g,f,'pink',10.75,13.49,n);
      rect('pink',0,w,13.49,14.06);
    } else {
      storey(g,f,'pink',.43,5.55);
      storey(g,f,'pink',5.55,10.75);
      storey(g,f,'pink',10.75,14.06);
    }
    if([6,11,13,14,16].includes(i)) {
      rect('lioz',0,w,14.06,14.22);
      recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:14.22,head:14.43,margin:.32,depth:.13});
      rect('lioz',0,w,14.43,14.54);
    } else if(g.detail && w>2) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:14.06,head:14.54,margin:.3,depth:g.detail===2 ? .18 : .13});
    else rect('lioz',0,w,14.06,14.54);
  });
  roof(g,p,'tile',14.54);
  hip(g,-19.37,-9.03,6.23,10.83,14.54,h);
  hip(g,7.14,-11.04,14.62,12.91,14.54,17.34);
  // Two pink chimneys with lioz caps on the rear hip slopes.
  for(const [cx,cz,y0,y1,y2] of [[-14,7,15.7,17.2,17.45],[-8,6,16.0,17.35,17.55]]) {
    const a=.42,b=.52;
    quad(g,'pink',[cx+a,y0,cz-a],[cx-a,y0,cz-a],[cx-a,y1,cz-a],[cx+a,y1,cz-a]);
    quad(g,'pink',[cx-a,y0,cz+a],[cx+a,y0,cz+a],[cx+a,y1,cz+a],[cx-a,y1,cz+a]);
    quad(g,'pink',[cx+a,y0,cz+a],[cx+a,y0,cz-a],[cx+a,y1,cz-a],[cx+a,y1,cz+a]);
    quad(g,'pink',[cx-a,y0,cz-a],[cx-a,y0,cz+a],[cx-a,y1,cz+a],[cx-a,y1,cz-a]);
    quad(g,'lioz',[cx+a,y1,cz-a],[cx-a,y1,cz-a],[cx-b,y2,cz-b],[cx+b,y2,cz-b]);
    quad(g,'lioz',[cx-a,y1,cz+a],[cx+a,y1,cz+a],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
    quad(g,'lioz',[cx+a,y1,cz+a],[cx+a,y1,cz-a],[cx+b,y2,cz-b],[cx+b,y2,cz+b]);
    quad(g,'lioz',[cx-a,y1,cz-a],[cx-a,y1,cz+a],[cx-b,y2,cz+b],[cx-b,y2,cz-b]);
    quad(g,'lioz',[cx-b,y2,cz-b],[cx+b,y2,cz-b],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
  }
  const centre={w:10.39,point:(u,y,d)=>[.83-u,y,-14.14+u*.16+d]};
  crest(g,centre,10.27,14.54,17.83,'pink','lioz',true);
  if (g.detail) {
    // A round medallion set into the central attic, with a raised lioz wreath.
    const n=g.detail===2 ? 24 : 12;
    const at=(k,r,d)=>centre.point(5.2+r*Math.cos(TAU*k/n),16.06+r*Math.sin(TAU*k/n),d);
    for (let i=0;i<n;i++) {
      quad(g,'lioz',at(i,.84,.09),at(i+1,.84,.09),at(i+1,.54,.04),at(i,.54,.04));
      triangle(g,'dark',at(i,.54,.04),at(i+1,.54,.04),at(0,0,.03));
      quad(g,'lioz',at(i,.88,.085),at(i+1,.88,.085),at(i+1,1.08,.085),at(i,1.08,.085));
    }
  }
}

function cupola(g, p, y, rise, key) {
  const ring = p.points[0].filter((_, i) => !(i % [4, 2, 1][g.detail]));
  const n = [4, 6, 10][g.detail];
  const at = (i, k) => {
    const [x, z] = ring[i % ring.length], a = TAU * k / (4 * n);
    return [p.x + (x - p.x) * Math.cos(a), y + rise * Math.sin(a), p.z + (z - p.z) * Math.cos(a)];
  };
  for (let i = 0; i < ring.length; i++) for (let k = 0; k < n; k++) {
    if (k === n - 1) triangle(g, key, at(i, k), at(i + 1, k), at(i, k + 1));
    else quad(g, key, at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1));
  }
}

function mosqueSite(g, [p, libraryDome, prayerDome, entryDome, tower, hall, steps, porch, library, link, school], h) {
  const bottom = foot(g, p), plinth = 1.05;
  walls(g, p, f => {
    const { w, rect } = f;
    rect('straw', 0, w, bottom, plinth);
    if (f.outer && (f.i === 7 || f.i === 8)) {
      const { point, recess } = f, margin = .42, depth = steps.d * .76;
      rect('straw', 0, margin, plinth, 4.65);
      rect('straw', w - margin, w, plinth, 4.65);
      recess('dark', 'straw', margin, w - margin, plinth, 4.65, depth, 3);
      if (g.detail) {
        const n = g.detail === 2 ? 8 : 4;
        const at = (a, k, j) => point(a, plinth + (4.65 - plinth) * k / n, depth * j / n);
        for (let k = 0; k < n; k++) {
          quad(g, 'straw', at(margin, k, k), at(w - margin, k, k), at(w - margin, k + 1, k), at(margin, k + 1, k));
          quad(g, 'straw', at(margin, k + 1, k), at(w - margin, k + 1, k), at(w - margin, k + 1, k + 1), at(margin, k + 1, k + 1));
        }
      }
    } else storey(g, f, 'ochre', plinth, 4.65, 4.51, 'straw');
    if (f.outer && (f.i === 7 || f.i === 8) && w > 4.5) {
      const centre = w / 2, r = Math.min(1.43, w * .28), rim = .36;
      rect('ochre', 0, centre - r - rim, 4.65, 9.31);
      rect('ochre', centre + r + rim, w, 4.65, 9.31);
      arch(g, f, 'ochre', 'straw', 'dark', centre, r, 4.65, 7.07, 1.62, 9.31, rim, .72, true);
    } else if (w > 4.5 && f.outer) doors(g, f, 'ochre', 'straw', Math.max(1, Math.floor(w / 4.55)), 4.65, 9.31, .57);
    else rect('ochre', 0, w, 4.65, 9.31);
    rect('straw', 0, w, 9.31, 9.79);
  });
  roof(g, p, 'straw', 9.79);
  for (const [part, b, t] of [[school, 9.79, 11.44], [library, 11.44, 15.2],
    [link, 9.79, 12.16], [hall, 9.79, 14.71], [porch, 9.79, 12.84]]) {
    walls(g, part, f => {
      const { rect, w, bays } = f;
      if (t - b > 3 && g.detail) bays('straw', 'dark', 'ochre', b, t - .49, 3.16, .33, .15, 1);
      else rect('straw', 0, w, b, t - .49);
      rect('ochre', 0, w, t - .49, t);
    });
    roof(g, part, 'ochre', t);
  }
  cupola(g, libraryDome, 15.2, 4.68, 'turquoise');
  cupola(g, prayerDome, 14.71, 7.44, 'turquoise');
  cupola(g, entryDome, 12.84, 2.77, 'turquoise');
  const { x, z } = tower, n = [8, 12, 16][g.detail];
  walls(g, tower, f => {
    const { w, rect, bays } = f;
    rect('ochre', 0, w, 11.44, 17.53);
    bays('straw', 'dark', 'ochre', 17.53, 24.34, 3, .32, .28);
    rect('ochre', 0, w, 24.34, 25.32);
  });
  roof(g, tower, 'straw', 25.32);
  g.cylinder('straw', x, 25.32, z, 3.21, 1.12, n);
  g.cylinder('ochre', x, 26.44, z, 2.21, 4.24, n);
  g.cylinder('dark', x, 30.68, z, 2.36, .41, n);
  g.cylinder('turquoise', x, 31.09, z, 2.32, h - 32.21, n, .09);
  g.cylinder('dark', x, h - 1.12, z, .15, 1.12, n, .32);
  const s = g.surfaces.get('straw');
  if (!s) return;
  const pos = s.positions, uv = s.uvs, keep = [], keepUv = [];
  for (let i = 0, u = 0; i < pos.length; i += 9, u += 6) {
    let sill = true;
    for (let k = 0; k < 3; k++) {
      const x0 = pos[i + k * 3], y0 = pos[i + k * 3 + 1], z0 = pos[i + k * 3 + 2];
      if (Math.abs(y0 - 4.65) > .02 || x0 < 32.2 || x0 > 35.7 || z0 < 20.0 || z0 > 20.7) { sill = false; break; }
    }
    if (sill) continue;
    for (let k = 0; k < 9; k++) keep.push(pos[i + k]);
    for (let k = 0; k < 6; k++) keepUv.push(uv[u + k]);
  }
  s.positions = keep;
  s.uvs = keepUv;
}

export const W342_MODELS = {
  ...REGIONAL_GAPS,
  ...SECOND_AUDIT,
  ...THIRD_AUDIT,
  ...CIVIC_GAPS,
  'palacio-das-necessidades': [necessidades,'rosePlaster lioz dark tile',245,615],
  'mesquita-central-de-lisboa': [mosqueSite,'ochre straw turquoise dark',235,595],
  'mosteiro-de-odivelas': [odivelas,'white lioz dark tile',265,670],
  'museu-nacional-de-historia-natural-e-da-ciencia': [museum,'straw lioz dark tile',245,570],
  'palacio-do-grilo': [grilo,'straw lioz dark tile',215,515],
  'gare-maritima-da-rocha-do-conde-de-obidos': [terminal,'concrete white dark silver',255,620],
  'teatro-da-trindade': [trindade,'pink lioz dark tile',175,430],
};
