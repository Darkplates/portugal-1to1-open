import { cross, prism, quad, triangle } from './geometry.js';
import { facades } from './wave4-architecture.js';
import { archedBay, bays, block, storey } from './w343-recesses.js';
import { crown, hip, turned } from './w343-orders.js';

const tau=2*Math.PI;
const blend=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const solid=()=>false;
const circle=(x,z,r,n)=>[Array.from({length:n},(_,i)=>[x+r*Math.sin(tau*i/n),z+r*Math.cos(tau*i/n)])];

// Keep the ends on the same station, including on diagonal and sloping runs.
function rod(g,key,a,b,w,height=w) {
  const [dx,dy,dz]=b.map((v,i)=>v-a[i]);
  const l=Math.hypot(dx,dz),len=Math.hypot(l,dy);
  const c=l?dx/l:1,s=l?dz/l:0;
  const ring=([x,y,z])=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>{
    const u=i*w/2,v=j*height/2;
    return [x-u*s-c*v*dy/len,y+v*l/len,z+u*c-s*v*dy/len];
  });
  const start=ring(a),end=ring(b);
  for (let i=0;i<4;i++) {
    const j=(i+1)%4;
    quad(g,key,start[i],end[i],end[j],start[j]);
  }
  quad(g,key,...start);
  quad(g,key,...end.reverse());
}

export function ship(g,{parts:[hull]},{heightM:h},tier=0) {
  prism(g,'red',hull.rings,-1.05,.53);
  prism(g,'dark',hull.rings,.53,1.02);
  storey(g,hull,'white',1.02,5.75,({edge,width,panel})=>{
    if (width<2) return false;
    panel('dark',0,5.17,width,.24,.155);
    if (tier<2 || edge.w>9) bays(width,Math.ceil(width/3.15),u=>{
      panel('dark',u,3.54,.6,.58,.095);
      if (!tier) panel('glass',u,3.63,.43,.4,.132);
    });
    return true;
  });
  for (const edge of facades(hull)) {
    if (edge.w<3) continue;
    edge.box(g,'white',0,5.75,-.24,edge.w-.72,.52,.19);
    if (tier<2) {
      edge.box(g,'dark',0,6.65,-.24,edge.w-.72,.105,.12);
      bays(edge.w-.78,Math.ceil(edge.w/2.28),u=>edge.box(g,'white',u,6.27,-.24,.105,.4,.105));
    }
  }
  // The navigation bridge faces the pointed bow (+Z).
  for (const [level,w,d,z] of [[0,11.38,43,-3.5],[1,10.43,35.6,-.8],[2,9.34,28.2,1.9]]) {
    const y=5.75+2.56*level;
    storey(g,block(0,z,w,d),'white',y,y+2.56,({edge,width,panel})=>{
      const bridge=level===2 && edge.dx>.9;
      const side=Math.abs(edge.dz)>.9;
      if (bridge) panel('dark',0,y+.61,width,1.49,.044);
      bays(width,Math.ceil(width/(bridge?1.39:2.26)),(u,pitch)=>{
        if (side && level===1 && Math.abs(edge.at(u)[1]+8)<2.06) return;
        panel('glass',u,y+(bridge ? .69:.97),pitch*(bridge ? .85:.56),bridge?1.27:.83,.109);
        if (!tier) panel('white',u,y+.76,pitch*.68,.105,.18);
      });
      if (side && level===1) {
        const centre=(-8-edge.z)/edge.dz;
        panel('red',centre,y+.36,.53,1.87,.197);
        panel('red',centre,y+1.04,1.87,.51,.201);
      }
      panel('dark',0,y+2.16,width,.18,.139);
      return true;
    });
  }
  const n=[20,14,10][tier];
  prism(g,'white',circle(0,-10,1.48,n),13.43,16.76);
  prism(g,'red',circle(0,-10,1.48,n),16.76,17.33);
  prism(g,'dark',circle(0,-10,1.49,n),17.33,17.94);
  for (const z of [-32,22]) {
    const at=y=>[0,y,z-(y-5.75)*.048];
    rod(g,'dark',at(5.75),at(h-1.23),.3);
    prism(g,'white',circle(0,at(h-1.23)[2],.19,8),h-1.26,h-1.05);
    for (const y of tier===2?[18.7]:[15.24,18.7]) {
      const [,v,b]=at(y);
      rod(g,'dark',[-3.13,v,b],[3.13,v,b],.16);
      if (!tier) for (const s of [-1,1]) rod(g,'dark',[s*3.1,v,b],at(y+1.84),.072);
    }
    for (const s of [-1,1]) rod(g,'dark',[s*4.3,5.75,z+4],at(18.7),.083);
  }
  // Cradles connect each lifeboat to the lower deckhouse.
  for (const s of [-1,1]) {
    for (const z of [4.88,10.15]) g.box('white',s*5.25,8.29,z,.64,2.88,.28);
    g.box('red',s*5.17,11.16,7.48,1.21,.62,7.14);
    if (tier<2) g.box('white',s*5.17,11.78,7.48,1.09,.22,6.81);
  }
}

