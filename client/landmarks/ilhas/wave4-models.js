import { hash32 } from '../../../shared/hash.js';
import * as buildings from './wave4-buildings.js';
import * as sites from './wave4-sites-geometry.js';

const churches = [
  'colegio', 'socorro', 'sao-bento', 'piedade', 'sao-nicolau', 'praia-matriz',
  'madalena', 'graciosa-matriz', 'corvo-matriz', 'santa-maria-matriz',
];
const civic = ['funchal-hall', 'praia-hall', 'capitaes', 'sao-francisco', 'colombo', 'shelter'];
const churchMaterials = ['white', 'trim', 'tile', 'dark'];
const basaltChurch = ['white', 'basalt', 'tile', 'dark'];
const repeated = (ids, handler, materials) => ids.map(id => [id, [handler, materials]]);

export const wave4Models = Object.fromEntries([
  ...repeated(churches, buildings.church, churchMaterials),
  ['angra-misericordia', [buildings.church, [...churchMaterials, 'basalt']]],
  ...repeated(civic, buildings.civic, churchMaterials),
  ...repeated(['peter', 'whalers', 'graca-market'], buildings.commerce, churchMaterials),
  ...repeated(['arnel', 'goncalo-velho'], buildings.lighthouse, ['white', 'red', 'basalt', 'glass']),
  ...repeated(['portela-mills', 'corvo-mills'], sites.mills, ['basalt', 'white', 'red']),
  ...repeated(['falls', 'ferreiro'], sites.falls, ['foam', 'water']),
  ...repeated(['black-beach', 'seixal-pools'], sites.seixal, ['basalt', 'water', 'foam']),
  ['cr7', [buildings.hotels, ['concrete', 'dark', 'red', 'white']]],
  ['monte-ruin', [buildings.hotels, ['concrete', 'dark', 'ruin']]],
  ['statue', [sites.statue, ['bronze', 'basalt']]],
  ['ruivo', [sites.summit, ['basalt', 'white', 'iron']]],
  ['lookout', [sites.lookout, ['basalt', 'iron']]],
  ['old-pier', [sites.oldPier, ['basalt', 'granite', 'iron']]],
  ['rock-chapel', [buildings.rockChapel, basaltChurch]],
  ['stacks', [sites.stacks, ['basalt']]],
  ['sete-lakes', [sites.lakePair, ['blueLake', 'greenLake', 'white']]],
  ['tuff-islet', [sites.islet, ['tuff', 'scrub', 'water']]],
  ['imperio', [buildings.imperio, ['white', 'accent', 'dark', 'tile']]],
  ['turbines', [sites.turbines, ['concrete', 'white']]],
  ['faja', [buildings.faja, basaltChurch]],
  ['furna', [sites.furna, ['basalt', 'white', 'dark']]],
  ['algar', [sites.algar, basaltChurch]],
  ['bordoes', [sites.basaltColumns, ['basalt', 'tuff']]],
  ['corvo-caldera', [sites.caldera, ['water', 'scrub']]],
  ['santa-maria-fort', [buildings.fort, basaltChurch]],
]);

const facadeColors = {
  colegio: { trim: 0x7d7775 },
  socorro: { trim: 0x797064 },
  'sao-bento': { trim: 0x777479 },
  piedade: { trim: 0x847367, dark: 0x3e4b32 },
  'sao-nicolau': { trim: 0x575157 },
  'angra-misericordia': { white: 0xe9f1f0, trim: 0x6a99b6 },
  madalena: { trim: 0x635655 },
  'graciosa-matriz': { trim: 0x736766 },
  'funchal-hall': { trim: 0x777073 },
  'praia-hall': { trim: 0x666064 },
  capitaes: { trim: 0x696367 },
  peter: { trim: 0x2d5891 },
  whalers: { trim: 0x61545a },
  'graca-market': { trim: 0x67636a },
};

const knownImperios = new Map([
  [922939705, 0x9a3843],
  [688731275, 0x2a8b8b],
  [763262395, 0x467e99],
  [699940534, 0xcd8a31],
  [671153729, 0x38694a],
]);
const accents = [0x2e7967, 0x548fb8, 0x9b363b, 0xb78a3f, 0x4e598b, 0x56834a, 0x9a613e];

export function wave4Colors({ model, parts }) {
  if (model === 'imperio') {
    const { id } = parts[0];
    return { accent: knownImperios.get(id) ?? accents[hash32(id) % accents.length] };
  }
  return facadeColors[model];
}
