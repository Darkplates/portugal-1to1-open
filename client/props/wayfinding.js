import { locations, guide } from './wayfinding-data.js';
import { inscription } from './nameplates.js';

const iron=0x203233, steel=0x899899, white=0xfff9e5, red=0xd92d25, ochre=0xffc521;
const wood=0x975d38, blue=0x004598, teal=0x027b83;

// Double pedestrian housing across the carriageway, local +X toward the crossing.
export function pedestrianHead(m,far) {
  if (far) {
    // At range the casing and active square fill only a handful of pixels.
    m.box(.238,1.389,0,.397,.639,.342,iron);
    m.quad([.442,1.487,.073],[.442,1.487,-.073],[.442,1.633,-.073],[.442,1.633,.073],0x20f490);
    return;
  }
  m.box(.175,1.66,0,.395,.097,.083,steel);
  m.box(.266,1.384,0,.265,.646,.363,white);
  m.box(.3,1.413,0,.293,.588,.319,0x101b20);
  m.box(.148,.935,0,.168,.267,.131,ochre);
  m.box(.239,1.001,0,.038,.115,.09,iron);
  for (const y of [1.557,1.852]) {
    m.box(.491,y+.121,0,.164,.035,.317,iron);
    // The rear cap was hidden in the housing. Keep a single opaque lens.
    for(let i=0;i<8;i++){
      const rim=j=>[.451,y+.12*Math.cos(j*Math.PI/4),.12*Math.sin(j*Math.PI/4)];
      m.tri([.451,y,0],rim(i),rim(i+1),0x091710);
    }
  }
  const walk=0x2dff94;
  m.box(.464,1.611,-.023,.024,.044,.044,walk);
  m.box(.464,1.531,0,.024,.084,.042,walk);
  for(const s of [-1,1]) {
    m.beam([.464,1.541,0],[.464,1.47,s*.061],.016,.015,4,walk);
    m.beam([.464,1.582,0],[.464,1.552,s*.077],.014,.013,4,walk);
  }
}

export function rail(m,far) {
  m.box(0,-.093,0,3.98,.241,.453,0xc0ad8e);
  for (const x of [-1.86,-.62,.62,1.86]) {
    m.box(x,.12,0,.123,1.047,.122,iron);
    if (!far) m.solid(x,0,[[1.133,0],[1.133,.101],[1.21,.087],[1.285,0]],6,[iron,0xd4a354,iron]);
  }
  for(const y of [.244,.931,1.098]) m.box(0,y,0,3.857,.065,.09,iron);
  if(far)return;
  m.box(0,1.146,0,3.89,.044,.128,0x98633b);
  for(const x of [-1.24,0,1.24]){
    for (const s of [-1,1]) {
      m.box(x+s*.424,.294,0,.043,.661,.047,iron);
      for(const d of [-1,1]) m.beam([x+s*.345,.618,0],[x,.618+d*.326,0],.029,.029,4,iron);
    }
    m.beam([x,.617,-.047],[x,.617,.047],.131,.131,8,0xd4a354,true);
  }
}

function seat(m,far) {
  for(const x of [-.68,.68]){
    m.box(x,-.088,0,.239,.524,.479,0x8f8980);
    m.box(x,.32,.227,.072,.623,.078,iron);
  }
  m.box(0,.388,0,1.844,.087,.502,wood);
  m.box(0,.617,.232,1.844,.292,.069,wood);
  if(!far) {
    for(const z of [-.184,0,.184]) m.box(0,.469,z,1.864,.03,.146,0xd18c52);
    for(const y of [.632,.782]) m.box(0,y,.186,1.864,.113,.035,0xce8144);
    for(const x of [-.87,.87]) {
      m.box(x,.451,-.16,.057,.228,.052,iron);
      m.box(x,.629,0,.063,.062,.436,iron);
    }
  }
}

