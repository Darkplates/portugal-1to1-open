import { views } from './w345-r11-cameras.mjs';
import { beforeRound11 } from './w345-audit.mjs';
import { checkModels, checkReveals } from './w345-checks.mjs';
import cameras from '../../tools/qa/cameras/polish-w345-r11.json' with { type: 'json' };

const openings = {
  'aldeia-da-armona': 48,
  'aldeia-da-culatra': 61,
  'muralhas-e-aqueduto-de-serpa': 21,
  'castelo-de-montemor-o-novo': 9,
  'mesquita-igreja-de-mertola': 9,
  'mercado-de-loule': 55,
};
checkModels(11,views,cameras,beforeRound11,() => '.dark',
  (id,added,shade,tier) => checkReveals(id,added,shade,tier,openings));