export function gardenBraga(g,{parts:[garden,fountain]},{heightM:h},tier=0) {
  const [x,,z]=fountain.at;
  const n=[16,10,7][tier];
  const at=(u,v)=>[x+.976*u+.218*v,z-.218*u+.976*v];
  // Mirrored parterres along the two paths. Outer beds follow the
  // angled garden edge. The inner flower panels sit on the hedge beds.
  for (const sx of [-1,1]) for (const sz of [-1,1]) {
    const site=(a,b)=>at(sx*a,sz*b);
    for (const [a,b,w,d] of [[7.15,5.51,9.3,6.16],[7.15,13.42,9.3,7.36],
      [18.12,5.51,10.12,6.16],[18.12,13.42,10.12,7.36]]) {
      const bed=(scale,cut)=>{
        const u=w*scale/2,v=d*scale/2;
        const ring=[[-u,-v+cut],[-u,v-cut],[-u+cut,v],[u-cut,v],[u,v-cut],[u,-v+cut],[u-cut,-v],[-u+cut,-v]]
          .map(([i,j])=>site(a+i,b+j));
        return [sx===sz?ring:ring.reverse()];
      };
      prism(g,'turf',bed(1,1.19),-.08,.49);
      prism(g,'red',bed(.79,1.31),.49,.62);
      const [px,pz]=site(a,b);
      if (tier<2) {
        prism(g,'turf',circle(px,pz,1.53,n),.62,.76);
        if (!tier) prism(g,'red',circle(px,pz,1.03,n),.76,.84);
      }
      if (b>10) {
        const [tx,tz]=site(a+w*.29,b+1.79);
        turned(g,'turf',tx,.5,tz,[[0,.46],[.68,.54],[.9,1.04],[1.75,1.13],[2.45,.76],[2.8,0]],n);
      }
    }
  }
  prism(g,'granite',fountain.rings,-.13,.37);
  prism(g,'glass',circle(x,z,1.05,n),.37,.43);
  turned(g,'granite',x,.43,z,[[0,.63],[.21,.5],[.38,.29],[1.1,.24],[1.3,1],[1.54,1.06],
    [1.62,.37],[2.17,.23],[2.34,.4],[2.55,.37],[2.56,0]],n);
  turned(g,'granite',x,2.96,z,[[0,.37],[.24,.32],[.79,.21],[1.07,.3],[1.16,.13],
    [1.33,.18],[h-2.96,0]],n);
}

