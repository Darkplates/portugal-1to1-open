# W16 — Centro landmarks

The module contains 39 procedural models. It covers the full build list and adds
11 sites around Coimbra, Aveiro, Oeste, Médio Tejo and the Beira Interior.
The survey selected 203 OSM features, including 127 actual replacement buildings.
Footprints and corridors use centimetre-rounded PT-TM06 coordinates. The compound
models preserve the relative placement and Copernicus open-height relief of their
parts. RESEARCH.md records the evidence and modelling heights for each site.

The main-thread models reuse W10's geometry and procedural materials. Stone
envelopes preserve polygon rings and courtyards. Arcades, walls and roof facets
share static geometry per material. Repeated masonry, windows and trim are
instanced. The quality setting controls arc and dome tessellation, facade
trim, merlon spacing, and texture filtering. The materials follow the shared
night uniform. When installed, the Sky service applies the atmosphere, wetness
and cloud shadow to the same materials.

## Public API

```js
// registry.js, worker-safe
export const LANDMARKS; // readonly LandmarkEntry[]
// W10 properties plus zone, kind, widthM, depthM, osmIds and sourceIds.
// kind: 'building' | 'bridge' | 'set'
// osmIds: readonly number[] of replacement building ways and negative relations.
// sourceIds: readonly (readonly ['b' | 'a' | 'l' | 'p', number])[]

// index.js, main thread
export { LANDMARKS };
export function createLandmark(id, ctx); // THREE.Object3D
export function disposeLandmark(object); // void

// plugin.js
export { LANDMARKS };
export default { id: 'landmarks-centro', order: 70, selftest }; // W26 registration
```

`ctx.THREE` is required. `ctx.settings?.quality` defaults to high.
`ctx.uniforms?.uNight` is a shared object with a numeric value. Omit it for a
daylit model. The optional W26 `ctx.groundZ` supplies the placement datum in
metres above sea level. The cliff fort and the summit marker use published
absolute datums when this value is available. The gallery constructs both at the
local origin. Invalid landmark IDs throw a RangeError.

The caller supplies the scene position and `rotation.y = -rotationDeg * Math.PI / 180`.
Use projected coordinates and the registry's heightRef to select the anchor
elevation. The root owns the geometry, material, texture and instancing
resources. Remove it from the scene before calling disposeLandmark. The W26
engine mounts and releases these resources through its existing landmark
lifecycle.

## Run

```powershell
node --test test/landmarks-centro/
node --test test/landmarks-centro/ test/landmarks/landmarks.test.js test/shared/ test/engine/
node server/server.mjs --port 8080 --tiles data/tiles-lisbon-flat
```

Open `http://localhost:8080/landmarks/centro/preview.html`. The gallery has
39 selections, four presets, orbit and zoom, a day/night switch, a triangle
count and a 1.8 m person. Append `?selftest=1` for the WebGL gallery check.
Append `?tiles=1` to try the selected landmark's L0 terrain. The Lisbon slice
has no Centro tiles, so the gallery uses its standalone terrain in that case.
The preview loads three.js 0.170.0 using the project import map.

From the repository root, search the local compressed feature buckets or
regenerate the bundled survey data with the following commands.

```powershell
node client/landmarks/centro/survey.mjs --site paco-das-escolas
node client/landmarks/centro/survey.mjs --site wave1-tomar
node client/landmarks/centro/survey.mjs 40.64187 -8.65558 100 Q9698854
node client/landmarks/centro/generate-survey.mjs
```

The generator reads data/features and data/terrain and writes the two generated
JavaScript files in this module. Serve the checked-in outputs to use the module
without copying the source datasets. The Node geometry test accepts an existing
Three.js ESM file through PT1TO1_TEST_THREE.

## Verification

- Node 24.19.0 ran 43 W16 tests with zero failures or skips. All 39 models
  built at all four presets. The checks cover finite transformed geometry,
  materials, triangle limits, height within 10% of the respective reference
  envelope, day/night uniform binding, bridge dimensions, and cliff placement.
  The isolated run took 2.035 s.
- All 203 source features, including 127 distinct building IDs, were found in
  the national extract. Re-running the generator reproduced both generated
  files byte for byte.
- W26 indexed all 39 regional entries alongside the 27 national entries and
  assigned each regional anchor to its correct L0 tile. The combined W16,
  W10, shared and engine suite passed 116 tests in 2.814 s.
- At high quality the largest mesh set was Óbidos, with 43,916 triangles in
  six meshes. The largest single-building model was Buçaco, with 19,172
  triangles. The maximum material count was four, and the maximum mesh count
  at high quality was 20. The largest individual models at low, medium and
  ultra used 26,292, 32,424 and 54,188 triangles. Triangles include every instance.
- W09 served the 14 gallery files with HTTP 200 and byte-for-byte response
  bodies. The first Centro terrain request returned the expected 404 against
  the Lisbon slice. The real Lisbon control tile returned HTTP 200 and gzip.
  The local browser and target GPU were outside the worker verification.
  Model geometry and budgets were measured with W10's headless Three adapter.
  The browser self-test and 1440p frame-rate measurement remain to run.

## Corrections to wave-1 registry

Distances below compare the present anchor with the local OSM bounding-box
centre. Coordinates are WGS84. Radius suggestions include a small margin.

| W10 entry | Local survey and integration correction |
|---|---|
| Torre da Universidade de Coimbra | Building 115574903 at 40.2077954, -8.4264793, 53.82 m from W10's anchor. Set osmIds to [115574903]. Use the surveyed centre, approximately -10.38 degrees for the square footprint and 8 m radius. The adjoining Paço selects the three adjacent palace/chapel IDs and Biblioteca Joanina selects 51293313. |
| Mosteiro da Batalha | Compound relation -1632942 has bounding-box centre 39.6592410, -8.8255728, 10.95 m from W10's anchor. Nave 444670164 centres at 39.6587824, -8.8257475. The nave alignment supports the existing rotation of about 88 degrees. Set the replacement IDs to [-1632942, 444670164]. The compound envelope suggests 109 m radius about its OSM centre. The W10 model covers a subset of the entire outline, so retain its nave anchor until the model is aligned against both footprints together. |
| Santuário de Fátima | Rosary basilica building 1029122076 centres at 39.6323332, -8.6716802, 15.13 m from W10's anchor. Use that centre and exact ID, approximately 43 degrees for the long axis with the front southwest, and a 45 m radius around the represented basilica. |
| Convento de Cristo, Tomar | Charola building 462184109 centres at 39.6036109, -8.4190032, 47.80 m from W10's anchor. Use that anchor, [462184109] and a 16 m radius. The outer rotunda is approximately 24 m across. The compound -6826254 contains the other convent structures. Fit the portal direction in the world before applying a rotation change. |
| Mosteiro de Alcobaça | The W10 registry and model dispatch contain no Alcobaça entry. The local OSM cathedral is 1120306742 at 39.5481549, -8.9794181. The linked former-monastery hotel is 1120306745, with Wikidata Q16144473. W16 treats Alcobaça as verification-only as assigned. A new national model and explicit replacement IDs are needed. |

## Integration requests

- W04 can import each regional registry.js from its existing loadDependencies
  step, union it with the national registry, and add its entries to the place
  index. For entries carrying osmIds, match by (zone, signed building ID) before
  applying any legacy name or radius logic. Restrict name-and-distance fallback
  to legacy entries without exact IDs. Use those matches to set BF.LANDMARK and
  the landmark string. Rebake affected cells and republish the place index to
  activate this on existing data.
- For L0 visual overlays, review the custom wall and funicular lines together with
  W06. Where the custom mesh wholly represents an OSM line, suppress that
  specific generic render line while keeping the underlying route data.
  The research sourceIds also contain alignment and reference features, so use
  explicit per-feature selection for this step.

## Known limitations

- Architectural heights without vertical surveys are recorded as working
  estimates. The set height includes terrain relief, so use the component
  heights for documentation about individual buildings.
- Large sites depict selected exterior fabric. Conímbriga uses OSM points for
  the house, forum and bath layouts. The boat, garden and small building
  ornaments are stylized. The two aqueduct corridors and the bridge use
  surveyed horizontal geometry and an authored grade. Verify deck connections,
  waterfront heights and overlap with the ground meshes against the regional bake.
- The standalone terrain is an interpolation of component-base samples. With a
  compatible bake, the gallery samples the selected anchor tile and uses the
  standalone terrain beyond it. Browser draw calls and GPU cost include other
  world systems and were outside the CPU geometry timing.

Enum requests: none.

## Wave 4 — W40 Centro tier 2

The Centro registry contains 79 entries. The 40 additions cover the complete W40
brief, with seven additional landmarks at Porto de Mós, Abrantes, Nazaré,
Berlenga, Lorvão, Sabugal and Castelo Novo. The Alcobaça model includes the west
façade, church, flanking ranges, cloister wing and its separately located
kitchen stack. The Berlenga fort includes the stony approach, bridge arches and
island steps. The Fórum crossings and the two market squares use the v2 bake
to fit their railings, paving and stalls to the game surface.

[Wave 4 research and sources](RESEARCH.md#wave-4--centro-tier-2) records the
architectural decisions, published dimensions and modelling estimates.
[The survey catalogue](wave4-catalogue.mjs) records the selected shapes, component
height targets and façade headings. Compound elevations use the local Copernicus
open-terrain grid, except the published v2 deck and square samples and the authored
near-shore datums. Negative replacement IDs refer to OSM relations.

### Public API and run

The existing `LANDMARKS`, `createLandmark(id, ctx)` and
`disposeLandmark(object)` exports keep their signatures. The worker-safe
registry accepts both tiers. New entries expose an optional `palette` name for
the regional materials. The main-thread module also exports
`getLandmarkParts(id) → Part[] | undefined` for the preview and survey audit.
Treat the lookup result as read-only. Ring positions are `[x,z]`, sampled
paths are `[x,y,z]`, and the engine applies the combined registry's anchor and
rotation as usual. The original 39 entries continue to use their existing survey.

```powershell
node client/landmarks/centro/generate-wave4-survey.mjs
node --test test/landmarks-centro/
node --test test/landmarks-centro/ test/landmarks/landmarks.test.js test/shared/ test/engine/ test/bake/
node server/server.mjs --port 8081 --tiles data/tiles-v2
```

The generator reads `data/features-v2`, `data/terrain` and `data/tiles-v2`.
It regenerates only `wave4-index.js` and `wave4-footprints.js` in this folder.
The preview at `/landmarks/centro/preview.html` accepts
`?landmark=mosteiro-de-alcobaca`, `?tiles=1` and `?selftest=1`. Its self-test
exercises all 79 at the selected preset and renders Alcobaça, Berlenga fort
and the Covilhã church again with the night uniform enabled.

### Verification

- Node 24.19.0, Windows, 4 December 2026 at about 15:15 Lisbon time, with other
  workspace jobs running. Before the changes, the 43 Centro tests took 2.236 s.
  Afterward, 88 Centro tests took 5.701 s, and the final combined run passed all
  204 tests in 19.295 s. Both runs had zero skips. Suite duration includes the
  data audits and differs from per-model CPU build time.
- The survey found all 207 tier-2 source features and 115 signed replacements.
  The independent reprojection test checked 2,399 stored ring, path and point
  vertices with a 0.72 cm maximum error. The engine found all 40 anchor tiles
  and the baker resolved all 115 replacement IDs. Regeneration reproduced the
  two JavaScript tables byte for byte.
- The HTTP check served 13 preview and module resources byte for byte. It
  decoded all 40 anchor tiles from the existing v2 server route and confirmed
  gzip responses. For the Aveiro bridge overlays, the v2 road elevations reach
  about 7.7–9.2 m above sea level at midspan. The rails now follow those baked
  line heights.
- The Node geometry adapter built each model at low, medium, high and ultra,
  checked transformed buffers, verified material and height envelopes, and
  checked the shared night-uniform reference. The tier-1 high maximum remains
  43,916 triangles at Óbidos. The highest new model is Alcobaça at 52,024
  triangles on high and 54,040 on ultra. The highest new individual building
  is Sé Nova with 32,492 on high and 41,124 on ultra. Every model uses at most
  four materials. The table counts instances, and its height column is the
  high-preset geometry envelope in metres.

| Entry | Height (m) | Low / Medium / High / Ultra triangles | Replacement OSM IDs |
| --- | ---: | ---: | --- |
| `mosteiro-de-alcobaca` | 36.18 | 26392 / 50512 / 52024 / 54040 | 1120306742, -15257346, 1120306743, 1120540577, 1120421641, 1120306744, 1120540578, 1120540579, 1120308229, 1120306746, 1120306747, 1120306745, 1120306748 |
| `igreja-sao-joao-baptista-tomar` | 34.19 | 4344 / 4344 / 4344 / 4344 | -18593779, 1353709657 |
| `praca-da-republica-tomar` | 13.60 | 3604 / 5092 / 5092 / 5092 | 130669186 |
| `roda-do-mouchao` | 7.19 | 2604 / 3060 / 3744 / 4428 | — |
| `castelo-de-ourem` | 12.56 | 636 / 636 / 828 / 828 | -9348685, -9348679, -9348680, -9348681, -9348682, -9348683, -9348684 |
| `paco-dos-condes-de-ourem` | 27.94 | 4185 / 4185 / 4497 / 4497 | -9319350, -9349555, -9349624, -9349495, 670258328, 670258329 |
| `igreja-da-graca-santarem` | 24.00 | 3684 / 3684 / 3684 / 3684 | 1340880719 |
| `portas-do-sol-santarem` | 29.12 | 4386 / 5322 / 11022 / 13686 | — |
| `castelo-de-torres-vedras` | 20.01 | 3476 / 3980 / 7004 / 8396 | 150090294, 1504167655 |
| `fortaleza-de-peniche` | 26.35 | 6666 / 8490 / 8490 / 8490 | 411115922, 411115914, 138744954, 1308671532 |
| `forte-sao-joao-baptista-berlenga` | 44.74 | 8640 / 11840 / 12680 / 13800 | -6137288, 410266730 |
| `ermida-da-memoria-nazare` | 6.40 | 585 / 585 / 585 / 585 | 151964427 |
| `miradouro-do-sitio-da-nazare` | 11.52 | 284 / 284 / 284 / 284 | — |
| `hospital-termal-caldas` | 20.93 | 9300 / 13188 / 13188 / 13188 | 740935969, 420276082 |
| `praca-da-fruta` | 6.07 | 9792 / 9792 / 9792 / 9792 | — |
| `se-nova-de-coimbra` | 34.00 | 8904 / 25988 / 32492 / 41124 | -18051083 |
| `arco-de-almedina` | 17.37 | 2054 / 2198 / 2198 / 2198 | 246397825, 1351037116, 1351037119, 779645889, 1165517467 |
| `jardim-botanico-de-coimbra` | 15.86 | 2274 / 2274 / 2898 / 2898 | 174514366 |
| `estadio-cidade-de-coimbra` | 30.21 | 3268 / 3460 / 3652 / 3844 | -2334826, 1467642875, 1467642876 |
| `mosteiro-de-celas` | 17.38 | 2525 / 4909 / 5749 / 6869 | -2690807, 1189773760, 1189773737 |
| `capela-da-vista-alegre` | 21.23 | 5100 / 5100 / 5100 / 5100 | 179049712, 1351729750, 1351729749 |
| `fabrica-da-vista-alegre` | 30.16 | 7514 / 19922 / 19922 / 19922 | 788668431, 788668448, 270569184, 788668436 |
| `cais-dos-moliceiros-aveiro` | 4.18 | 1452 / 1452 / 1452 / 1452 | — |
| `pontes-do-forum-aveiro` | 8.70 | 2256 / 2712 / 3168 / 3168 | — |
| `fortaleza-de-almeida` | 32.50 | 4256 / 4256 / 4256 / 4256 | 414028326, 414028325, 414028323, 491943195 |
| `castelo-rodrigo` | 26.94 | 3412 / 3736 / 5740 / 6700 | 1355092555, 382241298, 1355092567, 1355092538, 1355092539 |
| `castelo-de-marialva` | 32.72 | 4740 / 5364 / 9276 / 11052 | 642578085, 906523084, 906523082, 906523083, 642578080, 432732767, 642578087 |
| `muralhas-e-portas-de-trancoso` | 25.21 | 9214 / 10462 / 18418 / 21898 | 644447427, 987634520, 987634522, 987634523, 987634521, 987634524, 987634525, 1098263760, 1098263759 |
| `porta-romana-de-idanha-a-velha` | 7.69 | 632 / 632 / 632 / 632 | — |
| `catedral-de-idanha-a-velha` | 9.50 | 570 / 570 / 570 / 570 | 219921497 |
| `santa-maria-maior-covilha` | 22.00 | 2536 / 2536 / 2536 / 2536 | 358205103 |
| `igreja-matriz-de-seia` | 21.00 | 5390 / 5390 / 5390 / 5390 | 384084806 |
| `chales-das-penhas-douradas` | 77.83 | 2560 / 4840 / 4840 / 4840 | 496780722, 496780724, 496780725, 496780707, 496780708, 496780717, 496780703 |
| `castelo-de-porto-de-mos` | 23.03 | 2265 / 2409 / 3381 / 3765 | -18527729, 1349810967, 1349810965, 1349810966, 1349810968 |
| `castelo-de-abrantes` | 34.27 | 4536 / 5196 / 9300 / 11148 | 110703532, 110886970 |
| `santuario-da-nazare` | 29.00 | 5470 / 5490 / 5530 / 5570 | 411306655 |
| `farol-da-berlenga` | 29.00 | 1286 / 2166 / 2198 / 2230 | 410267733, 410267737 |
| `mosteiro-de-lorvao` | 34.00 | 5814 / 8726 / 9818 / 11274 | -13194201 |
| `castelo-do-sabugal` | 36.22 | 3086 / 3386 / 5342 / 6182 | -10395591, 816451096, 816451094, 816451090, 816451095, 816451093 |
| `castelo-de-castelo-novo` | 13.08 | 1284 / 1440 / 2556 / 3012 | 219475400, 219475401 |

### Known limitations

Published site descriptions establish the visible forms. Most fine dimensions
and ornaments use survey-based estimates. Procedural exteriors use simplified
sculpture, framed glazing and generic materials. The Monastery of Alcobaça
includes the exterior fabric and cloister volumes. The kitchen is represented
by its exterior volume and stack. The market, canal, trail and waterwheel models
are static. Tides, activity at the stalls, wheel motion and walkable landmark
collisions would need separate runtime support.

The Node check measures geometry and CPU construction. Live visual alignment,
WebGL shader compilation, and 1440p GPU frame rate remain to be verified in
the integrated browser.

### Integration requests

- Rebake the affected mainland cells and publish the searchable place index.
  The v2 extraction and existing v2 tile files were read only. The worker
  skips generic replacement buildings once the bake associates their IDs
  with the new registry entries.
- Review overlaps against W06 on the surveyed wall, pier and Berlenga approach
  lines. The Fórum models supply railings and fascia alongside the baked
  crossings. Preserve those deck meshes. In any rebake that changes the
  plaza grades or Fórum road heights, regenerate these survey tables against
  the new terrain and road inputs before the final visual review.

### Enum requests

None.

## Wave 7

The Centro catalogue now has 91 entries. Twelve new models extend Fátima,
Coimbra, the coastline and inland towns. The [research and inventory](wave7-research.md)
records the earlier sites, the new selection in rank order and the sources behind
the principal silhouettes. Existing national and regional models remain registered.

The new survey records 25 v3 features, including 24 exact building IDs. It
includes the parent outline and individual building parts of the Machado de
Castro museum, both mapped footprints of the Capelinha and the Cabo Carvoeiro
lantern node as a control for the tower placement. The survey stores
PT-TM06 derived bearings, v3 terrain-store samples, v4 rendering grades,
building owner tiles and one L0 anchor per place. The church at Válega uses a
new procedural polychrome tile pattern.

### Interfaces and commands

- `registry.js` extends the same data-only `LANDMARKS` interface used by the
  engine and baker. Each new immutable entry exposes its exact building IDs
  in `osmIds` and its v4 anchor and rebake cells in `anchorTile` and `cells`.
- `getLandmarkParts(id)` returns the model's surveyed parts. The new part
  fields are `{ id, type, role, x, z, w, d, y, vertexGround, terrainM, points, ownerTile? }`.
- `createLandmark(id, ctx)` and `disposeLandmark(root)` retain the existing
  signatures. `ctx.groundZ` enables the surveyed relative elevation offsets.

```sh
node client/landmarks/lisboa/wave7-survey.mjs --generate
node --test client/landmarks/lisboa/wave7-registry.test.mjs
node --test test/landmarks-centro/
```

The gallery at `/landmarks/centro/preview.html?landmark=basilica-da-santissima-trindade`
includes all twelve entries in a Wave 7 group. `?tiles=1` loads terrain and
`?selftest=1` checks the collection and renders the twelve new entries at night.

### Measurements

The shared Wave 7 Node suite exercised 96 builds across both regions and four
presets. The 24 Centro replacement IDs resolved from the actual v3 extract and
are present in the expected v4 L0 tiles. At detail 1 those IDs emit 2,172
generic v4 building triangles. The full new Centro collection at High emits
23,532 triangles including instances. The largest model is the Machado de
Castro ensemble at 1,492 / 3,340 / 7,060 / 7,060 triangles from Low to Ultra.
At Ultra the Claustro da Manga reaches 6,264 triangles. Every build meets the
12,000 / 20,000 / 32,000 / 44,000 budgets and uses up to four materials.
The counts measure topology on the shared headless Three adapter.

The shared Wave 7 suite passed all 28 checks. A memory-only bake of Fátima
cell `0/-6/-1` produced 273 tiles in 1.744 s with zero classifier fallbacks.
The three new L0 building tags round-tripped through the codec and
suppressed the corresponding generic geometry. The pilot used v3 features
and terrain without the optional enrichment. The [repository test results](../lisboa/NOTES.md)
record the remaining out-of-scope fixture failures.

Both galleries and one anchor tile per region served over HTTP. The isolated
headless browser was blocked at Windows process discovery. In-game placement
and rendering still need the integrated visual review.

### Integrated verification

Use High, clear weather, 21 June 2026 at 15:00 local. Start with
`await __game.teleport(lat, lon, { exact: true })`, put the camera in fly mode
and use the [Lisboa camera recipe](../lisboa/NOTES.md) with the table values.
The L2 cell includes the zone. Heights are relative to the anchor ground
except the Ground column, which is an elevation above sea level.

| Landmark ID | Teleport lat, lon | Bearing | Distance m | Ground m | Camera rise m | Aim rise m | L2 |
|---|---|---:|---:|---:|---:|---:|---|
| basilica-da-santissima-trindade | 39.62925397, -8.67584147 | 49° | 142 | 352.75 | 38 | 8 | `0/-6/-1` |
| capelinha-das-aparicoes | 39.63166189, -8.67331525 | 125° | 43 | 342.26 | 14 | 4 | `0/-6/-1` |
| museu-nacional-de-machado-de-castro | 40.20905824, -8.42569118 | 146° | 91 | 90.94 | 34 | 13 | `0/-4/7` |
| claustro-da-manga | 40.21126501, -8.42783210 | 193° | 30 | 29.29 | 14 | 4 | `0/-4/7` |
| farol-do-cabo-carvoeiro | 39.36057738, -9.40767118 | 71° | 72 | 31.18 | 23 | 13 | `0/-14/-5` |
| igreja-matriz-de-valega | 40.83364438, -8.58021311 | 255° | 58 | 40.35 | 17 | 10 | `0/-5/15` |
| castelo-da-lousa | 40.10043545, -8.23547119 | 38° | 51 | 259.08 | 28 | 7 | `0/-2/5` |
| igreja-da-misericordia-de-viseu | 40.66015538, -7.91189984 | 116° | 39 | 482.76 | 15 | 11 | `0/2/13` |
| farol-do-penedo-da-saudade | 39.76402612, -9.03105905 | 112° | 74 | 26.21 | 23 | 16 | `0/-10/1` |
| forte-de-santa-catarina-figueira | 40.14808722, -8.86628503 | 176° | 78 | 10.21 | 26 | 6 | `0/-8/6` |
| antiga-capitania-de-aveiro | 40.64148990, -8.65268467 | 255° | 42 | 4.14 | 21 | 6 | `0/-6/13` |
| torre-de-menagem-da-guarda | 40.53743298, -7.27151190 | 65° | 67 | 1054.66 | 28 | 7 | `0/8/11` |

### Limits

The models show exteriors, simplified roof junctions and architectural
ornament. The lighting of the lanterns and the basins in Coimbra are static.
The real tile terrain and footprints drive collision. The harbour and exposed
hillsides warrant particular inspection for terrain interference.

## Integration requests

- Rebake mainland L2 cells `0/-6/-1`, `0/-4/7`, `0/-14/-5`, `0/-5/15`,
  `0/-2/5`, `0/2/13`, `0/-10/1`, `0/-8/6`, `0/-6/13`, `0/8/11` and
  publish the updated place index. The union covers all new anchors and
  building owners. The checked v3 and v4 tiles predate these replacements.
- Update the Centro legacy registry count and exclude Wave 7 IDs from the
  first-round source read in `test/landmarks-centro/index.js`. The new owned
  tests exercise Wave 7 against the matching v3 extract.

## Enum requests

None.

## Wave 8

Fifteen new exteriors bring Centro to 106 entries. The new coverage includes
Leiria Cathedral, São Francisco in Coimbra, Torres Novas Castle, the Santarém
bell tower and three spa or museum sites in the Oeste and the Beiras.
[Research](wave8-research.md) records the plan measurements, heights and
architectural references. The 31 surveyed parts include 29 exact building IDs
and the mapped Torres Novas curtain. Open courts and split plans use the new
survey-ring roof builder. Historic masonry, glazing, roof tiles and ornamental
details use the shared procedural material pipeline.

### Interfaces and commands

- `LANDMARKS` exposes the same data-only registry with `osmIds`, `sourceIds`,
  `lineIds`, `anchorTile`, `groundM` and `cells` for the new entries.
- `getLandmarkParts(id)` returns the surveyed model parts. The Wave 8 parts use
  `{ id, type, role, x, z, w, d, y, points, vertexGround, ownerTile? }`.
- `createLandmark(id, ctx)` returns an unplaced group.
  `disposeLandmark(root)` releases it. Numeric `ctx.groundZ` enables surveyed
  ground offsets in the engine.

```text
node client/landmarks/lisboa/wave8-survey.mjs
node --test test/landmarks-centro/ test/landmarks-lisboa/wave8.test.js
```

Use `/landmarks/centro/preview.html?landmark=torre-das-cabacas` against the
game server. The Wave 8 group includes the new entries. Add `&tiles=1` for
geographic grade or `&selftest=1` for the gallery checks.

### Verification

The largest Centro model at High is the Convento de São Francisco at
**10,470** triangles. The highest single-model count by preset is
**3,774 / 5,494 / 10,470 / 11,270**. The aggregate High count for the 15
additions is **43,815**. The 31.4 m Torre das Cabaças measured **31.45 m**
including the ironwork and all models fit their documented height tolerances.
Measurements use the headless Three adapter. See the [combined regional test
results](../lisboa/NOTES.md#wave-8) for the survey and v5/v6 checks.

An in-memory bake of L2 job `0/-5/-3` from features-v4 and terrain-v4 yielded
273 tiles in **1.409 s**. It classified 582 features with zero fallbacks.
All **11** Torres Novas building IDs at L0 and all **4** eligible IDs at L1
retained the expected landmark after encoding and decoding. The generated
road records contained two clipped records of the wall line before encoding.
The pilot used the main terrain and features without optional enrichment and
kept its output in memory.

Exterior details and most vertical measurements remain approximations.
The surveyed OSM outlines give the site dimensions. The streamed view, ground
attachments and wall visibility require browser verification.

### Integrated verification

Use High, clear weather, **21 June 2026 at 15:00 local** and the
[Lisboa fly-camera procedure](../lisboa/NOTES.md#wave-8).
`h` is elevation above sea level and angles are radians.

| Landmark | Teleport lat, lon | ΔE | ΔN | h | yaw | pitch |
|---|---|---:|---:|---:|---:|---:|
| Sé de Leiria | 39.74618135, -8.80662520 | -78.82 | -22.60 | 61 | -1.2915 | -0.1809 |
| Convento de São Francisco | 40.20347708, -8.43619489 | 134.26 | 14.11 | 72 | 1.6755 | -0.1759 |
| Castelo de Torres Novas | 39.47994047, -8.54058958 | 44.93 | -105.86 | 91 | 0.4014 | -0.2057 |
| Casa dos Patudos | 39.25018922, -8.59017240 | 81.75 | -29.76 | 46 | 1.2217 | -0.2260 |

### Integration requests

Rebake the eleven mainland L2 jobs below and refresh `places.json`. The table
uses the builder's L0/L1 bbox-centre ownership rule.

| L2 job (zone/bx/by) | Signed OSM replacement IDs |
|---|---|
| `0/-8/1` | `1340337629, 1340337630, -8185232, 517716086` |
| `0/-7/1` | `577683279` |
| `0/-9/1` | `545735400` |
| `0/-4/7` | `-10794433, 106756998` |
| `0/-5/-3` | `859194014, 859194015, 859194016, 859194017, 859194018, 859194019, 859194020, 859194021, 859194022, 859194023, 859194024` |
| `0/-3/-1` | `462190532` |
| `0/-5/-6` | `1234491582` |
| `0/-6/-6` | `140597669, 140590900, 140594737` |
| `0/-11/-4` | `233299225, 1420201614, 283532190` |
| `0/-3/9` | `247295137` |
| `0/-1/12` | `-2960641` |

Add OSM way `126223511` to the Torres Novas heritage visibility mask while
its replacement model is active. The registry exposes this exact `lineIds`
entry. The current heritage plugin's static wall map owns the visibility of
the baked fallback.

### Enum requests

None.

## Wave 25 (W155)

Ponte Pedro e Inês uses a surveyed end-to-end deck profile and the
corresponding walking surface. Ponte de Santa Clara uses the generic
ground builder. See the [landmark notes](../NOTES.md#wave-25-w155) for
the observed discontinuity in its baked heights.

### Integration requests

See the landmark notes for the generic Santa Clara approaches.

### Enum requests

None.

## Wave 30 (W237)

### Wave 32 landmark audit

The three existing Centro entries now use procedural footprint-conforming
exteriors. The survey stores 17,251 bytes of OSM outlines and baked grade
samples, within a 20 KiB site-data budget. It uses features-v4 for plan geometry
and L0 tiles-v10 for ground contact. The three anchor grades are identical in
v5, v6, v7, v8 and v10. Map data © OpenStreetMap contributors.
[OSM licence](https://www.openstreetmap.org/copyright)

- **Castelo de Almourol.** Relation `-9331267` supplies the two wards and
  their curtained perimeter, including the ten unevenly spaced tower bulges.
  Their tested heights above the terrain range from ≈7.10 to ≈10.10 m; the
  20 m height of the square keep is from the separate OSM relation
  `-9331154`. Curtain foundations reach 0.64 m below their surveyed grade.
  The ten tower stations stand on dry land ≈9–19 m above the local Tejo
  water surface (13.88 m ASL). The v10 island landcover and relief provide
  the island body. The surveyed rock areas and 12 partly embedded outcrops
  give the eastern end an exposed rock profile. Seventeen stylised trees
  follow the scrub outline `-9308221` and the terrain.
  [National inventory, photographs and DGEMN plan](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=70469)
- **Palace Hotel do Buçaco.** The palace, gallery and south wing use the three
  shells of `-12024437`. The northwest tower group uses the control
  `622679723`. The north and east gallery is open between piers and has blue
  azulejo panels behind the Neo-Manueline arches. The turret and its iron
  armillary rise ≈50.23 m above the modelled entry, preserving the measured
  difference between the official 435.90 and 385.67 m levels. The tower
  terrace and merlons are ≈36.65 m above that entry. It sits at 387.443 m
  ASL in the game before rounding the sampled terrain datum. The gallery
  carving and decorative panels are original interpretations. Landscape
  streams the national forest, and the model adds six illustrative trees
  on the north side of the clearing.
  [Turismo de Portugal architectural inventory](https://revive.turismodeportugal.pt/sites/default/files/CE%20Anexo%203%20Bucaco.pdf#page=7) ·
  [Mealhada measured section](https://revive.turismodeportugal.pt/sites/default/files/14.059.PERFIL_0.pdf#page=1) ·
  [Fundação Mata do Bussaco aerial and setting](https://fmb.pt/sinaletica/fmb.html)
- **Piódão.** Nineteen mapped buildings cover the parish church, two chapels
  and 16 houses or village premises. The models follow over 42 m of terrain
  relief. Individual foundations use perimeter grades sampled at ≤1.5 m,
  while the doors follow a low, exposed edge. The working domestic eaves are
  ≈3.3–5.55 m above their thresholds. The dark schist and slate are paired
  with blue joinery. The Matriz has four cylindrical buttresses across its
  west front, conical caps, a curved pediment and a square clock belfry.
  Its ≈10.7 m crowning height and the domestic roof pitches are estimates.
  The existing Buildings infill remains responsible for gaps in mapped
  footprint coverage.
  [Arganil rehabilitation survey](https://www.cm-arganil.pt/wp-content/uploads/2021/10/R01.Relatorio_PERU_ORU_Piodao.pdf#page=26) ·
  [Aldeias Históricas parish church survey](https://aldeiashistoricasdeportugal.com/local/igreja-matriz-2/)

### Public API and verification

`createLandmark(id, ctx, tier?)` returns the usual unplaced Three.js root.
The three updated sites use a `THREE.LOD` by default, with common silhouette
meshes and switchable detail groups. Passing tier 0, 1 or 2 returns a root
with just that tier and the common geometry. High handoffs are 210/560 m,
180/520 m and 155/460 m respectively, with 10% hysteresis. Low, Medium and
Ultra multiply these distances by 0.60, 0.80 and 1.10. A finite `ctx.groundZ`
allows the root to correct its local grade against the surveyed datum.
`getLandmarkParts(id)` exposes the surveyed W237 parts with signed `id`,
`ref`, `rings`, `at`, `x`, `y`, `z`, `w`, `d` and available footing
samples. `disposeLandmark(object)` disposes unique mesh resources.

Existing landmark finishes supply all geometry. The Piódão schist tint is
local to that site's material instance. The changes use zero additional
ground or terrain samplers. The generic terrain and landmark collision
paths provide ground and building collision. The models depict the exteriors.

| Landmark | Baseline triangles / draws | Near | Middle | Far |
|---|---:|---:|---:|---:|
| Almourol | 4,230 / 5 | 6,270 / 15 | 5,958 / 15 | 4,938 / 11 |
| Buçaco | 19,172 / 13 | 17,400 / 25 | 10,188 / 23 | 6,860 / 18 |
| Piódão | 2,951 / 10 | 7,752 / 21 | 3,108 / 19 | 2,052 / 15 |

These are active tier counts, including the common geometry and instances,
before shadow passes. W219's Gothic sites used 10,190–12,301 triangles and
18–21 draws near. W231's Belém and Fátima used 25,024–37,571 triangles and
29–46 draws. The three W237 sites fit within that overall range of draw
and triangle budgets.

The roof or walk-cap projections at the castle ward, palace range and
parish church match the corresponding OSM centroid to the 0.25 m raster
resolution and their measured undirected axes agree within 0.01°. The
placement tests also check the ten castle tower bases against v10 ground
and landcover, the open gallery's spandrels and recessed azulejos, the
turret and iron sphere, and the four cylindrical buttresses of the Matriz.
The twelve matched CPU geometry images use a four-pixels-per-metre
orthographic projection. The island context in both states samples the
v10 terrain on a 5 m grid.
[Plan, elevation and camera evidence](../../../test/landmarks-centro/evidence/w237/)

### First-build timing

The Node 24.19.0 replay alternated the baseline at `d3837df` and the
candidate in one process under shared desktop load. Three warm-up pairs
preceded fourteen measured pairs, with sixteen first builds per batch.
Each build generated the anchor L0 base payload, including Ground,
Buildings, Props, Landscape and Ocean, then created the complete landmark
LOD, placed it, collected resources and disposed it on the main thread.
Both arms used the same worker builders from the working tree.
The Piódão comparison applies the two claims in memory. The headless
adapter excludes native canvas texture creation, shader linking and GPU
submission. Times are milliseconds per build.
[Raw timing data](../../../test/landmarks-centro/evidence/w237/timing.json)

| Landmark | CPU p50/p95 before → after | Wall p50/p95 before → after | CPU p50 change |
|---|---:|---:|---:|
| Almourol | 15.625/19.500 → 16.625/18.563 | 15.606/19.924 → 17.050/19.402 | +6.4% |
| Buçaco | 19.563/22.500 → 20.563/26.438 | 19.847/45.986 → 20.979/30.291 | +5.1% |
| Piódão | 17.563/20.500 → 18.500/22.500 | 17.979/46.595 → 18.988/33.084 | +5.3% |

All three CPU medians meet the 10% budget. Buçaco's CPU p95 increased by
17.5% in this run. The two longest baseline wall batches were at Buçaco and
Piódão. Native rendering performance remains unmeasured.

The focused Centro suite passed all 121 tests. The serial repository run
recorded 2,422 passes, 28 failures, and two skips in 770.07 seconds. The
waterfront performance gate passed all five controls against W181. Its
wall ratios ranged from 0.929 at Gaia to 1.051 at Ribeira. The separate
paired Buildings benchmark also passed.

The repository run observed concurrent workspace changes. Ground tests
reported `The requested module './madeira-landmarks.js' does not provide an export named 'isMonteStair'`
and `TypeError: cuts is not iterable`. Regional tests also reported
`Cannot read properties of undefined (reading 'some')`, strict equality
and geometry assertions including `33.79 m, reference 24 m ±10%` and
`69.06 m, reference 6 m ±10%`. The national fixture generator reported
`Missing survey controls for castelo-de-santa-maria-da-feira, estadio-municipal-de-braga, citania-de-briteiros`.
Those paths are outside W237.

A focused rerun on the later working tree passed 584 of 591 tests across
Centro, the Madeira Ground hooks, Ilhas, Norte and national survey
generation. Centro and Madeira passed. The seven failures comprised the
Norte registry assertion twice, the Feira and Briteiros height assertions
twice each, and the missing Norte survey controls in the national fixture.

```powershell
node client/landmarks/centro/w237-survey.mjs --check
node test/landmarks-centro/w237-evidence.mjs
node test/landmarks-centro/w237-evidence.mjs --timing
node --test --test-concurrency=1 "test/landmarks-centro/**/*.js"
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

### Architect cameras

All six positions were tested against the v10 ground triangles and building
envelopes. Each eye pose is 1.70 m above its local ground and each aerial
is 64–68 m above it. The listed `h` is absolute. WebGL captures and GPU
timings remain for integrated QA.

```json
[
  {"name":"almourol-north-bank-eye","lat":39.46302801,"lon":-8.38363502,"h":21.308,"yaw":2.9442,"pitch":0.07904,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"almourol-island-68m","lat":39.46349349,"lon":-8.38497299,"h":110.868,"yaw":3.12997,"pitch":-0.46301,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"bucaco-arcade-eye","lat":40.37623204,"lon":-8.36449069,"h":389.074,"yaw":2.13145,"pitch":0.29662,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"bucaco-forest-64m","lat":40.37646631,"lon":-8.36401846,"h":449.474,"yaw":2.17397,"pitch":-0.48935,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"piodao-church-eye","lat":40.22928703,"lon":-7.82476677,"h":685.614,"yaw":-1.55404,"pitch":0.40249,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"piodao-amphitheatre-68m","lat":40.22898966,"lon":-7.82566642,"h":741.697,"yaw":-0.92524,"pitch":-0.3175,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"}
]
```

### Integration requests

Add the Centro import to `client/landmarks/audit/survey-controls.mjs`,
spread `centroW237` into `surveySites`, then remove the same three IDs from
`wave7-controls.json` before regenerating the fixture. The generator rejects
duplicate IDs, and the Buçaco legacy bounding-box offset can be retired.

```js
import { surveySites as centroW237 } from '../centro/w237-survey.mjs';
```

```json
[
  ["aldeia-do-piodao",0,26265.23,62338.05],
  ["castelo-de-almourol",0,-21584.08,-22876],
  ["palace-hotel-do-bucaco",0,-19683.44,78604.16]
]
```

Rebake v10 L2 cell `0/3/7` for the two new Piódão claims `196924833`
and `532951364`. Almourol `0/-3/-3` and Buçaco `0/-3/9` already
carry all four exact claims in v10. The terrain and tile datasets were
read only. The heritage visibility masks require zero additional entries.

### Enum requests

None.

## Wave 30 (W265)

### Wave 34 town-centre survey

- **Viseu Rossio.** The Praça da República is about 160 m from the original
  survey pose. The Câmara Municipal uses the 47.63 m square-facing frontage
  and complete ring of OSM way `282549483`. The two principal window
  registers, three arched portals, central balcony and clock pediment face
  the Rossio. The separately registered azulejo wall follows an ≈42.2 m
  curve along the Jardim das Mães, with its bottom fitted to v10 terrain
  stations. Four original polychrome scenes evoke the Caramulo capucha,
  sheep herding, an ox cart and a fair stall. The 1931 original is by
  Joaquim Lopes. The texture and masonry are procedural.
  [Municipal heritage route](https://visitviseu.pt/source/nsfuxtl6668ww4kgss.pdf#page=2) ·
  [Historic frontage photograph](https://commons.wikimedia.org/wiki/File:Rossio,_Viseu_02.jpg) ·
  [2019 classification and original setting](https://files.diariodarepublica.pt/2s/2019/09/185000000/0037400374.pdf#page=1)
- **Leiria.** The source pose was on Largo 5 de Outubro. Square
  `782556006` anchors five western frontages. Twelve stone arch bays stand
  over a recessed shop line, with sash windows above and iron balconies.
  The gallery depth is ≈2.16 m. Roofs and party-wall envelopes use the
  local OSM building outlines. Heights and the detailed distribution of
  openings are working estimates. The normal building colliders follow
  the mapped blocks.
  [Municipal square guide and surveyed position](https://www.visiteleiria.pt/pontos-de-interesse/patrimonio/praca-rodrigues-lobo/) ·
  [Municipal account of the arcaded shops](https://www.visiteleiria.pt/janelasmodal/praca-rodrigues-lobo/)
- **Tomar.** The hall window openings have stone surrounds,
  blue-grey glass, sashes and the central balcony ironwork. The Gualdim
  Pais plinth uses the shared band-limited lioz grain with a metric
  0.70 m repeat on each vertical face. Painted glazing shares the
  square's dark material and keeps the existing four-material budget.
  The three broad portals and the
  existing checker paving remain in place. The church belfry retains
  its mapped square shaft and ≈34 m silhouette. The new open octagonal
  bell stage has pointed openings, a west-facing clock, a stone
  balustrade and the narrow spire.
  [Paços do Concelho inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=72742) ·
  [São João Baptista inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70240) ·
  [Tomar municipal architectural description](https://turismo.cm-tomar.pt/Places/Details/igreja-de-sao-joao-baptista?cat=wtd&home=true)
- **Aveiro.** The old quay landmark mounted on its correct L0 owner.
  Its hulls used a midships sheer of 0.72 m ASL, under the v10 Canal
  Central surface at 1.619–1.620 m. Its quay anchor was ≈67 m from the
  captured eye and the three legacy berths were outside the centre of
  that view. The archived aerial confirms boats rendered in other
  parts of the canal. Five 15.02 × 2.58 m wooden hulls now follow the
  mapped water polygon `299011612` on both sides of the Rotunda das
  Pontes. The prow curls back in the last sections and reaches 2.85 m
  above the canal. Painted ends, side stripes, benches and mooring lines
  mark the near models. The three older Arte Nova vessels stay farther west.
  The five berths differ by at most 0.35 mm in water height across the
  decoded v5, v6, v7, v8 and v10 controls.
  [National inventory of the boat and painted panels](https://matrizpci.patrimoniocultural.gov.pt/InventarioNacional/DetalheFicha/818) ·
  [Regional naval-carpentry dimensions](https://www.regiaodeaveiro.pt/regiaodeaveiro/uploads/writer_file/document/14852/acao_2___inpci_anexo1_barcomoliceiroartecarpintarianavalregiaoaveiro.pdf#page=12)

The survey replays from local features-v4 and tiles-v10 and stores 3,116 bytes
of controls and datums in `w265-data.js`. Map data © OpenStreetMap contributors.
[OSM licence](https://www.openstreetmap.org/copyright)

### Interfaces and verification

`createLandmark(id, ctx, tier?)` returns the unplaced Three.js root.
The three new registry records and the existing Aveiro quay use three
distance tiers with 10% hysteresis. High thresholds are 130/395 m for
the buildings and mural, and 190/450 m for the quay. Passing 0, 1 or 2
selects a single tier. `getLandmarkParts(id)` exposes signed OSM
references, surveyed building rings and frontage grades, or the mural
wall path, in the same local scene frame. The existing Aveiro query
continues to expose the pier parts. `collectW265Survey({ featuresDir?, tilesDir? } = {})`
returns a Promise of the site descriptors. `disposeLandmark(object)`
releases resources. The models add zero ground or terrain samplers.

```powershell
node client/landmarks/centro/w265-survey.mjs --check
node --test test/landmarks-centro/ test/landmarks-centro/w237.test.js test/landmarks-centro/w265.test.js
node test/landmarks-centro/w265-evidence.mjs
node test/landmarks-centro/w265-evidence.mjs --timing
```

The roof projections of Viseu and all five Leiria claims have 1.00
intersection over union and 0.00 m centroid error at the 0.25 m raster
resolution. Long axes agree within 0.00001°. Fifty hull probes resolve
inside the rendered Canal Central to within 0.001 m of the surveyed water
line. The Tomar plinth has eight vertical face triangles with the metric
UV scale. Two-dimensional evidence compares matching plans and elevations
on the local CPU adapter, with baseline on the left and candidate on the
right. The older registered models load from `d05ab85`, and the new
building controls use the decoded generic building geometry. The standalone
mural image shows the actual procedural colour texture.
[Geometry and texture evidence](../../../test/landmarks-centro/evidence/w265/)

High-preset active triangle and draw counts include instancing, before
shadow passes. Tomar keeps its previous preset-based dispatch.

| Landmark | Baseline tris / draws | Near | Middle | Far |
|---|---:|---:|---:|---:|
| Viseu Câmara | Generic | 6,624 / 12 | 5,904 / 12 | 3,108 / 12 |
| Viseu mural | — | 1,666 / 3 | 334 / 3 | 202 / 3 |
| Leiria arcades | Generic | 9,953 / 11 | 8,225 / 11 | 6,641 / 8 |
| Tomar square | 7,231 / 12 | 8,037 / 14 | — | — |
| Tomar church and belfry | 4,344 / 16 | 8,160 / 19 | — | — |
| Aveiro quay | 1,452 / 9 | 2,388 / 8 | 1,848 / 8 | 1,248 / 6 |

### Test results and first builds

The final Centro run passed 131 tests with zero failures or skips in
7.04 s on Node 24.19.0. This includes W237, the new replay, material,
geometry, water and camera checks, and the original regional catalogue.
The separate Tomar checker and W265 glazing tests both passed after
the shared four-material finish was in place.

The two isolated waterfront runs each passed all seven tests in
114.40 s and 111.99 s. The wall/CPU ratios and candidate CPU
batch p95 were measured against the pinned W181 baseline.

| Site | Run 1 wall/CPU | Run 1 p95 ms | Run 2 wall/CPU | Run 2 p95 ms |
|---|---:|---:|---:|---:|
| Ribeira | 1.030 / 1.021 | 36.33 | 1.031 / 1.022 | 34.00 |
| Ribeira das Naus | 1.018 / 0.978 | 31.17 | 1.010 / 1.018 | 31.33 |
| Cais do Sodré | 1.014 / 1.039 | 33.83 | 1.018 / 1.039 | 36.50 |
| Gaia | 0.913 / 0.917 | 13.00 | 0.971 / 0.979 | 15.67 |
| Aveiro | 1.002 / 1.016 | 31.33 | 1.031 / 1.002 | 33.83 |

Paired High v10 timings include the worker base stage, an in-memory
application of the six v10 claims, and landmark construction and
resource collection with the headless adapter. The test uses six batches
of eight builds per variant, with a warmed process, fresh tile objects
and alternating order. Absolute timings reflect the active test load.
The municipal shell, Leiria arcades and boat hulls are shared by their
tiers to limit first-build work. GPU and texture upload costs are outside
the adapter timings.

| L0 tile | Baseline / candidate CPU p50 (ms) | Baseline / candidate CPU p95 (ms) |
|---|---:|---:|
| Viseu `0/0/36/214` | 72.375 / 74.125 | 80.125 / 80.000 |
| Leiria square `0/0/-113/16` | 48.875 / 54.625 | 50.750 / 60.625 |
| Leiria west `0/0/-114/16` | 58.625 / 62.500 | 76.250 / 72.250 |
| Leiria northwest `0/0/-114/17` | 43.000 / 41.000 | 48.750 / 45.000 |
| Tomar `0/0/-48/-14` | 35.250 / 37.125 | 46.875 / 45.000 |
| Aveiro `0/0/-86/211` | 62.375 / 64.500 | 76.125 / 76.125 |

After the full suite completed, a second paired run measured the
following CPU times on the same workspace.

| L0 tile | Baseline / candidate CPU p50 (ms) | Baseline / candidate CPU p95 (ms) |
|---|---:|---:|
| Viseu `0/0/36/214` | 62.500 / 66.500 | 72.250 / 72.250 |
| Leiria square `0/0/-113/16` | 42.875 / 44.875 | 45.000 / 50.750 |
| Leiria west `0/0/-114/16` | 48.875 / 54.625 | 54.750 / 58.625 |
| Leiria northwest `0/0/-114/17` | 37.000 / 35.125 | 37.125 / 41.125 |
| Tomar `0/0/-48/-14` | 35.125 / 37.125 | 39.125 / 43.000 |
| Aveiro `0/0/-86/211` | 56.625 / 58.625 | 60.500 / 66.375 |

One Leiria tile exceeded the 10% W237 p50 reference margin in each
run, by 11.8% both times. It was the square anchor in the first
run and a western tile carrying claims but no W265 mount in the
second. The other five tiles met the margin in each run.

The requested serial full run used
`NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`.
It reported **2,706 passed, 16 failed and two skipped** in 968.51 s,
including intermediate and parent failures. The full run started before
the final shell sharing and four-material Tomar correction. The final
Centro run and checker recheck above validate those changes.

| Full-run failure | Reported result |
|---|---|
| Buildings benchmark | `timing` with wall ratio 1.0667 and CPU ratio 1.0812 against 1.055 and 1.02 |
| Ground surface keys | `gnd.calcada` instead of `gnd.sett` |
| Unmatched Lisbon plaza | Palette ID 21 instead of 14 |
| Waterfront terrain/area/collision hash | Ribeira digest changed |
| Ground payload digests | Ribeira, Gaia, Aveiro, Setúbal and Faro digests changed, plus the parent |
| Waterfront benchmark | Ribeira wall/CPU ratios 1.068/1.077, above 1.055/1.02, plus the parent |
| National placement coverage and generation | Fixture has 655 controls for 669 entries. Fourteen controls need owner wiring, including the three W265 rows below |
| Tomar checker material count | Intermediate `5 !== 4`. The final four-material implementation passed the targeted recheck |
| Tomar v8 overlap samples | `offsets.length >= 100` failed. It also fails with the pre-W265 Centro files from `d05ab85` and the same workspace ground modules |

### Corrected verification cameras

The eye heights come from vertical probes of v10 rendered terrain, roads
and area meshes, with 1.74 m clearance. The eight principal rays
intersect the intended landmark geometry at 4.07–41.49 m. Camera positions
are at least 11.61 m from mapped building outlines, and the plinth is
4.07 m away on its sightline. Run the cameras at High and DPR 1 after
the v10 building claims have been published. The CPU probes establish
geometry and waterline placement. Browser appearance, weather effects and
GPU cost await the architect's captures.

```json
[
  {"name":"viseu-rossio-hall","lat":40.65753928,"lon":-7.91372350,"h":473.956,"yaw":1.48014,"pitch":0.18042,"time":15,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"viseu-rossio-azulejos","lat":40.65775524,"lon":-7.91364002,"h":473.888,"yaw":-0.51915,"pitch":0.03174,"time":15,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"leiria-rodrigues-lobo-arcadas","lat":39.74452113,"lon":-8.80795658,"h":34.697,"yaw":1.87172,"pitch":0.10835,"time":15,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"tomar-republica-hall","lat":39.60369070,"lon":-8.41507666,"h":57.790,"yaw":2.07401,"pitch":0.19601,"time":15,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"tomar-republica-plinth","lat":39.60356537,"lon":-8.41502417,"h":57.933,"yaw":0.64864,"pitch":-0.15719,"time":15,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"tomar-republica-belfry","lat":39.60367931,"lon":-8.41516937,"h":57.924,"yaw":-1.37333,"pitch":0.39330,"time":15,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"aveiro-canal-moliceiros-east","lat":40.64121955,"lon":-8.65309496,"h":5.865,"yaw":-0.05204,"pitch":-0.19939,"time":15,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"aveiro-canal-moliceiros-west","lat":40.64123922,"lon":-8.65432457,"h":6.702,"yaw":-0.37373,"pitch":-0.24295,"time":15,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"}
]
```

### Integration requests

Add the Centro import to `client/landmarks/audit/survey-controls.mjs`,
spread `centroW265` into `surveySites` and move the Aveiro row out of
`wave7-controls.json` before regenerating the fixture. The three new
rows are required by the national placement coverage checks. Aveiro's
regenerated row retains the legacy anchor and has new references for the
water polygon and axis.

```js
import { surveySites as centroW265 } from '../centro/w265-survey.mjs';
```

```json
[
  ["pacos-do-concelho-viseu",0,18504.29,109874.34],
  ["painel-de-azulejos-do-rossio-viseu",0,18573.51,109902.78],
  ["balcoes-da-praca-rodrigues-lobo",0,-57845.94,8688.83],
  ["cais-dos-moliceiros-aveiro",0,-43977.68,108199.90]
]
```

Rebake v10 **L2 `0/2/13`** for the Viseu Câmara building `282549483`
and **L2 `0/-8/1`** for Leiria buildings `785190317`, `785190318`,
`782556007`, `785190319` and `797196933`. All six present v10 building
rows decode as generic. Publish the place index to expose the new
landmark names in search. The azulejo wall, Tomar changes and Aveiro
quay load through the renderer. No additional heritage masks are needed.

### Enum requests

None.

## Wave 30 (W273)

### Dam models and survey

The Centro registry mounts Castelo do Bode, Aguieira and Cabril at their
surveyed crossings. Each procedural model has a continuous concrete wall,
crest roadway with parapets, spillway exteriors and a replacement powerhouse
on its mapped footprint. Castelo do Bode uses a thickened curved gravity
section and twin chutes. Aguieira carries the road over three separate vaults
with two buttresses and spillways. Cabril uses a double-curvature wall and
short visible structures at the ends of the mapped buried spillways.

| Landmark | Crest elevation ASL | Crest length | Model foundation height | Crest way and alignment evidence |
|---|---:|---:|---:|---|
| Castelo do Bode | 124.3 m | 402 m | 115 m | EN 358 `37076136`, closed dam way `98711367` |
| Aguieira | 125 m | 400 m | 89 m | EN 228 `159076639`, closed dam way `96917700` |
| Cabril | 297 m | 290 m | 132 m | EN 2 `439910525`, upstream lip sampled against reservoir area relation `-2665375` |

Cabril uses the CNPGB's 132 m above the foundation. The LNEC account and
the brief use 136 m. The sightline test uses 136 m for the stricter
exposure target. The two closed dam ways and the crest roads are present in
the supplied features-v4 extract. The local raw PBF supplied no Cabril
`waterway=dam` way or `man_made=dam` outline. Its crest follows the mapped
road across the reservoir boundary. Survey stations use the registered road
and its mapped approaches, trimmed to each published crest length.
[Castelo do Bode, CNPGB](https://cnpgb.apambiente.pt/content/castelo-do-bode) ·
[Aguieira, CNPGB](https://cnpgb.apambiente.pt/content/aguieira) ·
[Cabril, CNPGB](https://cnpgb.apambiente.pt/content/cabril) ·
[Cabril height, LNEC](https://repositorio.lnec.pt/jspui/bitstream/123456789/1007203/2/Pedra-e-Cal-56-Barragens-Pina-Batista.pdf#page=2)

The near-wall terrain correction removes the baked slope over the dam face.
The adjustment feathers into the gorge and the two crest approaches. The
three terrain profiles use downstream render grades of 29, 60 and 174 m ASL
respectively, based on the local valley and the downstream Raiva and Bouçã
reservoir datums. The hook lays the baked carriageway 8 cm below the model
road across the wall, cuts grass, paving and water artefacts in the same
area, and retains the incoming tile attributes for restoration at removal.
The wall profiles, structural details and powerhouse elevations are exterior
visual approximations.
[Raiva, CNPGB](https://cnpgb.apambiente.pt/content/raiva) ·
[Bouçã reference level, APA](https://apambiente.pt/sites/default/files/_SNIAMB_Agua/DRH/PlaneamentoOrdenamento/PGRI/2022-2027/3_fase/RH5A/PGRI_RH5A.pdf#page=36) ·
[OpenStreetMap attribution and ODbL](https://www.openstreetmap.org/copyright)

### Interfaces and replay

- `createLandmark(id, ctx, tier?)` builds an unplaced Three.js LOD root, or
  tier 0, 1 or 2 when requested. A finite `ctx.groundZ` offsets the geometry
  to its surveyed absolute elevation in the engine's ground-relative
  frame. At High the LOD transitions are 255 and 660 m, with 10% hysteresis.
  `getLandmarkParts(id)` exposes the local crest stations, outline,
  powerhouse rings and spillway controls.
- `damForTile(tile)`, `damSurfaceKind(meshKey)`,
  `fitDamSurface(dam, tile, positions, kind)` and
  `damWaterIndices(dam, tile, positions, indices)` support the Centro
  plugin's visible L0 tile hooks. The fitted arrays retain packed geometry
  layout and preserve source identity if the edit does not touch them.
- `collectW273Survey(features = 'data/features-v4')` returns the three
  surveyed site records. The national audit imports the W273 road-centred
  descriptors directly from `w273-survey.mjs`. W265 supplies its four town
  controls through its own inventory.

```powershell
node client/landmarks/centro/w273-survey.mjs --check
node --test --test-concurrency=1 'test/landmarks-centro/*.test.js' test/landmarks-centro/index.js
node test/landmarks-centro/w273-evidence.mjs --timing
node --test '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

[Nine verification cameras](../../../test/landmarks-centro/w273-cameras.json)
give a downstream, crest and aerial pose for each dam. They use v10 tiles,
High quality, fly mode, clear weather and 15:00 on 21 June 2026. The existing
Castelo do Bode captures began west of the dam and looked away from the
surveyed crossing. Each new downstream pose frames the crest. The CPU test
casts through the rendered ground and visible tier-1 dam geometry, including
the ancillary concrete meshes. The crest poses have 1.76 m clearance above
the adjusted baked asphalt and 1.68 m above the model road. Walking and
driving still query the baked terrain and road data. Browser captures, GPU
timings and traversal of the new crest deck were outside this verification.

### Verification

The Centro run passed **139 checks** in **10.18 s**, without skips. The W273
tests regenerated the survey, resolved its national audit input and exact
building claims, built all tiers, tested the live hook and restoration, and
round-tripped the building and road claims in memory. All three live L0
terrain cuts were also exercised on v5, v6, v7, v8 and v10 tiles.

| High preset | Near triangles / draws | Middle triangles / draws | Far triangles / draws | Blocked rays, before → after | Verified exposed span |
|---|---:|---:|---:|---:|---:|
| Castelo do Bode | 4,407 / 6 | 1,521 / 6 | 987 / 6 | 12 → 0 of 14 | 81.30 m |
| Aguieira | 4,184 / 6 | 1,408 / 6 | 712 / 6 | 12 → 0 of 14 | 62.92 m |
| Cabril | 3,744 / 7 | 1,090 / 7 | 824 / 7 | 11 → 0 of 14 | 96.15 m |

Each tested span is 70.7% of the respective reference height. The lower
visible points are 42.65, 60.12 and 200.44 m ASL. Each active tier uses
four materials. The wall normals face the downstream camera at every
sampled height.

Timing used 100 measured Node 24.19.0 runs after 25 warm-ups per case
under desktop load. Fit times cover position and index buffers from the
named tile and exclude GPU upload and Three.js normal recomputation. Model
times include headless construction and disposal. Before W273 these regions
had no corresponding Centro dam hook or bespoke model to time.

| L0 tile | Terrain vertices changed / sloping water triangles removed | Fit p50 / p95 | All tiers p50 / p95 | Middle alone p50 / p95 |
|---|---:|---:|---:|---:|
| `0/0/-32/-28` | 3,188 / 169 | 6.688 / 8.536 ms | 2.107 / 3.069 ms | 0.511 / 0.807 ms |
| `0/0/-11/145` | 8,838 / 188 | 3.497 / 5.096 ms | 1.980 / 2.584 ms | 0.492 / 0.715 ms |
| `0/0/0/54` | 1,035 / 20 | 2.271 / 2.793 ms | 2.229 / 3.906 ms | 0.768 / 1.057 ms |

Both isolated waterfront benchmarks passed all seven checks, in 97.76
and 104.42 s. Each control measured 396 first builds per variant against
`a7d71b8`. Wall and CPU ratios are paired. The absolute CPU batch p95
values reflect desktop load.

| Control | Run 1 wall / CPU ratio | Run 1 CPU p95 | Run 2 wall / CPU ratio | Run 2 CPU p95 |
|---|---:|---:|---:|---:|
| Ribeira | 0.997 / 1.009 | 31.33 ms | 1.024 / 1.032 | 33.83 ms |
| Ribeira das Naus | 1.008 / 0.990 | 28.67 ms | 0.995 / 1.003 | 28.67 ms |
| Cais do Sodré | 1.002 / 0.999 | 31.33 ms | 1.022 / 1.034 | 33.83 ms |
| Gaia | 1.028 / 1.024 | 15.67 ms | 0.930 / 0.958 | 15.67 ms |
| Aveiro | 1.004 / 1.004 | 28.67 ms | 1.009 / 1.018 | 31.17 ms |

The full serial suite finished in **832.63 s** with **2,823 passed,
2 failed and 2 skipped**. All Centro and waterfront checks passed in it.
The waterfront wall/CPU ratios in the same site order were 1.032/1.056,
0.996/1.025, 1.004/1.007, 0.958/0.994 and 1.010/1.013. The candidate CPU
batch p95 results were 36.33, 28.67, 28.67, 15.67 and 31.17 ms.

The national placement coverage check found 669 fixture controls for
680 registered landmarks. The generator test stopped at the eight
unwired Norte dam controls. A read-only merge of the existing inventory
and the three W273 rows produced 672 controls and zero changes to the
669 existing rows. The final focused run, with an explicit same-wall
occlusion check, passed all eight W273 checks in 1.35 s.

### Round 2

The six architect captures in `logs/w273-r1/` show black regions on the
W273 side of every downstream and aerial pair. The live hook called
`computeVertexNormals()` on source storage. The v10 ground mesh supplies
Float32 normals and the roads and several area meshes supply packed Int8
normals. Writing face sums into the latter can overflow, and normalising
orphaned raster vertices can leave zero vectors. The old hook also lost the
source attribute's normalisation flag during replacement.

`fitDamNormals(before, after, indices, source)` now accumulates face normals
in Float32, normalises moved vertices and encodes the result in the original
array type. Valid untouched vectors retain their values. An orphaned or
degenerate vertex retains its source direction when valid and gets an up
vector otherwise. The plugin preserves the source normalisation flag and
restores the original attributes when the tile leaves. A terrain column
shares its upper vertex's displacement with the corresponding skirt and
breakline vertices. The direct hook test keeps a 20 m skirt at its original
depth and verifies the packed attribute and terrain index identity.

The [verification cameras](../../../test/landmarks-centro/w273-cameras.json)
now place the downstream eyes at absolute 150, 150 and 300 m ASL. Local
replay of the round-one positions already measured about 101, 100 and
114 m of clearance above the highest sampled ground or water directly
under those eyes. The new positions use the rendered terrain and a
conservative triangle-height envelope in a 3 m horizontal neighbourhood
to verify baseline and fitted clearance. The envelope includes terrain,
roads, paving, water, local building meshes and the dam geometry. Vegetation
instances are outside this clearance probe.

| Landmark | Horizontal distance to anchor | Eye above rendered L0 terrain | Minimum clearance from sampled geometry | Float / packed normals checked | Minimum decoded normal length |
|---|---:|---:|---:|---:|---:|
| Castelo do Bode | 336.84 m | 79.40 m | 73.87 m | 39,954 / 32,995 | 0.93316 |
| Aguieira | 432.35 m | 88.51 m | 84.81 m | 73,714 / 10,897 | 0.94682 |
| Cabril | 355.57 m | 108.30 m | 102.26 m | 74,026 / 5,919 | 0.93942 |

The new test traverses the actual plugin's edited arrays, including unused
vertices. It rasterises 57,600 pixel-centre rays per pose at 67° vertical
FOV, with front-face culling and the game camera's local frame. Across
518,400 rays there were zero lost L0 surface hits, zero escaped rays below
the horizon, and between 1,306 and 25,934 visible dam hits per pose. The
coarse backdrop is excluded over the edited L0 bounds and adjacent
triangles. Removing the edited tiles deliberately creates missing coverage
in each aerial, which the test detects. The 70.7% wall-exposure checks also
pass at the revised downstream poses. Integrated GPU shading still needs
a capture to verify the visual result.

The round-two Centro suite passed all **142 checks** in **10.10 s**. The
two isolated waterfront runs each passed all **7 checks**, in **95.41 s**
and **101.04 s**. Each control used 396 first builds per variant against
`a7d71b8`. The timing ratios and candidate p95 were recorded under desktop
load.

| Control | Run 1 wall / CPU ratio | Run 1 CPU p95 | Run 2 wall / CPU ratio | Run 2 CPU p95 |
|---|---:|---:|---:|---:|
| Ribeira | 1.006 / 1.028 | 31.33 ms | 1.001 / 0.996 | 31.33 ms |
| Ribeira das Naus | 1.023 / 1.036 | 26.17 ms | 0.995 / 1.008 | 28.67 ms |
| Cais do Sodré | 1.006 / 1.022 | 31.33 ms | 1.018 / 1.041 | 31.33 ms |
| Gaia | 0.931 / 0.925 | 15.50 ms | 0.971 / 0.934 | 15.67 ms |
| Aveiro | 0.981 / 1.011 | 28.67 ms | 0.946 / 0.984 | 31.33 ms |

The round-two serial suite finished in **835.07 s** with **2,837 passed,
2 failed and 2 skipped**. Centro and waterfront passed within that run.
In the same site order, the full-suite waterfront wall/CPU ratios were
1.021/1.012, 1.008/1.015, 0.993/1.024, 0.964/0.928 and 0.994/1.005.
The candidate CPU batch p95 results were 34.00, 28.67, 31.17, 13.00 and
28.83 ms.

The national placement fixture still has 669 controls for 680 landmarks.
The survey generation check stopped at the eight Norte control sites
listed by the round-one run. The three Centro controls replay from the
local extract in the regional tests.

### Round 3 integration

Batch 14 published the dam claims on v10 and wired both regional surveys
into the national collector. The direct W273 import and the temporary
W273 export through W265 caused the duplicate site error. W265 again
exports only its original four controls. Each W273 descriptor has one
entry in the collector, with its crest road as the first reference.

`node client/landmarks/audit/generate-survey.mjs` regenerated the national
fixture in 4.25 s. It retained the 669 existing rows and added exactly
eleven rows, three from Centro and eight from Norte. The W273 rows retained
the expected coordinates below. The test replays the pre-rebake powerhouse
from an in-memory copy with the landmark ID and flag cleared. It also checks
the published replacement and the round-trip of the road metadata and
grade against the same road without its claim.

The published v10 tiles carried both exact claims at all three sites.
The batch 14 captures in `logs/w14/rp-*.png` show the three dams without the
black patches from round one. The new local run on the published tiles
measured the same downstream eye clearances reported in round two:
79.40, 88.51 and 108.30 m above L0 terrain, with at least 73.87 m
clearance from the sampled geometry. The three 70.7% wall-exposure checks
also passed.

The four Centro cells in the batch 14 publication were:

| Landmark | L2 cells | Building claim | Crest-way claim |
|---|---|---:|---:|
| Castelo do Bode | `0/-2/-2` | `360309560` | `37076136` |
| Aguieira | `0/-1/9` | `969659867` | `159076639` |
| Cabril | `0/-1/3`, `0/0/3` | `455366615` in `0/0/3` | `439910525` |

The generated W273 rows in `test/landmarks/survey-centres.json` are:

```json
[
  ["barragem-da-aguieira",0,-5385.16,74646.09],
  ["barragem-de-castelo-do-bode",0,-15985.09,-13910.32],
  ["barragem-do-cabril",0,85.75,27681.76]
]
```

The Centro suite passed **142** checks in **10.66 s**. The requested
national landmarks suite passed **99** checks in **14.37 s**, including
the placement tolerance and byte-for-byte regeneration tests. Each
isolated waterfront run passed **7** checks, in **100.63 s** and
**98.13 s**. The paired controls used 396 first builds per variant
against `a7d71b8`, under desktop load.

| Control | Run 1 wall / CPU ratio | Run 1 CPU p95 | Run 2 wall / CPU ratio | Run 2 CPU p95 |
|---|---:|---:|---:|---:|
| Ribeira | 1.000 / 1.019 | 33.83 ms | 1.015 / 1.043 | 34.00 ms |
| Ribeira das Naus | 0.998 / 1.031 | 28.67 ms | 0.989 / 1.014 | 28.67 ms |
| Cais do Sodré | 1.010 / 1.032 | 31.33 ms | 1.001 / 1.020 | 31.17 ms |
| Gaia | 0.959 / 0.992 | 15.67 ms | 0.909 / 0.916 | 13.00 ms |
| Aveiro | 1.007 / 0.992 | 28.67 ms | 0.982 / 0.987 | 28.67 ms |

The full serial suite finished in **862.35 s** with **2,846 passed,
0 failed and 2 skipped**. The four W273 and shared audit failures reported
in the batch 14 TAP log passed. The full-suite waterfront wall/CPU ratios
in the same site order were 1.046/1.064, 1.024/1.031, 1.030/1.033,
0.951/0.944 and 1.015/1.000. The candidate CPU batch p95 results were
33.83, 31.33, 33.83, 13.17 and 31.33 ms.

### Integration requests

None for the published Centro claims and national fixture.

### Enum requests

None.

## Wave 30 (W288)

### Survey and models

The Centro registry gains four sites, from 112 to 116 records. The survey
resolves exact OSM IDs in features-v4 and reads vertical datums from v10
L0. The stored coordinates are metres east and south of each survey anchor.
The mainland runtime uses the existing Centro palettes and materials. The
models add zero terrain samplers and use no external assets.
[OpenStreetMap attribution and ODbL](https://www.openstreetmap.org/copyright)

| Site | Survey controls and exterior |
|---|---|
| Centum Cellas | Way `269008441` anchors the 12 m roofless Roman tower. Four pink-granite walls have open rectangular bays over three visible registers, with interior reveals and no floor slabs. The surviving third register is treated as later construction. Ways `763444258` and `763444259` limit the villa remains. The internal partitions, stone courses, opening profiles and footing heights of ≈0.4–0.7 m are visual estimates. |
| Pinhel | The north keep `151085399` and the south prison tower `151085410` are the two citadel towers. The Torre do Relógio `988332243` is a distinct 1805 tower on the curtain wall, with a west-facing clock and pyramidal stone crown. The keep has the south-facing Manueline opening, balcony and projected stone balconies. The keep and prison crowns are ≈20.5 and ≈18 m. A survey point beside the clock gives 19.87 m. The two mapped wall traces and five OSM gate nodes constrain the curtain and its open archways. Wall sections and crenellations are ≈. |
| Dornes | Way `367973887` has the stair junction as an intermediate point on a wall. Collapsing that junction gives five faces. The ≈20 m schist tower has limestone corners, raised north doorway, external stair and west bell opening. Way `367973888` and building part `1381669824` supply the whitewashed church and its lower museum wing. The ≈9 m church has the lintelled portal, inscription and stone figures. The unmapped adro outline is ≈, placed between the mapped footway and service approach. |
| Castelo Mendo | OSM node `5908983962` anchors the site. The outer and summit walls follow the mapped traces. Porta da Vila is centred on node `2885539329`, with two tower plans derived from the adjacent walls and signed building `-8700130`. The two granite berrões stand at ground level by the outer faces, as described by Aldeias Históricas. Tower heights of ≈8 and ≈7.5 m, the gate top, footprints of the two sculptures and the attribution of the low summit trace to the keep are working estimates. Way `625732338` supplies the octagonal base of the 7 m pelourinho. A low ruin uses the footprint of Santa Maria do Castelo. |

- [Centum Cellas national inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70345) and [Belmonte municipal guide, p. 18](https://cm-belmonte.pt/wp-content/uploads/2022/04/Guia-Turistico-Online.pdf#page=18)
- [Pinhel municipal map and citadel](https://www.cm-pinhel.pt/wp-content/uploads/2021/01/mapa-pinhel41B_PT.pdf#page=1), [municipal urban survey, p. 24](https://www.cm-pinhel.pt/doc/TransparencianaareadoUrbanismo/2017/01_Proposta_Delimitacao_ARU_Cidade_Pinhel_Memoria_1a_Alteracao.pdf#page=24) and [clock tower description with the heritage inventory text](https://concelhodepinhel.jimdofree.com/a-cidade-de-pinhel/o-que-ver/torre-do-rel%C3%B3gio/)
- [Dornes national tower inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73796), [church inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73795) and [municipal description](https://cm-ferreiradozezere.pt/mfz-municipio/concelho)
- [Castelo Mendo national inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70421), [Aldeias Históricas gate description](https://aldeiashistoricasdeportugal.com/local/porta-da-vila/), [village survey](https://aldeiashistoricasdeportugal.com/aldeia/castelo-mendo/) and [pillory dimensions](https://aldeiashistoricasdeportugal.com/local/pelourinho-8/)

### Interfaces and verification

`createLandmark(id, ctx, tier?)` builds an unplaced Three.js root in
metres. A finite `ctx.groundZ` seats the shared masonry against the
survey datum. Tier 0, 1 or 2 selects an explicit model. Without a tier, the
returned LOD shares the surveyed massing across the three distance groups.
The High thresholds are 155/425 m at Centum Cellas, 215/535 m at Pinhel,
145/385 m at Dornes and 205/535 m at Castelo Mendo. The two distance
transitions use 10% hysteresis.

`getLandmarkParts(id)` exposes signed OSM building IDs, local rings, plan
centres and footings. `collectW288Survey({ featuresDir?, tilesDir? } = {})`
returns a Promise of the site descriptors. It supplies the stand-alone
audit descriptors as the `surveySites` export. `disposeLandmark(root)`
releases the geometries and materials.

```powershell
node client/landmarks/centro/w288-survey.mjs --check
node test/landmarks-centro/w288-evidence.mjs
node --test --test-concurrency=1 'test/landmarks-centro/*.test.js' test/landmarks-centro/index.js
node test/landmarks-centro/w288-timing.mjs
node --test '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

| High preset | Near triangles / draws | Middle triangles / draws | Far triangles / draws | Model centre / long-axis error |
|---|---:|---:|---:|---:|
| Centum Cellas | 1,364 / 3 | 1,124 / 3 | 884 / 2 | 0.019 m / <0.001° |
| Pinhel | 5,137 / 13 | 4,717 / 12 | 4,621 / 11 | 0.006 m / <0.001° |
| Dornes | 1,026 / 9 | 530 / 7 | 506 / 6 | 0.029 m / <0.001° |
| Castelo Mendo | 5,888 / 13 | 5,312 / 12 | 5,264 / 11 | 0.040 m / <0.001° at Porta da Vila |

The national Castelo Mendo point control has no axis. The gate geometry
is checked against the gap between the two surveyed adjoining wall
traces. Actual triangle rays verify three levels of openings at Centum
Cellas, the south opening and balcony at Pinhel, five stone tower planes
at Dornes, the pass-through arch and the pillory height at Castelo Mendo.
The live Dornes adro takes the mounted terrain facets through the
shared paving hook. On the v10 anchor tile it has 111 triangles at
15 mm above the terrain, with a plane error below 0.001 mm in the
centroid probe. The live surface adds 104 triangles to each Dornes tier
in the table. The chart and standalone previews use the survey surface.
All 12 exact building claims are exercised through an in-memory v10
codec round trip and suppress the corresponding generic building meshes
when the landmark is active. The four anchors also mounted over decoded
v5, v6 and v7. Their sampled heights were within 5 mm of the v10 datums.

The ten cameras include a 59–76 m aerial and eye-height pose for each
site, with two close-ups for the clock and pillory. Eye poses clear the
highest tested surface by 1.700–1.810 m and nearby crown envelopes by at
least 1.772 m. CPU projections at 320 × 180 find 1,000–24,589 visible
landmark pixels per pose. The camera file includes an ASL `h` for the
current capture tool and `eye`, `clear` and `clearMargin` for
terrain-relative replays. The plan and elevation PNGs use only procedural
model geometry. Interactive rendering, canopy shader deformation,
collision through the replacement models and GPU frame time were outside
the Node verification.
[Camera file](../../../test/landmarks-centro/w288-cameras.json) ·
[Plans, elevations and camera checks](../../../test/landmarks-centro/evidence/w288/)

### First-build timing

The final paired Node 24.19.0 replay alternates the pre-W288 behavior
from HEAD `94210f0` and the candidate in the same process, under shared
desktop load. Each variant builds 256 fresh decoded v10 tiles after
three warm-up pairs. Both arms use the same L0 worker base builders.
The candidate applies the exact claims in memory, builds each landmark
on its anchor tile, collects and disposes resources and clips the live
Dornes adro against the mounted terrain mesh. The headless adapter
measures CPU construction and mounting. Native texture creation,
shader compilation and GPU submission still require browser evidence.
[Raw timing data](../../../test/landmarks-centro/evidence/w288/timing.json)

| Landmark and L0 tile | CPU p50/p95 before → after, ms | Wall p50/p95 before → after, ms | Paired CPU / wall median ratio |
|---|---:|---:|---:|
| Centum Cellas `0/0/131/154` | 8.313/9.281 → 9.281/9.750 | 8.632/9.605 → 9.528/10.710 | 1.110 / 1.100 |
| Pinhel `0/0/176/241` | 18.563/21.031 → 20.000/21.469 | 19.265/20.953 → 20.232/22.459 | 1.025 / 1.074 |
| Dornes `0/0/-23/22` | 19.031/20.531 → 21.000/22.469 | 19.868/20.845 → 20.640/22.501 | 1.077 / 1.058 |
| Castelo Mendo `0/0/195/201` | 11.719/12.688 → 12.688/14.156 | 11.870/12.628 → 13.438/13.982 | 1.079 / 1.093 |
| Castelo Mendo claims only `0/0/195/202` | 10.250/11.719 → 10.250/11.719 | 10.413/12.076 → 10.415/11.701 | 0.954 / 0.910 |

Centum Cellas crossed the 10% CPU threshold by one percentage point in
this run. An earlier paired run on the same tower geometry measured
1.064 CPU and 1.109 wall. The longer isolated Centum replay of 768 builds
per variant measured 1.002 CPU and 1.008 wall. Its baseline and candidate
CPU p50/p95 were 8.297/8.766 and 8.313/8.797 ms. Wall p50/p95 were
8.251/8.899 and 8.535/8.943 ms. Reproduce the longer check with
`node test/landmarks-centro/w288-timing.mjs torre-de-centum-cellas`.

### Waterfront regression gate

The two isolated runs each passed all seven tests in 111.07 and 128.02 s.
Each timing control compares 396 first builds per variant with the pinned
W181 ground baseline `a7d71b8`. All values are under shared desktop load.

| Control | Run 1 wall / CPU ratio | Run 1 candidate CPU p95 | Run 2 wall / CPU ratio | Run 2 candidate CPU p95 |
|---|---:|---:|---:|---:|
| Ribeira | 1.022 / 1.024 | 36.33 ms | 1.018 / 1.042 | 36.50 ms |
| Ribeira das Naus | 1.004 / 1.018 | 31.33 ms | 1.005 / 1.016 | 31.33 ms |
| Cais do Sodré | 1.034 / 1.009 | 33.83 ms | 1.023 / 1.054 | 36.50 ms |
| Gaia | 0.928 / 0.951 | 15.67 ms | 0.973 / 0.984 | 18.17 ms |
| Aveiro | 0.996 / 1.014 | 31.33 ms | 0.937 / 1.000 | 34.00 ms |

The same five controls passed in the full suite. Their paired wall/CPU
ratios were 1.025/1.048, 1.000/1.020, 1.038/1.021, 0.976/0.939
and 0.997/1.005. Candidate CPU batch p95 was 41.67, 31.33, 36.50,
15.67 and 33.83 ms per build in the same order.

### Repository regression

The requested serial repository run finished in 1,046.76 s with
**2,927 passed, 2 failed and 2 skipped** out of 2,931. Both failures
were in the shared national landmark audit.

- `registry origins are within 5 m of their surveyed centres and documented origin offsets`
  reported **680 fixture rows versus 691 registry entries** on the
  shared working tree.
- `the placement fixture reproduces byte for byte from the surveys`
  reported the following pending imports.

```text
Error: Missing survey controls for elevador-do-bom-jesus, ponte-516-arouca, mosteiro-de-arouca, torre-de-centum-cellas, castelo-de-pinhel, torre-de-dornes, castelo-mendo, capela-de-nossa-senhora-da-rocha, loios-e-palacio-cadaval, mosteiro-de-flor-da-rosa, ponte-romana-de-vila-formosa
```

The final Centro run passed **153 checks** in **13.00 s**, including
the unchanged W237, W265 and W273 test files. The final granite assignment
for the Castelo Mendo sculptures was made during the serial run and is
covered by this final Centro run.

### Integration requests

Add the import below to `client/landmarks/audit/survey-controls.mjs`,
spread `centroW288` into `surveySites` and regenerate the national
fixture. The four expected rows are below. The earlier W237, W265 and
W273 records and source rows are retained. The read-only fixture merge
produced 684 controls from 680 existing controls and four new rows,
with zero changes to the earlier controls.

```js
import { surveySites as centroW288 } from '../centro/w288-survey.mjs';
```

```json
[
  ["castelo-de-pinhel",0,90419.42,123708.02],
  ["castelo-mendo",0,100197.83,103266.63],
  ["torre-de-centum-cellas",0,67116.5,79065.61],
  ["torre-de-dornes",0,-11676.63,11466.09]
]
```

| Landmark | v10 L2 cell to rebake | Building IDs |
|---|---|---|
| Centum Cellas | `0/8/9` | `269008441`, `763444258`, `763444259` |
| Pinhel | `0/11/15` | `151085399`, `151085410`, `988332243` |
| Dornes | `0/-2/1` | `367973887`, `367973888`, `1381669824` |
| Castelo Mendo | `0/12/12` | `625687522`, `625732338`, `-8700130` |

Publish the place index alongside these four cells. The v10 files on disk
still carry generic building records for the claims. For the generic
Heritage wall fallbacks, set the Pinhel
mask to `[150275881, 1393282020]`. For Castelo Mendo add the 55 IDs below.
The generic curtain stays available through Heritage when the landmark
tile is absent. The mapped Dornes stair and church
surround keep their existing generic boundary walls. The OSM way that
represents the pillory is already one of the twelve building claims.

```js
'castelo-mendo': [
  625681935, 625681949, 625681944, 625681947, 625681958, 625685133,
  625688909, 625681957, 625681941, 625732347, 625732346, 625681956,
  625681955, 625732343, 625681940, 625732315, 625732314, 625732341,
  625681939, 625732340, 625681954, 625681953, 625732337, 625732336,
  625681938, 625732335, 625681952, 625732334, 625686106, 625686107,
  625681951, 625732331, 625732332, 625681937, 625732330, 625732324,
  625732325, 625735945, 625735934, 625735946, 625735933, 625689335,
  625735928, 625735949, 625735950, 625735952, 625732319, 625685567,
  625732316, 625732317, 627112271, 627112274, 627112272, 625732355,
  625689147,
],
```

### Enum requests

None.

## Wave 30 (W294)

### Elevations and material

Centum Cellas uses the W288 footprint, footings and villa remains. Each
facade now has its own openings on the documented registers. The southeast
and northwest facades each have three tall openings and two smaller ones
in the upper Roman register. The northeast and southwest use a central
door flanked by windows.
The three broken upper elevations have open-ended gaps and stepped stone
edges. The southwest retains three lintelled windows. Each opening
includes wall-depth reveals. The surviving height remains 12 m and the
interior is open to the sky. Individual widths, heights and broken block
edges are visual fits to the elevation descriptions and photographs.

The tower has its own opaque granite albedo with staggered joints, quartz
grain and grey-to-ochre block colours. A repeat spans 5.60 m along the
facade, with five blocks per course at 1.12 m mean width. Vertical courses
are 0.66 m in the Roman work and about 0.39 m in the upper work. The
metre-based UVs continue across the wall strips around apertures. The
128² texture has eight linear-light mip levels (87,380 RGBA bytes) and shares the existing
landmark lighting path. The granite albedo test measured sRGB luma
p10/p50/p90 of 174.0/198.3/216.1 and a coarsest-level RGB of
203/197/181. The neutral-to-ochre variation gives a p10–p90 red-minus-blue
spread of 8–37 code values.

[National inventory and gallery](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70345) ·
[SIPA elevation description, syndicated copy](https://www.municipiosefreguesias.pt/ponto-de-interesse/3002/torre-de-centum-cellas) ·
[Municipal description and dimensions](https://cm-belmonte.com/q_node/2/) ·
[Belmonte planning report, figure 16](https://www.cm-belmonte.pt/wp-content/uploads/2025/07/0501_PDM_Relatorio_de_Fundamentacao.pdf#page=58)

### Dornes plan audit

The W288 model already uses all five exterior wall planes of way
`367973887`. The sixth mapped vertex is the stair junction and lies
7.79 mm off its wall chord. The original eye pose presents two faces. At
the aerial pose three faces are front-facing and the five roof edges
describe the plan. The model and existing camera file are retained.
[National inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73796) ·
[Municipal heritage guide](https://www.visitferreiradozezere.pt/conhecer-ferreira-do-zezere/patrimonio-a-visitar/torres/) ·
[OSM footprint](https://www.openstreetmap.org/way/367973887)

### Interfaces and verification

`createLandmark(id, ctx, tier?)`, `getLandmarkParts(id)` and
`disposeLandmark(root)` retain the W288 interface. The regional
`w288-survey.mjs --check` reproduces the four entries from features-v4
and tiles-v10. Their projected registry origins are within 0.065 mm of
the stored datums. All 12 exact building claims are present on the five
decoded owner tiles. The four W288 placement rows also agree with the
national fixture. The working fixture initially lacked seven W286/W287
rows. After their integration in `abfd616`, the full-suite national
placement and regeneration checks passed with all 695 controls.

The CPU renderer replayed the High, clear, 21 June 2026 15:00 W288
camera file with the real v10 ground and neighbouring building meshes.
Triangle rays also verify the roofless court, the upper openings and
the surviving southwest lintels in all three LODs. GPU lighting and
post-processing are outside these CPU checks.
[Camera file with positions, heights and view angles](../../../test/landmarks-centro/w288-cameras.json)

| Camera | Eye clearance | Baseline → candidate landmark pixels at 320 × 180 |
|---|---:|---:|
| Centum Cellas eye | 1.700 m | 4,809 → 4,718 |
| Centum Cellas aerial | 59.000 m | 1,000 → 984 |
| Dornes eye | 1.793 m | 10,589 → 10,589 |
| Dornes aerial | 63.000 m | 2,892 → 2,892 |

Centum Cellas submits 2,790 / 2,742 / 2,634 High triangles at the
near, middle and far tiers across 3 / 3 / 2 draws. The three other
landmarks retain the W288 triangle and draw counts. The isolated Centro
suite passed all 155 tests in 14.50 s with Node 24.19.0.

### Owner-tile timing

The High replay alternated the archived pre-W294 model at `5d739c8`
and the candidate in one process. Both branches build the same current
worker payload from freshly decoded v10 tiles with the published claims.
The benchmark mounts and disposes each model on its anchor tile, with
the live terrain hook at Dornes. It measures the headless CPU path under
shared desktop load, with 192 measured builds per variant per tile.
Native texture upload and GPU work are outside the timing.

| Landmark and owner tile | CPU p50/p95 before → after | Wall p50/p95 before → after | Paired CPU / wall median ratio |
|---|---:|---:|---:|
| Centum Cellas `0/0/131/154` | 9.792/11.042 → 10.417/12.375 ms | 10.234/30.302 → 10.929/15.805 ms | 1.064 / 0.970 |
| Pinhel `0/0/176/241` | 22.750/26.667 → 20.833/25.375 ms | 23.356/39.439 → 32.370/63.265 ms | 0.936 / 1.079 |
| Dornes `0/0/-23/22` | 21.500/24.750 → 22.167/24.750 ms | 23.600/34.592 → 26.351/50.282 ms | 1.033 / 0.987 |
| Castelo Mendo `0/0/195/201` | 13.667/15.625 → 13.708/16.250 ms | 14.005/19.123 → 14.372/20.258 ms | 1.003 / 1.022 |
| Castelo Mendo claims only `0/0/195/202` | 11.083/12.375 → 11.708/13.000 ms | 12.698/19.798 → 12.637/28.142 ms | 1.000 / 1.020 |

The maximum paired CPU increase was 6.4%, within the 10% budget on all
five tiles. The first Centum Cellas sample had a 12.1% CPU p95 increase.
The longer Centum replay of 768 builds per variant measured a paired CPU
ratio of 1.027 and a paired wall ratio of 1.036. CPU p50/p95 moved from
9.281/10.984 to 9.766/11.484 ms, a 4.6% increase at p95. Wall p50/p95
moved from 12.022/16.751 to 11.643/17.369 ms.

### Regression suite

The serial repository run finished in 1,423.43 s with **2,989 passed,
zero failed and two skipped** out of 2,991. It included the Centro
geometry, material and survey checks and the explicit buildings benchmark.
Both skips require raw Copernicus TIFFs. The standalone national check
verified all 695 controls in 6.67 s.

The two isolated waterfront runs passed all seven tests in 107.37 s
and 111.77 s. The W181 comparison used 396 first builds per variant
per tile. The paired wall and CPU ratios below were measured on the
shared desktop.

| Tile | Run 1 wall / CPU ratio | Run 1 candidate CPU p95 | Run 2 wall / CPU ratio | Run 2 candidate CPU p95 |
|---|---:|---:|---:|---:|
| Ribeira | 0.997 / 1.030 | 34.00 ms | 1.045 / 1.036 | 34.00 ms |
| Ribeira das Naus | 0.999 / 1.021 | 31.17 ms | 0.992 / 1.018 | 31.33 ms |
| Cais do Sodré | 1.037 / 1.065 | 33.83 ms | 1.014 / 1.031 | 36.33 ms |
| Gaia | 0.960 / 0.993 | 15.67 ms | 0.943 / 0.925 | 15.67 ms |
| Aveiro | 0.995 / 1.022 | 31.17 ms | 0.975 / 0.985 | 31.17 ms |

The serial suite also passed all five waterfront timing controls. In the
same order its paired wall/CPU ratios were 1.040/1.030, 1.013/1.025,
1.020/1.038, 0.955/0.970 and 1.004/0.989. Candidate CPU batch p95 was
33.83, 33.83, 36.33, 18.17 and 33.83 ms per build.

```powershell
node client/landmarks/centro/w288-survey.mjs --check
node client/landmarks/audit/generate-survey.mjs --check
node --test --test-concurrency=1 'test/landmarks-centro/*.test.js' test/landmarks-centro/index.js
node test/landmarks-centro/w294-timing.mjs
node test/landmarks-centro/w294-timing.mjs torre-de-centum-cellas
node --test '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

### Integration requests

No rebake cells. The published v10 claims already match the registry.

### Enum requests

None.

## Wave 40 (W326)

### Nazaré fort and lighthouse

The 38.5 m estimate in RESEARCH.md was applied over a sea anchor.
The v10 terrain at the actual anchor is 0.77346 m. The 18 projected
corners of way 463431490 agree with the decoded ring within 0.02 m.
The original coordinates and -111.29 degree rotation stay in place.
The [municipal inventory, p. 55](https://www.cm-nazare.pt/cmnazare/uploads/writer_file/document/428/diagnostico_territorial_e_posicionamento_do_turismo.pdf#page=55)
shows the fort occupying the rocky tip. Neither the old focal-height
estimate nor the low local DEM is a surveyed floor level.

The registry now uses ground. The level terrace is 5 m above the
anchor. The builder samples the sloping footing at most 2 m apart,
including all corners. It embeds the skirt 0.22 m below available
ground and 0.56 m below the anchor when sampling is unavailable.
The recessed land gate, bridge and steps face local +Z. Four corbelled
sentry boxes mark the bastions. A red square tower with a white gallery
and glazed lantern occupies node 1647978358 on the terrace.
Dimensions and architectural details are procedural approximations.

Public API unchanged: createLandmark(id, ctx, tier) returns an unrotated
model. Internal nazareFort(g, [fort, light], record, ctx) uses optional
ctx.world.sampleGround(e, n). replaceFortLight(model, light) listens
for attachment to the L0 tile after prop creation and removes the
prop.lighthouse instance within 10 cm of the transformed point from
the draw count. The decoded point and shared model stay intact.
This assumes the current engine attachment order.

### Evidence

test/landmarks-centro/nazare.test.js decodes v10 0/0/-160/-13 and
0/0/-160/-14. Maximum absolute footing error was 0.2201 m or less
with world sampling and 0.5745 m without. All corners reached ground.
The test exercises the attachment callback with the actual buildProps
matrix and a separate control. The gallery corners are inside the ring.
High preview: 1,944 triangles, 14 meshes, four materials, 13.56 m
including the fallback footing.

### Validation under shared desktop load

Node v24.19.0, NODE_OPTIONS=--max-old-space-size=4096.

- node --test --test-concurrency=1 "test/landmarks-centro/*.js" "test/landscape/*.js"
  passed 378/378 in 218.057 s after correcting the initial stale
  stack comparisons and preserving the deep skirt colour.
- node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js
  passed 7/7 twice in 152.599 and 190.786 s. Paired wall p50 ratios
  against a7d71b8 ranged 0.960–1.066 and 0.993–1.088. Candidate CPU
  medians ranged 13.00–33.83 and 13.00–31.33 ms. The paired checks
  allow a CPU fallback. Absolute 30 ms was exceeded under load.
- node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
  ran once in 2674.184 s. 3110 tests, 3105 passed, 3 failed, 2 skipped
  (missing raw Copernicus TIFFs). The failures count Cais do Sodre
  and its parent benchmark plus the QA exit-zero hand-off fixture.
  Cais reported wall ratio 1.063 (limit 1.055), CPU ratio 1.020
  rounded, wall median 41.00 ms vs 38.83 ms. Isolated wall ratios
  were 0.990 and 1.021. That benchmark builds ground, roads and areas.
  The Node-only QA fixture also failed alone at test/qa/index.js:404
  with Browser.getVersion timing out on the pipe. Both are outside
  W326 ownership. No browser launched.

### Integration requests

No rebake or enum changes. Architect to recapture k-nazare-fort-ne,
k-nazare-fort-n and k-nazare-fort-air in tools/qa/cameras/nazare-fort-w65.json
and h-nazare-sitio in tools/qa/cameras/tour-w64.json at 16:00.
Check the skyline, continuous footing, bridge approach, single terrace
light and ledged stacks against logs/tour-w64/k65-q0.png and
logs/tour-w64/h-nazare-sitio.png. Visual acceptance remains pending.

## Wave 40 (W344)

### Audit and selection

The [before table](../../../test/landmarks-centro/w344-baseline.json) ranks all
116 Centro entries at High, with instances expanded and no terrain skirt.
Run `node test/landmarks-centro/w344-audit.mjs` to rescore current geometry
against the same architectural annotations. The test-only function
`audit(record, features)` returns one row. The manual flags indicate openings
(O), a shaped roof (R), mouldings or trim (M) and a tower (T). These describe
the intended forms in the original builders, including simulated recesses.
The geometry measurements are independent of these judgements.

Score = 4 log2(triangles / 100) + 3 log2(1 + triangles/m²) + material count
+ number of present flags − 4 × box share. Box share estimates generic
construction from the fraction of triangles in eight-vertex instances,
including beams. Surveyed polygon areas subtract holes and sum components
even where they overlap. Sites without area use their width × depth or
radius disc. Those densities are proxies, particularly for walls and gates.
More triangles raise the score even when they do little for recognition.

| Before rank | Model | Triangles/m² | Materials | Flags | Box share | Score |
|---:|---|---:|---:|---|---:|---:|
| 1 | Miradouro do Sítio da Nazaré | 0.083 | 3 | ---- | 42.3% | 7.68 |
| 2 | Capelinha das Aparições | 0.352 | 3 | OR-- | 96.2% | 9.02 |
| 3 | Basílica da Santíssima Trindade | 0.042 | 4 | O--- | 88.0% | 11.15 |
| 4 | Forte de Santa Catarina | 0.361 | 4 | -R-T | 65.0% | 11.34 |
| 5 | Sinagoga de Tomar | 1.183 | 4 | OR-- | 69.7% | 13.12 |
| 6 | Porta Romana de Idanha-a-Velha | 2.012 | 2 | O--- | 57.0% | 16.13 |
| 7 | Moinho do Papel | 1.325 | 4 | ORM- | 90.7% | 17.19 |
| 8 | Painel de Azulejos do Rossio, Viseu | 0.485 | 3 | ---- | 90.5% | 18.94 |
| 9 | Castelo de Ourém | 3.031 | 3 | ---T | 79.7% | 19.04 |
| 10 | Catedral de Idanha-a-Velha | 1.291 | 4 | OR-- | 6.3% | 19.38 |

Six of the first seven are on prominent visitor routes. The two lighthouses
also have unusually low geometry counts for tall coastal focal points and
share the same lantern. I prioritised those over the gate and cathedral in
Idanha (worth revisiting at walking distance), Ourém (the keep remains
legible in hill views) and the Viseu panel (a flat, decorated surface whose
subject is poorly represented by the architectural flags). These are viewing
distance judgements pending the architect's captures.

### Models and evidence

The [survey references](RESEARCH.md), [Wave 7 catalogue](wave7-research.md)
and [Wave 8 catalogue](wave8-research.md) identify the original OSM plans,
site photographs and descriptions. All details below are procedural.
Opening offsets, coping lengths, rail spacings and relief are model choices.

- [Nazaré municipality](https://www.cm-nazare.pt/cmnazare/uploads/writer_file/document/428/diagnostico_territorial_e_posicionamento_do_turismo.pdf#page=55).
  The three barrier paths retain the surveyed grades and 1.1 m parapet.
  Separate coping stones follow every turn, above a drip course and stone foot.
- [Sanctuary of Fátima](https://www.fatima.pt/pt/pages/lugares-de-culto-e-oracao)
  and [site itinerary](https://jmj2023.fatima.pt/files/upload/ficheiros_pdf/pt-itinerario-santuario.pdf#page=1).
  The basilica has a central entrance, twelve 8 m leaves in six pairs of
  opposing bays, twenty raised panels and deep piers. The standalone
  preview closes the roof. In geographic mode W231 owns the circular slab
  and Centro provides the perimeter, as in the original campus contract.
  The existing dark finish stands in for bronze. The sculpture and inscriptions
  are omitted. The chapel gains a pitched tile surface, verge, cross, barred
  entry, side lights and a ribbed shelter soffit. The tile role doubles as
  warm soffit trim within the four-material cap.
- [Santa Catarina inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74200)
  and [municipal coastal route](https://visitfigueiradafoz.com/visitar/farolim-da-doca-de-recreio-poente/).
  Closed the fort deck, added parapet courses, a framed chapel door and
  lights, three stages of crossed red bracing and a gallery rail.
- [Cabo Carvoeiro](https://www.amn.pt/DF/Paginas/FarolCaboCarvoeiro.aspx)
  and [Penedo da Saudade](https://www.amn.pt/DF/Paginas/FarolPenedoSaudade.aspx),
  Portuguese Maritime Authority. Both lanterns gain gallery posts and rails.
  Carvoeiro has corner dressings and crossbars. Penedo has sill and lintel
  pairs, corbels and a pitched keeper roof. The 27 and 32 m references and
  original lamp datum are retained.
- [Leiria municipal museum](https://leiriagenda.cm-leiria.pt/pt/promotores/moinho-do-papel)
  and [building survey](https://projetos.dhlab.fcsh.unl.pt/files/original/c3db37ed00ae9dc373e56b18dcd532133bbe2ce1.pdf#page=128).
  Replaced the detached bounding-box frontage and duplicate window row with
  surveyed wall frames, granite plinths, lintels, sills and timber battens.
- [Tomar municipal museum](https://turismo.cm-tomar.pt/en/poi/sinagoga-de-tomar)
  and [room survey](https://comum.rcaap.pt/bitstream/10400.26/38038/1/Moreira_2021.pdf#page=2).
  Kept the restrained single arch, adding imposts, a threshold, door straps,
  recessed barred light and projecting tile eaves.

The older cap path passed nested coordinate pairs to a flat-ring triangulator.
The upgraded roofs use the existing Wave 8 strip envelope. The survey, claims,
registry, rotation, height references and night uniform are unchanged.
Public API unchanged: `createLandmark(id, ctx, tier)`, `getLandmarkParts(id)`
and `disposeLandmark(object)`. These older models use quality presets. No
distance tier or new material programme was required within package budgets.

| Site | Old High | Low | Medium | High | Ultra | High draws |
|---|---:|---:|---:|---:|---:|---:|
| Sítio | 284 | 284 | 1184 | 1424 | 1424 | 6 |
| Trindade | 518 | 470 | 1490 | 1634 | 1634 | 5 |
| Capelinha | 312 | 402 | 906 | 906 | 906 | 6 |
| Carvoeiro | 802 | 254 | 1230 | 2002 | 2258 | 10 |
| Penedo | 756 | 372 | 1276 | 1988 | 2244 | 11 |
| Santa Catarina | 314 | 586 | 1010 | 1026 | 1042 | 8 |
| Moinho | 582 | 846 | 1782 | 2718 | 2718 | 5 |
| Sinagoga | 310 | 290 | 558 | 622 | 686 | 6 |

Old High is the audited standalone build. New figures include geographic
placement. Wave 7/8 preset limits are 12k/20k/32k/44k triangles. Sítio is
a Wave 4 set with a 120k limit. All eight use at most four materials.

### Validation under shared desktop load

- Node 24.19.0. `node --test --test-concurrency=1 "test/landmarks-centro/*.js" client/landmarks/lisboa/wave7-registry.test.mjs test/landmarks-lisboa/wave8.test.js`
  passed 198/198 in 38.241 s. The eight W344 tests also passed in 0.278 s
  after extending coverage to secondary buildings, timber offsets and parapet
  joints. Tests check repeated geometry hashes, bounds and signature instances.
  The shared audit rasterizer uses explicit box faces supplied for the headless
  test double. An earlier concurrent Norte import failure cleared on rerun.
- `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w344.json` passed
  all eight named targets on v10. No browser launched.
- `node test/landmarks-centro/w344-angle.mjs` uses installed native ANGLE
  DLLs and the shared EGL harness. At the mill camera on an RTX 5080 D3D11,
  1920 × 1080 High, 100 alternating pairs of 16 draws of the complete model
  after ten warm-up pairs, p50/p95 per model was 0.01061/0.01375 ms at
  22cf4f5 and 0.01199/0.01383 ms after. Paired p95 increased 0.00384 ms.
  This measures synchronised batches with expanded boxes, depth testing,
  the model's draw boundaries and a simple fragment shader. It excludes
  surrounding tiles, full lighting, shadows and the browser frame loop.
- `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
  passed 7/7 twice in 127.049 and 120.243 s. Paired wall p50 ratios against
  a7d71b8 ranged 0.998–1.040 and 0.976–1.019. CPU medians were 13.00–31.33
  and 13.00–31.17 ms/build.
- The full run exposed a Fátima integration regression. The combined plan
  had IoU 0.94788, below the W231 threshold of 0.95. Shortening the portico
  overhang and leaving the integrated slab to W231 brought IoU to 0.95221
  and centroid error to 2.645 m. Rerunning the module command above with
  `test/landmarks/w231-fidelity.test.js` appended passed 206/206 in 48.575 s.
- With `NODE_OPTIONS=--max-old-space-size=4096`, ran
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  once. In 1908.562 s, 3197 tests, 3189 passed, 6 failed, 2 skipped.
  This includes the pre-correction Fátima result above. The other failures
  cleared without edits to those modules. The three buildings files
  (sliver, town-centres, vernacular) passed 19/19 in 2.880 s on isolated
  rerun. The W295 Belém column budget and the QA unresponsive fake browser
  startup test passed 2/2 in 5.984 s. Their original failure causes remain
  unconfirmed. No second full run.

### Integration requests

No tile rebake, registry edits or enum requests. Capture before and after
using [the eight W344 poses](../../../tools/qa/cameras/polish-w344.json).
Check the integrated Fátima roof and entrance, the mill windows along the
oblique wall and the two lantern galleries at dusk. Full-scene High frame
timing and visual acceptance remain with the architect.

### Round 2

Selected six untreated visitor-facing buildings from the first audit.
The rank is from the full 116-site list, before either pass. I prioritised
street and park elevations over fortification outlines, transport structures
and decorative panels. The former Capitania would need a separate treatment
for its open lower storey. The round-one models and baseline remain unchanged.

| Site | Rank | Score | Low | Medium | High near / middle / far | Ultra |
|---|---:|---:|---:|---:|---:|---:|
| Catedral de Idanha-a-Velha | 10 | 19.38 | 1225 | 2165 | 2741 / 2065 / 1137 | 3029 |
| Museu de José Malhoa | 11 | 20.67 | 5637 | 7345 | 9841 / 6009 / 3041 | 9913 |
| Igreja de Marvila | 13 | 21.73 | 2570 | 4102 | 5290 / 3990 / 2046 | 5878 |
| Museu do Vidro | 17 | 24.18 | 3786 | 6222 | 9642 / 6734 / 4494 | 9738 |
| Termas de Luso | 21 | 25.02 | 4072 | 6172 | 8392 / 5308 / 2236 | 8968 |
| Sé de Leiria | 24 | 25.40 | 9281 | 13705 | 17737 / 13405 / 6573 | 19705 |

Triangle counts include all instances. Low, Medium and Ultra show the
near view. High draws fall from 11 to 8 to 6, or 12 to 9 to 7 at Idanha.
All sites keep four existing material roles and the shared night control.

#### Construction and references

The original OSM building rings, part datums, heights, anchors and rotations
are the plan controls. The new wall builder preserves the outer edge at
the corners, plinth and eaves. It sets back the main wall 0.38 m so the
surrounds and other relief occupy the building's own plan. The ends of a
reveal follow the actual first and last survey segments. A single rotated
ridge splits both the roof strips and the wall tops. The smaller entrance
at Malhoa shares the museum plan, so the main volume now ends at its rear
seam. All opening dimensions, tracery, moulding profiles and spacing are
procedural interpretations. The portals have opaque panels.

- [Idanha-a-Velha inventory and photographs](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73340)
  and [Historic Villages visitor plan](https://aldeiashistoricasdeportugal.com/wp-content/uploads/2024/08/Folheto-Idanha-2022.pdf#page=2).
  Retained a low granite exterior and tiled ridge. The entry has a dressed
  arch, sparse lights and quoins. The bell wall has two recessed panels.
- [Museu de José Malhoa inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73586)
  and [architectural archive](https://research.unl.pt/ws/portalfiles/portal/45904258/Dic_QuemQuem_2ed.pdf#page=166).
  The projecting entrance has four uprights, a lintel band, dentils and
  upper lights. Paired gallery fronts and the curved ends use separate bays.
- [Santarém municipal description](https://www.visitesantarem.pt/lista/igreja-de-nossa-senhora-da-assuncao-de-marvila/).
  A lobed Manueline arch with concentric stone courses, banded shafts and
  pointed finials replaces the plain pointed entry. A tall central light
  and cross share the centreline of the two surveyed front segments.
- [Stephens residence inventory and façade photographs](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71808).
  The original rectangular proxy put openings off the diagonal palace.
  The new three-part façade follows the long edge with a classical porch,
  shallow balcony relief, pilasters, triangular pediment and balustrade.
- [Termas de Luso history](https://termasdeluso.pt/historia/).
  The long oblique spa elevation uses two window ranges, three framed
  doors, a central projecting course and a plinth interrupted at the doors.
- [Leiria Cathedral inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=14955162).
  Four pilasters divide three round-headed stone portals with tall lights
  above. The middle span is larger. The cloister follows its own footprint
  and elevation. The detached bell tower is outside these survey parts.

#### Distance and validation

The public signature remains `createLandmark(id, ctx, tier)`. For these
six sites tiers 0, 1 and 2 select near, middle and far. Omitting the tier
uses two independent THREE.LOD groups with 10% hysteresis. Fine bars and
joinery end at 135 m on High, surrounds at 360 m. Threshold multipliers
are 0.6, 0.8, 1 and 1.1 from Low through Ultra. The primary panels, roofs
and silhouette remain in one persistent group. Low omits fine joinery.

- `node --test --test-concurrency=1 "test/landmarks-centro/*.js" client/landmarks/lisboa/wave7-registry.test.mjs test/landmarks-lisboa/wave8.test.js test/landmarks/w231-fidelity.test.js`
  passed 212/212 in 34.254 s. The six new cases compare independent
  geometry hashes, test every transformed vertex and static triangle
  centroid against the survey, check each relief box's back corners,
  signature features and peak elevation, and compare the automatic and
  explicit tiers at 30, 200 and 500 m. No digest fixtures changed.
- `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w344-r2.json --fix --out test/landmarks-centro/w344-r2-checked.json`
  returned six clean poses with 0 m displacement. The checked output
  matched the input byte for byte and was removed.
- `node test/landmarks-centro/w344-angle.mjs --round-2` measured the
  [Leiria High camera](../../../tools/qa/cameras/polish-w344-r2.json)
  against 5554ef9 on the RTX 5080 using the native ANGLE method above.
  The adapter expands the original extruded portals as triangles. Before
  and after each used 11 draws, with 2575 and 17737 triangles. Batch
  p50/p95 was 0.01534/0.01746 ms before and 0.01929/0.02226 ms after.
  Paired p95 increased 0.00672 ms, below 0.2 ms in this geometry test.
  Full-scene lighting and visual acceptance still require the architect's
  captures. No browser, rebake, registry or enum change.
- Two isolated waterfront runs passed 7/7 in 131.540 and 125.292 s.
  Paired wall p50 ratios were 0.971–1.032 and 0.952–1.049 under load.
- One full run with Node 24.19.0 and `NODE_OPTIONS=--max-old-space-size=4096`
  using `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  completed in 1672.279 s. Of 3298 tests, 3296 passed, 2 skipped, 0 failed
  and 0 were cancelled. Exit code 0.

### Round 3

Selected seven remaining public buildings from the original audit, prioritising
tourist routes and visible individual façades over line features, gates and
distributed enclosures. Ranks and scores are frozen before Round 1.

| Rank | Score | Building | High triangles near / mid / far | High draws |
| --- | --- | --- | --- | --- |
| 16 | 24.01 | Antiga Capitania de Aveiro | 11576 / 7136 / 2972 | 10 / 8 / 6 |
| 22 | 25.27 | Santa Clara-a-Velha | 6614 / 5542 / 2728 | 12 / 9 / 6 |
| 23 | 25.31 | Museu do Caramulo | 15425 / 8825 / 3257 | 11 / 8 / 6 |
| 26 | 25.46 | Igreja Matriz de Válega | 6771 / 5327 / 2649 | 11 / 8 / 6 |
| 29 | 26.08 | Museu da Cerâmica, Caldas | 8265 / 5557 / 2477 | 12 / 9 / 7 |
| 31 | 27.20 | São João de Alporão | 4497 / 3625 / 1879 | 12 / 9 / 6 |
| 32 | 27.30 | Torre de Menagem da Guarda | 4569 / 1965 / 829 | 12 / 9 / 6 |

#### References and interpretation

- [Aveiro municipal museums](https://museusdeaveiro.cm-aveiro.pt/pages/779?poi_id=39)
  informed the tide mill base. Six piers carry the upper storeys across five
  open arches with soffits and spandrels. Stacked bays frame the iron balcony.
- [Santa Clara inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70696)
  informed the pointed portal and rose. Stepped buttresses divide tall lights
  and a twelve-spoke wheel sits above the layered entrance.
- [Museu do Caramulo](https://museudocaramulo.pt/en/museum/architecture/)
  describes the relocated cloister. Both surveyed wings remain separate.
  Arcades line the open court and three portal bays mark the entrance.
- [Diocese of Aveiro](https://diocese-aveiro.pt/cultura/olhares-sobre-o-patrimonio-cardoso-ferreira-paineis-policromaticos-da-aleluia-revestem-a-igreja-de-valega/)
  informed the polychrome treatment. Procedural tiles frame the rose and
  portal. The hipped belfry follows the nave setback at the surveyed notch.
- [Villa inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=18557963)
  informed the Caldas villa. Paired doors follow the diagonal frontage,
  with canopies and balconies. The turret now sits inside the surveyed plan.
- [Alporão inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70434)
  informed the round archivolts, imposts and triangular hood beneath the rose.
- [Visit Guarda photographs](https://www.visitguarda.pt/ponto_de_interesse/torre-de-menagem/)
  informed the granite corner courses, narrow lights, entrance and crenels
  on the pentagonal keep. Its crest remains at 13.90 m above the part datum
  despite the registry's rounded 14 m.

Ornament spacing and masonry are approximations. Openings use backed relief
except for the mill passages. Recesses keep trim attached inside the perimeter.
The shared shell now supports courtyard walls, pointed curves, raised bases
and material palettes. High switches at 135 and 360 m with 10% hysteresis.
Fixed tiers use the same geometry groups. No survey, registry, digest fixture
or tile changes. No integration requests.

#### Round 3 validation

- `w344-r3.test.js` covers the seven buildings at all four presets. It checks
  repeatability, transformed geometry against the surveyed rings and courtyard,
  attachment depths, signature parts, original vertical limits and distance tiers.
  The combined High geometry and material-name SHA-256 for the other 109 sites
  stayed `2768a3c792a542db95feb971557262014c330047a30abfd2bdf67617eea6bf72`.
- `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w344-r3.json --fix --out test/landmarks-centro/w344-r3-checked.json`
  left all seven poses byte-identical. The Aveiro view looks from over water.
  The temporary checked copy was removed.
- `node test/landmarks-centro/w344-angle.mjs --round-3` compared Caramulo
  (4489 triangles in 7 draws before, 15425 in 11 after) on native ANGLE
  D3D11, RTX 5080, 1920 × 1080 High. After 10 warm-up pairs, 100 alternating
  pairs of 16 frames gave p50/p95 of 0.01999/0.06212 ms before and
  0.02245/0.05674 ms after. Paired delta p50/p95 was +0.00323/+0.02653 ms,
  below the +0.2 ms p95 budget. This measures isolated geometry with a
  simple shader. Full-scene cost and appearance await the architect's captures.
  No browser or rebake was used.
- Centro and related registry and fidelity tests passed 219/219 in 51.060 s.
- Two isolated waterfront runs passed 7/7 in 143.205 and 168.174 s.
  Paired wall p50 ratios ranged from 0.927 to 1.030 and 0.976 to 1.040.
- One full run with `NODE_OPTIONS=--max-old-space-size=4096` and
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  completed in 2127.379 s. Of 3338 tests, 3336 passed, 2 were skipped,
  0 failed and 0 were cancelled. Exit code 0.

### Round 4

Six individual buildings remain prominent on visitor routes in the next
group of the frozen audit. Earlier unselected entries include bridges,
multi-part fortifications and sites with bespoke W265 or W288 work.
The table reports visible High geometry at 30, 200 and 500 m.

| Rank | Score | Building | Triangles near / mid / far | Draws |
| --- | --- | --- | --- | --- |
| 38 | 29.21 | Capela de São Gonçalinho | 3444 / 2024 / 1248 | 11 / 8 / 6 |
| 41 | 30.09 | Sé de Aveiro | 10938 / 6286 / 3288 | 11 / 8 / 6 |
| 42 | 31.11 | Antiga Estação de Aveiro | 11345 / 7555 / 3829 | 13 / 9 / 6 |
| 43 | 31.15 | Casa dos Patudos | 22898 / 13034 / 5758 | 11 / 8 / 6 |
| 44 | 31.39 | Biblioteca Joanina | 8791 / 4491 / 1895 | 11 / 8 / 6 |
| 50 | 32.04 | Misericórdia de Viseu | 12363 / 7295 / 3825 | 11 / 8 / 6 |

#### References and modelling decisions

- [Património Cultural photographs](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=155609)
  show São Gonçalinho's portal niche and tiled dome. A stepped terrace
  follows the six surveyed sides. Successive sections narrow towards the
  lantern and cross. The package azulejo texture approximates the finish.
- [Sé de Aveiro](https://www.e-cultura.pt/patrimonio_item/6639)
  informed the three-part façade, tall side lights and two pairs of twisted
  columns. Diagonal relief on the shafts disappears first with distance.
  The belfry sits inside the right return with openings on all four sides.
- [Aveiro municipality](https://www.cm-aveiro.pt/visitantes/visitar/patrimonio-cultural/antiga-estacao-da-cp-aveiro)
  informed the station panels. The raised hall follows the projecting
  front bay and rear survey nodes. The lower wings keep their steps in plan.
  The AVEIRO tablet uses integral relief lettering at close range. Tile
  patterns are procedural approximations of the original artwork.
- [Casa dos Patudos](https://casadospatudos.pt/) informed the courtyard
  frontage and green and white chequered pavilion. The original tower centre
  and width remain. Paired windows, five arches, ochre surrounds and a long
  gallery distinguish the main elevation from the service ranges.
- [University of Coimbra](https://visit.uc.pt/pt/space-list/joanina) and
  [Museum With No Frontiers](https://baroqueart.museumwnf.org/database_item.php?id=monument%3BBAR%3Bpt%3BMon11%3B11%3Bpt&pageT=N)
  informed the library entrance. Four shafts support the entablature under
  a simplified crown and shield. The steps fit within the portal recess.
- [Visit Portugal](https://www.visitportugal.com/pt-pt/NR/exeres/F61B7374-5B55-44BA-9F98-367079BCFF1F)
  informed Viseu's balcony, pedimented side windows and two towers.
  Granite surrounds, projecting cornices and bell silhouettes share the
  façade's recessed backing.

All six use the existing two distance switches at 135 and 360 m on High,
with the existing preset scaling and hysteresis. Roof sections intersect
the supporting mass and façade details extend back to their own wall.
Ornament spacing and relief depths are inferred. Survey rings, registry
heights, ground offsets and digest fixtures remain unchanged. No browser,
tile rebake or integration request.

#### Round 4 validation

- `w344-r4.test.js` checks repeated builds on all four presets, transformed
  vertices, triangle centres and long-edge midpoints against the footprint,
  wall attachment, signature elements, original vertical limits, triangle
  budgets and fixed versus live distance tiers. The combined High geometry
  and material-name SHA-256 for the other 110 sites stayed
  `af4ad28cbbc5777a623d7d99c749d562e592ea3b4c0333c797f0f4e222575e97`.
- `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w344-r4.json --fix --out test/landmarks-centro/w344-r4-checked.json`
  passed all six views with zero displacement. The checked file was
  byte-identical and removed. An additional ray to mid-height was clear.
- `node test/landmarks-centro/w344-angle.mjs --round-4` compared Casa dos
  Patudos against its original builder at 613ad58 using native ANGLE D3D11
  on an RTX 5080, 1920 × 1080 High. Triangles increased from 3666 to 22898
  with 11 draws in both cases. After 10 warm-up pairs, 100 alternating
  pairs of 16 frames gave p50/p95 of 0.05685/0.19509 ms before and
  0.05603/0.14975 ms after. Paired delta p50/p95 was +0.00763/+0.11918 ms,
  within the +0.2 ms p95 budget. This isolates geometry with a simple shader.
  Full-scene cost and appearance still require the architect's captures.
- Centro and related registry and fidelity tests passed 225/225 in 87.803 s.
- Isolated v7 waterfront run 1 passed 7/7 in 232.859 s. Run 2 took
  236.511 s and reported 5 passes and 2 failures (Ribeira and its enclosing
  test). Ribeira's paired wall p50 ratio increased from 1.005 to 1.058
  and CPU from 1.027 to 1.034. The second sample exceeded both 1.055
  and 1.020. This test times terrain, roads, areas and mesh merging without
  constructing Centro landmarks. No change was made to the benchmark.
- One full run with `NODE_OPTIONS=--max-old-space-size=4096` and
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  completed in 2221.726 s, exit 1. Of 3378 tests, 3373 passed, 2 were
  skipped, 3 failed and 0 were cancelled. Ribeira exceeded both limits
  again (wall 1.072, CPU 1.053), also failing the enclosing waterfront
  test. The v8 Lisbon shadow replay failed in the suite but passed 1/1
  in 10.739 s when rerun alone. The causes remain unresolved.

### Round 5

The next six visitor-facing buildings in the original audit include the
Leiria convent and its church as one landmark. Earlier unselected groups
include castle ensembles, distributed housing and infrastructure. The
additional Joanina update addresses the Round 4 capture from its original
camera. Counts below are visible High geometry at 30, 200 and 500 m.

| Rank | Score | Building | Triangles near / mid / far | Draws |
| --- | --- | --- | --- | --- |
| 52 | 32.29 | Sé da Guarda | 14999 / 10503 / 5521 | 13 / 10 / 7 |
| 53 | 32.40 | Santa Maria Maior, Covilhã | 10115 / 6463 / 3485 | 13 / 10 / 7 |
| 56 | 32.64 | Ermida da Memória, Nazaré | 1432 / 876 / 516 | 11 / 8 / 6 |
| 57 | 32.85 | Museu de Leiria | 27345 / 14665 / 6365 | 11 / 8 / 6 |
| 58 | 33.02 | Torre das Cabaças | 7111 / 5235 / 3147 | 12 / 9 / 6 |
| 59 | 33.09 | Igreja da Graça, Santarém | 12994 / 8846 / 3900 | 12 / 9 / 6 |
| 44 | 31.39 | Biblioteca Joanina (capture correction) | 8873 / 4873 / 2337 | 11 / 8 / 6 |

#### References and decisions

- [Visit Guarda](https://www.visitguarda.pt/ponto_de_interesse/se-da-guarda/)
  informed the deep Gothic entrance and traceried upper window. Both tower
  heads follow the individual surveyed facets and have openings and crenels.
- [Covilhã church itinerary](https://visitcovilha.com/wp-content/uploads/2025/03/ITINERARIO_Rota-das-Igrejas-1.pdf#page=5)
  informed Santa Maria Maior's tiled frontage. Framed fields, stone divisions,
  a rose, a clock and four bell openings distinguish nave and tower.
- [Nazaré municipality](https://app.cm-nazare.pt/visitar/onde-ir/monumentos-e-patrimonio/poi/ermida-da-memoria)
  informed the exterior tile panel. The small chapel has a recessed portal,
  corner piers, framed lights and a roof tapering to the cross.
- [Leiria municipal inventory](https://www.cm-leiria.pt/cmleiria/uploads/document/file/33960/anexo_762_23.pdf#page=193)
  informed the convent's round cloister arches. The surveyed court stays
  open. Window bays follow the oblique ranges and the adjoining church
  has its own pilasters, pediment, portal and upper light.
- [Museu do Tempo](https://www.e-cultura.pt/patrimonio_item/14235)
  informed the two openings per side, iron frame, suspended bell and eight
  ceramic resonators. The vessels share a mesh and rest on the frame rails.
  The original 9.76 × 7.20 m shaft and 31.454 m geometric peak remain.
- [Visit Portugal](https://www.visitportugal.com/pt-pt/destinos/alentejo/360691)
  informed the Graça portal and rose. The concentric pointed archivolts,
  sixteen lobes of tracery, moulded verge and stepped buttresses use
  the same local face coordinates as their backing.
- [Joanina roof and portal photographs](https://research.unl.pt/ws/portalfiles/portal/108620889/464-Book_Manuscript-1888-1-10-20241219.pdf#page=65)
  and the Round 4 references informed the courtyard-facing hip. The old
  gable hid the red roof. A 0.94 m recess accommodates four tapered engaged
  shafts, capitals, layered entablature, shield, five smaller shields and
  crown. The roof crest stays at 18 m. The existing lateral bays, steps
  and cornices remain.

All sites retain the 135 and 360 m High switches, preset scaling and
hysteresis. Ornament, glazing, tile patterns and proportions are stylised.
The four-material cap is unchanged. No survey, registry, digest fixture
or tile changes. No browser, rebake or integration request.

#### Round 5 validation

- `w344-r5.test.js` covers deterministic construction, original vertical
  limits, signatures, backing faces, survey containment including the
  open court, preset budgets and fixed versus live tiers. The Round 4
  attachment check accounts for the deeper Joanina entrance. A 960 × 540
  software depth test using the original camera resolves 5687 roof pixels
  and checks the four shafts and crown. It uses isolated unlit geometry.
- The combined High geometry and material-name SHA-256 for the other 109
  sites stayed `c12a9bef9795301bb9663bd9d4f160c1d65935ce4d853c609f9212a61646994b`.
- `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w344-r5.json --fix --out test/landmarks-centro/w344-r5-checked.json`
  passed all six new poses with zero displacement. The checked copy was
  byte-identical and removed. The original Joanina camera remains unchanged.
- `node test/landmarks-centro/w344-angle.mjs --round-5` compared Museu de
  Leiria against e99bde5 using native ANGLE D3D11 on an RTX 5080, High
  at 1920 × 1080. The original 6619 triangles in 7 draws became 27345
  in 11. After 10 warm-up pairs, 100 alternating pairs of 16 frames gave
  p50/p95 of 0.04192/0.13940 ms before and 0.03923/0.14507 ms after.
  Paired delta p50/p95 was +0.00461/+0.09789 ms, within +0.2 ms p95.
  The simple shader isolates geometry. Scene lighting and full-scene
  performance still need the architect's captures.
- Centro and related registry and fidelity tests passed 232/232 in 64.362 s.
  Both isolated waterfront runs passed 7/7 in 129.841 and 161.518 s.
  Paired wall p50 ratios ranged from 0.954 to 1.033 and 0.970 to 1.038.
- One full run with `NODE_OPTIONS=--max-old-space-size=4096` and
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  completed in 2542.291 s, exit 1. Of 3412 tests, 3407 passed, 2 were
  skipped, 3 failed and 0 were cancelled. Ribeira das Naus and its enclosing
  waterfront test failed (paired wall p50 1.065 vs 1.055, CPU 1.055 vs
  1.020). Both isolated runs had passed (wall 1.003 and 1.038). Cabo Girão
  cliff preparation measured p95 161.11 ms against 55 ms and passed at
  16.20 ms on an isolated rerun. Neither timing test builds these landmarks.
  The cause of the timing variation remains unresolved.

### Round 6

Seven remaining landmarks were selected from the original audit, prioritising
the Costa Nova waterfront and prominent public buildings with simple older
façades. The ten cottages count as a single registry entry. Earlier unselected
entries include fortifications, infrastructure, sites already covered by
specialist passes and dispersed ensembles. Counts are visible geometry at
30, 200 and 500 m on High.

| Rank | Score | Site | Triangles near / mid / far | Draws |
| --- | --- | --- | --- | --- |
| 49 | 31.98 | Palheiros da Costa Nova | 15428 / 8708 / 5168 | 9 / 7 / 6 |
| 63 | 33.89 | Casino da Figueira da Foz | 3779 / 2831 / 2611 | 9 / 8 / 7 |
| 66 | 34.47 | Mosteiro de Celas | 13290 / 9538 / 4774 | 11 / 8 / 6 |
| 68 | 35.30 | Convento de São Francisco, Coimbra | 25872 / 16512 / 7616 | 11 / 8 / 6 |
| 76 | 36.54 | Sé de Viseu | 14052 / 10160 / 5460 | 12 / 9 / 6 |
| 77 | 36.58 | Museu de Aveiro / Santa Joana | 19335 / 13571 / 6279 | 11 / 8 / 6 |
| 83 | 38.17 | Santuário da Nazaré | 17405 / 12421 / 6521 | 12 / 9 / 6 |

#### References and decisions

- [Ílhavo visitor guide](https://www.visitilhavo.pt/cmilhavo2020/uploads/writer_file/document/11655/guia_subregional_ria_de_aveiro_2024.pdf#page=18)
  informed the Costa Nova cladding. Each surveyed house retains its stripe
  direction, colour, grade and roof peak. Painted boards subdivide the wall
  itself. Doors, surrounds and balcony rails follow each separate frontage.
- [FAUP exterior photograph 003](https://sigarra.up.pt/faup/pt/pub_geral.show_file?pi_doc_id=102306#page=96)
  informed the casino's glazed bays, dark rectangular fascia and contrasting
  framing. The sign uses simple relief lettering on a raised central section.
- [Visit Portugal](https://www.visitportugal.com/pt-pt/NR/exeres/164DDAAF-ED0B-4511-B52D-28F17FF0AA84)
  informed the paired shafts and capitals in the Celas cloister. The two
  entrance bays follow the oblique wall. The church and gazebo have separate
  polygonal roof facets based on their individual survey rings.
- [Coimbra municipal itinerary](https://www.cm-coimbra.pt/wp-content/uploads/2018/09/fundac%CC%A7a%CC%83o-da-nacionalidade_final0.pdf#page=1)
  informed the separation of the former church and convent. The church
  has a pediment, portal and upper lights. A long arcade, two upper window
  rows and the open court distinguish the adjoining ranges.
- [Visit Viseu photograph](https://visitviseu.pt/source/eh4vh2uo960oggcs4c.pdf#page=6)
  informed the west front, twin bell towers, clock, niches and pediment.
  The entrance follows the five western survey segments and the towers
  sit inside the broader end of the nave.
- [Aveiro municipality](https://www.cm-aveiro.pt/servicos/museu-de-aveiro-santa-joana)
  informed the cloister and convent treatment. Both surveyed courts remain
  open. The raised entrance screen follows the return behind the portal.
- [Nazaré municipality](https://www.cm-nazare.pt/visitar/onde-ir/monumentos-e-patrimonio/poi/santuario-de-nossa-senhora-da-nazare)
  informed the paired towers. The entrance, balcony, flanking arcades,
  clock faces and drum with a curved tiled cap follow the surveyed mass.

Architectural spacing, ornament and glazing are approximations. The
cloister openings are backed relief. Costa Nova and Celas share the two
detail batches across their respective parts. The existing 135 and 360 m
High switches, preset scaling and hysteresis remain. No registry, survey,
digest fixture or tile changes. No browser, rebake or integration request.

#### Round 6 validation

- `w344-r6.test.js` covers four quality presets, deterministic geometry,
  vertical limits, signature elements, wall attachment and fixed versus
  live distance tiers. Each triangle's vertices, centre and long-edge
  midpoints must fit one surveyed building, respecting court holes. Each
  cottage must have its own entrance. The combined High geometry and
  material-name SHA-256 for the other 109 sites stayed
  `a671c6fe9066f4a7bbd89d4f2f5d2da1a5dd0db31ac48755160d8f70a5eb1a45`.
- `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w344-r6.json --fix --out test/landmarks-centro/w344-r6-checked.json`
  passed all seven views with zero displacement. The checked copy was
  byte-identical and removed. An additional ray to the intended centre of
  each composition was clear.
- `node test/landmarks-centro/w344-angle.mjs --round-6` compared São Francisco
  against 680a412 on native ANGLE D3D11, RTX 5080, 1920 × 1080 High.
  The original 10470 triangles in 7 draws became 25872 in 11. After
  10 warm-up pairs, 100 alternating pairs of 16 frames gave p50/p95
  of 0.01686/0.01861 ms before and 0.02049/0.02225 ms after. Paired
  delta p50/p95 was +0.00349/+0.00697 ms, below +0.2 ms p95. This
  isolates geometry with a simple shader. Full-scene cost and appearance
  still need the architect's captures.
- After the interrupted run, a separate projection check found the right
  edge of the casino outside the frame. Moving the camera back 6 m and
  adjusting its aim restored the full frontage. Costa Nova, Celas and
  Santa Joana were also recentred. All seven High models now fit within
  ±0.84 normalised screen coordinates at 16:9 and a 67° vertical field
  of view. The centre rays and pose check passed again without corrections.
- The resumed ANGLE check on the unchanged São Francisco view measured
  p50/p95 of 0.02118/0.09249 ms before and 0.02361/0.13668 ms after.
  Paired delta p50/p95 was +0.00344/+0.06637 ms, within budget.
- After resuming, Centro and related registry and fidelity tests passed
  239/239 in 71.805 s. The first isolated waterfront run passed 7/7 in
  176.873 s. The second reported 5 passes and 2 failures in 193.060 s.
  Ribeira das Naus and its enclosing test failed with a paired wall p50
  ratio of 1.056 against 1.055 and CPU ratio 1.045 against 1.020. The
  first run gave 0.969 and 0.961 respectively. The waterfront benchmark
  builds terrain, roads and areas independently of Centro landmarks.
- One full run after resuming with `NODE_OPTIONS=--max-old-space-size=4096`
  and `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  completed in 2453.873 s, exit 0. Of 3466 tests, 3464 passed, 2 were
  skipped, 0 failed and 0 were cancelled. The isolated Ribeira das Naus
  failure did not recur in the full run. Its timing variation remains unexplained.

### Round 7

This pass covers six remaining public landmarks and building groups from
the original audit. Priorities were the mountain chalets, the coastal
lighthouse, the porcelain factory and three religious buildings on visitor
routes. Earlier remaining entries include linear features, fortifications
and specialist W265 and W288 subjects. The table gives visible High
geometry at 30, 200 and 500 m.

| Rank | Score | Site | Triangles near / mid / far | Draws |
| --- | --- | --- | --- | --- |
| 47 | 31.81 | Chalés das Penhas Douradas | 10597 / 6757 / 4237 | 9 / 7 / 6 |
| 70 | 35.71 | Fábrica da Vista Alegre | 17514 / 11650 / 7026 | 11 / 8 / 6 |
| 71 | 35.76 | Farol da Barra | 9645 / 8225 / 6137 | 14 / 10 / 7 |
| 75 | 36.30 | Mosteiro de Lorvão | 19717 / 14497 / 8439 | 12 / 9 / 6 |
| 85 | 38.80 | Mosteiro de Santa Cruz | 18201 / 13493 / 6797 | 12 / 9 / 6 |
| 89 | 40.16 | Igreja Matriz de Seia | 10049 / 7405 / 4049 | 12 / 9 / 6 |

#### References and decisions

- [Manteigas municipal plan, chalet survey](https://cm-manteigas.pt/wp-content/uploads/2025/09/Relatorio-da-Proposta-do-Plano.pdf#page=146)
  informed the timber posts and slatted veranda rails. Each chalet's
  entry follows its own surveyed wall. Gable trim samples the actual roof
  slope. Individual legacy ridge heights include the original fascia.
  The granite shelter tapers within its four corners.
- [Ílhavo industrial tourism guide](https://www.visitilhavo.pt/cmilhavo2020/uploads/writer_file/document/11146/tc_roteiros25_turismoindustrial_web.pdf#page=19)
  informed the distinction between museum and industrial ranges. Two
  tapered stacks with projecting collars now rise through the museum
  roof. The shop, factory window bands and theatre entrance follow their
  own façades, including the short return beside the theatre portal.
- [Gafanha da Nazaré anniversary leaflet](https://jf-gafanhadanazare.pt/wp-content/uploads/2019/02/Folheto-Farol-alterado2019.pdf#page=2)
  informed the contrasting lighthouse courses, lantern and gallery.
  The shaft narrows continuously. The small windows intersect its taper
  and the guard rails share a radius with their posts.
- [Lorvão inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70694)
  and [Visit Portugal](https://www.visitportugal.com/pt-pt/node/136190)
  informed the entrance arch, cloister and bell tower treatment. The old
  rectangular church crossed open ground outside the mapped wings.
  The raised entrance and paired belfries now sit on the south range
  without covering the surveyed courtyard. Their placement is inferred.
- [Santa Cruz, Coimbra](https://www.visitportugal.com/pt-pt/NR/exeres/307DCE89-EA18-4449-AFB6-B09E597FE6E1)
  informed the portal and cloister. Layered archivolts, niches, a lobed
  upper window, stepped side piers and pinnacles frame the west front.
- [Visit Seia](https://visitseia.pt/igrejas/igreja-matriz-de-seia/)
  informed the single nave and twin front towers. The stepped survey
  separates their bases from the projecting central entrance. The clocks
  and belfry relief remain within the tower faces.

Ornament spacing and materials are approximations. The existing High
distance switches at 135 and 360 m retain quality scaling and hysteresis.
No changes to registry, surveys, digest fixtures or tiles. No browser,
rebake or integration request.

#### Round 7 validation

- `w344-r7.test.js` covers deterministic construction at four presets,
  vertical limits, individual chalet crests, signatures, backing faces,
  tower radii, fixed and live tiers. Each triangle's vertices, centre and
  long-edge midpoints must fit one survey, excluding court holes. The
  combined High geometry and material-name SHA-256 of the other 110 sites
  stayed `7386f0e4bb9ac7b779695677a2a340e9555c4e847de3cb4f001c9357e6a4da0e`.
- `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w344-r7.json --fix --out test/landmarks-centro/w344-r7-checked.json`
  passed all six poses with zero displacement. The checked copy was
  byte-identical and removed. The 16:9 projection at 67° vertical field
  of view fits the intended subjects within ±0.82 normalised coordinates.
  The Penhas Douradas camera explicitly targets the main veranda chalet.
  The other houses are dispersed over hundreds of metres.
- Native ANGLE D3D11 on an RTX 5080, 1920 × 1080 High, compares the
  original builders at d885414 with the current geometry. The harness
  uses 10 warm-up pairs then 100 alternating pairs of 16 frames. Lorvão
  initially exceeded the paired budget at +0.36229 ms. Simplified rear
  tower faces and shared sills reduced it from 27061 to 19717 triangles.
  Vista Alegre became the busiest model at 20946 triangles in 11 draws
  versus 19922 in 7 before. During package testing, paired p95 was
  +0.85924 ms for Vista Alegre and +1.00656 ms for Lorvão. Both exceeded
  +0.2 ms. The corresponding baseline p95 values were 1.52394 and
  2.05834 ms. This geometry benchmark uses a simple shader. Full-scene
  cost and visual acceptance still require the architect's captures.
- Three sequential post-suite paired p95 runs gave +0.45976, +1.52864
  and +2.15401 ms for Vista Alegre and +0.09236, +0.07811 and +0.82235 ms
  for Lorvão. Simplifying service windows retained the public façade
  and cut Vista Alegre to 17514 triangles. The final sequential run of
  `node test/landmarks-centro/w344-angle.mjs --round-7` gave +0.09013 ms
  with `--control` (identical original geometry), +0.08727 ms for Vista
  Alegre and +0.09184 ms with `--lorvao`. Both passed this run. Earlier
  variability precludes a reliable claim under contention.
- Centro and registry/fidelity checks passed 245/245 after the final
  window change (159.184 s). The full serial suite ran once before
  that adjustment (5003.074 s, 3525 passed, 6 failed, 2 skipped).
  Ribeira timing and its enclosing waterfront test failed despite two
  earlier standalone passes (7/7 each). Belém lamp selection passed
  separately. Cabo Girão cliff p95 exceeded 55 ms both times (59.15
  and 76.58 ms). Both QA launch fixtures failed again in isolation
  while checking Windows UserDataDir policy. No changes were made to
  those suites or their thresholds.

### Round 8

#### Capture corrections

- [Misericórdia, Viseu](https://visitviseu.pt/detalhe-geral.php?elemento=53&tipo=roteiros).
  The wall already used the shared off-white finish. Thirteen raised
  limewash fields now use a model-local pure white behind the granite
  surrounds, cornices and pilasters, including the belfry faces.
- [Casino entrance](https://commons.wikimedia.org/wiki/File:Casino-Figueira-2.JPG)
  and [night exterior](https://www.centerofportugal.com/entity/casino-figueira).
  Retained reflective glazing at the lobby and low return windows. The
  opaque wings have an undulating screen. The raised two-colour CASINO
  FIGUEIRA sign and red rules share the façade frame. Pale screen slats
  approximate the lit metal finish within the four-material allowance.
- [Costa Nova](https://www.visitilhavo.pt/cmilhavo2020/uploads/writer_file/document/11649/brochura_ria_de_aveiro.pdf#page=22).
  All ten houses use vertical coloured boards alternating with white.
  Increased the widths and saturation of the four house colours.

#### Next visitor-facing buildings

Selected the next older Wave 4 buildings on visitor routes with generic
or misaligned façades. Lower scores also include landscape, engineering
and newer surveyed models such as the W288 towers. Ranks and scores
below use the frozen original audit. Counts include all visible High
geometry for near, medium and far views.

| Rank | Score | Site | Triangles | Draws |
|---:|---:|---|---:|---:|
| 54 | 32.41 | Arco e Torre de Almedina | 3378 / 2082 / 1446 | 11 / 9 / 6 |
| 55 | 32.57 | Castelo de Porto de Mós | 11202 / 7758 / 3922 | 11 / 9 / 6 |
| 93 | 40.93 | São João Baptista, Tomar | 12844 / 10808 / 7570 | 22 / 17 / 11 |
| 96 | 41.09 | Hospital Termal, Caldas da Rainha | 14390 / 9874 / 4994 | 12 / 9 / 6 |
| 103 | 43.22 | Capela da Vista Alegre | 8094 / 5982 / 3258 | 11 / 9 / 6 |
| 107 | 45.12 | Sé Nova de Coimbra | 16360 / 12112 / 7122 | 14 / 11 / 8 |

- [Almedina street inventory](https://www.cm-coimbra.pt/wp-content/uploads/2008/05/coimbra.old_joomlatools-files_docman-files_rua_arco_de_almedina.pdf#page=11)
  and [gate photograph](https://www.enkiri.com/europe/portugal/centro/coimbra19105_f.html).
  Both passages remain open. Transverse slices follow the two surveyed
  ends at each arch sample. The tower has a shield, framed upper windows,
  a cornice and a pitched tile roof inside the original vertical limits.
- [Porto de Mós](https://www.visitportugal.com/pt-pt/content/castelo-de-porto-de-mos)
  and [gallery](https://andarilho.pt/2020/02/03/o-pitoresco-castelo-de-porto-de-mos/).
  The pointed loggia and layered entrance share the long bay between
  towers. Green caps follow the actual tower polygons. Narrow lights and
  corbelled cornices distinguish the other elevations.
- [Tomar](https://www.visitportugal.com/pt-pt/node/134525).
  Five portal orders, tracery and pilasters follow the church frontage.
  Its offset roof ridge aligns with the portal. The clock moves onto the
  shaft below the retained open octagon. Lintel beams join consecutive
  drum corners. The clock position is a modelling compromise.
- [Thermal complex](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=4032391),
  [hospital façade](https://rainha.com/property/2015/06/hospital_termal_das_caldas_da.shtml)
  and [Pópulo](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70287).
  Ochre plaster, a central pediment, a balcony and three window levels
  follow the segmented frontage. The church portal occupies the exposed
  end and the bell tower intersects its roof. The shared wall has no bays.
- [Vista Alegre Chapel](https://www.centerofportugal.com/poi/vista-alegre-chapel).
  The central shrine, arched entrance, balcony and pediments fit the
  stepped front. Each flanking tower has its own cap and belfry.
- [Sé Nova](https://www.visitportugal.com/pt-pt/content/se-nova-de-coimbra).
  A three-door Jesuit front with niches and paired pilasters rises to a
  narrower pediment. The raised nave, dome and belfries fit between the
  college courts. All four openings remain clear.

Tower and portal offsets, ornament spacing and finishes are estimated.
No survey, registry, digest fixture, night controller or tile changes.
No browser, rebake or commit.

#### Round 8 validation

- `w344-r8.test.js` covers four quality presets, repeatable geometry,
  original vertical bounds, signature openings, backing planes and live
  versus fixed tiers. Triangle vertices, centres and longer edge midpoints
  must share a surveyed polygon excluding holes. The capture regressions
  check white relief, casino glazing height and signage, board direction
  and colour. Centro plus registry and fidelity tests passed 252/252
  (109.102 s) after optimisation.
- `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w344-r8.json --fix --out test/landmarks-centro/w344-r8-checked.json`
  adjusted Almedina to clear an obstruction. Lowered its aim to include
  the outer gate. The final six poses passed with no movement and the
  separate output was byte-identical and removed. Maximum absolute
  projected coordinate at 16:9 and 67° vertical FOV was 0.804.
- `node test/landmarks-centro/w344-angle.mjs --round-8` compares High
  geometry against 9df454e on native ANGLE D3D11 (RTX 5080, 1920 × 1080).
  Caldas initially measured +0.24863 ms paired p95. Removing shared wall
  windows and simplifying service openings cut 20402 triangles to 14390.
  Sé Nova initially measured +0.39679 ms. Simplifying rear college bays
  cut 19168 triangles to 16360 versus 32592 before this round. Final
  paired p95 was +0.11636 ms at Sé Nova and +0.08415 ms with `--caldas`.
  Both passed +0.2 ms. The identical-stream `--control` gave +0.06314 ms.
  This simple-shader test does not measure the entire scene. Visual
  acceptance awaits the architect's captures.
- Both isolated v7 waterfront runs passed 5/7. The first failed Ribeira
  (paired wall/CPU ratios 1.063/1.057, 226.984 s total), the second
  Cais do Sodré (1.065/1.027, 241.071 s total). Each also failed its
  parent test. The full serial suite ran once (2906.367 s, exit 1).
  Of 3589 tests, 3584 passed, 3 failed, 2 skipped and none cancelled.
  Ribeira (1.098/1.100), Cais do Sodré (1.059/1.092) and the enclosing
  waterfront test failed. The limits are 1.055 wall and 1.020 CPU.
  No changes to waterfront code or thresholds.

### Round 9

Selected six untreated visitor landmarks with box-built towers, projecting
trim or generic church fronts. Four castles rank between 9 and 51 in the
original audit. The palace shares the Ourém skyline. At Sé Velha the two
street portals and the cloister are prominent at walking distance.
Newer surveyed towers, infrastructure and sites without closed building
plans were lower priorities. The rank and score are from the frozen audit.
The remaining columns show High near / middle / far geometry.

| Rank | Score | Site | Triangles | Draws |
|---:|---:|---|---:|---:|
| 9 | 19.04 | Castelo de Ourém | 4716 / 3900 / 2440 | 10 / 8 / 5 |
| 20 | 25.01 | Castelo Novo | 5972 / 5012 / 3248 | 10 / 8 / 5 |
| 34 | 28.14 | Castelo de Pombal | 9991 / 8695 / 5391 | 10 / 8 / 5 |
| 51 | 32.22 | Castelo do Sabugal | 12904 / 11464 / 7888 | 10 / 8 / 5 |
| 81 | 37.33 | Paço dos Condes de Ourém | 10633 / 7725 / 3997 | 12 / 9 / 7 |
| 100 | 41.81 | Sé Velha de Coimbra | 13672 / 11440 / 6270 | 12 / 9 / 6 |

#### References and decisions

- [Ourém inventory and photographs](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69874).
  The triangular enclosure keeps three open tower cores. Each tower
  receives its own windows, coping and parapet. The layered arch faces
  the long side of the southernmost tower.
- [Castelo Novo village guide](https://aldeiashistoricasdeportugal.com/wp-content/uploads/2020/12/Guia_Rede_Percursos_Cicloturisticos_2020_AFDIGITAL_v5_compressed_MQ.pdf#page=15)
  and [clock tower photograph](https://gloriaishizaka.blogspot.com/2010/12/portugal-castelo-novo-uma-das-aldeias.html).
  The clock, arched bell recesses, corner pilasters and cap follow the
  quadrangular survey. The lower enclosure now runs inward from its
  surveyed boundary. Its coping follows the individual ground samples.
- [Pombal municipal cultural guide](https://cultura.cm-pombal.pt/wp-content/uploads/2021/03/Directorio-Acessibilidade-Em-Espacos-Culturais-e-Artisticos.pdf#page=50).
  The inner tower has a raised doorway, bracketed threshold and a lobed
  mullioned window. The window is a stylised reference to the Manueline
  work at this site. Its exact position is inferred. Merlons on thin
  walls have shallower bases than those on the towers.
- [Sabugal municipal illustration and description](https://www.cm-sabugal.pt/wp-content/uploads/2026/11/BOLETIM_SET-2026_3web.pdf#page=32).
  The pentagonal tower has paired upper lights, a corbel course and
  pointed merlons. The lower entrance uses concentric pointed arches.
  Roof strips follow the enclosure and its three separate voids.
- [Ourém palace description](https://www.visitportugal.com/pt-pt/content/castelo-de-our%C3%A9m)
  and [heritage survey](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69874).
  Split red brick corbels and pale stone bands replace the solid frieze
  crossing the open centre. The paired windows follow the long wall and
  each tiled cap follows its own surveyed tower outline.
- [Sé Velha](https://www.visitportugal.com/pt-pt/content/se-velha-coimbra)
  and [west elevation photograph](https://chavesandaround.wordpress.com/2021/05/08/se-velha-de-coimbra/).
  The recessed west front has five portal orders and a second arched
  opening. A separate Renaissance composition marks the Porta Especiosa.
  Two parapets meet the nave eaves. The crossing rises from the roof and
  the cloister arcades are inset into the four courtyard walls.

Dimensions of secondary ornaments and interior setbacks are estimates.
Window and tower detailing uses the existing 135 / 360 m High switches,
including quality scaling and hysteresis. No changes to surveys, registry,
lighting, tiles or digest fixtures. No browser, tile rebake or commit.

#### Round 9 validation

- `w344-r9.test.js` covers deterministic construction at four qualities,
  survey immutability, original model extrema, permanent openings, trim
  attachment, fixed and live tiers. Each triangle's vertices, centre and
  longer edge midpoints must fit the same surveyed polygon excluding
  holes. At Ourém castle, Pombal, Sabugal and Sé Velha, the test also
  projects each topmost merlon cap onto the supporting coping triangles.
  Centro plus registry and fidelity checks passed 258/258 (309.181 s).
- `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w344-r9.json --fix --out test/landmarks-centro/w344-r9-checked.json`
  passed all six poses without displacement. The separate output was
  byte-identical and removed. The largest absolute projected coordinate
  at 16:9 and 67° vertical FOV was 0.634.
- Native ANGLE D3D11 on an RTX 5080, 1920 × 1080 High. Run
  `node test/landmarks-centro/w344-angle.mjs --round-9` for Sé Velha,
  add `--sabugal` for the second busiest site or `--control` for identical
  original streams. Baseline builders come from 7c13c34. First paired
  p95 values were +0.69429 ms control, +1.05069 ms Sé Velha and +0.40933
  ms Sabugal. A continuous silhouette for repeated lights reduced High
  geometry from 16102 to 13672 and from 14470 to 12904 respectively.
  The second run gave +0.54792, +1.24882 and +0.38695 ms respectively.
  Both runs exceeded +0.2 ms even with identical inputs. The harness
  measures geometry with a simple shader. Full-scene cost and appearance
  remain subject to the architect's captures.
- Isolated v7 waterfront terrain runs gave 4/7 (336.889 s) then 7/7
  (347.598 s). Ribeira das Naus and Aveiro exceeded both thresholds
  on the first attempt, also failing the parent test.
- Full serial suite run once with a 4096 MiB heap (6780.156 s, exit 1).
  Of 3658 tests, 3645 passed, 11 failed, 2 skipped, none cancelled.
  Failures outside Centro were the Funchal Sé and Avenida Arriaga
  reference buffers, two GLES PowerShell timeouts, Ribeira, Cais do
  Sodré, Aveiro and the enclosing waterfront test, Cabo Girão cliff
  preparation (165.21 ms), the unresponsive simulated browser fixture
  and dense tile decode (74.004 ms). No external fixtures were changed.
- Post-suite paired p95 deltas in ms, using the same build and limit.

| Run | Identical control | Sé Velha | Sabugal |
|---|---:|---:|---:|
| After full suite | 0.06884 | 0.75751 | 0.05409 |
| Repeat 1 | 1.53509 | 0.24743 | 1.58665 |
| Repeat 2 | 0.08746 | 0.06178 | 0.03576 |
| Repeat 3 | 2.19566 | 0.09129 | 0.82453 |

Only repeat 2 passed all three measurements together. The variability
of the identical-stream control prevents reliable certification of the
+0.2 ms budget on this machine under the observed load.

### Round 10

The brief repeated the Round 9 filename and section label. The original
Round 9 poses and results remain intact. This round uses the matching
`polish-w344-r10.json` and `w344-r10` tests.

#### Priority capture fixes

- [Costa Nova, Ílhavo tourism guide](https://www.visitilhavo.pt/cmilhavo2020/uploads/writer_file/document/11649/brochura_ria_de_aveiro.pdf#page=22).
  All ten timber fronts now have one colour plus white in alternating
  vertical boards, nominal width 1.11 m. The same paint phase continues
  through the gable up to the roof planes. Removed the full-width
  balconies, pilasters and extra windows. Kept a door and two small
  windows with independent sash and surround tiers.
- `w344-r10-captures.test.js` rasterises High geometry headlessly with
  perspective and a depth buffer, looking squarely at each surveyed
  frontage from 50 m at 1920 × 1080 and 67° vertical FOV. The mask
  spans the surveyed width and a depth interval of 49–51 m. It includes
  the gable, recess, plinth and trim and excludes sky and roof slopes.
  Of 126982 visible façade pixels, 110584 (87.09%) were painted boards,
  including 62764 saturated colour pixels (49.43% of all façade pixels).
  Every house exceeded 80% boards and 34% saturated colour. This measures
  material coverage before lighting and post-processing.
- [Casino Figueira entrance photograph](https://commons.wikimedia.org/wiki/File:Casino-Figueira-2.JPG),
  [Lusa report on the replacement of the glass cladding](https://www.rtp.pt/noticias/pais/casino-altera-todas-as-fachadas-do-edificio-obra-devera-estar-concluida-em-abril-administracao_n506902)
  and [contemporary street view](https://www.portugaldenorteasul.pt/12151/as-15-melhores-coisas-para-fazer-na-figueira-na-foz).
  The sources show a remodelled contemporary frontage. The survey
  contains a single polygon. No separate annex was inferred. Removed
  the dark backing, wave relief and stacked lobby glass. Pale reflective
  panels with shallow vertical edges and fine joints approximate daylight
  reflections. Glazing is confined to the ground floor. The two-colour
  sign stays on the raised centre. The test checks the light screen
  and glass height.

#### Next visitor-facing models

Ranks and scores use the frozen audit. Chose two basic castles and four
prominent Coimbra sites with older generic façades. Counts are High
near / middle / far geometry, using the existing 135 and 360 m switches.

| Rank | Score | Site | Triangles | Draws |
|---:|---:|---|---:|---:|
| 19 | 24.80 | Castelo de Torres Novas | 7822 / 7126 / 4986 | 10 / 8 / 5 |
| 46 | 31.53 | Castelo da Lousã | 3201 / 2901 / 2029 | 10 / 8 / 5 |
| 48 | 31.93 | Museu Nacional de Machado de Castro | 14051 / 9899 / 6501 | 11 / 9 / 6 |
| 60 | 33.37 | Portugal dos Pequenitos | 9326 / 6978 / 5122 | 11 / 8 / 6 |
| 92 | 40.60 | Paço das Escolas | 18531 / 13519 / 8117 | 12 / 9 / 6 |
| 102 | 42.35 | Mosteiro de Santa Clara-a-Nova | 20583 / 14759 / 10175 | 12 / 9 / 6 |

- [Torres Novas municipal guide](https://cm-torresnovas.pt/images/documents/BoletinsEPublicacoes/outras/Guia_Digital_2016.pdf#page=6).
  The curtain follows the outer survey between the mapped towers.
  Merlon feet interpolate the local wall grade. The gatehouse carries
  a pointed portal, framed lights and corner piers.
- [Lousã municipal inventory](https://cm-lousa.pt/locais/castelo-de-arouce/).
  The tight granite circuit receives a recessed entrance and selective
  coping blocks. A bracketed upper doorway, paired lights and a cornice
  articulate the keep.
- [Machado de Castro museum](https://culturaportugal.gov.pt/pt/conhecer/local/mmp-locais/museu-nacional-machado-de-castro/)
  and [loggia](https://coimbraunlocked.com/pt/restaurant/loggia/).
  Seven arches follow the long surveyed gallery face. Tiled wings,
  modern window bands, church portal and belfry share the existing
  two-part plinth. The camera faces the gallery.
- [Portugal dos Pequenitos history](https://portugaldospequenitos.pt/historia/).
  Small houses, palaces, churches and tower use distinct opening scales.
  Each entry follows a long edge of its own building. The camera frames
  the miniature church and adjacent palaces in the dispersed park.
- [University of Coimbra, Paço das Escolas](https://alta-sofia.dei.uc.pt/).
  Arcades, pilasters and a central pediment follow the breaks along the
  Via Latina. The chapel portal faces the courtyard. The east range
  keeps its own pitched roof.
- [Santa Clara-a-Nova inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70695).
  The church has a layered lateral portal, niches, twin belfries and
  framed windows. The lower convent excludes the overlapping church
  body so that its front cannot obscure the portal. The court remains
  open.

Secondary bay spacing, some entrance orientations and tower offsets
are inferred. No surveyed plans, registry heights, digest fixtures,
lighting controllers or tiles changed. No browser, rebake or commit.

#### Round 10 validation

- All six deterministic geometry tests check four quality presets,
  survey immutability, original vertical limits, portal signatures,
  backing edges and live versus fixed tiers. Triangle vertices, centres
  and longer edge midpoints must fit the same polygon excluding holes.
  Centro, registry and fidelity checks passed 266/266 (169.151 s).
- `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w344-r10.json --fix --out test/landmarks-centro/w344-r10-checked.json`
  passed all six final poses with zero displacement. The checked copy
  was byte-identical and removed. The first Paço view excluded the far
  end of the east range from the benchmark projection. Moving it back
  allowed both original and revised streams to project in front of it.
- Native ANGLE D3D11 on RTX 5080, High at 1920 × 1080, baseline builders
  from 3454675. Run `node test/landmarks-centro/w344-angle.mjs --round-10`
  for Santa Clara, adding `--schools` for Paço or `--control` for identical
  original geometry. Initial paired p95 was +0.05871 ms for Santa Clara
  and +0.67854 ms for Paço after the camera adjustment. Simplifying the
  repeated arcade openings cut Paço to 18531 triangles from 19341.
  After the convent overlap correction the final series measured
  +0.02005 ms control, +0.08816 ms Santa Clara and +0.04979 ms Paço.
  Both models passed the +0.2 ms limit. The benchmark uses a simple
  shader. Full-scene cost and appearance await the architect's captures.
- Both isolated v7 waterfront terrain runs gave 4/7 (211.843 s and
  177.252 s). Ribeira and Cais do Sodré exceeded the timing thresholds,
  failing the parent test too. The full serial suite ran once with a
  4096 MiB heap (4694.821 s, exit 1). Of 3733 tests, 3725 passed,
  6 failed, 2 skipped, none cancelled. The waterfront failures repeated
  (paired wall/CPU ratios 1.213/1.122 and 1.130/1.099 respectively).
  The remaining three failures, a Guimarães eaves assertion and two
  GLES PowerShell timeouts, all passed on a targeted serial rerun (3/3).
  No external thresholds or fixtures were changed.

### Round 11

The Round 9 heading and camera file were already in use. This pass keeps
those captures reproducible and adds [six new views](../../../tools/qa/cameras/polish-w344-r11.json).
The next visible older buildings and tourist sites in the frozen ranking
exclude the previous ten passes. Point-only objects without a building
envelope and linear infrastructure were lower priorities.

| Rank | Score | Reference and treatment | High triangles near / mid / far |
| ---: | ---: | --- | ---: |
| 18 | 24.23 | [Estádio Cidade de Coimbra](https://gtbi.net/wp-content/uploads/2021/01/bentley-seminario-web-modelacao3d%28PT%29.PDF#page=12) · glass bays, stepped bowl, contrasting canopy ribs and braces, track and pitch markings | 6375 / 6243 / 5883 |
| 33 | 27.70 | [Serra da Estrela](https://docs.tsr.sobrenet.pt/andardemoto/revista-mensal/2021/202109/Suplemento_mensal_ANDAR_DE_MOTO_40_setembro_2021.pdf?v=2#page=107) · ochre faceted radomes with recessed drums, white belts and stepped summit marker | 2824 / 2368 / 1912 |
| 40 | 30.06 | [Farol da Berlenga](https://www.amn.pt/DF/Paginas/FaroldaBerlenga.aspx) · white square shaft with corner piers, red lantern, gallery and shuttered quarters | 6940 / 4828 / 2572 |
| 45 | 31.47 | [Monsanto, Torre do Lucano](https://aldeiashistoricasdeportugal.com/local/torre-do-lucano-ou-do-relogio/) · clock faces, bell openings and light rooster silhouette, granite houses, boulder and tile roofs | 12675 / 9435 / 5463 |
| 62 | 33.86 | [Praça da Fruta](https://www.caldasdarainha.pt/patrimonio/praca-da-fruta/) · striped canvas, posts through the counters and produce trays following the grade | 14208 / 10752 / 9600 |
| 111 | 47.04 | [Mosteiro de Alcobaça](https://www.visitportugal.com/en/content/mosteiro-de-alcobaca) · pointed portal, rose window, twin belfries, two-storey wings, open courts and kitchen stack | 22482 / 18002 / 14280 |

The drawings interpret the references at map scale. Survey coordinates,
datums and height limits are unchanged. The stadium plan includes the
playing field inside its outer ring. The point-mapped lighthouse uses
the original 7.7 m square plinth. The summit uses the 1993 m datum.
The two High cutovers are 135 and 360 m. Repeated openings and crates
were simplified to meet Low limits. The stadium shares a blue glass
finish with the seating and the summit shares dark trim with the windows
to stay within four materials.

#### Round 11 validation

- All six absolute-altitude cameras passed pose-check after an 18 m
  correction at Praça da Fruta. The checked output went to a separate
  temporary file. No browser, tile rebuild or digest fixture changes.
- Six dedicated tests compare repeated geometry digests at all four
  qualities, check local extrema and footprint containment at vertices,
  triangle centres and longer edge midpoints, and compare live and fixed
  High tiers at 30, 200 and 500 m.
- Centro and integration checks passed 272/272 in 393.103 s after the
  palette correction (initially 270/272). Both isolated v7 waterfront
  runs failed, with 3/7 and 2/7 passing. Ribeira das Naus and Cais do
  Sodré missed timing in both, Aveiro in the first, Ribeira and Gaia
  in the second.
- One full serial run with a 4096 MiB heap took 7511.948 s, exit 1.
  Of 3798 tests, 3781 passed, 15 failed, two skipped and none cancelled.
  All five waterfront timings and the parent failed. Of the nine other
  failures, the four GLES PowerShell timeouts, Regaleira, Cabo Girão and
  two fake launch tests passed on a targeted serial rerun. Island fields
  still failed at Pasture L1 (17.21 ms median, 32.03 ms p90).
- Browser-free High ANGLE on RTX 5080, D3D11, against c4ae0b1.
  Paired p95 deltas in ms, using the same simplified shader throughout.
  Alcobaça was the busiest by triangle count (52124 to 22482). The
  stadium was also measured because it gained triangles (3652 to 6375).

| Series | Identical control | Alcobaça | Coimbra stadium |
| --- | ---: | ---: | ---: |
| Initial palettes, concurrent tests | +0.05714 | +2.00558 | +0.95836 |
| Revised palettes | +1.73066 | +1.10096 | +0.17008 |
| After full suite | +0.63675 | +0.07867 | +0.53964 |
| After targeted checks | +0.45431 | +0.04995 | +0.33062 |
| Final isolated repeat | +0.05822 | +0.05805 | +0.00524 |

Only the last series passed the +0.2 ms limit across all three runs.
The control also exceeded the budget in three series. Full-scene cost
and visual review at 50–200 m remain for the architect's captures.

### Round 12

The repeated Round 9 label and path already contain reviewed work. This
pass retains those files and uses [eight Round 12 poses](../../../tools/qa/cameras/polish-w344-r12.json)
with absolute eye and target heights.

#### Priority review of Round 8 captures

The working tree already included the Round 10 replacements. Verified
these first and retained the models. At 50 m the ten Costa Nova fronts
had 110584 / 126982 visible pixels on striped boards (87.09%), including
62764 saturated pixels (49.43% of all facade pixels). Each front cleared
80% boards and 34% colour. The CPU depth test includes openings and
trim, before lighting, at 1920 × 1080 with a 67 degree vertical field.
The single Casino Figueira polygon has the contemporary entrance with
a light screen, red and white lettering and glazing below 4.2 m.
See the [entrance photograph](https://commons.wikimedia.org/wiki/File:Casino-Figueira-2.JPG),
[Lusa report on the cladding replacement](https://www.rtp.pt/noticias/pais/casino-altera-todas-as-fachadas-do-edificio-obra-devera-estar-concluida-em-abril-administracao_n506902)
and [local tourism listing](https://visitfigueiradafoz.com/visitar/casino-da-figueira/).
There is no surveyed separate annex or evidence for reinstating an
earlier street front.

#### Dedicated additions in W341 order

All eight OSM building names, way IDs and Wikidata IDs matched the
local features-v2 and features-v4 extracts. Each source ring in
`w344-r12-data.js` uses east and south offsets in metres, rounded to
1 mm about the supplied W341 anchor. Each record claims just its own
way. Ground values come from the decoded v10 terrain. The bases reach
below the low side of the perimeter, sampled at 20 intervals per edge.
The raised entrance thresholds in Belmonte, Viseu and Seiça have a
separate test against the street grade.

None of the eight ways has an OSM height tag. Ródão uses the published
approximate 16 m tower height. The other seven heights are provisional
exterior estimates from the surveyed spans and architectural proportions,
pending measured elevations. A [travel account](https://www.nit.pt/fora-de-casa/na-cidade/fiz-uma-escapadinha-romantica-em-obidos-e-quero-casar-me-la)
mentions a 30 m interior ceiling in Óbidos. I could not corroborate that
figure with an architectural section. The 22 m exterior estimate needs
particular review.

| Source and interpretation | Height above anchor (m) | High triangles near / mid / far |
| --- | ---: | ---: |
| [Museu Nacional Ferroviário](https://www.fmnf.pt/pt/visita/planear-visita/museu-nacional-ferroviario/) · the [former provisions warehouse](https://www.municipiosefreguesias.pt/ponto-de-interesse/27419/estacao-ferroviaria-do-entroncamento) has a central public entrance, long parapet and attached rear hall. The separate railway sheds remain outside this claim. | 7.6 | 6777 / 4293 / 2037 |
| [Senhor Jesus da Pedra](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=14696121) · mirrored openings and a raised hexagonal roof above the [unfinished towers](https://www.e-cultura.pt/patrimonio_item/7515) | 22 | 9439 / 7927 / 4123 |
| [Senhor Jesus dos Milagres](https://milagres.pt/csantuario/) · five arches with a wider central opening, high pediment and two pinnacled belfries | 32 | 14865 / 10561 / 6359 |
| [Mercado Municipal de Santarém](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71710) · shop openings, stepped ceramic panels and central tiled entrance. The tile fields are stylised. | 11 | 4794 / 3654 / 2514 |
| [Castelo de Ródão](https://www.altotejo.org/acafa/docsn10/09_CasteloRodao_Acafa10.pdf#page=4) · schist walls, granite corners, raised pointed doorway and low south opening | 16 | 4022 / 2438 / 594 |
| [Sinagoga Bet Eliahu](https://www.cm-belmonte.pt/wp-content/uploads/2023/03/Relatorio.delimitacao.da_.ARU_.e.ORU_.pdf#page=65) · red doors with candelabra, white render and star detail | 10.5 | 1306 / 850 / 506 |
| [Teatro Viriato](https://www.teatroviriato.com/contents/pagecollapseitem/relact-contas-2010.pdf#page=2) · three tall framed arches, cornice and two rows of five openings on the return | 15 | 5966 / 3854 / 2086 |
| [Santa Maria de Seiça](https://www.municipiosefreguesias.pt/ponto-de-interesse/3328/mosteiro-de-seica) · west portal, choir window and paired towers. The open court in the northern range is inferred. | 28 | 10276 / 6904 / 4076 |

#### Legacy buildings

The next eligible polygon buildings in the frozen ranking exclude
point-only sites, linear works, recent dedicated surveys and earlier
passes. The existing linear ramparts and standalone gate and pillory
remain unchanged. All new detailing is checked separately against its
own building polygon. High still drops fine elements at 135 m and
surrounds at 360 m.

| Rank / score | Reference and treatment | High triangles near / mid / far |
| --- | --- | ---: |
| 37 / 28.53 | [Jardim Botânico de Coimbra](https://www.cm-coimbra.pt/wp-content/uploads/2012/01/Regulamento_UNESCO.pdf#page=19) · three glazed sections, raised centre, iron frames and pitched roof ribs | 5278 / 4390 / 3502 |
| 82 / 37.97 | [Castelo Rodrigo](https://www.cm-fcr.pt/wp-content/uploads/2022/01/DOC_ORU_CAstelo-Rodrigo.pdf#page=78) · open palace ruin, portal, crenellated towers, church and belfry | 13159 / 10891 / 7585 |
| 87 / 39.46 | [São Miguel, Penela](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73972) · portal orders, pediment, flanking lights and roof | 10161 / 9041 / 7531 |
| 90 / 40.25 | [Santa Maria do Castelo, Torres Vedras](https://paroquia-torresvedras.pt/inicio/index.php/paroquia-menu/igreja-de-santa-maria-do-castelo.html) · round portal, recessed lights and separate bell openings | 12270 / 10938 / 8588 |
| 91 / 40.40 | [Abrantes](https://templarportugal.com/pt/conhecer/monumentos-complementares/igreja-de-santa-maria-do-castelo/) · pointed church door and oculus, belfry and crenellated keep | 19298 / 15266 / 11924 |
| 98 / 41.12 | [Linhares da Beira](https://www.cm-celoricodabeira.pt/conhecer-celorico-da-beira/historia/o-castelo-de-linhares-da-beira/) · elevated doorway, corbels, merlons and a four-sided roof | 7276 / 5932 / 5252 |

#### Integration requests

The registry and engine now resolve the eight exact IDs. The architect
can refresh the generic v10 building tags and national placement controls
during integration. The following owner cells were decoded locally.

| OSM way | Zone / L0 x / y |
| ---: | --- |
| 125671393 | 0/-58/-45 |
| 298272106 | 0/-172/-65 |
| 642671170 | 0/-111/26 |
| 258790390 | 0/-94/-94 |
| 258616343 | 0/74/-5 |
| 807104515 | 0/130/150 |
| 290965897 | 0/37/215 |
| 321565901 | 0/-109/82 |

#### Round 12 validation

- All 254 Centro tests passed in 182.541 s in the final serial run.
  This includes four quality levels, repeat geometry digests, triangle
  samples and vertex containment, unchanged legacy height limits and
  matching live and fixed High visibility at 30, 200 and 500 m.
  The combined v2 audit checked 2496 vertices with a maximum error
  of 0.72 cm. No digest fixtures changed.
- All eight poses passed after the 11 m Belmonte correction. The second
  pose-check output used a different file and matched the input byte for
  byte. The temporary survey and pose outputs were removed.
- No browser, tile rebuild, full suite, waterfront or dense benchmark.
  The architect owns ANGLE High p95 timing and the visual comparisons.
  The +0.2 ms limit remains unverified for this pass.

### Round 13

#### Regional audit and additions

[The ranked audit](../../../briefs/missing-centro-2.md) records the first
12 gaps from the W341 screen. The first six have dedicated models.
The Centro registry grows from 124 to 130. The six features-v4 OSM
rings matched features-v2 exactly. Coordinates in w344-r13-data.js use
the first ring's projected vertex mean, millimetre local offsets, anchor
terrain from v10 and plinth depth from 24 intervals per survey edge.
None of these OSM records carries a height. The Figueira clock uses the
published height. The other five heights are estimates from proportions,
storeys and measured plan spans. The generic v10 heights are unsuitable
as survey controls, particularly the 3.1 m clock and 4.92 m belfry.

| Building and exterior reference | Height above anchor (m) | High triangles near / mid / far |
| --- | ---: | ---: |
| [Torre do Relógio, Figueira da Foz](https://visitfigueiradafoz.com/visitar/torre-do-relogio/) · bowed ocean face, projecting side modules and four clock faces on a narrow pier | 20 | 2138 / 2042 / 1298 |
| [Sé de Castelo Branco](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73972) · three doors, broken central pediment, two lights flanking a niche, oculus and paired belfries | 29 | 14734 / 10606 / 5580 |
| [Hotel Astória, Coimbra](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=12496738) · four principal floors, mansard and rounded river corner with a separate cupola. The OSM level count is six. | 25.5 | 10608 / 7056 / 5280 |
| [Santa Marinha de Cortegaça](https://www.cm-ovar.pt/pt/menu/2904/igreja-matriz-de-cortegaca.aspx) · tiled front and two pointed [bell tower caps](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=10705228) | 26 | 9547 / 7027 / 3937 |
| [Torre Sineira da Sé, Leiria](https://www.visiteleiria.pt/janelasmodal/torre-sineira/) · detached stone shaft with framed bell openings and a stepped cap | 21 | 4218 / 2226 / 1258 |
| [Vilar Formoso station](https://freguesiavilarformoso.pt/locais-a-visitar/) · paired rows of openings and [blue tile fields](https://www.infraestruturasdeportugal.pt/sites/default/files/inline-files/Rota-Autoria_Leopoldo-Battistini.pdf#page=56) on both long elevations | 11.5 | 8649 / 5737 / 2409 |

Sculpture and painted scenes are simplified at map scale. The station
claims only the named passenger building. There are no coordinate or
height changes to existing models.

#### Next eligible older buildings

The scope is the individual polygon buildings in the table. The other
objects, including unmodified ramparts, use their existing dispatch.
Higher-ranked point and linear assets have no closed building faces.
Open through-gates and the existing Leiria arcade were left intact.

| Audit rank / score | Site and reference | High triangles near / mid / far, whole site |
| --- | --- | ---: |
| 72 / 35.79 | [Fortaleza de Peniche](https://www.mnresistencialiberdade.gov.pt/wp-content/uploads/2022/04/Pavilhao-C-Evolucao-e-transformacoes-no-espaco-prisional.pdf#page=13) · two prison blocks with course bands, framed barred openings and corrected roof axes | 14146 / 10294 / 7726 |
| 95 / 41.07 | [São João Baptista, Berlenga](https://visitberlengas.com/island/nature/forte-sao-joao-baptista/) · lodging block, two rows of framed windows, arched entrances and pitched roof | 16398 / 13966 / 12062 |
| 99 / 41.51 | [Marialva](https://www.cm-meda.pt/freguesia-de-marialva/) · Manueline portal and choir window on the church, round arch on the smaller chapel | 14484 / 12968 / 11112 |
| 109 / 46.85 | [Trancoso](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70648) · receding keep courses, raised entrance and two gate towers with pointed merlons | 23970 / 22286 / 20414 |
| 110 / 46.94 | [Montemor-o-Velho](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70442) · recessed portal, oculus and articulated chapel sides | 15298 / 14710 / 13592 |
| 112 / 47.43 | [Monsanto](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69865) · west chapel doorway with shallow arch, keystone, side light and pilasters | 10666 / 9906 / 8896 |

#### Integration requests

Update the generic v10 replacement tags and national placement controls
at integration. These six L0 cells were decoded locally. No tiles were
rebuilt.

| OSM way | Zone / L0 x / y |
| ---: | --- |
| 270015724 | 0/-123/104 |
| 437768197 | 0/107/34 |
| 269860337 | 0/-50/117 |
| 137045407 | 0/-81/276 |
| 797213919 | 0/-113/17 |
| 224285793 | 0/215/205 |

#### Round 13 validation

The requested Round 9 filename and heading already held reviewed work.
The [six new cameras](../../../tools/qa/cameras/polish-w344-r13.json)
use absolute altitudes. All six passed pose-check without movement.
The clock view looks inland from above the waterfront. The separate
checked file had the same SHA-256 digest as the input.

The Round 10 fixes supersede the two Round 8 images. The Casino retains
the light panel frontage shown in the [entrance photo](https://commons.wikimedia.org/wiki/File:Casino-Figueira-2.JPG)
following [the reported glass replacement](https://www.rtp.pt/noticias/pais/casino-altera-todas-as-fachadas-do-edificio-obra-devera-estar-concluida-em-abril-administracao_n506902).
No separate annex is mapped. The Costa Nova test measures the striped
board and saturated colour fractions from 50 m before lighting.
Of 126982 visible facade pixels, 110584 (87.09%) were boards and
62764 (49.43%) were saturated colour. Both capture regression tests passed.

All 273 Centro tests passed in 350.275 s, with no skips. This includes
four quality levels, deterministic repeated geometry, per-building
footprint checks for the new and rebuilt assemblies, and fixed versus
live High tiers at 30, 200 and 500 m. The combined v2 audit checked
2566 vertices with 0.72 cm maximum error. No digest fixtures changed.
The architect owns the full suite, waterfront and dense benchmarks,
visual comparisons and the +0.2 ms ANGLE High p95 gate. No browser
or GPU timing was used in this round.

### Round 14 (W344)

All twelve entries in [the second regional audit](../../../briefs/missing-centro-2.md)
now have dedicated models. Ranks 7–12 use unrotated local metre coordinates
from the OSM features-v4 extract. The names, Wikidata IDs and building rings
were checked against the audit and the local survey. Ground uses v10 L0 at
the anchor. The foundation allowance includes the low side of the perimeter
sampled at 24 intervals per edge. Five heights are architectural estimates
above the anchor because the OSM buildings lack measured heights. Longroiva
uses the approximately 20 m historical tower height. Roof and opening
proportions are interpretations of the references.

| Site and design reference | OSM building | Zone / L0 x / y | Height m | High triangles near / middle / far |
| --- | ---: | --- | ---: | --- |
| [Sé de Santarém](https://baroqueart.museumwnf.org/database_item.php?id=monument%3BBAR%3Bpt%3BMon11%3B4%3Bpt) · east front over the lower square, five bays, saint niches and attic | 166962184 | 0/-94/-94 | 23.5 | 6378 / 4686 / 2404 |
| [Coimbra-A](https://www.ippatrimonio.pt/pt-pt/node/4228) · rounded ends of the station plan, clock and [street openings](https://ocomboio.net/PDF/mgf-arquitectura2.pdf#page=19) | 174514359 | 0/-50/117 | 17 | 15578 / 10630 / 4774 |
| [Casa do Passal](https://museuaristidesdesousamendes.com/arquitetura) · slate mansard, dormers and pillared balcony | 591179011 | 0/26/175 | 13 | 7484 / 5144 / 2444 |
| [Mercado Santana](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73193) · [curved arcade and corner turrets](https://www.municipiosefreguesias.pt/ponto-de-interesse/5879/mercado-de-santana), open inner ring | -10364084 | 0/-113/16 | 13.8 | 15582 / 10986 / 5094 |
| [Castelo de Longroiva](https://www.romanicodigital.com/sites/default/files/pdfs/files/portugal_LEIRIA_E_MEDA-GUARDA.pdf#page=13) · open keep, high door, wall sockets and enclosure | 867968807 | 0/152/281 | 20 | 3358 / 1830 / 1194 |
| [Casa-Museu de Egas Moniz](https://www.municipiosefreguesias.pt/ponto-de-interesse/708/casa-museu-egas-moniz) · three entrance arches, upper windows and [hipped towers](https://accessibleportugal.com/wp-content/uploads/2021/03/guia-leitura-estarreja.pdf#page=5) | 839837528 | 0/-76/247 | 13.6 | 8198 / 6158 / 3170 |

**Integration.** Refresh the six L0 replacement tags above and national
placement controls for 136 Centro entries. Preserve the negative relation
ID and inner court at Santana. The Longroiva way maps the enclosure.
The internal court and north-west tower are reconstructed within that
boundary. The separate eastern building 867968806 remains unclaimed.
All six matches are tested against the decoded cells. No tile bake here.

#### Older models

The next eligible subjects in the frozen ranking include two point or
linear surveys. Idanha has only an anchor, so its original drum and gate
bounds provide the plan control. Belmonte retains the survey centreline
wall and tests both replacement buildings inside its closed perimeter.
The other changes use individual building rings. The W265 town hall at
Tomar already has custom windows, paving and masonry and was left intact.

| Rank | Site and reference | High triangles near / middle / far |
| ---: | --- | --- |
| 6 | [Porta Romana, Idanha-a-Velha](https://www.municipiosefreguesias.pt/ponto-de-interesse/11432/muralhas-e-torre-de-menagem-de-idanha-a-velha) · paired drum courses, imposts and open arch | 1364 / 1220 / 964 |
| 25 | [Castelo de Belmonte](https://www.cm-belmonte.pt/diretorio/castelo-de-belmonte/) · high keep entrance, paired lobed Manueline window and shield | 6562 / 5682 / 4198 |
| 28 | [Fortaleza de Almeida](https://www.rotaviagemdoelefante.pt/pt/roteiros-sugeridos/almeida/portas-exteriores-de-s%C3%A3o-francisco/) · four through passages with individually clipped shoulders and framed stone entrances | 6325 / 5365 / 4981 |
| 84 | [Ascensor da Nazaré](https://www.cm-nazare.pt/cmnazare/uploads/document/file/8910/343___requerimento_inicial_do_procedimento_de_classificacao_do_ascensor_da_nazare.pdf#page=12) · both terminals, white walls, dark blue bands, arched entrances, original track grades | 11984 / 10344 / 7872 |
| 97 | [Castelo de Leiria](https://www.cm-leiria.pt/uploads/writer_file/document/1778/ARU_Centro_Historico_aditamento_aprovado_pela_Acssembleia_Municipal_em_11-09-2015.pdf#page=6) · eight open pointed arches, recessed hall and flanking turrets | 24552 / 22440 / 18568 |
| 116 | [Castelo de Sortelha](https://www.rotaviagemdoelefante.pt/pt/roteiros-sugeridos/sabugal/castelo-de-sortelha/) · keep with open centre, corbels, balcony and raised doorway | 10577 / 10093 / 9581 |

#### Round 14 validation

The requested Round 9 path and heading already contain prior work. The
[six Round 14 cameras](../../../tools/qa/cameras/polish-w344-r14.json)
use absolute heights. Pose-check passed all six and the separate output
was byte-identical. No digest fixtures changed. Geometry tests cover
repeat generation at four qualities, height limits, vertex and triangle
sampling against the plans, and live versus fixed High tiers at 30, 200
and 500 m. Sortelha's unchanged wall peak varies by quality, so the
test records all four original measurements.

The Round 10 capture fixes remain in place. The Casino uses the light
panels in the [street photograph](https://commons.wikimedia.org/wiki/File:Casino-Figueira-2.JPG)
after [the glass removal announcement](https://www.rtp.pt/noticias/pais/casino-altera-todas-as-fachadas-do-edificio-obra-devera-estar-concluida-em-abril-administracao_n506902).
There is no separate annex in its mapped plan. Costa Nova retains broad
painted boards and small openings. The pixel test uses a CPU projection
at 50 m before lighting.

All 292 Centro tests passed serially in 125.589 s, with no skips.
Of 126982 visible facade pixels, 110584 (87.09%) were boards and
62764 (49.43%) were saturated. The combined survey test checked 2694
vertices with a maximum placement error of 0.72 cm. The architect
retains visual review, the full suite and the +0.2 ms ANGLE High p95
check. No browser, waterfront or dense benchmark was run.

### Round 15 (W344)

The [third Centro audit](../../../briefs/missing-centro-3.md) ranks twelve
of 943 eligible buildings after checking 807 registry entries, including
all 136 previous Centro anchors. This snapshot precedes the six additions
below. Rows 7–12 are candidates for the next round.

All six signed IDs, names and Wikidata tags were checked in features-v4.
Each full ring also matched features-v2 exactly. Coordinates in
w344-r15-data.js use local metres east and south from the projected
vertex mean. Ground is sampled at that mean in v10 L0. The skirt extends
0.30 m below the lowest of 24 samples per edge. There are no OSM heights
or level counts for these six. Heights above the anchors, roof pitches
and opening proportions are estimates from the plans and references.
The generic tile heights were used only to check eligibility.

| Rank and design evidence | OSM way | Zone / L0 x / y | Estimated height m | High triangles near / middle / far |
| --- | ---: | --- | ---: | --- |
| 1. [Santa Maria dos Olivais, Tomar](https://www.cm-tomar.pt/images/CMT/visitar/documentos/mapas/01_Igreja_Santa_Maria_dos_Olivais.pdf#page=2) · [pointed west portal and rose](https://research.unl.pt/ws/portalfiles/portal/4111415/A_musica_no_convento_FINAL.pdf#page=61), south gallery, raised nave and surveyed curved apse | 95600128 | 0/-46/-15 | 15 | 11638 / 7298 / 4172 |
| 2. [Santuário da Encarnação, Leiria](https://www.visitportugal.com/pt-pt/NR/exeres/48D88A0A-074D-40C6-8787-4A963F7106AD) · seven west arches above the stairs, taller central opening, pediment and belfry | 246739319 | 0/-112/15 | 15.2 | 10586 / 5826 / 2738 |
| 3. [Igreja Matriz da Golegã](https://culturaportugal.gov.pt/pt/conhecer/local/_lvt/igreja-matriz-da-golega/) · lobed Manueline doorway, twisted shafts, square south belfry and tall spire | 135176214 | 0/-60/-58 | 24 | 10566 / 5938 / 2944 |
| 4. [Torre do Relógio de Almeida](https://beira.pt/diretorio/torre-do-relogio-de-almeida/) · square stone shaft, framed dials and four arched bell openings | 491951644 | 0/202/230 | 19.5 | 5485 / 3833 / 2121 |
| 5. [Teatro Aveirense](https://culturacentro.ccdrc.pt/pt/mapa/ficha-patrimonio/?patrimonioId=9029) · three upper arches, paired reliefs, raised stage volume and [theatre lettering](https://www.cm-aveiro.pt/cmaveiro/uploads/document/file/7676/tema_rc2017.pdf#page=36) on Rua Belém do Pará | 243899308 | 0/-87/211 | 17.8 | 9444 / 4344 / 1434 |
| 6. [Torre de Anto, Coimbra](https://www.uc.pt/site/assets/files/685079/otherbuildings.pdf#page=2) · four storeys, pointed side doorway, paired lights and a hipped roof following the irregular eaves | 251095477 | 0/-50/117 | 14.4 | 4173 / 2705 / 1201 |

#### Integration and visual checks

Refresh the L0 replacement tags in the six listed cells and update national
placement controls for 142 Centro entries. The test matches each decoded
building against the registry. Tomar's detached tower (135193893) stays
outside the church replacement. Check the west approach from the tower.
Leiria shows the intact sanctuary before the [January 2026 roof and belfry
damage](https://agencia.ecclesia.pt/portal/leiria-fatima-diocese-comecou-recuperacao-do-santuario-de-nossa-senhora-da-encarnacao/).
The model does not reconstruct the stairs outside the mapped building.
At Anto, check the raised entrance on the uphill side and the lower wall
on the descent to the Baixa.

The [six new cameras](../../../tools/qa/cameras/polish-w344-r15.json)
use absolute altitudes. The Round 9 path and heading already hold reviewed
work. Pose-check with a separate output reported six clear views, no
movement and identical SHA-256 hashes. Four quality settings are tested
for determinism, foundation and peak, vertices, triangle samples and
budgets. High live and fixed tiers are compared at 30, 200 and 500 m.
No digest fixture was changed.

The Round 10 fixes supersede the archived Round 8 images. The Casino retains
light opaque panels, a recessed entrance and the red sign as documented
in the [street photo collection](https://commons.wikimedia.org/wiki/Category:Casino_Figueira)
and [Lusa report on glass removal](https://www.rtp.pt/noticias/pais/casino-altera-todas-as-fachadas-do-edificio-obra-devera-estar-concluida-em-abril-administracao_n506902).
No separate annex is mapped. Costa Nova retains broad vertical stripes.
At 50 m the pre-lighting CPU projection counted 110584 board pixels
(87.09%) and 62764 saturated pixels (49.43%) among 126982 facade pixels.
Both capture regressions passed. Neither model needed a geometry change.

All 305 Centro tests passed serially in 126.719 s with no skips.
The combined placement check covered 2833 vertices with 0.72 cm maximum
error. The architect retains the full suite, capture comparison and
+0.2 ms ANGLE High p95 gate. No browser, tile rebuild, waterfront or dense
benchmark was used.

### Round 16 (W344)

The remaining six entries in [the third Centro audit](../../../briefs/missing-centro-3.md)
now have dedicated models. All names, signed building IDs and Wikidata
tags matched features-v4. The complete ring arrays matched features-v2.
Each corresponding v10 L0 record had positive height and an empty
landmark key before integration.

The plans use east / south metres about the outer ring vertex mean.
Anchor ground comes from the decoded terrain at that mean. Foundation
depth includes 0.30 m below the lowest of 24 samples per edge across
all rings. OSM had no height or level count for these buildings.
Bobadela uses a published wall height. The other five heights above
the anchor are estimates from the references and plan dimensions.
No commercial lettering, logos or trademarks were added.

| Site | Signed OSM ID | Zone / L0 x / y | Height m | High triangles near / middle / far |
| --- | ---: | --- | ---: | --- |
| Biblioteca da Universidade de Aveiro | 506437297 | 0/-88/209 | 16.2 | 6765 / 5901 / 3561 |
| Coliseu Figueirense | -2325369 | 0/-122/105 | 12.5 | 15062 / 14002 / 6042 |
| Pousada Serra da Estrela | 1368344373 | 0/99/135 | 20.5 | 16077 / 12321 / 6789 |
| Palácio da Quinta da Cardiga | -11145654 | 0/-54/-49 | 16 | 18103 / 14899 / 7311 |
| Anfiteatro Romano de Bobadela | -10187568 | 0/39/150 | 3 | 8937 / 6625 / 2513 |
| Praça de Touros da Nazaré | -13369966 | 0/-158/-13 | 10.6 | 21348 / 20244 / 10328 |

#### References and design decisions

- Aveiro follows [the four-storey library description](https://arquitecturaviva.com/works/university-library-aveiro)
  and [the ISCTE study of the entrance canopy, brick and curved elevation](https://repositorio.biblioteca.iscte-iul.pt/bitstream/10071/36902/1/master_catarina_lourenco_costa.pdf#page=64).
  The Ria screen undulates inside the surveyed chord. Skylights rise
  above the reading room. Their spacing is illustrative.
- The [Coliseu history](https://www.toirosfigueiradafoz.com/apertura/informacion.html)
  describes pointed openings in the box gallery and a crenellated gate.
  The stepped seating follows the inner arena. The rear extension stays
  within the same relation.
- The [heritage photographs of the former sanatorium](https://www.patrimoniocultural.gov.pt/wp-content/uploads/2025/05/ER1-3.pdf#page=21)
  and [roof construction view](https://www.csustentavel.com/wp-content/uploads/2015/06/GYPTEC_SEDS_PCS.pdf#page=47)
  informed the long galleries, rhythmic columns, raised end volumes
  and separate red roof ridges at the bend. The eastern lower floors
  extend down the slope. Check the downhill end in the capture.
- Cardiga follows [the national inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74449)
  and [the conservation survey](https://comum.rcaap.pt/server/api/core/bitstreams/3df0d55a-6662-4052-ad64-18b105deb01c/content#page=45).
  Both courts remain open. Separate roof hips cover the wings, with
  round domed corner turrets and a crenellated square tower. The
  positions of these roof features are interpreted inside the plan.
- Bobadela follows [the excavated ellipse and axial entrances](https://www.patrimoniocultural.gov.pt/wp-content/uploads/2024/10/ER1-2.pdf#page=11)
  and [the reported 3 m perimeter](https://pt.wikipedia.org/wiki/Anfiteatro_romano_da_Bobadela).
  The model represents the masonry remains. Gate recesses mark the
  entrances. No conjectural timber seating covers the archaeology.
- Nazaré follows [the municipal description](https://www.cm-nazare.pt/visitar/onde-ir/monumentos-e-patrimonio/poi/praca-de-touros-da-nazare),
  [the gallery and ticket openings](https://www.municipiosefreguesias.pt/ponto-de-interesse/9087/praca-de-touros-da-nazare)
  and [the red and white exterior](https://pt.wikipedia.org/wiki/Pra%C3%A7a_de_Toiros_da_Nazar%C3%A9).
  The upper arcade uses a lobed profile. A per-model minimum face
  length allows the short inner chords to receive openings. Existing
  models retain the 3.3 m default.

#### Integration and validation

Refresh replacement keys in the six listed L0 cells and update national
placement controls for 148 Centro entries. Keep the four negative IDs
as relations with their original holes. All six matches are exercised
against decoded buildings. No tiles were rebuilt.

The requested Round 9 filename and heading already contain reviewed
work. The [six new cameras](../../../tools/qa/cameras/polish-w344-r16.json)
use absolute elevations. The first Nazaré view was obstructed. After
reframing, pose-check reported no remaining flags or movement for all
six. The separate output matched the input SHA-256. Tests cover four
quality levels, deterministic repeated builds, building and court
containment for vertices and sampled triangles, peak and foundation
limits, triangle budgets and live versus fixed High at 30, 200 and
500 m. No digest fixtures changed.

The Round 10 corrections remain applicable to the older captures.
The Casino retains the light opaque cladding seen in the [street photo collection](https://commons.wikimedia.org/wiki/Category:Casino_Figueira)
after [the announced glass removal](https://www.rtp.pt/noticias/pais/casino-altera-todas-as-fachadas-do-edificio-obra-devera-estar-concluida-em-abril-administracao_n506902).
There is no separately mapped annex.
At 50 m the pre-lighting CPU projection for Costa Nova measured 110584
board pixels (87.09%) and 62764 saturated pixels (49.43%) among 126982
facade pixels. Both regressions passed without further edits.

All 318 Centro tests passed serially in 127.306 s with no skips.
The combined survey checked 3156 vertices with 0.72 cm maximum placement
error. The architect retains the full suite, visual comparison and
+0.2 ms ANGLE High p95 gate. No browser, waterfront or dense benchmark
was used.

### Round 17 (W344)

The [quality ranking](../../../briefs/quality-centro.md) covers the 116
inherited models and all 32 gap additions before these edits. It compares
High geometry against similarly sized subjects in five families. Large
triangles, material dominance and box share are proxies, particularly for
retaining walls. The eight selected architectural subjects had identical
counts at all distances. The round 17 priority reopens earlier models.

| Rank | Site and reference | Old High | High near / middle / far |
| ---: | --- | ---: | --- |
| 1 | [Basílica da Santíssima Trindade](https://www.santuario-fatima.pt/pt/pages/lugares-de-culto-e-oracao) · recessed entrance chords, central door, twelve side doors, twenty upper panels and paired beams | 1634 | 4852 / 2752 / 1948 |
| 2 | [Capelinha das Aparições](https://www.santuario-fatima.pt/pt/pages/lugares-das-aparicoes) · surveyed canopy, timber soffit, open south end and separately roofed chapel | 906 | 2760 / 2168 / 1200 |
| 3 | [Sinagoga de Tomar](https://www.cm-tomar.pt/visitar/o-que-visitar/sinagoga) · restrained stone arch, barred window, recessed reveals and tiled eaves | 622 | 2724 / 1064 / 640 |
| 4 | [Forte e Capela de Santa Catarina](https://www.cm-figfoz.pt/pages/1054?poi_id=194) · triangular terrace, coping, framed chapel entrance and braced red beacon | 1026 | 4729 / 3809 / 1717 |
| 6 | [Moinho do Papel](https://www.visiteleiria.pt/pontos-de-interesse/museus/moinho-do-papel/) · oblique riverside ridge, stone reveals and dark timber shutters | 2718 | 5974 / 2646 / 926 |
| 8 | [Farol do Cabo Carvoeiro](https://www.municipiosefreguesias.pt/ponto-de-interesse/20466/farol-do-cabo-carvoeiro) · white square tower, stone quoins, T-shaped keeper building and red lantern | 2002 | 10817 / 6185 / 2789 |
| 11 | [Farol do Penedo da Saudade](https://www.amn.pt/DF/Paginas/FarolPenedoSaudade.aspx) · [32 m tower](https://www.cm-mgrande.pt/cmmgrande/uploads/document/file/1909/GUIATURISTICO_MG_PT_web.pdf#page=18), stone shaft and red gallery over the keeper roof | 1988 | 9275 / 5615 / 2687 |
| 15 | [Forte de São Miguel Arcanjo](https://www.cm-nazare.pt/cmnazare/uploads/writer_file/document/428/diagnostico_territorial_e_posicionamento_do_turismo.pdf#page=55) · inset land gate, stepped western terrace, sentry boxes and glazed beacon | 1944 | 7698 / 6398 / 3222 |
| | Total across separate sites | 12840 | 48829 / 30637 / 15129 |

#### Integration and review

No registry, height, rotation, replacement key or tile changes are needed.
The regional basilica still leaves its geographic cap to the national
sanctuary. Its entrance now fits inside the surveyed drum. The published
beam dimensions exceed the registered envelope, so the model keeps the
existing 18 m limit and shortens the spans to the plan. Check the joint
with the national slab in the integrated capture. Carvoeiro keeps the
original lamp datum at −2.14 m and registered 27 m height. The gallery
radii at both lights fit the actual walls. No logos or wordmarks were added.

At Nazaré, the extra registered OSM building part 758131656 contributes
the raised western platform and its 2 m height. The main ring still
controls the cliff footing. The previous external bridge and stairs
extended outside the re-entrant land gate and are omitted. Check the
approach over the terrain seam in the integrated capture. A future bridge
would need its own approach survey. The light retains its prop suppression.

The [eight new cameras](../../../tools/qa/cameras/polish-w344-r17.json)
use absolute heights. The Round 9 name and path already contain reviewed
work. The final Nazaré pose looks from land. All eight passed pose-check
with no flags and a byte-identical separate output.

Round 1 bounds now use the surveyed vertices instead of overshooting
cornices. The repeated-detail counts sum the three batches at High.
The mill check follows the new 0.38 m wall recess. The new tests check
registered IDs, unchanged heights and geographic extrema, repeated
geometry across four quality levels, polygon membership of vertices
and triangle samples, and High fixed versus live tiers at 30, 200
and 500 m. The existing Nazaré terrain seam test still applies.
No digest fixtures changed.

The Round 10 capture fixes remain in place. The Casino retains opaque
light panels per the [entrance photographs](https://commons.wikimedia.org/wiki/Category:Casino_Figueira)
and [Lusa glass removal report](https://www.rtp.pt/noticias/pais/casino-altera-todas-as-fachadas-do-edificio-obra-devera-estar-concluida-em-abril-administracao_n506902).
No separate annex is mapped.

Costa Nova showed 110584 striped board pixels (87.09%) and 62764
saturated pixels (49.43%) among 126982 visible facade pixels in the
50 m CPU projection before lighting. Both regression checks passed.

All 326 Centro tests passed serially in 213.926 s with no skips.
The combined survey checked 3156 vertices with 0.72 cm maximum placement
error. The architect retains the full suite, visual comparison and
the +0.2 ms ANGLE High p95 check. No browser, tile rebuild, waterfront
or dense benchmark was used.

### Round 18 (W344)

The [quality audit](../../../briefs/quality-centro.md) marks eight more
rebuilds as R18. The indexed compositions in w344-round18.js retain
the surveyed routes, point anchors, OSM associations, vertical limits and
palette roles. These are mainly linear public works. For line and point
records the working envelopes are the established strip widths, terminal
chambers, rail edges and courtyard rectangles. Internal divisions, relief
and tower positions are interpretive. The supplied surveys do not give
individual stones, room boundaries or bay centres.

High triangles including instances, in separate builds at each distance

| Site | Previous all ranges | 30 m | 200 m | 500 m |
| --- | ---: | ---: | ---: | ---: |
| Sítio | 1424 | 3268 | 2116 | 1516 |
| Portas do Sol | 11022 | 12484 | 10756 | 7060 |
| Óbidos | 43916 | 64704 | 55016 | 34100 |
| Fórum crossings | 3168 | 10440 | 5400 | 2160 |
| Pegões | 24312 | 21786 | 20222 | 9170 |
| Conímbriga | 2370 | 6194 | 5246 | 3998 |
| São Sebastião | 8284 | 9582 | 8758 | 4042 |
| Usseira | 41748 | 45182 | 41450 | 18266 |

* [Sítio](https://apambiente.pt/agua/estabilizacao-das-arribas-da-nazare)
  retains the three low cliff barriers with a segmented cap, pilasters,
  shadow lines and a binocular head. [Portas do Sol](https://www.visitportugal.com/pt-pt/NR/exeres/AE0AC9FE-9EE9-4F9A-9D9F-3A1359CE4C38)
  and [Óbidos](https://turismo.obidos.pt/2020/07/30/castelo/)
  use stepped masonry, string courses and looped merlons. Óbidos adds a
  pitched palace with paired lobed windows, three unequal tower crowns
  and a framed panel above the town gate.
* [Aveiro](https://www.cm-aveiro.pt/pages/1089?poi_id=717) retains the
  baked crossing profiles. The rail panels now terminate at each landing.
  The coloured ties hang directly from the fourth bridge's handrails.
* [Pegões](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70445)
  has sixteen lower pointed arches under the surveyed valley section.
  [São Sebastião](https://rotadabairrada.pt/pt/onde-ir/aqueduto-de-s-sebastiao)
  uses 21 bays with a domed baldachin at the first surveyed bay.
  [Usseira](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74040)
  has round arches and a graded channel. All three use a continuous
  intrados, aligned stepped piers, projecting arch rings and a channel
  section independent of bearing. Check the first bay orientation in
  Coimbra and the transitions between storeys in Tomar on capture.
* [Conímbriga](https://mnconimbriga.gov.pt/campo-arqueologico/22)
  separates the peristyle water gardens and patterned mosaic strips
  from the stepped forum podium and rectangular bath basins.

Integration stays within Centro. Include the new module alongside the
index changes. No anchor, tile, registry, material or fixture changes
are needed. [Eight cameras](../../../tools/qa/cameras/polish-w344-r18.json)
use absolute elevations and preserve the existing Round 9 set. Final
pose-check with a separate output reported zero bad poses. The Aveiro
camera is over water. The architect retains visual review, the full suite
and the +0.2 ms ANGLE High p95 check. Near totals rose from 136244 to
173640 triangles across the eight separate scenes. Far totals fell to
80312. These counts do not measure frame time.

The Round 10 corrections are still present. At 50 m the pre-lighting CPU
projection counts 110584 board pixels and 62764 saturated pixels among
126982 facade pixels (87.09% and 49.43%). The casino retains opaque light
wings and no unmapped annex, following the [street photographs](https://commons.wikimedia.org/wiki/Category:Casino_Figueira)
and [Lusa report on the glass removal](https://www.rtp.pt/noticias/pais/casino-altera-todas-as-fachadas-do-edificio-obra-devera-estar-concluida-em-abril-administracao_n506902).

All 334 Centro tests passed serially in 100.729 s with no skips.
The new tests compare deterministic builds at all four presets, check
vertices and triangle centroids against the surveyed envelopes, and
compare live and fixed High tiers at 30, 200 and 500 m. The existing
placement test reported 0.72 cm maximum error across 3156 vertices.

### Round 19 (W344)

The [quality ranking](../../../briefs/quality-centro.md) marks ranks
10, 13, 18, 21, 22, 23, 24 and 25 as R19. These eight had weak outer
walls, roof forms or entrances despite having distance tiers already.
The reviewed Casino and the hollow Pinhel keep retain their earlier
models. Eight candidates qualified, so this pass stays inside the sites.

High triangle counts include instances. The three columns on the right
are the visible builds at 30, 200 and 500 metres.

| Site | Previous near | Near | Middle | Far |
| --- | ---: | ---: | ---: | ---: |
| Almeida | 6325 | 13645 | 11629 | 10045 |
| Longroiva | 3358 | 4868 | 3244 | 1816 |
| Belmonte castle | 6562 | 8002 | 6738 | 4634 |
| Ourém castle | 4716 | 7192 | 5440 | 3536 |
| Bet Eliahu | 1306 | 3236 | 2238 | 1066 |
| Idanha cathedral | 2741 | 3792 | 2824 | 1668 |
| Santarém market | 4794 | 6852 | 5320 | 2968 |
| Idanha north gate | 1364 | 3712 | 2344 | 2088 |

* [Almeida](https://www.cm-almeida.pt/wp-content/uploads/2018/09/CEAMA-4_Miolo-Af.pdf#page=74)
  has a continuous stone cordon stepped into the sloping bastions, radial
  arch stones, central shields and recessed openings in the gate shoulders.
* [Longroiva](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71169)
  retains the open keep and visible sockets for the lost wooden gallery.
  The enclosure now has a moulded portal, slit surrounds and coping courses.
* [Belmonte](https://www.cm-belmonte.pt/diretorio/castelo-de-belmonte/)
  has a separate west elevation along the original curtain, with paired
  Manueline tracery, a shield and panoramic bays. [Ourém](https://www.ourem.pt/wp-content/uploads/2018/07/conjuntos_arquitetonicos.pdf#page=9)
  has stepped tower surrounds and recessed curtain faces, with all three
  tower courts preserved.
* [Bet Eliahu](https://www.cm-belmonte.pt/wp-content/uploads/2023/03/Relatorio.delimitacao.da_.ARU_.e.ORU_.pdf#page=65)
  has a raised street gable, granite rake and arched side windows.
  [Idanha cathedral](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73340)
  has a stepped nave section, paired bell openings and a triangular cap.
* [Santarém market](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71710)
  has three central pitches, lower shop slopes, clerestories and relief
  tile panels. The [roof description](https://www.municipiosefreguesias.pt/ponto-de-interesse/5739/mercado-municipal-de-santarem)
  informs the section. The corner roofs are simplified into the perimeter
  slopes and the pictorial panels use geometric motifs.
* The [Roman north gate](https://www.municipiosefreguesias.pt/ponto-de-interesse/11432/muralhas-e-torre-de-menagem-de-idanha-a-velha)
  has two open chambers separated by an internal arch. Its OSM feature
  is a point. The original twin drum and passage envelope bounds the model.

Integration uses the existing module dispatch. Include w344-round19.js
alongside w344-buildings.js, w344-legacy14.js, w344-round9.js,
w344-round12.js, w344-round14.js and wave4-forts.js. No registry,
anchor, palette, tile or digest changes are required. The eight
[Round 19 cameras](../../../tools/qa/cameras/polish-w344-r19.json)
use absolute elevations and preserve the reviewed Round 9 set.
Pose-check with separate output reported zero bad poses on the final pass.
Architect review should check the west view of Belmonte, the stepped
roofs and the higher geometry cost at Almeida. The full suite, captures
and +0.2 ms ANGLE High p95 measurement remain with the architect.

All 342 Centro tests passed serially in 141.747 s with no skips.
w344-r19.test.js checks deterministic builds at all four presets,
samples vertices, edge midpoints and centroids against the same survey
part per triangle, and compares live and fixed High tiers. The existing
placement test measured a maximum error of 0.72 cm across 3156 vertices.

The Round 10 fixes also passed. Costa Nova retains 110584 striped board
pixels (87.09%) and 62764 saturated pixels (49.43%) among 126982 visible
facade pixels in the pre-lighting CPU projection at 50 m. The existing
opaque Casino frontage follows the [street photographs](https://commons.wikimedia.org/wiki/Category:Casino_Figueira)
and [Lusa report](https://www.rtp.pt/noticias/pais/casino-altera-todas-as-fachadas-do-edificio-obra-devera-estar-concluida-em-abril-administracao_n506902).
No separate annex is mapped.

### Round 20 (W344)

#### Third gap list

[The six remaining rows](../../../briefs/missing-centro-3.md) are marked
built in Round 16 and verified in Round 20. All six already have dedicated
three-tier models in w344-round16.js. A fresh comparison against features-v4
matched the signed IDs, names, Wikidata IDs and every outer and inner
ring in order. Across 323 vertices the largest horizontal error after
projection was 0.535 mm. No site was rejected or registered twice.

The local v10 L0 records still have positive generic heights and empty
landmark keys. During integration refresh the six replacement keys below.
Keep the four signed relations and their holes intact. The model heights
remain the Round 16 architectural estimates. No tile was rebuilt here.

| Rank | OSM building | L0 cell | Model height m |
| --- | ---: | --- | ---: |
| 7 | 506437297 | 0/-88/209 | 16.2 |
| 8 | -2325369 | 0/-122/105 | 12.5 |
| 9 | 1368344373 | 0/99/135 | 20.5 |
| 10 | -11145654 | 0/-54/-49 | 16 |
| 11 | -10187568 | 0/39/150 | 3 |
| 12 | -13369966 | 0/-158/-13 | 10.6 |

#### Quality pass

[The audit](../../../briefs/quality-centro.md) marks the six revisions
as R20. High counts include instances at 30, 200 and 500 m.

| Site | Previous near | Near | Middle | Far |
| --- | ---: | ---: | ---: | ---: |
| Castelo Novo | 5972 | 6492 | 5436 | 3528 |
| Pedro e Inês | 3864 | 10076 | 7436 | 5264 |
| Trancoso | 23970 | 35526 | 29330 | 23882 |
| Roda do Mouchão | 3744 | 8904 | 5832 | 4224 |
| Sortelha | 10577 | 11701 | 10905 | 10261 |
| Ermida da Memória | 1432 | 1860 | 1186 | 730 |

* [Castelo Novo](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=72062)
  has a recessed curtain between a battered base and coping, plus new
  belfry surrounds and stone courses.
* [Pedro e Inês](https://www.coimbra.pt/2024/08/cm-de-coimbra-investiu-mais-de-57-mil-euros-na-substituicao-de-120-vidros-danificados-da-ponte-pedro-e-ines/)
  has smaller coloured glass panes, transverse ties, a closed soffit and
  pier caps terminating below the walkway. The path samples include the
  actual bends and the transition to the wider central plaza.
* [Trancoso](https://www.cm-trancoso.pt/cultura-e-lazer/centro-cultura/centro-historico/portas-del-rei/)
  uses the individual tower outlines and through passages, with a raised
  shield on the main gate. Merlon corners stay inside the turning walls.
* [Roda do Mouchão](https://memoriavirtual.net/2006/04/20/tomar-inventario-do-patrimonio-arquitectonico-xiii/)
  has paired clay pots tangent to the paddles, bearing collars and a
  supported collecting trough. The bridge and wheel now have distance tiers.
* [Sortelha](https://www.castelosdeportugal.pt/castelos/CastelosSECXIII/sortelha.html)
  has a round entrance with a corbelled stone balcony and cross slits.
* [Ermida da Memória](https://www.cm-nazare.pt/visitar/onde-ir/monumentos-e-patrimonio/poi/ermida-da-memoria)
  has a limestone entrance surround, a framed tile panel and a capstone
  supporting the cross. The tile ornament is an abstraction.

Keep the existing registrations, placements and grade controls for
these six. The [Round 20 cameras](../../../tools/qa/cameras/polish-w344-r20.json)
preserve the reviewed Round 9 set. All six use absolute altitude and
passed pose-check with separate output. The bridge view is over water.
The new tests use the surveyed rings, swept wall and bridge widths,
and point envelopes for the gates and wheel. They compare repeated
builds at four presets and live versus fixed High tiers, sample every
triangle at vertices, midpoints and centre, and check vertical extrema.
No digest fixtures changed. Capture review should include the bridge
approaches and the Trancoso gate. The architect retains the full suite
and the +0.2 ms ANGLE High p95 measurement.

All 348 Centro tests passed serially in 122.864 s with no skips.
This includes the Round 16 models, 3156 placement vertices with
0.72 cm maximum error, and the Round 10 regressions. Costa Nova at
50 m retained 110584 striped board pixels (87.09%) and 62764 saturated
pixels (49.43%) among 126982 visible facade pixels in the pre-lighting
CPU projection. The Casino retains the opaque light frontage documented
in the [street photographs](https://commons.wikimedia.org/wiki/Category:Casino_Figueira)
and [Lusa glass removal report](https://www.rtp.pt/noticias/pais/casino-altera-todas-as-fachadas-do-edificio-obra-devera-estar-concluida-em-abril-administracao_n506902).
No separate annex is mapped.

### Round 21 (W344)

The Round 18 compositions used a primitive cache that reused one geometry
across material batches. At Óbidos this let the heritage masonry finisher's
`aHeritageStone` attribute reach dark instance batches through geometry
shared with sandstone and lioz.

The Centro model factory now isolates geometry by material in the eight
`quality18` compositions. Each source geometry stays attached to its
first material, and each additional material gets one shared clone of that
source. This runs on the assembled model, including distance layers.
The existing model disposal releases the original geometries and clones.

The CPU comparison across 128 builds matched the previous mesh and triangle
counts in every case. Cross-material sharing fell from 128 builds to zero.
At High, the three fixed Óbidos tiers have 18, 15 and 11 meshes, with
64,704, 55,016 and 34,100 triangles respectively. Mesh counts serve as
a proxy for draw counts.

Integrate `index.js` with the current heritage masonry plugin and baked
tiles. The new `w344-r18.test.js` check covers all eight models at four
presets, with dynamic LODs and each of the three fixed tiers. All three
tests in `test/heritage/wave27.test.js` passed, including the masonry
finish on the active Óbidos model. The three full suites ran serially
and passed 698/698 tests with zero skips (`test/heritage` 51/51,
`test/landmarks` 298/298, `test/landmarks-centro` 349/349).

### Round 22 (W344)

#### Survey and prioritisation

The 148 entries in the Centro registry were joined by ID to the original
[quality audit](../../../briefs/quality-centro.md) and probed on local
`tiles-v10` L0. This is the pre-Round 22 baseline. The national
Batalha, Convento de Cristo and Charola, and University Tower records
are outside this package. The table retains Centro entries for the
protected Óbidos, Alcobaça, Tomar and University of Coimbra sites,
including the associated aqueducts and botanical garden.

Visibility V starts at 1. Add one point each for a mapped street
centreline within 65 m, a clear sampled dry-land approach ray within
180 m, a settlement marker within 600 m, and 25 or more other building
IDs within 150 m. Distances are projected metres from the registered
anchor. Streets include v10 vehicle and pedestrian street classes and
tracks. Ray sampling also includes footways, paths and steps, omits tunnels,
and probes projected nearest points and stations at up to 20 m intervals.
The eye uses the higher of road and terrain elevation plus 1.7 m.
The target is 70% of the registered height above the survey datum,
with a minimum of 1.5 m above local terrain. The ray test uses the
terrain triangles and baked surrounding building colliders, excluding
the subject's registered claims. Settlement markers come from the local
OSM `features-v4/places.ndjson` extract, using city, town, village,
suburb and hamlet labels. The nearest marker is an indicator of
settlement context. Building counts use outer-ring vertex means and
deduplicated IDs. The street search was bounded to at least 220 m and
extended to the larger compounds' registered radius plus 135 m.
Distances marked with an em dash have no qualifying road in that search.

Architectural visual debt D runs from 1 to 5. For the historical quality score Q,
use `ceil((Q − 15) / 6)` clamped to 1–5. The same calculation applies
to each compatible asset. For a documented R17–20 rebuild or a prior
bespoke solution explicitly discussed in the selection notes of the
historical audit, use `ceil((Q − 20) / 15)` clamped to 1–3. This discounts
historical weaknesses for which the working code already has a
documented treatment. It is an editorial adjustment to the historical
metric. The eight current `quality18` compositions provide the reference
for silhouette, actual openings and soffits, material separation, and
LOD discipline. The working factories were also built at fixed High
tiers 0, 1 and 2, using the headless geometry adapter and each registry
datum. The table shows current near / middle / far triangle counts,
including instances. The historical proportion of large triangles in
vertical surfaces, F, and historical sloping surface coverage, P,
remain screening evidence. Both can misread intact masonry, ruined
walls, infrastructure, and a coarse triangle behind a detailed opening.
The OSM source rings control the plan. Baked building heights are often
generic defaults. They serve to flag proportion checks and do not
replace the surveyed or documented heights.

Rows sort by V × D. At the intervention cut-off, resolve ties first
by the architectural issue supported by the model and existing
references. A missing distinction between main volumes or an
envelope mismatch comes before coarse relief, a repetitive detail
or a surface treatment. Next use the positive fractional near-triangle
deficit below the same family and footprint-scale peers from the
original audit, then Q and ID. The tie assessment at the cut-off
is listed below. Equal scores elsewhere use the same quantitative
secondary order pending site-level review. The criterion for this
round is architectural fidelity. Standalone surface art receives
D = 0 for this ranking because flatness is intentional. The Rossio
azulejo panel retains visibility 5 and scores 5 × 0 = 0. Its source
panel and dedicated W265 model are recorded under the Rossio notes.

The calculations screen local exposure within the sampled area.
Traffic volume, visitor counts, attraction opening times, tree screening
and longer scenic sightlines are outside the sample. Proven clear means at
least one sampled ray to one target, and a missing ray means the sample
did not establish a clear approach. An exact ranking is sensitive to
the thresholds and the use of earlier mesh metrics. The six target
elevations below were checked against individual survey layouts
and repository reference links. The remaining rows are a geometry and baked-context screening. OSM features and place data
are © OpenStreetMap contributors under the ODbL.

#### Six selected models and photographic controls

- **Marvila, Santarém.** The 10-vertex, 19.69 × 48.53 m OSM outline
  (140597669) retains its steps in plan. The 20 m survey model has
  one pitched shell and a repetitive side-light row. The rounded
  dark mouth, straight pilasters and simple crest under-describe the
  densely moulded Manueline entrance and its depth. [Wikidata Q5994176](https://www.wikidata.org/wiki/Q5994176),
  [photograph](https://commons.wikimedia.org/wiki/File:S_maria_marvila_1.jpg),
  [heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70432).
- **Arco de Almedina.** Five OSM polygons distinguish the main tower
  (246397825), annex, lower barbacã and reference parts. The existing
  two passages, skirt and tile roof read in silhouette, but the
  straight spandrels, dark portal and shallow upper surround lose
  the two masonry openings' distinct relief. The v10 tower row reports
  29.4 m, while the registered tower component is 14 m. The overlapping
  baked rows cannot establish the heights of the individual components.
  [Wikidata Q7603888](https://www.wikidata.org/wiki/Q7603888),
  [tower photograph](https://commons.wikimedia.org/wiki/File:Torre_de_Almedina_in_Coimbra.jpg),
  [Barbacã Q99522708](https://www.wikidata.org/wiki/Q99522708).
- **São João de Alporão.** The 11.43 × 29.34 m OSM outline
  (140590900) pinches and facets at the chancel. R3 models the five
  archivolts, triangular hood and wheel, but places both compartments
  under one main ridge. The tall end and nave silhouette, deep
  doorway, and stepped stone at the end read clearly in the references.
  [Wikidata Q10300766](https://www.wikidata.org/wiki/Q10300766),
  [photograph](https://commons.wikimedia.org/wiki/File:S_joao_alporao.jpg),
  [heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70434).
- **Santa Clara-a-Velha.** The 12-vertex OSM church (122699908) has
  a faceted end within the approximately 20 × 59 m plan. The old
  model applies a single 18 m gabled profile over the surveyed ring.
  The lower chevet, deep pointed apertures, stepped buttresses and
  contrast between pale ashlar and the opening interiors are the
  surviving form cues. The v10 polygon's 2.6 m ruin height is a
  generic collider value and cannot validate the church's 18 m
  gable estimate. [Wikidata Q66942037](https://www.wikidata.org/wiki/Q66942037),
  [photograph](https://commons.wikimedia.org/wiki/File:Most_sta_clara_a_velha_3.JPG),
  [heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70696).
- **Montemor-o-Velho.** Use the surveyed curtain lines and separate
  chapel and clock-tower rings. The generic clock model fits an eight-
  vertex plan (OSM relation 10652328, four recorded floors) with a
  rectangular cornice oversized by 0.38 m and rectangular roof
  oversized by 0.20 m. The existing chapel is already bespoke.
  The characteristic stepped enclosure and asymmetric tower crown
  carry more weight than the site's raw triangle count.
  [Wikidata Q66943448](https://www.wikidata.org/wiki/Q66943448),
  [photograph](https://commons.wikimedia.org/wiki/File:MontemorVelho-CCBY-4.jpg),
  [heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70442).
- **Sé de Santarém.** The four-vertex OSM footprint (166962184) and
  23.5 m architectural height remain the design controls. R14 already
  supplies five bays and a separate attic. Thin diagonal slabs at
  the upper cheeks stand in for the curving scrolls and the uniform
  shallow niche shapes weaken the contrast across the plaza. The
  10.9 m baked default cannot validate the Baroque façade crest.
  [Wikidata Q3580667](https://www.wikidata.org/wiki/Q3580667),
  [photograph](https://commons.wikimedia.org/wiki/File:Santar%C3%A9m_-_Igreja_do_Semin%C3%A1rio.jpg),
  [baroque inventory](https://baroqueart.museumwnf.org/database_item.php?id=monument%3BBAR%3Bpt%3BMon11%3B4%3Bpt).

Válega was next at the same product. Its geometric split already follows
the surveyed notch between the nave and the separately roofed belfry.
The existing procedural polychrome captures the coverage. The photographs
identify remaining work on figurative tile layout and relief, at a lower
geometric priority than the upper volumes and façade structure selected
above. Linhares and Torres Vedras likewise already distinguish their
main tower or chapel forms.

#### Implementation, integration and limits

Marvila has layered portal mouldings and a more articulated nave. Almedina
uses masonry rings and differentiated profiles at the two passages.
Alporão and Santa Clara-a-Velha separate the chancel and chevet profiles
from the nave. The Sé de Santarém has deeper niche surrounds and shaped
attic scrolls. Montemor-o-Velho uses the irregular clock-tower outline
for the upper storey and roof, with terrain-following curtain courses.

High counts are triangles including instances, followed by mesh objects.
The near, middle and far columns correspond to fixed tiers 0, 1 and 2.
The geometry check found zero cross-material sharing conflicts.

| Site | Near triangles / meshes | Middle triangles / meshes | Far triangles / meshes |
| --- | ---: | ---: | ---: |
| Marvila | 9281 / 13 | 5405 / 10 | 2915 / 7 |
| Almedina | 4554 / 11 | 2846 / 8 | 1754 / 6 |
| Sé de Santarém | 8974 / 10 | 6358 / 8 | 3246 / 6 |
| Santa Clara-a-Velha | 11662 / 13 | 6054 / 10 | 3024 / 7 |
| São João de Alporão | 6213 / 13 | 4009 / 10 | 2259 / 7 |
| Montemor-o-Velho | 29504 / 14 | 22284 / 11 | 13946 / 7 |

Integrate `w344-round22.js`, `w344-round22-churches.js`,
`w344-round8.js`, `w344-faces.js`, `index.js` and `wave8-models.js`
together. `index.js` dispatches the four Centro compositions and the
Wave 8 table dispatches Marvila and Alporão. The changes use existing
OSM claims, surveyed layouts and runtime placement with local v10 tiles.
The headless geometry coverage is in
[`w344-r22.test.js`](../../../test/landmarks-centro/w344-r22.test.js).

Near triangle counts rose by 34.8–92.9% over the audit baseline. Far-tier
growth was 42.5% at Marvila and 35.0% at the Sé. The other four far tiers
stayed within +30%. Rendered frame review and the ANGLE High p95 target
of +0.2 ms remain unverified. These counts describe geometry and mesh
submission only.

#### Daylight verification cameras

The [12 cameras](../../../tools/qa/cameras/polish-w344-r22.json) use
absolute metres, clear weather and 15:00 simulation time. Approach shots
lie on a decoded road centreline farther from the subject than the
close shot. Coimbra's Arco de Almedina approach uses the same-name
segment 121298533. The closest segment, 41222814, enters the gate and
provided no clear candidate for that framing. The close Marvila camera
uses the previous Round 2 coordinates and aims at the entrance.
The Montemor pair uses the unnamed service approach and aims at the
curtain. Distances here are to the camera's aim point.

| Selected model | Approach street and OSM way | Approach m / absolute h | Close m / absolute h |
| --- | --- | ---: | ---: |
| Marvila | Rua 1º de Dezembro (141001803) | 50.8 / 109.03 | 27.4 / 119.54 |
| Almedina | Arco de Almedina (121298533) | 22.6 / 49.16 | 18.4 / 49.26 |
| Sé de Santarém | Praça Sá da Bandeira (577313071) | 53.9 / 111.17 | 24.2 / 110.40 |
| Santa Clara-a-Velha | Rua de Baixo (114451936) | 49.1 / 24.22 | 32.5 / 22.67 |
| São João de Alporão | Rua de São Martinho (958257947) | 26.9 / 106.24 | 23.1 / 106.22 |
| Montemor-o-Velho | Unnamed service road (761039903) | 60.7 / 54.77 | 37.4 / 53.86 |

All 12 final inputs passed `tools/qa/pose-check.mjs` with
`--tiles data/tiles-v10 --fix --out <temporary-file>`. The separate
output matched the input byte for byte. Every original check was
clear and all displacement values were 0 m. The check covers baked
terrain, collision and line of sight. Frame appearance and runtime
replacement geometry are outside the pose-check scope.

#### Full ranking

The place column is the nearest marker with distance in metres. Road
lists nearest street or track distance in metres and the OSM way ID.
Bldg is the count within 150 m. Ray means the sample found a clear
approach. Q and F/P are historical. The three triangle counts are from
the pre-Round 22 working code. Peer gap is the percentage deficit
against Q's original peer median. A compact role list identifies what
the mesh measurements cover. Dedicated factory routes without role
labels are listed as surveyed parts. The national registry holds the other protected sites listed above.

| Rank | Centro landmark ID | V × D | Place, m | Road, m / ID | Bldg / ray | Q / F% / P% | High triangles | Peer gap | Reason / disposition |
| ---: | --- | ---: | --- | --- | ---: | ---: | ---: | ---: | --- |
| 1 | arco-de-almedina | 5 × 5 = 25 | Alta, 220 | 6 / 41222814 | 469 / yes | 40.05 / 46 / 100 | 3378 / 2082 / 1446 | 53.6% | **Selected.** Two through-passages already exist. Square spandrel slabs and a plain upper band understate the ring stones and the difference between the tower and lower barbacã. |
| 2 | igreja-de-marvila-santarem | 5 × 5 = 25 | Marvila, 122 | 14 / 141001803 | 50 / yes | 40.22 / 74 / 100 | 5290 / 3990 / 2046 | 50% | **Selected.** The Manueline portal is backed shallow relief in a mostly continuous outer shell. Side bays share one spacing and an unbroken run of tiled roof. |
| 3 | jardim-botanico-de-coimbra | 5 × 5 = 25 | Alta, 462 | 53 / 286189077 | 38 / yes | 39.38 / 42 / 100 | 5278 / 4390 / 3502 | 36.3% | **Protected.** The surveyed glasshouse already retains its separate bays and entrance. Protected university site. |
| 4 | praca-da-republica-tomar | 5 × 5 = 25 | Tomar, 6 | 19 / 94828995 | 26 / yes | 42.15 / 59 / 21 | 8037 / 8037 / 8037 | 20.5% | **Protected.** The square already has a dedicated municipal frontage and separate paving. Protected Tomar site. |
| 5 | igreja-de-sao-joao-de-alporao | 5 × 4 = 20 | Marvila, 235 | 14 / 958257947 | 64 / yes | 36.37 / 54 / 100 | 4497 / 3625 / 1879 | 52.4% | **Selected.** One ridge spans the rounded chancel and main nave. The portal and rose are backed relief. |
| 6 | mosteiro-santa-clara-a-velha | 5 × 4 = 20 | Santa Clara, 494 | 42 / 114451936 | 108 / yes | 35.14 / 63 / 100 | 6614 / 5542 / 2728 | 37.5% | **Selected.** The 20.23 × 59.15 m plan is one gabled shell, including the chevet. Side windows and stepped buttresses repeat a single template. |
| 7 | castelo-de-montemor-o-velho | 5 × 4 = 20 | Montemor-o-Velho, 340 | 8 / 761039903 | 26 / yes | 36.61 / 61 / 100 | 15298 / 14710 / 13592 | 0% | **Selected.** The four-storey clock tower has a rectangular crown and roof over an irregular eight-vertex OSM ring. Straight wall strips give weak breaks between enclosure bays. |
| 8 | se-de-santarem | 4 × 5 = 20 | Santarém, 113 | 39 / 577313071 | 8 / yes | 39.22 / 71 / 100 | 6378 / 4686 / 2404 | 39.6% | **Selected.** Five R14 front bays and the distinct attic survive. The diagonal cheek wedges stand in for the concave volutes, and the saint niches and window reveals have shallow single-piece backing. |
| 9 | igreja-matriz-de-valega | 5 × 4 = 20 | Válega, 163 | 29 / 150180736 | 39 / yes | 36.81 / 73 / 100 | 6771 / 5327 / 2649 | 36% | The nave and hipped belfry already separate at the surveyed notch. The existing face panel uses procedural colour in place of the documented figurative tile layout. |
| 10 | castelo-de-linhares-da-beira | 5 × 4 = 20 | Linhares, 97 | 51 / 202670805 | 25 / yes | 38.13 / 67 / 100 | 7276 / 5932 / 5252 | 0% | Elevated entrance, corbels, merlons and a four-sided keep roof already distinguish the tower. Wall runs still use repeated strip masonry. |
| 11 | castelo-de-torres-vedras | 5 × 4 = 20 | Torres Vedras, 178 | 35 / 150090299 | 27 / yes | 35.42 / 70 / 100 | 12270 / 10938 / 8588 | 0% | An articulated church and separate bell apertures already sit inside the generic curtain. |
| 12 | castelo-de-leiria | 5 × 4 = 20 | Leiria, 372 | 57 / 270628319 | 91 / yes | 35.03 / 65 / 100 | 24552 / 22440 / 18568 | 0% | The palace has separate pointed arcades and the other surveyed towers remain distinct. Remaining generic cues are mostly the courtyard curtains. |
| 13 | museu-santa-joana | 5 × 4 = 20 | Misericórdia, 105 | 34 / 135440071 | 56 / yes | 34.63 / 52 / 3 | 19335 / 13571 / 6279 | 0% | Dormitory lights and entrance are separate face treatments, with a retained cloister court and a raised chapel screen. The long wall runs remain repetitive. |
| 14 | castelo-mendo | 5 × 4 = 20 | Castelo Mendo, 266 | 24 / 626434547 | 41 / yes | 34.95 / 7 / 100 | 5888 / 5312 / 5264 | 41.1% | W288 cuts gate openings at mapped nodes, follows outer and summit traces, and differentiates the chapel and keep as low ruins. The dominant stone share is consistent with the surviving masonry. |
| 15 | museu-nacional-de-machado-de-castro | 5 × 4 = 20 | Alta, 56 | 20 / 201639848 | 206 / yes | 33.51 / 70 / 39 | 14051 / 9899 / 6501 | 8.9% | Distinct church, belfry, historic arcade and modern wing already have their own treatment. |
| 16 | jardim-do-paco-episcopal | 5 × 4 = 20 | Castelo Branco, 232 | 40 / 1217535676 | 71 / yes | 33.85 / 50 / 1 | 26292 / 26292 / 26292 | 0% | The garden already separates the terraces, three stairs, parterres and fountain. Repeated statues and stairs explain the identical tiers. |
| 17 | palheiros-da-costa-nova | 4 × 4 = 16 | Costa Nova, 82 | 14 / 54613281 | 19 / yes | 35.1 / 0 / 100 | 2384 / 2024 / 1664 | 76% | striped house with small share of broad vertical faces. |
| 18 | torre-de-dornes | 4 × 4 = 16 | Dornes, 77 | 14 / 351529652 | 8 / yes | 36.98 / 85 / 100 | 1026 / 530 / 506 | 63.2% | 3 surveyed parts with wide vertical faces. |
| 19 | teatro-viriato | 4 × 4 = 16 | Viseu, 620 | 21 / 511129006 | 202 / yes | 35.23 / 55 / 100 | 5966 / 3854 / 2086 | 39.4% | teatro viriato with some broad vertical faces. |
| 20 | museu-nacional-ferroviario | 4 × 4 = 16 | Entroncamento, 528 | 27 / 125672244 | 9 / yes | 33.11 / 51 / 63 | 6777 / 4293 / 2037 | 31.9% | museu nacional ferroviario with mostly box instances. |
| 21 | mosteiro-de-santa-maria-de-seica | 4 × 4 = 16 | Seiça, 102 | 26 / 590485636 | 3 / yes | 37.99 / 74 / 75 | 10276 / 6904 / 4076 | 20% | mosteiro de santa maria de seica with wide vertical faces. |
| 22 | castelo-de-penela | 4 × 4 = 16 | Penela, 200 | 11 / 769876352 | 7 / yes | 34.52 / 56 / 100 | 10161 / 9041 / 7531 | 4.7% | wall, chapel with some broad vertical faces. |
| 23 | castelo-de-marialva | 4 × 4 = 16 | Marialva, 433 | 58 / 431249981 | 4 / yes | 36.27 / 71 / 100 | 14464 / 12948 / 11092 | 0% | medieval wall, masonry path, keep with wide vertical faces. |
| 24 | castelo-de-abrantes | 4 × 4 = 16 | Abrantes, 280 | 65 / 182936710 | 18 / yes | 35.82 / 72 / 100 | 19298 / 15266 / 11924 | 0% | medieval wall, bastion, abrantes keep with wide vertical faces. |
| 25 | mosteiro-de-lorvao | 4 × 4 = 16 | Lorvão, 159 | 35 / 278256347 | 0 / yes | 35.5 / 61 / 5 | 19717 / 14497 / 8439 | 0% | lorvao with wide vertical faces. |
| 26 | torre-de-menagem-da-guarda | 4 × 4 = 16 | Guarda, 444 | 46 / 177352037 | 6 / yes | 34.75 / 43 / 2 | 4569 / 1965 / 829 | 0% | keep with little sloping surface. |
| 27 | castelo-do-sabugal | 4 × 4 = 16 | Sabugal, 394 | 33 / 754349407 | 2 / yes | 33.94 / 78 / 6 | 12904 / 11464 / 7888 | 0% | sabugal, five corner keep, keep with wide vertical faces. |
| 28 | cais-dos-moliceiros-aveiro | 5 × 3 = 15 | Aveiro, 133 | 12 / 269974952 | 194 / yes | 32.45 / 0 / 100 | 2388 / 1848 / 1248 | 62.5% | moliceiro pier with small share of broad vertical faces. |
| 29 | miradouro-do-sitio-da-nazare | 5 × 3 = 15 | Nazaré, 552 | 23 / 412765045 | 37 / yes | 66.38 / 60 / 10 | 3268 / 2116 / 1516 | 25.8% | R18 rebuilt. lookout, sitio parapet with wide vertical faces. |
| 30 | casa-do-passal | 5 × 3 = 15 | Cabanas de Viriato, 48 | 16 / 1172019903 | 32 / yes | 28.93 / 43 / 100 | 7484 / 5144 / 2444 | 24% | casa do passal with some broad vertical faces. |
| 31 | termas-de-luso | 5 × 3 = 15 | Luso, 87 | 13 / 857589426 | 67 / yes | 29.45 / 52 / 100 | 8392 / 5308 / 2236 | 15.7% | spa with some broad vertical faces. |
| 32 | capela-da-vista-alegre | 5 × 3 = 15 | Vista Alegre, 134 | 24 / 1419605398 | 33 / yes | 29.92 / 53 / 100 | 8094 / 5982 / 3258 | 14.2% | vista chapel, vista tower with some broad vertical faces. |
| 33 | estacao-ferroviaria-de-vilar-formoso | 5 × 3 = 15 | Vilar Formoso, 447 | 13 / 157872617 | 48 / yes | 27.22 / 48 / 100 | 8649 / 5737 / 2409 | 10.3% | estacao ferroviaria de vilar formoso with some broad vertical faces. |
| 34 | se-nova-de-coimbra | 5 × 3 = 15 | Alta, 189 | 52 / 15117448 | 158 / yes | 32.38 / 69 / 21 | 16360 / 12112 / 7122 | 10.1% | se nova with wide vertical faces. |
| 35 | biblioteca-joanina | 5 × 3 = 15 | Alta, 178 | 23 / 247343093 | 169 / yes | 28.18 / 53 / 100 | 8873 / 4873 / 2337 | 9.8% | **Protected.** library with mostly box instances. |
| 36 | torre-sineira-da-se-de-leiria | 5 × 3 = 15 | Leiria, 321 | 7 / 270628318 | 138 / yes | 30.72 / 42 / 100 | 4218 / 2226 / 1258 | 7.7% | torre sineira da se de leiria with mostly box instances. |
| 37 | teatro-aveirense | 5 × 3 = 15 | Aveiro, 50 | 20 / 55822713 | 54 / yes | 31.87 / 57 / 14 | 9444 / 4344 / 1434 | 5.1% | teatro aveirense with mostly box instances. |
| 38 | museu-do-vidro | 5 × 3 = 15 | Marinha Grande, 311 | 37 / 841110761 | 38 / yes | 30.5 / 49 / 100 | 9642 / 6734 / 4494 | 2% | palace with mostly box instances. |
| 39 | castelo-e-muralhas-de-obidos | 5 × 3 = 15 | Óbidos, 163 | 29 / 438984907 | 65 / yes | 55.19 / 64 / 1 | 64704 / 55016 / 34100 | 0% | **Protected.** obidos keep, wall, town gate with wide vertical faces. |
| 40 | fortaleza-de-almeida | 5 × 3 = 15 | Almeida, 172 | 14 / 98870499 | 41 / yes | 55.07 / 96 / 100 | 13645 / 11629 / 10045 | 0% | R19 rebuilt. almeida gate, almeida bastion with wide vertical faces. |
| 41 | pontes-do-forum-aveiro | 5 × 3 = 15 | Misericórdia, 127 | 11 / 131114459 | 109 / yes | 53.12 / 0 / 1 | 10440 / 5400 / 2160 | 0% | R18 rebuilt. forum bridge, ribbon bridge with little sloping surface. |
| 42 | mosteiro-de-alcobaca | 5 × 3 = 15 | Alcobaça, 493 | 36 / 1119710858 | 31 / yes | 32.91 / 75 / 70 | 22482 / 18002 / 14280 | 0% | **Protected.** alcobaca church, alcobaca front, cloister with wide vertical faces. |
| 43 | mosteiro-santa-clara-a-nova | 5 × 3 = 15 | Santa Clara, 212 | 27 / 37143783 | 83 / yes | 32.22 / 71 / 11 | 20583 / 14759 / 10175 | 0% | clara nova, monastery with wide vertical faces. |
| 44 | castelo-rodrigo | 5 × 3 = 15 | Castelo Rodrigo, 86 | 41 / 379591780 | 127 / yes | 32.08 / 58 / 68 | 13139 / 10871 / 7565 | 0% | castelejo ruin, rodrigo church, simple belfry with some broad vertical faces. |
| 45 | castelo-de-porto-de-mos | 5 × 3 = 15 | Porto de Mós, 119 | 20 / 145419965 | 56 / yes | 31.18 / 69 / 13 | 11202 / 7758 / 3922 | 0% | porto mos, green spire, keep with wide vertical faces. |
| 46 | antiga-capitania-de-aveiro | 5 × 3 = 15 | Aveiro, 144 | 29 / 269974952 | 164 / yes | 30.01 / 57 / 100 | 11576 / 7136 / 2972 | 0% | capitania with mostly box instances. |
| 47 | fabrica-da-vista-alegre | 5 × 3 = 15 | Vista Alegre, 109 | 30 / 1419605400 | 31 / yes | 29.54 / 62 / 21 | 17514 / 11650 / 7026 | 0% | vista museum, vista factory, vista theatre with wide vertical faces. |
| 48 | santa-maria-maior-covilha | 5 × 3 = 15 | Covilhã, 132 | 16 / 137278670 | 49 / yes | 29.45 / 65 / 100 | 10115 / 6463 / 3485 | 0% | covilha tile church with wide vertical faces. |
| 49 | convento-de-sao-francisco-coimbra | 5 × 3 = 15 | Santa Clara, 328 | 65 / 144161309 | 86 / yes | 29.41 / 65 / 100 | 25872 / 16512 / 7616 | 0% | convent, church with wide vertical faces. |
| 50 | igreja-da-misericordia-de-viseu | 5 × 3 = 15 | Viseu, 341 | 20 / 33152076 | 166 / yes | 28.93 / 64 / 100 | 12639 / 7523 / 4053 | 0% | rococo with wide vertical faces. |
| 51 | paco-das-escolas | 5 × 3 = 15 | Alta, 101 | 26 / 51283655 | 164 / yes | 28.47 / 61 / 30 | 18531 / 13519 / 8117 | 0% | **Protected.** university, chapel with wide vertical faces. |
| 52 | hotel-astoria-coimbra | 5 × 3 = 15 | Alta, 378 | 10 / 300878962 | 250 / yes | 28.37 / 42 / 33 | 10608 / 7056 / 5280 | 0% | hotel astoria coimbra with mostly box instances. |
| 53 | igreja-sao-joao-baptista-tomar | 5 × 3 = 15 | Tomar, 52 | 19 / 118952692 | 27 / yes | 28.22 / 59 / 100 | 12844 / 10808 / 7570 | 0% | **Protected.** tomar church, tomar belfry with some broad vertical faces. |
| 54 | mosteiro-de-santa-cruz | 5 × 3 = 15 | Coimbra, 44 | 23 / 51287163 | 400 / yes | 27.8 / 57 / 100 | 18201 / 13493 / 6797 | 0% | manueline, monastery with some broad vertical faces. |
| 55 | se-de-viseu | 5 × 3 = 15 | Viseu, 370 | 29 / 288435298 | 245 / yes | 27.39 / 59 / 100 | 14052 / 10160 / 5460 | 0% | viseu cathedral with some broad vertical faces. |
| 56 | se-de-aveiro | 5 × 3 = 15 | Misericórdia, 138 | 18 / 160359786 | 28 / yes | 27.18 / 60 / 100 | 10938 / 6286 / 3288 | 0% | aveiro cathedral with wide vertical faces. |
| 57 | torre-das-cabacas | 5 × 3 = 15 | Marvila, 232 | 13 / 958257947 | 66 / yes | 27.16 / 50 / 17 | 7111 / 5235 / 3147 | 0% | tower with some broad vertical faces. |
| 58 | hospital-termal-caldas | 5 × 3 = 15 | Caldas da Rainha, 479 | 23 / 430796458 | 113 / yes | 27.05 / 52 / 100 | 14390 / 9874 / 4994 | 0% | thermal hospital, populo with mostly box instances. |
| 59 | sinagoga-de-tomar | 4 × 3 = 12 | Tomar, 121 | 11 / 292062581 | 24 / yes | 75.68 / 95 / 100 | 2724 / 1064 / 640 | 66.3% | **Protected.** synagogue with wide vertical faces. |
| 60 | castelo-da-lousa | 3 × 4 = 12 | Casal Novo, 873 | 17 / 81918108 | 4 / yes | 37.87 / 33 / 3 | 3201 / 2901 / 2029 | 56% | walls, keep with little sloping surface. |
| 61 | casino-da-figueira-da-foz | 4 × 3 = 12 | Figueira da Foz, 677 | 28 / 177383215 | 30 / yes | 50.33 / 43 / 0 | 5879 / 4739 / 2899 | 53.6% | Reviewed. The latest reviewed front is opaque behind the undulating screen. The glazed lobby is separate. |
| 62 | castelo-de-longroiva | 4 × 3 = 12 | Longroiva, 152 | 23 / 1319054011 | 3 / yes | 51.76 / 83 / 1 | 4868 / 3244 / 1816 | 52.1% | R19 rebuilt. castelo de longroiva with wide vertical faces. |
| 63 | barragem-da-aguieira | 3 × 4 = 12 | Aguieira, 761 | 35 / 159076639 | 2 / yes | 35.34 / 92 / 100 | 4184 / 1408 / 712 | 49.5% | dam crest, dam outline, powerhouse with wide vertical faces. |
| 64 | moinho-do-papel | 4 × 3 = 12 | Leiria, 669 | 9 / 839549220 | 43 / yes | 65.52 / 64 / 100 | 5974 / 2646 / 926 | 39.3% | R17 rebuilt. mill with wide vertical faces. |
| 65 | barragem-do-cabril | 3 × 4 = 12 | Vale de Góis, 729 | 30 / 439910525 | 2 / yes | 33.61 / 93 / 12 | 3744 / 1090 / 824 | 29.1% | dam crest, dam outline, powerhouse with wide vertical faces. |
| 66 | aldeia-do-piodao | 4 × 3 = 12 | Piódão, 37 | 16 / 844611473 | 9 / yes | 29.1 / 66 / 100 | 7752 / 3108 / 2052 | 22.1% | 19 surveyed parts with wide vertical faces. |
| 67 | barragem-de-castelo-do-bode | 4 × 3 = 12 | Castelo do Bode, 370 | 37 / 37076136 | 6 / yes | 29.96 / 91 / 100 | 4407 / 1521 / 987 | 16.5% | dam crest, dam outline, powerhouse with wide vertical faces. |
| 68 | museu-do-caramulo | 4 × 3 = 12 | Caramulo, 506 | 17 / 223176274 | 5 / yes | 32.04 / 63 / 16 | 15425 / 8825 / 3257 | 11.9% | museum with wide vertical faces. |
| 69 | igreja-matriz-de-cortegaca | 4 × 3 = 12 | Cortegaça, 493 | 25 / 313416455 | 18 / yes | 27.44 / 50 / 100 | 9547 / 7027 / 3937 | 9.6% | igreja matriz de cortegaca with some broad vertical faces. |
| 70 | castelo-de-pombal | 4 × 3 = 12 | Pombal, 389 | 25 / 813341327 | 12 / yes | 28.17 / 45 / 3 | 9991 / 8695 / 5391 | 1.7% | keep, pombal wall with little sloping surface. |
| 71 | aqueduto-dos-pegoes | 4 × 3 = 12 | Uchas, 480 | 32 / 584283353 | 0 / yes | 51.33 / 36 / 10 | 21786 / 20222 / 9170 | 0% | **Protected.** R18 uses projecting arch rings, continuous intrados and lower pointed arches under the surveyed double-deck section. |
| 72 | fortaleza-de-peniche | 3 × 4 = 12 | Peniche, 466 | 80 / 138744940 | 22 / yes | 34.64 / 64 / 100 | 14146 / 10294 / 7726 | 0% | peniche block, bastion, round bastion with wide vertical faces. |
| 73 | castelo-de-monsanto | 3 × 4 = 12 | Monsanto, 335 | 211 / 1115700612 | 1 / yes | 33.64 / 47 / 100 | 10666 / 9906 / 8896 | 0% | wall, chapel with mostly box instances. |
| 74 | castelo-de-torres-novas | 4 × 3 = 12 | Torres Novas, 96 | 54 / 662947656 | 4 / yes | 32.18 / 62 / 1 | 7822 / 7126 / 4986 | 0% | enclosure, wall, keep with wide vertical faces. |
| 75 | aldeia-de-monsanto | 4 × 3 = 12 | Monsanto, 100 | 5 / 383375190 | 4 / yes | 29.72 / 47 / 100 | 12675 / 9435 / 5463 | 0% | lucano, boulder house, granite house with mostly box instances. |
| 76 | museu-de-leiria | 4 × 3 = 12 | Leiria, 473 | 67 / 144558084 | 71 / yes | 29.63 / 65 / 100 | 27345 / 14665 / 6365 | 0% | convent, church with wide vertical faces. |
| 77 | palacio-da-quinta-da-cardiga | 4 × 3 = 12 | Quinta da Cardiga, 65 | 36 / 565060620 | 13 / yes | 29.22 / 64 / 92 | 18103 / 14899 / 7311 | 0% | palacio da quinta da cardiga with wide vertical faces. |
| 78 | santuario-da-nazare | 4 × 3 = 12 | Nazaré, 646 | 18 / 151963020 | 56 / yes | 27.63 / 62 / 100 | 17405 / 12421 / 6521 | 0% | nazare sanctuary with wide vertical faces. |
| 79 | ermida-da-memoria-nazare | 5 × 2 = 10 | Nazaré, 548 | 15 / 412765045 | 40 / yes | 40.89 / 0 / 100 | 1860 / 1186 / 730 | 82.4% | R20 rebuilt. ermida with small share of broad vertical faces. |
| 80 | porta-romana-de-idanha-a-velha | 5 × 2 = 10 | Idanha-a-Velha, 54 | 5 / 219917418 | 47 / yes | 45.23 / 0 / 5 | 3712 / 2344 / 2088 | 63.5% | R19 rebuilt. roman gate with little sloping surface. |
| 81 | catedral-de-idanha-a-velha | 5 × 2 = 10 | Idanha-a-Velha, 87 | 12 / 219921475 | 39 / yes | 46.46 / 78 / 100 | 3792 / 2824 / 1668 | 62.3% | R19 rebuilt. idanha cathedral with wide vertical faces. |
| 82 | castelo-de-castelo-novo | 5 × 2 = 10 | Castelo Novo, 75 | 18 / 219498012 | 78 / yes | 44.68 / 63 / 2 | 6492 / 5436 / 3528 | 49.7% | R20 rebuilt. novo curtain, novo keep, pinhel clock with wide vertical faces. |
| 83 | castelo-de-pinhel | 5 × 2 = 10 | Pinhel, 386 | 29 / 606848639 | 93 / yes | 49.02 / 46 / 36 | 5137 / 4717 / 4621 | 48.6% | Reviewed. The W288 hollow keep, cut openings and paired Manueline light are bespoke geometry. |
| 84 | sinagoga-bet-eliahu | 5 × 2 = 10 | Belmonte, 338 | 16 / 628976406 | 62 / yes | 46.49 / 61 / 100 | 3236 / 2238 / 1066 | 38.1% | R19 rebuilt. sinagoga bet eliahu with wide vertical faces. |
| 85 | castelo-de-belmonte | 5 × 2 = 10 | Belmonte, 301 | 34 / 163145176 | 98 / yes | 49.4 / 69 / 0 | 8002 / 6738 / 4634 | 38% | R19 rebuilt. belmonte wall with wide vertical faces. |
| 86 | torre-de-anto | 5 × 2 = 10 | Coimbra, 162 | 9 / 51283604 | 407 / yes | 25.02 / 46 / 100 | 4173 / 2705 / 1201 | 8.7% | torre de anto with some broad vertical faces. |
| 87 | igreja-matriz-de-seia | 5 × 2 = 10 | Seia, 40 | 16 / 456682794 | 119 / yes | 25.69 / 46 / 100 | 10049 / 7405 / 4049 | 4.9% | seia with some broad vertical faces. |
| 88 | aqueduto-de-sao-sebastiao | 5 × 2 = 10 | Alta, 514 | 10 / 14382138 | 93 / yes | 46.8 / 13 / 100 | 9582 / 8758 / 4042 | 0% | R18 rebuilt. garden aqueduct with mostly box instances. |
| 89 | aveiro-arte-nova | 5 × 2 = 10 | Largo do Rossio, 94 | 15 / 135412553 | 247 / yes | 44.7 / 61 / 90 | 9955 / 9955 / 9955 | 0% | Reviewed. Bespoke canal elevations already differentiate bay profiles, painted surfaces and relief. |
| 90 | aqueduto-da-usseira | 5 × 2 = 10 | Pinhal, 564 | 9 / 299058947 | 39 / yes | 44.58 / 0 / 100 | 45182 / 41450 / 18266 | 0% | **Protected.** usseira aqueduct with mostly box instances. |
| 91 | muralhas-e-portas-de-trancoso | 5 × 2 = 10 | Trancoso, 138 | 10 / 389229461 | 96 / yes | 41.76 / 68 / 21 | 35526 / 29330 / 23882 | 0% | R20 rebuilt. medieval wall, trancoso keep, keep with wide vertical faces. |
| 92 | castelo-de-sortelha | 5 × 2 = 10 | Sortelha, 436 | 23 / 304275851 | 76 / yes | 41.18 / 63 / 100 | 11701 / 10905 / 10261 | 0% | R20 rebuilt. keep, wall, town gate with wide vertical faces. |
| 93 | claustro-da-manga | 5 × 2 = 10 | Coimbra, 112 | 37 / 14007891 | 267 / yes | 26.91 / 0 / 100 | 5224 / 5224 / 5224 | 0% | temple with small share of broad vertical faces. Identical LOD counts. |
| 94 | mosteiro-de-celas | 5 × 2 = 10 | Celas, 238 | 25 / 918756736 | 137 / yes | 26.59 / 51 / 100 | 13290 / 9538 / 4774 | 0% | celas, celas church, cloister gazebo with some broad vertical faces. |
| 95 | se-de-castelo-branco | 5 × 2 = 10 | Castelo Branco, 79 | 32 / 34310933 | 169 / yes | 26.57 / 59 / 100 | 14734 / 10606 / 5580 | 0% | se de castelo branco with some broad vertical faces. |
| 96 | se-da-guarda | 5 × 2 = 10 | Guarda, 271 | 26 / 125315266 | 58 / yes | 26.53 / 52 / 100 | 14999 / 10503 / 5521 | 0% | guarda cathedral with some broad vertical faces. |
| 97 | mercado-santana-leiria | 5 × 2 = 10 | Leiria, 103 | 24 / 1354384621 | 102 / yes | 26.42 / 58 / 13 | 15582 / 10986 / 5094 | 0% | mercado santana leiria with some broad vertical faces. |
| 98 | ascensor-da-nazare | 5 × 2 = 10 | Nazaré, 436 | 5 / 344575533 | 55 / yes | 26.14 / 33 / 100 | 11984 / 10344 / 7872 | 0% | funicular tunnel, funicular track, funicular loop with mostly box instances. |
| 99 | igreja-matriz-da-golega | 5 × 2 = 10 | Golegã, 20 | 19 / 130309449 | 25 / yes | 25.81 / 61 / 100 | 10566 / 5938 / 2944 | 0% | igreja matriz da golega with wide vertical faces. |
| 100 | se-de-leiria | 5 × 2 = 10 | Leiria, 269 | 22 / 686731019 | 146 / yes | 25.77 / 65 / 100 | 17737 / 13405 / 6573 | 0% | cathedral, cloister with wide vertical faces. |
| 101 | igreja-da-graca-santarem | 5 × 2 = 10 | Marvila, 181 | 18 / 140594742 | 63 / yes | 24.74 / 52 / 100 | 12994 / 8846 / 3900 | 0% | graca with some broad vertical faces. |
| 102 | capela-de-sao-goncalinho | 5 × 2 = 10 | Beira Mar, 103 | 12 / 1194047124 | 519 / yes | 24.58 / 44 / 71 | 3444 / 2024 / 1248 | 0% | goncalinho with some broad vertical faces. |
| 103 | estacao-de-coimbra-a | 5 × 2 = 10 | Baixa, 275 | 25 / 256114241 | 158 / yes | 24.09 / 45 / 100 | 15578 / 10630 / 4774 | 0% | estacao de coimbra a with some broad vertical faces. |
| 104 | se-velha-de-coimbra | 5 × 2 = 10 | Alta, 71 | 15 / 411360582 | 293 / yes | 23.19 / 55 / 57 | 13672 / 11440 / 6270 | 0% | romanesque, cloister with some broad vertical faces. |
| 105 | santa-maria-dos-olivais-tomar | 5 × 2 = 10 | Santa Maria dos Olivais, 379 | 33 / 135191623 | 26 / yes | 22.57 / 45 / 100 | 11638 / 7298 / 4172 | 0% | **Protected.** santa maria dos olivais tomar with some broad vertical faces. |
| 106 | balcoes-da-praca-rodrigues-lobo | 5 × 2 = 10 | Leiria, 114 | 19 / 686731032 | 213 / yes | 21.88 / 70 / 100 | 9953 / 8225 / 6641 | 0% | surveyed building with wide vertical faces. |
| 107 | torre-do-relogio-de-almeida | 5 × 2 = 10 | Almeida, 34 | 27 / 491983668 | 91 / yes | 21.32 / 33 / 100 | 5485 / 3833 / 2121 | 0% | torre do relogio de almeida with small share of broad vertical faces. |
| 108 | capelinha-das-aparicoes | 3 × 3 = 9 | Fátima, 930 | 15 / 1468494602 | 22 / yes | 76.59 / 64 / 6 | 2760 / 2168 / 1200 | 73.9% | R17 rebuilt. shelter, chapel with wide vertical faces. |
| 109 | forte-de-santa-catarina-figueira | 3 × 3 = 9 | Figueira da Foz, 907 | 55 / 1059944259 | 5 / yes | 73.54 / 68 / 31 | 4729 / 3809 / 1717 | 53.5% | R17 rebuilt. bastion with wide vertical faces. |
| 110 | torre-do-relogio-da-figueira-da-foz | 3 × 3 = 9 | Figueira da Foz, 964 | 20 / 107960100 | 23 / yes | 32.1 / 15 / 69 | 2138 / 2042 / 1298 | 48.8% | torre do relogio da figueira da foz with small share of broad vertical faces. |
| 111 | estadio-cidade-de-coimbra | 3 × 3 = 9 | Solum, 348 | 116 / 14489825 | 1 / yes | 30.01 / 44 / 3 | 6375 / 6243 / 5883 | 42.2% | stadium, athletics, stadium annex with little sloping surface. |
| 112 | forte-de-sao-miguel-arcanjo | 3 × 3 = 9 | Nazaré, 1300 | 37 / 1252629417 | 0 / yes | 51.31 / 30 / 4 | 7698 / 6398 / 3222 | 24.2% | R17 rebuilt. coastal fort, fort light with little sloping surface. |
| 113 | museu-da-ceramica-caldas | 3 × 3 = 9 | Caldas da Rainha, 918 | 29 / 132051397 | 19 / yes | 29.02 / 57 / 100 | 8265 / 5557 / 2477 | 14.3% | villa with some broad vertical faces. |
| 114 | portas-do-sol-santarem | 3 × 3 = 9 | Santa Iria da Ribeira de Santarém, 456 | 82 / 140504628 | 18 / yes | 56.12 / 68 / 1 | 12484 / 10756 / 7060 | 0% | R18 rebuilt. medieval wall, lookout with wide vertical faces. |
| 115 | farol-do-cabo-carvoeiro | 3 × 3 = 9 | Peniche, 2532 | 9 / 1024623236 | 12 / yes | 55.45 / 71 / 5 | 10817 / 6185 / 2789 | 0% | R17 rebuilt. keeper and tower, lamp with wide vertical faces. |
| 116 | farol-do-penedo-da-saudade | 3 × 3 = 9 | São Pedro de Moel, 691 | 21 / 4453055 | 5 / yes | 54.14 / 74 / 98 | 9275 / 5615 / 2687 | 0% | R17 rebuilt. tower, keepers with wide vertical faces. |
| 117 | conimbriga | 3 × 3 = 9 | Condeixa-a-Velha, 384 | 81 / 121149120 | 5 / yes | 50.65 / 77 / 0 | 6194 / 5246 / 3998 | 0% | R18 rebuilt. roman wall, roman foundation, roman villa with wide vertical faces. |
| 118 | paco-dos-condes-de-ourem | 3 × 3 = 9 | Vales, 692 | 12 / 92048372 | 18 / yes | 32.15 / 74 / 23 | 10633 / 7725 / 3997 | 0% | ourem palace, masonry, ourem tower with wide vertical faces. |
| 119 | pousada-serra-da-estrela | 3 × 3 = 9 | Penhas da Saúde, 2230 | 31 / 980510441 | 0 / yes | 31.44 / 56 / 62 | 16077 / 12321 / 6789 | 0% | pousada serra da estrela with mostly box instances. |
| 120 | chales-das-penhas-douradas | 3 × 3 = 9 | Manteigas, 1953 | 12 / 37142962 | 1 / yes | 28.61 / 46 / 100 | 10597 / 6757 / 4237 | 0% | chalet veranda, chalet, fraga with mostly box instances. |
| 121 | farol-da-berlenga | 3 × 3 = 9 | Peniche, 12988 | 9 / 441503021 | 6 / yes | 27.1 / 37 / 100 | 6940 / 4828 / 2572 | 0% | berlenga light, light quarters with mostly box instances. |
| 122 | biblioteca-universidade-aveiro | 4 × 2 = 8 | São Tiago, 299 | 44 / 145632682 | 3 / yes | 42.31 / 64 / 3 | 6765 / 5901 / 3561 | 32% | Reviewed. The R16 wing retains its separately modelled strip lights and plan under the survey controls. |
| 123 | mercado-municipal-de-santarem | 4 × 2 = 8 | Santarém, 182 | 27 / 1174569968 | 12 / yes | 45.47 / 61 / 100 | 6852 / 5320 / 2968 | 31.2% | R19 rebuilt. mercado municipal de santarem with wide vertical faces. |
| 124 | castelo-de-rodao | 2 × 4 = 8 | Vilas Ruivas, 1570 | 167 / 32840986 | 1 / yes | 38.42 / 46 / 2 | 4022 / 2438 / 594 | 21.7% | castelo de rodao with little sloping surface. |
| 125 | casa-museu-egas-moniz | 4 × 2 = 8 | Congosta, 152 | 15 / 839837526 | 7 / yes | 26.56 / 35 / 100 | 8198 / 6158 / 3170 | 17.6% | casa museu egas moniz with some broad vertical faces. |
| 126 | santuario-do-senhor-jesus-da-pedra | 4 × 2 = 8 | Óbidos, 685 | 34 / 303640083 | 33 / yes | 24.96 / 47 / 46 | 9439 / 7927 / 4123 | 10.7% | **Protected.** santuario do senhor jesus da pedra with some broad vertical faces. |
| 127 | museu-jose-malhoa | 2 × 4 = 8 | Caldas da Rainha, 704 | 78 / 430806961 | 16 / yes | 34.97 / 44 / 3 | 9841 / 6009 / 3041 | 1.1% | museum, entrance with little sloping surface. |
| 128 | roda-do-mouchao | 4 × 2 = 8 | Mouchão, 59 | 7 / 135188289 | 15 / yes | 41.58 / 0 / 12 | 8904 / 5832 / 4224 | 0% | **Protected.** water wheel with small share of broad vertical faces. |
| 129 | forte-sao-joao-baptista-berlenga | 2 × 4 = 8 | Peniche, 12836 | — | 0 / yes | 36.88 / 60 / 39 | 16398 / 13966 / 12062 | 0% | berlenga fort, fort lodging, berlenga arch with wide vertical faces. |
| 130 | santuario-do-senhor-jesus-dos-milagres | 4 × 2 = 8 | Milagres, 147 | 27 / 52492056 | 3 / yes | 25.85 / 53 / 100 | 14865 / 10561 / 6359 | 0% | santuario do senhor jesus dos milagres with some broad vertical faces. |
| 131 | coliseu-figueirense | 4 × 2 = 8 | Praia de Buarcos, 812 | 34 / 174155760 | 50 / yes | 22.41 / 50 / 7 | 15062 / 14002 / 6042 | 0% | coliseu figueirense with little sloping surface. |
| 132 | basilica-da-santissima-trindade | 2 × 3 = 6 | Fátima, 947 | 99 / 1027524172 | 2 / yes | 83.3 / 90 / 4 | 4852 / 2752 / 1948 | 73.3% | R17 rebuilt. basilica with wide vertical faces. |
| 133 | castelo-de-almourol | 2 × 3 = 6 | Tancos, 1266 | 104 / 153767382 | 0 / yes | 27.42 / 50 / 5 | 6270 / 5958 / 4938 | 37.2% | 8 surveyed parts with little sloping surface. |
| 134 | castelo-de-ourem | 3 × 2 = 6 | Vales, 759 | 24 / 669491745 | 23 / yes | 46.5 / 76 / 3 | 7192 / 5440 / 3536 | 29.2% | R19 rebuilt. masonry, keep with wide vertical faces. |
| 135 | santuario-da-encarnacao-leiria | 3 × 2 = 6 | São Romão, 785 | 22 / 268377966 | 24 / yes | 25.01 / 56 / 100 | 10586 / 5826 / 2738 | 0% | santuario da encarnacao leiria with some broad vertical faces. |
| 136 | casa-dos-patudos | 3 × 2 = 6 | Alpiarça, 1187 | 39 / 97852607 | 7 / yes | 23.76 / 48 / 100 | 22898 / 13034 / 5758 | 0% | house with some broad vertical faces. |
| 137 | pacos-do-concelho-viseu | 5 × 1 = 5 | Viseu, 39 | 17 / 627891662 | 129 / yes | 34.59 / 62 / 100 | 6624 / 5904 / 3108 | 33.4% | Reviewed. A dedicated municipal exterior and paving layout are already in W265. |
| 138 | portugal-dos-pequenitos | 5 × 1 = 5 | Santa Clara, 423 | 11 / 17737018 | 131 / yes | 20.62 / 19 / 100 | 9326 / 6978 / 5122 | 5.2% | mini palace, mini tower, mini church with small share of broad vertical faces. |
| 139 | praca-da-fruta | 5 × 1 = 5 | Caldas da Rainha, 374 | 12 / 680082326 | 209 / yes | 19.96 / 0 / 19 | 14208 / 10752 / 9600 | 0% | fruit market with mostly box instances. |
| 140 | antiga-estacao-de-aveiro | 5 × 1 = 5 | Bairro do Vouga, 422 | 24 / 1350349231 | 96 / yes | 19.83 / 32 / 100 | 11345 / 7555 / 3829 | 0% | station with small share of broad vertical faces. |
| 141 | farol-da-barra | 5 × 1 = 5 | Barra, 314 | 49 / 54568692 | 58 / yes | 16.91 / 12 / 96 | 9645 / 8225 / 6137 | 0% | lighthouse base, lighthouse gallery, lighthouse with small share of broad vertical faces. |
| 142 | praca-de-touros-da-nazare | 5 × 1 = 5 | Nazaré, 502 | 28 / 412752284 | 80 / yes | 16.52 / 19 / 11 | 21348 / 20244 / 10328 | 0% | praca de touros da nazare with small share of broad vertical faces. |
| 143 | ponte-pedro-e-ines | 2 × 2 = 4 | Alta, 846 | 215 / 121159030 | 0 / yes | 41.83 / 0 / 59 | 10076 / 7436 / 5264 | 0% | R20 rebuilt. footbridge with mostly box instances. |
| 144 | anfiteatro-romano-de-bobadela | 4 × 1 = 4 | Bobadela, 81 | 39 / 320899863 | 23 / yes | 19.29 / 0 / 2 | 8937 / 6625 / 2513 | 0% | anfiteatro romano de bobadela with little sloping surface. |
| 145 | torre-de-centum-cellas | 3 × 1 = 3 | Colmeal da Torre, 1189 | 25 / 607105402 | 5 / yes | 18.07 / 0 / 1 | 2790 / 2742 / 2634 | 0% | 3 surveyed parts with little sloping surface. |
| 146 | torre-da-serra-da-estrela | 3 × 1 = 3 | Alvoco da Serra, 5568 | 11 / 160540947 | 4 / yes | 16.81 / 0 / 100 | 2824 / 2368 / 1912 | 0% | summit tower, radome with small share of broad vertical faces. |
| 147 | palace-hotel-do-bucaco | 3 × 1 = 3 | Buçaco, 710 | 29 / 22362836 | 14 / yes | 16.15 / 55 / 76 | 17400 / 10188 / 6860 | 0% | 4 surveyed parts with some broad vertical faces. |
| 148 | painel-de-azulejos-do-rossio-viseu | 5 × 0 = 0 | Viseu, 51 | 5 / 33106197 | 147 / yes | 39.11 / 0 / 2 | 1666 / 334 / 202 | 60.2% | Standalone projected tile art. The image plane is intentionally flat. |

### Round 23 (W344)

#### Montemor-o-Velho curtain walls

The [Round 22 capture review](../../../briefs/followup-W344.txt) found
that the curtains still read like vertically boarded fencing and the
extra geometry was difficult to see. Round 23 uses a continuous
surveyed curtain section with coursed limestone on the wall faces,
solid merlons, a lioz walk edge and a 1.59 m nominal wall-walk. The
deck sits 0.22 m below the curtain crest. The two approach curtains
regain the full deck width outside their short bend transitions.
The corner sections and terminal faces share the surveyed lines and
ground controls. The clock-tower geometry uses its surveyed envelope.

Complete model counts at fixed High tiers follow. Triangles include
instances and meshes are submission objects.

| Version | Near triangles / meshes | Middle triangles / meshes | Far triangles / meshes |
| --- | ---: | ---: | ---: |
| R21-equivalent baseline, 39d61e5 | 15298 / 14 | 14710 / 12 | 13592 / 9 |
| R22 | 29504 / 14 | 22284 / 11 | 13946 / 7 |
| R23 | 6722 / 12 | 6510 / 9 | 6240 / 6 |

The final near tier uses 77.2% fewer triangles than R22 and 56.1% fewer
than R21. The focused Centro verification passed 7 of 7 tests, including
the existing quality18 control.

#### What the two R22 cameras show

The [replay](../../../test/landmarks-centro/w344-r23-views.mjs) expands
the runtime model and depth-tests front-facing triangles on a 320 × 180
grid with the capture's 67° vertical field of view. It uses the two
[Round 22 poses](../../../tools/qa/cameras/polish-w344-r22.json), a v10
L0 placement datum of 47.76 m, and baked terrain, Buildings and Heritage
geometry. For mapped Landscape walls it tests both the coarse and
detailed shape as a conservative occupancy proxy. The replay covers
geometry and occlusion. Rendered materials, planting and lighting
are outside this control.

| Geometry at the nearest depth | Approach | Close |
| --- | ---: | ---: |
| Camera distance to anchor, m | 60.68 | 37.37 |
| Camera azimuth from grid north, degrees | 64.25 | 68.75 |
| Model alone, pixels | 11501 | 27867 |
| Model after scene occlusion, pixels | 8595 | 23548 |
| Curtain faces | 7764 | 21860 |
| Merlons | 409 | 965 |
| Coping | 7 | 13 |
| Wall-walk edge | 402 | 681 |
| Wall-walk deck | 4 | 1 |
| Keep 7169080601 | 9 | 28 |
| Terrain over isolated model | 617 | 4178 |
| Unclaimed Heritage over isolated model | 2289 | 141 |
| Buildings and Landscape wall proxy over isolated model | 0 | 0 |

Ways 115109056 and 759203569 face the cameras and supply the
surviving curtain area. The centre ray meets the walk edge of
115109056 in the approach and its face in the close view. The walk
edge runs across columns 146–319 and 136–319, respectively.
The shallow overhead angle exposes the edge as a distinct band
and only a few pixels of the deck surface. Merlons contribute
117 and 190 sky-adjacent pixels. The keep contributes 5 and 9.
The clock tower is 144.8° and 146.7° off-axis and outside both frames.

Local tile 0/0/-92/110 contains city-wall geometry along the
surveyed traces. The runtime Heritage mask covers the eleven owned
ways when the Montemor landmark is active, and all three building
parts in v10 carry its landmark key and flag. As a sensitivity
control, drawing the owned wall meshes again puts them foremost
over 1112 approach pixels and 1686 close pixels. The active replay's
unclaimed Heritage occlusion is mostly ways 767835074 and 768489322
on the approach, and 767835027 and 767835076 in the close view.
The source IDs and counts are printed by the replay.

#### Isolated ANGLE timing

Run the replay with `--angle` for a 1920 × 1080 off-screen comparison
using the existing `AngleMill.cs` harness on ANGLE/D3D11
(NVIDIA GeForce RTX 5080). It compares the R21 baseline factory at
`39d61e5` with the current model at fixed High near. Model triangles
use their world transforms and are clipped at a 1 m near plane
before entering the harness. The stream counts reflect this clipping
and differ from full model counts. The harness warms up then times
100 alternating pairs of 16 scene submissions, divided by 16, around `glFinish`.
Paired p95 is the 95th percentile of per-pair candidate minus baseline
times. The threshold is +0.2 ms.

| A/B run | Camera | Clipped triangles / draws, R21 → R23 | R21 p95 ms | R23 p95 ms | Paired median ms | Paired p95 ms |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 1 | Approach | 5089 / 7 → 3407 / 7 | 1.66304 | 2.04763 | −0.00137 | +0.80683 |
| 1 | Close | 3941 / 4 → 2730 / 6 | 0.40008 | 0.31961 | −0.00090 | +0.24631 |
| 2 | Approach | 5089 / 7 → 3407 / 7 | 0.20576 | 0.31229 | −0.00082 | +0.26063 |
| 2 | Close | 3941 / 4 → 2730 / 6 | 0.13608 | 0.08398 | −0.00003 | +0.04746 |

A single `--angle --control` run put the same R21 stream on both
sides of the comparison.

| A/A camera | Triangles / draws in each stream | First p95 ms | Second p95 ms | Paired median ms | Paired p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Approach | 5089 / 7 | 2.12466 | 2.44321 | −0.00007 | +1.48922 |
| Close | 3941 / 4 | 1.28945 | 1.75482 | +0.00081 | +1.12006 |

The approach exceeded the threshold in both A/B runs and the close
view did so in the first. The identical-stream control exceeded it
on both views. Tail variability makes the +0.2 ms result inconclusive
on this run environment. The timing scope is the projected model
with an isolated shader, depth buffer and synchronous driver wait.
The full client's frame time and rendered limestone appearance
remain unverified in R23.

Integrate the revised Montemor composition in `w344-round22.js`
with the existing Centro factory and v10 claims. The replay script
uses the camera controls and the existing angle harness in place.

### Round 24 (W344)

#### Six Centro landmarks

The six working models use the same site IDs and existing survey
controls. References in [RESEARCH.md](RESEARCH.md) informed the exterior
mass, opening profiles and material placement. The new compositions
are dispatched by [index.js](index.js).

- **Sé da Guarda.** The Gothic nave, pointed openings, octagonal tower
  crowns and projecting stepped buttresses use the surveyed polygon.
  Granite courses follow the recessed side faces and the window reveals
  separate from the masonry. [National inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71096)
- **Sé de Viseu.** Three registers articulate the Mannerist west front.
  The two bell towers keep distinct stone domes and lanterns. Relief
  differentiates the portal head, upper windows, pilasters and buttressed
  side returns. [National inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70673), [architectural study, p. 80](https://ler.letras.up.pt/uploads/ficheiros/16181.pdf#page=80)
- **Castelo de Leiria.** Eight pointed openings form the Paços Novos
  loggia and remain open at the far tier. Continuous limestone profiles,
  the keep and its crown distinguish the silhouette above the town.
  [Municipal archaeological inventory](https://www.cm-leiria.pt/uploads/document/file/1442/44300.pdf#page=79)
- **Fortaleza de Almeida.** Stone curtains, profiled gates and two
  vertex colours on the earthwork mesh separate the crown, grassy
  bank and ditch shoulder. The reprofiled section fits the existing
  5.6 m-wide strip, 2.8 m to either side of the traced centreline.
  The ditch tone represents the shoulder within that strip. The source
  envelope covers the wall profile only. [Municipal description of the six bastions and six ravelins](https://www.cm-almeida.pt/sabia-que-a-fortaleza-de-almeida-e-constituida-por-6-baluartes-e-6-revelins/informacoes/03/56/46/23476/11/)
- **Mosteiro de Lorvão.** Low whitewashed ranges and tiled roofs frame
  the open cloister and the two-tower church. Defined masonry corners,
  jambs, the Baroque front and its side returns aid the reading of the
  precinct from the valley. [National inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70694), [REVIVE site plan](https://revive.turismodeportugal.pt/sites/default/files/Most_Lorvao_0_Planta_de_Implantacao.pdf#page=1)
- **Castelo de Belmonte.** The west curtain has a paired Manueline light
  with a real mullion and opening. The south gateway is open through
  the surveyed curtain, and the keep and other stonework keep their
  distinct profiles at distance. [National inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70173), [Visit Portugal](https://www.visitportugal.com/pt-pt/NR/exeres/B122F77D-6A6F-4438-88F5-5422C8623F71)

#### Geometry and integration

Counts pair triangles, including instances, with mesh objects at High.
The three final tiers are near, middle and far.

| Model | Baseline near | R24 near | R24 middle | R24 far |
| --- | ---: | ---: | ---: | ---: |
| Sé da Guarda | 14999 / 13 | 10151 / 12 | 6835 / 9 | 4237 / 6 |
| Sé de Viseu | 14052 / 12 | 10348 / 12 | 7102 / 9 | 4338 / 6 |
| Castelo de Leiria | 24552 / 14 | 13104 / 11 | 11136 / 8 | 8700 / 6 |
| Fortaleza de Almeida | 13645 / 8 | 6693 / 7 | 6597 / 6 | 6405 / 5 |
| Mosteiro de Lorvão | 19717 / 12 | 12217 / 12 | 11625 / 9 | 7727 / 6 |
| Castelo de Belmonte | 8002 / 12 | 3124 / 9 | 2920 / 7 | 2484 / 5 |

Integrate [w344-round24-churches.js](w344-round24-churches.js) and
[w344-round24-forts.js](w344-round24-forts.js) with the Centro factory.
The focused geometry coverage includes the
[church tests](../../../test/landmarks-centro/w344-r24-churches.test.js)
and [fortification tests](../../../test/landmarks-centro/w344-r24-forts.test.js).

#### Daylight cameras and geometric visibility

The [camera plan](../../../tools/qa/cameras/polish-w344-r24.json) has an
approach and a close view per site, with absolute heights in metres
and a common daylight setting. The close camera is nearer its feature
in plan. The [headless replay](../../../test/landmarks-centro/w344-r24-views.mjs)
selects runtime High detail at each actual camera distance and depth-tests
front-facing geometry in a 320 × 180 view with 67° vertical field of view.
It uses v10 terrain, Buildings and Heritage, plus adjacent Centro
landmark meshes. The overlay labels indicate surveyed feature zones.
They measure silhouette and occlusion. Vegetation, lighting and the
appearance of fine material details are outside this projection control.
The 48 mm cathedral course joints cannot be judged individually at
this sample resolution.


| View | Position | Absolute h, m | Distance to anchor / High tier | Visible model pixels / selected feature pixels |
| --- | --- | ---: | --- | --- |
| Guarda approach | Rua General Póvoas (118837769) | 1026.59 | 97.82 m / near | 2357, including 1866 front and tower pixels and 11 in the projecting buttress zone |
| Guarda close | Largo das Freiras (120431135) | 1035.52 | 61.79 m / near | 8932, including 8307 front and tower pixels |
| Viseu approach | Adro da Sé (623112141) | 485.48 | 83.77 m / near | 3451, including 2858 front and tower pixels and 5 in the projecting buttress zone |
| Viseu close | Square footway (803132793) | 485.14 | 54.81 m / near | 10356, including 10314 front and tower pixels |
| Leiria approach | Oblique town-side aerial | 108.05 | 149.63 m / middle | 1544, including 197 keep and 111 loggia-band pixels |
| Leiria close | Above Avenida Ernesto Korrodi (270628319) | 68.05 | 63.80 m / near | 8110, including 367 loggia-band pixels |
| Almeida approach | Low aerial from the southeast | 1080.63 | 581.52 m / far | 2287, including 793 earthwork pixels |
| Almeida close | Outside the Double Gate | 754.03 | 20.51 m / near | 22487, including 8993 Double Gate pixels |
| Lorvão approach | South valley track (1568449729) | 223.90 | 197.66 m / middle | 1616, including 840 church-front and 776 lower-range pixels |
| Lorvão close | South slope facing the church | 187.63 | 98.10 m / near | 11328, including 9007 church-front and 2321 lower-range pixels |
| Belmonte approach | Approach way (35008367) | 603.10 | 92.03 m / near | 2162, including 797 west-curtain, 697 entrance-zone and 94 keep pixels |
| Belmonte close | West-side way (157545188) | 606.28 | 51.08 m / near | 10840, including 4652 west-curtain, 1303 entrance-zone and 553 keep pixels |

The projecting zones at Guarda and Viseu sample the low relief near
the survey edges of recessed side faces, including the piers and
adjacent reveals. Both close shots keep the 135 m detail batch active.
At Leiria the close model crop includes the full sampled loggia band.
The wider shot includes the keep beside the palace.

The final Almeida overview is 341.49 m above the local terrain. The
visible star and outwork geometry fits columns 46–273 and rows 11–168,
and both detail batches at 135 and 360 m are inactive. The close
camera centres the Double Gate at columns 96–227 and rows 32–128.
In the aerial replay terrain covers 519 of 2806 isolated landmark
pixels. Belmonte's west-curtain counts cover a façade zone that
includes the paired window.

All twelve poses passed on local `tiles-v10` with a separate
`--fix --out` output. The original and output files matched byte for
byte, with 0 m of correction. The selected regression suite passed
61 of 61 tests. The CPU replay measures projected geometry, while
capture review and runtime performance are outside this round's checks.

### Round 25 — Landmark detail and Centro fortification masonry

The Round 24 daylight capture review identified three detail areas for
another pass. Round 25 also reviewed all 148 Centro records against
the architectural type, existing treatment and steep exposed stone
faces. The shared finish applies to 33 fortifications or associated
defensive structures. The three capture follow-ups have their own
geometry and remain separate from that finish.

- **Castelo de Belmonte.** The west curtain gains a more legible
  paired Manueline window with carved stone trim and a central
  mullion. Four nearby openings have dressed surrounds. The west
  approach frames the window and adjacent wall at the near tier.
  [Inventory 70173](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70173) · [Visit Portugal](https://www.visitportugal.com/pt-pt/NR/exeres/B122F77D-6A6F-4438-88F5-5422C8623F71).
- **Fortaleza de Almeida.** Exposed jambs and depth in the dark
  recesses articulate both wings of the Porta de Santo António
  (OSM way 414028326). The six openings use positions interpolated
  along the OSM wall faces. Their individual positions are unmeasured.
  The ground-level entrance approach uses
  the station outside the Double Gate to expose both wings.
  The original trace carries through the gate and the R24 earth
  remains available through the Centro palette.
  [Almeida municipal heritage](https://www.cm-almeida.pt/sabia-que-a-fortaleza-de-almeida-e-constituida-por-6-baluartes-e-6-revelins/informacoes/03/56/46/23476/11/).
- **Sé da Guarda.** Reworked buttress faces and vertical masonry
  strips run up from the plinth. The front and side pinnacles have
  distinct caps above the portal and buttresses. The oblique
  approach exposes the front, the towers and one buttressed side.
  [Inventory 71096](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71096).

The additional detail fades with range where applicable. Almeida's
flanking recesses and Belmonte's smaller window surrounds are active
at near and middle detail. The paired window and the Guarda pinnacles
remain in the far geometry. The surveyed parts and site placement
continue to come from the Centro registry and local OSM extract.

#### Fortification finish and scope

The Centro factory integrates
[w344-round25-masonry.js](w344-round25-masonry.js). It projects
a shared mipmapped 128 × 128 Centum Cellas ashlar texture in metres
along the face tangent and elevation after instance transforms.
Geometric derivatives drive the face mask
`1 - smoothstep(0.48, 0.66, abs(n.y))`. The finish is fully applied
up to a vertical-normal component of 0.48 and vanishes at 0.66.
Floors, roofs and caps retain their surface treatment. The shader
preserves the base stone-material IDs and chains with Sky and
floodlights. Material leases release the shared texture on disposal.

Each repeat carries four courses. Granite, including the Berlenga
pink granite profile, uses a 2.24 m vertical repeat. Limestone uses
2.40 m, schist 1.16 m and quartzite 1.80 m. The 33 profiles comprise
13 granite, 16 limestone, one pink granite, two schist and one
quartzite. Longroiva has grey granite. Lousã and Dornes have schist
walls and cream limestone dressing. Ródão has grey-ochre quartzite
walls, light mortar and granite quoins. Almourol uses cream limestone
on the walls with separate existing rock outcrops. The local research
file lists granite for Almourol and the municipal listing describes
mortared limestone masonry. The wall finish follows the latter.
[Lousã](https://www.turismomilitar.gov.pt/pt-pt/patrimoniodetails/8) ·
[Dornes](https://mediotejo.pt/images/pdf/visitasdeestudo/Guiao_5_TP_FZezere_abril2019.pdf#page=16) ·
[Longroiva](https://www.municipiosefreguesias.pt/ponto-de-interesse/8141/castelo-de-longroiva) ·
[Ródão](https://www.cm-vvrodao.pt/media/313906/Geoportal_CASTELO_CAPELA_RODAO_versao-final.pdf#page=4) ·
[Almourol](https://www.municipiosefreguesias.pt/ponto-de-interesse/4150/castelo-de-almourol) ·
[Centro research](RESEARCH.md).

Comparison sites with existing geometry or stone work were Leiria,
Montemor-o-Velho, Viseu, Centum Cellas, Sé de Idanha-a-Velha and
São João de Alporão. The protected set was Óbidos, Batalha, Alcobaça,
Tomar and Sé Velha de Coimbra. The screening treated Torre
das Cabaças, Torre do Relógio de Almeida and Leiria's bell tower as
civic or religious towers. Other Centro records were outside this
fortification scope.

#### High geometry counts

At fixed near, middle and far detail, each pair is expanded
triangles / meshes. The 33 sites receiving the shared finish
produced identical geometry, material IDs and draws in all three
fixed tiers and the dynamic adapter comparison. Their common R24
and R25 counts are listed with the approaches below.

| Model | R24 near | R25 near | R24 middle | R25 middle | R24 far | R25 far |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Castelo de Belmonte | 3124 / 9 | 3522 / 9 | 2920 / 7 | 3318 / 7 | 2484 / 5 | 2704 / 5 |
| Fortaleza de Almeida | 6693 / 7 | 7093 / 8 | 6597 / 6 | 6997 / 7 | 6405 / 5 | 6433 / 5 |
| Sé da Guarda | 10151 / 12 | 10783 / 11 | 6835 / 9 | 7433 / 9 | 4237 / 6 | 4763 / 6 |

#### Daylight approaches and visibility

The [camera plan](../../../tools/qa/cameras/polish-w344-r25.json)
contains one daylight approach per changed site. Heights `h` are
absolute metres. Stations were chosen from v10 mapped approaches,
prior reviewed poses and low aerial alternatives. Targeted
approaches are nearer to the detail when an overview obscures it.
The [headless replay](../../../test/landmarks-centro/w344-r25-views.mjs)
selects runtime High detail at each camera, projects in a 320 × 180
view at 67° vertical field of view, and depth-tests against terrain,
Buildings, Heritage and adjacent Centro landmarks. Surface labels
identify projected architectural zones and steep faces. The counts
refer to sample pixels, and omit vegetation, lighting, texture
appearance and the effect of antialiasing.

| Detail approach | Absolute h, m | Horizontal range to feature / High tier | Visible model and detail samples |
| --- | ---: | --- | --- |
| Castelo de Belmonte | 615.66 | 27.05 m / near | 12387 px total, 111 stone-trim pixels and 352 adjacent window-zone pixels, 1306 pixels around nearby openings. The window is centred. |
| Fortaleza de Almeida | 753.03 | 21.48 m / near | 13853 px total, 2070 in the arch zone and 132, 54, 65 across the three right-wing opening surfaces. The centre ray hits the arch zone. |
| Sé da Guarda | 1038.80 | 26.15 m / near | 22086 px total, 24 portal-pinnacle and 41 lateral-pinnacle pixels, including 15 against the sky. The lower buttress zone covers 4093 px. |

The Almeida station favours the longer wing. The three left-wing
recesses sit outside its resolved view. The alternative closer station
exposed the inner opening of each wing at 49 and 86 pixels. The sampled
long-distance, gate-centred stations exposed none of the six recesses
in the v10 scene. These view-coverage limits matter when interpreting
a single capture of the gate.

The 33 approaches below expose steep masonry in the active tier.
The last column reports fixed near, middle and far counts.
Portas do Sol exposes a short section of the curtain in this view.
The terrain and generic Heritage in the tile account for most of
its isolated silhouette. Torres Novas is a detail-led approach
that crops the continuous wall at the sides.

| Site ID | Absolute h, m | Distance to anchor / High tier | Visible model / steep masonry px | R24 and R25 High triangles / meshes |
| --- | ---: | --- | ---: | --- |
| castelo-de-monsanto | 744.80 | 69.16 m / near | 9475 / 9026 | 10666 / 12, 9906 / 9, 8896 / 7 |
| castelo-de-penela | 268.03 | 66.29 m / near | 6834 / 6817 | 10161 / 13, 9041 / 10, 7531 / 7 |
| castelo-de-pombal | 114.46 | 62.93 m / near | 8506 / 8373 | 9991 / 10, 8695 / 8, 5391 / 5 |
| castelo-de-linhares-da-beira | 797.62 | 85.07 m / near | 6620 / 6613 | 7276 / 13, 5932 / 11, 5252 / 7 |
| castelo-de-sortelha | 752.13 | 85.31 m / near | 19334 / 19317 | 11701 / 13, 10905 / 9, 10261 / 6 |
| portas-do-sol-santarem | 113.31 | 192.51 m / middle | 1267 / 740 | 12484 / 13, 10756 / 10, 7060 / 7 |
| castelo-de-torres-vedras | 44.15 | 109.48 m / near | 6010 / 5878 | 12270 / 12, 10938 / 10, 8588 / 7 |
| fortaleza-de-peniche | 11.73 | 86.31 m / near | 19068 / 17404 | 14146 / 10, 10294 / 8, 7726 / 7 |
| arco-de-almedina | 49.16 | 22.83 m / near | 10696 / 9931 | 4554 / 11, 2846 / 8, 1754 / 6 |
| castelo-rodrigo | 815.61 | 85.07 m / near | 5502 / 4532 | 13139 / 16, 10871 / 14, 7565 / 11 |
| castelo-de-marialva | 591.86 | 82.47 m / near | 10685 / 10681 | 14464 / 14, 12948 / 11, 11092 / 8 |
| muralhas-e-portas-de-trancoso | 857.17 | 85.06 m / near | 33583 / 33500 | 35526 / 12, 29330 / 8, 23882 / 6 |
| castelo-de-porto-de-mos | 171.84 | 43.07 m / near | 8335 / 7298 | 11202 / 11, 7758 / 9, 3922 / 6 |
| castelo-de-abrantes | 178.78 | 161.61 m / middle | 4195 / 4190 | 19298 / 13, 15266 / 11, 11924 / 7 |
| castelo-do-sabugal | 760.56 | 62.02 m / near | 8976 / 8694 | 12904 / 10, 11464 / 8, 7888 / 5 |
| castelo-de-castelo-novo | 641.14 | 36.78 m / near | 12712 / 11360 | 6492 / 10, 5436 / 8, 3528 / 5 |
| castelo-de-longroiva | 454.87 | 53.53 m / near | 2912 / 2391 | 4868 / 11, 3244 / 8, 1816 / 5 |
| castelo-da-lousa | 279.08 | 45.27 m / near | 3256 / 2861 | 3201 / 10, 2901 / 8, 2029 / 5 |
| castelo-de-pinhel | 648.25 | 83.24 m / near | 7585 / 7555 | 5137 / 13, 4717 / 12, 4621 / 11 |
| torre-de-dornes | 133.72 | 51.63 m / near | 2017 / 1336 | 1026 / 9, 530 / 7, 506 / 6 |
| castelo-mendo | 744.25 | 102.14 m / near | 7778 / 7778 | 5888 / 13, 5312 / 12, 5264 / 11 |
| castelo-de-rodao | 289.45 | 47.84 m / near | 1514 / 1491 | 4022 / 11, 2438 / 8, 594 / 5 |
| castelo-de-almourol | 19.22 | 87.09 m / near | 2024 / 851 | 6270 / 15, 5958 / 15, 4938 / 11 |
| castelo-de-ourem | 338.25 | 60.52 m / near | 1764 / 1690 | 7192 / 10, 5440 / 8, 3536 / 5 |
| paco-dos-condes-de-ourem | 364.21 | 67.39 m / near | 4238 / 2673 | 10633 / 12, 7725 / 9, 3997 / 7 |
| forte-de-sao-miguel-arcanjo | 6.25 | 42.86 m / near | 7086 / 6129 | 7698 / 21, 6398 / 17, 3222 / 13 |
| forte-sao-joao-baptista-berlenga | 2.63 | 103.57 m / near | 9309 / 3451 | 16398 / 12, 13966 / 9, 12062 / 7 |
| forte-de-santa-catarina-figueira | 7.73 | 60.17 m / near | 1903 / 1662 | 4729 / 18, 3809 / 14, 1717 / 9 |
| castelo-de-torres-novas | 77.97 | 38.11 m / near | 10008 / 6230 | 7822 / 10, 7126 / 8, 4986 / 5 |
| torre-de-menagem-da-guarda | 1065.66 | 25.61 m / near | 6450 / 6140 | 4569 / 12, 1965 / 9, 829 / 6 |
| porta-romana-de-idanha-a-velha | 293.51 | 42.01 m / near | 949 / 911 | 3712 / 9, 2344 / 7, 2088 / 6 |
| torre-de-anto | 76.87 | 41.45 m / near | 1893 / 1586 | 4173 / 11, 2705 / 8, 1201 / 6 |
| conimbriga | 108.46 | 84.44 m / near | 40120 / 28026 | 6194 / 13, 5246 / 10, 3998 / 8 |

All 36 cameras passed v10 pose-check, with 0 m of correction.
Its separate `--fix --out` copy matched the source byte for byte.
The R25 geometry comparison covered 148 records and three fixed
tiers. Hashes of positions, indices and matrices and the mesh-count
comparison isolated differences to Belmonte, Almeida and Guarda.
The initial focused Centro run passed 368 of 370 tests. After fixes
in Guarda and Almeida, all 22 tests in the targeted rerun passed,
including the four new masonry tests. A D3D11 ANGLE fixture compiled
and linked three finish variants using local Three r186 chunks.
The live client uses r170, and review of its rendered textures and
the appearance of the new relief in real captures remains pending.

### Round 26 — Ground contact at four Centro fortifications

The real-client review of Round 25 accepted the masonry treatment
and identified four pre-existing geometry defects. The Round 25
cameras were replayed against the local v10 terrain, Buildings,
Heritage, Roads and Areas, with depth and source labels for the
custom meshes. All four reported artifacts were reproduced in the
own-model triangles. The generic Heritage layer contributed no
visible pixels at the Almeida station.

- **Castelo de Torres Vedras.** The suspended arc was the long
  curtain traced from OSM 150090314. The v10 model anchor was
  67.39 m compared with the source survey datum of 54.64 m.
  At the near bend (`x=45.40, z=62.79` in model space), the
  uncorrected centreline stood 10.91 m above v10 terrain.
- **Fortaleza de Almeida.** The beam and thin diagonal in the
  Round 25 gate approach were faces of the earthwork and stone
  coping along OSM 491966855. The source segment was 154.10 m
  long and had nearly level end heights. Linear interpolation
  held the centreline up to 4.39 m over the intermediate v10
  terrain. The eye was 1.23 m from the line at `x=12, z=28`,
  inside the 5.60 m-wide strip and below its crown. The
  near-clipped faces reproduced the beams in the CPU projection.
  The tile pose check cannot see inside custom landmark meshes.
- **Castelo do Sabugal.** The curtain (-10395591) started at
  the common local base of 765.99 m. The floor dropped away
  toward the road, leaving a 4.16 m gap at `x=-9.57, z=26.29`
  and 6.40 m at `x=-27.32, z=22.68`.
- **Castelo de Penela.** The reported elevated arch-like
  silhouette came from the west curtain, OSM 911547651.
  The v10 anchor was 286.80 m and the survey datum 274.31 m.
  The centreline at `x=-28.94, z=7.60` was 7.72 m above the
  terrain. The gap under this part of the west wall produced the
  floating arch silhouette.

#### Model integration and contact checks

[The ground-profile integration](w344-round26-ground.js) uses
[absolute L0 v10 samples](w344-r26-terrain.js) when the Centro factory
receives the world position and local ground height. Samples follow
the surveyed OSM plans and retain deviations between shared profile
knots. The attached shells and swept walls bring the footing to the
sampled grade. Standalone previews keep the authored survey datum.
In Almeida a 6 m break centred at station 0.49205 of 491966855
clears the 5 m carriageway of OSM way 98870520 while retaining the
wall strips on either side. The vertical clearance probe confirms
an open road centre. At the old camera station the repaired crest
sits below the old eye height of 753.03 m. The outside gate bodies
on OSM 414028326 and 414028323 also have fitted foundations, with
their arch levels preserved. The Round 25 stone finish remains in use.

[The CPU replay](../../../test/landmarks-centro/w344-r26-views.mjs)
selects runtime High detail and traces the actual transformed
triangles at 320 × 180 with a 67° vertical field of view. The table
compares exactly the Round 25 camera poses before and after the
repair. An edge pixel counts when its immediate neighbour below
is sky or terrain. This is a geometric silhouette and contact
check in those views. The runtime appearance of materials,
vegetation and antialiasing is outside the replay.

| Round 25 view | Affected source | Sky immediately below, before → after | Terrain immediately below, before → after |
| --- | --- | ---: | ---: |
| Fortaleza de Almeida | 491966855 | 53 → 0 | 76 → 0 |
| Castelo de Torres Vedras | 150090314 | 179 → 0 | 4 → 175 |
| Castelo do Sabugal | -10395591 | 74 → 0 | 3 → 17 |
| Castelo de Penela | 911547651 | 255 → 0 | 44 → 257 |

The adjoining Almeida strip also had three sky-edge samples
before fitting. These disappear in the after replay. Sabugal
has one residual sky-edge sample on granite outside the traced
curtain zone. Geometry checks compare the primary curtain around
the approach.

#### Round 26 daylight approaches

[The camera plan](../../../tools/qa/cameras/polish-w344-r26.json)
uses one external approach per repaired landmark. The absolute
camera heights are in metres. The range is the straight-line
distance to the corrected structure at the camera target.
All four poses passed v10 pose-check. The separate `--fix --out`
copy matched the source byte for byte, with 0 m of correction.

| Site | Absolute h / above v10 terrain, m | Range / active High tier | Visible repaired geometry and contact samples |
| --- | ---: | --- | --- |
| Fortaleza de Almeida | 749.68 / 3.50 | 20.35 m / near | 12935 wall pixels, 213 immediately over terrain and 0 immediately over sky. |
| Castelo de Torres Vedras | 45.51 / 3.50 | 30.85 m / near | 6689 wall pixels, 291 immediately over terrain and 0 immediately over sky. |
| Castelo do Sabugal | 759.57 / 1.73 | 25.31 m / near | 20394 wall pixels, 104 immediately over terrain and 0 immediately over sky. |
| Castelo de Penela | 275.49 / 3.70 | 18.79 m / near | 13167 wall pixels, 275 immediately over terrain and 0 immediately over sky. |

The Almeida approach uses way 98870520 and centres the break.
The two wall ends contribute 6581 and 6354 pixels. Their
combined bounds stop at column 141 and start again at 178. The
centre ray reaches the gate behind the break, with no foreground
intersection before the target.

#### High geometry counts

At fixed near, middle and far detail, counts pair triangles,
including instances, with meshes. Round 26 is measured with
the world-profile context enabled.

| Site | Round 25 near, middle, far | Round 26 near, middle, far |
| --- | --- | --- |
| Fortaleza de Almeida | 7093 / 8, 6997 / 7, 6433 / 5 | 6689 / 8, 6593 / 7, 6029 / 5 |
| Castelo de Torres Vedras | 12270 / 12, 10938 / 10, 8588 / 7 | 9428 / 12, 8096 / 10, 5746 / 7 |
| Castelo do Sabugal | 12904 / 10, 11464 / 8, 7888 / 5 | 12610 / 10, 11170 / 8, 7594 / 5 |
| Castelo de Penela | 10161 / 13, 9041 / 10, 7531 / 7 | 7653 / 13, 6533 / 10, 5023 / 7 |

The independent High geometry comparison instantiated all 148
Centro models in the world context at all three fixed tiers.
Changes were confined to the four models in the table.

#### Catalogue audit and reproduction

The [survey audit](../../../test/landmarks-centro/w344-r26-audit.mjs)
intersects the generated model triangles with vertical sections
aligned to the surveyed paths and faces. It compares the result
with local v10 terrain and uses source features to identify mapped
passages.
Both the [Round 25 baseline](../../../test/landmarks-centro/w344-r26-baseline.json)
and the [Round 26 inventory](../../../test/landmarks-centro/w344-r26-results.json)
contain per-model results for the 148 Centro records at the three
fixed High tiers. The compact reports retain sample coverage,
triangle counts, findings by criterion and the worst location per
criterion in projected coordinates and latitude/longitude.

Run the audit from the repository root with the local v10 tiles.

```powershell
node test/landmarks-centro/w344-r26-audit.mjs --tiles data/tiles-v10 --compact --out w344-r26-results.local.json
node test/landmarks-centro/w344-r26-audit.mjs --tiles data/tiles-v10 --before "<Round 25 Centro module directory>" --compact --out w344-r26-baseline.local.json
```

The baseline command needs the saved Round 25 Centro modules.
Add landmark IDs as positional arguments to focus the scan, or
omit `--compact` for every individual finding. The saved inventory
includes the outliers beyond the four repairs.

All 148 records appear in both inventories, with three tiers per
record. In the near tier, the number of above-grade runs fell
from 2,750 to 2,401, below-grade runs from 2,343 to 2,190, and
potential unsupported spans from 1,910 to 1,650. In each tier,
the number of sites with those flags was 66, 75 and 49 in the
baseline and 63, 74 and 46 in Round 26. The audit recorded zero
declared-height outliers in either inventory.

The [focused four-site ground checks](../../../test/landmarks-centro/w344-r26-fixes.test.js)
compare the underlying footing profiles with v10 terrain at 1 m
intervals or closer. The sampled centreline and ring-profile errors
stay below 2 m. The [six additional checks](../../../test/landmarks-centro/w344-r26.test.js)
cover grounding and the affected approaches. All 384 tests in the
Centro package passed, with zero skipped.

A finer vertical-cut audit of the rendered profiles found no
remaining base gaps on the surveyed curtain runs of Torres Vedras,
Sabugal or Penela. It flagged two short buried samples on the
church of Santa Maria do Castelo at Torres Vedras, with up to 5.18 m
of burial over about 0.56 m of run. Almeida's near-tier counts
changed from 124 to 78 above grade, 102 to 5 below grade and 15
to 22 potential unsupported spans. Its longest flagged span was
0.95 m. The 5.62 m extreme on 491966864 came from a section with
length rounding to zero. A direct triangle check at both flagged
sections on 491966855 found supporting skirts within 0.01 m of
the local ground. The audit had picked up the coping in those
sections. Visual confirmation in the live client remains pending.

### Round 27 — Centro terrain contacts

The Round 26 audit found 98 distinct sites with at least one diagnostic.
Geometry work began at Castelo de Abrantes, Castelo de Montemor-o-Velho,
Castelo Rodrigo and Castelo de Marialva. The relative survey elevations
for their perimeter sections were incompatible with the v10 mount datum
and with the changing ground along each wall. Their repair profiles
follow the original surveyed alignments at the live v10 elevation.

The [round audit](../../../test/landmarks-centro/w344-r27-audit.mjs)
reports the original cut-based readings separately from the outcomes of
support and context checks. Individual explanations and witness locations
are recorded by landmark and detail tier. Figures for different criteria
can include the same landmark.

The [approach replay](../../../test/landmarks-centro/w344-r27-views.mjs)
projects the live-mounted landmark, the local v10 scene and nearby Centro
geometry at 320 by 180. The repaired sector covers triangles whose
centres are within 12 m in plan of the camera target. Sky and terrain
contact counts measure adjacency in this image. Surface-by-surface
ground measurements come from the audit.

The focused validation covers independent wall sections, explicit masonry
arches, clearance against the rendered dam platforms and per-model High
triangle and draw budgets. Tests that need v10 ground use the same local
tiles and fixed landmark details as the audit.

The fixed-tier geometry comparison covers all 148 sites against the saved
Round 26 modules. The 44 corrected models remove 4,950 triangles from each
High tier in total, with the same draw count at every site and tier. The
three dam platform repairs keep the baked terrain topology and the
landmark geometry counts.

The four priority approaches reproduce the same view before and after the
repair. The following counts are limited to the repaired sector.

| Landmark | Range | Pixels immediately over sky before / after |
| --- | ---: | ---: |
| Castelo de Abrantes | 22.73 m | 69 / 0 |
| Castelo de Montemor-o-Velho | 31.93 m | 152 / 0 |
| Castelo Rodrigo | 18.32 m | 163 / 0 |
| Castelo de Marialva | 23.96 m | 195 / 0 |

The before-and-after replay also shows the repaired sector moving from
171 to 0 pixels immediately over sky at Alcobaça, 106 to 0 at Chalés das
Penhas Douradas, 78 to 0 at Santa Clara-a-Nova, 60 to 0 at Celas and
10 to 0 at Biblioteca Joanina.
At Peniche the same pose shows 5,832 pixels of the repaired curtain sector
where that sector was entirely occluded in Round 26. The new sector has
158 pixels immediately above terrain.

Use the [daylight approach file](../../../tools/qa/cameras/polish-w344-r27.json)
with the live v10 scene. Its 47 cameras cover the 44 changed landmark
models and the three powerhouse terrain platforms. Each eye uses an
absolute altitude in metres. Range is the three-dimensional distance to
the repair target and lies between 18.32 and 39.36 m. The
[replay inventory](../../../test/landmarks-centro/w344-r27-views.json)
includes the recorded visibility and surface contact for each camera.
All 47 views show a measurable raster change in the repaired sector.

The powerhouses at Castelo do Bode, Aguieira and Cabril need the existing
dam plugin during review. Round 27 fits its downstream terrain to the
surveyed platform under each power station. The stock pose checker clears
44 views. It uses the untouched baked terrain at the three dams and flags
those close approaches as below grade. Replaying with the rendered terrain
places all three eyes above grade and gives a clear line towards the
repaired sector. At the two Ourém approaches and the Portas do Sol
approach, nearby heritage meshes appear in front of part of the repaired
structure. The Biblioteca Joanina approach frames both the repaired
sector and the road in front of it.

```powershell
node tools/qa/pose-check.mjs tools/qa/cameras/polish-w344-r27.json
node test/landmarks-centro/w344-r27-views.mjs
node test/landmarks-centro/w344-r27-views.mjs --before "<Round 26 Centro module directory>"
```

#### Regional measurements

The [classification inventory](../../../test/landmarks-centro/w344-r27-results.json)
records all 148 landmarks in all three High tiers. It includes a
site-level disposition and explanations by criterion, with sample
coordinates for the largest residuals.

| Site-level disposition | Before | After |
| --- | ---: | ---: |
| Real defect | 54 | 21 |
| Legitimate contact or opening | 41 | 56 |
| False positive only | 3 | 9 |
| Clear | 50 | 62 |

A site with a real defect takes priority in the site-level counts. The
criterion counts below include each site in every applicable class.
Values give Round 26 / Round 27 numbers for the near tier.

| Criterion | Raw | Real defect | Legitimate | False positive |
| --- | ---: | ---: | ---: | ---: | ---: |
| Base more than 2 m above grade | 63 / 40 | 46 / 20 | 10 / 10 | 28 / 30 |
| Base more than 2 m below grade | 74 / 66 | 14 / 1 | 71 / 62 | 1 / 3 |
| Possible span over 4 m | 46 / 29 | 27 / 9 | 8 / 8 | 21 / 22 |
| Top exceeds declaration by more than 10 m | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |

The complete inventory also gives individual run totals and measurements
for the middle and far tiers. The counts below are totals over all 148
landmarks at fixed High detail.

| Tier | Triangles before / after | Draw calls before / after |
| --- | ---: | ---: |
| Near | 1,591,181 / 1,586,231 | 1,715 / 1,715 |
| Middle | 1,190,611 / 1,185,661 | 1,361 / 1,361 |
| Far | 740,459 / 735,509 | 1,005 / 1,005 |

The audit still classifies 21 landmarks as having a real-defect
witness. Their individual reasons and locations remain in the inventory.
The complete clearance target is still open.

### Round 28 — Eight Centre landmark upgrades

The [deterministic baseline scan](../../../test/landmarks-centro/w344-r28-scan.mjs)
builds the 148 landmarks at all three High tiers in the v10 ground context.
It counts instanced triangles, draw calls, distinct material names and the
share of triangles without a bound colour map or the coursed masonry shader.
The plan area sums the sourced polygons minus their holes, excluding reference
outlines and the athletics track. This proxy can include overlaps in a complex
site. A linear feature without a sourced polygon is left unranked.

The screening score is `log2(1 + triangles/m²) + materialCount/4 − 2 × untexturedShare`
at the near tier. Low scores indicate candidates for visual review. The
architectural shortlist excludes functional dam bodies, the deliberately
spare modern Fátima basilica, and Alcobaça, Casino da Figueira and Costa Nova,
whose recent finishes and contact changes are under review. Machado de Castro
moves up the shortlist because its documented loggia gives an opportunity
for specific relief and silhouette work. The widespread shallower scores for
fortification enclosures largely reflect their open ground area.

| Upgrade rank | Landmark | Scan rank | Triangles/m² | Materials | Untextured triangles | Reference-driven change |
| ---: | --- | ---: | ---: | ---: | ---: | --- |
| 1 | Estádio Cidade de Coimbra | 1 | 0.265 | 4 | 94.8% | Recessed glass ribbons, continuous ground-bearing mullions and a second level in the western seating bowl. [Structural description](https://gtbi.net/wp-content/uploads/2021/01/bentley-seminario-web-modelacao3d%28PT%29.PDF#page=12) |
| 2 | Castelo de Torres Novas | 8 | 0.606 | 3 | 10.8% | Stepped wall-walk between the coursed curtain and the square towers, with stronger dressings at the Gothic entry. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70606) |
| 3 | Fábrica e Museu Vista Alegre | 9 | 0.896 | 4 | 26.1% | Ochre dressings, a central pediment and cross-barred workshop glazing distinguish the public front and factory ranges below the tile roofs and chimney stacks. [Industrial tourism guide](https://business.turismodeportugal.pt/SiteCollectionDocuments/turismo-industrial/roteiro-turismo-industrial-guia-turismo-centro.pdf#page=19) · [VisitPortugal](https://www.visitportugal.com/pt-pt/content/museu-vista-alegre) |
| 4 | Museu Nacional de Machado de Castro | 22 | 3.249 | 4 | 30.7% | The palace loggia gains a capping course, baluster groups, pier dressings and a continuous sill below the arches. [Paço Episcopal](https://www.e-cultura.pt/patrimonio_item/7202) · [Coimbra municipal heritage guide](https://www.cm-coimbra.pt/wp-content/uploads/2023/08/PM_BRC%E2%80%94UK_V1_1.pdf#page=34) |
| 5 | Mosteiro de Santa Clara-a-Nova | 11 | 1.651 | 4 | 27.3% | Paired portal orders, a broken pediment and the shield in relief. [Revive survey](https://revive.turismodeportugal.pt/sites/default/files/05.Mosteiro%20de%20Santa%20Clara-a-Nova.06.pdf) |
| 6 | Castelo de Almourol | 12 | 0.375 | 6 | 1.9% | Tangent splayed slit surrounds on the ten turrets and two dressed slits in the upper keep. [Historical survey](https://projetos.dhlab.fcsh.unl.pt/files/original/fa02df9b2dffd6dedd2cb31d1a93d2fe90da60d0.pdf) |
| 7 | Praça da República, Tomar | 13 | 1.509 | 4 | 19.9% | Three open arches in the town hall frontage, four grounded supports, balcony pediments, a four-sided hipped roof and round-arched rear bays. [Tomar municipal inventory](https://turismo.cm-tomar.pt/poi/edificio-dos-pacos-do-concelho) |
| 8 | Sé Nova de Coimbra | 14 | 1.804 | 4 | 25.7% | Stepped upper stage, volutes, framed niches, shield and distinct pilaster orders. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70315) |

| Landmark | Before, triangles/draws near · middle · far | After, triangles/draws near · middle · far |
| --- | --- | --- |
| Estádio Cidade de Coimbra | 6375/9 · 6243/8 · 5883/7 | 7535/9 · 7403/8 · 7043/7 |
| Castelo de Torres Novas | 7822/10 · 7126/8 · 4986/5 | 8074/10 · 7378/8 · 5214/5 |
| Fábrica e Museu Vista Alegre | 17376/11 · 11512/8 · 6888/6 | 18340/11 · 12692/8 · 8236/6 |
| Museu Nacional de Machado de Castro | 14051/11 · 9899/9 · 6501/6 | 14819/11 · 10667/9 · 6849/6 |
| Mosteiro de Santa Clara-a-Nova | 20271/12 · 14447/9 · 9863/6 | 20587/12 · 14715/9 · 10083/6 |
| Castelo de Almourol | 6270/15 · 5958/15 · 4938/11 | 6474/15 · 6162/15 · 4998/11 |
| Praça da República, Tomar | 5204/14 · 5204/14 · 5204/14 | 3771/12 · 3771/12 · 3771/12 |
| Sé Nova de Coimbra | 16264/14 · 12016/11 · 7026/8 | 16552/14 · 12304/11 · 7314/8 |

The [baseline fixture](../../../test/landmarks-centro/w344-r28-baseline.json)
and [regression test](../../../test/landmarks-centro/w344-r28-polish.test.js)
check the original survey, height, anchor, a repeated geometry hash and the
per-tier triangle and draw-call budgets. The highest triangle increase is
19.72% in the distant stadium tier. The eight changes preserve or reduce draw
calls at every tier. The old Round 27 geometry test uses the new limits only
for the eight explicitly upgraded IDs.

The stadium retains its pre-existing 0.10 m long grade witness at the concrete
fascia. The Tomar cuts follow the intrados of its three documented arches,
seen twice by the audit on adjacent alignment traces. The four supports reach
the plaza. Grade witnesses for the six other polish models remain unchanged.

#### Priority repairs and review

- At Penela the surveyed keep (1282056201) gains coursed limestone on the
  upper wall and a crenellated parapet inside the original boundary. The
  geometry is 7613/13, 6493/10 and 4983/7, down 40 triangles in each tier
  with identical draw calls. The nearby generic feature 1313815540 in v10
  is a different defensive tower on the west front. No separately supported
  source claim was added for it.
- The Sé Velha cloister retains its Round 27 exterior foundation. Both
  tested terrain versions give 71.98–84.81 m around the cloister. The
  documented stair of 14 steps from the church is relative and lacks an
  absolute courtyard elevation. The 8.88 m long burial witness remains open.
- At Peniche, ground-aware wall faces on surveyed parts 411115852,
  411115826 and 411115811 reduce the recorded above-grade cuts from
  29 to 20 and possible unsupported spans from 10 to 2 per tier.
  Triangle and draw-call counts are unchanged.
- At Seiça and Pousada da Serra da Estrela the existing downhill foundations
  follow v10 grades while keeping the upper datums. Neither retains a
  candidate defect in the three audited tiers. Seiça uses 82 fewer triangles
  per tier and Pousada uses 208 fewer. Draw calls remain constant.

The [individual review](../../../test/landmarks-centro/w344-r28-repair-review.json)
covers all 21 Round 27 candidates. The 19 remaining automatically flagged
sites include documented openings, short measurements on coping, and cases
requiring better local evidence. The audit was rerun for those 21 sites
and for the eight upgrades and Penela.

The [nine daylight approaches](../../../tools/qa/cameras/polish-w344-r28.json)
cover the eight upgrades and the Penela keep. The cameras use absolute
altitude and stand 22.30–29.34 m from the tested parts. Every pose passed
the v10 checker and produced a visible change in the [CPU replay](../../../test/landmarks-centro/w344-r28-views.json).

Run the baseline scan with
`node test/landmarks-centro/w344-r28-scan.mjs --before "<Round 27 Centro source snapshot>"`.

### Round 29 — Second Centro landmark polish

The selection continues the original Round 28 screening order at ranks
15–21 and 23. Rank 22 was Machado de Castro, which Round 28 already upgraded.
The scope retains the documented exclusions and the existing Round 28
models. The R29 baseline below measures the live models after Round 28,
so its rank for Forte de Santa Catarina is now 22.

| Landmark | R29 start rank → final rank | Score before → after | Triangles/draw calls before, near · middle · far | Triangles/draw calls after, near · middle · far |
| --- | ---: | ---: | --- | --- |
| Mosteiro de Lorvão | 15 → 16 | 2.108 → 2.114 | 12051/12 · 11459/9 · 7561/6 | 12099/12 · 11555/9 · 7513/6 |
| Igreja Matriz de Válega | 16 → 17 | 2.139 → 2.179 | 6771/11 · 5327/8 · 2649/6 | 6991/11 · 5547/8 · 2797/6 |
| Capelinha das Aparições | 17 → 15 | 2.212 → 2.112 | 2760/15 · 2168/12 · 1200/8 | 2610/14 · 2142/12 · 1214/8 |
| Torre de Centum Cellas | 18 → 21 | 2.256 → 2.290 | 2790/3 · 2742/3 · 2634/2 | 2886/3 · 2838/3 · 2730/2 |
| Fortaleza de Almeida | 19 → 22 | 2.308 → 2.312 | 6689/8 · 6593/7 · 6029/5 | 6641/8 · 6593/7 · 6029/5 |
| Biblioteca da Universidade de Aveiro | 20 → 19 | 2.405 → 2.266 | 6765/10 · 5901/9 · 3561/8 | 6193/10 · 5329/9 · 3745/8 |
| Castelo de Castelo Novo | 21 → 18 | 2.412 → 2.207 | 6492/10 · 5436/8 · 3528/5 | 5332/10 · 4828/8 · 3464/5 |
| Forte de Santa Catarina | 22 → 20 | 2.490 → 2.275 | 4729/18 · 3809/14 · 1717/9 | 4313/17 · 3689/14 · 1869/9 |

The screening tail was measured over the same 137 rankable models out of
148. The 10th percentile moved from 2.064 to 2.067 and the 25th percentile
stayed at 3.087. The percentiles interpolate the adjacent sorted scores at
index `(n - 1) * p`. Centum Cellas and Almeida left the lowest 20 for
Castelo Novo and Forte de Santa Catarina. Six of this round's eight are
still in that group. The formula rewards triangle density and counts
untextured faces. Simplification therefore reduces the score when it
removes less distinct geometry, and the measurements should be read
alongside the documented features and approach replays. The only modified
geometry digests belong to the eight selected models. The greatest increase
is 8.85% at the distant tier of Forte de Santa Catarina, and draw calls were
either preserved or reduced.

The [comparison](../../../test/landmarks-centro/w344-r29-summary.json)
keeps ranks, tail composition and per-tier measurements. Reproduce the
comparison by saving the original and updated output of the Round 28 scan
and passing them to
`node test/landmarks-centro/w344-r29-summary.mjs before.json after.json`.
The [baseline and regression test](../../../test/landmarks-centro/w344-r29.test.js)
check the surveyed plan, anchor, height, repeatability and the per-tier limits.
The terrain-contact audit of the eight models found no new candidates.
Almeida and Centum Cellas retain their existing audit findings.

The [eight approach cameras](../../../tools/qa/cameras/polish-w344-r29.json)
use absolute heights and passed the v10 pose check. Their sightlines land
on the altered facades in the [CPU replay](../../../test/landmarks-centro/w344-r29-views.json).
The label-count difference records a change in material-class pixel totals
around the target. It is not a GPU capture or a per-pixel image difference.

### Round 30 — Castelo do Bode road and third Centro polish

The Castelo do Bode approach uses the shared terrain and road profile for
surveyed road 1364252461. The plant's level platform rises out of the side
of the valley. The road now keeps its exposed wearing surface through the
overlap. The section between platform and road feathers along and across
the route, with the surrounding grades unchanged outside the repair. The
surveyed plant level and its perimeter contact remain intact. The change is
specific to Castelo do Bode.

At the Round 27 approach, CPU replay previously saw 1,501 visible asphalt
pixels and 3,888 hidden by terrain or areas, out of 5,389 projected. After
the repair it sees all 8,752 projected asphalt pixels. The new road-focused
camera sees 14,252 asphalt pixels at 21.87 m from its target and 39.43 m
absolute height. Tests check 555 clearance samples over the road and its
surface layers, with a minimum 0.053 m of clearance. Checks at up to 1 m
intervals around the powerhouse perimeter keep its base within 0.25 m of
the platform. The CPU replay did not identify the round object in the
architect's capture. None of the 128 nearby sampled lamps, trees or car
instances was visible at either tested pose.

The polish continues the original Round 28 screening order at ranks 24–31.
All eight retain the footprint, mount, registration height and ground
controls of the Round 29 snapshot. Terrain checks at three tiers found no
new candidates. The 0.39 m long witness at Paço das Escolas is pre-existing.

| Raw rank | Landmark | Reference and revised feature | Triangles/draw calls before, near · middle · far | After, near · middle · far |
| ---: | --- | --- | --- | --- |
| 24 | Torre de Dornes | A continuous five-face cornice under the eaves and a deeper north doorway surround. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73796) | 1026/9 · 530/7 · 506/6 | 1122/9 · 626/7 · 602/6 |
| 25 | Praça da Fruta | Scalloped edges to the canvas market covers and varied produce trays. [Caldas da Rainha municipal inventory](https://www.caldasdarainha.pt/patrimonio/praca-da-fruta/) | 14208/7 · 10752/5 · 9600/4 | 15168/7 · 11712/5 · 10560/4 |
| 26 | Paço das Escolas | The Via Latina gains distinct column bases, capitals and relief in the central portal. [Via Latina](https://www.insitu.pt/vialatina.html) | 18273/12 · 13261/9 · 7859/6 | 18521/12 · 13509/9 · 7907/6 |
| 27 | Mercado Municipal de Santarém | A round-headed entrance with grille, framed tile panels and stone brackets on the south-east front. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71710) | 6852/14 · 5320/11 · 2968/8 | 7428/14 · 5824/11 · 3308/8 |
| 28 | Mosteiro de Santa Maria de Seiça | Bulbous caps to the two restored bell towers and colossal pilaster dressings in the central church front. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71634) · [Figueira da Foz rehabilitation](https://www.cm-figfoz.pt/pages/1361) | 10194/10 · 6822/8 · 3994/6 | 10362/10 · 6990/8 · 4114/6 |
| 29 | Torre da Serra da Estrela | An open notched crown at the summit marker and a stepped cornice beneath the radar domes. [Planalto da Torre](https://visitseia.pt/geositios/planalto-da-torre/) · [Historic and present radar towers](https://commons.wikimedia.org/wiki/Category:Torres_g%C3%A9meas_da_Esta%C3%A7%C3%A3o_de_Radar_da_Torre) | 2824/7 · 2368/6 · 1912/5 | 3042/7 · 2586/6 · 2130/5 |
| 30 | Paços do Concelho de Viseu | Granite rustication in the central lower register and open roof balustrades beside the clock pediment. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=22981005) | 6624/12 · 5904/12 · 3108/12 | 7128/12 · 6324/12 · 3432/12 |
| 31 | Sé de Leiria | Segmented pediments at the side portal orders, a layered central cornice and curved stone window heads. The detached bell tower remains separate. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=14955162) · [Visite Leiria](https://www.visiteleiria.pt/pontos-de-interesse/locais-de-culto/se-de-leiria/) | 17737/11 · 13405/8 · 6573/6 | 18417/11 · 14085/8 · 7181/6 |

Draw calls remain flat. The largest increase is 18.98% at the distant
tier of Torre de Dornes. The [baseline](../../../test/landmarks-centro/w344-r30-baseline.json)
and [regression test](../../../test/landmarks-centro/w344-r30-second.test.js)
check repeatability, surveyed placement and the per-tier limits.
The [daylight approach file](../../../tools/qa/cameras/polish-w344-r30.json)
uses absolute heights for all nine views. The eight landmark cameras are
17.54–25.56 m from their targets, passed the v10 pose checker and show the
upgraded detail in the [320 × 180 CPU replay](../../../test/landmarks-centro/w344-r30-views.json).
The dam camera is aimed at the road. It passes in the rendered scene and
the baked-grade checker reports it below the unmodified ground, as the
checker does not apply the downstream grade hook.

### Round 31 — fourth Centro polish pass

The selection continues the Round 28 screening order at raw ranks 32–39.
All eight retain their registered height, placement and surveyed footprint.
The three-tier terrain audit found zero actionable candidates before and
after. Seven draw budgets stayed flat and the Malhoa museum went from
11/8/6 to 8/6/5 calls. The largest triangle increase is 24.71% at the
middle tier of Piódão.

| Raw rank | Landmark | Revised feature and reference | Triangles/draw calls before, near · middle · far | After, near · middle · far |
| ---: | --- | --- | --- | --- |
| 32 | Museu Nacional Ferroviário | Inset doors and window glazing, granite window dressings and the former provisions warehouse entrance. [Museum](https://www.fmnf.pt/pt/visita/planear-visita/museu-nacional-ferroviario/) · [Station inventory](https://www.municipiosefreguesias.pt/ponto-de-interesse/27419/estacao-ferroviaria-do-entroncamento) | 6777/11 · 4293/9 · 2037/7 | 6921/11 · 4437/9 · 2049/7 |
| 33 | Museu de José Malhoa | Six-column portico, flat lintel and recessed entry, with depth and contrast in the side openings. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73586) · [Historic street elevation](https://research.unl.pt/ws/portalfiles/portal/12896182/dicionario_quemquem.pdf#page=76) | 9841/11 · 6009/8 · 3041/6 | 9079/8 · 5719/6 · 2935/5 |
| 34 | Casa dos Patudos | Deep gallery bays with piers and cornice caps, two-tone wall dressings and a recessed lower arcade. [Casa dos Patudos](https://casadospatudos.pt/) | 22898/11 · 13034/8 · 5758/6 | 23498/11 · 13430/8 · 6094/6 |
| 35 | Sé da Guarda | Layered granite west portal mouldings and a low faceted cap above the stair turret. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71096) | 10783/11 · 7433/9 · 4763/6 | 10883/11 · 7533/9 · 4827/6 |
| 36 | Piódão | Blue door and window joinery in the schist streetscape, slate roof edges and a stronger blue cornice on the whitewashed church. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73200) · [Visit Arganil](https://www.visitarganil.pt/diretorio/aldeia-historica-do-piodao/) | 7752/21 · 3108/19 · 2052/15 | 9660/21 · 3876/19 · 2052/15 |
| 37 | Monsanto | Granite jambs, sills and doorway relief in the houses beside the Lucano tower and stepped roof lines in the rocky hillside scene. [Historic villages guide](https://aldeiashistoricasdeportugal.com/wp-content/uploads/2020/12/Guia_Rede_Percursos_Cicloturisticos_2020_AFDIGITAL_v5_compressed_MQ.pdf#page=24) · [Idanha-a-Nova townscape inventory](https://www.cm-idanhanova.pt/media/311671/Delimita%C3%A7%C3%A3o%20da%20ARU%20de%20Monsanto_Vfinal.pdf#page=35) | 12455/11 · 9215/9 · 5243/6 | 13907/11 · 9743/9 · 5735/6 |
| 38 | Palácio da Quinta da Cardiga | Manueline stone portal with pointed profile, tiled panel and dressed roof edge on the palace range. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74449) | 18103/14 · 14899/11 · 7311/8 | 18227/14 · 15023/11 · 7387/8 |
| 39 | Museu de Santa Joana | The convent church's galilee, layered frontispiece and shadowed stone-framed upper openings. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71149) | 19335/11 · 13571/8 · 6279/6 | 19575/11 · 13751/8 · 6303/6 |

The eight [daylight cameras](../../../tools/qa/cameras/polish-w344-r31.json)
passed the v10 pose checker without movement. Distances are 3D to the
chosen façade or village sector. Height is absolute. The [CPU replay](../../../test/landmarks-centro/w344-r31-replay.mjs)
uses the capture field of view of 67° vertically with a 320 × 180 raster.
It traces mounted geometry, terrain, roads, ordinary buildings, heritage
and tree triangles emitted by Props and Landscape. It samples static tree
shape without GPU foliage effects. Coverage below is the visible landmark
bounding box as a fraction of the full viewport width and height.

| Landmark | Range / absolute altitude / clearance above ground (m) | Coverage | Visible pixels within 12 m of the target |
| --- | --- | --- | ---: |
| Ferroviário | 32.02 / 37.80 / 1.75 | 54% × 23% | 3309 |
| Malhoa | 78.06 / 126.45 / 71.00 | 28% × 69% | 373 |
| Patudos | 32.21 / 19.89 / 1.75 | 58% × 32% | 2750 |
| Sé da Guarda | 38.64 / 1035.38 / 1.75 | 32% × 63% | 7750 |
| Piódão | 38.60 / 686.57 / 5.20 | 91% × 100% | 339 |
| Monsanto | 32.25 / 656.19 / 19.00 | 72% × 50% | 2906 |
| Cardiga | 73.27 / 43.97 / 18.00 | 79% × 48% | 219 |
| Santa Joana | 38.02 / 18.46 / 4.20 | 93% × 69% | 3390 |

No neighbouring house pixels overlap any landmark mask. Seven views are
clear of foreground tree triangles over the entire landmark mask. Malhoa's
portico sector is also clear. Trees cover 309 of 6588 projected museum
pixels outside that sector (4.69%). Park approaches at street height had
heavier screening. The elevated camera prioritises the clear portico and
shows the low museum within its wooded setting. The Piódão composition
shows part of the village with the church square behind it. The Santa Joana
composition favours the church frontage and crops part of the convent wing.
At Monsanto, nearby heritage overlaps 373 pixels outside the target sector.

The [survey baseline](../../../test/landmarks-centro/w344-r31-baseline.json),
[view evidence](../../../test/landmarks-centro/w344-r31-views.json) and
[Round 31 tests](../../../test/landmarks-centro/w344-r31.test.js) check the
changed models and tied poses. The Round 27 geometry test uses the Round 31
budgets for the two changed village compositions and passed all 45 checks.
The capture handoff uses the existing registry and v10 tiles. GPU captures
and frame timings remain for the architect's visual and performance review.

### Ember round 1 — fifth Centro polish pass

Selection continues the Round 28 screening order after Round 31 (raw
ranks 32–39). Rerunning the Round 28 scan on the current tree and
screening out the Round 28 exclusions (the three dams, the Fátima
basilica, Alcobaça, the Figueira casino and Costa Nova) and every model
in the Round 28, 29, 30 and 31 polish tables leaves the eight below as
the lowest-scoring survivors (current scan ranks 38–46, scores
3.294–3.432; Monsanto at rank 41 was polished in Round 31). Earlier
rebuilds do not exempt a model, following Rounds 29 and 31. Each model
keeps its OSM footprint, anchor, rotation and registered height; all
relief stays inside the surveyed recess faces, reuses existing
material batches, and adds no draw calls at any tier. The largest
triangle increase is 20.6% (Hospital Termal, middle tier).

| Landmark | Revised feature | Triangles/draws before, near · middle · far | After |
| --- | --- | --- | --- |
| Hospital Termal das Caldas da Rainha | Sills under the upper sash rows, pier bases, corbels below the eaves band, dressed door jambs and threshold at the hospital portal, and a lit lower window row on the Pópulo church [inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=4032391) | 14390/12 · 9874/9 · 4994/6 | 17098/12 · 11910/9 · 5250/6 |
| Convento de São Francisco, Coimbra | Corbels and pier strips on the convent ranges, an iron balcony over the central opening, proud portal colonnettes and steps, and buttress strips with blind panels on the church sides [municipal itinerary](https://www.cm-coimbra.pt/wp-content/uploads/2018/09/fundac%CC%A7a%CC%83o-da-nacionalidade_final0.pdf#page=1) | 25872/11 · 16512/8 · 7616/6 | 28332/11 · 17712/8 · 8372/6 |
| Teatro Viriato, Viseu | Dentil courses below both cornices, keystones over the three front arches, threshold steps, sills on the rear openings and a lit ground row on the side fronts [archive](https://www.teatroviriato.com/contents/pagecollapseitem/relact-contas-2010.pdf#page=2) | 5966/11 · 3854/8 · 2086/6 | 7094/11 · 4346/8 · 2230/6 |
| Jardim do Paço Episcopal, Castelo Branco | Coursed bands and corner piers on the terrace front, stepped cheek walls along the three stairs, lioz edging around the parterre beds, segmented fountain coping and a continuous rail over the upper balusters | 26292/13 · 26292/13 · 26292/13 | 28320/13 · 28320/13 · 28320/13 |
| Sé de Viseu | Threshold steps at the mannerist portal, canopies over the flanking niches, full-height strips at the outer pilasters, sills, blind panels and corbels on the buttressed side walls, and mullion crosses in both tower belfries [inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70673) | 10246/12 · 7000/9 · 4236/6 | 10672/12 · 7426/9 · 4266/6 |
| Coliseu Figueirense | Pier strips between the pointed arches, corbels below the crown and poster cases flanking the gate (Figueira arena only; the Nazaré arena is unchanged) [history](https://www.toirosfigueiradafoz.com/apertura/informacion.html) | 15062/12 · 14002/9 · 6042/6 | 16634/12 · 14566/9 · 6042/6 |
| Mosteiro de Santa Cruz, Coimbra | Framed blind panels flanking the portal, sill courses and a plinth band on the convent ranges, and buttress strips with blind panels on the church sides [Visit Portugal](https://www.visitportugal.com/pt-pt/NR/exeres/307DCE89-EA18-4449-AFB6-B09E597FE6E1) | 18035/12 · 13327/9 · 6631/6 | 19907/12 · 14911/9 · 7243/6 |
| Farol da Barra, Ílhavo | Stair lights with dressed jambs on the east and west faces of every shaft band, and sills and a threshold at the keeper house [leaflet](https://jf-gafanhadanazare.pt/wp-content/uploads/2019/02/Folheto-Farol-alterado2019.pdf#page=2) | 9645/14 · 8225/10 · 6137/7 | 10977/14 · 9557/10 · 7217/7 |

The [baseline](../../../test/landmarks-centro/ember-centro-r1-baseline.json)
and [tests](../../../test/landmarks-centro/ember-centro-r1.test.js) check
the surveyed plan, anchor, rotation and registered height against the
pre-edit scan, deterministic rebuilds, unchanged draw counts and the
+25% per-tier triangle caps at High. The eight
[daylight cameras](../../../tools/qa/cameras/ember-centro-r1.json) use
absolute altitudes, stand 48–62 m from their facade or shaft targets,
and passed the v10 pose checker with no movement. No browser capture,
rebake or tile change was made; GPU captures and frame timings remain
for the architect's review.

### Ember round 2 — sixth Centro polish pass

Selection continues the Round 28 screening order after Ember round 1.
Rerunning the Round 28 scan on the current tree and screening out the
Round 28 exclusions (the three dams, the Fátima basilica, Alcobaça, the
Figueira casino and Costa Nova), every model in the Round 28, 29, 30
and 31 polish tables and in Ember round 1, and transport structures
(the Nazaré ascensor, between Teatro Aveirense and Sé Velha in scan
order, is a funicular structure owned elsewhere) leaves the eight
below as the lowest-scoring survivors (pre-edit scan ranks 41–56,
scores 3.466–3.730). Each model keeps its OSM footprint, anchor,
rotation and registered height; all relief stays inside the surveyed
recess faces or the existing front planes, reuses existing material
batches, and adds no draw calls at any tier. The largest triangle
increase is 24.6% (Pousada, near tier).

| Landmark | Revised feature | Triangles/draws before, near · middle · far | After |
| --- | --- | --- | --- |
| Jardim Botânico de Coimbra (Estufa Grande) | Whitewashed corner piers with iron caps on every glazed bay, dentils under the central eaves band, glazed side doors with stone pediments and thresholds, and dressed thresholds at both glazed entrances | 5230/11 · 4342/10 · 3454/9 | 6446/11 · 5126/10 · 3950/9 |
| Aveiro Arte Nova (canal front) | Lioz corner pilasters with caps and bases, framed dark azulejo panels flanking the door, sills under the piano-nobile lights, iron balconies under the upper windows, a pediment finial and threshold, dressed corner piers, sill courses and capped chimneys on the canal houses | 9955/9 · 9955/9 · 9955/9 | 10639/9 · 10639/9 · 10639/9 |
| Pousada da Serra da Estrela (former sanatorium) | Granite plinth along every range, corbels under the eaves band, granite pilaster strips between the ward windows on the closed fronts, mullions in the open loggias and sills under the south ground-floor windows | 15869/10 · 12113/7 · 6581/6 | 19769/10 · 13457/7 · 7025/6 |
| Teatro Aveirense | Keystones over the three tall front arches, dressed thresholds, poster cases on the piers between the ground openings, an iron balcony over the central upper window, sills under the front and side windows, pilaster strips on the side fronts and sills on the stage house | 9444/11 · 4344/9 · 1434/6 | 10536/11 · 5244/9 · 1542/6 |
| Sé Velha de Coimbra | Granite buttress strips between the nave lights with corbels below the eaves band, dressed thresholds and sills at the west and south portals, corner pilasters and corbels on the crossing tower, and pilaster strips with sills on the cloister ranges and court | 13512/12 · 11280/9 · 6110/6 | 15444/12 · 12720/9 · 6398/6 |
| Forte de São Miguel Arcanjo, Nazaré | Corbels carrying the parapet band, sills under the curtain slits and stone strips at the curtain ends, jamb bases and a threshold at the land gate, corner strips on the raised terrace, corbelled brackets under the four sentry boxes and dressed bands and door jambs on the lantern shaft | 7698/21 · 6398/17 · 3222/13 | 9138/21 · 7178/17 · 3318/13 |
| Mosteiro de Celas, Coimbra | Lancets with granite buttress strips on the church walls, corbelled below its eaves band, thresholds and sills on the abbey front, pilaster strips on the dormitory ranges and cloister court, and corner strips and a sill on the garden gazebo | 13194/11 · 9442/8 · 4678/6 | 15754/11 · 11618/8 · 5142/6 |
| Catedral de Idanha-a-Velha | Stone cross closing the bell-wall pediment, sills under the bell openings, corbels below the front and side eaves courses, a dressed portal threshold and sill, and sills with granite strips between the side lights | 3774/12 · 2806/9 · 1650/7 | 4362/12 · 3046/9 · 1674/7 |

The [baseline](../../../test/landmarks-centro/ember-centro-r2-baseline.json)
and [tests](../../../test/landmarks-centro/ember-r2.test.js) check the
surveyed plan, anchor, rotation and registered height against the
pre-edit scan, deterministic rebuilds, unchanged draw counts and the
+25% per-tier triangle caps at High. The eight
[daylight cameras](../../../tools/qa/cameras/ember-centro-r2.json) use
absolute altitudes, stand 38–47 m from their facade targets, and passed
the v10 pose checker with no movement. No browser capture, rebake or
tile change was made; GPU captures and frame timings remain for the
architect's review.

### Ember round 3 — seventh Centro polish pass

Selection continues the Round 28 screening order after Ember round 2.
Rerunning the Round 28 scan on the current tree and screening out the
Round 28 exclusions (the three dams, the Fátima basilica, Alcobaça, the
Figueira casino and Costa Nova), every model in the Round 28, 29, 30
and 31 polish tables and in Ember rounds 1 and 2, and transport
structures, leaves the eight below as the lowest-scoring survivors
(pre-edit scan ranks 51–63, scores 3.745–3.993). Each model keeps its
OSM footprint, anchor, rotation and registered height; all relief
stays inside the surveyed recess faces or the existing front planes,
reuses existing material batches, and adds no draw calls at any tier.
The largest triangle increase is 24.6% (Sabugal, near tier).

| Landmark | Revised feature | Triangles/draws before, near · middle · far | After |
| --- | --- | --- | --- |
| Fortaleza de Peniche | Deeper dressed sills under the ground-floor barred lights, vertical limestone strips between the prison bays, corbels under the eaves bands, corner pilasters on every block face, and a lintel, flanking pilasters and grounded threshold steps at the gate | 14072/10 · 10220/8 · 7652/7 | 17384/10 · 12092/8 · 8660/7 |
| Casa-Museu Egas Moniz, Avanca | Lioz sills under the piano-nobile and tower lights, threshold steps at the three entrance arches, pilasters between the arches and at every bay division, corner pilasters and corbels on the hipped towers, and a sill and threshold on the side wing | 8198/10 · 6158/8 · 3170/6 | 10046/10 · 7406/8 · 3890/6 |
| Termas de Luso | Lioz sills under the ground-floor spa windows, grounded threshold steps at the three framed doors, pilaster strips between every bay of the long oblique front, and sills with pier strips on the secondary elevations | 8392/11 · 5308/8 · 2236/6 | 9520/11 · 6244/8 · 2524/6 |
| Mercado Santana, Leiria | Sills and thresholds at each curved-arcade shopfront, end pier strips between the arcade bays, corbels under the top band, a continuous sill course, sills and pier strips on the secondary fronts, and sills under the corner-turret lights | 15582/10 · 10986/8 · 5094/6 | 17394/10 · 12690/8 · 5178/6 |
| Castelo do Sabugal | A parapet band with corbels, a centred arrow slit with sill, a plinth course and dressed corner strips on every curtain face; threshold steps and corbels at the pointed gate; sills under the keep's paired upper lights, archivolt and lancets, a strip between the paired lights, and corbels below the keep band | 12610/10 · 11170/8 · 7594/5 | 15716/10 · 12848/8 · 8516/5 |
| Sé de Castelo Branco | Granite threshold steps at the great west portal and side portals, sills under the central and flanking upper lights, pilasters flanking the archivolt and dividing the long west frontage, corbels below the front cornice, sills and buttress strips along the nave walls, and dressed lower lights and corner pilasters on the paired belfries | 14734/11 · 10606/9 · 5580/6 | 16918/11 · 12154/9 · 6300/6 |
| Museu de Leiria | Lioz sills under both convent window rows, the cloister lights and the church lancets, pilaster and buttress strips at every bay division and dressed corner strips on the ranges and nave walls, thresholds at the cloister arches, grounded portal steps, a sill under the great church window and flanking lights, and corbels below the church cornice | 27345/11 · 14665/8 · 6365/6 | 29145/11 · 16381/8 · 6581/6 |
| Igreja da Graça, Santarém | Limestone threshold steps at the Manueline portal, pilasters flanking the archivolt orders, sills under the flanking lights, corbels below the string courses, and sills, strips between the lancets and a plinth course on the nave walls | 12898/12 · 8750/9 · 3804/6 | 14086/12 · 9674/9 · 4188/6 |

The [baseline](../../../test/landmarks-centro/ember-r3-baseline.json)
and [tests](../../../test/landmarks-centro/ember-r3.test.js) check the
surveyed plan, anchor, rotation and registered height against the
pre-edit scan, deterministic rebuilds, unchanged draw counts and the
+25% per-tier triangle caps at High. The eight
[daylight cameras](../../../tools/qa/cameras/ember-centro-r3.json) use
absolute altitudes, stand 38–56 m from their facade targets, and passed
the v10 pose checker with no movement (the `--fix` output was
byte-identical). The fixed Round 26/27/28 budget tables for Peniche,
Sabugal and the Graça need superseding limits from the R3 baseline at
integration, as already pending for the Ember 1/2 models in
`w344-r27-fixes.test.js`. No browser capture, rebake or tile change was
made; GPU captures and frame timings remain for the architect's review.

### Ember round 4 — eighth Centro polish pass

Selection continues the Round 28 screening order after Ember round 3.
Rerunning the Round 28 scan on the current tree and screening out the
Round 28 exclusions (the three dams, the Fátima basilica, Alcobaça, the
Figueira casino and Costa Nova), every model in the Round 28, 29, 30
and 31 polish tables and in Ember rounds 1, 2 and 3, and transport
structures, leaves the eight below as the lowest-scoring survivors
(pre-edit scan ranks 56–68, scores 4.007–4.111). Each model keeps its
OSM footprint, anchor, rotation and registered height; all relief
stays inside the surveyed recess faces or the existing front planes,
reuses existing material batches, and adds no draw calls at any tier.
The largest triangle increase is 23.9% (Chalés das Penhas Douradas,
middle tier).

| Landmark | Revised feature | Triangles/draws before, near · middle · far | After |
| --- | --- | --- | --- |
| Chalés das Penhas Douradas | Granite threshold steps and jamb strips at every chalet door, a sill under the attic light and corbels under the front eaves band, trim strips at the bay divisions and a plinth course on the secondary fronts, and threshold steps with jamb strips at the Casa da Fraga shelter [Manteigas municipal plan](https://cm-manteigas.pt/wp-content/uploads/2025/09/Relatorio-da-Proposta-do-Plano.pdf#page=146) | 10429/9 · 6589/7 · 4069/6 | 12361/9 · 8161/7 · 4405/6 |
| Igreja de Marvila, Santarém | Threshold steps at the Manueline portal, a lioz sill under the upper light, pilaster strips between the portal and the corner pilasters and corbels under the front band; sills and division strips on the nave walls, a sill, corner pilasters and corbels on the chancel end, and a sill, base course and corbels on the bell tower [heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70432) | 9281/13 · 5405/10 · 2915/7 | 10877/13 · 6065/10 · 3179/7 |
| Sé de Santarém | Threshold steps at the three portals of the mannerist front, sills under its two central lights and corbels under the crowning cornice; sills, a second pilaster at every bay division, a plinth course and corbels on the nave walls; dressed caps on the attic pilasters [baroque inventory](https://baroqueart.museumwnf.org/database_item.php?id=monument%3BBAR%3Bpt%3BMon11%3B4%3Bpt) | 8974/10 · 6358/8 · 3246/6 | 10858/10 · 7330/8 · 3894/6 |
| Mosteiro de Santa Clara-a-Velha, Coimbra | Threshold steps at the Gothic portal, sills under the flanking lancets, pilaster strips between portal and lancets and corbels below the gable coping; sills, a plinth course and corbels on the nave walls, and a sill, mirrored buttress strip, plinth course and corbels at the chancel [heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70696) | 11232/13 · 5972/10 · 2954/7 | 13488/13 · 6788/10 · 3326/7 |
| Santuário do Senhor Jesus da Pedra | Threshold steps and jamb pilasters at the portals of the three exposed fronts, a sill under the blind mirrored panel and corbels under the top band; a sill, threshold steps and corner strips on the secondary fronts; and a sill, plinth course and corbels on the hexagonal lantern above the unfinished towers [heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=14696121) · [unfinished towers](https://www.e-cultura.pt/patrimonio_item/7515) | 9439/11 · 7927/9 · 4123/6 | 11215/11 · 8935/9 · 4411/6 |
| Castelo de Leiria | Sills, corner strips, a plinth course and corbels on the keep and the palace corner turrets, with a dressed ledge below the high keep door; sills, division strips, a plinth course and a top band on the lower palace range; sills, division strips and a sill course in the Paços Novos hall, with dressed pier strips and capitals between its eight pointed arches; and a sill with flanking pilasters on the Santa Pena chancel [historic centre plan](https://www.cm-leiria.pt/uploads/writer_file/document/1778/ARU_Centro_Historico_aditamento_aprovado_pela_Acssembleia_Municipal_em_11-09-2015.pdf#page=6) | 12850/11 · 10882/8 · 8446/6 | 15910/11 · 13270/8 · 9334/6 |
| Castelo de Porto de Mós | Threshold steps at the pointed gate, sills under the three upper lights, corner pilasters and corbels under the front cornice; sills, division strips, a plinth course and corbels on the side walls; and sills under the tower light and slit, corner strips, a plinth course and corbels on every tower face below the cornice and green spire [Visit Portugal](https://www.visitportugal.com/pt-pt/content/castelo-de-porto-de-mos) | 11058/11 · 7614/9 · 3778/6 | 13614/11 · 9138/9 · 4162/6 |
| Castelo de Longroiva | Threshold steps at the pointed enclosure gate, sills under its flanking slits and corbels under the gate band; deeper sills, division strips and corbels on the broken curtain; a dressed ledge below the high keep door, corner pilasters, deeper sills under the keep slits, corner strips and corbels under the crown band [heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71169) | 4868/11 · 3244/8 · 1816/5 | 5972/11 · 3832/8 · 1888/5 |

The [baseline](../../../test/landmarks-centro/ember-r4-baseline.json)
and [tests](../../../test/landmarks-centro/ember-r4.test.js) check the
surveyed plan, anchor, rotation and registered height against the
pre-edit scan, deterministic rebuilds, unchanged draw counts and the
+25% per-tier triangle caps at High. The eight
[daylight cameras](../../../tools/qa/cameras/ember-centro-r4.json) use
absolute altitudes, stand 38–50 m from their facade targets, and passed
the v10 pose checker with no movement. The fixed Round 26/27/28
budget tables for the models above need superseding limits from the R4
baseline at integration, as already pending for the Ember 1/2/3 models
in `w344-r27-fixes.test.js`. No browser capture, rebake or tile change
was made; GPU captures and frame timings remain for the architect's
review.

### Ember round 5 — ninth Centro polish pass

Selection continues the Round 28 screening order after Ember round 4.
Rerunning the Round 28 scan on the current tree and screening out the
Round 28 exclusions (the three dams, the Fátima basilica, Alcobaça, the
Figueira casino and Costa Nova), every model in the Round 28, 29, 30
and 31 polish tables and in Ember rounds 1–4, and transport
structures, leaves the eight below as the lowest-scoring survivors
(pre-edit scan ranks 62–74, scores 4.148–4.366). Each model keeps its
OSM footprint, anchor, rotation and registered height; all relief
stays inside the surveyed recess faces or the existing front planes,
reuses existing material batches, and adds no draw calls at any tier.
The largest triangle increase is 23.7% (Sinagoga de Tomar, middle
tier).

| Landmark | Revised feature | Triangles/draws before, near · middle · far | After |
| --- | --- | --- | --- |
| Santuário de Nossa Senhora da Nazaré | Threshold steps at the great portal, deeper sills under the central, flanking and outer upper lights, pilaster strips between the outer ground bays and corbels below the crowning cornice; nave-wall sills and division strips; a shaft course and bell-opening sill on both towers | 17405/12 · 12421/9 · 6521/6 | 18881/12 · 13489/9 · 6761/6 |
| Sinagoga de Tomar | A wider grounded threshold step at the Gothic portal, a deeper sill under the upper light, a strip between door and window, corner pilasters and corbels below the eaves cornice; rear-light sills and corner strips on the long side faces | 2724/13 · 1064/10 · 640/7 | 3108/13 · 1316/10 · 712/7 |
| Santuário do Senhor Jesus dos Milagres | Threshold steps at all five front doors, deeper sills under the upper register, full-height pilaster strips between the ground bays and corbels below the top band; division strips and corbels on the nave walls; tower-shaft corner strips and a bell-opening sill | 14865/13 · 10561/10 · 6359/7 | 16497/13 · 11305/10 · 6431/7 |
| Igreja Matriz de Cortegaça | Granite threshold steps at the azulejo portal, a ledge under the rose, pilasters flanking the archivolt, sills under the side panels and upper lights and corbels below the front cornice; nave-wall sills and division strips; a bell-opening sill and corner strips on the paired towers | 9547/11 · 7027/9 · 3937/6 | 10507/11 · 7807/9 · 4009/6 |
| Igreja de São João Baptista, Tomar | Threshold steps at the Manueline portal, a ledge under the rose, sills under the flanking lights and corbels below the gable band; nave-wall sills, division strips and a plinth course; shaft-light sills, corner strips and corbels on the square belfry stage, dressed pier bases and springing ledges on the octagonal bell stage | 12844/22 · 10808/17 · 7570/11 | 14188/22 · 11852/17 · 7930/11 |
| Igreja de Santa Maria Maior, Covilhã | Lioz threshold steps at the azulejo portal, sills under the side door panels and upper lights, corner pilasters and corbels below the front cornice; nave-wall sills, division strips, a plinth course and corbels; corner strips and a bell-opening sill on the tower | 10083/13 · 6431/10 · 3453/7 | 11475/13 · 7127/10 · 3597/7 |
| Igreja Matriz de Seia | Lioz threshold steps at the portal, sills under the central and flanking lights, corner pilasters and corbels below the front cornice; nave-wall sills, division strips, a plinth course and corbels; corner strips and a bell-opening sill on both towers | 10049/12 · 7405/9 · 4049/6 | 11489/12 · 8317/9 · 4193/6 |
| Biblioteca Joanina, Coimbra | A wider grounded marble step under the courtyard portal flight, pilaster strips between the outer engaged shafts and the corner pilasters, and corbels below the front cornice; marble sills under both stack window rows, division strips, corner strips, a plinth course and corbels on the stack faces | 8841/11 · 4841/8 · 2305/6 | 10245/11 · 5573/8 · 2413/6 |

The [baseline](../../../test/landmarks-centro/ember-r5-baseline.json)
and [tests](../../../test/landmarks-centro/ember-r5.test.js) check the
surveyed plan, anchor, rotation and registered height against the
pre-edit scan, deterministic rebuilds, unchanged draw counts and the
+25% per-tier triangle caps at High. The eight
[daylight cameras](../../../tools/qa/cameras/ember-centro-r5.json) use
absolute altitudes, stand about 34 m from their facade targets at
street eye height, and passed the v10 pose checker. The fixed Round
26 budget table in `w344-r27-fixes.test.js` now also covers
Biblioteca Joanina and Santa Maria Maior da Covilhã over their old
limits and needs superseding limits from the R5 baseline at
integration, as already pending for the Ember 1–4 models. No browser
capture, rebake or tile change was made; GPU captures and frame
timings remain for the architect's review.

### Ember round 6 — tenth Centro polish pass

Selection continues the Round 28 screening order after Ember round 5.
Rerunning the Round 28 scan on the current tree and screening out the
Round 28 exclusions (the three dams, the Fátima basilica, Alcobaça, the
Figueira casino and Costa Nova), every model in the Round 28, 29, 30
and 31 polish tables and in Ember rounds 1–5, and transport
structures (Coimbra-A station, between Sé de Aveiro and the Golegã in
scan order, is a rail structure owned elsewhere), leaves the eight
below as the lowest-scoring survivors (pre-edit scan ranks 70 and
76–79 and 82–83 and 86, scores 4.382–4.491). Each model keeps its
OSM footprint, anchor, rotation and registered height; all relief
stays inside the surveyed recess faces or the existing front planes,
reuses existing material batches, and adds no draw calls at any tier.
The largest triangle increase is 23.3% (Hotel Astória, near tier).

| Landmark | Revised feature | Triangles/draws before, near · middle · far | After |
| --- | --- | --- | --- |
| Farol do Penedo da Saudade | Stone sills and lintels at the three square-tower shaft lights, corbels below the gallery band, sills under the keeper-house barred lights, corner pilasters and corbels under its eaves course, and grounded threshold steps at the keeper door [Maritime Authority](https://www.amn.pt/DF/Paginas/FarolPenedoSaudade.aspx) | 9275/21 · 5615/17 · 2687/13 | 11279/21 · 6587/17 · 3119/13 |
| Casa do Passal | Granite sills under the upper front windows, upper pilaster strips between them, threshold steps at the central door below the pillared balcony and corbels under the eaves cornice; sills and bay-division strips on the side walls; sill and corner strips on each slate dormer [Sousa Mendes museum](https://museuaristidesdesousamendes.com/arquitetura) | 7484/10 · 5144/8 · 2444/6 | 8396/10 · 5864/8 · 2588/6 |
| Igreja de Santa Maria dos Olivais, Tomar | Grounded threshold steps below the pointed west portal, corner pilasters and corbels under the portal band, sills under the lateral lights; a ledge and plinth course under the nave rose, nave-light sills, division strips, a plinth course and corbels under the nave cornice [municipal plan](https://www.cm-tomar.pt/images/CMT/visitar/documentos/mapas/01_Igreja_Santa_Maria_dos_Olivais.pdf#page=2) · [pointed west portal and rose](https://research.unl.pt/ws/portalfiles/portal/4111415/A_musica_no_convento_FINAL.pdf#page=61) | 11638/12 · 7298/9 · 4172/6 | 13438/12 · 8090/9 · 4388/6 |
| Hotel Astória, Coimbra | Dressed thresholds at the ground-floor bays, deeper stone sills under the piano-nobile windows, corner pilasters on the narrow mansard faces and corbels carrying the top band; a sill and corbel on the rounded river-corner turret [heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=12496738) | 10608/10 · 7056/8 · 5280/6 | 13080/10 · 8496/8 · 5712/6 |
| Santuário de Nossa Senhora da Encarnação, Leiria | Keystones over the seven galilee arches, threshold steps at the central door, sills under the upper galilee lights and corbels below the crowning cornice; a bell-opening sill, corner strips, a plinth course and corbels on the belfry [Visit Portugal](https://www.visitportugal.com/pt-pt/NR/exeres/48D88A0A-074D-40C6-8787-4A963F7106AD) | 10586/11 · 5826/8 · 2738/6 | 12146/11 · 6666/8 · 2870/6 |
| Igreja da Misericórdia de Viseu | Granite sills under both front window registers, a bay-division pilaster in each outer bay, threshold steps at the great portal, a sill under the central upper light and corbels below the Rococo cornice; nave-light sills, division strips, a plinth course and corbels on the side walls; a bell-opening sill and corner pilasters on the paired towers [heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=155970) | 12639/12 · 7523/9 · 4053/7 | 14955/12 · 8735/9 · 4773/7 |
| Sé de Aveiro | Grounded threshold steps and a keystone at the great portal, granite sills under the tall side and central upper lights, upper pilaster strips in the outer bays and corbels below the front cornice; nave-light sills, division strips, a plinth course and corbels on the side walls; a tower-light sill, corner pilasters and corbels on the bell tower [heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73187) | 10938/11 · 6286/8 · 3288/6 | 12978/11 · 7234/8 · 3768/6 |
| Igreja Matriz da Golegã | Grounded threshold steps at the lobed Manueline portal, a stone ledge under the rose, pilaster strips beyond the twisted shafts, sills under the flanking lights and corbels below the portal band; a tower-light sill, corner strips, a plinth course and corbels on the square belfry [Cultura Portugal](https://culturaportugal.gov.pt/pt/conhecer/local/_lvt/igreja-matriz-da-golega/) | 10566/11 · 5938/8 · 2944/6 | 12318/11 · 6754/8 · 3124/6 |

The [baseline](../../../test/landmarks-centro/ember-r6-baseline.json)
and [tests](../../../test/landmarks-centro/ember-r6.test.js) check the
surveyed plan, anchor, rotation and registered height against the
pre-edit scan, deterministic rebuilds, unchanged draw counts and the
+25% per-tier triangle caps at High. The eight
[daylight cameras](../../../tools/qa/cameras/ember-centro-r6.json) use
absolute altitudes, stand 34–46 m from their facade targets, and passed
the v10 pose checker with no movement. The three-tier terrain audit
shows no new candidate kinds: the below-grade perimeter findings on
the Misericórdia, Passal, Olivais and Encarnação repeat identically
at every tier and sit on the untouched shell foundations. The fixed
older budget tables for the models above need superseding limits from
the R6 baseline at integration, as already pending for the Ember 1–5
models. No browser capture, rebake or tile change was made; GPU
captures and frame timings remain for the architect's review.

### Ember round 7 — eleventh Centro polish pass

Selection continues the Round 28 screening order after Ember round 6.
Rerunning the Round 28 scan on the current tree and screening out the
Round 28 exclusions (the three dams, the Fátima basilica, Alcobaça, the
Figueira casino and Costa Nova), every model in the Round 28, 29, 30
and 31 polish tables and in Ember rounds 1–6, transport and water
structures (the Nazaré ascensor, Coimbra-A station and the São
Sebastião aqueduct), and the Penela keep repaired in Round 28, leaves
the eight below as the lowest-scoring survivors (pre-edit scan ranks
79, 81, 84, 86, 88, 91, 96 and 98, scores 4.510–4.853). Each model keeps
its OSM footprint, anchor, rotation and registered height; all relief
stays inside the surveyed recess faces, the existing front planes or
the curtain line, reuses existing material batches, and adds no draw
calls at any tier. The largest triangle increase is 20.6% (Portugal
dos Pequenitos, near tier).

| Landmark | Revised feature | Triangles/draws before, near · middle · far | After |
| --- | --- | --- | --- |
| Portugal dos Pequenitos, Coimbra | Grounded threshold steps at the miniature portals, sills under the flanking and palace upper lights, corner strips on the tall fronts, sills under the side lights of the high miniatures, and corbels under the eaves band [park operator](https://portugaldospequenitos.pt/) · [Lisbon Municipal Archive](https://arquivomunicipal.lisboa.pt/publicacoes/documento-do-mes/detalhe/o-portugal-dos-pequenitos-celebra-85-anos) | 9326/11 · 6978/8 · 5122/6 | 11246/11 · 8070/8 · 5122/6 |
| Museu da Cerâmica, Caldas da Rainha | Lioz sills under both window rows, threshold steps at the two canopied entrances, a sill under the central garden light, granite pier strips and a plinth course on the side faces, corbels under the eaves band, and sills with corner strips on the garden turret [heritage inventory](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=18557963) | 8265/12 · 5557/9 · 2477/7 | 9525/12 · 6337/9 · 2525/7 |
| Museu do Vidro, Marinha Grande | Lioz sills under both sash rows of the Stephens residence front and secondary fronts, pier strips between the outer bays, threshold steps at the classical porch door, a keystone over the central upper light, stone mullions in the front sash rows, and corbels under the roofline balustrade [heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71808) | 9642/11 · 6734/8 · 4494/6 | 10650/11 · 7310/8 · 4494/6 |
| Farol da Berlenga | Dressed sills under the three shaft lights on every tower face, lintel bars across the shaft lights, corbels carrying the gallery band, and sills with corbels under the keeper-house eaves [Maritime Authority](https://www.amn.pt/DF/Paginas/FaroldaBerlenga.aspx) | 6940/11 · 4828/9 · 2572/7 | 8092/11 · 5356/9 · 2572/7 |
| Balcões da Praça Rodrigues Lobo, Leiria | Dressed pier bases and capitals along the arcade, trim keystones closing the twelve arches, lioz sills under the top-floor sash, threshold steps at the recessed shopfronts, corbels under the eaves band, and iron balconies on the top sash [municipal square guide](https://www.visiteleiria.pt/pontos-de-interesse/patrimonio/praca-rodrigues-lobo/) · [arcaded shops](https://www.visiteleiria.pt/janelasmodal/praca-rodrigues-lobo/) | 9953/11 · 8225/11 · 6641/8 | 11945/11 · 8921/11 · 7193/8 |
| Forte de São João Baptista, Berlenga | A projecting cordon course around the polygonal curtain, dressed slit lights with sills and lintels on the long outer faces, sills and corbel blocks at the courtyard slits, and sills, pier strips, corner strips, corbels and threshold steps on the casemate lodging [heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70299) | 16382/12 · 13950/9 · 12046/7 | 18192/12 · 15352/9 · 12680/7 |
| Moinho do Papel, Leiria | Granite sills under the river-front and secondary mill lights, pier strips between the river bays, threshold steps at the mill door, and corbels under the eaves band [municipal museum](https://leiriagenda.cm-leiria.pt/pt/promotores/moinho-do-papel) · [published building survey](https://projetos.dhlab.fcsh.unl.pt/files/original/c3db37ed00ae9dc373e56b18dcd532133bbe2ce1.pdf#page=128) | 5974/12 · 2646/9 · 926/6 | 6802/12 · 3162/9 · 926/6 |
| Sinagoga Bet-Eliahu, Belmonte | Granite steps descending from the raised street threshold, a full-height strip linking the door panels, capitals and bases on the front pilasters, a sill under the upper front light, corbels under the gable eaves band, and division strips, lancet bars and a plinth course on the side walls | 3236/13 · 2238/10 · 1066/7 | 3836/13 · 2526/10 · 1102/7 |

The [baseline](../../../test/landmarks-centro/ember-r7-baseline.json)
and [tests](../../../test/landmarks-centro/ember-r7.test.js) check the
surveyed plan, anchor, rotation and registered height against the
pre-edit scan, deterministic rebuilds, unchanged draw counts and the
+25% per-tier triangle caps at High. The eight
[daylight cameras](../../../tools/qa/cameras/ember-centro-r7.json) use
absolute altitudes, stand 36–46 m from their facade targets, and
passed the v10 pose checker with no movement. The fixed Round 26
budget table in `w344-r27-fixes.test.js` now also covers the Forte de
São João Baptista da Berlenga over its old limit and needs
superseding limits from the R7 baseline at integration, as already
pending for the Ember 1–6 models (the same table already fails for
fifteen earlier Ember models). No browser capture, rebake or tile
change was made; GPU captures and frame timings remain for the
architect's review.

### Ember round 8 — twelfth Centro polish pass

Selection continues the Round 28 screening order after Ember round 7.
Rerunning the Round 28 scan on the current tree and screening out the
Round 28 exclusions (the three dams, the Fátima basilica, Alcobaça, the
Figueira casino and Costa Nova), every model in the Round 28, 29, 30
and 31 polish tables and in Ember rounds 1–7, and transport and water
structures (the Nazaré ascensor, Coimbra-A station, the São
Sebastião aqueduct, the Vilar Formoso and old Aveiro stations), leaves
the eight below as the lowest-scoring survivors (pre-edit scan ranks
94, 98, 100 and 103–107, scores 4.895–5.095). Each model keeps its OSM
footprint, anchor, rotation and registered height; all relief stays
inside the surveyed recess faces, the existing front planes or, for
the Montemor curtain, inside the surveyed 2.2 m wall envelope. It
reuses existing material batches and adds no draw calls at any tier.
The largest triangle increase is 23.8% (Castelo de Montemor-o-Velho,
near tier).

| Landmark | Revised feature | Triangles/draws before, near · middle · far | After |
| --- | --- | --- | --- |
| Paço dos Condes de Ourém | Dressed sills under the paired upper lights and the lower central lights of the palace front, grounded threshold steps and flanking strips at the south portal, sills under its upper lights, corner pilasters and a granite plinth on the long faces, corbels under the frieze at close range, and a sill, corner strips and corbels on every tower face [restoration architect](https://www.a1v2.pt/wp-content/uploads/2020/10/a1v2_1310_Reabilita%C3%A7%C3%A3o-Castelo-e-Pa%C3%A7o-dos-Condes_Our%C3%A9m_ARQ_HID_r1_PT_v4.0_Web.pdf#page=3) | 10599/12 · 7691/9 · 3963/7 | 11967/12 · 8339/9 · 4107/7 |
| Praça de Touros da Nazaré | Dressed sills under the lobed upper arches, pier strips at the face ends, sills and threshold steps at the lower round arches and gates, corbels under the top band at close range, sills and pier strips under the pointed openings of the secondary fronts, and sills under the inner court arches (Nazaré arena only; the Figueira arena is unchanged) | 20978/10 · 19874/8 · 9958/5 | 24326/10 · 22658/8 · 9958/5 |
| Castelo de Torres Vedras | Grounded threshold steps at the Santa Maria portal, a sill under its wheel window and corbels below the portal cornice; nave-light sills, bay-division strips, a plinth course and corbels under the eaves band on the church walls; a shaft-light sill, bell-opening sills, a strip between the paired openings, corner strips and corbels on the separate belfry [municipality](https://www.cm-tvedras.pt/artigos/detalhes/castelo-de-torres-vedras/) | 9428/12 · 8096/10 · 5746/7 | 10520/12 · 8744/10 · 5746/7 |
| Palace Hotel do Buçaco | Trim pier strips dividing the palace bays on every face in the common shell, deeper dressed sills under both window rows and corbels under the upper band at close range, corbel brackets under the gallery entablature, and dressed sills under the great tower windows with a threshold step at the tower portal [Turismo de Portugal study](https://revive.turismodeportugal.pt/sites/default/files/CE%20Anexo%203%20Bucaco.pdf#page=7) | 17400/25 · 10188/23 · 6860/18 | 19944/25 · 10788/23 · 7412/18 |
| Antiga Capitania de Aveiro | Granite sills under all three canal-front window rows, pier strips between the bays, corbels carrying the top band at close range, and a dressed ledge under the raised ground-floor centre light with a keystone over its top light on the river front | 11576/10 · 7136/8 · 2972/6 | 13088/10 · 8156/8 · 2972/6 |
| Igreja de São João de Alporão | Threshold steps at the Romanesque portal, a sill under the wheel window, strips between portal and stepped buttresses and corbels below the front cornice; sills and centre mullions in the nave lancets, a granite plinth course and corbels under the nave eaves; and a sill, mullion and corbels on the apse light and band | 6213/13 · 4009/10 · 2259/7 | 6957/13 · 4225/10 · 2259/7 |
| Farol do Cabo Carvoeiro | Lioz sills and lintels dress the three shaft lights of the white square tower on every face, with corbels under its gallery band at close range; lioz sills under the keeper-house barred lights, grounded threshold steps at its door, corner strips and corbels below the keeper-house eaves course | 10817/18 · 6185/15 · 2789/11 | 12557/18 · 7013/15 · 2789/11 |
| Castelo de Montemor-o-Velho | A limestone cordon course with a chamfer below the parapet on every curtain face; sills under the tower and clock-tower lights, a sill under the tower slit, corner strips and corbels below the tower top bands; threshold steps, an upper-light sill, flanking strips and corbels at the Santa Maria da Alcáçova chapel, with sills under its side lights and a plinth course [municipality](https://cm-montemorvelho.pt/index.php/municipio/comunicacao/item/140-castelo) · [national inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70442) | 6606/12 · 6394/9 · 6124/6 | 8178/12 · 7486/9 · 6700/6 |

The [baseline](../../../test/landmarks-centro/ember-r8-baseline.json)
and [tests](../../../test/landmarks-centro/ember-r8.test.js) check the
surveyed plan, anchor, rotation and registered height against the
pre-edit scan, deterministic rebuilds, unchanged draw counts and the
+25% per-tier triangle caps at High. The eight
[daylight cameras](../../../tools/qa/cameras/ember-centro-r8.json) use
absolute altitudes, stand 38–45 m from their facade targets, and
passed the v10 pose checker with no bad pose (the Capitania camera
stands over the canal, facing its river front). The fixed Round 26
budget table in `w344-r27-fixes.test.js` now also covers the Paço dos
Condes de Ourém, the Praça de Touros da Nazaré and the Castelo de
Montemor-o-Velho over their old limits and needs superseding limits
from the R8 baseline at integration, as already pending for the
Ember 1–7 models. No browser capture, rebake or tile change was made;
GPU captures and frame timings remain for the architect's review.

### Ember round 9 — thirteenth Centro polish pass

Selection continues the Round 28 screening order after Ember round 8.
Rerunning the Round 28 scan on the current tree and screening out the
Round 28 exclusions (the three dams, the Fátima basilica, Alcobaça, the
Figueira casino and Costa Nova), every model in the Round 28, 29, 30
and 31 polish tables and in Ember rounds 1–8, transport and water
structures (the Nazaré ascensor, Coimbra-A station, the São Sebastião
aqueduct, the Vilar Formoso and old Aveiro stations and the Usseira
aqueduct), and the Penela keep repaired in Round 28, leaves the eight
below as the lowest-scoring survivors (pre-edit scan ranks 100,
103–105, 108, 109, 112 and 113, scores 5.095–5.266). Each model keeps
its OSM footprint, anchor, rotation and registered height; all relief
stays inside the surveyed recess faces, the existing front planes or
the curtain line, reuses existing material batches and adds no draw
calls at any tier. The largest triangle increase is 23.0% (Castelo de
Ourém, near tier).

| Landmark | Revised feature | Triangles/draws before, near · middle · far | After |
| --- | --- | --- | --- |
| Castelo de Ourém | Deeper sills under the curtain slits, corner strips, a plinth course and corbels under the top band on the hollow-tower curtains; sills under the paired and central lights, pilaster strips and corbels on the north keep front, a sill under the east keep balcony with flanking strips and corbels, and threshold steps, pilasters and corbels at the west keep portal [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69874) | 7110/10 · 5358/8 · 3454/5 | 8742/10 · 6330/8 · 3454/5 |
| Castelo Rodrigo | Threshold steps, a wheel sill, portal pilasters and side corbels at the church front, nave sills, division strips, a plinth course and corbels on its walls; belfry opening sills, corner strips, a plinth course and corbels; threshold steps, sills, pilasters and corbels at the Cristóvão de Moura palace ruin with sills, strips and a plinth on its long faces; and slit sills, corner strips, a plinth course and corbels on the round keeps [Aldeias Históricas](https://aldeiashistoricasdeportugal.com/aldeia/castelo-rodrigo/) · [Figueira de Castelo Rodrigo urban survey](https://www.cm-fcr.pt/wp-content/uploads/2022/01/DOC_ORU_CAstelo-Rodrigo.pdf#page=19) | 12937/16 · 10669/14 · 7363/11 | 15109/16 · 11977/14 · 7363/11 |
| Castelo de Pombal | A dressed ledge below the elevated Manueline portal of the keep, portal pilasters, a sill under the upper lobed window and corbels below its cornice; lancet sills, corner strips and corbels on the secondary keeps; and a limestone cordon course with corbel blocks under the parapet on the long curtain runs [Intermunicipal Community of Leiria Region](https://cimregiaodeleiria.pt/castelo-de-pombal/) | 9771/10 · 8475/8 · 5171/5 | 11843/10 · 9887/8 · 5547/5 |
| Castelo de Marialva | Threshold steps and a ledge under the wheel window at the São Tiago church and the Roman chapel, corbels below their front cornices, nave sills, division strips, a plinth course and corbels on their walls; corner pilasters, slit sills, a side slit with sill, a plinth course, a top band and corbel rows on the granite keeps and clock tower; and window sills with pilaster strips on the ruined municipal hall [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71117) · [Mêda municipality](https://www.cm-meda.pt/freguesia-de-marialva/) | 14138/14 · 12622/11 · 10766/8 | 15878/14 · 13822/11 · 11510/8 |
| Arco de Almedina | Deeper dressed sills under the three upper tower lights, pilaster strips between the bays and corbels under the cornice on the tower front; sash sills, a centre strip and corbels on the tower sides; and sash sills, bay-division strips, a plinth course and corbels under the eaves band on the annex [Turismo de Portugal](https://www.visitportugal.com/pt-pt/NR/exeres/82B7F35A-FF29-4089-BA5C-CF8865FD8BE0) | 4554/11 · 2846/8 · 1754/6 | 5286/11 · 3218/8 · 1754/6 |
| Castelo da Lousã | Threshold steps at the pointed curtain gate, sills under its flanking slits, portal pilasters and corbels; a top cordon band, a recessed slit with sill on the long curtain faces, corner strips, a plinth course and corbels; sills under the keep's paired upper lights, a ledge below its high door, pilasters and corbels on the keep front, with a plinth course and corbels on the keep tower faces [Lousã municipality, Castelo de Arouce](https://cm-lousa.pt/locais/castelo-de-arouce/?mp=2359) | 3201/10 · 2901/8 · 2029/5 | 3893/10 · 3377/8 · 2289/5 |
| Castelo de Pinhel | A dressed sill below the Manueline south window of the keep, sills under the high east and west lights with pilaster strips to the lower slits, a ledge and pilasters at the offset south slit door, corner strips and a projecting terrace band on every keep face; a sill, lintel and grounded flanking strips at the prison front light with a trim band below its parapet; and a clock sill with pilasters, belfry opening sills, corner strips and a shaft course on the clock tower [Pinhel municipal map](https://www.cm-pinhel.pt/wp-content/uploads/2021/01/mapa-pinhel41B_PT.pdf#page=1) · [Pinhel urban survey](https://www.cm-pinhel.pt/doc/TransparencianaareadoUrbanismo/2017/01_Proposta_Delimitacao_ARU_Cidade_Pinhel_Memoria_1a_Alteracao.pdf#page=24) | 5137/13 · 4717/12 · 4621/11 | 5665/13 · 5245/12 · 5065/11 |
| Castelo de Abrantes | Threshold steps at the pointed Santa Maria portal, a sill under its wheel window, portal pilasters and corbels, nave sills, division strips, a plinth course and corbels on the church walls, and a sill with corner strips on the tower pavilion light; a dressed ledge below the keep's high door, a sill under its upper light, door pilasters and corbels, sills under both slit rows on the other faces, and corner strips with a plinth course on the keep [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70285) · [Rota dos Templários](https://www.templarportugal.com/pt/conhecer/monumentos-complementares/igreja-de-santa-maria-do-castelo/) | 19108/13 · 15076/11 · 11734/7 | 20716/13 · 16096/11 · 11734/7 |

The [baseline](../../../test/landmarks-centro/ember-r9-baseline.json)
and [tests](../../../test/landmarks-centro/ember-r9.test.js) check the
surveyed plan, anchor, rotation and registered height against the
pre-edit scan, deterministic rebuilds, unchanged draw counts and the
+25% per-tier triangle caps at High. The eight
[daylight cameras](../../../tools/qa/cameras/ember-centro-r9.json) use
absolute altitudes, stand 38–45 m from their facade or keep targets,
and passed the v10 pose checker with no bad pose. The fixed older
budget tables for the models above need superseding limits from the
R9 baseline at integration, as already pending for the Ember 1–8
models. No browser capture, rebake or tile change was made; GPU
captures and frame timings remain for the architect's review.
