import { inscription } from './nameplates.js';

const steel=0x9cadb8, navy=0x0a365a, blue=0x075485, amber=0xffb12c;
const black=0x192331, white=0xfff9e9, red=0xd72921, wood=0xb15b28;

// An unprotected crossing has a crossbuck alone. Raised arms are static.
function crossing(m,far,lights,gate) {
  const centre=lights?2.29:2.39;
  m.box(0,-.17,0,.135,centre+.32,.135,steel);
  m.box(0,-.1,0,.224,.46,.224,black);
  if(!lights&&!gate)for(const s of [-1,1]) {
    const p=x=>[x,centre+s*.63*x,s*.047-.134];
    m.beam(p(-.67),p(.67),.133,.133,far?3:4,white);
    for(const side of [-1,1])m.beam(p(side*.659),p(side*.963),.135,.135,far?3:4,red,!far);
  }
  if(lights) {
    m.box(0,2.41,0,.172,.074,.172,black);
    m.box(0,1.654,-.092,1.29,.738,.14,white);
    m.box(0,1.703,-.173,1.195,.641,.1,black);
    for(const x of [-.308,.308]){
      m.beam([x,2.035,-.214],[x,2.035,-.299],.201,.201,far?6:10,0xf83223,true);
      if(!far){
        m.box(x,2.228,-.347,.483,.064,.369,black);
        for(const s of [-1,1])m.box(x+s*.218,2.011,-.302,.041,.242,.27,black);
      }
    }
  }
  if(!gate)return;
  m.box(.596,-.144,.022,.59,1.326,.556,amber);
  m.box(.596,.832,.022,.624,.344,.573,black);
  m.box(.596,1.118,.022,.22,.33,.2,steel);
  const bands=far?4:8,step=3.96/bands;
  for(let i=0;i<bands;i++)m.box(.596,1.396+i*step,.022,.155,step,.16,i%2?red:white);
  if(!far){
    m.box(.596,.18,-.266,.439,.537,.044,black);
    m.box(.596,.22,-.29,.373,.459,.021,amber);
    m.box(.596,1.318,.022,.23,.186,.234,red);
  }
}

function seat(m,far) {
  for(const x of [-.84,.84]){
    m.box(x,-.1,0,.092,.567,.41,navy);
    m.box(x,.281,.213,.082,.64,.078,navy);
    if(!far){
      m.box(x,.009,0,.213,.085,.554,steel);
      m.box(x,.435,-.11,.062,.197,.082,steel);
      m.box(x,.61,0,.078,.073,.483,navy);
    }
  }
  m.box(0,.348,0,2.16,.071,.34,steel);
  if(far){
    m.box(0,.417,0,2.18,.084,.524,wood);
    m.box(0,.572,.164,2.18,.328,.085,wood);
    return;
  }
  for(const z of [-.204,-.068,.068,.204])m.box(0,.408,z,2.173,.073,.116,wood);
  for(const y of [.544,.68,.816])m.box(0,y,.145,2.173,.118,.074,wood);
}

function shelter(m,far) {
  for(const x of [-1.85,1.85]){
    for(const z of [-.695,.695])m.box(x,-.154,z,.124,2.883,.127,navy);
    m.box(x,2.523,0,.163,.17,1.83,steel);
    if(!far)for(const s of [-1,1])m.beam([x,2.116,s*.695],[x,2.601,s*.17],.06,.06,4,steel);
  }
  m.box(0,2.652,0,4.267,.128,2.025,white);
  m.box(0,2.53,-.966,4.3,.265,.14,blue);
  m.box(0,2.506,-.977,4.31,.062,.163,amber);
  m.box(0,.252,.702,3.664,.642,.117,blue);
  m.box(0,.892,.705,3.664,1.34,.073,0x729ba2);
  if(far)return;
  for(const x of [-.612,.612])m.box(x,.253,.689,.077,2.423,.138,navy);
  m.box(0,1.37,.696,3.671,.093,.106,amber);
  m.box(0,2.188,.7,3.682,.086,.117,navy);
  for(const x of [-1.85,1.85]){
    m.box(x,.236,0,.119,.72,1.371,blue);
    m.box(x,1.375,0,.119,.072,1.371,amber);
    m.box(x,.94,0,.068,1.183,1.365,0x759ea6);
  }
}

function timetable(m,far) {
  for(const x of [-.763,.763])m.box(x,-.14,0,.091,2.391,.091,navy);
  m.box(0,.772,0,1.681,1.561,.143,blue);
  m.box(0,.857,-.074,1.487,1.019,.044,white);
  m.box(0,1.922,-.078,1.686,.056,.04,amber);
  if(far)return;
  inscription(m,'HOR\u00c1RIOS',2.141,white,false,1.413,.218,0,.075);
  inscription(m,'PARTIDAS',1.758,blue,false,.965,.117,0,.099);
  for(let i=0;i<6;i++) {
    const y=.955+i*.119;
    m.box(0,y,-.101,1.369,.019,.016,steel);
    m.box(-.61,y+.018,-.103,.131,.053,.019,blue);
    m.box(.188,y+.018,-.103,.792,.051,.019,i%2?steel:navy);
  }
}

export const RAIL_MODELS={
  'rail-cross':(m,f)=>crossing(m,f,false,false),
  'rail-warning':(m,f)=>crossing(m,f,true,false),
  'rail-barrier':(m,f)=>crossing(m,f,true,true),
  'rail-gate':(m,f)=>crossing(m,f,false,true),
  'rail-seat':seat,'rail-shelter':shelter,'rail-times':timetable,
};
