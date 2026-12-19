import { beam } from './civic-geometry.js';

const paper=[0xd94956,0xefac3d,0x55a972,0x519eca,0xe68ec5,0xf6e9c2];
const wood=0x875b3e,ivory=0xf5ead9,black=0x272831,skin=0xc58b66,gold=0xd6ac40;

function strand(f,far) {
  const count=far?7:13, y=z=>-.28*(1-4*z*z);
  for(let i=0;i<count;i++) {
    const a=i/count-.5,b=(i+1)/count-.5,c=(a+b)*.5, colour=paper[i%paper.length];
    beam(f,[0,y(a),a],[0,y(b),b],.017,.017,black,3);
    const flag=[[-.016,y(a)-.04,a+.008],[.024,y(c)-.215,c],[.024,y(b)-.04,b-.008]];
    f.face(flag,colour);f.face(flag.slice().reverse(),colour);
    f.box(.03,y(c)-.048,c,.064,.136,.044,colour,0,.43);
  }
}

function furniture(f,role,far) {
  if(role==='table'||role==='bench'){
    const table=role==='table', span=table?2.45:2.33, h=table?.83:.44, width=table?.87:.43;
    f.box(0,h,0,span,.085,width,table?0xf0d4a3:wood);
    for(const x of [-.89,.89])for(const z of [-1,1])f.box(x,h*.46,z*(width*.38),.076,h*.92,.082,wood);
    if(table){
      f.box(0,h+.053,0,.68,.018,width+.032,0xad4f51);
      if(!far)for(const x of [-.9,-.51,0,.52,.9]){
        f.box(x,h+.056,-.18,.19,.037,.173,ivory);
        f.box(x+.111,h+.091,.21,.066,.102,.069,0xa9d2d4);
      }
    }
    return;
  }
  if(role==='basil'){
    beam(f,[0,.01,0],[0,.31,0],.133,.182,0x9f4f3d,far?4:8);
    for(const [x,y,z] of [[0,.40,0],[.10,.42,.065],[-.117,.43,.015],[0,.48,-.06]])
      beam(f,[x,y-.08,z],[x,y+.065,z],.086,.096,0x4c8646,far?4:6);
    beam(f,[.03,.319,.033],[.04,.846,.039],.017,.015,wood,4);
    f.box(.07,.804,.048,.155,.132,.029,ivory);
    return;
  }
  if(role==='grill'){
    f.box(0,.82,0,1.42,.259,.694,0x353639);
    for(const x of [-.58,.58]) for(const z of [-.273,.273])f.box(x,.385,z,.065,.77,.072,black);
    f.box(0,.948,0,1.34,.043,.645,0xb64c2b,0,.73);
    for(let i=-5;i<=5;i++) {
      const x=i*.117;
      f.box(x,.982,0,.019,.02,.66,black);
      if(i%2!==0&&!far) {
        beam(f,[x,1.016,-.185],[x+.037,1.034,.18],.019,.067,0x8e9da2,5,0,.52);
        f.face([[x-.07,1.02,-.26],[x-.03,1.03,-.155],[x+.015,1.02,-.245]],0x818d99);
      }
    }
  }
}

function adult(f,role,far) {
  const detail=far?4:7, tab=role==='tabuleiro', companion=role==='bearer', viana=role==='lavradeira';
  const top=(tab||companion)?0xffffff:viana?0x463338:0xffffff;
  const dress=tab||viana, hat=viana||role==='cook';
  for(const s of [-1,1]){
    const ankle=[s*.105,.071,s*.074], knee=[s*.102,.471,-s*.104];
    beam(f,[s*.105,.914,0],knee,.099,.063,dress?0x2d3037:0x424556,detail);
    beam(f,knee,ankle,.074,.047,black,detail);
    f.box(ankle[0],.045,ankle[2]-.041,.113,.087,.234,0x2e2a2a);
    const arm=[s*.18,1.349,-.027],elbow=[s*.26,1.13,-.055];
    const hand=tab?[s*.243,1.86,-.036]:role==='hammer'&&s>0?[.357,1.43,-.23]:role==='leek'&&s>0?[.31,1.08,-.28]:
      [s*.265,1.04,-.24];
    if(tab) {elbow[1]=1.57;elbow[2]=-.139;}
    beam(f,arm,elbow,.089,.059,ivory,detail,tab||companion?0:1);
    beam(f,elbow,hand,.061,.041,ivory,detail,tab||companion?0:1);
    f.box(...hand,.081,.099,.082,skin);
  }
  if(dress){
    beam(f,[0,.26,0],[0,.91,0],.288,.158,tab?ivory:0xa92637,far?6:11,0,.85);
    for(const y of [.302,.348,.42,.66])beam(f,[0,y,0],[0,y+.031,0],.3-(y-.3)*.204,.29-(y-.3)*.204,
      tab?0xe2d6c6:y>.5?0x4c573a:0xdfa039,far?5:10,0,.83);
    if(viana) f.box(0,.661,-.15,.269,.401,.047,0x865347);
  }
  beam(f,[0,.90,0],[0,1.39,-.031],.166,.212,top,detail,dress||companion?0:1,.74);
  beam(f,[0,1.425,-.063],[0,1.622,-.059],.072,.106,skin,detail);
  beam(f,[0,1.584,-.029],[0,1.69,-.042],.115,.091,hat?(viana?0xc64149:ivory):0x514238,detail);
  if(viana){
    f.box(0,1.473,.094,.156,.21,.054,0xa92e37);
    const outlines=[[.14,1.334], [.113,1.299], [.083,1.265]];
    for(const [width,y] of outlines)for(const s of [-1,1]) {
      beam(f,[s*width,1.383,-.142],[s*.045,y,-.177],.009,.013,gold,5);
      beam(f,[s*.046,y,-.177],[0,y-.017,-.179],.012,.013,gold,5);
      f.box(s*.088,1.482,-.049,.034,.064,.033,gold);
    }
    f.box(0,1.185,-.179,.063,.078,.031,gold);
  }
  if(tab||companion)beam(f,[-.17,1.37,-.132],[.149,.943,-.131],.029,.032,0xffffff,4,1,.43);
  if(tab) tray(f,far);
  if(role==='hammer') {
    beam(f,[.356,1.42,-.237],[.433,1.873,-.292],.026,.028,0xf6bc42,5);
    beam(f,[.304,1.866,-.292],[.602,1.889,-.283],.084,.091,0xd95669,far?5:8);
    for(const x of [.309,.58])f.box(x,1.877,-.283,.052,.203,.203,0x54a4c4);
  }
  if(role==='leek') {
    beam(f,[.306,1.004,-.276],[.348,1.427,-.243],.044,.032,ivory,detail);
    for(const [i,s] of [-1,0,1].entries()) {
      const x=.348+s*.162,y=1.69+(.5-Math.abs(s))*.21;
      f.face([[.306,1.387,-.26],[x,y,-.263+i*.019],[.383,1.384,-.235]],0x65a55b);
      f.face([[.383,1.384,-.235],[x,y,-.263+i*.019],[.306,1.387,-.26]],0x589151);
    }
  }
}

