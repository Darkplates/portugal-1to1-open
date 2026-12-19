import { fortFootings } from './rampart-surveys.js';
import { masonry, pane, bay } from './frontages.js';
import { edgeFrame } from './civic.js';
import { shell, range } from './w346-rebuilt.js';
import { hip } from './w346-public.js';
import { turned } from './w346-models.js';
import { crossAt } from './parish-fronts.js';
import { footprint, emit, rectangle } from './mesh.js';
import { misericordiaMasonry } from './misericordia-walls.js';

const stone='basalt', lime='white', tile='tile';
const palette=[lime,stone,tile,'dark'];
export const sites17={
  'camara-de-angra':[hall,[lime,'trim',tile,'dark'],{}, {trim:0x57534f}],
  'ermida-da-senhora-da-paz':[paz,[lime,stone,tile,'azulejo'],{dark:'azulejo'}],
  'faja-da-caldeira-de-santo-cristo':[faja,palette],
  'faja-dos-cubres':[faja,palette,{}, {dark:0x294a3d}],
  'fortaleza-de-sao-tiago':[fort,['ochre',stone,tile,'dark'],{}, {ochre:0xe6a533}],
  'misericordia-de-angra':[mercy,[...palette,'trim']],
  'se-do-funchal':[cathedral,[lime,stone,tile,'azulejo'],{dark:stone}],
};

const frame=(part,i)=>edgeFrame(part.rings[0],i,i+1);
const inset=(b,axis,d)=>b.face({at:(x,y,t)=>axis.at(x,y,t-d)});
const world=b=>b.face({at:(x,y,t)=>[x,y,-t]});
const place=(axis,x,d)=>{
  const [u,,v]=axis.at(x,0,-d);
  return [u,v];
};

// Replace the wall panel with its opening. The outward face stays on the
// survey line, including the sill and lintel of the recessed panel.
function opening(f,l,r,y,h,depth,wall=lime,trim=stone,door=false) {
  const x=(l+r)/2, w=(r-l)*(door ? .225:.16), a=x-w,c=x+w;
  const p=y+(h-y)*(door ? .035:.22),q=y+(h-y)*.77;
  const s=Math.min(.21,(p-y)*.7,w*.32);
  f.rect(wall,l,a-s,y,h);
  f.rect(wall,c+s,r,y,h);
  f.rect(wall,a-s,c+s,y,p-s);
  f.rect(wall,a-s,c+s,q+s,h);
  f.rect(trim,a-s,c+s,p-s,p);
  f.rect(trim,a-s,c+s,q,q+s);
  f.rect(trim,a-s,a,p,q);
  f.rect(trim,c,c+s,p,q);
  pane(f,a,c,p,q,depth,trim,false,door);
}

// A solid pediment with a returned crown. The back is tied to the roof.
function crest(b,axis,x,w,y,h,trim,curved=false) {
  const f=inset(b,axis,.035);
  const n=curved ? 12 : 2;
  const profile=j=>{
    const t=j*2/n-1;
    return [x+t*w,y+.28+(h-y-.28)*(curved ? .5+.5*Math.cos(t*Math.PI) : 1-Math.abs(t))];
  };
  for(let i=0;i<n;i++) {
    const [l,p]=profile(i),[r,q]=profile(i+1);
    f.quad(lime,[l,y],[r,y],[r,q-.21],[l,p-.21]);
    f.quad(trim,[l,p-.21],[r,q-.21],[r,q],[l,p]);
    f.quad(trim,[l,p],[r,q],[r,q,.39],[l,p,.39]);
    f.quad(lime,[r,y,.39],[l,y,.39],[l,p,.39],[r,q,.39]);
  }
  for(const s of [-1,1]) {
    const a=x+s*w,u=s<0 ? .39:0,v=.39-u;
    f.quad(trim,[a,y,u],[a,y,v],[a,y+.28,v],[a,y+.28,u]);
  }
}

