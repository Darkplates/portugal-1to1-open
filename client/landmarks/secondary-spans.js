import { surfaceBatch } from './landmark-surfaces.js';
import { project } from '../../shared/geo.js';
import { BRIDGE_PLACEMENTS } from './bridge-decks.js';

// Positions are PT-TM06 midpoints of the OSM axes. The baked decks
// remain the only driving and collision surfaces at all three ranges.
const sides=[-1,1];
function profile(knots) {
  return x=>{
    const j=knots.findIndex(([u])=>u>=x);
    if(j<0)return knots.at(-1)[1];
    if(!j)return knots[0][1];
    const [a,y]=knots[j-1],[b,h]=knots[j];
    return y+(h-y)*(x-a)/(b-a);
  };
}

function railing(g,d,a,b,z,grade,straight=false) {
  const count=Math.ceil((b-a)/(straight?(d===0?8:16):(d===0?4:12)));
  for (const sign of sides) {
    const v=z*sign;
    const points=[];
    for (let i=0;i<=count;i++) {
      const x=a+(b-a)*i/count, y=grade(x);
      points.push([x,y+1.05,v]);
      if(d<2)g.box('iron',x,y-.38,v,.15,1.49,.17);
    }
    const run=straight?[points[0],points.at(-1)]:points;
    if(d===2)g.chain('iron',run.map(([x,y,v])=>[x,y-1.11,v]),.63,.24);
    else g.chain('iron',run,.17,.19);
  }
}

// Match Norte's actual linear facets at every break in the underside.
// Depth increases over the bearings. A single skin serves either owner.
function soffit(g,d) {
  const faces={granite:surfaceBatch(),iron:surfaceBatch()};
  const piers=[-465,-382,-307,-230,-125,125,225,304,382,465];
  const stations=[-574.82,...piers.flatMap(x=>[x-8,x,x+8]),574.82];
  const bottom=profile(stations.map(x=>{
    const gap=Math.min(...piers.map(p=>Math.abs(p-x)));
    return [x,64.8-14*(.42+.58*Math.max(0,1-gap/85)**2)];
  }));
  const edge=x=>bottom(x)-.27-2.28*Math.max(0,1-Math.min(...piers.map(p=>Math.abs(x-p)))/36)**2;
  const cuts=[...stations,...piers.flatMap(x=>[x-36,x-20,x+20,x+36])].sort((a,b)=>a-b);
  for(let i=1;i<cuts.length;i++) {
    const a=cuts[i-1],b=cuts[i];
    // Tapered solid drop panel. Its upper face penetrates the original
    // underside by 8 cm. Exposed end caps are only needed at abutments.
    const corners=x=>[[x,bottom(x)+.08,-3.36],[x,edge(x),-3.16],[x,edge(x),3.16],[x,bottom(x)+.08,3.36]];
    const p=corners(a),q=corners(b);
    for(let k=0;k<3;k++) {
      const face=k===1?'iron':'granite';
      faces[face].face(q[k],q[k+1],p[k+1],p[k]);
    }
    if(i===1)faces.granite.face(...p);
    if(i===cuts.length-1)faces.granite.face(...q.reverse());
  }
  faces.granite.finish(g,'Bearing haunches','granite');
  faces.iron.finish(g,'Recessed soffit','iron');
  for(const s of sides) {
    g.box('granite',0,63.77,s*5.87,1149.64,.91,.36);
    g.box('iron',0,63.59,s*5.89,1149.64,.19,.33);
    if(d<2) {
      g.chain('granite',cuts.map(x=>[x,edge(x)+.02,s*2.85]),.39,.54);
      g.box('granite',0,63.49,s*6.01,1149.64,.19,.15);
    }
  }
  if(!d)for(const x of piers)for(const side of sides){
    const u=x+side*8;
    g.box('granite',u,edge(u)-.48,0,1.2,.69,6.52);
  }
}

