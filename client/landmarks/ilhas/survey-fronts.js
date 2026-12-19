import { rebaseFooting } from './fort-footings.js';
import { fortFootings } from './rampart-surveys.js';
import { frieze } from './inscriptions.js';
import { edgeFrame } from './civic.js';
import { bay, masonry, pane } from './frontages.js';
import { footprint } from './mesh.js';

// Rotate a survey into the entrance frame for the roof cutter. The same
// ridge intersection splits both the roof and every stepped end wall.
export function pitched(batch, part, index, bottom, eave, rise, halfSpan, wall, offset = 0, hidden = [], adjoining) {
  const ring = part.rings[0], axis = edgeFrame(ring,index,index+1);
  const [x,,z] = axis.at(offset,0,0);
  const c = Math.cos(axis.yaw), s = -Math.sin(axis.yaw);
  const local = ring.map(([u,v]) => [(u-x)*c+(v-z)*s,(v-z)*c-(u-x)*s]);
  halfSpan = Math.max(halfSpan,...local.map(([u])=>Math.abs(u)));
  const roof = new Map();
  footprint(null,{ rings:[local], x:0, z:0, box:[-halfSpan,0,halfSpan,1] },
    null,'tile',0,eave,rise,0,roof);
  const top = batch.face(axis), p = roof.get('tile').positions;
  const point = k => [offset+p[k],p[k+1],-p[k+2]];
  for (let k=0; k<p.length; k+=9) top.triangle('tile',point(k),point(k+3),point(k+6));
  const height = u => eave+rise*Math.max(0,1-Math.abs(u)/halfSpan);
  for (let i=0; i<ring.length; i++) {
    const frame = edgeFrame(ring,i,i+1), face = batch.face(frame);
    const w = frame.w/2;
    wall(face,i,w,bottom,eave);
    if (hidden.includes(i)) continue;
    const a = local[i][0], b = local[(i+1)%ring.length][0];
    const cuts = [-w,w];
    const t = -a/(b-a);
    if (t>0 && t<1) cuts.push(frame.w*t-w);
    // At the last shared seam expose only the portion of the lower shed
    // gable above its neighbour. Both ridge profiles are linear here.
    const shared = adjoining && i===1;
    const floor = v => shared ? Math.max(eave,adjoining(frame.at(v,0,0))) : eave;
    cuts.sort((l,r)=>l-r);
    const h = v => height(a+(b-a)*(v+w)/frame.w);
    if (shared) {
      const l = h(-w)-floor(-w), r = h(w)-floor(w);
      if (l*r<0) cuts.splice(1,0,2*w*l/(l-r)-w);
    }
    for (let j=1; j<cuts.length; j++) {
      const l = cuts[j-1], r = cuts[j];
      if (h(r)>floor(r)+1e-6) face.triangle('white',[l,floor(l)],[r,floor(r)],[r,h(r)]);
      if (h(l)>floor(l)+1e-6) face.triangle('white',[l,floor(l)],[r,h(r)],[l,h(l)]);
    }
  }
  return ([u,,v]) => height((u-x)*c+(v-z)*s);
}

// Closed masonry extrusions start at the outer face and grow inward.
export function block({rect,quad}, m, a,b,y,h,d) {
  rect(m,a,b,y,h);
  quad(m,[a,h],[b,h],[b,h,d],[a,h,d]);
  quad(m,[b,y,d],[a,y,d],[a,h,d],[b,h,d]);
  quad(m,[a,y,d],[a,y],[a,h],[a,h,d]);
  quad(m,[b,y],[b,y,d],[b,h,d],[b,h]);
}

