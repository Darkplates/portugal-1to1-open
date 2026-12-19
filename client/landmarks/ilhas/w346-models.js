import { frieze } from './inscriptions.js';
import { triangulatePolygon } from '../../buildings/polygon.js';
import { edgeFrame } from './civic.js';
import { masonry, bay, pane } from './frontages.js';
import { bellTower, crossAt } from './parish-fronts.js';
import { block, pitched, clock, entranceFrame } from './survey-fronts.js';
import { facadeProfiles } from './facade-profiles.js';
import { facadePlinth } from './facade-plinth.js';
import { profile26 } from './facade-profiles-r26.js';
import { profile27 } from './facade-profiles-r27.js';
import { profile28 } from './facade-profiles-r28.js';

const stone = 'basalt';
const lime = { wall:'white', stone };
const plain = ['white',stone,'dark','tile'];

export const additions = {
  'torre-solmar': [solmar,plain,{}, { white:0xe6e1d4, dark:0x314858 }],
  'torre-do-relogio-da-horta': [hortaClock,plain],
  'farol-da-ponta-garca': [garca,['white',stone,'red','dark']],
  'igreja-inglesa-do-funchal': [trinity,plain],
  'museu-da-electricidade-casa-da-luz': [casaLuz,plain,{}, { tile:0xa16b56 }],
  'teatro-angrense': [angrense,['accent','white',stone,'dark'],{}, { accent:0xe9a793 }],
  'museu-da-baleia': [whaleMuseum,plain,{}, { white:0xe9e5d6, tile:0xa9aea9, dark:0x264758 }],
  'teatro-micaelense': [theatre,plain,{}, { white:0xf0e3c9, tile:0x79584b }],
  'museu-de-angra-do-heroismo': [convent,plain],
  'torre-da-urzelina': [ruin,plain,{}, { white:0xbcaf94, tile:0x837969 }],
  'ermida-da-mae-de-deus': [chapel,plain],
  'igreja-do-colegio-dos-jesuitas-ponta-delgada': [college,plain],
};

const world = batch => batch.face({ at:(x,y,z)=>[x,y,-z] });
const base = layout => Math.min(-.6,...layout.grades)-.35;

function shell(batch, layout, h, finish, draw, profiles, lock=h) {
  const ring = layout.parts.main.rings[0], top = world(batch);
  const { points,indices } = triangulatePolygon(ring.flat(),[]);
  const vertex = i => [points[i][0],h,points[i][1]];
  for (let i=0;i<indices.length;i+=3)
    top.triangle(finish,vertex(indices[i+2]),vertex(indices[i+1]),vertex(indices[i]));
  for (let i=0;i<ring.length;i++) {
    const axis = edgeFrame(ring,i,i+1);
    const foot=base(layout);
    const seat=profiles ? facadePlinth(batch,axis,profiles[i],foot,lock) : undefined;
    draw(seat?.face ?? batch.face(axis),i,axis.w/2,foot,h,seat?.plinth);
  }
}

// Closed roof lanterns and stage houses. The lower edge overlaps the slab.
function attic(batch, l,r,z,d,y,h,finish) {
  const f = batch.face({ at:(x,v,t)=>[x,v,z+t] });
  block(f,finish,l,r,y,h,d);
}

function glass(f,w,y,h,n,tier,depth=tier ? 0 : .46) {
  for (let i=0;i<n;i++) {
    const l = w*(2*i/n-1), r = w*(2*(i+1)/n-1);
    const jamb = Math.min(.38,(r-l)*.14);
    f.rect('white',l,l+jamb,y,h);
    pane(f,l+jamb,r-jamb,y,h,tier===2 ? 0 : depth,stone,!tier,false);
    f.rect('white',r-jamb,r,y,h);
  }
}

// Turn an inset band back into the plane before it reaches either
// survey corner. This also handles the short faces at concave joints.
function returnedBand(f,w,low,mid,high,depth,lower,upper) {
  const inset=Math.min(w*.2,depth*2.1);
  const left=[-w+inset,mid,depth], right=[w-inset,mid,depth];
  f.quad(lower,[-w,low],[w,low],right,left);
  f.triangle(lower,[-w,low],left,[-w,mid]);
  f.triangle(lower,[w,low],[w,mid],right);
  f.quad(upper,left,right,[w,high],[-w,high]);
  f.triangle(upper,[-w,mid],left,[-w,high]);
  f.triangle(upper,right,[w,mid],[w,high]);
}

// The downhill gallery exposes an extra floor above the harbour. The
// inland wing sits against the high side of the same sloping site.
function whaleMuseum(g,layout,entry,tier) {
  const batch = masonry(g);
  shell(batch,layout,8.6,'tile',(f,i,w,y,h,plinth)=>{
    const harbour = i===16 || i===17;
    const floor = harbour ? -3.4 : 4.12;
    if (i===16 && tier!==2) {
      plinth(stone,-7.12);
      glass(f,w,-7.12,-4.18,tier ? 4 : 7,tier,.27);
      f.rect(stone,-w,w,-4.18,floor);
    } else plinth(stone,floor);
    if (w<3 || (tier===2 && !harbour)) return f.rect('white',-w,w,floor,h);
    if (harbour) {
      glass(f,w,floor,.6,tier===2 ? 3 : 7,tier,tier ? .19 : .73);
      f.rect('white',-w,w,.6,3.63);
      returnedBand(f,w,3.63,3.82,3.98,.14,stone,stone);
      if (i===16 && !tier) frieze(f,-w,w,3.98,5.61,'MUSEU DA BALEIA',stone,'white',0);
      else f.rect(stone,-w,w,3.98,5.61);
    } else f.rect('white',-w,w,floor,5.61);
    glass(f,w,5.61,7.88,tier===2 ? 2 : Math.ceil(w/2.5),tier);
    f.rect(stone,-w,w,7.88,8.04);
    f.rect('white',-w,w,8.04,h);
  },facadeProfiles[entry.id],5.61);
  // The tall exhibition volume rises over the seaward glazing. Its
  // shallow roof breaks below the continuous cap line.
  attic(batch,-29,18,-16,10,8.55,entry.heightM-.28,'white');
  hip(batch,-29,18,-26,-16,entry.heightM-.28,entry.heightM);
  attic(batch,-4,21,32,38,8.55,10.36,'white');
  if (tier!==2) for (let i=0;i<4;i++) attic(batch,-2,19,29-i*8,3,10.32,11.06,stone);
  batch.finish();
}

