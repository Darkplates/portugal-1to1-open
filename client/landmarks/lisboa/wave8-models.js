import { caboRaso } from './w342-beacons.js';
import { madalena } from './w342-parishes.js';
import { marioneta } from './w342-older.js';
import { benfica, militar, campoDeOurique } from './w342-frontages.js';
import { fado, traje } from './w342-museums.js';
import { nicolau } from './w342-churches.js';
import { carris } from './w342-industrial.js';
import { neoRealismo, etnologia } from './w342-public.js';
import { aljube, beato } from './w342-courtyard-roofs.js';
import { shaareTikva } from './w342-portals.js';

export const WAVE8_MODELS = {
  'museu-do-fado': [fado, 'rosePlaster tile lioz dark', 190],
  'museu-militar-de-lisboa': [militar, 'rosePlaster tile lioz dark', 280],
  'museu-da-marioneta': [marioneta, 'rosePlaster tile lioz dark', 255],
  'museu-do-aljube': [aljube, 'white tile lioz dark'],
  'igreja-da-madalena-lisboa': [madalena, 'white tile lioz dark'],
  'igreja-de-sao-nicolau-lisboa': [nicolau, 'white tile lioz dark', 205],
  'museu-nacional-de-etnologia': [etnologia, 'concrete glass silver', 245],
  'museu-nacional-do-traje': [traje, 'rosePlaster tile lioz dark', 265],
  'mercado-de-campo-de-ourique': [campoDeOurique, 'straw tile lioz dark', 230],
  'museu-da-carris-nucleo-ii': [carris, 'brick tile lioz dark', 240],
  'convento-do-beato': [beato, 'white tile lioz dark'],
  'museu-do-neo-realismo': [neoRealismo, 'concrete iron glass oxidized', 170],
  'igreja-de-benfica': [benfica, 'white tile lioz dark', 215],
  'sinagoga-shaare-tikva': [shaareTikva, 'white tile lioz dark'],
  'farol-do-cabo-raso': [caboRaso, 'lioz white red glass'],
};