export function anemona(g,{parts:[island]},{heightM:h},tier=0) {
  const [x,,z]=island.at;
  const fine=tier===0 && g.detail>0;
  const n=fine?48:tier===0?36:tier===2?18:30,rows=n/3;
  const mast=[[[-23,0,-15],[-21,h,-13]],[[22,0,-15],[19,38,-13]],[[0,0,29],[1,25,30]]];
  // All layers and stays terminate at actual vertices of the tilted hoop.
  const node=(i,j,layer=0)=>{
    const t=j/rows,a=i*tau/n+t*(layer?-.54:.42);
    const r=22.86*(1-(layer ? .64:.91)*t)*(1+.13*Math.sin(3*a+3*t)*Math.sin(Math.PI*t));
    const drop=(layer?13.43:19.8)*Math.sin(t*1.52);
    return [x+r*Math.cos(a)-t*3,26+3.2*(1-t)*Math.cos(a+.7)-drop+
      4.52*Math.sin(3*a+2*t)*Math.sin(Math.PI*t),z+r*Math.sin(a)+t*2];
  };
  for (const [foot,tip] of mast) {
    const world=([u,y,v])=>[x+u,y,z+v];
    for (let k=0;k<10;k++) rod(g,k%2?'red':'white',world(blend(foot,tip,k/10)),world(blend(foot,tip,(k+1)/10)),.51);
    if (tip[1]===h) prism(g,'white',circle(x+tip[0],z+tip[2],.239,8),h-.12,h+.03567);
    const angle=Math.atan2(tip[2],tip[0]);
    for (const delta of [-.64,0,.64]) rod(g,'iron',world(tip),node(Math.round(n*(angle+delta)/tau),0),.105);
  }
  for (let i=0;i<n;i++) {
    rod(g,'iron',node(i,0),node(i+1,0),.42);
    for (const layer of [0,1]) for (let j=1;j<=rows;j++) {
      const p=node(i,j,layer),colour=layer?'white':'red';
      if (!layer || j%2===0) rod(g,colour,p,node(i+1,j,layer),layer ? .071:.114);
      if (!layer || i%2===0) rod(g,colour,p,node(i,j-1,layer),layer ? .071:.096);
      if (fine && !layer && j<rows && i%2===0) rod(g,'red',p,node(i+1,j-1),.065);
    }
  }
}

function carriage(g,a,b,tier) {
  const [x,z,y]=a,dx=b[0]-x,dz=b[1]-z,len=Math.hypot(dx,dz);
  const c=dz/len,s=dx/len;
  const cabin=(w,d)=>({rings:[[[-1,-1],[-1,1],[1,1],[1,-1]].map(([u,v])=>
    [x+c*u*w/2+s*v*d/2,z-s*u*w/2+c*v*d/2])]});
  prism(g,'iron',cabin(1.91,4.01).rings,y+.18,y+.69);
  storey(g,cabin(1.91,3.96),'glass',y+.69,y+2.15,({width,panel})=>{
    panel('iron',0,y+.95,width,.14,.17);
    for (const sign of [-1,1]) panel('red',sign*(width/2-.08),y+.9,.16,1.05,.21);
    if (tier<2) panel('iron',0,y+.9,.084,1.05,.19);
    return true;
  },'glass',()=>.13);
  prism(g,'red',cabin(1.96,4.04).rings,y+2.15,y+2.44);
}