export function radarBody(g,part,entry,tier) {
  const b=masonry(g,'iron'), n=(g.detail?[20,14,9]:[12,9,7])[tier];
  shell(b,part,-.5,3.1,'iron',(f,i,w,y,h)=>{
    if(!tier && i%3===0) opening(f,-w,w,y,h,.22,lime,'iron',i===9);
    else if(tier===1 && i%5===0) bay(f,{wall:lime,stone:'iron'},-w,w,y,h,false,false);
    else f.rect(lime,-w,w,y,h);
  });
  b.finish();
  const drum=masonry(g);
  turned(drum,0,0,n,[[3.1,5.4],[3.58,5.4,lime],[3.58,4.87,'iron'],
    [7.28,4.87,lime],[7.95,5.36,'iron'],[8.3,7.23,lime]]);
  turned(drum,0,0,n,[[8.3,7.23],[8.81,7.4,'iron']]);
  drum.finish();
  const dome=masonry(g), rings=(g.detail?[8,5,3]:[5,3,2])[tier];
  turned(dome,0,0,n,Array.from({length:rings+1},(_,i)=>{
    const a=Math.PI*.5*i/rings;
    return [8.81+(entry.heightM-8.81)*Math.sin(a),i===rings?0:7.4*Math.cos(a),lime];
  }));
  dome.finish();
}

function hall(g,{parts:[part]},entry,tier) {
  const b=masonry(g), axis=frame(part,4), trim='trim';
  shell(b,part,-.4,12.48,tile,(f,i,w,y,h)=>{
    if(i!==4 && (tier===2 || (!g.detail && tier))) return f.rect(lime,-w,w,y,h);
    const n=i===4?7:Math.ceil(w/(g.detail?3.5:6));
    f.rect(trim,-w,w,y,.33);
    for(const [a,c] of [[.33,5.95],[6.36,12.03]]) {
      for(let j=0;j<n;j++) {
        const l=w*(2*j/n-1),r=w*(2*(j+1)/n-1);
        const middle=i===4 && Math.abs(j-3)<=1;
        if(!tier && middle && g.detail) bay(f,{wall:lime,stone:trim},l,r,a,c,true,true,false,true);
        else if((!tier && (g.detail || i===4)) || (tier===1 && i===4)) opening(f,l,r,a,c,tier?0:.24,lime,trim,middle);
        else bay(f,{wall:lime,stone:trim},l,r,a,c,middle,false);
      }
    }
    f.rect(trim,-w,w,5.95,6.36);
    f.rect(trim,-w,w,12.03,h);
  });
  range(b,part,4,-18.31,18.3,.04,21.13,12.48,entry.heightM);
  crest(b,axis,0,8.05,12.48,15.46,trim);
  b.finish();
}

// Aligned with the surveyed seaward edge, rather than the site's X axis.
function mercy(g,{parts:[part]},entry,tier) {
  const b=masonry(g), axis=frame(part,1), m=misericordiaMasonry(g,0);
  const ring=part.rings[0], w=axis.w/2;
  for(let i=0;i<4;i++) {
    const a=ring[i],c=ring[(i+1)%4],n=Math.round(frame(part,i).w/5.2);
    const f=b.face(frame(part,i));
    if(i===1) {
      for(let k=0;k<3;k++) {
        const l=w*(2*k/3-1), r=w*(2*(k+1)/3-1);
        bay(f,{wall:lime,stone:'trim'},l,r,-.12,6.8,true,!tier,false,!tier && k===1);
      }
      f.rect('trim',-w,w,-1.2,-.12);
    }
    if(!tier) m.elevation(a,c,i===1?6.8:-1.2,12.27,[
      ...(i===1?[]:[{sill:3.4,height:1.65,count:n,width:.98}]),
      {sill:7.65,height:2.45,count:n,width:1.18}
    ]);
    else if((tier===1 && g.detail) || i===1) for(let j=0;j<n;j++)
      bay(f,{wall:lime,stone},frame(part,i).w*(j/n-.5),frame(part,i).w*((j+1)/n-.5),i===1?6.8:-1.2,12.27,false,false);
    else f.rect(lime,-frame(part,i).w/2,frame(part,i).w/2,-1.2,12.27);
    f.rect('trim',-frame(part,i).w/2,frame(part,i).w/2,12.27,12.75);
  }
  range(b,part,1,-9.24,9.24,.01,24.93,12.75,16.63);
  crest(b,axis,0,5.6,12.75,17.4,'trim',tier!==2);
  crossAt(inset(b,axis,.12),stone,0,17.18,1.52);
  for(const sign of [-1,1]) {
    const x=sign*5.96, half=3.08;
    const ring=[[-half,.18],[half,.18],[half,6.34],[-half,6.34]].map(([u,d])=>place(axis,x+u,d));
    for(let i=0;i<4;i++) {
      const f=b.face(edgeFrame(ring,i,i+1));
      if(!tier) m.elevation(ring[i],ring[(i+1)%4],12.75,16.63,[{sill:13.45,height:1.65,count:1,width:1.04}]);
      else f.rect(lime,-half,half,12.75,16.63);
      f.rect('trim',-half,half,16.63,17.15);
      bay(f,{wall:lime,stone:'trim'},-half,half,17.15,21.15,false,!tier,false,!tier && !!g.detail);
      f.rect('trim',-half,half,21.15,21.63);
    }
    const [u,v]=place(axis,x,3.26);
    const cap={rings:[ring]};
    shell(b,cap,21.63,21.63,'trim',()=>{});
    turned(b,u,v,[14,9,6][tier],[[21.63,3.03],[22.19,2.88,'trim'],[23.75,1.43,lime],
      [24.04,.47,'trim'],[entry.heightM,0,'trim']]);
  }
  if(!tier) m.finish();
  b.finish();
}

