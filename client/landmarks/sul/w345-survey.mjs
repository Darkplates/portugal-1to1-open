import { join } from 'node:path';
import { l2CellOf, project } from '../../../shared/geo.js';
import { polygonMetrics } from '../../../pipeline/bake/geometry.js';
import { readRecords } from '../../../pipeline/bake/inputs.js';

// Independent controls for the national survey generator. Seeds select
// buckets only. The audit used the mean of exterior vertices as datum,
// which differs from the area centroid on asymmetric plans like Belixe.
const sites = [
  ['palacio-de-dom-manuel',155021356,38.567787,-7.909265],
  ['castelo-de-alvito',-13360873,38.257899,-7.992019],
  ['forte-de-santo-antonio-de-belixe',-6667511,37.027207,-8.982420],
  ['santuario-do-senhor-jesus-da-piedade',189308035,38.872557,-7.178956],
  ['teatro-das-figuras',95278991,37.024993,-7.944530],
  ['museu-da-tapecaria-de-portalegre',245129756,39.292615,-7.432979],
  ['farol-do-cabo-de-sines',-10647908,37.959536,-8.880268],
  ['matriz-de-reguengos-de-monsaraz',162540178,38.424144,-7.534302],
  ['se-catedral-de-beja',61885157,38.016993,-7.864479],
  ['estacao-ferroviaria-de-evora',162512503,38.560532,-7.907311],
  ['torre-do-esporao',955658613,38.390855,-7.551486],
  ['convento-das-bernardas',-7393048,37.121518,-7.645940],
  ['convento-do-espinheiro',-19580427,38.601414,-7.88803],
  ['santa-maria-da-devesa',378350956,39.41585,-7.455684],
  ['forte-de-santo-antonio-da-pedra-da-gale',-6667686,37.100865,-8.359004],
  ['casino-de-monte-gordo',225677954,37.17858,-7.451502],
  ['teatro-bernardim-ribeiro',191946696,38.845186,-7.583881],
  ['forte-de-almadena',61918049,37.0667,-8.804409],
  ['matriz-de-olhao',100988877,37.02632,-7.840608],
  ['igreja-matriz-de-albufeira',1357090690,37.087567,-8.2542],
  ['estacao-ferroviaria-de-faro',178471103,37.018517,-7.939657],
  ['praca-de-touros-de-beja',-4229083,38.020138,-7.867214],
  ['torre-das-aguias',543902560,38.875036,-8.126491],
  ['cine-teatro-curvo-semedo',554262224,38.646093,-8.212648],
  ['sao-sebastiao-de-lagos',92690498,37.103968,-8.673692],
  ['casino-de-troia',290687144,38.49256,-8.903479],
  ['camara-municipal-de-evora',162379811,38.572427,-7.909448],
  ['camara-municipal-de-silves',222787786,37.188917,-8.439992],
  ['palacio-fialho',100130541,37.019546,-7.91745],
  ['matriz-de-santa-barbara-de-nexe',1378407244,37.103872,-7.964042],
];

export async function collectW345Controls(featuresDirectory) {
  const cm = x=>Math.round(x*100)/100;
  const controls=[];
  for (const [id,osm,lat,lon] of sites) {
    const cell=l2CellOf(...project(0,lon,lat)).join('_');
    let shape;
    for await (const f of readRecords(join(featuresDirectory,'0',cell+'.ndjson.gz'),true,true)) {
      if (f.t==='b' && f.id===osm) { shape=f.rings; break; }
    }
    if (!shape?.length) throw Error(id+' missing OSM b/'+osm);
    const {centroid}=polygonMetrics(shape);
    const offsets=centroid.map((c,i)=>cm(shape[0].reduce((s,p)=>s+p[i]-c,0)/shape[0].length));
    controls.push([id,0,...centroid.map(cm),...offsets]);
  }
  return controls;
}
