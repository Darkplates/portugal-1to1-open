import { round16 } from './w344-r16-data.js';
import { round15 } from './w344-r15-data.js';
import { round14 } from './w344-r14-data.js';
import { round13 } from './w344-r13-data.js';
// OSM buildings from features-v2, cross-checked against features-v4.
// Local metres east / south about the W341 anchors. Elevations refer to
// v10 ground at each anchor. Foundation depth covers the low side of the lot.
// id, name, OSM way, latitude, longitude, ground, height, foundation, ring
const survey = [
  ["museu-nacional-ferroviario","Museu Nacional Ferroviário",125671393,39.464125,-8.474183,35.2,7.6,0.56,[[-26.522,8.589],[-25.182,8.109],[-3.342,24.729],[6.568,12.309],[11.768,15.899],[21.828,2.889],[11.818,-4.481],[15.948,-9.431],[8.668,-14.981],[9.188,-16.131],[2.258,-26.361],[-32.982,-1.781]]],
  ["santuario-do-senhor-jesus-da-pedra","Santuário do Senhor Jesus da Pedra",298272106,39.364581,-9.149966,18.36,22,1.87,[[-5.915,-10.344],[-15.915,-11.514],[-19.315,-9.334],[-20.265,-1.154],[-18.215,2.096],[-9.365,3.116],[-2.165,8.936],[2.225,18.346],[5.475,19.596],[12.605,16.306],[13.645,13.026],[10.635,6.576],[11.375,-4.394],[20.435,-15.514],[11.335,-22.864],[3.665,-13.464]]],
  ["santuario-do-senhor-jesus-dos-milagres","Santuário do Senhor Jesus dos Milagres",642671170,39.7903,-8.79474,104.48,32,0.74,[[-5.68,-29.477],[-5.52,-21.907],[-11.45,-21.767],[-11.29,-14.137],[-13.02,-14.097],[-12.67,2.523],[-12.48,11.163],[-17.76,11.283],[-17.58,19.873],[-12.3,19.673],[-11.35,19.663],[0.24,19.413],[4.53,19.323],[11.77,19.163],[12.78,19.153],[17.91,19.123],[17.72,10.473],[12.6,10.583],[12.41,2.243],[12.07,-14.537],[10.58,-14.497],[10.41,-21.997],[3.92,-21.867],[3.75,-29.677]]],
  ["mercado-municipal-de-santarem","Mercado Municipal de Santarém",258790390,39.238,-8.686797,106.03,11,2,[[5.899,-34.807],[-35.741,2.983],[-5.521,34.813],[35.199,-3.127]]],
  ["castelo-de-rodao","Castelo de Ródão",258616343,39.647414,-7.690237,291.15,16,1.73,[[-6.184,-2.278],[-0.224,6.532],[6.066,2.222],[0.496,-6.468]]],
  ["sinagoga-bet-eliahu","Sinagoga Bet Eliahu",807104515,40.35856,-7.347308,585.54,10.5,3.25,[[0.77,-8.693],[-8.73,-0.523],[-0.73,8.697],[8.77,0.547]]],
  ["teatro-viriato","Teatro Viriato",290965897,40.660904,-7.90808,451.35,15,1.18,[[-30.806,-13.058],[-25.796,0.412],[-18.516,11.192],[-16.426,11.922],[11.334,18.302],[12.344,13.952],[13.064,10.872],[9.004,9.952],[10.284,4.412],[5.304,3.272],[6.434,-3.668],[13.034,-2.178],[15.054,-11.818],[8.034,-13.318],[6.904,-13.308],[-3.086,-13.318],[-15.496,-13.328]]],
  ["mosteiro-de-santa-maria-de-seica","Mosteiro de Santa Maria de Seiça",321565901,40.04575,-8.781481,26.48,28,3.6,[[-14.629,-55.557],[-13.599,-5.687],[-13.579,-0.227],[-19.139,-0.217],[-19.109,9.043],[-13.549,9.033],[-13.529,14.483],[-13.619,18.163],[-0.819,17.943],[-0.869,13.753],[11.361,13.623],[11.101,4.563],[20.551,4.293],[20.621,6.503],[31.211,6.233],[28.181,-56.037]]],
];

export const gapParts = new Map();
export const gapEntries = [...survey,...round13,...round14,...round15,...round16].map(([id,name,osm,lat,lon,groundM,heightM,foundation,...plan])=>{
  const radius=Math.ceil(Math.max(...plan[0].map(v=>Math.hypot(...v))))+2;
  const rings=Object.freeze(plan.map(ring=>Object.freeze(ring.map(Object.freeze))));
  const part=Object.freeze({id:osm,role:id,x:0,y:0,z:0,h:heightM,rings,foundation});
  gapParts.set(id,Object.freeze([part]));
  return Object.freeze({id,name,lat,lon,zone:0,radius,heightM,groundM,rotationDeg:0,
    heightRef:'ground',kind:'building',mode:'replace',
    osmIds:Object.freeze([osm]),sourceIds:Object.freeze([Object.freeze(['b',osm])]),
    match:Object.freeze({names:Object.freeze([name])}),
    notes:'OSM survey and facade references in Centro NOTES, W344 rounds 12 to 16.'});
});