export function funicular(g,{parts},{heightM:h},tier=0) {
  const tunnel=parts[5],station=parts[6],cy=station.at[1];
  storey(g,station,'concrete',cy-.4,cy+4.6,({width,panel})=>{
    if (width<2) return false;
    panel('glass',0,cy+.34,width,3.52,.045);
    bays(width,Math.ceil(width/3.6),(u,pitch)=>{
      panel('concrete',u-pitch/2+.24,cy+.31,.48,3.93,.232);
      if (tier<2) panel('iron',u,cy+.33,.14,3.52,.151);
    });
    panel('red',0,cy+3.89,width,.4,.21);
    return true;
  },'red');
  for (const edge of facades(station)) {
    if (edge.w>5) edge.box(g,'iron',0,cy+4.6,-.33,edge.w-2,.35,.47);
  }
  // The concrete track bed, sleepers and rails share the stationing
  // of the surveyed alignment, including the two passing tracks.
  for (const part of parts.slice(0,5)) {
    const path=part.profile;
    for (let i=1;i<path.length;i++) {
      const [x,z,y]=path[i-1],[u,v,w]=path[i],l=Math.hypot(u-x,v-z);
      const at=(t,n,h)=>[x+(u-x)*t-(v-z)*n/l,y+(w-y)*t+h,z+(v-z)*t+(u-x)*n/l];
      const strip=(key,a,b,left,right,base,top)=>{
        const low=[at(a,left,base),at(a,right,base),at(b,right,base),at(b,left,base)];
        const high=low.map(([x,y,z])=>[x,y+top-base,z]);
        quad(g,key,...high);
        for (let j=0;j<4;j++) quad(g,key,low[j],low[(j+1)%4],high[(j+1)%4],high[j]);
      };
      strip('concrete',0,1,-.87,.87,-.25,.04);
      for (const n of [-.6,.6]) strip('iron',0,1,n-.083,n+.083,.04,.32);
      if (tier<2) {
        const count=Math.ceil(l/(tier?2.16:.91));
        for (let j=0;j<count;j++) strip('concrete',(j+.25)/count,(j+.51)/count,-.82,.82,.04,.18);
      }
    }
  }
  const [tx,tz,ty]=tunnel.profile.at(-1),angle=.48;
  const gate={rings:[[[-1,-1],[-1,1],[1,1],[1,-1]].map(([i,j])=>
    [tx+2.7*i*Math.cos(angle)+1.125*j*Math.sin(angle),tz+1.7-2.7*i*Math.sin(angle)+1.125*j*Math.cos(angle)])]};
  storey(g,gate,'concrete',ty,ty+4.75,wall=>{
    if (wall.edge.dx>-.8) return false;
    archedBay(g,wall,'concrete','iron',0,ty+.26,3.4,2.52,1.29,[14,8,4][tier],.33);
    return true;
  });
  const [lx,lz,lower]=parts[0].profile[0],[ux,uz]=tunnel.profile[0];
  for (const [x,y,z] of [[lx,lower,lz],[ux,lower+h,uz]]) {
    prism(g,'concrete',block(x,z,6,7.3).rings,y-.3,y+.17);
    storey(g,block(x,z,4.6,6.3),'glass',y+.17,y+2.69,({width,panel})=>{
      bays(width,3,u=>panel('iron',u,y+.39,.21,2.09,.22));
      if (!tier) panel('red',0,y+2.06,width,.21,.17);
      return true;
    });
    prism(g,'iron',block(x,z,5.23,6.7).rings,y+2.69,y+2.99);
  }
  for (const {profile} of parts.slice(2,4)) {
    const k=Math.floor(profile.length/2);
    carriage(g,profile[k],profile[k+1],tier);
  }
}

