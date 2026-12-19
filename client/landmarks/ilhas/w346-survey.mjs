import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { project, unproject, tileOf } from '../../../shared/geo.js';
import { sampleTerrain } from '../../engine/collision.js';
import { features, boundsAround, centerOf } from './survey.mjs';
import { tileReader } from './w248-survey.mjs';

// Seed, OSM building, front edge, estimated height above the anchor.
// Source heights and estimates are distinguished in NOTES.
const sites = [
  ['museu-da-baleia', 1, 32.735824, -16.740576, 168383586, 16, 12.2],
  ['teatro-micaelense', 4, 37.741796, -25.666253, 125959125, 1, 15],
  ['museu-de-angra-do-heroismo', 3, 38.657328, -27.217138, 204781910, 19, 9.1],
  ['torre-da-urzelina', 3, 38.64625, -28.127367, 599882151, 0, 11],
  ['ermida-da-mae-de-deus', 4, 37.743918, -25.660649, 947765267, 0, 15.5],
  ['igreja-do-colegio-dos-jesuitas-ponta-delgada', 4, 37.743753, -25.669932, 1210648929, 0, 19],
  ['torre-solmar', 4, 37.7405529, -25.6642872, 631321388, 2, 137],
  ['torre-do-relogio-da-horta', 3, 38.5414731, -28.6257448, 301461397, 6, 20],
  ['farol-da-ponta-garca', 4, 37.7143325, -25.3699891, 109864278, 0, 14],
  ['igreja-inglesa-do-funchal', 1, 32.6494121, -16.9138729, 139704023, 0, 6],
  ['museu-da-electricidade-casa-da-luz', 1, 32.6475012, -16.9041122, 759776156, 3, 9.35],
  ['teatro-angrense', 3, 38.6562738, -27.2214888, 202522478, 1, 20.9],
  ['savoy-palace', 1, 32.6435945, -16.9205502, -16112429, 1, 55],
  ['pestana-casino-park', 1, 32.6438039, -16.9172945, -20431565, 54, 17.9],
  ['centro-das-artes-casa-das-mudas', 1, 32.7231983, -17.1804736, 382269485, 4, 6.5],
  ['assembleia-legislativa-dos-acores', 3, 38.5350063, -28.6305691, 306109107, 1, 12.3],
  ['terra-nostra-garden-hotel', 4, 37.7727382, -25.3148155, 305842786, 2, 9.03],
  ['moinho-do-pico-vermelho', 4, 37.8951534, -25.7475717, 473307771, 8, 5.65],
  ['aerogare-civil-das-lajes', 3, 38.7541671, -27.0872358, 173132262, 16, 13.16],
  ['hospicio-da-princesa-dona-maria-amelia', 1, 32.6467444, -16.9151989, 144416749, 8, 18.40],
  ['igreja-de-sao-martinho-funchal', 1, 32.6491882, -16.9439342, 110372621, 11, 10.90],
  ['pacos-do-concelho-de-velas', 3, 38.6811095, -28.2065312, -9569605, 0, 11.85],
  ['sociedade-amor-da-patria', 3, 38.5395748, -28.6262929, 330922272, 0, 20.10],
  ['octant-ponta-delgada', 4, 37.7418017, -25.6577079, 170049034, 1, 17.35],
  ['museu-carlos-machado-santo-andre', 4, 37.7432158, -25.6676060, -16377275, 21, 11.85],
  ['igreja-das-angustias-horta', 3, 38.5281677, -28.6269935, 204815280, 18, 10.9],
  ['palacio-da-fonte-bela', 4, 37.7409765, -25.6714495, 126109776, 0, 11.85],
  ['igreja-do-porto-da-cruz', 1, 32.7720701, -16.8280224, 138471556, 0, 10.9],
  ['capela-de-santa-catarina-funchal', 1, 32.6457999, -16.9132962, 166692338, 11, 5.59],
  ['termas-do-carapacho', 3, 39.0128102, -27.9594288, 73694789, 0, 11.29],
];

const round = x => +x.toFixed(3) || 0;

export async function collect() {
  const read = tileReader();
  const base = pathToFileURL(resolve('data/features-v4') + '/');
  const entries = [], layouts = {};
  for (const [id, zone, lat0, lon0, osm, front, heightM] of sites) {
    const seed = project(zone, lon0, lat0);
    let source;
    for await (const f of features(zone, boundsAround(...seed, 150), base)) {
      if (f.t === 'b' && f.id === osm) source = f;
    }
    if (!source?.tags.name || !source.rings.length) throw Error(id);
    const [e,n] = centerOf(source), [lon,lat] = unproject(zone,e,n);
    const ring = source.rings[0], a = ring[front], b = ring[(front+1)%ring.length];
    // The large hotel relations and the cliff museum retain grid axes.
    const angle = [-16112429,-20431565].includes(osm) || osm === 382269485 ? 0 : Math.atan2(a[1]-b[1],b[0]-a[0]);
    const c = Math.cos(angle), s = Math.sin(angle);
    const rings = source.rings.map(boundary => boundary.map(([x,y]) => [round(c*(x-e)-s*(y-n)),round(-s*(x-e)-c*(y-n))]));
    const points = rings[0];
    const xs = points.map(p=>p[0]), zs = points.map(p=>p[1]);
    const box = [Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)];
    const ground = async ([x,y]) => {
      const t = await read(zone,x,y);
      return sampleTerrain(t.terrain,t.size,x-t.originX,y-t.originY);
    };
    const groundM = round(await ground([e,n]));
    const grades = await Promise.all(source.rings.flat().map(async p => round(await ground(p)-groundM)));
    const bounds = [0,1].map(i => ring.map(p=>p[i]));
    const owner = tileOf(2,...bounds.map(values=>(Math.min(...values)+Math.max(...values))/2));
    const name = osm === 204781910 ? source.tags.operator : source.tags.name;
    entries.push({ id,name,zone,lat:+lat.toFixed(9),lon:+lon.toFixed(9),rotationDeg:+(angle*180/Math.PI).toFixed(7),
      heightM,groundM,mode:'replace',heightRef:'ground',radius:Math.ceil(Math.max(...points.map(p=>Math.hypot(...p)))+8),
      widthM:round(box[2]-box[0]),depthM:round(box[3]-box[1]),osmIds:[osm],sourceRefs:[['b',osm]],
      match:{names:[...new Set([name,source.tags.name])]},rebakeCells:[zone+'/'+owner.join('/')] });
    layouts[id] = { front,groundM,grades,parts:{main:{rings,box,x:0,z:0}} };
  }
  return { entries,layouts };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const { entries,layouts } = await collect();
  const rows = Object.entries(layouts).map(([id,p])=>'  '+JSON.stringify(id)+': '+JSON.stringify(p));
  await writeFile(new URL('./w346-sites.js',import.meta.url),
    '// Generated by w346-survey.mjs from features-v4 and tiles-v10.\nexport const entries = [\n' +
    entries.map(e=>'  '+JSON.stringify(e)).join(',\n')+'\n];\nexport const layouts = {\n'+rows.join(',\n')+'\n};\n');
}
