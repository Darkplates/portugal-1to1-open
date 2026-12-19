// Opaque, unbranded street equipment. Local -Z is the service side.
const dark=0x203142, silver=0xabbec5, cream=0xfff5dc, blue=0x1265b8, teal=0x008577;
const red=0xce3024, gold=0xffb019, lime=0x95c539;
const rod=(m,a,b,r,c)=>m.beam(a,b,r,r,5,c);

function slide(m,far) {
  for(const x of [-1.23,-.33])for(const z of [-.49,.49]) {
    m.box(x,-.15,z,.11,2.52,.11,blue);
    if(!far)m.box(x,2.07,z,.14,.18,.14,gold);
  }
  m.box(-.78,1.08,0,1.11,.16,1.13,teal);
  for(const z of [-.49,.49]) {
    m.box(-.78,1.24,z,.88,.62,.09,gold);
    rod(m,[-.3,1.31,z],[1.41,.29,z],.085,red);
    rod(m,[-1.28,1.18,z],[-1.81,-.08,z],.058,blue);
  }
  // The chute is a solid inclined deck with a level run-out.
  const a=[-.36,1.24,-.49],b=[1.42,.19,-.49],c=[1.42,.19,.49],d=[-.36,1.24,.49];
  const [e,f,g,h]=[a,b,c,d].map(([x,y,z])=>[x,y-.095,z]);
  m.quad(a,d,c,b,red);m.quad(e,f,g,h,red);
  m.quad(a,b,f,e,red);m.quad(d,h,g,c,red);
  m.quad(b,c,g,f,red);m.quad(a,e,h,d,red);
  m.box(1.59,.094,0,.4,.1,.98,red);
  m.box(-.78,2.31,0,1.39,.14,1.4,teal);
  m.solid(-.78,0,[[2.44,1],[2.99,0]],4,[red],Math.PI/4);
  if(far)return;
  for(let i=1;i<=4;i++)m.box(-1.78+i*.1,i*.227,0,.17,.072,1.02,gold);
  for(const z of [-.55,.55])for(const x of [-.98,-.58])m.box(x,1.41,z,.082,.32,.034,blue);
}

function gym(m,far) {
  // Stepped pull-up bars and a pair of low parallel rails.
  for(const [x,h] of [[-1.42,2.43],[-.04,2.43],[1.35,1.89]]) {
    m.cylinder(x,-.14,.55,h+.14,.087,.087,far?4:7,teal);
    m.box(x,h-.16,.55,.19,.19,.19,gold);
    if(!far)m.box(x,-.05,.55,.26,.23,.26,dark);
  }
  for(const [x,h] of [[-.73,2.28],[.655,1.74]]) {
    m.box(x,h,.55,1.39,.077,.077,gold);
    if(!far)for(const d of [-.38,.38])m.box(x+d,h-.012,.55,.29,.101,.1,dark);
  }
  for(const z of [-.41,-1.05]) {
    for(const x of [-.97,.45])m.box(x,-.13,z,.096,1.2,.096,teal);
    m.box(-.26,1.02,z,1.73,.1,.1,gold);
    if(!far)for(const x of [-.97,.45])m.box(x,.83,z,.13,.14,.13,dark);
  }
}

function phone(m,far) {
  m.box(0,-.13,.14,.23,1.24,.22,dark);
  m.box(0,.92,.13,.56,.91,.29,silver);
  m.box(0,1.82,0,.81,.19,.69,red);
  for(const x of [-.34,.34])m.box(x,1.07,0,.075,.8,.54,red);
  m.box(0,1.18,-.038,.49,.59,.07,dark);
  m.box(.084,1.55,-.082,.235,.118,.039,0x81eddd);
  m.box(-.143,1.269,-.128,.074,.373,.11,cream);
  if(far)return;
  for(const h of [1.25,1.58])m.box(-.14,h,-.127,.14,.104,.18,cream);
  for(let i=0;i<3;i++)for(let j=0;j<3;j++)m.box(.02+.067*i,1.28+.069*j,-.084,.044,.04,.034,silver);
  for(const x of [-.128,.128])m.box(x,1.874,-.353,.092,.084,.026,cream);
  m.box(0,1.92,-.351,.3,.042,.026,cream);
  rod(m,[-.14,1.27,-.14],[-.1,.98,-.16],.018,dark);
  rod(m,[-.1,.98,-.16],[.09,1.19,-.06],.018,dark);
}