function lattice(g,d,arade) {
  const h=arade?profile([[-166,4.92],[-150,5],[90,4.96],[114,5.14],[130,5.6],
    [146,6.67],[162,8.46],[166,8.5]]):x=>16.195-.0097*x;
  const end=arade?166:562.5, width=arade?3.92:4.52;
  const spanCount=arade?8:15, step=end*2/spanCount;
  const depth=arade?2.36:5.74;
  const panels=[8,6,4][d];
  for(let j=0;j<=spanCount;j++) {
    const x=-end+j*step, y=h(x)-depth;
    // At Santa Iria the v10 deck of way 156254222 already supplies
    // supports on all three tile levels. A second 75 m grid put solid
    // dark piers between them on the exposed sand. Keep only the truss.
    if(arade){
      g.box('granite',x,-1,0,1.95,y+1,2*width-.4);
      g.box('granite',x,y-.65,0,2.6,.81,2*width+.32);
      if(d<2)for(const s of sides)g.box('granite',x,-1,s*(width-.32),1.48,y+.63,1.48,Math.PI/4);
    }
    if(j===spanCount)break;
    const b=x+step;
    // At the eastern end of the Arade the road rises nonlinearly.
    // Subdivide both chords at the web nodes to keep the girders seated.
    const cuts=arade&&b>90 ? Array.from({length:panels+1},(_,i)=>x+step*i/panels) : [x,b];
    // At the Santarém floodplain track (156254214) the baked track
    // rises into the deck envelope. Bring the web inside that bay.
    const inset=!arade && x===-112.5 ? 2.45 : 0;
    g.chain('granite',cuts.map(u=>[u,h(u)-.48,-inset/2]),.57,2*width+.26-inset);
    for(const s of sides) {
      const z=s*width-(s>0?inset:0);
      for(const drop of [.48,depth])g.chain('iron',cuts.map(u=>[u,h(u)-drop,z]),.46,.57);
      for(let k=0;k<panels;k++){
        const a=x+k*step/panels,u=x+(k+1)*step/panels;
        const low=h(a)-depth, high=h(a)-.49;
        g.beam('iron',[a,k%2?low:high,z],[u,h(u)-(k%2?.49:depth),z],d===2?.42:.29);
        if(d<2 && !(k%2))g.box('iron',a,low,z,.27,depth-.4,.34);
        if(!d)g.beam('iron',[a,k%2?high:low,z],[u,h(u)-(k%2?depth:.49),z],.18);
      }
    }
    if(d<2)for(let k=0;k<panels;k+=2) {
      const a=x+k*step/panels;
      g.box('iron',a,h(a)-depth-.09,-inset/2,.4,.47,2*width-inset);
    }
  }
  if(arade) railing(g,d,-end,end,width,h);
  else for(const [a,b] of [[-end,-112.5],[-37.5,end]])railing(g,d,a,b,width,h,true);
}

function mosteiro(g,d) {
  const h=profile([[-97,51.25],[-91,50.32],[-75,50.15],[-60,50],[75,49.87],[84,50],[91,50.82],[97,51.73]]);
  const stations=[-97,-91,-84,-75,-55,0,55,75,84,91,97];
  g.chain('concrete',stations.map(x=>[x,h(x)-.56,0]),.76,9.78);
  const low=x=>h(x)-1.45-2.58*Math.max(0,1-Math.abs(Math.abs(x)-55)/47);
  for (const x of [-55,55]) {
    g.box('granite',x,31,0,4.42,low(x)-31,7);
    g.box('concrete',x,low(x)-.44,0,5.54,.87,8.25);
  }
  for(const s of sides) {
    const z=s*3.48;
    for(const [a,b] of [[-97,-55],[-55,0],[0,55],[55,97]]) {
      const steps=d===2?4:8;
      const p=Array.from({length:steps+1},(_,i)=>a+(b-a)*i/steps);
      g.chain('concrete',p.map(x=>[x,low(x),z]),.44,.58);
      for(let j=1;j<=steps;j++) {
        const x=p[j-1],u=p[j],v=(x+u)/2;
        g.chain('concrete',[[x,h(x)-.74,z],[v,low(v),z],[u,h(u)-.74,z]],.38);
        if(!d)g.box('granite',v,low(v)-.22,z,.79,.51,.73);
      }
    }
  }
  railing(g,d,-97,97,4.69,h);
}

