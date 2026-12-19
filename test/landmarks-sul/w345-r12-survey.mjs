import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, l2CellOf } from '../../shared/geo.js';
import { sampleTerrain } from '../../client/engine/collision.js';
import { tileReader } from '../../client/landmarks/sul/wave7-survey.mjs';

const root = new URL('../../',import.meta.url);
const sites = [
  ['palacio-de-dom-manuel',155021356,15.2,125,310,'Twin galleries, stair turret and central pavilion.'],
  ['castelo-de-alvito',-13360873,18,150,360,'Four rounded corners and a rectangular keep around the open court.'],
  ['forte-de-santo-antonio-de-belixe',-6667511,17,175,400,'Cliff enclosure, gate, quarters, chapel and north range.'],
  ['santuario-do-senhor-jesus-da-piedade',189308035,21,145,340,'Twin canted towers and a pediment above the main portal.'],
  ['teatro-das-figuras',95278991,21,165,380,'Long auditorium, glazed foyer and fly tower.'],
  ['museu-da-tapecaria-de-portalegre',245129756,10,110,255,'Armorial doorway and stone-framed piano nobile on Rua da Figueira.'],
  ['farol-do-cabo-de-sines',-10647908,28,145,365,'Cylindrical shaft, gallery and lantern above the courtyard.'],
  ['matriz-de-reguengos-de-monsaraz',162540178,34,165,385,'Central Gothic belfry, octagonal spire and stepped transept.'],
  ['se-catedral-de-beja',61885157,20,135,315,'Three portals, framed pediment and square bell tower.'],
  ['estacao-ferroviaria-de-evora',162512503,10.8,120,290,'Blue tile panels below the higher central station block.'],
  ['torre-do-esporao',955658613,15,120,295,'Rectangular tower with deep slits, upper windows and merlons.'],
  ['convento-das-bernardas',-7393048,11,165,390,'Long cloister ranges, north portal and tiled roofs.'],
  ['convento-do-espinheiro',-19580427,16,180,410,'Open arcaded cloister, church range and bell turret.'],
  ['santa-maria-da-devesa',378350956,23,160,365,'Twin bell towers and pediment facing the square.'],
  ['forte-de-santo-antonio-da-pedra-da-gale',-6667686,8.4,140,315,'Seaward rampart, chapel and courtyard range.'],
  ['casino-de-monte-gordo',225677954,10.5,140,320,'Stepped beachfront hall with glazed bays and signage.'],
  ['teatro-bernardim-ribeiro',191946696,14,120,275,'Arched central window, stepped crest and stage house.'],
  ['forte-de-almadena',61918049,4.5,115,270,'Broken returns and surviving gate between angled bastions.'],
  ['matriz-de-olhao',100988877,25,155,360,'Sculpted pediment, lantern and lateral bell tower.'],
  ['igreja-matriz-de-albufeira',1357090690,28,160,370,'Neoclassical front and tall carillon tower.'],
  ['estacao-ferroviaria-de-faro',178471103,10.8,130,300,'Tiled passenger hall, two-storey centre and low wings.'],
  ['praca-de-touros-de-beja',-4229083,10,165,380,'Open ring, radial seating tiers and perimeter gates.'],
  ['torre-das-aguias',543902560,22,155,370,'Four conical turrets above the crenellated terrace.'],
  ['cine-teatro-curvo-semedo',554262224,15.5,145,340,'Three arches, ochre pediment and tall stage block.'],
  ['sao-sebastiao-de-lagos',92690498,22.5,145,355,'West portal, separate bell tower and adjoining bone chapel.'],
  ['casino-de-troia',290687144,12,190,430,'Glazed podium, deep vertical fins and stepped auditorium.'],
  ['camara-municipal-de-evora',162379811,15.2,135,310,'Stone portal and recessed balcony on Praca do Sertorio.'],
  ['camara-municipal-de-silves',222787786,12.7,130,300,'Arched entrance and rhythmic upper window hoods.'],
  ['palacio-fialho',100130541,17.4,155,360,'Symmetrical palace with mansard roof and open rear recess.'],
  ['matriz-de-santa-barbara-de-nexe',1378407244,23,145,345,'Curved gable, paired pediments and square bell tower.'],
];

export function survey() {
  const read = tileReader(new URL('data/tiles-v10/',root));
  function height(e,n) {
    const t = read(0,...tileOf(0,e,n));
    return sampleTerrain(t.terrain,512,e-t.originX,n-t.originY);
  }
  const audit = ['missing-landmarks','missing-sul-2','missing-sul-3'].flatMap(file=>
    readFileSync(new URL('briefs/'+file+'.md',root),'utf8').split('\n'));
  const round = x=>Number(x.toFixed(4));
  return Object.fromEntries(sites.map(([id,osm,heightM,near,far,notes])=>{
    const [,,name,,latitude,longitude,,,qid] = audit.find(l=>l.includes('| '+osm+' |')).split('|').map(v=>v.trim());
    const lat=+latitude, lon=+longitude, [e,n]=project(0,lon,lat), groundM=height(e,n);
    const file = new URL('data/features-v4/0/'+l2CellOf(e,n).join('_')+'.ndjson.gz',root);
    const features = gunzipSync(readFileSync(file)).toString().trim().split('\n').map(l=>JSON.parse(l));
    const refs = {main:osm};
    if (osm===92690498) Object.assign(refs,{tower:1564511524,chapel:1564511525});
    if (osm===378350956) Object.assign(refs,{west:1144539338,south:1144539339});
    if (osm===-6667686) Object.assign(refs,{chapel:141000608,range:449381543});
    if (osm===-6667511) Object.assign(refs,{quarters:466766608, magazine:1239517055,
      battery:1239517056, east:1239517057, north:1239517061});
    const cells = new Set(), parts={};
    let radius=0;
    for (const [label,ref] of Object.entries(refs)) {
      const row = features.find(f=>f.t==='b' && f.id===ref);
      assert.ok(row?.rings?.length, label);
      if (ref===osm) {
        assert.equal(row.tags.name,name);
        assert.equal(row.tags.wikidata,qid);
      }
      const rings = row.rings.map(r=>r.map(([a,b])=>{
        cells.add('0/'+l2CellOf(a,b).join('/'));
        radius=Math.max(radius,Math.hypot(a-e,b-n));
        return [round(a-e),round(n-b),round(height(a,b)-groundM)];
      }));
      parts[label]={osm:['b',ref],rings};
    }
    const entry = {id,name,zone:0,lat,lon,heightM,groundM:round(groundM),rotationDeg:0,heightRef:'ground',
      radius:Math.ceil(radius+6),mode:'replace',osmIds:Object.values(refs),sourceRefs:Object.values(parts).map(p=>p.osm),
      match:{names:[name]},notes,rebakeCells:[...cells].sort()};
    return [id,{entry,parts,lod:[near,far]}];
  }));
}

if (import.meta.main) {
  const rows=Object.entries(survey()).map(([id,{entry,parts,lod}])=>
    '  '+JSON.stringify(id)+': {\n    entry: '+JSON.stringify(entry)+',\n    lod: '+JSON.stringify(lod)+',\n    parts: {\n'+
    Object.entries(parts).map(([label,p])=>'      '+label+': '+JSON.stringify(p)+',').join('\n')+'\n    },\n  },');
  writeFileSync(new URL('client/landmarks/sul/w345-plans.js',root),
    '// Generated by test/landmarks-sul/w345-r12-survey.mjs from features-v4 and v10 terrain.\nexport const plans = {\n'+rows.join('\n')+'\n};\n');
}
