import { rebaseFooting } from './fort-footings.js';
import { fortFootings } from './rampart-surveys.js';
import { frieze } from './inscriptions.js';
import { masonry, pane, bay } from './frontages.js';
import { edgeFrame } from './civic.js';
import { roof, walls, box } from './w346-coast.js';
import { hip, windows } from './w346-public.js';
import { turned } from './w346-models.js';
import { block } from './survey-fronts.js';
import { crossAt } from './parish-fronts.js';
import { facadeProfiles } from './facade-profiles.js';
import { facadePlinth } from './facade-plinth.js';

const stone='basalt';
const historic=['white',stone,'tile','dark'];
export const rebuilt = {
  'reids-palace':[reids,['accent','white','dark','tile'],{}, {accent:0xd49792,dark:0x34494a}],
  'museu-cr7':[waterfront,['white','red',stone,'dark'],{}, {red:0xb63b35,dark:0x24292d}],
  'gruta-do-carvao':[cave,historic,{}, {dark:0x254539}],
  'convento-da-esperanca':[esperanca,historic,{}, {dark:0x234338}],
  'capelinha-do-calhau':[calhau,historic,{}, {dark:0x214936}],
  'palacio-de-sao-lourenco':[lourenco,historic],
  'farol-do-ilheu-de-cima':[cima,['white',stone,'tile','dark'],{}, {tile:0xb03627,dark:0x324d57}],
  'igreja-de-sao-pedro-funchal':[pedro,historic],
};

// The original surveys already store positions in landmark space.
// Drop only the third ordinate (ground), never the part's outline.
export function shell(batch,part,base,eave,material,draw,footings,lock=eave) {
  const rings=part.rings.map(r=>r.map(([x,z])=>[x,z]));
  roof(batch,rings,()=>eave,material);
  walls(batch,{parts:{main:{rings}}},(f,i,w,a,b,hole)=>{
    const row=!hole ? footings?.[i] : undefined;
    const frame=row ? rebaseFooting(edgeFrame(rings[0],i,i+1),base,lock,row) : undefined;
    draw(frame?batch.face(frame):f,i,w,base,eave,hole);
  });
}

// A hipped roof in the frame of a surveyed edge. Inward distances are
// positive, unlike the z coordinates in the model's horizontal plane.
export function range(batch,part,i,l,r,start,end,y,h) {
  const axis=edgeFrame(part.rings[0],i,i+1);
  hip({face:()=>batch.face({at:(x,v,t)=>axis.at(x,v,-t)})},l,r,-end,-start,y,h);
}

// Recess only the public elevations in the near model. Carry the
// rhythm through the middle tier without the jamb returns.
export function lights(f,w,y,h,n,depth,wall='white',trim=stone) {
  for (let j=0;j<n;j++) {
    const l=w*(2*j/n-1), r=w*(2*(j+1)/n-1), s=Math.min(.57,(r-l)*.19);
    f.rect(wall,l,l+s,y,h);
    pane(f,l+s,r-s,y,h,depth,trim,false,false);
    f.rect(wall,r-s,r,y,h);
  }
}

function banded(f,w,y,h,tier,front,rows=2) {
  f.rect(stone,-w,w,y,.42);
  if (w<1.6 || (tier===2 && !front)) return f.rect('white',-w,w,.42,h);
  const step=(h-.42)/rows;
  for (let k=0;k<rows;k++) {
    const v=.42+k*step;
    f.rect('white',-w,w,v,v+step*.23);
    lights(f,w,v+step*.23,v+step*.8,tier===2 ? 1 : Math.ceil(w/2.5),front && !tier ? .24 : 0);
    f.rect('white',-w,w,v+step*.8,v+step*.94);
    f.rect(stone,-w,w,v+step*.94,v+step);
  }
}