// Largo de Sao Joao. The recessed doors support the long sign fascia.
// The fly tower is set behind the public foyer.
function theatre(g,layout,entry,tier) {
  const batch = masonry(g);
  shell(batch,layout,11.8,'tile',(f,i,w,y,h,plinth)=>{
    plinth(stone,.16);
    if (i===1) {
      const n = tier===2 ? 5 : 7;
      for (let j=0;j<n;j++) {
        const a = w*(2*j/n-1), b = w*(2*(j+1)/n-1);
        const outer = j===0 || j===n-1;
        if (outer) {
          f.rect('white',a,b,.16,9.24);
          continue;
        }
        f.rect(stone,a,a+.48,.16,9.24);
        f.rect(stone,b-.48,b,.16,9.24);
        const l = a+.48, r = b-.48;
        pane(f,l,r,.16,3.33,tier===2 ? 0 : tier ? .72 : 1.34,stone,!tier,true);
        f.quad(stone,[l,3.33],[r,3.33],[r,3.78,.44],[l,3.78,.44]);
        f.rect('white',l,r,3.78,4.24,.44);
        f.quad(stone,[l,4.24,.44],[r,4.24,.44],[r,4.24],[l,4.24]);
        pane(f,l,r,4.24,8.84,[.42,.16,0][tier],stone,!tier,false);
        f.rect('white',l,r,8.84,9.24);
      }
      if (!tier) frieze(f,-w,w,9.24,11.44,'TEATRO MICAELENSE',stone,'white',0);
      else f.rect(stone,-w,w,9.24,11.44);
      f.rect('white',-w,w,11.44,h);
    } else {
      f.rect('white',-w,w,.16,6.21);
      if (tier===2) f.rect(stone,-w,w,6.21,8.24);
      else glass(f,w,6.21,8.24,tier ? 4 : 7,tier,tier ? 0 : .28);
      f.rect('white',-w,w,8.24,h);
    }
  },facadeProfiles[entry.id],3.33);
  // The square corner tower reads from the Largo. Keep its roof ridge
  // at the registered high point and set the fly loft below it.
  attic(batch,-20.4,-14.5,14.74,7.44,11.76,entry.heightM-1.08,'white');
  hip(batch,-20.4,-14.5,7.3,14.74,entry.heightM-1.08,entry.heightM);
  attic(batch,-13.7,13.7,6,14,11.76,13.08,'white');
  batch.finish();
}

// Independent four-slope tile roofs follow each arm of the convent.
// Each rectangle is inscribed in the corresponding masonry wing.
function hip(batch,l,r,a,b,h,peak,finish='tile') {
  const f = world(batch);
  const p = [[l,h,a],[l,h,b],[r,h,b],[r,h,a]];
  const x = (l+r)/2, z = (a+b)/2, inset = Math.min(r-l,b-a)*.4;
  const [u,v] = r-l>b-a ? [[l+inset,peak,z],[r-inset,peak,z]] : [[x,peak,a+inset],[x,peak,b-inset]];
  const ridge = r-l>b-a ? [u,u,v,v] : [u,v,v,u];
  for (let i=0;i<4;i++) {
    const j = (i+1)%4;
    if (ridge[i]===ridge[j]) f.triangle(finish,p[i],p[j],ridge[i]);
    else f.quad(finish,p[i],p[j],ridge[j],ridge[i]);
  }
}

function convent(g,layout,entry,tier) {
  const batch = masonry(g);
  shell(batch,layout,7.24,'tile',(f,i,w,y,h,plinth)=>{
    const front = i===19, sill = Math.max(.18,Math.min(1.82,layout.grades[i]));
    plinth(stone,sill);
    if (w<1.6 || (tier===2 && !front)) return f.rect('white',-w,w,sill,h);
    returnedBand(f,w,h-.31,h-.14,h,.13,stone,'white');
    const n = front ? 5 : Math.ceil(w/(tier ? 3.8 : 2.44));
    for (let j=0;j<n;j++) {
      const l = w*(2*j/n-1), r = w*(2*(j+1)/n-1);
      const door = front && j===2;
      if (tier===2) bay(f,lime,l,r,sill,h-.31,door,false,false,false);
      else {
        const spring=door ? 4.18 : 3.77;
        bay(f,lime,l,r,sill,spring,door,!tier && front,!tier && front,door);
        if (front) f.rect(stone,l,r,spring,spring+.22);
        bay(f,lime,l,r,spring+(front?.22:0),h-.31,false,!tier && front,false,false);
      }
    }
  },facadeProfiles[entry.id],5.2);
  for (const bounds of [[-43.4,35.9,-13.93,-4.88],[-28,-18.54,-4.88,22.26],
    [-5.62,8,-4.88,18.79],[28.5,39.76,-4.88,29.52],[-43.51,-37,-26.1,-13.93],
    [-12.54,-5.62,12.41,18.77]]) hip(batch,...bounds,7.24,entry.heightM);
  batch.finish();
}

