import { layouts as w346 } from '../../client/landmarks/ilhas/w346-sites.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { build as buildIsland } from '../../client/landmarks/ilhas/build.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import plugin from '../../client/landmarks/ilhas/plugin.js';
import { createSummitMaterial } from '../../client/landmarks/ilhas/summit-material.js';
import { hasSummitRockPaths } from '../../client/landmarks/ilhas/summit-terrain.js';
import { tileReader } from '../../client/landmarks/ilhas/w248-survey.mjs';
import { sampleTerrain } from '../../client/engine/collision.js';
import { meshRay } from '../../client/ground/audit-pavement.mjs';
import * as ground from '../../client/ground/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { AREA, ROAD, SURF } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { THREE, local } from './three-fixture.mjs';

const summit = LANDMARKS.find(entry => entry.id === 'piquinho');
const [e, n] = project(summit.zone, summit.lon, summit.lat);
const ownerKey = '3/0/-69/-40';
const keyOf = tile => [tile.zone, tile.level, tile.x, tile.y].join('/');
const quality = ['low', 'medium', 'high', 'ultra'];
// Same byte stream captured before Round 21, omitting only the named
// models below. Keep the original gallery totals and the 5% ceilings.
const baseline = [
  [421950, '1a93be1d08db64e720bfb0a6a7159f499714dfde48c8b59404ff780039a2e5f6'],
  [479239, 'e09a45471a7ceb2fd1ee833baef8c6523e1676b7580ec614191dc78487926011'],
  [521091, '115fdbf2aa90ac5d2507aa9a2fa9548fdf6f70920a4190f4f579e8758948fdff'],
  [533007, 'c0d9211c6bc8f2cfe5ba7bd64fbd2c2a1e208289cce66e3f5e1474c491cb7504'],
];
// Paired Low/Medium and High/Ultra digests or four when presets differ within a pair.
const revised = {
  'pacos-do-concelho-da-ribeira-grande': [
    'ebab06852b5d611dae33a35b7bcff6796234dca60ecebf98c508a63723df6267',
    'ebab06852b5d611dae33a35b7bcff6796234dca60ecebf98c508a63723df6267',
    'ebab06852b5d611dae33a35b7bcff6796234dca60ecebf98c508a63723df6267',
    'ebab06852b5d611dae33a35b7bcff6796234dca60ecebf98c508a63723df6267',
  ],
  'mercado-dos-lavradores': [
    '33325436a27dee703b08f37217998a77391af7445dbd65570f63c97807967271',
    'd933b80920a90464878a19f98756e85dcb11b44c7a7e47861d217168fabf373b',
    'd933b80920a90464878a19f98756e85dcb11b44c7a7e47861d217168fabf373b',
    'd933b80920a90464878a19f98756e85dcb11b44c7a7e47861d217168fabf373b',
  ],
  'igreja-matriz-da-ribeira-grande': [
    'da0d2a86ff1440bb9c0ae6345a876ce3d114078b561d1e9d5c4367962e3f7e86',
    'da0d2a86ff1440bb9c0ae6345a876ce3d114078b561d1e9d5c4367962e3f7e86',
  ],
  'igreja-da-misericordia-da-ribeira-grande': [
    'aa6ec2022d4fc48b7ca3d37a81da1294014d264de32bcab970d34c30149cb033',
    'aa6ec2022d4fc48b7ca3d37a81da1294014d264de32bcab970d34c30149cb033',
  ],
  'cabo-girao': [
    '9a869826e72de2b0b432f016494309449fa5321cbd40862c33a828e7627c2a2f',
    'edece30cc9e7f47404cd1ffd6de378f307aab07b1f856685e11cdb23ffd09e6b',
    'edece30cc9e7f47404cd1ffd6de378f307aab07b1f856685e11cdb23ffd09e6b',
    'edece30cc9e7f47404cd1ffd6de378f307aab07b1f856685e11cdb23ffd09e6b',
  ],
  'palacio-dos-capitaes-generais': [
    '0dbe03fe1b2f16e6ebd513678d1e82db39c3171996cf81758916d282dd02c060',
    '0dbe03fe1b2f16e6ebd513678d1e82db39c3171996cf81758916d282dd02c060',
  ],
  'igreja-do-monte': [
    'f322690293fe72eb54d70888f93f35740d2f54f119d72d2e458a25fbba4be532',
    'e50595c18ecfe4f647d1629af650ca0ce3a73d61a391941ab489617330401b02',
  ],
  'se-de-angra': [
    '6161b424f74bddcccb6ab6c4cae406f876ecb7bc1e5f67aa2ca5399a719fb27d',
    '8cac04a21c247a8b42f1f46728196e28e0d0e7419c7d2adac191ac0bf4ba62f2',
    '8cac04a21c247a8b42f1f46728196e28e0d0e7419c7d2adac191ac0bf4ba62f2',
    '8cac04a21c247a8b42f1f46728196e28e0d0e7419c7d2adac191ac0bf4ba62f2',
  ],
  'igreja-matriz-de-sao-sebastiao': [
    'f9309688e77a16ddebe8e7fcf78a0c8a130b5d00922b9817f349d0e56e699692',
    '9f1fcfb3151bd1edc89c9ba7fc515fa3d11ed7dbe5e09a62945987c1240f8488',
    '9f1fcfb3151bd1edc89c9ba7fc515fa3d11ed7dbe5e09a62945987c1240f8488',
    '9f1fcfb3151bd1edc89c9ba7fc515fa3d11ed7dbe5e09a62945987c1240f8488',
  ],
  'forte-de-sao-bras': [
    '6d7631f14d6a033e303909cfab2d8aa083d17f195186a42480cdbb5a1c991904',
    'fbe3c02c5398c3462f5153bae7ce75bb8d6104bffd326b0d82b035ff30170d27',
  ],
  'aquario-da-madeira': [
    '0cbbd02ff649ddf54cf84b602583c3ed4678ade312e9f0a8e45e93d6a746539b',
    '0cbbd02ff649ddf54cf84b602583c3ed4678ade312e9f0a8e45e93d6a746539b',
  ],
  'casa-colombo': [
    'cbad317cec32d8ee9d6c14ec10e254f67d4f63755df7a304a63116901af6b8f3',
    'cbad317cec32d8ee9d6c14ec10e254f67d4f63755df7a304a63116901af6b8f3',
  ],
  'casa-de-abrigo-do-pico-ruivo': [
    '0fae5a165a3fbb95563b47cf26780df246960635239bfbd9165518c1b72031b7',
    '0fae5a165a3fbb95563b47cf26780df246960635239bfbd9165518c1b72031b7',
  ],
  'farol-de-goncalo-velho': [
    '617ff17dda73e81002da80c9b5a5c268c432664ba6b94341d677f1e80843dfb7',
    '617ff17dda73e81002da80c9b5a5c268c432664ba6b94341d677f1e80843dfb7',
  ],
  'farol-do-albarnaz': [
    '0fe6343a990f2d91c936429c71196f271b37b0cbff1872fb440fa3f347f26a13',
    '0fe6343a990f2d91c936429c71196f271b37b0cbff1872fb440fa3f347f26a13',
  ],
  'farol-do-arnel': [
    'f8e6f77a1c4bf794d5b905f8b8d97cbc45fb46d856f948f6d3d99d89fdefd737',
    'f8e6f77a1c4bf794d5b905f8b8d97cbc45fb46d856f948f6d3d99d89fdefd737',
  ],
  'igreja-de-sao-bento-ribeira-brava': [
    'c34ff9f1ac5bbea241c382a78b9f8f3b468b7df018dba605e69fe3103c1b4d5a',
    'c34ff9f1ac5bbea241c382a78b9f8f3b468b7df018dba605e69fe3103c1b4d5a',
  ],
  'teleferico-funchal-monte': [
    '6f2faf540c3e0bb745e6967c6404863843158d9b1bca1e8ba6dad8fa4138124f',
    '96c57583a107ff87688e90187a856a15828d0e3bf594429bf7ee3b95104b5977',
    'ea382d2599e8a8b03f1db7b4e613a7b71674df4c7d7933ab79cdae75afcc24c8',
    '6967a9e6e5e0f584010624dd5ef6728081bea78a11f276d04efa070f9991a22f',
  ],
  'vila-baleira-igreja-e-largo': [
    'f3f6c35fccc9a1a73b55e41942a6d2fabe1f5dbef29bc5eeaa38c0a2ec82e7cd',
    'f3f6c35fccc9a1a73b55e41942a6d2fabe1f5dbef29bc5eeaa38c0a2ec82e7cd',
  ],
  'farol-dos-capelinhos': [
    '93675783ecd82f2843ead7473751b91c5bf400fcbf78d77d275096d2c205bf0e',
    '93675783ecd82f2843ead7473751b91c5bf400fcbf78d77d275096d2c205bf0e',
  ],
  'portas-da-cidade': [
    '6dbe1b1a61c929d12c870883c09607d4cfb02b58b7d19c1ed89604841ccc1fd5',
    '6dbe1b1a61c929d12c870883c09607d4cfb02b58b7d19c1ed89604841ccc1fd5',
  ],
  'capela-dos-milagres-machico': [
    'f46c296462213020ace0a2ad871efda0702b04faecb8100bc28d90cf09474a0b',
    'f46c296462213020ace0a2ad871efda0702b04faecb8100bc28d90cf09474a0b',
  ],
  'forte-de-nossa-senhora-do-amparo': [
    '8f74c0eb2af8b3afdd0c27f179dd9fab95f64d7cd02e1ef89871cb9b4e4ba08b',
    '8f74c0eb2af8b3afdd0c27f179dd9fab95f64d7cd02e1ef89871cb9b4e4ba08b',
  ],
  'igreja-de-sao-jose-ponta-delgada': [
    '5eee1d8bb122e21887dc7490c6a849e491494b28c4592de962de50b078dfcbb5',
    '5eee1d8bb122e21887dc7490c6a849e491494b28c4592de962de50b078dfcbb5',
  ],
  'fortaleza-do-pico': [
    'af5321e785a2cacf18d0f6674ebbfb9f330ea207d3773f6452beec9ea8b79f5f',
    'af5321e785a2cacf18d0f6674ebbfb9f330ea207d3773f6452beec9ea8b79f5f',
  ],
  'pico-do-arieiro': [
    'b39412ad0f4495fcd22df9654fe8f94c3d5744a5bae5277f2098732f4a3d3554',
    '90c90e6590355d54919ed1dc6f7cb522698f52a1af0c5f9ac66adbdba2125f47',
    '90c90e6590355d54919ed1dc6f7cb522698f52a1af0c5f9ac66adbdba2125f47',
    '90c90e6590355d54919ed1dc6f7cb522698f52a1af0c5f9ac66adbdba2125f47',
  ],
  'camara-de-angra': [
    '7a2cc03b9ecbc3d11f023b12e4f97135fb332f9cb15342bff31f38d5cdedd601',
    '3a0a1a6e4de6506f801cd9845eca290c96ff9dfebacadc160f8631707234e488',
    '3a0a1a6e4de6506f801cd9845eca290c96ff9dfebacadc160f8631707234e488',
    '3a0a1a6e4de6506f801cd9845eca290c96ff9dfebacadc160f8631707234e488',
  ],
  'ermida-da-senhora-da-paz': [
    '2e6e851efe7dd3677394acdbf465ab90b5738971c9205b1ef0b29f215bb4efc1',
    '21ca751abcce48814119fea4e9a960852e2faf4aa14fb7c7b71aee59622476cc',
    '21ca751abcce48814119fea4e9a960852e2faf4aa14fb7c7b71aee59622476cc',
    '21ca751abcce48814119fea4e9a960852e2faf4aa14fb7c7b71aee59622476cc',
  ],
  'faja-da-caldeira-de-santo-cristo': [
    'a64c148b44820fea20091711ad67f52d4d8babc459506b5bae38352767d29e3d',
    '6a26539a245171cada4e4808635b0a747daa7ec64ab0176023cb5ffcbfd75225',
    '6a26539a245171cada4e4808635b0a747daa7ec64ab0176023cb5ffcbfd75225',
    '6a26539a245171cada4e4808635b0a747daa7ec64ab0176023cb5ffcbfd75225',
  ],
  'faja-dos-cubres': [
    'b3c4f78308ca5f961d1068c3f6ec96335a9f29935483dbfa1cd0e5e671ccf6e2',
    '6bc7dfffb134836770e1ff51c82e34a089c42aacd2cf95849ee7d6aaf528bbb9',
    '6bc7dfffb134836770e1ff51c82e34a089c42aacd2cf95849ee7d6aaf528bbb9',
    '6bc7dfffb134836770e1ff51c82e34a089c42aacd2cf95849ee7d6aaf528bbb9',
  ],
  'fortaleza-de-sao-tiago': [
    'a4164f1c13375a6d5f31965acfc29197784a3ec01318faba18ae411aeb555b6f',
    'aa7a1949ef4a66e7d617c1963885b1164a7f79d7febec9bfc3493dcac0d478a6',
    'aa7a1949ef4a66e7d617c1963885b1164a7f79d7febec9bfc3493dcac0d478a6',
    'aa7a1949ef4a66e7d617c1963885b1164a7f79d7febec9bfc3493dcac0d478a6',
  ],
  'misericordia-de-angra': [
    '18124876a87a2d34380c0e6d056005c510fd92d287c979278ce84fa97b62e1be',
    '716ac558fc2c7946400b624eddb7ae86f971ce900c8b10fbc67c55b3141cdedc',
    '716ac558fc2c7946400b624eddb7ae86f971ce900c8b10fbc67c55b3141cdedc',
    '716ac558fc2c7946400b624eddb7ae86f971ce900c8b10fbc67c55b3141cdedc',
  ],
  'se-do-funchal': [
    '464d13e018d2af048627dcdbdee8ddac6c0571aae1c21a3a316df074ed451026',
    '23e39cce97200e7971eea5f50e9616e3eb3336f97361e5fc8450e9161357b69a',
    '23e39cce97200e7971eea5f50e9616e3eb3336f97361e5fc8450e9161357b69a',
    '23e39cce97200e7971eea5f50e9616e3eb3336f97361e5fc8450e9161357b69a',
  ],
  'farol-da-ribeirinha': [
    'a9b655358cbda964cec0c076081f5ebf8bce0da0eb9dde2b0fa65e6cd06ca6d6',
    'a9b655358cbda964cec0c076081f5ebf8bce0da0eb9dde2b0fa65e6cd06ca6d6',
  ],
  'forte-de-sao-bras-santa-maria': [
    '8a4cfd94b361f0b3dcd1621c39ac0b8d4d79fc650a92dded79fbd8da057988d6',
    '8a4cfd94b361f0b3dcd1621c39ac0b8d4d79fc650a92dded79fbd8da057988d6',
  ],
  'fortaleza-do-monte-brasil': [
    '334d0498c8585522a5907a485001368980c90ec584047b26242e0d6e5f719277',
    '334d0498c8585522a5907a485001368980c90ec584047b26242e0d6e5f719277',
  ],
  'moinho-do-frade': [
    '3a08cb344f603c07822b7a3db4a4d2af2e90a68995df81772004242189174dd3',
    '3a08cb344f603c07822b7a3db4a4d2af2e90a68995df81772004242189174dd3',
  ],
  'furna-do-enxofre': [
    'c145393330f6bd87a41bfbb149c0f442a05bdefd288527f53bd592701681074e',
    'bf97ee2098a6805748124a5efdd47573a9f6edf02d9176e44aabd35483396873',
  ],
  'algar-do-carvao': [
    '488ad5e9cf8c6913fd347f7d15c82d948cdbc2e319151395acff2032014410c0',
    '488ad5e9cf8c6913fd347f7d15c82d948cdbc2e319151395acff2032014410c0',
  ],
  'casas-de-santana': [
    '303478b20f444c5409c0d6b768b47b76f4251b41499f51618c38ff72f2667d90',
    '52db7a55dbe6578ad37994279e3ce893d5c9cf038e029fa0a0cad780d49d7ead',
    '9f3584ca45eb756c555b370e45b4783af24e1e9905b885e2bc5a490400d56481',
    '9f3584ca45eb756c555b370e45b4783af24e1e9905b885e2bc5a490400d56481',
  ],
  'ponta-de-sao-lourenco': [
    'e0dfa68fa54e70bb5ff8e2b65dcc04ccd5122c5a08e2b3650a42a735a967feae',
    '068d13be31b4602563ab55d507c35fdc5cdb2d400d0426d20c4061fa00719dc6',
  ],
  'reids-palace': [
    '48b3a00d32ca2bd641e887534919ece9e546ea30e3929e4e68145847437f7749',
    '0f83765162bae9e05f9df9522a3189dbc33a8ec3f548ec41ddab659f8355ddcf',
  ],
  'museu-cr7': [
    '17a6648e3d44640e0faefa43984ea3bc758a83baee2567c3160488fc9f18596e',
    '463dd3996d691fe89cd2d392de21f684b90041a5771705b438aa3b1d9376588c',
    '463dd3996d691fe89cd2d392de21f684b90041a5771705b438aa3b1d9376588c',
    '463dd3996d691fe89cd2d392de21f684b90041a5771705b438aa3b1d9376588c',
  ],
  'gruta-do-carvao': [
    '0ef6241189818f26d53cc4e6515d5941e5bee23d62ab6ab414b15a2e4f70134e',
    '0ef6241189818f26d53cc4e6515d5941e5bee23d62ab6ab414b15a2e4f70134e',
  ],
  'convento-da-esperanca': [
    '467d23ff1dfb15aa31c014954dfb8213d875eea04e013b785fec8af4545931e8',
    '377a46bfd1998204d61b14a718a5c100f534e2e528ae8797bc1c6087af4a85f3',
  ],
  'capelinha-do-calhau': [
    '12a5760c5c961a8a7f24ed2b6540752305631233d77f2ce9dacdd1f8f2f17993',
    '12a5760c5c961a8a7f24ed2b6540752305631233d77f2ce9dacdd1f8f2f17993',
  ],
  'palacio-de-sao-lourenco': [
    '3feb22f22ad63bac174b841ef12e55aff5ba5638b08059196b4908c07dfd2093',
    '3feb22f22ad63bac174b841ef12e55aff5ba5638b08059196b4908c07dfd2093',
  ],
  'farol-do-ilheu-de-cima': [
    'cbc1d5f93c4ce81fed816be7fc4104210788c08aec527b581a1f10cecd472563',
    'cbc1d5f93c4ce81fed816be7fc4104210788c08aec527b581a1f10cecd472563',
  ],
  'igreja-de-sao-pedro-funchal': [
    '267cc413938ebdd5d6138d30e8ea709759bf3405f70833ef315fac0f8db1840a',
    '1d2e72bde8480ba862d5d2ee1d1dc8e160199267d8015cfa50b04707eee479b5',
  ],
  'igreja-do-socorro': [
    'af3b8866ad9ee816d83a12e102b0b0c2173da996fb0f1e07775383b48cc8a15f',
    'ed74c2f4c6d263f8d9609984683b35a95fd7e9ed4d2fec86eca9abea107d9120',
  ],
  'igreja-de-sao-salvador-santa-cruz': [
    'd6b4b579463419b0d10ff96147fff7200328e1a3475a08475ded5b9952e1784f',
    'c4764d768b4a9be73683d7a598f20e6ba7c2a93b2fd92f3f5bdb7678132953c9',
  ],
  'igreja-matriz-de-machico': [
    '70d08394131e59655a13464eee96730e5760589f3e852298e5f0bcd3aade6ae8',
    '12d5a861dcbf168c05554cf75839a0649ea16e296468e8a88f3b87d8e2e96c09',
  ],
  'igreja-matriz-de-sao-jorge-madeira': [
    '0a268e51e8a117ff92e9328d4ed052d70624b1cd32ba02cf059b702e9da2eef8',
    '014d653adb1cc0f48cb9e87d09d6c30884baace1b7bd3389aa89d184a20cd51d',
  ],
  'igreja-do-santissimo-salvador-horta': [
    '29ac5407ca3bd159f54ae4ffa60b3c39fb45ec691284947615ea477868ede58e',
    '9c7f80c122f94319a73abc5752c0a29e5cec9711c694eb8d059d2d1310c7dcba',
  ],
  'igreja-de-sao-pedro-ponta-delgada': [
    '9e98b279120c29a759b1e3deca26be3e1d3c69ba2a6362162746b7551867f822',
    '6254bbc3bb467ceb62f26576d2206ecf5301e658598e7e0a285bb6ad8451a9d1',
  ],
  'igreja-do-colegio-do-funchal': [
    '7e0ae111d4c72620c035af1ad176e138eea906855b3771507d1b8148817b3e8b',
    '7e0ae111d4c72620c035af1ad176e138eea906855b3771507d1b8148817b3e8b',
  ],
  'igreja-de-sao-nicolau': [
    '4adbc8848fd2d87a66a71bcb0b099a1593dcb694af6721a85e433ac776813f6d',
    '4adbc8848fd2d87a66a71bcb0b099a1593dcb694af6721a85e433ac776813f6d',
  ],
  'vila-do-corvo-matriz': [
    '09027e78959080aad22661e54c47ec0e8f4c72a7580376e62a7b17c9a163ea8b',
    '09027e78959080aad22661e54c47ec0e8f4c72a7580376e62a7b17c9a163ea8b',
  ],
  'igreja-de-sao-miguel-arcanjo': [
    '1990f0584355fc0e7ba428b7566d57ee54e692cbed1206ec34375e0d6a09269e',
    '1990f0584355fc0e7ba428b7566d57ee54e692cbed1206ec34375e0d6a09269e',
  ],
  'imperio-do-porto-martins-terceira-688731275': [
    'a2a9b9a2cd148a811e39c7e9fbf500b91bf05c333bce86e5c82d683929131365',
    '15816b822525e4112a4f2188bc72449f0235f4ab34f75ab213924d444a32053e',
  ],
  'imperio-do-espirito-santo-do-lameirinho-terceira-693515510': [
    'a54e5cfd1dc2347f068a4823d2969e23d4883c780fe37e1f9ebd0f4aaf4b80b8',
    '8b92171eecdccbcb6ebf4c6ac536fa8f9c626b5cb8e695dea0db59290a69e4f4',
  ],
  'imperio-de-santa-barbara-terceira-699940534': [
    '5204e9a35e1fb526314ce83e08d15b810aa723045cc779fb917278f094176413',
    'e5068c6d59a278b2af7450554995858a0d050a9078b190e7ac3f7d32e549aa1e',
  ],
  'imperio-da-caridade-terceira-763262395': [
    '12c26d391419a521a5fe2d0a944588f51b320aed0b3919ad3d8c2d71f5202a1d',
    '06ffc4a24c765a72e8895cb3898568dd6442d1e77c4c8ac30073e421c891aa1f',
  ],
  'imperio-dos-inocentes-da-guarita-terceira-769365762': [
    '0cf4441c06bed76430a572692f8918564acaef3ad4c4e97d16adf122e59b3cf7',
    '1dda18daef167012cfb2624d8d314d70ea0ccf861a765fbe18c685908740cda8',
  ],
  'imperio-do-espirito-santo-terceira-1086460225': [
    '93313f57c9008cb08d649427c7d985ecae2e326e83f808f05600c11805a6a39e',
    '575d51d6761ec89ef77d42c3f30ff5265b00db35042a697c78d44fd21a37d6ab',
  ],
  'imperio-da-serra-terceira-1084487880': [
    '40452f10b063ababe34589ca0f0074db1f820758d803894f1be463b474080c57',
    'eb0d51c36c5694a5d17a96663fac43390638b140d8c71b3133f17788c5b1a04b',
  ],
  'igreja-de-santa-maria-madalena': [
    '91e777973d19c1ff57d1444edf3d9a6f9fa3f68438965222842cee74550f34a2',
    '91e777973d19c1ff57d1444edf3d9a6f9fa3f68438965222842cee74550f34a2',
  ],
  'imperio-da-freguesia-da-ladeira-grande-terceira-202522409': [
    'dd22c5737ed67b1ed683a5525aac710c4eb8394f25d9adf18de887fe7a98980e',
    'bbd935bccef1b0970d854493d99d4cb87db11689165a18db85ead6ad42b9a006',
  ],
  'imperio-dos-remedios-terceira-671153729': [
    '6f5ef5c822b727fc1794fabba4ac101432a245b580e77d7cb28b0d07571eee7e',
    '7b5981e7f63246c551e17795ef51b88f7348dfc1059a2c978c01471a99ddb711',
  ],
  'imperio-do-cantinho-terceira-699927364': [
    '5915a70e93b46bb41d4c0770761f0631f2b81ce99866f6627b47d52f6e0ddc10',
    'e6fdb05dce1d93fc90fc679e05ad1c223383704e6b408465e7f71e48da00d280',
  ],
  'imperio-do-espirito-santo-do-outeiro-terceira-864090228': [
    '3e5bff8c11df9f4fa9bce336b8f175e66337320cf4a0ccef9c7a334abe2d730c',
    '8edf616cc34fa83924347ce726a9f6e1b5c3a78595284803abe94af233d780e8',
  ],
  'imperio-do-parada-terceira-1087406993': [
    '59496b03e02b36bbc78ae7e30a324b0a0656b63daf3cd650cbdddb6b16d42c6f',
    'bc890e4fb170792ee3ee42d2e648f10918c4e097fe5bb64ff0948fc83e5a33c3',
  ],
  'imperio-da-ribeira-seca-terceira-833230536': [
    '417e0b47acabcfb2c7455ab84943273cafbe4721bb9fa75a475e9c6e5cc7169f',
    '51a5484c65e554d7c94ec7df5c7687903d872335934d17e9784172ecc0c2e22a',
  ],
  'igreja-matriz-praia-da-vitoria': [
    'b4b748cd5bd34e56fa1e8307f071fb49ca00cc511fae4f0f8d046c544a6a3b7b',
    'b4b748cd5bd34e56fa1e8307f071fb49ca00cc511fae4f0f8d046c544a6a3b7b',
  ],
  'museu-dos-baleeiros': [
    '641c853b0b6f28eafb6f8504b35ca740ab9db4414c6d83f328fdfa88e4b76105',
    '641c853b0b6f28eafb6f8504b35ca740ab9db4414c6d83f328fdfa88e4b76105',
  ],
  'igreja-matriz-santa-cruz-graciosa': [
    '6ec8d31825fa58f97242675c64782bc8466260964f85e39fb069606af756215c',
    '6ec8d31825fa58f97242675c64782bc8466260964f85e39fb069606af756215c',
  ],
  'vila-do-porto-matriz': [
    '2ebdf0a041d6257c28299069230585a0bb18c4d4ddf11e52160ae6c9d5ce488e',
    '2ebdf0a041d6257c28299069230585a0bb18c4d4ddf11e52160ae6c9d5ce488e',
  ],
  'imperio-do-terreiro-de-sao-bartolomeu-terceira-649155734': [
    '9320ac265b61e4a29911d37fd1fe0e10a7ab30647a8557396283f72f7c3e013b',
    '9d3a1d2fcadb68815649696fb747f57faa1f0d59e00835cda4ee22f0fb759cba',
  ],
  'imperio-dos-regatos-terceira-853386102': [
    '5cc39d665471124ba42b7ef8a005d5b3aef7154e6fd212c8243f90f171805ebb',
    '7190a4ea6b720591ed2e625d3f054fa98cb3f91dcfb994b491f9649927559948',
  ],
  'imperio-de-sao-sebastiao-terceira-922939705': [
    '42ae941ef19bf15f89a0651e7ee1a73a4f866bea0d32fe30e3659757d11368dc',
    '29b734926a07710dbd099c16719d334dc2a1e3491746c4a43fc997f78170b593',
  ],
  'imperio-do-espirito-santo-dos-altares-terceira-792588933': [
    '70439f46dd0af9ee22b64786b780ba6c01c967eba7c4f9b064e44f43103fca91',
    '7f6131b3537f91cb9a1e79b18f8f2a43928ca89d5932ffbc227d8de1fd2cc218',
  ],
  'imperio-de-santo-amaro-terceira-2385379036': [
    '9ef5aedaba37f9bddffd1377eea9959344b833a1fea661d3baeed46835ed3a5d',
    '0d508a6f5dd4666f05e4212d66231c9bb137b82602f4850f561897da5b73df27',
  ],
  'imperio-do-meio-da-rua-terceira-2386873535': [
    '23c78a47d69e34adaf17ed98698e0ffb22bffea72739b0b81d4e7f3a03e07394',
    '376cb190a8d59443caffe52636db5669c7bc40272f06fc43d24bac28f1de5a92',
  ],
  'imperio-das-merces-terceira-2386895937': [
    'ec4a3328738a831fa8ccf454fa58593db3d7a9772959389e1a78ad851e35cf1d',
    '924caadd2470cbf9070961217125a19cb763c94c616ef8f29de8751bba9db3ec',
  ],
  'imperio-da-ribeira-do-testo-terceira-2386903190': [
    '233513c02fed3313c981ffa53c0eba5d093b31f344442e032e57afc1079c5dcd',
    'b1d243efec4bdf884ebaa87e9e4245e0e881d099be3edce006a3d3fc3918a9d6',
  ],
  'farol-da-ponta-do-pargo': [
    '067ce9e74e09dfc6d9ccf0a96715033c50755c84eed512b060385fa5d19ee03d',
    '067ce9e74e09dfc6d9ccf0a96715033c50755c84eed512b060385fa5d19ee03d',
  ],
  'imperio-do-porto-judeu-de-baixo-terceira-2386906049': [
    'b65da42dde924f976225022c14f3e71349e4b18f2e9b6b5744534eb1da002ca1',
    '7abe5cd8e867a666608df6e02b2c17a0865b83e9346fa56d2a18501c5e1372e3',
  ],
  'imperio-do-galinho-terceira-2386906366': [
    '1d95da34603214f496b357231582335e9acfa75fd5dd74a2b502c3d7ac059d67',
    '8128d3dc74b0bd27c0d2b510a64f71e7229e663201d3f5b8e4e50eab73ee2c04',
  ],
  'imperio-da-fonte-bastardo-terceira-2386919700': [
    'b4673200bf18802eb61143f43b7284940962c8b83f7b4901e6b0fd20d38e2365',
    '935fc9b3c8a27ae19a1d3fb7e6824a6e4771962c3c45a4334ee78e5a3263c461',
  ],
  'imperio-do-cabo-da-praia-terceira-2386923327': [
    '07a00ffc5590e3868a3f9d8c4fec980b3116059159953871e5d0186d0566d9f8',
    'b288ea211278b0100323d39d87231f516385a7d38c11af4341845b098ac4cc93',
  ],
  'imperio-das-tronqueiras-terceira-2386926255': [
    '1f6b451b3d040b7a20743b9bbb1b7efd3957ca9f5f6a6627904b3bad6ff589b5',
    'fda19113146e62afcd69f9b19cff710d110df3440997d01582d4296fbb87be96',
  ],
  'peter-cafe-sport': [
    '90b24228bf012d4e72619a34ab3223895c644d4fc84e07e1c5b0c2a6e39ddb00',
    'b689f9fbedf91f512b3019e94abd09ff2b840394ae64ade3e43489c9c2c8920a',
  ],
  'forte-de-santa-cruz-horta': [
    '7adc8ad5e60187b1cd28432a256f1ca2b5a8d6982d0702168fdedbc188a4d32b',
    '0e07a89a46849c64d853c353456316fe7f692dc4d91f6c62087019a218d7fdfc',
  ],
  'hotel-monte-palace-sete-cidades': [
    '94ed947355a70938c164772b09353933ab4a770b347cadc806a20e017d895020',
    '4825f9253ade4e0605a03bfc321d2b0d29d87da02d35b6b2713950de3856eb79',
  ],
  'quinta-vigia': [
    'a90f90ad4e4e983ea1a5a6535dc393bd37b2b0823dfdf380292c2a6b63b0f84d',
    '32d972a4ee3e884dafdc501c7acea1cbb7382176757cf5040a7320e76008c2d7',
  ],
  'mercado-da-graca': [
    '28c5fd6e96756046c7f63cba8709a3677c19988b37df06545a7a8b2aacad577a',
    '8b5190417f7c02c49fe70dbcdfc59703a46548ac3c9b1e7e90e83ef70df18392',
  ],
  'palacio-de-santana': [
    'cd05a1c8ef0789f084e8f8e6b85f6ec9cf003d0d30f19a23d16eff0524d74a19',
    '4b7aeb0879922052960775e11dfb38f0b593b00791cfcac9fd5420ca54a524c4',
  ],
  'teatro-baltazar-dias': [
    '006fab9f57d053cc2fa29678f4116cc329d90555e841f95dab8c3e60033b3270',
    'ecfefd74ebb272eb413eeb91c0d105935ab9c6c5cd0427900bcff33a517bc094',
  ],
};
const triangles = mesh => (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3 *
  (mesh.isInstancedMesh ? mesh.count : 1);
const context = (preset = 'high') => ({ THREE, services: {}, settings: { quality: preset } });
const buffer = array => Buffer.from(array.buffer, array.byteOffset, array.byteLength);
const fmt = value => value.toFixed(3);

test('Piquinho rock uses one metric frame, band-limited clinker and wetness', () => {
  const uWetness = { value: 0.4 };
  for (const feathered of [false, true]) {
    const offset = [48, 0, -19];
    const material = createSummitMaterial({ THREE, uniforms: { uWetness } }, offset, feathered);
    const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>',
      fragmentShader: '#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>' };
    material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.uSummitOffset.value, offset);
    assert.equal(shader.uniforms.uSummitWetness, uWetness);
    assert.match(shader.vertexShader, /instanceMatrix \* summitVertex/);
    assert.match(shader.fragmentShader, /smoothstep\(0\.24, 0\.95, pixel \* frequency\)/);
    assert.match(shader.fragmentShader, /summitScoria[\s\S]+summitLichen/);
    assert.match(shader.fragmentShader, /dFdx\(summitRelief\)/);
    assert.equal(material.transparent, feathered);
    assert.equal(material.depthWrite, !feathered);
    assert.equal(/diffuseColor.a \*=/.test(shader.fragmentShader), feathered);
    material.dispose();
  }
});

