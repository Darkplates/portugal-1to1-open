// Local metres, forward -Z. Small groups use their own instanced poses so
// that a table or a bike never spends the walking crowd's LOD allowance.
const navy=0x1d3448, skin=0xbf825c, grey=0xc6c2b9, black=0x242529;
const cream=0xf5ebd7, gold=0xf2a225, teal=0x138c88, red=0xc74a35;

// Tapered polygonal sections. The local transverse axis also works for
// near-horizontal limbs, bicycle tubing and the steering bar.
function tube(f,a,b,r,t,color,n=5,aspect=1,tint=0) {
  const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],l=Math.hypot(x,y,z);
  const k=Math.hypot(y,z);
  const u=k?[k/l,-x*y/(l*k),-x*z/(l*k)]:[0,1,0];
  const v=k?[0,z/k,-y/k]:[0,0,Math.sign(x)];
  const ring=(p,w)=>Array.from({length:n},(_,i)=>{
    const angle=(i+.5)*2*Math.PI/n;
    return p.map((c,j)=>c+w*(Math.cos(angle)*u[j]+aspect*Math.sin(angle)*v[j]));
  });
  const start=ring(a,r),end=ring(b,t);
  for(let i=0;i<n;i++){
    const j=(i+1)%n;
    f.face([start[i],start[j],end[j],end[i]],color,tint);
  }
  f.face(end,color,tint);
}

function head(f,y,z,hat,hair) {
  tube(f,[0,y-.09,z+.03],[0,y+.04,z],.081,.084,skin);
  tube(f,[0,y,z-.016],[0,y+.134,z],.098,.124,skin,7,1.08);
  tube(f,[0,y+.128,z],[0,y+.22,z],.129,.086,hair,7,1.08);
  f.box(0,y+.093,z-.133,.043,.039,.037,skin);
  if(hat){
    tube(f,[0,y+.16,z],[0,y+.252,z],.145,.101,hat,7,1.12);
    f.box(0,y+.165,z-.139,.19,.021,.14,hat);
  }
}