function aquarium(g, part, height, tier) {
  const batch = masonry(g), ring = part.rings[0], deck = height-1.28;
  footprint(g,part,null,'tile',0,deck);
  for (let i=0; i<ring.length; i++) {
    const frame = edgeFrame(ring,i,i+1), w = frame.w/2;
    const head = deck-.63;
    const slope=rebaseFooting(frame,-.45,head,fortFootings['aquario-da-madeira'][0][i]);
    const face = batch.face(slope), { rect } = face;
    if (tier===2 && i) rect('basalt',-w,w,-.45,deck);
    else {
      rect('basalt',-w,w,-.45,.16);
      if (!i) {
        // The entrance ramp is inset between the cheeks of the arch.
        const gate = { wall:'basalt', stone:'white' };
        const inset = tier ? 0 : .91;
        const front = batch.face({at:(x,y,z)=>slope.at(x,y,z-inset)});
        const a = 2.26;
        rect('basalt',-w,-a,.16,head);
        rect('basalt',a,w,.16,head);
        if (inset) {
          face.quad('dark',[-a,.16],[a,.16],[a,.16,inset],[-a,.16,inset]);
          face.quad('basalt',[-a,head,inset],[a,head,inset],[a,head],[-a,head]);
          for (const x of [-a,a]) {
            const d = x<0 ? 0 : inset;
            face.quad('basalt',[x,.16,d],[x,.16,inset-d],[x,head,inset-d],[x,head,d]);
          }
        }
        bay(front,gate,-a,a,.16,head,true,!tier,!tier,true);
      } else if (w<1.6) rect('basalt',-w,w,.16,head);
      else {
        const count = Math.ceil(w/(tier ? 4 : 2.5));
        for (let j=0; j<count; j++) {
          const l = j*frame.w/count-w, r = l+frame.w/count;
          const x = (l+r)/2;
          rect('basalt',l,x-.21,.16,head);
          rect('basalt',x+.21,r,.16,head);
          rect('basalt',x-.21,x+.21,.16,2.52);
          rect('basalt',x-.21,x+.21,3.98,head);
          pane(face,x-.21,x+.21,2.52,3.98,tier ? 0 : .33,'basalt',false,false);
        }
      }
      rect('white',-w,w,head,head+.13);
      rect('basalt',-w,w,head+.13,deck);
    }
    // A continuous stone parapet under the merlons. The mapped round
    // bastion has its own raised floor and a contrasting string course.
    if(i>=1 && i<=7) continue;
    const lip=deck+.39, d=Math.min(.48,w*.35);
    const span=w-d;
    block(face,'basalt',-span,span,deck,lip,d);
    const n = Math.max(1,Math.floor(frame.w/(tier===2 ? 5 : tier ? 3.15 : 2.38)));
    for (let j=0; j<n; j++) {
      const x = frame.w*(j+.5)/n-w, half = Math.min(.69,w/n*.56);
      const l=Math.max(-span,x-half),r=Math.min(span,x+half);
      if(r>l) block(face,'basalt',l,r,lip,height-.38,d);
    }
  }
  const tower=ring.slice(1,9), top=height-.62;
  footprint(g,{...part,rings:[tower]},null,'basalt',deck,top);
  for(let i=0;i<tower.length;i++) {
    const axis=edgeFrame(tower,i,i+1),f=batch.face(axis),w=axis.w/2;
    f.rect('basalt',-w,w,deck,top-.17);
    f.rect('white',-w,w,top-.17,top);
    if(i===7 || (tier===2 && i%2)) continue;
    block(f,'basalt',-w*.61,w*.61,top,height,Math.min(.39,w*.45));
  }
  batch.finish();
}

