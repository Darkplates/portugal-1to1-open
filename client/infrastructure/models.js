// Local +Z points aft on aircraft, out to sea on cranes. Dimensions in metres.
const white = 0xf3f2eb, glass = 0x203447, rubber = 0x293038, steel = 0x89969b;
const paint = [0x197e96, 0xc84434, 0x254882, 0xe39c27];
const cargo = [0xbb4733, 0x40758e, 0xe1d9bf, 0x28726b, 0x913b30, 0xd19239, 0x395270];

export function model(kind, variant, close) {
  const positions = [], colors = [], indices = [];
  const accent = paint[variant];
  const scale = kind === 'wide' ? 1.53 : kind === 'prop' ? .74 : 1;

  function face(color, points) {
    const base = positions.length / 3;
    const rgb = [16,8,0].map(shift => ((color >> shift & 255) / 255) ** 2.2);
    for (const [x,y,z] of points) {
      positions.push(x*scale,y*scale,z*scale);
      colors.push(...rgb);
    }
    for (let i=2;i<points.length;i++) indices.push(base,base+i-1,base+i);
  }

  // Closed sections run counterclockwise as seen from the positive axis.
  function loft(color, rings, panel = () => color) {
    face(color, rings[0].slice().reverse());
    for (let i=1;i<rings.length;i++) {
      const a=rings[i-1], b=rings[i];
      for (let j=0;j<a.length;j++) {
        const k=(j+1)%a.length;
        const tint=panel(i,j);
        if(tint!=null)face(tint,[a[j],a[k],b[k],b[j]]);
      }
    }
    face(color,rings.at(-1));
  }

  function box(color,x,y,z,w,h,d,tilt=0,buriedSide=-1) {
    const c=Math.cos(tilt), s=Math.sin(tilt);
    loft(color,[-d/2,d/2].map(t=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>
      [x+i*w/2,y+j*h*c/2-t*s,z+j*h*s/2+t*c])),(_,j)=>j===buriedSide?null:color);
  }

  function tube(color,x,y,profile,panel) {
    const n=close?10:6;
    loft(color,profile.map(([z,r,dy=0])=>Array.from({length:n},(_,i)=>{
      const a=i*2*Math.PI/n;
      return [x+r*Math.cos(a),y+dy+r*Math.sin(a),z];
    })),panel);
  }

  // Axle runs across the chassis. The lowest vertex is on the apron.
  function wheel(x,z,r,w) {
    loft(rubber,[x-w/2,x+w/2].map(u=>Array.from({length:8},(_,i)=>{
      const a=i*Math.PI/4;
      return [u,r+r*Math.cos(a),z+r*Math.sin(a)];
    })));
  }

  function aircraft() {
    const prop=kind==='prop';
    const wide=kind==='wide';
    tube(white,0,4,[[-18.5,.4,-.55],[-17,1.42,-.35],[-14,2],[9,2],[13,1.55,.48],[18,.45,1.35]],
      (i,j)=>i===5 || (i===4 && j>=(close?5:3)) ? accent :
        j>=(close?6:4) ? 0xbac7cd : white);
    // Wrapped windscreen with angled side panes and centre post.
    const cockpit=(y,front,w)=>[[-w,y,-15.58],[w,y,-15.58],[w*.93,y,front+.7],
      [w*.54,y,front],[-w*.54,y,front],[-w*.93,y,front+.7]];
    loft(glass,[cockpit(4.09,-17.63,1.68),cockpit(4.94,-16.98,1.43)]);
    box(white,0,4.53,-17.30,.13,1.15,.18,.65);
    // Raked fin with a painted crown.
    const fin=(y,z,d,w)=>[[-w,y,-d+z],[-w,y,d+z],[w,y,d+z],[w,y,-d+z]];
    loft(accent,[fin(5,13.4,3.8,.4),fin(10.6,16.3,1.65,.18),fin(12,16.9,1.1,.12)],
      i=>i===2?white:accent);
    for (const side of [-1,1]) {
      // Swept, tapered wings and smaller tailplanes, with slight dihedral.
      for (const tail of [false,true]) {
        const span=tail?7:18, y=tail?(prop?10.5:5.3):prop?5.7:3;
        const sections=[0,span].map(r=>{
          const z=(tail?(prop?16:14):-1)+r*(prop?.09:wide?.4:.34);
          const d=(tail?2:4)*(r?.27:1), h=r?.13:.4, mid=y+r*.065;
          return [[-h,-d],[h,-d],[h,d],[-h,d]].map(([dy,dz])=>[r*side,mid+dy,z+dz]);
        });
        loft(white,side>0?sections:sections.reverse());
      }
      const x=side*6, y=prop?4.7:2;
      const radius=prop?.86:wide?1.38:1.15;
      box(steel,x,prop?5.3:3.18,-1.7,.69,1.31,3.65,-.18);
      tube(rubber,x,y,[[-4.32,.74*radius],[-4.72,.88*radius],[-4.6,radius],
        [-1.6,radius],[0,.63*radius]],i=>[0,glass,white,accent,steel][i]);
      if(close && !prop)tube(rubber,x,y,[[-.2,.62*radius],[.77,.45*radius]]);
      if(close && !prop)tube(steel,x,y,[[-4.92,.1],[-4.29,.31]]);
      if(prop) {
        tube(white,x,y,[[-5.48,.08],[-4.3,.46]]);
        for(const a of [0,Math.PI/3,-Math.PI/3])
          loft(rubber,[-5.12,-4.94].map(z=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>
            [x+.14*u*Math.cos(a)-2.8*v*Math.sin(a),y+.14*u*Math.sin(a)+2.8*v*Math.cos(a),z])));
      }
      if(!close&&!prop){
        // Keep the tip silhouette and one continuous passenger window band.
        const tip=wide?6.2:5.12;
        const foil=(r,h,z,d)=>fin(h,z,d,.115).map(([u,v,t])=>[u+side*r,v,t]);
        loft(accent,[foil(17.64,4,tip,1),foil(17.88,wide?5.67:6.16,tip+1.1,.37)]);
        box(0x637681,side*1.94,4.35,-1.7,.18,.38,21.9);
      }
      if(close){
        for(let i=0;i<27;i++) {
          const z=-13+i*.83;
          if(!prop || Math.abs(z+1)>2)
            box(glass,side*1.88,4.35,z,.28,.44,.49,0,side>0?3:1);
        }
        if(!prop){
          const tip=wide?6.2:5.12;
          const foil=(r,h,z,d)=>fin(h,z,d,.115).map(([u,v,t])=>[u+side*r,v,t]);
          loft(accent,[foil(17.64,4,tip,1),foil(17.88,4.62,tip+.21,.82),
            foil(17.88,wide?5.67:6.16,tip+1.1,.37)]);
        }
        box(accent,side*1.81,3.28,-2,.27,.35,22.4);
      }
      if(prop)box(steel,side*2.15,2.22,2,2.25,.84,3.7);
    }
    for(const [x,z] of [[0,-13],[-3,2],[3,2]]) {
      box(steel,x,1.75,z,.28,2.7,.32);
      if(close) {
        for(const offset of [-.29,.29])wheel(x+offset,z,.46,.39);
        box(steel,x,1.54,z-.46,.19,2.32,.19,-.45);
        if(wide && x){
          box(rubber,x,.52,z+.54,.31,.23,1.41);
          for(const offset of [-.29,.29])wheel(x+offset,z+1.1,.46,.39);
        }
      } else box(rubber,x,.45,z,.86,.9,.95);
    }
  }

  function gantry() {
    const red=0xd94e29;
    for(const x of [-9,9]){
      for(const z of [-12,12]){
        box(steel,x,-1.8,z,3.8,3.6,3.8);
        box(rubber,x,.75,z,3,1.5,3);
        box(red,x,20,z,2.2,38,2.4);
      }
      box(red,x,38,0,2.5,3,32);
      box(red,x,23,0,1.5,2,26);
      box(red,x,52,10,1.8,28,2);
      box(white,x,53,35,.62,.62,56,Math.atan2(24,50));
      box(white,x,53,-11,.62,.62,49,-Math.atan2(24,42));
      box(red,x,40,16,2,3.2,104);
      box(red,x,46,16,1.24,1,104);
      for(let i=0;i<13;i++){
        box(white,x,43.6,-32+8*i,.79,.81,9.49,(i%2?1:-1)*.54);
        if(close && i%2)box(red,x,43.55,-36+8*i,.72,4.6,.68);
      }
      box(steel,x,38.39,16,1.15,.67,103);
      if(close)for(const sign of [-1,1]){
        box(red,x,30.5,0,1.25,1.2,27,sign*.55);
        box(red,x+sign*.39,12.5,0,.98,1.21,31.9,sign*.715);
      }
    }
    for(const z of [-12,12]){
      box(red,0,32,z,19,2,2);
      box(steel,0,.14,z,21.8,.43,.85);
      box(rubber,0,.36,z,21.8,.21,.4);
    }
    box(white,0,43,-26,20,7,17);
    box(glass,0,44,-26,20.36,1.8,17.35);
    box(red,0,47,-26,21,1.2,18);
    box(red,0,65,10,20,2,2);
    box(steel,0,38.4,34,20,2,7);
    box(0xe5ac30,7,35.8,34,3.8,4.5,4.4);
    box(glass,7,35.8,34,4,2.7,4.65);
    if(close){
      for(const z of [31.73,36.27])for(const x of [5.06,8.94])
        box(white,x,35.8,z,.41,3.1,.4);
      box(0xe5ac30,7,37.32,34,4.9,.45,5.6);
      box(rubber,7,34.06,34,4.12,.39,4.79);
    }
    for(const x of [-5,5])box(rubber,x,34,34,.24,10,.24);
    box(0xe5ac30,0,29,34,13,1.1,3);
  }

  // Enclosed rescue craft. Sections are perpendicular to the keel.
  function lifeboat(x,y,z,size,across=false){
    const rings=[[-4,.36],[-2.8,1],[2.5,1],[4,.23]].map(([u,r])=>
      [[-.77,-.53],[0,-1.26],[.81,-.73],[1.13,0],[.81,.73],[0,1.26],[-.77,.53]]
        .map(([v,w])=>across?[x-size*w*r,y+v*size*r,z+size*u]:[x+size*u,y+v*size*r,z+size*w*r]));
    loft(0xff6319,rings,(i,j)=>i===2 && (j===1||j===4)?glass:0xff6319);
  }

  function ferry(){
    const twin=kind==='catamaran', half=twin?5.05:4.25;
    for(const side of [-1,1]){
      // The Life passenger roof is at 4.395 m above local zero.
      const x=side*(half-.94);
      lifeboat(x,4.97,6.6,.58,true);
      for(const z of [5.35,7.85])box(steel,x,4.52,z,1.39,.42,.26);
      box(white,side*(half-.06),.88,0,.25,.19,twin?26:23);
      box(rubber,side*half,1.88,0,.29,.26,twin?24:21);
    }
  }

  function vessel() {
    const oil=kind==='tanker', length=oil?84:101;
    const hull=[[-length,7],[-length+12,14],[length-23,14],[length-10,9],[length,1]];
    const enamel=oil?0x852f28:0x233d55;
    loft(enamel,hull.map(([x,w])=>{
      const top=x>length-23?12:10;
      return [[x,-2,-w*.82],[x,2,-w*.93],[x,3,-w*.95],[x,top-1,-w],[x,top,-w],
        [x,top,w],[x,top-1,w],[x,3,w*.95],[x,2,w*.93],[x,-2,w*.82]];
    }),(_,j)=>[0xad422a,rubber,enamel,white,steel,white,enamel,rubber,0xad422a,rubber][j]);
    box(white,-length+28,17,0,14,14,22);
    box(glass,-length+28,24,0,15,2,27);
    box(white,-length+28,25.3,0,16,.7,28);
    box(accent,-length+16,20,0,6,20,6);
    box(rubber,-length+16,30,0,6,2,6);
    box(white,-length+16,26,0,6.3,1.8,6.3);
    box(steel,-length+28,30,0,.7,10,.7);
    box(white,-length+28,33,0,.92,1,8);
    for(const y of [14,18,22])box(glass,-length+28,y,0,14.4,1.22,22.4);
    if(close){
      for(const side of [-1,1]){
        lifeboat(-length+28,16,side*12.47,1);
        for(const offset of [-2.57,2.57]){
          box(white,-length+28+offset,14.4,side*11.87,.45,1.88,2.61);
          box(steel,-length+28+offset,14.84,side*12.5,.51,1.2,.41);
        }
        box(white,-length+28,23,side*12,16,.91,4);
        for(let x=-5;x<=5;x+=5)box(white,-length+28+x,24,side*13.4,.62,2.1,.56);
        box(rubber,-length+16,32,side*1.5,2.5,3,2);
      }
    }
    if(oil){
      for(const z of [-4,0,4])box(white,7,12,z,112,1.2,1.2);
      for(let x=-42;x<64;x+=17)box(steel,x,11,0,5,2,22);
      for(const x of [-32,4,40]){
        box(0xe5ac30,x,14,0,1.3,8,1.4);
        box(0xe5ac30,x,17,0,1.6,1.4,16);
        for(const z of [-8,8])box(enamel,x,12,z,9,4,4);
      }
    }else{
      for(let i=0;i<10;i++)for(let j=0;j<(close?10:3);j++){
        const column=close?j:[0,4,9][j];
        const count=close||j!==1?2+(i*3+column+variant)%4:5;
        const h=2.591*count;
        box(cargo[(i+3*column+variant)%7],-57+i*13,10+h/2,close?2.54*(j-4.5):8.46*(j-1),12.192,h,close?2.438:8.38);
      }
    }
  }

  function yard(){
    // Flush ISO cells share faces. Only the exposed shell reaches the GPU.
    // The short bay has a continuous 76 mm slot between the door ends.
    const short=variant%3,profile=variant&1;
    const levels=(i,j)=>i<0 || i>=3 || j<0 || j>=5 ? 0 :
      2+((profile+i+Math.floor((j+profile)/2))%3);
    // The survey seats the yard on its highest perimeter sample. Close the
    // downhill gap with a retaining edge, in place of hidden bottom panels.
    const edge=[[-18.288,6.095],[18.288,6.095],[18.288,-6.095],[-18.288,-6.095]];
    for(let i=0;i<4;i++){
      const [x,z]=edge[i],[u,v]=edge[(i+1)%4];
      face(0x706d62,[[x,-2.8,z],[u,-2.8,v],[u,0,v],[x,0,z]]);
    }
    // Adjacent rows with equal heights share one top at distance. Keep
    // exactly the same stepped skyline and top colours through the switch.
    for(let i=0;i<3;i++)for(let j=0;j<5;j++){
      const count=levels(i,j), center=(i-1)*12.192;
      if(!close){
        const first=j;
        if(levels(i,j+1)===count)j++;
        const back=(first-2.5)*2.438,front=(j-1.5)*2.438;
        const left=center-6.096,right=center+6.096,h=count*2.591;
        const ring=y=>[[left,y,front],[right,y,front],[right,y,back],[left,y,back]];
        const top=cargo[(i*3+j*5+count-1+profile)%7];
        face(top+(((0xffffff-top)>>2)&0x3f3f3f),ring(h));
        const adjacent=[levels(i,j+1),levels(i+1,j),levels(i,first-1),levels(i-1,j)];
        for(let side=0;side<4;side++){
          if(adjacent[side]>=count)continue;
          const next=(side+1)%4,a=ring(adjacent[side]*2.591),b=ring(h);
          const col=cargo[(i*3+(side===2?first:j)*5+count-1+profile)%7];
          face(side%2?(col>>1)&0x7f7f7f:col,[a[side],a[next],b[next],b[side]]);
        }
        continue;
      }
      const z=(j-2)*2.438, back=z-1.219, front=z+1.219;
      for(const offset of i===short?[-3.067,3.067]:[0]){
        const left=center+offset-(offset?3.029:6.096);
        const right=center+offset+(offset?3.029:6.096);
        const ring=y=>[[left,y,front],[right,y,front],[right,y,back],[left,y,back]];
        const paints=Array.from({length:count},(_,k)=>cargo[(i*3+j*5+k+variant+(offset>0?3:0))%7]);
        const last=levels(i,j+1)===count?j+1:j;
        const top=cargo[(i*3+last*5+count-1+profile)%7];
        face(top+(((0xffffff-top)>>2)&0x3f3f3f),ring(count*2.591));
        const adjacent=[levels(i,j+1),levels(i+1,j),levels(i,j-1),levels(i-1,j)];
        for(let side=0;side<4;side++){
          const next=(side+1)%4;
          const panel=(color,y0,y1)=>{
            const a=ring(y0),b=ring(y1);
            face(color,[a[side],a[next],b[next],b[side]]);
          };
          if((offset<0 && side===1)||(offset>0 && side===3)){
            panel(rubber,0,count*2.591);
            continue;
          }
          for(let k=adjacent[side];k<count;k++){
            const color=paints[k];
            panel(side%2?(color>>1)&0x7f7f7f:color,k*2.591,(k+1)*2.591);
          }
        }
      }
    }
  }

  // Profiles run up the vertical axis. Each course owns its paint, so
  // silhouettes and stripes survive fog without a second material pass.
  function shell(n,profile){
    const rings=profile.map(([y,r])=>Array.from({length:n},(_,i)=>{
      const a=i*2*Math.PI/n;
      return [r*Math.cos(a),y,-r*Math.sin(a)];
    }));
    loft(profile.at(-1)[2],rings,i=>profile[i][2]);
  }

  function tank(){
    // Radius and overall height are supplied by the instance transform.
    const red=0x9d3725;
    shell(close?20:12,close?[
      [0,1],[.18,1,steel],[.73,1,white],[.81,1,red],[.946,1,white],
      [.968,1.022,steel],[1,.98,glass],[1.046,.23,0xb7bfbb]
    ]:[[0,1],[.73,1,white],[.81,1,red],[1,1,white],[1.046,.23,0xb7bfbb]]);
    if(close){
      shell(10,[[1.03,.14],[1.1,.14,white],[1.12,.17,glass]]);
      for(const z of [-.047,.047])box(steel,1.014,.546,z,.045,1.035,.023);
      for(let j=0;j<9;j++)box(rubber,1.032,.22+.092*j,0,.026,.023,.12);
      box(0xe4a829,1.012,1.018,0,.22,.034,.25);
    }
  }

  function beacon(){
    const band=variant?0x008252:0xe32e19;
    // Broad daymark bands, shadow under the gallery and a projecting lantern roof.
    shell(12,[[-4,1.97],[1.4,1.97,0x646e72],[1.75,1.72,glass],[3.39,1.55,band],
      [5.39,1.36,white],[7.18,1.19,band],[7.66,1.94,glass],[8.06,1.94,white],
      [8.32,1.14,band],[9.94,1.14,0xffdd83],[10.09,1.51,glass],[10.32,1.51,band],
      [11.14,.24,band]]);
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3;
      box(glass,1.09*Math.cos(a),9.14,1.09*Math.sin(a),.25,1.87,.25);
      const b=a+Math.PI/3;
      box(band,1.77*Math.cos(a),8.47,1.77*Math.sin(a),.13,1.04,.13);
      beam(band,1.77*Math.cos(a),8.94,1.77*Math.sin(a),1.77*Math.cos(b),8.94,1.77*Math.sin(b),.085);
    }
    box(glass,0,2.7,1.58,.95,2.13,.37);
    box(band,0,11.39,0,.24,.8,.24);
  }

  function substation(){
    const zinc=0xb6c4c6,iron=0x465660,ceramic=0x653a28;
    // One 32 x 22 m gravel pad, with a service opening on the south face.
    box(0xb9ae98,0,-.8,0,32,1.6,22);
    for(const s of [-1,1]){
      box(iron,s*15.65,.42,0,.26,.88,21.6);
      box(iron,s*15.65,2.18,0,.19,.19,21.6);
      for(let z=-10.5;z<=10.5;z+=3.5)box(zinc,s*15.65,1.2,z,.24,2.43,.25);
      const z=10.6*s;
      for(const side of [-1,1]){
        const w=s>0?13:15.7,x=side*(15.7-w/2);
        box(iron,x,.42,z,w,.88,.26);
        box(iron,x,2.18,z,w,.19,.19);
        for(let i=0;i<4;i++)box(zinc,x+side*w*(i/4-.5),1.19,z,.25,2.42,.24);
      }
      const x=7*s;
      box(0x817d76,x,.27,1,9,.56,7);
      box(0x526c6a,x,2.45,1,6.6,3.98,3.85);
      box(zinc,x,4.52,1,7.02,.37,4.25);
      for(const side of [-1,1]){
        box(iron,x,2.43,1+side*2,6.1,2.89,.43);
        for(let i=-3;i<=3;i++)box(0x98b1ad,x+.84*i,2.46,1+side*2.35,.47,3.08,.75);
        box(iron,x+side*2,5.19,2.4,.4,1.12,.44);
      }
      box(0xe4dbba,x,5.88,2.4,5.35,1.03,1.1);
      for(const dx of [-2,0,2]){
        box(ceramic,x+dx,5.81,-.26,.51,2.34,.52);
        box(zinc,x+dx,6.94,-.26,.62,.3,.63);
        beam(iron,x+dx,6.97,-.26,x+dx,8.52,-6,.104);
        box(ceramic,x+dx,9.3,-6,.54,1.74,.54);
      }
      // Portal with paired legs and an open web across each transformer bay.
      for(const side of [-1,1]){
        const u=x+side*5;
        box(iron,u,.6,-6,1.43,1.23,1.45);
        for(const k of [-1,1])box(zinc,u+k*.43,5.77,-6,.29,10.45,.53);
        for(let j=0;j<4;j++)beam(iron,u+.43*(-1)**j,1+j*2.4,-6,u-.43*(-1)**j,3.4+j*2.4,-6,.13);
      }
      for(const y of [10.16,11.21])box(iron,x,y,-6,11.5,.32,.74);
      for(let j=0;j<8;j++)beam(zinc,x-5+j*1.25,j%2?11.2:10.17,-6,x-3.75+j*1.25,j%2?10.17:11.2,-6,.135);
    }
  }

  function jetway(){
    // Unit X extends from aircraft to terminal. Both ends are supported.
    box(white,.51,4.35,0,1,2.78,2.9);
    box(glass,.5,4.55,0,.91,1.36,3.04);
    box(steel,.53,3.05,0,.99,.47,3.19);
    box(0xe4a829,.52,5.79,0,1,.23,3.19);
    for(const x of [.21,.48,.76])box(white,x,4.51,0,.016,2.32,3.17);
    box(rubber,.031,4.33,0,.087,3.03,3.21);
    box(white,.95,3.23,0,.127,6.34,4.44);
    box(steel,.95,.2,0,.13,2.7,4.52);
    box(0xe4a829,.19,1.9,0,.034,2.79,1.15);
    box(steel,.19,.61,0,.054,.48,3.51);
    for(const z of [-1.6,1.6])box(rubber,.19,.41,z,.04,.86,.61);
  }

  function beam(color,x0,y0,z0,x1,y1,z1,r){
    const dx=x1-x0,dy=y1-y0,dz=z1-z0;
    const length=Math.hypot(dx,dy,dz),plan=Math.hypot(dx,dz);
    const ux=plan?dz/plan:1,uz=plan?-dx/plan:0;
    loft(color,[[x0,y0,z0],[x1,y1,z1]].map(([x,y,z])=>
      [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[
        x+r*(i*ux+j*dy*uz/length),y+r*j*(dz*ux-dx*uz)/length,z+r*(i*uz-j*dy*ux/length)])));
  }
  function roadside(){
    const via=kind.endsWith('via'),covered=kind.startsWith('sign');
    const automatic=kind.endsWith('gantry');
    const color=via?0x00874c:automatic?glass:0x1e5893;
    const x=covered?-6.5:0;
    for(const z of [-1.91,1.91]){
      box(steel,x,2.64,z,.35,7.36,.2);
      box(white,x,.17,z,1.62,1.18,.24);
    }
    if(!covered&&!automatic){
      box(white,0,6.36,0,9,.48,3.98);
      box(color,0,6.67,0,9.12,.24,4);
      if(!via){
        box(0xe4ae38,0,1.39,-1.7,2.46,2.94,.76);
        box(glass,0,2.06,-1.7,2.58,1.13,.84);
      }
    }
    const board=covered||automatic?x:-4.55;
    box(steel,x,5.86,0,.54,.48,4.14);
    box(color,board,5.96,0,.81,1.28,3.57);
    if(via){
      // The approach face reads left to right along +Z from the -X side.
      // Embed each opaque letter stroke a little way into the green panel.
      const letters={
        V:[[0,1,.5,0],[.5,0,1,1]],
        I:[[.5,0,.5,1]],
        A:[[0,0,.5,1],[.5,1,1,0],[.23,.42,.77,.42]],
        E:[[0,0,0,1],[0,1,1,1],[0,.5,.81,.5],[0,0,1,0]],
        R:[[0,0,0,1],[0,1,1,1],[1,.5,1,1],[0,.5,1,.5],[.37,.5,1,0]],
        D:[[0,0,0,1],[0,1,.7,1],[.7,1,1,.72],[1,.72,1,.28],[1,.28,.7,0],[.7,0,0,0]],
      };
      for(const [i,ch] of [...'VIA VERDE'].entries()){
        const z=-1.63+i*.38;
        for(const [u,v,w,t] of letters[ch]??[])
          beam(white,board-.417,5.7+v*.54,z+u*.247,board-.417,5.7+t*.54,z+w*.247,.034);
      }
      for(const side of [-1,1])beam(white,board+.41,5.57,0,board+.41,6.37,side*.73,.084);
    }else{
      box(white,board,5.95,0,.87,.28,2.09);
      if(automatic)for(const z of [-1,0,1])box(rubber,x,5.23,z,.41,.38,.22);
    }
  }
  function railway(){
    if(kind==='pole'){
      box(0x52606a,0,3.1,3.35,.35,9.7,.38);
      box(0xbcb19a,0,-.07,3.35,.78,2.5,.79);
      box(0xf1ba34,0,2.12,3.35,.38,.76,.41);
      beam(0x3e505e,0,5.2,3.35,0,7.26,.36,.118);
      box(0xc5cfd0,0,7.29,1.47,.27,.25,4.03);
      box(rubber,0,6.57,0,.112,1.51,.112);
      for(const y of [6.48,6.8,7.12])box(0x44291d,0,y,0,.47,.21,.47);
    }else if(kind==='contact'){
      box(0x241e1b,0,5.84,0,40,.135,.135);
      const top=x=>6.64+.65*(x/20)**2;
      for(let x=-20;x<20;x+=10){
        beam(rubber,x,top(x),0,x+10,top(x+10),0,.073);
        if(x!==-20)beam(rubber,x,5.84,0,x,top(x),0,.052);
      }
    }else if(kind==='platform'){
      for(const x of [-7,0,7]){
        box(steel,x,1.5,0,.32,5.38,.33);
        for(const z of [-1.48,1.48])beam(steel,x,3,0,x,4.25,z,.09);
      }
      for(const sign of [-1,1]){
        box(white,0,4.25,sign*.84,20,.25,1.74,-sign*.12);
        box(0x155176,0,4.29,sign*1.73,20.04,.46,.17);
      }
      box(0xeeb837,0,3.43,0,3.25,.49,.42);
    }else{
      // Static open state. No timetable or traffic control semantics.
      for(const side of [-1,1]){
        const x=side*6,z=side*4;
        box(steel,x,1.68,z,.3,5.05,.32);
        box(white,x,2.76,z,.38,1.31,1.98);
        box(0x181f28,x,2.76,z,.46,1.13,1.8);
        for(const s of [-1,1]){
          box(0xd52118,x+side*.28,2.72,z+s*.42,.23,.55,.57);
          box(rubber,x+side*.39,3.09,z+s*.42,.47,.16,.68);
          const u=x+side*(.21+s*.054);
          beam(white,u,3.52,z+.89*s,u,4.69,z-.89*s,.164);
          beam(0xd3281c,u,3.34,z+1.16*s,u,3.56,z+.83*s,.175);
          beam(0xd3281c,x+side*(.21-s*.054),4.65,z+.83*s,x+side*(.21-s*.054),4.87,z+1.16*s,.175);
        }
        box(0xf8b833,x-side*.94,.57,z,.87,2.06,.87);
        for(let i=0;i<7;i++)box(i%2?white:0xdf291d,x-side*.94,1.9+i*.65,z,.32,.65,.36);
      }
    }
  }
  function station(){
    const blue=0x136288,orange=0xe47723;
    if(kind==='buffer'){
      // Local +X points back along the track.
      for(const z of [-.72,.72]){
        box(0x474f56,.94,.18,z,2.38,.29,.26);
        beam(orange,0,.24,z,.34,1.31,z,.14);
        beam(orange,1.97,.28,z,.39,1.24,z,.14);
        box(rubber,.63,1.15,z,.55,.42,.49);
      }
      box(0xe43421,.34,1.17,0,.34,.54,2.79);
      for(const z of [-1.17,0,1.17])box(white,.34,1.17,z,.36,.56,.35);
    }else if(kind==='relay'){
      box(0x80766b,0,-.24,0,2.45,1.18,1.32);
      for(const s of [-1,1]){
        box(steel,s*.535,1.28,0,1.04,1.96,.97);
        box(white,s*.535,1.28,0,.91,1.78,1.03);
        box(glass,s*.535,1.88,0,.67,.29,1.09);
        box(0xf7b419,s*.535,1.22,0,.35,.33,1.1);
      }
      box(glass,0,2.31,0,2.33,.16,1.25);
    }else{
      // Back-to-back seating and a weather screen between canopy posts.
      box(blue,0,.84,0,4.95,1.13,.19);
      box(0x4a727b,0,1.85,0,4.89,1.04,.16);
      box(white,0,2.43,0,5.04,.22,.28);
      for(const x of [-2.4,0,2.4])box(glass,x,.95,0,.17,3.2,.23);
      for(const x of [-1.87,1.87])box(steel,x,-.05,0,.24,1.09,1.08);
      for(const z of [-.35,.35]){
        box(orange,0,.53,z,4.52,.17,.57);
        box(orange,0,.99,z*.43,4.54,.46,.18);
        for(const x of [-2.19,0,2.19])box(steel,x,.69,z,.1,.36,.52);
      }
    }
  }

  function airfield(){
    const red=0xe7471b,yellow=0xffb517;
    if(kind==='sock'){
      box(steel,0,-.24,0,1.45,1.4,1.45);
      for(let i=0;i<5;i++)box(i%2?white:red,0,.98+1.4*i,0,.24,1.4,.24);
      beam(glass,0,7.14,0,0,8.35,.51,.08);
      // Five alternating sections with a drooping, tapered outlet.
      tube(red,0,7.73,Array.from({length:6},(_,i)=>[.47+i*.82,.62-i*.074,-.039*i*i]),
        i=>i%2?red:white);
    }else if(kind==='approach'){
      for(const s of [-1,1]){
        box(0x827b71,0,-.33,1.09*s,.95,1.3,1.02);
        box(red,0,1.55,1.09*s,.25,2.85,.27);
        box(white,0,3.39,1.09*s,.27,.87,.29);
        beam(steel,.08*s,.44,1.09*s,.08*s,3.53,-1.09*s,.092);
      }
      box(red,0,3.86,0,.46,.34,5.1);
      for(let i=-2;i<=2;i++){
        box(glass,0,4.2,i*1.07,.72,.52,.65);
        box(0xfff6bd,0,4.22,i*1.07,.82,.39,.49);
      }
    }else{
      const lens=kind==='taxilight'?0x1377f7:0xfff9cd;
      box(0x605b52,0,-.16,0,.72,.58,.72);
      shell(8,[[.11,.16],[.34,.14,yellow],[.39,.31,glass],[.49,.31,glass],
        [.51,.25,lens],[.69,.23,lens],[.78,.11,lens]]);
    }
  }

  function aerial(){
    const red=0xc84434;
    for(let i=0;i<3;i++){
      const a=i*2*Math.PI/3,b=a+2*Math.PI/3;
      const corner=(y,angle)=>{
        const r=1.48-.031*y;
        return [r*Math.cos(angle),y,r*Math.sin(angle)];
      };
      for(let j=0;j<7;j++){
        const y=j*4.5, tint=j%2?white:red;
        beam(tint,...corner(j?y:-2,a),...corner(y+4.5,a),.118);
        beam(steel,...corner(y,a),...corner(y+4.5,b),.082);
        beam(tint,...corner(y+4.5,a),...corner(y+4.5,b),.091);
      }
      box(white,.51*Math.cos(a),30.16,.51*Math.sin(a),.54,3.4,.56);
    }
    shell(8,[[-2,2],[.54,2,steel],[.66,1.9,glass]]);
    box(red,0,32.36,0,.18,3.3,.18);
    box(steel,0,31.42,0,1.44,.26,1.45);
    box(white,.85,25,0,.6,1.88,1.84);
  }
  if(kind==='mast')aerial();
  else if(kind==='waterTower'){
    shell(16,[[-3,2.73],[.48,2.73,steel],[1,1.69,white],[14.5,1.69,white],
      [17.42,4.74,0xb9b1a4],[20.33,4.74,white],[21.03,4.74,0x236891],
      [21.37,4.93,white],[22,.9,steel]]);
    box(white,0,22.17,0,1.13,.6,1.11);
    box(glass,1.68,1.39,0,.24,2.18,1.32);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      box(steel,4.73*Math.cos(a),21.78,4.73*Math.sin(a),.107,1.11,.107);
      beam(steel,4.73*Math.cos(a),22.27,4.73*Math.sin(a),
        4.73*Math.cos(a+Math.PI/6),22.27,4.73*Math.sin(a+Math.PI/6),.065);
    }
  }else if(kind==='screen'){
    box(steel,0,-.18,0,6,1.8,.26);
    box(0x476761,0,1.65,0,6,2.01,.22);
    box(0xa6c1bd,0,2.81,0,6,.47,.23);
    box(steel,-2.91,1.48,0,.18,3.23,.38);
  }else if(kind==='access'){
    box(0xb69b77,0,-.42,0,3,.99,3.85);
    for(const z of [-1.02,1.02])box(0xe3ceaa,0,.045,z,3,.145,.71);
  }else if(['contact','pole','platform','crossing'].includes(kind))railway();
  else if(/(toll|gantry|via)$/.test(kind))roadside();
  else if(['buffer','relay','seating'].includes(kind))station();
  else if(['sock','approach','taxilight','runlight'].includes(kind))airfield();
  else if(kind==='substation')substation();
  else if(kind==='tank')tank();
  else if(kind==='beacon')beacon();
  else if(kind==='jetway')jetway();
  else if(kind==='crane')gantry();
  else if(kind==='ferry'||kind==='catamaran')ferry();
  else if(kind==='ship'||kind==='tanker')vessel();
  else if(kind==='stack')yard();
  else if(kind==='van'){
    box(white,0,1,0,2.3,1.4,5);
    box(glass,0,2,-1.3,2.1,1,2);
    box(0xf8b833,0,2.6,-1.3,2.2,.25,2.2);
    box(0xf8b833,0,1.19,0,2.36,.34,5.05);
    box(steel,0,1.99,-1.34,.18,1.1,2.18);
    box(rubber,0,.79,-2.49,1.45,.44,.17);
    box(white,0,2,.98,2.24,1.05,2.87);
    box(0x196880,0,2.14,.98,2.32,.56,2.91);
    box(steel,0,2.77,-1.32,1.48,.15,.44);
    for(const x of [-.51,.51])box(0xff820c,x,2.95,-1.32,.46,.31,.43);
    for(const side of [-1,1]){
      box(white,side*.9,.84,-2.51,.39,.33,.2);
      for(const z of [-1.6,1.6])wheel(side*1.04,z,.44,.45);
    }
  }else aircraft();
  return {positions,colors,indices};
}