// Four open arches with deep stone soffits. The tower lost the adjoining
// nave, so the interior walls and the broken parapet are visible too.
function ruin(g,layout,entry,tier) {
  const batch = masonry(g), depth = .56;
  shell(batch,layout,4.24,stone,(f,i,w,y,h)=>{
    f.rect(stone,-w,w,y,1.96);
    f.rect('white',-w,w,1.96,h-.42);
    f.rect(stone,-w,w,h-.42,h);
    const r = 1.18, spring = 7.72, n = [12,6,4][tier];
    for (const sign of [-1,1]) {
      const l = sign<0 ? -w : r, u = sign<0 ? -r : w;
      f.rect('white',l,u,h,spring);
      f.rect(stone,l,u,spring,9.44);
      // Inset the inner face at the four slightly skew survey corners.
      const left = Math.max(l,-w+.03), right = Math.min(u,w-.03);
      f.quad(stone,[right,h,depth],[left,h,depth],[left,9.44,depth],[right,9.44,depth]);
      const near = sign<0 ? 0 : depth, far = depth-near;
      f.quad(stone,[r*sign,h,near],[r*sign,h,far],[r*sign,spring,far],[r*sign,spring,near]);
    }
    const arch = (j,d=0) => [r*Math.cos(j*Math.PI/n),spring+r*Math.sin(j*Math.PI/n),d];
    for (let j=0;j<n;j++) {
      const a = arch(j), b = arch(j+1), c = arch(j+1,depth), d = arch(j,depth);
      f.quad(stone,c,d,a,b);
      f.quad('white',b,a,[a[0],9.44],[b[0],9.44]);
      f.quad(stone,d,c,[c[0],9.44,depth],[d[0],9.44,depth]);
    }
    const count = tier===2 ? 2 : 5;
    for (let j=0;j<count;j++) {
      const a = w*(2*j/count-1), b = w*(2*(j+1)/count-1);
      const top = entry.heightM-.18*((i*2+j*3)%6);
      block(f,j%2 ? 'tile' : stone,Math.max(a,-w+.03),Math.min(b,w-.03),9.44,top,depth);
    }
  });
  batch.finish();
}

// The crest is a thin masonry wall seated in the roof, with a returned
// cornice along the silhouette and a cross centred on the upper landing.
function crest(batch,axis,w,y,h,tier,emblem=false) {
  const f = batch.face({at:(u,v,z)=>axis.at(u,v,z-.07)});
  const half = tier===2 ? [[-w,y+.91],[-w*.48,h-1.42]] :
    [[-w,y+.91],[-w*.8,y+1.15],[-w*.61,y+1.52],[-w*.44,h-1.43],[-w*.32,h-.67],[-w*.18,h-.17]];
  const path = [...half,[-.2,h],[.2,h],...half.reverse().map(([x,v])=>[-x,v])];
  for (let i=1;i<path.length;i++) {
    const [a,p] = path[i-1], [b,q] = path[i];
    f.quad('white',[a,y],[b,y],[b,q-.42],[a,p-.42]);
    f.quad(stone,[a,p-.42],[b,q-.42],[b,q],[a,p]);
    f.quad(stone,[a,p],[b,q],[b,q,.44],[a,p,.44]);
    f.quad('white',[b,y,.44],[a,y,.44],[a,p,.44],[b,q,.44]);
  }
  for (const u of [-w,w]) f.quad(stone,[u,y],[u,y,.44],[u,y+.91,.44],[u,y+.91]);
  if (emblem && !tier) {
    // Ember S1 R71: a stone-ringed dark medallion set in the crest.
    const cx=0, cy=y+2.35, outer=.74, inner=.56, n=10;
    const point=(r,t,depth)=>[cx+r*Math.cos(t),cy+r*Math.sin(t),depth];
    for (let i=0; i<n; i++) {
      const t0=i*2*Math.PI/n, t1=(i+1)*2*Math.PI/n;
      f.quad(stone,point(inner,t0,-.045),point(outer,t0,-.045),
        point(outer,t1,-.045),point(inner,t1,-.045));
      f.triangle('dark',[cx,cy,-.015],point(inner,t0,-.015),point(inner,t1,-.015));
    }
  }
  crossAt(f,stone,0,h,1.18);
}

function nave(g,layout,tier,h,draw,profiles,dress=false) {
  const batch = masonry(g), part = layout.parts.main, axis = edgeFrame(part.rings[0],0,1);
  pitched(batch,part,0,base(layout),h,1.75,axis.w/2,(f,i,w,y,top)=>{
    const step = -.46;
    if(profiles) {
      const seat=facadePlinth(batch,edgeFrame(part.rings[0],i,i+1),profiles[i],y,step);
      seat.plinth(stone,step);
      f=seat.face;
    } else f.rect(stone,-w,w,y,step);
    if (dress && !tier) {
      // Ember R53 second pass (Colégio dos Jesuítas only): ashlar-segment
      // the eave band on the surveyed plane with pale joints.
      const segs=Math.max(1,Math.ceil(2*w/2.2));
      for(let s=0;s<segs;s++){
        const l=-w+2*w*s/segs, r=l+2*w/segs, e=s<segs-1?r-.1:r;
        f.rect(stone,l,e,top-.48,top);
        if(s<segs-1) f.rect('white',r-.1,r,top-.48,top);
      }
    } else f.rect(stone,-w,w,top-.48,top);
    if (!i) return draw(f,w,step,top-.48);
    if (w<2.8 || tier===2) return f.rect('white',-w,w,step,top-.48);
    if (dress && !tier) {
      // Ember R53: denser side lights (2.25 m pitch) over a segmented
      // stone sill course at the head of the plinth band.
      const n = Math.ceil(w/2.25);
      for (let j=0;j<n;j++) {
        const l = w*(2*j/n-1), r = w*(2*(j+1)/n-1), m=(l+r)/2;
        f.rect('white',l,r,step,h*.32-.26);
        f.rect(stone,l,m-.06,h*.32-.26,h*.32);
        f.rect('white',m-.06,m+.06,h*.32-.26,h*.32);
        f.rect(stone,m+.06,r,h*.32-.26,h*.32);
        bay(f,lime,l,r,h*.32,top-.48,false,!tier,false,!tier);
      }
      return;
    }
    const n = Math.ceil(w/2.65);
    for (let j=0;j<n;j++) {
      const l = w*(2*j/n-1), r = w*(2*(j+1)/n-1);
      f.rect('white',l,r,step,h*.32);
      bay(f,lime,l,r,h*.32,top-.48,false,!tier,false,!tier);
    }
  });
  return { batch,axis };
}