test('The summit path handoff requires audited rock paths in the summit area', () => {
  const tile = { zone: 3, level: 0, originX: -69 * 512, originY: -40 * 512, size: 512,
    roads: [{ id: 365823725, cls: ROAD.PATH, surface: SURF.SETT }] };
  assert.ok(hasSummitRockPaths(tile));
  assert.equal(hasSummitRockPaths({ ...tile, level: 1 }), false);
  assert.equal(hasSummitRockPaths({ ...tile, originX: 0 }), false);
  assert.equal(hasSummitRockPaths({ ...tile, areas: [{ cls: AREA.PLAZA }] }), false);
  assert.equal(hasSummitRockPaths({ ...tile, roads: [...tile.roads, { id: 9, cls: ROAD.PATH, surface: SURF.SETT }] }), false);
});

test('All 168 other island model buffers match the W346 split fixtures through Round 28 in every preset', {
  skip: Boolean(local) && 'The stored buffer digests use the repository Three.js fixture',
}, t => {
  for (const [q, preset] of quality.entries()) {
    const rest = createHash('sha256');
    let unchanged = 0, summitTris = 0;
    for (const { id } of LANDMARKS) {
      // New sites have a separate geometry budget and repeatability test.
      if (w346[id]) continue;
      const ctx = context(preset);
      // W346 includes Ruivo's gallery terrain. Its streamed counterpart is
      // checked against the actual camera rays in ruivo.test.js.
      if (id === 'pico-ruivo') ctx.settings.landmarkPreview = true;
      const object = createLandmark(id, ctx);
      try {
        if (id === summit.id) {
          object.traverse(mesh => { if (mesh.isMesh) summitTris += triangles(mesh); });
          continue;
        }
        const expected = revised[id];
        const hash = expected ? createHash('sha256') : rest;
        hash.update(id);
        object.traverse(mesh => {
          mesh.updateMatrix();
          hash.update(JSON.stringify(mesh.matrix.elements));
          if (!mesh.isMesh) return;
          hash.update(mesh.material.name);
          const { attributes, index } = mesh.geometry;
          for (const name of Object.keys(attributes).sort((a, b) => a.localeCompare(b))) {
            hash.update(name);
            hash.update(buffer(attributes[name].array));
          }
          hash.update(String(index?.count));
          if (index?.array) hash.update(buffer(index.array));
          if (mesh.isInstancedMesh) hash.update(buffer(mesh.instanceMatrix.array));
          unchanged += triangles(mesh);
        });
        if (expected) assert.equal(hash.digest('hex'), expected[expected.length===4 ? q : q < 2 ? 0 : 1], id);
      } finally {
        disposeLandmark(object);
      }
    }
    const [before, digest] = baseline[q];
    assert.equal(rest.digest('hex'), digest);
    assert.ok(unchanged + summitTris <= before * 1.05);
    t.diagnostic(`${preset}: gallery total ${before} → ${unchanged + summitTris}`);
  }
});

