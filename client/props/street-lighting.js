const zinc=0xa4b1b8, slate=0x293d49, gold=0xc59848, green=0x13463e, dial=0xfff8d7;
const glass=0xffe6ac;
export function mast(m,far) {
  m.solid(0,0,[[-.16,0],[-.16,.29],[.32,.29],[.46,.17],[11.68,.083],[12.35,.083],[12.35,0]],
    far?4:8,[slate,slate,zinc,zinc,slate,zinc]);
  m.beam([0,11.67,0],[0,12.25,-1.62],.098,.07,far?4:6,zinc);
  if(!far) {
    m.beam([0,11.14,0],[0,12.066,-1.12],.051,.045,5,slate);
    m.box(0,.61,-.164,.154,.54,.04,slate);
    m.box(0,.69,-.189,.114,.13,.024,gold);
    m.cylinder(0,11.55,0,.24,.14,.14,6,slate);
  }
  for(const x of [-.354,.354]) {
    m.box(x,12.2,-1.68,.59,.16,1.08,slate);
    m.box(x,12.086,-1.68,.52,.123,.96,glass,1);
    if(!far)for(const d of [-.32,0,.32])m.box(x,12.35,-1.68+d,.51,.06,.062,zinc);
  }
  m.box(0,12.215,-1.68,1.39,.118,.185,zinc);
}

// Opaque double dial with reverse-side hands mirrored in local coordinates.
// The hands are static, like the other instanced street signs.
export function clock(m,far) {
  const h=3.13;
  m.solid(0,0,[[-.11,0],[-.11,.25],[.18,.25],[.34,.16],[.73,.14],[.81,.1],[2.46,.07],[2.64,.18]],
    far?4:7,[slate,green,gold,green,gold,green,gold]);
  m.beam([0,h,-.14],[0,h,.14],.622,.622,far?10:20,green,true);
  for(const side of [-1,1]) {
    const p=(x,y,z)=>[x*side,h+y,z*side];
    m.beam(p(0,0,.134),p(0,0,.16),.54,.54,far?10:16,dial,true);
    if(!far)for(let i=0;i<12;i++){
      const a=i*Math.PI/6,x=Math.sin(a),y=Math.cos(a);
      const tick=(r,w)=>p(x*r+y*w,y*r-x*w,.165);
      const inner=i%3 ? .43 : .38;
      m.quad(tick(.486,-.017),tick(inner,-.017),tick(inner,.017),tick(.486,.017),slate);
    }
    m.beam(p(0,0,.18),p(-.228,.159,.18),.036,.029,4,slate,true);
    m.beam(p(0,0,.187),p(.351,.206,.187),.029,.021,4,slate,true);
    if(!far)m.beam(p(0,0,.158),p(0,0,.234),.052,.052,5,0xa53b28,true);
  }
  if(!far)m.solid(0,0,[[3.71,.077],[3.82,.095],[3.97,0]],6,[gold,green]);
}

export function spout(m,far) {
  const stone=0xd4c4a4, trim=0x827867, water=0x63bacc;
  m.box(0,-.13,0,1.48,.29,1.19,trim);
  m.box(0,.15,.317,1.22,1.37,.426,stone);
  m.box(0,1.45,.31,1.39,.142,.54,trim);
  m.box(0,.132,-.49,1.33,.425,.146,stone);
  for(const x of [-.61,.61])m.box(x,.146,-.15,.14,.412,.57,stone);
  m.box(0,.147,-.151,1.09,.312,.553,water);
  m.box(0,.83,.078,.351,.348,.09,trim);
  m.beam([0,1.01,.058],[0,.971,-.237],.053,.043,far?4:7,gold,true);
  if(far)return;
  m.beam([0,.972,-.23],[0,.45,-.243],.019,.013,5,water);
  for(const x of [-.512,.512])m.box(x,.549,.092,.127,.91,.095,trim);
  m.box(0,1.57,.31,1.16,.113,.455,stone);
  m.solid(0,.31,[[1.65,.105],[1.73,.105],[1.826,.139],[1.957,0]],7,[trim,stone,stone]);
  m.box(0,1.208,.091,.41,.186,.035,0x24528c);
  for(const x of [-.122,0,.122])m.box(x,1.253,.069,.069,.082,.021,dial);
}