function chapel(g,layout,entry,tier) {
  const { batch,axis } = nave(g,layout,tier,7.26,(f,w,y,h)=>{
    for (const [a,b] of [[-w,-2.14],[2.14,w]]) {
      f.rect(stone,a,a+.39,y,h);
      f.rect(stone,b-.39,b,y,h);
      bay(f,lime,a+.39,b-.39,y,h,false,!tier,false,!tier);
    }
    bay(f,lime,-2.14,2.14,y,4.12,true,!tier,!tier,true);
    returnedBand(f,2.14,4.12,4.31,4.48,.24,stone,'white');
    bay(f,lime,-2.14,2.14,4.48,h,false,!tier,false,false);
  },profile28[entry.id]);
  crest(batch,axis,4.86,7.26,10.98,tier);
  bellTower(batch,axis,{tower:[-7.18,2.46,1.97,'dome'],stone,eave:7.26},entry.heightM,tier);
  batch.finish();
}

function college(g,layout,entry,tier) {
  const { batch,axis } = nave(g,layout,tier,13.07,(f,w,y,h)=>{
    // Ember R53: the front wing pilaster strips are coursed ashlar with
    // pale lime joints at the near tier, partitioned in place.
    const strip=(x0,x1)=>{
      if(tier) return f.rect(stone,x0,x1,y,h);
      let foot=y;
      while(foot<h-.01){
        const nxt=Math.min(h,foot+2.07), joint=Math.min(nxt-.22,h);
        f.rect(stone,x0,x1,foot,Math.max(foot,joint));
        if(nxt<h) f.rect('white',x0,x1,joint,nxt);
        foot=nxt;
      }
    };
    for (const [a,b] of [[-w,-8],[8,w]]) {
      strip(a,a+.56);
      strip(b-.56,b);
      bay(f,lime,a+.56,b-.56,y,6.42,false,!tier,false,false);
      bay(f,lime,a+.56,b-.56,6.42,h,false,!tier,false,false);
    }
    for (let j=0;j<3;j++) {
      const a = -8+j*16/3, b = a+16/3;
      for (const l of [a,b-.55]) {
        if (tier) f.rect(stone,l,l+.55,y,h);
        else {
          let foot = y;
          for (const level of [1.01,5.48,10.96]) {
            f.rect(stone,l,l+.55,foot,level);
            f.rect('white',l,l+.55,level,level+.26);
            foot = level+.26;
          }
          f.rect(stone,l,l+.55,foot,h);
        }
      }
      const l=a+.55,r=b-.55, step=j===1 ? 6.05 : 5.57;
      bay(f,{wall:stone,stone:'white'},l,r,y,step,true,!tier,!tier,true);
      f.quad(stone,[l,step],[r,step],[r,step+.35,.24],[l,step+.35,.24]);
      f.quad('white',[l,step+.35,.24],[r,step+.35,.24],[r,6.62],[l,6.62]);
      bay(f,lime,l,r,6.62,h,false,!tier,!tier,true);
      // Ember R53: a stone mullion divides each tall centre window.
      if(!tier) f.rect(stone,(l+r)/2-.07,(l+r)/2+.07,6.62,h);
    }
  },profile28[entry.id],true);
  crest(batch,axis,8.02,13.07,entry.heightM-1.18,tier,true);
  const f = batch.face(axis);
  for (const u of [-11.9,-8.84,8.84,11.9]) {
    block(f,stone,u-.38,u+.38,13.07,14.62,.76);
    block(f,stone,u-.21,u+.21,14.62,15.46,.42);
  }
  batch.finish();
}

// Round 11. All horizontal coordinates are in the surveyed entrance frame.
// Radial sections run counterclockwise when viewed from above.
export function turned(batch,x,z,n,profile) {
  const f = world(batch);
  const p = (i,y,r) => [x+r*Math.cos(i*2*Math.PI/n),y,z-r*Math.sin(i*2*Math.PI/n)];
  for (let i=0;i<n;i++) {
    for (let k=1;k<profile.length;k++) {
      const [y,r] = profile[k-1], [h,s,material] = profile[k];
      const m = typeof material==='function' ? material(i) : material;
      if (s===0) f.triangle(m,p(i,y,r),p(i+1,y,r),[x,h,z]);
      else f.quad(m,p(i,y,r),p(i+1,y,r),p(i+1,h,s),p(i,h,s));
    }
  }
}

