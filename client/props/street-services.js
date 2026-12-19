// Local -Z is the street side. All surfaces use opaque vertex colours.
const iron = 0x203438, zinc = 0x91a2a3, chalk = 0xfff8e4, red = 0xcf2220, blue = 0x005398;

function hydrant(m, far) {
  m.solid(0,0,[[-.055,0],[-.055,.16],[.09,.16],[.12,.104],[.68,.104],[.69,.143],
    [.76,.143],[.849,.061],[.85,0]],far?5:9,[iron,iron,iron,red,iron,chalk,red,red]);
  m.beam([-.219,.445,0],[.219,.445,0],.078,.078,far?4:8,red,true);
  if (far) return;
  for (const s of [-1,1]) {
    m.beam([s*.18,.445,0],[s*.246,.445,0],.09,.085,6,iron,true);
    m.box(s*.25,.422,0,.03,.046,.046,zinc);
  }
  m.beam([0,.52,-.064],[0,.52,-.17],.086,.092,8,red,true);
  m.beam([0,.52,-.158],[0,.52,-.197],.087,.08,6,zinc,true);
  m.cylinder(0,.84,0,.06,.044,.044,4,iron);
}

function publicWC(m, far) {
  m.box(0,-.071,0,1.66,2.4,1.67,iron);
  m.box(0,.12,0,1.706,2.112,1.704,0x849b93);
  m.box(0,2.324,0,1.8,.12,1.8,chalk);
  m.box(-.12,.05,-.86,1.08,2.12,.08,iron);
  m.box(-.12,.07,-.9,.97,2.04,.04,zinc);
  m.box(-.12,1.443,-.932,.646,.414,.048,blue);
  if (far) return;
  // White WC lettering, viewed from the pavement.
  for (const x of [.139,.043,-.055]) m.box(x,1.54,-.96,.041,.218,.019,chalk);
  m.box(.042,1.535,-.96,.206,.043,.019,chalk);
  m.box(-.123,1.54,-.96,.041,.21,.019,chalk);
  for (const y of [1.535,1.714]) m.box(-.197,y,-.96,.17,.043,.019,chalk);
  m.box(.57,1.006,-.88,.18,.38,.085,iron);
  m.box(.57,1.252,-.926,.12,.068,.018,0xaee445);
  m.box(-.477,.85,-.949,.046,.373,.075,iron);
  for (const s of [-1,1]) for (let j=0;j<4;j++) m.box(s*.854,1.844+j*.084,0,.02,.042,1.174,iron);
}

function terrace(m,far) {
  const count = far ? 6 : 10;
  m.cylinder(0,-.05,0,.81,.083,.061,6,iron);
  m.cylinder(0,.728,0,.068,.432,.432,count,chalk);
  m.cylinder(0,.79,0,1.79,.037,.026,5,iron);
  for(const s of [-1,1]) {
    const x = s*.723;
    m.box(x,.436,0,.432,.06,.443,red);
    m.box(x+s*.205,.486,0,.051,.365,.442,red);
    for(const z of [-.169,.169]) m.box(x,-.045,z,far?.31:.045,.496,.04,iron);
    if (!far) {
      m.box(x,.399,0,.3,.041,.453,iron);
      m.box(x+s*.205,.706,0,.055,.048,.3,chalk);
    }
  }
  for(let i=0;i<count;i++) {
    const rim = (j,h) => [1.13*Math.cos(j*2*Math.PI/count),h,1.13*Math.sin(j*2*Math.PI/count)];
    const a = rim(i,2.18), b = rim(i+1,2.18), peak = [0,2.59,0];
    const fabric = i%2 ? chalk : red;
    m.tri(a,peak,b,fabric);
    m.tri(b,peak,a,fabric);
    if (!far) m.quad(a,b,rim(i+1,2.048),rim(i,2.048),fabric);
  }
}

function aliados(m,far) {
  for (const x of [-.72,.72]) {
    m.box(x,-.047,0,.28,.458,.497,0x797875);
    if (!far) m.box(x,.035,0,.314,.11,.532,0xb7b5af);
  }
  m.box(0,.337,0,1.982,.143,.57,0xcac8c0);
  if (!far) {
    m.box(0,.318,0,1.86,.043,.518,iron);
    for(const z of [-.2,0,.2]) m.box(0,.475,z,1.94,.027,.175,0xe3ded0);
  }
}

function stopPole(m,far) {
  m.cylinder(0,-.05,0,2.73,.048,.047,far?4:7,iron);
  m.box(0,2.038,0,.527,.635,.109,blue);
  m.box(0,2.14,-.058,.391,.404,.028,chalk);
  if (far) return;
  m.box(0,2.247,-.075,.26,.205,.02,blue);
  m.box(0,2.336,-.087,.2,.08,.012,chalk);
  for (const x of [-.089,.089]) m.box(x,2.21,-.076,.05,.077,.022,iron);
  m.box(0,1.044,-.061,.308,.59,.056,chalk);
  m.box(0,1.528,-.091,.307,.106,.016,red);
  for(let i=0;i<4;i++) m.box(0,1.135+.094*i,-.091,.22,.022,.016,iron);
}

export const SERVICES = { hydrant, 'public-wc':publicWC, 'terrace-set':terrace,
  'bench-aliados':aliados, 'bus-pole':stopPole };