export function waterfront(g, { parts }, entry, tier) {
  if (entry.id==='aquario-da-madeira') return aquarium(g,parts[0],entry.heightM,tier);
  const batch = masonry(g);
  // Three adjoining boathouses. Avoid duplicated walls and portals on
  // the two shared partitions, including the short return on shed 2.
  let previous;
  for (const [j,part] of parts.filter(p=>p.rings).entries()) {
    const front = [9,5,2][j], ridge = j ? part.y+part.height : entry.heightM;
    const shared = [[0,1],[0,3,4],[1]][j];
    const eave = ridge-(j ? 1.26 : 2.38);
    const ring = part.rings[0];
    const half = edgeFrame(ring,front,front+1).w/2;
    previous = pitched(batch,part,front,part.y-.7,eave,ridge-eave,half,(face,i,w,y,h)=>{
      const {rect} = face;
      if (shared.includes(i)) {
        if (j<2 && i!==3 && i!==4) rect('white',-w,w,y,h);
        return;
      }
      if (tier===2 && i!==front) {
        rect('white',-w,w,y,h);
        return;
      }
      rect('trim',-w,w,y,part.y+.24);
      const base = part.y+.24, head = h-(i===front && !j ? .82 : .28);
      if (i===front && !j && !tier) frieze(face,-w,w,head,h,'MUSEU DOS BALEEIROS','trim','white',0);
      else rect('trim',-w,w,head,h);
      if (i===front) {
        const n = [3,1,3][j];
        for (let k=0; k<n; k++) {
          const x = (k+.5)*2*w/n-w, a = w/n;
          const b = a*.72, lintel = Math.min(head-.34,base+3.54);
          if (tier===2) {
            rect('white',x-a,x-b,base,head);
            rect('white',x+b,x+a,base,head);
            rect('dark',x-b,x+b,base,lintel);
            rect('white',x-b,x+b,lintel,head);
            continue;
          }
          rect('white',x-a,x-b-.15,base,head);
          rect('white',x+b+.15,x+a,base,head);
          rect('trim',x-b-.15,x-b,base,lintel);
          rect('trim',x+b,x+b+.15,base,lintel);
          rect('trim',x-b-.15,x+b+.15,lintel,lintel+.21);
          rect('white',x-b-.15,x+b+.15,lintel+.21,head);
          pane(face,x-b,x+b,base,lintel,tier ? 0 : .39,'trim',!tier,true);
        }
      } else if (w<1.45) rect('white',-w,w,base,head);
      else {
        const n = Math.ceil(w/2.7);
        for (let k=0; k<n; k++) bay(face,{wall:'white',stone:'trim'},
          2*w*k/n-w,2*w*(k+1)/n-w,base,head,false,!tier,!tier,false);
      }
    },0,j===1 ? [3,4] : [],j===2 ? previous : null);
  }
  batch.finish();
}

// Inlay a dial with two hands and four hour marks in a square stone panel.
export function clock(face, y, stone = 'trim') {
  const angle = i => (i+(i%2 ? -.38 : .38))*Math.PI/4;
  const point = (i,r) => [r*Math.cos(angle(i)),y+r*Math.sin(angle(i))];
  for (let i=0; i<8; i++) {
    const corner = j => point(j,.94/Math.max(Math.abs(Math.cos(angle(j))),Math.abs(Math.sin(angle(j)))));
    const r = i===0 ? .58 : i===2 ? .43 : .09;
    face.triangle('dark',[0,y],point(i,r),point(i+1,r));
    face.quad('white',point(i,r),point(i,.69),point(i+1,.69),point(i+1,r));
    face.quad(i%2 ? 'white' : 'dark',point(i,.69),point(i,.8),point(i+1,.8),point(i+1,.69));
    face.quad(stone,point(i,.8),corner(i),corner(i+1),point(i+1,.8));
    if (i%2) {
      const a = i*Math.PI/4;
      face.triangle(stone,corner(i),[Math.SQRT2*.94*Math.cos(a),y+Math.SQRT2*.94*Math.sin(a)],corner(i+1));
    }
  }
}

function belfry(batch, axis, x, eave, height, tier, clocks) {
  const w = clocks ? 1.86 : 1.77;
  const ring = [[-w,0],[w,0],[w,2*w],[-w,2*w]].map(([u,d])=>{
    const [a,,b] = axis.at(x+u,0,-.18-d);
    return [a,b];
  });
  const bell = height-(clocks ? 7.5 : 8.6), lintel = bell+3.45;
  const cap = clocks ? height-.82 : height-4.65;
  const wall = {wall:'white',stone:'trim'};
  for (let i=0; i<4; i++) {
    const face = batch.face(edgeFrame(ring,i,i+1)), {rect} = face;
    rect('white',-w,w,eave-.15,bell-.36);
    rect('trim',-w,w,bell-.36,bell);
    if (tier===2) {
      rect('white',-w,-.72,bell,lintel);
      rect('dark',-.72,.72,bell,lintel);
      rect('white',.72,w,bell,lintel);
    } else {
      const inner = w-.27;
      for (const [a,b] of [[-w,-inner],[inner,w]]) rect('trim',a,b,bell,lintel);
      bay(face,wall,-inner,inner,bell,lintel,false,!tier,false,!tier);
    }
    rect('trim',-w,w,lintel,lintel+.32);
    if (clocks && !tier) {
      const mid = (lintel+.32+cap)/2;
      rect('white',-w,w,lintel+.32,mid-.94);
      rect('white',-w,w,mid+.94,cap);
      rect('white',-w,-.94,mid-.94,mid+.94);
      rect('white',.94,w,mid-.94,mid+.94);
      clock(face,mid);
    } else rect('white',-w,w,lintel+.32,cap);
    if (clocks) {
      rect('trim',-w,w,cap,cap+.35);
      block(face,'trim',-w,-w+.46,cap+.35,height,.46);
    } else face.triangle('tile',[-w,cap],[w,cap],[0,height,w]);
  }
  if (clocks) {
    const top = batch.face(edgeFrame(ring,0,1));
    top.quad('trim',[-w,cap+.35],[w,cap+.35],[w,cap+.35,2*w],[-w,cap+.35,2*w]);
  }
}