function person(f,role,phase) {
  const stroll=role==='stroll',bat=role==='bat',sand=stroll||bat||role==='parent';
  const elder=role==='elder', net=role==='mender', seat=net||elder;
  const ride=role==='ride',run=role==='run',sport=ride||run,surf=role==='surf';
  const frame=Math.round(phase*3/Math.PI),variant=Math.floor(frame/2);
  const hip=seat?.55:surf?.77:ride?.986:run?.926:.92;
  const shoulder=hip+(ride?.38:surf?.4:.494);
  const lean=ride?-.335:net?[-.2,-.12,-.25,-.145,-.31][variant]:elder?-.118:run?-.114:surf?-.19:-.035;
  const cold=role==='coat'||role==='raincoat';
  const shopper=role==='customer', coat=cold||shopper && phase>1.5;
  const shirt=net?[gold,0xca482b,0x34758c,cream,0xe5a266][variant]:surf?black:cream;
  const trouser=net?0x22585a:surf?black:coat?0x534138:navy;
  tube(f,[0,hip-.072,0],[0,hip+.107,0],.18,.172,trouser,7,.82);
  tube(f,[0,hip+.05,0],[0,shoulder,lean],.176,.247,shirt,8,.66,net||surf?0:1);
  tube(f,[0,shoulder-.01,lean],[0,shoulder+.092,lean-.016],.24,.099,shirt,8,.65,net||surf?0:1);
  head(f,shoulder+.121,lean-.056,role==='cook'?cream:net?[navy,cream,red,0,teal][variant]:ride?0xf9cb36:elder&&phase?0x584537:run||sand?cream:0,
    elder?grey:net||sport?black:phase?0x74432a:black);
  if(coat)tube(f,[0,hip-.238,0],[0,hip+.121,0],.257,.175,shirt,7,.71,1);
  if(shopper && phase>2)f.box(0,shoulder+.168,.053,.23,.221,.111,0x56352b);
  if(role==='cook')f.box(0,1.097,-.177,.341,.699,.035,cream);
  if(cold)tube(f,[0,1.45,-.05],[0,1.53,-.061],.174,.137,red,7);
  if(elder)f.box(0,shoulder+.234,lean-.178,.197,.038,.029,black);
  if(net)f.box(0,hip+.195,lean*.47-.127,.272,.201,.057,trouser);
  if(seat){
    f.box(0,.443,0,.448,.057,.408,net?[teal,navy,red,teal,0x694331][variant]:0x9b5934);
    if(net)f.box(0,.211,0,.418,.422,.385,[0x166468,navy,red,teal,0x694331][variant]);
    else {
      for(const x of [-.178,.178])for(const z of [-.154,.154])
        f.box(x,z>0?.46:.214,z,.047,z>0?.92:.428,.047,0x59402c);
      f.box(0,.874,.163,.42,.167,.046,0xac7045);
    }
  }
  for(const s of [-1,1]){
    const p=s*.111,c=s*Math.cos(phase),q=s*Math.sin(phase);
    const knee=stroll?[p,.49+.043*q,-.069-.148*c]:bat?[s*.186,.481,-.16]:seat?[p,.506,-.4]:ride?[p,.642-.14*c,-.321-.066*q]:
      run?[p,.546+.102*c,-.137-.189*c]:surf?[s*.22,.438,-.12+s*.18]:[p,.5,s*.06];
    const ankle=stroll?[p,.079+.103*Math.max(0,q),-.28*c]:bat?[s*.254,.079,s*.21]:seat?[p,.088,-.436]:ride?[p,.377-.161*c,-.066-.161*q]:
      run?[p,.097+.196*(1-c)/2+.14*Math.max(0,q),.043-.427*c]:
      surf?[s*.151,.138,s*.405]:[p,.079,s*.106];
    tube(f,knee,[p,hip,0],.085,.114,trouser);
    tube(f,ankle,knee,.052,.086,sport||sand?skin:trouser);
    if(ride)tube(f,[0,.317,-.068],[p,ankle[1]-.072,ankle[2]-.056],.021,.021,black,4);
    f.box(ankle[0],ankle[1]-.031,ankle[2]-.056,.125,.095,.246,sport?cream:sand?skin:black);
    const elbow=stroll?[s*.231,1.16,.128*c]:bat?[s*.26,1.187,-.171]:seat?[s*.256,shoulder-.268,lean-.058]:ride?[s*.255,1.214,-.45]:
      run?[s*.238,1.17,lean+.24*c]:surf?[s*.401,1.04,-.16+s*.212]:[s*.216,1.165,.022];
    const hand=stroll?[s*.191,.994,.25*c-.065]:bat&&s>0?[.24,1.102,phase?-.419:-.28]:seat?[s*.143,.86+(net?s*(frame%2?-.066:.054)-[.04,.13,0,.02,.22][variant]:.013),net?-.621:-.537]:ride?[s*.245,1.116,-.635]:
      run?[s*.169,1.297,lean-.202+.24*c]:surf?[s*.55,1.11,-.18+s*.445]:[s*.13,.986,-.16];
    tube(f,elbow,[s*.18,shoulder-.025,lean],.068,.092,shirt,5,1,net||surf?0:1);
    tube(f,hand,elbow,cold?.061:.043,.072,net||cold?shirt:surf?black:skin,5,1,cold?1:0);
    tube(f,hand,[hand[0],hand[1]-.028,hand[2]-.094],.053,.048,net?teal:skin);
    if(bat && s===1){
      const z=hand[2];
      tube(f,hand,[.24,1.171,z-.21],.029,.025,0x704126);
      tube(f,[.24,1.192,z-.179],[.24,1.192,z-.216],.153,.149,gold,9);
      tube(f,[.24,1.192,z-.22],[.24,1.192,z-.23],.119,.116,teal,8);
    }
    if(elder && s===1)f.box(hand[0],.909,-.6,.142,.118,.016,cream);
    if(shopper && phase<.5 && s===1){
      tube(f,hand,[.14,.795,-.165],.012,.013,0x94794e);
      f.box(.153,.694,-.165,.213,.254,.156,0xcfa26e);
    }
  }
}