function reids(g,{parts:{main}},entry,tier) {
  const b=masonry(g);
  shell(b,main,-17,21.7,'tile',(f,i,w,y,h)=>{
    const publicFace=[4,11,16,21,25,27,35,36,38].includes(i);
    f.rect('accent',-w,w,y,-.15);
    if (w<2 || (tier===2 && !publicFace)) return f.rect('accent',-w,w,-.15,h);
    const n=tier===2 ? 1 : Math.ceil(w/(tier ? 6 : 3.35));
    const levels=tier===2 ? 2 : tier ? 3 : 5, step=(h+.15)/levels;
    for (let k=0;k<levels;k++) {
      const v=k*step-.15;
      f.rect('accent',-w,w,v,v+step*.24);
      if (publicFace && !tier && !k && g.detail>=2 && (i===21 || i===36)) {
        for (let j=0;j<n;j++) bay(f,{wall:'accent',stone:'white'},w*(2*j/n-1),w*(2*(j+1)/n-1),
          v+step*.24,v+step*.95,true,true,false,true);
      } else {
        const d=!tier && publicFace && ((g.detail>=2 && k%2===0) || k===0) ? .47 : 0;
        lights(f,w,v+step*.24,v+step*.84,n,d,'white','white');
        f.rect('accent',-w,w,v+step*.84,v+step*.95);
      }
      f.rect('white',-w,w,v+step*.95,v+step);
    }
  });
  range(b,main,36,-28.5,29.3,.32,13.2,21.7,entry.heightM);
  range(b,main,21,-10.9,10.9,0.27,16.18,21.7,24.85);
  range(b,main,16,-8.7,8.7,.4,8.25,21.7,24.1);
  hip(b,-18.7,1.8,-28,20.5,21.7,24.94);
  hip(b,-5,14,22,36,21.7,24.65);
  b.finish();
}

function waterfront(g,{parts:[part]},entry,tier) {
  const b=masonry(g);
  const outer=part.rings[0];
  shell(b,part,-5,13.32,stone,(f,i,w,y,h,hole)=>{
    if (hole) return f.rect(stone,-w,w,y,h);
    const axis=edgeFrame(outer,i,i+1);
    const seat=facadePlinth(b,axis,facadeProfiles[entry.id][i],y,4.2);
    const end=[8,9,10,11].includes(i);
    seat.plinth(stone,.3);
    f=seat.face;
    const economy=g.detail===0;
    const pitch=economy && !end ? (tier ? 8.5 : 6.4) : tier ? 6 : 3.3;
    const count=tier===2 ? 1 : Math.ceil(w/pitch);
    if (w<1.7) return f.rect('red',-w,w,.3,h);
    if (i===9 && !tier) {
      const door=2.84;
      f.rect(stone,-w,-door,.3,4.2);
      f.rect(stone,door,w,.3,4.2);
      pane(f,-door,door,.3,4.2,.92,'white',true,true);
    } else lights(f,w,.3,4.2,count,tier ? 0 : .38,stone);
    f.rect('dark',-w,w,4.2,4.53);
    f.rect('red',-w,w,4.53,5.25);
    for (const v of [5.25,9.25]) {
      const depth=end && tier!==2 && (!economy || i===9) ? (tier ? .31 : .56) : 0;
      lights(f,w,v,v+2.55,count,depth,'red');
      f.rect('red',-w,w,v+2.55,v+3.53);
      const top=v===5.25 ? 9.25 : h;
      if (end) {
        const low=v+3.53, high=v+3.72, inset=.24;
        const left=[-w+inset,high,.18], right=[w-inset,high,.18];
        f.quad('dark',[-w,low],[w,low],right,left);
        f.triangle('dark',[-w,low],left,[-w,high]);
        f.triangle('dark',[w,low],[w,high],right);
        f.quad('white',left,right,[w,top],[-w,top]);
        f.triangle('white',[-w,high],left,[-w,top]);
        f.triangle('white',right,[w,high],[w,top]);
      } else f.rect('white',-w,w,v+3.53,top);
    }
  });
  box(b,1,13,-22,30,13.32,entry.heightM,'white');
  box(b,-13,3,56,17,13.32,13.93,'red');
  if (tier<2) for (let j=0;j<6;j++) box(b,-12,2,55-2.7*j,.36,13.93,14,'white');
  b.finish();
}