function paz(g,{parts:[part,steps]},entry,tier) {
  const b=masonry(g), axis=frame(part,3);
  shell(b,part,-.6,4.8,tile,(f,i,w,y,h)=>{
    f.rect(stone,-w,w,y,.24);
    f.rect(stone,-w,w,4.55,h);
    if(i===3) for(let j=-1;j<=1;j++)
      bay(f,{wall:lime,stone},(2*j-1)*w/3,(2*j+1)*w/3,.24,4.55,!j,!tier,false,tier!==2);
    else if(w>2 && tier!==2) opening(f,-w,w,.24,4.55,tier?0:.19);
    else f.rect(lime,-w,w,.24,4.55);
  });
  range(b,part,3,-4.75,3.92,.04,8.94,4.8,6.65);
  range(b,part,6,-2.61,2.61,.08,2.8,4.8,5.75);
  range(b,part,9,-1.81,1.81,.06,2.71,4.8,5.92);
  crest(b,axis,0,4.73,4.8,7.13,stone,tier!==2);
  crossAt(inset(b,axis,.1),stone,0,6.94,entry.heightM-6.94);

  // The ten flights follow both surveyed slopes. Landings carry the
  // blue devotional panels, with a stair on either side of the panel.
  const path=steps.path, f=world(b), count=(g.detail?[10,4,1]:[5,2,1])[tier];
  for(let i=0;i<2;i++) {
    const [x,z,y]=path[i], [u,v,h]=path[i+1], runs=i===0?9:1;
    const d=Math.hypot(u-x,v-z);
    const at=(a,t,p)=>[x+(u-x)*t-a*(v-z)/d,p,z+(v-z)*t+a*(u-x)/d];
    const level=t=>y+(h-y)*t;
    // Each run carries the top of its own low cheek walls. The submerged
    // edge reaches below every tread, even on the simplified staircase.
    if(!tier || (g.detail && tier===1)) for(const side of [-1,1]) {
      const point=(t,w,r)=>at(side*(5.05-w),t,level(t)+r);
      const strip=(material,a,c,w,r,u,s)=>{
        const pts=[point(a,w,r),point(c,w,r),point(c,u,s),point(a,u,s)];
        f.quad(material,...(side<0 ? pts.reverse() : pts));
      };
      strip(lime,0,1,.04,-.26,.04,.52);
      strip(stone,0,1,.04,.52,.33,.52);
      strip(lime,0,1,.33,.52,.33,-.26);
      if(!tier && g.detail) {
        // Iron rail on the outside strip, beside the devotional panels.
        strip(stone,0,1,.12,.98,.12,1.08);
        strip(stone,0,1,.12,1.08,.22,1.08);
        strip(stone,0,1,.22,1.08,.22,.98);
        strip(stone,0,1,.22,.98,.12,.98);
        for(let j=0;j<runs;j++) {
          const t=(j+.5)/runs,l=t-.065/d,r=t+.065/d;
          strip(stone,l,r,.14,.52,.14,.98);
          strip(stone,l,r,.20,.98,.20,.52);
          for(const [t,u,v] of [[l,.14,.20],[r,.20,.14]]) {
            const pts=[point(t,u,.52),point(t,v,.52),point(t,v,.98),point(t,u,.98)];
            f.quad(stone,...(side<0 ? pts : pts.reverse()));
          }
        }
      }
    }
    for(let j=0;j<runs;j++) {
      const t=j/runs, end=(j+1)/runs;
      const base=level(t),top=level(end);
      for(let k=0;k<count;k++) {
        const a=t+k/(count*runs),c=t+(k+1)/(count*runs);
        const low=level(a),high=level(c);
        f.quad(stone,at(-5.05,a,low),at(5.05,a,low),at(5.05,a,high),at(-5.05,a,high));
        f.quad(lime,at(-5.05,a,high),at(5.05,a,high),at(5.05,c,high),at(-5.05,c,high));
        for(const s of [-5.05,5.05]) {
          const [l,r]=s<0?[c,a]:[a,c];
          f.quad(stone,at(s,l,base-1.6),at(s,r,base-1.6),at(s,r,high),at(s,l,high));
        }
      }
      if(!g.detail && tier && (tier===2 || j%2)) continue;
      const a=end-.7/d;
      const panel=b.face({at:(s,p,r)=>at(s,a-r/d,p)});
      for(const sign of [-1,1]) {
        const l=sign<0?-5.05:2.33,r=sign<0?-2.33:5.05;
        panel.rect(lime,l,l+.23,top,top+1.48);
        panel.rect(lime,r-.23,r,top,top+1.48);
        panel.rect(lime,l+.23,r-.23,top,top+.19);
        panel.rect(lime,l+.23,r-.23,top+1.28,top+1.48);
        panel.quad(lime,[l,top+1.48],[r,top+1.48],[r,top+1.48,.7],[l,top+1.48,.7]);
        panel.rect('azulejo',l+.23,r-.23,top+.19,top+1.28);
        panel.quad(lime,[r,top,.7],[l,top,.7],[l,top+1.48,.7],[r,top+1.48,.7]);
        for(const x of [l,r]) {
          const u=x===l ? .7:0;
          panel.quad(lime,[x,top,u],[x,top,.7-u],[x,top+1.48,.7-u],[x,top+1.48,u]);
        }
      }
    }
  }
  b.finish();
}