function bicycle(f) {
  for(const z of [-.554,.554]){
    const point=(i,r,x)=>[x,.34+r*Math.sin(i*Math.PI/8),z+r*Math.cos(i*Math.PI/8)];
    for(let i=0;i<16;i++){
      for(const s of [-1,1]){
        const face=[point(i,.337,.025*s),point(i+1,.337,.025*s),point(i+1,.293,.025*s),point(i,.293,.025*s)];
        f.face(s>0?face.reverse():face,black);
      }
      f.face([point(i,.337,-.025),point(i+1,.337,-.025),point(i+1,.337,.025),point(i,.337,.025)],black);
      if(i%4===0)tube(f,[0,.34,z],point(i,.316,0),.008,.008,grey,3);
    }
  }
  const rear=[0,.34,.554],post=[0,.88,.059],stem=[0,.914,-.474],crank=[0,.317,-.068];
  for(const [a,b] of [[rear,post],[rear,crank],[crank,post],[post,stem],[crank,stem],[stem,[0,.34,-.554]]])
    tube(f,a,b,.027,.023,red);
  tube(f,stem,[0,1.12,-.636],.023,.018,black);
  f.box(0,1.12,-.636,.56,.035,.038,black);
  f.box(0,.898,.037,.164,.063,.281,black);
}

function smallBather(f){
  // Sun shirt, shorts, a floppy hat and a bucket on the sand.
  tube(f,[0,.49,0],[0,.91,-.037],.148,.165,cream,7,.76,1);
  tube(f,[0,.87,-.035],[0,.929,-.04],.169,.087,cream,6,.78,1);
  head(f,.942,-.068,0,0x714532);
  tube(f,[0,1.103,-.063],[0,1.13,-.063],.197,.18,gold,9);
  tube(f,[0,1.104,-.066],[0,1.194,-.066],.138,.102,gold,7);
  for(const s of [-1,1]){
    tube(f,[s*.077,.561,0],[s*.091,.326,-.025],.093,.079,navy);
    tube(f,[s*.091,.342,-.025],[s*.111,.05,.01],.064,.038,skin);
    f.box(s*.111,.042,-.03,.099,.063,.17,teal);
    tube(f,[s*.128,.857,-.026],[s*.207,.681,-.077],.076,.054,cream,5,1,1);
    tube(f,[s*.207,.681,-.077],[s*.18,.545,-.197],.055,.042,cream,5,1,1);
    tube(f,[s*.18,.565,-.191],[s*.169,.507,-.215],.037,.04,skin);
  }
  tube(f,[.31,0,-.268],[.31,.209,-.268],.09,.124,red,8);
  tube(f,[.31,.202,-.268],[.31,.222,-.268],.132,.128,gold,8);
  tube(f,[.31,.222,-.268],[.31,.226,-.268],.11,.11,0x882414,7);
}

function foam(f,far){
  const white=0xffffff;
  for(const side of [-1,1]){
    const a=far?.46:.23,b=far?2.05:.94,end=far?7.2:3.98;
    const strip=[[side*a,.05,.22],[side*(a+.2),.095,.69],[side*b,far?.36:.12,end],
      [side*(b-(far?.91:.19)),.076,end-.57],[side*.12,.028,1.04]];
    f.face(side<0?strip:strip.reverse(),white);
    f.face(strip.reverse(),white);
  }
}

function surfMark(f,role){
  const wait=role==='surfWaitFar',lying=role==='paddleFar';
  // A low closed silhouette stays legible at grazing angles, with a much
  // lighter deck and a tapered V of broken water on the riding pose.
  f.shell([[-1.77,.16,.29,.12,.29],[-.65,1.17,1.28,0,.33],[1.35,.92,1.03,0,.31]],0xffffeb);
  const ink=0x101524;
  if(lying)f.box(0,.47,0,.72,.53,1.57,ink);
  else{
    tube(f,[0,.14,0],[0,wait?.85:1.55,-.24],.5,.58,ink,4,1.12);
    if(!wait){
      tube(f,[-1.03,1,-.25],[1.03,1.43,-.25],.16,.17,ink,4);
      foam(f,true);
    }
  }
  f.box(0,lying?.68:wait?1.01:1.79,lying?-.69:-.24,.46,.46,.48,ink);
}

function lineUp(f){
  tube(f,[0,.19,.04],[0,.712,-.08],.166,.239,0x18202d,7,.71);
  head(f,.79,-.116,0,black);
  for(const s of [-1,1]){
    tube(f,[s*.11,.217,.06],[s*.38,.12,-.32],.115,.091,black);
    tube(f,[s*.38,.12,-.32],[s*.42,-.3,-.25],.094,.056,black);
    tube(f,[s*.169,.66,-.07],[s*.258,.41,-.14],.09,.072,black);
    tube(f,[s*.258,.41,-.14],[s*.278,.207,-.331],.07,.041,black);
  }
}