function cave(g,{parts:[part]},entry,tier) {
  const b=masonry(g);
  shell(b,part,-1.25,4,'tile',(f,i,w,y,h)=>{
    f.rect(stone,-w,w,y,.46);
    f.rect(stone,-w,w,3.72,h);
    if (i!==1) {
      if (tier===2 || i===3) return f.rect('white',-w,w,.46,3.72);
      return windows(f,-w,w,.46,3.72,2,tier);
    }
    for (const [l,r] of [[-w,-1.98],[1.98,w]]) {
      windows(f,l,r,.46,3.72,1,tier);
    }
    f.rect('white',-1.98,-1.62,.46,3.72);
    f.rect('white',1.62,1.98,.46,3.72);
    if (!tier) frieze(f,-1.62,1.62,3.08,3.72,'GRUTA',stone,'white',0);
    else f.rect(stone,-1.62,1.62,3.08,3.72);
    pane(f,-1.62,1.62,.46,3.08,1.13,stone,!tier,true);
    const n=[4,2,1][tier];
    for (let j=0;j<n;j++) {
      const d=j*.9/n, end=(j+1)*.9/n, level=.46+.36*(j+1)/n;
      f.quad(stone,[-1.62,level-.36/n,d],[1.62,level-.36/n,d],[1.62,level,d],[-1.62,level,d]);
      f.quad(stone,[-1.62,level,d],[1.62,level,d],[1.62,level,end],[-1.62,level,end]);
    }
    f.quad(stone,[-1.62,.82,.9],[1.62,.82,.9],[1.62,.82,1.13],[-1.62,.82,1.13]);
  });
  hip(b,-4.58,4.58,-3.46,3.46,4,entry.heightM);
  b.finish();
}

// Bell chamber on a square drum. A stepped stone cornice supports
// the curved cap and the foot of the cross.
function tower(b,x,z,w,eave,h,tier,fine) {
  const ring=[[x-w,z+w],[x+w,z+w],[x+w,z-w],[x-w,z-w]];
  for (let i=0;i<4;i++) {
    const f=b.face(edgeFrame(ring,i,i+1));
    f.rect('white',-w,w,eave,h-6.64);
    f.rect(stone,-w,w,h-6.64,h-6.32);
    windows(f,-w,w,h-6.32,h-3.1,1,tier,[],!tier && (fine || i===0));
    f.rect(stone,-w,w,h-3.1,h-2.67);
  }
  roof(b,[ring],()=>h-2.67,stone);
  turned(b,x,z,[16,10,6][tier],[[h-2.67,w*.95],[h-2.08,w*.94,'white'],[h-1.42,w*.7,'tile'],[h-.8,0,'tile']]);
  crossAt(b.face({at:(u,y,t)=>[x+u,y,z+.08+t]}),stone,0,h-.96,.96);
}

