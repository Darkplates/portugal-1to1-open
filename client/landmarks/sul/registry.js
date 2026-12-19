import { SURVEY } from './survey-data.js';
import { WAVE4_LANDMARKS } from './wave4-registry.js';
import { entries as wave7 } from './wave7-survey.js';
import { entries as wave8 } from './wave8-survey.js';
import { albandeira } from './wave9-survey.js';
import { entries as wave30 } from './w234-plans.js';
import { plans as w240 } from './w240-plans.js';
import { plans as w263 } from './w263-plans.js';
import { plans as w287 } from './w287-plans.js';
import { plans as w345 } from './w345-plans.js';
import { withReviewedBuildings } from '../reviewed-buildings.js';

// Heights are above a local model datum, including relief for some ensembles.
// RESEARCH.md distinguishes published heights from working visual estimates.
const records = [
  ['sao-francisco-evora', 'Igreja de São Francisco e Capela dos Ossos', 31, 'Manueline nave and galilee with the attached ossuary.', ['main']],
  ['se-de-evora', 'Sé de Évora', 44, 'Twin western towers, Gothic lantern and cloister.', ['main']],
  ['aqueduto-agua-de-prata', 'Aqueduto da Água de Prata', 13, 'Visible arcade northwest of the old town, on the approach to Porta da Lagoa.', [], 680],
  ['fonte-do-giraldo', 'Fonte Henriquina da Praça do Giraldo', 5.2, 'Eight marble spouts around a central Renaissance shaft.', []],
  ['colegio-do-espirito-santo', 'Colégio do Espírito Santo', 24, 'Jesuit college, arcaded Pátio dos Gerais and Espírito Santo church.', ['main', 'church']],
  ['cromeleque-dos-almendres', 'Cromeleque dos Almendres', 7.2, 'Two adjoining Neolithic enclosures with individual stones up to 3.2 m.', [], 50],
  ['monsaraz', 'Vila muralhada e Castelo de Monsaraz', 31, 'Medieval castle, bullring, village bastions and the Misericórdia church.', ['mercy']],
  ['castelo-de-marvao', 'Castelo de Marvão', 51, 'Rock-set curtains, cistern and keep on the highest outcrop.', []],
  ['castelo-de-vide', 'Castelo de Vide', 20, 'Keep and walls with the protected village adjoining them.', ['keep', 'gate']],
  ['aqueduto-da-amoreira', 'Aqueduto da Amoreira', 31, 'Multi-storey valley arcade approaching Elvas.', [], 585],
  ['forte-da-graca', 'Forte de Nossa Senhora da Graça', 36, 'Nested 18th-century bastions and the octagonal governor’s house.', ['governor']],
  ['forte-de-santa-luzia', 'Forte de Santa Luzia', 23, 'Four 17th-century bastions and the central reduit.', ['outer']],
  ['paco-ducal-vila-vicosa', 'Paço Ducal de Vila Viçosa', 22, 'Marble front, lower roof wings and open palace courts.', ['main']],
  ['torre-de-estremoz', 'Torre de Menagem de Estremoz', 27, 'Marble-clad Three Crowns tower.', ['main']],
  ['torre-de-beja', 'Torre de Menagem de Beja', 40, 'Gothic keep with machicolations and four corner turrets.', ['main']],
  ['castelo-de-mertola', 'Castelo de Mértola', 30, 'Schist castle with a square keep and rounded gate tower.', []],
  ['mesquita-igreja-de-mertola', 'Igreja Matriz de Mértola', 12.5, 'Almohad mosque converted to a church with capped buttresses.', ['main', 'tower']],
  ['barragem-de-alqueva', 'Barragem de Alqueva', 96, 'Double-curvature concrete arch, crest road, spillway bays and toe powerhouse.', ['powerhouse'], 265, 'sea'],
  ['castelo-de-sines', 'Castelo de Sines', 18, 'Irregular seaward enclosure and the main keep with its mullioned opening.', ['keep', 'museum']],
  ['castelo-de-silves', 'Castelo de Silves', 15, 'Surveyed red sandstone enceinte, eleven towers, the entrance gallery and two cisterns.', []],
  ['se-de-silves', 'Sé de Silves', 25, 'Gothic red stone cathedral with a contrasting rebuilt bell tower.', ['main']],
  ['ponta-da-piedade', 'Arcos da Ponta da Piedade', 22, 'Bedded Miocene limestone stacks and sea arches.', [], 215, 'sea'],
  ['forte-da-ponta-da-bandeira', 'Forte da Ponta da Bandeira', 9.5, 'Low square coastal fort with four cylindrical sentry boxes and a drawbridge.', ['main']],
  ['fortaleza-de-sagres', 'Fortaleza de Sagres', 14, 'Bastioned land-facing wall, casemates and the cobbled wind rose.', ['walls', 'museum']],
  ['algar-de-benagil', 'Algar de Benagil', 28, 'Limestone sea chamber with a skylight and two seaward mouths.', [], 70, 'sea'],
  ['ponte-antiga-de-tavira', 'Ponte Antiga de Tavira', 7.4, 'Seven masonry spans and pointed cutwaters over the Gilão.', [], 55, 'sea'],
  ['igrejas-do-castelo-de-tavira', 'Santa Maria do Castelo e Santiago de Tavira', 29, 'The hilltop pair of white churches and tiled roofs.', ['santaMaria', 'santiago']],
  ['se-de-faro', 'Sé de Faro', 21, 'Broad medieval tower, open galilee and post-earthquake church.', ['main', 'tower']],
  ['arco-da-vila', 'Arco da Vila', 16, 'Neoclassical arch with its saint niche, clock and open bell gable.', ['main']],
  ['mercados-de-olhao', 'Mercados Municipais de Olhão', 12, 'Twin waterfront brick market halls with corner lanterns.', ['west', 'east']],
  ['mercado-de-loule', 'Mercado Municipal de Loulé', 15, 'Neo-Arab market with four pavilions and domed turrets.', ['main']],
  ['castelo-de-castro-marim', 'Castelo de Castro Marim', 14, 'Four round corner towers inside the later hilltop wall.', ['core']],
  ['castelo-de-alcoutim', 'Castelo de Alcoutim', 10, 'Irregular riverside castle with a gate, wall walk and keep remains.', []],
  ['ponte-internacional-do-guadiana', 'Ponte Internacional do Guadiana', 100, 'Five-span crossing with two inverted-Y pylons and fan stays.', [], 350, 'sea'],
  ['igreja-da-misericordia-de-tavira', 'Igreja da Misericórdia de Tavira', 14, 'Renaissance carved portal and whitewashed nave with tilework.', ['main']],
  ['forte-de-sao-sebastiao', 'Forte de São Sebastião', 18, 'Elongated bastion on the hill opposite Castelo de Castro Marim.', ['main']],
];