function pediment(face, w, base, tier, curved) {
  const {quad} = face;
  const path = curved ? [[-1,1.31],[-.65,1.52],[-.49,1.62],[-.35,1.72],[-.26,2.44],[-.14,2.89]]
    : [[-1,1.69],[-.8,1.74],[-.61,1.91],[-.44,2.26],[-.28,2.64],[-.13,2.86]];
  const left = path.filter((_,i)=>tier!==2 || !(i%2)).map(([x,y])=>[x*w,y+base]);
  const peak = base+3.06;
  const points = [...left,[-.27,peak],[.27,peak],...left.reverse().map(([x,y])=>[-x,y])];
  for (let i=1; i<points.length; i++) {
    const [a,h] = points[i-1], [b,k] = points[i];
    quad('white',[a,base],[b,base],[b,k-.23],[a,h-.23]);
    quad('trim',[a,h-.23],[b,k-.23],[b,k],[a,h]);
    quad('trim',[a,h],[b,k],[b,k,.36],[a,h,.36]);
    quad('white',[b,base,.36],[a,base,.36],[a,h,.36],[b,k,.36]);
  }
  for (const s of [-1,1]) {
    const x = w*s, d = s<0 ? .36 : 0;
    quad('trim',[x,base,d],[x,base,.36-d],[x,base+path[0][1],.36-d],[x,base+path[0][1],d]);
  }
  block(face,'trim',-.12,.12,peak,peak+1.5,.24);
  for (const x of [-.54,.12]) block(face,'trim',x,x+.42,peak+.84,peak+1.07,.24);
}

// Tall side windows with narrow stone jambs and recessed panes.
function sideWindow(face,w,base,top) {
  const {rect} = face;
  const a = Math.min(.69,w*.42), sill = base+(top-base)*.28, lintel = top-.72;
  rect('white',-w,-a-.15,base,top);
  rect('white',a+.15,w,base,top);
  rect('trim',-a-.15,-a,base,top);
  rect('trim',a,a+.15,base,top);
  rect('white',-a,a,base,sill-.16);
  rect('trim',-a,a,sill-.16,sill);
  rect('trim',-a,a,lintel,lintel+.18);
  rect('white',-a,a,lintel+.18,top);
  pane(face,-a,a,sill,lintel,.18,'trim',false,false);
}

