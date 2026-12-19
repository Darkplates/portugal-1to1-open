import { checkModels } from './w345-checks.mjs';
import { beforeRound3 } from './w345-audit.mjs';
import { views } from './w345-r3-cameras.mjs';
import cameras from '../../tools/qa/cameras/polish-w345-r3.json' with { type: 'json' };

checkModels(3, views, cameras, beforeRound3, id => 
  id.startsWith('castelo-') ? '.granite' : id.startsWith('ruinas-') ? '.blue' : '.dark');
