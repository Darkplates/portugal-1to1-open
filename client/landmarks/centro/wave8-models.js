import { moinho, tomarSynagogue } from './w344-round17.js';
import { torres } from './w344-round10.js';
import { saoFrancisco } from './w344-round6.js';
import { leiriaMuseum, cabacas } from './w344-round5.js';
import { patudos } from './w344-round4.js';
import { ceramica, caramulo } from './w344-round3.js';
import { leiriaCathedral, vidro, malhoa, luso } from './w344-buildings.js';
import { alporao, marvila } from './w344-round22-churches.js';
import { withRanges } from './w344-faces.js';

export const WAVE8_MODELS = {
  'se-de-leiria': [withRanges(leiriaCathedral), 'white tile lioz dark'],
  'museu-de-leiria': [withRanges(leiriaMuseum), 'white tile lioz dark'],
  'moinho-do-papel': [withRanges(moinho), 'white tile granite wood'],
  'museu-do-vidro': [withRanges(vidro), 'white tile lioz dark'],
  'convento-de-sao-francisco-coimbra': [withRanges(saoFrancisco), 'white tile lioz dark'],
  'castelo-de-torres-novas': [withRanges(torres), 'sandstone lioz dark'],
  'sinagoga-de-tomar': [withRanges(tomarSynagogue), 'white tile lioz dark'],
  'casa-dos-patudos': [withRanges(patudos), 'white tile sage ochre'],
  'igreja-de-marvila-santarem': [withRanges(marvila, { materialBatches: true }), 'white tile lioz dark'],
  'igreja-de-sao-joao-de-alporao': [withRanges(alporao, { materialBatches: true }), 'sandstone tile lioz dark'],
  'torre-das-cabacas': [withRanges(cabacas), 'white granite dark'],
  'museu-jose-malhoa': [withRanges(malhoa), 'white tile lioz dark'],
  'museu-da-ceramica-caldas': [withRanges(ceramica), 'granite tile lioz dark'],
  'termas-de-luso': [withRanges(luso), 'white tile lioz dark'],
  'museu-do-caramulo': [withRanges(caramulo), 'white tile granite dark'],
};
