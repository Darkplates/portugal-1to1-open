import { WAVE4_SURVEY } from './wave4-survey.js';

// Heights are above the model's lowest visible base. See RESEARCH.md for
// published dimensions, component heights and relief included in an envelope.
const records = [
  ['castelo-de-evoramonte', 'Castelo de Évoramonte', 52, 'Renaissance ducal keep with four tapered turrets and rope mouldings inside the medieval enceinte.'],
  ['castelo-de-arraiolos', 'Castelo de Arraiolos', 27, 'Almost circular hilltop curtain, alcaides’ palace and Igreja do Salvador.'],
  ['castelo-de-moura', 'Castelo de Moura', 30, 'Rammed-earth keep and Salúquia tower beside the clock tower and convent ruins.'],
  ['muralhas-e-aqueduto-de-serpa', 'Muralhas e Aqueduto de Serpa', 22, 'Paired gate towers and nineteen aqueduct bays above the western city wall.'],
  ['castelo-de-santiago-do-cacem', 'Castelo de Santiago do Cacém', 27, 'Nine mapped towers and turrets on a narrow hilltop with a lower barbican.'],
  ['castelo-de-alcacer-do-sal', 'Castelo de Alcácer do Sal', 37, 'Ochre rammed-earth curtains and the white Aracoeli convent above the Sado.'],
  ['fortaleza-de-juromenha', 'Fortaleza de Juromenha', 30, 'Angular Restoration-period outer bastions around an earlier rammed-earth enclosure.'],
  ['se-de-portalegre', 'Sé de Portalegre', 35, 'Fortress-like twin towers and a broad late Renaissance and Baroque front.'],
  ['ermida-de-sao-bras-evora', 'Ermida de São Brás', 12, 'Whitewashed Manueline chapel with a three-arch narthex and cylindrical buttresses.'],
  ['praca-da-republica-elvas', 'Praça da República de Elvas', 5, 'Paved hillside civic square with stepped edges below the former cathedral.'],
  ['se-de-elvas', 'Sé de Elvas', 25, 'Former cathedral with a single square bell tower and a Manueline nave above the square.'],
  ['forte-de-sao-clemente', 'Forte de São Clemente', 15, 'Compact coastal fort with projecting watch turrets above the River Mira.'],
  ['anta-grande-do-zambujeiro', 'Anta Grande do Zambujeiro', 9, 'Seven granite orthostats, a low entrance passage and the modern protective roof.'],
  ['muralhas-de-lagos', 'Muralhas e Torreões de Lagos', 37, 'Mapped curtains, Governors’ Palace and the paired towers of Porta de São Gonçalo.'],
  ['igreja-de-santo-antonio-lagos', 'Igreja de Santo António de Lagos', 19, 'White nave, Renaissance portal and asymmetric bell towers at the municipal museum.'],
  ['mercado-de-escravos-lagos', 'Mercado de Escravos de Lagos', 9.5, 'Two-storey former customs building with a ground-floor stone arcade.'],
  ['zona-ribeirinha-de-portimao', 'Zona Ribeirinha de Portimão', 6.3, 'Arade quays and rails, Bivar memorial and ornamental reflecting pool.'],
  ['igreja-matriz-de-portimao', 'Igreja Matriz de Portimão', 19, 'White parish church with a stepped forecourt, pointed portal and square bell tower.'],
  ['foia', 'Fóia', 24, 'Geodetic monument and the mast silhouettes of the 902 m summit.'],
  ['falesia-do-peneco', 'Falésia do Peneco', 28, 'Bedded sea cliff below the elevated promenade, with a lift and a beach tunnel portal.'],
  ['torre-do-relogio-albufeira', 'Torre do Relógio de Albufeira', 23, 'White clock stage and the open iron bell crown over the old town.'],
  ['enseada-do-carvoeiro', 'Enseada do Carvoeiro', 36, 'Stepped houses on both sides of the cove with fired-tile roofs and Algarve chimneys.'],
  ['farol-de-alfanzina', 'Farol de Alfanzina', 23, 'White square lighthouse with a red lantern and a low keepers’ compound.'],
  ['igreja-do-carmo-faro', 'Igreja do Carmo de Faro', 24, 'Twin bell towers and a sculpted Baroque pediment above the white Carmelite church.'],
  ['capela-dos-ossos-faro', 'Capela dos Ossos de Faro', 6, 'Small whitewashed ossuary chapel with a stone portal in the Carmo garden.'],
  ['porta-nova-faro', 'Porta Nova de Faro', 5.2, 'Seventeenth-century open sea gate linking Vila Adentro with the quay.'],
  ['farol-do-cabo-de-santa-maria', 'Farol do Cabo de Santa Maria', 46, 'Tapering white lighthouse with external ribs, ring braces and a red lantern.'],
  ['igreja-matriz-de-cacela-velha', 'Igreja Matriz de Cacela Velha', 14, 'Renaissance portal, low whitewashed nave, and a separate square bell-tower footprint.'],
  ['forte-de-cacela-velha', 'Forte de Cacela Velha', 13.5, 'Compact star-plan fort with white sentry boxes overlooking the Ria Formosa.'],
  ['praca-marques-de-pombal-vrsa', 'Praça Marquês de Pombal', 20, 'Radial black-and-white paving, central obelisk and low Pombaline facades.'],
  ['fontes-de-alte', 'Fontes de Alte', 8, 'The low Fonte Pequena and Fonte Grande fountain fronts at their mapped springs.'],
  ['largo-da-igreja-de-querenca', 'Largo da Igreja de Querença', 14, 'Hilltop Manueline church, parish buildings and stone cross around the square.'],
  ['castelo-de-noudar', 'Castelo de Noudar', 30, 'A high square keep and twelve mapped interval towers above the Ardila.'],
  ['castelo-de-viana-do-alentejo', 'Castelo de Viana do Alentejo', 16, 'Five round towers with conical caps enclose three whitewashed church volumes.'],
  ['castelo-de-paderne', 'Castelo de Paderne', 20, 'Ochre Almohad rammed-earth enceinte and its projecting albarrana tower.'],
  ['castelo-de-loule', 'Castelo de Loulé', 15, 'Three crenellated towers around the surviving alcaidaria and archaeological museum.'],
  ['igreja-matriz-de-alvor', 'Igreja Matriz de Alvor', 16.5, 'Manueline facade, asymmetric bell tower and the small adjoining morábito.'],
  ['ermida-de-nossa-senhora-de-guadalupe', 'Ermida de Nossa Senhora de Guadalupe', 10, 'Small pale stone medieval chapel with pointed portal, simple gable and buttresses.'],
  ['castelo-de-tavira', 'Castelo de Tavira', 15, 'Terraced hilltop walls with an angular albarrana tower above the castle garden.'],
  ['farol-da-ponta-da-piedade', 'Farol da Ponta da Piedade', 13, 'Compact ochre keepers’ house with a squat square tower and red lantern.'],
];

export const WAVE4_LANDMARKS = Object.freeze(records.map(([id, name, heightM, notes]) => {
  const { lat, lon, yaw, radius, parts } = WAVE4_SURVEY[id];
  const osmIds = Object.freeze(Object.entries(parts)
    .filter(([name, part]) => part.osm[0] === 'b' && !name.endsWith('Context'))
    .map(([, part]) => part.osm[1]));
  const searchRadius = id === 'igreja-de-santo-antonio-lagos' ? 24 : radius;
  return Object.freeze({ id, name, lat, lon, radius: searchRadius, rotationDeg: yaw, heightM, notes,
    heightRef: 'ground', mode: osmIds.length ? 'replace' : 'structure',
    match: Object.freeze({ names: Object.freeze([name]) }), osmIds });
}));