function netRack(f,port){
  const [mesh,rope,crate]=[[0x188375,0x263e48,0xce592b],[0x2172ae,navy,gold],[0xab4737,0x613729,teal]][port];
  const high=[.83,.93,.68][port];
  const node=(i,j)=>[(i/8-.5)*1.61,.08+j*(high-.18)/5+.14*(i/4-1)**2,.048*Math.sin(i*.65)+.016*(5-j)];
  const strand=(a,b,u,col)=>{
    const pts=[a,b,b.map((v,k)=>v+u[k]),a.map((v,k)=>v+u[k])];
    f.face(pts,col);f.face(pts.reverse(),col);
  };
  for(let i=0;i<=8;i++){
    if(i===0||i===8)f.box(node(i,0)[0],high*.5,node(i,5)[2],.053,high+.11,.061,0x7d5530);
    f.box(...node(i,5),.121,.089,.092,i%2?gold:cream);
    strand(node(i,0),node(i,5),[.026,0,0],rope);
    for(let j=0;j<=5;j++)if(i<8)strand(node(i,j),node(i+1,j),[0,.028,0],mesh);
  }
  // The foot rope gathers into two fans of mesh on the paving.
  for(const s of [-1,1]){
    for(let j=0;j<=8;j++){
      const a=-.8+j*.2,b=-1.05+j*.261;
      strand([a,.077,.061],[b,.02,s*(1.04+.095*Math.sin(j))],[.032,0,0],mesh);
      const z=s*(.11+j*.117);
      strand([-.82-j*.03,.027,z],[.82+j*.03,.027,z+s*.068],[0,0,.03],rope);
    }
  }
  f.box(-1.102,.159,.265,.39,.318,.71,crate);
  f.box(-1.102,.316,.265,.35,.017,.644,navy);
  for(let i=0;i<4;i++)f.box(-1.12,.35,.025+i*.14,.294,.063,.089,i%2?mesh:cream);
}

function lights(f){
  const colours=[gold,red,0x45b4e8,cream,0x40b277,0xed7398];
  for(const s of [-1,1]){
    const z=s*1.25;
    for(const x of [-2.64,2.64])f.box(x,1.94,z,.063,4.14,.063,0x574438);
    const y=x=>3.29+.09*x*x;
    for(let i=0;i<12;i++){
      const x=-2.64+.44*i,a=x+.22;
      tube(f,[x,y(x),z],[x+.44,y(x+.44),z],.016,.016,black,3);
      const colour=colours[(i+1+s)%6];
      f.box(a,y(a)-.11,z,.13,.177,.13,colour,0,1.7);
      const flag=[[x,y(x),z],[a,y(a)-.54,z],[x+.44,y(x+.44),z]];
      f.face(flag,colour);f.face(flag.reverse(),colour);
    }
  }
}

function grill(f){
  for(const x of [-1.17,1.17])f.box(x,1.12,0,.066,2.36,.066,0x915634);
  for(let i=0;i<11;i++){
    const x=(i-5)*.242,col=i%2?red:cream;
    f.box(x,2.32,0,.242,.062,1.35,col);
    f.box(x,2.22,.65,.242,.19,.05,col);
  }
  f.box(0,2.26,.18,1.9,.05,.06,0xffcf75,0,1);
  f.box(0,.424,0,2.32,.865,.68,0x327973);
  f.box(0,.88,0,2.47,.072,.756,cream);
  for(const y of [.12,.723])f.box(0,y,.346,2.32,.05,.03,gold);
  f.box(-.25,.98,0,1.61,.14,.64,black);
  f.box(-.25,1.053,0,1.54,.02,.56,0xbf3920,0,.61);
  for(let i=0;i<8;i++)f.box(-.25,1.075,i*.08-.28,1.6,.022,.03,black);
  for(let i=0;i<7;i++){
    const x=i*.215-.91;
    tube(f,[x,1.14,-.143],[x,1.14,.202],.035,.069,0xb0bec0,5,.67);
    tube(f,[x,1.14,-.242],[x,1.14,-.135],.077,.018,grey,4,.34);
    f.box(x,1.169,.167,.032,.029,.03,black);
  }
  f.box(.834,1.024,0,.462,.218,.534,0xc6803d);
  for(const z of [-.16,0,.16])tube(f,[.67,1.145,z],[.991,1.145,z],.081,.061,gold);
}