function esperanca(g,{parts},entry,tier) {
  const b=masonry(g);
  for (const [key,h] of [['convent',11.6],['chapel',10.2],['annex',7.3],['main',10.5]]) {
    shell(b,parts[key],-2.3,h,'tile',(f,i,w,y,top,hole)=>{
      if (key==='main' && i===3) {
        f.rect(stone,-w,w,y,.42);
        windows(f,-w,w,.42,5.3,3,tier,[1],true);
        f.rect(stone,-w,w,5.3,5.71);
        windows(f,-w,w,5.71,top,3,tier,[],true);
      } else if (hole && !tier && w>4) {
        f.rect(stone,-w,w,y,.42);
        windows(f,-w,w,.42,5.82,Math.ceil(w/4),1,[],g.detail>=2 && i===0);
        f.rect('white',-w,w,5.82,top);
      } else if (tier===1 && !hole && w>6) {
        f.rect('white',-w,w,y,top*.49);
        lights(f,w,top*.49,top*.77,Math.ceil(w/4),0);
        f.rect('white',-w,w,top*.77,top);
      } else if (w<4 || tier || hole || (key==='convent' && g.detail<2 && i>18)) f.rect('white',-w,w,y,top);
      else banded(f,w,y,top,tier,key==='annex' || key==='chapel');
    });
  }
  hip(b,-6.18,6.21,-10.65,5.06,10.5,13.1);
  hip(b,-.58,5.56,33.2,41.54,10.2,12.68);
  hip(b,9.78,18.8,8.05,18.32,7.3,8.84);
  // Ranges around the three open cloisters.
  hip(b,-33.12,-22.11,-17.29,17.92,11.6,13.91);
  hip(b,-54.5,-48.3,-24.95,19.36,11.6,13.54);
  hip(b,-37.01,-22.88,21.36,37.36,11.6,13.91);
  hip(b,-47.21,-33.94,10.23,19.69,11.6,13.7);
  tower(b,-3.48,7.82,2.63,10.5,entry.heightM,tier,g.detail>=2);
  b.finish();
}

function calhau(g,{parts:[part]},entry,tier) {
  const b=masonry(g);
  shell(b,part,-.68,2.59,stone,(f,i,w,y,h)=>{
    if (i!==0) return f.rect(stone,-w,w,y,h);
    f.rect(stone,-w,w,y,.13);
    windows(f,-w,w,.13,h,1,tier,[0],true);
    if (!tier) {
      // The iron grille spans the recess from jamb to jamb.
      const opening=w*.66;
      f.rect('white',-opening,opening,.91,.958);
      for (let j=-3;j<=3;j++) f.rect('white',j*.18-.021,j*.18+.021,.17,.91);
    }
  });
  // Irregular taper from the four surveyed corners to the rock summit.
  const f=b.face({at:(x,y,t)=>[x,y,-t]});
  const outline=part.rings[0], n=tier ? 1 : 3;
  const layer=(i,k)=>{
    const j=Math.floor(i/n), t=(i%n)/n;
    const a=outline[j%4], c=outline[(j+1)%4];
    const radius=k===0 ? 1 : k===1 ? .79+.12*Math.sin(5*i) : .22;
    return [(a[0]+t*(c[0]-a[0]))*radius,k===0 ? 2.59 : k===1 ? 3.75+.39*Math.cos(i*4) : 4.77,
      (a[1]+t*(c[1]-a[1]))*radius];
  };
  for (let i=0;i<n*4;i++) {
    const j=(i+1)%(4*n);
    for (let k=0;k<2;k++) f.quad(stone,layer(i,k),layer(j,k),layer(j,k+1),layer(i,k+1));
    f.triangle(stone,layer(i,2),layer(j,2),[0,4.77,0]);
  }
  crossAt(b.face({at:(x,y,t)=>[x,y,.08+t]}),'white',0,4.77,entry.heightM-4.77);
  b.finish();
}

