# W18 — Madeira and Azores landmarks

The module delivers 37 procedural landmarks in four island projection zones: 17 in Madeira
and 20 in the Azores. It includes all required sites, 50 building replacement IDs, a
standalone gallery and a worker-safe registry. [RESEARCH.md](RESEARCH.md) records dimension
sources, working estimates, materials and historical references.

- Building envelopes and courts follow the extracted polygons. Churches add portals,
  belfries and tiled roofs. Sets use independently surveyed offsets and terrain grades.
- The Funchal–Monte cableway follows local OSM way 25975745, with 11 tagged pylons and
  3,120.07 m of projected plan length. The 560 m height difference is a published reference.
- Copernicus samples support the Piquinho summit, Capelinhos cone, Ponta de São Lourenço
  lookout and the Criação Velha vineyard set. The marina uses the mapped quay wall and
  pontoon traces. Porto Moniz and Terra Nostra use the mapped water outlines.
- W10's geometry and material builders supply instancing, procedural terracotta and azulejo
  and night emissive lighting. Island variants add basalt, ochre, straw, ash, water and
  original nautical motifs. They read shared night and wetness uniform objects.

## Public API

```js
// registry.js — worker-safe
export const LANDMARKS;
export function replacementId(osmId); // string, with '' for unmatched IDs

// index.js — main thread
export { LANDMARKS };
export function createLandmark(id, ctx); // THREE.Group in the landmark's local frame
export function disposeLandmark(object); // void

// plugin.js — Wave 2 loader
export default { id: 'landmarks-ilhas', order: 70, init, selftest, dispose };
init(ctx);     // registers ctx.services['landmarks-ilhas']
selftest(ctx); // { ok, landmarks, samples, triangles }
dispose();     // releases the registered service
```

The registry extends the national schema with signed `osmIds`, `zone`, `groundM`,
`widthM`, `depthM` and `sourceRefs` (pairs of extract feature type and ID). `groundM`
is the surveyed base estimate. W26 places and rotates the model with the usual negative
`rotationDeg` convention. Use a zero Y origin for sea-reference entries and the streamed
ground for ground-reference entries. `heightM` describes the tested reference feature or
cross-section. Some model roots include lower stairways, varying grades or absolute offsets.

`ctx.THREE` supplies Three.js r170. Optional `ctx.settings.quality` accepts the project
presets and defaults to `high`. Texture resolution, cable subdivision, rock density, steam
layers, guard details, sails and vineyard detail scale at construction time. The caller
removes the root and releases its geometry, materials and textures through
`disposeLandmark(object)`. Unknown IDs throw `RangeError`.

## Run

```powershell
node --test test/landmarks-ilhas/
node server/server.mjs --tiles data/tiles-lisbon-flat
```

Open `http://localhost:8080/landmarks/ilhas/preview.html`. The gallery has a model and
quality selector, orbit controls, lighting toggle, exact 1.8 m scale figure and live model
triangle count. Append `?selftest=1` to render all 37 models and log `SELFTEST OK`.
Append `?tiles=1` to try the selected site's L0 terrain. The Lisbon slice exercises the
standalone fallback. A server with island tiles supplies a terrain mesh for the selection.
The importmap pins Three.js and OrbitControls to 0.170.0.

The survey outputs are checked in as plain modules. To regenerate from the local data:

```powershell
node client/landmarks/ilhas/survey.mjs 1 'Q1004331|Sé do Funchal'
node client/landmarks/ilhas/survey-cable.mjs
node client/landmarks/ilhas/generate-survey.mjs
```

The second command reads the raw PBF. The third uses the feature buckets and terrain store.
The same feature and terrain inputs reproduced both generated module hashes byte for byte.

## Validation

- Node 24.19.0 ran 41 W18 tests, including 148 model builds across the four presets. The
  combined run with W10 and both W26 suites passed **111 tests in 3.028 s** with zero skips.
  The tests exercise finite vertex data and transforms, shader uniform bindings, material
  and triangle budgets, documented height targets within 10%, and W26 registry placement.
- The geometry suite uses W10's CPU Three.js adapter. At ultra the largest set was Criação
  Velha with **65,232 triangles** and two materials. Porto Moniz had **35,633 triangles**
  and two materials. Maximum material count was four. Criação Velha's model construction
  took **5.26 ms** in the reported run, before GPU upload and draw.
- The OSM suite checked **102 distinct feature references**, including all replacement IDs.
  The largest anchor projection round-off was **0.060 mm**. The round-trip error of **1,580
  local outline vertices** reached **6.94 mm** after centimetre quantization.
- A simulated canvas run painted and disposed **64 procedural textures** and checked that
  basalt pixels were deterministic. Node syntax checks passed for all module scripts.
- W09 served 20 gallery files with HTTP 200 and 233,973 decoded bytes via local loopback.
  The requested Madeira tile returned HTTP 404 from the Lisbon-only slice.
- Live Three.js r170 WebGL, visual fidelity in the gallery, baked island tile rendering,
  actual GPU triangle counts and frame-rate budgets remain browser and integration checks.

## Placement decisions and limitations

- The OSM extract supplies the Criação Velha parcel and trail. The model reconstructs a
  representative currais grid inside that footprint. Individual partition positions,
  wall heights and gaps are estimates. The vineyard set preserves the nearby mapped mill
  for its separate model.
- The Cape model covers Casa do Sardinha, its lookout and the mapped quay within an enhanced
  terrain patch. The rest of the peninsula and the Sete Cidades and Lagoa do Fogo lake
  surfaces come from the streamed world.
- The Cabo Girão structure follows its platform polygon. The coarse terrain puts the
  landward deck at **530.37 m** in the model. The cultural archive cites approximately
  **580 m** at the real viewpoint. Retain the current attachment to the terrain grid until
  the dedicated cliff-top elevation can be corrected together with terrain and collision.
  Piquinho includes a documented narrow correction to its surveyed crest.
- Pylons, stationary cable cabins, Furnas steam and Horta mural graphics are procedural
  exterior representations. Source-verified heights and working estimates are distinguished
  in the research table. Sightlines, terrain seams and exterior stair placement merit the
  islands bake pass. Existing world collision remains footprint and terrain based.

## Integration requests

1. In W04's `loadDependencies` in `pipeline/bake/inputs.js`, import the regional
   worker-safe registries alongside the national registry. Preserve `osmIds` and build an
   exact signed-ID lookup. In `matchLandmark`, check the lookup by `building.id` and zone
   before the national name-and-distance matcher. Entries with an explicit replacement list
   should use the exact list. This prevents adjacent buildings and unnamed courtyards from
   receiving false replacement flags. Include the regional records in the existing place
   index output. Re-bake the island zones to populate `landmark` and `BF.LANDMARK`.
2. W26 already mounts this registry through `index.js`. Cached island tiles need the new
   bake or an equivalent exact-ID fallback in the L0 worker to hide generic duplicates.
   Preserve the large-set parents' anchor tile while their geometry is visible if distant
   endpoints need to remain visible outside that tile's L0 range.
3. If W26 sets shadow policy after construction, preserve the builder's opt-out for
   `mesh.userData.terrainSurface` and transparent geometry. This avoids self-shadowing on
   draped terrain patches and unnecessary shadow draws for glass and steam.

## Corrections to wave-1 registry

None. The 27 wave-1 entries project to mainland zone 0. There are no island entries to
correct.

## Enum requests

None.

## Wave 4 — Madeira and Azores tier 2

Wave 4 adds **97 entries**. They comprise 46 individual landmarks or sets,
26 Terceira impérios and 25 tile-local groups containing 55 Paul da Serra
turbines. The island gallery now offers 134 entries by island. The v2 survey adds
87 exact signed OSM building IDs, including 39 outlines in the two São Jorge
fajãs. The 37 previous entries are still in the same registry.

The catalogue covers the Funchal civic ensemble, CR7 waterfront, the high Madeiran
crest and viewpoint, the Ponta do Sol arch, Ribeira Brava and São Vicente churches,
Seixal shore, Porto Santo church square and mills, Sete Cidades lakes and Monte Palace,
Arnel, Ilhéu de Vila Franca, Mercado da Graça, Praia da Vitória, the Algar entrance,
Horta's café, Pico whaling and church façades, the São Jorge fajãs, Furna do Enxofre,
the Flores columns and falls, Corvo's parish core and caldera, and Vila do Porto's
historic nucleus. The 27 named or route-tagged império records resolve to 26 models,
including one mapped point alias of a named outline. Four other points use nearby
reviewed building outlines.

[RESEARCH.md](RESEARCH.md#wave-4--tier-2) records the source URLs, dates, plan and
material decisions, and the distinction between published dimensions and working
targets. Primary references include [Visit Madeira](https://visitmadeira.com/pt/),
the [Terceira heritage circuit](https://www.exploreterceiraisland.com/wp-content/uploads/2024/03/ESanto_Ter_webPT.pdf#page=1),
the [regional built-heritage inventory for Vila do Porto](https://www.iac-azores.org/arquivo/iac2018/projetos/IPIA/smaria/vilaporto/vila-porto.html),
the [Azores natural parks](https://parquesnaturais.azores.gov.pt/en/),
the [Azores Geopark inventory](https://www.azoresgeopark.com/geoparque_acores/geossitios.php?id_geositio=15&lang=EN)
and the [INEGI/APREN wind power inventory](https://e2p.inegi.up.pt/reports/parks/portugal_parques_eolicos_2022.pdf#page=48).

### Interfaces and operation

The existing `LANDMARKS`, `replacementId(osmId)`, `createLandmark(id, ctx)`
and `disposeLandmark(object)` cover both tiers. The generated registry remains
browser-worker safe. `createLandmark(id, ctx)` accepts optional
`ctx.settings.landmarkPreview === true` to include the sampled Caldeirão terrain
in the standalone gallery. The streamed game supplies its own caldera terrain.
`features(zone, bounds?, root?)` in `survey.mjs` accepts an optional directory
URL and continues to default to the Tier 1 extraction.

The survey reads the signed v2 feature outlines and uses the mapped approach to
choose a bearing. It samples the available L0 terrain and falls back to the
Copernicus store for missing tiles. It handles independent terrain grades for
multiple buildings or turbines and retains the original boundary vertices. The
two Sete Cidades surfaces share a level 0.10 m above the 259.50 m anchor. The
measured bridge deck is 264.50 m in the v2 in-memory bake. Guard geometry follows
that deck. Consecutive runs on the same input snapshot reproduced both generated
files byte for byte.

```powershell
node client/landmarks/ilhas/generate-wave4-survey.mjs
node --test test/landmarks-ilhas/
node --test test/landmarks-ilhas/bake-survey.mjs
node --test test/landmarks-ilhas/ test/landmarks/landmarks.test.js test/bake/ test/engine/
node server/server.mjs --port 0 --tiles data/tiles-v2
```

Open `/landmarks/ilhas/preview.html` on the reported local port. An `id` query
selects a landmark. `tiles=1` loads terrain under the selected anchor if present.
`selftest=1` builds and renders the whole gallery and prints `SELFTEST OK` on
completion. The gallery keeps the pinned r170 import map, day/night toggle,
four quality levels, 1.8 m figure and live triangle count.

### Validation

- Measured on 4 December 2026 in the afternoon, Lisbon time, on Windows with Node
  24.19.0. Other workspace jobs were active. The Wave 4 topology measurements
  use the gallery in the CPU geometry adapter at the named island locations.
  The four presets were exercised. Studio lighting and actual GPU frame times
  require a WebGL run.
- Before Wave 4 the local island suite passed 41 tests in 5.159 s. The expanded
  suite passed 139 in 9.027 s with zero skips, including 536 model builds and
  200 created and disposed procedural textures. The combined island, national,
  bake and engine run passed 239 tests in 16.158 s with zero skips.
- The Wave 4 survey test checked 230 distinct v2 features and 2,220 plan
  vertices and points. Maximum anchor round-off was 0.069 mm and maximum
  vertex/point round-trip error was 6.97 mm. The independent v2 scan accounted
  for all 55 turbine points and 27 matching Terceira império features.
- In the two-set profile, Fajã dos Cubres changed from 36 to 13 ultra candidate
  draws while retaining 1,749 triangles. The church stays distinct and house
  roofs and walls are batched by material. Caldeira de Santo Cristo uses 13
  candidate draws and 2,319 triangles in ultra. Rocha dos Bordões was the
  largest Wave 4 model at 12,960 triangles and two materials. The maximum
  material count across new entries was four.
- The real v2/Copernicus in-memory bake test processed the 33 L2 cells containing
  the new anchors, yielding 5,062 L0 tiles in 51.677 s. All 97 anchor tiles
  existed in that run. All 87 replacement IDs decoded with the exact
  landmark ID and the landmark flag. The on-disk v2 snapshot was refreshed
  during the work, increasing coverage from 52 to all 97 anchor tiles. The
  generated survey uses that refreshed snapshot.
- W09 served 12 gallery assets with HTTP 200 on an ephemeral loopback port.
  The HTML, CSS and JavaScript totalled 217,267 decoded bytes. WebGL shading,
  browser screenshots, distances at the runtime LOD thresholds and the
  national on-disk bake remain integration checks.

### Model measurements and controls

The table gives measured ultra topology per entry. Signed IDs in the
replacement column are used by W04. Source references include non-building
evidence. The letters identify buildings (b), areas (a), lines (l) and points
(p) in `data/features-v2`.

| ID | Triangles | Materials | Draws | Building replacement IDs | OSM source references |
| --- | ---: | ---: | ---: | --- | --- |
| `camara-municipal-do-funchal` | 1860 | 4 | 10 | -8635306 | b:-8635306 |
| `igreja-do-colegio-do-funchal` | 2234 | 4 | 12 | 166855654 | b:166855654, p:4322888445 |
| `igreja-do-socorro` | 1466 | 4 | 10 | 167240961 | b:167240961 |
| `museu-cr7` | 9408 | 4 | 6 | -7973588 | b:-7973588, p:2791668683 |
| `estatua-cristiano-ronaldo` | 488 | 2 | 5 | — | p:3242569863 |
| `pico-ruivo` | 1746 | 3 | 5 | — | p:1832777814, a:346774709, p:6253643915, l:174667098 |
| `casa-de-abrigo-do-pico-ruivo` | 215 | 4 | 4 | 214474307 | b:214474307 |
| `eira-do-serrado` | 312 | 2 | 2 | — | p:4764637164, l:358989559 |
| `cais-da-ponta-do-sol` | 932 | 3 | 4 | — | p:3458357191, l:138184086, l:373280720, l:373280722, l:370382847 |
| `igreja-de-sao-bento-ribeira-brava` | 2441 | 4 | 13 | 128732567 | b:128732567 |
| `capelinha-do-calhau` | 794 | 4 | 7 | 1574427512 | b:1574427512 |
| `seixal-praia-do-porto` | 2700 | 2 | 2 | — | a:130906202, p:979713755, p:3792970158 |
| `pocas-das-lesmas` | 11668 | 2 | 4 | — | a:-19727012, l:1517822020 |
| `veu-da-noiva` | 396 | 1 | 2 | — | p:983175006 |
| `ilheus-da-ribeira-da-janela` | 1176 | 1 | 5 | — | p:979659443 |
| `vila-baleira-igreja-e-largo` | 2824 | 4 | 11 | 668358633 | b:668358633, a:1216898932, a:1431693330, a:1431693329, l:1443020982 |
| `casa-colombo` | 297 | 4 | 4 | 669489192 | b:669489192, p:1361260852 |
| `moinhos-da-portela` | 1272 | 3 | 6 | — | p:1563396602, p:1563396484, p:1563396499 |
| `lagoas-das-sete-cidades` | 702 | 3 | 3 | — | l:33462198, a:-15927834, a:-15927833 |
| `igreja-de-sao-nicolau` | 1175 | 4 | 9 | 168608089 | b:168608089 |
| `hotel-monte-palace-sete-cidades` | 7417 | 3 | 4 | 95965888 | b:95965888 |
| `farol-do-arnel` | 497 | 4 | 8 | 599872568 | b:599872568, p:598921455 |
| `ilheu-de-vila-franca` | 770 | 3 | 4 | — | p:12207153675, a:1369369911, a:1369369914, a:1369369915, a:1319026106, p:6254284188 |
| `mercado-da-graca` | 5726 | 4 | 5 | 125959638 | b:125959638 |
| `algar-do-carvao` | 1173 | 4 | 6 | 449686822 | b:449686822, p:512538639, p:10586474753, l:449686819 |
| `pacos-do-concelho-praia-da-vitoria` | 1414 | 4 | 9 | 195871889 | b:195871889, a:169321156, l:1209768763 |
| `igreja-matriz-praia-da-vitoria` | 2238 | 4 | 12 | 1209745539 | b:1209745539 |
| `palacio-dos-capitaes-generais` | 2002 | 4 | 10 | -9495969 | b:-9495969 |
| `misericordia-de-angra` | 2290 | 4 | 11 | 864657082 | b:864657082 |
| `peter-cafe-sport` | 1021 | 4 | 8 | 618509639, 667562977 | b:618509639, p:1436642446, b:667562977 |
| `igreja-de-santa-maria-madalena` | 2139 | 4 | 10 | 171456479 | b:171456479 |
| `museu-dos-baleeiros` | 1816 | 4 | 11 | 658249823, 1546987593, 1546987594 | b:658249823, p:5700270625, b:1546987593, b:1546987594 |
| `faja-dos-cubres` | 1749 | 4 | 13 | 482014184, 482014179, 1080796539, 1080796540, 482014182, 1080796542, 1080796541, 1080796538, 1080796543, 482014192, 1075223462, 482014191, 1075223463, 482014174 | b:482014184, p:615076547, b:482014179, b:1080796539, b:1080796540, b:482014182, b:1080796542, b:1080796541, b:1080796538, b:1080796543, b:482014192, b:1075223462, b:482014191, b:1075223463, b:482014174, l:695498087 |
| `faja-da-caldeira-de-santo-cristo` | 2319 | 4 | 13 | 531951091, 531951102, 531951098, 531951101, 531951081, 531951094, 550868320, 531951099, 531951103, 531951100, 531951082, 550868319, 531955372, 531951097, 531951092, 531951086, 550868317, 531951095, 531951087, 531951089, 550868315, 550868316, 550868314, 550868312, 550868313 | b:531951091, p:615076704, a:-7277731, b:531951102, b:531951098, b:531951101, b:531951081, b:531951094, b:550868320, b:531951099, b:531951103, b:531951100, b:531951082, b:550868319, b:531955372, b:531951097, b:531951092, b:531951086, b:550868317, b:531951095, b:531951087, b:531951089, b:550868315, b:550868316, b:550868314, b:550868312, b:550868313 |
| `furna-do-enxofre` | 3020 | 3 | 7 | 73565318 | p:871969848, b:73565318, l:1075828988 |
| `igreja-matriz-santa-cruz-graciosa` | 1594 | 4 | 10 | 332509628 | b:332509628 |
| `rocha-dos-bordoes` | 12960 | 2 | 2 | — | p:14081430001 |
| `poco-da-ribeira-do-ferreiro` | 3606 | 2 | 11 | — | a:275541001, p:5662036506, p:6672759251, p:6680716046, p:6680716135, p:6680716140, p:6680716154, p:6680716219, p:6680716220, p:6680716223 |
| `poco-do-bacalhau` | 396 | 1 | 2 | — | p:2173931238, a:378126448 |
| `vila-do-corvo-matriz` | 1332 | 4 | 10 | 173773361 | b:173773361 |
| `moinhos-do-corvo` | 1368 | 3 | 6 | — | p:3615285493, p:3614793565, p:3615285494 |
| `caldeirao-do-corvo` | 3817 | 2 | 3 | — | a:-5305819, a:173773483 |
| `vila-do-porto-matriz` | 1596 | 4 | 10 | 204774942 | b:204774942 |
| `convento-de-sao-francisco-vila-do-porto` | 1298 | 4 | 8 | -12941312 | b:-12941312, p:4272300791 |
| `forte-de-sao-bras-santa-maria` | 704 | 4 | 7 | 195005185 | p:6254284114, l:944588599, b:195005185, p:8841822560 |
| `farol-de-goncalo-velho` | 434 | 4 | 8 | 195005094 | b:195005094 |
| `imperio-da-freguesia-da-ladeira-grande-terceira-202522409` | 2254 | 4 | 12 | 202522409 | b:202522409 |
| `imperio-do-terreiro-de-sao-bartolomeu-terceira-649155734` | 2254 | 4 | 12 | 649155734 | b:649155734 |
| `imperio-dos-remedios-terceira-671153729` | 2254 | 4 | 12 | 671153729 | b:671153729, p:3679435884 |
| `imperio-do-porto-martins-terceira-688731275` | 2259 | 4 | 12 | 688731275 | b:688731275 |
| `imperio-do-espirito-santo-do-lameirinho-terceira-693515510` | 2272 | 4 | 12 | 693515510 | b:693515510 |
| `imperio-do-cantinho-terceira-699927364` | 2254 | 4 | 12 | 699927364 | b:699927364 |
| `imperio-de-santa-barbara-terceira-699940534` | 2272 | 4 | 12 | 699940534 | b:699940534 |
| `imperio-da-caridade-terceira-763262395` | 2259 | 4 | 12 | 763262395 | b:763262395 |
| `imperio-dos-inocentes-da-guarita-terceira-769365762` | 2259 | 4 | 12 | 769365762 | b:769365762 |
| `imperio-do-espirito-santo-dos-altares-terceira-792588933` | 2254 | 4 | 12 | 792588933 | b:792588933 |
| `imperio-do-espirito-santo-do-outeiro-terceira-864090228` | 2254 | 4 | 12 | 864090228 | b:864090228 |
| `imperio-do-espirito-santo-terceira-1086460225` | 2254 | 4 | 12 | 1086460225 | b:1086460225 |
| `imperio-do-parada-terceira-1087406993` | 2254 | 4 | 12 | 1087406993 | b:1087406993 |
| `imperio-de-santo-amaro-terceira-2385379036` | 2254 | 4 | 12 | — | p:2385379036 |
| `imperio-do-meio-da-rua-terceira-2386873535` | 2254 | 4 | 12 | — | p:2386873535 |
| `imperio-da-serra-terceira-1084487880` | 2262 | 4 | 12 | 1084487880 | b:1084487880, p:2386883562 |
| `imperio-das-merces-terceira-2386895937` | 2254 | 4 | 12 | — | p:2386895937 |
| `imperio-da-ribeira-do-testo-terceira-2386903190` | 2254 | 4 | 12 | — | p:2386903190 |
| `imperio-do-porto-judeu-de-baixo-terceira-2386906049` | 2254 | 4 | 12 | — | p:2386906049 |
| `imperio-do-galinho-terceira-2386906366` | 2254 | 4 | 12 | — | p:2386906366 |
| `imperio-de-sao-sebastiao-terceira-922939705` | 2254 | 4 | 12 | 922939705 | b:922939705, p:2386910980 |
| `imperio-da-ribeira-seca-terceira-833230536` | 2254 | 4 | 12 | 833230536 | b:833230536, p:2386917146 |
| `imperio-da-fonte-bastardo-terceira-2386919700` | 2254 | 4 | 12 | — | p:2386919700 |
| `imperio-do-cabo-da-praia-terceira-2386923327` | 2254 | 4 | 12 | — | p:2386923327 |
| `imperio-das-tronqueiras-terceira-2386926255` | 2254 | 4 | 12 | — | p:2386926255 |
| `imperio-dos-regatos-terceira-853386102` | 2254 | 4 | 12 | 853386102 | b:853386102, p:6819973385 |
| `paul-da-serra-1798143791` | 828 | 2 | 5 | — | p:1798143791, p:1798143797, p:1798143801 |
| `paul-da-serra-1798143826` | 1656 | 2 | 5 | — | p:1798143826, p:1798143833, p:1798143840, p:1798143846, p:1798143850, p:1798143851 |
| `paul-da-serra-1798143852` | 828 | 2 | 5 | — | p:1798143852, p:1798143853, p:1798143878 |
| `paul-da-serra-1798143854` | 828 | 2 | 5 | — | p:1798143854, p:1798143870, p:1798143873 |
| `paul-da-serra-1798143877` | 552 | 2 | 5 | — | p:1798143877, p:3500162201 |
| `paul-da-serra-1798143879` | 1656 | 2 | 5 | — | p:1798143879, p:1798143880, p:1798143881, p:1798143882, p:1798143883, p:3500162230 |
| `paul-da-serra-1798143884` | 276 | 2 | 5 | — | p:1798143884 |
| `paul-da-serra-2343842203` | 552 | 2 | 5 | — | p:2343842203, p:2343842204 |
| `paul-da-serra-3500147747` | 276 | 2 | 5 | — | p:3500147747 |
| `paul-da-serra-3500147748` | 828 | 2 | 5 | — | p:3500147748, p:3500147752, p:3500147753 |
| `paul-da-serra-3500147749` | 552 | 2 | 5 | — | p:3500147749, p:3500147750 |
| `paul-da-serra-3500162059` | 828 | 2 | 5 | — | p:3500162059, p:3500162082, p:3500162245 |
| `paul-da-serra-3500162071` | 552 | 2 | 5 | — | p:3500162071, p:3500162195 |
| `paul-da-serra-3500162199` | 552 | 2 | 5 | — | p:3500162199, p:3500162243 |
| `paul-da-serra-3500162200` | 552 | 2 | 5 | — | p:3500162200, p:3500162286 |
| `paul-da-serra-3500162219` | 276 | 2 | 5 | — | p:3500162219 |
| `paul-da-serra-3500162225` | 276 | 2 | 5 | — | p:3500162225 |
| `paul-da-serra-3500167816` | 552 | 2 | 5 | — | p:3500167816, p:3500167877 |
| `paul-da-serra-3500167823` | 552 | 2 | 5 | — | p:3500167823, p:3500167875 |
| `paul-da-serra-3500167837` | 828 | 2 | 5 | — | p:3500167837, p:3500167839, p:3500167884 |
| `paul-da-serra-6266391064` | 276 | 2 | 5 | — | p:6266391064 |
| `paul-da-serra-8915869259` | 276 | 2 | 5 | — | p:8915869259 |
| `paul-da-serra-8915869260` | 276 | 2 | 5 | — | p:8915869260 |
| `paul-da-serra-8915869261` | 276 | 2 | 5 | — | p:8915869261 |
| `paul-da-serra-8915869262` | 276 | 2 | 5 | — | p:8915869262 |

### Placement decisions and limits

- Working dimensions are explicitly marked in the research table. Point-only
  impérios, windmills and sea stacks have inferred outlines or approach
  bearings. Their mapped point locations are exact at extract precision.
  The OSM-only scope gives 26 Terceira models. The official trail records
  additional impérios beyond the map coverage.
- The high material reuse keeps coloured render, basalt and tiles legible at
  the documented budgets. Decorative paint and glass use a procedural
  interpretation, and the CR7 monument is an original stylised figure.
  The turbine rotors are static with deterministic blade pitch in the model
  frame. Inferred hub heights and façade colours require site survey for
  precision.
- The craters and coastal relief use streamed terrain. The
  gallery includes a sampled Caldeirão backdrop. Short local correction meshes
  represent the verified crests at Pico Ruivo and Ilhéu de Vila Franca. The game
  collision height comes from the existing terrain grid. Vertical differences
  at Eira do Serrado and the Arnel approach remain visible in the terrain data.
- The Algar representation follows the mapped legacy entrance. The Furna
  shaft includes stairs but the tile surface still controls visibility and
  collision outside its mouth. Waterfall sheets, beach foam and lake colours
  are fixed procedural accents over the v2 terrain and water.
- The São Jorge sets replace only the 39 reviewed roofs and walls. Other
  houses, lagoons, paths and larger terrain surfaces use the normal bake.
  The stand-alone hill or cliff scenes inherit the existing camera and
  gallery controls.

### Corrections to wave-1 registry

None. The 27 national entries are in mainland zone 0.

### Integration requests

1. Re-bake the island zones from the v2 extraction with the amended registry
   to publish the tested anchor tiles, exact IDs and place entries. Use a
   fresh destination or force the island cells so old receipts cannot skip
   registry changes. Reload the server's search index after publication.
2. Bake one level near 259.50 m for the connected Sete Cidades lake relations
   `-15927834` and `-15927833`. The updated v2 bake still gives Lagoa Azul
   fragments levels from 259.50 to 313.11 m because the fragment boundary samples
   include the crater slopes. Some of those streamed surfaces can obscure the
   landmark's flat water. Keep distinct lake colours in the standard water
   material at outer LODs and retain extended coastal accents outside their
   anchor's immediate tile where practical.
3. Reconcile cliff crest and access elevations when the refined terrain is
   available. Check the Eira platform, Arnel base, Ilhéu rim and the entrance
   paths. Regenerate the survey against the final terrain and reassess the
   local visual corrections before deployment. Review W35 point windmills
   against the surveyed Portela and Corvo source IDs to avoid duplicate props.

### Enum requests

None.
## Wave 7

The island register grows from 134 to 146 entries. The gallery groups the 12
additional sites under **Wave 7 landmarks**. [Inventory and sources](RESEARCH.md#wave-7)

`LANDMARKS`, `replacementId(osmId)`, `createLandmark(id, ctx)` and
`disposeLandmark(object)` retain the existing interfaces. The generated
`wave7-survey.js` exports `entries` and `layouts`, with exact OSM
`sourceRefs`, signed replacement building `osmIds`, modelled `lineIds`,
`groundM` and `rebakeCells`. The bridge layout records the sampled v4 road
axis elevation relative to its anchor. Terrain samples use v4 for placement,
with a v3 bare-ground reference in every survey part. Each of the 12 entries
has a v4 L0 anchor tile.

```powershell
node client/landmarks/sul/wave7-survey.mjs --write
node --test client/landmarks/sul/wave7.test.js
node client/landmarks/ilhas/wave7-sete-cidades.mjs
```

In the game server, use `/landmarks/ilhas/preview.html` with
`?id=carros-de-cesto-do-monte` for direct selection, `?tiles=1` for the
anchor terrain or `?selftest=1` to render the full gallery. The v4 views below use High, time
scale 0, date 2026-06-21, local time 15:00 and 67° FOV. In manual mode use
`__game.teleport(lat, lon)`, step until L0 is ready, then set the player to
fly and position it at the tabulated model-local `u, v` with absolute
`player.h = h`. The East/North transform and setup are in the
[southern notes](../sul/NOTES.md#wave-7). Aim towards the model anchor at
mid-height of the principal object. At Caldeira Velha, use the same height
and pan down the trail towards the lower pool.

| Landmark | Teleport `lat, lon` | Fly camera `u, v, h` | `rotationDeg` | Triangles Low / Medium / High / Ultra |
| --- | --- | --- | ---: | --- |
| Carros de Cesto do Monte | `32.67543094, -16.90259558` | 0, 10, 572 | 80 | 1,116 / 1,116 / 1,692 / 1,692 |
| Levada das 25 Fontes — Lagoa | `32.76564398, -17.12513144` | 0, 40, 1078 | 48 | 1,064 / 1,064 / 1,992 / 1,992 |
| Miradouro do Guindaste | `32.79425233, -16.84936152` | 0, 29, 59 | −17 | 408 / 528 / 528 / 528 |
| Miradouro dos Balcões | `32.74158973, -16.89031941` | 0, 26, 854 | −32 | 424 / 556 / 556 / 556 |
| Caldeira Velha | `37.78157584, -25.49956994` | 0, 39, 391 | 130 | 370 / 390 / 570 / 570 |
| Ilhéus dos Mosteiros | `37.88935260, -25.83097907` | 0, 400, 99 | −112 | 1,440 / 1,440 / 2,720 / 2,720 |
| Ponta da Ferraria — Piscina Natural | `37.85828250, -25.85232777` | 0, 93, 26 | −126 | 936 / 936 / 1,368 / 1,368 |
| Caldeira do Faial — Miradouro e Túnel | `38.58069353, -28.70656461` | 0, 43, 921 | −35 | 528 / 1,716 / 1,972 / 1,972 |
| Ponte dos Oito Arcos | `37.82331280, -25.52189232` | 0, 122, 49 | 162 | 2,220 / 2,220 / 4,012 / 4,012 |
| Igreja de São Miguel Arcanjo | `37.71592972, -25.43627238` | 0, 73, 55 | 56 | 1,084 / 1,084 / 1,468 / 1,468 |
| Farol da Ribeirinha — Ruínas | `38.59564248, -28.60281358` | 0, 60, 153 | 44 | 384 / 384 / 416 / 416 |
| Farol do Ilhéu de Cima | `33.05468395, -16.27915334` | 0, 71, 110 | 59 | 874 / 874 / 906 / 906 |

The headless geometry counts include instances and the preview-only terrain
patch at Caldeira do Faial. Before this round the same sites had zero bespoke
geometry. The survey resolved 31 OSM references and 279 vertices with a maximum
round-trip error of 0.00661 m. The combined Wave 7 suite passed 27 of 27
tests on Node 24.19.0. All six island replacement buildings passed the
v3-input in-memory bake at L0 with the correct PTT1 landmark flag and ID.
The selective regression run passed all 138 earlier-layout tests that can
run without the two-tier registry assumption.

### Sete Cidades

The v4 audit found 35 fragments across 30 distinct L0 tiles, all within
0.005 m of 259.50 m. Lagoa Azul relation `-15927834` has 26 fragments at
259.49531–259.50497 m. Lagoa Verde relation `-15927833` has nine at
259.49774–259.50442 m. The small spread is the decoded per-tile quantisation.
The former 313 m fragments are absent. Ground emitted 369 blue-lake triangles
and 111 green-lake triangles. Every surface vertex matched its fragment's
decoded elevation within 0.00005 m. The audit prints the tile list and flags
fragments more than 0.02 m from the expected datum.

### Integration requests

- Republish the place index and these replacement cells with the next bake.

  | Landmark | L2 cell `zone/bx/by` | Replacement IDs |
  | --- | --- | --- |
  | Igreja de São Miguel Arcanjo | `4/-1/2` | building 172088962 |
  | Farol da Ribeirinha | `3/-7/-1` | building 682314593 |
  | Farol do Ilhéu de Cima | `1/5/2` | buildings 1244587284, 194852065, 1244587281, 1244587282 |
  | Ponte dos Oito Arcos | `4/-2/3` | line 51301544 |
  | Miradouro do Guindaste | `1/-1/-1` | lines 1222604387, 1222604388 |

- Keep the usable carriageway at Oito Arcos. Suppress the generic bridge deck
  shell, parapets and piers while the custom masonry is mounted. The generic
  paths over Guindaste's two glass fingers also need masking so the glass can
  reveal the space below. The new `lineIds` provide exact controls for the
  bake. A v4 runtime mask still needs wiring in Ground and Engine.
- Verify the pool and waterfall merge into the terrain at Caldeira Velha,
  25 Fontes and Ferraria. The tunnel at Caldeira do Faial has visible openings.
  The streamed terrain needs a cutout before it can support traversal.
- Confirm the Ilhéu de Cima topography. The v4 tower datum is 87.09 m and v3
  open ground is 87.12 m. AMN publishes 124 m altitude at this site and the
  local survey marker records 124.353 m. The tower itself uses the published
  15 m height. The model follows the baked surface until the terrain is revised.
  [Autoridade Marítima Nacional](https://www.amn.pt/DF/Paginas/FaroldoIlheudeCima.aspx)
- `test/landmarks-ilhas/index.js` enumerates the expanded game registry against
  the two earlier layout maps. Extend the fixture to cover Wave 7 or filter the
  old test to the old layouts. The owned Wave 7 suite exercises the additions.
  Run browser screenshots and the two gallery self-tests on the integration
  host. Windows denied the isolated QA launch's process discovery in this session.

### Enum requests

None.

## Wave 7 (W70)

The regional suite covers all 146 registered sites in all four presets. It
applies the pitch of extruded shells in the headless measurements and retains
the ±10% height and four-material checks. The Monte sledges follow the
museum specimen, and the Ribeirinha reference uses the active beacon measured
from its footing. Ilhéu de Cima retains its 15 m tower with four shared
materials, including terracotta for the roof and cap and glazing for the
windows and lantern. Caldeira do Faial now uses the explicit preview setting
to add its terrain patch, with a regression check at every preset.

| Landmark | Reference (m) | Measured at Low through Ultra (m) |
| --- | ---: | ---: |
| Monte | 0.756 | 0.754 |
| Guindaste | 3.0 | 3.026 |
| Balcões | 1.2 | 1.216 |
| Ferraria | 3.0 | 2.894 |
| Caldeira do Faial | 2.9 | 2.880 at each portal |
| Oito Arcos | 9.75 | 9.756 |
| São Miguel Arcanjo | 21 | 20.820 |
| Ribeirinha | 5 | 5.000 |
| Ilhéu de Cima | 15 | 15.010 |

[Sources and measurement definitions](RESEARCH.md#wave-7-height-references)
identify the field estimates. In Low, Caldeira do Faial's gallery build now
has 816 triangles, up from 528, with 288 for the preview terrain. At higher
presets the same patch is gallery-only. The Ilhéu de Cima palette went from
seven materials to four at all presets, with 874 / 874 / 906 / 906 triangles.

On Windows with Node 24.19.0, the combined command passed 275 tests in 24.143 s.
It includes W67's feature survey regeneration check. All 24 southern and
island anchors decoded at L0 from each of `tiles-v3` and `tiles-v4`.
The [repository run](../sul/NOTES.md#wave-7-w70) passed 1,453 tests with
one skip and zero failures in 304.349 s.

```powershell
node --test test/landmarks-sul/ test/landmarks-ilhas/ client/landmarks/sul/wave7.test.js
```

### Integration requests

The regional fixture request above is complete. WebGL review remains open.
Use the Wave 7 camera rows for Monte, Ribeirinha, Caldeira do Faial and
Ilhéu de Cima on 21 June 2026 at 15:00, High, time scale 0 and 67° FOV.
At Caldeira do Faial, compare Low in the standalone gallery with the streamed
view and check both tunnel entrances at their respective grades.

### Enum requests

None.
## Wave 8

The island registry has 158 entries, including six new sites in Madeira and
six in the Azores. The gallery groups them under **Wave 8 landmarks**. The
Funchal landmarks include Fortaleza do Pico, São Pedro, Quinta Vigia and
Reid's Palace. The São Salvador church in Santa Cruz and the São Jorge
parish church also have new models. The Azores add the Sant'Ana palace,
São José, Esperança and São Pedro in Ponta Delgada, and the Santa Cruz fort
and São Salvador church in Horta. [Dimensions and sources](RESEARCH.md#wave-8)

`LANDMARKS`, `replacementId(osmId)`, `createLandmark(id, ctx)` and
`disposeLandmark(object)` keep their signatures. `wave8-survey.js`
supplies `entries` and `layouts`, with projected profiles, OSM references,
surveyed ground and exact replacement IDs. Existing roofs and walls use
their mapped contours and courtyard holes. Kaolin-white render, volcanic stone
trim and terracotta are shared across the church palettes. Civic landmarks
use traced wings, repeated window bays and regional façade colours. The
two forts preserve open courtyards and follow the terrain at their bases.

Regenerate both surveys with
`node client/landmarks/sul/wave8-survey.mjs --write`. Omit `--write` to
print them. The 12 new models were exercised at every preset. At Ultra,
Fortaleza do Pico uses 360 triangles, Reid's Palace uses 14,249 and the
Esperança ensemble uses 2,587. Each model uses up to four materials.
The 13.00 m highest point of the Pico model matches its OSM height.
Other height references are working estimates. All 16 exact island
replacement IDs matched the baker, and all 12 anchors decode from
both tiles-v5 and tiles-v6. The in-memory v4-input bake verified all 16
island replacements at both L0 and L1 after encode and decode.

The [regional run](../sul/NOTES.md#wave-8) passed 304 tests in 62.964 s on
Node 24.19.0. The full workspace run passed 1,520, skipped one and failed
the old 547-entry placement fixture. The Windows process-discovery block
prevented WebGL QA. The island gallery accepts
`/landmarks/ilhas/preview.html?id=fortaleza-do-pico&selftest=1`.

### Browser views

Use the same manual-mode and weather setup as the southern camera table.
Set the date to 2026-06-21 and the local clock to 15:00 after teleporting,
since Madeira and the Azores use different time zones. Select High,
time scale 0 and 67° FOV. Use the projected camera coordinates and absolute
height with `player.mode = 'fly'` after the anchor tiles load.

| Landmark | Zone | Teleport `lat, lon` | Fly camera `lat, lon` | `h` | `yaw` | `pitch` |
| --- | ---: | --- | --- | ---: | ---: | ---: |
| Fortaleza do Pico | 1 | 32.65087565, -16.91639265 | 32.64998597, -16.91578395 | 139 | 0.52360 | -0.23256 |
| Palácio de Sant'Ana | 4 | 37.74798284, -25.67187570 | 37.74738360, -25.67162807 | 83 | 0.31416 | -0.22471 |
| Forte de Santa Cruz da Horta | 3 | 38.53161705, -28.62638644 | 38.53126937, -28.62514410 | 31 | 1.22173 | -0.15526 |

### Integration requests

- Republish the place index and these five L2 cells. Sixteen records
  acquire exact replacement IDs. The engine can still decode earlier tiles.

  | L2 cell `zone/bx/by` | Signed replacement IDs |
  | --- | --- |
  | `1/-2/-3` | 146247418, 342006164, 324051716, 521953918, 110021264 |
  | `1/0/-3` | 23599398 |
  | `1/-2/-1` | 136098396 |
  | `3/-7/-2` | 585982458, 204815279 |
  | `4/-3/2` | 125961563, 173064532, 1211918881, -2748201, 1211768056, 1212038299, 125965051 |

- Check the sloping retaining walls at Pico and the arched street frontage
  and wings of Esperança in the integrated model. Check the placement of
  façades against the adjacent coastal street and hotel terrain tiles.

### Enum requests

None.

## Wave 30 (W204)

Defects 133 and 134. The island landmark plugin streams the detailed Pico
currais in L0 vineyard tiles. The mesh follows the local parcel bearings
and uses shared, displaced boundaries. Tapered dry-stone sections carry
uneven crests, metric courses and narrow openings. Low vine rows retain
bare shoots in December. Scrub mounds and muted green ground pick out
abandoned plots. The lajido material follows the live terrain geometry and
borrows its position and index buffers. The same planner and finishes build
the standalone Criação Velha landmark in its surveyed footprint.

Furnas now has six animated grey-brown pools and seven steam sources,
including the dry vent. Batched sinter collars grade from ochre at the
rim to grey beyond it. The L0 tile hook samples ground at the survey
positions and seats the solid rims, pooled water, crust and plumes there.
On v10 the largest source height adjustment was 3.47 m. One transparent
draw advances and expands the billboards, curves the ascent with the shared
wind, dissolves the puffs and fades them out with distance. Local civil
time, seasonal temperature and wetness/fog proxies strengthen cold, humid
morning steam. The effect uses the simulation clock and has no weather
simulation or persistence of its own.

```js
build(tile, opts = {}) // { meshes?, data?: { pico: { side, mask } } }
furnasSteamLOD(distance, quality = 'high') // { layers, fade }
furnasSteamStrength(date, { wetness = 0, fog = 0, humidity } = {}) // density multiplier
picoLeafCover(date) // 0..1, Atlantic/Azores civil date
```

The worker and main thread use the existing island landmark plugin ID.
No new tile fields, textures on disk or server changes are needed.
Vineyard outlines use the existing baked vineyard mask and clearance
rules. Individual walls and mineral deposits are procedural.

### Measurements

The High v10 replay uses the supplied camera at Criação Velha
(`pico-criacao-velha-40`, 10 September at 12:00). The camera tile
has 1,491 plots, 25.0% left to scrub. The plot sides have a median of
8.31 m and a range of 4.38–13.88 m. The existing straight strips used
12,576 wall triangles on that tile. The new dry-stone mesh uses 31,940.
The 16:9 / 67° CPU frustum replay found 10 L0 wall draws (210,568
triangles), 10 plant draws (167,968 triangles) and 11 lajido draws before
terrain occlusion. Coarser strips, shadow passes and the rest of the
scene are outside these counts. A real v10 tile extension replay
transferred two meshes and a 32,768-byte mask with 4,063,396 bytes
of buffers in total.

The reported timing uses 21 alternating pairs of 16 builds in one process
after a warm-up, under desktop load. The baseline uses the Pico L0 field path in `d1db67c`.
The candidate includes planning, ground-mask packing and all new meshes.

| Work on camera tile | Wall p50 / p95 | Thread CPU p50 / p95 |
|---|---:|---:|
| Old strips | 3.692 / 6.514 ms | 3.875 / 4.875 ms |
| Detailed Pico fields | 18.255 / 21.586 ms | 17.563 / 18.625 ms |
| Paired ratio | 4.983 / 5.892 | 4.806 / 6.319 |

At `furnas-caldeiras-30`, High uses 35 billboards, 70 triangles and
one steam draw. High uses 49 billboards at short range and 35 at 300 m.
Ultra allocates a maximum of 56 billboards. The settled CPU render callback
took about 0.001 / 0.002 ms wall p50 / p95 per frame in 31 batches of
600 callbacks. The thread CPU samples were below timer resolution.
The scene's GPU frame cost and appearance are pending the integrated
capture. Native ANGLE on the RTX 5080 linked the six isolated GLSL
fixtures in 18–87 ms each, with steam at 18 ms. The five standard-material
fixtures include the Sky patch. The Node tests cover the
streamed seating, billboard draw range, humidity response and shader hooks.

```powershell
node --test --test-concurrency=1 'test/props/*.test.js' test/landmarks-ilhas/index.js test/landmarks-ilhas/furnas.test.js 'test/landmarks/*.test.js'
node client/landmarks/ilhas/measure-volcanic.mjs data/tiles-v10 d1db67c
node client/landmarks/ilhas/shader-smoke.mjs
```

The targeted Node 24.19.0 suite passed all 297 tests in 41.43 s. The three
Pico checks, including the final mapped-boundary regression, also passed
in a focused run. All W204 checks passed in the full serial run.

```powershell
node --test --test-concurrency=1 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

The full run took 989.62 s and recorded 2,402 passes, 2 skips and
10 failures outside W204. Four waterfront performance cases and their
parent failed the paired budget. Three Landscape entry points failed
on `COVER is not defined` in `client/landscape/terrain-detail.js`.
The urban worker benchmarks for infill and the pool had mainland payload
mismatches in their instance arrays. The explicit test list avoids the
national data scan that stalled default test discovery before any tests ran.

### Integration requests

Replay the three poses in [wave30-azores-volcanic.json](../../../tools/qa/cameras/wave30-azores-volcanic.json)
at High. Inspect Pico both at 40 m and eye height and repeat the eye pose
on 10 December at 12:00 for bare vines and persistent scrub. For stronger
Furnas steam, repeat the Furnas pose on 21 January at 07:30 in
`atlantic_front` after the standard weather warm-up. To check village
visibility use `lat: 37.77280, lon: -25.30740, eye: 8, yaw: -1.53,
pitch: -0.02` with that date and weather, approximately 300 m from the
vent group. Verify the atmosphere and record the incremental GPU cost at
the two named camera poses. Steam remains render-only and follows the
landmark's streamed L0 lifetime.

Sources for the geothermal field and continuously boiling water are the
[Azores landscape inventory](https://ot.azores.gov.pt/up/22) and
[Azores Natural Parks](https://parquesnaturais.azores.gov.pt/en/parques/9/areasprotegidas/123).

### Enum requests

None.

## Wave 30 (W221)

Defect 158. The Matriz de São Sebastião now presents its west front
to Largo da Matriz in the original registry frame. Its pale limestone
portal uses three raised archivolts, twisted shafts and shield reliefs.
The side entrances, rose, tiled aisles and lower chancel are separate
features. The four-faced clock is in the current square south tower.
The municipal record identifies the north-east tower as an earlier
structure demolished in 1723.

The Sé de Angra has one clock in its central frontispiece, a twin-bell
cote, two in-footprint bell towers and octagonal glazed caps. Three
open spans give a 3.65 m view into the galilee. The stepped ground
course leads to the portico and the back wall. The long nave, aisles
and lower rear annex follow the mapped ring.

The Igreja do Monte has a curved pediment, a central portal, window
and niche, two capped towers and one clock on the eastern tower.
Its paved adro and stair share their upper joint. Near geometry
has 68 risers and two landings. Middle uses a graded prism with
landings and parapets. Far keeps a lower-cost solid stair profile.
[Source evidence and working dimensions](RESEARCH.md#wave-30-w221-church-exteriors)

### Interfaces

`createLandmark(id, ctx, tier?) → THREE.Object3D` returns a
`THREE.LOD` root for the three W221 sites. A tier of 0, 1 or 2
returns a group containing just that tier. Both entry paths use
the registry's local axes. The caller sets the root position
and yaw. With a finite `ctx.groundZ`, the level groups apply
`anchorM - ctx.groundZ` so the offline survey retains its
absolute datum in the streamed world. All other ids use their
existing quality mesh path. The current materials and
`disposeLandmark(object)` support both entry paths.

High switches at 200/600 m for the Matriz and the Sé, and at
180/520 m for Monte. Low, Medium and Ultra scale those distances
by 0.60, 0.80 and 1.10. The return thresholds have 10% hysteresis.
The tiers share material instances. Church body sections are
batched by material while keeping their geometry ranges for QA.

`collectSurvey(directory?)` and `renderSurvey(survey)` in
`w221-survey.mjs` generate the 1,750-byte `w221-survey.js`
module. Each site's `grounding[id]` has an `anchorM` number
and a `frontM` array of `[x, z, metresASL]` sampled at 2 m
intervals with the endpoints included. Monte also exports
`stair` as `[x, z, relativeToAnchorM]` at the mapped vertices
and `adroM` as absolute samples along its approach. At runtime
the builders consume the generated data.

### Placement and published tiles

| Landmark | Source id | Rotation | L2 owner | Body IoU | Maximum front error vs v7 |
|---|---:|---:|---|---:|---:|
| São Sebastião | 784011667 | −15.68763° | `4/-3/2` | 0.9998 | 0.128 m |
| Sé de Angra | 680979122 | 172.84512° | `3/8/0` | 0.9711 | 0.169 m |
| Igreja do Monte | 110395735 | 4.83990° | `1/-2/-3` | 1.0000 | 0.080 m |
| Machico control | 130458881 | −19.27565° | `1/0/-2` | — | — |

IoU compares the visible body geometry with the original
features-v4 outline at 4 px/m. Each source supplies one building
polygon. It gives no independent outlines for individual towers
or roofs. Monte's stair is a line and all five mapped vertices
are on the stair surface. The two measured endpoints are 571.8805
and 584.8909 m ASL. The model meets each within 1 mm and joins
the forecourt within 1 mm at the head. Angra's and Monte's
tower pair centres match the survey midpoints within 1 mm.
The Matriz portal, rose and gable use local z = 1.50 m as the
common working axis. The Matriz nave and chancel ridges are
20.4 and 12.8 m above the model datum.

The building claims, anchors and rotations retain their original
values. `ownerOfBuilding` on each source bbox produced the
owners above. Decoded L0 tiles from v5, v6, v7, v8 and v10 all keep
the matching landmark binding and flag. The change needs no
rebake. Machico uses the original `islandChurch` path and still
builds 2,466 triangles at High. Its geometry and transforms matched
the baseline hashes in all four presets. Its local X, Y and Z bounds are
[−19.760, 19.760], [−0.450, 25.000] and [−12.790, 13.325] m.

At the Sé, the decoded v10 anchor is 1.613 m below the v7
terrain datum. The level-group correction lifts it to the
survey datum. At the sampled Matriz façade line, v10 is up to
0.656 m below the v7 samples. The outer basalt skirt extends
0.85 m below the bottom tread to cover that difference.
Monte's decoded v10 stair is 0.029 m below the survey at the
foot and 0.112 m below it at the head. Eye-level terrain and
building checks use the decoded tiles. Integrated shading
and silhouettes still require the game captures.

### Build and verification

```powershell
node client/landmarks/ilhas/w221-survey.mjs
node test/landmarks/elevations.mjs before w221
node test/landmarks/elevations.mjs after w221
node test/landmarks/elevations.mjs timing w221
node --test test/landmarks-ilhas/
node --test --test-concurrency=1 test/landmarks-ilhas/index.js 'test/landmarks-ilhas/*.test.js' 'test/landmarks/*.test.js'
node test/landmarks/floodlight-audit.mjs --regional
```

The before images were captured before model edits. The harness
can reproduce them from the original factory at `04c706d`. All 30
PNGs decode as 15 matched pairs. They show the projected
plan and cardinal elevations at 4 px/m, with the OSM outlines
and v7 elevation profiles in red. The harness also writes
the plan, elevation, ownership and topology metrics as JSON.
[Before and after evidence](../../../test/landmarks/evidence/w221/)

High, Node 24.19.0 using the CPU geometry adapter under shared
desktop load. Each tier's p50 measures a separately built tier
after three warm-ups. Draws count meshes in the active tier.
Each near tier uses four materials. The old single tiers used
2,614/13, 2,498/18 and 3,122/11 triangles/draws for the three
sites in table order.

| Landmark | Near triangles / draws / p50 ms | Middle | Far |
|---|---:|---:|---:|
| São Sebastião | 6,624 / 27 / 2.005 | 2,804 / 21 / 1.263 | 500 / 9 / 0.523 |
| Sé de Angra | 6,053 / 21 / 1.609 | 5,309 / 21 / 0.802 | 697 / 12 / 0.223 |
| Igreja do Monte | 3,608 / 24 / 0.806 | 2,464 / 21 / 0.506 | 656 / 13 / 0.212 |

The paired construction pass alternated 12 pairs of 64 builds and
disposals in one process under desktop load. The wall p50 compares
the complete candidate LOD root with the old single mesh. São
Sebastião went from 0.192 to 1.647 ms (8.59×), Angra from 0.169 to
1.378 ms (8.15×), and Monte from 0.173 to 1.004 ms (5.80×).
Thread CPU batch p50 went from 0.250 to 1.703 ms, 0.250 to 1.469 ms,
and 0.250 to 1.219 ms respectively. The adapter measures CPU
geometry and material setup. GPU timings require a game capture.
[Paired timings](../../../test/landmarks/evidence/w221/timing.json)

The final directed island and national run passed all 261 tests
in 35.20 s, including the seven W221 checks. The regional floodlight audit
retained the same draw buffers between its two material
revisions. It counted eight candidate programs across six
sites, including four programs at Angra.

The serial repository run selected 199 Node test entry points
and ran alongside the final refinements in the shared tree.
It finished in 732.93 s with 2,244 passes, 15 failures and 2 skips.
All failures were outside W221. The dense ground budget measured
31.25 ms CPU batch p95 against 30 ms. The Cais do Sodré waterfront
case measured ratios of 1.092 wall and 1.099 CPU against limits of
1.055 and 1.020. Its parent also failed. Twelve Landscape entry
points failed during the serial run. A separate later run of the
forest tests passed 16 of 17 and failed the Arrábida maquis height
assertion.

```powershell
$suiteFiles = @(rg -l 'node:test' test client pipeline shared tools server -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
node --test --test-concurrency=1 @suiteFiles
```

### Integration requests

Capture the existing [eight island cameras](../../../tools/qa/cameras/wave31-landmarks-4.json)
at High on 15 May 2026 with the clear nortada preset. At
`seb-largo-eye` inspect the west entry relief and the clock
tower on the right. At `angra-rua-da-se-eye` inspect the three
open arches and the central clock. At `monte-stair-foot-eye`
inspect the flights, continuous adro connection and the
eastern clock. The three eye positions are outside the decoded
v10 building outlines and 1.55–1.75 m above the decoded ground.
The two aerial positions over footprints clear their roofs by
48.2–54.5 m. The existing camera altitudes were retained.

The standalone gallery's optional `?tiles=1` terrain load happens
after model creation. Pass its sampled anchor as `ctx.groundZ` in
a future preview update if it needs the same absolute datum as the
game. Angra's decoded anchor difference is 1.613 m.

### Enum requests

None.

## Wave 30 (W228)

Defect 159 is a terrain intersection within the modeled Monte staircase.
The local source is [OSM way 117220999](https://www.openstreetmap.org/way/117220999),
whose five vertices form a `highway=steps` line without a `width` tag. The v10
bake represents it as a 1.80 m wide line. The extraction has no mapped stair
polygon at the church. The photograph-based width remains an estimate of
≈7.80 m, with the OSM line ≈0.68 m in from the west edge. The 68 risers and two
landings remain part of the near level. The archive documents the outer railing
and flights. Both are represented at the scale of the existing model.
[Museum of Photography, Madeira](https://cultura.madeira.gov.pt/index.php/olhares-sobre-o-passado/igreja-de-nossa-senhora-do-monte-2) ·
[Current exterior photographs from Visit Madeira](https://visitmadeira.com/pt/o-que-fazer/viver-a-cidade-do-funchal/explorar-a-cidade/igrejas-no-funchal/igreja-do-monte/)

`collectSurvey(directory?)` now records `grounding['igreja-do-monte'].stairEdges`
as `[westX, eastX]` for each corresponding `[x, z, relativeHeight]` in `stair`.
`monteChurch(g, layout, entry, tier)` interpolates these edges at its tread and
landing stations. The same edges drive the parapets and adro joint. This makes
the footprint explicit for the terrain hand-off.

The CPU harness compared L0 v10 terrain, roads and areas against the near
landmark over 96 points. Terrain was above the stair at 44 of them, including
19 in the three sampled columns starting 4 m east of the line. At local
`(-1.310, 32.985)` (32.67575072, −16.90250770), `gnd.terrain` is 582.706 m ASL
and the full-width tread is 582.417 m ASL. Road and area surfaces are absent at
that sample. The generic stair strip overlaps the western tread by up to
0.405 m in the same sample set. Its provenance was checked by rebuilding Ground
roads with only way 117220999 present. In the before and after plans and both
elevations, Monte's PNGs match byte for byte. High remains 3,608 / 2,464 / 656
triangles and 24 / 21 / 13 draws. Warm wall p50 for the full root was 1.062 →
1.050 ms (0.99×, twelve alternating pairs of 32 builds under desktop load).

```powershell
node client/landmarks/ilhas/w221-survey.mjs
node test/landmarks/w228-evidence.mjs before
node test/landmarks/w228-evidence.mjs after
node test/landmarks/w228-evidence.mjs timing
node --test test/landmarks-ilhas/monte-stair.test.js
```

[Plans, elevations and sample-by-sample surface attribution](../../../test/landmarks/evidence/w228/) ·
[Shared landmark verification totals](../sul/NOTES.md#wave-30-w228)

### Integration requests

The Ground owner can use the consecutive `stairEdges` pairs with their `stair`
stations to fit the terrain under the treads in the active landmark's corridor.
The competing surfaces are the rendered terrain in
[terrain.js:188](../../ground/terrain.js#L188) over the eastern half and the
generic 1.80 m stair from [roads.js:1195](../../ground/roads.js#L1195) over the
west edge. The adro and stair foot preserve their surveyed elevations. Use the
existing cameras at High to verify exposed treads across the whole width once
Ground applies the corridor. Integrated browser verification is pending.

```json
[
  {"name":"monte-stair-foot-eye","lat":32.6754948,"lon":-16.902601,"h":572.8,"eye":1.7,"yaw":-0.2408,"pitch":0.5078,"time":13,"wait":30,"mode":"fly","date":"2026-05-15","weather":"clear_nortada"},
  {"name":"monte-south-60m","lat":32.6744913,"lon":-16.9027819,"h":648.2,"eye":60,"yaw":-0.1745,"pitch":-0.2752,"time":13,"wait":30,"mode":"fly","date":"2026-05-15","weather":"clear_nortada"}
]
```

### Enum requests

None.

## Wave 30 (W232)

### Survey and models

- **Madeira runway.** The 964.92 × 178 m sea-referenced model follows the
  817.08 m elevated runway way to within 0.111 m and extends to the end of
  the mapped 148 m concrete section. Baked elevations give the working
  57.24 m deck datum. The 30 frames at 32 m spacing carry six 3 m
  columns each. The arcade has haunched transverse heads and a continuous
  deck edge. A thin asphalt wearing course, centreline, threshold bars and
  paired emissive edge fixtures describe the runway from above. Its deck
  corners, exposed column lengths and subgrade are working reconstructions.
  [OSM runway](https://www.openstreetmap.org/way/1181455177) ·
  [OSM concrete continuation](https://www.openstreetmap.org/way/1425301605) ·
  [OSM aerodrome](https://www.openstreetmap.org/way/133790788) ·
  [LNEC construction survey](https://repositorio.lnec.pt/bitstream/123456789/1012692/2/EPMESC.pdf#page=2) ·
  [Secil project record](https://www.secil-group.com/en/secil/secil-awards/national-awards/extension-of-funchal-airport)
- **Câmara de Lobos.** The mapped horseshoe shoreline, its quays, Cabo
  Girão and 24 mapped waterfront buildings in the survey window use
  their existing renderers. The added graded slipway is fitted between
  the two mapped piers at the harbour head. Four hauled and four afloat
  xavelhas carry contrasting painted strakes and tapered hulls. A basalt
  terrace with a capped parapet and benches sits by the Churchill
  viewpoint. The exact ramp grade, terrace outline and boat poses are
  working placements. [OSM bay](https://www.openstreetmap.org/node/13721351765) ·
  [OSM viewpoint](https://www.openstreetmap.org/node/1510051905) ·
  [Madeira Tourism Board](https://visitmadeira.com/pt/onde-ir/madeira/costa-sul/camara-de-lobos/baia-de-camara-de-lobos/) ·
  [Municipal waterfront programme](https://urbanismo.cm-camaradelobos.pt/reabilitacao-e-requalificacao/rucl-reabilitacao-urbana-da-cidade-de-camara-de-lobos)
- **Mercado dos Lavradores.** The signed building claim and anchor are
  retained. The model uses the mapped outer and courtyard rings, the
  principal gate with a projecting canopy and geometric stair tower, two
  gallery tiers with real openings, and a clerestory and counters in the
  fish hall. The near gate panels use a new procedural illustration of a
  flower seller in cobalt and cream, with tile joints and a border. João
  Rodrigues's originals are the reference for the panels' placement and
  subject. Interior grades and fittings are approximate. The surveyed
  outline's vertex error is at most 6.8 mm. Roof and opening coverage
  agree with the traced rings at all 4,644 probe positions.
  [OSM market](https://www.openstreetmap.org/relation/1756819) ·
  [Regional architectural description](https://www.madeira.gov.pt/sre/Pesquisar/ctl/ReadInformcao/mid/1142/InformacaoId/55003/UnidadeOrganicaId/36/LiveSearch/Mercado%20Lavradores) ·
  [Museum of Photography](https://cultura.madeira.gov.pt/index.php/olhares-sobre-o-passado/mercado-dos-lavradores-2)
- **Monte, defect 159.** Ground lowers its visible facets to the underside
  of the shared 7.8 m wide tread layout, with 15 mm nominal clearance.
  The cut is restricted to the tread polygons. The generic 1.8 m strip is
  suppressed for way 117220999 in Madeira. The adro and the church retain
  their previous geometry. Locomotion retains the baked grade. In 1,512
  v10 probes the original terrain obstruction reached 39.3 cm. Every
  repaired sample was at least 1.5 cm below the tread underside.
  [OSM stair](https://www.openstreetmap.org/way/117220999)

### Integration and interfaces

```js
createLandmark(id, ctx, tier?) // THREE.LOD, or a THREE.Group for an explicit tier 0–2
disposeLandmark(object) // Release the model and its owned resources
runwayPoint(station, offset) // [easting, northing] in zone 1
runwayCoordinates(easting, northing) // [station, offset] in metres
runwaySubgrade(tile, size, n, heights) // Original array, or a lowered copy
capRunwayShore(tile, positions, surface) // Original positions, or a capped copy
monteStairRows(tier) // Left and right model endpoints for each tread/landing row
monteStairCuts(tile, size) // Undefined, or tile-local rings with underside ceilings
```

High switches at 850/1,850 m for the runway, 185/460 m for the bay and
150/415 m for the market. The shared LOD hysteresis and quality multipliers
apply. The Runway and bay anchors are registered in Madeira at zero ASL.
The market keeps its ground-reference origin. The existing bridge service
hides the six generic runway fallback meshes when the landmark is visible
and restores them when it leaves. The hashes of all other road buffers,
including 19 distinct bridge ways across the three affected way tiles,
agree with the explicitly masked run
(`8b591fa5ac94`, `05c0e554d332`, `13fd66bc3136`, SHA-256 prefixes).
The 4, 4 and 3 ordinary mesh records also matched `acc1f5d` byte for byte
when removing the target way from the baseline input.

The DEM includes the runway slab. The Ground hook reconstructs a bounded
beach and subgrade around it. The original ground obstructed the supports.
All 54 column-zone probes removed more than 15 m of deck-shaped DEM and
the smallest repaired headroom was 26.13 m. Landscape's published coastal
profiles can reintroduce the slab as a steep shore. The island plugin caps
the live terrain and cliff vertices after Landscape, inside the runway
corridor. Over 12,467 seaward cliff vertices, the highest fell from
49.15 m to 2.79 m, and 10,610 vertices dropped by more than 1 m.
The plugin's tile-added hook was also exercised with real cliff buffers
and a CPU geometry adapter at `1/0/6/-32`. The peak there fell from
49.148 m to 1.260 m, with finite normals.
Positions and normals outside the correction remain those of Landscape.
This adds no material, sampler or terrain program. The original aviation
and VR1 line grades remain in use. Walking and driving surface selection
under the runway and inside the market retain current game collision.

| Landmark | Near triangles / draws | Middle | Far |
|---|---:|---:|---:|
| Elevated runway | 14,880 / 6 | 8,400 / 6 | 3,336 / 5 |
| Câmara de Lobos bay | 700 / 8 | 508 / 8 | 208 / 8 |
| Mercado dos Lavradores | 6,468 / 7 | 3,252 / 7 | 1,448 / 4 |

### Verification

```powershell
node --test --test-concurrency=1 "test/landmarks-ilhas/*.js" "test/ground/*.js"
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
node test/landmarks-ilhas/madeira-timing.mjs acc1f5d
```

Node 24.19.0 passed 434 of 434 tests in the isolated Ilhas and Ground
run (153.97 s). A subsequent focused run of the final compositions
passed all 10 W232 cases (1.32 s). The dense Ground CPU batch p95 was
11.75 ms in the isolated run, and the five v7 waterfront cases passed.
The nine existing street and waterfront payload digests also passed.
The mapped runway and steps IDs resolve in the published v5, v6, v7, v8 and
v10 control tiles. All seven camera records pass the QA camera schema.

First-build performance was measured through `buildTilePayload` at High
on decoded v10 tiles, under shared desktop load. Each row uses ten
alternating pairs of twelve fresh builds in one process against
`acc1f5d`. Values are milliseconds per build. The ratios are medians of
the paired batch ratios. The benchmark includes Ground and Buildings and
excludes texture rasterisation and main-thread mounting.

| v10 L0 tile | Wall p50 before → after | CPU p50 before → after | Paired wall / CPU |
|---|---:|---:|---:|
| Airport `1/0/5/-33` | 18.63 → 16.36 | 18.21 → 16.92 | 0.991 / 0.970 |
| Airport `1/0/5/-32` | 23.23 → 23.10 | 22.79 → 22.75 | 0.980 / 0.996 |
| Airport `1/0/6/-32` | 32.08 → 33.01 | 31.92 → 32.54 | 0.999 / 1.000 |
| Monte `1/0/-19/-38` | 31.32 → 31.29 | 30.58 → 31.25 | 1.013 / 1.021 |
| Bay `1/0/-33/-45` | 5.77 → 5.69 | 5.21 → 5.25 | 0.985 / 1.002 |
| Market `1/0/-20/-44` | 61.91 → 61.39 | 60.54 → 60.54 | 0.995 / 1.022 |

The serial repository run finished in 702.81 s with **2,510 passes,
4 failures and 2 skips**. The failures were:

- Registry-origin coverage has 642 survey rows for 644 registry entries.
- Survey regeneration reports `Missing survey controls for aeroporto-da-madeira-pista, baia-de-camara-de-lobos`.
  The two rows below are in W235's fixture scope.
- The Ribeira das Naus benchmark reported
  `paired wall p50 ratio 1.074 exceeds 1.055 with CPU ratio 1.055 above 1.02`.
  The parent waterfront test reports `1 subtest failed`. In the isolated
  Ilhas and Ground run the same case passed at 1.024 wall and 1.043 CPU.

### Integration requests

- Include the two new controls in the national placement fixture. Use
  region `ilhas`, zone 1, a 500 m search radius, and the registry
  coordinates as seeds. Use method `line` with `l/1181455177`,
  `a/133790788` and `l/1425301605` for the airport, and `point` with
  `p/13721351765`, `p/1832777805`, `l/670481363`,
  `l/1116563563` and `l/1116563564` for the bay. The market already
  has its `b/-1756819` control. No wall masks are needed.
- Include the two new registry places on the next place-index publication.
  The models and scoped fallback masking already work from the v10 tiles.
- Life can adopt the static xavelha geometry when it manages harbour boats.
  The landmark supplies both boat sets in the meantime.
- Capture the following poses at High on v10. Compare the runway view with
  the active generic fallback disabled by the mounted model, the harbour
  with the mapped houses in view, and the Monte treads across the full
  width. In the market, use the fly poses to inspect the gate and the
  courtyard openings. Browser appearance and GPU timings are pending.

```json
[
  ["aeroporto-da-madeira-pista", 1, 2981.26, -16276.44],
  ["baia-de-camara-de-lobos", 1, -16389.76, -22542.88]
]
```

```json
[
  {"name":"madeira-runway-beach-eye","lat":32.70246547,"lon":-16.76747933,"h":3.53,"yaw":-0.161,"pitch":0.1952,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"madeira-runway-offshore","lat":32.70157467,"lon":-16.76369421,"h":155,"yaw":0.9724,"pitch":-0.2502,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"camara-de-lobos-churchill-eye","lat":32.64793913,"lon":-16.9741801,"h":25.05,"yaw":2.2383,"pitch":-0.1724,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"camara-de-lobos-bay-80m","lat":32.64639939,"lon":-16.97355851,"h":80,"yaw":0.8855,"pitch":-0.4217,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"mercado-dos-lavradores-gate-eye","lat":32.64862209,"lon":-16.9042162,"h":12.62,"yaw":-1.4381,"pitch":0.295,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"mercado-dos-lavradores-court-eye","lat":32.64866662,"lon":-16.90390064,"h":14.99,"yaw":-1.5257,"pitch":0.0612,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"monte-stair-foot-eye","lat":32.6754948,"lon":-16.902601,"h":572.8,"yaw":-0.2408,"pitch":0.5078,"time":13,"date":"2026-05-15","weather":"clear_nortada","mode":"fly","wait":32}
]
```

### W232 round 2

The worker calls `prepareMadeiraGround(tile)` before building terrain in
Madeira L0. The surveyed runway and Monte tile keys gate the import.
Standalone callers that need those terrain corrections should await the
same preparation. Bridge and stair masks resolve once per road tile.
Landscape's live runway shore correction checks the same runway keys
before inspecting the group or loading the geometry helpers.

The waterfront budget builds Ground directly. It does not activate the
island registry or main-thread plugin. The phase profile compared
`34c46ca`, the landmark-side overlay, and the full round-one overlay.
Roads and areas took the most time on the two Lisbon controls. A cold
import trace on round two found zero Madeira survey or geometry modules
when loading Ground and preparing the Lisbon, harbour and Madeira L1
controls. The first Monte preparation loaded the geometry on demand.
The isolated waterfront runs both passed all 31 tests, with paired wall
ratios of 1.036 and 1.033 at Ribeira das Naus. The combined Ilhas, Ground
and placement run passed all 443 tests.

The first full run exposed a separate budget failure at Porto Ribeira
under load. Ground now reuses the coastal triangle's edge coefficients
and packed normal across its clipped paving vertices. The old pool path
also avoids the second-cut vertex reuse bookkeeping that Monte needs.
The waterfront and street payload hashes matched after both changes.
The updated isolated build passed 412 Ilhas, Ground and placement
tests, with waterfront run separately. Both waterfront runs passed all
31 tests. The paired wall ratios were 0.990 and 1.030 at Ribeira das
Naus, and 1.010 and 1.055 at Porto Ribeira.

The final full suite covered 2,516 tests on `34c46ca` plus the W232
overlay and its two survey controls. The host interrupted the run after
top-level test 1,254. The remaining cases passed on the same isolated
copy and the combined logs reconcile to 2,512 passes, two failures and
two skips. Both skips required unavailable raw Copernicus TIFFs.

The full-suite budget recorded
`Ribeira das Naus: paired wall p50 ratio 1.060 exceeds 1.055 with CPU ratio 1.042 above 1.02`.
Its parent reported `1 subtest failed`. Porto Ribeira passed in the full
suite at 1.001. The separate pure-`34c46ca` budget control passed all
six reported tests. In 100 direct pairs at Ribeira das Naus, both
versions measured 31/47 ms CPU p50/p95. The final overlay's wall p50 was
57.42 ms against 56.35 ms on `34c46ca`, a ratio of 1.019. Logs are in
`logs/w232-round2/`, including `suite-totals.txt` and
`final-vs-head-profile.txt`.

The 68 Monte risers and their bevelled nosings share a vertex-coloured
stone mesh. Worn tread tops, darker risers and light nosings keep the two
lower landings legible at the near and middle tiers. The stair retains
its 7.8 m survey envelope, and the original terrain cut still clears all
1,512 underside probes by at least 15 mm.

Câmara de Lobos uses the surveyed sea-level anchor and mounts with the
slipway in `1/0/-33/-44` through the registry's `mountTile` override.
The bay has three hauled boats and six afloat, 5.2–6.7 m long, with
red, yellow, blue and white hulls. The pale slipway has contrasting
joints and side kerbs. An engine tile-adapter exercise loaded the island
plugin and mounted the landmark beside the v10 building meshes. The bay
has no building claims and needs no rebake.

The before/after frames in `logs/w232-round2/angle/` use the requested
camera poses, the v10 terrain and building meshes, and the landmark
models on ANGLE D3D11. The native harness uses simplified lighting and
water. The isolated browser launcher could not inspect Win32_Process
in the execution environment. The engine mounting check used the CPU
geometry adapter separately.

### Enum requests

None.

## Wave 30 (W248)

The island catalogue has 165 entries. W248 adds five records and extends three
existing sites. The runway, Câmara de Lobos, Mercado dos Lavradores and Igreja
do Monte retained identical geometry buffers and transforms against the starting
revision `e1d00f5` in the W232 regression check.

### Survey and models

| Place | Plan and height controls | Model decisions and estimates |
|---|---|---|
| Furnas village | Existing OSM field way 306824186 and seven vent points | Retains the W204 near mesh and terrain seating. The middle and far mesh reduce the pool, rim and sinter subdivisions. Every vent still uses the existing animated steam billboard. |
| Furnas lagoon | OSM fumarole field 306797261, boardwalk 306797265 and lake 26794074. Field envelope 100.23 × 60.34 m. v10 centre 280.363 m ASL. | Seven ≈ vent positions inside the traced field and fourteen ≈ cooking shafts in the south-east cluster, with stone rings, recessed mouths and wooden lids. Five wet vents use the existing time-driven bubble shader. The mineral aprons use a 3 m terrain lattice. |
| Biscoitos | Calheta 639755658, swimming relation 14508771, OSM coastline 1089640564, three concrete deck outlines and the footbridge and steps. The Calheta runs 131.89 × 57.88 m. | The jagged bath ledges follow surveyed coastal runs. The two ≈ sheltered water patches use an ≈0.22 m ASL surface. Rock relief and ladder and handrail positions are ≈. The Atlantic remains in Ocean. |
| Machico bay | Banda d’Além 134135402 and mapped groynes 168325971 and 168325953. The first is 153.39 m along its long axis. | The sand mesh is clipped to the mapped dry beach above an ≈0.48 m ASL limit with a slight lift over the v10 lattice. Rock armour and draped crowns stay on the mapped groyne alignments. Ground and Ocean retain the wet beach and surf. |
| Machico chapel and fort | Chapel way 491718842 (23.04 × 11.97 m), fort way 165213323 (34.26 × 33.40 m). Both retain surveyed wall vertices and v10 base grades. | The chapel has the west gable, pointed basalt portal and round oculus, with an ≈9.6 m top. The triangular fort has an ≈4.6 m parapet, ≈6.4 m service roofs and yellow trim. Door setbacks, ranges and roofs inside the surveyed outlines use working dimensions. |
| Monte Palace | Existing palace 133733714, central pond 238249537 (58.84 × 28.16 m), mapped footbridges 239129460, 239129470 and 239129441, art points 12211948236 and 12211965233. Baked lake datum is 518.77 m ASL. | The former hotel retains its plan and gains balconies, end chimneys and an ≈17.7 m silhouette. Bridges retain the Ground walking route, with arched ribs, parapets and two ≈ oriental gates. The azulejo walls use the existing procedural tile palette, with ≈ placement and dimensions from the garden plan. |
| Gorreana | Factory way 175015438 and tea parcels 175015442, 228056654 and 228056656. Mapped parcel total 54,166 m². Factory base 206.775 m ASL. | The exact factory walls carry an ≈8.4 m roof and painted-letter geometry. Clipped Camellia rows follow an 8 m v10 height lattice. Individual orientations and stations are ≈, with 2.48 m nominal spacing and ≈0.61–0.80 m clipped crowns. |

Furnas references document the two fields and the municipal cooking shafts.
The north-shore OSM extract maps the perimeter and boardwalk and supplies no
individual vents or cooking holes. [Azores spatial planning](https://ot.azores.gov.pt/up/22) ·
[Povoação municipality](https://www.cm-povoacao.pt/index.php/servicos-municipais/lagoa-das-furnas/acerca-da-lagoa-das-furnas)

The Biscoitos bathing profile records basalt flow remnants and access through
the rock pools. The March/June comparisons use the existing procedural rock and
water palettes. [Azores bathing profile](https://portal.azores.gov.pt/documents/37132/19761321/perfil_AB_2025_Terceira_PV_biscoitos.pdf/4dd2d83e-5083-46c7-b82d-c67b7a01a1a3#page=1) ·
[OSM Calheta](https://www.openstreetmap.org/way/639755658)

The municipal reference identifies the golden imported sand. The parish chapel
description and the fort plan identify the west portal, oculus, landward gate,
triangular enclosure and service ranges. [Visit Machico](https://visitmachico.com/sentir/natureza-mar/praias) ·
[Machico parish chapel inventory](https://www.jf-machico.pt/freguesia/1-patrimonio/6) ·
[Fort architectural description](https://pt.wikipedia.org/wiki/Forte_de_Nossa_Senhora_do_Amparo_(Machico)) ·
[OSM chapel](https://www.openstreetmap.org/way/491718842) · [OSM fort](https://www.openstreetmap.org/way/165213323)

The garden's published plan locates the former hotel, central lake, bridges,
oriental garden and panel walks. The visible azulejos are procedural patterns.
[Monte Palace garden plan](https://montepalacemadeira.com/wp-content/uploads/2025/01/QUINTA-MONTE-PALACE_UK.pdf#page=1) ·
[Garden operator's art inventory](https://montepalacemadeira.com/arte-no-jardim/) ·
[Madeira photographic archive](https://cultura.madeira.gov.pt/index.php/olhares-sobre-o-passado/monte-palace-hotel)

The Gorreana factory style and low Camellia rows follow the industrial inventory
and field-route references. [Ribeira Grande municipality](https://www.ribeiragrande.pt/en/geo/fabrica-de-cha-gorreana/) ·
[Azores Trails](https://trails.visitazores.com/en/trails-azores/sao-miguel/ch%C3%A1-gorreana) ·
[Portuguese garden inventory](https://pdn-patrimonia.unicaen.fr/iejp/portugal/PTIEJP_Acores.xml/PTIEJP_Acores_J7.html) ·
[OSM factory](https://www.openstreetmap.org/way/175015438)

### Interfaces and performance

```js
createLandmark(id, ctx, tier?) // THREE.LOD or a THREE.Group for an explicit tier 0–2
disposeLandmark(object) // cancels requested island detail and releases resources
build(tile, opts?) // returns scoped Machico claim metadata or the existing Pico build
collectW248Survey({ featuresDir?, tilesDir? }?) // Promise<{ registry, layouts }>
tileReader(directory?) // async (zone, e, n) => decoded L0 tile
surveySites // [{ id, region, zone, seed, radius, method, refs }]
```

The new and extended models use three tiers and the existing island palettes.
There is no new terrain material, sampler or render pass. Furnas steam and
animated mud reuse W204's shader and global time uniform. The surveys are
48,303 bytes for the runtime layout and 2,116 bytes for the registry source.

Live mounting attaches the compact tier, with a palace and factory envelope
or one lagoon plume where the full distant tier would cost the initial budget.
The visible LOD stays in place until the requested tier finishes in an idle
callback. The callback has a 500 ms scheduling timeout. The scene prepares
one queued tier per callback, and disposing the tile cancels remaining work.
The explicit tier API and standalone gallery remain synchronous. Near and
middle detail building occurs after the initial mount. Its browser frame cost
still needs measuring.

| Site | Near triangles / draws | Middle | Far |
|---|---:|---:|---:|
| Furnas village | 2,336 / 11 | 1,428 / 11 | 864 / 11 |
| Furnas lagoon | 4,188 / 16 | 2,590 / 15 | 1,728 / 15 |
| Biscoitos | 6,919 / 4 | 3,559 / 4 | 1,409 / 4 |
| Machico bay | 6,276 / 3 | 3,110 / 3 | 422 / 3 |
| Machico chapel | 564 / 5 | 268 / 5 | 232 / 5 |
| Machico fort | 1,126 / 10 | 634 / 10 | 262 / 9 |
| Monte Palace | 5,805 / 15 | 3,369 / 15 | 1,689 / 13 |
| Gorreana | 9,670 / 6 | 4,116 / 6 | 1,090 / 5 |

High, Node 24.19.0, headless geometry adapter under shared desktop load.
Draws count active-tier meshes, and the steam triangle figures include every
available billboard layer before the per-view draw range. The models stay
below W219's 10,190–12,301 near triangles and 18–21 draws. Machico's three
near roots together use 7,966 triangles and 18 draws.

| v10 L0 tile | Wall before → after (ms) | Thread CPU before → after (ms) | Paired wall / CPU |
|---|---:|---:|---:|
| Furnas village `4/0/16/48` | 20.96 → 21.79 | 16.92 → 16.96 | 1.020 / 0.998 |
| Furnas lagoon `4/0/11/47` | 12.48 → 11.84 | 10.38 → 10.42 | 0.975 / 0.935 |
| Biscoitos `3/0/126/33` | 31.77 → 34.15 | 26.71 → 25.38 | 1.039 / 0.951 |
| Machico `1/0/6/-29` | 87.06 → 87.71 | 70.25 → 70.33 | 0.972 / 1.035 |
| Monte Palace `1/0/-19/-39` | 30.46 → 30.45 | 27.96 → 25.38 | 1.024 / 0.955 |
| Gorreana `4/0/-1/58` | 10.10 → 10.32 | 9.08 → 8.50 | 1.015 / 0.997 |

Each row uses ten alternating pairs of twelve fresh worker builds against
`e1d00f5`, with identical v10 inputs and Ground and Buildings revisions.
Worker time includes the island extension. The timed CPU mount builds the
initial model, places it, walks the resource tree, updates matrices and
disposes it. The Monte row is a separate paired run after staging its garden
detail. The wall and CPU columns are medians, and the ratios are medians
of the individual pairs. The adapter excludes browser canvas, texture
upload and GPU shader work. The maximum measured paired increase is 3.9%.
Geometry counts above describe fully built tiers.

### Verification

```powershell
node client/landmarks/ilhas/w248-survey.mjs
node test/landmarks-ilhas/w248-evidence.mjs
node test/landmarks-ilhas/w248-timing.mjs
node --test test/landmarks-ilhas/index.js 'test/landmarks-ilhas/*.test.js'
node --test test/ground/waterfront.test.js
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

The island run passed 203 of 203 cases in 19.18 s. The W248 controls
regenerate byte-for-byte, with a maximum anchor difference of 0.066 mm
and a maximum axis difference of 0.00032°. The four new or extended
building bodies include all surveyed perimeter vertices within 2 mm. The
new tests also check finite buffers, three decreasing tiers, parcel
containment, legacy Machico claim handling, the idle LOD hand-off and
exact W232 mesh digests.

There are 32 matched plan and elevation PNGs. The plans use coloured
proxies for the baked v10 landcover and exact surveyed overlays in red.
The elevations isolate the landmark geometry. The two Machico building
baselines use the v10 generic meshes. The three pre-existing landmark
baselines use their `e1d00f5` builders. Simulation effects such as steam
motion, bubbling, the sea surface and shadows need integrated captures.
The 16 cameras clear sampled v10 Ground triangles, adjacent baked
building footprints and the candidate meshes.
[Before and after evidence and capture poses](../../../test/landmarks-ilhas/evidence/w248/)

The isolated waterfront run passed 31 of 31 in 199.37 s. The W181
benchmark passed again in the complete run. Its highest paired wall
ratio was 1.038 in isolation and 1.022 in the complete run.

The requested serial repository run finished in 1,433.31 s on the
shared working tree with **2,628 passes, 9 failures and 2 skips**.
All fourteen W248 regression checks passed, including the culling
bounds and idle release assertions added for the staged models.
The nine failures were:

1. Registry origin coverage reported `649 !== 655`. The shared fixture
   has 649 rows against 655 registry entries in the tested tree.
2. Placement regeneration reported
   `Missing survey controls for santuario-da-peneda, caldeiras-da-lagoa-das-furnas, piscinas-naturais-dos-biscoitos, baia-de-machico, capela-dos-milagres-machico, forte-de-nossa-senhora-do-amparo`.
   The Peneda control is W249's. The five island rows are below.
3. Landscape's Cabo Girão test reported `Cabo Girão p95 67.92 ms exceeds 55 ms`.
   The isolated follow-up passed at 27.52 ms p95.
4. Life's route inventory reported `34 !== 31`.
5. Life's `comercio-eye` replay digest was
   `f6227ba221b6311b69417513be911f565852690ee7d2fbb039888c112606d250`
   against `efd90af4a5fab2d52a5484141991a84e2ba8308120c95108c31d0ef2760905c2`.
6. Life's `comercio-centre` replay digest was
   `0a2423af2f3a6f9e40918c2c681519f38c9cf1de7ac39638adf7095dfdc1ac1b`
   against `814c6e28693259a39a3b8a3789666c52f8b17625a0b83e7f0643713b6006604a`.
7. Life's `lisboa-augusta-arco` replay digest was
   `a21292c652221bbd8d6f3eae0a548fb17b9547132ab85f8d2887f2caef97abe2`
   against `8dbf57fd1c73ad35f0973d9f4d88216630efc6ebf33dff5838914b2589ccbfe3`.
8. The parent v10 High camera replay test failed with its three digest
   subtests above.
9. Props' island-field budget reported `Pico L1` at a 10.71 ms median
   against its 10 ms limit. The isolated follow-up failed earlier in the
   same test with `Pasture L1` at a 10.47 ms median.

### Integration requests

- Add `import { surveySites as ilhasW248 } from '../ilhas/w248-survey.mjs';`
  and spread `...ilhasW248` into `surveySites` in
  `client/landmarks/audit/survey-controls.mjs`. Regenerate the fixture for
  the five rows below. The village Furnas, Monte Palace and Gorreana
  controls keep their existing IDs and coordinates.
- Rebuild v10 L2 cell `1/0/-2` for the two claims and republish the place
  index for the five new names. Both building owners are in L0
  `1/0/6/-29`. The plugin waits for the matching `BF.LANDMARK` flag and
  landmark ID before showing either building. Older baked tiles keep the
  generic geometry. The rebake is required to capture the new chapel and
  fort in the integrated game.
- The scoped extract found no generic heritage wall line adjacent to the
  fort or chapel. There is no heritage line mask to add. The Monte bridges
  retain the mapped Ground paths with side ribs and handrails. The Monte
  stair and runway surface hooks are outside the W248 sets.
- The landmark owns the visible tea hedges inside OSM ways 175015442,
  228056654 and 228056656. Coordinate coverage with W251 if Landscape also
  places tea geometry in those three parcels.
- Capture the poses below at High. Check the Furnas vents in motion,
  Biscoitos rocks and bathing ladders, the Machico dry-sand boundary and
  heritage silhouettes, the Monte lake and bridge approaches, and the
  Gorreana parcel edges. Browser appearance and GPU timings are pending.

```json
[
  ["caldeiras-da-lagoa-das-furnas", 4, 6030.88, 24266.31],
  ["piscinas-naturais-dos-biscoitos", 3, 64527.64, 17230.28],
  ["baia-de-machico", 1, 3545.22, -14590.27],
  ["capela-dos-milagres-machico", 1, 3358.45, -14519.44],
  ["forte-de-nossa-senhora-do-amparo", 1, 3293.31, -14685.98]
]
```

```json
[
  {"name":"furnas-village-eye","lat":37.77304,"lon":-25.3044,"h":199.61,"yaw":-2.22634,"pitch":-0.0731,"time":9,"wait":32,"date":"2026-03-10","weather":"clear_nortada","mode":"fly"},
  {"name":"furnas-village-aerial","lat":37.77263,"lon":-25.30467971,"h":266.22,"yaw":-1.36141,"pitch":-0.71019,"time":9,"wait":32,"date":"2026-03-10","weather":"clear_nortada","mode":"fly"},
  {"name":"furnas-lagoon-eye","lat":37.76829705,"lon":-25.33161809,"h":282.21,"yaw":-0.41822,"pitch":-0.03307,"time":9,"wait":32,"date":"2026-03-10","weather":"clear_nortada","mode":"fly"},
  {"name":"furnas-lagoon-aerial","lat":37.76793648,"lon":-25.33130063,"h":343.76,"yaw":0.30135,"pitch":-0.67638,"time":9,"wait":32,"date":"2026-03-10","weather":"clear_nortada","mode":"fly"},
  {"name":"biscoitos-eye","lat":38.80292282,"lon":-27.2573566,"h":3.28,"yaw":-0.6435,"pitch":-0.0647,"time":13,"wait":32,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"biscoitos-aerial","lat":38.80234049,"lon":-27.25785765,"h":68.55,"yaw":-0.59317,"pitch":-0.55933,"time":13,"wait":32,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"machico-bay-eye","lat":32.7185524,"lon":-16.76251685,"h":3.93,"yaw":-2.1876,"pitch":-0.04058,"time":14,"wait":32,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"machico-bay-aerial","lat":32.71738015,"lon":-16.76246401,"h":65,"yaw":-0.17644,"pitch":-0.45376,"time":14,"wait":32,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"machico-chapel-eye","lat":32.71901282,"lon":-16.76440469,"h":7.41,"yaw":-1.17601,"pitch":0.25293,"time":14,"wait":32,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"machico-chapel-aerial","lat":32.71864317,"lon":-16.76457551,"h":70.01,"yaw":-0.67739,"pitch":-0.78284,"time":14,"wait":32,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"machico-fort-eye","lat":32.71769649,"lon":-16.76501322,"h":8.51,"yaw":-1.72345,"pitch":0.00646,"time":14,"wait":32,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"machico-fort-aerial","lat":32.71720968,"lon":-16.76545074,"h":70.94,"yaw":-0.91237,"pitch":-0.7521,"time":14,"wait":32,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"monte-garden-eye","lat":32.67410652,"lon":-16.9023399,"h":522,"yaw":-2.02146,"pitch":-0.083,"time":13,"wait":32,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"monte-garden-aerial","lat":32.67342006,"lon":-16.90373576,"h":576.61,"yaw":-1.12495,"pitch":-0.37951,"time":13,"wait":32,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"gorreana-eye","lat":37.818122,"lon":-25.40258947,"h":208.36,"yaw":1.31824,"pitch":-0.09865,"time":15,"wait":32,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"gorreana-aerial","lat":37.81896888,"lon":-25.40346402,"h":266.68,"yaw":-2.54368,"pitch":-0.22644,"time":15,"wait":32,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"}
]
```

### Enum requests

None.

## Wave 30 (W266)

### Angra do Heroísmo

The Misericórdia's surveyed nave has four edges of approximately 18.6–25.1 m.
The lateral and rear elevations now have two rows of windows. The seaward
front retains its portal and has one row on the footprint wall. The two
6.25 m belfry shafts have one added opening on each face. In all four quality
presets, the model has 32 nave openings and 8 tower openings, with dressed
basalt reveals and dark infill recessed by 0.26 m. Medium and higher
presets add narrow central mullions. The existing pale wall and blue trim
colours, roof, cap heights and OSM way 864657082 claim are retained. The
basalt surrounds use a fifth material with one batched submission.

The Paços had their decorated elevation on the short south wall. The
surveyed west edge faces the square, so the civic builder now puts the
pediment, three central arches per storey, and paired outer window ranges
on that edge. The footprint, roof, 16 m height reference, registration and
OSM way 171500769 claim remain in place. The cathedral uses the W221 model.

The window dimensions and spacing are model estimates, especially on the
rear and secondary faces. The municipal Misericórdia inventory documents
the seaward composition and side elevations. The Praça Velha inventory and
the environmental heritage survey document the town hall frontage.
[Misericórdia municipal inventory](https://angrosfera.cmah.pt/pat-religioso/Misericordia/Igreja-Misericordia.pdf)
· [Praça Velha municipal inventory](https://angrosfera.cmah.pt/AH-centro-hist/ruas/pracas/1-PracaVelha/Praca-Velha.pdf)
· [Paços architectural survey, p. 93](https://siaia.apambiente.pt/AIADOC/AIA1673/08_07_06_19_anexos20181210145449.pdf#page=93)

### Interfaces and verification

`createLandmark(id, ctx, tier?)` and `disposeLandmark(object)` still drive both
sites. `misericordiaMasonry(g, detail)` returns `nave(part, base, eave, rise,
roofAxis)`, `tower(x, base, z, width, height)` and `finish()`, used within the
Wave 4 church builder. `belfry(g, x, z, y, w, top, config)` accepts the optional
`config.shaft(x, base, z, width, height)` builder. `angraTownHall(g, layout,
entry, detail)` builds the square-facing civic model.

```powershell
node --test --test-concurrency=1 'test/landmarks-ilhas/**/*.js'
node test/landmarks-ilhas/w266-evidence.mjs
node --test '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The three W266 tests cover the actual cut-outs and sill geometry at all
presets, hall window positions, and the three decoded v10 replacement
claims in L0 `3/0/132/1`. The two square views share a station 15.82 m south
and 33.54 m west of the Paços anchor, inside OSM plaza 234771884. The
brief's coordinate at 38.6542, −27.2186 is about 200 m from that anchor,
near the Misericórdia. The mesh probe finds the square station 1.700 m
over the rendered ground and 14.03 m clear of mapped building footprints.
A ray to the hall and five evenly spaced vertical samples on each
cathedral cap clear the static triangle geometry. The Misericórdia
station is 1.700 m over the rendered ground and 5.58 m clear of mapped
footprints. Two side panes, two rear panes and two belfry panes have
clear sightlines from that station. The ray test covers Ground, building
meshes and the relevant landmark geometry. Dynamic objects and WebGL
appearance remain unmeasured.

The High build and disposal comparison against `44dde02` alternated
12 pairs of 256 repetitions after 100 warm-ups per variant, in one Node
process under desktop load. Counts and timings use the project headless
geometry adapter. GPU timings remain pending.

| Landmark | Triangles / draws / materials before → after | Wall median ms before → after (paired ratio) | Thread CPU median ms before → after (paired ratio) |
|---|---:|---:|---:|
| Misericórdia | 2,290 / 11 / 4 → 3,230 / 12 / 5 | 0.277 → 0.504 (1.836×) | 0.246 → 0.488 (1.976×) |
| Paços | 1,951 / 7 / 4 → 1,751 / 11 / 4 | 0.223 → 0.508 (2.242×) | 0.242 → 0.488 (2.016×) |

Node 24.19.0 ran all 206 island tests in 31.418 s with zero failures
and zero skips. The isolated v7 waterfront gate passed twice (7/7 in
154.763 s and 7/7 in 144.201 s). Each paired site reported 396 first
builds per variant against W181. Timings were measured under desktop load.

| Site | Run 1 wall / CPU ratio | Run 2 wall / CPU ratio | Run 1 / 2 candidate CPU batch p95 (ms) |
|---|---:|---:|---:|
| Ribeira | 0.994 / 1.019 | 1.031 / 1.017 | 41.83 / 41.67 |
| Ribeira das Naus | 0.997 / 1.018 | 1.034 / 1.003 | 36.50 / 31.33 |
| Cais do Sodré | 0.999 / 1.009 | 1.037 / 1.033 | 41.67 / 41.67 |
| Gaia | 0.914 / 0.913 | 0.990 / 0.962 | 15.50 / 20.83 |
| Aveiro | 0.977 / 0.994 | 0.986 / 1.033 | 36.33 / 39.00 |

The serial repository run took 912.204 s, with 2,751 passed, 2 failed
and 2 skipped of 2,755. Both failures are in the shared landmarks
placement audit. `placement-audit.test.js` compares the registry count
against the fixture, and `survey-generation.test.js` compares the fresh
survey to that fixture. A read-only rerun found 669 registry and freshly
generated rows against 655 fixture rows. All 655 existing rows match.
The 14 missing rows are new Norte, Centro and Sul sites.

### Integration requests

The existing v10 claims cover both updated landmarks, so no tile rebake
is needed. Regenerate the shared placement fixture once the Norte,
Centro and Sul survey batches are integrated. Replay these poses at
High for the visual check. The square
station uses opposite views for the Paços frontage and the two Sé caps
along the Rua da Sé axis. The side and rear shot looks from Rua Direita
towards the Misericórdia's recessed windows.

```json
[
  {"name":"angra-praca-velha-pacos","lat":38.65583078,"lon":-27.21858897,"h":18.825,"yaw":-1.01645,"pitch":0.39383,"time":15,"wait":25,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"angra-praca-velha-se","lat":38.65583078,"lon":-27.21858897,"h":18.825,"yaw":1.72751,"pitch":0.2039,"time":15,"wait":25,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"angra-misericordia-rear-and-side","lat":38.65451608,"lon":-27.2186607,"h":17.223,"yaw":-2.53538,"pitch":0.25968,"time":15,"wait":25,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"}
]
```

### Enum requests

None.

## Wave 30 (W276)

The three airport poses in `infra-w35.json` share a camera origin 833 m
south-west of the existing extension's first station. The eye and low
frames face the terminal or older runway. The replacement camera set
looks at the elevated section in Água de Pena.

The deck is now a single closed exterior with a continuous soffit, end
walls and joined edge upstands. Its near and middle tiers vary the slab
from 1.70 m at the frame to 1.00 m at midspan. The far tier uses a
constant-depth soffit and the same outline. All tiers keep all 180
columns at 32 m centres, with fewer sides on the distant columns and
simpler beam profiles. The model uses the engineering survey's circular
3 m column section. It keeps W232's 964.92 × 178 m OSM envelope and
57.24 m deck datum. The wearing course and aviation markings keep their
grades. The existing worker subgrade and live coastal cut expose the
undercroft. The collision input is unchanged.
[LNEC construction survey](https://repositorio.lnec.pt/bitstream/123456789/1012692/2/EPMESC.pdf#page=2) ·
[OSM runway axis](https://www.openstreetmap.org/way/1181455177) ·
[OSM concrete continuation](https://www.openstreetmap.org/way/1425301605)

`createLandmark(id, ctx, tier?)` retains its existing interface and
sea-referenced mount in `1/0/5/-32`. The internal
`runwayColumns()` returns all 30 rows, each with six local `[x, z]`
pairs. No new materials or terrain variants are required.

### Verification

`node --test --test-concurrency=1 "test/landmarks-ilhas/*.js"` passed
208 of 208 tests in 15.820 s on Node 24.19.0. The shell check welded
edges by position and verified two opposing triangles at each edge.
All 1,464 upward and 1,464 downward front-face rays hit their expected
surfaces across the three tiers. The decoded v10 coastal road control
has pavement at 3.99 m ASL and rendered beach terrain at 1.23 m ASL.
At 5.75 m ASL its camera centre ray hits a pillar, and the upward ray
hits the soffit 49.79 m above eye level. The ordinary W232 bay, market
and Monte models still match their geometry and transform digests.
The W266 Angra tests passed.

| Tier | Baseline triangles / draws | W276 triangles / draws |
|---|---:|---:|
| Near | 14,880 / 6 | 14,016 / 6 |
| Middle | 8,400 / 6 | 9,336 / 6 |
| Far | 3,336 / 5 | 5,128 / 5 |

Under shared desktop load, an alternating Node build-and-dispose
comparison against `2e555f6` measured 13 pairs of 24 builds per
tier, after 30 warm-ups per variant. The wall median was
1.316 → 1.249 ms near, 0.543 → 0.789 ms middle and
0.242 → 0.486 ms far. The medians of the paired ratios were
0.946, 1.437 and 2.052. These are geometry and material creation
costs with the headless adapter. The extra far-tier work retains
84 columns that the old far tier omitted.

The two isolated `v7 waterfront terrain` runs passed 5 of 7 in
100.411 s and 7 of 7 in 92.050 s, respectively. Ribeira exceeded its
paired timing gate in the first run, so its parent also failed.
Ribeira's wall/CPU ratios were 1.064/1.037 and 1.053/1.040 against
the W181 reference. Its candidate CPU batch p95 was 33.83 ms both
times. These mainland controls exercise Ground, outside this worker's
model change.

The full serial command below ran for 816.659 s. It reported **2,839
passes, 7 failures and 2 skips out of 2,848 tests**. The two W276 tests
passed. The seven failures were the Ribeira timing case and its parent
(paired wall/CPU 1.058/1.049), two W273 dam control and claim tests,
the W274 Carrapatelo claim test, and the shared landmark placement
and survey regeneration tests.

```powershell
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

In the locally decoded v5, v6, v7, v8 and v10 owner tile, the runway
way was present and the existing subgrade gave 2.25 m ASL at station
420 m and offset 104 m. The terrain build left every sample in each
decoded collision grid unchanged.

### Integration requests

- Replay `test/landmarks-ilhas/w276-cameras.json` on v10 at High.
  Its poses are on the coastal service road under the platform, 600 m
  seaward of the fascia, and at 325 m ASL looking diagonally along the
  extension. All use 21 June 2026 at 15:00, `clear_nortada`.
  Use the capture runner's PNG mode for the offshore view. The checks
  here use Node geometry and decoded tiles. Browser appearance and GPU
  timings are pending.
- The landmark and existing ground cut work on the published tiles.
  For a future grade correction, the extension spans bake L2 cells
  `1/0/-3` and `1/0/-2` (zone/bx/by). In the v10 L0 tile
  `1/0/5/-33`, VR1 way 26139849 has 13 samples under the deck footprint
  at 56.62–57.32 m ASL, over reconstructed terrain at
  26.56–55.24 m ASL. Those heights intersect the structure.
  Grade the VR1 crossing and linked approaches from ground or road-level
  controls independent of the deck-contaminated DEM. Review the
  coastal access road transition to the beach as part of the same
  survey. Preserve the runway and taxiway elevations.

### Enum requests

None.

## Wave 30 (W289)

### São Miguel survey and models

Four surveyed exterior models cover the south-west shore of Lagoa das
Furnas and the civic centre of Ribeira Grande. The local `features-v4`
OSM rings give the plan edges and centroid. The surrounding path samples
and decoded v10 terrain give the vertical datum. Architectural heights,
stair dimensions, ornament and the detailed partition of each footprint
are working estimates. Coordinates are metric and the rotations use grid
north.

| Landmark | OSM building | Mapped envelope in facade coordinates | Anchor ASL | Estimated model top above anchor |
|---|---:|---:|---:|---:|
| Nossa Senhora das Vitórias | 185272669 | 13.41 × 19.66 m | 287.004 m | ≈24.0 m |
| Paços do Concelho | 543399556 | 19.94 × 13.81 m | 21.012 m | ≈17.8 m |
| Matriz de Nossa Senhora da Estrela | 185489940 | 31.15 × 53.15 m | 35.604 m | ≈27.1 m |
| Igreja do Espírito Santo / Misericórdia | 1350378199 | 22.76 × 17.76 m | 28.780 m | ≈12.5 m |

- The 1886 funerary chapel uses a dark, warm basalt palette with lighter
  surrounds, real pointed apertures, an open three-sided porch, a steep
  roof and a tapered front spire with corner pinnacles. The published
  14.19 × 10.28 m figure refers to a smaller architectural envelope than
  the extracted building way. The model uses the mapped outline including
  the porch and keeps the existing wooded garden, paths and lake surface.
  [Regional tourism inventory](https://www.visitazores.com/en/explore/nossa-senhora-das-vitorias-chapel) ·
  [Mata-Jardim José do Canto](https://www.matajosedocanto.com/) ·
  [Plan and glazing reference](https://en.wikipedia.org/wiki/Chapel_of_Nossa_Senhora_das_Vit%C3%B3rias_(Furnas))
- The Paços have twin stair flights to the entrance, basalt balusters,
  a whitewashed main body, the open vaulted passage of the bridge wing
  and a clock tower on its right. The surveyed civic inventory distinguishes
  these three volumes. The municipal photo supplies the square-facing
  composition. [Regional inventory 22.220.108](https://www.iac-azores.org/arquivo/iac2018/projetos/IPIA/smiguel/ribeira-grande-fichas/22_220_108.html) ·
  [Municipal reference](https://www.ribeiragrande.pt/geo/camara-municipal-da-ribeira-grande/)
- The Matriz has three portal and window modules, a large pediment with
  the star and aedicule, paired belfry apertures on each stage and a
  full-width stair at the church front. The rendered lower plaza paths
  and approach remain Ground and Life surfaces. [Regional inventory 22.220.123](https://www.iac-azores.org/arquivo/iac2018/projetos/IPIA/smiguel/ribeira-grande-fichas/22_220_123.html) ·
  [Matriz photograph](https://commons.wikimedia.org/wiki/File:Matriz_da_Ribeira_Grande,_Igreja_de_Nossa_Senhora_da_Estrela,_Ilha_de_S%C3%A3o_Miguel,_A%C3%A7ores.JPG)
- The Misericórdia has the slightly convex west frontage with twin doors,
  pilasters, a broken shell cornice and a curved crest. Old hospital way
  `204771545` is a neighbouring survey reference and retains its own building.
  [Regional inventory 22.220.118](https://www.iac-azores.org/arquivo/iac2018/projetos/IPIA/smiguel/ribeira-grande-fichas/22_220_118.html) ·
  [Municipal inventory](https://www.ribeiragrande.pt/geo/igreja-do-espirito-santo/)

### Interfaces

`createLandmark(id, ctx, tier?)` returns the existing island `THREE.LOD`
wrapper or a group with the requested tier (`0`, `1`, `2`). At High the
Near/Middle and Middle/Far thresholds are 110/340 m for the chapel,
145/370 m for the Paços, 185/460 m for the Matriz and 125/320 m for the
Misericórdia. The model builder batches recessed apertures, masonry,
stairs and mouldings by the existing island material keys. Per-model
tints reuse the current palette API. Streamed mounts start with a compact
untextured silhouette that anchors the tile's bounds. The shared island
idle scheduler prepares the selected detailed tier and retains the
silhouette until the tier is ready.

`build(tile, opts?)` adds `data.claims: string[]` for the two affected
L0 tiles. A model becomes visible only after a worker payload contains
its exact building ID, `BF.LANDMARK` and the matching `landmark` value.
The legacy Machico and Pico paths keep their existing payloads. Stairs
are model geometry. The player's collision still comes from the current
tile grid and building footprints, including at the town-hall passage.

`collectW289Survey({ featuresDir = 'data/features-v4', tilesDir } = {})`
returns `Promise<{ registry, layouts }>`. `surveySites` exports the four
independent placement audit definitions. The CLI regenerates only the
two small W289 data modules. The survey reads building and approach
geometry, then samples the terrain for the absolute seat. OSM data
© OpenStreetMap contributors, ODbL.

### Verification

```powershell
node client/landmarks/ilhas/w289-survey.mjs
node test/landmarks-ilhas/w289-evidence.mjs
node --test --test-concurrency=1 'test/landmarks-ilhas/**/*.js'
node test/landmarks-ilhas/w289-timing.mjs
node --test '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The final island module run used Node 24.19.0 and passed 220 of 220
tests in 19.973 s. The W221, W248, W266 and W276 tests passed. The two
Furnas fumarole meshes and transforms are byte-identical to `24b1834`
at each tier. Across the four surveyed structures, the largest centroid
error was 0.05 mm and the largest axis error was 0.00213°. The geometry
checks cover the chapel's spire and lancets, the clock and open passage,
the stair flights, the Matriz belfry and both Misericórdia portals. A
separate mesh-to-OSM plan check includes projecting stair flights and
trim. After fitting the Matriz stair toe behind the mapped approach,
the largest mesh centroid error was 2.611 m and the largest mesh axis
error was 0.217°. The eight W289 tests passed that follow-up in 0.964 s.
Read-only checks on v5, v6, v7, v8 and published v10 decoded both owner
tiles in each edition and returned empty W289 claims in all ten cases.

| Landmark | Near triangles / draws | Middle triangles / draws | Far triangles / draws |
|---|---:|---:|---:|
| Vitórias | 2,759 / 7 | 2,027 / 7 | 1,087 / 7 |
| Paços | 3,071 / 6 | 2,215 / 6 | 1,779 / 6 |
| Matriz | 4,695 / 7 | 3,519 / 7 | 2,711 / 7 |
| Misericórdia | 1,250 / 5 | 1,065 / 5 | 609 / 5 |

The paired High-preset first-build probe includes the Ground, Buildings
and Props worker path and main-thread scene mounting, traversing and
claim admission through the headless geometry adapter. The comparison
uses the original v10 tiles with the `24b1834` island module and in-memory
v10 claims with W289. Under shared desktop load, ten alternating pairs
of 64 chapel builds and 14 civic-centre builds per variant gave the
following medians. Ratios are medians of the paired observations.

| Owner L0 | Thread CPU before → after | Paired CPU ratio | Wall before → after | Paired wall ratio |
|---|---:|---:|---:|---:|
| `4/0/11/43` | 4.891 → 4.883 ms | 0.979 | 5.021 → 5.074 ms | 1.012 |
| `4/0/-21/59` | 32.357 → 32.929 ms | 0.999 | 33.335 → 33.129 ms | 1.003 |

The isolated v7 waterfront gate passed twice (7/7 in 152.266 s and
7/7 in 136.979 s). Each site ran 396 first builds per variant against
the W181 reference. On those runs the largest paired wall ratio was
1.054 at Ribeira and the largest paired CPU ratio was 1.043, also at
Ribeira. Timings were measured under desktop load.

The evidence script generated 16 matched plan and elevation PNGs.
All nine camera positions clear the decoded terrain and nearby baked
footprints. Their view axes clear the rendered Ground and Buildings
triangles on the approach. Prop and Landscape crown envelopes give a
minimum normalised camera separation of 1.83 (1.0 at the envelope).
The four eye cameras are 1.70 m above the local surface, the four aerials
are 62 m above it, and the chapel's across-lake ray hits the spire.
Integrated browser appearance, actual draw submission, dynamic
obstacles and GPU timings remain unmeasured.

The requested serial repository run finished in 1,109.820 s with
**2,940 passes, 5 failures and 2 skips out of 2,947 tests**. The v7
waterfront timing gate passed in that run as well (116.737 s for the
paired gate). Two failures are expected while the shared placement
fixture is pending. `placement-audit.test.js` reports 680 fixture rows
against 695 registry entries. `survey-generation.test.js` reports:

```text
Missing survey controls for elevador-do-bom-jesus, ponte-516-arouca, mosteiro-de-arouca, torre-de-centum-cellas, castelo-de-pinhel, torre-de-dornes, castelo-mendo, capela-de-nossa-senhora-da-rocha, loios-e-palacio-cadaval, mosteiro-de-flor-da-rosa, ponte-romana-de-vila-formosa, capela-de-nossa-senhora-das-vitorias, pacos-do-concelho-da-ribeira-grande, igreja-matriz-da-ribeira-grande, igreja-da-misericordia-da-ribeira-grande
```

The other three failures are outside the W289 paths. The Cabo da Roca
shore-toe continuity assertion found −1.35 m samples and missed rays
(`test/landscape/headlands.test.js:196`). The Espichel ramp ownership
probe failed its Ground comparison (`test/landscape/island-artefacts-round2.test.js:31`).
The Cabo da Roca Cliff worker and synchronous mesh digests differed
(`test/landscape/w257-cliffs.test.js:36`).

### Integration requests

- In `client/landmarks/audit/survey-controls.mjs`, add
  `import { surveySites as ilhasW289 } from '../ilhas/w289-survey.mjs';`
  and spread `...ilhasW289` into `surveySites`. Regenerate the shared
  fixture with its existing generator.
- Refresh v10 L2 cells `4/0/2` (chapel, owner L0 `4/0/11/43`) and
  `4/-2/3` (civic centre, owner L0 `4/0/-21/59`), then refresh the place
  index. Older tiles keep the generic buildings. The in-memory v10
  encode/decode test verifies the exact claim hand-off for all four IDs.
- The scoped extract found no mapped heritage walls under the proposed
  replacement geometry. Generic church embellishments respect the same
  `BF.LANDMARK` flags. No new `lineIds` are required.
- Replay [the nine camera poses](../../../test/landmarks-ilhas/w289-cameras.json)
  after the claims are published. The open-water chapel pose uses PNG
  capture mode. The comparison PNGs are CPU plan/elevation projections
  against the generic v10 building meshes.
  [Evidence directory](../../../test/landmarks-ilhas/evidence/w289/)

Expected fixture rows in projected metres:

```json
[
  ["capela-de-nossa-senhora-das-vitorias", 4, 6106.42, 22225.81],
  ["igreja-da-misericordia-da-ribeira-grande", 4, -10513.40, 30238.27],
  ["igreja-matriz-da-ribeira-grande", 4, -10472.97, 30364.96],
  ["pacos-do-concelho-da-ribeira-grande", 4, -10609.07, 30287.26]
]
```

### Enum requests

None.

## Wave 30 (W297)

### Pico do Arieiro

The floating disc belongs to the `viewpoint` part of `pico-do-arieiro`.
`radar()` in `sites-geometry.js` put the disc and railing at the radar's
streamed summit anchor. The disc used the legacy survey Y offset of 0 m
despite being 37.5 m away in plan. The v10 tile `1/0/-24/-25` puts the
radar anchor at 1,815.761 m ASL and the ground at the disc centre at
1,803.811 m. The former underside floated 11.800 m above the centre.
The mapped point is the summit viewpoint (OSM node `299984803`).
Ninho da Manta is a separate viewpoint along the PR1 and is a reference
for the site context. The wall is a procedural approximation fitted to
the streamed grade.
[Visit Madeira summit](https://visitmadeira.com/pt/onde-ir/madeira/cordilheira-central/pico-do-areeiro/)
· [IFCN PR1 route](https://ifcn.madeira.gov.pt/images/Doc_Artigos/Percursos_Pedestres/PR1.pdf#page=2)

The viewpoint surface now sits at 1,805.127 m ASL, 0.10 m above the uphill
opening and 11.004 m below the old surface. Its circular basalt retaining
wall reaches into the slope.
The radar's white base and its dome keep the surveyed 16 m rise, with a
new basalt footing extending to terrain across the former 3.382 m gap.
The separately mapped pedestrian terrace (OSM way `490921273`) had a
maximum 16.996 m gap at its outline vertices. Its surface now follows
the terrain inside that outline. The four generic summit buildings
around the Pousada, including retail way `490907708`, already reach
ground. Both survey files match their `HEAD` blobs byte for byte. The
game continues to use the collision height of the streamed terrain.

### Interfaces and replay

`createLandmark(id, ctx, tier?)` and `disposeLandmark(object)` keep their
existing signatures. The island plugin seats the model in
`onTileAdded(key, group, payload)`. Its internal
`seatArieiro(root, tile, { position, index }, offset = root.position, yaw = root.rotation.y)`
reads the L0 terrain grid for the retaining walls and the live terrain
triangles for the terrace. The tile-backed gallery calls the same code.
The standalone gallery uses the survey-frame preview. Seating changes
geometry in place so the tile retains ownership of its resources.

The CPU test replays the [Arieiro cameras](../../../tools/qa/cameras/tour-w41.json).
For `arieiro-disc`, use 32.7353° N, 16.9286° W, 1,812.920 m ASL, fly,
yaw 0.60, pitch −0.12, 21 June 2026 at 15:00, High, FOV 67° and 1,280 × 720.
The old capture is `logs/tour-w41/arieiro-disc.png`. The ray at pixel
(861, 256) hit the old basalt cylinder at 1,815.995 m ASL. It missed the
tile meshes built by Ground, Buildings and Decor. The baseline uses
`sites-geometry.js` from commit `6a131c2` and the same v10 tile. After seating, that
ray sees open sky and a vertical ray lands on the lowered deck. The ray
replay covers static geometry. No browser was launched.

### Verification

The v10 replay checked 107 radar and 32 viewpoint wall stations and the
midpoints between them against the rendered ground. The worst exposed
foundation heights were 3.382 m (radar) and 2.146 m (viewpoint). The
288 terrace triangles clear the terrain by 0.015 m at all tested vertices
and centroids. The four generic building bases are at least 0.442 m
below the terrain at their outline vertices. The decoded v5–v10 control
tiles all carry both the radar claim and the pedestrian terrace record.

```powershell
node --test test/landmarks-ilhas/arieiro.test.js
node --test --test-concurrency=1 'test/landmarks-ilhas/**/*.js'
node --test --test-concurrency=1 --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

Node 24.19.0 passed all 221 island checks in 34.40 s.
The isolated waterfront runs each passed all 7 checks under shared
desktop load, in 208.32 s and 263.72 s. The current Ground builder was
paired against W181 (`a7d71b8`), with 396 first builds per variant and
site.

| Site | Run 1 wall p50 ratio / CPU ratio | Run 1 CPU batch p95 (ms) | Run 2 wall p50 ratio / CPU ratio | Run 2 CPU batch p95 (ms) |
|---|---:|---:|---:|---:|
| Ribeira | 1.042 / 1.038 | 44.33 | 1.021 / 1.010 | 46.83 |
| Ribeira das Naus | 1.016 / 1.045 | 39.17 | 1.045 / 1.030 | 46.83 |
| Cais do Sodré | 0.957 / 0.956 | 41.67 | 1.068 / 1.014 | 41.67 |
| Gaia | 0.953 / 0.970 | 20.83 | 1.048 / 0.990 | 23.50 |
| Aveiro | 0.994 / 1.043 | 39.17 | 0.979 / 0.993 | 44.33 |

The serial repository suite completed in 2,275.21 s with 2,995 checks,
2,993 passes, zero failures and two skips. The full-suite waterfront
wall ratios were 1.055, 1.030, 0.996, 0.946 and 1.005 in table order.
The corresponding absolute CPU-batch p95 times were 46.83, 34.00,
41.67, 18.33 and 41.67 ms/build under load. The Buildings benchmark
reported paired wall and CPU ratios of 1.0038 and 0.9992.

### Integration requests

No rebake cells. The runtime changes use the existing L0 tile
`1/0/-24/-25` (parent L2 cell `1/-2/-2`) and require no pipeline update.

### Enum requests

None.

## Wave 30 (W309)

### Piquinho summit

The cobblestones in the eye-level capture came from the Ground path
batch. The six local OSM ways are tagged `highway=path` and
`surface=rock`. The current bake maps that surface to `SURF.SETT`,
so the `gnd.sett` shader draws stone courses. The older summit patch
also used the island masonry texture. Its surveyed frame was 2,332.71 m
ASL, but Engine mounted it at 2,347.27 m on the current tile. The
old apex was consequently about 2,365.64 m ASL and the patch crossed
the current ground at its edges.

An independent ray probe of the v10 Ground buffers used the rounded
HUD position from the original eye capture (38.46847, −28.39935,
2,328 m ASL). Of 44 sample pixels across the lower view, 34 first hit
`gnd.sett` and 10 first hit `gnd.terrain`. The path hits occupy the
left side, where the capture shows the regular stones.

The L0 model now uses the live terrain triangles and their elevations.
The cone gains tapered, seeded relief and a feathered metric material
with dark basalt, oxidised scoria, clinker normals, sparse lichen and
wetness. The outer crater retains its existing elevations. The material
accents DEM slopes that face the crater floor within the summit elevation
band. The plugin gives verified rock-path batches the same material
while preserving their geometry. A separate bounded clinker batch,
the survey marker and two faint steam traces are seated on the rendered
surface. The traces give an indication of fumarolic activity. Their
positions are procedural approximations. The gallery uses the previous
survey sample grid when no streamed elevation is available.

The park inventory places the peak at 2,351 m ASL and gives the upper
crater an average diameter of about 550 m at 2,250 m ASL. Those absolute
height and scale controls, together with the local terrain, determine
the model. The Azores Geopark identifies fumarolic activity at the summit
and on the east slopes. OSM node 1070491938 supplies the same peak
elevation, and node 6255638249 anchors the physical survey marker.
[Azores Natural Parks](https://parquesnaturais.azores.gov.pt/pt/parques/5/geodiversidade) ·
[Azores Geopark geological note](https://www.azoresgeopark.com/media/docs/GEO%2033_25NOV2013.pdf#page=1) ·
[SIARAM site description](https://siaram.azores.gov.pt/vulcanismo/Montanha-Pico/_texto.html)

### Interfaces and verification

`createLandmark(id, ctx, tier?)` and `disposeLandmark(object)` retain
their signatures. The island worker's `build(tile, opts?)` signals
`data.summitRockPaths: true` only for audited L0 trail batches.
`applySummitSurface(ctx, group, payload)` returns a cleanup function
when it mounts an overlay or replaces a trail material. The cleanup
detaches and disposes its own geometry and restores the trail material.
The ground vertices, indices and collision grid stay as published.

The High v10 replay used six L0 tiles around owner `3/0/-69/-40`.
The highest terrain sample near the crest was 2,351.162 m ASL before
the change and 2,351.281 m ASL on the sculpted surface. At a 63 m radial
section the test measured eight bumps above a 10 cm prominence
threshold at roughly 6–12 m horizontal scale. The full set had four
lava overlays totalling 10,852 triangles, 1,116 tinted crater-rim
vertices, three repainted trail batches and 686 accent triangles,
including 33 clinker instances at High. Compared with 1,190 triangles
for the old model, this adds 10,348 triangles, or 1.99% of the High
island catalogue. The ray test measured 0.888 m of added relief at the
eye-level camera anchor. The player's collision continues to use the
published DEM, so feet can intersect the sculpted surface there.

All buffers and transforms for the other 168 landmarks matched the
`62a321b` reference at all four presets. Gallery triangle totals were
421,950 → 422,198 at Low, 479,239 → 479,649 at Medium,
521,091 → 525,301 at High and 533,007 → 537,433 at Ultra.
The same three trail batches were identified in each of v5, v6, v7, v8,
v9 and v10. The island suite passed 225 of 225 tests in 35.200 s on
Node 24.19.0.

The isolated v7 waterfront gate passed 7 of 7 checks in 165.287 s and
7 of 7 in 142.945 s under shared desktop load. Each lane used 396
first tile builds per variant against W181 (`a7d71b8`).

| Site | Run 1 wall / CPU ratio | Run 1 CPU batch p95 | Run 2 wall / CPU ratio | Run 2 CPU batch p95 |
|---|---:|---:|---:|---:|
| Ribeira | 1.022 / 1.028 | 44.33 ms | 1.025 / 1.039 | 41.67 ms |
| Ribeira das Naus | 1.004 / 0.991 | 36.50 ms | 1.007 / 1.005 | 33.83 ms |
| Cais do Sodré | 0.978 / 0.969 | 44.33 ms | 1.041 / 1.048 | 41.67 ms |
| Gaia | 0.967 / 0.941 | 18.33 ms | 0.947 / 0.952 | 18.33 ms |
| Aveiro | 1.002 / 1.039 | 39.17 ms | 0.993 / 1.008 | 36.50 ms |

The standard material shader fixture with the Sky patch linked on
native ANGLE D3D11 on an RTX 5080. Clinker took 414 ms, the lava
overlay 405 ms, and the trail 388 ms. The two-vent steam shader
linked in 32 ms. These are native fixture link times under desktop
load. The browser renderer and its actual frame cost remain unmeasured.

The requested serial repository run completed in 1,835.315 s with
3,062 passes, 4 failures and 2 skips out of 3,068 checks. The W309 cases
passed. The two Engine results for the same per-pass renderer count
test raised a null `map` error at `client/engine/frame.js:93`. The two
Ground results were Cais do Sodré and its parent waterfront gate.
Cais do Sodré measured paired wall and CPU ratios of 1.113 and 1.079
against limits of 1.055 and 1.02 and a candidate CPU batch p95 of
41.83 ms under load. The two isolated passes are recorded above.

```powershell
node --test --test-concurrency=1 'test/landmarks-ilhas/**/*.js'
node --test --test-concurrency=1 '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

### Integration requests

No rebake cells. Replay `pico-summit` (38.4685, −28.3990, yaw 0,
pitch −0.30, eye offset 1.7 m), `pico-summit-air` (38.466254,
−28.400721, yaw −0.54, pitch −0.35, eye offset 90 m), and the
`pico-from-madalena` and `pico-mountain-air` controls with the
stored clearance settings at 15:00 on 21 June 2026, High. The Node
tests cover the normal worker and tile mount path. Browser appearance
and GPU timings remain unmeasured.
[`tour-w47.json`](../../../tools/qa/cameras/tour-w47.json)

### Enum requests

None.

## Wave 40 (W323)

### Criação Velha

The walking pose (38.51, −28.53) falls on unclassified land in v10
tile `3/0/-91/-31`. The original detailed mesh already existed.
The closest wall segment was 86.87 m away. The field planner treated
the gap as pasture and could plant a hedge across it.

The shared planner in `client/props/island-fields.js` now derives a
small extension from clipped vineyard areas 180637141 and 180876444.
It requires both parcels, extends at most 58 m from the eastern tip
of the first and stops above the second. Only default cover on gentle
ground qualifies. Existing road, building and hard-cover masks still
apply. The added plots are a procedural inference. No surveyed
individual wall positions are claimed.

The public APIs remain `planPicoFields(tile)` returning a plan or
undefined, `picoMeshes(plan, detail = 1)` returning mesh buffers and
`build(tile, opts = {})` returning the island payload. The same mask keeps
pasture strips off the extension and paints the existing dark lajido
overlay. The current dry stone material, gated wall geometry, low vines
and seasonal leaf shader already implement the required appearance.
The static mill survey and other island landmarks are unchanged.

At eye level the tile now contains 900 instead of 848 plots. There are
122 wall segments within 60 m, the nearest at 2.99 m. High wall and
plant triangles changed from 21,230 / 14,900 to 22,568 / 15,928.
The overlay reuses 33,820 terrain triangles. The aerial control
`pico-currais-criacao-velha` at 38.518, −28.539 retains 1,491 plots,
31,940 wall triangles and 27,024 plant triangles on `3/0/-92/-29`.

Run `node --test test/landmarks-ilhas/criacao.test.js` for the
decoded v10 walking view, mask and residential exclusion. See the
Props W323 entry for paired ANGLE timings and validation totals.

### Integration requests

Capture `is-pico-vineyards` and `pico-currais-criacao-velha` to check
the field edge and visibility across LODs. The inference applies only
at L0. There are no rebake cells or enum requests.


## Wave 40 (W330)

### Santana

`thatchedHouses(g, { parts }, entry, detail)` still builds one child per
surveyed footprint through `createLandmark('casas-de-santana', ctx)`.
The existing five positions, elevations, rotations and long axes are
unchanged. The two roof slopes have their own inner faces, edge thickness,
straw UVs and a dark ridge. The white gables face out at both ends.
Red doors, blue surrounds and alternating red/blue bargeboards and
window frames are procedural. The survey does not specify which end
has an entrance, so both ends receive the joinery.

The five houses use four materials and twenty meshes in total. Low has
320 triangles. Medium adds tufted eaves, divided lights and attic windows
(810 triangles). High and Ultra add finer eaves, hinges and door handles
(1,352 triangles). Dark joinery and the ridge use vertex tint in the
straw batch. No separate shader patch or texture asset is needed.

Run `node --test test/landmarks-ilhas/santana.test.js` for face winding,
paint area at both ends, placement and triangle counts. The gallery
digests in `piquinho.test.js` now include the revised Santana geometry.
The original total triangle budgets remain in force.

### Integration requests

Review `k-santana-eye` and `k-santana-air` in
`tools/qa/cameras/santana-gorreana-w75.json`. Check gable visibility
and eave contact in the integrated scene. No rebake or enum changes.
See the W330 section of Props for the shared validation and native
ANGLE replay.

### Validation totals

- Props and island landmarks passed 309/309. Both isolated waterfront runs passed 5/7 with failures at Ribeira and its enclosing test.
- Full suite once with `NODE_OPTIONS=--max-old-space-size=4096` and `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`: 3,132 tests, 3,130 passed, 0 failed, 2 skipped in 2,560.573 s (exit 0). The isolated Ribeira failures did not recur in this run.

## Wave 40 (W346)

### Scope and audit

Seven existing models now have three distance levels through the package's
existing createLandmark(id, ctx, tier?) and disposeLandmark(object) API.
No change to the registry, placement, terrain, collision, night shaders,
claims, public signatures or tile format. No data regeneration is needed.

[Pre-change scores](../../../test/landmarks-ilhas/w346-before.csv) cover
169 entries. Run node test/landmarks-ilhas/w346-audit.mjs for the current
CSV. The local Three fixture counts High near triangles including instances
and distinct material objects. The denominator is the primary signed ring
area including courts when available, otherwise the survey rectangle or
the radius disc as indicated per row. The latter two are proxies, particularly
for long routes and distributed sites. The shared audit's sampled horizontal
surface overlap would compare roofs and terrain rather than the surveyed
plan, so this audit uses the source polygons directly.

Code digits 1-4 are manual binary observations of openings, shaped roof,
mouldings or projecting courses, and tower. Digit 5 estimates how many
quarters of the design come from a repeated template. Site rows use dashes
for non-applicable architecture and rank separately. The heuristic is
10 log2(1 + triangles/m²) capped at 30, five per material up to 20,
7.5 per architectural feature and five per bespoke quarter. This favours
small, dense buildings and cannot detect misplaced detail. The ten lowest
pre-change architectural scores were as follows.

| Building | Score | Triangles/m² | Materials | Code |
|---|---:|---:|---:|---|
| Fortaleza do Pico | 39.15 | 0.1214 | 2 | 00010 |
| Forte de São Brás, Ponta Delgada | 41.45 | 0.3151 | 3 | 10001 |
| Pico Ruivo shelter | 44.58 | 0.9420 | 4 | 11004 |
| Monte Palace ruin, Sete Cidades | 47.73 | 1.8746 | 3 | 10002 |
| Palácio dos Capitães-Generais | 49.08 | 0.5781 | 4 | 11104 |
| Quinta Vigia | 49.88 | 0.9838 | 4 | 11003 |
| Casa Colombo | 51.89 | 2.2254 | 4 | 11004 |
| Funchal town hall | 53.46 | 1.1382 | 4 | 11104 |
| Mercado da Graça | 56.23 | 1.1781 | 4 | 11002 |
| Palácio de Santana | 59.39 | 1.2796 | 4 | 11103 |

São Brás still warrants a dedicated close street pass. The ruin's repeated
open floors, the large market roof and the two garden residences are
reasonable at overlook or garden distance. Praia da Vitória (82.77) and
Vila do Porto (61.78) took priority over these because the old generic
frontOf fallback placed their frontages along a bounding box in empty
space, including the stair and bell tower. The same issue affected
Funchal, Angra and Casa Colombo. The shelter previously decorated only
the short side wing.

### Construction and references

The surveyed street edges now define a tangent and outward normal.
Masonry returns, lintels, sills, string courses and rails use instanced
boxes. Panes, oval insets and fine bars share material batches. These
are shallow recesses between projecting jambs, without walkable interiors.
The existing roof clipper preserves the mapped shell and holes. The
middle tier drops most fine joinery, the far tier keeps the main openings
and skyline. The quality setting scales the switching distances. All
finishes use the existing island materials. The gallery regression digest
now includes these seven models, retaining the previous triangle ceilings.

- [Funchal, University of Madeira architectural study, p. 54](https://digituma.uma.pt/server/api/core/bitstreams/56c7c68c-b2c7-4885-a40b-7e05a4880628/content#page=54).
  The square elevation has eleven upper balcony bays over the entrance
  floor, grey stone surrounds and a simplified armorial panel. The facade
  replaces the older three equal rows. OSM relation 8635306.
- [Pico Ruivo, trail authority](https://visitmadeira.com/en/what-to-do/nature-seekers/activities/hiking/pr-12-vereda-do-pico/)
  and [shelter photographs](https://commons.wikimedia.org/wiki/Category:Casa_de_Abrigo_do_Pico_Ruivo).
  Low masonry, sheltered entrance, chimney and projecting tile edges.
  OSM way 214474307.
- [Porto Santo Biosphere Reserve, museum inventory](https://portosantobiosfera.madeira.gov.pt/pt/patrimoniocultural/patrimonio-imovel/museus.html).
  Casa Colombo has slatted shutters, an oval light, stone window frames
  and paired eave bands. OSM way 669489192.
- [Praia da Vitória municipal history](https://www.cmpv.pt/index.php?op=39).
  Paired external stair flights, covered landing, upper entrance and open
  belfry. Way 195871889, square 169321156. The stair is architectural
  detail attached to the wall, not a new walkable surface.
- [Azores Presidency](https://portal.azores.gov.pt/en/web/palacios-da-presidencia/palacio-dos-capitaes-generais)
  and [regional heritage mapping, p. 22](https://poacores2020.azores.gov.pt/wp-content/uploads/2016/10/Mapeamento-Cultura-PO-A--ORES-20201.pdf#page=22).
  Angra's former college uses long ranked elevations, a central portal,
  pilasters and a projecting balcony. Relation 9495969.
- [Santa Maria architectural inventory 11.24.102](https://www.iac-azores.org/arquivo/iac2018/projetos/IPIA/smaria/vilaporto_fichas/11_24_102.html).
  Distinguish the convent wing from the church front, with an open bell
  stage above the porter's entrance, oculus and cross. Relation 12941312.
- [Madeira cultural inventory, p. 8](https://www.idr.madeira.gov.pt/m1420/Downloads/Regulamentos/M1420-14-2020-10/Anexo_Ia_Mapeamento_RAM_Cultura.pdf#page=8)
  and [regional culture directorate](https://cultura.madeira.gov.pt/fortaleza-de-sao-joao-baptista-do-pico).
  Fortaleza do Pico retains its four mapped bastions and descending wall
  toes, with a continuous projecting cordon, merlons, corner sentry
  boxes and framed openings on the inner range. Way 146247418.

The plans are the package's local OSM surveys. Details including turret
profiles, exact stair dimensions, interior roof pitches and unsurveyed
window counts are procedural estimates. No external assets were copied.

### Measurements

High fixture counts, per visible tier. Distances are in metres at High.

| Model | Before | Near | Middle | Far | Near draws | Switches |
|---|---:|---:|---:|---:|---:|---|
| Funchal | 1860 | 3096 | 1414 | 232 | 6 | 125 / 350 |
| Shelter | 215 | 997 | 619 | 179 | 7 | 70 / 200 |
| Colombo | 297 | 1203 | 521 | 149 | 7 | 65 / 190 |
| Praia | 1414 | 1546 | 1084 | 682 | 10 | 95 / 250 |
| Angra | 2002 | 3754 | 972 | 250 | 6 | 135 / 390 |
| Vila do Porto | 1298 | 1774 | 1028 | 370 | 9 | 105 / 305 |
| Pico fort | 360 | 2388 | 2268 | 984 | 6 | 155 / 420 |

All seven remain below 60,000 triangles and four materials or fewer.
The gallery totals including all resident tiers are 442114, 497219,
542573 and 554705 from Low to Ultra. No browser was launched. Counts
are not a measurement of the +0.2 ms High ANGLE p95 requirement.

- node --test --test-concurrency=1 "test/landmarks-ilhas/**/*.js"
  passed 234/234, zero skips, 32179.6367 ms. The seven new tests check
  repeated creation, all tier heights, shell bases or retaining wall
  centres, detail instances, draw bounds and decreasing triangle counts.
- node test/landmarks-ilhas/w346-poses.mjs regenerates the seven
  [camera poses](../../../test/landmarks-ilhas/polish-w341.json).
  node tools/qa/pose-check.mjs test/landmarks-ilhas/polish-w341.json
  reports no bad poses on tiles-v10 after raising the shelter view.
- Two isolated runs of node --test --test-concurrency=1
  "--test-name-pattern=v7 waterfront terrain" test/ground/waterfront.test.js
  passed 7/7 each in 164248.2476 and 163607.3327 ms under shared load.
  Against a7d71b8 the paired CPU ratios in Ribeira, Ribeira das Naus,
  Cais do Sodre, Gaia and Aveiro order were 1.008/1.042/0.973/0.957/0.977
  and 1.066/1.001/1.028/1.001/1.014. Candidate CPU batch p50 values in
  ms/build were 28.67/28.50/26.00/13.00/31.17 and
  31.17/26.00/28.67/13.00/31.33. These are ground controls only.
- Full suite once with NODE_OPTIONS=--max-old-space-size=4096 and
  node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
  reported 3229 tests, 3227 passed, 0 failed, 0 cancelled, 2 skipped
  in 1793759.0799 ms.

### Integration requests

The shared tools/qa/cameras/polish-w341.json already contained W341
poses and lies outside W346 ownership. Merge the seven entries from
test/landmarks-ilhas/polish-w341.json or capture that file directly.
Compare the same June afternoon poses before and after, then at 21:30
for material continuity. Check the oblique wall alignment, the open
belfries, stair contact and switch distances. Profile High ANGLE p95
against the previous scene at Funchal town hall and Angra palace
(+0.2 ms maximum). No rebake cells.

### Enum requests

None.

### Round 2

The next six architectural entries in the original audit, excluding the seven
Round 1 sites, now use the same public createLandmark(id, ctx, tier?) and
disposeLandmark(object) API. The internal buildFrontage(g, layout, entry,
tier, ctx) builder reads the original survey rings. All coordinates, claims,
height references, palette assignments, lighting and night uniforms are
unchanged. No rebake, new material family or enum is required.

#### Survey and architectural references

- Forte de S?o Br?s, Ponta Delgada (41.45, OSM relation 12757981).
  [Visit Azores](https://www.visitazores.com/explorar/castle-of-st-blaise)
  and [the S?o Miguel urban geology guide](https://www.azoresgeopark.com/media/docs/Geo_Rota_Urbana_Ponta_Delgada_PT.pdf#page=1).
  Follow the basalt perimeter with a contrasting crown course. The pale
  arched entrance faces the mapped footway on edge 21. The courtyard has
  its own recessed bays. Parapet blocks stand on the 8.9 m deck with their
  returns facing into the plan, leaving the central court open.
- Hotel Monte Palace, Sete Cidades (47.73, way 95965888).
  [RTP A?ores at Vista do Rei](https://arquivos.rtp.pt/conteudos/turismo-nas-sete-cidades/)
  and [the disused building](https://arquivos.rtp.pt/conteudos/degradacao-do-hotel-monte-palace-2/).
  Five exposed concrete bands, irregular pier widths, 48 cm deep shadow
  bays around the rounded end and a 96 cm recessed double-height entrance
  on the long road elevation. The flat roof now terminates at the surveyed
  height instead of relying on a box above the centre of the plan.
- Quinta Vigia (49.88, ways 324051716 and 521953918).
  [Funchal municipal inventory](https://revisaopdm.funchal.pt/images/PDF_SITE/versao_final/RelatorioFundamentacao_Anexo05_MatrizDescritivadasQuintas.pdf#page=8)
  and [architectural description](https://www.municipiosefreguesias.pt/ponto-de-interesse/8808/quinta-vigia).
  Five bays on each floor of the east face, pale pilasters, divided sash
  windows and striped shutter inlays. The mirante is a separate survey
  polygon at its own elevation. Its walls descend to the lower endpoint
  of each mapped edge.
- Mercado da Gra?a (56.23, way 125959638).
  [Local parish](https://www.jf-saopedro-pdl.pt/freguesia/locais-a-visitar/mercado-da-graca)
  and [municipal rehabilitation strategy](https://www.cm-pontadelgada.pt/cmpontadelgada/uploads/document/file/3724/ate1455167_a2.pdf#page=71).
  The arcade follows the oblique Rua do Mercado edge, with inset openings,
  stone fanlight surrounds and MERCADO in the upper frieze.
- Pal?cio de Sant'Ana (59.39, way 125961563).
  [Regional Presidency](https://portal.azores.gov.pt/web/palacios-da-presidencia/palacio-de-santana)
  and [regional culture directorate, garden elevation](https://www.culturacores.azores.gov.pt/ficheiros/pca/20127915239.PDF#page=1).
  The central garden frontage uses both surveyed segments. Paired entrances,
  upper triangular window caps and pale balustrade patterns contrast with
  the red finish. The side bay and rear recess retain their own walls.
- Teatro Municipal Baltazar Dias (60.80, way 117194832).
  [Visit Madeira](https://visitmadeira.com/pt/o-que-fazer/apaixonados-por-cultura/patrimonio/monumentos-e-arquitetura/teatro-municipal-baltazar-dias/)
  and [architectural inventory description](https://www.municipiosefreguesias.pt/ponto-de-interesse/462/teatro-municipal-baltazar-dias).
  Two orders of openings face north towards Avenida Arriaga, with arched
  heads, pilasters, a belt course and blind balustrades. The TEATRO inlay
  spans the actual join between the two north-facing segments.

Door positions, recess depths, signage lettering, balcony patterns and
unsurveyed bay counts are interpretations. The signs are short identifying
words, not reproductions of historic signs. Window backs are opaque. The
relief is cut inward to respect the strict footprint limit. The trim and
letters partition the wall surface and have no offset overlays. Gabled
roofs use the package's shared ridge clipper. Low and Medium omit fine
inlay and most secondary reveals. The middle distance drops fine bars
and side bays, and the far distance retains the main masses and courses.

#### Measurements and verification

High fixture counts per visible tier. Switch distances are metres before
quality scaling. Before counts come from w346-before.csv.

| Site | Before | Near | Middle | Far | Near draws | Height (m) | Switches |
|---|---:|---:|---:|---:|---:|---:|---|
| S?o Br?s | 2388 | 2722 | 1094 | 622 | 3 | 10 | 160 / 425 |
| Monte Palace | 7417 | 5639 | 1277 | 173 | 3 | 19 | 190 / 520 |
| Quinta Vigia | 574 | 1574 | 394 | 286 | 4 | 10 | 140 / 370 |
| Gra?a | 5726 | 2322 | 676 | 214 | 4 | 11 | 130 / 365 |
| Sant'Ana | 1557 | 2099 | 479 | 281 | 4 | 15 | 125 / 350 |
| Baltazar Dias | 2409 | 2993 | 621 | 273 | 4 | 16 | 115 / 320 |

The previous combined gallery hash was verified before editing the models.
The unchanged subset's four hashes were recorded in that same pass and
matched after the change. Only the six named models have new individual
fixtures. The original 5% aggregate limits still apply. The gallery including
all resident tiers totals 439922, 494007, 546241 and 558373 triangles in
Low through Ultra respectively.

- node --test --test-concurrency=1 "test/landmarks-ilhas/**/*.js" passed
  242/242 with no skips in 35651.4823 ms. The six w346-r2 tests examine
  every triangle at all three distances in Low and High, checking vertices,
  centroid, ring crossings, court exclusion, survey contacts, maximum
  recess depth, height, decreasing counts and repeatable geometry.
- node tools/qa/pose-check.mjs test/landmarks-ilhas/r2-input.json --fix
  --out tools/qa/cameras/polish-w346-r2.json accepted all six source poses
  with zero displacement. The temporary input was removed. Repeat with
  node tools/qa/pose-check.mjs tools/qa/cameras/polish-w346-r2.json.
  The final file passed 6/6 on tiles-v10.
- Full suite once with NODE_OPTIONS=--max-old-space-size=4096 and
  node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
  ran in 1805473.885 ms, exit 1. Of 3304 tests, 3301 passed, 1 failed,
  2 skipped for missing Copernicus TIFFs and 0 were cancelled. The only
  failure was the 55 ms Cabo Gir?o cliff preparation budget in Landscape.
  The filtered full-run log did not retain the failing percentile.
  node --test --test-concurrency=1 "--test-name-pattern=High L0 cliff preparation"
  test/landscape/wave19.test.js then passed 1/1 in isolation with seven
  tiles, 237364 triangles and p50/p95 of 27.33/37.91 ms. This does not
  resolve the timing variation. No Landscape or budget changes were made.
- No browser was run. Replay [the six poses](../../../tools/qa/cameras/polish-w346-r2.json)
  at their recorded hours and at 21:30. Check the lettering, openings and
  transitions. Compare High ANGLE p95 against Round 1 at the theatre and
  hotel. The +0.2 ms bound is unmeasured.

### Round 3

Eight new entries plus the requested Sant'Ana review. The original audit
put the nine point-only Terceira chapels at 61.77 each. Five on the Porto
Judeu to Praia route had dated local references and suitable views. The
Horta lodging fort (69.23), Peter Caf? Sport and Portas da Cidade (both
75.00) also had prominent waterfront approaches and detail projecting
outside the plan. These took priority over isolated lighthouses. Monte
Brasil was a 27012-triangle landscape set in the audit. The Funchal
Fortaleza do Pico was covered in Round 1. No separate Pico Island fort
was identified in the island registry. No adjacent plaza or street was
modified.

The public createLandmark(id, ctx, tier?) and disposeLandmark(object)
interfaces are unchanged. Internally island-fronts.js routes eight IDs
through the existing three-level LOD builder, using the existing wetness
and night materials. The fronts reuse the surface partitioning in
frontages.js. Inlays share the wall plane and replace the corresponding
patch of plaster. Roofs, wall returns and opening recesses stay inside
the original polygons. No new dependencies, enums, tile changes, registry
adjustments or rebake.

#### Sources and interpretation

- [Terceira route inventory](https://www.exploreterceiraisland.com/wp-content/uploads/2024/03/ESanto_Ter_webPT.pdf#page=1).
  Five distinct rake profiles, contrasting pilasters, divided windows,
  dated friezes and crown inlays sit below crosses seated on the parapets.
  The dates follow the local festival records for
  [Porto Judeu de Baixo, 1916](https://roteirodesazores.com/festa/imperio-do-porto-judeu-de-baixo/),
  [Galinho, 1933](https://www.exploreterceiraisland.com/mapa-interativo/local/65302/),
  [Fonte do Bastardo, 1913](https://roteirodesazores.com/festa/imperio-da-fonte-do-bastardo/),
  [Cabo da Praia, 1853](https://roteirodesazores.com/festa/imperio-do-espirito-santo-do-cabo-da-praia/)
  and [Tronqueiras, 1930](https://roteirodesazores.com/festa/imperio-do-divino-espirito-santo-das-tronqueiras/).
  The five OSM features are points. Each retains the previous inferred
  3.60 by 4.70 m envelope, yaw and 5.30 m height. Inscription placement,
  profiles and paint are interpretations. The higher Galinho base recalls
  its raised entrance. The projecting stair in the
  [Galinho reference](https://roteirodesazores.com/festa/imperio-do-galinho-do-porto-judeu/)
  would require a separate surveyed plan and was omitted.
- [Portas da Cidade, Visit Azores](https://www.visitazores.com/explorar/portas-da-cidade).
  The two elevations follow the slight shear of the four surveyed corners.
  Three open passages have continuous basalt soffits, impost bands, pale
  spandrels, stepped cornices and two simplified armorial fields. The
  surrounding square belongs to Ground.
- [Peter Caf? Sport, proprietor's exterior and history](https://www.petercafesport.com/cafe/).
  Blue frontage, white joinery and lettering turned toward Rua Jos?
  Azevedo. The separate mapped awning has its own survey datum, corner
  posts and valance. No geometry bridges the street.
- [Forte de Santa Cruz da Horta, Visit Azores](https://www.visitazores.com/explorar/holy-cross-fort).
  The mapped lodging range has a tiled roof, two orders of dark stone
  surrounds, nine bays and a central arched entrance on its waterfront
  face. The enclosure follows the other survey ring down the slope. The
  former detached boxes were removed from the active model.
- [Regional Presidency](https://portal.azores.gov.pt/web/palacios-da-presidencia/palacio-de-santana)
  and [regional culture garden view](https://www.culturacores.azores.gov.pt/agenda/default.aspx?id=49873).
  The references support a pedimented roofline on the recessed central
  block. Restore a white-edged triangular pediment with a red field across
  segments 5 and 6. The inner return tapers away from both re-entrant
  corners. Its summit matches the existing 15 m height. The profile and
  colours are approximations, without sculptural replicas.

#### Verification

High near/middle/far fixture triangles and near mesh counts. Switches in
metres at High. The original aggregate ceilings remain unchanged.

| Site | Near | Middle | Far | Draws | Switches |
|---|---:|---:|---:|---:|---|
| Porto Judeu de Baixo | 815 | 313 | 137 | 4 | 55 / 155 |
| Galinho | 811 | 313 | 137 | 4 | 55 / 155 |
| Fonte do Bastardo | 811 | 313 | 137 | 4 | 55 / 155 |
| Cabo da Praia | 815 | 313 | 137 | 4 | 55 / 155 |
| Tronqueiras | 823 | 313 | 137 | 4 | 55 / 155 |
| Portas da Cidade | 788 | 516 | 396 | 2 | 95 / 270 |
| Peter Caf? Sport | 823 | 169 | 145 | 4 | 75 / 205 |
| Santa Cruz da Horta | 2470 | 486 | 328 | 4 | 155 / 440 |
| Sant'Ana | 2121 | 501 | 303 | 4 | 125 / 350 |

- Before any edits, a temporary harness verified the earlier gallery
  fingerprints and captured the four hashes excluding the eight new IDs.
  All four matched after the changes. Only the eight new IDs and the
  separate Sant'Ana fixture received new model fingerprints. Gallery
  totals including resident levels are 435989 / 487258 / 542474 / 554606
  from Low to Ultra.
- node --test --test-concurrency=1 "test/landmarks-ilhas/**/*.js"
  passed 250/250 in 31904.0456 ms with zero skips. The existing Round 2
  tests now cover 14 buildings. Low and High checks include deterministic
  tier rebuilds, heights, survey vertices, triangle containment and edge
  crossings. Additional controls cover the three open passages, the
  central pediment apex and feet, cross seats, rampart and awning corners.
- node tools/qa/pose-check.mjs test/landmarks-ilhas/r3-input.json --fix
  --out tools/qa/cameras/polish-w346-r3.json wrote the eight final poses
  with no further displacement after reframing Fonte do Bastardo. The
  temporary source file was removed. Repeat with node tools/qa/pose-check.mjs
  tools/qa/cameras/polish-w346-r3.json. All eight passed on tiles-v10.
  The fort view intentionally looks back from over Horta harbour. The
  existing Round 2 Sant'Ana pose also passes.
- One full run with NODE_OPTIONS=--max-old-space-size=4096 and
  node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
  reported 3219 tests, 3204 passes, 13 failures, 2 skips for unavailable
  raw Copernicus TIFFs and 0 cancellations in 1988251.5143 ms (exit 1).
  The Centro import w344-round5.js was unavailable while the suite ran.
  Once present, the failed Heritage wave27 file and eleven Centro files
  (index, nazare, w237, w265, w273, w288, w294, w344 and w344-r2 to r4)
  passed 186/186 in 25845.4769 ms. The remaining Props failure, Pasture L1,
  passed in isolation with node --test --test-concurrency=1
  "--test-name-pattern=island fields bound per-tile" test/props/island-fields.test.js
  (1/1 in 1509.3542 ms, Pasture L1 median 6.18 ms, p90 8.03 ms).
  Its timing variation is unresolved. The focused reruns do not constitute
  a second full run. No other package was edited.
- No browser was launched. Replay [the eight poses](../../../tools/qa/cameras/polish-w346-r3.json)
  and the [Round 2 palace view](../../../tools/qa/cameras/polish-w346-r2.json)
  at their recorded hours and after dusk. Compare the High ANGLE p95 at
  Horta and Ponta Delgada against Round 2. The +0.2 ms bound and rendered
  appearance are unverified.

### Round 4

#### Selection and implementation

- From the original audit, four more point-only Terceira chapels (61.77)
  on village streets and four lighthouse viewpoints (Arnel 63.75,
  Goncalo Velho 65.08, Capelinhos 64.10 and Ponta do Pargo 71.38).
  Also repaired the five Round 3 chapels in place. The other Terceira
  traces have individual surveyed polygons and were left alone. No
  separate Sao Jorge or Graciosa imperio, Pico fort or Pico press house
  entry was found. Monte Brasil is a much larger existing assembly.
  Ribeirinha's separate beacon lies outside the main trace.
- Santo Amaro, Meio da Rua, Merces and Ribeira do Testo join the five
  Round 3 houses. All nine retain the point-house 3.60 x 4.70 m plan,
  5.30 m apex and entrance bearing. Cut a 1.16 m stair into the front,
  with two to five pale treads, coloured risers, returns, soffit and a
  recessed portal. The first riser meets the old foundation line.
  Mirrored cubic curves form the rolled gable shoulders, dip and central
  rise. The close High/Ultra face has spiral inlays, crown and year.
  Lower tiers keep the crest, cross and steps with fewer segments.
  The previous five dates, accent colours and plinth heights are unchanged.
- Light stations follow every surveyed facade segment. Quarters have
  basalt bases, framed openings, cornices and roof returns. Towers emerge
  through their own roof with framed lights, corbelled decks, rails and
  lantern drums. Arnel and Capelinhos use octagonal shafts. Capelinhos
  has open supports and no live glazing. Goncalo Velho and Ponta do Pargo
  have square shafts and pitched roofs. The Madeira gallery's short side
  ends 0.80 m from the beacon axis, inside the 0.83 m wall clearance.
  The middle tier simplifies surrounds and railings. The distant tier
  retains the tower, deck and lantern silhouette.
- High triangles near / middle / far are 1035-1059 / 349-373 / 189
  across the nine chapels, 1577 / 671 / 253 at Arnel, 1194 / 504 / 202
  at Goncalo Velho, 942 / 454 / 172 at Capelinhos and 1669 / 655 / 223
  at Ponta do Pargo. Each tier uses two to four draws. The package
  gallery ceiling applies. Arnel and Goncalo Velho individually exceed
  30% growth over their very sparse original models.

#### References and limits

- Roteiro dos Acores for [Santo Amaro](https://roteirodesazores.com/festa/imperio-de-santo-amaro/)
  (1885 building, distinct from the foundation), [Meio da Rua](https://roteirodesazores.com/festa/imperio-da-rua-da-igreja-ribeirinha/)
  (1898) and [Ribeira do Testo](https://roteirodesazores.com/festa/imperio-da-ribeira-do-testo-do-porto-judeu/)
  (1933). The 1928 date for Merces is inferred from the
  [Feteira caption](https://pt.wikipedia.org/wiki/Feteira_%28Angra_do_Hero%C3%ADsmo%29)
  and is less certain. Paint, scroll shapes and stair proportions are
  interpretations within the existing envelope.
- Autoridade Maritima Nacional station descriptions and views for
  [Arnel](https://www.amn.pt/DF/Paginas/FaroldoArnel.aspx),
  [Goncalo Velho](https://www.amn.pt/DF/Paginas/FaroldoGoncaloVelho.aspx)
  and [Ponta do Pargo](https://www.amn.pt/DF/Paginas/FaroldaPontadoPargo.aspx).
  [Capelinhos architectural inventory](https://www.municipiosefreguesias.pt/ponto-de-interesse/31847/farol-da-ponta-dos-capelinhos)
  and [Faial Natural Park](https://parquesnaturais.azores.gov.pt/pt/parques/3/centro/12)
  inform the tower, double cornice and disused lantern. Roof slopes,
  opening rhythm and widths are approximate.

#### Validation

- Verified the previous gallery fixtures before splitting out the eight
  IDs. The four remaining byte streams matched their pre-edit captures.
  Updated only the eight new and five repaired model fingerprints. Gallery
  totals from Low through Ultra are 439491 / 488380 / 546116 / 558248
  with the original 5% ceilings unchanged.
- node --test --test-concurrency=1 "test/landmarks-ilhas/**/*.js"
  passed 258/258 with zero skips in 40904.9425 ms after restart. The 22 geometry cases
  include deterministic tier rebuilds, heights, ground contact, triangle
  containment, edge crossings, stair seats, scrolls and lantern supports.
- node tools/qa/pose-check.mjs test/landmarks-ilhas/r4-input.json --fix
  --out tools/qa/cameras/polish-w346-r4.json wrote the eight views after
  manual adjustments to Merces and Arnel. After restart, moved the
  Merces view farther back to frame both steps and cross. Checked
  r4-framing.json with --fix --out test/landmarks-ilhas/r4-checked.json
  and copied the byte-identical result to the camera file. Removed all
  temporary inputs and outputs.
  node tools/qa/pose-check.mjs tools/qa/cameras/polish-w346-r4.json
  passed all eight. Reuse the Round 3 views for the other five houses.
- Both isolated runs of node --test --test-concurrency=1
  "--test-name-pattern=v7 waterfront terrain" test/ground/waterfront.test.js
  passed 7/7 in 169278.7471 and 193069.6452 ms. Paired wall p50 ratios
  ranged from 0.928 to 1.038 and 0.981 to 1.050 respectively.
- After restart, one full run with NODE_OPTIONS=--max-old-space-size=4096
  and node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
  reported 3466 tests, 3462 passes, two failures, two unavailable raw
  Copernicus TIFF skips and no cancellations in 2470457.8247 ms (exit 1).
  Before interruption the then-current suite had 3418 passes, two skips
  and no failures. The new failures were Pasture L1 in Props and the QA
  mock process exit message check. Both passed together in isolation
  (2/2 in 6586.6943 ms, Pasture L1 median 5.61 ms, p90 6.96 ms) with
  node --test --test-concurrency=1
  "--test-name-pattern=island fields bound per-tile|exit zero before CDP"
  test/props/island-fields.test.js test/qa/index.js. The QA test spawns
  a Node fixture. The cause of the two intermittent failures remains
  unconfirmed. No external package was changed.
- No changes to tiles, survey data, placement, lighting services or
  dependencies. No rebake required. No browser run. The architect's
  image comparison and High ANGLE p95 delta (+0.2 ms limit) remain
  unverified. Compare Arnel and Ponta do Pargo as well as the earlier
  chapel views.

### Round 5

#### Selection and implementation

Eight previously untouched models from the original audit. The Porto
Moniz aquarium (70.64), Lajes do Pico whaling museum (71.33) and parish
churches of Santa Cruz da Graciosa (72.08) and Vila do Porto (72.37)
are prominent visitor stops with simple or misaligned elevations.
Four small Terceira imperios tied at 72.50 have convex surveyed plans
and clear approaches. Their former rectangular fronts, stairs and
finials projected beyond the survey. Ribeirinha still has a separate
point outside the main ring. The CR7 complex and Reid's Palace already
have substantial detail, and the Santa Maria fort includes detached
paths rather than one closed building trace.

- survey-fronts.js reuses the existing masonry buffers and roof cutter.
  Each pitched roof is cut in the entrance frame. The gables use the
  same ridge split, including the stepped sides of the naves.
- [Porto Moniz municipality](https://www.portomoniz.pt/pt/visitantes/pontos-de-interesse/aquario)
  identifies the aquarium as a reconstruction of Sao Joao Baptista fort.
  The recessed arched portal, inset threshold, high narrow openings
  and continuous pale string course follow the basalt walls. Individual
  merlons follow the rounded bastion and sit on the deck.
- [Museu do Pico](https://museu-pico.azores.gov.pt/museu/museu-dos-baleeiros/)
  and [the municipal route](https://www.rcb.cm-lajesdopico.pt/poi/pt/09_museu_dos_baleeiros.html)
  describe the three nineteenth-century boathouses. Separate pitched
  volumes, wide divided doors, framed lintels and an inlaid name band
  replace the generic frontage. Shared edges omit redundant openings.
- [Santa Cruz parish](https://www.jf-santacruzdagraciosa.pt/freguesia/locais-a-visitar/8-igreja_matriz)
  and [Infopedia](https://www.infopedia.pt/artigos/%24igreja-matriz-de-santa-cruz-%28santa-cruz-da)
  inform the contrasting basalt and whitewash, central portal and
  left bell tower with a tall pyramidal cap.
- [Santa Maria inventory 11.25.110](https://www.iac-azores.org/arquivo/iac2018/projetos/IPIA/smaria/vilaporto_fichas/11_25_110.html)
  describes three entrances, a central upper window, curved pediment,
  cross and a square right tower with four bells' openings and clocks.
  The four inlaid dials are decorative. The arches use dark recesses.
- island-fronts.js maps the complete stepped chapel between opposite
  surveyed edges, including the roof, volutes, cross, crown, year and
  window returns. Roteiro dos Acores dates for
  [Terreiro de Sao Bartolomeu](https://roteirodesazores.com/festa/imperio-de-sao-bartolomeu/)
  (1875), [Regatos](https://roteirodesazores.com/festa/imperio-dos-regatos/)
  (1958), [Sao Sebastiao](https://roteirodesazores.com/festa/imperio-do-divino-espirito-santo-da-vila-de-sao-sebastiao/)
  (1918) and [Altares](https://roteirodesazores.com/festa/irmandade-do-divino-espirito-santo-e-da-santissima-trindade-da-freguesia-dos-altares/)
  (1903) include foundation years. These are interpretive inscriptions.
  Colours, entrance bearings, bay counts, stair proportions and roof
  slopes are estimates within each existing plan and height.

#### Geometry and validation

High triangles by near / middle / far tier, in camera order

| Site | Near | Middle | Far |
| --- | ---: | ---: | ---: |
| Aquarium | 817 | 523 | 261 |
| Whaling museum | 1445 | 421 | 179 |
| Santa Cruz | 1618 | 628 | 342 |
| Vila do Porto | 1712 | 630 | 374 |
| Sao Bartolomeu | 1047 | 357 | 189 |
| Regatos | 1043 | 349 | 189 |
| Sao Sebastiao | 1059 | 365 | 189 |
| Altares | 1055 | 357 | 189 |

- Before editing, checked the previous gallery fixtures and captured
  the remaining streams without these eight models. All four matched
  after the changes. Only the eight selected IDs received new individual
  fixtures. Gallery totals including resident tiers are 439644 / 486453 /
  546245 / 558377 from Low through Ultra. High grew by 129 triangles.
  The original 5% package ceilings remain unchanged. The aquarium and
  both churches exceed 30% individual growth when counting all tiers.
- The 30 plan tests now include all eight models. Low and High checks
  cover triangle vertices and centroids, edge crossings, foundation
  vertices, maximum heights, deterministic tier rebuilds, descending
  triangle counts, draw limits and model-specific feature seats.
- node tools/qa/pose-check.mjs test/landmarks-ilhas/r5-input.json --fix
  --out tools/qa/cameras/polish-w346-r5.json generated the
  [eight cameras](../../../tools/qa/cameras/polish-w346-r5.json).
  All passed node tools/qa/pose-check.mjs tools/qa/cameras/polish-w346-r5.json.
  Temporary baseline and pose inputs were removed.
- No changes to placement, survey data, tiles, services or dependencies.
  No rebake required. No browser run. The architect's before/after
  comparison and the +0.2 ms High ANGLE p95 limit remain unverified.
  Prioritise Vila do Porto and Santa Cruz for frame timing.
- node --test --test-concurrency=1 "test/landmarks-ilhas/**/*.js"
  passed 266/266 with no skips in 107076.7288 ms.
- The two isolated runs of node --test --test-concurrency=1
  "--test-name-pattern=v7 waterfront terrain" test/ground/waterfront.test.js
  failed the relative timing check (wall 1.055 and CPU 1.02 thresholds).
  First run 5/7 passed in 307713.9927 ms, Cais do Sodre wall/CPU ratios
  1.106/1.092. Second run 4/7 passed in 280979.636 ms, Ribeira
  1.134/1.047 and Cais do Sodre 1.084/1.052. Counts include the parent
  test. The benchmark builds terrain, roads and areas without building
  island landmarks. These timings do not measure ANGLE frame cost.
- One full suite run with NODE_OPTIONS=--max-old-space-size=4096 and
  node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
  reported 3533 tests, 3528 passes, 3 failures, 2 skips for missing raw
  Copernicus TIFFs and 0 cancellations in 5018321.3534 ms (exit 1).
  The waterfront timing failures did not recur in the full run.
- A focused rerun of "exit zero before CDP", "an unresponsive fake
  browser" and "native v8 replay meets" in test/qa/index.js and
  test/render/exposure.test.js passed 1/3 in 99755.4402 ms. The hang
  fixture passed. The exit-zero fixture stopped during Windows UserDataDir
  policy verification, also when rerun alone. Both QA fixtures simulate
  launch with Node. The native replay timed out at 90 seconds again.
  Its underlying node client/render/shadow-profile.mjs --golden --tour
  completed directly with exit 0 and "Shadow profile checks passed".
  No timeouts or external tests were modified. These checks do not
  validate the eight island views or their frame timing.

### Round 6

#### Selection and references

Six more Terceira chapels tied at 72.50 in the audit. All have surveyed
four-corner plans and identifiable street approaches. The earlier geometry
used an axis-aligned entrance even on oblique plots. Also selected the
Flores coastal light (72.82) and the Praia da Vitoria parish church
(73.90), which had a square shaft and a generic church front respectively.

- [Ladeira Grande](https://roteirodesazores.com/festa/imperio-da-ladeira-grande/)
  has a dated 1924 foundation. [Remedios](https://roteirodesazores.com/festa/imperio-dos-remedios/)
  uses the 1959 relocation to its present street rather than the 1909
  foundation. [Cantinho](https://www.exploreterceiraisland.com/mapa-interativo/local/65339/)
  uses the 1857 statutes. The paired side bays give the wider facade a
  central ceremonial entrance without widening the stairs.
- [Outeiro](https://roteirodesazores.com/festa/imperio-do-outeiro-da-conceicao/)
  uses the traditional date 1670 and a broad street elevation.
  [Parada](https://mail.en.vaiver.com/acores/imperio-do-parada/)
  uses its name because the building date is uncertain.
  [Ribeira Seca](https://www.exploreterceiraisland.com/mapa-interativo/local/imperio-do-espirito-santo-da-ribeira-seca/)
  uses the 1889 date attributed to Ribeira Seca de Cima.
  The inscriptions, paint, platform heights, scrolls, entrance bearings
  and opening counts are interpretations within the surveyed plans.
- [Autoridade Maritima Nacional](https://www.amn.pt/DF/Paginas/FaroldoAlbarnaz.aspx)
  and [Revista da Armada, 2005](https://www.marinha.pt/conteudos_externos/Revista_Armada/PDF/2005/RA2005.pdf#page=325)
  describe the circular white tower, 9.5 m cornice, red drum and lantern
  with a 12.5 m focal plane. The lantern stays on the original box centre.
  The glazed zone spans 11.35 to 13.77 m. The existing red finish serves
  the pitched roof and lantern in place of tile in this palette only.
- [Diocese of Angra](https://www.diocesedeangra.pt/apresentacao-do-catalogo-da-exposicao-exaltar-decorre-a-18-de-abril-em-angra-do-heroismo/)
  identifies the Manueline entrances and Gothic rose at Praia.
  [Church description](https://pt.wikipedia.org/wiki/Igreja_de_Santa_Cruz_%28Praia_da_Vit%C3%B3ria%29)
  informed the six windows, two belfries and 1517 panel. Tower caps,
  tracery, mouldings, side bay positions and cross are simplified.
  The front and side doors are recessed behind stone arches and gables.

#### Geometry

The chapel mapper now supports extra lateral bays and different numbers
of side windows. The stair depth is normalised to the mean side length.
Vertical scaling starts at the platform so the steps retain their rise.
Wide houses close the exposed triangular roof ends. The older point and
surveyed chapel streams are unchanged. The light uses a 16-sided near
shaft and eight sides beyond the first switch. At Praia the middle tier
simplifies the arch and belfry openings, then the far tier drops the side
portals and tracery. All eight use at most four draws per visible tier.

High triangles in camera order

| Site | Near | Middle | Far |
| --- | ---: | ---: | ---: |
| Ladeira Grande | 1119 | 365 | 189 |
| Remedios | 1183 | 373 | 189 |
| Cantinho | 1417 | 479 | 219 |
| Outeiro | 1289 | 463 | 219 |
| Parada | 1135 | 349 | 189 |
| Ribeira Seca | 1059 | 357 | 189 |
| Albarnaz | 1582 | 590 | 200 |
| Praia da Vitoria | 2530 | 1252 | 498 |

#### Validation

- Verified the original fixtures before editing and captured the four
  gallery streams excluding these eight IDs. All matched afterwards.
  Only these eight gained new individual hashes. Low through Ultra totals
  are 439222 / 482875 / 546239 / 558371 with the original 5% ceilings.
  High fell by six triangles. The church and lighthouse exceed 30%
  individual growth counting all resident tiers. Their near tiers
  remain within 30% of the original models.
- The 38 geometry cases check deterministic rebuilds, descending tier
  counts, vertices, centroids, edge crossings, foundation contact and
  height. New controls cover stair risers, wider wings, the gallery
  radius, glazing limits, both tower tips, inset portal and rose. An
  additional High scan found no degenerate triangles in these eight.
- node tools/qa/pose-check.mjs test/landmarks-ilhas/r6-input.json --fix
  --out tools/qa/cameras/polish-w346-r6.json wrote the [eight views](../../../tools/qa/cameras/polish-w346-r6.json).
  Reframed Outeiro from the open long side. All eight passed a second
  node tools/qa/pose-check.mjs tools/qa/cameras/polish-w346-r6.json.
  Removed temporary input and baseline harness.
- No changes to placement, survey data, tiles, lighting services or
  dependencies. No tile rebake required. No browser run. The architect's
  image comparison and High ANGLE p95 delta (+0.2 ms limit) remain
  unverified. Prioritise the Praia church and the Albarnaz gallery.
- node --test --test-concurrency=1 "test/landmarks-ilhas/**/*.js"
  passed 274/274 with zero skips in 38310.0426 ms.
- Two isolated runs of node --test --test-concurrency=1
  "--test-name-pattern=v7 waterfront terrain" test/ground/waterfront.test.js
  reported 7/7 in 185028.5903 ms and 5/7 in 179960.648 ms. Trial two
  failed Ribeira and its parent with paired wall/CPU ratios 1.254/1.096.
- One full run with NODE_OPTIONS=--max-old-space-size=4096 and
  node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
  reported 3584 tests, 3579 passes, 3 failures, 2 skips for missing raw
  Copernicus TIFFs and 0 cancellations in 3029126.854 ms (exit 1).
  Ribeira (1.085/1.128) and its parent failed again. The unresponsive
  Node fixture in test/qa/index.js stopped during Windows UserDataDir
  policy verification and passed alone (1/1 in 3529.8214 ms).
- A focused rerun selecting "v7 waterfront terrain, roads" and excluding
  the other four locations reproduced the Ribeira failure on 0/0/-79/319
  (396 builds per variant, paired wall p50 1.090 vs 1.055 limit and CPU
  1.081 vs 1.02 limit, no delay injected, 55716.5448 ms). The ground
  benchmark builds terrain, roads and areas without the island models.
  Cause unresolved. No external package or timing threshold was edited.

### Round 7

#### Selection and references

Seven remaining surveyed Terceira imperios tied at 72.50 in the original
audit and Madalena's parish church on Pico at 74.22. Six of these chapel
plans have five or more vertices. The old rectangular entrances did not
follow those outlines. This completes the 26 Terceira entries across
Rounds 3 to 7, including the nine point-only entries.

- [Porto Martins](https://pt.wikipedia.org/wiki/Imp%C3%A9rio_do_Divino_Esp%C3%ADrito_Santo_do_Porto_Martins)
  has a dated 1902 panel, stone crown and paired pinnacles. The small
  pinnacles sit on the two end sections of the parapet.
- [Lameirinho](https://roteirodesazores.com/festa/irmandade-do-imperio-do-bairro-social-do-lameirinho/)
  uses the 1991 building date. [Santa Barbara](https://roteirodesazores.com/festa/irmandade-do-divino-espirito-santo-de-santa-barbara/)
  uses the 1876 brotherhood foundation. Both have extra side bays and
  preserve all returns around the rear ranges.
- The [Instituto Historico da Ilha Terceira bulletin, p. 106](https://ihit.pt/codeigniter/assets/upload/pdf/ce802a0d8ab446ba8aeaed9cba064df0.pdf#page=106)
  identifies the 1895 inauguration of Caridade in Corpo Santo, Angra.
  This distinguishes it from the similarly named Praia building.
  [Inocentes da Guarita](https://roteirodesazores.com/festa/irmandade-do-divino-espirito-santo-do-imperio-dos-inocentes-da-guarita/)
  uses its 1901 construction date.
- [Serra in Ribeirinha](https://roteirodesazores.com/festa/imperio-da-serra-da-ribeirinha/)
  uses the documented 1911 date. Its crown is a simplified inlay.
  Way 1086460225 only identifies Espirito Santo in the local survey.
  Its generic inscription avoids assigning an unconfirmed date.
  Paint, scrolls, inscriptions, platform heights, bay counts and entrance
  bearings are interpretations constrained by the plans and camera sightlines.
- [Madalena architectural description](https://www.infopedia.pt/artigos/%24igreja-de-santa-maria-madalena-%28madalena%29)
  informed the deep arched porch, pointed stone surround, paired upper
  windows, curved gable with clock and cross, two bell chambers and white
  octagonal drums and spires. The clock is decorative. The white finish
  approximates the tiled facade using the existing palette.

#### Construction and cost

Each chapel uses the entrance edge as its roof axis. A stepped threshold
and recessed door sit between framed openings. The parapet closes the
roof end beneath a rolled crest. The wall segments and gable cuts retain
all survey corners. At Guarita and Madalena a survey vertex splits the
entrance. Clip spanning panels at that vertex in facade coordinates
before applying the two edge tangents. Use one inward direction on both
sides of the join. Snap near-zero curve coordinates before clipping to
avoid collapsed triangles when positions are stored in Float32.

High triangles by tier in camera order

| Site | Near | Middle | Far |
| --- | ---: | ---: | ---: |
| Porto Martins | 1189 | 415 | 203 |
| Lameirinho | 1410 | 504 | 258 |
| Santa Barbara | 1646 | 576 | 258 |
| Caridade | 1255 | 425 | 203 |
| Guarita | 1413 | 495 | 233 |
| Espirito Santo | 1294 | 348 | 196 |
| Serra | 1122 | 380 | 208 |
| Madalena | 2547 | 1085 | 661 |

All near tiers stay within 30% of the original counts. Madalena exceeds
30% when all three resident tiers are counted. The package limits hold.
Low through Ultra gallery totals are 439520 / 480001 / 546587 / 558719.
High increased by 348 triangles. Each visible tier uses at most four draws.
Middle tiers simplify openings and remove the lettering. Far tiers keep
the silhouettes and steps while dropping secondary openings.

#### Validation

- Verified the previous gallery fixtures before editing and captured the
  streams excluding the eight selected IDs. All four matched after the
  changes. Only the eight selected models gained new fingerprints.
- All 46 geometry cases passed. Tests check repeatable builds, footprint
  vertices, edge crossings, triangle centroids, ground contact, heights
  and tier costs. New controls cover nonzero triangle area in Low and
  High, stair seats, cross and scroll locations, both spire tips, the
  porch and clock. No footprint, registry or tile changes were required.
- node tools/qa/pose-check.mjs test/landmarks-ilhas/r7-input.json --fix
  --out tools/qa/cameras/polish-w346-r7.json wrote the [eight cameras](../../../tools/qa/cameras/polish-w346-r7.json).
  Changed the initial approaches at Caridade, Guarita and Serra.
  All passed node tools/qa/pose-check.mjs tools/qa/cameras/polish-w346-r7.json.
  Removed temporary input and baseline harness.
- No browser, rebake or commit. The architect's image comparison and
  the +0.2 ms High ANGLE p95 limit remain unverified. Prioritise Madalena
  and Santa Barbara for timing and the Guarita entrance for the join.
- node --test --test-concurrency=1 "test/landmarks-ilhas/**/*.js"
  passed 282/282 with zero skips in 164089.9255 ms.
- Both isolated runs of node --test --test-concurrency=1
  "--test-name-pattern=v7 waterfront terrain" test/ground/waterfront.test.js
  passed 5/7. Ribeira and its parent failed in 380470.1704 ms and
  332592.4924 ms total respectively. Paired wall p50 and CPU ratios
  were 1.220/1.068 and 1.171/1.044 against 1.055/1.02 thresholds.
  This ground benchmark builds terrain, roads and areas without the
  island models and does not measure ANGLE frame cost.
- One full suite run with NODE_OPTIONS=--max-old-space-size=4096 and
  node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
  reported 3658 tests, 3643 passes, 13 failures, two unavailable raw
  Copernicus TIFF skips and no cancellations in 6865648.0843 ms (exit 1).
  Ribeira and its parent failed again (wall 1.274, CPU 1.031).
- Reran the eleven other failed cases serially by name in Buildings,
  Landscape, Ocean, Props and QA. Five passed in the focused run
  (117909.0065 ms total), including both Funchal buffer checks, both
  Props timings and the simulated CDP relaunch. Six still failed.
  Evora's GLES check hit the PowerShell timeout. Cabo Girao cliff
  preparation measured 275.15 ms p95 against 55 ms. Belem's Ocean lamp
  selection assertion failed. Three Node launch fixtures stopped during
  Windows UserDataDir policy verification. No external module, policy,
  time limit or reference was modified by W346.

### Round 8 (continuation of Round 7)

#### Selection and references

Six remaining single-footprint churches in the 75.62–77.74 audit band.
The multi-part forts need separate checks on individual surveyed heights.
The following sources guided the facade proportions and characteristic
details. Fine sculptures and metalwork are simplified at game scale.

- [Funchal, Igreja do Colégio](https://visitmadeira.com/pt/o-que-fazer/apaixonados-por-cultura/patrimonio/monumentos-e-arquitetura/igreja-do-colegio/)
  has three entrances, a row of upper windows, four recessed
  [reliquary busts](https://www.diocesebm.pt/sites/default/files/ficheiros_noticias/zoom-in-portugal-31julho_baixa.pdf#page=45)
  and a parapet with pinnacles. The tower sits inside the survey corner.
- [São José, Ponta Delgada](https://www.infopedia.pt/artigos/%24igreja-de-s.-jose-de-ponta-delgada)
  uses three deep arches, a five-window storey and basalt courses
  separating the [three registers](https://www.saojose.pt/files/Susana_Costa_p61-77.pdf#page=11).
- [São Nicolau, Sete Cidades](https://www.municipiosefreguesias.pt/ponto-de-interesse/11679/igreja-de-sao-nicolau)
  pairs pointed openings with a central domed tower and cross.
- [Nossa Senhora dos Milagres, Corvo](https://travel-azores.com/pt/ilha/corvo/monumentos/igreja-de-nossa-senhora-dos-milagres)
  has grey corner trim, a dated 1795 panel and a faceted right spire.
- [São Bento, Ribeira Brava](https://www.igrejarbrava.com/informacoes/)
  has paired flanking windows, a clock and an armillary sphere on the spire.
- [São Miguel Arcanjo, Vila Franca do Campo](https://www.infopedia.pt/artigos/%24igreja-de-s.-miguel-arcanjo)
  uses basalt walling, five pointed archivolt bands and a raised square
  [bell tower](https://www.visitportugal.com/pt-pt/NR/exeres/49E81341-D819-451B-9489-AF90EE816E83).

#### Construction and cost

Parish fronts share the surveyed roof cutter and local entrance frame.
Each recessed bay replaces its wall span. The tower walls start below
the eaves and each crown meets its roof. The middle tier at 130 m
flattens the reveals and drops small ornament. The far tier at 380 m
retains the tower outline and principal openings. No survey, registry
height, lighting or tile changes. No integration cells required.

| Site | High near | Middle | Far |
| --- | ---: | ---: | ---: |
| Colégio | 1356 | 644 | 190 |
| São José | 1544 | 690 | 170 |
| São Nicolau | 969 | 377 | 127 |
| Corvo | 820 | 302 | 130 |
| São Bento | 1073 | 419 | 145 |
| São Miguel Arcanjo | 1178 | 462 | 212 |

The six models total 10808 High triangles across all tiers with at most
four draws per visible tier. Gallery totals from Low through Ultra are
441500 / 481233 / 546587 / 558719. The changes from Round 7 are +1980 /
+1232 / 0 / 0. All four stay under the original 5% ceilings.

#### Validation

- Verified the pre-edit gallery. Removing only these six IDs from the
  comparison left matching streams in all four presets after editing.
  Added individual fingerprints for those six models only.
- All 52 geometry cases passed. Tests cover determinism, footprint
  vertices and edges, triangle centroids, ground contact, nonzero areas,
  heights and tier costs. The six cases check the portal, eaves, masonry
  belfry and tower summit.
- The requested Round 7 file already contains eight poses. Preserved it
  and used node tools/qa/pose-check.mjs test/landmarks-ilhas/r8-input.json
  --fix --out tools/qa/cameras/polish-w346-r8.json for the
  [six new cameras](../../../tools/qa/cameras/polish-w346-r8.json).
  All flags were false on rechecking the output. Removed both temporary
  inputs used for cameras and geometry fingerprints.
- No browser, tile rebake or commit. Visual comparison and the +0.2 ms
  p95 ANGLE High limit still need architect capture. Prioritise São José
  for timing and the split entrances at Colégio, São Nicolau and São Miguel
  for visual review.
- node --test --test-concurrency=1 "test/landmarks-ilhas/**/*.js"
  passed 288/288, zero skips or cancellations, in 72498.0688 ms.
- The two isolated v7 waterfront terrain runs passed 4/7 and 5/7
  in 213686.8777 and 208667.8502 ms. Cais do Sodre failed both
  (paired wall p50 / CPU ratios 1.100 / 1.057 and 1.056 / 1.084).
  Ribeira also failed the first (1.075 / 1.071). Each parent failed.
  The limits are 1.055 / 1.02. This measures ground, roads and areas
  independently of island landmarks.
- One full run with NODE_OPTIONS=--max-old-space-size=4096 and
  node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
  reported 3728 tests, 3715 passes, 11 failures, two missing Copernicus
  TIFF skips and no cancellations in 4503316.114 ms (exit 1).
  Ribeira das Naus timing exceeded the limits (1.311 / 1.055), also
  failing its parent. The other failures were Guimarães eave colours
  and seven waterfront payload digests plus their parent.
- A focused repeat with --test-name-pattern="v10 Guimar|street and waterfront payloads"
  in test/buildings/eave-courses.test.js and test/ground/waterfront.test.js
  passed all 11 cases in 10452.6728 ms. The workspace changed concurrently.
  No external fixtures were modified here. Timing remains unresolved.

### Round 9 (continuation of Round 7 and Round 8)

#### Selection and references

Six remaining single-trace churches in the 82.40–84.01 audit range.
The selection prioritises prominent frontages with a clear tower or roof
profile at 50–200 m. Earlier passes covered the lower-scoring parish
churches. Multi-part fortifications and civic complexes remain separate.

- [Socorro, Funchal](https://portal.arquivos.pt/record?id=oai%3APT%2FABM%3A562155&s=UBBId) has an articulated crest, arched window
  bays and a square right belfry with raised corner stones.
- [São Salvador, Santa Cruz](https://visitmadeira.com/pt/onde-ir/madeira/costa-este/santa-cruz/igreja-de-sao-salvador/) has an ogival entrance, a dark
  pyramidal cap and a [clock](https://www.santacruz-madeira.com/patrimonio-cultural).
  The tower sits inside the narrow entrance end of the survey.
- [Machico](https://www.visitmachico.com/sobre-machico/factos-e-historia/centro-historico-machico-chm/igreja-matriz-de-machico) has a paired pointed opening in the side elevation,
  a higher window and a dark square pyramid over the bell chamber.
  The old facade reached local Z 13.325 m. The existing survey stops at
  12.800 m. The revised test uses that edge at every distance and keeps
  the original -0.45 m base and 25 m peak.
- [São Jorge](https://www.visitmadeira.com/pt/onde-ir/madeira/costa-norte/santana/igreja-matriz-de-sao-jorge/) uses a wide five-bay composition with a square
  tower on the left. The original surveyed volume constrains the roof.
- [Horta](https://www.infopedia.pt/artigos/%24igreja-matriz-de-s.-salvador?uri=portugues-espanhol%2Fdossel) has twin domed belfries framing three tiers of
  openings. The test locates both crowns over opposite ends of the front.
- [São Pedro, Ponta Delgada](https://www.municipiosefreguesias.pt/ponto-de-interesse/10237/igreja-paroquial-de-sao-pedro) has basalt surrounds, upright
  window and portal stacks on the angled wall segments and two finials.

#### Construction and cost

These are architectural interpretations. The existing footprint, height,
registry, lighting and terrain data are unchanged. Each opening replaces
wall panels in its own edge frame. Towers penetrate the pitched roof at
the eaves and the crests rise from the front walls. The 130 m tier keeps
the main facade divisions while flattening the reveals. The 380 m tier
keeps the outline, tower caps and primary doors. Low and Medium use
fewer flat side windows. Distances scale with the quality preset.

| Site | High near | Middle | Far | Absolute camera h (m) |
| --- | ---: | ---: | ---: | ---: |
| Socorro | 984 | 462 | 110 | 31.68 |
| Santa Cruz | 998 | 420 | 176 | 24.92 |
| Machico | 1182 | 450 | 98 | 22.92 |
| São Jorge | 1317 | 627 | 179 | 314.32 |
| Horta | 1774 | 808 | 230 | 35.19 |
| São Pedro | 1103 | 597 | 215 | 28.58 |

Each tier uses four draws. Gallery totals from Low to Ultra are 441980 /
481629 / 544365 / 556497. The deltas from Round 8 are +480 / +396 /
-2222 / -2222. All stay below the original gallery ceilings.

#### Validation

- Verified the Round 8 gallery first. The four streams excluding only
  the six new entries matched before and after the edit. Only those six
  entries gained individual digest fixtures.
- Geometry checks cover deterministic reconstruction, trace vertices,
  edge crossings, triangle centroids, ground contact, nonzero areas,
  tower positions, entry thresholds, eaves, heights and tier costs.
- The Round 7 filename was already in use. Preserved the old set and ran
  node tools/qa/pose-check.mjs test/landmarks-ilhas/r9-input.json --fix
  --out tools/qa/cameras/polish-w346-r9.json. All flags were false on
  rechecking the [six new poses](../../../tools/qa/cameras/polish-w346-r9.json).
  Absolute h uses the registry ground elevation plus 61% of building height.
  Removed the temporary input and baseline harness.
- No browser, tile rebake or commit. No integration cells required.
  The architect's image comparison and +0.2 ms p95 ANGLE High limit
  remain unverified. Horta has the largest near tier.
- node --test --test-concurrency=1 "test/landmarks-ilhas/**/*.js"
  passed 294/294 with zero skips or cancellations in 124942.7391 ms.
- Both isolated v7 waterfront terrain benchmarks passed 3/7. Ribeira,
  Ribeira das Naus and Cais do Sodre plus their parent failed in each run.
  Paired wall p50 / CPU ratios were 1.236 / 1.042, 1.237 / 1.108 and
  1.935 / 1.344 in 563445.9638 ms, then 1.099 / 1.037, 1.190 / 1.134
  and 1.365 / 1.257 in 298194.7629 ms. Limits are 1.055 / 1.02.
  This test measures terrain, roads and areas independently of these models.
- One full run with NODE_OPTIONS=--max-old-space-size=4096 and
  node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
  reported 3795 tests, 3777 passes, 16 failures, two unavailable raw
  Copernicus TIFF skips and no cancellations in 7355871.0049 ms (exit 1).
  Waterfront timings failed for Ribeira, Ribeira das Naus, Cais do Sodre,
  Gaia and Aveiro plus the parent. Other failures involved street codes,
  three GLES PowerShell timeouts, Douro crop readback, Cabo Girão cliff
  preparation (58.94 ms), two simulated QA launch checks, the native
  frame replay timeout and dense tile decode (101.438 ms).
- Reran those ten non-waterfront failures serially by name in 255743.1895 ms.
  Street codes, Douro, native replay and dense tile decode passed. The three
  GLES PowerShell timeouts, Cabo Girão timing (165.89 ms versus 55 ms)
  and two simulated QA launch checks (Windows policy and missing fixture
  output) persisted. No external fixtures or time limits were changed.

### Round 10 (continuation of Round 7 through Round 9)

#### Corvo first

The Round 8 camera and both local models (Matriz and Moinhos) belong to
2/0/6/26. The v10 input has 346 buildings. With all working-tree files,
the worker returned terrain and building meshes in Low, High and Ultra.
The base-only and extension requests also completed. The camera altitude
is 17.52 m and the ground there is 10.478 m. Forty-one vertical rays
against the actual High terrain triangles from the camera to the church
returned 10.478–13.523 m, with no gaps.

A version-skew reproduction did throw. A process-local Node load hook
supplied only client/landmarks/ilhas/frontages.js from HEAD (76326d4)
with the new parish builder. At Corvo the old frieze indexed row 0 of
an undefined glyph for the 7 in 1795. The old table lacks that character.
Moved the lettering implementation and its complete table to
inscriptions.js, imported directly from all new callers. Unrecognised
characters leave a blank cell. The same HEAD override now builds both
models and passes both owner-tiles tests (36980.831 ms). The working
tree and Git index were never switched to run this experiment.

The observed exception is real but the capture's module versions are
unknown. render.addLandmarks catches create errors and continues, so
this cannot establish why the whole town disappeared. Recheck the
capture with the complete matching files, including inscriptions.js,
and retain any tile stream or renderer errors for 2/0/6/26.

owner-tiles.test.js exercises the real worker dispatcher with local v10
reads, transfer of the Corvo payload, terrain/sett geometry, the service
and tile callbacks, all 175 model constructors and cleanup on 143 distinct
L0 owner tiles. It propagates model exceptions. The test uses CPU Three
fixtures, including the Pico texture and removal methods. It does not
exercise the browser, GPU, network scheduling or full renderer.

#### Dedicated sites

All six features-v4 building names and OSM IDs matched the assignment.
w346-survey.mjs uses the polygon centroid, the actual front edge and
tiles-v10 terrain samples at every ring vertex. Angra uses the accented operator
name and keeps the OSM spelling as an alias. No contour was simplified.
The sources have no surveyed height tags. Heights below are estimates
above the anchor, not measured elevations. The two museums use the v10
height priors. For the other four, the stage, bell chambers and facade
registers are proportioned to the measured widths. In particular the
2.6 m generic one-storey height is unsuitable for the surviving tower.

| Site | OSM | Estimated m | High near / middle / far | Absolute camera m |
| --- | ---: | ---: | ---: | ---: |
| Museu da Baleia | 168383586 | 12.2 | 2636 / 776 / 206 | 34.989 |
| Teatro Micaelense | 125959125 | 15 | 1308 / 284 / 92 | 30.180 |
| Museu de Angra do Heroísmo | 204781910 | 9.1 | 2371 / 1515 / 209 | 64.005 |
| Torre da Urzelina | 599882151 | 11 | 578 / 434 / 266 | 34.944 |
| Ermida da Mãe de Deus | 947765267 | 15.5 | 1349 / 537 / 279 | 53.473 |
| Igreja do Colégio dos Jesuítas | 1210648929 | 19 | 2389 / 881 / 613 | 35.025 |

- [Caniçal museum](https://www.museudabaleia.org/o-museu/sobre-o-museu/historia-museu).
  Stepped rear and exhibition volumes, horizontal glazing and an extra
  exposed lower storey facing the harbour. The ground falls over 13 m.
- [Teatro Micaelense](https://www.teatromicaelense.pt/historia/) and
  [facade reference](https://www.teatromicaelense.pt/downloads/2024_demonstracaofinanceira.pdf#page=1).
  Tall dark fins, recessed entrance, lettering and raised stage house
  behind the foyer facing Largo de São João.
- [Museu de Angra](https://museu-angra.cultura.azores.gov.pt/locations/edificio-de-sao-francisco/).
  The former convent has individual hipped roofs on six wings, rows
  of windows and an arched entrance. The courts remain open.
- [Urzelina](https://cmvelas.pt/torre-da-urzelina-classificada-como-imovel-de-interesse-municipal/).
  Four open bell arches with deep stone soffits and a broken parapet.
- [Mãe de Deus](https://www.municipiosefreguesias.pt/ponto-de-interesse/13225/ermida-de-mae-de-deus).
  A slightly recessed left tower, basalt cornices and a curved crest.
- [Jesuit church](https://www.tremor-pdl.com/venue/igreja-do-colegio-dos-jesuitas/).
  Three arched portals, contrasting stonework, pilasters, a broad
  central crest and raised corner finials on the wider entrance block.

#### Integration requests

Published v10 still contains six ordinary buildings. The new models
are available directly in the gallery. On streamed tiles each remains
hidden until its exact encoded BF.LANDMARK row and regional ID arrive.
An in-memory test toggles the flags and identities on decoded v10 rows,
including mismatched and stale cases. No tiles were rebaked here.

| L2 bake cell | L0 owner | Site |
| --- | --- | --- |
| 1/0/-2 | 1/0/10/-25 | Caniçal |
| 4/-3/2 | 4/0/-46/41 | Theatre |
| 3/8/0 | 3/0/133/2 | Angra |
| 3/-2/-1 | 3/0/-22/-1 | Urzelina |
| 4/-3/2 | 4/0/-45/42 | Mãe de Deus |
| 4/-3/2 | 4/0/-47/42 | Jesuit church |

#### Validation

- Preserved the existing Round 7 file. The [six new cameras](../../../tools/qa/cameras/polish-w346-r10.json)
  use absolute altitude. Ran node tools/qa/pose-check.mjs
  test/landmarks-ilhas/r10-input.json --fix --out test/landmarks-ilhas/r10-output.json
  and rechecked the published copy. All six have bad=false. Caniçal
  deliberately looks inland from above the water. Removed temporary files.
- High distance thresholds are 155 and 440 m. Tests check the source
  survey, exact claims, repeatable buffers, footprint vertices, triangle
  areas and centroids, edge crossings, basal contact, roof or bell markers,
  decreasing tier counts and at most four draws. The original 169-model
  gallery keeps its digest fixtures and ceilings. Additions are measured
  separately. No prior digest was changed.
- No full suite, waterfront or dense benchmark, browser, tile rewrite or
  commit. ANGLE High p95 (+0.2 ms limit) remains unmeasured. Use Caniçal
  for the busiest near model. This pass prioritised Corvo and all six
  missing sites over a further batch of older buildings.
- Final module run with NODE_OPTIONS=--max-old-space-size=4096 and
  node --test --test-concurrency=1 "test/landmarks-ilhas/**/*.js"
  passed 310/310 with no skips or cancellations in 113246.8466 ms.
  Original gallery totals stayed 441980 / 481629 / 544365 / 556497.

### Round 11 (continuation of Round 7 through Round 10)

#### Regional audit

[Ranked evidence](../../../briefs/missing-ilhas-2.md) and
[repeatable screen](../../../test/landmarks-ilhas/w346-gaps.mjs).
The initial screen used 735 anchors. A repeat with --round11 after
concurrent registry updates used 753, with unchanged counts of 4416
named buildings, 438 QIDs, 330 after exclusions and 326 verified
generic v10 buildings. The 12 shortlisted names, signed IDs, tiles and
municipalities matched on both checks. The audit uses first-ring vertex
means for comparison to W341. The six models use signed-area centroids
and retain every vertex in the front-edge frame.

#### Six dedicated models

- Torre Solmar preserves the three wings, 21 storeys, recessed glazing
  at the ends and the setback lift house. The OSM tag, v10 and the
  [municipal report](https://www.cm-pontadelgada.pt/cmpontadelgada/uploads/document/file/3725/ate1455167_a3.pdf#page=12)
  agree on 137 m. The [Skyscraper Center](https://www.skyscrapercenter.com/building/torre-solmar/41612)
  estimates 68 m from 20 floors. Kept the mapped height pending survey.
- [Torre do Relógio](https://www.explorefaialisland.com/mapa-interativo/local/torre-do-relogio/)
  has a square base, contrasting dials, arched bell chamber, four corner
  pinnacles and a raised cap. Each elevation follows both surveyed edges.
  The generic 2.6 m ruin height cannot accommodate the clock and bell
  stages. The 20 m height is a proportional estimate based on a 7.6 m
  face, not a measured value.
- [Ponta Garça](https://www.amn.pt/DF/Paginas/FaroldaPontadaGraca.aspx)
  uses the documented 14 m height, white cylinder, gallery and
  [red lantern](https://lifecooler.com/artigo/atividades/farol-da-ponta-gara/381220/).
  The mapped ground elevation is used for placement. The published focal
  altitude is not a terrain height.
- [Igreja Inglesa](https://www.visitmadeira.com/pt/o-que-fazer/viver-a-cidade-do-funchal/explorar-a-cidade/igrejas-no-funchal/igreja-da-santissima-trindade/)
  keeps the 6 m OSM envelope. Four tapered columns meet the ceiling of a
  recessed portico under a triangular pediment and a low dome.
- [Casa da Luz](https://cultura.madeira.gov.pt/index.php/museu-da-electricidade-casa-da-luz)
  retains the 9.35 m tile height. The industrial hall and offset wing
  use separate runs of glazed bays and four tiled roof ridges.
- [Teatro Angrense](https://angrosfera.cmah.pt/palcos/Teatro-Angrense/Teatro-Angrense-res.pdf#page=2)
  retains the 20.9 m tile height. The [municipal drawing](https://angrosfera.cmah.pt/publi/publicacoes/livros/Teatro-Angrense.pdf#page=4)
  informed the pink five-bay elevation, pale surrounds and raised
  central crest. The hall roof narrows inside the oblique side walls.

#### Integration requests

| Site | L2 bake cell | L0 owner | High triangles near / middle / far | Camera h (absolute m) |
| --- | --- | --- | ---: | ---: |
| Solmar | 4/-3/2 | 4/0/-46/41 | 2727 / 1971 / 333 | 72.503 |
| Horta clock | 3/-7/-2 | 3/0/-107/-24 | 1218 / 858 / 258 | 29.417 |
| Ponta Garça | 4/0/2 | 4/0/5/35 | 835 / 579 / 251 | 81.683 |
| Igreja Inglesa | 1/-2/-3 | 1/0/-21/-44 | 1856 / 1282 / 380 | 36.714 |
| Casa da Luz | 1/-2/-3 | 1/0/-20/-44 | 2612 / 1684 / 212 | 20.454 |
| Teatro Angrense | 3/8/0 | 3/0/132/1 | 2082 / 738 / 250 | 42.059 |

Five cells require integration. All six v10 rows still have empty landmark
keys. Preview models are available directly. Streamed replacements wait
for the exact building ID, BF.LANDMARK flag and landmark key to prevent
double rendering. Decoded tile tests cover stale and mismatched claims.

#### Validation

- Preserved the existing Round 7 poses. Ran node tools/qa/pose-check.mjs
  test/landmarks-ilhas/r11-input.json --fix --out test/landmarks-ilhas/r11-output.json
  and checked the [published copy](../../../tools/qa/cameras/polish-w346-r11.json).
  All six passed without movement. Solmar looks inland from above the bay.
- All 15 focused checks passed. The survey, placement controls, feature
  markers, determinism, nondegenerate triangles, trace containment, edge
  crossings, exact tops, decreasing detail and four-draw ceilings are
  checked. Original gallery digests remain unchanged. The new sites have
  separate budgets with High thresholds at 155 m and 440 m.
- Rechecked the Corvo camera before any model changes. Both owner tests
  passed on 175 landmarks in 143 tiles. The final module run mounted
  181 landmarks in 145 tiles. All 41 Corvo terrain samples remained
  between 10.478 and 13.523 m. The Round 10 inscription fix is still in
  place. No missing terrain was reproduced in the headless path. The
  cause of the earlier full-scene capture remains unconfirmed.
- No browser, tile rebake, commit, full suite or waterfront/dense
  benchmarks. ANGLE High p95 (+0.2 ms limit) still needs measurement.
  Prioritise Solmar for skyline scale and Casa da Luz for near-tier cost.
  This round focused on the regional audit and six additions.
- NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1
  "test/landmarks-ilhas/**/*.js" passed 322/322, with zero skips and
  cancellations, in 275175.7952 ms. Original gallery totals remained
  441980 / 481629 / 544365 / 556497 from Low through Ultra.

### Round 12 (continuation of Round 7 through Round 11)

Completed the [regional shortlist](../../../briefs/missing-ilhas-2.md).
The survey now retains all inner boundaries and samples their grades.
Both hotel relations and the cliff museum use unrotated projected axes.
The other three use a local survey edge. Each model has three distance
tiers and retains its v10 height. Only Savoy has a confirmed OSM height
among these six. Treat the other five heights as estimates.

#### Geometry and references

- [Savoy Palace](https://www.savoysignature.com/media/3679/palace_brochuradig_pt.pdf#page=2)
  keeps the 55 m crown, six inner rings, a sweeping balcony profile
  and recessed glass with tapered returns on selected wide spans.
- [Pestana Casino Park](https://abm.madeira.gov.pt/idd/IDD160.pdf#page=14)
  follows the curved slab and courtyard, with a contrasting pier rhythm,
  deep lower window reveals and two setback roof enclosures.
- [Casa das Mudas](https://cmcalheta.pt/pt/viver/equipamentos/espacos-culturais)
  uses [basalt](https://stonebyportugal.com/wp-content/uploads/2024/08/pedra-portuguesa-no-mundo.pdf#page=58)
  terraces with dark cuts. The mapped underground footprint drops 44.67 m
  between extreme samples. Six inferred roof levels share exact wall cuts.
  Check the embedded northern edge and seaward exposure after integration.
- [Regional Assembly](https://www.alra.pt/docs/artigo_visitas_guiadas.pdf#page=1)
  has a ribbed glazed dome on the broad end of the T plan, salmon walls,
  pale surrounds, a recessed entrance and an inlaid legend.
- [Terra Nostra](https://www.bensaudehotels.com/en/terranostragardenhotel/our-story)
  uses cream bands around the curved hotel wing, terracotta panels,
  entrance lettering and a setback upper block.
- [Pico Vermelho](https://mail.en.vaiver.com/acores/ajuda-da-bretanha-moinho-de-vento-do-pico-vermelho-ajuda-da-bretanha/)
  uses a tapered white drum, red cap and four sails joined to an axle.
  The sail span is shortened to stay within the surveyed mill footprint.

#### Integration requests

| Site | Signed OSM ID | L2 bake cell | L0 owner | High triangles near / middle / far | Absolute camera h (m) |
| --- | ---: | --- | --- | ---: | ---: |
| Savoy Palace | -16112429 | 1/-2/-3 | 1/0/-23/-45 | 5615 / 2511 / 1535 | 81.369 |
| Pestana Casino Park | -20431565 | 1/-2/-3 | 1/0/-22/-45 | 5073 / 2463 / 1183 | 86.670 |
| Casa das Mudas | 382269485 | 1/-5/-2 | 1/0/-70/-28 | 562 / 394 / 98 | 176.193 |
| Assembly | 306109107 | 3/-7/-2 | 3/0/-108/-25 | 4217 / 1249 / 325 | 56.046 |
| Terra Nostra | 305842786 | 4/0/3 | 4/0/14/48 | 4762 / 1474 / 670 | 228.538 |
| Pico Vermelho | 473307771 | 4/-4/4 | 4/0/-60/74 | 900 / 412 / 308 | 168.653 |

Five L2 cells need integration. At survey time all six v10 building
keys were empty. The preview constructors work directly. Streaming
keeps the generic buildings until their signed IDs, BF.LANDMARK flags
and exact registry keys match. Include w346-coast.js, w346-models.js,
w346-sites.js and the matching island registry, index and claim logic.

#### Verification

- Preserved the eight Round 7 poses. Ran node tools/qa/pose-check.mjs
  test/landmarks-ilhas/r12-input.json --fix --out test/landmarks-ilhas/r12-output.json.
  The mill required a 3 m adjustment. All six [published poses](../../../tools/qa/cameras/polish-w346-r12.json)
  passed the second check. The Casino Park view is above the water.
- The owner test passed before the changes on 181 models in 145 tiles
  and afterwards on 187 in 149 tiles. All 41 Corvo terrain hits remained
  in the 10.478 to 13.523 m range. The Round 10 glyph fix remains intact.
  The full-scene disappearance was not reproduced in the headless path.
- Model tests cover source reproduction, signed replacement IDs, courtyard
  counts, feature markers, deterministic geometry, footprint containment,
  triangle crossings, height, decreasing tiers and at most four draws.
  No digest changes. No further legacy models were changed.
- No browser, rebake, commit, full suite or performance benchmarks.
  The +0.2 ms ANGLE High p95 limit requires independent measurement.
- A temporary missing Norte import (w343-r20.js) blocked nine test files.
  After it became available, NODE_OPTIONS=--max-old-space-size=768 node
  --test --test-concurrency=1 "test/landmarks-ilhas/**/*.js" passed
  334/334 in 249050.7993 ms with no skips or cancellations. Original
  gallery totals stayed at 441980 / 481629 / 544365 / 556497.

### Round 13 (continuation of Round 7 through Round 12)

#### Regional audit

[Ranked evidence](../../../briefs/missing-ilhas-3.md) covers the next
twelve gaps. The pre-addition run of test/landmarks-ilhas/w346-gaps.mjs
found 313 verified generic buildings after screening against 819 anchors.
The --round13 flag omits this round's six additions for comparison.
The --round11 flag also omits rounds 11 and 12. The six remaining
candidates are ranks 7–12. This pass focused on the new models.

#### Geometry and references

Each model keeps its features-v4 polygon, signed OSM ID, and v10 height.
These heights are estimates. No surveyed height tag was present for
any of the six. Roof divisions, recessed openings and stair dimensions
are inferred within the existing envelope. No logos, branded artwork
or commercial lettering were added.

- [Lajes terminal](https://commons.wikimedia.org/wiki/File%3ATER_PVT_20090125_Lajes_terminalAirport.JPG)
  has a blue barrel vault with matching glazed ends and a grid of
  mullions over the hall. Check the [roof redevelopment](https://portal.azores.gov.pt/web/comunicacao/news-detail?id=10437113)
  against newer photography when available.
- [Hospício da Princesa Dona Maria Amélia](https://www.fundacao-princesaamelia.pt/a-fundacao/a-fundacao.html)
  has paired upper windows, hipped end wings, a raised central chapel,
  triangular pediment and cross. The two central survey segments share
  one subdivided entrance.
- [Igreja de São Martinho](https://visitmadeira.com/pt/o-que-fazer/viver-a-cidade-do-funchal/explorar-a-cidade/igrejas-no-funchal/igreja-de-sao-martinho/)
  uses three arched doors aligned with the upper lights, a continuous
  nave ridge, four lower side roofs and a cross. Check the apparent
  scale of the 10.9 m generic church height from the forecourt.
- [Velas town hall](https://cmvelas.pt/wp-content/uploads/2019/11/Volume-V-Setor-Urbano.pdf#page=124)
  uses a volcanic stone base, red rails against deep window shadows,
  a central arched portal and four hips surrounding the open courtyard.
- [Sociedade Amor da Pátria](https://www.allaboutportugal.pt/pt/horta/monumentos/edificio-da-sociedade-amor-da-patria)
  has twin flights rising to the central landing, a wide glazed arch,
  side bays and a raised auditorium. The entrance is recessed to contain
  both stair flights within the building footprint.
- [Ponta Delgada waterfront hotel](https://pontadelgada.octanthotels.com/about)
  uses continuous sea-facing balcony bands, a dark glazed lobby, a
  setback rooftop pavilion and a flush pool surround.

#### Integration requests

| Site | Signed OSM ID | L2 bake cell | L0 owner | High triangles near / middle / far | Absolute camera h (m) |
| --- | ---: | --- | --- | ---: | ---: |
| Lajes | 173132262 | 3/9/1 | 3/0/154/23 | 2525 / 1285 / 359 | 104.248 |
| Hospício | 144416749 | 1/-2/-3 | 1/0/-22/-45 | 4563 / 1395 / 471 | 55.477 |
| São Martinho | 110372621 | 1/-2/-3 | 1/0/-27/-44 | 3798 / 1750 / 298 | 267.444 |
| Velas | -9569605 | 3/-3/0 | 3/0/-36/6 | 3110 / 1302 / 378 | 34.909 |
| Amor da Pátria | 330922272 | 3/-7/-2 | 3/0/-107/-24 | 2955 / 1043 / 323 | 30.285 |
| Octant | 170049034 | 4/-3/2 | 4/0/-45/41 | 3712 / 1672 / 364 | 27.383 |

Five L2 cells need integration. Both Funchal buildings share one cell.
All six local L0 keys were empty at audit time. Streamed replacements
require the matching signed ID, BF.LANDMARK and registry key. Before
integration, use direct preview constructors. Include w346-public.js,
the shared exports in w346-coast.js, the island index, generated
w346-sites.js and the matching registry and claim code from earlier rounds.

#### Verification

- Kept the original Round 7 camera file intact. Ran node tools/qa/pose-check.mjs
  test/landmarks-ilhas/r13-input.json --fix --out test/landmarks-ilhas/r13-output.json
  and checked the [published poses](../../../tools/qa/cameras/polish-w346-r13.json).
  All six passed without adjustment. The hotel view is from above the bay.
- All 15 focused checks passed. The source and tile tests verify signed
  identities, courtyard rings and replacement gating. The geometry tests
  check two characteristic points per new model, exact tops, decreasing
  tiers, four draws or fewer, repeated hashes, contact, triangle areas,
  containment and crossings. No digest fixtures changed.
- Before changes, both owner tests passed on 187 landmarks in 149 tiles.
  The Corvo glyph fix remains intact. No headless terrain hole was seen.
  The cause of the earlier capture remains unconfirmed.
- No browser, rebake, commit, full suite or performance benchmarks.
  ANGLE High p95 (+0.2 ms limit) still requires a separate measurement.
- NODE_OPTIONS=--max-old-space-size=768 node --test --test-concurrency=1
  "test/landmarks-ilhas/**/*.js" passed 346/346 in 135829.4306 ms with
  no skips or cancellations. All 193 models mounted across 153 L0 tiles.
  The 41 Corvo terrain hits ranged from 10.478 to 13.523 m. The original
  gallery counts stayed at 441980 / 481629 / 544365 / 556497.

### Round 14 (continuation of Round 7 through Round 13)

Completed ranks 7–12 of the [third regional audit](../../../briefs/missing-ilhas-3.md).
Each features-v4 building matched its signed OSM ID, name and Wikidata
ID. Each v10 owner tile had a single matching generic building with an
empty key. The survey now supports a front edge joining the last vertex
to the first. Kept all vertices and the tile heights rounded to centimetres.
The source buildings have no measured height tags. Treat heights and
individual roof and facade proportions as estimates. No logos, commercial
marks, or lettering were added. This round focused on the six new sites.

#### Models and references

- [Museu Carlos Machado](https://museucarlosmachado.azores.gov.pt/pt/omuseu)
  has a dark stone entrance, aligned upper arches and separate tiled
  roof ridges around the surveyed cloister. The two main facade registers
  simplify the three levels tagged on the whole former convent.
- [Igreja das Angústias](https://www.iac-azores.org/arquivo/iac2018/projetos/IPIA/faial/horta_fichas/71_10_199.html)
  has paired octagonal spires, three openings on each nave register,
  projecting lateral chapels, a scalloped pediment and two cornices.
  The church is compressed into its existing 10.90 m height.
- [Palácio da Fonte Bela](https://www.esaq.pt/AnoLetivo2023_2024/Atividades/PCE_23_24.pdf#page=7)
  has a stone portal, paired jambs and a recessed upper balcony with
  iron rails. Multiple hipped roofs turn around the school's open courts.
- [Porto da Cruz](https://ceamarqueo.com/wp-content/uploads/2020/12/Inventario_do_Patrimonio_Imovel_do_Conce.pdf#page=49)
  uses inclined wall fins, narrow glazed strips, a broad portal and a
  pitched roof. The Machico inventory places the bell tower separately
  to the left of the church. It is outside this building and was not
  added to the nave. The four stone figures are simplified into reliefs.
- [Santa Catarina](https://viagallica.com/madere/ville_funchal_-_quartier_santa_catalina.htm)
  has a recessed narthex with two turned red stone columns, a tiled
  sanctuary and a small square bell stage within the corner projection.
- [Carapacho](https://byacores.com/termas-do-carapacho/)
  uses an uninterrupted [terracotta roof](https://azoresgetaways.com/en-us/destination/azores/islands/graciosa/what-to-do-graciosa-island)
  above the arched seaward elevation with grey stone trim.

#### Integration requests

| Site | Signed OSM ID | L2 bake cell | L0 owner | High triangles near / middle / far | Absolute camera h (m) |
| --- | ---: | --- | --- | ---: | ---: |
| Carlos Machado | -16377275 | 4/-3/2 | 4/0/-47/41 | 4426 / 2658 / 588 | 51.615 |
| Angústias | 204815280 | 3/-7/-2 | 3/0/-107/-27 | 5403 / 2459 / 499 | 19.867 |
| Fonte Bela | 126109776 | 4/-3/2 | 4/0/-47/41 | 3049 / 2313 / 549 | 37.937 |
| Porto da Cruz | 138471556 | 1/-1/-2 | 1/0/-6/-17 | 302 / 258 / 198 | 30.584 |
| Santa Catarina | 166692338 | 1/-2/-3 | 1/0/-21/-45 | 966 / 534 / 306 | 31.105 |
| Carapacho | 73694789 | 3/0/4 | 3/0/6/78 | 3642 / 1594 / 180 | 21.789 |

Five L2 cells need integration. Both Ponta Delgada sites are on the
same L0 tile. Include w346-heritage.js, the exports in w346-public.js,
w346-sites.js, the island index and earlier W346 dependencies. The preview
constructors work directly. Streaming waits for the signed ID, matching
registry key and BF.LANDMARK flag to prevent duplicate generic buildings.

Prioritise a terrain review for Carapacho. The v10 grade at the four
corners varies from -4.428 to +12.585 m relative to the 9.789 m anchor.
A 5 by 5 terrain sample across the roof plan confirmed +12.51 m near
the uphill rear corner, above even the +11.29 m ridge. The current DEM
will obscure part of the rear roof. Check site grading with the terrain
owner before final capture. The seaward facade faces the QA camera.
No terrain, footprint or height adjustments were made.

#### Verification

- Kept the original Round 7 poses. Ran node tools/qa/pose-check.mjs
  test/landmarks-ilhas/r14-input.json --fix --out test/landmarks-ilhas/r14-output.json
  and validated the [published poses](../../../tools/qa/cameras/polish-w346-r14.json).
  All six passed without movement. Carapacho looks inland from above water.
- All 15 focused checks passed. Tests cover two distinctive features per
  model at every tier, the open cloister, source reproduction, signed
  replacement gating, deterministic geometry, decreasing detail, exact
  tops, four draws or fewer, vertex contacts, triangle areas, containment
  and crossings. No digest fixtures changed.
- Both Corvo regression tests passed before modelling on 193 models in
  153 tiles. The Round 10 glyph fix remains intact. No headless terrain
  loss was reproduced. The original full-scene cause remains unconfirmed.
- No browser, rebake, commit, full suite or performance benchmarks.
  The +0.2 ms ANGLE High p95 limit still requires separate measurement.
- NODE_OPTIONS=--max-old-space-size=768 node --test --test-concurrency=1
  "test/landmarks-ilhas/**/*.js" passed 358/358 in 74738.1405 ms with
  zero skips and cancellations. All 199 models mounted across 156 tiles.
  The 41 terrain hits at Corvo remained between 10.478 and 13.523 m.
  Original gallery counts stayed at 441980 / 481629 / 544365 / 556497.

### Round 15 (continuation of Round 7 through Round 14)

#### Inherited model review

[Quality ranking](../../../briefs/quality-ilhas.md) records the pre-edit
High geometry, material counts, tier coverage and review cues for all
169 original island entries. The 30 newer W346 additions are outside
the inherited set. The eight public-facing buildings at the top were
selected by architectural review. In particular, repeated primitives
inflated two hotel counts without reproducing their main roof lines.
Use the remaining ranks as a screen pending the architect's captures.

All eight now use three deterministic levels of detail, with High at
155 and 440 m and the existing preset multipliers. The builders use
the original landmark-space rings including their interior courts.
The old local bounds were not used to reposition parts. The former
rock masses at Calhau and the projecting forecourt at Gruta were cut
back to the mapped buildings. Heights and anchor metadata are unchanged.

| Site and reference | Defining changes | High near / middle / far | Absolute camera h (m) |
| --- | --- | ---: | ---: |
| [Reid's Palace](https://www.inspiringtravel.co.uk/europe/portugal/hotels/belmond-reids-palace) | Pink stepped wings, white arched loggias, five hipped ranges aligned to the oblique plan | 4847 / 1485 / 461 | 88.760 |
| [Funchal waterfront museum and hotel](https://www.holidaycheck.com/hm/bilder-videos-pestana-cr7-funchal/1e3bd1ad-9e18-4be5-a795-f79d894e5665/-/m/picture/mediaId/95592cda-3d0d-4239-ac26-a14d5347282a) | Red window bands, dark ground floor, entrance reveal, terrace and open inner ring. No commercial sign or logo | 2136 / 882 / 480 | 33.190 |
| [Gruta do Carvão](https://www.tripadvisor.com/Attraction_Review-g189135-d3874131-Reviews-Gruta_do_Carvao-Ponta_Delgada_Sao_Miguel_Azores.html) | Green joinery, inset steps, stone surround, hip and plain GRUTA inlay | 456 / 112 / 72 | 92.550 |
| [Convento da Esperança](https://www.acorianooriental.pt/noticia/visitas-guiadas-ao-convento-da-esperanca-de-ponta-delgada-em-12-e-13-de-maio-377302) | Three open courts, cloister bays, profiled belfry and separate chapel and annex ridges | 4547 / 1083 / 519 | 49.100 |
| [Capelinha do Calhau](https://commons.wikimedia.org/wiki/File%3ACapelinha_do_Calhau-S%C3%A3o_Vicente.jpg) | Faceted rock crown over an arched gate with grille and summit cross | 226 / 106 / 70 | 30.550 |
| [Palácio de São Lourenço](https://www.marinatips.com/point-interest/palacio-de-sao-lourenco-funchal-madeira-madeira-portugal) | Two rows of seaward windows, returned roof wings and traced turret caps | 2092 / 882 / 762 | 39.180 |
| [Ilhéu de Cima](https://visitmadeira.com/pt/o-que-fazer/exploradores-da-natureza/areas-protegidas/reservas-naturais/rede-de-areas-marinhas-protegidas-do-porto-santo/) | Red lantern, glass panels, gallery, three pitched keeper ranges and stepped foundations | 1536 / 548 / 178 | 104.090 |
| [São Pedro](https://www.madeira-web.com/en/places/funchal/architecture/sao-pedro-church.html) | Dark arched reveals, chapel roofs and a domed tower on a square drum | 3681 / 493 / 301 | 56.370 |

The inlay alphabet now includes G. It also fills the former blank in
the recent TEATRO ANGRENSE inscription. No other glyphs changed.

#### Carapacho and integration

The new opt-in building-seating.js handles surveyed rigid buildings
with a vertical foundation skirt. Carapacho declares its ring, foundation
bottom and eave. On tile mount, the plugin samples rotated footprint
vertices, crossings with all three grid-edge families and interior grid
vertices, excluding courtyard interiors. The highest point determines
the minimum lift needed for 0.25 m clearance below the eaves. Extend
only the foundation bottom below the low side. The same translation
applies to all tiers. Repeated mounts always start from the original
datum. The root, roof shape, storey heights and terrain stay unchanged.

The current 3/0/6/78 terrain requires a 6.415 m lift. Check the exposed
downhill plinth from the Round 14 water camera and the uphill edge after
integration. The conservative fit to the DEM approximates the retaining
walls. Preview without a tile keeps the original
datum. No additional bake or registry entries are required. The earlier
Carapacho claim still requires its exact building key in L2 cell 3/0/4.
Include w346-rebuilt.js and the updated island index, lettering,
w346-heritage.js, plugin and building-seating.js together.

#### Validation

- Preserved the original Round 7 poses. Ran node tools/qa/pose-check.mjs
  test/landmarks-ilhas/r15-input.json --fix --out test/landmarks-ilhas/r15-output.json
  and validated the [published poses](../../../tools/qa/cameras/polish-w346-r15.json).
  All eight passed without movement. Both waterfront hotel views are
  above water.
- Before edits, both Corvo tests passed across 199 landmarks and 156
  tiles. The glyph regression is still covered. The original full-scene
  hole was not reproduced in the headless build.
- The eight geometry checks cover the full survey including holes,
  contact, crossings, top height, feature markers, decreasing counts,
  nondegenerate triangles, deterministic hashes and four draws or fewer.
  The original four aggregate digests were reproduced before edits.
  Splitting the eight IDs out produced identical residual byte hashes
  before and after the rebuild. Only these eight received new fingerprints.
- NODE_OPTIONS=--max-old-space-size=768 node --test --test-concurrency=1
  "test/landmarks-ilhas/**/*.js" passed 368/368 with zero skips or
  cancellations in 83223.5475 ms. Original gallery counts are now
  441282 / 476659 / 539243 / 551375 from Low to Ultra, within all four
  original 5% ceilings. No browser, rebake, commit, full suite or
  performance benchmarks. The +0.2 ms ANGLE High p95 target remains
  unmeasured.
- Synthetic terrain checks cover interior peaks, diagonal crossings,
  missing samples and holes. The real tile passed 2145 samples per tier
  and a remount on flat terrain. A final owner-tiles.test.js rerun with
  153 rays against the worker's rendered Carapacho terrain measured a
  minimum 0.250 m clearance below the eaves. Both owner tests passed
  across 199 landmarks and 156 tiles, with all 41 Corvo terrain hits
  between 10.478 and 13.523 m.

### Round 16 (continuation of Round 7 through Round 15)

Rebuilt ranks 9–16 in briefs/quality-ilhas.md. The table retains its
pre-edit measurements. All eight use native three-level distance selection,
the existing IDs, anchors, surveyed outlines, grade data and height datums.
No registration, tile, asset or schema changes. No marks or lettering.

| Site and visual reference | Near / middle / far triangles (High) | Treatment and limits |
| --- | ---: | --- |
| [Ribeirinha](https://www.ingrids-welt.de/reise/az/htm/fa-ribeirinha.htm) | 2512 / 910 / 410 | Open keeper wings, deep openings, broken coping and truncated tower. The 5 m datum belongs to the separate working light. |
| [São Brás, Santa Maria](https://www.world-of-waterfalls.com/waterfalls/europe-cascata-da-baia-do-raposo/) | 1068 / 448 / 200 | Sloping wall, stepped memorial, chapel roof ranges with cross and basalt frames. The chapel retains 6.2 m above its local base. |
| [Monte Brasil](https://fortalezasmultimidia.ufsc.br/impressao.php?ct=fortaleza&id_fortaleza=607) | 4480 / 778 / 466 | Battered curtain, contrasting cordon, parapet and embrasures. The source is a graded line, so the shared joins stay within a 1.65 m corridor on either side. |
| [Moinho do Frade](https://airial.travel/attractions/portugal/lajido-da-cria%C3%A7%C3%A3o-velha-pico-K8ehdwBz) | 770 / 538 / 354 | Stone plinth, red tapered drum, pointed cap and four white lattice sails. Sail span shortened to remain inside the mapped ring. |
| [Furna do Enxofre](https://www.tripadvisor.co.uk/Attraction_Review-g1190885-d10805115-Reviews-Centro_de_Visitantes_da_Furna_do_Enxofre-Santa_Cruz_Da_Graciosa_Graciosa_Azores.html) | 1418 / 618 / 176 | Glazed visitor pavilion and separate 37 m stone shaft. High near has 183 treads. No terrain cutting. |
| [Algar do Carvão](https://www.montanheiros.com/algarcarvao/) | 1461 / 649 / 315 | Arched entry and clay ridge of the mapped legacy building, independent irregular stone curb and supported rail. |
| [Santana](https://depositphotos.com/120766058/stock-photo-traditional-rural-house-in-portugal.html) | 1060 / 720 / 560 | Five surveyed houses with sloping straw, dark ridges, painted bargeboards, shutters, recessed doors and loft hatches. Both ends follow the original rings. |
| [Casa do Sardinha](https://ifcn.madeira.gov.pt/divulgacao/centros-de-rececao/centro-de-rececao-casa-do-sardinha.html) | 1837 / 588 / 478 | Paired tile ranges, chimney caps and contrasted stone bays. Preserved the quay, viewpoint and terrain surface. |

Integration and checks

- Include w346-sites16.js and w346-thatch.js with the index and shared
  w346-rebuilt.js exports. No rebake required. Use the eight absolute
  altitude poses in tools/qa/cameras/polish-w346-r16.json for comparison.
  The existing r7 file remains intact. Ran pose-check.mjs with a separate
  output and checked it again with zero flags. Furna targets the uphill
  visitor centre explicitly because the anchor is at the shaft.
- Before and after the edit, owner-tiles.test.js passed for 199 sites
  across 156 tiles, including 41 terrain hits in Corvo at 10.478–13.523 m.
  No original tile failure reproduced. Carapacho clearance remained 0.250 m.
- w346-r16.test.js checks finite nondegenerate faces, ring vertices and
  crossings, point and path envelopes, tier reduction and repeat builds.
  Excludes the separate landscape surface from building containment.
  Santana end area now measures inward reveals. Height checks distinguish
  the shaft from the visitor centre and the graded curtain from flat sites.
- Confirmed identical residual geometry hashes in all four presets before
  splitting out the eight new fingerprints. Only Santana needs separate
  Low and Medium hashes in this batch. Original gallery totals are
  440846 / 462578 / 525847 / 537979 triangles, within existing ceilings.
- NODE_OPTIONS=--max-old-space-size=768 node --test --test-concurrency=1
  "test/landmarks-ilhas/**/*.js" passed 376/376 in 75387.941 ms with no
  skips or cancellations. No browser, full suite, benchmarks or commit.
  Architect review still needed for terrain visibility, LOD transitions
  and the +0.2 ms ANGLE High p95 target.

### Round 17 (continuation of Round 7 through Round 16)

Rebuilt the eight single-tier entries at ranks 17–24 in briefs/quality-ilhas.md.
The ranking retains historical counts. All eight keep their original claim IDs,
survey frames and registered heights. No brands, new assets or tile changes.

| Reference | High near / middle / far triangles | Model |
| --- | ---: | --- |
| [Pico do Arieiro](https://picodoarieiro.com/pico-do-arieiro-without-hiking/) | 1639 / 985 / 536 | Recessed bays, stepped drum and flared iron collar supporting the white dome. Retains the terrain-fitted lookout and terrace. |
| [Angra town hall](https://angrosfera.cmah.pt/publi/publicacoes/livros/150anos-Edificacao-Pacos-Concelho.pdf#page=72) | 1471 / 631 / 183 | Two seven-bay registers on Praça Velha with three central arches, stone courses, deep returns and solid pediment. |
| [Senhora da Paz](https://cmvfc.protodev99.com/conhecer/monumentos/) | 1660 / 1100 / 604 | Three tiled ranges and curved front over the arcade. Ten flights and paired blue panels follow the mapped stair grades within the original 10.1 m width. |
| [Santo Cristo](https://saojorgegenealogy.org/wp-content/uploads/2022/08/Calheta-Inventario-do-Patrimonio.pdf#page=114) | 2341 / 1135 / 631 | Offset belfry and separate sacristy roof fitted to the stepped ring. |
| [Cubres](https://commons.wikimedia.org/wiki/File%3AErmida_de_Nossa_Senhora_de_Lurdes%2C_fachada%2C_Faj%C3%A3_dos_Cubres%2C_Calheta%2C_ilha_de_S%C3%A3o_Jorge%2C_A%C3%A7ores.JPG) | 1385 / 639 / 329 | Central bell stage, pitched roof and contrasting stone frames aligned to the short end. Both fajãs retain the neighbouring house rings and individual grades. |
| [São Tiago](https://cultura.madeira.gov.pt/fortaleza-de-sao-tiago) | 5654 / 2028 / 1028 | Ochre batteries with stone cords, recessed openings, tiled quarters and five individually supported lookout turrets. |
| [Angra Misericórdia](https://angrosfera.cmah.pt/pat-religioso/Misericordia/Igreja-Misericordia.pdf#page=3) | 1892 / 614 / 358 | Twin blue and white bell towers turned into the true seaward plane, arched openings and raised curved gable. |
| [Funchal cathedral](https://www.municipiosefreguesias.pt/ponto-de-interesse/6286/se-do-funchal) | 2132 / 1340 / 382 | Split west portal and recessed oculus, crossing and aisle ridges, twin tower openings and blue pyramidal spire. |

Integration and checks

- Include w346-sites17.js together with index.js, sites-geometry.js and
  misericordia-walls.js. The existing Arieiro mount hook seats all three
  levels and clips the terrace once. No new registrations or rebake.
- tools/qa/cameras/polish-w346-r17.json preserves the existing Round 7
  file. Eight absolute poses passed pose-check.mjs with separate output
  followed by a second check. São Tiago has an intentional offshore view.
  The explicit Arieiro target uses the measured tile base (1815.761 m).
  Its registry ground estimate (1794.54 m) put the automatic aim underground.
- w346-r17.test.js checks every tier at Low and High against building
  polygons or the surveyed stair corridor and viewpoint disc. It checks
  finite vertices, edge crossings, corners, heights, decreasing counts and
  deterministic standalone builds. Shared footprint predicates moved into
  w346-footprint.mjs. The fort perimeter and cathedral union are references,
  not duplicate solids. Their component rings constrain the models.
- The Angra waterfront ray test now distinguishes four visible original
  panes (formerly six) and two visible upper bell openings. The relocated
  towers retain all eight lower tower windows and 32 nave openings. Check
  the changed sightlines in captures. The square still sees both cathedral
  caps and the town hall frontage.
- Verified all four old aggregate hashes before editing. Unchanged bytes
  matched after excluding only these eight IDs. Totals across the original
  gallery are 441938 / 473117 / 535126 / 547258 from Low through Ultra,
  within all existing 5% ceilings. Low uses simplified secondary roofs and
  stair runs. The ANGLE High +0.2 ms p95 target still needs measurement.
- Owner tile tests before and after the edit covered 199 landmarks on 156
  tiles. The earlier Corvo failure did not recur. Camera terrain ranged from
  10.478 to 13.523 m, with 0.250 m minimum clearance at Carapacho.
- NODE_OPTIONS=--max-old-space-size=768 node --test --test-concurrency=1
  "test/landmarks-ilhas/**/*.js" passed 384/384 in 124703.0466 ms with zero
  skips or cancellations. No browser, full suite, performance runs or commit.

### Round 18 (continuation of Round 7 through Round 17)

Rebuilt ranks 25–32 in briefs/quality-ilhas.md. Each had a specific issue
beyond its triangle count. The ranking preserves the pre-edit measurements.
No registrations, new dependencies, logos, commercial signs or tile changes.

| Reference | High near / middle / far triangles | Model |
| --- | ---: | --- |
| [Funchal–Monte](https://madeiracablecar.com/como-chegar/) | 1974 / 710 / 372 | Station glazing on actual edges, roof halls and terminal supports. Route counted separately below. |
| [Vila Baleira](https://www.visitmadeira.com/pt/onde-ir/porto-santo/a-descoberta-da-ilha/igreja-de-nossa-senhora-da-piedade/) | 1221 / 725 / 469 | Gabled church with separate bell stage, stone entrance, square surface, four garden palms and graded steps. |
| [Capelinhos](https://academia.marinha.pt/pt/edicoes/EdicoesDiversas/50%C2%BA%20Anivers%C3%A1rio%20do%20Vulc%C3%A3o%20dos%20Capelinhos.pdf#page=23) | 1073 / 585 / 221 | Open keeper wings with returned inner walls and cross walls. Preserves the landing, tower and empty lantern. |
| [Portas da Cidade](https://www.visitazores.com/explorar/portas-da-cidade) | 1044 / 716 / 452 | Returned recesses on both faces and stone finials bearing on the lower arches. All three openings stay clear. |
| [Capela dos Milagres](https://www.jf-machico.pt/freguesia/1-patrimonio/6) | 722 / 414 / 230 | Separate nave and chancel roof forms, pointed portal, circular oculus and a stone-edged gable with cross. |
| [Forte do Amparo](https://visitmadeira.com/pt/onde-ir/madeira/costa-este/machico/forte-de-nossa-senhora-do-amparo/) | 721 / 433 / 189 | Inset round arch, ochre cord and coping, stepped parapet and two tiled ranges. |
| [São José](https://juntafreguesiasaojose.pt/guia-turistico/) | 1548 / 694 / 174 | Three nave ridges and a separate return above the existing arcaded frontage. |
| [Fortaleza do Pico](https://commons.wikimedia.org/wiki/File%3AEdif%C3%ADcios_brancos_e_p%C3%A1tio_da_Fortaleza_do_Pico%2C_Funchal%2C_Madeira_-_2014-12-19_-_DSC01073.jpg) | 2308 / 1278 / 578 | Graded curtain, bisected corner joins, four inset lookouts and white quarters with recessed openings. |

Integration

- Include w346-sites18.js and the dispatch, sites-geometry, parish-fronts,
  island-fronts and light-stations changes. The new Machico and Pico
  builders take precedence over the earlier survey implementations.
  Preserve the existing IDs, anchors, survey rings and reference heights.
  Internal partitions, roof ranges and detailing are interpretive.
- The station tiers share one route at the root. This keeps the line
  visible across station switches without tripling its buffers. The High
  route contributes 10660 triangles once. Hangers meet the rendered sag
  chords. The upper station retains glazing at far distance because the
  LOD origin is at the waterfront. The 560 m height is the vertical rise
  between cable ends, not a station wall height.
- The eight absolute poses in tools/qa/cameras/polish-w346-r18.json
  passed pose-check.mjs with a separate output and a clean second pass.
  The previous r7 file remains intact. The cable pose explicitly targets
  the lower station rather than the top of the route. Check the upper
  station, forecourt contact in Vila Baleira, masonry on the Pico slope
  and the change in the Capelinhos roof silhouette in capture review.
- No rebake required. No browser, commit, full suite, waterfront or dense
  benchmark. The architect still needs to measure the +0.2 ms ANGLE High
  p95 budget.

Validation

- w346-r18.test.js covers all tiers at Low and High, finite and nonzero
  faces, survey edges, heights, deterministic copies and decreasing counts.
  The upper station uses 0.14 mm Float32 tolerance at 3.15 km from origin.
  The route uses its own corridor with the eleven intermediate pylons.
  The Pico feature test checks actual slit and window triangles instead
  of instance boxes. Existing gate, lighthouse and Machico controls pass.
- Reproduced the four pre-change aggregate digests. The residual geometry
  stream excluding only edited models matched in all four presets.
  Gallery totals are 442659 / 472986 / 533411 / 545543. Only 388 whole
  triangles remain in Low before the original 5% ceiling.
- Before and after editing, 199 sites on 156 owner tiles passed. The
  Corvo failure did not recur. Camera terrain ranged from 10.478 to
  13.523 m and minimum Carapacho clearance remained 0.250 m.
- NODE_OPTIONS=--max-old-space-size=768 node --test --test-concurrency=1
  "test/landmarks-ilhas/**/*.js" passed 392/392 in 121224.6521 ms with
  zero skips or cancellations.

### Round 19 (continuation of Round 7 through Round 18)

Rebuilt ranks 33–39 and 41 in the original architectural audit. Rank 40
already has paired recessed portals, scrolls and a return stair. Retained
its geometry. The links below are visual references. Roof partitions and
small openings are approximations constrained by the existing surveys.

| Site | Main change | High triangles near / mid / far |
| --- | --- | --- |
| [São Brás](https://mindtrip.ai/attraction/ponta-delgada-azores/forte-de-sao-bras/at-O3BN1PSz) | Open court with four tiled ranges, inset gate and four domed sentry houses | 3506 / 1216 / 746 |
| [Aquário da Madeira](https://www.portomoniz.pt/en/visit/points-interest/aquarium) | Raised round bastion with adjoining parapets and deep entrance | 915 / 621 / 329 |
| [Casa Colombo](https://madeiralovers.com/es/visitar-museo-cristobal-colon-porto-santo/) | Separate hipped roofs, capped chimney, arched recess and paired shutters | 841 / 601 / 161 |
| [Pico Ruivo shelter](https://www.picoruivo.com/pt/) | Three roof sections, basalt walls and green joinery on three surveyed faces | 483 / 411 / 163 |
| [Gonçalo Velho](https://atlanticofarois.blogspot.com/2013/02/inverno-farol-de-goncalo-velho.html) | Aligned square shaft and gallery with three offset keeper roofs | 1192 / 450 / 180 |
| [Albarnaz](https://www.cestujlevne.com/pruvodce/portugalsko/flores/farol-do-albarnaz) | Linked wings flanking the cylindrical shaft | 1498 / 524 / 198 |
| [Arnel](https://www.tripadvisor.com/Attraction_Review-g1190888-d8389019-Reviews-Farol_do_Arnel-Nordeste_Sao_Miguel_Azores.html) | Five stepped hipped roofs within the return corners | 1645 / 693 / 283 |
| [São Bento](https://visitmadeira.com/en/where-to-go/madeira/west-coast/ribeira-brava/sao-bento-church/) | Separate nave, aisle and rear roofs with a blue and white clock tower cap | 1173 / 455 / 141 |

Integration requires the new w346-sites19.js alongside index.js, frontages.js,
survey-fronts.js, light-stations.js, parish-fronts.js and w346-public.js.
No changes to anchors, surveyed rings, registered heights, schemas or tile
data. No brand marks. Keep the eight absolute-altitude views in
tools/qa/cameras/polish-w346-r19.json alongside the earlier Round 7 file.
The separate pose-check output passed a second check.

All 394 module tests passed serially with a 768 MiB Node heap limit.
Coverage includes repeated Low and High builds across three tiers, survey
containment, roof and base heights, gate depth and all 20 sentry openings.
Only the eight changed models affected gallery fingerprints. The 199 sites
built on 156 owner tiles. The original Corvo failure did not recur, with
ground samples from 10.478 to 13.523 m. This does not establish its original
cause. Carapacho clearance remained 0.250 m. Architect review still needs
the eight captures and the +0.2 ms p95 ANGLE High budget check. No browser,
full suite, dense or waterfront benchmark, tile rebake or commit.

### Round 20 (continuation of Round 7 through Round 19)

Ranks 42–49 all had a single roof stretched across the entire church,
including returns with a different orientation. The new ranges share
valleys at the surveyed eaves. All three tiers keep the same ridges.
The existing survey rings, entrance axes, placement and registered
heights are unchanged. Roof partitions and rises are visual estimates
informed by the linked views and the inventories in RESEARCH.md.

| Site | Main change | High triangles near / mid / far |
| --- | --- | --- |
| [São Miguel Arcanjo](https://www.guiadacidade.pt/pt/poi-igreja-sao-miguel-arcanjo-18531) | Five ranges around the side recess, round recessed oculus and corner merlons | 1239 / 491 / 173 |
| [São Nicolau](https://www.visitpontadelgada.pt/fazer/visitar/patrimonio-arquitetonico/arquitetura-religiosa/geo_artigo/igreja-de-sao-nicolau-freguesia-de-sete-cidades) | Transverse rear range, dressed corners and raised belfry corners | 1005 / 413 / 107 |
| [São Pedro, Ponta Delgada](https://www.minube.com/rincon/iglesia-sao-pedro-a3621717) | Diagonal nave from the chamfered front and three subsidiary roofs | 1085 / 579 / 181 |
| [São Salvador, Santa Cruz](https://visitmadeira.com/pt/onde-ir/madeira/costa-este/santa-cruz/igreja-de-sao-salvador/) | Four unequal ranges, banded pointed portal and tower corner blocks | 1032 / 422 / 138 |
| [Colégio, Funchal](https://visitmadeira.com/en/what-to-do/culture-passionates/heritage/monuments-and-architecture/colegio-church/) | High nave and narrow lower aisle, crest finials and corner masonry | 1402 / 690 / 180 |
| [Socorro, Funchal](https://cultura.madeira.gov.pt/en/books-category/962-igreja-da-nossa-senhora-do-socorro-nossa-senhora-do-socorro-church.html) | Short transverse ridge beside the belfry wing and paired finials | 1036 / 514 / 106 |
| [Matriz de Machico](https://ilovemachico.blogspot.com/2017/04/igreja-matriz-de-machico.html) | Three longitudinal roofs and concentric portal bands | 1280 / 452 / 100 |
| [Matriz de São Jorge](https://visitmadeira.com/pt/onde-ir/madeira/costa-norte/santana/igreja-matriz-de-sao-jorge/) | Two shortened side ranges beside the nave, stone quoins and finials | 1355 / 665 / 161 |

Integration needs parish-fronts.js with the existing walls helper from
w346-coast.js. No registry, tile, material or placement changes. No marks
or signage. The eight absolute-altitude cameras passed pose-check using
a separate output file, tools/qa/cameras/polish-w346-r20.json. Preserved
the existing Round 7 file.

Tests in w346-r2.test.js verify upward roof faces, projected coverage,
paired seams above the eaves and each ridge at Low and High in all tiers,
alongside repeatability, nondegeneracy, containment, opening and height
checks. Only the eight individual fixtures in piquinho.test.js changed.
The gallery gained 373 triangles across all tiers in each preset.

All 394 module tests passed serially with a 768 MiB Node heap limit.
The owner regression built 199 sites across 156 tiles. The original
Corvo failure did not recur before or after this pass. Camera path
ground ranged from 10.478 to 13.523 m. The historical cause remains
unconfirmed. Architect review still needs the eight captures and the
+0.2 ms p95 ANGLE High measurement. No browser, full suite, waterfront
or dense benchmarks, rebake or commit.

### Round 21 (final quality pass following Round 7 through Round 20)

Two more sites met the 30–80 m threshold in the geometric review.
No further recognisable candidates showed comparable weaknesses. Retained
the original survey, placement, registered height and three distance tiers.
The following views supplement RESEARCH.md. Roof divisions, paving motifs,
lanterns and post positions are interpretations, not surveyed details.

| Site | Work within the existing plan or approach |
| --- | --- |
| [Vila do Corvo](https://www.cestee.pt/destinos/portugal/corvo/vila-do-corvo) | Separate nave, tower return and wider rear hip, corner stonework and gable finials. Preserved the 1795 inscription. |
| [Santíssimo Salvador, Horta](https://www.visitazores.com/en/explore/sao-salvador-church) | Tall central ridge and two lower aisles, clock in the pediment and green joinery. |
| [Portas da Cidade](https://www.reisroutes.nl/blog/azoren/bezienswaardigheden-ponta-delgada/) | Black and white diamond paving returned to the plinth between all three pairs of jambs. |
| [Ermida da Senhora da Paz](https://portugalconhecaomaisbelopaisdaeuropa.blogspot.com/2018/10/ermida-de-nossa-senhora-da-paz-vila.html) | Low rendered walls with basalt coping and rails beside the ten flights on the two original slopes. |
| [São Sebastião](https://www.20minutos.es/viajes/destinos/que-ver-islas-azores-ponta-delgada-portugal-turistas-espana-5202676/) | Alternating pale stone on the outer basalt tread and four banded stone posts clear of the doors. |
| [Sé de Angra](https://byacores.com/en/angra-do-heroismo/) | Staggered limestone treads and capped posts flanking the three open passage axes. |
| [Igreja do Monte](https://www.tripadvisor.com/Attraction_Review-g189167-d670291-Reviews-Paroquia_de_Nossa_Senhora_do_Monte-Funchal_Madeira_Madeira_Islands.html) | Inlaid basalt diamonds on the sloping adro, four lanterns inside its parapets and simpler checks at middle distance. No dynamic lights. |

Integration uses parish-fronts.js, island-fronts.js, w346-sites17.js and
churches.js. No registry, tile, road, collision, terrain or material library
changes. No logos or trademarks. All paving replaces or joins surfaces
inside existing model bounds. The church approaches follow their existing
survey strips outside the enclosed building walls. Seven absolute-altitude
views passed pose-check with separate input and output files. Use
tools/qa/cameras/polish-w346-r21.json, preserving the Round 7 views.

Tests check the roof seams and projected area, open gates, rail height,
approach bounds, palette and repeatability. The three older church fixtures
were separated from the aggregate before editing. The residual stream
matched in all four presets. Only the seven changed sites were rebaselined.
Gallery triangle deltas across all tiers are +237 Low, +661 Medium and
+1037 High and Ultra. The largest near draw increase is one per stepped
entrance at São Sebastião and Angra.

All 395 island tests passed serially with a 768 MiB Node heap limit.
All 199 sites built on 156 owner tiles. The Corvo camera regression
passed before and after the changes, with ground from 10.478 to 13.523 m.
The original full-scene failure did not recur and its cause remains
unconfirmed. Architect review still needs the seven captures and the
+0.2 ms p95 ANGLE High measurement. No browser, full suite, dense or
waterfront benchmark, tile rebake or commit.

### Round 22 (continuation of Round 7 through Round 21)

All six [ranks 7–12](../../../briefs/missing-ilhas-3.md) already have
dedicated Round 14 builders. No sites skipped or duplicated. The six
signed OSM IDs each have exactly one registered replacement. High near,
middle and far triangle counts match the Round 14 table and all 18 tops
match their registered heights. Those heights are estimates matching the
v10 rows to the nearest centimetre. No geometry, placement, material,
signage or digest changes.

#### Integration

The current local v10 rows still have empty landmark keys and no
BF.LANDMARK flag. The generic buildings will remain visible until the
architect integrates the existing W346 source and encodes the six keys
in the five L2 cells listed in the audit. Keep the signed relation ID
-16377275 for the museum. Its claim must coexist with 126109776 for the
palace on owner 4/0/-47/41. Retain the Round 15 terrain seating for the
baths. The measured clearance above rendered ground remains 0.250 m.

The new w346-sites.test.js regression builds each decoded owner and then
a copy with all its matching flags and keys set together. It verifies
that each three-tier root follows the actual tile state and that all six
activate on the simulated integrated owners. No tiles were written.
Use the six alternate [Round 22 cameras](../../../tools/qa/cameras/polish-w346-r22.json)
after integration. All passed pose-check with a separate output file.
The Carapacho station is intentionally over water. Round 7 and Round 14
views are unchanged.

All 396 module tests passed serially with a 768 MiB Node heap limit.
The source reproduction check passed against features-v4 and tiles-v10.
All 199 sites mounted on 156 owner tiles. Corvo camera path terrain ranged
from 10.478 to 13.523 m. The historical failure did not recur and its
original cause remains unconfirmed. No browser, full suite, benchmarks,
tile rebake or commit. Capture review and ANGLE High p95 measurement
remain with the architect.

### Round 23 — Coursed island masonry

Reviewed the 199 registered island landmarks for military works, town
walls, aqueducts and fortified church fabric. Nine fortifications, the
city gates and the battlemented Sé do Funchal tower received the finish.
The existing main and secondary wall meshes use a landmark-relative
world-metre projection. Heights set the horizontal bed joints. A flat
wall tangent sets the staggered heads on oblique faces, battered scarps
and the existing instances. Horizontal copings use metres in plan.
Shared maps have linear-light mipmaps and are released with their
materials. Flood, wetness and atmospheric hooks remain in the chain.

Basalt field blocks average 0.78 × 0.43 m. Dressed blocks average
1.06 × 0.34 m. The darker basalt field has light grey lime joints.
The pale and painted courses have finer, less contrasting joints.
Their existing paint stays visible, including the ochre at São Tiago
and the yellow dressings at Amparo. A vertex attribute carries
distance to the two dressed arrises of surveyed wall faces. This
puts alternating basalt quoins on the wall surface and retains
the existing material slots and draw calls. Thin reveals, roofs,
windows, terraces and coping keep their geometry.

The merlons on the Monte Brasil and Santa Maria wall traces now occupy
the outer part of their existing crown. The clear inner width is about
1.72 m at Monte Brasil and 0.60 m along the narrow Santa Maria trace.
The lower Horta wall now has open embrasures cut into the same crest.
The inside shelf leaves about 1.14 m behind the merlons on the longer
runs before the return tapers. This replaces the earlier dark bands
and reduces the close-detail triangle count in all four presets.
São Brás in Ponta Delgada, Aquário, Pico and Amparo already use
independent parapets and accessible decks. Whitewashed fabric and
painted finishes are selected from the visible building fabric.
Monte Brasil keeps exposed volcanic stone on the documented curtain
and pale lime on the crown courses. Geometry proportions and block
sizes remain interpretations of the existing surveys.

References for the fort wall and crown checks are the
[Angra municipal trail guide](https://angrosfera.cmah.pt/trilhos/Monte-Brasil/texto.html),
[Monte Brasil inventory](https://fortalezasmultimidia.ufsc.br/impressao.php?ct=fortaleza&id_fortaleza=607),
[Santa Maria inventory](https://www.fortalezasmultimidia.ufsc.br/impressao.php?ct=fortaleza&id_fortaleza=1321),
[Horta archaeological study](https://research.unl.pt/ws/portalfiles/portal/31967628/Pequenas_Cidades_e_Ambiente_WEB.pdf#page=210),
[Horta current exterior](https://www.visitazores.com/explorar/holy-cross-fort),
[Machico inventory](https://www.visitmachico.com/sobre-machico/factos-e-historia/centro-historico-machico-chm/forte-de-nossa-senhora-do-amparo),
[Madeira military architecture inventory](https://www.idr.madeira.gov.pt/m1420/Downloads/Regulamentos/M1420-14-2020-10/Anexo_Ia_Mapeamento_RAM_Cultura.pdf#page=8)
and [Funchal cathedral tower description](https://madeiraacessivelbywheelchair.pt/servicos/igreja-da-se/).
Further survey references remain in RESEARCH.md.

#### Changed models

High counts are expanded triangles / draws, before and after at each
fixed tier. The budget fixture covers all four presets.

| Model | Near | Middle | Far | Finish and crown |
| --- | ---: | ---: | ---: | --- |
| Fortaleza de São Tiago | 5654/4 → 5654/4 | 2028/4 → 2028/4 | 1028/4 → 1028/4 | Ochre-painted rubble, basalt dressings and the stepped batteries |
| Palácio de São Lourenço | 2092/4 → 2092/4 | 882/4 → 882/4 | 762/4 → 762/4 | Basalt scarps and limewashed upper ranges, bastion decks maintained |
| Aquário da Madeira, Forte de São João Baptista | 915/4 → 915/4 | 621/4 → 621/4 | 329/4 → 329/4 | Rough basalt, pale dressings and the crenellated circular bastion |
| Fortaleza do Pico | 2308/4 → 2308/4 | 1278/4 → 1278/4 | 578/4 → 578/4 | Basalt bastions and quoins, existing merlons and broad terreplein |
| Forte de Nossa Senhora do Amparo | 721/8 → 721/8 | 433/8 → 433/8 | 189/8 → 189/8 | Light rubble, dark quoins and yellow coping, existing wall-walk |
| Fortaleza de São João Baptista do Monte Brasil | 4480/3 → 4480/3 | 778/3 → 778/3 | 466/2 → 466/2 | Exposed basalt curtains, pale cordon, merlons at exterior and open walk |
| Forte de São Brás, Ponta Delgada | 3506/4 → 3506/4 | 1216/4 → 1216/4 | 746/4 → 746/4 | Basalt bastions, dressed surrounds and original walk around the court |
| Forte de São Brás, Vila do Porto | 1068/4 → 1068/4 | 448/4 → 448/4 | 200/4 → 200/4 | Basalt rampart with narrow inner walk and exterior merlons |
| Forte de Santa Cruz da Horta | 2470/4 → 2360/4 | 486/4 → 486/4 | 328/4 → 328/4 | Basalt scarps with open embrasures and an inner walk |
| Portas da Cidade | 1110/2 → 1110/2 | 746/2 → 746/2 | 452/2 → 452/2 | Dressed basalt, white panels and the three open arches |
| Sé do Funchal | 2132/4 → 2132/4 | 1340/4 → 1340/4 | 382/4 → 382/4 | Volcanic cantaria with the existing pyramidal finials and tiled spire |

Horta near Low and Medium went from 1614/4 to 1504/4. The Ultra
near count matches High. No other preset or tier added geometry
or draws. Gallery fixtures were rebaselined only for models whose
geometry or attributes changed. Portas da Cidade needed no digest change.

#### Checked and retained

- Ponte dos Oito Arcos is a road bridge in the
  [municipal inventory](https://www.ribeiragrande.pt/geo/ponte-dos-8-arcos/).
  The island registry has no standalone aqueduct.
- Ermida da Mãe de Deus is adjacent to a defensive redoubt. The
  surveyed model covers the chapel. Its envelope contains no rampart.
- Sé de Angra, Igreja Matriz de São Sebastião, Matriz de Vila do Porto,
  Matriz de Machico, São Miguel Arcanjo and São Salvador de Santa Cruz
  use church and bell tower fabric. The audited features provide no
  defensive wall-walks. Retained their existing dressings, roofs and towers.
- Currais da Criação Velha uses dry-stone vineyards with its own
  wall material. Lime joints would misrepresent them.
- Cais da Ponta do Sol is a pier and retaining approach. Its existing
  stonework and iron bridge stay outside the fortification pass.
- Torre da Urzelina and Torre do Relógio da Horta are surviving
  religious or civic clock towers. Their silhouettes remain intact.

The remaining register consists of other civic and religious buildings,
lights, landscape, transport and coastal works. The inventory includes
no other independent fortified envelope. This pass did not add
unregistered or unsurveyed wall traces.

#### Integration and verification

Include the local coursed-stone.js and its bindings in materials.js,
index.js, civic.js and frontages.js together with the existing wall
changes in w346-sites16.js, w346-sites18.js and island-fronts.js.
No registry or tile schema changes. The five L2 cells already
documented in R22 are independent of this work.

[Round 23 poses](../../../tools/qa/cameras/polish-w346-r23.json)
are one per changed model. All passed pose-check using a separate output
file. Stations are 1.65 m above sampled v10 terrain and within 0.78 m of
mapped road or path centrelines. The approximate masonry target range is
20–25.2 m. The headless approach checks intersect each rendered landmark's
High mesh at the selected wall and rule out intervening v10 buildings or
terrain. The Monte Brasil camera targets the landward curtain, well away
from the peninsula anchor. These checks do not substitute for viewing
the daylit in-game captures.

All 402 island-module tests passed serially with a 768 MiB Node heap
limit in 178.0 s, with zero skipped tests. The rampart tests check
merlon support, the height of the clear walk and the Horta openings.
The Corvo regression built 199 landmarks on 156 owner tiles. Its
camera path retained terrain heights between 10.478 m and 13.523 m.
Aggregate gallery counts are 442737, 473488, 535019 and 547151
from Low through Ultra. Browser captures, the wider suite, performance
benchmarks, a tile rebake and a commit remain outside this run.
The +0.2 ms ANGLE High p95 target still needs measurement.

## Wave 40 (W352)

### Ruivo ribbon diagnosis

The near object is the **landmarks-ilhas** main-thread model `pico-ruivo`,
not the worker road, a skirt, or distant terrain. The peak is OSM node
1832777814, v10 L0 key `1/0/-27/-20`. Its Wave 4 layout carries a 31 × 31
survey grid at 2 m spacing. This is a generated basalt cap around the node.
The other source refs are platform 346774709, marker 6253643915 and path
174667098. The cap itself is not an OSM line.

The renderer samples 1862.16555 m at the model origin (446.460, 144.190 m
in the tile, rotation -180 degrees in the registry). The old survey was
relative to 1849.32 m and the gallery still needs its correction to 1862 m.
Adding that relief to the live anchor again put the apex at 1874.696 m.
The patch vertices stood 3.62–12.53 m above the decoded bilinear terrain.
The anchor was the same in the local v5, v6, v7, v8 and v10 controls.

Headless reproduction used the left 960 × 540 panel of
`logs/w347-r2/w347-ruivo-north.png`, pose `w347-ruivo-north` from
`tools/qa/cameras/sea-of-clouds-w347.json`, 67 degree vertical FOV.
Projected triangle tests at (80,269), (160,262), (240,262), (320,262)
and (400,271) hit the cap at forward depths 12.36, 13.04, 14.63, 16.39
and 20.41 m before the change. All five now clear the entire landmark
over the first 50 m. The two other W347 views are visual follow-up
controls, not separate measured ray tests.

The High worker probe used 36 v10 tiles across L0–L2 in the northern
8 km search region including NE and LOD boundary overlap. It enumerated
nine instance model keys and these indexed mesh families (tile counts):

- Ground terrain 36, water 19, dirt 13, sett 9, asphalt 4, grass 3,
  bank 2, kerb 2, calcada 2, solar 1.
- Building flat roof 14, far facade 11, far tiled roof 10, facade 3,
  tiled roof 1. Heritage solid 2 and fallback blocks 6.

The nearest indexed worker hit on any of the five rays was 3387 m away.
Worker meshes were tested separately from the main-thread landmark.
This is a geometry probe, not GPU occlusion or instance-by-instance QA.

### Coverage and fix

The cause requires a registered terrain-relative crest patch. I joined the
v10 file inventory to the patch owners by projected anchor and L0 key,
and checked the renderer call sites. This avoids decoding unrelated tiles.
All island levels were included (zones 1–4 respectively 3997, 838, 7226,
3840 files), plus 13796 mainland files (all levels, x divisible by 50).

- `1/0/-27/-20` Pico Ruivo was the sole matching double uplift.
- `2/0/6/35` Caldeirão do Corvo already gates the grid on preview.
- `4/0/-8/33` Ilhéu de Vila Franca uses a sea datum, not a terrain anchor.
- `3/0/-69/-40` Piquinho has a separate preview terrain path.
  No mainland match. This scan does not rule out unrelated floating geometry.

The existing preview flag now gates the Ruivo cap. The streamed model
saves 1320 triangles and one draw at all presets. No extra sampling,
shader, cache or dependency. The platform, railing and marker retain
their existing survey placement. Their contact with steep ground is
outside the five-ray check. No browser was launched.

Public API unchanged: `createLandmark(id, ctx, tier)` and
`disposeLandmark(root)`. Internal `summit(g, layout, entry, detail, preview)`
uses the existing dispatcher flag `ctx.settings.landmarkPreview === true`.
The original W346 aggregate digest still checks the exact Ruivo gallery
buffers. The first module run caught the changed streamed buffers (235/236),
so the digest test now explicitly selects the gallery for this model.
The separate streamed regression uses the repository Three.js fixture,
with the ray case skipped when the v10 tile is absent.

### Validation under load

Node 24.19.0, NODE_OPTIONS=--max-old-space-size=4096.

- `node --test test/landmarks-ilhas/ruivo.test.js` passed 2/2 in 507.5143 ms.
- `node --test --test-concurrency=1 "test/landmarks-ilhas/*.js"` passed 236/236 in 22724.9846 ms.
- `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
  passed 7/7 twice in 155083.2868 and 134942.8891 ms.
  Paired median wall ratios against a7d71b8, 396 builds per variant per site:

| Site | Isolated 1 | Isolated 2 | Full run |
| --- | ---: | ---: | ---: |
| Ribeira | 0.989 | 0.966 | 1.060 |
| Ribeira das Naus | 1.009 | 1.013 | 1.006 |
| Cais do Sodre | 1.019 | 1.008 | 1.019 |
| Gaia | 0.995 | 0.967 | 0.935 |
| Aveiro | 1.001 | 0.987 | 0.995 |

- `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  ran once in 1861935.4068 ms. 3267 tests, 3263 passed, 2 skipped,
  0 cancelled, 2 failures (Ribeira and its enclosing waterfront budget test).
  Ribeira CPU ratio 1.065, candidate CPU p50/p95 33.67/39.17 ms versus
  31.17/36.50 ms reference. The benchmark builds Ground and merges worker
  meshes without invoking the island landmark builder. The reason for the
  timing variation is unresolved.

### Integration requests

No rebake or enum changes. Recheck the three W347 Ruivo frames during
the next authorised visual tour.


### Round 24 — Terrain contact and geometry audit

The headless audit visits all 199 registrations and 477 geometry levels at
High. It expands instances, applies landmark placement and LOD transforms,
and uses the v10 L0 terrain with rendered cuts where available. It samples
wall edges at one-metre intervals and at terrain-grid crossings. It reports
candidate edges outside a 2 m contact band, vertices above the registered
vertical envelope by more than 10 m, possible spans more than 4 m above the
terrain, and triangles longer than 80 m with a projected altitude below
1 mm in the triangle's own plane. The [full inventory](ROUND24-AUDIT.md)
includes model keys, raw alerts and disposition. It can be reproduced with
the audit command in that file.

- Monte Brasil and São Brás at Vila do Porto use surveyed rampart sections.
  Each scarp side follows its own terrain profile instead of sharing the
  centreline elevation. Long courses break at grade changes. The crown
  follows the survey where necessary and retains the masonry from Round 23.
- At São Brás in Ponta Delgada, São Tiago, São Lourenço, the Madeira
  Aquarium, Pico and Santa Cruz in Horta, the existing exterior wall planes
  follow their own terrain profiles. The São Tiago platform battery also
  uses its platform elevation for the adjoining wall and coping.
- At Albarnaz, Gonçalo Velho, the Monte Palace hotel ruins, Mercado da Graça,
  Palácio dos Capitães-Generais and Igreja do Socorro, the foundation or
  lower façade uses the sampled profile. Extra stations at steep breaks
  reuse the budget by joining panels or simplifying small far-tier details.
  The hotel side panels no longer extrapolate a single level over the drop.

Signed footing ranges below use the dedicated exterior plan measurements,
including every intersection used by the v10 heightfield along those plans.
A negative number means the toe is below grade. The before values for the
eight forts use their former wall profiles. Counts compare with the retained
Round 23 geometry under High. All four quality presets and three tiers are
also checked by the budget regression test.

| Model | Before footing range m | After footing range m | Near triangles/draws | Middle triangles/draws | Far triangles/draws | Approach distance m |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Fortaleza de São João Baptista do Monte Brasil | -28.01 to 16.67 | -1.91 to -0.10 | 4480/3 → 4451/3 | 778/3 → 774/3 | 466/2 → 464/2 | 16.00 |
| Forte de São Brás — Vila do Porto | -3.21 to -2.35 | -1.61 to -1.00 | 1068/4 → 1056/4 | 448/4 → 444/4 | 200/4 → 200/4 | 16.00 |
| Forte de São Brás | -1.27 to 3.20 | -1.45 to -0.06 | 3506/4 → 3506/4 | 1216/4 → 1216/4 | 746/4 → 746/4 | 25.01 |
| Fortaleza de São Tiago | -9.26 to 2.41 | -1.63 to -0.07 | 5654/4 → 5654/4 | 2028/4 → 2028/4 | 1028/4 → 1028/4 | 25.00 |
| Palácio de São Lourenço | -8.80 to 0.61 | -1.08 to -0.07 | 2092/4 → 2092/4 | 882/4 → 882/4 | 762/4 → 762/4 | 25.00 |
| Aquário da Madeira | -6.67 to 0.58 | -1.33 to -0.07 | 915/4 → 915/4 | 621/4 → 621/4 | 329/4 → 329/4 | 25.14 |
| Fortaleza do Pico | -3.67 to -0.89 | -1.75 to -0.06 | 2308/4 → 2306/4 | 1278/4 → 1276/4 | 578/4 → 576/4 | 25.05 |
| Forte de Santa Cruz da Horta | -4.56 to -0.27 | -1.99 to -0.06 | 2360/4 → 2360/4 | 486/4 → 486/4 | 328/4 → 328/4 | 20.00 |
| Farol do Albarnaz | -5.94 to 15.75 | -1.99 to -0.07 | 1498/4 → 1498/4 | 524/4 → 524/4 | 198/4 → 198/4 | 20.00 |
| Farol de Gonçalo Velho — Santa Maria | -6.90 to 2.47 | -1.20 to -0.23 | 1192/4 → 1192/4 | 450/4 → 450/4 | 180/4 → 180/4 | 20.04 |
| Hotel Monte Palace — Sete Cidades | -12.59 to 6.27 | -1.79 to -0.22 | 5639/3 → 5638/3 | 1277/3 → 1274/3 | 173/2 → 170/2 | 20.02 |
| Mercado da Graça — Ponta Delgada | -3.38 to 3.96 | -0.88 to -0.27 | 2322/4 → 2322/4 | 676/4 → 676/4 | 214/4 → 214/4 | 25.08 |
| Palácio dos Capitães-Generais — Angra | -3.91 to 3.43 | -1.13 to -0.07 | 3754/6 → 3754/6 | 972/6 → 972/6 | 250/5 → 250/5 | 25.00 |
| Igreja do Socorro — Santa Maria Maior | -2.58 to 2.78 | -1.45 to -0.12 | 1036/4 → 1035/4 | 514/4 → 513/4 | 106/4 → 99/4 | 25.70 |


The general mesh scan is intentionally conservative about edge semantics. Its
raw candidates include upper storeys, deep foundation fill on slopes, parapets,
ruin openings, and suspended features such as cables and decks. The Mercado dos
Lavradores throat and the Sé de Angra galilee are intentional openings. The
individual footing test measures the continuous lowest edge of each repaired
exterior run and confirms that none of those runs bridges the terrain.

Eleven models trigger the raw vertical-envelope check. The audit test records
those exceptions. They cover terrain-spanning routes, cliffs, the surveyed
Santa Maria rampart crest, and two turbines on steep ground. Only the existing
Cabo Girão overhanging deck also triggers the local-grade check. There are no
degenerate long triangles. The national runway deck edge and the Sete Cidades
water surface have long thin triangles with finite area.

The 14 [approach poses](../../../tools/qa/cameras/polish-w346-r24.json) use
absolute altitude, 1.65 m above sampled ground. Their targets lie 16.0 to
25.7 m away. Pose check found zero issues, and the dedicated landmark ray test
hits the intended wall.

Validation after resuming used 23 island test files in separate Node processes
with a 512 MiB heap limit, for 203 tests passed. This includes the tile
construction regression for Corvo, the prior masonry tests, regenerated
terrain-profile checks and the complete High geometry audit. Visual capture
remains with the architect. Integration requires the island files and tests
together with the camera JSON. The passes use the existing v10 assets.

### Round 25 — Cabo Girão access and eight architectural models

The v10 approach reached the landward edge of the glass platform
0.29–0.50 m below it, where a guardrail also crossed the entry. A short
concrete landing now connects the original 584.75 m ASL deck to the
terrain. The rail is open across the entry and continuous along both sides.
The geometry probe checks 19 lines across the entrance against the
rendered terrain, deck, landing and guardrail meshes. The largest
measured difference at either seam is 0.18 mm.

The pre-edit scan covers the 123 buildings and complexes registered as
replacements. The score is log2(1 + triangles/m²) + material slots/4 +
mapped-face share at High near. Plan area comes from the survey ring,
with deductions for courtyards and an envelope approximation when
needed. Headless plain faces have no loaded map, vertex colours or
coursed stone. This signal overcounts flat faces because the fixture
lacks Canvas textures. The reference review supplied the final order.
The [scan](../../../test/landmarks-ilhas/w346-r25-scan.mjs) can be rerun
against the current models.

| Selected rank | Model | Original scan rank | Triangles/m² | Materials | Headless plain faces before → after | Reference cue and treatment |
| ---: | --- | ---: | ---: | ---: | ---: | --- |
| 1 | Nossa Senhora de Guadalupe, Porto da Cruz | 4 | 0.43 | 4 | 302 → 226 | Inlaid cross, four shallow figures on the stone gallery, recessed entry and folded nave fins. The standalone campanile lies outside this OSM building. [Visit Madeira photographs](https://visitmadeira.com/en/where-to-go/madeira/east-coast/machico/nossa-senhora-de-guadalupe-church/) and [architectural survey](https://www.snpcultura.org/vol_arquitetura_religiosa_raul_chorao_ramalho_madeira.html). |
| 2 | Museu CR7, Praça do Mar | 5 | 0.68 | 4 | 2136 → 1469 | Salmon timber cladding, dark public entry and deeper balcony bays with returned bands. [Operator's exterior gallery](https://www.pestana.com/pt/hotel/pestana-cr7-funchal/galeria). |
| 3 | São José, Ponta Delgada | 7 | 0.87 | 4 | 1548 → 1136 | Separate arcade and upper storey in the far tier, returned stringcourse and a central niche under the three nave roofs. [Parish architectural study](https://www.saojose.pt/files/Susana_Costa_p61-77.pdf#page=11). |
| 4 | Museu da Baleia, Caniçal | 9 | 0.97 | 4 | 2636 → 2015 | Deeper glazed harbour gallery, a recessed belt below the existing plain-text name and a shallow seam-metal crown above the tall exhibition block. [Museum exterior](https://www.mwhalemuseum.org/pt/o-museu/sobre-o-museu.html). |
| 5 | Teatro Micaelense, Ponta Delgada | 10 | 0.98 | 4 | 1308 → 822 | Hipped corner tower in place of the high central rooftop box, five recessed foyer bays and a returned marquee band. [Municipal exterior reference](https://www.visitpontadelgada.pt/geo_artigo/teatro-micaelense-centro-cultural-e-de-congressos). |
| 6 | Palácio da Fonte Bela, Ponta Delgada | 11 | 1.00 | 4 | 3049 → 1867 | Tighter central portal, returned balcony band and three discrete recessed doors within the long frontage. [Liceu elevation research](https://recil.ulusofona.pt/bitstreams/3117d64e-d441-4751-9b7f-8ba821153250/download#page=79). |
| 7 | Museu de Angra do Heroísmo | 14 | 1.16 | 4 | 2371 → 1215 | Inset stone eaves and a taller portaria identify the public end of the hipped convent wings. The camera approaches the adjacent open wing where the portaria is obstructed at the requested range. [Museum building record](https://museu-angra.cultura.azores.gov.pt/locations/edificio-de-sao-francisco/) and [convent frontage survey](https://repositorio.ulusiada.pt/bitstream/11067/621/8/dh_albertina_belo_tese_v3.pdf#page=155). |
| 8 | Farol da Ponta do Pargo | 39 | 2.64 | 4 | 1669 → 1314 | Red gallery band and wider lantern over flat service terraces and recessed windows. [Autoridade Marítima Nacional](https://www.amn.pt/DF/Paginas/FaroldaPontadoPargo.aspx) and [exterior photograph](https://www.madeira-island-tours.com/Southwesttour.html). |

Casa das Mudas, Furna do Enxofre and Lajes were the first three raw
candidates. Their low densities reflect the minimal volumes, cavern or
large terminal floor plate. The Savoy and Casino Park already have
distinct silhouettes. Monte Palace and Mercado da Graça retain their
Round 24 fixes. Pargo was selected for the lantern colour and the roof
silhouette apparent on an unobstructed visitor approach.

| Model | High near triangles | Middle | Far | Measured toe range |
| --- | ---: | ---: | ---: | ---: |
| Porto da Cruz | 302 → 340 | 258 → 296 | 198 → 236 | −1.60 to −0.73 m |
| Museu CR7 | 2136 → 1989 | 882 → 1087 | 480 → 557 | −1.72 to −0.53 m |
| São José | 1548 → 1584 | 694 → 696 | 174 → 210 | −1.10 to −0.92 m |
| Museu da Baleia | 2636 → 2697 | 776 → 963 | 206 → 237 | −1.59 to −0.10 m |
| Teatro Micaelense | 1308 → 1158 | 284 → 288 | 92 → 110 | −1.60 to −0.92 m |
| Fonte Bela | 3049 → 3175 | 2313 → 2359 | 549 → 595 | −1.11 to −0.66 m |
| Museu de Angra | 2371 → 2531 | 1515 → 1675 | 209 → 215 | −1.56 to −0.54 m |
| Ponta do Pargo | 1669 → 1759 | 655 → 617 | 223 → 211 | −1.37 to −0.49 m |

The eight architectural models retain four draws in every tier and preset.
The largest tier increase is 24.1%, for the middle tier of Museu da Baleia.
The exterior plinth stations come from the v10 heightfield and remain within
the 2 m contact band. Registration, OSM plane and height are unchanged.
The Cabo Girão apron adds a concrete batch. The previous aggregate digest
was reproduced with the original Cabo builder before splitting out the new
individual digest.

Integrate the island files and tests together with the eight
[approach poses](../../../tools/qa/cameras/polish-w346-r25.json). The poses
use absolute altitude, 1.65 m above grade, with targets 20.1–25.6 m away.
The pose checker and façade rays passed. The island module passed 209 tests
across 25 files, run in separate Node processes with a 512 MiB heap limit.
Rendered review and GPU timing remain with the architect. Integration uses
the existing v10 tiles.

### Round 26 — The next eight island models

The queue uses the Round 25 screen replayed against the retained Round 25
geometry. Reading from the low end and excluding previous polish passes
gives raw ranks 1, 3, 4, 6, 21, 28, 29 and 30. The excluded entries
include the Round 25 eight, Furna do Enxofre from Round 16, Reids from
Round 15, the churches already rebuilt in Rounds 18–21, and the forts and
other sites handled in Rounds 23–24. The pre-edit measurements are frozen
in the [baseline](../../../test/landmarks-ilhas/w346-r26-baseline.json).

| Landmark | Rank before → after | Score before → after | Plain near triangles before → after | Work and references |
| --- | ---: | ---: | ---: | --- |
| Centro das Artes Casa das Mudas | 1 → 2 | 0.904 → 1.640 | 562 → 60 | Retained the stepped volcanic silhouette. Replaced the deep uniform envelope with surveyed wall toes and cut-basalt cladding. Deeper glazed recesses concentrate on the exposed galleries. [Paulo David's project and photographs](https://divisare.com/projects/17750-Paulo-David-Arts-Centre-Casa-Das-Mudas). |
| Aerogare Civil das Lajes | 3 → 3 | 1.369 → 1.760 | 2525 → 1639 | White fascia and the two glazed entrance registers under the blue metal barrel roof. Retained the service volume and separated the roof and wall finishes. [Arrivals frontage photograph](https://commons.wikimedia.org/wiki/File%3AAeropuerto%2C_isla_de_Terceira%2C_Azores%2C_Portugal%2C_2020-07-24%2C_DD_03-05_PAN.jpg). |
| Pestana Casino Park | 4 → 18 | 1.782 → 2.305 | 5073 → 3005 | Pale slender piers in front of recessed ground-level glazing, deeper balconies on the public bend and a continuous upper slab line. Kept the curved hotel plan and roof enclosures. [Operator's façade photographs](https://www.pestana.com/en/hotel/pestana-casino-park/gallery?gf=destination). |
| Savoy Palace | 6 → 25 | 1.908 → 2.505 | 5615 → 2580 | Returned balcony floor edges, warmer parapets and deeper shadows on the sweeping wings. Kept the measured roof crown and its falling ends. [Façade drawing and photographs](https://www.savoysignature.com/media/3679/palace_brochuradig_pt.pdf#page=2). |
| Sociedade Amor da Pátria | 21 → 32 | 2.388 → 2.769 | 2955 → 2045 | Retained the paired stairs and deep portico. Added articulated arch trim, simplified geometric frieze motifs and two roofline finials seated on the existing raised crest. [Centro Nacional de Cultura exterior and architectural account](https://www.e-cultura.pt/patrimonio_item/13897). |
| Terra Nostra Garden Hotel | 28 → 35 | 2.591 → 2.842 | 4762 → 3580 | Recessed entry and upper balcony on the Art Deco range. Lowered the contrast of the garden wing with a shared render finish and kept its lower form. [Hotel history](https://www.bensaudehotels.com/en/terranostragardenhotel/our-story) and [original balcony description](https://aoencontrodasaguas.blogspot.com/2010/05/dois-projectistas-nas-termas-dos-acores.html). |
| Museu Carlos Machado, Santo André | 29 → 67 | 2.643 → 3.534 | 4426 → 984 | Dressed the convent's portaria with volcanic stone bands and upright jambs. Modelled the tall framed public return, which gives the camera a clear approach, and retained the court and separate roof wings. [University of the Azores architectural survey](https://repositorio.uac.pt/server/api/core/bitstreams/9a18a412-bd39-42e4-a50a-bef78422538e/content#page=103). |
| Museu de Electricidade, Casa da Luz | 30 → 27 | 2.652 → 2.614 | 2612 → 652 | Tall rectangular concrete-framed glazing replaces repeated little arched bays at the former power station. The parallel workshop roofs remain. The proxy score fell slightly because the corrected openings use fewer triangles. [Architectural study](https://digituma.uma.pt/server/api/core/bitstreams/58435082-f6db-4339-a9e8-0c8bb13a5db9/content#page=48) and [museum history](https://museucasadaluz.pt/museu.html). |

The identical screen increased the mean score of the lowest ten from
1.708 to 1.882, and the tenth percentile from 2.182 to 2.198. Nine models
were below 2.1 before and seven are below after. Casino Park and Savoy
left the lowest ten. The eight models' combined headless plain-face
count fell from 28,530 to 14,545. This measure still excludes legacy
Canvas maps and does not establish a rendered quality score.

| Landmark | High near triangles | Middle | Far | Draws all tiers | Exterior toe range |
| --- | ---: | ---: | ---: | ---: | ---: |
| Casa das Mudas | 562 → 306 | 394 → 226 | 98 → 110 | 3 → 3 | −1.80 to −0.34 m |
| Aerogare Civil das Lajes | 2525 → 2632 | 1285 → 1392 | 359 → 400 | 4 → 4 | −1.43 to −0.35 m |
| Casino Park | 5073 → 5589 | 2463 → 2679 | 1183 → 1189 | 4 → 4 | −1.56 to −0.31 m |
| Savoy Palace | 5615 → 5903 | 2511 → 2943 | 1535 → 1607 | 4 → 4 | −1.02 to −0.55 m |
| Sociedade Amor da Pátria | 2955 → 3095 | 1043 → 1143 | 323 → 383 | 4 → 4 | −1.24 to −0.83 m |
| Terra Nostra Garden Hotel | 4762 → 4768 | 1474 → 1544 | 670 → 686 | 4 → 4 | −1.17 to −0.81 m |
| Museu Carlos Machado | 4426 → 4858 | 2658 → 2814 | 588 → 674 | 4 → 4 | −1.44 to −0.66 m |
| Casa da Luz | 2612 → 1374 | 1684 → 1048 | 212 → 252 | 4 → 4 | −1.42 to −0.81 m |

The largest increase over the four quality presets is 18.9%, in the
far tier of Casa da Luz. No registration, plan or registered peak height
was moved. At Casa das Mudas the 315 exposed exterior stations per tier
meet the same contact band. Another 200 stations have terrain above the
terrace roof and are entirely embedded. The internal risers bear on the
next roof slab and do not form exterior ground contacts.

Integrate the island files and tests with the eight
[approach poses](../../../tools/qa/cameras/polish-w346-r26.json). Their
absolute altitudes put the eye 1.65 m above grade, with targets 25.0–38.0 m
away on the updated façades. Pose check and façade rays passed. No tile
rebake is needed. All 213 island module tests passed across 26 files, run
one file per Node process with a 512 MiB heap limit. Rendered review and GPU
timing remain with the architect.

### Round 27 — Street façades and civic landmarks

The Round 26 screen supplied ranks 28, 29, 31, 33, 39, 48, 50 and 52.
Earlier model deliveries alone did not count as a polish round. Prior
polish cameras and this log exclude the previously rebuilt stock.
Carapacho was skipped because it received the Round 15 terrain correction
and sits away from a town-centre approach. The Misericórdia was inspected
and retained unchanged in Round 19, so it remains eligible.

| Landmark | Rank before → after | High near / middle / far triangles before → after | Draws near / middle / far | Design and references |
| --- | ---: | --- | --- | --- |
| Mercado dos Lavradores | 28 → 56 | 6468 / 3252 / 1448 → 6552 / 3336 / 1508 | 6 / 6 / 4 | The stair block now has a genuinely recessed tripartite light under the stepped cap. The canopy has a two-course edge and the tile panels retain the original procedural illustration. [Classification record](https://files.dre.pt/2s/2021/10/206000000/0054600547.pdf) and [Visit Madeira](https://www.visitmadeira.com/pt/o-que-fazer/apaixonados-por-cultura/patrimonio/monumentos-e-arquitetura/mercado-dos-lavradores/). |
| Assembleia Legislativa dos Açores | 29 → 62 | 4217 / 1249 / 325 → 4369 / 1337 / 373 | 4 / 4 / 4 | Pink concrete at the plinth and walls, a deeper three-bay entrance under a returned fascia, and a distinct collar at the foot of the ribbed chamber roof. [Assembly's guide](https://www.alra.pt/docs/artigo_visitas_guiadas.pdf) and [architect's account](https://www.rtp.pt/noticias/cultura/parlamento-acoriano-mantem-essencia-apesar-de-fatores-extraterrestres_n1304434). |
| Octant Ponta Delgada | 31 → 44 | 3712 / 1672 / 364 → 3811 / 1771 / 367 | 4 / 4 / 4 | Continuous seafront balcony edges return before each corner. Deeper glazing and light panel joints distinguish the street podium from the repeated upper courses. [Hotel exterior photographs](https://www.tripadvisor.com/Hotel_Review-g189135-d10266760-Reviews-Octant_Hotels_Ponta_Delgada-Ponta_Delgada_Sao_Miguel_Azores.html). |
| Teatro Angrense | 33 → 68 | 2110 / 738 / 250 → 2120 / 748 / 292 | 4 / 4 / 4 | Triangular fronton in place of the curved cap, white returned balcony trim and five small attic openings in the pink front. [Municipal façade drawing](https://angrosfera.cmah.pt/palcos/Teatro-Angrense/Livro_Teatro-Angrense.pdf#page=4) and [municipal exterior photograph](https://angrosfera.cmah.pt/palcos/Teatro-Angrense/Teatro-Angrense-res.pdf). |
| Igreja de São Martinho, Funchal | 39 → 45 | 3798 / 1750 / 298 → 3821 / 1773 / 321 | 4 / 4 / 4 | Three arched bays read through the returned horizontal cornice and tall pale stone pilasters. Preserved the triangular fronton, existing tile ranges and registered crown. [Visit Madeira exterior](https://visitmadeira.com/pt/o-que-fazer/viver-a-cidade-do-funchal/explorar-a-cidade/igrejas-no-funchal/igreja-de-sao-martinho/). |
| Igreja da Misericórdia, Ribeira Grande | 48 → 79 | 1250 / 1065 / 609 → 1290 / 1105 / 629 | 5 / 5 / 5 | The convex face keeps the paired portals and shell. Recessed green doorways and a central pilaster group anchor the limewashed façade and its stone cornice. [Architectural inventory](https://www.iac-azores.org/arquivo/iac2018/projetos/IPIA/smiguel/ribeira-grande-fichas/22_220_118.html). |
| Torre Solmar | 50 → 58 | 2727 / 1971 / 333 → 2811 / 2031 / 369 | 3 / 3 / 3 | Tapered public podium openings, panelling and alternating pale bands on the three wings. Preserved the registered 137 m and the OSM plan. The street view prioritises the changed lower floors. [Street-front photograph](https://nomad-cowork.com/spaces/174/one-solmar-business-center/) and [tower record](https://www.skyscrapercenter.com/building/torre-solmar/41612). |
| Matriz de Nossa Senhora da Estrela, Ribeira Grande | 52 → 82 | 4695 / 3519 / 2711 → 4803 / 3603 / 2743 | 7 / 7 / 7 | The three green portals sit in deeper reveals behind the banded cornice, with a returned star medallion. The tower now bears on its own surveyed profile. Preserved the stepped approach and registered cross heights. [Municipal photograph](https://www.ribeiragrande.pt/geo/igreja-da-nossa-senhora-da-estrela/). |

The unchanged scan method reports 28,977 to 11,549 headless plain
triangles across the eight near models. The figure excludes legacy
Canvas maps when headless. Every selected model rose in the screen.
The largest tier increase across all presets is 16.8%, at Teatro
Angrense's far tier. No extra draws. The three older individually
unnamed digest entries were split out after replaying the old aggregate.

Seven exterior wall profiles now stay between 1.95 and 0.11 m below
sampled terrain in the three tiers. The market keeps the deliberate
entrance throat and its existing downhill foundation. Its original
measured extrema, −6.580 and +5.661 m, were reproduced before and after the
upper façade changes. The recess and old plinth are outside the contact
correction scope for this pass. The measured envelopes and registered
heights remain in place.

Integrate the island files and tests with the eight
[approach poses](../../../tools/qa/cameras/polish-w346-r27.json). Pose check
and rays through the camera targets passed at 20.1–38.0 m and absolute
altitude 1.65 m above grade. The cameras target the model's street
elevations and their central rays clear neighbouring buildings. Rendered
review and GPU timing remain with the architect. Integration uses the
existing v10 tiles. The island module's 217 tests across 27 files passed
after updating and rerunning the earlier ranking test, whose unchanged
cohort now excludes the eight Round 27 selections. Files ran in separate
Node processes with a 512 MiB heap limit.

### Round 28 — Street-facing façades in Madeira and the Azores

The eight selections follow the Round 27 geometry screen, limited to
models that had not had a façade polish. This pass favours buildings on
public approaches. It defers Gorreana and Nossa Senhora das Vitórias,
whose approaches are rural. Carapacho already received a terrain pass.
The early Wave 40 work covered Funchal's town hall and São Francisco in
Vila do Porto.

| Landmark | Screen rank before → after | High triangles near / mid / far before → after | Draws per tier | Detail and reference |
| --- | ---: | --- | --- | --- |
| Paços do Concelho de Velas | 53 → 70 | 3110 / 1302 / 378 → 2540 / 1020 / 400 | 4 / 4 / 4 | Red balcony doors and ironwork within deep bays, a dressed central entrance and a continuous basalt course below the roof. [Municipal survey, figure 38](https://cmvelas.pt/wp-content/uploads/2019/11/Volume-V-Setor-Urbano.pdf#page=124) |
| Igreja do Colégio dos Jesuítas, Ponta Delgada | 55 → 78 | 2389 / 881 / 613 → 2395 / 887 / 619 | 4 / 4 / 4 | Varied window and door heights, pilasters with returned capitals, and a shaped Baroque crest. [Museu Carlos Machado](https://museucarlosmachado.azores.gov.pt/pt/exposicoes/1) |
| Igreja Inglesa, Funchal | 61 → 62 | 1856 / 1282 / 380 → 1522 / 1020 / 398 | 4 / 4 / 4 | Classical portico and inset tympanum, domed roof, and recessed side lights in the limewashed envelope. [Church photographs](https://holytrinitychurchmadeira.org/about/) and [Visit Madeira](https://visitmadeira.com/en/what-to-do/experiencing-the-city-of-funchal/exploring-the-city/funchal-churches/holy-trinity-church/) |
| Hospício da Princesa D. Maria Amélia, Funchal | 63 → 81 | 4563 / 1395 / 471 → 4587 / 1419 / 495 | 4 / 4 / 4 | Dressed chapel jambs, timber-red openings and a returned course on the wings below the hipped roofs. [Historic façade photograph](https://commons.wikimedia.org/wiki/File%3APT-ABM-JAS-121_-_Fachada_e_jardim_do_Hosp%C3%ADcio_da_Princesa_D._Maria_Am%C3%A9lia%2C_Funchal.jpg) and [Foundation](https://www.fundacao-princesaamelia.pt/a-fundacao/a-fundacao.html) |
| Ermida da Mãe de Deus, Ponta Delgada | 73 → 88 | 1349 / 537 / 279 → 1356 / 544 / 286 | 4 / 4 / 4 | Recessed central bay and strong basalt band, with the entrance gate, stepped gable and existing crest retained. [Municipal inventory](https://www.municipiosefreguesias.pt/ponto-de-interesse/13225/ermida-de-mae-de-deus) and [Visit Azores](https://www.visitazores.com/explorar/mother-of-god-chapel) |
| Igreja das Angústias, Horta | 78 → 91 | 5403 / 2459 / 499 → 5483 / 2531 / 567 | 4 / 4 / 4 | Octagonal tower crowns, returned cornices and scalloped fronton with the Sacred Heart medallion. [Azorean architectural inventory](https://www.iac-azores.org/arquivo/iac2018/projetos/IPIA/faial/horta_fichas/71_10_199.html) |
| Capela de Santa Catarina, Funchal | 81 → 94 | 966 / 534 / 306 → 1020 / 572 / 336 | 4 / 4 / 4 | Red cantaria columns with tapered profiles and a recessed stone portal under the tiled porch. [Visit Madeira](https://visitmadeira.com/pt/o-que-fazer/viver-a-cidade-do-funchal/explorar-a-cidade/igrejas-no-funchal/capela-de-santa-catarina/) |
| Paços do Concelho da Ribeira Grande | 90 → 109 | 3071 / 2215 / 1779 → 3111 / 2255 / 1819 | 6 / 6 / 6 | Deeper portal, returned cornice and basalt keystone; the public arch and scissor stair retain their surveyed form. [Azorean architectural inventory](https://www.iac-azores.org/arquivo/iac2018/projetos/IPIA/smiguel/ribeira-grande-fichas/22_220_108.html) |

The legacy scan counts triangles without a headless texture and excludes
Canvas maps. The eight near models went from 22,707 to 4,282 plain
triangles and all eight rose in the screen. The largest triangle increase
in any preset or tier is 13.63%, at the far Igreja das Angústias. Draw
counts are unchanged. Only the Ribeira Grande hall was removed from the
legacy aggregate buffer hash. Replaying the old hash before removal and
matching the residual with the new implementation verified the other
models in that fixture. Only the Ermida da Mãe de Deus entry was updated
in the separate Round 23 masonry fixture. Its old counts are retained in
the Round 28 budget fixture.

OSM rings, placement and registered heights are retained. The seven
surveyed façades are continuously seated 0.52–1.61 m below v10 terrain
across the three tiers. The Ribeira Grande hall's existing passage and
stair account for its unchanged envelope extremes of −6.993 and
+8.138 m relative to terrain. The upper portal and cornice work leaves
those elevations in place.

Integrate the island models, tests and
[eight camera poses](../../../tools/qa/cameras/polish-w346-r28.json)
using the existing v10 tiles. The central rays reach their landmarks at
30.06–39.64 m; the poses record absolute altitude. Higher viewpoints
clear nearby roofs or canopies where the street sightline is blocked.
The headless rays test terrain, neighbouring L0 building colliders and
conservative boxes from the actual High vegetation placement. All eight
passed pose-check without movement. At the capture rig's 67° vertical
FOV, the bounds fill 16–69% of the frame height. The low Igreja Inglesa
and Capela de Santa Catarina have the smallest projected silhouettes
at the requested distance. The architect's capture remains the visual
check for the final framing, materials and lighting.

All 221 island module tests passed across 28 files in separate Node
processes, with a 512 MiB heap limit. The Round 23 file passed on rerun
after updating its single affected fixture. The full suite, frame-time
benchmarks and browser captures were left to the architect.

### Ember round 1 — the last unpolished buildings and the weakest built artefacts

Selection follows the [quality ranking](../../../briefs/quality-ilhas.md)
pre-edit tables. Rounds 1–28 rebuilt or finished every building in the
first table except three, which Round 28 explicitly deferred for their
rural approaches: Capela de Nossa Senhora das Vitórias (83), Fábrica de
Chá Gorreana (85) and Monte Palace (97). From the separate inherited
table, whose preamble keeps landscape and infrastructure out of the
building queue, the lowest-detail built artefacts that have had no
polish round are Eira do Serrado (4), the Cristiano Ronaldo statue (5),
Miradouro do Guindaste (6), Miradouro da Lagoa do Fogo (25) and
Miradouro dos Balcões (26). Vista do Rei, Cristo Rei and the Portela and
Corvo mills are next in that table. Pre-edit counts are frozen in
[ember-r1-baseline.json](../../../test/landmarks-ilhas/ember-r1-baseline.json),
measured with the CPU fixture at every preset before any edit.

| Landmark | High triangles near / middle / far before → after | Draws per tier | Detail added |
| --- | --- | --- | --- |
| Fábrica de Chá Gorreana | 9670 → 9886 / 4116 → 4332 / 1090 → 1114 | 6 / 6 / 5 | Red window surrounds on the dark panes, charcoal pilasters between bays, continuous eave course and ridge cap, glazed central entrance door with red surround and threshold step (near tiers). The far tier keeps the courses only, because its sole red batch is the near-tier sign. |
| Capela de Nossa Senhora das Vitórias | 2759 → 3059 / 2027 → 2327 / 1087 → 1257 | 7 / 7 / 7 | White eave and plinth string courses on the basalt body including the plain gable ends, attic crosses in the blank gables, a cross and sill course over the front light, porch cornice with corner pilasters, and a tower cap cornice with a sill course under the bell opening. All relief joins the existing masonry batches. |
| Monte Palace | 5805 → 5973 / 3369 → 3465 / 1689 → 1713 | 15 / 15 / 13 | Returned white eaves courses on both long elevations, an azulejo band on the garden front, a glazed entrance door under a canopy on posts, and corbels under the balcony slabs. |
| Eira do Serrado | 312 → 384 (medium and above; low unchanged) | 2 | Basalt cornice under the front rim, two iron lamp posts below the railing top, and a threshold step. |
| Estátua de Cristiano Ronaldo | 488 → 584 | 5 | Basalt cap slab under the figure's feet, plinth corner blocks and proud cap trim strips. |
| Miradouro do Guindaste | 528 → 624 (medium and above; low unchanged) | 2 | Lower side chords and under-deck diagonal struts triangulating each glass finger to its anchorage. |
| Miradouro da Lagoa do Fogo | 264 → 324 (medium and above; low unchanged) | 3 (2 at low) | White parapet cap, sign frame strip, iron bollards and a basalt fascia strip. |
| Miradouro dos Balcões | 556 → 664 (medium and above; low unchanged) | 4 (3 at low) | Four corner posts to the rail top, a stone sign panel on iron posts at the front lip, and two basalt bollards. |

The largest increase in any preset or tier is 23.1% (Eira do Serrado).
Draw counts and material sets are unchanged in every preset and tier:
additions reuse the existing instanced box batches (`w248-gardens.js`,
`wave4-sites-geometry.js`, `wave7-models.js`, `sites-geometry.js`) or
the batched masonry reliefs (`w289-masonry.js`). Registered peaks are
unchanged to the centimetre and local bounds grow by at most 0.10 m,
the proud trim depth already used by neighbouring relief: OSM rings,
anchors, placement and registered heights are untouched, and no new
terrain contact is introduced (all added pieces sit on existing decks,
walls or slabs, below the registered peaks).

Integrate with the eight absolute-altitude poses in
[ember-ilhas-r1.json](../../../tools/qa/cameras/ember-ilhas-r1.json)
(15:00, 2026-06-21). Stations stand 30–58 m from the registry anchors
and 30.2–36.0 m from their front targets, lifted above the sampled v10
terrain where the straight-on point would be underground. The small
viewpoints and the statue fill only a modest share of the frame at the
30 m minimum distance, as in Round 28; the architect's captures remain
the visual check. No rebake is needed.

Verification, one file per Node process: `ember-r1.test.js` passed
9/9 (per-model triangle budgets against the frozen baseline, unchanged
draws and materials, peak and footprint preservation, deterministic
rebuilds, and camera distances). `w248.test.js` passed 14/14,
`w289.test.js` 8/8, `w346.test.js` 7/7, `santana.test.js` 1/1 and
`w346-r28.test.js` 4/4. The region index test passed 204/205: the one
failure is Cabo Girão at low (3.58 m against the 3.2 m reference),
caused by the working tree's uncommitted skywalk landing change in
`sites-geometry.js`; that model uses `skywalk`, which this round did
not touch, and it passes at 3.42 m against the committed file. The full
suite and performance benchmarks were left to the architect.

### Architect review of Ember round 1 (capture ember2, sampled 4 views, 2026-12-15)
- No regressions. Visible gains are small: only some models read differently from the street (Gorreana pilasters and framed windows, Monte Palace entrance). Several cameras do not frame the model.

### Ember round 2 — the next built artefacts in the inherited table

Selection follows the [quality ranking](../../../briefs/quality-ilhas.md)
pre-edit tables and the polish cameras and tables of Rounds 2–28 plus
Ember round 1. The buildings table is exhausted (Round 1 above). From
the separate inherited table, skipping natural landscape, wind-power
and other infrastructure, bridges and viaducts (the Cais da Ponta do
Sol footbridge and Ponte dos Oito Arcos among them), Cabo Girão (Round
25 access) and the Wave 30 detailed passes from rank 60 onward, the
next built artefacts in rank order are Vista do Rei (28), Cristo Rei
do Garajau (29), the Corvo mills (40), Tanque Terra Nostra (41), the
Portela mills (50), Carros de Cesto (52), Piscinas do Porto Moniz (55)
and Marina da Horta (59). Pre-edit counts are frozen in
[ember-r2-baseline.json](../../../test/landmarks-ilhas/ember-r2-baseline.json),
measured with the CPU fixture at every preset before any edit. All
eight are single-tier models, so the table gives the single level at
each preset where it changes.

| Landmark | Triangles before → after | Draws | Detail added |
| --- | --- | --- | --- |
| Miradouro da Vista do Rei | 372 → 456 (medium and above; low unchanged) | 3 | White cap course over the full front parapet, basalt fascia strip on its face, two iron bollards, a frame strip over the sign and white lamp caps on the existing end blocks, all in the existing basalt/iron/white box batches. |
| Cristo Rei do Garajau | 740 → 884 (medium and above; low unchanged) | 6 | Four basalt corner blocks on the top plinth tier, a dark basalt niche panel with white sill and lintel on the pedestal front, a four-sided basalt string course and a white threshold strip on the top tier. |
| Moinhos do Corvo | 1368 → 1620 (medium and above; low unchanged) | 6 | Per mill: two basalt-framed drum windows flanking the door, a basalt door step at the plinth and a red rim beam joining the four sail tips, in the existing basalt box and red beam batches. |
| Tanque Terra Nostra | 901 → 1069 (medium and above; low unchanged) | 6 | Mirror entry steps on the north side of the island (five white treads per side, matching the south steps) and four basalt corner posts rising from the island top. |
| Moinhos da Portela | 1272 → 1524 (medium and above; low unchanged) | 6 | Same mill dressing as Corvo: framed drum windows, door step and sail-tip rim beams on each of the three towers. |
| Carros de Cesto do Monte | 1116 → 1224 medium, 1692 → 2088 high/ultra (low unchanged) | 5 | Red top rail on the front board and wooden runner strips under both sides at medium and above; at high detail, vertical wooden stakes weave through the wicker side courses of each sledge. |
| Piscinas do Porto Moniz | 27593 → 29357 high (20033 → 21797 medium, 35633 → 37397 ultra; low unchanged) | 3 | A dressed basalt coping course of slabs centred on the pool rim segments and three basalt entry steps descending from the north perimeter rock toward the water. |
| Marina da Horta | 7996 → 9496 high/ultra, 6340 → 7840 medium (low unchanged) | 4 | Basalt coping course on the painted quay wall at twice the wall segment pitch, white deck edge strips on the pontoons and extra iron mooring bollards at wider stations, reusing the existing basalt/white box and iron cylinder batches. |

The largest increase in any preset is 23.7% (Marina da Horta at
medium; Carros de Cesto at high is 23.4%). Draw counts and material
sets are unchanged in every preset: every addition joins an existing
instanced box, beam or cylinder batch, or the existing basalt chain
and edge batches. Registered peaks are unchanged to the centimetre
and local bounds grow by at most 0.14 m (the proud trim depth):
OSM rings, anchors, placement and registered heights are untouched,
and no new terrain contact is introduced (all added pieces sit on
existing decks, walls, plinths, drums or rims, below the registered
peaks).

Integrate with the eight absolute-altitude poses in
[ember-ilhas-r2.json](../../../tools/qa/cameras/ember-ilhas-r2.json)
(15:00, 2026-06-21). Stations stand 32–40 m from their front targets
(32–52 m from the registry anchors) and aim at the dressed face: the
Vista parapet, the Cristo pedestal front, the first mill sail and
drum of each set, the Terra Nostra island from across the pool, the
sledge trio at the ticket point, the Porto Moniz pools from the south
rim and the nearest Horta pontoon with the painted wall behind it.
Target heights use the higher of the survey datum and the sampled v10
terrain at the aim point (Vista do Rei and the Corvo mills sit
several metres above their survey groundM in v10). All eight poses
pass `pose-check` without movement (the marina station stands over
the basin water, as expected). The small artefacts fill only a modest
share of the frame at the 30 m minimum distance, as in Round 28; the
architect's captures remain the visual check. No rebake is needed.

Verification, one file per Node process: `ember-r2.test.js` passed
9/9 (per-model triangle budgets against the frozen baseline,
unchanged draws and materials, peak and footprint preservation,
deterministic rebuilds, and camera distances). `ember-r1.test.js`
passed 9/9, `w346.test.js` 7/7, `w248.test.js` 14/14 and
`w289.test.js` 8/8. The region index test passed 204/205: the one
failure is Cabo Girão at low (3.58 m against the 3.2 m reference),
the pre-existing Round 25 skywalk landing change in
`sites-geometry.js`, untouched by this round. The full suite and
performance benchmarks were left to the architect.

### Ember round 5 — second detail pass on the lowest-density buildings

Selection replays the current `w346-audit.mjs` scan (near-tier
triangles per footprint m² from the primary ring or survey box) over
every built model and skips bridges, viaducts, dams, rail and road
structures, natural sites, monuments under 10 m², radius-proxy
imperios whose survey area is a point radius, and the sixteen models
changed in Ember rounds 1-2. The three lowest frontage models
(hotel-monte-palace-sete-cidades, forte-de-sao-bras and
mercado-da-graca) are locked exactly by the `w346-r24-budgets.json`
fixture, which this round may not edit, so they keep their Round 24
counts untouched and the next lowest-density buildings with Round 25
budget headroom take their places. Pre-edit counts are frozen in
[ember-r5-baseline.json](../../../test/landmarks-ilhas/ember-r5-baseline.json),
measured with the CPU fixture at every preset before any edit. All
eight models already carry their Round 15-28 polish; every addition
partitions existing wall bands on the surveyed plane or deepens
existing recesses, reusing the existing material batches, so OSM
rings, anchors, placement, registered peaks and draw counts are
unchanged and no new terrain contact is introduced.

| Landmark | Density before (tri/m²) | High triangles near / middle / far before → after | Draws per tier | Detail added |
| --- | ---: | --- | --- | --- |
| Museu CR7 | 0.629 | 1989 → 2335 / 1087 / 557 | 4 | Tighter waterfront glazing rhythm (2.6 m bays) and deeper ground-floor recesses (0.5 m) on the near tier at high detail and above; red sign blocks and stepped gables untouched. |
| Palácio da Fonte Bela | 0.637 | 3175 → 3767 / 2359 / 595 | 4 | Dressed side wings at the near tier: segmented corner pilasters, a shadowed string course between the window rows, a stone cornice band and a denser wing window rhythm; the portico front and balcony are untouched. |
| Museu da Baleia | 0.674 | 2697 → 3261 / 963 / 237 | 4 | Landward walls gain a stone plinth course and a row of small square lights over a shadow line; the harbour face gains coursed stone bands and a stone cornice band. |
| Teatro Micaelense | 0.866 | 1158 → 1380 / 288 / 110 | 4 | Side and rear walls gain a stone plinth course, shadow line, attic lights under a dressed cornice; the blank foyer end bays gain framed windows (kept flush with the plane so the Round 25 approach ray still lands). |
| Reid's Palace | 1.192 | 4847 → 5753 / 1485 / 461 | 4 | Denser veranda glazing rhythm (2.8 m bays at the near tier, high detail and above) and shadowed string courses between the veranda levels on the public faces. |
| Palácio de Sant'Ana | 1.743 | 2121 → 2569 / 501 / 303 | 4 | Ashlar plinth blocks, shadowed eave and floor courses and segmented base/shaft/capital pilasters on the street fronts (`frontages.js` dressed bands, near tier only). |
| Teatro Baltazar Dias | 1.881 | 2993 → 3549 / 621 / 273 | 4 | Same dressed bands, plinth blocks and segmented pilasters on the theatre fronts; sign frieze untouched. |
| Quinta Vigia | 2.698 | 1574 → 1858 / 394 / 286 | 4 | Same dressed bands and segmented pilasters on the quinta fronts; existing louvred shutters untouched. |

The largest increase in any preset or tier is 21.1% (Palácio de
Sant'Ana near tier at high/ultra). For the five frontage/rebuilt
models the additions are gated to the near tier at high detail and
above (the `fine`/`detail>=2` paths), so low and medium presets and
the middle and far tiers are unchanged; the three Round 25 models
add at the near tier in every preset, inside both the 25% prompt
budget and their Round 25 former-count budgets. Draw counts and
material sets are unchanged in every preset and tier: additions join
the existing masonry batches in `frontages.js`, `w346-rebuilt.js`,
`w346-models.js` and `w346-heritage.js` (the `wing()` dressed path is
taken only by Fonte Bela; the Museu Carlos Machado wing path is
unchanged). Registered peaks are unchanged to the centimetre and
local bounds do not grow: every added point lies on or inside the
surveyed wall plane, so the w346-r2 containment, inset and tier-order
checks still pass.

Integrate with the eight absolute-altitude poses in
[ember-ilhas-r5.json](../../../tools/qa/cameras/ember-ilhas-r5.json)
(15:00, 2026-06-21). Stations stand 31-50 m from their front targets
on the surveyed front edges (CR7 door face, Fonte Bela long front,
Baleia harbour faces, Micaelense foyer front, Reid's long veranda,
Sant'Ana and Teatro Baltazar Dias street fronts, Quinta Vigia front)
and aim at mid-height of the dressed elevation. All eight poses pass
`pose-check` without movement (the Teatro Baltazar Dias station
stands over the harbour water facing the front, as at the Horta
marina in Round 2). No rebake is needed.

Verification, one file per Node process: `ember-r5.test.js` passed
9/9 (per-model triangle budgets against the frozen baseline,
unchanged draws and materials, peak and footprint preservation,
deterministic rebuilds, and camera distances). `ember-r1.test.js`
passed 9/9, `ember-r2.test.js` 9/9, `w346.test.js` 7/7,
`w346-r2.test.js` 98/98, `w346-r24.test.js` 6/6, `w346-r25.test.js`
5/5, `w346-r27.test.js` 4/4, `w346-r28.test.js` 4/4,
`santana.test.js` 1/1, `churches.test.js` 8/8 and
`w346-sites.test.js` 3/3. The region index test passed 204/205: the
one failure is Cabo Girão at low (3.58 m against the 3.2 m
reference), the pre-existing Round 25 skywalk change documented in
rounds 1-2, untouched by this round. One integrator item remains:
`w346-r26.test.js` freezes the global screening ranking
(triangles/plain/score) for every model outside its own and the
Round 27/28 selections, so its three budget/contact/approach tests
pass but the ranking test now also mismatches the eight Ember round
5 entries (first: Museu CR7). Refresh that baseline ranking and add
the eight ids to its later-selection exclusions, as Rounds 27 and 28
did for theirs; the Round 1 selections already mismatch there in the
same way. The full suite and performance benchmarks were left to the
architect.

### Ember round 6 — second detail pass on the next lowest-density buildings

Selection replays the current `w346-r25-scan.mjs` ranking (LOD0 near-tier
triangles per footprint m², `mode: 'replace'` models) over every built
model and skips bridges, viaducts, dams, rail and road structures,
natural sites, monuments under 10 m², radius-proxy impérios, the
twenty-four models changed in Ember rounds 1, 2 and 5, and the models
whose counts or digests are frozen exactly by the `w346-r23`/`w346-r24`
baselines (among them hotel-monte-palace-sete-cidades,
forte-de-sao-bras, mercado-da-graca,
forte-de-nossa-senhora-do-amparo and the Round 23 coursed-stone
churches), plus the Wave 8 churches that share the southern church
builder outside this region's editable folders. The eight lowest-density
remaining buildings all have a dedicated builder in this folder. Their
Round 25/26 budget tests allow at most 125% of their former counts, so
every addition is gated to the near tier and partitions existing wall
bands on the surveyed plane (or recesses into it), reusing the existing
material batches: OSM rings, anchors, placement, registered peaks and
draw counts are unchanged and no new terrain contact is introduced.
Pre-edit counts are frozen in
[ember-r6-baseline.json](../../../test/landmarks-ilhas/ember-r6-baseline.json),
measured with the CPU fixture at every preset before any edit. All
presets build identical counts for these eight builders, so the single
triangles column below is the near tier at every preset; middle and far
tiers are unchanged.

| Landmark | Density before (tri/m²) | High triangles near / middle / far before → after | Draws per tier | Detail added |
| --- | ---: | --- | --- | --- |
| Centro das Artes Casa das Mudas | 0.06 | 306 → 362 / 226 / 110 | 3 | Coursed basalt cheeks on the long terrace walls (darker lower course under the stone wall) and a three-band cornice — accent band, shadow groove, stone cap — over the terrace glazing. |
| Aerogare Civil das Lajes | 0.30 | 2632 → 3044 / 1392 / 400 | 4 | Panelled accent fascia with pale expansion joints under the blue barrel vault, and board-marked concrete panels divided by a shadowed horizontal joint below the ribbon glazing on the side walls. |
| Igreja do Porto da Cruz | 0.48 | 340 → 372 / 296 / 236 | 4 | West front: segmented basalt courses with dark joints and a stone string course on the flanking walls, voussoir segments over the recessed portal, and a stone sill band under the gallery figures. Inside its Round 25 former-count budget. |
| Pestana Casino Park | 0.79 | 5589 → 6213 / 2679 / 1189 | 4 | Stone capitals on the ground-floor hotel piers, a shadowed string course over the piers on the long elevations, divided recessed panes in the first-floor frontage bays, and a three-band crown cornice. |
| Savoy Palace | 0.92 | 5903 → 6939 / 2943 / 1607 | 4 | Segmented basalt ashlar with stone joints on the dark ground-floor band, and on the relief fronts a balcony shadow groove under pier-divided white spandrels at every floor. |
| Museu da Electricidade, Casa da Luz | 1.13 | 1374 → 1508 / 1048 / 252 | 4 | Dressed eave course (white band, shadow groove, stone cap), stone capitals on the frontage window jambs, and a shadowed sill course under the tall turbine-hall windows. |
| Museu de Angra do Heroismo | 1.24 | 2531 → 2941 / 1675 / 215 | 4 | Street front: segmented ashlar pilasters at the bay joints and a three-band shadowed string course between the floors; the same string course on the long side elevations. Inside its Round 25 former-count budget. |
| Sociedade Amor da Pátria | 1.69 | 3095 → 3563 / 1143 / 383 | 4 | Segmented pilasters between the side window bays and a three-band string course at the old floor line, a segmented crown band, and a three-band stone course over the ground-floor front windows. |

The largest increase in any preset or tier is 18.3% (Centro das Artes
Casa das Mudas near tier), inside both the 25% prompt budget and each
model's Round 25/26 former-count budget. Draw counts and material sets
are unchanged in every preset and tier: additions join the existing
masonry batches in `w346-coast.js`, `w346-public.js`, `w346-models.js`
and `w346-heritage.js`. Registered peaks are unchanged to the
centimetre and local bounds do not grow: every added point lies on or
inside the surveyed wall plane, so the Round 25 containment and contact
checks still pass unchanged.

Integrate with the eight absolute-altitude poses in
[ember-ilhas-r6.json](../../../tools/qa/cameras/ember-ilhas-r6.json)
(15:00, 2026-06-21). Stations stand 35–49 m from their front targets on
the surveyed front edges (Mudas terrace front, Lajes arrivals hall,
Porto da Cruz west front, Pestana frontage bays, Savoy relief wing,
Casa da Luz door edge, Angra street front, Sociedade front) and aim at
mid-height of the dressed elevation. All eight poses pass `pose-check`
without movement. No rebake is needed.

Verification, one file per Node process: `ember-r6.test.js` passed 9/9
(per-model triangle budgets against the frozen baseline, unchanged
draws and materials, peak and footprint preservation, deterministic
rebuilds, and camera distances). `ember-r1.test.js` passed 9/9,
`ember-r2.test.js` 9/9, `ember-r5.test.js` 9/9, `w346-r24.test.js` 6/6,
`w346-r25.test.js` 5/5 and `w346.test.js` 7/7. `w346-r26.test.js` passed
3/4: its budget, contact and approach tests pass, and the ranking test
now first mismatches Igreja do Porto da Cruz — the same integrator item
documented for rounds 1 and 5 (refresh the Round 26 baseline ranking and
add the Ember selections to its later-selection exclusions). The region
index test passed 204/205: the one failure is Cabo Girão at low
(3.58 m against the 3.2 m reference), the pre-existing Round 25 skywalk
change documented in rounds 1-2 and 5, untouched by this round. The full
suite and performance benchmarks were left to the architect.

### Ember round 7 — second detail pass on the next lowest-density buildings

Selection replays the current `w346-r25-scan.mjs` ranking (LOD0 near-tier
triangles per footprint m², `mode: 'replace'` models; the structure-mode
entries are natural sites, turbines, harbours, bridges or radius-proxy
imperios, or already edited in Ember rounds 1-2) over every built model
and skips bridges, viaducts, dams, rail and road structures, natural
sites, monuments under 10 m², radius-proxy impérios, the thirty-two
models changed in Ember rounds 1, 2, 5 and 6, the Wave 8 churches, and
the models whose counts or digests are frozen exactly by the
`w346-r23`/`w346-r24` baselines (among them hotel-monte-palace-sete-cidades,
forte-de-sao-bras, mercado-da-graca, forte-de-nossa-senhora-do-amparo,
fortaleza-do-pico, palacio-de-sao-lourenco,
palacio-dos-capitaes-generais, se-do-funchal,
igreja-matriz-de-machico, igreja-de-sao-miguel-arcanjo and the other
Round 23 coursed-stone churches). The eight lowest-density remaining
buildings all have a dedicated builder in this folder.
terra-nostra-garden-hotel (Round 26 budget) and
mercado-dos-lavradores (Round 27 budget) keep headroom under 125% of
their former counts, verified below. Every addition is gated to the
near tier and partitions existing wall bands on the surveyed plane (or
segments existing proud courses in place), reusing the existing
material batches: OSM rings, anchors, placement, registered peaks and
draw counts are unchanged and no new terrain contact is introduced.
Pre-edit counts are frozen in
[ember-r7-baseline.json](../../../test/landmarks-ilhas/ember-r7-baseline.json),
measured with the CPU fixture at every preset before any edit.

| Landmark | Density before (tri/m²) | High triangles near / middle / far before → after | Draws per tier | Detail added |
| --- | ---: | --- | --- | --- |
| Câmara de Angra | 1.70 | 1471 → 1747 / 631 / 183 | 4 | Nine-bay street front and denser side bays at the near tier (medium detail and above; low unchanged), ashlar-segmented string and eave courses with lime joints, and a dark shadow groove in the front mid course. |
| Convento de São Francisco, Vila do Porto | 1.73 | 1774 → 2142 / 1028 / 370 | 9 / 9 / 7 | Segmented front string and eave courses, trim mullions dividing every side pane, a denser side-pane rhythm, and a trim sill under the belfry oval window. |
| Igreja de São Bento, Ribeira Brava | 1.83 | 1173 → 1423 / 455 / 141 | 4 | Front side bays split into paired windows either side of a white pier, ashlar-segmented plinth/eave bands on the front and side walls, and denser recessed side windows. |
| Câmara Municipal do Funchal | 1.89 | 3096 → 3684 / 1414 / 232 | 6 / 6 / 5 | Segmented front string and eave courses, a trim mid-rail across every terrace balcony, transoms in the front windows, and trim mullions in the side panes. |
| Igreja do Colégio do Funchal | 1.99 | 1402 → 1640 / 690 / 180 | 4 | Ashlar-segmented stone bands between the door, window and niche rows and on the front plinth/eave, denser front side bays, and denser recessed side windows. |
| Terra Nostra Garden Hotel | 2.02 | 4768 → 5580 / 1544 / 686 | 4 | Ashlar-segmented white eave course, a shadowed dark course under each window row, and a denser recessed pane rhythm on both floors. |
| Casa de Abrigo do Pico Ruivo | 2.12 | 483 → 571 / 411 / 163 | 4 | Ashlar-segmented lime eave course on the long faces, denser shutter windows on the rear and side faces, and a trim cap slab on the chimney stack. |
| Mercado dos Lavradores | 2.19 | 6552 → 7800 / 3336 / 1508 | 6 / 6 / 4 | Trim eave course over the long street walls, denser exterior bays, and trim lintels over every ground-floor opening (lintels at medium detail and above; low tier +7.1% from bays and eave only). |

The largest increase in any preset or tier is 21.3% (São Bento near
tier), inside both the 25% prompt budget and the Round 26/27 former-count
budgets of Terra Nostra (5580 < 5952) and the Mercado (7800 < 8085).
Draw counts and material sets are unchanged in every preset and tier:
additions join the existing masonry, panel and box batches in
`w346-sites17.js`, `civic.js`, `parish-fronts.js`, `w346-coast.js`,
`w346-sites19.js` and `madeira-market.js`, all gated by landmark id or
design flag so the other models sharing those builders (Capitães,
Praia hall, Columbo, the remaining parish churches) keep their exact
counts. Registered peaks are unchanged to the centimetre and local
bounds grow by at most 0.15 m: every added point lies on or inside the
surveyed wall plane, or in an existing proud course, so the Round 25/26
containment and contact checks still pass unchanged.

Integrate with the eight absolute-altitude poses in
[ember-ilhas-r7.json](../../../tools/qa/cameras/ember-ilhas-r7.json)
(15:00, 2026-06-21). Stations stand 36–46 m from their front targets on
the surveyed front edges (Angra hall front edge, convent belfry front,
São Bento west front, Funchal hall terrace front, Colégio split front,
Terra Nostra entrance face, Pico Ruivo public side, Mercado gate) and aim
at mid-height of the dressed elevation. No rebake is needed.

Verification, one file per Node process: `ember-r7.test.js` passed 9/9
(per-model triangle budgets against the frozen baseline, unchanged draws
and materials, peak and footprint preservation, deterministic rebuilds,
and camera distances). `ember-r5.test.js` passed 9/9, `ember-r6.test.js`
9/9, `w346.test.js` 7/7, `w346-r24.test.js` 6/6, `w346-r25.test.js` 5/5,
`w346-r27.test.js` 4/4 (including the Mercado contact envelope),
`santana.test.js` 1/1 and `churches.test.js` 8/8. `w346-r2.test.js`
passed 96/98: the two failures are the pre-existing Savoy Palace and
Pestana Casino Park tier-budget failures left by round 6 (their near
tiers exceed the fixture's flat 6000-triangle starter budget), untouched
by this round; the Casa de Abrigo containment, inset and repeatability
checks in the same file pass. `w346-r26.test.js` passed 3/4: its budget,
contact and approach tests pass (Terra Nostra included), and the ranking
test still first mismatches Igreja do Porto da Cruz — the same
integrator item documented for rounds 1, 5 and 6 (refresh the Round 26
baseline ranking and add the Ember selections to its later-selection
exclusions). The region index test passed 204/205: the one failure is
Cabo Girão at low (3.58 m against the 3.2 m reference), the pre-existing
Round 25 skywalk change documented in rounds 1-2, 5 and 6, untouched by
this round. The full suite and performance benchmarks were left to the
architect.

### Ember round 8 — second detail pass on the next lowest-density buildings

Selection replays the current `w346-r25-scan.mjs` ranking (LOD0 near-tier
triangles per footprint m², `mode: 'replace'` models; the structure-mode
entries are natural sites, turbines, harbours, bridges or radius-proxy
imperios, or already edited in Ember rounds 1-2) over every built model
and skips bridges, viaducts, dams, rail and road structures, natural
sites, monuments under 10 m², radius-proxy impérios, the forty models
changed in Ember rounds 1, 2, 5, 6 and 7, the Wave 8 churches, and
the models whose counts or digests are frozen exactly by the
`w346-r23`/`w346-r24` baselines (among them hotel-monte-palace-sete-cidades,
mercado-da-graca, fortaleza-do-pico, se-do-funchal,
igreja-matriz-de-machico, igreja-de-sao-miguel-arcanjo and the other
Round 23 coursed-stone churches). The eight lowest-density remaining
buildings all have a dedicated builder in this folder.
museu-carlos-machado-santo-andre (Round 26 budget) and
assembleia-legislativa-dos-acores, octant-ponta-delgada and
teatro-angrense (Round 27 budget) keep headroom under 125% of
their former counts, verified below. Every addition is gated to the
near tier (except the Carlos Machado wing window pitch, which also
reaches the middle tier) and partitions existing wall bands on the
surveyed plane (or segments existing proud courses in place),
reusing the existing material batches: OSM rings, anchors, placement,
registered peaks and draw counts are unchanged and no new terrain
contact is introduced. Pre-edit counts are frozen in
[ember-r8-baseline.json](../../../test/landmarks-ilhas/ember-r8-baseline.json),
measured with the CPU fixture at every preset before any edit.

| Landmark | Density before (tri/m²) | High triangles near / middle / far before → after | Draws per tier | Detail added |
| --- | ---: | --- | --- | --- |
| Igreja Matriz de Nossa Senhora dos Milagres, Corvo | 2.23 | 837 → 1037 / 319 / 107 | 4 / 4 / 4 | Ashlar-segmented front plinth and eave courses, denser front side bays (3.2 m pitch) and recessed side windows (3.4 m pitch with segmented side bands), a triple-archivolt portal, and a stone string course with segmented bell band on the spire tower. |
| Assembleia Legislativa dos Açores | 2.27 | 4369 → 5185 / 1337 / 373 | 4 / 4 / 4 | Ashlar-segmented white eave course (5 m blocks, basalt joints), the side accent band split by a shadow groove with a segmented upper course, and denser side bays (2.5 m pitch) at the near tier; the frieze front is untouched. |
| Igreja Matriz de Santa Cruz, Graciosa | 2.30 | 1618 → 1990 / 628 / 342 | 4 / 4 / 4 | Ashlar-segmented trim plinth and eave courses, a three-course string band between the front storeys, divided upper front panes, denser side windows (4.3 m pitch), and a string course with segmented bell band on the belfry. |
| Museu Carlos Machado, Santo André | 2.33 | 4858 → 5408 / 2814 → 2914 / 674 | 4 / 4 / 4 | The dressed wing treatment on the convent's outer wings (segmented corner pilasters, shadowed string course between the rows, stone cornice), one extra window per row on the portico side wings at the near tier, and segmented stone courses on the narrow public return; the portico front itself is untouched. |
| Octant, Ponta Delgada | 2.35 | 3811 → 4587 / 1771 / 367 | 4 / 4 / 4 | Denser marina glazing (2.05 m pitch), ashlar-segmented white floor bands with basalt joints at every floor, and the landward teal spandrel split by a shadow groove under the glazing. |
| Teatro Angrense | 2.42 | 2120 → 2358 / 748 / 292 | 4 / 4 / 4 | Side and rear walls gain a shadowed string course across the blank ground floor, a segmented white sill course under the upper windows and a denser window rhythm (2.1 m pitch); the cornice band is ashlar-segmented on every elevation. The named front frieze is untouched. |
| Capela dos Milagres, Machico | 2.62 | 722 → 880 / 414 / 230 | 7 / 7 / 7 | Basalt plinth and eave bands on the front and sides carrying the denser side windows (2.2 m pitch, sills raised above the stone base), quoins segmented with lime joints, finer pointed-arch voussoirs (14 sections), and a segmented basalt sill course under the oculus. |
| Igreja de Nossa Senhora da Piedade, Vila Baleira | 2.67 | 1221 → 1517 / 725 / 469 | 4 / 4 / 4 | Ashlar-segmented stone plinth and eave courses, a three-part west front (central arched portal flanked by tall windows on both storeys), and a stone string course with segmented trim band on the tower shaft. |

The largest increase in any preset or tier is 24.2% (Vila Baleira near
tier), inside both the 25% prompt budget and the former-count budgets
of Carlos Machado (5408 < 5532, Round 26), Assembleia (5185 < 5271),
Octant (4587 < 4640) and Teatro Angrense (2358 < 2637; Round 27).
Draw counts and material sets are unchanged in every preset and tier:
additions join the existing masonry, panel and box batches in
`parish-fronts.js`, `survey-fronts.js`, `w346-heritage.js`,
`w346-coast.js`, `w346-public.js`, `w346-models.js` and
`w346-sites18.js`, all gated by landmark id, design flag or tier so
the other models sharing those builders (Vila do Porto matriz, Fonte
Bela, the other parish churches, Terra Nostra, Fortaleza do Pico and
the cableway) keep their exact counts — 25 neighbouring models were
spot-checked at the near tier after the edits and are unchanged.
Registered peaks are unchanged to the centimetre and local bounds do
not grow at all: every added point lies on or inside the surveyed
wall plane, or in an existing proud course, so the Round 25/26
containment and contact checks still pass unchanged.

Integrate with the eight absolute-altitude poses in
[ember-ilhas-r8.json](../../../tools/qa/cameras/ember-ilhas-r8.json)
(15:00, 2026-06-21). Stations stand 34-49 m from their front targets on
the surveyed front edges (Corvo west front, Assembleia frieze front,
Santa Cruz frontispiece, Carlos Machado portico front, Octant sea
front, Teatro Angrense name front, Milagres door front, Vila Baleira
gable front) and aim at the dressed elevation (60% of registered
height where the neighbouring roofs block the lower ray). All eight
poses pass `pose-check` without movement (the Milagres station stands
over the bay water facing the front). No rebake is needed.

Verification, one file per Node process: `ember-r8.test.js` passed 9/9
(per-model triangle budgets against the frozen baseline and the
Round 26/27 former counts, unchanged draws and materials, peak and
footprint preservation, deterministic rebuilds, and camera distances).
`ember-r1.test.js` passed 9/9, `ember-r2.test.js` 9/9,
`ember-r5.test.js` 9/9, `ember-r6.test.js` 9/9, `ember-r7.test.js` 9/9,
`w346.test.js` 7/7, `w346-r24.test.js` 6/6, `w346-r25.test.js` 5/5,
`w346-r27.test.js` 4/4, `w346-r28.test.js` 4/4, `w248.test.js` 14/14,
`santana.test.js` 1/1, `churches.test.js` 8/8 and
`w346-sites.test.js` 3/3. `w346-r2.test.js` passed 96/98: the two
failures are the pre-existing Savoy Palace and Pestana Casino Park
tier-budget failures left by round 6, untouched by this round.
`w346-r26.test.js` passed 3/4: its budget, contact and approach tests
pass, and the ranking test still first mismatches Igreja do Porto da
Cruz — the same integrator item documented for rounds 1, 5, 6 and 7
(refresh the Round 26 baseline ranking and add the Ember selections
to its later-selection exclusions). The region index test passed
204/205: the one failure is Cabo Girão at low (3.58 m against the
3.2 m reference), the pre-existing Round 25 skywalk change documented
in rounds 1-2, 5, 6 and 7, untouched by this round. The full suite
and performance benchmarks were left to the architect.

### Ember round 10 — second detail pass on the next lowest-density models

Selection replays the current `w346-r25-scan.mjs` ranking (LOD0 near-tier
triangles per footprint m² folded into the scan score, `mode: 'replace'`
models; the structure-mode entries are natural sites, turbines,
harbours, bridges or radius-proxy imperios, or already edited in Ember
rounds 1-2) over every built model and skips bridges, viaducts, dams,
rail and road structures, natural sites, monuments under 10 m²,
radius-proxy impérios, the forty-eight models changed in Ember rounds
1, 2, 5, 6, 7 and 8, the Wave 8 churches, and the models whose counts or
digests are frozen exactly by the `w346-r23`/`w346-r24` baselines (among
them hotel-monte-palace-sete-cidades, mercado-da-graca,
farol-do-albarnaz, farol-de-goncalo-velho, forte-de-santa-cruz-horta,
vila-do-porto-matriz, se-de-angra and the other Round 23 coursed-stone
churches). The eight lowest-detail remaining models all have a dedicated
builder in this folder. farol-da-ponta-do-pargo (Round 25 budget),
igreja-de-sao-martinho-funchal and torre-solmar (Round 27 budget) and
igreja-inglesa-do-funchal (Round 28 budget) keep headroom under 125% of
their former counts, verified below. Every addition is gated to the
near tier and partitions existing wall bands on the surveyed plane (or
segments existing proud courses in place), reusing the existing material
batches: OSM rings, anchors, placement, registered peaks and draw
counts are unchanged and no new terrain contact is introduced.
Pre-edit counts are frozen in
[ember-r10-baseline.json](../../../test/landmarks-ilhas/ember-r10-baseline.json),
measured with the CPU fixture at every preset before any edit.

| Landmark | Density before (tri/m²) | High triangles near / middle / far before → after | Draws per tier | Detail added |
| --- | ---: | --- | --- | --- |
| Farol dos Capelinhos | 3.06 | 1073 → 1329 / 585 / 221 | 2 / 2 / 2 | Ruined keeper-house long walls gain one empty recessed window reveal per court span with basalt sill and lintel courses, partitioned into the white wall; the tower shaft gains a basalt string course across its plain faces. The ruin stays roofless and unlit. |
| Termas do Carapacho | 2.75 | 3642 → 4352 / 1594 / 180 | 4 / 4 / 4 | Seaward arcade windows denser (7 per segment in place of 5) under an ashlar-segmented stone head band with pale joints; the same head band on the side walls and segmented three-block corner pilasters with pale joints on every edge. |
| Igreja de São Martinho, Funchal | 2.74 | 3821 → 4397 / 1773 / 321 | 4 / 4 / 4 | Ashlar-segmented stone eave course with pale joints on every elevation, and a denser rhythm of round-headed side lights (one extra bay on the long walls) at street level; the triple-portal front is unchanged. |
| Farol da Ponta do Pargo | 2.78 | 1759 → 2035 / 617 / 211 | 4 / 4 / 4 | The white frieze under the keeper-wing eaves is ashlar-segmented with basalt joints, the square tower shaft gains a basalt string course, and its window sill is segmented with pale joints. |
| Farol do Arnel | 3.91 | 1645 → 2043 / 693 / 283 | 4 / 4 / 4 | Denser keeper-wing windows (3.2 m pitch in place of 3.96 m), the ashlar-segmented frieze under the wing eaves, and the same shaft string course and segmented window sill as the Pargo tower. |
| Torre Solmar | 4.01 | 2811 → 3255 / 2031 / 369 | 3 / 3 / 3 | Panel joints divide the podium-height side walls into bays, and a stone mullion splits the pale centre pane of the lower fourteen floors of every non-tip window — the band read from the street. |
| Igreja Matriz de Santa Cruz, Praia da Vitória | 3.18 | 2626 → 3194 / 1252 / 498 | 4 / 4 / 4 | Paired windows either side of a trim pier on both front storeys under an ashlar-segmented string band, and paired side lights splitting every transept bay; the Manueline door, rose and frieze are untouched. |
| Igreja Inglesa do Funchal | 3.58 | 1522 → 1758 / 1020 / 398 | 4 / 4 / 4 | A shadow groove under an ashlar-segmented white frieze closing every elevation, and paired round-headed lights either side of a stone pier on the temple front wings; the portico, columns and pediment are untouched. |

The largest increase in any preset or tier is 24.2% (Farol do Arnel near
tier), inside both the 25% prompt budget and the former-count budgets
of Pargo (2035 < 2086, Round 25), São Martinho (4397 < 4747) and Solmar
(3255 < 3408; Round 27) and the Inglesa (1758 < 2320; Round 28). Draw
counts and material sets are unchanged in every preset and tier:
additions join the existing masonry batches in `light-stations.js`,
`w346-heritage.js`, `w346-public.js`, `w346-models.js` and
`survey-fronts.js`, all gated by landmark id, design flag or tier so
the other models sharing those builders (Albarnaz, Gonçalo Velho,
Carlos Machado, Porto da Cruz, Hospício, Velas, Teatro Angrense, the
remaining parish churches) keep their exact counts — 19 neighbouring
models were spot-checked at the near tier after the edits and are
unchanged. Registered peaks are unchanged to the centimetre and local
bounds do not grow at all: every added point lies on or inside the
surveyed wall plane, or in an existing proud course, so the Round 25/26
containment and contact checks still pass unchanged.

Integrate with the eight absolute-altitude poses in
[ember-ilhas-r10.json](../../../tools/qa/cameras/ember-ilhas-r10.json)
(15:00, 2026-06-21). Stations stand 34–54 m from their front targets on
the surveyed front edges (Capelinhos south wing, Termas seaward arcade,
São Martinho triple-portal front, Pargo door front, Arnel long wing,
Solmar wing tip, Praia Manueline front, Inglesa temple portico) and aim
at the dressed elevation (30% of the registered height at the Solmar,
where the detail sits in the podium and lower floors). All eight
poses pass `pose-check` without movement (the Termas station stands
over the sea facing the arcade). No rebake is needed.

Verification, one file per Node process: `ember-r10.test.js` passed 9/9
(per-model triangle budgets against the frozen baseline and the
Round 25/27/28 former counts, unchanged draws and materials, peak and
footprint preservation, deterministic rebuilds, and camera distances).
`w346-r25.test.js` passed 5/5, `w346-r27.test.js` 4/4, `w346-r28.test.js`
4/4, `w346-r18.test.js` 8/8 (Capelinhos outlines and height),
`building-seating.test.js` 2/2, `w346.test.js` 7/7, `ember-r8.test.js`
9/9 and `churches.test.js` 8/8. `w346-r2.test.js` passed 96/98: the two
failures are the pre-existing Savoy Palace and Pestana Casino Park
tier-budget failures left by round 6, untouched by this round.
`piquinho.test.js` passed 3/4: its buffer-digest test already mismatched
before this round (first mismatch `mercado-dos-lavradores`, an Ember
round 7 model untouched here), so the eight round 10 ids join that
pending refresh of the `revised` digests and combined rest hash — the
same integrator item documented for the Round 26 ranking baseline. The
region index test passed 204/205: the one failure is Cabo Girão at low
(3.58 m against the 3.2 m reference), the pre-existing Round 25 skywalk
change documented in rounds 1-2 and 5-8, untouched by this round. The
full suite and performance benchmarks were left to the architect.