export const LANDMARKS = Object.freeze([...records.map(([
  id, name, heightM, notes, replace, radius, heightRef = 'ground',
]) => {
  const { lat, lon, yaw, width, depth, parts } = SURVEY[id];
  const upgrade = w240[id];
  const osmIds = upgrade?.osmIds ?? replace.map(name => parts[name].osm[1]);
  return Object.freeze({
    id, name, lat, lon, rotationDeg: yaw, heightM, notes, heightRef,
    radius: radius ?? Math.ceil(Math.hypot(width, depth) / 2 + 8),
    mode: osmIds.length ? 'replace' : 'structure',
    match: Object.freeze({ names: Object.freeze([name]) }),
    osmIds: Object.freeze(osmIds),
    ...(upgrade?.lineIds.length && { lineIds: Object.freeze(upgrade.lineIds) }),
    ...(id === 'barragem-de-alqueva' && { lineIds: Object.freeze([parts.main.osm[1]]) }),
  });
}), ...WAVE4_LANDMARKS, ...[...wave7, ...wave8, albandeira, ...wave30,
  ...Object.values(w240).filter(plan => plan.entry).map(({ entry, osmIds, lineIds, parts }) => ({
    ...entry, osmIds, lineIds, sourceRefs: Object.values(parts).map(part => part.osm),
  })),
  ...Object.values(w263).map(({ entry, osmIds, sourceRefs }) => ({ ...entry, osmIds, sourceRefs })),
  ...Object.values(w287).map(({ entry, osmIds, lineIds, sourceRefs }) => ({ ...entry, osmIds, lineIds, sourceRefs })),
  ...Object.values(w345).map(plan => plan.entry),
].map(entry => Object.freeze({
  ...entry,
  ...(entry.id === 'praia-da-marinha' && { radius: 315 }),
  osmIds: Object.freeze(entry.osmIds),
  ...(entry.lineIds && { lineIds: Object.freeze(entry.lineIds) }),
  sourceRefs: Object.freeze(entry.sourceRefs.map(row => Object.freeze(row))),
  match: Object.freeze({ names: Object.freeze(entry.match.names) }),
  ...(entry.rebakeCells && { rebakeCells: Object.freeze(entry.rebakeCells) }),
}))].map(withReviewedBuildings));