function faja(g,{parts},entry,tier) {
  const b=masonry(g),part=parts[0],cubres=part.rings[0].length===4;
  const front=cubres?2:1,axis=frame(part,front);
  const eave=cubres?5.8:5.34;
  shell(b,part,-1.2,eave,tile,(f,i,w,y,h)=>{
    if(tier===2 && i!==front) return f.rect(lime,-w,w,y,h);
    f.rect(stone,-w,w,y,.33);
    f.rect(stone,-w,w,h-.27,h);
    if(i===front) {
      const x=cubres?0:-1.45;
      f.rect(lime,-w,x-1.49,.33,h-.27);
      bay(f,{wall:lime,stone},x-1.49,x+1.49,.33,h-.27,true,!tier,false,tier!==2);
      f.rect(lime,x+1.49,w,.33,h-.27);
    } else if(w>2.1) {
      const n=Math.ceil(w/2.5);
      for(let k=0;k<n;k++) opening(f,w*(2*k/n-1),w*(2*(k+1)/n-1),.33,h-.27,tier?0:.19);
    } else f.rect(lime,-w,w,.33,h-.27);
  });
  if(cubres) range(b,part,2,-3.85,3.85,.04,13.97,eave,7.89);
  else {
    range(b,part,9,-2.61,2.47,.05,19.1,eave,7.29);
    range(b,part,12,-2.36,2.36,.06,3.92,eave,6.72);
  }
  const x=cubres?0:1.13,half=cubres?1.32:1.6;
  const ring=[[-half,.08],[half,.08],[half,.08+2*half],[-half,.08+2*half]].map(([u,d])=>place(axis,x+u,d));
  const top=entry.heightM-1.88;
  shell(b,{rings:[ring]},eave,top,stone,(f,i,w,y,h)=>{
    f.rect(lime,-w,w,y,h-2.49);
    f.rect(stone,-w,w,h-2.49,h-2.28);
    bay(f,{wall:lime,stone},-w,w,h-2.28,h-.25,false,!tier,false,!tier);
    f.rect(stone,-w,w,h-.25,h);
  });
  const [u,v]=place(axis,x,.08+half);
  turned(b,u,v,tier?6:10,[[top,half],[top+1.25,.25,cubres?tile:stone],[top+1.28,0,stone]]);
  crossAt(inset(b,axis,.08+half-.057),stone,x,top+1.19,.69);
  crest(b,axis,cubres?0:-1.48,cubres?3.79:1.52,eave,cubres?8.21:7.18,stone);

  // Retain every neighbouring house and its original individual datum.
  const surfaces=new Map();
  for(const p of parts.filter(p=>p.role==='house')) {
    const {w,d}=rectangle(p),small=w*d<38;
    const high=p.y+(small?2.45:3.6+(Math.abs(p.id)%4===1?2.42:0));
    const rise=Math.max(.68,Math.min(2.3,Math.min(w,d)*.25));
    const wall=p.id%3===0 || small?stone:lime;
    if(tier || (!g.detail && Math.hypot(p.x,p.z)>52)) {
      footprint(g,p,wall,tile,p.y-.85,high,tier===2 || (!g.detail && tier)?0:rise,w>d?1:0,surfaces);
      continue;
    }
    footprint(g,p,wall,tile,high-.04,high,rise,w>d?1:0,surfaces);
    const edges=p.rings[0].map((_,i)=>frame(p,i));
    const front=edges.reduce((a,b)=>a.w>b.w?a:b);
    for(const axis of edges) {
      const f=b.face(axis),x=axis.w/2;
      if(axis===front) opening(f,-x,x,p.y-.85,high-.04,.17,wall,wall===lime?stone:lime,true);
      else f.rect(wall,-x,x,p.y-.85,high-.04);
    }
  }
  for(const [m,{positions,uvs}] of surfaces) emit(g,m,positions,uvs);
  b.finish();
}

