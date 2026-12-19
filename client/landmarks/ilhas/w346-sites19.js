import { fortFootings } from './rampart-surveys.js';
import { masonry, pane, bay, buildPart, elevations } from './frontages.js';
import { edgeFrame } from './civic.js';
import { shell, range } from './w346-rebuilt.js';
import { turned } from './w346-models.js';
import { block } from './survey-fronts.js';

const stone='basalt', lime='white', trim='trim', tile='tile';
const palette=[lime,trim,tile,'dark'];
export const sites19={
  'casa-colombo':[colombo,palette,{}, {white:0xf0d29a,trim:0x874c38,dark:0x293d37}],
  'casa-de-abrigo-do-pico-ruivo':[refuge,palette,{}, {trim:0x66544a,dark:0x244439,tile:0x99432c}],
  'forte-de-sao-bras':[bras,[stone,lime,'dark',tile]],
};

// Domed sentry houses sit inside the bastion points, entirely above
// the stone deck. The red roofs follow the four edges of the open court.
function bras(g,{parts:[part]},entry,tier,ctx) {
  const b=masonry(g);
  const fine=!['low','medium'].includes(ctx.settings?.quality);
  buildPart(g,b,part,elevations[entry.id],entry.heightM,tier,fine && !tier,fortFootings[entry.id][0]);
  const deck=7.85;
  const court={rings:[part.rings[1]]};
  for(let i=0;i<4;i++) {
    const w=edgeFrame(court.rings[0],i,i+1).w/2;
    range(b,court,i,-w+.07,w-.07,.05,6.42,deck,9.58);
  }
  for(const [x,z] of [[52.9,51.25],[-34.61,50.28],[55.83,-46.34],[-62.81,-26.91]]) {
    const n=[10,7,5][tier];
    turned(b,x,z,n,[[deck,1.05],[8.17,1.16,stone],[8.32,1.01,lime]]);
    const ring=Array.from({length:n},(_,i)=>[x+1.01*Math.cos(i*2*Math.PI/n),z-1.01*Math.sin(i*2*Math.PI/n)]);
    for(let i=0;i<n;i++) {
      const axis=edgeFrame(ring,i,i+1),f=b.face(axis),w=axis.w/2;
      if(tier || i%2) f.rect(stone,-w,w,8.32,9.18);
      else {
        f.rect(stone,-w,w,8.32,8.51);
        f.rect(stone,-w,w,9.01,9.18);
        f.rect(stone,-w,-.11,8.51,9.01);
        f.rect(stone,.11,w,8.51,9.01);
        pane(f,-.11,.11,8.51,9.01,.22,lime,false,false);
      }
    }
    turned(b,x,z,n,[[9.18,1.01],[9.33,1.15,lime],[9.68,.84,stone],[10,0,stone]]);
  }
  b.finish();
}

// Plaster, jambs and shutters replace the wall between the same endpoints.
// Keep the painted leaves connected to the inside of the reveal.
function shutter(f,l,r,y,h,tier,wall,frame,door=false,leaves=false) {
  const x=(l+r)/2,w=Math.min((r-l)*(door ? .29 : .17),door ? .86 : .59);
  const a=x-w,c=x+w,p=y+(h-y)*(door ? .045 : .25),q=y+(h-y)*.83;
  const s=Math.min(.16,w*.29),d=tier ? 0 : door ? .36 : .22;
  const sill=Math.max(y,p-s);
  for(const [u,v] of [[l,a-s],[c+s,r]]) {
    if(!leaves || tier===2) {
      f.rect(wall,u,v,y,h);
      continue;
    }
    const leaf=u===l?v-.48:u;
    f.rect(wall,u,v,y,p);
    f.rect(wall,u,v,q,h);
    f.rect(wall,u,leaf,p,q);
    f.rect(wall,leaf+.48,v,p,q);
    f.rect('dark',leaf,leaf+.48,p,q);
  }
  if(sill>y) f.rect(wall,a-s,c+s,y,sill);
  f.rect(wall,a-s,c+s,q+s,h);
  f.rect(frame,a-s,c+s,sill,p);
  f.rect(frame,a-s,c+s,q,q+s);
  f.rect(frame,a-s,a,p,q);
  f.rect(frame,c,c+s,p,q);
  pane(f,a,c,p,q,d,frame,!tier && !door,door);
}

function colombo(g,{parts:[p]},entry,tier) {
  const b=masonry(g), eave=5.56;
  shell(b,p,-1.3,eave,tile,(f,i,w,y,h)=>{
    if(i!==1 && (tier===2 || w<1.38)) return f.rect(lime,-w,w,y,h);
    f.rect(trim,-w,w,y,.23);
    f.rect(trim,-w,w,h-.21,h);
    f.rect(trim,-w,w,2.77,2.93);
    const n=i===1 ? 3 : Math.ceil(w/2.42);
    for(let j=0;j<n;j++) {
      const l=w*(2*j/n-1),r=w*(2*(j+1)/n-1);
      const door=i===1 && j===1;
      if(door) bay(f,{wall:lime,stone:trim},l,r,.23,2.77,true,!tier,false,tier!==2);
      else shutter(f,l,r,.23,2.77,i===1 ? tier : 1,lime,trim,false,i===1);
      shutter(f,l,r,2.93,h-.21,tier,lime,trim,false,i===1);
    }
  });
  // The stepped return has a shorter, lower ridge of its own.
  range(b,p,1,-4.65,4.02,.04,12.11,eave,entry.heightM);
  range(b,p,1,4.02,8.36,2.65,8.22,eave,6.69);
  const axis=edgeFrame(p.rings[0],1,2);
  const f=b.face({at:(x,y,t)=>axis.at(x,y,t-8.8)});
  block(f,trim,-3.69,-3.01,eave,6.92,.68);
  block(f,lime,-3.77,-2.93,6.92,7.15,.84);
  b.finish();
}

function refuge(g,{parts:[p]},entry,tier) {
  const b=masonry(g),eave=3.41;
  shell(b,p,-1.3,eave,tile,(f,i,w,y,h)=>{
    const publicSide=i>=1 && i<=3;
    if(w<1.25 || (tier===2 && !publicSide)) return f.rect(trim,-w,w,y,h);
    f.rect(trim,-w,w,y,.26);
    f.rect(lime,-w,w,h-.27,h);
    const n=publicSide ? (i===2?1:2) : Math.ceil(w/2.6);
    for(let j=0;j<n;j++) {
      const l=w*(2*j/n-1),r=w*(2*(j+1)/n-1);
      shutter(f,l,r,.26,h-.27,publicSide ? tier : 1,trim,lime,i===2);
    }
  });
  range(b,p,3,-11.03,2.55,.09,9.38,eave,entry.heightM);
  range(b,p,8,-4.48,4.47,.07,8.48,eave,4.95);
  range(b,p,7,-2.89,2.84,.08,1.93,eave,4.31);
  const f=b.face({at:(x,y,t)=>[x,y,-.15+t]});
  block(f,trim,-7.76,-7.12,eave,5.12,.64);
  block(f,lime,-7.84,-7.04,5.12,entry.heightM,.8);
  b.finish();
}
