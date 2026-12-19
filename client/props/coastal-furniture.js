import { inscription } from './nameplates.js';

const navy=0x123251,white=0xfffaeb,orange=0xff5311,yellow=0xffc225;
const metal=0xa9bbc1,iron=0x232e35,blue=0x007dae,oak=0xc58a4d,teak=0x835337;

// A rescue-service pennant, independent of swimming conditions.
function flag(m,far){
  m.cylinder(0,-.17,0,4.91,.068,.046,far?5:8,white);
  m.cylinder(0,-.12,0,.73,.147,.117,6,navy);
  m.cylinder(0,4.72,0,.119,.078,.055,6,yellow);
  for(const [x,z,dx,dz] of [[0,0,.72,.125],[.72,.125,.64,-.22]]){
    for(const [h,color] of [[3.71,yellow],[4.12,0xe2241e]]){
      const p=[x,h,z],q=[x+dx,h,z+dz],a=[x+dx,h+.41,z+dz],b=[x,h+.41,z];
      const back=([u,v,w])=>[u,v,w+.027];
      m.quad(b,a,q,p,color);
      m.quad(back(p),back(q),back(a),back(b),color);
      if(h>4)m.quad(b,back(b),back(a),a,color);
      else m.quad(p,q,back(q),back(p),color);
      if(x)m.quad(q,a,back(a),back(q),color);
    }
  }
  if(!far)for(const y of [.64,.86,1.08])m.cylinder(0,y,0,.115,.076,.076,8,orange);
}

function shower(m,far,low){
  const h=low?.93:2.49;
  m.box(0,-.1,-.28,1.08,.16,1.19,teak);
  if(!far)for(let i=0;i<8;i++)m.box(0,.06,.22-i*.142,1.06,.033,.128,i%2?oak:0xe1b979);
  m.cylinder(0,.05,.092,h,.126,.112,far?6:10,blue);
  m.cylinder(0,.05,.092,.18,.18,.166,8,metal);
  m.cylinder(0,h,.092,.095,.123,.123,8,white);
  const y=low?.49:h-.05;
  m.beam([0,y,.092],[0,y,-.485],.057,.057,6,metal,true);
  m.cylinder(0,y-.112,-.485,.12,.17,.063,far?6:10,navy);
  m.cylinder(0,y-.14,-.485,.035,.157,.157,8,white);
  m.beam([0,h*.62,.02],[0,h*.62,-.091],.085,.085,6,yellow,true);
  if(!far)for(const a of [.28,h-.22])m.cylinder(0,a,.092,.077,.131,.131,10,white);
}

function bin(m,far){
  const n=far?6:10;
  m.solid(0,0,[[-.085,0],[-.085,.27],[.12,.315],[.72,.36],[.81,.38],[.855,.29],[.854,.001]],n,
    [iron,navy,blue,white,navy,iron]);
  for(const s of [-1,1])m.box(.324*s,.76,0,.062,.27,.11,navy);
  m.cylinder(0,1.01,0,.096,.406,.351,n,yellow);
  if(!far)for(const s of [-1,1])m.box(0,.345,s*.333,.213,.212,.048,white);
}

// Short removable duckboard end section with tapered approaches.
function ramp(m,far){
  const count=far?6:18,step=4/count;
  for(let i=0;i<count;i++){
    const x=-2+step*(i+.5),h=.164-.109*Math.max(0,(Math.abs(x)-1.12)/.88);
    m.box(x,-.115,0,step-.012,h+.115,1.44,i%2?oak:0xd9ae78);
  }
  for(const s of [-1,1]){
    for(const x of [-1.46,0,1.46])m.box(x,-.12,s*.71,.117,1.24,.117,teak);
    m.box(0,1.071,s*.71,3.18,.114,.139,oak);
    if(!far){
      m.box(0,.57,s*.71,2.9,.076,.074,teak);
      for(const x of [-1.46,1.46])m.box(x,1.182,s*.71,.132,.065,.148,white);
    }
  }
}

function mooring(m,far,cleat){
  m.box(0,-.055,0,.602,.115,.386,iron);
  if(cleat){
    for(const s of [-1,1]){
      m.box(s*.132,.047,0,.104,.184,.128,metal);
      m.beam([s*.177,.202,0],[s*.426,.262,0],.083,.049,far?4:7,metal,true);
    }
    m.box(0,.159,0,.385,.124,.144,metal);
  }else{
    m.solid(0,0,[[.048,.192],[.15,.167],[.384,.155],[.408,.245,.21],[.543,.248,.209],[.574,0]],far?6:10,[yellow,iron,yellow,yellow,yellow]);
    m.box(.22,.398,0,.26,.136,.273,yellow);
  }
  if(!far)for(const x of [-.24,.24])for(const z of [-.133,.133])m.cylinder(x,.059,z,.036,.034,.034,5,metal);
}

function ring(m,far){
  m.box(0,-.13,0,.137,2.03,.14,navy);
  m.box(0,1.64,-.072,.52,.139,.223,metal);
  m.box(0,1.858,0,.168,.135,.17,white);
  const n=far?8:16;
  const point=i=>[.398*Math.cos(i*Math.PI*2/n),1.346+.398*Math.sin(i*Math.PI*2/n),-.201];
  for(let i=0;i<n;i++)m.beam(point(i),point(i+1),.093,.093,far?4:8,i%(n/4)?orange:white);
  if(!far)m.box(0,.183,0,.153,.372,.16,orange);
}

function fuel(m,far){
  m.box(0,-.12,0,.137,2.41,.138,metal);
  m.box(0,1.704,0,2.05,.752,.154,navy);
  m.box(0,1.737,0,2.065,.077,.166,yellow);
  if(!far)inscription(m,'COMBUST\u00cdVEL',2.093,white,true,1.854,.237,0,.081);
}

export const COASTAL_MODELS={
  'beach-flag':flag,'beach-ramp':ramp,'beach-bin':bin,
  'beach-shower':(m,f)=>shower(m,f,false),'beach-rinse':(m,f)=>shower(m,f,true),
  'dock-bollard':(m,f)=>mooring(m,f,false),'dock-cleat':(m,f)=>mooring(m,f,true),
  'life-ring':ring,'dock-fuel':fuel
};

// The same calendar window as Life's beach demand. Permanent quay hardware
// has a separate material. Both LODs follow live date changes.
export function beachMaterial(material,settings,season){
  const calendar=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Lisbon',month:'numeric'});
  let minute,active,enabled=true;
  Object.defineProperty(material,'visible',{
    enumerable:true,
    get(){
      if(!enabled)return false;
      const t=settings?.date?.getTime();
      if(!Number.isFinite(t))return !season||season.value>=120/365&&season.value<273/365;
      if(Math.floor(t/60000)!==minute){
        minute=Math.floor(t/60000);
        const month=Number(calendar.format(t));
        active=month>=5&&month<=9;
      }
      return active;
    },
    set(value){enabled=value;}
  });
  return material;
}
