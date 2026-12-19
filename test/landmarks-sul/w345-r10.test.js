import { views } from './w345-r10-cameras.mjs';
import { beforeRound10 } from './w345-audit.mjs';
import { checkModels, checkReveals } from './w345-checks.mjs';
import cameras from '../../tools/qa/cameras/polish-w345-r10.json' with { type: 'json' };

const openings = {
  'igreja-matriz-de-alvor': 18,
  'igreja-matriz-de-cacela-velha': 14,
  'igreja-matriz-de-portimao': 21,
  'capela-dos-ossos-faro': 1,
  'largo-da-igreja-de-querenca': 44,
  'igreja-do-carmo-faro': 24,
  'igreja-de-santo-antonio-lagos': 2,
};
checkModels(10,views,cameras,beforeRound10,() => '.dark',
  (id,added,shade,tier) => checkReveals(id,added,shade,tier,openings));