function solmar(g,layout,entry,tier) {
  const batch = masonry(g);
  // Three projecting wings share an uninterrupted floor line. Recess
  // glazing on the tips and keep the re-entrant joints solid.
  shell(batch,layout,132,stone,(f,i,w,y,h,plinth)=>{
    const tip = i===2 || i===5 || i===8;
    plinth(stone,.36);
    const podium=4.8, a=w-.81;
    if (!tier) {
      // Near tier: panel joints divide the podium-height side walls
      // into bays under the uninterrupted floor line.
      for (const s of [-1,1]) {
        const l=s<0?-w:a, r=s<0?-a:w;
        f.rect('white',l,r,podium,h);
        const segs=Math.max(2,Math.ceil((r-l)/4.2));
        for(let j=0;j<segs;j++){
          const u=l+(r-l)*j/segs, v=u+(r-l)/segs, e=j<segs-1?v-.09:v;
          f.rect('white',u,e,.36,podium);
          if(j<segs-1) f.rect('dark',v-.09,v,.36,podium);
        }
      }
    } else {
      f.rect('white',-w,-a,.36,h);
      f.rect('white',a,w,.36,h);
    }
    if (tip && tier!==2) pane(f,-a,a,.36,3.96,[.94,.56][tier],stone,!tier,true);
    else if (!tier) {
      // Ember S1 R71: two recessed storefront bays with a stone pier
      // and a pale transom band on each non-tip wing.
      const pier=.22;
      for (const [l,r] of [[-a,-pier],[pier,a]]) {
        f.rect('dark',l,r,.36,2.72);
        f.rect('white',l,r,2.72,2.84);
        f.rect('dark',l,r,2.84,3.96);
      }
      f.rect(stone,-pier,pier,.36,3.96);
    } else f.rect('dark',-a,a,.36,3.96);
    if (!tier) {
      // Ember S1 R71: coursed basalt blocks with pale joints on the
      // podium belt at every elevation.
      const segs=Math.max(2,Math.ceil(2*a/5.5));
      for (let j=0;j<segs;j++) {
        const l=-a+2*a*j/segs, r=-a+2*a*(j+1)/segs, e=j<segs-1?r-.08:r;
        f.rect(stone,l,e,3.96,podium);
        if (j<segs-1) f.rect('white',r-.08,r,3.96,podium);
      }
    } else f.rect(stone,-a,a,3.96,podium);
    const floors = tier===2 ? 7 : 21;
    for (let j=0;j<floors;j++) {
      const step = (h-podium)/floors, u = podium+j*step, v = u+step;
      const sill = u+step*.29, head = v-step*.12;
      f.rect('white',-a,a,u,sill);
      if (tier===2) {
        f.rect('dark',-a,a,sill,v);
        continue;
      }
      f.rect(j%3===2 && tip ? 'white' : stone,-a,a,head,v);
      if (tip && !tier) {
        pane(f,-a,a,sill,head,.84,stone,true,false);
      } else {
        const half = tier ? .28 : .54;
        f.rect('dark',-a,-half,sill,head);
        if (!tier && j<14) {
          // Stone mullion divides the pale centre pane of the lower
          // floor windows, the band read from the street.
          f.rect('white',-half,-.07,sill,head);
          f.rect(stone,-.07,.07,sill,head);
          f.rect('white',.07,half,sill,head);
        } else f.rect('white',-half,half,sill,head);
        f.rect('dark',half,a,sill,head);
      }
    }
  },profile27[entry.id],4.8);
  attic(batch,-5.7,5.7,5.1,12.4,131.94,entry.heightM-.64,'white');
  attic(batch,-5.7,5.7,5.1,12.4,entry.heightM-.64,entry.heightM,stone);
  batch.finish();
}

// Each face of the clock tower is split in the OSM data. Keep both
// tangents and cut the dial and bell opening at the surveyed midpoint.
function hortaClock(g,layout,entry,tier) {
  const batch = masonry(g), ring = layout.parts.main.rings[0];
  shell(batch,layout,16.3,stone,()=>{});
  for (const start of [0,2,4,6]) {
    const axis = entranceFrame([...ring,ring[0]],start,true);
    const f = batch.face(axis), a = -axis.left, b = axis.right;
    f.rect(stone,a,b,base(layout),.58);
    f.rect(stone,a,a+.48,.58,15.77);
    f.rect(stone,b-.48,b,.58,15.77);
    const l = a+.48, r = b-.48;
    if (start===6 && tier!==2) bay(f,lime,l,r,.58,6.6,true,!tier,!tier,true);
    else f.rect('white',l,r,.58,6.6);
    f.rect(stone,l,r,6.6,7.02);
    if (tier===2) f.rect('white',l,r,7.02,10.87);
    else {
      const face = batch.face({...axis,at:(x,y,z)=>axis.at(1.63*x,8.94+1.63*y,z)});
      const radius = .94*1.63;
      f.rect('white',l,r,7.02,8.94-radius);
      f.rect('white',l,-radius,8.94-radius,8.94+radius);
      f.rect('white',radius,r,8.94-radius,8.94+radius);
      f.rect('white',l,r,8.94+radius,10.87);
      clock(face,0,stone);
    }
    f.rect(stone,l,r,10.87,11.38);
    bay(f,lime,l,r,11.38,15.77,false,!tier,!tier,tier!==2);
    f.rect(stone,a,b,15.77,16.3);
  }
  for (const x of [-3.23,3.23]) for (const z of [-3.18,3.18])
    turned(batch,x,z,4,[[16.3,.44],[17.31,.44,'white'],[18.12,0,stone]]);
  turned(batch,0,0,tier===2 ? 4 : 8,[[16.3,3.45],[17.2,3.04,'white'],
    [18.74,1.7,'white'],[19.35,.4,stone],[entry.heightM,0,stone]]);
  batch.finish();
}

