import { checkModels, checkReveals } from './w345-checks.mjs';
import { beforeRound7 } from './w345-audit.mjs';
import { views } from './w345-r7-cameras.mjs';
import cameras from '../../tools/qa/cameras/polish-w345-r7.json' with { type: 'json' };

const openings = {
  'mae-soberana-loule': 56,
  'farol-da-ponta-do-altar': 20,
  'fortaleza-de-sagres': 25,
  'praca-marques-de-pombal-vrsa': 184,
  'castelo-de-evoramonte': 21,
  'forte-da-ponta-da-bandeira': 48,
};

checkModels(7, views, cameras, beforeRound7, id =>
  id==='fortaleza-de-sagres' ? '.granite' : id.startsWith('mae-') || id.startsWith('farol-') ? '.glass' : '.dark',
  (id, added, shade, tier) => {
    // At Sagres granite is also the gate relief. Only the museum
    // range uses it as a backing for the window and door reveals.
    const panels = id==='fortaleza-de-sagres'
      ? [...added].filter(p => !p.material.endsWith(shade) || p.points[0][2]>90)
      : added;
    checkReveals(id,panels,shade,tier,openings);
  });
