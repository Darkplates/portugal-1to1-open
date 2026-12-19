import { surfaceBatch } from './landmark-surfaces.js';
import { facade } from './icon-geometry.js';

// Local statue frame: +Z looks out, and Y is a fraction of the full
// figure height. All the lofts in one procession share a single batch.
export function sculpture(g, material, level) {
  const stone=surfaceBatch();
  function person(x,y,z,height,yaw,pose,hat=false) {
    const f=facade(g,x,z,yaw);
    const point=(u,v,d)=>f.point(u*height,y+v*height,d*height);
    const beam=(a,b,w)=>g.beam(material,point(...a),point(...b),height*w);
    const hand=pose%2 ? -1 : 1;
    function loft(profile,n,folds=false) {
      const rings=profile.map(([v,w,d,forward=0,shift=0])=>
        Array.from({length:n},(_,i)=>{
          const a=i*2*Math.PI/n;
          const k=folds && !level ? 1+.115*Math.sin(7*a+v*3) : 1;
          return point(shift+w*k*Math.sin(a),v,forward+d*k*Math.cos(a));
        }));
      stone.face(...rings[0].slice().reverse());
      for(let j=1;j<rings.length;j++)for(let i=0;i<n;i++) {
        const k=(i+1)%n;
        stone.face(rings[j-1][i],rings[j-1][k],rings[j][k],rings[j][i]);
      }
      stone.face(...rings.at(-1));
    }
    // Alternate long mantles, tunics and the direction of the weight shift.
    const hem=pose%3===0 ? .045 : .18;
    const shift=.023*hand;
    const body=[[hem,.157,.115,-.024], [.34,.136,.105,-.023,shift],
      [.56,.107,.099,0,shift],[.72,.167,.094,0,shift],[.79,.139,.081],
      [.817,.055,.057],[.85,.049,.043]];
    loft(level===2?[body[0],body[2],body[3],body[5],body[6]]:body,[16,8,6][level],true);
    const head=[[.819,.048,.067,.028],[.868,.078,.09,.019],[.935,.086,.092],
      [.978,.066,.074,-.005],[1,.032,.038,-.012]];
    loft(level===2?[head[0],head[2],head[4]]:head,[10,7,5][level]);
    for (const s of [-1,1]) {
      const u=s*.072;
      beam([u,0,s*.029],[u+shift,.26,0],.099);
      if(!level) beam([u,.038,s*.029],[u,.038,s*.029+.105],.075);
      const elbow=[s*.185,.568+.038*(pose%3),.075];
      const palm=s===hand?[s*.078,.661+.044*(pose%3),.161]:[s*.128,.424,.109];
      beam([shift+s*.107,.74,.002],elbow,.092);
      beam(elbow,palm,.065);
      if (!level) beam(palm,[palm[0]*.78,palm[1]+.032,palm[2]],.052);
    }
    if(level===2)return;
    if(hat)loft([[.919,.123,.119],[.946,.13,.115],[.961,.091,.092],[.997,.078,.069]],level?7:12);
    beam([-.125,.755,.046],[.055,.565,.104],.037);
    if(level)return;
    beam([0,.916,.088],[0,.883,.126],.026);
    beam([-.06,.922,.071],[.06,.922,.071],.023);
    // Folded manuscript, or a long staff with a terminal, held at the chest.
    if(pose%3===1) f.box(material,hand*.07*height,y+.61*height,.158*height,
      .143*height,.186*height,.042*height);
    if(pose%3===2) beam([hand*.133,.084,.144],[hand*.065,.958,.164],.027);
    for(const s of [-1,1])beam([s*.042,.785,.069],[s*.153,.748,.064],.04);
  }
  return {person,finish:()=>stone.finish(g,'Carved mantles and heads',material)};
}

export function attic(g,level) {
  const group=sculpture(g,'marble',level);
  for(const [i,x] of [-10,-6.45,6.45,10].entries()) {
    g.box('lioz',x,20.72,4.91,1.93,.59,1.75);
    group.person(x,21.31,4.93,3.54,-Math.sign(x)*.25,i,i===0 || i===3);
    if(level===2)continue;
    for(const y of [3.71,16.58,16.9])g.cylinder('marble',x,y,5.02,.81,.21,14);
    for(let j=-3;j<=3;j++) {
      const a=j*.395;
      const p=(y,r)=>[x+r*Math.sin(a),y,5.02+r*Math.cos(a)];
      if(!level)g.beam('lioz',p(3.88,.735),p(16.6,.59),.075);
      g.beam('marble',p(16.75,.66),p(17.53,.91),.19);
    }
  }
  // Glory reaches outward over the seated allegories on either side.
  group.person(0,25.23,.1,4.77,0,0);
  for(const s of [-1,1]){
    group.person(s*3.86,25.23,.11,3.06,-s*.59,1);
    g.beam('marble',[s*.57,28.76,.18],[s*1.88,28.34,.46],.39);
    g.beam('marble',[s*1.88,28.34,.46],[s*3.14,28.54,.55],.28);
    if(level<2)g.chain('marble',Array.from({length:17},(_,j)=>{
      const a=j*Math.PI/8;
      return [s*3.58+.58*Math.cos(a),28.51+.16*Math.cos(a),.55+.57*Math.sin(a)];
    }),.13);
  }
  group.finish();
  for(const y of [18.91,20.22,21.14])g.box('lioz',0,y,4.82,24.38,.22,.52);
  if(level===2)return;
  for (let j=-17;j<=17;j++)g.box('marble',j*.68,20.94,4.91,.37,.45,.48);
  // Stone coffers on the intrados. Tangential ribs follow the barrel,
  // with the spring line clear across the whole street.
  for(const z of (level?[-4.31,4.31]:[-4.31,-2.16,0,2.16,4.31])) {
    g.chain('marble',Array.from({length:25},(_,j)=>[4.37*Math.cos(j*Math.PI/24),
      10.25+4.37*Math.sin(j*Math.PI/24),z]),.25,.25);
  }
  if(!level) for(let j=1;j<16;j++){
    const a=j*Math.PI/16;
    g.box('lioz',4.33*Math.cos(a),10.18+4.33*Math.sin(a),0,.18,.19,8.65);
  }
}

export function procession(g,level) {
  const group=sculpture(g,'marble',level);
  for(const s of [-1,1]) {
    for(let i=0;i<16;i++) {
      const z=-14.3+i*2.15;
      const top=z<-3 ? 21+(-3-z)*5/13 : z<12 ? 21-(z+3)*.8 : 9-(z-12)*.1;
      // The old decreasing lateral offset buried most of the train.
      // Seat each plinth in the sloping flank, facing the prow.
      g.box('lioz',s*7.07,top-.69,z,2.23,1.04,1.85);
      group.person(s*7.13,top+.35,z,3.25+(i%4)*.23,s*(.42+.18*(i%3)),i+(s>0?1:0),i%4===0);
      if(level<2)g.box('marble',s*7.12,top+.17,z,2.23,.18,1.91);
    }
  }
  g.box('lioz',0,9.34,20.6,3.76,1.16,2.62);
  group.person(0,10.5,20.64,5.26,0,0,true);
  group.finish();
  // The small ship rests across the Infante's forearms.
  for(const s of [-1,1])g.beam('marble',[s*.79,13.7,21],[s*.51,13.81,21.85],.28);
  g.profile('marble',[[-1.28,13.78],[-.81,13.45],[.8,13.45],[1.32,13.78]],21.83,.56);
  g.box('marble',0,13.74,21.83,.095,1.34,.095);
  g.profile('marble',[[0,14.01],[.81,14.1],[0,15]],21.83,.13);
}