function meshBuffers(mesh) {
  return { key: mesh.name, positions: mesh.geometry.attributes.position.array, indices: mesh.geometry.index.array };
}

test('Piquinho v10 tile mount keeps the rock summit seated and removes the sett material', {
  skip: !existsSync('data/tiles-v10/' + ownerKey + '.bin.gz') && 'The v10 summit tile is unavailable',
}, async t => {
  const read = tileReader();
  const ctx = context();
  const groups = new Map();
  let root, overlays = 0, trailCount = 0, overlayTris = 0, rimVertices = 0;
  plugin.init(ctx);
  try {
    for (const x of [-69, -68]) for (const y of [-41, -40, -39]) {
      const tile = await read(3, x * 512, y * 512);
      const key = keyOf(tile);
      const payload = await buildTilePayload({ key, zone: 3, x, y, level: 0, quality: 'high' }, tile,
        { ground, plugins: { [plugin.id]: buildIsland } });
      const group = new THREE.Group();
      for (const item of payload.meshes) {
        if (!['gnd.terrain', 'gnd.sett'].includes(item.key)) continue;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(item.positions, 3));
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(item.normals, 3));
        geometry.setIndex(new THREE.Uint32BufferAttribute(item.indices, 1));
        const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0xffffff }));
        mesh.material.name = mesh.userData.meshKey = item.key;
        group.add(mesh);
      }
      if (key === ownerKey) {
        const h = sampleTerrain(payload.terrain, payload.size, e - tile.originX, n - tile.originY);
        root = createLandmark(summit.id, { ...ctx, groundZ: h });
        root.position.set(e - tile.originX, h, tile.originY - n);
        group.add(root);
      }
      const movedTrail = group.children.find(mesh => mesh.userData.meshKey === 'gnd.sett');
      const oldMaterial = movedTrail?.material;
      const terrain = group.children[0];
      const oldTerrain = buffer(terrain.geometry.attributes.position.array).toString('base64');
      plugin.onTileAdded(key, group, payload);
      const overlay = group.children.find(mesh => mesh.name === 'Piquinho lava surface');
      assert.equal(buffer(terrain.geometry.attributes.position.array).toString('base64'), oldTerrain);
      if (movedTrail) {
        assert.ok(payload.plugins[plugin.id]?.summitRockPaths);
        assert.equal(movedTrail.material.name, 'landmarks-ilhas.volcanic-rock');
        trailCount++;
      }
      if (overlay) {
        const { position, aSummitWeight } = overlay.geometry.attributes;
        for (let i = 0; i < position.count; i++) {
          if (Math.hypot(tile.originX + position.getX(i) - e, tile.originY - position.getZ(i) - n) > 160 &&
              aSummitWeight.getX(i) > 0.1) rimVertices++;
        }
        overlays++;
        overlayTris += triangles(overlay);
      }
      groups.set(key, { tile, group, terrain, overlay, movedTrail, oldMaterial });
    }

    const measure = (x, z) => {
      for (const row of groups.values()) {
        const { tile, terrain, overlay } = row;
        const u = e + x - tile.originX, v = n - z - tile.originY;
        if (u < 0 || u >= tile.size || v < 0 || v >= tile.size) continue;
        row.groundRay ??= meshRay([meshBuffers(terrain)], tile.size);
        if (overlay) row.surfaceRay ??= meshRay([meshBuffers(overlay)], tile.size);
        const base = row.groundRay(u, v);
        return { base, surface: Math.max(base, row.surfaceRay?.(u, v) ?? -Infinity) };
      }
    };
    let before = -Infinity, after = -Infinity;
    for (let x = -24; x <= 16; x++) for (let z = -32; z <= 16; z++) {
      const { base, surface } = measure(x, z);
      before = Math.max(before, base);
      after = Math.max(after, surface);
    }
    assert.ok(Math.abs(after - summit.peakM) <= 2);
    assert.ok(Math.abs(after - before) <= 2);

    // Measure bumps in the actual displaced silhouette perpendicular to the
    // radial slope. A peak needs two >10 cm drops to count as an irregularity.
    const ring = Array.from({ length: 64 }, (_, i) => {
      const angle = 2 * Math.PI * i / 64;
      const { base, surface } = measure(63 * Math.cos(angle), 63 * Math.sin(angle));
      return surface - base;
    });
    const breaks = ring.filter((y, i) => {
      const [a, b, c, d] = [-2, -1, 1, 2].map(j => ring[(i + j + ring.length) % ring.length]);
      return y > b && y > c && y - Math.min(a, b) > .10 && y - Math.min(c, d) > .10;
    }).length;
    assert.ok(breaks >= 8, `only ${breaks} rim irregularities`);
    const eye = measure(24.03875482, 25.071);
    assert.ok(eye.surface - eye.base < 1.3, 'eye-height pose clears the relief');
    assert.ok(rimVertices > 20);
    assert.ok(overlays >= 3);
    assert.equal(trailCount, 3);

    let accents = 0;
    root.traverse(mesh => {
      if (!mesh.isMesh) return;
      accents += triangles(mesh);
      assert.match(mesh.material.name, /^landmarks-ilhas\.(volcanic-rock|white|steam)$/);
      if (mesh.geometry.name === 'Piquinho clinker') {
        assert.equal(mesh.count, 33);
        for (let i = 0; i < mesh.count; i++) {
          const [x, y, z] = mesh.instanceMatrix.array.subarray(i * 16 + 12, i * 16 + 15);
          const { surface } = measure(x, z);
          assert.ok(Math.abs(y + root.position.y - surface) < 0.8);
        }
      }
    });
    const budget = baseline[2][0];
    assert.ok(budget - 1190 + accents + overlayTris <= budget * 1.05);
    t.diagnostic(`v10 crest ${fmt(before)} → ${fmt(after)} m ASL; ${breaks} rim irregularities; eye lift ${fmt(eye.surface - eye.base)} m`);
    t.diagnostic(`${overlays} overlays / ${overlayTris} triangles, ${rimVertices} shaded crater-rim vertices, ${trailCount} trail batches, ${accents} accent triangles`);
  } finally {
    for (const [key, { group, overlay, movedTrail, oldMaterial }] of groups) {
      plugin.onTileRemoved(key);
      if (overlay) assert.ok(!group.children.includes(overlay));
      if (movedTrail) assert.equal(movedTrail.material, oldMaterial);
    }
    plugin.dispose();
    if (root) disposeLandmark(root);
  }
});