function garca(g,layout,entry,tier) {
  const batch = masonry(g);
  shell(batch,layout,9.94,'white',(f,i,w,y,h)=>{
    f.rect(stone,-w,w,y,.42);
    if (i===0) pane(f,-w,w,.42,2.52,tier ? 0 : .21,stone,false,true);
    else f.rect('white',-w,w,.42,2.52);
    if (tier!==2 && i%5===0) {
      f.rect('white',-w,w,2.52,5.92);
      pane(f,-w,w,5.92,7.15,tier ? 0 : .19,stone,false,false);
      f.rect('white',-w,w,7.15,h);
    } else f.rect('white',-w,w,2.52,h);
  });
  const n = [24,16,8][tier];
  turned(batch,0,0,n,[[9.94,3.42],[10.23,3.42,stone],[10.23,1.94,'white'],
    [10.98,1.94,'red'],[11.12,2.04,'red'],[12.64,2.04,i=>i%4===0 ? 'red' : 'dark'],
    [12.87,2.18,'red'],[13.64,.72,'red'],[entry.heightM,0,'red']]);
  if (tier!==2) {
    for (let i=0;i<n;i++) {
      const t = i*Math.PI*2/n;
      turned(batch,3.16*Math.cos(t),3.16*Math.sin(t),4,[[10.23,.055],[11.03,.055,stone]]);
    }
    turned(batch,0,0,n,[[10.99,3.2],[11.1,3.2,stone],[11.1,3.1,stone]]);
  }
  batch.finish();
}

function trinity(g,layout,entry,tier) {
  const batch = masonry(g), ring = layout.parts.main.rings[0];
  const axis = edgeFrame(ring,0,1);
  shell(batch,layout,4.62,'tile',(f,i,w,y,h,plinth)=>{
    plinth(stone,.42);
    if (!tier) {
      // Near tier: shadow groove under an ashlar-segmented white
      // frieze closing every elevation below the eaves. Ember R54:
      // the groove itself is segmented into dark blocks with stone
      // joints and the frieze pitch tightens to 2.4 m.
      {
        const gsegs=Math.max(1,Math.ceil(2*w/5));
        for(let j=0;j<gsegs;j++){
          const l=-w+2*w*j/gsegs, r=l+2*w/gsegs, e=j<gsegs-1?r-.09:r;
          f.rect('dark',l,e,4.03,4.18);
          if(j<gsegs-1) f.rect(stone,r-.09,r,4.03,4.18);
        }
      }
      const segs=Math.max(2,Math.ceil(2*w/2.4));
      for(let j=0;j<segs;j++){
        const l=-w+2*w*j/segs, r=l+2*w/segs, e=j<segs-1?r-.09:r;
        f.rect('white',l,e,4.18,h);
        if(j<segs-1) f.rect(stone,r-.09,r,4.18,h);
      }
    } else f.rect('white',-w,w,4.03,h);
    if (i!==0) {
      if (tier===2) return f.rect('white',-w,w,.42,4.03);
      const n = 3;
      for (let j=0;j<n;j++) bay(f,lime,w*(2*j/n-1),w*(2*(j+1)/n-1),.42,4.03,false,!tier,false,true);
      return;
    }
    for (const [a,b] of [[-w,-6.41],[6.41,w]]) {
      if (!tier) {
        // Paired round-headed lights either side of a stone pier on
        // the temple front wings at street level. Ember R54: the
        // pier is coursed in stone blocks with pale joints and each
        // light gains a stone mullion over its recessed pane.
        const mid=(a+b)/2;
        bay(f,lime,a,mid-.3,.42,4.03,false,!tier,false,true);
        {
          let foot=.42;
          for(const level of [1.63,2.84]){
            f.rect(stone,mid-.3,mid+.3,foot,level);
            f.rect('white',mid-.3,mid+.3,level,level+.18);
            foot=level+.18;
          }
          f.rect(stone,mid-.3,mid+.3,foot,4.03);
        }
        bay(f,lime,mid+.3,b,.42,4.03,false,!tier,false,true);
        const wy=.42+(4.03-.42)*.21, wh=.42+(4.03-.42)*.62;
        for(const c of [(a+mid-.3)/2,(mid+.3+b)/2]) f.rect(stone,c-.06,c+.06,wy,wh);
      } else bay(f,lime,a,b,.42,4.03,false,!tier,false,true);
    }
    // Floor, ceiling and returns close the deep portico recess.
    const u = 6.41, d = 2.91;
    f.quad(stone,[-u,.42],[u,.42],[u,.42,d],[-u,.42,d]);
    f.quad('white',[-u,4.03,d],[u,4.03,d],[u,4.03],[-u,4.03]);
    f.quad('white',[-u,.42],[-u,.42,d],[-u,4.03,d],[-u,4.03]);
    f.quad('white',[u,.42,d],[u,.42],[u,4.03],[u,4.03,d]);
    const inner = batch.face({at:(x,v,z)=>axis.at(x,v,z-d)});
    for (let j=0;j<3;j++) {
      bay(inner,lime,u*(2*j/3-1),u*(2*(j+1)/3-1),.42,4.03,j===1,!tier,false,false);
      // Ember R54: a stone mullion divides each portico back light.
      if (!tier) {
        const c=u*(2*j/3-1)+u/3;
        inner.rect(stone,c-.06,c+.06,.42+(4.03-.42)*.21,.42+(4.03-.42)*.62);
      }
    }
  },profile28[entry.id],.42);
  for (const u of [-5.62,-1.92,1.92,5.62]) {
    const [x,,z] = axis.at(u,0,-.61);
    turned(batch,x,z,[12,8,4][tier],[[.42,.51],[.78,.51,stone],[.86,.34,'white'],
      [3.61,.3,'white'],[3.84,.5,'white'],[4.03,.5,stone]]);
  }
  const front = batch.face(axis);
  // The Doric entablature and inner tympanum remain distinct against
  // the roof. The cut-back finish keeps the pediment on its wall.
  front.quad(stone,[-6.72,4.62],[6.72,4.62],[5.39,4.86],[-5.39,4.86]);
  front.triangle('white',[-5.39,4.86],[5.39,4.86],[0,5.84]);
  front.triangle('tile',[6.72,4.62,.46],[-6.72,4.62,.46],[0,5.84,.46]);
  for (const x of [-6.72,6.72]) {
    const a = x<0 ? [x,4.62] : [0,5.84], b = x<0 ? [0,5.84] : [x,4.62];
    front.quad(stone,a,b,[...b,.46],[...a,.46]);
  }
  turned(batch,0,0,[24,12,8][tier],[[4.62,5.8],[4.92,5.8,'white'],[5.07,5.62,stone],
    [5.51,4.32,'tile'],[5.88,2.4,'tile'],[entry.heightM,0,'tile']]);
  batch.finish();
}