export function abbey(g,body,tier) {
  const fine=tier===0;
  const segments=[9,7,4][tier];
  const window=(wall,u,y,w,tall)=>{
    wall.panel('dark',u,y,w,tall,.044);
    if (tier===2) return;
    wall.panel('granite',u,y-.18,w+.44,.2,.2);
    // Ember s0 r52: granite hood lintel over the upper lights of
    // the long convent fronts at the nearer tiers.
    if (wall.width>22 && y>4) wall.panel('granite',u,y+tall+.05,w+.52,.26,.19);
    if (fine && (wall.width>31 || Math.abs(wall.edge.x)>30)) {
      for (const sign of [-1,1]) wall.panel('granite',u+sign*(w/2+.1),y,.2,tall,.165);
    }
  };
  storey(g,body,'white',body.foot,9.25,wall=>{
    const {edge,width,panel}=wall;
    if (width<5) return false;
    const north=edge.z<-45 && edge.w>80;
    const cloister=Math.abs(edge.x)<13 && edge.z<1 && edge.z>-19 && width>17 && width<20;
    if (north) {
      const door=edge.x-43.25;
      panel('granite',door,.18,4.52,5.25,.126);
      panel('granite',door,-.08,5.5,.32,.27);
      panel('dark',door,.3,2.77,4.65,.18);
      panel('granite',door,4.96,4.93,.44,.255);
      crown(g,wall,door,5.42,5.25,1.31,fine);
      archedBay(g,wall,'granite','dark',door,6.74,1.08,.54,.62,segments,.24);
      for (const x of [12,19.5,27,34.5,40.5,46.2]) panel('granite',edge.x-x,.12,.76,8.94,.186);
    }
    bays(width,cloister?5:Math.max(1,Math.floor(width/[5.36,5.9,7.2][tier])),(u,pitch)=>{
      const [x]=edge.at(u);
      if (north && x>9 || edge.z<-45 && edge.x>48) return;
      if (cloister && tier<2) archedBay(g,wall,'granite','dark',u,.25,2.37,1.99,1.2,segments,.24);
      else window(wall,u,1.38,1.23,1.83);
      window(wall,u,5.29,1.34,2.36);
      // Ember s0 r52: granite pilaster strips on the bay divisions
      // of the long convent fronts (nearer tiers).
      if (!tier && width>48 && pitch>3) panel('granite',u-pitch/2+.22,.25,.44,8.75,.2);
    });
    if (!north) panel('granite',0,4.27,width,.34,.23);
    panel('granite',0,8.54,width,.46,.24);
    // Ember r5: granite plinth course, corner quoins on the long
    // fronts and a sparse dentil course under the eaves belt.
    if (tier<2) panel('granite',0,body.foot+.28,width-1.4,.58,.22);
    if (!tier) bays(width-2,Math.max(1,Math.ceil((width-2)/5.4)),u=>
      panel('granite',u,8.12,.54,.4,.24));
    if (width>22) for (const s of [-1,1])
      panel('granite',s*(width/2-.78),.2,.9,8.9,.2);
    return true;
  });
}

// The church rises above the convent front. The single east tower
// sits inside the survey projection. Each bell hangs from its own lintel.
export function nave(g,church,h,tier) {
  const segments=[10,8,4][tier];
  storey(g,{rings:[church]},'granite',9.25,14.85,wall=>{
    const {edge,width,panel}=wall;
    if (width<9) return false;
    bays(width,Math.max(1,Math.round(width/7.42)),(u,pitch)=>{
      archedBay(g,wall,'granite','dark',u,9.78,1.92,2.61,.91,segments,.27);
      if (tier<2) panel('granite',u,9.46,2.78,.32,.238);
      // Ember s0 r52: hood lintel over each nave lancet crown and
      // pilaster strips between the bays at the nearer tiers.
      if (!tier && width>30) panel('granite',u,13.36,2.85,.3,.24);
      if (tier<2) panel('granite',u-pitch/2+.4,9.44,.77,5.12,.21);
    });
    panel('granite',0,14.08,width,.54,.247);
    return true;
  });
  const x=65.62,z=-34.63;
  storey(g,block(x,z,8.15,10.64),'granite',14.85,23.48,wall=>{
    const {width,panel}=wall;
    archedBay(g,wall,'granite','dark',0,18.83,4.35,2.44,1.32,segments,.34);
    panel('granite',0,18.42,5,.34,.26);
    panel('granite',0,17.28,width,.34,.22);
    panel('iron',0,21.57,.29,1.36,.18);
    panel('iron',0,20.22,1.34,1.38,.2);
    panel('iron',0,19.89,1.88,.37,.229);
    panel('iron',0,19.61,.35,.3,.189);
    for (const y of [18.19,22.94]) panel('granite',0,y,width,.35,.26);
    if (tier<2) for (const s of [-1,1]) panel('granite',s*(width/2-.49),15.1,.78,7.69,.2);
    // Ember s0 r52: dentil row under the tower cornice belt
    // (near tier).
    if (!tier) bays(width-1,4,u=>panel('granite',u,22.48,.42,.44,.24));
    return true;
  });
  prism(g,'granite',block(x,z,8.36,10.86).rings,23.48,23.89);
  turned(g,'granite',x,23.89,z,[[0,4.02],[.59,3.55],[1.27,1.52],[1.81,.61],[1.87,0]],segments*2);
  cross(g,'iron',x,h,z,1.3);
}