export function parish(g, {parts:[part]}, entry, tier) {
  const batch = masonry(g), ring = part.rings[0], axis = edgeFrame(ring,0,1);
  const maria = entry.id==='vila-do-porto-matriz';
  const eave = maria ? 11.6 : 10.74;
  const offset = maria ? 0 : 1.97;
  const design = {wall:'white',stone:'trim'};
  const w = axis.w/2-offset;
  pitched(batch,part,0,-1.15,eave,1.94,axis.w/2,(face,i,half,y,top)=>{
    const {rect} = face;
    if ((tier===2 || half<1.6) && i) {
      rect('white',-half,half,y,top);
      return;
    }
    const head = top-.45;
    rect('trim',-half,half,y,.36);
    rect('trim',-half,half,head,top);
    if (!i) {
      const mid = top*.51;
      if (offset) rect('white',-half,offset-w,.36,head);
      for (let k=-1; k<=1; k++) {
        const a = offset+(2*k-1)*w/3, b = a+2*w/3;
        rect('trim',a+.24,b-.24,mid,mid+.28);
        rect('trim',a,a+.24,.36,head);
        rect('trim',b-.24,b,.36,head);
        bay(face,design,a+.24,b-.24,.36,mid,maria || !k,!tier,false,!tier);
        if (!k || !maria) bay(face,design,a+.24,b-.24,mid+.28,head,false,!tier,false,!tier);
        else rect('white',a+.24,b-.24,mid+.28,head);
      }
    } else {
      const n = Math.ceil(half/4.7);
      for (let j=0; j<n; j++) {
        const a = 2*half*j/n-half, b = a+2*half/n;
        const door = i===(maria ? 9 : 6) && !j;
        if (tier && !door) {
          const x = (a+b)/2;
          rect('white',a,x-.6,.36,head);
          rect('white',x+.6,b,.36,head);
          rect('white',x-.6,x+.6,.36,eave*.58);
          rect('dark',x-.6,x+.6,eave*.58,head);
          continue;
        }
        const sill = door ? .36 : eave*.42;
        rect('white',a,b,.36,sill);
        if (door) bay(face,design,a,b,sill,head,true,!tier,false,!tier);
        else {
          const mid = (a+b)/2;
          const frame = edgeFrame(ring,i,i+1);
          sideWindow(batch.face({at:(x,y,z)=>frame.at(x+mid,y,z)}),mid-a,sill,head);
        }
      }
    }
  },offset);
  // Seat the frontispiece just inside the tiled end, clear of the gable plane.
  pediment(batch.face({at:(x,y,z)=>axis.at(x+offset,y,z-.045)}),w-.03,eave,tier,maria);
  belfry(batch,axis,maria ? axis.w/2+2 : -axis.w/2+1.95,eave,entry.heightM,tier,maria);
  batch.finish();
}

// Radial stone tracery and the field around it partition the same square.
// Eight narrow spokes remain legible between the two concentric rings.
function rose(face, y, tier) {
  const count = tier===2 ? 8 : 32;
  const point = (i,r) => [r*Math.cos(2*Math.PI*i/count), y+r*Math.sin(2*Math.PI*i/count)];
  const corner = i => {
    const a = 2*Math.PI*i/count;
    return point(i,1.8/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a))));
  };
  for (let i=0; i<count; i++) {
    const strip = (m,a,b) => face.quad(m,point(i,a),point(i,b),point(i+1,b),point(i+1,a));
    face.triangle('dark',[0,y],point(i,.33),point(i+1,.33));
    if (tier===2) strip('dark',.33,1.29);
    else {
      strip('trim',.33,.49);
      strip(i%4 ? 'dark' : 'white',.49,1.29);
    }
    strip('trim',1.29,1.57);
    face.quad('white',point(i,1.57),corner(i),corner(i+1),point(i+1,1.57));
  }
}

// Recessed Manueline door under a folded stone gable. The arch and
// sloping bands meet at the same section boundaries, including the apex.
function praiaDoor(face, bottom, top, tier) {
  const {rect,quad} = face;
  const w = 2.8, spring = bottom+3.48, a = 1.53;
  const d = tier ? 0 : .46;
  if (d) {
    quad('trim',[-a,bottom],[-a,bottom,d],[-a,spring,d],[-a,spring]);
    quad('trim',[a,bottom,d],[a,bottom],[a,spring],[a,spring,d]);
    quad('trim',[-a,bottom],[a,bottom],[a,bottom,d],[-a,bottom,d]);
  }
  pane({rect:(m,l,r,y,h)=>rect(m,l,r,y,h,d)},-a,a,bottom,spring,0,'trim',!tier,true);
  for (const sign of [-1,1]) {
    const l = sign<0 ? -w : a, r = sign<0 ? -a : w;
    rect('trim',l,r,bottom,bottom+.54);
    rect('trim',l,r,spring-.24,spring);
    rect('trim',l,l+.30,bottom+.54,spring-.24);
    rect('white',l+.30,r-.30,bottom+.54,spring-.24);
    rect('trim',r-.30,r,bottom+.54,spring-.24);
  }
  const n = tier ? 6 : 12;
  const curve = [[-w,spring]];
  for (let i=0; i<=n; i++) {
    const t = Math.PI*i/n;
    curve.push([-a*Math.cos(t),spring+1.39*Math.sin(t)]);
  }
  curve.push([w,spring]);
  const ridge = x => bottom+6.53-Math.abs(x)*.79;
  for (let i=1; i<curve.length; i++) {
    const [l,h] = curve[i-1], [r,k] = curve[i];
    if (i>1 && i<curve.length-1) {
      if (h>spring) face.triangle('dark',[l,spring,d],[r,k,d],[l,h,d]);
      if (k>spring) face.triangle('dark',[l,spring,d],[r,spring,d],[r,k,d]);
      if (d) quad('trim',[l,h,d],[r,k,d],[r,k],[l,h]);
    }
    quad('trim',[l,h],[r,k],[r,k+.29],[l,h+.29]);
    quad('white',[l,h+.29],[r,k+.29],[r,ridge(r)],[l,ridge(l)]);
    quad('trim',[l,ridge(l)],[r,ridge(r)],[r,ridge(r)+.32],[l,ridge(l)+.32]);
    quad('white',[l,ridge(l)+.32],[r,ridge(r)+.32],[r,top],[l,top]);
  }
}