function fort(g,{parts},entry,tier) {
  const b=masonry(g), gold='ochre';
  for(const [index,p] of parts.entries()) {
    if(!index) continue; // perimeter reference, not a second solid battery
    if(p.role==='turret') {
      // The surveyed half-round cutouts leave the lookout centres outside
      // the battery polygons. Carry their own narrow shafts down to grade.
      const level=[13,13,9,9,6][index-10];
      shell(b,p,Math.min(p.y,0)-.7,level+1.15,stone,(f,i,w,y,h)=>{
        f.rect(gold,-w,w,y,level-.24);
        f.rect(stone,-w,w,level-.24,level);
        if(tier===2 || i%3 || (!g.detail && (i || !tier))) f.rect(gold,-w,w,level,h);
        else opening(f,-w,w,level,h,tier?0:.1,gold);
      },fortFootings[entry.id][index-1],level-.24);
      turned(b,p.x,p.z,tier?6:10,[[level+1.15,.72],[level+1.54,.56,tile],[level+2,0,tile]]);
      continue;
    }
    const ramp=p.role==='battery',gate=p.role==='gate';
    // The small uphill battery has a 4 m wall above its own platform.
    // Using four metres above the fort anchor buried its whole crown.
    const top=index===9 ? p.y+p.height : ramp?p.height:gate?5:7.5;
    shell(b,p,Math.min(p.y,0)-.85,top,ramp?stone:tile,(f,i,w,y,h)=>{
      if(ramp) {
        if(tier===2 || w<.88 || (!g.detail && (tier || w<4))) return f.rect(gold,-w,w,y,h);
        f.rect(stone,-w,w,y,.67);
        f.rect(stone,-w,w,h-1.18,h-.91);
        f.rect(gold,-w,w,h-.91,h);
        if(w<(g.detail?3:6) || tier) return f.rect(gold,-w,w,.67,h-1.18);
        const n=Math.ceil(w/(g.detail?3.8:8));
        f.rect(gold,-w,w,.67,h-2.86);
        for(let j=0;j<n;j++)
          opening(f,w*(2*j/n-1),w*(2*(j+1)/n-1),h-2.86,h-1.18,.27,gold);
      } else if((gate && i===0) || (w>2 && tier!==2 && (g.detail || (!tier && i===3)))) {
        bay(f,{wall:gold,stone},-w,w,y,h,true,!tier,false,!tier);
      } else f.rect(gold,-w,w,y,h);
    },fortFootings[entry.id][index-1],ramp?top-.91:top-.22);
    if(index===15) range(b,p,2,-11.31,11.34,.12,9.54,top,top+2);
    if(index===17) range(b,p,4,-3.68,3.66,.12,4.24,top,top+1.64);
    if(index===18) range(b,p,3,-7.77,7.77,.12,7.05,top,top+1.85);
  }
  b.finish();
}