function beach(m,far,tower,rescue=true) {
  const h=tower?1.67:.205;
  for(const x of [-.87,.87]) for(const z of [-.77,.77])
    m.box(x,tower ? -.63 : -.25,z,.13,h+(tower ? 2.698 : 2.318),.13,white);
  m.box(0,h-.154,0,2.1,.175,1.887,wood);
  m.box(0,h,.014,1.845,.908,1.61,rescue?ochre:teal);
  m.box(0,h+1.944,0,2.306,.16,2.147,rescue?red:blue);
  if(!tower) {
    m.box(0,h+.89,.47,1.834,1.065,.651,white);
    m.box(0,h+.932,.114,1.518,.823,.101,iron);
    m.box(0,h+.889,-.748,2.013,.071,.514,white);
  }
  if(far)return;
  for(const x of [-.94,.94]) m.box(x,h+.014,0,.04,.875,1.56,white);
  for(let i=-3;i<=3;i++)m.box(i*.264,h+1.866,-1.053,.264,.17,.079,i%2?white:rescue?red:teal);
  if(tower) {
    for (const x of [-.86,.86]) m.beam([x,.078,-.778],[x,h,.758],.066,.066,4,wood);
    for(const x of [.372,.818]) m.beam([x,-.63,-1.606],[x,h,-.931],.047,.047,4,wood);
    for(let i=-1;i<=5;i++)m.box(.595,i*.279,-1.442+i*.086,.51,.06,.148,wood);
    m.box(0,h+.133,-.802,.139,.648,.061,red);
    m.box(0,h+.38,-.807,.645,.146,.065,red);
  } else {
    if(rescue) m.box(0,h+.387,-.833,1.9,.15,.067,red);
    for(const x of [-.732,-.366,0,.366,.732])m.box(x,h+.035,-.796,.142,.831,.044,white);
  }
}

function stall(m,far) {
  for(const x of [-1.02,1.02])for(const z of [-.61,.61])m.box(x,-.149,z,.066,2.398,.066,iron);
  m.box(0,.014,-.327,2.009,.798,.674,0x315e4d);
  m.box(0,.793,-.327,2.218,.09,.813,wood);
  m.box(0,2.136,0,2.421,.163,1.728,red);
  if(far)return;
  for(let i=-4;i<=4;i++) {
    const col=i%2?white:red, x=i*.268;
    m.box(x,2.024,-.859,.268,.268,.056,col);
    for(const s of [-1,1]) {
      const a=[x-.134,2.278,s*.864],b=[x+.134,2.278,s*.864],c=[x+.134,2.669,0],d=[x-.134,2.669,0];
      if(s>0)m.quad(a,b,c,d,col);else m.quad(d,c,b,a,col);
    }
  }
  for(const x of [-.682,0,.682]) {
    m.box(x,.878,-.34,.631,.153,.631,0xc48b53);
    for(const u of [-.146,.146]) for(const z of [-.47,-.194])
      m.solid(x+u,z,[[.986,0],[1.062,.137],[1.173,0]],4,[x<0?red:x?ochre:0x79a334]);
  }
}

export const wayKey = (kind,name) => 'guide-'+kind+'-'+name.normalize('NFD').toLowerCase().replace(/[^a-z]+/g,'-');
function sign(kind,name) {
  const large=kind==='exit', ink=kind==='urban'?0x141b21:white;
  const panel=large?blue:kind==='urban'?white:0x813e20;
  const w=large?4.6:2.73, h=large?1.34:.774, y=large?3.13:2.492;
  return (m,far)=>{
    for(const x of large?[-1.42,1.42]:[0])m.cylinder(x,-.156,0,y+.254,.076,.064,far?4:7,steel);
    m.box(0,y-h/2,-.073,w,h,.115,ink);
    m.box(0,y-h*.45,-.134,w-h*.106,h*.9,.054,panel);
    // A straight-ahead arrow points to the mapped node ahead of the board.
    const point=(x,v)=>[(w*.5-h*.483)+x*h,y+v*h,-.174];
    m.tri(point(-.27,.019),point(0,.331),point(.27,.019),ink);
    m.quad(point(-.071,-.301),point(-.071,.019),point(.071,.019),point(.071,-.301),ink);
    if (!far) inscription(m,name.toUpperCase(),y,ink,false,w-h*1.14,h*.394,h*.333,.176);
  };
}
export const WAYS = { 'lookout-rail':rail, 'lookout-seat':seat, 'market-stall':stall,
  'rescue-tower':(m,f)=>beach(m,f,true), 'rescue-base':(m,f)=>beach(m,f,false),
  'beach-kiosk':(m,f)=>beach(m,f,false,false) };
for(const [kind,name] of guide.values()) WAYS[wayKey(kind,name)] = sign(kind,name);
for(const rows of Object.values(locations)) for(const [,,,name] of rows)
  if(name!=='tower' && name!=='base') WAYS[wayKey('exit',name)] = sign('exit',name);
