import { checkModels } from './w345-checks.mjs';
import { beforeRound2 } from './w345-audit.mjs';
import { views } from './w345-r2-cameras.mjs';
import cameras from '../../tools/qa/cameras/polish-w345-r2.json' with { type: 'json' };

checkModels(2, views, cameras, beforeRound2, id => id==='castelo-de-aljezur' ? null : '.dark');