function delivery(f){
  for(const z of [-.624,.624]){
    f.wheel(0,.24,z,.142,.239,12);
    tube(f,[-.091,.24,z],[.091,.24,z],.132,.132,grey,9);
  }
  f.shell([[-.81,.177,.34,.498,.801],[-.51,.281,.47,.235,.97],[-.346,.37,.31,.215,.324],
    [.075,.375,.385,.214,.336],[.272,.428,.52,.217,.71],[.75,.39,.501,.494,.74]],red);
  f.box(0,.776,.396,.464,.123,.664,black);
  f.box(0,1.081,.607,.596,.526,.566,teal);
  f.box(0,1.26,.607,.607,.05,.581,cream,0,.3);
  f.box(0,.579,.777,.29,.092,.032,red,0,1);
  tube(f,[0,.24,-.624],[0,1.104,-.523],.049,.039,grey);
  f.box(0,1.114,-.524,.721,.062,.066,black);
  f.box(0,.938,-.68,.243,.122,.16,cream,0,.81);
  for(const s of [-1,1]){
    tube(f,[s*.22,1.1,-.52],[s*.31,1.29,-.58],.014,.014,grey);
    f.box(s*.31,1.29,-.58,.129,.072,.05,black);
  }
}

function canopy(f){
  const stem=[.13,.97,-.19];
  tube(f,stem,[.13,2.18,-.19],.012,.013,grey);
  const ring=(i,y,r)=>[.13+r*Math.cos(i*Math.PI/5),y,-.19+r*Math.sin(i*Math.PI/5)];
  for(let i=0;i<10;i++){
    const col=i%2?0xefaa30:0xf8cf6a;
    const a=ring(i,1.892,.64),b=ring(i+1,1.892,.64),c=ring(i,2.073,.414),d=ring(i+1,2.073,.414);
    for(const face of [[a,c,d,b],[c,[.13,2.15,-.19],d]]){
      f.face(face,col);f.face(face.reverse(),0x975639);
    }
  }
}

export function activityGeometry(f,name){
  const [,role,frame]=name.split('-');
  if(role==='child')smallBather(f);
  else if(role==='ball')tube(f,[0,-.054,0],[0,.054,0],.061,.061,0xffe628,7);
  else if(role.endsWith('Far'))surfMark(f,role);
  else if(role==='lights')lights(f);
  else if(role==='grill')grill(f);
  else if(role==='delivery')delivery(f);
  else if(role==='raincoat'){person(f,role,1);canopy(f)}
  else if(role==='guest0'||role==='guest1'){
    person(f,role,role==='guest0'?0:1);
    tube(f,[.13,.99,-.237],[.13,1.118,-.237],.037,.049,cream);
  }
  else if(role==='table'){
    f.box(0,.779,0,.92,.065,.92,0x814824);
    f.box(0,.82,0,.877,.02,.877,0x166448);
    f.box(0,.39,0,.111,.78,.111,0x665342);
    f.box(0,.045,0,.581,.09,.581,0x655b46);
    for(const [x,z] of [[.06,-.15],[-.131,.064],[.122,.05],[-.29,-.294]]){
      f.box(x,.841,z,.087,.018,.131,cream);
      f.box(x,.853,z,.035,.008,.046,x>0?red:navy);
    }
  } else if(role==='rack')netRack(f,Number(frame??0));
  else {
    if(role==='ride')bicycle(f);
    if(role==='surf'||role==='paddle'||role==='surfWait'){
      if(role==='surf')foam(f,false);
      f.shell([[-1.222,.032,.064,.16,.205],[-.87,.393,.44,.03,.095],
        [.04,.566,.592,-.018,.082],[.96,.376,.421,.014,.089],[1.09,.31,.376,.047,.105]],cream);
      f.box(0,.088,0,.061,.019,1.53,red);
    }
    if(role==='surfWait')lineUp(f);
    else if(role==='paddle'){
      tube(f,[0,.191,.19],[0,.31,-.476],.166,.212,black,7,.7);
      tube(f,[0,.31,-.468],[0,.42,-.538],.113,.121,skin);
      tube(f,[0,.42,-.538],[0,.487,-.528],.122,.096,navy);
      for(const s of [-1,1]){
        tube(f,[s*.114,.145,.995],[s*.079,.174,.095],.054,.097,black);
        tube(f,[s*.447,.021,-.45+s*.29],[s*.13,.307,-.408],.052,.082,black);
      }
    }else person(f,role,Number(frame??0)*Math.PI/3);
  }
  return f.geometry();
}