export function praia(g, {parts:[part]}, entry, tier) {
  const ring = part.rings[0], axis = edgeFrame(ring,0,1);
  const batch = masonry(g), eave = 13;
  const design = {wall:'white',stone:'trim'};
  pitched(batch,part,0,-1.15,eave,2.1,axis.w/2,(face,i,w,y,h)=>{
    const {rect} = face, head = h-.44;
    if (tier===2 && i!==0) {
      rect('white',-w,w,y,h);
      return;
    }
    rect('trim',-w,w,y,.42);
    rect('trim',-w,w,head,h);
    if (!i) {
      praiaDoor(face,.42,7.52,tier);
      rect('white',-2.8,2.8,7.52,7.75);
      if (!tier) frieze(face,-2.8,2.8,7.75,8.36,'1517','white','trim',0);
      else rect('white',-2.8,2.8,7.75,8.36);
      rose(face,10.16,tier);
      rect('white',-2.8,-1.8,8.36,11.96);
      rect('white',1.8,2.8,8.36,11.96);
      rect('white',-2.8,2.8,11.96,head);
      for (const sign of [-1,1]) {
        const a = sign<0 ? -8.48 : 2.8, b = a+5.68;
        const l = sign<0 ? -w : b, r = sign<0 ? a : w;
        rect('trim',l,l+.38,.42,head);
        rect('white',l+.38,r-.38,.42,head);
        rect('trim',r-.38,r,.42,head);
        rect('trim',a,b,6.31,6.62);
        bay(face,design,a,b,.42,6.31,false,!tier,!tier,false);
        for (const x of [a,a+2.84]) bay(face,design,x,x+2.84,6.62,head,false,!tier,!tier,false);
      }
    } else if (i===1 || i===7) {
      const frame = edgeFrame(ring,i,i+1);
      praiaDoor(face,.42,head,tier);
      for (const sign of [-1,1]) {
        const start = sign<0 ? -w : 2.8, step = (w-2.8)/3;
        for (let j=0; j<3; j++) {
          const x = start+step*(j+.5);
          rect('white',x-step/2,x+step/2,.42,5.9);
          if (tier) bay(face,design,x-step/2,x+step/2,5.9,head,false,false,false,false);
          else sideWindow(batch.face({at:(u,v,z)=>frame.at(u+x,v,z)}),step/2,5.9,head);
        }
      }
    } else {
      rect('white',-w,w,.42,5.9);
      bay(face,design,-w,w,5.9,head,false,!tier,false,false);
    }
  });
  const crest = batch.face({at:(x,y,z)=>axis.at(x,y,z-.06)});
  pediment(crest,8.42,eave,tier,true);
  for (const sign of [-1,1]) belfry(batch,axis,sign*(axis.w/2-2.10),eave,entry.heightM,tier,false);
  batch.finish();
}