// The turbine hall and the set-back wing occupy different facade planes.
function casaLuz(g,layout,entry,tier) {
  const batch = masonry(g);
  shell(batch,layout,7.23,'tile',(f,i,w,y,h,plinth)=>{
    plinth(stone,.2);
    if (!tier) {
      // Dressed eave course over the turbine hall band, ashlar-segmented
      // (Ember R53 second pass): pale joints in the white band and dark
      // joints in the stone cap, partitioned on the surveyed plane.
      const segs=Math.max(1,Math.ceil(2*w/16));
      for(let s=0;s<segs;s++){
        const l=-w+2*w*s/segs, r=l+2*w/segs, e=s<segs-1?r-.12:r;
        f.rect('white',l,e,6.78,6.95);
        if(s<segs-1) f.rect('dark',r-.12,r,6.78,6.95);
        f.rect(stone,l,e,7.05,h);
        if(s<segs-1) f.rect('white',r-.12,r,7.05,h);
      }
      f.rect('dark',-w,w,6.95,7.05);
    } else f.rect('white',-w,w,6.78,h);
    const front = i===3 || i===5 || i===6 || i===7;
    if (w<1.6 || (tier===2 && !front)) return f.rect('white',-w,w,.2,6.78);
    const n = Math.ceil(w/(tier===2 ? 4.15 : 2.56));
    for (let j=0;j<n;j++) {
      const l = w*(2*j/n-1), r = w*(2*(j+1)/n-1);
      if (!tier && front) {
        // Frontage jambs gain a stone capital under the eave course;
        // Ember R53: the jamb stones are coursed in two blocks with a
        // pale lime joint between them, on the surveyed plane.
        for(const [a,b] of [[l,l+.25],[r-.25,r]]){
          f.rect(stone,a,b,.2,2.96);
          f.rect('white',a,b,2.96,3.08);
          f.rect(stone,a,b,3.08,5.84);
          f.rect('white',a,b,5.84,6.78);
        }
      } else {
        f.rect(stone,l,l+.25,.2,6.78);
        f.rect(stone,r-.25,r,.2,6.78);
      }
      const door = i===5 && j===0;
      if (!front || door) bay(f,lime,l+.25,r-.25,.2,6.78,door,!tier,!tier && front,false);
      else {
        const a=l+.48,b=r-.48, lower=1.18, head=5.96, depth=[.36,.25,0][tier];
        if (!tier) {
          // Shadowed sill course under the tall hall windows.
          f.rect('white',l+.25,r-.25,.2,1.0);
          f.rect('dark',l+.25,r-.25,1.0,lower);
        } else f.rect('white',l+.25,r-.25,.2,lower);
        f.rect('white',l+.25,r-.25,head,6.78);
        f.rect('white',l+.25,a,lower,head);
        f.rect('white',b,r-.25,lower,head);
        if (tier===2) pane(f,a,b,lower,head,0,stone,false,false);
        else {
          const x=(a+b)/2;
          pane(f,a,x-.072,lower,head,depth,'white',true,false);
          pane(f,x+.072,b,lower,head,depth,'white',true,false);
          f.rect('white',x-.072,x+.072,lower,head);
          // Ember R53: a dark transom bar divides the tall hall panes.
          if(!tier) f.rect('dark',a,b,3.48,3.62);
        }
      }
    }
  },profile26[entry.id],4.6);
  for (const x of [-18.56,-9.41,-.26,8.89]) hip(batch,x,x+9.07,-15.86,15.28,7.23,entry.heightM);
  batch.finish();
}