function hintze(g,d) {
  const h=x=>33.57-.00088*x;
  g.beam('concrete',[-182,h(-182)-.64,0],[182,h(182)-.64,0],.81,10.38);
  for(const s of sides)g.beam('granite',[-182,h(-182)-1.47,s*3],[182,h(182)-1.47,s*3],1.46,1.06);
  for(const x of [-150,-90,-30,30,90,150]) {
    const y=h(x);
    g.box('concrete',x,2,0,3.42,y-3.74,5.77);
    g.box('concrete',x,y-3.06,0,5.16,1.36,8.4);
    if(d<2)for(const s of sides) {
      g.beam('concrete',[x,y-3.28,0],[x+s*14,y-1.42,0],.94,6.67);
      if(!d)g.box('granite',x,2,s*2.86,1.05,y-4.9,.26);
    }
  }
  railing(g,d,-182,182,4.94,h);
}

// The two OSM ways currently carry different v10 grades in the valley.
// Only the southern carriageway follows the elevated viaduct. Keep the
// arch and portals under it, clear of the lower northern carriageway.
function duarte(g,d) {
  const h=x=>54.17-.00588*x;
  // Keep the baked deck alone over the westbound ramp cluster. There
  // is less than five metres between the two v10 surfaces here.
  for(const [a,b] of [[-206,-165],[-99,198]]) {
    g.beam('concrete',[a,h(a)-.75,5.2],[b,h(b)-.75,5.2],.95,10.4);
    for(const z of [.19,10.2])g.beam('granite',[a,h(a)-.71,z],[b,h(b)-.71,z],1.46,.45);
  }
  for(const z of [1.32,5.2,9.08]){
    for (const [centre,r,rise] of [[0,47,26],[-185.5,18,7],[173,20,7]]) {
      const crown=x=>h(x)-2.15-rise*((x-centre)/r)**2;
      const count=[24,16,8][d];
      const pts=Array.from({length:count+1},(_,i)=>centre-r+2*r*i/count);
      g.chain('concrete',pts.map(x=>[x,crown(x),z]),r===47?1.53:1.04,1.94);
      for(let j=1;j<count;j++){
        if(d===1 && j%2)continue;
        const x=pts[j];
        g.box('concrete',x,crown(x),z,.82,h(x)-crown(x)-.98,1.38);
      }
    }
    for(const s of sides)for(let i=1;i<6;i++) {
      if(s<0 && i>=4)continue;
      const x=s<0 && i===2 ? -72 : s*(47+16.35*i);
      g.box('concrete',x,19,z,1.11,h(x)-19.96,1.15);
      if(!d)g.box('granite',x,h(x)-2.09,z,1.96,1.2,1.84);
    }
  }
  for(const x of [-203.5,-167.5,-47,47,145.1,153,193]){
    const u=Math.abs(x),base=u===47?8:33;
    g.box('concrete',x,base,5.2,u===47?6.6:3.7,h(x)-base-.93,10.2);
    if(d<2)g.box('granite',x,h(x)-2.98,5.2,u===47?7.51:4.32,1.63,10.86);
  }
}

const [lat,lon,angle]=BRIDGE_PLACEMENTS['ponte-sao-joao'];
export const secondarySpans=[
  ['sao-joao-soffit',...project(0,lon,lat),-angle*Math.PI/180,soffit,['granite','iron'],[]],
  ['ponte-dom-luis-santarem',-46114.04,-48258.76,-.412904266831,(g,d)=>lattice(g,d,false),['iron','granite'],[156254222]],
  ['ponte-de-mosteiro',4644.905,158124.585,1.63179248055,mosteiro,['concrete','granite','iron'],[127631460]],
  ['ponte-hintze-ribeiro',-13691.29,156643.675,-.98894235339,hintze,['concrete','granite','iron'],[119663154]],
  ['ponte-velha-portimao',-35277.065,-280667.395,-.53020809842,(g,d)=>lattice(g,d,true),['iron','granite'],[251074962]],
  ['viaduto-duarte-pacheco',-90600.82944,-104423.95469,-.30480584098,duarte,['concrete','granite'],[19730983,19836059,309999295,344362497,540287098]],
].map(([id,e,n,yaw,build,palette,ways],i)=>({
  id,e,n,yaw,build,palette,ways,halfSpan:[574.82,562.5,97,182,166,206][i],
  deck:[64.8,16.2,50,33.57,5,54.17][i],
}));