function cathedral(g,{parts},entry,tier) {
  const b=masonry(g), tower=parts[7];
  // The main survey is the union outline. Its component rings follow the
  // nave, transept, aisles, east chapels and square north tower exactly.
  for(let k=1;k<=6;k++) {
    const p=parts[k], top=k===1?23.8:k===4?20:17;
    shell(b,p,-.65,top,tile,(f,i,w,y,h)=>{
      if(k===1 && i<4) {
        // Split the central pointed portal at the original OSM joint.
        if(i===1 || i===2) {
          const s=i===1?1:-1;
          const a=s===1?-w+.39:-w,c=s===1?w:w-.39;
          f.rect(stone,-w,w,y,.21);
          if(s===1) f.rect(stone,-w,a,.21,9);
          else f.rect(stone,c,w,.21,9);
          const z=tier===2?0:.57;
          pane(f,a,c,.21,6.35,z,lime,false,true);
          const l=s===1?6.35:8.81,r=s===1?8.81:6.35;
          f.triangle('azulejo',[a,6.35],[c,6.35],[s*w,8.81]);
          f.quad(stone,[a,l],[c,r],[c,9],[a,9]);
          f.rect(stone,-w,w,9,14);
          // Two halves share the exact central OSM vertex. Fill the space
          // between the recessed oculus and its rectangular stone bay.
          const n=[10,6,4][tier], mid=s*w;
          const point=(j,r,d=0)=>{
            const a=(j/n-.5)*Math.PI;
            return [mid-s*r*Math.cos(a),17+r*Math.sin(a),d];
          };
          const border=j=>{
            const a=(j/n-.5)*Math.PI;
            return point(j,Math.min(2*w/Math.cos(a),3/Math.abs(Math.sin(a))));
          };
          for(let j=0;j<n;j++) {
            const a=s===1?j+1:j,c=2*j+1-a;
            const depth=tier===2?0:.34;
            f.triangle('azulejo',[mid,17,depth],point(a,1.53,depth),point(c,1.53,depth));
            if(depth) f.quad(lime,point(a,1.53,depth),point(a,1.53),point(c,1.53),point(c,1.53,depth));
            f.quad(lime,point(a,1.53),point(a,1.94),point(c,1.94),point(c,1.53));
            f.quad(stone,point(a,1.94),border(a),border(c),point(c,1.94));
          }
          for(const side of [-1,1]) {
            const j=Math.floor(n*(.5+side*Math.atan2(3,2*w)/Math.PI));
            const a=s===1?j+1:j;
            f.triangle(stone,border(a),[-mid,17+side*3],border(2*j+1-a));
          }
          f.rect(stone,-w,w,20,h);
        } else {
          f.rect(lime,-w,w,y,1);
          f.rect(stone,-w,w,1,h);
        }
      } else if(w>3.1 && tier!==2 && (g.detail || !tier)) {
        const n=Math.ceil(w/(g.detail?3.64:6));
        f.rect(lime,-w,w,y,h*.58);
        for(let j=0;j<n;j++)
          opening(f,w*(2*j/n-1),w*(2*(j+1)/n-1),h*.58,h-.52,tier?0:.28);
        f.rect(stone,-w,w,h-.52,h);
      } else f.rect(lime,-w,w,y,h);
    });
  }
  hip(b,-4.47,5.86,-14.62,30.13,23.8,29.2);
  hip(b,-17.87,19.29,-14.5,-3.74,23.8,28.28);
  hip(b,-9.98,-4.68,-3.47,30.07,17,20.18);
  hip(b,6.02,11.37,-3.4,30.09,17,20.18);
  hip(b,-4.04,5.9,-25.58,-14.81,20,24.2);
  crest(b,frame(parts[1],1),1.13,5.14,23.8,29.1,stone);
  shell(b,tower,-.7,39.8,stone,(f,i,w,y,h)=>{
    if(tier===2 || w<1.6 || (!g.detail && tier)) return f.rect(stone,-w,w,y,h);
    f.rect(lime,-w,w,y,26);
    f.rect(stone,-w,w,26,27);
    f.rect(lime,-w,w,27,29);
    for(const [a,c] of [[-w,0],[0,w]]) bay(f,{wall:stone,stone:lime},a,c,29,37,false,!tier,false,!tier);
    f.rect(stone,-w,w,37,39);
    f.rect(lime,-w,w,39,h);
  });
  const f=world(b), ring=[[-17.85,-14.81],[-8.75,-14.81],[-8.75,-23.39],[-17.85,-23.39]];
  for(const [i,[x,z]] of ring.entries()) {
    const [u,v]=ring[(i+1)%4];
    f.triangle('azulejo',[x,39.8,z],[u,39.8,v],[tower.x,entry.heightM,tower.z]);
    if(tier!==2 && (g.detail || !tier)) turned(b,x+(tower.x-x)*.12,z+(tower.z-z)*.12,6,
      [[39.8,.47],[41.81,.47,stone],[43.19,0,lime]]);
  }
  b.finish();
}