function lourenco(g,{parts},entry,tier) {
  const b=masonry(g), main=parts[0];
  shell(b,main,-4.95,13.3,'tile',(f,i,w,y,h)=>{
    if (i===17) {
      f.rect(stone,-w,w,y,2.96);
      for (const v of [3,8]) {
        f.rect('white',-w,w,v-.04,v+.44);
        windows(f,-w,w,v+.44,v+4.96,tier===2 ? 5 : 11,tier);
      }
      f.rect(stone,-w,w,12.96,h);
    } else if (w>5 && !tier) banded(f,w,y,h,tier,false);
    else {
      f.rect(stone,-w,w,y,2.96);
      f.rect('white',-w,w,2.96,h);
    }
  },fortFootings[entry.id][0],2.96);
  range(b,main,17,-28.8,29.9,.26,9.24,13.3,entry.heightM);
  hip(b,-21.45,-10.45,-22,4.85,13.3,16.42);
  hip(b,-8.56,32.89,-21.73,-16.93,13.3,15.72);
  let foundation=1;
  for (let k=1;k<parts.length;k++) {
    const p=parts[k], top=[0,8.4,8.05,8.05,11.9][k];
    shell(b,p,Math.min(p.y,-.35)-.52,top,'white',(f,i,w,y,h)=>{
      f.rect(stone,-w,w,y,k===4 ? 8 : h-1.04);
      f.rect('white',-w,w,k===4 ? 8 : h-1.04,h);
    },p.role==='cistern'?undefined:fortFootings[entry.id][foundation++],top-1.04);
    if (k===1 || k===4) {
      const centre=[p.x,k===1 ? 10.3 : 12.9,p.z];
      const f=b.face({at:(x,y,t)=>[x,y,-t]});
      const ring=p.rings[0];
      for (let i=0;i<ring.length;i++) {
        const [x,z]=ring[i], [u,v]=ring[(i+1)%ring.length];
        f.triangle('tile',[x,top,z],[u,top,v],centre);
      }
    }
  }
  b.finish();
}

function cima(g,{parts},entry,tier) {
  const b=masonry(g);
  for (const [key,index] of [['northWing',0],['southWing',0],['eastWing',1]]) {
    const part=parts[key], y=part.center[2], eave=y+3.4;
    shell(b,part,Math.min(...part.rings[0].map(p=>p[2]))-.45,eave,'tile',(f,i,w,a,h)=>{
      f.rect(stone,-w,w,a,y+.26);
      if (tier===2 || (i!==index && w<6)) return f.rect('white',-w,w,y+.26,h);
      windows(f,-w,w,y+.26,h,w>6 ? 4 : 2,tier,i===index ? [0] : []);
    });
    range(b,part,index,-3.94,3.94,.18,key==='eastWing' ? 4.36 : 24.62,eave,eave+1.35);
  }
  shell(b,parts.main,-3.2,10.8,stone,(f,i,w,y,h)=>{
    f.rect(stone,-w,w,y,.42);
    if (tier===2) return f.rect('white',-w,w,.42,h);
    windows(f,-w,w,.42,4,1,tier,i===2 ? [0] : []);
    windows(f,-w,w,4,7,1,tier);
    windows(f,-w,w,7,10.26,1,tier);
    f.rect(stone,-w,w,10.26,h);
  });
  const n=[16,12,8][tier];
  turned(b,0,0,n,[[10.8,2.1],[11.28,2.1,'white'],[11.43,1.72,'tile'],
    [13.52,1.5,i=>i%4 ? 'dark' : stone],[13.74,1.69,'tile'],
    [14.61,.39,'tile'],[entry.heightM,0,'tile']]);
  b.finish();
}

function pedro(g,{parts:{main}},entry,tier) {
  const b=masonry(g);
  shell(b,main,-1.89,9.4,'tile',(f,i,w,y,h)=>{
    f.rect(stone,-w,w,y,.4);
    if (i===9 || i===13) {
      windows(f,-w,w,.4,5.43,i===9 ? 1 : 3,tier,[i===9 ? 0 : 1],!tier);
      f.rect(stone,-w,w,5.43,5.74);
      windows(f,-w,w,5.74,9.04,i===9 ? 1 : 3,tier,[],!tier);
      f.rect(stone,-w,w,9.04,h);
    } else if (w>2.65 && tier<2) windows(f,-w,w,.4,h,Math.ceil(w/3),tier,[],!tier && g.detail>=2);
    else f.rect('white',-w,w,.4,h);
  });
  hip(b,-17.48,-10.92,-.98,5.29,9.4,11.44);
  hip(b,-10.6,8.52,-3.36,5.3,9.4,12.12);
  hip(b,-5.58,1.68,-9.98,-3.36,9.4,11.63);
  tower(b,11.7,2.82,2.72,9.4,entry.heightM,tier,g.detail>=2);
  b.finish();
}