function tray(f,far) {
  const bread=0xd99549, weave=0xa26942;
  beam(f,[0,1.685,0],[0,1.819,0],.342,.438,weave,far?6:12);
  for(let cane=0;cane<6;cane++){
    const a=cane*Math.PI/3,x=Math.cos(a)*.28,z=Math.sin(a)*.28;
    beam(f,[x,1.795,z],[x*.75,2.966,z*.75],.019,.018,ivory,4);
    for(let i=0;i<5;i++){
      const h=1.888+i*.209,r=.109-i*.007;
      beam(f,[x,h,z],[x,h+.14,z],.089,r,bread,far?4:7);
      if(!far) f.box(x,h+.121,z,.11,.015,.075,0xf0bb78);
    }
  }
  for(let i=0;i<10;i++) {
    const a=i*Math.PI*.2,x=Math.cos(a)*.27,z=Math.sin(a)*.27,c=paper[i%paper.length];
    f.box(x,2.929,z,.124,.133,.123,c);
    if(!far) f.box(x*.91,3.015,z*.91,.091,.069,.092,ivory);
  }
  f.box(0,3.074,0,.068,.271,.075,ivory);
  f.box(0,3.103,0,.31,.06,.076,ivory);
}

function carpet(f,far) {
  f.box(0,.025,0,2.83,.036,2.83,0x803e54);
  f.box(0,.05,0,2.61,.021,2.61,0xe8c69b);
  f.box(0,.065,0,2.38,.014,2.38,0x426b4c);
  const n=far?6:12;
  for(let i=0;i<n;i++){
    const a=i*2*Math.PI/n,c=Math.cos(a),s=Math.sin(a);
    f.face([[0,.078,0],[.67*c-.188*s,.078,.67*s+.188*c],[1.08*c,.078,1.08*s],
      [.67*c+.188*s,.078,.67*s-.188*c]],paper[i%paper.length]);
  }
  f.box(0,.083,0,.37,.025,.37,0xf2e5ad);
}

function balloon(f,far) {
  beam(f,[0,0,0],[0,.35,0],.085,.29,0xc57844,far?5:8);
  beam(f,[0,.35,0],[0,1.48,0],.29,.575,0xffffff,far?5:8,1,.25);
  beam(f,[0,1.48,0],[0,1.97,0],.575,.28,0xffd49d,far?5:8,1,.28);
  beam(f,[0,1.97,0],[0,2.07,0],.28,.071,ivory,far?5:8,1,.27);
  f.box(0,.072,0,.122,.104,.123,0xffa756,0,2.3);
}

function burst(f,far) {
  const n=far?30:64;
  const golden=Math.PI*(3-Math.sqrt(5));
  const colours=[0xff667a,0xffd26e,0x71ed98,0x75bffa,0xf5a4fe,0xffedb5];
  for(let i=0;i<n;i++){
    const y=1-2*(i+.5)/n,a=i*golden,s=Math.sqrt(1-y*y),x=s*Math.cos(a),z=s*Math.sin(a),r=6.7+(i%6)*1.12;
    const c=colours[(i>>2)%colours.length];
    beam(f,[x*(r-2.57),y*(r-2.57),z*(r-2.57)],[x*r,y*r,z*r],.142,.205,c,3,0,2.1);
    f.box(x*r,y*r,z*r,.394,.394,.394,c,0,2.5);
  }
}

export function festivalGeometry(f,model) {
  const [role,lod]=model.slice(9).split('@'),far=lod==='far';
  if(role==='strand')strand(f,far);
  else if(role==='pole')f.box(0,1.88,0,.074,3.76,.074,wood);
  else if(['table','bench','basil','grill'].includes(role))furniture(f,role,far);
  else if(role==='carpet')carpet(f,far);
  else if(role==='balloon')balloon(f,far);
  else if(role==='burst')burst(f,far);
  else if(role==='smoke')beam(f,[0,-.17,0],[0,.32,0],.26,.205,0xb8b3ab,far?4:7);
  else adult(f,role,far);
  return f.geometry();
}