// Use the measured lengths on both sides of the central vertex.
// All depths run parallel to the normal of the complete frontage.
export function entranceFrame(ring, index, split) {
  const axis = edgeFrame(ring,index,index+(split ? 2 : 1));
  if (!split) return {...axis,left:axis.w/2,right:axis.w/2};
  const [a,b,c] = ring.slice(index,index+3);
  const distance = p => Math.hypot(p[0]-b[0],p[1]-b[1]);
  const left = distance(a), right = distance(c);
  const dx = (c[0]-a[0])/axis.w, dz = (c[1]-a[1])/axis.w;
  return {left,right,split:true,at(x,y,z) {
    const p = x<0 ? a : c, t = x<0 ? -x/left : x/right;
    return [b[0]+t*(p[0]-b[0])-dz*z,y,b[1]+t*(p[1]-b[1])+dx*z];
  }};
}


// White octagonal drum and steeple on a square bell chamber. Each
// belfry bears on the roof and shares its centre with the tower below.
function picoSteeple(batch, axis, x, height, tier) {
  const centre = 2.04, w = 1.86;
  const ring = [[-w,w],[w,w],[w,-w],[-w,-w]].map(([u,z])=>{
    const [a,,b] = axis.at(x+u,0,z-centre);
    return [a,b];
  });
  const cap = height-5.45;
  for (let i=0; i<4; i++) {
    const face = batch.face(edgeFrame(ring,i,i+1)), {rect} = face;
    rect('trim',-w,w,13.4,14.16);
    rect('trim',-w,-w+.31,14.16,cap-.48);
    rect('trim',w-.31,w,14.16,cap-.48);
    bay(face,{wall:'white',stone:'trim'},-w+.31,w-.31,14.16,cap-.48,false,!tier,false,!tier);
    rect('white',-w,w,cap-.48,cap-.24);
    rect('trim',-w,w,cap-.24,cap);
  }
  const face = batch.face({at:(u,y,z)=>axis.at(x+u,y,z-centre)});
  face.quad('trim',[-w,cap,-w],[w,cap,-w],[w,cap,w],[-w,cap,w]);
  const point = (i,h,r) => [Math.cos(i*Math.PI/4)*r,h,Math.sin(i*Math.PI/4)*r];
  for (let i=0; i<8; i++) {
    const a = i-.5, b = i+.5;
    face.quad('white',point(a,cap,1.76),point(b,cap,1.76),point(b,cap+.81,1.76),point(a,cap+.81,1.76));
    face.quad('trim',point(a,cap+.81,1.76),point(b,cap+.81,1.76),point(b,cap+1,1.81),point(a,cap+1,1.81));
    face.triangle('white',point(a,cap+1,1.81),point(b,cap+1,1.81),[0,height,0]);
  }
}

// Recess the arch into an entrance porch. Above the keystone the stone
// outline curls up to a point below the paired choir windows.
function picoPortal(face, tier) {
  const {rect,quad} = face, d = tier===2 ? .28 : 1.04;
  const a = 1.85, sill = .46, head = 3.28;
  quad('trim',[-a,sill],[a,sill],[a,sill,d],[-a,sill,d]);
  rect('dark',-a,a,sill,head,d);
  for (const sign of [-1,1]) {
    const x = sign*a, z = sign<0 ? 0 : d;
    quad('trim',[x,sill,z],[x,sill,d-z],[x,head,d-z],[x,head,z]);
    const l = sign<0 ? -3.92 : a, r = sign<0 ? -a : 3.92;
    rect('trim',l,r,sill,.84);
    rect('trim',l,r,head-.24,head);
    rect('white',l,r,.84,head-.24);
    const n = tier ? 4 : 8;
    const curve = [[0,head+a,6.53]];
    for (let i=1; i<=n; i++) {
      const t = i*Math.PI/(2*n), y = head+a*Math.cos(t);
      curve.push([i===n ? a : a*Math.sin(t),i===n ? head : y,y+.4+Math.pow(1-i/n,5)]);
    }
    curve.push([3.92,head,head+.4]);
    for (let j=1; j<curve.length; j++) {
      const [u,h,p] = curve[j-1], [v,k,q] = curve[j];
      const [l,r,b,c,m,o] = sign<0 ? [-v,-u,k,h,q,p] : [u,v,h,k,p,q];
      if (j<=n) {
        if (b>head) face.triangle('dark',[l,head,d],[r,c,d],[l,b,d]);
        if (c>head) face.triangle('dark',[l,head,d],[r,head,d],[r,c,d]);
        quad('trim',[l,b,d],[r,c,d],[r,c],[l,b]);
      }
      quad('trim',[l,b],[r,c],[r,o],[l,m]);
      quad('white',[l,m],[r,o],[r,6.82],[l,6.82]);
    }
  }
}