function angrense(g,layout,entry,tier) {
  const batch = masonry(g);
  const rose = { wall:'accent', stone:'white' };
  shell(batch,layout,13.85,stone,(f,i,w,y,h,plinth)=>{
    plinth(stone,.23);
    if (!tier) {
      // Ashlar-segmented cornice band closing every elevation.
      const segs=Math.max(2,Math.ceil(2*w/5));
      for(let s=0;s<segs;s++){
        const l=-w+2*w*s/segs, r=l+2*w/segs, e=s<segs-1?r-.12:r;
        f.rect('white',l,e,13.26,h);
        if(s<segs-1) f.rect(stone,r-.12,r,13.26,h);
      }
    } else f.rect('white',-w,w,13.26,h);
    if (i!==1) {
      if (tier===2) return f.rect('accent',-w,w,.23,13.26);
      if (!tier) {
        // Side and rear walls at the near tier: a shadowed string
        // course across the blank ground floor and a segmented white
        // sill course under the upper window row. Ember R54: a
        // segmented basalt plinth band and coursed stone pilasters
        // at alternate joints break up the blank ground floor.
        const psegs=Math.max(1,Math.ceil(2*w/4.2));
        for(let j=0;j<psegs;j++){
          const a=-w+2*w*j/psegs, b=a+2*w/psegs, e=j<psegs-1?b-.09:b;
          f.rect(stone,a,e,.23,.83);
          if(j<psegs-1) f.rect('dark',b-.09,b,.23,.83);
        }
        f.rect('accent',-w,w,.83,3.8);
        for(let j=1;j<psegs;j+=2){
          const x=-w+2*w*j/psegs;
          f.rect(stone,x-.18,x+.18,.83,3.44);
          f.rect('white',x-.18,x+.18,3.44,3.62);
          f.rect(stone,x-.18,x+.18,3.62,3.8);
        }
        f.rect('dark',-w,w,3.8,3.94);
        f.rect('accent',-w,w,3.94,7.1);
        const segs=Math.max(2,Math.ceil(2*w/6));
        for(let s=0;s<segs;s++){
          const l=-w+2*w*s/segs, r=l+2*w/segs, e=s<segs-1?r-.1:r;
          f.rect('white',l,e,7.1,7.42);
          if(s<segs-1) f.rect(stone,r-.1,r,7.1,7.42);
        }
      } else f.rect('accent',-w,w,.23,7.42);
      const n = Math.ceil(w/(tier?2.45:2.1));
      for (let j=0;j<n;j++) bay(f,rose,w*(2*j/n-1),w*(2*(j+1)/n-1),7.42,13.26,false,!tier,false,false);
      return;
    }
    if (!tier) {
      // Ember S0 R70: alternating basalt quoins clasp both ends of the
      // street front below the name frieze, inside the blank corners.
      const step=(10.48-.23)/17;
      for (let k=0;k<17;k++) {
        const y0=.23+k*step, y1=y0+step-.04, wide=k%2===0 ? .58 : .34;
        f.rect(stone,-w,-w+wide,y0,y1);
        f.rect(stone,w-wide,w,y0,y1);
      }
    }
    for (let j=0;j<5;j++) {
      const l = w*(2*j/5-1), r = w*(2*(j+1)/5-1);
      bay(f,rose,l,r,.23,4.94,j===2,!tier,!tier,j===2);
      const inset=.22;
      if (!tier) {
        // Ember R54: both string bands are ashlar-segmented in place,
        // following the existing sloped quads between the bays.
        const wBot=t=>[l+t*(r-l),4.94,0], wTop=t=>[l+inset+t*(r-l-2*inset),5.19,.25];
        const aTop=t=>[l+t*(r-l),5.34,0];
        for(const [material,lo,hi] of [['white',wBot,wTop],['accent',wTop,aTop]])
          for(const [t0,t1,m] of [[0,.47,material],[.47,.53,'dark'],[.53,1,material]])
            f.quad(m,lo(t0),lo(t1),hi(t1),hi(t0));
      } else {
        f.quad('white',[l,4.94],[r,4.94],[r-inset,5.19,.25],[l+inset,5.19,.25]);
        f.quad('accent',[l+inset,5.19,.25],[r-inset,5.19,.25],[r,5.34],[l,5.34]);
      }
      bay(f,rose,l,r,5.34,10.48,false,!tier,!tier,tier!==2);
    }
    if (!tier) frieze(f,-w,w,10.48,12.24,'TEATRO ANGRENSE','accent','white',0);
    else f.rect('accent',-w,w,10.48,12.24);
    for(let j=0;j<5;j++) {
      const l=-w+2*w*j/5,r=l+2*w/5,m=(l+r)/2;
      f.rect('accent',l,m-.24,12.24,13.26);
      f.rect('accent',m+.24,r,12.24,13.26);
      f.rect('white',m-.24,m+.24,12.24,12.55);
      f.rect('dark',m-.24,m+.24,12.55,13.05);
      f.rect('white',m-.24,m+.24,13.05,13.26);
    }
  },profile27[entry.id],4.94);
  // A raised centre bay breaks the cornice above the theatre name.
  const axis = edgeFrame(layout.parts.main.rings[0],1,2);
  const front = batch.face(axis), n = tier===2 ? 2 : 4;
  const point = i => [-3.45+6.9*i/n,14.18+1.28*(1-Math.abs(2*i/n-1))];
  for (let i=0;i<n;i++) {
    const [a,y] = point(i), [b,h] = point(i+1);
    front.quad('accent',[a,13.85],[b,13.85],[b,h-.24],[a,y-.24]);
    front.quad('white',[a,y-.24],[b,h-.24],[b,h],[a,y]);
    front.quad('white',[a,y],[b,h],[b,h,.48],[a,y,.48]);
    front.quad('accent',[b,13.85,.48],[a,13.85,.48],[a,y,.48],[b,h,.48]);
  }
  for (const x of [-3.45,3.45]) {
    const z = x<0 ? .48 : 0;
    front.quad('white',[x,13.85,z],[x,13.85,.48-z],[x,14.18,.48-z],[x,14.18,z]);
  }
  // Keep the stage tower and hall roof within the tapering rear wall.
  attic(batch,-7.3,4.61,-2.1,10.84,13.84,entry.heightM-.45,'accent');
  attic(batch,-7.3,4.61,-2.1,10.84,entry.heightM-.45,entry.heightM,'white');
  hip(batch,-2.42,12.08,-1.96,19.86,13.85,16.28,stone);
  batch.finish();
}