function charge(m,far) {
  m.box(0,-.14,0,.51,1.59,.36,cream);
  m.box(0,-.08,0,.57,.29,.43,dark);
  m.box(0,1.4,0,.56,.17,.41,teal);
  m.box(0,.68,-.184,.432,.68,.054,dark);
  m.box(0,1.09,-.218,.29,.154,.04,0x42dbbd);
  for(const s of [-1,1]) {
    m.box(s*.278,1.04,0,.093,.23,.193,lime);
    const path=[[.29,1.16],[.43,.97],[.45,.38],[.32,.27],[.25,.48]];
    for(let i=1;i<path.length;i++){
      const p=([x,y])=>[s*x,y,0];
      rod(m,p(path[i-1]),p(path[i]),.032,dark);
    }
  }
  if(far)return;
  for(const x of [-.12,.12])m.box(x,.795,-.221,.133,.154,.065,silver);
  rod(m,[.066,.59,-.193],[-.05,.45,-.193],.038,teal);
  rod(m,[-.05,.45,-.193],[.052,.45,-.193],.036,teal);
  rod(m,[.052,.45,-.193],[-.07,.3,-.193],.036,teal);
}

// A payment terminal and four locking bays with tubular wheel guides.
function dock(m,far) {
  m.box(0,-.09,0,3.54,.18,.52,dark);
  m.box(-1.48,.085,0,.49,1.9,.27,teal);
  m.box(-1.48,1.43,0,.53,.52,.32,blue);
  m.box(-1.48,.96,-.143,.385,.407,.072,dark);
  if(!far) {
    m.box(-1.48,1.125,-.184,.29,.167,.04,0xa0e6ea);
    for(const x of [-1.604,-1.356])for(let i=0;i<8;i++){
      const p=(j,r)=>[x+r*Math.sin(j*Math.PI/4),1.64+r*Math.cos(j*Math.PI/4),-.164];
      m.quad(p(i,.067),p(i,.09),p(i+1,.09),p(i+1,.067),cream);
    }
    for(const [a,b] of [[[0,0],[.083,.113]],[[.083,.113],[.16,0]],[[.16,0],[0,0]],
        [[.16,0],[.195,.132]],[[.248,0],[.177,.158]],[[.083,.111],[.2,.111]]])
      m.beam([-1.604+a[0],1.64+a[1],-.17],[-1.604+b[0],1.64+b[1],-.17],.013,.013,4,cream);
  }
  for(const x of [-.89,-.11,.67,1.45]) {
    m.box(x,.076,.065,.235,.73,.291,silver);
    m.box(x,.693,.065,.262,.245,.31,teal);
    m.box(x,.76,-.105,.157,.086,.061,dark);
    if(far)continue;
    m.box(x,.872,-.098,.124,.048,.042,lime);
    for(const u of [-.075,.075]) {
      rod(m,[x+u,.078,-.195],[x+u,.34,-.444],.026,dark);
      rod(m,[x+u,.34,-.444],[x+u,.51,-.066],.026,dark);
    }
  }
}

function swings(m,far) {
  for(const x of [-1.57,1.57]) {
    for(const z of [-.97,.97]) {
      rod(m,[x,-.12,z],[x,2.38,0],.075,blue);
      if(!far)m.box(x,-.055,z*.914,.2,.26,.23,teal);
    }
    m.box(x,2.24,0,.225,.245,.224,red);
  }
  m.box(0,2.29,0,3.54,.145,.145,gold);
  for(const x of [-.72,.72]) {
    for(const s of [-1,1]) {
      const u=x+s*.28;
      m.box(u,.51,0,.038,1.82,.038,dark);
      if(!far) {
        m.box(u,2.18,0,.105,.15,.135,teal);
        for(const z of [-.128,.128])rod(m,[u,.76,0],[u,.476,z],.021,dark);
      }
    }
    m.box(x,.45,0,.638,.082,.326,red);
    if(!far)m.box(x,.411,0,.53,.042,.27,dark);
  }
}

export const EQUIPMENT={'play-swings':swings,'play-slide':slide,'street-gym':gym,'public-phone':phone,
  'charge-post':charge,'cycle-dock':dock};