function picoGable(face, tier) {
  const {rect,quad} = face;
  const bottom = 13.7, peak = 18.28;
  const path = [[.28,peak],[.94,18.05],[1.48,17.4],[2.04,16.3],[2.73,15.55],[3.6,15.24],[4.16,15.31]];
  const mid = 16.02;
  if (!tier) {
    rect('white',-.94,.94,bottom,mid-.94);
    clock(face,mid);
    rect('white',-.94,.94,mid+.94,17.44);
  } else rect('white',-.94,.94,bottom,17.44);
  const points = [...path.slice().reverse().map(([x,y])=>[-x,y]),...path];
  for (let i=1; i<points.length; i++) {
    const [a,p] = points[i-1], [b,q] = points[i];
    const y = a>=-.94 && b<=.94 ? 17.44 : bottom;
    quad('white',[a,y],[b,y],[b,q-.31],[a,p-.31]);
    quad('trim',[a,p-.31],[b,q-.31],[b,q],[a,p]);
    quad('trim',[a,p],[b,q],[b,q,.36],[a,p,.36]);
    quad('white',[b,bottom,.36],[a,bottom,.36],[a,p,.36],[b,q,.36]);
  }
  for (const side of [-1,1]) {
    const x = 4.16*side, z = side<0 ? .36 : 0;
    quad('trim',[x,bottom,z],[x,bottom,.36-z],[x,15.31,.36-z],[x,15.31,z]);
  }
  block(face,'trim',-.11,.11,peak,peak+1.64,.21);
  for (const x of [-.61,.11]) block(face,'trim',x,x+.5,peak+.97,peak+1.15,.21);
}

export function madalena(g, {parts:[part]}, entry, tier) {
  const ring = part.rings[0], axis = entranceFrame(ring,0,true);
  const batch = masonry(g), front = batch.face(axis), eave = 13.7;
  const design = {wall:'white',stone:'trim'};
  pitched(batch,part,0,-1.15,eave,2.14,axis.left,(face,i,w,y,h)=>{
    if (i<2) return;
    if (tier===2) return face.rect('white',-w,w,y,h);
    const n = Math.ceil(w/3.3);
    face.rect('trim',-w,w,y,.46);
    face.rect('white',-w,w,.46,6.42);
    face.rect('trim',-w,w,6.42,6.82);
    face.rect('trim',-w,w,h-.51,h);
    for (let j=0; j<n; j++) {
      const a = (2*j/n-1)*w, b = a+2*w/n;
      bay(face,design,a,b,6.82,h-.51,false,!tier,false,false);
    }
  },axis.left/2);
  // Set the pediment just inside the roof end so its backing and the
  // plaster cut by the roof are never coplanar.
  picoGable(batch.face({split:true,at:(x,y,z)=>axis.at(x,y,z-.045)}),tier);
  front.rect('trim',-axis.left,axis.right,-1.15,.46);
  picoPortal(front,tier);
  front.rect('trim',-axis.left,axis.right,6.82,7.23);
  front.rect('trim',-axis.left,axis.right,13.04,eave);
  for (const sign of [-1,1]) {
    const end = sign<0 ? axis.left : axis.right;
    const range = (a,b) => sign<0 ? [-b,-a] : [a,b];
    for (const [a,b] of [[.46,6.82],[7.23,13.04]]) {
      front.rect('trim',...range(3.92,4.42),a,b);
      front.rect('trim',...range(end-.42,end),a,b);
      bay(front,design,...range(4.42,end-.42),a,b,false,!tier,false,!tier);
    }
    bay(front,design,...range(0,3.92),7.23,13.04,false,!tier,!tier,tier!==2);
    picoSteeple(batch,axis,sign*6.28,entry.heightM,tier);
  }
  batch.finish();
}
