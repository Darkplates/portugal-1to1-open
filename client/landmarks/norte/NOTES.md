# W15 Norte landmarks

The module contains 45 landmark records and models, including all of the W15
required places, ten bridges, 53 individually mapped Lindoso granaries and ten
waterfront Gaia cellar footprints. São Bento has an open visual interior for
the tiled ticket hall. The models use authored geometry and procedural materials
with shared night emissivity and wetness. They work with W26's fog and standard
material atmosphere patch. The four quality presets vary truss repetition,
stairs, stadium sections, window mullions and azulejo texture resolution.

[RESEARCH.md](RESEARCH.md) records the source links, dates of construction,
dimensions, modelled characteristics and estimated heights for each record.
OSM rings and centreline controls are stored in [placements.js](placements.js)
at one-centimetre resolution. [survey.mjs](survey.mjs) lists the selected IDs and
published-span overrides. [generate-placements.mjs](generate-placements.mjs)
derives centres, bounds and bearings in PT-TM06 from the OSM and terrain extracts.

## Public API

```js
// registry.js (worker-safe, also re-exported by index.js)
export const LANDMARKS;
// readonly [{ id, name, lat, lon, radius, rotationDeg, mode, heightRef,
//             heightM, match: { names }, notes, kind, osmIds, buildingIds }]

// index.js (main thread)
export function createLandmark(id, ctx); // THREE.Object3D
export function disposeLandmark(object); // void

// plugin.js (main thread)
export default { id: 'landmarks-norte', order: 70, selftest(ctx) };
// selftest(ctx) -> { ok, built }
```

`lat` and `lon` are WGS84 decimal degrees. `radius`, `heightM` and the model
coordinates are in metres. Use the same anchor convention as W10. The returned
root starts unrotated, +Z is the front on building models, and the bridges lie
along local X. The engine sets `root.rotation.y = -rotationDeg * Math.PI / 180`.
`osmIds` records all resolved features used as evidence or placement controls,
including lines and points. `buildingIds` contains the signed IDs of building
records to replace. `kind` is `building`, `bridge`, `set` or `point`. The W10
`mode` and `heightRef` fields retain their existing meaning. Unknown IDs throw
`RangeError`.

`ctx.THREE` supplies the three.js namespace. Optional `ctx.settings.quality`
defaults to `high`. Optional `ctx.uniforms.uNight` and `uWetness` are the shared
uniform wrappers. W26 passes `ctx.groundZ` when it anchors a tile model. In that
case the factory applies each absolute river or breakwater datum inside the
root. The Remédios stair corridor uses the reference elevation from the terrain
store in the same way. Omit `groundZ` in the gallery so models are centred around
their own local vertical datum. Geometry, instances, materials and textures
belong to the root. Dispose them after removing a standalone root. W26 manages
visibility and disposal for roots it mounts.

## Run

```powershell
node --test test/landmarks-norte/
node server/server.mjs --port 8080 --tiles data/tiles-lisbon-flat
```

Open `http://localhost:8080/landmarks/norte/preview.html`. The standalone
gallery works without tiles. Select any model or add `?id=sao-bento` and use
the hall button to move into the vestibule. The gallery exposes day and night,
four quality settings, a 1.8 m person and geometry statistics. Add `?tiles=1`
to check the selected anchor's L0 tile and matching building IDs. A Lisbon-only
server returns a 404 for Norte and the gallery keeps its built-in model data.
Add `?selftest=1` to compile and render a frame for each of the 45 models and
print `SELFTEST OK` or a WebGL error to the browser console.

Regenerate the placement table with existing local extracts.

```powershell
node client/landmarks/norte/generate-placements.mjs
node client/landmarks/norte/inspect-osm.mjs 41.14549 -8.60964 160 'São Bento|Q579250'
```

The generator optionally accepts the paths to the feature and terrain stores,
in that order. Tests skip the real OSM audit only when its input directory is
absent. To run model checks with a local three.js ESM build, set
`PT1TO1_TEST_THREE` to its absolute path.

## Verification

- Node 24.19.0 passed 51 regional tests in 2.217 s. All 45 models built with finite
  positions and transforms and used at most four materials. The maximum was
  39,126 triangles for the 53 granaries. The largest single-building model
  was the Theatro Circo at 6,080 triangles. The modelled geometry met the
  ±10% tolerance against the reference heights in the registry, which include
  the modelling estimates marked in the research table.
- The same run exercised the W10 headless geometry adapter with high detail,
  quality variants, night and wetness shader hooks, texture paint calls and
  disposal, finite bounds and inland bridge datums. The real-data audit
  resolved 141 references in 19 local OSM cells and verified every stored
  ring vertex to within 4 cm of its source point after reprojection.
  Regenerating the placement table produced an identical SHA-256 digest.
- The actual W26 importer resolved all 45 entries across 34 L0 anchor tiles.
  The combined W15, W26 and W10 run passed 108 tests in 2.177 s.
- W09 served all 21 gallery and dependency URLs with HTTP 200 and the
  expected JavaScript/CSS MIME types. With the Lisbon slice, a Norte L0
  request returned 404 and the Lisbon start L0 tile returned 200 with gzip.
- The costliest high-detail model build in the combined run was Estádio do
  Dragão at 4.82 ms in the headless geometry adapter. These CPU figures cover
  model construction. WebGL shader compilation, textures on a real canvas,
  GPU timings and final on-site visuals need the browser check.

## Corrections to wave-1 registry

Grid angles use the W10 sign convention. Listed IDs are from the local extract.
Multiple IDs can identify the surveyed feature and its parts. Keep the listed
line/area evidence separate from building replacement IDs.

| Wave 1 ID | Suggested anchor, radius and rotation | Local evidence |
| --- | --- | --- |
| `torre-dos-clerigos` | `41.1456557, -8.6146281`, 10 m, `70.8°` modulo 90. The previous anchor is 3.13 m away. | Tower outline `-19151212`, parts `1387076528, 1387077934, 1387077935, 1387077936`. The outline has a 5.50 m radius. The adjoining church relation is `-19135485`. Retain its geometry unless also replacing the church. |
| `ponte-dom-luis-i` | `41.1401675, -8.6094641`, 215 m, `76.8°` modulo 180. Centre on the upper deck and check lower deck alignment independently. | Upper tram/footway axis `98835981` is 403.6 m between endpoints and bears 166.8°. Parallel upper ways `31572985, 165660757, 238911291`. Lower deck `165660759`. |
| `ponte-da-arrabida` | Candidate arch centre `41.1472250, -8.6402913`, 330 m, `79.8°` modulo 180. The former anchor is west of the bridge. | Paired axes `460839288, 460839289` are about 499 m in this extract. The interval flagged as water is about 144 m. Its centre anchors the candidate. Confirm the full 615 m model's approach alignment in the bake. Named segments `12300807, 447313532, 460986074`. |
| `se-do-porto` | `41.1428001, -8.6112203`, 62 m, `88.8°` for the west front. The previous anchor is 2.63 m away. | Cathedral `210461448`, galilee `211055200`. The longest corresponding wall direction is 88.8°. Keep the model's cloister reach in the radius. |
| `casa-da-musica` | `41.1588520, -8.6307825`, retain 61 m and treat the current `-22°` as provisional. | Building `603359226`. Its centroid is 90.86 m from the former anchor. Farthest vertex is 41.80 m from the centroid. Wall bearings include −24.86° and −74.82°. The model's oblique shape needs a visual entrance alignment check. |
| `bom-jesus-do-monte` | `41.5543297, -8.3793197`, 200 m, `-103.8°` as a first fit for the full ascent. | Bottom portico `1539539849` and upper adro `1539539003` give a 337.8 m chord at 76.2°. Central stair segments include `146376043, 146376049, 823903853`. Individual flights turn through the upper terraces. |
| `castelo-de-guimaraes` | `41.4479073, -8.2904034`, at least 40 m for the mapped walls, retain 62 m for the model. Refine the original rotation against the keep and gate before changing it. | Wall `346365692`, keep `346365691`, outer towers `807304448–807304453`, gate `1566632049`. The closed wall centroid is 339.44 m from the former anchor and the vertices are within 33.64 m of the new one. |

## Integration requests

- W04 can import `client/landmarks/norte/registry.js` in
  `pipeline/bake/inputs.js:loadDependencies`. Index regional
  `mode === 'replace'` entries by each signed `buildingIds` value and zone.
  In `matchLandmark`, check the building's signed ID before any name/radius
  heuristic. Apply the heuristic to entries without explicit replacement IDs.
  Carry every entry into `finalize.js:buildPlaces` through the existing
  landmark list and regenerate the affected tiles and place index. W26 already
  places regional models and W05 recognises a baked replacement flag at L0.
- Spot-check the anchor tiles at both banks of the long bridges after baking.
  W04 derives road elevations from DEM endpoints and water clearance.
  Bridge decks use manual reference heights, so road/rail meshes may need
  sub-deck alignment or selective suppression where they overlap.

## Known limitations

- Many vertical dimensions are working references. Facade relief, tile
  compositions, roof envelopes and stair balustrades are original procedural
  interpretations. OSM identifies a rabelo berth and the model places three
  representative vessels nearby. Each Lindoso granary is placed and oriented
  from its own mapped footprint.
- The gallery doorways in São Bento show its open interior. World collision
  still uses the baked station footprint and its regular player collider.
  W26 mounts the landmarks at L0 and chooses the detail preset on model
  construction. Existing cached roots retain their preset until remounted.
- A dedicated Norte bake and physical browser run were unavailable for this
  handoff. Older baked tiles can show a regional model and the corresponding
  procedural building together until the regional ID matching is integrated.

Enum requests: none.

## Wave 4

W39 adds 46 procedural landmarks to the 45 Tier 1 records. All requested
sites are represented in the catalogue. Chaves's Roman bridge uses the
existing `ponte-de-trajano` entry. Largo da Oliveira combines its church and
shelter, and the Palácio de Cristal set combines the arena with mapped garden
features. [RESEARCH-WAVE4.md](RESEARCH-WAVE4.md) links the sources for every
entry and distinguishes measured plan sizes, published dimensions, OSM
heights and modelling estimates. All appearance geometry and textures are
procedural.

The public signatures in the Tier 1 section still apply. The registry loads
the new placement data directly. `osmIds` records 139 controls and
`buildingIds` identifies 68 replacements. The source rings, including
courtyards, retain their order from OSM v2. The placement generator projects
the model frame back to WGS84 and stores centimetre local coordinates.
Long walls and the aqueduct also have terrain profiles sampled at intervals of
at most 8 m. The aqueduct anchor is near the documented arcade in town so
the monastery and its nearby spans can load together. The named feature line
provides the rest of the route.

### Run and verification

```powershell
node client/landmarks/norte/generate-wave4-placements.mjs
node --test test/landmarks-norte/
node --test test/landmarks/landmarks.test.js test/landmarks-norte/ test/engine/ test/bake/
node server/server.mjs --port 8081 --tiles data/tiles-v2
```

Open `http://localhost:8081/landmarks/norte/preview.html`. The two dropdown
groups expose all 91 models and the preview shows the 1.8 m figure, triangle
count, material count and measured vertical bounds. Use `?tiles=1` for the
existing bake and `?selftest=1` for the browser render loop over the catalogue.
For the aqueduct, `?id=aqueduto-santa-clara-vila-do-conde` opens at the town
arcade and `&overview=1` frames the route.

- Node 24.19.0 on Windows, 4 December 2026, 15:08–15:17 Europe/Lisbon.
  The regional suite went from 51 passing tests to 100. The final regional
  run took 7.49 s and had zero skips. The combined national, Norte, engine
  and bake suite passed 200/200, also with zero skips, in 20.15 s. These
  are concurrent workspace measurements.
- The v2 audit resolved 139 controls from 24 buckets. It checked the
  reprojection of 97 rings and 47 lines with a 4 cm tolerance. Placement
  regeneration produced identical bytes, with SHA-256
  `3ffe90709d4fad1bf2238de5ed8aa329bdd8d4dbe591eec39a6afc24a651cad8`.
  The clipped High-preset roofs of Santo António, Alfândega Nova and
  the Reitoria also passed 257 triangle-centroid containment checks
  against their mapped rings and courtyards.
- All 46 models were built at each of the four presets. The headless
  geometry adapter checked material assignments, finite attributes and
  transforms, height and triangle budgets. The highest triangle count
  was 82,720 for the Ultra aqueduct. The largest single-building count
  was 32,349 for Alfândega Nova. Each used at most four materials.
  High-preset median CPU construction, over seven runs in the local
  gallery frame, was 45.32 ms for the aqueduct and 15.84 ms for Valença.
  The test adapter supplies geometry and a synthetic night uniform.
  Browser images, WebGL compilation and world frame times were unmeasured.
- The engine and baker loaders resolved the 46 new IDs and all 68
  replacement IDs. The local server returned 200 for 12 gallery files
  and all 36 new L0 anchor tiles. The existing national bake assigned zero
  Wave 4 replacements to 65 corresponding footprints in those tiles.
- An in-memory bake of Porto L2 cell `0/-5/20` used the v2 feature and
  terrain stores. In 14.41 s it encoded and decoded seven L0 tiles with
  12 matching buildings across nine new landmarks. All 12 carried their
  expected landmark ID and flag. The previous national tiles had zero
  matching Wave 4 flags in those samples.

### Models and source controls

Triangle and material counts use the High preset and the in-tree geometry
adapter. The [research table](RESEARCH-WAVE4.md) documents the sources and
measured dimensions for these same sites.

| Landmark ID | Triangles | Materials | Signed OSM IDs |
| --- | ---: | ---: | --- |
| `igreja-da-lapa-porto` | 3,361 | 4 | 128828528 |
| `igreja-dos-grilos` | 2,553 | 3 | 210507308 |
| `teatro-nacional-sao-joao` | 7,894 | 4 | 210757796 |
| `coliseu-do-porto` | 6,744 | 3 | 223346220 |
| `estacao-de-campanha` | 9,072 | 4 | 125513783, 125513782 |
| `alfandega-do-porto` | 32,349 | 4 | -9818049, 216272583, 216272688 |
| `mercado-ferreira-borges` | 1,596 | 4 | 210580232 |
| `palacio-de-cristal-porto` | 25,311 | 4 | 35341148, 244599647, -3303225, 155214603, 244414654, 244314398, 244314405, 244541616, 244548014, 244541607, 244541608, 244541610, 244541619, 244548240, 244548242 |
| `reitoria-universidade-porto` | 13,443 | 4 | -3047226 |
| `hospital-de-santo-antonio` | 25,647 | 4 | 218017180, 1560552267, 1560552283 |
| `muralhas-fernandinas` | 7,490 | 1 | 459911510, 210544154, 1497819082, 211308094, 211301150, 1497812607, 1497812608, 1497812609, 1497812610, 1497815965, 1497815516 |
| `funicular-dos-guindais` | 4,846 | 4 | 31573133, 332568541, 332568544, 332568547, 238899871, 156208913, 211464821 |
| `edificio-transparente` | 1,892 | 3 | 108391028 |
| `she-changes` | 10,008 | 3 | 446749682 |
| `piscina-das-mares` | 940 | 3 | 101311936, 599868145, 446746774, 1392193215 |
| `casa-de-cha-da-boa-nova` | 230 | 4 | 154931433 |
| `mosteiro-santa-clara-vila-do-conde` | 19,365 | 4 | 41889716, 75627361, 1572268603 |
| `aqueduto-santa-clara-vila-do-conde` | 67,680 | 1 | 169908735 |
| `casino-da-povoa` | 8,067 | 4 | 442798979 |
| `gil-eannes` | 1,058 | 4 | 188629658 |
| `forte-santiago-da-barra` | 5,214 | 3 | 1091914383, 1091914384, 1091914385, 1091914386, 1091914387, 1091914388, 1091914389, 1091914390, 1091914395 |
| `torre-do-relogio-caminha` | 1,060 | 4 | 142841710, 162514286 |
| `fortaleza-de-valenca` | 22,100 | 2 | 110154942, 187311931, 187311932, 187311933, 187311934, 187311935, 405004545, 405004547, 405004550, 404777666, 404777667, 404777668, 404777669, 492139620, 751625620, 1145089318, 1145089319, 1218233750 |
| `largo-da-oliveira` | 2,701 | 3 | 167517737, 820481033 |
| `santuario-da-penha` | 224 | 3 | 342339768 |
| `arco-da-porta-nova-braga` | 696 | 2 | 1583144516 |
| `paco-arquiepiscopal-braga` | 13,826 | 4 | -20123877 |
| `jardim-de-santa-barbara` | 3,420 | 4 | 22745314, 1408446166 |
| `torre-da-porta-nova-barcelos` | 1,224 | 2 | 108359868 |
| `paco-dos-condes-barcelos` | 628 | 2 | 833475466, 1135920710, 426554238, 426554239, 426554240, 426554241 |
| `torre-de-menagem-chaves` | 1,312 | 2 | 1114716290 |
| `se-de-miranda-do-douro` | 3,640 | 4 | 71899757 |
| `espigueiros-de-soajo` | 14,070 | 2 | 165589864, 165592584, 165592585, 165592586, 165592587, 165592588, 165592589, 165592590, 165592591, 165592592, 165592593, 165592594, 165592595, 165592596, 165592597, 165592598, 165592599, 165592600, 165592601, 165592602, 165592603 |
| `igreja-romanica-cedofeita` | 2,533 | 3 | 167490112 |
| `igreja-do-bonfim` | 2,280 | 4 | 391839915 |
| `congregados-porto` | 2,196 | 4 | 395125611 |
| `batalha-centro-de-cinema` | 212 | 4 | 213576697 |
| `mercado-do-bom-sucesso` | 4,948 | 3 | 128248156 |
| `palacio-dos-carrancas` | 9,093 | 4 | -3135010 |
| `bom-jesus-de-matosinhos` | 2,707 | 4 | 555838650 |
| `matriz-vila-do-conde` | 2,865 | 3 | -15507398 |
| `se-de-viana-do-castelo` | 3,405 | 3 | 1099622915 |
| `antigos-pacos-viana` | 1,076 | 2 | 240030268 |
| `congregados-braga` | 3,673 | 4 | 121590117 |
| `palacio-do-raio` | 1,132 | 4 | 269246992 |
| `matriz-barcelos` | 2,457 | 3 | 108362149 |

### Corrections to the national registry

The v2 extract resolves all 32 controls in the Tier 1 correction table
above. The currently registered distances from those candidate anchors are
3.13 m for Clérigos, 10.49 m for Dom Luís I, 583.71 m for Arrábida, 2.63 m
for Sé do Porto, 90.86 m for Casa da Música, 111.08 m for Bom Jesus and
339.45 m for Castelo de Guimarães. The Arrábida arch centre and full
approach span still need an on-site model fit. The earlier correction table
contains the coordinates and candidate bearings.

### Limits

- The regional registry records the 21 individually mapped Soajo
  granaries. The national park inventory describes 24.
- The aqueduct uses the mapped 5,006 m alignment and an approximate
  arcade cadence. The heritage inventory describes historic losses. The
  model leaves the documented terminal clearance by the church. The v2
  route provides no span-by-span inventory of intermediate gaps.
- The funicular has fixed car positions and the sculpture has a fixed
  net pose. Rampart, ship, pool and garden detail are exterior
  interpretations. Long hillside sites include visible relief in their
  model bounds. Their reference heights describe local structures.
- The existing gallery's WebGL self-test is ready for the architect's
  rendering pass. Browser screenshots, per-frame measurements and
  on-site visual alignment were outside the executed Node checks.

### Integration requests

- Rebake tiles and the place index through the existing registry loader.
  Smoke-check the Porto cliff from the funicular, the tidal pools with
  the ocean layer active, and the fortifications against any generic
  wall meshes produced from the same OSM lines.
- Consider segment-aware loading for the northern reaches of the
  aqueduct. The current engine indexes a single L0 anchor and the
  priority anchor covers the well-known urban arcade next to Santa Clara.

### Enum requests

None.

## Wave 7

W63 attaches 60 signed OSM deck ways to 20 landmark entries, including the
Berlenga causeway and the Wave 7 Oito Arcos model. National and Norte records
declare their ways and `indexLandmarks` resolves the other regional records. The
road worker groups the procedural bridge slab, piers and parapets by
landmark. The tile visibility hooks hide that group when the model's L0
tile is shown and restore it when the last visible copy of the model leaves.
The normal surface materials are reused. The aligned wearing course and
tracks stay visible on models that rely on them. Complete model decks hide
their full procedural counterpart. A model covering part of a way clips the
mask at its ends, so the approach still has its procedural structure. The
road builder emits no lamps. Independently mapped street lamps remain street
props. The Luiz I survey found no lamp on either mapped deck.

The OSM ways remain in decoded tiles and are still available to Life. The
Norte worker also sends walkable and drivable deck strips built from the same
render profiles. An elevation hint lets the player use the lower deck or a
route beneath a bridge. At the two Luiz I abutments, a narrow boarding window
tolerates the difference between deck height and the coarse DEM. These strips
continue supporting the approach when an adjacent model tile unmounts. They
provide the deck surface. Physical parapet collisions are outside this change.

### Interfaces

```js
bridgeForLandmark(id) // -> { zone, landmark, ids, attribute } | undefined
bridgeForLine(zone, signedWayId) // -> { bridge, height, range, blend, axis, boarding, modelSurface } | undefined
bridgeStation(axis, e, n) // -> station in metres from the model anchor
ctx.services.landmarks.maskedLineIds(zone) // -> Set<number> for visible L0 models
buildRoads(tile, { level, detail, maskedLineIds } = {}) // -> MeshBuffers[]
```

`deckLineIds` is a read-only array on the matching landmark records. The
optional `buildRoads` set is an explicit whole-line exclusion for callers
building roads independently of streaming. In the integrated client, the
visibility hooks switch the prebuilt groups and preserve the unaffected
parts of a shared way. The `landmarks-norte` worker's optional `data.decks`
contains typed point and height arrays, a width and a driving flag. Luíz I
roadway and footway strips also include the surveyed boarding stations.

### Survey and validation

```powershell
node client/landmarks/norte/survey-bridge-decks.mjs
node --test test/landmarks/*.test.js test/landmarks-norte/*.test.js
```

The survey reads the local `features-v3` way endpoints and samples the
`terrain-v3` DSM at both ends. The Guimarães root moved 339.44 m to the
surveyed centre and the model curtain follows the local coordinates from way
346365692. The wall is simplified behind the mapped interval towers. The keep
now sits on the surveyed footprint axis.

| Bridge | Placement used | Survey comparison |
| --- | --- | --- |
| Luiz I | `41.1401410, -8.6095046`, rotation `76.835°` | Upper slab spans the full 411.4 m envelope of four upper deck ways. The lower deck is 178.8 m long and offset 30.5 m along the axis. The longest upper way differs by 0.01° from the model. Upper tracks are at 62.50 m. The DEM reads 54.66–57.65 m at the upper way ends. |
| Arrábida | `41.1473960, -8.6403333`, rotation `79.835°` | The paired pedestrian axes measure 498.50 and 498.60 m. The model covers that mapped crossing at 70 m, with the adjoining approaches rendered by the road builder. End DEM samples on the pedestrian ways are 65.04–67.14 m. |
| Infante | `41.1410620, -8.6016741`, rotation `81.321°` | 404.71 m parallel road and footway axes. The two road axes differ from the model by 0.02°. End DEM samples across road and footway are 65.95–72.09 m. |
| Maria Pia | `41.1397465, -8.5971696`, rotation `-35.603°` | The 366.99 m disused line coincides with the model's axis to the precision of the survey. End samples are 53.95 and 54.34 m. |
| São João | `41.1384106, -8.5962802`, rotation `-41.062°` | The two rail ways measure 1,149.07 and 1,150.21 m. End samples are 62.68–65.12 m. |
| Freixo | `41.1414858, -8.5808720`, rotation `88.147°` | Both 396 m central motorway segments differ from the model axis by ≤0.04°. The listed approaches curve by up to 1.17°. The model represents the 705 m twin crossing. DEM endpoints on the central segments are at water level and do not give bridge deck heights. |
| 25 de Abril | `38.6895001, -9.1770847`, rotation `80.836°` | The mapped main span averages 1,013.44 m. The model retains its 2,277 m suspension span and separate road and rail surfaces. Longer same-ID approach ways continue beyond it. |
| Vasco da Gama | `38.7858536, -9.0880937`, rotation `8.911°` | Mapped cable-stayed ways 405372510 and 405372511 measure 833.45 and 834.47 m and differ from the model axis by 0.02°. The 826 m structure retains the operator's 420 m central span. Whole-bridge viaduct IDs are left outside the mask. |

Deck heights are model values cross-checked against the local banks and
available published dimensions. The DSM measures the river or ground below
many spans and is insufficient to confirm a longitudinal deck profile.
Reference dimensions come from [Infraestruturas de Portugal's Luiz I
article](https://infraestruturasdeportugal.pt/pt-pt/node/8557), its [Arrábida
article](https://www.infraestruturasdeportugal.pt/pt-pt/node/7400),
[Lusoponte's 25 de Abril description](https://www.lusoponte.pt/25-de-abril/projecto/tracado-e-construcao),
[Lusoponte's Vasco da Gama dimensions](https://www.lusoponte.pt/vasco-da-gama/projecto/principais-caracteristicas)
and [NAV Portugal's pylon positions](https://ais.nav.pt/wp-content/uploads/AIS_Files/eAIP_Current/eAIP_Online/LP_Amdt_A_2025_005_en.pdf#page=19).
Map data © OpenStreetMap contributors, ODbL.

Real Luiz I checks decoded national v3 and v4. Each contained all seven
listed way IDs. Each built 4,232 switchable fallback triangles. A Node
player using the deck strip walked 401.59 m along the upper pedestrian way
in each bake. The test substitutes a flat water surface and a no-op building
collider. Both directions of the generated Porto Line D path use the model's
62.50 m upper deck in the central span. This checks route data and the ground
controller. A sandbox denial on `Win32_Process` stopped the approved headless
browser runner before startup, so these changes have no on-screen or GPU measurements.

The focused national and Norte suites passed 137 tests in 18.62 s on this
concurrent workspace. A broader run with Ground and Life passed 201 of 202.
Its dense Ground budget test reached 37.16 ms p95 against the 30 ms limit.
An isolated A/B test using the current Ground modules and swapping only
`roads.js` showed an already failing baseline (44.33 ms p95) and a 55.63 ms
p95 rerun with the current builder. Both returned 86,862 triangles and
2,442,597 mesh bytes. Machines running concurrent work made these timing
tails unsuitable for attributing the difference to the road change.

On this Windows checkout, `node --test test/` resolved the test directory
as a module and returned `MODULE_NOT_FOUND`. The repository-wide run instead
passed the discovered Node test files explicitly, with concurrency 4.
It ran 1,294 tests in 138.92 s, with 1,276 passes, 17 failures and one skip.
Failures were the Ground timing budget and the concurrent Centro, Ilhas,
Lisboa and Sul registry and model suites. For example, Centro's older test
expected 39 records and found 51. The older Ilhas model test looked for
the Oito Arcos metadata in a table that predates its Wave 7 registration.
The focused W63 tests all passed.

On 4 December 2026 on Windows, Node 24.19.0, with other workers active, the
following single-tile worker CPU measurements used eight warm-ups and 31
timed calls. The triangle counts cover roads in the anchor tile, with model
geometry excluded. The before version is the checked-in Wave 6 builder.

| v4 anchor tile | Road triangles before / model mounted | Build median before / after |
| --- | ---: | ---: |
| Luiz I `0/0/-79/319` | 39,766 / 35,534 | 6.753 / 6.684 ms |
| Arrábida `0/0/-84/321` | 11,696 / 9,640 | 1.821 / 1.960 ms |
| 25 de Abril `0/0/-178/-212` | 22,120 / 18,040 | 3.453 / 3.620 ms |
| Vasco da Gama `0/0/-163/-191` | 3,668 / 1,822 | 0.536 / 0.708 ms |

### Integration requests

- The root service already supplies these regional masks. Keep these ways
  associated with the following IDs if the regional catalogues publish their
  own `deckLineIds` later.

  | Region and landmark | Signed deck ways |
  | --- | --- |
  | Centro `ponte-pedro-e-ines` | `51281237` |
  | Centro `pontes-do-forum-aveiro` | `541858221, 541858224, 41398069, 131114448` |
  | Centro `forte-sao-joao-baptista-berlenga` | `410271051, 441488438, 441488436, 441488434, 441488439, 441488433, 441488559` |
  | Sul `ponte-antiga-de-tavira` | `171894084` |
  | Sul `ponte-internacional-do-guadiana` | `105656717, 270614178, 270614182, 514922414` |
  | Ilhas `ponte-dos-oito-arcos`, zone 4 | `51301544` |

- Publish surveyed longitudinal deck profiles through the bake and Life
  together. They should connect the normal street and rail approaches to
  the model elevations. The running surfaces use the model grade today,
  while the pre-existing general traffic routes keep their baked grades.
  Prioritise both decks of Luiz I, then the Freixo and the Tagus crossings.
  Centro and Ilhas should publish exact collision profiles from the curved
  model paths at the Pedro e Inês, the Fórum set, the Berlenga causeway and
  the Oito Arcos. Heritage can use its existing replacement hook for the
  Guimarães curtain now that the national model sits on the mapped trace.
- Browser verification on `data/tiles-v4`, High, 4 December 2026, 15:00 local
  civil time. Open the integrated client with `?manual=1`. For each check call
  `__game.teleport(lat, lon, { exact: true })`, advance `__game.step(1, 0)`
  between worker turns and set the specified fly camera after streaming.

  | View | Teleport, altitude and camera |
  | --- | --- |
  | Luiz I | `(41.1385, -8.6094)`, 90 m, look north towards the deck at a slight downward pitch. Check both deck edges and watch a Line D train cross. Walk along either upper footway after landing near an abutment. |
  | Arrábida | `(41.1453, -8.6435)`, 115 m, look north-east to see the arch and the two motorway approaches. |
  | Maria Pia | `(41.1381, -8.5995)`, 90 m, look north-east. Compare the disused arch deck and the separate São João rail deck. |
  | 25 de Abril | `(38.6899, -9.1664)`, 135 m, look west and slightly down. Inspect the suspension span, lower railway and continuous northern approach. |

### Enum requests

None.

## Wave 8

W80 adds 25 landmarks to the 91 already registered in Norte. The
[research catalogue](RESEARCH-WAVE8.md) identifies source plans, height
evidence, reference views and candidates already in the game. The two
first-round gaps from the brief were the Forte da Foz and the Leixões
cruise terminal. The Serralves museum is an addition to the existing
park villa. Other additions cover metropolitan Porto, the Minho, Lamego
and Trás-os-Montes.

Each root sits in the mapped masonry or building footprint, excluding
courtyard holes. The survey stores height above the model origin,
centimetre-local rings, source IDs, frontage bearing and the owning L2
cell for each building. The principal polygon supplies an interior
anchor and the attached parts use individually mapped plans. The
models fit pitched roofs around the surveyed polygons, share instanced
trim and batch recurring arches by material. No tile or codec format
changes are needed.

### Interfaces and reproduction

The existing `LANDMARKS`, `createLandmark(id, ctx)` and
`disposeLandmark(object)` signatures are unchanged. The Mogadouro record
also exposes `lineIds: readonly number[]` for the baker's existing
signed-way metadata interface. These belong to the two modelled
curtains. Its keep has a separate building ID.

```powershell
node client/landmarks/norte/generate-wave8-placements.mjs
node --test test/landmarks-norte/*.test.js
```

The generator defaults to `data/features-v4` and `data/terrain-v4`. Its
optional positional arguments override these two directories. Re-running
it produced byte-identical placements, SHA-256
`0d5316efb2a6971714db864e60c73e5a459b20ccd57880d278b70dac604e76ea`.
The existing gallery now exposes a Wave 8 group. For example, on an
existing local server, use
`/landmarks/norte/preview.html?id=terminal-de-cruzeiros-de-leixoes&selftest=1`.

### Verification

- Node 24.19.0 passed all 130 regional tests in 9.78 s.
- Node 24.19.0 rejected the directory argument in `node --test test/`
  with `MODULE_NOT_FOUND`. The explicit run over 70 test files with
  concurrency 4 took 106.87 s. It passed 1,520 of 1,522 tests with one
  skip and one failure. The national placement audit failed at its
  fixture count assertion. The Wave 7 file holds 547 controls and the
  concurrently updated registries held 627 entries at test time.
- The feature audit checked 25 interior anchors, 49 building records,
  two wall ways and 975 reprojection points across 16 L2 cells. All 49
  building IDs are present without the new landmark flag in the v6 L0
  bake. All 25 anchors decode against both the v5 and v6 terrain tiles.
- The Mogadouro cell `0/14_22` baked in memory using features-v4,
  terrain-v4 and the existing enrichment. It produced 273 tiles,
  15,129,080 encoded bytes, 1,897 classified buildings and zero
  classifier fallbacks in 1.83 s. The keep carried the expected
  building flag and landmark ID after decoding at L0 and L1. Both
  curtain IDs also round-tripped with the expected landmark ID.
- The Node geometry suite builds each of the 25 models at all four
  quality levels. It checks finite data, per-model draw and triangle
  budgets, and top elevations within 15% of each reference. The
  externally documented or OSM-tagged heights are checked independently
  against their fixed values. The maximum was 23,117 triangles for
  Trindade. The 25 models use at most four materials each.
- An eight-view CPU raster pass with the in-tree geometry adapter checked
  the model silhouettes and camera framing. Its raster counts ranged
  from 1,345 pixels for Senhor da Pedra to 10,231 for Sé de Lamego at
  288 × 176 per view. This pass used flat material colours and omitted
  streamed terrain, neighbouring buildings and browser lighting.
  The approved headless runner stopped at `Win32_Process: Access denied`,
  before launch. WebGL output and GPU performance remain unverified.

### Integrated camera checks

Use the High preset and clear weather on **4 December 2026 at 15:00 local
time**. Set the date in the game's settings. With `?manual=1`, call
`await __game.teleport(lat, lon, { exact: true })` using the camera
coordinates below. Call `__game.setTime(15)`, step between worker turns,
then set `player.mode = 'fly'` and assign the three remaining values to
`player.h`, `player.yaw` and `player.pitch`. Use `__game.step(1, 0)` to
render the pose. Heights are absolute metres and both angles are radians.

| Landmark | Teleport lat, lon | h | yaw | pitch | Check |
|---|---|---:|---:|---:|---|
| Forte da Foz | `41.1480804, -8.6762405` | 62 | -1.134 | -0.318 | The fort's seaward wall, open courtyard and lower embankments |
| Terminal de Leixões | `41.1756610, -8.7025738` | 64 | -0.244 | -0.219 | The two glazing bands and the long ramp-to-pier join |
| Museu de Serralves | `41.1590773, -8.6607916` | 107 | -1.588 | -0.324 | The courts, long white walls and lower planted wing |
| Senhor da Pedra | `41.0688410, -8.6582045` | 17 | 1.763 | -0.261 | The tide, granite outcrop and porch connection |
| Trindade | `41.1503120, -8.6108765` | 119 | -0.541 | -0.107 | The central tower and dome between the lower hospital wings |
| Santos Passos | `41.4412771, -8.2903255` | 219 | -2.321 | -0.161 | The garden alignment and both spires |
| Lapela | `42.0558070, -8.5379922` | 48 | 0.175 | -0.309 | The granite shaft above the riverbank |
| Sé de Lamego | `41.0973363, -7.8065393` | 528 | -2.985 | -0.239 | The three portals, taller tower and cathedral square |

### Integration requests

Publish a rebake of the cells below and regenerate `places.json`.
Cells use the polygon bbox-centre ownership rule. The 49 IDs are the
specific generics to replace. Legacy v5 and v6 tiles are still loadable
and keep their original generic buildings until their tiles are
republished.

| Zone/L2 cell | Signed building IDs |
|---|---|
| `0/-2_24` | 166138931, -2836771 |
| `0/-3_26` | 294397476 |
| `0/-4_25` | 159104082 |
| `0/-4_32` | 330935678 |
| `0/-5_18` | 238198229, 538798328, 538798346 |
| `0/-5_19` | 238893532, -2880925, 210565199, -2880744, 338314235, 338314232, 338314236, 701396869, 701396872, 241192408 |
| `0/-5_20` | 286005374, 1064101827, 1064101829, 286005561 |
| `0/-5_32` | 187312468 |
| `0/-6_19` | 339864969, 339864971 |
| `0/-6_20` | -20304825, 447032344, 447032345, -20305057, 972835112, 972835113, 167487344, 1217051184, 167487543 |
| `0/-8_27` | 240020227 |
| `0/3_19` | 1395744357, 1395744358, 1395746883, -12186187 |
| `0/4_18` | 1124879681, -15048064, 1124879682, 1124879683, 1124879687, 1124879686, 1124879703 |
| `0/11_20` | 108279912 |
| `0/13_28` | 492846956 |
| `0/14_22` | 1353295173 |

Add `'castelo-de-mogadouro': [1136467446, 1293392698]` to the
mainland catalogue in `client/heritage/wall-masks.js`. The current
client uses that mapping to switch the generic curtain batches while a
landmark is visible. Without it, the two modelled curtain ways can
appear twice even on a refreshed bake. This request is outside W80's
owned paths.

Refresh the national `test/landmarks/survey-centres.json` audit fixture
for the integrated Wave 8 catalogue. The Norte checks verify the W80
anchors independently against the primary footprints and holes in
features-v4.

Working-height targets and sculptural details are exterior
interpretations. OSM topology determines the buildings and courts
included in each model. Check the flat coastal datum at Senhor da Pedra,
the ramp's slope at Leixões and the walls on the hillside at Mogadouro
in the integrated client.

### Enum requests

None.

## Wave 25 (W155)

Ponte de Lima and Ponte de Trajano now use the same grade sampler as the
walkable deck strips. Submerged and buried geometry contributes to the
model's full vertical bounds. The endpoint and visible-span rationale is
in the [landmark notes](../NOTES.md#wave-25-w155).

### Integration requests

See the landmark notes for fallback surface grading.

### Enum requests

None.

## Wave 30 (W219)

Defect 157. São Francisco now presents its west gable, rose and Baroque
portal to the Largo. The aisles, transept, stepped buttresses and three
eastern chapel volumes follow the surveyed church, and the north-west
annex and bell tower have their own geometry. The Bolsa has a rusticated
east front with a four-column portico, an oculus, balustrades, four tiled
roof ranges, a clock tower and an eight-sided lantern above the open
court. The Sé de Braga has a three-span rib-vaulted galilee, canopied
figures, a broken pediment and two open belfries with corner pinnacles.
The low ranges, nave, transept, choir and Capela dos Reis have separate
roof heights. [Source evidence and working dimensions](RESEARCH.md#wave-30-w219)

The v10 terrain probe places the lowest mapped boundary vertices
3.12 m below the church anchor, 3.12 m below the palace anchor
and 1.64 m below the cathedral anchor. Foundations extend to local
y −3.85, −3.75 and −2.35 m respectively. The comparison uses the same
terrain sampler as the engine landmark mount. The Bolsa stairs rise
from the sampled east-square approach to the three arches.

### Interfaces

`createLandmark(id, ctx, tier?) → THREE.Object3D` keeps the engine's
unrotated local-metre root and existing `userData`. The three W219
records return a `THREE.LOD` by default, with shared materials, 10% return
hysteresis and High switch distances of 180 / 520 m for São Francisco
and 200 / 600 m for Bolsa and Braga. Low, Medium and Ultra scale those
distances by 0.60, 0.80 and 1.10. A numeric tier from 0 to 2 returns just
that level for inspection. The original factory call remains valid for
every other Norte record. `disposeLandmark(object)` releases the whole
tree or an isolated tier.

`node test/landmarks/elevations.mjs before|after w219` builds the three
regional roots through the Norte factory and applies their respective
registry yaw for the plans and N/S/E/W elevations. Replace `w219` with
one of the three ids to inspect that record. The before images were
captured before the model edits. The command can reproduce them from
`ead0002`. Plans and elevations use 4 px/m, with red OSM controls
and a 10 m scale. The elevation overlays project the OSM ground outlines
at y = 0. The evidence uses a CPU raster with flat material colours.
[Before and after renderings and JSON](../../../test/landmarks/evidence/w219/)

### Plan and elevation measurements

The measurements compare the emitted mesh parts with the unrounded
OSM rings, sampled on the 0.25 m raster. They cover massing and placement.
The height figures are local working estimates.

| Landmark | Plan IoU and centroid error | Elevation and alignment |
|---|---|---|
| São Francisco | Church 0.9995 and 0.010 m. The articulated chevet 0.9993 and 0.007 m, tower annex 0.9997 and 0.003 m, bell shaft 0.9964 and 0.010 m. | The baseline front lay 51.69 m behind the mapped west line in the old frame. The rebuilt gable, rose and doorway are within 0.28 m of its endpoints, and the common x axis is 0.063 m from the mapped midpoint. The gable reaches 24 m, its cross 25 m, and the bell roof 21.42 m. |
| Palácio da Bolsa | Outline 0.9995 and 0.007 m. Upper range excluding the court 0.9995 and 0.010 m. The court is 99.98% open below the lantern at raster resolution. | Eight rim vertices are within the court, with a maximum offset of 0.13 m from the nearest edge. The lantern reaches 27.00 m over a 25.06 m clay ridge. The 33.50 m clock crown and the four-column portico are centred on x 0.28 m. |
| Sé de Braga | Body including the porch 0.9996 and 0.005 m. Porch 0.9987 and 0.013 m. Capela dos Reis 1.0000 and 0 m at raster resolution. | The porch differs by at most 0.04 m at the four bounds. The two shafts are centred at x −4.18 and +8.58 m, both at z 22.84 m and within the ring. The offset from the x 2.2 m axis falls from 9.38 m to under 1 mm. The tower finials reach 31.00 m. |

### LOD budgets

| Landmark | Near triangles / draws / p50 ms | Middle | Far |
|---|---:|---:|---:|
| São Francisco | 10,896 / 19 / 1.703 | 2,060 / 16 / 0.530 | 476 / 10 / 0.555 |
| Palácio da Bolsa | 12,301 / 18 / 1.326 | 4,017 / 18 / 0.642 | 830 / 11 / 0.332 |
| Sé de Braga | 10,190 / 21 / 1.432 | 4,402 / 17 / 0.820 | 1,069 / 15 / 0.381 |

Node 24.19.0, High, headless geometry adapter under shared desktop
load. The table uses three warm-ups and ten measured isolated builds per
tier, including material construction. Draws count meshes in the active
tier. The palettes have three, four and three materials respectively.
The old single tiers measured 1,550 / 8, 2,800 / 21 and 3,234 / 13
triangles / draws. `node test/landmarks/elevations.mjs timing w219`
alternated baseline and candidate in one process, using twelve measured
pairs of 96 builds and disposals. The complete-root wall-clock p50 went
from 0.165 to 1.875 ms at São Francisco (11.38×), 0.231 to 2.078 ms
at Bolsa (8.99×) and 0.211 to 2.359 ms at Braga (11.16×).
Thread CPU p50 went from 0.167 to 2.115 ms, 0.323 to 2.271 ms and
0.323 to 2.438 ms. These timings include all three candidate tiers.
GPU timings and in-game appearance await the integrated capture.
[Timing measurements](../../../test/landmarks/evidence/w219/timing.json)

### Registry and published data

| Record | rotationDeg | osmIds and buildingIds after the change | L2 owner |
|---|---|---|---|
| `sao-francisco-porto` | −86.92 → 93.08 | `210681249` plus `1038770627`, `1499793856` from Bolsa | `0/-5/19` |
| `palacio-da-bolsa` | −86.92 | `-5424595`, `364841377`, `226919392` | `0/-5/19` |
| `se-de-braga` | 77.77 | `22746378`, `953084306` | `0/-3/25` |

Placement generation used `data/features-v4` and `data/terrain-v7`.
The generator ran with an in-memory survey subset of these three records,
with the reviewed claim IDs appended through `withReviewedBuildings`.
The three generated rows were merged back into `placements.js`. All
three anchor coordinate pairs are identical to the baseline.
`ownerOfBuilding` on each source bbox gave the cells above. The
unnamed east-edge glazed roof `1038770625` is also in `0/-5/19`
and retains its existing generic representation.

The v10 Porto L0 tile `0/0/-80/319` stores both moved parts as
`palacio-da-bolsa` with `BF.LANDMARK`. The latest registry gives
both parts exclusively to `sao-francisco-porto`. Current stream
requests know both landmark ids, so the two generics are hidden and
the new church model replaces them with the loaded v10 tiles. The
baker serialises the owner string as well as the flag. Refreshing Porto
L2 owner `0/-5/19` will update the stored owner for L0/L1 consumers.
The Braga ownership is already current. The inspected v6 through v9
tiles carry the same flags as v10 at both sites. The v5 tiles load, and
the buildings added to the earlier claims in v6 still render as generic
meshes there. They may overlap the new annex, bell tower, upper palace
range or Capela dos Reis. This work included no rebake.

### Tests

- `node --test test/landmarks-norte/` passed 136 tests in 8.53 s,
  including switching and hysteresis on all four presets, tier budgets,
  plan fit, exclusive claims, source centroids and footing clearance.
- The ten explicit national `test/landmarks/*.test.js` files passed 87
  tests in 8.99 s.
- All 30 generated PNGs decoded in 15 dimension-matched pairs with red
  overlays. The tracked seven game cameras pass the capture schema.
- The full serial run selected 198 Node test entry points. It reported
  2,328 passes, two failures and two skips in 611.58 s. The two
  failures are the Ribeira waterfront timing check (1.126× wall against
  a 1.055× bound, 1.088× CPU) and its parent. The skips are raw Copernicus
  TIFF fixtures. The footing and approach changes landed during that run.
  Both landmark suites and the evidence were rerun afterwards.
- The isolated `test/ground/waterfront.test.js` rerun reported 28 passes
  and three failures in 54.89 s. Ribeira still exceeded the paired
  limit (1.086× wall, 1.085× CPU). Cais do Sodré also exceeded it
  (1.056× wall, 1.052× CPU). Their parent counted as the third failure.

```powershell
$suiteFiles = @(rg -l 'node:test' test client pipeline shared tools server -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
node --test --test-concurrency=1 @suiteFiles
```

### Integration requests

Capture the tracked [seven camera poses](../../../tools/qa/cameras/wave31-landmarks-3.json)
at High with the supplied May date and clear preset. The eye poses
`saofrancisco-largo-eye`, `bolsa-infante-eye` and `braga-galile-eye`
inspect the aligned west gable, the freestanding portico and the three
open porch spans. Use the river aerials for the eastern chapels and
octagonal lantern, and the other Braga poses for the belfry crowns and
the stepped east choir. The river poses use each monument's registry
anchor for teleport before moving the camera to the supplied coordinates.
Review the cap of the small São Francisco bell tower against an oblique
photograph if one with a clear identification becomes available.
If refreshed owner names are needed in the published data, rebuild
`0/-5/19` during the next tile publication.

### Enum requests

None.

## Wave 30 (W236)

### Wave 32 landmark audit

The Norte registry has 119 entries. Feira, Braga stadium and Briteiros are
new entries. Lello keeps its landmark ID and signed building claim. Each
model uses the Norte factory's three distance tiers and the existing shared
palettes. The replacement scoping is explicit by building ID. The survey
reads the local OSM v4 extract and samples the actual v10 L0 grid in the
engine's triangle interpolation.

| Landmark | Survey plan and elevation |
|---|---|
| Feira | The 18.79 × 12.98 m keep is OSM `840107326`, 92 m from the original audit seed. The four mapped turret bases are `840107324`, `840107325`, `840107327` and `840107328`. The keep has a crenellated roof terrace and ≈24 m conical-spire peaks above its anchor. The barbican has a clear opening at node `4382775521`, with the Casamata and Poço towers seated on their separate surveyed footprints. The curtain and tenaille follow the wooded hill's ground. The chapel stays on its existing building geometry. The Paço dos Condes is a low ruin. |
| Braga stadium | The outer control is stadium area `116650252`, about 238 × 125 m. The two shells of building relation `-17396393` set the extent of the plinths. The 105 × 68 m regulation markings, opposing terraces, open ends, 34 cable pairs, concrete canopies and eastern fins define the model. The two 57 m canopies rise to their outside anchor beams, with an open cable span above the pitch. The south quarry face follows the terrain at the mapped bare-rock contact. Its visible ledges and fractured surface are modelled estimates. |
| Briteiros | Precinct `184819483` controls the anchor. Three mapped rampart traces descend around the site. Four lines are documented historically. The fourth remains outside the mapped model. Six OSM pedestrian routes carry thin paving, and the two reconstruction footprints are `1430010398` and `1430010225`. Their roofs are ≈6 m above the local grade. The 84 round foundations are original, deterministic approximations of the excavated compounds along the mapped lanes. Their positions describe a plausible layout and their visible walls are ≈0.5–1 m high. |
| Lello | Building `229270821` forms the 6.17 m frontage and 25.40 m long envelope. Its 39.05° grid bearing fits the original v1 placement and is within 0.18° of the v4 frontage edge. The 1906 exterior has the Tudor entrance, a central lancet with two narrow side lights, three pinnacles and the historic **LELLO & IRMÃO** name band. The two panels evoke Art and Science with original flat pigment geometry. The roof and rear elevation are simplified. |

- Feira's keep, conical spires, tenaille, courtyard and chapel. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70478) [Câmara Municipal](https://cm-feira.pt/fr/o-castelo)
- Braga's two stands, 202 m suspension span, 3.75 m pair spacing and 50 m east stand uprights. The roof rises ≈47 m locally in the model. [Afaconsult project](https://www.afaconsult.com/projects/category/pt/sports/173) [Afaconsult engineering report](https://www.afaconsult.com/admin/uploads/anexos/theengineeringofbragamunicipalstadium.pdf#page=6)
- Briteiros's reconstructed houses, paved streets, excavated hilltop and east slope, and defensive lines. [Sociedade Martins Sarmento site inventory](https://www.csarmento.uminho.pt/site/s/sms/page/citania) [1949 fortification and paving plan](https://www.csarmento.uminho.pt/site/s/sms/item/46379)
- Lello's dated exterior, polychrome allegories and inscription. [Livraria Lello](https://livrarialello.pt/edificio-neogotico/) [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=72272)

### Public API and reproduction

`LANDMARKS`, `createLandmark(id, ctx, tier?)` and
`disposeLandmark(object)` retain the Norte factory signatures. The tier
argument accepts 0, 1 or 2. At High the handoffs are 160/470 m for Feira,
245/650 m for Braga, 300/740 m for Briteiros and 90/260 m for Lello. The
other presets apply the shared Norte distance factors. When present,
`ctx.groundZ` reconciles the mount to the surveyed datum. The four
sampled anchor heights agree to the millimetre in v5, v6, v7 and v10.

`surveySites` in `w236-survey.mjs` exports the four audit inputs.
`collectSurvey(featuresDir = 'data/features-v4', tilesDir = 'data/tiles-v10')`
returns the runtime plan object keyed by landmark ID. `tileReader(tilesDir?)`
returns `{ tile(e, n), ground(e, n) }` for the Node evidence harness.

```powershell
node client/landmarks/norte/w236-survey.mjs --check
node client/landmarks/norte/w236-evidence.mjs
node --test client/landmarks/norte/w236.test.js
node client/landmarks/norte/w236-timing.mjs
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

The 16 plan and elevation PNGs share a projection and a frame per site.
The red lines are OSM plan controls or ground traces at those controls.
The before images use the old Lello factory or the v10 generic building
envelopes and selected Heritage wall meshes. The raster scale is 4 px/m
for the three open sites and 16 px/m for Lello. The scale bar reads 10 m
for the open sites and 2.5 m for Lello. These are CPU geometry renders.
[Before and after evidence](evidence/w236/)

At 0.25 m raster resolution the Feira keep has plan IoU 1.000 and
centroid error 0.000 m. The Braga plinths have 0.9994 IoU and a 0.003 m
centroid error. The Briteiros thatch overhangs bring roof plan IoU to
0.798 with a 0.130 m centroid error against the two mapped walls. The
Lello body has 1.000 IoU and zero raster centroid error. All four
registry origins are within 2 cm of their unrounded primary controls.
The model frame aligns to the corresponding OSM grid edge within 2°.

| Landmark | Near triangles / draws | Middle | Far | Paired tile CPU mean before → after | Ratio |
|---|---:|---:|---:|---:|---:|
| Feira | 5,382 / 13 | 4,762 / 12 | 1,606 / 11 | 21.364 → 18.455 ms | 0.864 |
| Braga | 13,512 / 6 | 4,870 / 6 | 1,642 / 5 | 41.955 → 45.364 ms | 1.081 |
| Briteiros | 18,274 / 12 | 9,594 / 11 | 4,138 / 10 | 21.318 → 20.591 ms | 0.966 |
| Lello | 2,250 / 20 | 894 / 10 | 340 / 10 | 273.455 → 263.455 ms | 0.963 |

These are 22 alternating pairs per High anchor tile on Node 24.19.0
under shared desktop load, with a freshly decoded v10 tile per build.
The same tile worker builders run on both sides, with the candidate's
claims and Heritage masks applied in memory. Measured thread CPU includes
the candidate's complete three-tier factory and a headless mount with
transforms, traversal and shadow flags. The old Lello factory is included
in its baseline. The Windows counter is quantised at the individual
build level, so the table uses aggregate means. Median wall values were
18.480 → 19.482 ms, 40.535 → 40.523 ms, 19.569 → 20.353 ms and
275.301 → 283.531 ms respectively. Browser shader compilation, texture
uploads and GPU timing are outside this harness. [Timing data](evidence/w236/timing.json)

### Test results

- The final W236 test run passed 8 of 8 in 2.078 s. Survey regeneration
  matched the stored plan byte for byte. All 16 PNGs have matching
  dimensions in their eight before/after pairs. The eight cameras
  reproduce with the checked-in JSON values.
- The requested serial full suite took 791.145 s with 2,515 passes,
  nine failures and two skips out of 2,526. The waterfront budget and
  the buildings benchmark passed. The full command discovers the
  Norte tests both directly and through their index.
- The three legacy Norte failures each appear twice. The original
  registry count compares `48 !== 45`. Feira reports
  `33.79 m, reference 24 m ±10%` and Briteiros reports
  `69.06 m, reference 6 m ±10%` because the bounds include the slope
  below the structure datum.
- The placement fixture reports an unequal registry count. Its generator
  reports `Missing survey controls for castelo-de-santa-maria-da-feira,
  estadio-municipal-de-braga, citania-de-briteiros`. The inputs and
  expected rows to integrate are below.
- The separate failure in `test/landscape/wave23.test.js` reports
  `SyntaxError: The requested module './madeira-landmarks.js' does not
  provide an export named 'isMonteStair'` in the concurrent Madeira
  changes outside this module.

### Cameras

The camera heights use the v10 terrain and the eye poses sit ≈1.7 m
above it. The Node probe checks the local v10 building footprints and
candidate mesh clearance. The aerial offsets over their local ground
are 61, 72, 70 and 49 m. Camera shots use High and the declared clear
preset. [Capture file](evidence/w236/cameras.json)

```json
[
  {"name":"castelo-de-santa-maria-da-feira-aerial","lat":40.9208422,"lon":-8.5437803,"h":219.239,"yaw":-1.4905,"pitch":-0.3569,"time":14,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"castelo-de-santa-maria-da-feira-eye","lat":40.9210384,"lon":-8.5434329,"h":167.133,"yaw":-1.81,"pitch":0.2285,"time":14,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"estadio-municipal-de-braga-aerial","lat":41.564083,"lon":-8.4299081,"h":161.138,"yaw":-3.1105,"pitch":-0.2513,"time":14,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"estadio-municipal-de-braga-eye","lat":41.5635966,"lon":-8.4302658,"h":96.044,"yaw":-2.2174,"pitch":0.2153,"time":14,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"citania-de-briteiros-aerial","lat":41.5274402,"lon":-8.3150343,"h":379.382,"yaw":0.8116,"pitch":-0.4786,"time":14,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"citania-de-briteiros-eye","lat":41.5277981,"lon":-8.316069,"h":332.637,"yaw":-2.0193,"pitch":0.078,"time":14,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"livraria-lello-aerial","lat":41.1466682,"lon":-8.6152691,"h":137.888,"yaw":-1.1214,"pitch":-0.8129,"time":16,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"livraria-lello-eye","lat":41.146734,"lon":-8.6149549,"h":91.375,"yaw":-0.654,"pitch":0.5118,"time":16,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"}
]
```

### Integration requests

- In `client/landmarks/audit/survey-controls.mjs`, add
  `import { surveySites as norteW236 } from '../norte/w236-survey.mjs';`
  and include `...norteW236.filter(({ id }) => id !== 'livraria-lello')`
  in the list. The legacy Lello row already matches the new survey.
  Regenerate the fixture with these additional rows.

  ```json
  [
    ["castelo-de-santa-maria-da-feira",0,-34494.54,139171.42],
    ["citania-de-briteiros",0,-15289.5,206541.82],
    ["estadio-municipal-de-braga",0,-24754.26,210391.56]
  ]
  ```

- Add the whole-way Heritage masks below. Retain the paved footways and
  the stadium access road. The v10 Heritage tile payloads carry these
  line IDs, so the normal visibility-based mask can suppress them.

  ```js
  'castelo-de-santa-maria-da-feira': [808700448, 808700449, 1080102159, 1080102583, 1433640670, 1433640679],
  'citania-de-briteiros': [176845321, 448104412, 448104413],
  ```

- Rebake and publish v10 L2 cells `0/-5/16` (Feira, eight claims),
  `0/-4/25` (Braga, both shells of `-17396393`) and `0/-2/25`
  (Briteiros, the two reconstructed houses). The current v10 data
  still includes all those generic meshes. In Braga the two shells
  sit in L0 tiles `0/0/-49/410` and `0/0/-49/411`. The bookshop's
  `0/-5/20` cell already carries the correct claim and needs no
  replacement refresh. Update the place index through the usual bake.
- The legacy Norte tests assume exactly 45 original entries and
  compare the castle and hillfort's terrain-inclusive mesh bounds
  to the structure height. Extend their coverage to use the W236
  catalogue and datum-based heights. These files are outside the
  W29 ownership table for W236.

### Enum requests

None.

## Wave 30 (W249)

### Survey and models

| Landmark | Baseline and survey | Model |
| --- | --- | --- |
| Santuário de Nossa Senhora da Peneda | A new registry record at the centroid of church `231465991`, 41.97450632° N, 8.22312200° W. Bell-tower footprints `1344483387` and `1344483388` determine the 5.458° local frame. The runtime plan carries the church, eight mapped lodging and service envelopes, all twenty chapels, the Angel monument, the two open areas and 61 footway and step traces. | A two-storey granite temple front with a triangular pediment and two open belfry stages, eight roofed ranges and the small quadrangular and larger hexagonal chapel families. The upper Escadório das Virtudes uses the mapped switchbacks, transverse landings and four sculptural markers. The Via Sacra follows the valley through the Angel square and lower stair. Terrain supplies the Meadinhas backdrop. The tower tops are ≈25 m above the surveyed anchor. Steps, stonework and ornament dimensions are estimates. |
| Mosteiro de São Martinho de Tibães | The old model used one uniform convent envelope and roof pieces. Relation `-2271296` holds the four mapped court openings, and building `170604958` gives the church envelope. The present plan uses the convent centroid, 41.55546486° N, 8.47891597° W, at 117.845 m ASL. Its 90.082° rotation places the church front on the broad end by the western approach. The end assignment follows from the wider entrance bay, the narrower chancel end and the adjoining forecourt. | Long whitewashed ranges and tiled wings preserve the four openings. The two principal courts have open stone arcade fronts and mapped fountain positions. The granite frontispiece has a central arched entrance, blind side arches, pediment, pilasters, a stair and twin bulb-capped belfries. The upper tower height is ≈29 m above the anchor. Interior fittings, arcades, mouldings, window cadence and roof pitches are exterior modelling estimates. |
| Ponte Romana e Medieval de Ponte de Lima | The baseline had seven uniform small openings and 15 repeated wide round openings. The two longitudinal controls are the medieval way `31566172` and Roman-approach way `200678988`. The bridge contract supplies the existing 380.03 m modelled interval, nominal 4.9 m deck width, 15.08° frame and absolute deck profile. Over the modelled sections, the OSM chord errors are below 0.2°. | Five visible Roman round arches give way to 15 pointed medieval arches with varied spans, voussoir bands, upstream cutwaters and small pointed flood-eye relief. Span widths and pier stations are estimated. The rendered deck still uses the shared grade function and the existing model-surface line claims. Its low point at station −69.57 m is inherited from the grade. |

- Peneda inventory, stair and chapel forms. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71236) · [Diário da República](https://diariodarepublica.pt/dr/detalhe/portaria/699-2023-224610521) · [Terras do Alto Minho](https://www.altominho.pt/pt/viver/santuarios-e-romarias/romaria-de-nossa-senhora-da-peneda/) · [Peneda-Gerês Via Sacra](https://walkingpenedageres.pt/pt/via-sacra-da-senhora-da-peneda/)
- Tibães church, forecourt, ranges and two monastic cloisters. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73612) · [Mosteiro de Tibães](https://www.mosteirodetibaes.gov.pt/conjunto-monastico/o-mosteiro-e-os-seus-espacos/) · [Building survey and sections](https://recil.ulusofona.pt/bitstream/10437/6987/1/Diana%20Sousa.pdf#page=46)
- Ponte de Lima bridge periods, visible arches and cutwaters. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71219) · [Ponte de Lima municipal tourism](https://www.visitepontedelima.pt/pt/turismo/ponte-romana-e-ponte-medieval/) · [Alto Minho heritage inventory](https://www.altominho.pt/pt/visitar/patrimonio/patrimonio-de-ponte-de-lima/)
- Plan and grade controls use the local features-v4 extract (© OpenStreetMap contributors, ODbL) and v10 L0 terrain. The two building anchors are within 1 cm of their source polygon centroids. The 175 Peneda stair centreline probes clear the v10 ground triangles by at least 0.122 m. These checks cover measured mesh placement. Walk collision on the sanctuary stair remains terrain-based.
- The v5, v6 and v7 ground samples at the Peneda anchor are within 4 mm of v10. All four editions agree to the millimetre at Tibães.

### API and evidence

`LANDMARKS`, `createLandmark(id, ctx, tier?)` and `disposeLandmark(object)` retain
their Norte signatures. Tier 0, 1 or 2 requests one model. The automatic High
transitions are 310/640 m at Peneda, 160/470 m at Tibães, and 250/510 m at Ponte
de Lima, with the established quality scaling and 10% hysteresis.
The three W249 records build the selected tier at tile mounting and prepare
another on its first selection. Standalone factory calls can inspect all
three tiers. Streamed tiers share material instances and release their
geometry when the owner tile is disposed. Terrain, ground materials and
sampler bindings require zero changes.

`collectSurvey(featuresDir = 'data/features-v4', tilesDir = 'data/tiles-v10')`
returns the three plans keyed by ID. `surveySites` exports the one new audit
record. `surveyFrame(site)` returns `local(e, n)` and `world(x, z)`. The
generated runtime plans occupy 30,682 bytes, or 9,459 bytes with Node gzip.

```powershell
node client/landmarks/norte/w249-survey.mjs --check
node test/landmarks-norte/w249-evidence.mjs
node --test --test-concurrency=1 "test/landmarks-norte/*.test.js"
node test/landmarks-norte/w249-timing.mjs
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

The [before/after plan and elevation rasters](../../../test/landmarks-norte/evidence/w249/)
use an identical orthographic frame in each pair. The Peneda baseline is the
baked building envelopes. Tibães and Ponte de Lima use the `e1d00f5` Norte
factories. Red lines locate the OSM footprints, traces and terrain profiles.
These are CPU geometry renders. In-game lighting, terrain composition and GPU
time await the architect's captures.

| Landmark | Near triangles / draws | Middle | Far |
| --- | ---: | ---: | ---: |
| Peneda | 7,837 / 25 | 4,946 / 24 | 2,238 / 19 |
| Tibães | 6,024 / 23 | 3,227 / 23 | 1,272 / 12 |
| Ponte de Lima | 3,835 / 4 | 2,635 / 4 | 1,290 / 4 |

Paired High first-build measurements under shared desktop load, Node 24.19.0.
Each row uses 40 alternating pairs with fresh v10 decodes and the same
worker modules on both arms. The candidate applies the two sites' claims in
memory. Owner-tile CPU includes construction of the initial near tier,
mounting, traversal and shadow setup. Native canvas rasterisation, GPU upload
and shader compilation are outside this harness. [Timing data](../../../test/landmarks-norte/evidence/w249/timing.json)

| L0 tile | Thread CPU mean before → after | Ratio | Wall p50/p95 before → after |
| --- | ---: | ---: | ---: |
| Peneda `0/0/-15/500` | 41.450 → 44.900 ms | 1.083 | 49.861/67.542 → 48.803/63.933 ms |
| Peneda `0/0/-15/499` | 38.150 → 35.650 ms | 0.934 | 57.000/86.492 → 47.775/84.423 ms |
| Tibães `0/0/-57/409` | 30.875 → 30.850 ms | 0.999 | 35.613/45.999 → 40.343/53.010 ms |
| Ponte de Lima `0/0/-74/455` | 141.875 → 130.025 ms | 0.916 | 175.737/270.503 → 171.259/262.037 ms |

The Norte suite passes 156 of 156 in 21.985 s, including the inherited W236
checks. The W249 source reproduces byte for byte. The nine LODs have finite
render buffers and the bridge deck agrees with the shared grade to within
1 mm at the nine sampled span intervals.

The full-suite waterfront gate passed all five sites. Paired wall p50 ratios
against W181 ranged from 0.937 to 1.033, and CPU ratios ranged from 0.915 to
1.074 under the same desktop load. Ribeira's candidate CPU batch p95 was
54.67 ms/build against 52.00 ms/build for the reference. The paired gate uses
both ratios to distinguish regressions from load.

The requested serial full suite took 1,450.197 s on the shared tree with
2,629 passes, eight failures and two skips. All failing tests were outside
the W249 test folder.

| Test | Failure |
| --- | --- |
| `test/landmarks/placement-audit.test.js` | `649 !== 655`. The national fixture is short one W249 entry and five island entries from concurrent work. |
| `test/landmarks/survey-generation.test.js` | `Missing survey controls for santuario-da-peneda, caldeiras-da-lagoa-das-furnas, piscinas-naturais-dos-biscoitos, baia-de-machico, capela-dos-milagres-machico, forte-de-nossa-senhora-do-amparo`. |
| `test/life/index.js` | `34 !== 31` in the national route count. |
| `test/life/walker-lod.test.js` | `3 subtests failed`, counted with their parent. The isolated run reproduced the digest mismatches at `comercio-eye` (`f6227ba2…` vs `efd90af4…`), `comercio-centre` (`0a2423af…` vs `814c6e28…`) and `lisboa-augusta-arco` (`a21292c6…` vs `8dbf57fd…`). Each failed with `Expected values to be strictly equal`. |
| `test/shared/index.js` | `95th-percentile dense tile decode took 20.416 ms`. The isolated control passed at 2.493 ms decode p95. |

### Cameras

High quality, fly mode, 21 June 2026. Aerial offsets are 72 m, 63 m and 64 m
above the v10 High ground mesh. The eye poses are 1.7 m above it. A triangle
probe checks camera clearance against the v10 render mesh, surrounding L0
building envelopes and candidate geometry. [Camera file](../../../test/landmarks-norte/evidence/w249/cameras.json)

```json
[
  {"name":"santuario-da-peneda-aerial","lat":41.97246264,"lon":-8.2227385,"h":711.508,"yaw":0.3409,"pitch":-0.2747,"time":13,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"santuario-da-peneda-eye","lat":41.97385201,"lon":-8.22320485,"h":672.412,"yaw":-0.0553,"pitch":0.3168,"time":13,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"mosteiro-de-tibaes-aerial","lat":41.55649814,"lon":-8.48002231,"h":170.121,"yaw":-2.333,"pitch":-0.3181,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"mosteiro-de-tibaes-eye","lat":41.55605903,"lon":-8.47895397,"h":114.589,"yaw":-2.18,"pitch":0.382,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"ponte-de-lima-aerial","lat":41.76771449,"lon":-8.58627557,"h":67.438,"yaw":0.2867,"pitch":-0.3259,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"ponte-de-lima-eye","lat":41.76816792,"lon":-8.58574267,"h":5.498,"yaw":0.1353,"pitch":-0.0145,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"}
]
```

### Integration requests

- Add `import { surveySites as norteW249 } from '../norte/w249-survey.mjs';`
  in `client/landmarks/audit/survey-controls.mjs`, spread `...norteW249` into
  the audit list and regenerate the national fixture. The existing Tibães
  and Ponte de Lima controls are within tolerance. The Peneda row is
  `["santuario-da-peneda",0,-7460.68,256113.87]`.
- Refresh v10 L2 cell `0/-1/31` and the place index for Peneda. The existing
  L0 tiles `0/0/-15/499` (22) and `0/0/-15/500` (9) carry all 31 source
  footprints and zero W249 claims. The Tibães cell `0/-4/25` already has both building
  claims. The bridge's two existing deck ways still use their shared records.
- Replay the six integrated cameras after publishing the Peneda claims.
  The feature survey identified no overlapping Heritage-owned barrier line
  that needs a wall mask at the three sites.

### Enum requests

None.

## Wave 30 (W264)

### Wave 34 town-square audit

The Norte catalogue has 124 records. Three published IDs keep their
anchors within 6 mm: `antigos-pacos-viana`, `misericordia-de-viana` and
`largo-da-oliveira`. The W33 Viana and Guimarães survey origins were displaced
from their intended squares. The W33 Vila Real origin was about 176 m from
the current municipal building. The new views use the mapped sites.

| Landmark | Survey control and exterior |
|---|---|
| Viana, Chafariz da Praça da Rainha | Fountain node `1354205976`. The ≈6.1 m diameter stepped plinth supports a circular water tank, two raised carved bowls, a sculpted finial and small near-tier water jets. Overall height ≈5.65 m. |
| Viana, Antigos Paços | Building `240030268`, 17.70 m front. Three pointed street arches, with the narrower central opening, side arches, the three iron balconies and a crenellated parapet. Overall height ≈11.6 m. |
| Viana, Misericórdia | Church `240020227`, the distinct 10.30 m wide Casa das Varandas `1097110686`, and the lantern roof part `1097110685`. The Casa's five round ground-floor arches support two recessed loggias. Tapered herms with carved busts, upper Ionic supports, balustrades and a cruciform pediment read from the square. Church and lantern evolve from the separate OSM outline and roof part. Top ≈20 m above the church anchor. |
| Vila Real, Câmara | Signed building relation `-18066420`. Its ≈51.34 m northeast frontage gets granite-framed bays, a central pediment and a split stone stair. The winged plan keeps the courtyard and independent building `1104457334` inside it. Overall height ≈13.5 m. |
| Vila Real, Sé | Cathedral `183332879` and its separate 1742 tower `1323845223`. The west gable has a recessed-looking Gothic portal and oculus, with flanking figures. The lower aisles, transept, chancel and open rear belfry follow the mapped plan. Tower top ≈25.5 m above the church anchor. |
| Guimarães, Oliveira | Church `167517737` and Padrão `820481033` retain the original catalogue ID. The Manueline belfry sits inside the west projection of the church plan, beside the portal and traceried window. Padrão takes the bearing of its own surveyed ring, with four pointed openings, gablets and the interior cross. Tower top ≈28 m above the church anchor. |
| Guimarães, Antigos Paços | Building `255614594`, 16.53 m square frontage. Four pointed arches open towards the Largo and the opposite side, with five balcony windows, a crenellated parapet and a central statue. Overall height ≈11.5 m. |

- Viana's square placement, the fountain's upper bowls and tank, the
  municipal arcade and the Casa das Varandas. [Câmara Municipal](https://www.cm-viana-castelo.pt/cmvianadocastelo/uploads/document/file/4360/viana_do_castelo___fica_no_coracaopt_en.pdf#page=9)
  · [Chafariz, Geoparque Litoral](https://www.geoparquelitoralviana.pt/explorar/chafariz-da-pra%C3%A7a-da-rainha/)
  · [Paços, Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70305)
  · [Casa das Varandas, Santa Casa](https://www.scmviana.pt/patrimonio/)
  · [Misericórdia, Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70307)
- Vila Real's former hospital composition and courtyard, the municipal
  pediment, the cathedral's west front and rear tower.
  [Hospital inventory, Santa Casa](https://www.scmvr.pt/patrimonio/patrimonio-imovel/hospital-da-divina-providencia/hospital-da-divina-providencia-em-instalacoes-construidas-de-raiz-1823-1915/)
  · [Municipal history](https://www.cm-vilareal.pt/gremio/images/publicacoes/historia_ao_cafe.pdf#page=67)
  · [Sé, Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69794)
- Guimarães's four-arch municipal hall, five balcony openings, Salado
  canopy and Manueline tower. [Paços, Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70508)
  · [Municipal hall elevation description](https://biblioteca.patrimoniocultural.gov.pt/catalogo/winlibimg.aspx?doc=31504&img=2669&skey=AD486696FCA848A1AAB001A8DFFCBFCE#page=48)
  · [Padrão, Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70510)
  · [Oliveira, Câmara Municipal](https://www.cm-guimaraes.pt/monumentos/poi/igreja-de-nossa-senhora-da-oliveira)

Plan controls come from the local features-v4 extract (© OpenStreetMap
contributors, ODbL). The v10 L0 grid supplies the datum and footings.
All seven anchors also decode in v5, v6 and v7. Their greatest datum
difference from the rounded v10 survey is 0.6 mm.
Working ornament sizes, roof pitches, stair dimensions and the vertical
proportions above are exterior modelling estimates. The bronze bells and
the fountain's glass-material water are static. Open arches are visual
geometry, with collision still supplied by the existing engine footprints.

### Interfaces and geometry evidence

`LANDMARKS`, `createLandmark(id, ctx, tier?)` and
`disposeLandmark(object)` retain the Norte factory signatures. The normal
streamed factory builds the visible tier on mount. A standalone call
builds the inspectable three-tier LOD, and tier 0, 1 or 2 returns just that
tier. The High handoffs are 85/200 m (fountain), 110/285 m (both old
municipal halls), 135/340 m (Misericórdia), 140/370 m (Vila Real Câmara)
and 160/410 m (Sé and Oliveira). The existing quality multipliers and
10% return hysteresis apply.

`collectSurvey(features = 'data/features-v4', tiles = 'data/tiles-v10')`
returns the seven survey layouts keyed by registry ID. `surveySites`
exports the four new inputs for the national audit. Geometry uses the
existing landmark palettes. The generated plan table is 4,661 bytes.

```powershell
node client/landmarks/norte/w264-survey.mjs --check
node test/landmarks-norte/w264-evidence.mjs
node --test --test-concurrency=1 "test/landmarks-norte/*.test.js"
node test/landmarks-norte/w264-timing.mjs
node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

The [before/after plan and elevation package](../../../test/landmarks-norte/evidence/w264/)
contains 28 orthographic PNGs at 4 px/m. Each pair uses the same frame.
Red outlines locate OSM controls. The baseline uses the `6f4aea3` factories
where registered, the decoded v10 extruded envelopes for generic buildings
and a dimensional proxy for the generic fountain. These are geometry
rasters. In-game material appearance and dynamic occlusion await capture.

| Landmark | Near triangles / draws | Middle | Far |
|---|---:|---:|---:|
| Viana Chafariz | 7,872 / 7 | 4,208 / 6 | 1,856 / 5 |
| Viana Paços | 2,804 / 5 | 2,084 / 5 | 1,052 / 4 |
| Viana Misericórdia | 8,587 / 15 | 5,593 / 14 | 1,857 / 13 |
| Vila Real Câmara | 7,839 / 10 | 5,925 / 10 | 2,297 / 10 |
| Vila Real Sé | 4,150 / 16 | 3,514 / 16 | 1,859 / 12 |
| Oliveira | 5,154 / 16 | 3,720 / 16 | 1,748 / 14 |
| Guimarães Paços | 4,766 / 8 | 3,602 / 8 | 1,584 / 4 |

### Measurements

The final Norte suite passed 172/172 in 17.557 s on Node 24.19.0. All tiers
pass the open-arch triangle probes. At the CPU raster's 0.25 m grid, body
plan IoU is 1.000 at Viana Paços and Vila Real Câmara, and 0.995 at
Guimarães Paços. Corresponding centroid errors are 0, 0 and 0.023 m.

The two isolated waterfront runs passed 7/7 each, in 129.695 and
115.551 s. They used 396 first builds per variant at each of the five
sites. Paired wall p50 ratios were 0.927–1.017 and 0.927–1.015.
Ribeira candidate CPU batch p95 was 36.67 and 39.00 ms/build under the
shared desktop load, with paired CPU ratios 1.027 and 1.028. The gate
uses the paired wall and CPU ratios.

The site timing harness alternates 20 paired fresh L0 decodes against
`6f4aea3` after five warm-up pairs. The same worker ground, buildings
and props code runs in both arms. Timing covers CPU payload preparation
and the initial landmark mounts with the Node geometry adapter.
The candidate applies the new claims in memory. Native canvas
rasterisation, GPU uploads and shader compilation are outside this run.

| L0 tile | CPU mean before → after (ms) | CPU ratio | Wall p50/p95 before → after (ms) |
|---|---:|---:|---:|
| Oliveira `0/0/-27/384` | 50.70 → 51.60 | 1.018 | 51.72/63.51 → 50.81/72.36 |
| Viana Paços `0/0/-113/439` | 46.15 → 41.40 | 0.897 | 45.38/66.75 → 42.90/51.89 |
| Viana Misericórdia and Chafariz `0/0/-114/439` | 55.50 → 54.60 | 0.984 | 53.58/70.49 → 54.06/73.90 |
| Vila Real Câmara `0/0/63/352` | 32.65 → 29.05 | 0.890 | 29.10/52.97 → 30.60/38.09 |
| Vila Real Sé `0/0/63/353` | 53.85 → 53.95 | 1.002 | 48.72/71.73 → 54.30/68.83 |

These are the final rerun measurements. The earlier paired run returned
CPU ratios of 0.914–1.054 across the same five L0 tiles.

The requested serial repository run reported **2,724 tests, 2,707
passes, 15 failures and 2 skips** in 967.050 s. The W264 checks passed
in that run. The failures were in shared files outside the W264 paths,
including the national audit integration checks for the four new W264
records.

| Test file | Failures | Diagnostic |
|---|---:|---|
| `test/ground/index.js` | 1 | Madeiran paving returned `gnd.calcada`; the fixture expected `gnd.sett`. |
| `test/ground/paving-patterns.test.js` | 1 | Lisbon plaza paving preset 21 against fixture 14. |
| `test/ground/waterfront.test.js` | 9 | One Ribeira terrain digest mismatch and five street payload digest mismatches (Ribeira, Gaia, Aveiro, Setúbal and Faro) plus their parent. The Ribeira timing gate and its parent also failed: wall ratio 1.062 against 1.055, CPU ratio 1.076 against 1.02, and candidate CPU batch p95 39.17 ms/build. |
| `test/landmarks/placement-audit.test.js`, `survey-generation.test.js` | 2 | 655 fixture rows for 669 registry entries. The generator listed four Norte and ten other missing survey controls. |
| `test/landmarks/tomar-paving.test.js` | 2 | Checker preset 5 against expected 4. The v8 plaza and sidewalk height probe returned fewer than 100 offsets. |

### Verification cameras

Positions use v10 High terrain, roads and areas from the tile worker.
Each eye is 1.700–1.701 m above the highest sampled ground surface.
The targets are 14.78–36.38 m away. Clearance against decoded building
footprints and the new fountain's plinth is 4.07–13.65 m. Live props, player
traffic, GPU shading and shadows are outside this geometry check.
The last pose is 34.01 m from 41.44292, −8.29253.
[Camera JSON](../../../test/landmarks-norte/evidence/w264/cameras.json)

```json
[
  {"name":"viana-chafariz-eye","lat":41.69347185,"lon":-8.82837943,"h":14.671,"yaw":-0.666,"pitch":0.0402,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"viana-pacos-eye","lat":41.69349352,"lon":-8.82820086,"h":15.151,"yaw":-0.4274,"pitch":0.16,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"viana-varandas-eye","lat":41.69359567,"lon":-8.82811619,"h":15.186,"yaw":0.6728,"pitch":0.1935,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"vila-real-camara-eye","lat":41.29476391,"lon":-7.74625599,"h":428.089,"yaw":-2.8857,"pitch":0.1057,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"vila-real-se-eye","lat":41.29640048,"lon":-7.74706714,"h":427.615,"yaw":-1.8322,"pitch":0.3096,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"vila-real-belfry-eye","lat":41.29607947,"lon":-7.7462913,"h":431.791,"yaw":0.1267,"pitch":0.6942,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"guimaraes-pacos-eye","lat":41.44296872,"lon":-8.29298502,"h":196.434,"yaw":0.1658,"pitch":0.249,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"guimaraes-oliveira-and-salado-eye","lat":41.44288744,"lon":-8.29293472,"h":196.741,"yaw":-1.471,"pitch":0.5269,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"}
]
```

### Integration requests

- Add `import { surveySites as norteW264 } from '../norte/w264-survey.mjs';`
  in `client/landmarks/audit/survey-controls.mjs`, spread `...norteW264`
  into the audit input and regenerate the national fixture. The three
  updated legacy anchors use their existing fixture rows. The new rows are
  `["chafariz-praca-da-rainha",0,-57868.53,225143.02]`,
  `["camara-de-vila-real",0,32403.99,180636.23]`,
  `["se-de-vila-real",0,32378.41,180860]` and
  `["antigos-pacos-guimaraes",0,-13363.85,197106.46]`.
- Refresh the three v10 L2 cells and the place index. Viana `0/-8/27`
  adds `1097110686` and `1097110685` to the Misericórdia claim. Vila Real
  `0/3/22` adds `-18066420` to Câmara and `183332879` and `1323845223` to
  the Sé. Guimarães `0/-2/24` adds `255614594` to its old Paços. Claims
  `240030268`, `240020227`, `167517737` and `820481033` are already
  present in v10. The six new claims passed the decoded-tile replacement
  check with an in-memory PTT1 round trip. Their published generic
  buildings can overlap the new models until those cells are refreshed.
- Coordinate Guimarães through the claims above. The museum, surrounding
  townhouse/hotel footprints and the adjacent large generic building
  remain available to W261. No Heritage line mask was added.
- Props still submits its generic fountain over node `1354205976` in
  `0/0/-114/439`. The decoded v10 Props batch put it at
  `[499.470, 12.555, -375.020]` in tile-local three.js coordinates.
  Suppress only this point's generic model when the Norte landmark is
  available. Keep the point in the tile for other consumers. The
  structure record has no building claim.
- Capture the eight High views after the claim and fountain integration
  to confirm street-level visibility, materials and lighting.

### Enum requests

None.

## Wave 30 (W274)

The five Douro barrages have concrete piers, gated spillways, documented
lock falls, bank-side lock chambers and powerhouse exteriors. Crestuma
uses the vertical wagon gates described by APA. Carrapatelo, Régua,
Valeira and Pocinho use curved radial panels. The Alto Lindoso and
Caniçada models have two concrete arch faces. Alto Rabagão has a central
asymmetric arch with concrete transitions to two gravity wings. The
Lindoso and Caniçada powerhouses are underground in the APA inventory.
Their exterior models use the mapped surface buildings.

| Landmark | APA height / crest elevation / crest length (m) | Modelled crest (m) | Spillway and lock |
|---|---:|---:|---|
| Crestuma-Lever | 65 / 25.5 / 470 | 470.07 | 8 wagon gates, 13.9 m lock fall |
| Carrapatelo | 57 / 55 / 400 | 400.11 | 6 radial gates, 35 m lock fall |
| Régua | 41 / 81 / 350 | 350.34 | 5 radial gates, 28.5 m lock fall |
| Valeira | 48 / 113 / 380 | 378.26 | 5 radial gates, 33 m lock fall |
| Pocinho | 49 / 139 / 430 | 430.16 | 4 radial gates, 22 m lock fall |
| Alto Lindoso | 110 / 339 / 297 | 297.00 | Two bank-side spillway groups |
| Caniçada | 76 / 163 / 246 | 246.04 | Four crest-side gates |
| Alto Rabagão | 94 / 880 / 1,970 | 1,969.99 | Twin spillway and mixed arch–gravity crest |

[APA Crestuma-Lever](https://cnpgb.apambiente.pt/content/crestuma-lever) ·
[APA Carrapatelo](https://cnpgb.apambiente.pt/content/carrapatelo) ·
[APA Régua](https://cnpgb.apambiente.pt/content/r%C3%A9gua) ·
[APA Valeira](https://cnpgb.apambiente.pt/content/valeira) ·
[APA Pocinho](https://cnpgb.apambiente.pt/content/pocinho) ·
[APA Alto Lindoso](https://cnpgb.apambiente.pt/content/alto-lindoso) ·
[APA Caniçada](https://cnpgb.apambiente.pt/content/cani%C3%A7ada) ·
[APA Alto Rabagão](https://cnpgb.apambiente.pt/content/alto-rabag%C3%A3o) ·
[APDL lock dimensions and falls](https://www.apdl.pt/media/w2qnrtib/plano-estrat%C3%A9gico-apdl.pdf#page=18) ·
[LNEC Alto Rabagão exterior description](https://repositorio.lnec.pt/bitstream/123456789/1011055/2/BE2018_AltoRabagao-FINAL-revisto.pdf#page=3)

The signed dam outlines are `-2915594`, `-1694464`, `-2915595`,
`-2915548`, `-1723003`, `-16487197`, `-2441815` and `-2449098`
in the order above. The plan follows mapped crest roads and bridge
traces, with short extensions or trims at the abutments where needed
to fit the inventory length and surveyed compound. The Alto Lindoso
crest takes its springings from the raw OSM area `-16487197` and fits
the 297 m arch between them. The Crestuma plant exterior follows raw
OSM way `1227765299`. Gate centres, lock channels and building outlines
come from the local features-v4 extract. © OpenStreetMap contributors,
ODbL. Deck widths missing from the APA records, wall thicknesses, wing
and footing profiles, lock fittings and exterior building elevations
are visual estimates. The models use static gates and water levels.

### Interfaces

`LANDMARKS` adds eight regional records and exact building and crest-way
claims. `createLandmark(id, ctx, tier?)` builds an individual tier with
`tier = 0 | 1 | 2` or the normal streamed LOD. At High the handoffs are
245/585 m for the barrages, 220/540 m for the two shorter arches and
420/1,050 m for Alto Rabagão. The Norte factory compensates for the baked
height at the mount so that the surveyed crest stays at its absolute
elevation.

`collectSurvey(features = 'data/features-v4', tiles = 'data/tiles-v10',
raw = 'data/raw/portugal-latest.osm.pbf')` in `w274-survey.mjs` returns the
generated plan map. It also exports `surveySites` with seven regular
national audit inputs and `supplementalControls(plans)` with the raw
Lindoso polygon-centre and arch-origin offset.

The existing Norte `onTileAdded(key, group, payload)` hook uses
`damsForTile(tile)`, `fitDamSurface(site, tile, positions, kind)`,
`damKerbIndices(site, tile, positions, indices)`,
`damWaterIndices(site, tile, positions, indices)` and
`fitDamWater(site, tile, positions)` to compose with live L0 terrain.
The bounded grade opens the downstream faces and the lock forebays.
The crest approaches blend to the deck, and the replacement masks the
generic bridge kerbs and supports only inside the crest corridor.
The water hook strips DEM-draped ribbons in the cut and seats two
misgraded v10 tailwater fragments at Crestuma and Carrapatelo. Removal
restores the original render attributes and indices. The height and
water changes are visual. The existing collision surface and gameplay
navigation still use baked data.
The generated survey plan is 10,309 bytes.

### Round 1 verification

The low structural probes trace through decoded v10 terrain, areas,
roads and water and test the first front-facing hit on the landmark.
The five Douro structural probes are 2.7–3.7 m above the surveyed
tailwater datum. The round 2 capture poses below supersede the original
verification views.

| Landmark | High triangles near / middle / far | Clear downstream targets | Blocked samples before → after |
|---|---:|---:|---:|
| Crestuma-Lever | 3,266 / 1,594 / 934 | 8 gates + lock | 4 → 0 |
| Carrapatelo | 3,194 / 1,458 / 762 | 6 gates + lock | 8 → 0 |
| Régua | 2,494 / 1,122 / 770 | 5 gates + lock | 0 → 0 |
| Valeira | 2,926 / 1,386 / 1,010 | 5 gates + lock | 3 → 0 |
| Pocinho | 3,080 / 1,488 / 868 | 4 gates + lock | 0 → 0 |
| Alto Lindoso | 3,426 / 1,238 / 686 | downstream arch | 15 → 0 |
| Caniçada | 2,776 / 1,216 / 520 | downstream arch | 1 → 0 |
| Alto Rabagão | 8,512 / 4,208 / 1,592 | downstream arch | 0 → 0 |

Every tier uses six draws. Across the inspected v10 meshes the hook
lowered 22,379 terrain vertices, culled 1,276 draped water triangles and
trimmed 4,952 generic crest-structure triangles. The seven mapped building
claims were applied in memory and round-tripped through the tile codec.
All eight anchors also mount at the same absolute deck elevation with
decoded v5, v6 and v7 tiles.

The Norte suite passed 201/201 in 18.26 s on Node 24.19.0. The final
focused run passed 21/21 in 2.58 s and the survey regenerated
byte-for-byte. Both isolated waterfront runs passed 7/7 checks in
112.63 s and 99.75 s. The benchmark alternated 396 first builds per
variant and site against `a7d71b8`. Wall p50 and CPU ratios are paired,
and wall p50 in milliseconds was measured under desktop load.

| Site | Run 1 wall / CPU | Wall p50 | Run 2 wall / CPU | Wall p50 | Full suite wall / CPU | Wall p50 |
|---|---:|---:|---:|---:|---:|---:|
| Ribeira | 0.993 / 1.030 | 26.11 | 1.040 / 1.045 | 26.62 | 1.056 / 1.059 | 25.65 |
| Ribeira das Naus | 1.017 / 1.009 | 23.05 | 1.020 / 1.017 | 20.59 | 1.027 / 1.039 | 20.75 |
| Cais do Sodré | 0.998 / 1.000 | 27.60 | 0.994 / 0.993 | 23.76 | 1.008 / 1.011 | 23.00 |
| Gaia | 0.949 / 0.907 | 11.49 | 0.968 / 0.982 | 11.24 | 0.976 / 0.958 | 10.60 |
| Aveiro | 0.995 / 1.041 | 26.28 | 0.972 / 0.984 | 24.95 | 1.027 / 1.025 | 21.66 |

The requested full serial suite ran once and exited 1. The W274 cases
passed. The shell output filter omitted the aggregate test counters.
The runner reported four failing cases, with the Ribeira subtest failing
its waterfront parent as well.

| Area | Full-suite result |
|---|---|
| Ground waterfront budget | Ribeira wall ratio 1.056 against 1.055 and paired CPU ratio 1.059 against 1.02. Candidate CPU batch p95 was 33.83 ms per build. The benchmark times the Ground worker builders before landmark mounting. |
| Sul Alqueva | The `alqueva-w271-aerial` terrain closure probe found eight rays below the horizon. |
| National placement audit | The published fixture has 669 rows for 680 active registry records. |
| National fixture generation | The shared generator reports the eight Norte dam controls as missing until it imports the W274 survey inputs below. |

```powershell
node client/landmarks/norte/w274-survey.mjs --check
node test/landmarks-norte/w274-cameras.mjs
node --test --test-concurrency=1 "test/landmarks-norte/*.test.js"
node --test '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

### Round 2

The integrated image pairs in `logs/w274-r1` showed black, grid-aligned
regions around edited terrain and some of the first downstream views
from below the rendered surface. The tile hook now uses
`fitDamNormals(before, after, indices, source)` in `dam-normals.js`.
It sums triangle normals in Float32, then normalizes each affected
vertex and returns the original array layout. Packed normals retain
the normalized flag. Invalid or unreferenced samples get a valid
fallback, and valid normals at untouched vertices retain their
original values. The terrain cut gives the top and bottom of each
skirt column the same displacement. Its index buffer and seam depth
remain intact. Remount and disposal restore the original attributes.

The [round 2 camera file](../../../test/landmarks-norte/w274-cameras.json)
contains eight downstream, eight crest and eight aerial poses. Each
downstream camera looks back towards the dam, at 325–385 m along the
downstream axis. Its absolute elevation comes from the High worker
payload for v10. The probe uses both original and fitted L0 meshes,
checks the nearby static building and vegetation envelopes, and
includes the three landmark tiers when checking clearance. The closest
clearance to the tested geometry across the 24 poses is 3.50 m.

| Downstream view | Distance along axis (m) | Eye ASL (m) | Above terrain (m) | Above nearby geometry (m) |
|---|---:|---:|---:|---:|
| Crestuma-Lever | 385 | 7.70 | 5.70 | 5.63 |
| Carrapatelo | 345 | 20.70 | 6.70 | 4.30 |
| Régua | 378 | 50.80 | 6.85 | 5.60 |
| Valeira | 348 | 80.00 | 6.00 | 6.00 |
| Pocinho | 360 | 110.00 | 6.00 | 4.67 |
| Alto Lindoso | 332 | 304.36 | 46.29 | 3.50 |
| Caniçada | 325 | 142.40 | 54.49 | 3.50 |
| Alto Rabagão | 345 | 842.21 | 48.78 | 3.50 |

The engine tile selection and the live Norte hook supplied the depth
probe's front-facing terrain triangles at High. Across 1,382,400 rays
at 320 × 180, the 24 views had zero holes in the local terrain and
zero rays escaping below the horizon. Removing the edited crest
tile at Caniçada produced an escaping ray in the negative control.
All 423,666 terrain normals on 23 edited terrain meshes were finite
and longer than 0.5 after decoding. The tests also checked 122,239
packed normals and the fallback for unused vertices. The
Norte module suite passed 210/210 in 25.56 s on Node 24.19.0.
These checks use CPU geometry. The shader and bloom output,
moving entities and live streaming at capture time require an
integrated replay.

Both isolated waterfront benchmarks passed 7/7 checks, in 99.85 s and
99.19 s. Each control alternated 396 first builds per variant against
`a7d71b8`. Wall p50 values are milliseconds under desktop load.

| Site | Run 1 wall / CPU ratio | Wall p50 | Run 2 wall / CPU ratio | Wall p50 | Full suite wall / CPU ratio | Wall p50 |
|---|---:|---:|---:|---:|---:|---:|
| Ribeira | 1.029 / 1.042 | 26.72 | 1.014 / 1.033 | 27.05 | 1.038 / 1.070 | 26.50 |
| Ribeira das Naus | 0.982 / 0.974 | 23.84 | 0.986 / 0.995 | 23.19 | 1.022 / 1.035 | 24.24 |
| Cais do Sodré | 1.007 / 1.016 | 24.84 | 1.040 / 1.029 | 22.03 | 1.012 / 1.051 | 22.49 |
| Gaia | 0.960 / 0.975 | 10.64 | 0.979 / 0.971 | 10.53 | 0.929 / 0.886 | 9.62 |
| Aveiro | 0.982 / 0.999 | 22.75 | 1.009 / 1.040 | 25.25 | 1.007 / 1.019 | 24.35 |

The requested full serial suite ran once in 824.03 s and reported
2,841 tests, 2,837 passes, two failures and two skips. The W274 cases,
the waterfront benchmark and Alqueva passed. Both skips require raw
Copernicus TIFFs. Both failures are in the shared national survey audit.
The fixture at that stage had 669 rows for 680 active registry records.

### Round 3

Batch 14 published the W274 claims in the shared v10 L2 tiles and wired
the eight controls into the national survey generator. The PTT1 test
checks all eight dams. For the seven replacement powerhouses, it clears
both the landmark ID and the claim bit to replay the original generic
mesh, reapplies the claim through the codec, and verifies that the
resulting generic meshes match those from the neighbours alone. The
rebaked tiles supplied all seven claims and 23 neighbouring building
records. The test also checks that Crestuma-Lever has no building claim.

The national generator reproduced the 680-row fixture. All eight W274
rows were below the 2 cm limit, with a maximum origin error of 7.177 mm
at Alto Lindoso.

The three reported downstream cameras were raised using the rendered
High v10 L0 facets at each eye position. Their framing uses at least
30 m above the sampled terrain and 10 m above the geometry envelope
within an 18 m radius. The horizontal positions and targets are the
same, and each pitch was recalculated at the new elevation.

| Downstream view | Rendered L0 at eye (m) | Eye ASL (m) | Above terrain (m) | Rays hitting the dam |
|---|---:|---:|---:|---:|
| Carrapatelo | 14.00 | 44.00 | 30.00 | 1,995 |
| Régua | 43.95 | 73.95 | 30.00 | 1,670 |
| Caniçada | 87.91 | 165.14 | 77.23 | 2,145 |

All 24 camera probes found zero local holes and zero rays escaping
below the horizon in 1,382,400 samples. The Norte suite passed 210/210
in 25.86 s on Node 24.19.0. Round 3 used CPU geometry verification and
the existing batch 14 image pairs. The new camera poses await capture.

Both isolated waterfront benchmarks passed 7/7 checks, in 105.26 s
and 102.97 s. Each control alternated 396 first builds per variant
against `a7d71b8`. All five sites also met their budgets in the
serial suite, where the benchmark took 98.78 s.

The full serial suite ran once in 869.21 s with 2,848 tests, 2,846
passes, zero failures and two skips for unavailable raw Copernicus
TIFFs. The national fixture generation and placement audit both passed.

The ten W274 v10 L2 cells in batch 14 carry these replacements.

| Landmark | L2 cells | Exact replacement building |
|---|---|---:|
| Crestuma-Lever | `0/-4/19` | — |
| Carrapatelo | `0/0/19` | `1227180206` |
| Régua | `0/4/20` | `1227763069` |
| Valeira | `0/7/20` | `1227760443` |
| Pocinho | `0/10/19` | `1227761012` |
| Alto Lindoso | `0/-1/29` | `1416194946` |
| Caniçada | `0/-1/26`, `0/-2/26` | `1227767801` |
| Alto Rabagão | `0/2/27`, `0/2/28` | `183928048` |

### Integration requests

- Use the updated [camera file](../../../test/landmarks-norte/w274-cameras.json)
  for the next downstream capture at Carrapatelo, Régua and Caniçada.

### Enum requests

None.

## Wave 30 (W286)

### Survey and models

| Landmark | Controls and geometry |
|---|---|
| Elevador do Bom Jesus do Monte | Eight signed OSM funicular fragments give the two rail alignments and the 13.02 m viaduct interval. Building `824194596` supplies the lower station outline. Two stepped red and cream cars have open end platforms and remain at opposite ends. There are two independent tracks throughout, a modest ≈0.35 m widening per track through the central bypass, granite cutting edges, three viaduct arches and a small upper canopy. The lower and upper rail grades are 303.516 and 395.738 m ASL. The ≈267.05 m modelled incline follows the v10 hillslope. The documented system opened on 25 March 1882 and is water counterbalanced. The 274 m and 116 m figures describe the real installation. v10 gives a 92.222 m rise between the mapped endpoints, so the model prioritises meeting the station terrain. |
| Ponte 516 Arouca | OSM footway `813680468` gives a 515.376 m horizontal span and v10 gives 313.173 and 323.306 m ASL deck entries. The engineering survey supplies the 35.5 m pylon height, 23.4 m sag and 1.20 m inner deck width. Near has 127 instanced open-grid trays, cross-hangers, mesh guards and two main cables. Each rim has an inverted-A concrete pylon with two anchor blocks behind it. The modelled midspan deck is 294.839 m ASL. The project approximates cable and anchorage offsets and leaves wind-induced motion static. |
| Mosteiro de Santa Maria de Arouca | OSM relation `-2649872` supplies the convent footprint and all three open courts. The north side follows the long two-storey window rhythm on the square and the taller granite-framed church with its lateral portal. The eastern projection supports one open belfry and bell. Hipped terracotta slopes close the cloister ranges, with the three courts retained in plan. Eaves (≈9.25 m), nave ridge (≈20.55 m), tower (≈26.65 m), and the positions and details of openings are exterior modelling estimates. |

- Bom Jesus history, paired tracks and water ballast. [Câmara Municipal de Braga](https://www.cm-braga.pt/pt/1201/conhecer/historia-e-patrimonio/patrimonio-cultural/patrimonio-edificado/item/item-1-639) · [Visit Braga, route and date](https://visitbraga.travel/wp-content/uploads/2025/07/CMB_roteiro3dias_PT_20261012.pdf#page=14)
- Bridge span, grid, inverted-A pylons and anchorages. [Município de Arouca](https://516arouca.pt/sobre/) · [Engineering survey, figures 2–3](https://www.mdpi.com/2674-032X/3/1/6#sec2-wind-03-00006)
- Monastery north range, church and courts. [Património Cultural inventory 70519](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70519) · [Arouca Geopark](https://aroucageopark.pt/post-gerales/mosteiro-de-arouca/) · [University of Porto survey, p. 12–13](https://ler.letras.up.pt/uploads/ficheiros/16636.pdf#page=12)

Plan controls are from the local features-v4 extract, © OpenStreetMap
contributors, ODbL. The v10 elevations use decoded Copernicus-derived tiles.
The catalogue already included the national Bom Jesus staircase and
basilica. Their meshes and registry entries are preserved. The funicular
geometry clears the national stair envelope by more than 8.6 m laterally
and the basilica by more than 45.7 m along the corridor in each tier. The
new monastery and suspension bridge did not already have registry entries.
The funicular audit uses the midpoint of the longer lower track way.
The model itself follows both tracks to their surveyed ends. The anchor
elevations from v5, v6, v7 and v10 agree at millimetre precision at all
three sites. The CPU camera and corridor checks use v10.

The published v10 footway draws a generic road ribbon, kerbs and piers.
The existing Norte surface hook temporarily replaces live indices for
the exact claimed L0 road fragments. The worker supplies the tile-local
centreline, deck grade and width. A bounded corridor test removes the
target triangles and preserves other material keys, with the original
index restored on tile removal. The same hook suppresses generic rails,
ballast and bridge pieces over the mapped funicular. The bridge service
gets the sagged deck elevations and rejects driving on it. No Ground
material or sampler was added. While a startup base tile waits for its
extension, its generic rails or bridge can briefly remain visible.

### APIs and reproduction

`LANDMARKS`, `createLandmark(id, ctx, tier?)`, `disposeLandmark(object)`
and `build(tile, opts?)` retain the regional interfaces. High-tier
handoffs are 155/385 m for the funicular, 155/450 m for the bridge and
145/410 m for the monastery. The first mount builds only the current
distance tier. The optional worker payload adds
`data.corridors: { suspended, pts, z, half }[]`. The bridge adds one
ordinary pedestrian deck entry per mapped L0 fragment.

`collectSurvey(features = 'data/features-v4', tiles = 'data/tiles-v10')`
returns the runtime survey plans, keyed by catalogue ID. `surveySites`
supplies the three national audit inputs. `funicularGrade(site, x)`
returns a relative rail elevation in metres and `aroucaDeckPoint(site, t)`
returns a relative `[x, y, z]` at fraction `t` along the span.

```powershell
node client/landmarks/norte/w286-survey.mjs --check
node test/landmarks-norte/w274-cameras.mjs
node test/landmarks-norte/w286-cameras.mjs
node test/landmarks-norte/w286-evidence.mjs
node test/landmarks-norte/w286-timing.mjs
node --test --test-concurrency=1 "test/landmarks-norte/*.test.js"
node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

The [six orthographic geometry renders](../../../test/landmarks-norte/evidence/w286/)
use 4 pixels per metre. Red plan lines identify the surveyed tracks,
bridge axis and footprints. The funicular elevation also shows the
sampled terrain profile in red. The drawings omit terrain outside the
track profile, lighting, foliage and atmosphere.

### Downstream camera audit

The batch 16 screenshot HUD differs by 133.84 m at Valeira, 119.54 m
at Carrapatelo and 103.42 m even at the acceptable Régua control, compared
with the v10 JSON before W286. All three are in zone 0. In this checkout,
`capture.mjs` forwards the requested latitude and longitude to exact fly
teleport. The explicit flight branch in `findTeleportSpot` keeps `e, n`
and adjusts altitude only. `placeCamera` subtracts the floating origin
from player coordinates, and the HUD inverse-projects the player's
unmodified coordinates. A Node replay of `findTeleportSpot` with the
old JSON requests and decoded v10 tiles preserved `e, n` exactly for
`{ exact: true, flightHeight: h }`. A normal pedestrian request
(`{ faceTarget: true }`) snapped to a sidewalk at Valeira
(41.16405070, −7.37592785), a street at Carrapatelo
(41.08512500, −8.13532308) and a street at Régua
(41.14573319, −7.74431116). These match the three rounded HUD positions
within 0.20 m, 0.62 m and 0.37 m, respectively. The old capture therefore
used the position from the pedestrian snap before applying its fly pose.
The host invocation that selected that path is absent from the capture
artifacts.

The checked-in capture code reads only `h` for height. The host pose
fields `eye`, `clear` and `clearMargin` are present and
the generator also writes their computed v10 height as the backwards
compatible `h` that this checkout and the unchanged W274 assertions
read. The calculation uses the larger of terrain at the eye plus
`eye` and the highest sampled terrain within `clear` plus
`clearMargin`. It uses a circular ≤2 m sample lattice and a separate
conservative 25 m terrain, crown and mesh envelope probe.

| View | Downstream distance | Eye ASL | Initial → final 25 m margin |
|---|---:|---:|---:|
| Crestuma-Lever | 385 m | 7.70 m | 5.63 → 5.63 m |
| Carrapatelo | 350 m | 44.50 m | 27.60 → 29.66 m |
| Régua | 378 m | 73.95 m | 28.75 → 28.75 m |
| Valeira | 302 m | 84.00 m | 6.00 → 10.00 m |
| Pocinho | 360 m | 112.00 m | 4.14 → 6.14 m |
| Alto Lindoso | 332 m | 348.06 m | −36.56 → 7.14 m |
| Caniçada | 325 m | 165.14 m | 10.00 → 10.00 m |
| Alto Rabagão | 345 m | 851.43 m | −2.96 → 6.26 m |

Carrapatelo and Valeira are in open tailwater, with the 25 m envelope
respectively 0.84 and 0.00 m above the local terrain. The existing
67° vertical FOV probe at 320 × 180 sees 2,140 and 3,284 dam hits.
These occupy 18.58% and 28.51% of the 36-row window centred on the
gate-and-lock aim. The full-frame shares are 3.72% and 5.70%, so the
15% threshold does not hold for the full frame. Those counts cover all
visible dam triangles. A second pass tagged the steel spillway faces
and surveyed lock corridor separately in the same depth probe.
Carrapatelo has 268 gate and 248 lock pixels inside a 96 × 21 pixel
subject rectangle (25.60%). Valeira has 390 gate and 369 lock pixels
inside a 101 × 27 rectangle (27.83%). The gate and lock together cover
0.90% and 1.32% of their full frames. The unchanged W274 probes also
check the individual gate and lock faces.

### Verification cameras

The [seven poses](../../../test/landmarks-norte/w286-cameras.json) use High,
21 June 2026 at 15:00, clear weather and fly mode. The funicular and
monastery aerials are 72 m and 66 m above the rendered ground. Both
eye-height poses are 1.70 m above ground with more than 1.36 m clearance
over the sampled surrounding geometry. The bridge's deck pose is
1.70 m above the authored grid. It needs an absolute height because
the rendered gorge terrain is 141 m below that eye. The low Paiva view
stands on the rendered `995159646` Passadiços boardwalk, facing up toward
the bridge. The generic v10 boardwalk climbs across this reach, with
its top around 199.14 m ASL at the checked view, 38 m above the baked
ground. This pose verifies the boardwalk sightline. The live river-level
view, materials, vegetation animation and GPU behaviour need host QA.

### Measurements

The Norte module passed **224/224** in **33.16 s** on Node 24.19.0.
Checks cover OSM centres and axes, three tiers, the two end cars and
passing bay, the bridge pylons, anchors and sag, the monastery courts
and tower, non-intersection with the two national meshes, PTT1
replacement claims, the reversible hook across five v10 L0 tiles and
all fifteen camera poses.

| Landmark | High near triangles / draws | Middle | Far |
|---|---:|---:|---:|
| Elevador do Bom Jesus | 7,684 / 12 | 4,768 / 12 | 2,920 / 12 |
| Ponte 516 Arouca | 19,008 / 3 | 4,592 / 3 | 1,904 / 3 |
| Mosteiro de Arouca | 3,439 / 11 | 2,405 / 11 | 1,739 / 11 |

The local first-build harness alternates 24 paired fresh v10 decodes per
tile, after eight warm-up pairs, with the same CPU build functions in
both arms. The reference leaves the two generic buildings and the
generic roads in place. The candidate applies the replacement building
IDs in memory, runs the surveyed live index hook, and mounts the new
landmark at near LOD where applicable. These are Node CPU and wall
measurements, including the geometry-adapter mount. Native canvas
rasterisation, GPU uploads and link time are outside the harness.

| v10 L0 tile | CPU mean before → after, run 1 (ms) | CPU ratio | CPU mean before → after, run 2 (ms) | CPU ratio | Wall p50 before → after, run 2 (ms) |
|---|---:|---:|---:|---:|---:|
| Funicular mount `0/0/-41/409` | 17.542 → 22.167 | 1.264 | 16.333 → 19.500 | 1.194 | 18.034 → 19.765 |
| Arouca 516 mount `0/0/-7/281` | 3.250 → 5.875 | 1.808 | 3.917 → 6.500 | 1.659 | 4.366 → 5.712 |
| Monastery mount `0/0/-19/273` | 42.417 → 47.417 | 1.118 | 40.917 → 43.708 | 1.068 | 39.926 → 44.527 |
| Upper track `0/0/-40/409` | 25.958 → 27.417 | 1.056 | 25.292 → 27.417 | 1.084 | 26.331 → 28.467 |
| Bridge southwest `0/0/-8/280` | 2.625 → 5.208 | 1.984 | 5.208 → 3.917 | 0.752 | 3.864 → 4.519 |
| Bridge crossing `0/0/-7/280` | 5.917 → 7.792 | 1.317 | 8.500 → 7.792 | 0.917 | 7.253 → 7.796 |

Both measured near mounts for the funicular and bridge exceed the
+10% CPU target. The monastery and two small bridge fragments straddle
the target across runs. The worker currently builds the generic road
triangles before the landmark hook removes them. The budget remains
open even though the five-site waterfront benchmark passes.

Both isolated waterfront benchmarks passed **7/7**, in 124.60 s and
133.37 s. Each control alternated 396 first builds per variant against
`a7d71b8`. These numbers were measured under desktop load.

| Site | Run 1 wall / CPU ratio | Run 2 wall / CPU ratio | Full suite wall / CPU ratio | Candidate CPU p95, runs 1 / 2 / full (ms) |
|---|---:|---:|---:|---:|
| Ribeira | 1.029 / 1.015 | 1.032 / 1.050 | 1.029 / 1.060 | 39.17 / 41.67 / 34.00 |
| Ribeira das Naus | 1.019 / 1.006 | 0.994 / 0.965 | 1.028 / 1.052 | 33.83 / 31.33 / 31.33 |
| Cais do Sodré | 1.007 / 1.018 | 1.022 / 1.024 | 0.988 / 1.004 | 36.50 / 36.50 / 33.83 |
| Gaia | 0.938 / 0.921 | 0.944 / 0.935 | 0.984 / 1.021 | 15.67 / 18.17 / 18.33 |
| Aveiro | 0.993 / 0.991 | 0.995 / 1.019 | 1.023 / 0.998 | 39.00 / 36.50 / 33.83 |

The requested serial repository run took **1,020.99 s**. It reported
**2,901 tests, 2,897 passes, 2 failures and 2 skips**. The waterfront
timing gate passed in that run. Both failures are the national audit
handoff on this shared tree.

- `registry origins are within 5 m of their surveyed centres and documented origin offsets`
  failed with `Expected values to be strictly equal`, actual 680,
  expected 687.
- `the placement fixture reproduces byte for byte from the surveys`
  failed with `Missing survey controls for elevador-do-bom-jesus, ponte-516-arouca, mosteiro-de-arouca, capela-de-nossa-senhora-da-rocha, loios-e-palacio-cadaval, mosteiro-de-flor-da-rosa, ponte-romana-de-vila-formosa`.
  The first three are W286 rows and the last four are concurrent Sul
  records.

### Integration requests

- Add `import { surveySites as norteW286 } from '../norte/w286-survey.mjs';`
  in `client/landmarks/audit/survey-controls.mjs`, spread `...norteW286`
  into the survey list and regenerate the national fixture. Expected
  rows are `["elevador-do-bom-jesus",0,-20580.9,209520.73]`,
  `["ponte-516-arouca",0,-3496.48,143925.25]`, and
  `["mosteiro-de-arouca",0,-9553.07,139886.3]`.
- Refresh v10 cells `0/-3/25` for station building `824194596` and
  `0/-2/17` for monastery relation `-2649872`. Refresh the place index
  for all three records. The bridge cell `0/-1/17` needs a rebake only
  to publish the `813680468` line claim. The runtime mask was tested with
  the old v10 line fragments. The funicular's mapped lines lie in
  `0/-3/25`. There is no requested Heritage wall mask.
- Capture both downstream and all seven new landmark poses on the
  host after publication, using the relative fields wherever supported.
  Record the projected fly coordinates alongside each image. A closer
  structural crop or narrower lens is needed for a 15% subject share in
  the full frame at a distance of 250–400 m.
- For the local CPU budget, evaluate passing the active W286 way IDs
  into Ground's existing `buildRoads(tile, { maskedLineIds })` option in
  the tile worker. Measure the complete build and mount again. Preserve
  the current deck data and old-tile fallback lifetime.

### Enum requests

None.

### Round 2

The funicular's rails, sleepers, cutting walls and viaduct arches now
use indexed strips built from the existing geometry and survey
stations. Both cars, the widened bypass and both stations are
preserved. The live corridor hook checks the surface key, available
mesh bounds and the corridor's X/Z envelope before testing vertices.
It uses local segment buckets and copies contiguous retained index
runs. Removal restores the original index. Ground still builds its
original roads and the Norte plugin still applies the mask.

Arouca 516 uses one indexed deck mesh per tier. A joint is one plumb
cross-section perpendicular to the horizontal bridge axis. Both
adjacent trays reference its actual vertex indices, including the
two outer floor edges. The span uses 127, 64 and 32 rendered intervals
at near, middle and far. Farther tiers merge the appearance of
successive 4 m trays into larger sections. Near retains a grate,
cross-members, handrails and posts. Separately batched cables follow
the surveyed span with sparser hangers and cross-hangers. The two
inverted-A pylons, anchors and collision deck profile are preserved.

| Tier | Tray intervals checked | Max shared-edge gap | First → last tray pitch |
|---|---:|---:|---:|
| Near | 127 | 0.000 mm | −9.12° → 11.30° |
| Middle | 64 | 0.000 mm | −9.04° → 11.22° |
| Far | 32 | 0.000 mm | −8.88° → 11.07° |

The new test reads the indexed mesh's two outer floor edges. It
confirms each pitch against its chord, exactly one change from
descending to ascending, a level 1.20 m transverse section and
alignment with the surveyed bridge axis.

The [full elevation](../../../test/landmarks-norte/evidence/w286/ponte-516-arouca-elevation.png)
is sampled at 8 px/m and resolved to 4 px/m. The [central 60 m elevation](../../../test/landmarks-norte/evidence/w286/ponte-516-arouca-midspan-60m.png)
is sampled at 40 px/m and resolved to 20 px/m. The 1 m grid in the close
elevation shows the slope through the deck's low point.

#### Candidate profile before changes

The profile used 64 alternating tile-build pairs and timed each stage
of the candidate arm in wall milliseconds. The three factory-only CPU
values come from 256 builds of each explicit tier. The Node adapter
does not measure WebGL uploads, shader linkage or native canvas work.

| Candidate stage (ms/build) | Funicular `0/0/-41/409` | Arouca 516 `0/0/-7/281` |
|---|---:|---:|
| v10 decode, wall | 0.219 | 0.175 |
| Claim replay, wall | 0.003 | 0.002 |
| Tile payload, wall | 13.391 | 5.561 |
| Initial near landmark factory, wall | 1.277 | 1.103 |
| Live index and deck hook, wall | 1.005 | 0.416 |
| Mount preparation, transforms and plugin init, wall | 0.038 | 0.029 |
| Explicit geometry factory near / mid / far, CPU | 1.039 / 0.797 / 0.367 | 0.977 / 0.367 / 0.242 |

With the same profiling sample after the changes, the funicular's
candidate wall means were 0.268 ms decode, 0.003 ms claim replay,
16.769 ms payload, 0.817 ms near factory, 0.731 ms live hook and
0.050 ms mount preparation, transforms and plugin init. The bridge
measured 0.243, 0.005, 5.306, 0.583, 0.306 and 0.032 ms in the same
stages. The explicit geometry factory CPU dropped to
0.488 / 0.426 / 0.242 ms for the funicular and
0.430 / 0.180 / 0.125 ms for the bridge.

#### Paired measurements after changes

The same harness used 192 alternating pairs per tile in each run,
with eight warm-up pairs. The larger sample reduces the impact of
Windows thread-CPU timer granularity and other work on the host. The
reference and candidate decode the same v10 bytes on each iteration.
As in Round 1, the reference emulates the pre-W286 path in the working
tree by leaving out the W286 claims and mounts. The candidate replays
the claims, builds the full payload and mounts the near tier before
running the live hook.

| Tile | Run 1 reference → candidate CPU (ms) | Ratio / delta | Run 2 reference → candidate CPU (ms) | Ratio / delta |
|---|---:|---:|---:|---:|
| Funicular mount `0/0/-41/409` | 17.115 → 17.880 | 1.045 / +0.765 ms | 17.354 → 18.448 | 1.063 / +1.094 ms |
| Arouca 516 mount `0/0/-7/281` | 5.141 → 5.688 | 1.106 / +0.547 ms | 5.276 → 5.625 | 1.066 / +0.349 ms |
| Monastery mount `0/0/-19/273`, unchanged model | 41.698 → 45.948 | 1.102 / +4.250 ms | 41.104 → 45.563 | 1.108 / +4.459 ms |
| Upper track `0/0/-40/409` | 26.370 → 27.260 | 1.034 / +0.890 ms | 26.438 → 27.188 | 1.028 / +0.750 ms |
| Bridge southwest `0/0/-8/280` | 3.516 → 3.563 | 1.013 / +0.047 ms | 3.089 → 3.906 | 1.264 / +0.817 ms |
| Bridge crossing `0/0/-7/280` | 6.510 → 6.833 | 1.050 / +0.323 ms | 6.427 → 6.510 | 1.013 / +0.083 ms |

Both named mount tiles pass both runs. The funicular stays under
+10% and the bridge stays under +1.0 ms on a reference below 10 ms.
The unchanged monastery model remains marginally above +10% in both
control runs.

| Model | Near triangles / draws | Middle | Far |
|---|---:|---:|---:|
| Bom Jesus funicular | 5,788 / 11 | 3,724 / 11 | 2,308 / 10 |
| Arouca 516 | 4,472 / 4 | 1,828 / 4 | 980 / 4 |

Arouca 516 near triangles fell from 19,008 to 4,472 (−76.5%).
The Norte module passed **225/225 checks** in **34.53 s**. The only
new check is the tray continuity and orientation test. The original
dam poses, survey rows and claims are unchanged in Round 2.
The W286 survey generator's `--check` also passed.

The two isolated `v7 waterfront terrain` runs each passed **7/7**,
in **115.52 s** and **107.79 s**. Their five site wall ratios ranged
from 0.962 to 1.026 and from 0.922 to 1.026, respectively.

The serial full suite took **1,045.10 s** and reported **2,930 tests**,
with **2,926 passes**, **2 failures** and **2 skips**. Both failures
were the expected national audit checks for the pending W286/W287
survey controls. The registry origin check counted 680 controls for
691 entries. The placement fixture check reported `Missing survey
controls for` the 11 new landmarks. No other test failed.

```powershell
node test/landmarks-norte/w286-timing.mjs --profile
node test/landmarks-norte/w286-timing.mjs --pairs=192
node test/landmarks-norte/w286-evidence.mjs
node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

### Round 3

The batch 24 on-deck screenshot HUD shows `40.96366, -8.17421`.
That projects about 80 m to the side of the surveyed alignment. The
on-deck fixture remains at `40.96432647, -8.17471999`, at 296.374 m
ASL and 1.7 m above the physical floor. Its pitch now looks down the
span and includes the grate ahead. Use the fixture's coordinates and
fly height together for the next exact capture.

The old deck had narrow upward-facing strips and no continuous
underside. The new 1.20 m floor uses metre-space UVs and a repeating
alpha-tested grate, with heavier steel fascia, cross-members, and
handrails. The fascia has outward-facing sides and a continuous
underside. Both sets of hangers join their respective catenary
segments. The named deck, grating and rigging meshes each compute
their geometry bounds and cover the full anchor-to-anchor range with
normal frustum culling. Their survey datum and walkable profile are
preserved. LOD now follows the viewing distance to the span at its
deck height. The far silhouettes use 3.2 m sections for the deck and
two main cables, beneath and around the physical geometry respectively.

The CPU raster includes v10 terrain and the mounted model's datum,
rotation, active LOD, face winding and near clipping. It measures
geometry coverage. It does not model texture opacity, atmosphere,
vegetation or the WebGL renderer.

| View, 1280 × 720 at 67° vertical FOV | Tier | Deck pixels | Rigging pixels | Concrete pixels |
|---|---|---:|---:|---:|
| Paiva boardwalk | Far | 1,740 | 2,799 | 667 |
| 200 m aerial | Middle | 2,412 | 4,115 | 3,292 |
| On the deck | Near | 77,327 | 63,511 | 1,114 |
| 1 km aerial | Far | 535 | 785 | 180 |

The boardwalk regression requires 400 deck pixels. The central far
silhouette averages 1.96 pixels per column at 1 km. The actual high
quality terrain selection keeps the owner tile mounted there. Both
floor ends sit within 1 mm of the surveyed anchor placements under the
engine's mount offset. All three tiers retain the shared tray joints
and pitch transition. The Arouca Geopark lists the real bridge as
516 m long and 175 m above the river. The model preserves the v10 rim
controls and the surveyed 23.4 m sag. [Arouca Geopark](https://aroucageopark.pt/experiencias/516-arouca/)

The funicular's upper stop ends 4.5 m downhill of the OSM line ends
on the mapped axis. It uses two narrow grade-following boarding
strips, a low end wall, railings and a continuous masonry incline.
The cars remain at opposite ends with cream wood panels, dark
burgundy roofs and darker running gear. The photographed upper
boarding area is open, with stone retaining walls and metal
railings. The original plaza eye position is now aimed at the
downslope stop. Vertices and sampled faces within 20 m of the stop
clear the 3 m height limit at every tier. The worst vertex is
2.951 m above local v10 ground. [Palickap's upper-station photograph](https://commons.wikimedia.org/wiki/File:Braga,_Bom_Jesus_do_Monte,_elevador_(1).jpg) · [Confraria photographs, April 2022](https://bomjesus.pt/wp-content/uploads/2022/04/Bom-Jesus-abril-2022.pdf#page=1)

The Arouca monastery's cloister roof now writes one indexed surface
and evaluates each clipped roof vertex once per build. Boundary
distances use squared comparisons. The roof outline, UV scale,
facade, granite pilasters, bell tower and open courts are preserved.
The survey generator and dam cameras are unchanged. The replacement
test still rebuilds a generic building row from the published row
even when that row already carries a claim.

| Model | Near triangles / draws | Middle | Far |
|---|---:|---:|---:|
| Bom Jesus funicular | 6,466 / 14 | 4,276 / 14 | 2,866 / 13 |
| Arouca 516 | 4,984 / 5 | 2,588 / 5 | 1,248 / 5 |
| Arouca monastery | 3,439 / 12 | 2,405 / 12 | 1,739 / 12 |

The monastery mount tile `0/0/-19/273` measured 38.161 → 40.125 ms
CPU (1.051, +1.964 ms) and 37.516 → 39.146 ms (1.043, +1.630 ms)
in two 192-pair samples. The pre-change 64-pair profile measured
36.828 → 41.297 ms (1.121). The geometry-only factory CPU means
fell from 2.137 / 1.465 / 0.855 ms to 1.219 / 0.730 / 0.551 ms.
The near factory's first-build wall mean fell from 4.027 to 2.049 ms.

In the additional 768-pair controls, the funicular tile measured
15.273 → 16.870 ms (1.105, +1.597 ms) and the bridge tile
3.419 → 4.880 ms (1.427, +1.461 ms). These controls exceed their
Round 2 limits in this checkout. The bridge's diagnostic profile
measured a 0.430 ms near factory CPU mean and a 0.256 ms wall
mean for the live hook. The matched payload time varied more than
the measured factory time across runs.

The Norte module passed **228/228 checks**, including three new
regressions for the upper stop, bridge bounds and bridge projection.
The single isolated `v7 waterfront terrain` run passed **7/7** in
**112.18 s**, with site wall ratios from 0.954 to 1.039.
The W286 survey generator's `--check` passed. The full and central
60 m bridge elevations and the funicular plan and elevation were
regenerated with the Round 3 geometry.

#### Integration requests

- Rebake v10 L2 cell `0/-3/25` for station building `824194596` and
  the funicular lines, `0/-2/17` for monastery relation `-2649872`,
  and `0/-1/17` for bridge footway `813680468`. Refresh the place
  index for the three names.
- Import `norteW286` into `survey-controls.mjs` as described above.
  The published tiles and national audit were left untouched here.
- Capture the exact corrected fly poses in `w286-cameras.json`
  after rebake. Verify the grate against the real forest and lighting.

## Wave 30 (W308)

### Diagnosis and placement

The original landmark is indexed to L0 `0/0/52/309`. Its 564.08 m reference is
within 2.1 cm of the decoded v10 terrain at the anchor. The authored height
profile was the main placement error. Its offset from the same v10 facets
varied in both directions. The original foot used the centre of OSM grass area
`894651854`, 14.4 m across the axis from the actual entry. The upper endpoint
used the lateral basin `894651801`, roughly 25 m to the side in the model frame
from the church entrance. The new route follows the mapped axial footways,
steps and walls, and ends at the adro edge of church building `894651857`.

| Old local station (X, Z), m | Old floor, m ASL | v10 terrain, m ASL | Old floor − terrain, m |
|---|---:|---:|---:|
| 11.06, 256.23 | 496.38 | 496.38 | 0.00 |
| 3, 210 | 506.38 | 512.92 | −6.54 |
| 0, 158 | 520.38 | 521.40 | −1.02 |
| 0, 103 | 535.38 | 534.95 | +0.43 |
| 0, 53 | 549.38 | 550.35 | −0.97 |
| 0, 0 | 565.28 | 564.10 | +1.18 |
| −0.5, −50 | 582.08 | 574.05 | +8.03 |
| −1, −104 | 593.08 | 588.06 | +5.02 |
| −1, −148 | 598.08 | 598.83 | −0.75 |
| −2, −186.25 | 602.58 | 602.67 | −0.09 |
| −26.4, −256.04 | 611.60 | 611.58 | +0.02 |

The W47 ground camera is 50.5 m off the stair axis at the lower end. The
municipal swimming-pool building `1030461700` stands to its right.
The nearby Feira footprint `895250826` and the two small uphill footprints
`980867048` and `980867049` are also outside the stairs. The decoded v10
building audit found no extrusion for the stair axis. A CPU replay of the
original eye camera with the two lower building meshes and terrain counts
7,573 pool-building pixels and zero Feira pixels at 320 × 180. The High
tile plan selects the L0 owner for all five W47 diagnostic poses. The replacement claims
and geometry of the twin-towered sanctuary are preserved, with identical
CPU mesh SHA-256 `dd06fafc65ca6e0553eaded1d652fa1c8475b59c80097d17caba960542f54af1`.

### Model and runtime clearance

`sets.js` holds 29 metric profile controls from the published v10 terrain and
local OSM ways. The 498.65 m plan extends from 498.10 to 610.62 m ASL.
Granite treads widen and narrow between the nine main terraces and the
approach courts. White balustrades, granite pinnacles and downhill-facing
azulejo panels mark the landings. The Pátio dos Reis has its basin, 18
figures and a 22 m obelisk. These are procedural interpretations. The
survey sources differ in whether the end courts count as landings. OSM
way `894651888` fixes the lower entry, `894651922` the over-road terrace,
`894652042`–`894652048` the central walls, and area `894651861` the Pátio
dos Reis basin. These are sample control heights.

| New local Z, m | Decoded v10, m ASL | Model floor, m ASL |
|---:|---:|---:|
| 219.80 | 509.937 | 510.08 |
| 77.27 | 543.053 | 543.20 |
| −40.24 | 572.719 | 572.86 |
| −118.25 | 593.158 | 593.30 |
| −186.25 (Pátio dos Reis) | 602.707 | 602.78 |
| −215.77 | 606.866 | 607.01 |

The existing Norte tile hook fits the live terrain and clears tree batches
in `0/0/51/308`, `0/0/52/308` and `0/0/52/309`. It restores the original
attributes on tile removal. Filtered tree colours retain their instance
indices. The v10 audit removed 69 of 4,847 Props tree instances from those
tiles and found zero Landscape tree candidates inside the same clearance.
The shoulder of the cut reaches a maximum depth of 3.544 m. The 29 station
centres are within 0.212 m of decoded terrain. On 1,518 tread probes, the
interior clearance over the live terrain was at least 0.187 m. The worst
endpoint intrusion in the tapered tie-ins was 0.218 m.
The same three L0 tiles from each of v5–v9 decode with the same 0.212 m
maximum station error. At full detail, sampled risers are 0.152–0.173 m
high and the treads are 0.406–1.594 m deep.

The LOD selection measures distance to the ascent to retain physical-size
treads near either end. The high-preset levels use the same material palette
and clearance footprint. The old high model submitted 19,720 triangles in
six draws. The new active levels measure as follows in the geometry adapter.

| Tier | Risers | Triangles | Draws |
|---|---:|---:|---:|
| Near | 686 | 25,612 | 12 |
| Middle | 343 | 13,604 | 10 |
| Far | 171 | 9,780 | 10 |

Paired High factory and disposal timings under shared host load used
192 calls per variant and view, with alternating batches of 24 after
warm-up. This probe uses the in-tree geometry adapter and excludes
terrain fitting, GPU work and shader compilation.

| First mounted view | CPU mean before → after, ms | CPU ratio | Wall median before → after, ms |
|---|---:|---:|---:|
| Aligned eye, near tier | 1.380 → 3.177 | 2.302 | 1.233 → 3.131 |
| Original W47 west, far tier | 1.141 → 1.219 | 1.068 | 1.201 → 1.105 |

```js
createLandmark(id, ctx, tier?) // THREE.Object3D; tier 0, 1 or 2 for the stairway
applyRemediosClearance(THREE, group, payload, releases) // void; adds tile restore callbacks
remediosClearsTree(zone, e, n, crownRadius = 0) // boolean; zone metres
remediosViewDistance(groundZ) // (dx, dy, dz) => distance in metres
remediosStepCounts(detail, tier = 0) // number[] in flight and landing order
```

### Camera and validation evidence

CPU raster measurements with decoded v10 terrain at 320 × 180, 67° vertical
FOV and High. The W47 replays take coordinates and angles from the camera
file and whole-metre ASL heights from the captures. The raster counts
geometry coverage with terrain occlusion.
Lighting, post-processing, foliage silhouettes and the integrated WebGL
capture are outside this measurement. The western W47 camera looks across
the back of the hill. Both revised flanks look across the ascent at 120 m
above their local terrain.

| Original W47 pose | Stair pixels at `62a321b` | Stair pixels after W308 |
|---|---:|---:|
| `lamego-stairs-air` | 51 | 115 |
| `remedios-stairs-air` | 201 | 989 |
| `remedios-side-w` | 7 | 12 |
| `remedios-side-e` | 36 | 92 |

Use fly mode, High, 21 June 2026 at 15:00, and the 30 s stream wait used
by the W47 set. The heights below are metres ASL and the angles radians.

| Replacement pose | Latitude | Longitude | H | Yaw | Pitch | Stair pixels |
|---|---:|---:|---:|---:|---:|---:|
| Remédios eye, aligned lower approach | 41.09423479 | −7.81189966 | 506.08 | 2.20000 | 0.13000 | 34,459 |
| Remédios west flank | 41.09630868 | −7.81691360 | 632.75 | −2.58293 | −0.15817 | 101 |
| Remédios east flank | 41.09002720 | −7.81092740 | 656.39 | 0.69797 | −0.21114 | 120 |

```powershell
node --test 'test/landmarks-norte/*.test.js'
node --test --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

- Norte module **234 passed, 0 failed, 0 skipped**, 23.27 s.
- First isolated waterfront run **7 passed**, 117.53 s, wall ratios
  0.948–1.031 and CPU ratios 0.952–1.031. The Ribeira candidate CPU
  batch p95 was 36.50 ms.
- Second isolated waterfront run **7 passed**, 122.66 s, wall ratios
  0.941–1.040 and CPU ratios 0.968–1.045. The Ribeira candidate CPU
  batch p95 was 36.50 ms. Both timings were taken under shared host load.
- Serial full suite **3,068 tests, 3,064 passed, 2 failed, 2 skipped**,
  1,937.66 s, including the Buildings benchmark. Both failures are the
  same out-of-scope test, `per-pass renderer counts track each light
  frustum and restore visible tile roots` in `test/engine/wave3.test.js:269`.
  The fixture passes a null material to `renderBufferDirect` and the
  depth wrapper reads its `map` at `client/engine/frame.js:178`. The two
  skips are for unavailable raw Copernicus TIFFs. The full-suite
  waterfront benchmark passed in 146.89 s. Its wall ratios were
  0.949–1.030, CPU ratios 0.959–1.042 and Ribeira candidate CPU batch
  p95 44.33 ms under load.

### Integration requests

- Use the aligned eye and flank poses for the next visual QA pass of
  `tools/qa/cameras/tour-w47.json`. The current west pose loses the lower
  flights behind the ridge. Confirm the full masonry outline and the
  retained tree avenue in the game renderer.
- The clearance is visual. Walking still uses the engine's terrain
  contact surface. The three v10 tiles continue to load directly and
  need no rebake. The stair profile was measured against v10.

### Sources

- Local OSM features-v4, zone 0 L2 cell `3/19`, and the three decoded
  v10 L0 tiles above. Map data © OpenStreetMap contributors, ODbL.
- [Turismo de Portugal, sanctuary, 686 steps and Pátio dos Reis](https://www.visitportugal.com/pt-pt/node/134774)
- [Património Cultural, Chafariz dos Remédios and Pátio dos Reis](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73818)
- [Instituto de História da Arte, construction and plan of the stairway](https://institutodehistoriadaarte.com/wp-content/uploads/2026/01/Tempos-e-Espacos-do-Barroco_eBook_2025.pdf#page=41)

### Enum requests

None.

## Wave 40 (W343)

### Survey and choice

At 3df974a, the High near-tier audit covered all 135 Norte records.
[Baseline CSV](../../../test/landmarks-norte/evidence/w343-before.csv)
contains the sorted measurements. Run `node test/landmarks-norte/w343-audit.mjs`
for the current ranking. The test-side API is
`audit(record, quality = 'high', tier = undefined) -> metrics`.
The shared audit rasterizer samples the occupied horizontal projection
of transformed triangles, including overhangs, with a minimum 0.75 m step.
The headless elevation adapter supplies faces for indexed primitives.

Score = 10 log2(1 + triangles / occupied m²) + 2 per material + 5 times
the fraction of unique part signatures + 2 per positive feature class.
A signature uses material and world-aligned extents rounded to 0.1 m.
The repeat column estimates generic repetition. The four feature counts
look for aperture-sized dark/iron/glass parts, thin horizontal trim,
tall narrow masses and sloping upper surfaces. These are geometric
proxies. Wide glazing may go uncounted, columns can resemble towers,
and curved decks can register as roofs. The score favours small objects
and penalises repeated bays, so inspect the architecture before selecting.

| Lowest scores | Score | Triangles/m² | Materials | Repeat % |
|---|---:|---:|---:|---:|
| ponte-do-freixo | 12.08 | 0.139 | 2 | 96 |
| barragem-do-alto-rabagao | 12.11 | 0.082 | 3 | 81 |
| barragem-do-alto-lindoso | 13.92 | 0.324 | 3 | 63 |
| ponte-do-infante | 14.54 | 0.299 | 2 | 85 |
| ponte-sao-joao | 14.8 | 0.382 | 2 | 97 |
| barragem-de-crestuma-lever | 15.76 | 0.235 | 4 | 86 |
| barragem-da-canicada | 16.47 | 0.335 | 3 | 54 |
| estadio-do-dragao | 16.48 | 0.067 | 4 | 69 |
| estadio-municipal-de-braga | 17.12 | 0.411 | 4 | 97 |
| barragem-do-carrapatelo | 17.6 | 0.217 | 4 | 85 |

Freixo, Infante and São João read primarily as deck and support
silhouettes across the river. The reservoir dams are predominantly
seen across water. Their low detail density is acceptable there.
Braga stadium already has the W236 survey treatment. I prioritised
seven visitor-facing sites among the lowest 23, including the two
stations where people approach the envelope at platform level.
Serralves museum and Penha remain candidates for closer views.

### Geometry and references

- [Dragão, Risco project](https://www.risco.org/pt/projectos/estadio-do-dragao)
  and [roof construction](https://www.visitportugal.com/pt-pt/NR/exeres/8F437E17-EEC7-4ED2-ACFF-12DABFAF21EF).
  The lower chords and triangulated steel webs follow the existing
  roof rise. Concourse beams and blue rails continue around the bowl.
- [São Bento, inventory and clock photographs](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=72342).
  Added pavilion clocks, stepped stone orders, fanlights and attic bays.
  Filled the gaps behind upper windows, oriented rear glazing toward the
  platforms and kept the five ground-level passages open.
- [Boa Nova, Siza project archive with drawings and photographs](https://www.cca.qc.ca/en/search/details/collection/object/473701).
  Glazed two angled ocean-facing elevations with timber sills, rafters,
  projecting tiled eaves and a capped white chimney.
- [Bom Sucesso, protected building inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=328007).
  Transverse concrete ribs meet the existing barrel vault, with two
  continuous projecting bands and glazed shop bays on the curved plan.
- [Bolhão, principal elevation and pediment](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=155837).
  Shopfronts, upper glazing, stone courses, shield and paired abstract
  figures. Retained both courtyard rings and the three entry portals.
- [Batalha, operator's architectural history](https://www.batalhacentrodecinema.pt/page/sobre/).
  A deeper canopy shelters paired glazed doors. The end bay has three
  original abstract relief figures beside the subdivided tall windows.
- [Pinhão, IP Património](https://www.ippatrimonio.pt/pt-pt/estacoes/estacao-do-pinhao).
  Distributed 24 procedural panels around the walls including the rear
  returns. Added recessed-looking doors, transoms and braced canopy
  supports. The dark joinery replaces the granite slot.

All plan controls are the existing OSM surveys in placements.js and
placements-wave4.js (© OpenStreetMap contributors, ODbL). Secondary
dimensions, panel distribution, figures and steel spacing are
interpretations. Opaque inset panes simulate depth. The work adds no
interiors or collision openings. The tile format, positions, surveyed
walls, roof heights and matching rules are unchanged.

### Runtime and measurements

`createLandmark(id, ctx, tier = undefined) -> THREE.Object3D` now accepts
0/1/2 for all seven sites. Normal game mounts use the existing streamed
LOD with shared materials, wetness and night uniforms, 10% hysteresis and
preset distance scaling. Standalone calls without streaming context
build all three tiers. `disposeLandmark(object) -> void` is unchanged.

High, headless Node 24.19.0. Counts are per visible tier. All seven fit
the 60,000-triangle package limit even with all tiers resident, using at
most four materials. Distances are from the placement anchor in metres.

| Site | Score before → after | Old tris | Near tris/draws | Middle tris/draws | Far tris/draws | Switch m |
|---|---:|---:|---:|---:|---:|---:|
| Dragão | 16.48 → 18.40 | 4056 | 16728/7 | 8280/6 | 2448/6 | 320, 720 |
| São Bento | 19.18 → 23.87 | 2566 | 6334/7 | 3886/7 | 2062/6 | 155, 460 |
| Boa Nova | 19.65 → 26.04 | 230 | 638/7 | 446/7 | 158/5 | 90, 245 |
| Bom Sucesso | 19.83 → 26.28 | 4948 | 12700/6 | 6196/6 | 2548/6 | 165, 420 |
| Bolhão | 20.98 → 29.26 | 4470 | 13998/11 | 8382/11 | 3350/9 | 155, 470 |
| Batalha | 19.05 → 30.44 | 212 | 1496/6 | 1256/6 | 212/5 | 100, 275 |
| Pinhão | 21.09 → 40.93 | 392 | 1976/7 | 1352/7 | 632/6 | 100, 275 |

### Validation

- `node --test --test-concurrency=1 "test/landmarks-norte/*.test.js"`
  passed 242/242 in 46.60 s, zero skips. W343 checks the actual transformed
  parts, plan vertices, hall slab, bounds, height, tier budgets, repeat
  builds and camera schema.
- `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w343.json`
  passed 7/7 against v10. Boa Nova intentionally looks inland from above
  water. The file gives exact fly poses, targets and bearings for High,
  21 June 2026 at 16:00, clear_nortada. No browser or GPU capture ran.
- Twice in sequence under shared host load, `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
  passed 7/7 in 122.10 s and 7/7 in 122.12 s. The W181 comparison
  benchmarks Ground, separate from rendering the landmarks.
  Ribeira paired wall/CPU ratios were 1.044/1.036 and 1.023/1.038,
  candidate CPU batch p95 41.50 and 39.00 ms/build.
- With NODE_OPTIONS=--max-old-space-size=4096, ran
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  once. 3,213 tests in 1,916.43 s, 3,208 passed, 3 failed, 2 skipped.
  Ground's Ribeira subtest and its parent failed together. Paired wall
  ratio 1.056 exceeded 1.055 with CPU ratio 1.074 above 1.02, candidate
  and reference CPU batch p95 both 39.00 ms/build. The third failure,
  Fátima in test/landmarks/w231-fidelity.test.js:82, passed 1/1 on an
  isolated rerun with --test-name-pattern="Fátima resolves". Its cause
  remains undetermined. No changes were made to either external module.

### Integration requests

Capture before/after with tools/qa/cameras/polish-w343.json and inspect
night lighting and LOD transitions. Verify the +0.2 ms p95 ANGLE High
limit at polish-estadio-do-dragao (most triangles) and polish-mercado-do-bolhao
(most draws). No rebake required.

### Enum requests

None.

### Round 2

The next six visitor-facing buildings in the lower part of the original
audit were selected at 5554ef9. These cover the two Serralves buildings,
the Penha sanctuary, the seafront slab at Matosinhos, the civic hall
inside Bragança's citadel and the iron market on the Infante square.
Specialist sites such as the tidal pools, cruise terminal, ship and
fortifications remain outside this building pass. No round-one geometry
or digest fixture changed.

#### Construction and references

- [Serralves museum visitor guide](https://www.serralves.pt/institucional-serralves/museu_5_visitar/)
  and [Álvaro Siza wing](https://www.serralves.pt/institucional-serralves/museu-ala-siza/).
  Large framed landscape openings, stepped heads and sills, upper light
  strips and sheltered glazed entrance. The walk has 12 piers supporting
  the canopy. Its footprint and the green-roofed wing each retain their
  own plan and elevation.
- [Irmandade da Penha](https://www.penhaguimaraes.com/pt/artigo/41).
  Moved the entrance from a projecting side bay to the actual inset
  between the two wings. Added paired doors, pale granite-coloured trim,
  tripartite windows, pilasters, four faces of louvred belfry openings
  and a seated cross. Pale trim uses the existing lioz palette slot.
- [Edifício Transparente, opening report](https://www.jpn.up.pt/2007/06/14/porto-edificio-transparente-abre-finalmente-ao-publico/)
  and [JPN exterior photograph](https://www.jpn.up.pt/2026/04/11/camara-do-porto-prepara-demolicao-parcial-do-edificio-transparente/).
  Retained the four existing glazed levels, with inset slab edges,
  mullions, seaward rails, shop fascias and transoms. Replaced the old
  unsupported full-width bars beyond the perimeter.
- [Casa de Serralves, foundation guide and photographs](https://www.serralves.pt/institucional-serralves/visitar-a-casa-de-serralves/).
  The salmon walls follow the actual returns. The upper volumes step
  around the east recess. Paired white bands, tall garden doors and
  fine divided lights replace a detached row across the bounding box.
- [Bragança municipality, Santa Maria inventory, p. 4](https://www.cm-braganca.pt/cmbraganca2020/uploads/writer_file/document/1293/Carateriza__o.pdf#page=4).
  Segmental arches, projecting imposts, paired corbels, string course,
  two low doors and the original perimeter-to-apex roof of the Domus.
- [Ferreira Borges, national heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74815).
  Three longitudinal iron naves on the surveyed granite base, with the
  gables towards the square. Glazed clerestories, shallow arches, stepped
  capitals, louvre bars, ridge posts and braced trusses use the original
  palette. The central nave retains its 15 m apex.

The shared storey builder in w343-recesses.js returns the edges of a
0.28 m recess to the surveyed wall plane. Each box penetrates the backing
by 12 mm. Frames sit deeper than the outer edge. Arch faces meet the
jamb and curved reveal. No detached frontage strips or external stair
approximations are retained. The surveyed rings, placement records, ground
reference, overall heights and tile data are unchanged. Plan data ©
OpenStreetMap contributors, ODbL. Profiles, subdivision counts and upper
setbacks are interpretations, not new surveys. Glazing is opaque and
door indications do not change navigation.

#### Measurements

The public entry point remains `createLandmark(id, ctx, tier = undefined)`.
All six support explicit tiers 0/1/2, streamed levels with the existing
quality scales and hysteresis, and `disposeLandmark(object)`. Far-first
mounts retain the complete material palette for night and wetness patches.
The table reports High geometry in Node 24, per visible tier. Before
values come from the original CSV. The largest aggregate is 19,110
triangles at Ferreira Borges, below the 60,000 package limit.

| Site | Score before → after | Old tris | Near tris/draws | Middle | Far | Switch m |
|---|---:|---:|---:|---:|---:|---:|
| Museu de Serralves | 20.68 → 23.10 | 3342 | 5450/5 | 4058/5 | 1418/4 | 170, 480 |
| Penha | 20.87 → 40.29 | 224 | 3468/5 | 2244/5 | 612/5 | 130, 370 |
| Edifício Transparente | 21.27 → 25.72 | 1892 | 3532/4 | 2416/4 | 1324/4 | 155, 415 |
| Casa de Serralves | 22.23 → 48.24 | 1046 | 8646/4 | 6402/4 | 2322/4 | 125, 345 |
| Domus Municipalis | 23.88 → 61.67 | 242 | 4821/5 | 2304/5 | 1860/5 | 95, 250 |
| Ferreira Borges | 25.36 → 43.95 | 1596 | 11410/7 | 4726/7 | 2974/7 | 135, 375 |

#### Validation

- `node --test --test-concurrency=1 "test/landmarks-norte/*.test.js"`
  passed 249/249 in 40.34 s with zero skips. The seven new tests compare
  transformed triangle digests from independent builds. They check height,
  characteristic parts, palette parity, decreasing triangle counts, draw
  limits and every original perimeter vertex. For each triangle, the
  projection tests endpoints, centroid and intervals split at polygon
  crossings within a single surveyed outline (0.1 mm tolerance). Oriented
  box clipping checks each instance reaches structural surfaces directly
  or through connected members. This checks geometric contact, not loads.
- `node tools/qa/pose-check.mjs test/landmarks-norte/w343-input.json --fix --out tools/qa/cameras/polish-w343-r2.json`
  passed 6/6 against v10 with zero displacement. The temporary input was
  removed. Recheck with `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w343-r2.json`.
  Fly at 15:00 on 21 June 2026, clear_nortada. The Transparente shot
  intentionally faces the coast from above water.
- Two isolated runs of `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
  passed 7/7 in 122.69 s and 7/7 in 128.86 s under shared load.
  Ribeira paired wall/CPU ratios were 1.021/1.045 and 1.050/1.056,
  with candidate CPU batch p95 33.83 and 41.67 ms/build.
- With NODE_OPTIONS=--max-old-space-size=4096, one run of
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  took 1,665.24 s. 3,298 tests, 3,294 passed, 2 failed and 2 skipped.
  The failures are the Ribeira subtest at test/ground/waterfront.test.js:407
  and its parent. The paired wall p50 ratio was 1.067 (limit 1.055),
  CPU ratio 1.056 (floor 1.02), CPU batch p95 41.67 ms/build against
  36.50 ms/build for a7d71b8. Ground runs separately from landmark
  creation. The timing difference remains unresolved.

#### Integration requests

Compare the six round-two cameras with 5554ef9. Check night materials,
LOD transitions and the +0.2 ms p95 ANGLE High limit at
`r2-mercado-ferreira-borges`, the busiest site. No browser was used,
so visual acceptance and GPU timing are pending. No rebake required.

#### Enum requests

None.

### Round 3

The working tree at cee7981 contained the round-two implementation as
local changes, including untracked files. This pass keeps that work and
depends on its recess builder, tests and streamed LOD registration.
Selection follows the baseline CSV. Six early buildings with large visible
elevations and identifiable profiles were prioritised. The mixed Gaia
quay and boat set, the fort and newer surveyed abbeys were left alone.

#### Architecture and sources

- [Serra do Pilar, national inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71225).
  The five exterior rings now each carry their own walls. The round
  church has an arched portal, pilasters, a balustrade pattern, layered
  dome, windowed lantern and cross. A smaller circular gallery sits on
  the long mapped wing instead of intersecting the church. The gallery
  is an interpretation within the available footprint, without an
  independently surveyed cloister void.
- [Casa de Mateus, foundation tour](https://www.casademateus.pt/paginas/visita-virtual-01/).
  The portico is seated on the recessed front. Its three arches,
  curved crowns, balconies and central stepped gable are framed by
  pinnacled pavilions. Four hipped ranges leave both courts clear.
  The external stair flights are omitted to keep the forecourt open.
- [Paço dos Duques, palace route](https://pacodosduques.gov.pt/monumentos/paco-dos-duques/roteiro/).
  A pointed doorway, narrow lower lights, mullioned upper bays,
  corbelled stone balconies, court arcades and four corner pavilions.
  The 39 collared brick chimneys rise from the roof deck, clear of the
  mapped recesses and the courtyard.
- [Coliseu, venue history and 1939 design](https://historia.coliseu.pt/05/index.html).
  The marquee bands, paired entrance handles and upper glazing follow
  the two street edges. Original vertical COLISEU block lettering on
  the tower returns and front replaces a plain sign panel.
- [Palácio do Raio, heritage record and facade photographs](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74588).
  The central portal and tall window are flanked by alternating
  curved crowns and fine iron balcony bars. A wall-local UV basis
  keeps the procedural blue tile courses horizontal. The existing
  clipped roof follows the irregular returns.
- [Sameiro, Turismo de Portugal](https://www.visitportugal.com/pt-pt/content/santuario-de-nossa-senhora-do-sameiro).
  The bell towers, louvres and pediment use the oblique entrance
  line between the two surveyed returns. The clerestory drum, dome,
  lantern, crosses and paired entrances retain the 40 m reference.

All ground outlines and local orientation controls use the existing
OSM placements (© OpenStreetMap contributors, ODbL). No registry,
height, tile or collision changes. Decorative counts, intermediate
heights, window placement and lettering are procedural approximations.
Openings are shaded recesses. The architecture is exterior only.

#### Runtime and measurements

The public API remains `createLandmark(id, ctx, tier = undefined)` and
`disposeLandmark(object)`. All six support explicit 0/1/2 or streamed
levels, shared wetness/night materials and the existing preset scale.
The wall helper follows interior rings in reverse orientation, and the
roof helper can emit the clipped cap alone. High headless measurements
use `audit(record, 'high', tier)` from test/landmarks-norte/w343-audit.mjs.
The largest total across three resident levels is 36,932 triangles at
the Paço, below the package limit of 60,000. Scores use the original
density heuristic. A higher score does not establish visual accuracy.

| Site | Score before → after | Old tris | Near tris/draws | Middle | Far | Switch m |
|---|---:|---:|---:|---:|---:|---:|
| Serra do Pilar | 25.66 → 45.80 | 2500 | 14544/7 | 7807/7 | 2697/6 | 170, 490 |
| Mateus | 26.52 → 53.39 | 2492 | 21446/6 | 10220/6 | 2312/6 | 145, 410 |
| Paço dos Duques | 27.03 → 44.04 | 4588 | 19798/6 | 11446/6 | 5688/6 | 190, 540 |
| Coliseu | 27.43 → 36.32 | 6744 | 15916/4 | 6532/4 | 2476/4 | 120, 330 |
| Raio | 27.60 → 50.92 | 1132 | 8592/6 | 5008/6 | 1144/6 | 115, 310 |
| Sameiro | 29.48 → 43.64 | 2278 | 9474/7 | 6030/7 | 4044/7 | 185, 515 |

#### Validation

- Node 24.19.0, `node --test --test-concurrency=1 "test/landmarks-norte/*.test.js"`
  passed 256/256 in 69.50 s with no skips. Round three adds seven tests.
  Every High tier checks original ring vertices, edges split at exterior
  and court boundaries, triangle centroids, height, palette, characteristic
  details and independent builds. Surface components are connected by
  shared vertices or triangle contact down to a base. Box instances must
  intersect the structure or an attached box. Tolerance is 0.1 mm.
  No digest fixtures changed.
- `node tools/qa/pose-check.mjs test/landmarks-norte/w343-r3-input.json --fix --out tools/qa/cameras/polish-w343-r3.json`
  moved the Coliseu camera 6 m away from an obstruction. The temporary
  input was removed. `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w343-r3.json`
  then passed 6/6 on v10. Fly, High, 21 June 2026 at 15:00, clear_nortada.
  Mateus is viewed across the pool.
- Two isolated runs of `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
  under shared load. Run one took 163.83 s, 5 passed and 2 failed
  (Ribeira and its parent). The paired wall ratio was 1.070 against
  1.055, CPU ratio 1.079 against 1.02, CPU batch p95 49.50 ms/build.
  Run two took 144.91 s and passed 7/7, ratios 1.027 and 1.013,
  CPU batch p95 41.67 ms/build. This measures Ground independently
  of these models. The source of timing variation is unresolved.
- With NODE_OPTIONS=--max-old-space-size=4096, one run of
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  took 2,094.19 s. 3,338 tests, 3,336 passed, zero failed, two skipped.
  The full-suite waterfront comparison passed in 135.34 s. Ribeira
  ratios 1.041 wall and 1.063 CPU, CPU batch p95 41.67 ms/build.

#### Integration requests

Capture the six round-three poses and inspect night lighting and LOD
changes. Check the +0.2 ms p95 ANGLE High limit at r3-palacio-de-mateus
(most near triangles), r3-serra-do-pilar and r3-sameiro (seven draws).
No browser was launched. Visual acceptance and GPU timing are pending.
No tile rebake is required.

#### Enum requests

None.

### Round 4

Six previously untouched buildings from the next part of the baseline
ranking, plus a separate correction to the round-three Pilar entrance.
Selection favours large street and square elevations on visitor routes.
Bridges, fortifications and the more recent Peneda model were excluded.
The working tree already contained rounds two and three. No registry,
placement, elevation, terrain, stair, lighting or public API changes.

#### Architecture and sources

- [São Gonçalo, national inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70623).
  Raised four-bay Varanda dos Reis with stylised figures, a stacked
  portal, belfry and domed crossing. Four roof ranges keep the court open.
- [Santa Clara, University of Porto](https://repositorio-aberto.up.pt/server/api/core/bitstreams/b428c9dd-543b-4378-9ece-e64addf480eb/content#page=163).
  Side entrance with a round arch, three niches, crenellated crest and
  pointed lights. Separate tiled hips follow the offsets in the plan.
- [Lapa, national inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=5961059).
  Pilaster divisions, two registers with tall upper windows, triangular
  pediment, twin belfries and corner pinnacles on the staggered returns.
- [Póvoa, Estoril Sol 2020 report, p. 26](https://www.estoril-solsgps.com/wp-content/uploads/2021/08/ESTORILSOL_RELATORIOCONTAS_2020-extracompactado.pdf#page=26).
  Accentuated central glazed entrance, paired uprights, upper arcade,
  gallery rails and stepped roof pavilions. The bays follow the curved
  end facets. The former projecting shelter is contained in the facade.
- [Remédios, Museum With No Frontiers](https://baroqueart.museumwnf.org/database_item.php?id=monument%3Bbar%3Bpt%3Bmon11%3B8%3Bpt).
  The divided central front retains both survey segments with a narrow
  centre seam. Scrolled crowns, balcony rails, stepped attic and two
  lantern profiles above the bell openings. W308 stairs are unchanged.
- [Moncorvo, Património Cultural](https://www.patrimoniocultural.gov.pt/patrimonio-cultural-material/igrejas-pt/).
  Three orders and niche rows below the central square tower, with
  paired bell arches and a flat crown with corner finials.
- [Serra do Pilar, Porto Renascentista](https://wikimedia.pt/PortoRenascentista/index.php/Mosteiro_da_Serra_do_Pilar).
  The account describes four Ionic columns on pedestals, an arched
  entrance and a niche crowned by a pediment and cross. Restored two
  engaged shafts per side with simplified capitals and entablature on
  the portal facet. The niche replaces the generic sash on that facet.
  The other windows, drum, lantern and gallery are unchanged.

Bay spacing and carved details are interpretations at game scale.
Recessed panels and engaged shafts keep the relief on its own wall.
The six new builders use streamed distance tiers. Middle drops fine
mouldings and bars. Far retains the principal masses and openings.

#### High geometry

Baseline score from the original CSV except Pilar (round three).
The audit area estimate changes with mesh bounds. Survey rings, including
the Amarante court, remain the authority for containment.

| Site | Score before → near | Near / middle / far triangles | Draws | Switches (m) |
| --- | --- | --- | --- | --- |
| São Gonçalo | 29.67 → 44.06 | 11952 / 7628 / 2834 | 7 / 7 / 6 | 160 / 460 |
| Santa Clara | 29.68 → 44.42 | 4458 / 3090 / 1122 | 6 / 6 / 6 | 115 / 340 |
| Lapa | 30.12 → 40.29 | 10984 / 6006 / 2208 | 7 / 7 / 7 | 170 / 490 |
| Casino | 30.15 → 40.12 | 20222 / 12008 / 6154 | 7 / 6 / 6 | 180 / 520 |
| Remédios | 30.69 → 52.03 | 8446 / 4804 / 2166 | 7 / 7 / 7 | 165 / 490 |
| Moncorvo | 31.21 → 44.78 | 8474 / 5134 / 2022 | 7 / 6 / 6 | 150 / 440 |
| Pilar | 45.80 → 46.39 | 15210 / 8015 / 2937 | 7 / 7 / 6 | 170 / 490 |

#### Validation

- `node --test --test-concurrency=1 "test/landmarks-norte/*.test.js"`
  passed 263/263 in 103.77 s. Extended the round-three tests with
  independent rebuilds, triangle containment, support contacts, survey
  vertices, height, palette and signature checks for the six new sites.
  Pilar now checks all four shafts and the pediment apex at each tier.
  Updated only the W308 sanctuary mesh digest.
- `node tools/qa/pose-check.mjs test/landmarks-norte/w343-r4-input.json --fix --out tools/qa/cameras/polish-w343-r4.json`
  moved Santa Clara 6 m. Removed the temporary input and rechecked the
  output with pose-check. All seven passed. The Amarante fly view is
  over water. Clear nortada, 21 June 2026 at 15:00.
- Two isolated runs of `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`.
  Run one took 237.76 s (3 passed, 4 failed including parent).
  Paired wall and CPU ratios crossed 1.055 and 1.02 at Ribeira
  (1.129 / 1.098), Cais do Sodre (1.058 / 1.079) and Aveiro
  (1.063 / 1.084). Run two took 221.40 s (5 passed, 2 failed
  including parent), with Ribeira at 1.075 / 1.089. This ground
  benchmark is separate from landmark rendering. Cause unresolved.
- One full run with NODE_OPTIONS=--max-old-space-size=4096 and
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  took 2215.43 s. 3378 tests, 3374 passed, 2 skipped and 2 failed.
  The waterfront comparison passed in 153.18 s (Ribeira 1.052 wall,
  1.075 CPU, 44.33 ms/build CPU batch p95). Failures were Pasture L1
  in test/props/island-fields.test.js and the Lisbon v8 replay in
  test/render/shadows.test.js (coreSite is not defined). Both passed
  in a focused serial rerun (Pasture L1 median 5.51 ms). No edits to
  those packages. The original failures remain unexplained.

#### Integration requests

Capture all seven poses in tools/qa/cameras/polish-w343-r4.json and
check the portal at Pilar, night lighting and tier transitions.
Verify the +0.2 ms p95 ANGLE High limit at r4-casino-da-povoa, the
heaviest near tier. No browser, visual comparison or frame timing
here. No tile rebake required.

#### Enum requests

None.

### Round 5

The next six unmodified civic and church fronts in the baseline ranking.
Prominent square and avenue views took priority over the ruined palace,
castle walls and bridges. Earlier rounds were already present in the
working tree, including local changes. No changes to placement data,
registries, public API, terrain, lights or previous models' geometry.

#### Architecture and sources

- [Porto City Hall, CEPESE, p. 6](https://www.cepese.pt/portal/pt/publicacoes/obras/os-pacos-do-concelho-do-porto/ler-em-pdf/%40%40download/file/Os%20Pa%C3%A7os%20do%20Concelho%20do%20Porto.pdf#page=6).
  Replaced the projecting front and steps with recessed ground arches,
  paired columns, balcony rails, moulded window heads and a dentil course.
  The tower has four clock faces, a paired upper arcade and stepped
  stone cap. The three roof ranges avoid both open light wells.
- [Santos Passos, Guimarães municipality](https://www.cm-guimaraes.pt/pages/1426?poi_id=305).
  The split frontage has two door leaves meeting at the survey seam,
  flanking entries, round windows, a curved crest and two tall pointed
  bell towers. The balcony and pilasters have their own wall returns.
- [Sé de Lamego, Cultura Portugal](https://culturaportugal.gov.pt/pt/conhecer/local/_drcnorte/se-de-lamego/)
  and [national inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71134).
  Three carved portals on the west-facing local +X runs with a rose
  above the centre door and a square right-hand tower. The open court
  retains its four arcade walls. The long southern edge is a wing.
- [Vila do Conde, national inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71207).
  Manueline portal with successive bevels, buttresses, upper light,
  gable cross and paired bell openings in the projecting left tower.
- [Viana do Castelo, Alto Minho](https://altominho.pt/pt/visitar/o-que-ver/igreja-matriz-de-viana-do-castelo/).
  Rose and pointed entrance aligned to the short angled centre facet,
  two square crenellated towers and tiled transept ranges.
- [Barcelos municipal inventory](https://www.cm-barcelos.pt/items/igreja-matriz/).
  Recessed archivolts, radial tracery and narrow pointed lights below
  the nave gable, with a single belfry on the south return.

Spacing, carving and roof profiles are approximations at game scale.
The clocks have fixed hands. New geometry lives in w343-squares.js,
sharing the existing recessed nave, column and belfry builders.
Streaming uses the original quality scaling. Middle drops fine bars
and most side surrounds at City Hall. Far simplifies mouldings, clock
ticks, tracery and hidden court elevations. Each tier uses four materials.

#### High geometry

| Site | Baseline score to near | Near / middle / far triangles | Draws | Switches (m) |
| --- | --- | --- | --- | --- |
| Porto City Hall | 31.81 → 52.04 | 28244 / 11816 / 5672 | 7 / 7 / 6 | 200 / 580 |
| Santos Passos | 31.85 → 52.97 | 9858 / 5702 / 2338 | 7 / 7 / 7 | 155 / 450 |
| Lamego | 31.90 → 38.70 | 13400 / 8846 / 3688 | 7 / 7 / 7 | 170 / 480 |
| Vila do Conde | 32.17 → 46.41 | 8164 / 4865 / 1876 | 7 / 7 / 7 | 145 / 420 |
| Viana do Castelo | 32.25 → 42.10 | 8654 / 5898 / 2486 | 7 / 7 / 7 | 145 / 420 |
| Barcelos | 33.07 → 44.38 | 6120 / 4022 / 1452 | 7 / 7 / 7 | 145 / 420 |

#### Validation

- `node --test --test-concurrency=1 "test/landmarks-norte/*.test.js"`
  passed 270/270 in 62.05 s. Extended w343-r3.test.js with six model
  cases and one camera set check. All three High tiers retain every
  survey vertex and height, keep triangles inside exterior and court
  boundaries, connect surface components and boxes to the structure,
  and reproduce the same geometry digest across independent builds.
  Includes specific checks for the four dials and three west doors.
  No digest fixture updates.
- `node tools/qa/pose-check.mjs test/landmarks-norte/w343-r5-input.json --fix --out tools/qa/cameras/polish-w343-r5.json`
  moved Lamego 5 m and Viana 11 m. Removed the temporary input.
  A second check on the output passed all six fly poses on v10.
  Clear nortada, 21 June 2026 at 15:00.
- Two isolated runs of `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
  both passed 7/7 in 142.96 s and 137.88 s.
- With NODE_OPTIONS=--max-old-space-size=4096, one run of
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  took 2519.84 s. 3412 tests, 3410 passed, zero failed, two skipped.

#### Integration requests

Capture the six poses in tools/qa/cameras/polish-w343-r5.json and
review their silhouettes, night appearance and distance transitions.
Check the +0.2 ms p95 ANGLE High limit at r5-camara-porto, the
heaviest near tier. No browser, visual comparison or frame timing
here. No tile rebake required.

#### Enum requests

None.

### Round 6

#### Corrections to round five

Checked and revised these first. Reuse the corresponding r5 poses to
compare the same views. All three keep the original plans and heights.

- [Viana do Castelo, Turismo de Portugal](https://www.visitportugal.com/pt-pt/content/se-catedral-de-viana-do-castelo)
  and [historical photograph, p. 24](https://cp.pt/info/documents/d/cp/boletim-78-1935?download=true#page=24).
  The previous model had merlons, but single tall openings dominated
  the narrow towers. The new granite stages are 5.45 m square instead
  of 4.91 m. Each carries short paired bell openings, a slit and 16
  broad merlons. The pointed portal is confined to the centre.
- [Vila do Conde, national inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71207).
  Replaced the pointed entrance with three individually sampled lobes
  after João de Castilho, flanking buttresses and a rectangular upper
  light. The left 1573 tower has plain square granite walls, a clock,
  two round-headed openings per face and a flat corniced top.
- [Barcelos municipality](https://www.cm-barcelos.pt/items/igreja-matriz/)
  and [e-cultura architectural description](https://www.e-cultura.pt/patrimonio_item/6627).
  Four arch bands with eight engaged shafts, narrow slits, larger rose
  with cusps and a central ring. One south belfry with round-headed
  openings and paired cornices. The rose pattern and low cap are
  interpretations at game scale.

#### Next six sites and references

Selected early, highly visible church, academic and theatre elevations
in audit order. Skipped fortifications, bridge and stair sets, the
already dense customs house and the small offshore chapel.
The working tree included earlier rounds as local changes.
No placements, heights, tile data, public API or lighting changed.

- [Senhor de Matosinhos, national inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73419).
  Three straight-headed doors on the stepped west wall, raised pilasters,
  broken central pediment and two domed corner belfries.
- [São Miguel do Castelo, e-cultura](https://www.e-cultura.pt/patrimonio_item/6676).
  Plain tympanum within a semicircular arch, slit lights, corbels and
  distinct pitched roofs over nave and chancel.
- [Grilos, e-cultura](https://www.e-cultura.pt/patrimonio_item/2452)
  and [Patrimónios](https://patrimonios.pt/igreja-dos-grilos-porto/).
  Three doors, paired shafts, two orders, upper niches and curved
  tower profiles. Pediments sit on the slanted survey runs.
- [Bonfim parish](https://jfbonfim.pt/2026/03/16/a-janela-da-stcp/)
  and [Visit Porto](https://visitporto.travel/pt-PT/poi/5cd04b45f979e000018e5a6c).
  Granite divisions on white wall panels, axial pediment, balcony
  and pointed octagonal caps. Retained the 29 m game height despite
  the published 42 m tower figure.
- [University of Porto](https://sigarra.up.pt/up/pt/web_base.gera_pagina?P_pagina=1006585).
  The north frontage on Praça de Gomes Teixeira has a highlighted
  entrance order and gable. Five pitched ranges avoid both light wells.
- [Theatro Circo](https://theatrocirco.com/sobre/o-theatro/),
  [exterior photographs](https://commons.wikimedia.org/wiki/Category:Exterior_of_Theatro_Circo)
  and [description of the colours](https://whotrips.wordpress.com/2022/10/26/theatro-circo-uma-das-mais-bonitas-salas-de-espetaculo-em-portugal/).
  Decoded v10 road centre lines place Avenida da Liberdade along local
  negative X. The tilted street wall carries the arched entrances, upper
  arcade and continuous balcony. Added a local rose render tint using
  the existing white material, contrasted with granite trim.

#### High geometry

The first three rows compare with round five. Other baselines are from
the original score CSV. Scores estimate density. Middle tiers simplify
bars, shafts and balustrades. Far keeps the main openings and roof
shapes. Three materials at São Miguel, four elsewhere.

| Site | Score before → near | Near / middle / far triangles | Draws | Switches (m) |
| --- | --- | --- | --- | --- |
| Viana | 42.10 → 44.58 | 8942 / 6442 / 2998 | 7 / 7 / 7 | 145 / 420 |
| Vila do Conde | 46.41 → 43.72 | 7680 / 4976 / 2084 | 7 / 7 / 7 | 145 / 420 |
| Barcelos | 44.38 → 47.89 | 6880 / 4576 / 1396 | 7 / 7 / 7 | 145 / 420 |
| Matosinhos | 33.42 → 46.39 | 10378 / 5886 / 2522 | 7 / 7 / 7 | 160 / 470 |
| São Miguel | 33.50 → 43.85 | 1732 / 754 / 368 | 4 / 4 / 4 | 85 / 250 |
| Grilos | 34.09 → 47.32 | 8118 / 5190 / 2374 | 7 / 7 / 6 | 160 / 460 |
| Bonfim | 34.20 → 46.38 | 8048 / 4592 / 2052 | 7 / 7 / 7 | 155 / 450 |
| Reitoria | 34.21 → 45.80 | 29738 / 7474 / 3354 | 7 / 6 / 6 | 185 / 510 |
| Theatro Circo | 34.64 → 41.39 | 10978 / 7438 / 1850 | 6 / 6 / 6 | 145 / 420 |

#### Validation

- Extended w343-r3.test.js with six sites and camera coverage. All
  nine have independent build comparisons, height, tier, material,
  survey vertex, triangle containment and structural contact checks.
  New regressions cover both sets of merlons, three portal peaks, the
  rose rim and the south bell openings. No digest fixtures changed.
- `node tools/qa/pose-check.mjs test/landmarks-norte/w343-r6-input.json --fix --out test/landmarks-norte/w343-r6-checked.json`.
  After resuming, increased Grilos viewing distance to about 35 m.
  Verified that only this pose changed, copied the checked result to
  `tools/qa/cameras/polish-w343-r6.json` and removed both temporary files.
  A second check passed all six output poses. Fly, clear nortada,
  21 June 2026 at 15:00.
- After resuming, `node --test --test-concurrency=1 "test/landmarks-norte/*.test.js"`
  passed 277/277 in 76.35 s, zero skipped.
- Two isolated runs of `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
  after resuming each passed 5/7, including a failure of the parent
  benchmark in each total. Run one took 173.54 s. Ribeira paired wall
  and CPU ratios were 1.059 and 1.037 against 1.055 and 1.02.
  Run two took 193.54 s. Cais do Sodre reached 1.064 and 1.042.
  This benchmark measures terrain separately from landmark rendering.
  The cause of the variation is unresolved.
- One complete post-resumption run with NODE_OPTIONS=--max-old-space-size=4096
  and `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  took 2475.83 s. 3466 tests, 3464 passed, zero failed, two skipped.
  The waterfront comparison passed during this run.

#### Integration requests

Compare the three corrected churches using the r5 poses and the six new
views using tools/qa/cameras/polish-w343-r6.json. Check tier changes,
night appearance and the +0.2 ms p95 ANGLE High limit at
r6-reitoria-universidade-porto (largest near mesh). No browser or
GPU frame timing here. No tile rebake required.

#### Enum requests

None.

### Round 7

Six previously untouched buildings from the original audit, prioritising
tourist routes, waterfront silhouettes and simple street elevations.
Skipped the larger existing dome, exchange and palace assemblies and
the multi-part wall sets. Earlier rounds were present as local changes.
No registry, placement, height, lighting, public API or tile edits.

#### Architecture and sources

- [Senhor da Pedra, chapel survey and stone assessment](https://spgeotecnia.pt/wp-content/uploads/2023/05/ESTUDO-DA-DETERIORAAO-DA-PEDRA-DA-CAPELA-DO-SENHOR-DA-PEDRA-E-PROPOSTA-DE-TRATAMENTO-_1.pdf#page=2).
  Six roof slopes meet beneath a cross. A granite plinth follows the
  mapped chapel. Steps and turned columns under the pediment stay on
  the separate porch ring. The previous oversized cylindrical apron
  has been removed. The coastal terrain remains unchanged.
- [Miranda do Douro, Cultura Portugal](https://www.culturaportugal.gov.pt/pt/conhecer/local/_drcnorte/concatedral-de-miranda-do-douro-antiga-se/)
  and [Porto Renascentista](https://wikimedia.pt/PortoRenascentista/index.php?title=S%C3%A9_de_Miranda_do_Douro).
  Square twin towers with paired openings and corner pinnacles flank
  a columned entrance, triangular pediment and rectangular upper light.
  Individual tiled ranges follow the main and subsidiary wings.
- [Santa Marinha, national inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74708).
  The portal and oval light span the two short west-facing survey runs.
  The two polygonal ends stop at the cornice. A single later bell tower
  sits on the right return. The central pediment carries a cross.
- [Carmo and Carmelitas, national inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=155835)
  and [Visit Porto](https://visitporto.travel/pt-PT/poi/5cd04b43f979e000013bee41).
  Separate the overlapping convent and house polygons along the common
  wall. Casa Escondida has its own two-leaf entrance and upper windows.
  The three western arches and blue cupola contrast with the Carmo
  balconies, scrolls and existing pictorial tile material on the flank.
- [Palácio dos Carrancas, national inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74508)
  and [Museu Nacional Soares dos Reis](https://museusoaresdosreis.gov.pt/palacio-dos-carrancas-renovado-com-apoio-do-prr/).
  The three-storey street range has paired arched entries, granite
  surrounds, pediments and balcony rails. Lower pitched galleries keep
  the surveyed courtyard open. The change in height between ranges is
  an approximation of the historic complex within its surveyed shell.
- [Lapela, Turismo de Portugal](https://fortalezasdefronteira.turismodeportugal.pt/pt-pt/node/27).
  The north-facing raised portal starts 6 m above the base and has a
  simplified armorial panel. Three registers of slit windows, corbels
  and a continuous granite parapet with 24 individually capped merlons.

#### High geometry

The audit score uses estimated mesh area. The original surveyed rings
remain the test boundary. All six use the existing streamed tiers and
quality scaling. Middle reduces bars, mouldings and curve resolution.
Far retains the main silhouettes, door openings and principal colours.
Four materials per tier except Lapela, which uses two.

| Site | Baseline score → near | Near / middle / far triangles | Draws | Switches (m) |
| --- | --- | --- | --- | --- |
| Senhor da Pedra | 34.39 → 56.10 | 1748 / 1428 / 832 | 6 / 6 / 6 | 90 / 260 |
| Miranda | 35.05 → 47.33 | 10582 / 6106 / 2638 | 7 / 6 / 6 | 165 / 470 |
| Santa Marinha | 35.76 → 44.75 | 5018 / 3318 / 1418 | 7 / 7 / 7 | 145 / 420 |
| Carmo and Carmelitas | 36.17 → 41.97 | 4280 / 2864 / 1896 | 7 / 7 / 7 | 170 / 485 |
| Carrancas | 37.14 → 42.55 | 13808 / 7848 / 2912 | 6 / 6 / 6 | 170 / 490 |
| Lapela | 37.65 → 53.71 | 2362 / 1602 / 830 | 4 / 4 / 4 | 135 / 420 |

#### Validation

- Extended w343-r3.test.js to check every mapped part and each original
  survey vertex. Each triangle must fit a single shell, including at the
  chapel porch and the house partition. All three High tiers check
  deterministic independent builds, structural contacts, height, material
  continuity and mesh budgets. Extra checks cover the house and Lapela
  entrances. No digest fixtures changed.
- `node tools/qa/pose-check.mjs test/landmarks-norte/w343-r7-input.json --fix --out tools/qa/cameras/polish-w343-r7.json`
  moved no cameras. Removed the temporary input. A second check on the
  output passed all six fly poses. Miramar and Lapela are over water.
  Clear nortada, 21 June 2026 at 15:00.
- `node --test --test-concurrency=1 "test/landmarks-norte/*.test.js"`
  passed 284/284 in 126.12 s, no skips.
- Two runs of `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
  each passed 5/7 with one timing failure and its parent. Run one
  took 285.87 s. Ribeira das Naus paired wall and CPU ratios were
  1.059 and 1.021 against 1.055 and 1.02. Run two took 282.30 s.
  Aveiro reached 1.096 and 1.034. This benchmark measures terrain
  independently of landmark rendering. Cause of variation unresolved.
- One full run with NODE_OPTIONS=--max-old-space-size=4096 and
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  took 5153.25 s. 3533 tests, 3523 passed, 8 failed and 2 skipped.
  Waterfront failed at Cais do Sodre (1.069 wall / 1.032 CPU) and
  its parent. Other failures were dense props (23.39 ms median),
  three QA fake browser startup cases, native v8 exposure replay
  (90 s timeout) and dense tile decode (47.793 ms p95).
- A focused serial rerun of the six non-waterfront failures passed
  only the QA pipe startup case. The hand-off and unresponsive fake
  browser assertions still failed. Exposure timed out again. Props
  median was 11.72 ms and decode p95 was 23.072 ms. These failures
  are outside Norte and remain unresolved. No thresholds changed.

#### Integration requests

Compare the six r7 views, especially the separate Carmo, house and
Carmelitas elevations and the chapel footing. Check night lighting,
distance transitions and the +0.2 ms p95 ANGLE High limit at
r7-palacio-dos-carrancas (largest near mesh). No browser was opened.
Visual confirmation and GPU timing are pending. No tile rebake needed.

#### Enum requests

None.

### Round 8

#### Capture follow-up

- Moved only the Matosinhos and São Miguel do Castelo eyes in
  polish-w343-r6.json and recomputed orientation to the original targets.
  Using decoded v10 tiles and transformed prop tree geometry, I checked
  cylinders padded horizontally by 0.5 m and sampled 30 positions along
  each sight line. The old eyes were inside by 3.23 and 2.09 m.
  The new eyes clear the envelopes by 3.84 and 3.11 m respectively,
  with sampled sight line margins of 3.38 and 2.84 m. These are geometric
  estimates. Both files passed pose-check again (6/6 each). Used
  `node tools/qa/pose-check.mjs <input> --fix --out <different file>`
  with separate temporary input and output for r6 and output directly
  to tools/qa/cameras/polish-w343-r8.json for r8. The six new views
  have minimum eye and sampled line margins of 4.39 and 2.05 m.
- Vila do Conde keeps the three-lobed front. Emphasised granite
  buttresses, carved portal shafts, relief and finials. Gave the square
  side tower narrow lights and eight bell profiles with yokes. Reduced
  the dial radius from 1.46 to 0.88 m. The [inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71207)
  distinguishes the Manueline portal from the later tower. See also
  [O Occidente, p. 68](https://hemerotecadigital.cm-lisboa.pt/OBRAS/Ocidente/1907/N1017/N1017_master/N1017.pdf#page=4)
  and the [historical study, p. 8](https://chi.guimaraes.pt/actas/1CHI/vol2/1chi-vol2-006.pdf#page=8)
  for the clock. The simpler tower reduces the audit score.

#### Aliados replay

The reported mismatch did not reproduce. The focused v10 High camera
test in test/life/walker-lod.test.js passed (7/7, 42.93 s). The existing
aliados-arch digest is still
`adfecc3ddc91c972ea886a5240e096fb529d3436c04a71479dfd840f82d12b0b`
(340 walkers, 11 near, 124550 triangles including shadows). A module
load trace with registerHooks during walkerReplayInput and walkerReplay
loaded zero client/landmarks/norte modules. The replay uses baked data.
No Porto model change could be identified as a cause.

After 40 s, none of the 340 submitted walker positions was inside the
round 4/5 Câmara, Lapa or Santa Clara surveys. Minimum distances to
their centres were 46.61, 510.22 and 584.87 m. The graph contained
6574 edges across 16 tiles and 14936 walking lane IDs (SHA-256 of
sorted IDs joined with "/" was
`bfa34e3829a519498aaf679675d6464e00c761cd4ba3243cc3a6544604957f14`).
No graph or tile edits, no evidence of a walkway lost to these meshes.
A separate CollisionWorld.overlaps probe (0.01 m radius, 0.15 to
1.6 m above the walker, excluding outlines) flagged 22 distant positions
against baked colliders, nearest 134.67 m from the eye. A second pass using exact
point-in-polygon and vertical intervals confirmed all 22 centres inside
non-synthetic building colliders (Life walkerFar only). None was in a
revised Porto footprint. Scene-wide pedestrian clearance fails this check. Left the walker golden and all other digest fixtures intact.

#### Next tier

Selected six previously untouched, low-scoring tourist landmarks with
large plain elevations or generic roof forms. High audit scores are a
detail proxy. Counts include instanced triangles in near/middle/far order.

| Site | Old to new | Triangles | Draws | Near materials | Switches (m) |
| --- | --- | --- | --- | --- | --- |
| Paço Arquiepiscopal de Braga | 37.24 to 46.17 | 28682/17222/6618 | 7/7/7 | 4 | 180/530 |
| Palácio da Brejoeira | 38.23 to 49.47 | 17042/10050/2386 | 6/6/6 | 4 | 170/490 |
| Santo Ildefonso | 38.66 to 55.77 | 7092/4296/2360 | 6/6/6 | 4 | 145/420 |
| Congregados | 38.95 to 47.21 | 4520/3132/1420 | 6/6/6 | 4 | 135/400 |
| Paço Episcopal do Porto | 39.32 to 46.59 | 16240/6432/1760 | 6/6/6 | 4 | 165/470 |
| Santa Luzia | 39.49 to 55.08 | 15738/10318/3124 | 6/6/6 | 3 | 180/520 |
| Vila do Conde (revision) | 43.72 to 42.21 | 6696/4560/3064 | 7/7/7 | 4 | 145/420 |

- [Braga inventory](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=73930)
  and [elevations](https://www.municipiosefreguesias.pt/ponto-de-interesse/1290/paco-arquiepiscopal-de-braga).
  Paired openings, battlements and a tower on the garden side, arcades
  on the Largo and balconies on the western range.
- [Brejoeira](https://palaciodabrejoeira.pt/pdb/attraction/palacio/)
  and [garden inventory](https://pdn-patrimonia.unicaen.fr/iejp/portugal/PTIEJP_Norte.xml/ead/PTIEJP_Norte_J134.pdf#page=6).
  Two ordered fronts on the L plan, three hipped pavilions and urns.
- [Santo Ildefonso, Porto city survey](https://acaosocial.cm-porto.pt/files/uploads/cms/Carta%20das%20Religi%C3%B5es_Porto_2025.pdf#page=55).
  Twin belfries, a crowned niche and three stylised blue tile fields.
- [Congregados](https://visitporto.travel/pt-PT/poi/5cd04b46f979e00001234b27)
  and [Ferreira-Alves, p. 146](https://www.cepese.pt/portal/pt/publicacoes/obras/os-franciscanos-no-mundo-portugues-ii-as-veneraveis-ordens-terceiras-de-sao-francisco/ler-em-pdf/%40%40download/file/Os%20Franciscanos%20no%20Mundo%20Portugu%C3%AAs%20II.%20As%20Vener%C3%A1veis%20Ordens%20Terceiras%20de%20S%C3%A3o%20Francisco.pdf#page=146).
  Round portal, stone lower order, tiled upper order, alternating
  crowns and pediments and a shrine.
- [Porto episcopal palace](https://www.e-cultura.pt/patrimonio_item/7207).
  Armorial portal, cut stone frames, balcony rails and four roof ranges.
- [Santa Luzia confraternity](https://confrariadesantaluzia.pt/templo/).
  Stepped dome on a windowed drum, three traceried roses and four
  smaller domed towers.

w343-orders-and-domes.js builds details against individual elevations.
Where a front spans several surveyed facets, the plinth retains the
survey and the wall above follows an inset chord. Middle and far tiers
shed small relief and repeated openings while retaining major masses.
No changes to placements, heights, plans or night lights.

#### Validation

Extended w343-r3.test.js for deterministic rebuilds, heights, surveyed
vertices, triangle containment (including both exterior rings in Braga),
contact checks, signature parts, budgets, bell supports and camera coverage.

- Norte serial package run passed 291/291 in 82.15 s.
- Isolated v7 waterfront terrain runs passed 7/7 in 193.07 s and
  4/7 in 234.40 s respectively. The second failed Ribeira das Naus
  (paired wall/CPU ratios 1.090/1.058), Cais do Sodre (1.065/1.037)
  and the parent test.
- One full serial run with NODE_OPTIONS=--max-old-space-size=4096 and
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  took 2957.14 s. Of 3584 tests, 3578 passed, 4 failed and 2 skipped.
  Ribeira (1.080/1.113) and its waterfront parent failed, as did
  island fields Pico L1 and the QA simulated exit-zero hand-off case.
  The latter two passed together in a focused serial rerun (2/2).
  No thresholds changed.

#### Integration requests

Compare the six r8 views, both corrected r6 eyes and the Vila do Conde
front. Check night lighting, transitions and the +0.2 ms p95 ANGLE High
limit at r8-paco-arquiepiscopal-braga (largest near mesh). No browser
or tile rebake. Captures and GPU measurements remain pending. Route
the 22 far-walker overlaps above to Life for separate investigation.

#### Enum requests

None.

### Round 9

Excluded the eight previous camera sets from the High audit and selected
six prominent street and hilltop buildings with sparse elevations. Lower
density scores for bridges, dams, earthworks and open sites reflect large
areas with little vertical frontage. The two northern city towers shared
the same generic shaft. The three churches had only 1506 to 3713 triangles
despite their prominent street fronts.

| Site | Old to new score | Near/middle/far triangles | Draws | Materials | High switches (m) |
| --- | --- | --- | --- | --- | --- |
| Castelo de Lamego | 36.35 to 56.05 | 3642/2518/782 | 5/5/5 | 3 | 125/380 |
| São Nicolau, Porto | 41.57 to 49.48 | 4300/2772/1436 | 6/6/6 | 4 | 110/340 |
| Torre da Porta Nova, Barcelos | 41.59 to 61.88 | 5476/3644/1212 | 4/4/4 | 2 | 120/375 |
| Torre de Menagem, Chaves | 41.69 to 63.18 | 6072/3940/1088 | 4/4/4 | 2 | 120/375 |
| Congregados, Braga | 43.07 to 58.42 | 10716/6616/3392 | 7/7/7 | 4 | 165/470 |
| Capela das Almas | 44.03 to 60.22 | 4050/2770/1330 | 6/6/6 | 4 | 100/320 |

#### Architectural references and implementation

- [Freguesia de Lamego](https://www.freguesiadelamego.pt/locais-de-interesse/monumentos/castelo-de-lamego)
  and [castle description](https://www.castelosdeportugal.pt/castelos/Castelos%28pre%29SECXII/lamego.html).
  Enlarged upper windows alongside slit lights, a castellated keep,
  an uncrenellated curtain around an open yard and a separate hipped guardhouse.
- [Municipal tower guide](https://www.cm-barcelos.pt/wp-content/uploads/2018/12/TorreMedieval.pdf)
  and [Barcelos](https://www.cm-barcelos.pt/items/torre-medieval-de-barcelos/).
  A single pointed upper opening, continuous corbels at the crown and
  a distinct western elevation with barred lights.
- [Turismo de Portugal, Chaves](https://fortalezasdefronteira.turismodeportugal.pt/pt-pt/node/33).
  Corner balcony courses over grouped corbels, slit openings at separate
  levels and a crenellated parapet. Relief sits inside the tower envelope.
- [São Nicolau](https://www.e-cultura.pt/patrimonio_item/6860).
  Paired orders flanking the doorway, triangular pediment with a stylised
  central shield, tiled field and stepped roof ranges.
- [Basilica guide](https://congregados.pt/visita-guiada/).
  The wide end faces Avenida Central. Twin clock belfries, paired niches
  with simplified stone figures, curved crowns and central cross. Light
  stone doubles as the side wall finish to stay within four materials.
- [Capela das Almas description](https://www.municipiosefreguesias.pt/ponto-de-interesse/6890/capela-das-almas).
  The belfry sits directly over the mapped return. Reused the pictorial
  tile material with metre-scaled coordinates on the nave and tower,
  framed panels on the flanks, moulded doorway and gabled front.

w343-towers.js uses recessed walls, with masonry supporting each panel,
arch or sill. A continuous plinth preserves the split frontage vertices
of both Porto churches. Distant variants retain major masses and drop
small bars, trim and alternate stone courses. All six use streamed
distance tiers. No survey, placement, night lighting or tile changes.

#### Validation

Extended w343-r3.test.js with deterministic rebuilds at all three tiers,
survey vertex and triangle containment, height, surface and instance
contact checks, signature details and camera coverage. Switched the
non-LOD control in norte.test.js to Café Majestic because Almas now
has three tiers. No digest fixtures changed.

Ran `node tools/qa/pose-check.mjs test/landmarks-norte/w343-r9-input.json --fix --out tools/qa/cameras/polish-w343-r9.json`.
The tool moved the Lamego and Almas eyes by 1 and 7 m. Removed the
temporary input after independently checking the output (6/6 clear).
Sampled the eye-to-target lines at 31 points using local v10 tree
instances and model bounds with 0.5 m horizontal padding. Minimum
estimated clearances were 3.98 m at the eye and 3.70 m along the line.
These geometric checks cannot establish rendered visibility.

- Serial Norte tests passed 298/298 in 263.86 s after shortening the
  São Nicolau nave roof to the survey and reducing Braga to four materials.
- The two isolated v7 waterfront terrain runs passed 5/7 in 338.03 s
  and 4/7 in 360.41 s. Ribeira failed twice (paired wall/CPU ratios
  1.089/1.075 and 1.243/1.082). Aveiro also failed the second time
  (1.091/1.024). Each failed run includes the parent test.
- One full run with NODE_OPTIONS=--max-old-space-size=4096 and
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  took 6791.21 s. Of 3658 tests, 3647 passed, 9 failed and 2 skipped.
  Ribeira (1.170/1.088) and its parent failed, along with two Funchal
  building buffer comparisons, two GLES PowerShell timeouts, Cabo Girão
  preparation (73.69 ms p95), simulated QA hand-off and dense tile
  decode (26.395 ms p95). A focused serial rerun of the seven cases
  outside waterfront passed 5/7. Cabo Girão (76.11 ms against 55 ms)
  and the QA exit-zero diagnostic still failed. No thresholds changed.

#### Integration requests

Compare the six r9 views and night lighting, including the bell openings,
merlons and street-facing tiled panels. Check tier changes and measure
the +0.2 ms p95 ANGLE High limit at r9-congregados-braga, the largest
near model. Browser captures and GPU timings are pending. No rebake needed.

#### Enum requests

None.

### Round 10

Round 9 already had six cameras and its own coverage test. Preserved
both and used the next suffix for this separate set. Among the remaining
audit entries, prioritised high-visibility Porto street fronts, station,
church and coastal fort. The lower-density Gaia set includes off-building
boats and the Barcelos ruins include line surveys. Several large low-score
sites already have bespoke geometry. Small shop fronts scored relatively
high for density despite using the same generic building.

| Site | Old to new score | High triangles near/middle/far | Draws per tier | Materials | High switches (m) |
| --- | --- | --- | --- | --- | --- |
| Castelo do Queijo | 28.00 to 36.82 | 4904/3458/2290 | 5 | 3 | 155/440 |
| Teatro Nacional São João | 40.25 to 48.78 | 14736/8058/2070 | 7 | 4 | 150/425 |
| Campanhã | 42.48 to 57.54 | 26182/15826/8866 | 7 | 4 | 160/470 |
| Café Majestic | 46.44 to 57.05 | 3464/2366/466 | 7 | 4 | 85/240 |
| Pérola do Bolhão | 50.25 to 70.68 | 3422/2678/462 | 6 | 4 | 75/220 |
| Cedofeita | 50.82 to 58.29 | 5182/3328/2540 | 5 | 3 | 105/305 |

#### References and geometry

- [Associação de Professores de História](https://aph.pt/wp-content/uploads/O-Castelo-do-Queijo.pdf)
  and [EXEA](https://www.museuexea.org/fortificacoes/forte-de-sao-francisco-xavier-do-queijo).
  Round-headed gate with a shield and crown, low parapets, a hipped
  courtyard building and four polygonal sentry boxes on the terrace.
- [Theatre front photograph](https://www.tnsj.pt/ficheiros/artigos/relatorio-e-contas-3-trimestre-2014674f82312645c.pdf#page=1)
  and [architectural description](https://www.e-cultura.pt/patrimonio_item/7620).
  Four engaged shafts frame three tall arched windows above pedimented
  doors. Balcony rails, dentils and stylised masks enrich the near tier.
- [Campanhã survey](https://www.municipiosefreguesias.pt/ponto-de-interesse/27962/estacao-ferroviaria-de-campanha).
  Five connected ranges on the plinth, lower connecting wings, framed
  round-headed openings and the clock above PORTO / CAMPANHÃ / PORTO.
  The overlapping waiting room outline remains in the right wing base.
- [Majestic history](https://www.cafemajestic.com/pt/Majestic-Cafe/Historia.aspx).
  Pale marble surround with curved trim, paired relief figures,
  divided glazing, name board and upper balconies.
- [Visit Porto](https://visitporto.travel/pt-PT/poi/5cd04b42f979e000013a9c01)
  and [Associação dos Comerciantes do Porto](https://acporto.pt/a-perola-do-bolhao/).
  Tiled shop front with two framed figure panels, light lettering,
  transom and three upper bays. Tile scenes and letters are stylised.
- [Cedofeita survey, p. 347](https://purl.pt/13789/1/sa-105570-v_PDF/sa-105570-v_PDF_X-C/sa-105570-v_0000_1_tX-C.pdf#page=347).
  Three concentric archivolts in a rectangular frame, upper slit,
  buttressed nave and a double bell opening at the northwest corner.

w343-porto.js uses recessed wall faces, per-edge bases and a continuous
survey plinth below split elevations. The middle tier reduces trim and
arch segments. Far tiers omit sign strokes and small repeated details.
All six models use streamed tiers. No survey, light, tile or digest changes.

#### Validation

Extended w343-r3.test.js to check the six models for deterministic tier
rebuilds, triangle containment, support contacts, perimeter vertices,
height, budgets and distinctive features. Avenida dos Aliados replaces
the newly tiered Majestic as the non-LOD control in norte.test.js.

Used `node tools/qa/pose-check.mjs test/landmarks-norte/w343-r10-input.json --fix --out test/landmarks-norte/w343-r10-checked.json`
and copied the checked file to tools/qa/cameras/polish-w343-r10.json.
Removed the temporary files. The two shop cameras moved by 4 and 3 m.
A further check against local v10 tree models caught a crown at Cedofeita.
Moved that view to the opposite side and rechecked all six poses (6/6).
At 31 samples along each sight line, using transformed tree bounds with
0.5 m horizontal padding, minimum estimated margins were 1.66 m at
the eye and 1.61 m along the line. Rendered visibility is still pending.

- The initial package run could not load w264 and w274 while the Sul
  dependency w345-parishes.js was absent. Once available, the serial
  Norte run passed 305/305 in 231.98 s.
- Isolated v7 waterfront terrain passed 7/7 in 261.50 s and 4/7 in
  215.96 s. The second run failed Ribeira (paired wall/CPU ratios
  1.152/1.058), Cais do Sodre (1.096/1.071) and the parent test.
- One full run with NODE_OPTIONS=--max-old-space-size=4096 and
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  took 4473.67 s. Of 3728 tests, 3722 passed, 4 failed and 2 skipped.
  Ribeira (1.099/1.109) and the waterfront parent failed alongside
  Guimarães eave courses and Cabo Girão preparation (65.51 ms p95).
  Both non-waterfront cases passed in a focused serial rerun (2/2,
  Cabo Girão 39.79 ms p95). No threshold changes.

#### Integration requests

Compare all six r10 views, especially the two signs at street level,
the Cedofeita bell openings and the Campanhã wings. Check night lighting,
distance transitions and the +0.2 ms p95 ANGLE High limit at
r10-estacao-de-campanha (largest near mesh). Browser captures and GPU
timing are pending. No tile rebake needed.

#### Enum requests

None.

### Round 11

The requested r9 filename and section already belong to a tested set.
Kept both intact and used r11 for the six new views and this section.
Excluded all ten earlier selections. Prioritised skyline landmarks and
large unarticulated elevations among the remaining buildings. Small
footprints such as the lighthouse score highly for triangle density
even when the silhouette is a single cylinder.

| Site | Old to new score | High triangles near/middle/far | Draws per tier | Materials | High switches (m) |
| --- | --- | --- | --- | --- | --- |
| Castelo de Bragança | 32.77 to 34.99 | 6172/5648/4548 | 4 | 2 | 195/570 |
| Mosteiro de Grijó | 41.11 to 48.08 | 19794/14406/7266 | 7 | 4 | 175/510 |
| Casa do Infante | 41.38 to 51.85 | 19252/14896/3424 | 6 | 4 | 145/430 |
| Torre do Relógio de Caminha | 53.23 to 68.19 | 2318/1834/1010 | 7 | 4 | 135/410 |
| Capela de São Frutuoso | 54.69 to 58.78 | 3030/2502/1974 | 4 | 3 | 110/340 |
| Farol de Leça | 55.8 to 73.63 | 2536/2304/1136 | 7 | 4 | 180/600 |

#### References and distance treatment

- [Turismo de Portugal, Bragança](https://fortalezasdefronteira.turismodeportugal.pt/pt-pt/node/36).
  Four cylindrical sentry boxes stand over the shoulders of the keep.
  The stepped parapet, merlons, dark cross slits and pointed openings
  survive at distance. Retained all five voids including the small
  opening through the keep itself.
- [Cultura Portugal, Grijó](https://culturaportugal.gov.pt/pt/conhecer/local/_drcnorte/mosteiro-de-sao-salvador-de-grijo)
  and [University of Porto survey, p. 123](https://repositorio-aberto.up.pt/server/api/core/bitstreams/b428c9dd-543b-4378-9ece-e64addf480eb/content#page=123).
  Set the belfry back on the left return. Three deep-toned arches,
  the central light and two niches lead up to a clock interrupting
  the pediment. Separate tiled ranges leave the cloister open.
- [University of Porto, Casa do Infante](https://sigarra.up.pt/feup/en/pub_geral.show_file?pi_doc_id=102988#page=111)
  and [Infopédia](https://www.infopedia.pt/artigos/%24casa-do-infante-%28porto%29).
  Kept the court and differentiated the two tower masses in height.
  Four registers, fourteen upper bays, a large central portal and
  stone belts break up the long pale customs frontage.
- [Caminha national inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70681).
  An open passage aligned to the surveyed centreline, a large dial,
  light relief against granite, crenellations and a visible bell
  beneath a pyramidal cap. The rear balcony faces the opposite street.
- [Património Cultural, São Frutuoso](https://www.patrimoniocultural.gov.pt/patrimonio-cultural-material/capelas-pt/).
  Red roof planes follow the cruciform arms. Alternating angular
  and round blind arches cast relief around the raised crossing.
- [Leça lighthouse description](https://www.municipiosefreguesias.pt/ponto-de-interesse/18766/farol-de-leca)
  and [exterior photograph](https://www.vizta.pt/xms/files/Flowertowers/Brochura_Camellia_2022-10/Digital_PT_Spreads_2_VIZTA.pdf#page=28).
  The pale shaft steps out below a dark deck. The red lantern housing,
  glazed band and gallery rail keep a distinct outline at distance.

w343-profiles.js reuses recessed survey walls and streamed tiers.
Middle and far tiers retain the principal colours, rooflines and dark
openings while reducing rail subdivisions, trim and curve segments.
The forms are architectural approximations within the existing surveys.
No changes to heights, placements, lighting, tiles or digest fixtures.

#### Validation

Extended w343-r3.test.js for deterministic rebuilds, complete surveyed
perimeters, triangle containment, support contacts, feature counts,
height, budgets and six complete poses. Caminha's line is tested for
a clear passage 2.8 m wide and 2.8 m high at all tiers, separately
from its polygon.

Ran `node tools/qa/pose-check.mjs test/landmarks-norte/w343-r11-input.json --fix --out tools/qa/cameras/polish-w343-r11.json`
and checked the output independently. All six final poses passed without
adjustment. The first Casa do Infante proposal was occluded. Tested six
alternatives to keep a 63 m view. Leça is intentionally viewed from
over water. Eye and target h are absolute altitudes. Horizontal ranges
are 52 to 111 m. A 61-sample line check against transformed local v10
tree bounds padded by 0.5 m gave minimum estimated eye and line margins
of 8.54 and 6.66 m. Temporary pose files removed.

- Serial Norte tests passed 312/312 in 131.34 s.
- Isolated v7 waterfront terrain passed 2/7 in 176.87 s and 3/7 in
  312.52 s. Ribeira das Naus and Cais do Sodre failed both runs.
  Ribeira and Gaia also failed the first and Aveiro the second.
  Both totals include the failed parent.
- One full run with NODE_OPTIONS=--max-old-space-size=4096 and
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  took 7304.82 s. Of 3777 tests, 3761 passed, 14 failed and 2 skipped.
  Waterfront failed at Ribeira, Ribeira das Naus, Cais do Sodre,
  Gaia and the parent. Other failures were three GLES PowerShell
  timeouts, Cabo Girão preparation (270.47 ms p95), Belém lamp
  selection, three QA simulated startup cases and dense tile decode
  (46.280 ms p95). All nine non-waterfront failures persisted in
  a focused serial rerun. No limits or external modules changed.

#### Integration requests

Compare the six r11 views and night lighting, including Caminha's
passage and Bragança's corner silhouettes. Check tier changes and
measure the +0.2 ms p95 ANGLE High limit at r11-mosteiro-de-grijo,
the largest near mesh. Browser captures and GPU timing are pending.
No tile rebake needed.

#### Enum requests

None.

### Round 12

The r9 camera set and Round 9 notes already exist and have dedicated
tests. Preserved them and used r12 for the six new views. Excluded
all eleven earlier sets. Prioritised the low-density cruise terminal
and five heavily visited complexes where generic wings, church towers
and repeated openings obscured the overall form at 50 to 200 m.

| Site | High score before / after | Triangles near/middle/far | Draws per tier | Materials | High switches (m) |
| --- | --- | --- | --- | --- | --- |
| Leixões | 21.30 / 19.94 | 2782/2036/1388 | 3 | 3 | 225/660 |
| Hospital de Santo António | 38.24 / 35.48 | 23098/19530/10946 | 7 | 4 | 195/530 |
| São Francisco, Guimarães | 38.69 / 37.64 | 13354/6518/4026 | 6 | 4 | 145/440 |
| Corpus Christi | 39.33 / 41.86 | 14116/7060/4016 | 6 | 4 | 140/410 |
| Salzedas | 40.01 / 42.42 | 21900/10560/6324 | 6 | 4 | 165/480 |
| Trindade | 40.78 / 41.69 | 20524/10548/6740 | 7 | 4 | 170/520 |

The proxy score decreased at three sites. It rewards triangle density
and the fraction of unique parts. The terminal now uses three continuous
surface batches, while the hospital and São Francisco use fewer near
triangles than before. The score cannot measure skyline recognition,
the depth of the portico or the correctness of a tower position.
These remain visual review items.

#### Architectural sources and implementation

- [APDL project description](https://cruzeiros.apdl.pt/edificio/projeto/).
  At Leixões, folded white edges shadow two recessed glass ribbons.
  A high curved roof turns down to an offset glazed well. The exterior
  ramp has a closed underside and seven inset supports. The west landing
  meets the main wall along the five shared survey vertices. The height
  profile reaches the existing 40 m limit at the sampled crest.
- [University of Porto architectural study, p. 296](https://ler.letras.up.pt/uploads/ficheiros/16622.pdf#page=296).
  The hospital's raised central order has six free-standing shafts
  seated between a continuous arcade podium and the entablature.
  The recessed backing, light pediment, paired raised pavilions and
  four-part orders at the ends remain legible across the long front.
- [São Francisco, Guimarães](https://www.infopedia.pt/artigos/%24convento-de-s.-francisco-%28guimaraes%29).
  Replaced the generic left tower with a tall prismatic spire on the
  right. The pointed portal, buttresses, plain oculus and triangular
  gable follow the oblique church elevation. Roof ranges respect both courts.
- [Área Metropolitana do Porto](https://pin.amp.pt/recurso/189)
  and [classification record](https://diariodarepublica.pt/dr/detalhe/portaria/632-2012-3281994).
  At Corpus Christi the faceted octagonal chapel rises above the lower
  rendered wings. A granite entrance and curved crown face the river.
- [Rota de Cister](https://rotadecister.pt/mosteiro-de-santa-maria-salzedas/)
  and [heritage photograph, p. 52](https://biblioteca.patrimoniocultural.gov.pt/Catalogo/winlibimg.aspx?doc=32867&img=8087#page=52).
  Salzedas keeps the unfinished side towers low, with a larger central
  opening among three portals. Tiled ranges surround the open cloister.
- [Ordem da Trindade](https://ordemtrindade.pt/museu/),
  [national inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=22426850)
  and [e-cultura](https://www.e-cultura.pt/patrimonio_item/6464).
  The two-storey front has three round entrances, three upper windows
  and a central square clock tower with bell openings on all faces.
  Separate hospital roofs follow the transept and the dome sits on its
  surveyed drum.

These are stylised reconstructions. Middle and far tiers retain the
primary masses, openings and colour breaks, reducing frames, mullions,
railings and arch segmentation. Original surveys, heights, lights,
placement data and digest fixtures remain unchanged.

#### Validation

Extended w343-r3.test.js with deterministic tier rebuilds, contact,
triangle containment, perimeter, height, budget and feature checks.
The Leixões connectivity check starts only from the tall terminal
and follows actual contacts through the ramp to all piers. The hospital
test locates each of the six shafts at every distance.

Ran `node tools/qa/pose-check.mjs test/landmarks-norte/w343-r12-input.json --fix --out test/landmarks-norte/w343-r12-checked.json`.
Copied the checked result to tools/qa/cameras/polish-w343-r12.json,
rechecked it independently (6/6 clear) and removed the temporary files.
The tool moved the Corpus Christi eye by 23 m. Leixões is intentionally
over water. All h values are absolute altitudes. Horizontal ranges
are 68 to 164 m. Sampling 81 points along each sight line against
local v10 tree bounds with 0.5 m padding gave minimum estimated
margins of 16.88 m at the eye and 6.92 m along the line. No tree
instances were found in the sampled Leixões tiles.

The final `node --test --test-concurrency=1 "test/landmarks-norte/*.test.js"`
run passed 319/319 in 285.27 s. No skipped tests. The round-specific
architect override excluded the global suite and the waterfront and
dense benchmarks.

#### Integration requests

Compare the six r12 views, in particular the three lower audit scores,
and inspect tier transitions and night lighting. Measure the +0.2 ms
p95 ANGLE High limit at r12-hospital-de-santo-antonio (largest near
mesh). Browser captures and GPU timings are pending. No tile rebake
needed.

#### Enum requests

None.

### Round 13

Round 9 already has its own notes, camera file and coverage test. Following
rounds 10 to 12, this pass uses r13 and preserves all earlier views.
Excluded the first twelve selections. Prioritised the low-density coast
and river landmarks, the Vila do Conde skyline and two rural churches
where the older generic shells obscured the defining plan or roofline.

| Site | High score before / after | Triangles near/middle/far | Draws per tier | Materials | High switches (m) |
| --- | --- | --- | --- | --- | --- |
| Piscina das Marés | 21.00 / 24.85 | 2448/2004/1320 | 6 | 3 | 120/365 |
| Alfândega do Porto | 33.99 / 30.56 | 17988/14016/9072 | 7 | 4 | 220/590 |
| Forte de São João da Foz | 40.22 / 30.34 | 10512/6660/4760 | 5 | 3 | 180/520 |
| Santa Clara, Vila do Conde | 44.51 / 39.69 | 14664/11044/6620 | 7 | 4 | 185/525 |
| Rendufe | 45.86 / 42.46 | 15460/8028/4868 | 6 | 4 | 165/480 |
| Castro de Avelãs | 59.82 / 62.43 | 7483/6027/4307 | 8 | 4 | 110/325 |

The audit rewards triangle density and shape variety. Four scores fell.
Review these in the captures, especially the fort with its open church
and long granite curtain. Repeated window bays and large unbroken walls
carry the architectural rhythm even where they lower the score.

#### References and interpretation

- [Álvaro Siza's project account](https://scalae.net/obras-y-proyectos/mares).
  The low changing pavilion has deep shadow strips, a dark continuous
  roof, concrete piers and clerestory glazing. The two water planes
  follow their own rings, with stepped concrete edges and near joints.
  The dark material approximates the timber and roof finish.
- [AMTC](https://www.amtc.pt/4677) and [customs archive, p. 43](https://info-aduaneiro.portaldasfinancas.gov.pt/pt/publicacoes_formularios/publicacoes_aduaneiras/revista/Documents/68_total_2.pdf#page=43).
  Three tall river doors sit below three round-headed lights and a
  pale pediment. Five bays flank each side. The two lower wings have
  separate tiled roofs around the indentations in the plan.
- [Porto municipality, Foz Velha, p. 123](https://www.cm-porto.pt/files/uploads/cms/1.1%20-%20R01%20-%20Relat%C3%B3rio%20de%20Diagn%C3%B3stico%20e%20Estrat%C3%A9gia%20Territorial.pdf#page=123)
  and [photographs of the former church](https://www.oportoencanta.com/2022/10/a-fortaleza-de-sao-joao-batista-da-foz.html).
  The curtain returns around the gatehouse. Its classical front sits
  just behind the mapped threshold. Capped sentry boxes, the tiled
  palace and the roofless polygonal church break up the silhouette.
- [Santa Clara inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71210).
  The west gable has a single traceried rose between two buttresses.
  The door is lateral. A taller pale convent front with stone bands
  and a central pediment contrasts with the granite church.
- [Rendufe parish](https://freguesiaderendufe.pt/portfolio/mosteiro-rendufe/).
  Twin belfries flank the raised nave at the end of the church axis.
  The longer monastic wing has lower arcades and upper windows.
- [Património Islâmico](https://patrimonioislamico.ulusofona.pt/detalhe.php?id=248).
  Three brick apses have curved tiled roofs. The upper blind arches
  on the central apse are staggered over the two aligned registers.
  A narrower optional bay limit accommodates the short flanking facets.

These are stylised reconstructions. The middle and far tiers retain
the large masses, openings and colour breaks while simplifying frames,
joints, finials and curved profiles. No placement, height, lighting
configuration or digest fixture changes.

#### Validation

Extended w343-r3.test.js with six feature checks, deterministic rebuilds
at each distance, surface and instance contacts, triangle containment,
survey vertices, height, tier costs and camera coverage. Excluded the
leisure boundary and open convent grounds as support polygons. The two
pools, pavilion and both Santa Clara buildings retain independent tests.

Ran `node tools/qa/pose-check.mjs test/landmarks-norte/w343-r13-e.json --fix --out test/landmarks-norte/w343-r13-f.json`.
Copied the checked result to tools/qa/cameras/polish-w343-r13.json,
rechecked it independently (6/6 clear) and removed the temporary files.
All heights are absolute. Horizontal ranges are 55.15 to 186.45 m.
The coastal, customs and Santa Clara views intentionally cross water.
Raised and retargeted Santa Clara to clear an obstruction. Raised the
Castro de Avelãs eye by 5 m for foliage clearance. Sampling 81 points
per ray against local v10 tree bounds with 0.5 m padding gave minimum
estimated margins of 6.48 m at the eye and 3.84 m on the sight line.

`node --test --test-concurrency=1 "test/landmarks-norte/*.test.js"`
passed 326/326 in 118.80 s with no skips. The final camera test also
passed separately after adjusting clearance. The architect override
excluded the global suite and the waterfront and dense benchmarks.

#### Integration requests

Compare the six r13 views, tier changes and night lighting. Measure the
+0.2 ms p95 ANGLE High limit at r13-alfandega-do-porto, the largest
near mesh. Browser captures and GPU timings are pending. No tile rebake
needed.

#### Enum requests

None.

### Round 14

The existing Round 9 notes and tested camera set remain intact. This
pass follows the r10 to r13 convention. Excluded all thirteen earlier
camera sets and prioritised older buildings on the waterfront, in
historic centres and on castle routes. Bridge alignments, landscaped
grounds and more recent replacement models were outside this selection.

| Site | High score before / after | Triangles near/middle/far | Draws near/middle/far | Materials | High switches (m) |
| --- | --- | --- | --- | --- | --- |
| Santiago da Barra | 21.18 / 31.53 | 10898/6172/2948 | 6/6/6 | 3 | 185/515 |
| Caves de Gaia | 25.54 / 31.79 | 4486/3826/3306 | 8/8/8 | 4 | 175/530 |
| Mogadouro | 32.94 / 36.99 | 956/812/696 | 4/4/4 | 2 | 125/365 |
| Lindoso | 36.33 / 41.83 | 5280/4818/4138 | 5/5/5 | 3 | 155/450 |
| Arco da Porta Nova | 59.63 / 74.39 | 2428/1792/1116 | 6/6/6 | 3 | 105/310 |
| Farolim de Felgueiras | 59.94 / 74.50 | 1424/1166/922 | 8/7/7 | 4 | 105/320 |

The last two had fewer than 700 triangles each. Their small plans
inflate the density score despite their prominence along pedestrian
routes. Scores are geometry diagnostics. Visual comparison is pending.

#### References and interpretation

- [Geoparque Litoral de Viana do Castelo](https://www.geoparquelitoralviana.pt/explorar/forte-de-santiago-da-barra/)
  and [Torre da Roqueta study](https://lm.redeescolardeciencia.pt/wp-content/uploads/2020/08/CV45_NET_pg-101-a-121.pdf#page=11).
  A stone cordon follows the sloping outer wall. The Roqueta has a
  terrace with two capped sentry boxes, a shield in relief, raised
  mouldings and a paired opening. Coarser spans retain the mapped turns.
- [Gaiurb, urban regeneration strategy, p. 41](https://www.gaiurb.pt/gaiurb/uploads/writer_file/document/492/anexo_2___estrategia_de_regeneracao_urbana_de_vila_nova_de_gaia__erug___2013_2014.pdf#page=41).
  Folded each triangulated warehouse plan along its own longitudinal
  ridge. Sparse vents and a single framed door per shed face the quay.
  The skewed shared walls and individual eave heights are retained.
  Rabelos and their positions are unchanged.
- [Cultura Portugal](https://culturaportugal.gov.pt/pt/conhecer/local/_drcnorte/castelo-de-mogadouro/)
  and [Fortalezas Multimédia](https://www.fortalezasmultimidia.ufsc.br/impressao.php?ct=fortaleza&id_fortaleza=1161).
  Mogadouro keeps its ruined crown, with two raised segmental doors,
  narrow openings and a stone band. The separate clock tower lies
  outside the mapped keep and curtain walls.
- [Alto Minho](https://www.altominho.pt/pt/visitar/o-que-ver/castelo-de-lindoso/)
  and [architectural description](https://www.municipiosefreguesias.pt/ponto-de-interesse/454/castelo-do-lindoso).
  The mapped inner wall now follows its masonry polygon. The existing
  courtyard structures retain separate plans. Truncated pyramidal
  merlons surround a low hipped roof above the elevated keep entrance.
- [Braga city guide](https://www.cm-braga.pt/archive/doc/Roteiro_Turistico_Juvenil.pdf#page=3)
  and [gate photograph](https://commons.wikimedia.org/wiki/File%3AArco_da_Porta_Nova_-_Braga_-_Portugal_%287977964975%29.jpg).
  A through arch with a continuous stone surround separates two distinct
  elevations. Four pilasters, pinnacles and a shield face west. Two
  pilasters, vases and a niche face east. The broken pediment and
  simplified crest remain visible at distance.
- [Visit Porto](https://visitporto.travel/pt-PT/poi/5cd04b51f979e000019b65b2).
  A stepped hexagonal granite shaft supports the red gallery, lantern
  frames and cap. The small white annex is outside the point model's
  existing footprint and was omitted.

#### Validation

Extended w343-r3.test.js with deterministic rebuilds, contact checks,
per-site signatures, nondegenerate faces, per-triangle containment,
tier budgets and camera checks. The gate test also keeps the passage
clear. A first pass found an unserved narrow gable in Gaia. Each of the
ten sheds now has its own door test. Boats have separate bounds and
are excluded from the masonry contact check.

The tests use survey rings where present. For linear features they
use the original wall widths and joins, and the previous 8.8 by
3.45 m envelope for the Braga gate. The Felgueiras point retains the
3.05 m hexagon. Tests pin previous local mesh peaks, including 16.74 m
in Gaia and 12.99 m in Lindoso where registry heights differ from the
original model tops. No registry, placement, lighting or digest changes.

Ran `node tools/qa/pose-check.mjs test/landmarks-norte/w343-r14-d.json --fix --out test/landmarks-norte/w343-r14-e.json`.
Copied the result to tools/qa/cameras/polish-w343-r14.json, rechecked it
independently (6/6 clear) and removed the temporary files. The tool
shifted the Lindoso eye 17 m. The six horizontal distances range from
55.15 to 133.46 m. All heights are absolute, including the Felgueiras
datum. Santiago, Gaia and Felgueiras intentionally look in from water.
Sampling 81 points on each ray against local v10 tree bounds with 0.5 m
padding gave estimated minimum margins of 9.82 m at the eye and 2.16 m
on the sight line.

`node --test --test-concurrency=1 "test/landmarks-norte/*.test.js"`
passed 333/333 in 163.20 s without skips. A separate mesh inspection
confirmed decreasing triangle counts and at most eight draws per tier
at Low, Medium and Ultra as well as High. The architect override
excluded the global suite and the waterfront and dense benchmarks.

#### Integration requests

Compare the six r14 views and inspect tier changes and night lighting.
Measure the +0.2 ms p95 ANGLE High limit at r14-forte-santiago-da-barra
(largest near mesh) and check the busy Gaia riverside. Browser captures
and GPU timings are pending. No tile rebake needed.

#### Enum requests

None.

### Round 15

Round 9 has a dedicated file and coverage test, so this pass preserves
them and follows the r10 to r14 naming convention. Excluded the previous
fourteen sets. Prioritised long plain walls, the low-detail palace ruin
seen from the bridge and the Porto skyline. The density score ranks the
granaries higher because they are small. Their dozens of repeated
rectangular outlines made the two sites particularly visible candidates
for improvements to the individual roofs, bases and supports.

| Site | High score before / after | Triangles near/middle/far | Draws near/middle/far | Materials | High switches (m) |
| --- | --- | --- | --- | --- | --- |
| Fortaleza de Valença | 19.41 / 17.23 | 32078/19026/9850 | 3/3/3 | 2 | 225/650 |
| Muralhas Fernandinas | 31.60 / 37.69 | 10696/8184/4680 | 2/2/1 | 2 | 175/540 |
| Paço dos Condes de Barcelos | 32.66 / 50.57 | 3661/2343/1181 | 4/4/4 | 2 | 140/430 |
| Pavilhão Rosa Mota | 35.15 / 35.84 | 24793/13177/9697 | 7/7/7 | 4 | 190/555 |
| Espigueiros de Lindoso | 68.84 / 70.57 | 37482/28938/21090 | 2/2/2 | 2 | 120/335 |
| Espigueiros do Soajo | 70.09 / 72.97 | 14250/11106/8322 | 2/2/2 | 2 | 105/290 |

#### References and interpretation

- [Fortificações da Praça de Valença](https://www.e-cultura.pt/patrimonio_item/188).
  Added a projecting stone cordon, interrupted parapets and a selection
  of capped sentry boxes on the broad surveyed walk. These placements
  interpret the bastion geometry. The survey does not locate all 34
  boxes. Combining collinear spans on regular slopes reduced the near
  mesh from 69,948 triangles in the first draft to 32,078. Review the
  lower audit score against the silhouette and material breaks.
- [Visit Porto](https://visitporto.travel/pt-PT/poi/5cd04b4ef979e00001fe4826).
  The wall now rises at the square returns of the Guindais section.
  The stone courses and openings reinforce the taller sections. Merlons
  follow the actual sloping surface at both ends.
- [Visit Portugal](https://www.visitportugal.com/pt-pt/content/paco-dos-duques-museu-arqueologico-de-barcelos)
  and [architectural description](https://www.municipiosefreguesias.pt/ponto-de-interesse/2295/paco-dos-condes-de-barcelos).
  Preserved the open ruin and its three masonry returns. An angular
  portal, paired lintelled windows, high chimney and broken wall tops
  distinguish it from the surrounding retaining walls.
- [Museu Digital da Universidade do Porto](https://museudigital.pt/pt/roteiros/7),
  [arena renovation brochure](https://www.portocvb.com/uploads/brochures/604/1740427250.Brochura%20Super%20Bock%20Arena%20-%20Pavilh%C3%A3o%20Rosa%20Mota%20%28002%29.pdf#page=6)
  and [facade description](https://www.municipiosefreguesias.pt/ponto-de-interesse/24834/pavilhao-dos-desportos-rosa-mota).
  Replaced the ellipsoid and separate dots with a spherical cap.
  Glazing shares panel edges with the bronze material representing
  copper. High uses 768 lights near, 288 at middle distance and 192
  far away. The exact distribution is stylised. Recessed glass sits
  between concrete piers. The chapel, stage and water features use
  their own outlines, independently of the wider park boundary.
- [Lindoso heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73301)
  and [Visit Portugal, Soajo](https://www.visitportugal.com/pt-pt/NR/exeres/46D46BBC-510B-4F93-B59D-2DB1E5980704).
  Interpolated each four-sided plan to carry stone piers and caps,
  upright slabs with vertical ventilation gaps, gable ends and two
  ridge crosses. Soajo retains its terrain correction and darker doors.
  The survey provides 53 Lindoso and 21 Soajo plans. The reference
  describes 24 in Soajo. No extra buildings were invented.

#### Validation

Extended w343-r3.test.js with deterministic tier rebuilds, triangle
containment, nondegenerate faces, contact and feature checks. The wall
tests use the original widths on each survey segment. The palace test
also uses its three original return footprints. Each granary is checked
separately down to its own feet. All six sets retain their previous
local peak at every High tier. Placements, lighting configuration,
registry dimensions and digest fixtures remain unchanged.

Ran `node tools/qa/pose-check.mjs test/landmarks-norte/w343-r15-e.json --fix --out test/landmarks-norte/w343-r15-f.json`.
Adjusted the Guindais and granary views during preparation. The final
six needed no automatic displacement. Copied the checked result to
tools/qa/cameras/polish-w343-r15.json, rechecked it independently
(6/6 clear) and removed the temporary files. Heights are absolute and
horizontal distances range from 64.39 to 137.31 m. The Barcelos eye
is intentionally over the Cávado. Sampling 81 points on each ray
against local v10 tree bounds with 0.5 m padding gave minimum estimated
margins of 35.82 m at the eye and 3.69 m on the line of sight.

`node --test --test-concurrency=1 "test/landmarks-norte/*.test.js"`
passed 340/340 in 258.63 s with no skips. The architect override
excluded the global suite and the waterfront and dense benchmarks.

#### Integration requests

Compare the six r15 views, especially Valença and the arena glazing,
and inspect tier changes. Measure the +0.2 ms p95 ANGLE High limit at
Lindoso (largest near mesh) and the Porto arena. Browser captures and
GPU timing are pending. No tile rebake needed.

#### Enum requests

None.

### Round 16

Kept the Round 9 camera file and its coverage test intact, following
the r10 to r15 convention. Excluded the previous fifteen sets. Selected
five older single-tier Wave 4 sites and the low-density Arouca monastery.
She Changes scores well for repeated geometry but its net and supporting
silhouette are particularly visible at the seafront. The garden and
aqueduct score lower in the near-tier audit. The audit
measures density, so these two changes need a visual comparison.

| Site | High score before / after | Triangles near/middle/far | Draws near/middle/far | Materials | High switches (m) |
| --- | --- | --- | --- | --- | --- |
| Gil Eannes | 22.52 / 41.15 | 7048/4696/3388 | 7/7/7 | 4 | 155/440 |
| Mosteiro de Arouca | 26.50 / 35.25 | 17748/10988/5725 | 8/8/8 | 5 | 145/410 |
| Jardim de Santa Bárbara | 43.72 / 41.56 | 4536/2556/1662 | 4/4/4 | 4 | 115/340 |
| Aqueduto de Santa Clara | 45.05 / 41.82 | 52904/34508/24440 | 1/1/1 | 1 | 190/545 |
| Funicular dos Guindais | 46.01 / 46.51 | 5920/4522/2904 | 8/8/8 | 4 | 155/425 |
| She Changes | 70.00 / 74.54 | 33040/11656/4600 | 3/3/3 | 3 | 170/490 |

#### References and modelling decisions

- [Fundação Gil Eannes](https://fundacaogileannes.pt/Imgs/content/page_44/planodeatividades2024.pdf#page=1).
  Stepped white decks, dark hull band, bridge glazing, portholes, red
  crosses, rigging and lifeboats supported by deckhouse cradles.
- [Arouca inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=155628)
  and [photographs](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70519).
  Set the lintelled portal, scrolls and upper light into the long straight
  north wall. Repeated pilasters and a raised nave frame the single
  granite tower. Four lintel-supported bell reliefs replace the detached
  central bell. Retained the existing convent roofs.
- [Santa Bárbara inventory](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=23606336).
  Sixteen geometric flower beds with clipped green borders, topiary,
  intersecting paths and a stepped fountain on the surveyed basin.
- [Santa Clara inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71209)
  and [arcade](https://www.allaboutportugal.pt/pt/vila-do-conde/monumentos/aqueduto-de-vila-do-conde-aqueduto-de-santa-clara).
  Modelled the curved soffits and the projecting courses and imposts
  in the last 670 m. The piers step in to keep the outer lip on the
  original 1.22 m strip. Preserved 940 bays and the 15 m apse cutoff.
- [Mobt Porto](https://www.mobtporto.pt/transporte-publico/funicular-dos-guindais).
  Two glazed cars on the passing tracks, terminal shelters and a dark
  arched tunnel mouth on the existing stepped profile.
- [Janet Echelman](https://www.echelman.com/project/she-changes).
  Two asymmetric red and white nets meet the same tilted hoop.
  Stays run directly to hoop vertices from the three striped masts.
  The mesh is a static approximation with fewer strands at distance.

#### Validation

Extended w343-r3.test.js with deterministic rebuilds, triangle containment,
nondegenerate faces, peak heights, descending triangle counts, draw limits
and site-specific features at all three High tiers. Five sites have
surface and support checks. The long aqueduct uses per-segment strip
containment (0.25 mm float32 allowance at 4.3 km), arcade and apse
checks instead of the component contact traversal. No changes to
placement data, registry dimensions or digest fixtures.

Ran `node tools/qa/pose-check.mjs test/landmarks-norte/w343-r16-h.json --fix --out test/landmarks-norte/w343-r16-i.json`.
Copied the result to tools/qa/cameras/polish-w343-r16.json, rechecked
it independently (6/6 clear, no automatic displacement) and removed
the temporary files. Absolute eye altitudes, 52.95 to 105.59 m horizontal
range. The She Changes eye is over water. Raised the aqueduct view and
moved the Guindais eye to avoid a tree missed by pose-check. Sampling
81 points per sight line against local v10 tree bounds with 0.5 m padding
gave estimated minimum clearances of 22.27 m at the eye and 1.78 m
along the ray.

`node --test --test-concurrency=1 "test/landmarks-norte/*.test.js"`
passed 347/347 in 236.54 s with no skips. The architect override
excluded the global suite and the waterfront and dense benchmarks.

#### Integration requests

Compare the six r16 views and tier transitions, especially the garden
and aqueduct. Measure the +0.2 ms p95 ANGLE High limit at the aqueduct
(largest near mesh) and She Changes. Browser captures and GPU timing
are pending. No tile rebake needed.

#### Enum requests

None.

### Round 17

The architect's three corrections and the first four W341 sites fill
this pass. The previous Round 9 coverage stays in place. The seven new
views are in tools/qa/cameras/polish-w343-r17.json.

| Site | High score | Triangles near/middle/far | Draws per tier | Materials | High switches (m) |
| --- | --- | --- | --- | --- | --- |
| Piscina das Marés | 24.48 | 2946/2448/1530 | 6 | 3 | 120/365 |
| Farolim de Felgueiras | 77.09 | 1424/1166/922 | 7 | 4 | 105/320 |
| Caves de Gaia | 32.04 | 4604/3944/3424 | 8 | 4 | 175/530 |
| São Bento da Porta Aberta | 47.64 | 4582/3578/2466 | 6 | 4 | 140/430 |
| Montalegre | 44.31 | 5930/5234/4286 | 5 | 3 | 165/490 |
| São Torcato | 50.57 | 18362/14130/8962 | 6 | 4 | 180/550 |
| Museu do Côa | 21.89 | 3640/1252/352 | 4 | 3 | 175/520 |

#### Capture corrections

- [UBI architectural study and aerial view](https://ubibliorum.ubi.pt/bitstream/10400.6/13738/1/9793_21657.pdf#page=41).
  Retained both separate water surfaces on ways 446746774 and 1392193215
  and the long low pavilion on 599868145. Replaced parts of the continuous
  coping with fractured dark rock along the water and in the gap between
  the two basins. Only the rock can use the wider leisure boundary
  101311936. Each cluster starts below grade. Its outline is interpretive.
- [Visit Porto](https://visitporto.travel/pt-PT/poi/5cd04b51f979e000019b65b2)
  and [Autoridade Marítima Nacional](https://www.amn.pt/Media/Paginas/DetalheNoticia.aspx?nid=4002).
  Kept the 10 m hexagonal beacon on node 1675107645 at the head of
  breakwater 446589339. Reduced shaft radius from 2.56 to 2.02 m,
  brightened the masonry, narrowed the red lantern and gallery, and
  seated the 3 m radius granite base down through sea level. The 2 m
  datum and top elevation stay fixed. The rest of the breakwater is
  outside the registered beacon footprint and has no new geometry here.
- [University of Porto study of the lodges](https://ler.letras.up.pt/uploads/ficheiros/6737.pdf#page=11).
  Lowered the eaves 0.95 m while keeping each ridge at its former
  elevation. Whitewashed all ten fronts and added a dark rake to each
  gable, including the river-distance tier. No confirmed public lettering
  on the ten exact survey ways, so no names or logos were added.

#### Dedicated models

All four primary names, IDs and Wikidata keys agree with W341 and local
features-v4. The vertex means in the brief locate the buildings.
w343-plans.js uses projected polygon centroids, millimetre-rounded
local rings, v10 anchor heights and perimeter terrain samples spaced
at most 1 m apart with a 0.5 m foundation allowance. Geometry from
[OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
under ODbL. The four models support explicit tiers and streamed LOD.

- [São Bento sanctuary](https://www.sbento.pt/pt/hp/basilica/)
  and [front elevation photograph](https://revistas.pucsp.br/index.php/rever/article/download/67372/47266/234788#page=3).
  Three arched entries, stone front, upper openings, one centred bell
  tower, finials and a cross. The 26 m peak is a proportional estimate
  against the 13.11 m front. No measured tower height was found.
- [Turismo de Portugal](https://fortalezasdefronteira.turismodeportugal.pt/pt-pt/node/31).
  Open court and four separately surveyed towers inside the curtain.
  The 27 m keep height agrees with OSM 809916464. Pentagonal merlons
  and high corbels distinguish it from the lower towers. Secondary
  heights approximate the local v10 tower heights.
- [Structural study](https://5cidade.wordpress.com/wp-content/uploads/2008/04/reabilitacao-de-construcoes-antigas-_-casos-praticos.pdf#page=5)
  and [Arquivo Municipal Alfredo Pimenta](https://www.amap.pt/p/basilica-de-sao-torcato-projetos-de-1954-e-1959).
  Twin approximately 50 m spires, paired belfry openings, rose with
  a 2.2 m inner light, arcaded gallery and raised nave.
- [Côa Parque](https://arte-coa.pt/museu/),
  [project height](https://www.dn.pt/arquivo/diario-de-noticias/museu-do-coa%3A-a-grande-pedra-entre-uma-paisagem-intocada.html)
  and [Douro World Heritage](https://douroworldheritage.com/historia-e-arqueologia/parque-coa/).
  Used the published 9 m design height above the central datum. The
  long west end runs into the slope. The angular ramp cut stays open,
  with a glazed entrance at its end, slit windows facing the valley
  and mineral-coloured concrete with shallow relief.

#### Validation

The module tests compare all eight mapped rings with features-v4,
check every tier for triangle containment, support, height, features,
draw limits and deterministic reconstruction, and check the distant
versions of all three corrections. No digest fixtures changed.
The four decoded L0 tiles contained eight matching building IDs, all
with empty landmark keys. In memory, indexLandmarkRegistries and
matchLandmark resolved all eight to the intended four records.

Ran `node tools/qa/pose-check.mjs test/landmarks-norte/w343-r17-a.json --fix --out test/landmarks-norte/w343-r17-d.json`.
Gaia moved 32 m for visibility. Copied the checked poses to the r17 file,
removed temporary files and rechecked the final set (7/7 clear).
Absolute altitudes, 54.7 to 127 m horizontal distances except Gaia
at 303.7 m. The two coastal cameras look in from over water.
Moved São Bento after sampling v10 tree instances along the rays.
Using an approximate scaled 6 m radius, 17 m height and 0.5 m padding
at 97 samples per view, the smallest final clearance was 0.72 m
at Montalegre. This is a geometric screen only.

`node --test --test-concurrency=1 "test/landmarks-norte/*.test.js"`
passed 358/358 in 253.54 s without skips. No global suite, browser,
tile rebake, dense or waterfront benchmark per architect override.

#### Integration requests

Add the surveySites export from ../norte/w343-survey.mjs to the list
in client/landmarks/audit/survey-controls.mjs and regenerate the
national placement fixture. Refresh the place index and these v10 L2
cells when integrating. collectSurveyControls reproduced the following
centroids from the four independent W341 seeds.

| Model | OSM buildings | L0 zone/x/y | L2 zone/x/y | Survey E, N (m) |
| --- | --- | --- | --- | --- |
| São Bento | 533214373 | 0/-12/438 | 0/-1/27 | -5841.27, 224537.27 |
| Montalegre | 183927962, 809916464–809916467 | 0/55/468 | 0/3/29 | 28424.02, 239654.78 |
| São Torcato | 183090733 | 0/-21/393 | 0/-2/24 | -10462.22, 201409.03 |
| Côa | 682680465 | 0/167/307 | 0/10/19 | 85800.89, 157252.82 |

Compare the seven full-scene captures, particularly the water around
the beacon base, river visibility at Gaia and the uphill museum roof.
Check the +0.2 ms p95 ANGLE High limit at São Torcato and Gaia. No
frame timings or visual confirmation locally. Next unprocessed W341
entry is Castelo de Penedono.

#### Enum requests

None.

### Round 18

Built all nine remaining W341 Norte landmarks in list order. The four
Round 17 models are unchanged. No W341 candidate failed the primary
name, Wikidata or OSM polygon check. This pass focused on these nine
new models and did not revisit older ones. Round 9 remains covered by
its own camera file and test. As in rounds 10–17 the new file and
section use the current round number.

| Site | High score | Triangles near/middle/far | Draws near/middle/far | Materials | High switches (m) |
| --- | --- | --- | --- | --- | --- |
| Castelo de Penedono | 62.81 | 5960/5012/3440 | 6/6/6 | 3 | 125/380 |
| Catedral de Bragança | 26.54 | 5380/4912/3736 | 6/6/6 | 4 | 175/500 |
| Mosteiro de Leça do Balio | 51.01 | 9320/7284/5032 | 7/7/7 | 4 | 150/430 |
| Torre de Menagem de Braga | 65.77 | 3056/2276/1676 | 6/6/6 | 3 | 110/340 |
| Museu do Douro | 35.74 | 5926/3694/3166 | 6/6/6 | 4 | 150/420 |
| Santa Maria de Pombeiro | 42.76 | 15714/12778/8138 | 7/7/7 | 4 | 175/510 |
| Torre de Ucanha | 59.49 | 2316/1660/1076 | 5/5/5 | 3 | 105/330 |
| Sinagoga Kadoorie | 45.79 | 3868/2872/1864 | 8/7/6 | 4 | 130/390 |
| Castelo de Lanhoso | 41.86 | 2268/1828/1376 | 6/6/6 | 4 | 145/410 |

#### Sources and modelling decisions

The survey uses the independently seeded controls in w343-survey.mjs.
The new plans are in w343-r18-plans.js. Geometry from local features-v4,
[OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
under ODbL. Anchors are projected polygon centroids, also for the two
signed relations. Local vertices retain millimetre precision. Sampled v10
terrain around each perimeter at intervals up to one metre and embedded
the base 0.5 m below the lowest sample. All heights below are relative
to the centre datum. No reliable measured peak was found for Penedono,
Bragança, Pombeiro or Kadoorie. Their model heights are proportional
estimates, subject to revision if measured elevations become available.

- [Penedono inventory](https://www.municipiosefreguesias.pt/ponto-de-interesse/4474/castelo-de-penedono)
  and [castle description](https://www.castelosdeportugal.pt/castelos/Castelos%28pre%29SECXII/penedono.html).
  Kept all five subsidiary tower outlines. The two slim south-west
  projections flank the gateway. Open court, high window recesses,
  corbel courses and pyramidal merlon caps. Estimated 15 m peak.
- [Bragança architectural description](https://www.municipiosefreguesias.pt/ponto-de-interesse/31699/catedral-de-braganca).
  Two long pitched porticoes on open piers meet the stepped granite
  nave. Tall framed entrance, vertical glazing, three bell recesses
  and white cornices. The two long arms are part of the survey.
  Estimated 27 m to the cross.
- [Área Metropolitana do Porto](https://pin.amp.pt/recurso/40).
  The separate tower way 832308372 confirms 28 m. Retained the stepped
  portal plan below the west rose, raised nave, lower aisles, east end
  and square crenellated tower. Included the ten subordinate OSM parts.
- [Braga municipality](https://www.cm-braga.pt/pt/1201/conhecer/historia-e-patrimonio/patrimonio-cultural/patrimonio-edificado/item/item-1-612).
  The municipal description and OSM agree on 30 m. Raised door,
  stone shield relief, paired upper openings and corner machicolations.
- [Museu do Douro](https://www.museudodouro.pt/museu-douro-oedificio)
  and [exhibition hall project](https://www.diariodetrasosmontes.com/noticia/promover-a-itinerancia).
  Used the reported 10.7 m glazed hall as the height control. The rose
  render, granite surrounds, iron balconies and tiled north and river
  ranges follow the Casa da Companhia. Wing heights are approximate.
- [Pombeiro heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69837)
  and [Rota do Românico](https://www.rotadoromanico.com/media/documents/Pombeiro._Mosteiro._pp_280-313.pdf#page=4).
  Church part 1361189536 sits within the larger monastery. Retained
  the long convent ranges, raised church, rose over the round portal,
  paired belfries, stone caps and crosses. Estimated 25 m peak.
- [Ucanha architectural survey](https://www.museunacionalarqueologia.gov.pt/arqueologoportugues/o_arqueologo_portugues/serie_4/volume_26/ucanha_ameliaalbuq_joao_vaz.pdf#page=13)
  and [Tarouca municipality](https://www.cm-tarouca.pt/cmtarouca/uploads/document/file/523/Proposta_de_delimitac_a_o_das_ARUs_do_concelho_de_Tarouca_e_respetivas_plantas..pdf#page=19).
  The 20 m tower straddles the bridge road. Both irregular sides are
  interpolated at each arch station to leave an open barrel vault.
  Four projecting parapets with three brackets each, screened upper
  lookouts and a hipped roof. The bridge itself is unchanged.
- [1938 inauguration photographs](https://hemerotecadigital.cm-lisboa.pt/OBRAS/Ilustracao/1938/N291/N291_master/N291.pdf#page=7)
  and [Porto religious architecture inventory](https://acaosocial.cm-porto.pt/files/uploads/cms/Carta%20das%20Religi%C3%B5es_Porto_2025.pdf#page=414).
  The short west face looks towards Rua de Guerra Junqueiro. Monumental
  arch, Star of David built into the front, tall side lights, stepped
  white ends and a low grey dome. Estimated 16 m peak.
- [Lanhoso municipality](https://povoadelanhoso.pt/atividade-municipal/cultura/monumentos-inclusivos/castelo-de-lanhoso/).
  The courtyard hole, projecting gate and keep follow relation 10347061.
  Used OSM part heights for the lower curtain, 11 m battlements,
  11.5 m pyramidal roof and the narrow 18 m metal staff (750698048).
  The registry peak includes the staff. The masonry is much lower.

#### Validation

Extended w343-r3.test.js to check primary rings including the inner
Lanhoso boundary, tower rings, source names and all component IDs.
Tests also check every triangle against its plan, support contacts,
nonzero area, retained perimeter points, peak, site features, decreasing
geometry, draw limits and deterministic explicit-tier reconstruction.
The Ucanha central route has a dedicated clearance assertion.
No digest fixture was changed.

Ran `node tools/qa/pose-check.mjs test/landmarks-norte/w343-r18-g.json --fix --out test/landmarks-norte/w343-r18-h.json`.
Adjusted Ucanha, Kadoorie and Lanhoso during preparation. The final
checker shifted Leça 11 m. Copied the result to
tools/qa/cameras/polish-w343-r18.json, removed temporary files and
checked the final eight again (8/8 clear). Eye heights are absolute,
horizontal distances 52 to 134 m. The Douro view is over water.
The approximate tree screen used 97 samples per ray against scaled
6 m radius and 17 m height bounds plus 0.5 m padding on v10 High
instances. Minimum estimated clearance was 4.19 m.

The ninth view also passed pose-check separately. To keep the requested
eight-view file limit, the Braga keep pose is recorded here with the
same date, weather and time as the others.

```json
{"name":"r18-torre-de-menagem-de-braga","mode":"fly","time":15,"date":"2026-06-21","wait":90,"weather":"clear_nortada","target":{"lat":41.55134745,"lon":-8.42388486,"h":212.023},"lat":41.55077077239706,"lon":-8.423973536713337,"h":221.023,"yaw":-0.11836876085569814,"pitch":-0.13869322971982703}
```

`node --test --test-concurrency=1 "test/landmarks-norte/*.test.js"`
passed 378/378 in 258.35 s without skips. No browser, tile rebake,
global suite, dense or waterfront benchmark per architect override.

#### Integration requests

Use the expanded surveySites export from ../norte/w343-survey.mjs
in client/landmarks/audit/survey-controls.mjs alongside Round 17.
Refresh the national placement fixture, place index and the eight
distinct L2 cells listed below. collectSurveyControls reproduced the
nine centroids and all component owners. The local v10 L0 tiles were
decoded without writing them. All 38 building IDs resolved to the
intended records through indexLandmarkRegistries and matchLandmark
in memory. Leça and Kadoorie share one L2 cell.

| Survey site | Primary OSM ID | Building IDs incl. parts | L0 zone/x/y | L2 zone/x/y | Survey E, N (m) |
| --- | --- | --- | --- | --- | --- |
| castelo-de-penedono | -12012816 | 6 | 0/121/287 | 0/7/17 | 62205.89, 147027.65 |
| catedral-de-braganca | 219053212 | 1 | 0/222/465 | 0/13/29 | 113904.64, 238275.55 |
| mosteiro-de-leca-do-balio | 160343106 | 11 | 0/-81/334 | 0/-6/20 | -41123.37, 171310.21 |
| torre-de-menagem-de-braga | 828265603 | 1 | 0/-48/408 | 0/-3/25 | -24259.55, 209151.08 |
| museu-do-douro | 848055765 | 1 | 0/56/323 | 0/3/20 | 28799.77, 165865.40 |
| mosteiro-de-santa-maria-de-pombeiro | 302948285 | 2 | 0/-16/371 | 0/-1/23 | -7723.68, 190372.39 |
| torre-de-ucanha | 459614305 | 1 | 0/63/299 | 0/3/18 | 32480.63, 153315.24 |
| sinagoga-kadoorie | 151727169 | 1 | 0/-83/322 | 0/-6/20 | -42285.21, 165314.89 |
| castelo-de-lanhoso | -10347061 | 14 | 0/-25/416 | 0/-2/26 | -12362.90, 213073.15 |

Check the full scene after integration, especially the Ucanha road
level under the arch, the west portico at Leça and the Bragança
colonnades. GPU validation against +0.2 ms p95 ANGLE High remains
with the architect. Pombeiro has the largest near mesh.

#### Enum requests

None.

### Round 19

The regional W341 screen and ranked shortlist are in
[missing-norte-2.md](../../../briefs/missing-norte-2.md). Of 1,265 named
Norte buildings with QIDs, 1,035 survived deduplication, the 100 m
anchor exclusion and v10 L0 checks. Built ranks 1–8. Ranks 9–12 remain
available for a future pass. No changes to earlier models or digests.

#### Survey and interpretation

All plans use features-v4 OSM rings in local metres rounded to 1 mm.
See w343-r19-plans.js for ground levels and rotations. Heights below
refer to the top above the terrain datum at the anchor. Foundations
extend down to cover the slope. Five heights are estimates.

- [Torre Lidador](https://www.visitmaia.pt/public/produtos-turisticos/torre-lidador)
  and the [municipal inventory](https://www.cm-maia.pt/uploads/document/file/1685/09_PDM2013_Edificios_Civis_anexo_I.pdf#page=26).
  Faceted glass, two end notches, horizontal bands and the circular
  crown. The 77 m body includes two mapped upper parts, 440081791
  and 440080145, reaching 82 and 92 m. Adjacent civic wings stay generic.
- [Palácio do Freixo](https://visitporto.travel/pt-PT/poi/5cd04b4ff979e00001f6f71c)
  and [elevation study](https://repositorioaberto.uab.pt/server/api/core/bitstreams/c1023ad8-1cb1-4dc9-b2d1-145dc29d41a5/content#page=38).
  Four corner pavilions with finials, white walls, granite orders and
  lower arches towards the Douro. Estimated 16 m. Excludes extension
  1034516170 and the mill.
- [Vidago Palace](https://vidagopalace.com/wp-content/uploads/2023/11/menulobbybar-1.pdf#page=4)
  and [historical views](https://restosdecoleccao.blogspot.com/2012/11/vidago-palace-hotel.html).
  Estimated 21 m from the four floors and raised pavilions. Long rose
  facade, contrasting ground arcade, repeated balconies and mansards.
- [Casa do Penedo](https://www.visitefafe.pt/o-que-fazer/casa-do-penedo).
  Four irregular granite volumes tied to the surveyed corners with
  the tiled roof between them. Estimated 7.4 m including the tallest rock.
- [Farol de Montedor](https://www.amn.pt/DF/Paginas/FaroldeMontedor.aspx).
  Square granite shaft with a gallery and red lantern. OSM and the
  maritime authority agree on 28 m. Only the tower is replaced.
- [Teatro Municipal Rivoli](https://www.teatromunicipaldoporto.pt/ficheiros/galeria/PercursoAcessivel_Rivoli.pdf#page=2).
  Rounded corner, tall glazed bays and public RIVOLI lettering towards
  Praça de D. João I. Estimated 20 m from five levels and v10's 19.95 m.
- [Torre de Quintela](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70323).
  OSM 21 m, corbelled balconies and four roofed corner turrets.
- [Mosteiro de Travanca](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69880)
  and [Revive](https://revive.turismodeportugal.pt/pt-pt/mosteiro-travanca).
  Both shells of the relation retained. Raised nave, layered portal,
  courtyard and separate crenellated tower. Estimated tower height 20 m.

#### Validation

High geometry counts below are near / middle / far. Vidago has the
largest aggregate at 57,924 triangles. These counts do not measure
the +0.2 ms p95 ANGLE High limit.

| Model | Triangles | Draws |
| --- | --- | --- |
| Lidador | 16440/9804/6168 | 7/7/7 |
| Freixo | 12878/9046/4878 | 6/6/6 |
| Vidago | 26584/23076/8264 | 7/7/6 |
| Penedo | 514/430/298 | 5/5/4 |
| Montedor | 2028/1572/1068 | 8/8/8 |
| Rivoli | 6142/4030/3778 | 6/6/6 |
| Quintela | 2986/2302/1450 | 5/5/5 |
| Travanca | 14870/11798/4730 | 7/7/7 |

The ten new tests cover names, every mapped ring, triangle containment,
nondegeneracy, surface and instance contacts, heights, identifying details,
decreasing LOD cost and deterministic streamed rebuilds, plus camera data.
All ten passed in the targeted run. The serial Norte module run passed
396/396 with no skips (231.6 s).

Eight absolute-altitude fly views in tools/qa/cameras/polish-w343-r19.json
preserve the existing R9 set. Ran pose-check --fix --out to a separate
file and checked the result again. All eight passed at 53–149 m.
Freixo intentionally looks back from over the Douro. A sampled check
against High prop tree envelopes (yards off) found positive clearance
on all eight sightlines. Full-scene visibility and timing await architect
review. No browser, rebake, full suite or performance benchmark.

#### Integration requests

Include the eight new w343-survey.mjs sites in the national placement
fixture and refresh the place index and these eight L2 cells.
collectSurveyControls reproduced the controls below. matchLandmark
resolved all ten signed IDs to the intended replacement in memory
using the current L0 buildings.

| Survey site | Primary OSM ID | L0 zone/x/y | L2 zone/x/y | Survey E, N (m) |
| --- | --- | --- | --- | --- |
| torre-lidador | 161297328 | 0/-81/339 | 0/-6/21 | -40990.05, 173914.47 |
| palacio-do-freixo | 261739711 | 0/-73/319 | 0/-5/19 | -37086.07, 163803.40 |
| vidago-palace-hotel | 166233965 | 0/90/426 | 0/5/26 | 46451.98, 218313.34 |
| casa-do-penedo | 265456132 | 0/10/394 | 0/0/24 | 5459.12, 202094.75 |
| farol-de-montedor | 154764794 | 0/-121/452 | 0/-8/28 | -61579.94, 231558.99 |
| teatro-municipal-rivoli | 224769221 | 0/-79/321 | 0/-5/20 | -40029.01, 164403.99 |
| torre-de-quintela | 787908443 | 0/57/353 | 0/3/22 | 29534.34, 180954.41 |
| mosteiro-de-travanca | -12110696 | 0/-10/349 | 0/-1/21 | -5007.29, 178719.49 |

#### Enum requests

None.

### Round 20

Completed ranks 9–12 in [the Norte gap audit](../../../briefs/missing-norte-2.md).
Together with Round 19 this covers all twelve sites. Scope was limited
to these four new models. No prior geometry or digest fixtures changed.

#### Survey and references

Compared the source names, signed IDs and Wikidata IDs in features-v4
with the shortlist and decoded the corresponding v10 L0 buildings.
w343-r20-plans.js records OSM outlines to the nearest millimetre in
each site's local frame. All four peaks are architectural **estimates**
above the central ground sample. The generic tile heights were 11.55,
9.55, 8.80 and 2.60 m respectively and omit the dominant towers.

- Castelo da Dona Chica. [Braga inventory](https://www.cm-braga.pt/pt/1201/conhecer/historia-e-patrimonio/patrimonio-cultural/patrimonio-edificado/item/item-1-634)
  and [the estate](https://castelodonachica.pt/). Asymmetric massing,
  crenellated tower to 22 m, round and pointed openings, four curved
  bays with conical roofs and a green glazed tile material. The narrow
  south projection carries the entrance.
- Santuário de Nossa Senhora da Graça. [Municipal religious inventory](https://roteiroreligioso.mondimdebasto.pt/index.php/igrejas/92-santuario-de-nossa-senhora-da-graca.html).
  Stone roof over the octagonal nave, axial chancel and sacristy,
  arched narthex and stacked bell openings. The two bell stages and
  cross bring the front tower to 17 m.
- Mosteiro de Paço de Sousa. [Rota do Românico](https://www.rotadoromanico.com/documents/570/Paco_de_Sousa._Mosteiro._pp_250-279.pdf#page=4)
  and [University of Porto acoustic survey, table 18.1](https://repositorio-aberto.up.pt/server/api/core/bitstreams/b428c9dd-543b-4378-9ece-e64addf480eb/content#page=157).
  The 11.5 m interior nave height informed the stepped roofs. The
  crossing reaches an estimated 20 m. Recessed west rose and concentric
  archivolts above a threshold at -2.73 m (v10 west grade -2.69 m).
  The U-shaped convent leaves the mapped opening towards the church.
- Castelo de Algoso. [Turismo de Portugal](https://fortalezasdefronteira.turismodeportugal.pt/pt-pt/node/21)
  and [Castelos de Portugal](https://www.castelosdeportugal.pt/castelos/CastelosSECXII/algoso.html).
  Two open interior rings, schist curtain descending along the spur,
  recessed northern arch and a seven-sided three-storey keep. Its
  21 m peak is relative to the anchor, about 14 m above the northern
  approach. The open ruin follows the roughly 21 m terrain drop.
  The two inner contours are OSM geometry. The keep's division from
  the curtain and the coping profile are interpretations.

#### Validation

High geometry counts are near / middle / far. The package checks
aggregate budgets across all three tiers.

| Model | Triangles | Draws |
| --- | --- | --- |
| Dona Chica | 10946/8786/6058 | 6/6/6 |
| Monte Farinha | 3944/3324/2152 | 6/6/5 |
| Paço de Sousa | 16230/12982/5906 | 7/7/7 |
| Algoso | 2570/1770/1498 | 6/6/6 |

Norte serial module run passed 406/406 with no skips (168.2 s).
After the final west portal and nave adjustment, reran the eleven
affected checks with all passing. Coverage includes the original
names and rings, deterministic streamed tiers, nondegenerate faces,
triangle containment including holes, surface and instance contacts,
peaks, distinctive elements, registry and camera data.

Preserved R9 and added two views per site to polish-w343-r20.json.
Ran pose-check with --fix and a separate --out, then rechecked the
final file. All eight fly poses passed at 64–122 m with absolute
altitudes. Sampled 97 points per sightline against High tree envelopes
(yards off, 6 m radius and 17 m height scaled per instance). Minimum
clearance was 1.38 m after revising the palace and convent views.
No browser, tile rebuild, full project suite or benchmark.

#### Integration requests

Include the four new w343-survey.mjs sites in the national placement
fixture and refresh the place index and four L2 cells below.
collectSurveyControls reproduced the anchor positions and owner cells.
indexLandmarkRegistries and matchLandmark resolved all four signed IDs
to the correct replacement records in memory.

| Survey site | Signed OSM ID | L0 zone/x/y | L2 zone/x/y | Survey E, N (m) |
| --- | --- | --- | --- | --- |
| castelo-da-dona-chica | 185016732 | 0/-49/416 | 0/-4/26 | -24607.84, 213308.98 |
| santuario-de-nossa-senhora-da-graca | 157379184 | 0/35/379 | 0/2/23 | 18167.79, 194155.15 |
| mosteiro-de-paco-de-sousa | 140439006 | 0/-35/324 | 0/-3/20 | -17730.30, 166302.34 |
| castelo-de-algoso | -10939372 | 0/253/391 | 0/15/24 | 129806.89, 200276.80 |

Architect capture priorities are the park canopy at Dona Chica,
the west portal at Paço de Sousa and the curtain on the Algoso ridge.
The +0.2 ms p95 ANGLE High limit awaits measurement on the integrated
scene. Paço de Sousa has the largest near mesh.

#### Enum requests

None.

### Round 21

The [third Norte gap pass](../../../briefs/missing-norte-3.md) ranks
twelve candidates after excluding earlier work including the pending
R19 and R20 sites. The final pre-build check used 813 registry entries
and included match.names aliases. Of 1,265 named Norte buildings with
Wikidata QIDs, 1,020 passed the ID, name, proximity and v10 L0 screens.
Built the first six. The other six remain candidates. This round did
not modify earlier models or digest fixtures.

#### Survey and references

Verified the names, QIDs and signed IDs against features-v4 and the
building IDs against the local v10 L0 tiles. w343-r21-plans.js stores
the source rings in local metres rounded to 1 mm. Heights refer to the
peak above the ground at the survey anchor. Four peaks are estimates.

- Mercado Municipal de Matosinhos. [Heritage classification](https://diariodarepublica.pt/dr/detalhe/portaria/301-2013-2087468)
  and [UFP study](https://bdigital.ufp.pt/server/api/core/bitstreams/ade11cd4-4484-4a08-9cb2-9835f4c334e5/content#page=52).
  Claimed the separate round roof part 1121089663. Both spring lines
  follow that quadrilateral, about 37 m across compared with 38 m in
  the study. Used the published 11 m rise above an estimated 6 m base
  for a 17 m peak. Eight transverse light strips break up the concrete
  vault. The sloping site exposes more glazing at the north end.
- Estação Ferroviária de Viana do Castelo. [IP Património](https://ippatrimonio.pt/pt-pt/estacoes/estacao-de-viana-do-castelo).
  Raised centre, broken pediment, clock, crown, Tuscan piers and
  pavilion parapets. Estimated 15 m including the crown. Kept the
  separately mapped platform canopy 1434220946 and building 1434220945
  outside the claim.
- Torre da Cadeia. [Visit Ponte de Lima](https://www.visitepontedelima.pt/pt/turismo/torre-da-cadeia-velha-e-torre-s-paulo/).
  Estimated 18 m from the lower cell, three floors and pyramidal
  merlons. Barred windows, river entrance and simplified southern
  armorial stones. The adjacent chapel remains independent.
- Farol de Regufe. [Póvoa de Varzim municipality](https://www.cm-pvarzim.pt/territorio/visite-povoa-de-varzim/ponto-de-interesse/polo-interpretativo-do-farol-de-regufe/).
  Red iron column, three inclined stays, gallery and lantern at 22 m.
  The OSM diameter is only about 3.5 m. The stay spread is compressed
  to that envelope. The keeper's house 696103051 is outside the claim.
- Torre de Vilar. [Rota do Românico](https://www.rotadoromanico.com/media/documents/7-Vilar-GuiaPT.pdf#page=1)
  and [Lousada study](https://app.cm-lousada.pt/cmlousada/uploads/document/file/7479/2___romanico_lousada.pdf#page=15).
  Approximately 14 m. Retained the plain parapet, two rectangular
  windows, slits and round entrance towards the mapped footpath.
- Cine-Teatro de Fafe. [Municipal history](https://www.cm-fafe.pt/v2/viver/teatro-cinema)
  and [e-cultura](https://www.e-cultura.pt/patrimonio_item/13861).
  Pink render, six arched doors, larger central balcony, raised crest and 1923 date.
  Estimated 15 m with the east entrance about 2 m above the site datum.
  The placement on the narrower projecting end is inferred from the
  plan, street alignment and [tourism guide](https://content.cm-fafe.pt/rails/active_storage/blobs/proxy/eyJfcmFpbHMiOnsiZGF0YSI6IjNmOWViMDRiLTk0NTMtNGM2YS05MDM4LTI2M2NhNWJmYzE2OSIsInB1ciI6ImJsb2JfaWQifX0%3D--b7cb75990bf425f967448ba7f006c518bd7cb209/guide-touristique.pdf#page=12) pin. Verify that elevation in the capture.

#### Validation

High geometry counts are near / middle / far.

| Model | Triangles | Draws |
| --- | --- | --- |
| Mercado de Matosinhos | 5308/3928/2764 | 7/7/7 |
| Viana station | 11930/8918/4442 | 7/7/7 |
| Torre da Cadeia | 3252/2408/808 | 6/6/6 |
| Regufe | 2792/1576/862 | 5/5/5 |
| Vilar | 1650/998/490 | 5/5/5 |
| Fafe | 4448/3612/1456 | 6/6/6 |

Norte serial module run passed 420/420 with no skips (149.4 s).
All 15 focused checks passed with the final Fafe material.
Checked deterministic streamed tiers, nondegenerate triangles, complete
footprint containment, original corners and roof controls, contacts,
peaks, distinguishing elements, names and the new views.

Six absolute-altitude fly views in polish-w343-r21.json preserve the
existing R9 set. Ran pose-check --fix --out to a separate file and
rechecked the final set. All six passed at 56–119 m. A sampled check
of 97 points per sightline against High tree envelopes (yards off,
6 m radius and 17 m height scaled per instance) found at least 1.64 m
clearance after adjusting Vilar. No browser, tile rebuild, full project
suite or performance benchmark.

#### Integration requests

Include the six new w343-survey.mjs sites in the national placement
fixture, update the place index and refresh the six L2 cells below.
collectSurveyControls reproduced the controls and owner cells.
matchLandmark resolved all seven building IDs including the market
roof using indexLandmarkRegistries and the decoded local L0 buildings.

| Survey site | Building IDs | L0 zone/x/y | L2 zone/x/y | Survey E, N (m) |
| --- | --- | --- | --- | --- |
| mercado-municipal-de-matosinhos | 107811578, 1121089663 | 0/-92/329 | 0/-6/20 | -46977.82, 168790.87 |
| estacao-de-viana-do-castelo | 362052529 | 0/-114/440 | 0/-8/27 | -58123.59, 225309.20 |
| torre-da-cadeia | 901160509 | 0/-74/455 | 0/-5/28 | -37582.55, 233195.85 |
| farol-de-regufe | 696105854 | 0/-102/370 | 0/-7/23 | -52002.48, 189644.91 |
| torre-de-vilar | 162153707 | 0/-13/351 | 0/-1/21 | -6322.32, 179823.82 |
| cine-teatro-de-fafe | 90646621 | 0/-7/386 | 0/-1/24 | -3175.17, 197845.20 |

Review the vaulted roof against the dockside blocks, Fafe street
orientation and tree cover at Vilar after integration. The architect
measures the +0.2 ms p95 ANGLE High limit. Viana station has the
largest near mesh.

#### Enum requests

None.

### Round 22

Completed ranks 7–12 in [the third Norte gap audit](../../../briefs/missing-norte-3.md).
Together with Round 21 this covers all twelve sites. Scope was limited
to these six new models. No earlier geometry or digest fixtures changed.
The geometry carries no commercial lettering, logos or trademarks.

#### Survey and references

Compared the source names, signed IDs and Wikidata IDs in features-v4
with the shortlist and decoded the corresponding v10 L0 buildings.
w343-r22-plans.js stores OSM outlines in local metres rounded to 1 mm.
Heights refer to the top above the ground at the survey anchor.
Five peaks are estimates. The hotel uses a published height.

- Castelo de Numão. [Cultura Portugal](https://culturaportugal.gov.pt/pt/conhecer/local/_drcnorte/castelo-e-vila-muralhada-de-numao/),
  [University of Porto](https://sigarra.up.pt/flup/en/pub_geral.show_file?pi_doc_id=422634#page=4)
  and [Castelos de Portugal](https://castelosdeportugal.pt/castelos/CastelosSECXII/numao.html).
  The polygon describes a perimeter. Sampled v10 terrain at intervals
  no greater than 6 m along each edge, including the separately mapped
  church ruins 679623265. The curtain follows the 24 m fall, with three
  open gates, six towers, a short crenellated section and an open cistern
  about 7 m across. Both the enclosure and nave stay open. The fourth,
  blocked gate is part of the continuous wall. Positions and individual
  tower heights are interpretive. The highest point is 17 m above the
  centre datum, approximately 12 m above the northern ridge.
- Museu dos Biscainhos. [Museus e Monumentos de Portugal](https://www.museusemonumentos.pt/pt/museus-e-monumentos/museu-dos-biscainhos)
  and [architectural inventory](https://www.municipiosefreguesias.pt/ponto-de-interesse/1212/museu-dos-biscainhos).
  Estimated 15 m including the hip roofs. The wings preserve the T-shaped
  court. The street elevations have a carriage entrance, balcony rails,
  interrupted curved pediments and oval mezzanine openings.
- Hotel Dom Henrique. [Porto Polytechnic study, p. 98](https://recipp.ipp.pt/bitstreams/31248683-0ad0-49d8-a26a-06439d15a6b4/download#page=98)
  and [University of Porto architectural archive](https://arquivoatom.up.pt/index.php/hotel-d-henrique).
  Used 57 m above threshold. The study counts 19 levels above threshold,
  OSM records 17 and v10 gives 48.85 m. The model has a base, sixteen
  repeated floors, glazed upper floor and roof plant. Concrete edges
  follow the angled OSM facets. Excluded neighbouring two-storey hotel
  building 288964553.
- Forte do Cão. [National heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=72734)
  and [Museu EXEA](https://www.museuexea.org/fortificacoes/forte-do-cao-gelfa).
  The outer relation has a rectangular hole exactly filled in OSM by
  building 827044994. Claimed both to represent two low ranges inside
  the latter footprint with an open central yard. Retained the rounded
  seaward side, landward turrets and recessed round arch. The entrance
  is a relief. The 8.4 m v10 estimate is used at the turret tips.
- Teatro Jordão. [Municipal inventory](https://www.cm-guimaraes.pt/uploads/document/file/11186/FICHASINTESE-ARUCIDADE-HORTAS.pdf#page=15)
  and [Pitagoras rehabilitation](https://www.archdaily.com/994349/rehabilitation-of-the-old-jordao-theater-and-garage-avenida-pitagoras-group).
  The OSM abandoned tag conflicts with the documented reopening. Modelled the renewed
  pale stone front, three tall glazed bays facing the avenue, setback
  upper glazing and stage volume. Estimated 18 m. Excluded the adjacent
  school 251858226.
- Casa-Museu de Camilo Castelo Branco. [Architectural study](https://sigarra.up.pt/faup/pt/pub_geral.show_file?pi_doc_id=155767#page=68)
  and [Seide photographic guide](https://www.sizabaroque.com/wp-content/uploads/2023/03/viagem-2-sao-miguel-de-seide-versao-digital-1.pdf#page=10).
  Estimated 10 m. Yellow walls, wine-red window surrounds, four lower
  windows and two doors on the north side, dormers and a rear stair
  recessed within the surveyed envelope.

#### Validation

High geometry counts are near / middle / far.

| Model | Triangles | Draws |
| --- | --- | --- |
| Numão | 3854/3326/2542 | 5/5/4 |
| Biscainhos | 13864/10580/3760 | 6/6/6 |
| Dom Henrique | 10984/8296/5152 | 6/6/6 |
| Forte do Cão | 2268/1744/1292 | 7/7/7 |
| Jordão | 3184/2392/1636 | 7/7/7 |
| Camilo | 3368/2552/1112 | 5/5/5 |

Final serial Norte run passed 435/435 with no skips (145.0 s).
All 15 focused checks passed. Coverage includes OSM names and rings,
triangle containment, nondegeneracy, contacts, identifying features,
graded wall vertices, heights, deterministic streamed tiers and views.

Six absolute-altitude fly views in polish-w343-r22.json preserve the
existing R9 set. Ran pose-check --fix --out to a distinct file and
rechecked the final set. All six passed at 60–178 m. Sampled 97 points
per sightline against High tree envelopes (yards off, 6 m radius and
17 m height scaled per instance). Minimum estimated clearance after
adjustment was 0.43 m at Jordão. No browser, tile rebuild, full project
suite or performance benchmark.

#### Bom Jesus compatibility

The initial module run exposed generic rail formation left visible by
the W286 mask. In the two full Bom Jesus tiles the previous mask left
3,024 and 1,176 additional kerb indices from Ground's railway details.
The Norte hook now reads aGroundStyle. Only railway styles 26–28
(shoulders and drainage) and 29–33 (platforms) receive extended lateral
limits of 2.4 m and 4.5 m respectively. The observed maxima were 2.37 m
and 4.47 m. The existing grade check, other kerbs, crossing panels,
bridge mask and meshes without style data retain their prior criteria.
No changes to Ground. Updated the W286 live hook test to carry actual
style attributes, and added a negative test for adjacent kerbs,
crossing material and out-of-range platform and shoulder triangles.
On full v10 cells 0/-41/409 and 0/-40/409 the added removals were
exclusively styles 26–33. Verify the upper platform in the next Bom
Jesus capture. The style codes depend on client/ground/railway.js.

#### Integration requests

Include the six new w343-survey.mjs sites in the national placement
fixture, update the place index and refresh the six L2 cells below.
collectSurveyControls reproduced the controls and owner cells.
matchLandmark resolved all eight signed IDs to the intended replacement
records in memory using indexLandmarkRegistries and decoded L0 buildings.

| Survey site | Building IDs | L0 zone/x/y | L2 zone/x/y | Survey E, N (m) |
| --- | --- | --- | --- | --- |
| castelo-de-numao | 105811459, 679623265 | 0/138/311 | 0/8/19 | 70766.25, 159324.12 |
| museu-dos-biscainhos | -13337528 | 0/-49/408 | 0/-4/25 | -24744.95, 209134.11 |
| hotel-dom-henrique | 288964556 | 0/-78/322 | 0/-5/20 | -39799.23, 164891.96 |
| forte-do-cao | -12240447, 827044994 | 0/-121/462 | 0/-8/28 | -61573.68, 236734.00 |
| teatro-jordao | 165388964 | 0/-27/384 | 0/-2/24 | -13524.88, 196628.80 |
| casa-museu-de-camilo-castelo-branco | -10489640 | 0/-54/375 | 0/-4/23 | -27633.31, 192006.27 |

Architect capture priorities are the Numão slope, open yard at Gelfa,
tree clearance at Jordão and the hotel skyline. Biscainhos has the
largest near mesh. The +0.2 ms p95 ANGLE High limit awaits integrated
measurement by the architect.

#### Enum requests

None.

### Round 23

#### Bom Jesus regression

Reproduced W341's isolated L0 0/0/-41/409 case on the v10 tile. Without
aGroundStyle the conservative mask retains 3,024 of 19,662 gnd.kerb
indices. With the live style attribute wired in round 22 the residual
is zero for kerb, dirt and rail. The shoulder and drain test now scales
with half the surveyed width plus Ground's formation offsets and 3 cm
of tolerance. The broad phase includes the larger of that extent and
the existing station search radius. No tile or coordinate special case.
The new complete-cell regression compares retained ordinary kerbs index
for index and exercises a wider synthetic track. The isolated live hook
test also checks restoration when the tile unloads.

#### Old catalogue review

[Pre-rebuild ranking](../../../briefs/quality-norte.md) covers all 172
models. The intervention order reflects architectural defects and
visibility as well as mesh density. The priority to revisit early work
includes previously polished sites. No additional long-tail batch.

| Site and reference | Rebuild | High / medium / far triangles |
| --- | --- | --- |
| [Boa Nova](https://www.archdaily.com.br/br/624111/casa-de-cha-boa-nova-de-alvaro-siza-reabre-como-um-restaurante) | Folded tiled ranges meeting along valleys, inset glazing around the angled dining rooms and capped flue | 1234 / 970 / 826 |
| [Batalha](https://www.batalhacentrodecinema.pt/page/sobre/) | Raised auditorium, returning foyer glass, canopy band and abstract stepped stone relief | 2944 / 2200 / 928 |
| [Pinhão](https://www.ippatrimonio.pt/pt-pt/estacoes/estacao-do-pinhao) | Raised central hip, three-slope lateral roofs, chimneys and recessed azulejo bays behind a braced colonnade | 2420 / 1724 / 1052 |
| [Edifício Transparente](https://visitporto.travel/pt-PT/poi/5cd04b56f979e000012c5df8) | Open galleries, projecting floor plates within the footprint, independent outer columns and inner glazing | 5260 / 3352 / 2176 |
| [Serralves](https://sizaatlas.iscte-iul.pt/static/pdfs/books_view/20240917-Serralves.pdf) | Recessed gallery deck with six glazed daylight monitors and white curbs | 6434 / 4634 / 1850 |
| [Penha](https://em.guimaraes.pt/geo_artigo-28/santuario-da-penha) | Stepped granite shoulders, raised nave, cross and inset clerestory bays below the tower | 4624 / 3280 / 928 |
| [São Miguel](https://www.e-cultura.pt/patrimonio_item/6676) | Lower chancel eaves, separate slit windows, lateral arch and corbel courses | 1808 / 992 / 448 |
| [Senhor da Pedra](https://portugalfilmcommission.com/localizacoes/capela-do-senhor-da-pedra/) | Two pitched porch faces, capitals, fascia and articulated hexagonal cornice | 2293 / 1541 / 921 |

Roof subdivisions, proportions and reliefs are interpretations within the
existing surveys, not measured elevations. No branding. Tests cover each
tier's profile, registered peak, triangle containment, surface contacts,
decreasing counts, at most eight draws and equality to independently
streamed geometry. No golden fixtures changed. All 445 Norte module tests passed
with zero skips (Node test runner, concurrency 1).

#### Integration requests

No new survey sites, L2 cells, ownership claims, height changes or tile
work. Use tools/qa/cameras/polish-w343-r23.json for capture review.
Round numbering preserves the existing round 9 artefacts. All eight
absolute-altitude views passed pose-check with separate output. Three
coastal fly views are over water. Check the Boa Nova roof valleys,
Batalha relief, Serralves skylights and long galleries in full-scene
captures. The +0.2 ms p95 ANGLE High allowance awaits the architect's
integrated measurement. No browser, dense benchmark or full suite.

#### Enum requests

None.

### Round 24

#### Selection and rebuilds

[Quality register](../../../briefs/quality-norte.md) retains the pre-pass
measurements and now distinguishes R23 from R24. Screened for conspicuous
architectural defects. Bridges, dams and already legible complex sites were
not selected on a low proxy score alone. Included gap-survey buildings
where a conspicuous face or roof still needed a rebuild.

| Rank and source | Work | Near / middle / far triangles | Max draws |
| --- | --- | --- | --- |
| 13 [Leixões, APDL](https://cruzeiros.apdl.pt/edificio/projeto/) | Returned ceramic ribbon, recessed glazing, raised lip and terrace wrapping the existing light well | 3688 / 2612 / 1748 | 3 |
| 15 [Côa Parque](https://arte-coa.pt/museu/) and [CCDR Norte](https://www.ccdr-n.pt/sites/default/files/ficheiros_ccdrn/missaodouro/10anospad.pdf#page=14) | Recessed terrace with stepped descent and low glazing, separate from the open survey ramp | 3828 / 1440 / 520 | 6 |
| 27 [Bragança Cathedral, parish study](https://ufssmm.pt/wp-content/uploads/2022/06/UFSSMM-catedral.pdf#page=8) | Faceted rear volume with tiled slopes, three entrance arches and piers framing the bells | 6546 / 5946 / 4434 | 7 |
| 28 [Matosinhos market, classification](https://diariodarepublica.pt/dr/detalhe/portaria/301-2013-2087468) | Deep end arches sampled from the surveyed vault, divided fanlights and concrete legs | 6104 / 4412 / 2992 | 7 |
| 30 [Jordão, Guimarães](https://www.cm-guimaraes.pt/uploads/document/file/11186/FICHASINTESE-ARUCIDADE-HORTAS.pdf#page=15) | Raised central stone front enclosing a shadow band, recessed fly tower roof with two high side caps | 3380 / 2588 / 1748 | 7 |
| 34 [Gaia lodges, FLUP](https://ler.letras.up.pt/uploads/ficheiros/6737.pdf#page=11) | Contrasting ridge caps cut into the existing pitches, granite plinths, high lights on exposed walls only, white gable ends | 7298 / 6038 / 3798 | 8 |
| 36 [Mogadouro, parish](https://freguesiademogadouro.com/castelo-de-mogadouro) | Irregular curtain heads on the surveyed lines, shadow line, quoins and supports beneath the keep crown | 2912 / 1880 / 1584 | 4 |
| 46 [Douro Museum, heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=341961) | Dressed arched entrances, inset modern exhibition roof with transverse frames between historic ranges | 6562 / 4318 / 3490 | 6 |

The sources guide the forms. Individual dimensions, the secondary Côa
terrace cut, roof framing and broken masonry profiles are interpretations
within the existing surveys. No logos or commercial lettering. All three
tiers retain their previous peaks. Gaia keeps the existing 20 m register
value and 16.74 m local geometry peak for the compound including its boats.

#### Integration requests

No new anchors, building claims, survey sites, L2 cells or tile rebuild.
Use tools/qa/cameras/polish-w343-r24.json to preserve the existing round 9
file. Eight absolute-altitude fly views at 65–182 m passed pose-check with
a separate output file. Leixões, Gaia and Régua look in from over water.
Check the Côa terrace from above, the arch depth in Matosinhos and the Gaia
ridgelines against the existing round 17 river view. The +0.2 ms p95 ANGLE
High budget awaits integrated measurement by the architect.

#### Validation

Existing survey containment, contact, peak and deterministic streaming
tests cover all eight builders. Added far-profile probes for every tier
and a camera coverage and distance check. No digest fixtures changed.
All 454 Norte module tests passed with concurrency 1 and zero skips.
No browser, full suite, waterfront or dense performance run.

#### Enum requests

None.

### Round 25

#### Selection and rebuilds

[Quality register](../../../briefs/quality-norte.md) marks eight remaining
architectural defects as R25. Kept the original scores and earlier markers.
The eight selections fill the priority batch, so no additional surroundings
work was needed.

| Rank and source | Work | Near / middle / far triangles | Draws |
| --- | --- | --- | --- |
| 29 [Numão, Cultura Portugal](https://culturaportugal.gov.pt/pt/conhecer/local/_drcnorte/castelo-e-vila-muralhada-de-numao/) | Recessed decks behind the six tower rims and four stone-lined openings following the sloped wall | 4818 / 4178 / 2994 | 5 |
| 45 [Bragança, Turismo de Portugal](https://www.visitportugal.com/pt-pt/content/museu-militar-castelo-de-braganca) | Eight curved projections raised above the curtain along surveyed chords, a pointed gate, divided keep windows and carved shield relief | 9792 / 7716 / 6492 | 4 |
| 47 [Castelo do Queijo, architectural description](https://www.allaboutportugal.pt/pt/porto/monumentos/forte-de-sao-francisco-xavier-castelo-do-queijo) | Tiled chapel adjoining the governor's range, arched doorway and recessed side windows | 5656 / 4024 / 2528 | 5 |
| 48 [Forte do Cão, inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=72734) and [EXEA](https://www.museuexea.org/fortificacoes/forte-do-cao-gelfa) | Stepped turret feet, domed profiles, dressed gate and dark cordon along the curved seaward elevation | 3860 / 2624 / 2096 | 7 |
| 49 [Rivoli, municipal theatre](https://www.teatromunicipaldoporto.pt/ficheiros/galeria/PercursoAcessivel_Rivoli.pdf#page=2) | Stepped auditorium and stage roofs, two-part canopy, piers and long shadow bands. Retained existing public venue lettering | 8462 / 6350 / 2954 | 6 |
| 52 [Fafe, municipality](https://www.cm-fafe.pt/museus-centros/teatro-cinema) | Stone crest border, paired abstract wings, raised shoulders, pilasters and side window hoods | 5552 / 4708 / 2088 | 7 |
| 54 [Lanhoso, municipality](https://povoadelanhoso.pt/atividade-municipal/cultura/monumentos-inclusivos/castelo-de-lanhoso/) | Rebuilt wall walk, recessed gate tower openings, keep corner masonry and corbel course | 3932 / 2784 / 2308 | 6 |
| 66 [Lindoso, architectural description](https://www.castelosdeportugal.pt/castelos/CastelosSECXIII/lindoso.html) | Pointed gateway, two raised shoulders and recessed openings along the curtain | 7688 / 6560 / 4684 | 5 |

The references establish the forms. Individual gate positions, chapel
dimensions, secondary roof heights and reliefs are interpretations within
the surveys. No new branding. No footprint, rotation, anchor, height or
LOD distance changes. Lindoso retains its existing 15 m registry height
and local 12.99 m peak, as recorded in round 14.

#### Integration requests

No new survey sites, L2 cells, ownership claims or tile work. Capture
tools/qa/cameras/polish-w343-r25.json, keeping the round 9 set intact.
Eight absolute-altitude fly views at 67–166 m passed pose-check with
separate output, after raising the Fafe and Lindoso cameras to clear
occlusions. Review the rounded Bragança towers, Numão slope, Fafe crest
and Rivoli canopy in the full scene. The +0.2 ms p95 ANGLE High limit
awaits the architect's measurement.

#### Validation

Added per-tier profile checks and a camera test alongside the existing
survey, contact, peak and deterministic rebuild tests. No digest fixtures
changed. All 463 Norte module tests passed with concurrency 1 and zero skips.
No browser, full suite, waterfront or dense benchmark run.

#### Enum requests

None.

### Round 26

#### Gap verification and integration requests

[Third regional list](../../../briefs/missing-norte-3.md) now records all
twelve built sites. Ranks 7–12 were already built in round 22. Confirmed
one Norte owner per signed building ID, three populated LODs, the six OSM
names and exact features-v4 rings. The new local v10 regression checks all
eight building IDs, including the church at Numão and courtyard range at
Gelfa. Every surveyed vertex matches the corresponding decoded outer or
inner ring within 2 cm. No entries were skipped or registered twice.

The local L0 buildings still carry empty landmark keys. Their generic
heights are separate from the dedicated heights. Retain the existing
round 22 survey controls for integration and check the corresponding
cells in the architect's next batch. No new anchors, building claims or
survey changes in this round.

| Rank | Survey site | Registered height (m) | L0 zone/x/y | L2 zone/x/y |
| --- | --- | ---: | --- | --- |
| 7 | castelo-de-numao | 17 | 0/138/311 | 0/8/19 |
| 8 | museu-dos-biscainhos | 15 | 0/-49/408 | 0/-4/25 |
| 9 | hotel-dom-henrique | 57 | 0/-78/322 | 0/-5/20 |
| 10 | forte-do-cao | 8.4 | 0/-121/462 | 0/-8/28 |
| 11 | teatro-jordao | 18 | 0/-27/384 | 0/-2/24 |
| 12 | casa-museu-de-camilo-castelo-branco | 10 | 0/-54/375 | 0/-4/23 |

#### Quality pass

[Original ranking](../../../briefs/quality-norte.md) now marks the next
eight interventions R26. Retained all surveyed rings, placement, registered
heights and distance thresholds. No commercial lettering or logos.

| Rank and source | Work | Near / middle / far triangles | Max draws |
| --- | --- | --- | --- |
| 64 [Carmo and Carmelitas](https://www.e-cultura.pt/patrimonio_item/2439) | Curved crest, paired sculptural niches, window crowns and rails on the narrow house | 5608 / 3812 / 2488 | 7 |
| 75 [Algoso](https://castelosdeportugal.pt/castelos/CastelosSECXII/algoso.html) | Southern tower return stepping up from the downhill curtain, with both mapped voids kept open | 3122 / 2214 / 1882 | 6 |
| 76 [Santa Clara, University of Porto](https://repositorio-aberto.up.pt/server/api/core/bitstreams/b428c9dd-543b-4378-9ece-e64addf480eb/content#page=163) | Three carved niche reliefs, stronger horizontal courses and a stepped nave end | 4732 / 3364 / 1312 | 6 |
| 78 [Santa Marinha, Gaia](https://www.allaboutportugal.pt/pt/vila-nova-de-gaia/monumentos/igreja-paroquial-de-santa-marinha) | Two separate polygonal cornices and tiled caps below the single lateral belfry | 5187 / 3487 / 1587 | 7 |
| 79 [Kadoorie, Porto](https://acaosocial.cm-porto.pt/files/uploads/cms/Carta%20das%20Religi%C3%B5es_Porto_2025.pdf#page=413) and [architectural study](https://www.academia.edu/92123557/Museu_Judaico_Barros_Basto_A_concep%C3%A7%C3%A3o_de_uma_Cole%C3%A7%C3%A3o_Visit%C3%A1vel_da_Comunidade_Israelita_do_Porto) | Stepped entry, blue bands and paired small domes below the central roof | 4908 / 3800 / 2284 | 8 |
| 80 [Montalegre](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70167) | Recessed tower decks, circular clock with stone bezel and arched upper openings | 7026 / 6050 / 4822 | 5 |
| 88 [Congregados, brotherhood](https://igrejacongregados.com/?cat=historia) | Paired outer pilasters, double window surrounds and a framed central shrine | 4880 / 3428 / 1652 | 6 |
| 95 [São Bento da Porta Aberta](https://www.sbento.pt/pt/hp/basilica/) | Separate nave, transverse and sanctuary roofs, deeper gallery and railings | 4966 / 3962 / 2670 | 7 |

Cap profiles, secondary roof forms, reliefs and proportions are
interpretations within the surveys. Review the low return at Algoso,
Kadoorie skyline and the roof junctions at São Bento in the full scene.
Use tools/qa/cameras/polish-w343-r26.json for this pass and the existing
round 22 set for the six gap sites. Kept the original round 9 artefacts.
All eight new absolute-altitude views passed pose-check with separate
output at horizontal distances of 66–108 m.

#### Validation

All eight sites retain the existing per-triangle containment, contact,
height and deterministic rebuild tests. Added profile probes at all
tiers, camera coverage and the signed-ID tile regression. No digest
fixtures changed. All 473 Norte module tests passed with concurrency 1 and zero skips.
No browser, rebake, full suite, waterfront or dense benchmark run.
The +0.2 ms p95 ANGLE High limit awaits integrated measurement.

#### Enum requests

None.

### Round 27

#### Approach masonry audit

Reviewed the Norte register for castles, fortified precincts, defensive
towers, gates, forts, churches and neighbouring cases. Both merlons and
wall-walks were checked on the actual builders. The national factory owns
the Castle of Guimaraes and Porto Cathedral, so they are outside this scope.

The old default surface UV collapses its horizontal axis on an X/-Z
diagonal and skews the vertical axis on oblique runs. A large instanced
block also stretches one unit-box repeat over its whole face. Existing
granite only had mineral grain. The new shared atlas adds distinctive
staggered joints and slab variation with linear-light mipmaps. Granite
averages 1.12 m by 0.44 m per block. Briteiros uses a rougher granite bond
with about 0.63 m by 0.32 m blocks. Thinner schist ranges average 0.66 m
by 0.23 m. The patterns are representative, independent of exact mortar
positions. Ucanha's material name is kept for compatibility with the
existing tower and roof tests while its appearance uses grey granite.

A flat, world-oriented tangent from the transformed vertex normal sets
the horizontal station. Height stays upright through a scarp, terrace
caps use plan metres, and explicit position gradients filter the texture
at an arris. Both instanced and continuous masonry use the same metre
scale. The flood, wetness and non-masonry shader paths remain intact.
Merlons and walkways already appropriate to the other sites are retained.
At Guindais the merlons occupy the exterior 35% of the existing 1.45 m
wide crown, freeing the remainder as an adarve. For the coastal and
Valenca bastions, the existing low parapets and rampart top were retained.
Ruined parapets are not reconstructed speculatively. [Earlier survey
and material references](RESEARCH.md), [Valenca bastions](https://www.visitportugal.com/pt-pt/content/valen%C3%A7a),
[Travanca tower](https://www.rotadoromanico.com/media/documents/Mosteiro_Travanca.pdf#page=21),
[Leça do Balio](https://pin.amp.pt/recurso/40) and [Ucanha survey](https://www.museunacionalarqueologia.gov.pt/arqueologoportugues/o_arqueologo_portugues/serie_4/volume_26/ucanha_ameliaalbuq_joao_vaz.pdf#page=13).

#### Changed models

High counts include all instances. Each cell gives baseline and final
triangles/draw calls at its corresponding LOD. All 102 pairs are flat.

| Landmark | Near before → after | Middle before → after | Far before → after | Treatment |
| --- | ---: | ---: | ---: | --- |
| Castelo do Queijo | 5656/5 → 5656/5 | 4024/5 → 4024/5 | 2528/5 → 2528/5 | Granite curtains and angular sentry boxes. Retained low landward gateway and the terrace. |
| Castelo de Lindoso | 7688/5 → 7688/5 | 6560/5 → 6560/5 | 4684/5 → 4684/5 | Granite curtain, gate shoulders and keep. Retained the crenellated crown and perimeter wall-walk. |
| Castelo de Bragança | 9792/4 → 9792/4 | 7716/4 → 7716/4 | 6492/4 → 6492/4 | Granite keep and inner castle circuit. Retained raised turret crowns, merlons and courtyard openings. |
| Muralhas Fernandinas do Porto | 10696/2 → 10696/2 | 8184/2 → 8184/2 | 4680/1 → 4680/1 | Granite curtains and crenellated returns. Narrowed the merlon depth on the exterior so the Guindais walk stays clear. |
| Castelo de Santiago da Barra | 10898/6 → 10898/6 | 6172/6 → 6172/6 | 2948/6 → 2948/6 | Granite scarp and Roqueta tower. Retained low bastion coping, rampart width and the seaward profile. |
| Torre do Relógio de Caminha | 2318/7 → 2318/7 | 1834/7 → 1834/7 | 1010/7 → 1010/7 | Granite town gate shaft, upper parapet and vault surrounds. Retained clock and bell roof. |
| Fortaleza de Valença | 32078/3 → 32078/3 | 19026/3 → 19026/3 | 9850/3 → 9850/3 | Granite scarps and gate runs. Retained low bastioned parapets, passages, sentry boxes and earthen walk. |
| Paço Arquiepiscopal de Braga | 28682/7 → 28682/7 | 17222/7 → 17222/7 | 6618/7 → 6618/7 | Granite stonework, including the medieval crenellated side. Lioz details and tiled ranges retained. |
| Torre da Porta Nova de Barcelos | 5476/4 → 5476/4 | 3644/4 → 3644/4 | 1212/4 → 1212/4 | Granite town gate and tall right-angled tower. Retained the openings and crenellated terrace. |
| Paço dos Condes de Barcelos | 3661/4 → 3661/4 | 2343/4 → 2343/4 | 1181/4 → 1181/4 | Granite ruins and retaining runs. Preserved irregular surviving wall heads. |
| Torre de Menagem de Chaves | 6072/4 → 6072/4 | 3940/4 → 3940/4 | 1088/4 → 1088/4 | Granite keep with retained merlons and wall-walk. |
| Sé de Miranda do Douro | 10582/7 → 10582/7 | 6106/6 → 6106/6 | 2638/6 → 2638/6 | Granite cathedral body beside the walled precinct. Kept pale dressed trim and existing bell towers. |
| Sé de Viana do Castelo | 8942/7 → 8942/7 | 6442/7 → 6442/7 | 2998/7 → 2998/7 | Granite of the twin fortified towers and nave. Retained the square crenellations and Gothic portal. |
| Forte de São João Baptista da Foz | 10512/5 → 10512/5 | 6660/5 → 6660/5 | 4760/5 → 4760/5 | Granite walls around the historic core. Retained the angled ramparts and passage. |
| Torre de Lapela | 2362/4 → 2362/4 | 1602/4 → 1602/4 | 830/4 → 830/4 | Granite keep, raised entrance and crenels. |
| Castelo de Lamego | 3642/5 → 3642/5 | 2518/5 → 2518/5 | 782/5 → 782/5 | Granite keep and wall returns. Retained the raised doorway and crown. |
| Castelo de Mogadouro | 2912/4 → 2912/4 | 1880/4 → 1880/4 | 1584/4 → 1584/4 | Granite gatehouse and broken curtain walls. Retained the discontinuous wall heads. |
| Castelo de Santa Maria da Feira | 5382/13 → 5382/13 | 4762/12 → 4762/12 | 1606/11 → 1606/11 | Granite keep, curtain, barbican and conical turrets. Walks and battlement geometry retained. |
| Citânia de Briteiros | 18274/12 → 18274/12 | 9594/11 → 9594/11 | 4138/10 → 4138/10 | Irregular grey granite for the excavated foundations and defensive rings. Retained reconstructed thatch. |
| Castelo de Montalegre | 7026/5 → 7026/5 | 6050/5 → 6050/5 | 4822/5 → 4822/5 | Granite curtains and separated towers. Kept the recessed walks and exposed crenellations. |
| Castelo de Penedono | 5960/6 → 5960/6 | 5012/6 → 5012/6 | 3440/6 → 3440/6 | Granite slender walls, turrets and crowns. Kept the dressed surrounds and open court. |
| Mosteiro de Leça do Balio | 9320/7 → 9320/7 | 7284/7 → 7284/7 | 5032/7 → 5032/7 | Granite of the fortified church and defensive tower. Retained aisle forms and battlements. |
| Torre de Menagem do Castelo Medieval de Braga | 3056/6 → 3056/6 | 2276/6 → 2276/6 | 1676/6 → 1676/6 | Granite coursing on the square medieval keep. Machicolations and tower crown retained. |
| Torre de Ucanha | 2316/5 → 2316/5 | 1660/5 → 1660/5 | 1076/5 → 1076/5 | Replaced the old sandstone appearance with granite on the gate shaft and road vault. Kept sheltered lookouts. |
| Castelo de Lanhoso | 3932/6 → 3932/6 | 2784/6 → 2784/6 | 2308/6 → 2308/6 | Granite keep, flanking gate towers and recessed wall-walk. Maintained the separate flagstaff. |
| Torre de Quintela | 2986/5 → 2986/5 | 2302/5 → 2302/5 | 1450/5 → 1450/5 | Granite walls and corner turrets. Retained the existing crown and caps. |
| Mosteiro de Travanca | 14870/7 → 14870/7 | 11798/7 → 11798/7 | 4730/7 → 4730/7 | Granite detached crenellated tower and Romanesque monastery masonry. Kept the lioz relief. |
| Castelo da Dona Chica | 10946/6 → 10946/6 | 8786/6 → 8786/6 | 6058/6 → 6058/6 | Grey granite of the Romantic Revival castle. Retained the plaster fields and green tile. |
| Castelo de Algoso | 3122/6 → 3122/6 | 2214/6 → 2214/6 | 1882/6 → 1882/6 | Granite keep and thinner local schist courses on its dark wall faces. Retained the ruins and open court. |
| Torre da Cadeia | 3252/6 → 3252/6 | 2408/6 → 2408/6 | 808/6 → 808/6 | Granite medieval tower over the river approach. Retained pyramidal coping and barred openings. |
| Torre de Vilar | 1650/5 → 1650/5 | 998/5 → 998/5 | 490/5 → 490/5 | Granite shaft with thinner schist on trim and cap. Retained the present plain parapet. |
| Castelo de Numão | 4818/5 → 4818/5 | 4178/5 → 4178/5 | 2994/5 → 2994/5 | Granite and schist differentiated on the ruined circuit and through gates. Retained uneven wall levels. |
| Forte do Cão | 3860/7 → 3860/7 | 2624/7 → 2624/7 | 2096/7 → 2096/7 | Granite bastion, with separate finer darker stone on trim and caps. Kept two sentry turrets and open court. |
| Paço dos Duques de Bragança | 19798/6 → 19798/6 | 11446/6 → 11446/6 | 5688/6 → 5688/6 | Granite fortified manor walls and corner towers. Retained pitched roofs and red brick chimneys. |

#### Checked and retained

| Landmark | Near | Middle | Far | Reason |
| --- | ---: | ---: | ---: | --- |
| Arco da Porta Nova | 2428/6 | 1792/6 | 1116/6 | Baroque ceremonial arch. The model contains the dressed portal and no curtain. |
| Mosteiro de Paço de Sousa | 16230/7 | 12982/7 | 5906/7 | Romanesque monastery with a belfry and no defensive crown in the current survey. |
| Igreja de São Miguel do Castelo | 1808/5 | 992/5 | 448/5 | Romanesque chapel beside the castle. Low church walls, narrow openings and tiled roof. |
| Antigos Paços do Concelho de Guimarães | 4766/8 | 3602/8 | 1584/4 | Civil town hall and arcade. The historic defensive fabric is outside this model. |
| Sé de Lamego | 13400/7 | 8846/7 | 3688/7 | Cathedral and bell tower. The defensive keep and circuit belong to the separate castle model. |
| Sé de Braga | 10190/21 | 4402/17 | 1069/15 | Cathedral, flanking towers and chapels. The medieval keep has its own record. |
| Sé de Vila Real | 4150/16 | 3514/16 | 1859/12 | Former Dominican church with Gothic openings, bell tower and tiled roof. |
| Jardim de Santa Bárbara | 4536/4 | 2556/4 | 1662/4 | Garden paths, fountain and planting. The masonry precinct belongs to the archiepiscopal palace model. |
| Mosteiro de Santa Clara | 14664/7 | 11044/7 | 6620/7 | Convent and church ranges. The dominant long envelopes are not defensive curtains. |
| Mosteiro da Serra do Pilar | 15210/7 | 8015/7 | 2937/6 | Church and cloister record. Military enclosure outside the dedicated envelopes. |
| Igreja de Castro de Avelãs | 7483/8 | 6027/8 | 4307/8 | Characteristic red brick apse and nave retained. |
| Largo da Oliveira: Igreja e Padrão do Salado | 5154/16 | 3720/16 | 1748/14 | Square ensemble with church, bell tower, porch and civil ranges. |
| Igreja Matriz de Barcelos | 6880/7 | 4576/7 | 1396/7 | Parish church. Separate gate tower and palace ruins are covered by their own records. |
| Igreja Matriz de Vila do Conde | 6696/7 | 4560/7 | 3064/7 | Manueline church facade and side bell tower without a defensive wall circuit. |
| Igreja Românica de Cedofeita | 5182/5 | 3328/5 | 2540/5 | Low Romanesque church, apsidal wall and tile roof away from the fortified precinct. |
| Mosteiro de Santa Maria de Pombeiro | 15714/7 | 12778/7 | 8138/7 | Cloister, church and paired bell towers. Monastic elevations and dressed surrounds. |

#### Integration

Keep the existing placement, terrain and building claims. Integrate the
Norte material and Guindais changes alongside the [34 approach cameras](../../../tools/qa/cameras/polish-w343-r27.json).
Each camera has an absolute eye altitude, lies on a mapped approach and
aims at a stone face at a horizontal distance of 22.8 to 44.4 m. The
offline check used the decoded v10 terrain and generic building occluders.
It also confirmed that no nearer triangle in the selected landmark
intersects the sight line. The final pose-check needed no moves and had no
remaining flags. Vegetation and the final rasterised material still need
the architect's capture review. Compare the long scarps at Valenca, the
Guindais adarve, the breakwater forts and the low rough walls at Briteiros.

Validation covers the staggered texture and map lifetime, flood and wetness
shader assembly, exact High triangle and draw counts at every tier,
deterministic rebuilds, the Guindais walking strip and one camera per
changed landmark. All 511 Norte module tests passed with no failures or skips.
No tile rebake, commit, browser, full suite or performance benchmark run.
Shader execution and the ANGLE frame-time budget are pending integrated
capture and measurement.

#### Enum requests

None.

### Round 28

#### Terrain and topology audit

Inspected all 172 registered Norte landmarks at 496 High-quality levels,
including the single-level models. Used the renderer's anchor, yaw and datum
rules, actual procedural triangles and instance transforms, and the decoded
4 m L0 terrain triangles. The full machine-readable results contain each
model, each tier, both triangle/draw counts and all raw outliers before and
after. Raw columns give candidate counts and worst metres. Direct contact
columns give edge counts, threshold exceedances and signed extrema.
See [the audit results](../../../test/landmarks-norte/w343-r28-results.json).

The mesh sweep samples wall-facing triangles and checks the lower envelope
of the neighbouring surfaces. It reports both signs of base error beyond
2 m, potential spans beyond 4 m, vertices more than 10 m above the record
top and skinny triangles longer than 80 m. The sliver threshold is an
altitude below 0.20 m or below 1/240 of the longest edge. Direct wall-base
measurements use the actual outer and inner foundation edges and all L0
grid and diagonal intersections. These measurements distinguish a scarp's
base from the lower envelope on the sloping visible face. The audit logs
any missing L0 cells that use the engine's sea fallback.

The repaired bases use sparse, centimetre-quantised L0 grades from the
same site and the actual supporting side of each wall. Builders adjust
the foundation course while leaving upper openings, gates, spatial claims,
masonry materials and most crowns in place. At Mogadouro the low wall heads
and surviving merlons follow the base together. Long faces bend where needed
at real terrain breaks using triangles reclaimed from the buried underside.
The visible sill and upper decorations keep their positions wherever the sill
is above terrain. At the Foz rampart an interior cap edge flip removed
all six 83.21 m slivers across the three tiers. The footprint, area,
triangle counts and draw counts stay fixed.

#### Changed landmarks

The table uses the worst exact base offset over the tiers where tagged
foundation edges are available. Algoso uses the mesh sweep. Each triangle
and draw count is identical before and after the round. The 42 altered
models cover 126 High-quality levels.

| Landmark | Base above, before to after (m) | Base below, before to after (m) | Triangles / draw calls (near, middle, far) |
| --- | ---: | ---: | --- |
| Estação de São Bento | 3.61 to 0.00 | 0.00 to 0.55 | 6334/7, 3886/7, 2062/6 |
| Igreja de Santo Ildefonso | 2.84 to 0.05 | 2.29 to 1.98 | 7092/6, 4296/6, 2360/6 |
| Mosteiro da Serra do Pilar | 8.97 to 0.00 | 7.64 to 1.15 | 15210/7, 8015/7, 2937/6 |
| Caves de Gaia e Barcos Rabelos | 4.88 to 0.25 | 2.24 to 1.82 | 7298/8, 6038/8, 3798/8 |
| Paço dos Duques de Bragança | 4.75 to 0.15 | 3.51 to 0.99 | 19798/6, 11446/6, 5688/6 |
| Igreja de São Gonçalo | 19.62 to 0.08 | 4.51 to 1.29 | 11952/7, 7628/7, 2834/6 |
| Castelo de Lindoso | 4.70 to 0.00 | 0.85 to 0.97 | 7688/5, 6560/5, 4684/5 |
| Castelo de Bragança | 2.99 to 0.00 | 1.07 to 1.09 | 9792/4, 7716/4, 6492/4 |
| Santuário de Nossa Senhora dos Remédios | 1.15 to 0.00 | 2.89 to 0.64 | 8446/7, 4804/7, 2166/7 |
| Igreja da Lapa | 2.42 to 0.04 | 4.87 to 0.71 | 10984/7, 6006/7, 2208/7 |
| Igreja dos Grilos | 5.45 to 0.00 | 7.60 to 0.69 | 8118/7, 5190/7, 2374/6 |
| Coliseu do Porto | 5.83 to 0.00 | 3.13 to 0.93 | 15916/4, 6532/4, 2476/4 |
| Alfândega Nova do Porto | 6.95 to 0.78 | 2.30 to 1.99 | 17988/7, 14016/7, 9072/7 |
| Mercado Ferreira Borges | 3.99 to 0.00 | 7.62 to 5.62 | 11410/7, 4726/7, 2974/7 |
| Hospital de Santo António | 3.10 to 0.19 | 3.09 to 2.21 | 23098/7, 19530/7, 10946/7 |
| Muralhas Fernandinas do Porto | 4.58 to 0.28 | 2.51 to 1.69 | 10696/2, 8184/2, 4680/1 |
| Mosteiro de Santa Clara | 10.49 to 0.26 | 0.22 to 1.37 | 14664/7, 11044/7, 6620/7 |
| Casino da Póvoa | 2.79 to 0.00 | 2.92 to 1.03 | 20222/7, 12008/6, 6154/6 |
| Castelo de Santiago da Barra | 0.00 to 0.00 | 6.72 to 1.02 | 10898/6, 6172/6, 2948/6 |
| Fortaleza de Valença | 0.00 to 0.63 | 10.95 to 1.88 | 32078/3, 19026/3, 9850/3 |
| Paço Arquiepiscopal de Braga | 1.64 to 0.23 | 4.42 to 0.97 | 28682/7, 17222/7, 6618/7 |
| Paço dos Condes de Barcelos | 0.00 to 0.00 | 3.47 to 0.95 | 3661/4, 2343/4, 1181/4 |
| Igreja do Bonfim | 2.88 to 0.07 | 3.17 to 1.02 | 8048/7, 4592/7, 2052/7 |
| Palácio do Raio | 4.26 to 0.00 | 2.13 to 0.96 | 8592/6, 5008/6, 1144/6 |
| Igreja Matriz de Barcelos | 1.44 to 0.00 | 2.39 to 1.04 | 6880/7, 4576/7, 1396/7 |
| Forte de São João Baptista da Foz | 1.49 to 0.00 | 3.67 to 0.89 | 10512/5, 6660/5, 4760/5 |
| Igreja de Santa Clara do Porto | 0.87 to 0.00 | 2.13 to 0.74 | 4732/6, 3364/6, 1312/6 |
| Casa do Infante | 11.88 to 0.00 | 1.13 to 1.42 | 19252/6, 14896/6, 3424/6 |
| Igreja da Santíssima Trindade | 4.11 to 0.00 | 1.11 to 1.19 | 20524/7, 10548/7, 6740/7 |
| Paço Episcopal do Porto | 13.58 to 0.28 | 1.92 to 1.61 | 16240/6, 6432/6, 1760/6 |
| Igreja de Santa Marinha de Gaia | 5.24 to 0.00 | 2.48 to 0.92 | 5187/7, 3487/7, 1587/7 |
| Mosteiro de Santo André de Rendufe | 2.52 to 0.00 | 1.75 to 1.22 | 15460/6, 8028/6, 4868/6 |
| Castelo de Lamego | 1.07 to 0.00 | 5.15 to 0.96 | 3642/5, 2518/5, 782/5 |
| Sé de Lamego | 5.69 to 0.00 | 1.91 to 0.74 | 13400/7, 8846/7, 3688/7 |
| Basílica de Nossa Senhora da Assunção de Torre de Moncorvo | 3.11 to 0.00 | 3.55 to 0.78 | 8474/7, 5134/6, 2022/6 |
| Castelo de Mogadouro | 5.08 to 0.00 | 1.41 to 1.75 | 2912/4, 1880/4, 1584/4 |
| Sé de Vila Real | 0.00 to 0.00 | 4.99 to 0.85 | 4150/16, 3514/16, 1859/12 |
| Castelo de Penedono | 0.00 to 0.00 | 4.73 to 0.75 | 5960/6, 5012/6, 3440/6 |
| Castelo de Lanhoso | 0.00 to 0.00 | 7.42 to 0.94 | 3932/6, 2784/6, 2308/6 |
| Castelo de Algoso | 0.00 to 0.00 (sweep) | 22.31 to 0.00 (sweep) | 3122/6, 2214/6, 1882/6 |
| Castelo de Numão | 0.00 to 0.00 | 3.09 to 0.69 | 4818/5, 4178/5, 2994/5 |
| Forte do Cão | 0.00 to 0.00 | 2.90 to 0.66 | 3860/7, 2624/7, 2096/7 |

#### Candidate review and limitations

- The raw maxima at Valença, Santiago da Barra and the Fernandinas remain
  on battered faces, raised bands or walkways. Direct tests on the actual
  spanning base edges are the controlling measurements for those walls.
- The gates of Braga, Caminha and Ucanha retain intentional openings, as
  does the barbican at Santa Maria da Feira. Aqueduct and bridge arches,
  viaducts, stadium canopies, roofs and sculptures remain independently
  visible in the raw report. The material and a vertical projection alone
  cannot decide whether a soffit intentionally spans the terrain.
- The Santa Clara aqueduct's anchor-relative height candidate is 15.89 m
  above the nominal registered top. The crown is built to at most the
  nominal height over each surveyed pier's local grade along its 4 km run.
  The Caniçada candidate of 16.33 m comes from the adjacent power plant.
  Its surveyed floor is at 178.579 m and the hall is 9 m tall. The dam's
  76 m reference height is relative to the 95.249 m dam anchor. The plant
  height has a separate datum in the W274 plans.
- São Bento's pavilions were checked against their separate OSM outlines.
  One (1363395865) had a 2.62 to 3.61 m gap and was fitted. The two retained
  rail-side wings sit against the tunnel embankment, with a buried base of
  up to 26.88 m and a maximum open gap of 1.12 m. The long remaining skinny
  surfaces are platform canopy fasciae and narrowly separated cap vertices.
- Long thin surfaces likewise appear in the raw sweep for narrow rails,
  deck strips, caps, slabs, canopy fasciae and the ship hull. Apart from
  the Foz cap repair, these surfaces have been left where the model has
  intentional long sections. The ledger records every remaining candidate.
- The unmodified Congregados Porto deep base candidate is in the lower
  masonry below the uphill enclosure. Retained negative base candidates
  deeper than 2 m on the modified set are Mercado Ferreira Borges (-5.62 m), Hospital de Santo António (-2.21 m).
  At Mercado Ferreira Borges the terrain crosses the buried uphill flank
  above the lower course. At Santo Antonio the terrain buries the plinth
  under the adjoining higher facades. Above-terrain contacts are checked
  independently. The raw report can still flag projection overhangs and
  buried terrain and does not provide integrated visual approval.

#### Reproduction and integration

`node test/landmarks-norte/w343-r28-audit.mjs --tiles data/tiles-v11 --compare`
repeats the audit. Positional landmark IDs restrict the run when diagnosing
a site. The wall survey controls and approach shots are reproducible using
`w343-r28-sample.mjs` and `w343-r28-cameras.mjs` in the same folder.
Run them with `--out` pointing to fresh files.

Use [the approach cameras](../../../tools/qa/cameras/polish-w343-r28.json)
for capture review. The 42 absolute-height poses span 17.64 to 27.60 m and
passed the v11 pose check without any changes. The W343 regression tests
cover all four defect classes, exact L0 contact extrema, survey yaw and
datum, cap triangulation, budgets and approach poses.
The Norte package passed 517 tests with zero failures or skips across the
verified checkpoint and sequential runs after restart. The W286 mask test
passed in the restarted package. The Norte Arouca 516 test uses the W286
survey datum to compare each shared deck contact to the grating within 1 cm
and retains the separate reference-height assertion for the bridge pylons.
There are no bake or registry integration requests. The browser, full suite
and performance benchmarks were outside this round.

### Round 29

The bridge models now supply flat running surfaces at 68.35 m ASL in
Amarante and 63.17 m ASL on the Régua footbridge. These are fitted model
datums from v10 approach nodes, with a balance between access grade and
terrain clearance. The architectural references establish deck form and
structure. They do not provide geodetic benchmarks for these two heights.

- São Gonçalo (OSM 150016241) keeps a horizontal deck over three unequal
  openings. The openings now measure 15.95, 27.40 and 10.95 m, with two
  6.60 m inner piers. The piers extend down to the deepest spring so the
  arch masonry meets the piers. The two western approaches and the short
  eastern approach tie into existing pavement controls at maximum sampled
  grades of 9.0%, 16.0% and 19.1%, respectively. The eastern junction and
  the independently mapped lower riverside path retain their baked
  grades. Sources are the [heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70622)
  and the [DGPC elevation reproduced in the hydraulic study](https://pdfs.semanticscholar.org/75aa/3328be059c9ad27cc4b46a3809b0543ac017.pdf#page=8).
- The Régua footbridge (OSM 93750325) retains its five spans. The deck,
  truss, pier heads and rails share the new level, and the deck ends bear
  on stone seats. Ground carries the short northern footway to the
  existing high-level node, at a maximum of 32.7% in this fit. This is
  still a steep link. The existing southern path shares the deck height
  at its first node. Sources are the [rehabilitation contractor's record](https://www.casais.pt/documentos/CN27%20-%20web.pdf#page=4)
  and the [municipal tourism guide](https://discoverdouro.pt/wp-content/uploads/2024/01/PT_11_Peso-da-Regua.pdf#page=5).

The W341 line contract owns just the two bridge ways between the mapped
ends. The four approach sections carry the same grade into Ground and
collision, with independent way IDs and no landmark ownership. The
collision width on the two owned spans is capped at the model slab width.
The shared bridge tables now import the Norte controls. Bring
`bridge-contact-surveys.js`, `bridge-decks.js`, and the regional
`bridge-contacts.js`, `bridges.js` and `build.js` into integration together. The
registry, source way IDs and tiles are unchanged.

| Model | W341 missing Ground contacts | Mounted contacts after | High triangles before to after | Draws before to after |
| --- | ---: | ---: | ---: | ---: |
| São Gonçalo | 60/60 | 0/60 missing | 552 to 552 | 7 to 7 |
| Régua footbridge | 219/228 | 0/228 missing | 4860 to 4836 | 2 to 2 |

The after counts probe the dedicated triangles at the authored way grades
because the owned generic deck is masked at mount time. This exercises the
running surface available to the player. The maximum measured contact
error is below 0.01 mm, and the four separate approach strips pass the
road-mesh and collision checks.

The three Round 28 bases were checked again at exact terrain crossings in
all tiers. The deepest edges are continuously below terrain. Their highest
point is below -4.25 m at Mercado Ferreira Borges, -1.60 m at Hospital de
Santo António and -6.24 m at Igreja dos Congregados. The flagged geometry is
the uphill part of the market's retaining platform (-5.62 m), the
hospital's granite plinth (-2.21 m), and the church's lower masonry
under the uphill enclosure (-6.44 m). The above-ground sweep finds no
unsupported base beyond 2 m. All three are retained. The [Porto Vivo survey](https://www.portovivosru.pt/files/uploads/cms/1633513659-pQaDavwS2O.pdf#page=7)
describes the market's granite platform. The [Metro alignment study](https://novaslinhas.metrodoporto.pt/app/uploads/2023/08/006-Hospital-de-Santo-Antonio_web.pdf#page=1)
documents the lower street by the hospital. The [church's account](https://www.igrejacongregados.com/?cat=historia)
documents its surviving frontage and enclosure.

The two side cameras in `tools/qa/cameras/polish-w343-r29.json` point at the
running surfaces from 114 and 186 m. The absolute camera heights are 90
and 95 m ASL. The v11 pose check passed both.

All 520 Norte tests passed with files run sequentially. The national
contact, approach-collision and Ground profile files passed 6, 12 and 13
tests respectively. `bridge-decks.test.js` passed 7 of 8. Its synthetic
Luiz I walking test failed at `player.n > 15` and reproduced with both
Round 29 profiles and their collision width overrides removed in-process.
Integrated capture is pending.

### Round 30

Bragança uses a separate granite atlas profile with average blocks of
0.75 by 0.30 m and narrower mortar joints. The Round 27 granite remains
available to the other sites. The castle change reuses its existing
material slot and geometry.

The deterministic pre-change scan built all 172 registered landmarks at
High. It sorted by `log2(1 + triangles/plan_m²) + 0.15 × materials -
unmappedTriangleFraction`. The plan is the area of projected model faces
in a 0.75 m or coarser raster. The scan counts individually assigned
triangles on materials with no diffuse map, including instanced faces.
It measures mesh complexity, not surface area or quality. Glass and
painted metal can be untextured by design. The second pass screened out
bridge spans, dams, pools and other open sets. It also deferred recently
rebuilt models whose main forms are already present, including Leixões,
Matosinhos Market, Serralves, Bragança Cathedral, Côa and Boa Nova.

| Selected rank | Scan rank | Model | Plan m² | Triangles/m² | Materials | Unmapped triangles | Documented feature addressed |
| ---: | ---: | --- | ---: | ---: | ---: | ---: | --- |
| 1 | 3 | Estádio do Dragão | 60470 | 0.277 | 4 | 12360/16728 | The metal roof now has a deeper continuous fascia over the open concrete portal rhythm. [Martifer project](https://www.martifer.pt/pt/projects/estadio-dragao) and [Porto Innovation Hub](https://portoinnovationhub.pt/fora_portas/estadio-do-dragao/). |
| 2 | 14 | Estádio Municipal de Braga | 32885 | 0.411 | 4 | 3612/13512 | Inset dark press and hospitality rooms sit on the two rear floor plates. The exposed concrete fins and quarry-facing open ends remain visible. [Study of the architect's programme](https://www.academia.edu/94986366/Arquitectura_e_Estrutura_Duas_faces_da_mesma_folha_de_papel) and [Braga visitor inventory](https://centrojuventudebraga.pt/braga/pontosdeinteresse/estadiomunicipaldebraga). |
| 3 | 16 | Estação de São Bento | 7076 | 0.895 | 4 | 2788/6334 | Replaced the upper hall slab face with a recessed window register. Both end pavilions retain their clock silhouette in the far tier. [Marques da Silva archive elevation](https://fims.up.pt/ficheiros/MemoriasConferencia_JorgeColaco_lowres.pdf#page=44). |
| 4 | 19 | Mercado do Bom Sucesso | 8454 | 1.502 | 3 | 8556/12700 | Glazed end screens and their concrete mullions complete the vault. Each screen is clipped to the oblique plan at its end station. [Heritage inventory and plans](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=328007). |
| 5 | 26 | Mosteiro de Tibães | 6427 | 0.937 | 4 | 785/6024 | Upper iron balcony guards and stone sills break the long north range. The eaves course follows the existing convent facade. [Monastery's architectural guide](https://www.mosteirodetibaes.gov.pt/conjunto-monastico/o-mosteiro-e-os-seus-espacos/). |
| 6 | 30 | Mercado do Bolhão | 7871 | 1.778 | 4 | 7136/13998 | The north and side gates read in deep reveals with iron fronts, imposts and lintel courses. The existing south frontispiece remains. [Restoration access drawings](https://portoinnovationhub.pt/wp-content/uploads/2021/03/SbO21-Bolhao.pdf#page=32). |
| 7 | 31 | Pavilhão Rosa Mota | 9059 | 2.737 | 4 | 20840/24793 | The copper dome has a low-contrast patina map and recessed oculi. The revised scan assigns a map to 13,708 previously unmapped triangles. [U.Porto architectural guide](https://museudigital.pt/pt/roteiros/7) and [roof restoration record](https://prt.sika.com/pt/obras-de-referencia/Super-Bock-Arena.html). |
| 8 | 33 | Santuário da Peneda | 5735 | 1.367 | 4 | 1173/7837 | Raking stone mouldings, the upper opening and its flanking sills strengthen the central front between the bell towers. [Architectural inventory](https://viamarianalusogalaica.eu/wp-content/uploads/Fichas-Patrimonio-VMLG.04.pdf#page=9). |

| Site | Near triangles, before to after | Middle | Far | Draw calls, N/M/F unchanged |
| --- | ---: | ---: | ---: | ---: |
| Dragão | 16728 to 17432 | 8280 to 8808 | 2448 to 2844 | 7/6/6 |
| Braga stadium | 13512 to 14184 | 4870 to 5542 | 1642 to 1786 | 6/6/5 |
| São Bento | 6334 to 6490 | 3886 to 4042 | 2062 to 2290 | 7/7/6 |
| Bom Sucesso | 12700 to 12910 | 6196 to 6308 | 2548 to 2624 | 6/6/6 |
| Tibães | 6024 to 6684 | 3227 to 3887 | 1272 to 1284 | 23/23/12 |
| Bolhão | 13998 to 14214 | 8382 to 8751 | 3350 to 3761 | 11/11/9 |
| Rosa Mota | 24793 to 24793 | 13177 to 13177 | 9697 to 9697 | 7/7/7 |
| Peneda | 7837 to 7891 | 4946 to 5000 | 2238 to 2292 | 25/24/19 |

The highest increase is 20.5% at Tibães, middle tier. All registrations,
placement data, declared heights and foundation levels were retained. São
Bento's eight fitted foundation edges still pass the Round 28 thresholds
in all tiers. Its current counts replace just the São Bento row in the
live Round 28 budget fixture. The historical Round 28 audit is unchanged.

Reproduce the inventory with `node test/landmarks-norte/w343-r30-scan.mjs`.
The eight absolute-altitude [approach poses](../../../tools/qa/cameras/polish-w343-r30.json)
range from 15.85 to 35 m and pass the v11 pose check without adjustments.
The Dragão shot is elevated to show the roof fascia. The Round 29 bridge
changes are independent and require their own capture review. Round 30
requires no data integration or tile rebake. Client capture is pending.

All 532 Norte tests passed across the sequential package run and targeted
retests. The 12 Round 30 cases cover masonry scale, deterministic geometry,
the measured LOD ceilings, texture assignment, terrain contacts and camera
poses. `git diff --check` passed. No full suite or benchmark was run.

### Round 31

#### São Gonçalo restoration

Restored the Round 28 spring line, arch profiles, piers, cutwaters and
72.22 m ASL running surface. The dedicated model remains at 552 triangles
and seven draws. The local spring is 4.277 m above the 60 m model datum.
The crown elevations are 70.57, 71.32 and 70.57 m ASL, with rises of
6.293, 7.043 and 6.293 m above the spring. At the centres of the three
openings the uppermost v11 water mesh is at 63.76, 66.41 and 66.41 m ASL.
That gives crown clearances of 6.81, 4.91 and 4.16 m, and 5.81 m from the
uppermost central water surface to the deck. A separate lower water
ribbon crosses the centre at 60.63 m. These clearance measurements use
the baked water meshes.

The [LNEC survey](https://repositorio.lnec.pt/bitstream/123456789/1015413/2/JPEE2022_Sao_Goncalol.pdf#page=5)
reports a 68.70 m granite bridge with a flat deck, spans of 11, 27 and
15.2 m and a width of 5.5 m. The [hydraulic study's elevation](https://pdfs.semanticscholar.org/75aa/3328be059c9ad27cc4b46a3809b0543ac017.pdf#page=8)
also shows a larger central span. The in-game absolute running level
comes from the restored Round 28 placement. The model retains the
original simplified 11/22/11 m spans and restores the original rise.

Way 150016241 and its clipped ownership interval are retained. The
72.22 m pavement activates W354's Round 23 bank shaping through the
existing bridge-line-profile contract. Removed the three short Round 29
Amarante grades so the longer Ground profiles control both junctions.
The Régua footbridge's Round 29 model and contact grades remain intact.
All 60 mounted São Gonçalo deck probes have a hit within 1 cm. The
Ground integration test also checks the longer approaches and lower
riverfront paths.

#### Dam upgrades

Kept the surveyed rings, OSM claims, crest and water controls. The façade
and chute parameters in `w274-plans.js` describe game geometry. The new
industrial details follow public views of the schemes without assigning
survey precision to the windows, roofs or gantry dimensions.

| Site | Exterior treatment | Near triangles | Middle triangles | Far triangles | Draws before to after |
| --- | --- | ---: | ---: | ---: | --- |
| Régua | Raised low roof, recessed window bays and intake openings, gantry on a pair of spillway piers. [CNPG inventory](https://cnpgb.apambiente.pt/content/r%C3%A9gua) | 2494 to 2646 | 1122 to 1274 | 770 to 846 | 6/6/6 to 6/6/6 |
| Crestuma-Lever | Concrete pier rhythm, narrow recessed openings, shallow coping and gantry set beyond the crest road. [CNPG inventory](https://cnpgb.apambiente.pt/content/crestuma-lever) and [operating structure photograph](https://www.edp.com/sites/default/files/document/2025-02/edpON_%252362_0.pdf#page=33) | 3266 to 3446 | 1594 to 1750 | 934 to 1014 | 6/6/6 to 6/6/6 |
| Pocinho | Low surface service building over the underground plant, with recessed façade openings, a roof rim and an exterior gantry. [EDP environmental statement](https://emas.apambiente.pt/sites/default/files/EDP_Decl-Amb-2024_DDR_v04_2731255.pdf#page=12) and [CNPG inventory](https://cnpgb.apambiente.pt/content/pocinho) | 3080 to 3316 | 1488 to 1700 | 868 to 980 | 6/6/6 to 6/6/6 |
| Caniçada | Four concrete chutes with a flared profile and sidewalls let into the original arch. The complementary tunnel is a separate structure. [FEUP paper on the spillways](https://fe.up.pt/shrha/publicacoes/pdf/JHRHA_11as/9_AMoreira_Modela%C3%A7%C3%A3oNum%C3%A9rica.pdf#page=2) | 2776 to 2936 | 1216 to 1320 | 520 to 568 | 6/6/6 to 6/6/5 |

The largest increase is 14.2% at Pocinho in the middle tier. The four
dam cameras frame the new façades or spillway mouths from approximately
174 m. The São Gonçalo camera frames the arches from 114 m. All five
[absolute-altitude cameras](../../../tools/qa/cameras/polish-w343-r31.json)
passed the v11 pose check without movement. Integrate the Norte bridge
contact changes with W354's Round 23 Ground profiles. No registry update
or tile rebake is required. Integrated visual capture is pending.

All 539 Norte tests passed one file at a time, including the 30 W274
geometry and rendered-terrain checks and the seven new Round 31 tests.
The two W354 São Gonçalo integration tests and six W341 bridge contact
tests also passed. `git diff --check` passed. Full suite and benchmarks
were outside the round.

### Round 32

Continued the Round 30 inventory ranking and prioritised buildings read
from a street or square. Cross-checked the earlier W343 camera sets and
notes for dedicated polish. Transport spans, dams, open ensembles and
previously polished monuments did not enter this pass. The ranking is
the original score order from `node test/landmarks-norte/w343-r30-scan.mjs`.
Unmapped triangles are counted by material assignment and include
painted elements and glazing. The figures below are pre-polish.

| Scan rank | Site | Plan m² | Triangles/m² | Materials | Unmapped triangles | Reference and model change |
| ---: | --- | ---: | ---: | ---: | ---: | --- |
| 51 | Palácio da Bolsa | 3581 | 3.435 | 4 | 3759/12301 | Moulded piano nobile window pediments, lintels and granite sill shadows. The eight principal wing bays carry through to the far tier. [Heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70402) |
| 56 | Sé de Braga | 2642 | 3.858 | 3 | 845/10190 | Pilaster impost and capital courses anchor the three west openings. The coarse galilee has a round central span and pointed side spans with visible arch depth. [Heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70462) |
| 73 | Câmara Municipal de Vila Real | 1398 | 5.606 | 5 | 2823/7839 | Granite pilasters, a projecting cornice and bracketed balconies on the central range. Their frames sit outboard of the white render, above the existing paired granite staircase. [Municipal history](https://gremio.cm-vilareal.pt/images/publicacoes/tellus69.pdf#page=19) and [facade photograph](https://pontosdevistas.net/pv/index.php?showimage=1880) |
| 107 | Igreja de São Francisco, Porto | 1294 | 8.422 | 3 | 488/10896 | Eight-lobed Gothic rose tracery in coarse and fine forms, with a simpler version of the Baroque portal at the far tier. The fine tier retains the twisted shafts. [Heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70199) and [U.Porto study](https://repositorio-aberto.up.pt/server/api/core/bitstreams/b428c9dd-543b-4378-9ece-e64addf480eb/content#page=195) |
| 109 | Livraria Lello | 145 | 15.504 | 4 | 2074/2250 | Stepped Neo-Gothic crown, three lancets at every distance and shallow white frontage relief. The historical lettering is tessellated as painted strokes. [Heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=72272) |
| 115 | Largo da Oliveira | 882 | 5.844 | 8 | 823/5154 | Layered granite sill, uprights and branching tracery articulate the retable window. Added a tower string course and retained the Padrão do Salado arches. [Heritage inventory](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=70509) |
| 116 | Sé de Vila Real | 758 | 5.473 | 8 | 286/4150 | Broader granite archivolt fitted behind the pointed inner doorway, with a stone course below the oculus and a cap course on the buttresses. [Cultura Portugal](https://www.culturaportugal.gov.pt/pt/conhecer/local/_drcnorte/se-de-vila-real-igreja-de-sao-domingos/) |
| 134 | Antigos Paços do Concelho, Viana | 163 | 17.189 | 3 | 432/2804 | Thickened granite cornice, balcony modillions and three heraldic reliefs above the open pointed arcade. [Heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70305) |

| Site | Near triangles, before to after | Middle | Far | Draw calls, N/M/F unchanged |
| --- | ---: | ---: | ---: | ---: |
| Palácio da Bolsa | 12301 to 12589 | 4017 to 4305 | 830 to 1022 | 18/18/11 |
| Sé de Braga | 10190 to 10286 | 4402 to 4498 | 1069 to 1165 | 21/17/15 |
| Câmara Municipal de Vila Real | 7839 to 8103 | 5925 to 6189 | 2297 to 2561 | 10/10/10 |
| Igreja de São Francisco | 10896 to 10272 | 2060 to 2108 | 476 to 576 | 19/16/10 |
| Livraria Lello | 2250 to 1768 | 894 to 962 | 340 to 414 | 17/7/7 |
| Largo da Oliveira | 5154 to 5298 | 3720 to 3864 | 1748 to 1892 | 16/16/14 |
| Sé de Vila Real | 4150 to 4431 | 3514 to 3717 | 1859 to 2010 | 16/16/12 |
| Antigos Paços do Concelho, Viana | 2804 to 3128 | 2084 to 2408 | 1052 to 1280 | 5/5/4 |

The maximum increase is 23.1% at the far tier of Palácio da Bolsa.
OSM rings, anchors, rotations, registered heights and foundation geometry
are unchanged. The 17 fitted edges at Largo da Oliveira and 16 at Sé de
Vila Real retain the same signed contact ranges and zero failures in all
three tiers. The raw L0 audit has the same or lower worst excursion in
every category for all eight models. It samples new facade trim and more
points on some existing plinths. The live Round 28 budget fixture updates
only Sé de Vila Real. Its historical audit measurements remain available.

Eight [absolute-altitude cameras](../../../tools/qa/cameras/polish-w343-r32.json)
at approximately 13 to 33 m aim at the changed frontages. The sight lines
were checked against the dedicated mesh and the v11 pose checker passed
all eight without moving them. Runtime integration needs the model files
and camera JSON. The placements, survey sites and tiles need no update.
Integrated visual capture is pending.

All 549 Norte tests passed one file at a time. The Round 32 checks cover
determinism, three-tier budgets, stable height and plan bounds, terrain
contact and absolute camera poses. Full suite and benchmarks were outside
the round.

### Round 33

The Round 30 inventory scan was rerun on the post-Round-32 models. The
remaining unpolished entries that present a subject from a street, square,
or pedestrian approach are listed below. The other unpolished entries are
transport spans and dams. The historic pedestrian bridges were included
for their town-side approaches. For the long bridge and stair ensembles,
the camera focuses on the changed span or court.

| Scan rank | Site | Triangles/m² | Treatment and reference |
| ---: | --- | ---: | --- |
| 38 | Ponte de Trajano | 2.503 | Dressed voussoir bands around the central round-arch bays and stepped pedestals for the two inscribed columns. Retained the deck grade and the clear arch profiles. [Chaves municipal heritage](https://chavespatrimonio.pt/bem-patrimonial/) |
| 39 | Ponte de Lima | 2.169 | The dressed parapet coping and rubble wall follow the existing deck grade. The far tier gains contrasting arch bands on the reviewed river elevation, distinguishing the round Roman bays from the pointed medieval arches. [Municipal inventory](https://www.visitepontedelima.pt/pt/turismo/ponte-romana-e-ponte-medieval/) and [Heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71219) |
| 42 | Escadário dos Remédios | 4.216 | Granite baluster and rail rhythm along the flights with four stylised atlantes under the Pátio dos Reis obelisk. The tread schedule and the terrace grades are retained. [Sanctuary history](https://www.santuarioremedios.pt/santuario) and [parish photographs](https://www.freguesiadelamego.pt/locais-de-interesse/monumentos/santuario-de-nossa-senhora-dos-remedios) |
| 46 | Avenida dos Aliados | 5.158 | The mapped A Juventude point now represents a seated limestone figure, the square plinth, four bronze masks and the small basin. The alignments of the linear pool and walking spaces are retained. [Visit Porto artwork inventory](https://visitporto.travel/pt-PT/poi/5cd04b48f979e000016c55fc) |
| 58 | Elevador do Bom Jesus | 3.859 | Deep stone surrounds and transoms at the lower station, two cream-and-maroon carriage bands and the stone lintel over the uphill portals. Tracks, car mounting and the existing station roof are retained. [Operator history and photographs](https://bomjesus.pt/bom-jesus/elevador-ou-funicular/) and [Braga inventory](https://www.cm-braga.pt/pt/1201/conhecer/historia-e-patrimonio/patrimonio-cultural/patrimonio-edificado/item/item-1-639) |
| 138 | Antigos Paços do Concelho, Guimarães | 17.838 | Silled upper openings with dressed granite jambs, a course between the upper hall and arcade and a plinth under the central figure. Both open arcades retain their passages. [Heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70508) |
| 154 | Misericórdia de Viana | 18.002 | Stepped church portal surround and individual bust reliefs set into the granite balcony fronts of the Casa das Varandas. The loggias and their herms stay open. [Heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70307) |
| 172 | Chafariz da Praça da Rainha | 269.128 | Three receding bowls above the circular tank, with a damp inner lip and deeper carved masks on the larger bowls. [Heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70311) |

| Model | Near triangles, before to after | Middle | Far | Draw calls, before to after |
| --- | ---: | ---: | ---: | --- |
| Trajano | 1464 to 1800 | | | 28 to 28 |
| Ponte de Lima | 3835 to 4051 | 2635 to 2851 | 1290 to 1540 | 4/4/4 to 4/4/4 |
| Escadário dos Remédios | 25612 to 25768 | 13604 to 13760 | 9780 to 9936 | 12/10/10 to 12/10/10 |
| Avenida dos Aliados | 1500 to 1486 | | | 10 to 8 |
| Elevador do Bom Jesus | 6466 to 6778 | 4276 to 4588 | 2866 to 3214 | 14/14/13 to 13/13/13 |
| Antigos Paços, Guimarães | 4766 to 5030 | 3602 to 3866 | 1584 to 1836 | 8/8/4 to 8/8/4 |
| Misericórdia de Viana | 8587 to 9871 | 5593 to 6157 | 1857 to 1941 | 15/14/13 to 15/14/13 |
| Chafariz da Praça da Rainha | 7872 to 9504 | 4208 to 4600 | 1856 to 2080 | 7/6/5 to 7/6/5 |

The biggest increase is 23.0% at Ponte de Trajano. Trajano and Aliados
retain their original single-tier builders. OSM placements, registered
heights and deck or foundation datums are unchanged. The only geometry
bound shifts are millimetre-scale joints and surface relief on the two
bridges. The L0 audit found no new failure class or worsened excursion.
The historic Aliados material budget now includes the limestone material
alongside the bronze. No geometry digest was rebaselined.

The eight [absolute-altitude camera poses](../../../tools/qa/cameras/polish-w343-r33.json)
range from 31.05 to 56.84 m from their intended subject. The headless
camera check uses the mounted landmark mesh, v11 terrain and footprints,
tree envelopes from the Props and Landscape builders, and baked water
surface height for the bridge shots. The pose checker passed all eight
without movement. The stock capture uses a 67° vertical field of view.
Each pose records its intended review angle as `reviewFov`. Use a centred
crop at that angle in the architect review, especially for the two
fountains. Integrated visual capture is pending. No survey, registry
placement or tile integration is needed.

All 559 Norte cases and the 10 directly related walker LOD cases passed
with one test file per Node invocation. The Aliados walker golden remained
valid. The first Norte pass exposed the inherited 26,000-triangle cap for
the near staircase, so the baluster profile was fitted without another
primitive on each post. The retained staircase budget and the explicit
Aliados material count passed the rerun. No full-suite or benchmark run.

## Ember round 1

Selection follows the whole-register ranking in
[quality-norte.md](../../../briefs/quality-norte.md) (ranks are the
pre-R23 snapshot): the eight lowest-ranked models with no dedicated
polish round in the tables above. Rounds 23-33 polished the building
stock, leaving transport spans and dams, so this pass follows the
Round 29/31/33 bridge and dam patterns. OSM rings, anchors, registered
heights and LOD distances are unchanged; all additions reuse the
existing materials and box/beam batches, so draw calls are unchanged
at every tier and quality. Vertical bounds are unchanged; plan bounds
move only by proud fascia/cornice courses (Infante +0.10 m, Rodoviária
da Régua +0.02 m, Valeira powerhouse tier 0 -0.07 m).

| Rank | Model | Treatment |
| ---: | --- | --- |
| 1 | Ponte do Freixo | Ribbed main- and approach-pier shafts, corbel brackets under the crossheads, girder fascia shadow line, concrete deck kerb. |
| 2 | Ponte do Infante | Dressed arch rings on both concrete rib faces, fascia course under the deck edge, abutment pier-head caps. (Maria Pia path unchanged.) |
| 3 | Alto Lindoso | Spillway training walls and gate hoist housings with concrete caps, downstream-face drainage strips, framed powerhouse windows with lintels. |
| 4 | Alto Rabagão | Same arch-dam treatment at its two spillway groups, arch face and powerhouse. |
| 7 | Ponte de São João | Ribbed pier shafts with a mid-height band, crosshead corbels, approach-pier ribs, fascia line and deck kerb. |
| 9 | Carrapatelo | Powerhouse `plantFacade` (recessed window rows, intake screens, roof rim) plus travelling gantry crane and spillway pier-head hoist housings, following Round 31. |
| 10 | Valeira | Same barrage treatment as Carrapatelo. The new crane raises the W274 crest-camera clearance, so its fixture moves to h 119.79 m. |
| 25 | Ponte Rodoviária da Régua | Dressed ring bands on the large arch faces, spandrel face ribs, pier-head cap courses and a deck fascia course. |

High triangles before to after (draws unchanged, shown once):

| Model | Near | Middle | Far |
| --- | ---: | ---: | ---: |
| Freixo (single tier) | 3520 to 4264 (3) | — | — |
| Infante (single tier) | 2364 to 2700 (2) | — | — |
| Alto Lindoso | 3426 to 4014 (6) | 1238 to 1490 (6) | 686 to 734 (6) |
| Alto Rabagão | 8512 to 9256 (6) | 4208 to 4496 (6) | 1592 to 1640 (6) |
| São João (single tier) | 5048 to 5528 (3) | — | — |
| Carrapatelo | 3194 to 3664 (6) | 1458 to 1676 (6) | 762 to 844 (6) |
| Valeira | 2926 to 3254 (6) | 1386 to 1582 (6) | 1010 to 1106 (6) |
| Rodoviária da Régua (single tier) | 6576 to 7524 (2) | — | — |

The largest increase is +23.6% (Alto Lindoso near tier at Low quality);
every quality/tier combination is within +25% of its recorded baseline,
checked deterministically in
[ember-norte-r1.test.js](../../../test/landmarks-norte/ember-norte-r1.test.js)
(triangle budget and growth, exact draw counts, anchor/height, plan and
vertical bounds, rebuild digest) plus the eight absolute-altitude
cameras in [ember-norte-r1.json](../../../tools/qa/cameras/ember-norte-r1.json)
(47-72 m to their targets, all passing the v10 pose check; bridges and
the two barrages look in from over water). Focused runs, one file at a
time: ember-norte-r1 9/9, region index 192/192, w274 30/30,
w343-r31 7/7, w286 17/17, bridge-spans 26/26, bridge-contact-r26 6/6,
polish-r2 30/30, bridge-road-profile 13/13. No browser, rebake, full
suite or benchmark.

Integration request: `test/landmarks/bridge-detail-r28.test.js`
(outside this folder) hardcodes the Freixo mounted model at 3520
triangles and a 2212-triangle fallback budget; the fallback builder
already emits 3364 there in the current tree and the mounted model is
now 4264 at 3 draws. That fixture needs the architect's update; no
other integration is required.

### Architect note on Ember round 1 (2026-12-15)
- Ember's edits to bridges.js (Ponte do Freixo and other spans) and dams.js were reverted: they pushed bridge-detail-r28 over its +25% budget and touched W341/W343 approved work outside the polish scope. Its edits to w274-plans.js are kept. Its test file test/landmarks-norte/ember-norte-r1.test.js was removed from the suite because six of its nine cases asserted the reverted bridge/dam geometry.

## Ember round 5

Selection reruns the Round 30 inventory scan on the current tree
(`node test/landmarks-norte/w343-r30-scan.mjs`, score
`log2(1 + triangles/plan_m²) + 0.15 × materials − unmappedFraction`,
with the audit's opening/trim/tower/roof counts from
`w343-audit.mjs`). Screened out, following the Round 30 precedent and
this round's brief: bridges, viaducts, dams, rail and road structures
(including the funicular/elevator), natural and open ensembles
(stadiums, cruise terminal, pool, garden, Citânia, aqueduct, walls),
contemporary glass/schist buildings deferred in Round 30, the ship
Gil Eannes, monuments under 10 m², every Ember round 1 model, and the
models pinned by the frozen Round 28 exact-budget fixture (which
cannot be edited here). The eight lowest-scoring survivors are
street-presenting buildings. All relief stays inside the surveyed
recess faces (panel relief ≤0.27 m, so every triangle remains inside
the OSM plan; see the containment checks in `w343-r3.test.js`), reuses
existing palette materials, and adds no draw calls at any tier.
Anchors, rotations, OSM footprints, registered heights and plan
bounds are unchanged (the São Francisco threshold lowers the local
bottom by 0.02 m). Earlier polish detail is preserved; every pass
only adds panels/boxes to the existing builders. The largest
triangle increase is +24.7% (Museu do Douro near tier; Matosinhos
Market middle tier +24.7%).

| Landmark (scan rank, triangles/m²) | Added detail | Triangles/draws near · middle · far, before → after |
| --- | --- | --- |
| Mercado Municipal de Matosinhos (15, 1.139) | Concrete sills under every glazed bay, pier capitals on the north front, entrance doors with threshold and a projecting canopy with dark fascia on the north market front | 6104/7 · 4412/7 · 2992/7 → 7328/7 · 5504/7 · 3352/7 |
| Catedral de Bragança (19, 1.499) | Granite sills under the forecourt-arm and nave lights, plinth course, portal threshold, string course and sill course on the west front | 6546/7 · 5946/7 · 4434/7 → 7962/7 · 7362/7 · 4470/7 |
| Teatro Jordão (38, 2.362) | Entrance canopy slab with dark underside over the west foyer glazing, glazed central door with threshold, sills under the upper lights, dentil course under the cornice, sill course on the attic and stage house | 3380/7 · 2588/7 · 1748/7 → 3992/7 · 3200/7 · 1904/7 |
| Batalha Centro de Cinema (40, 3.191) | Marquee slab with red fascia over the foyer entrance, granite threshold, sills under the tall foyer lights, poster vitrines in the end ground-floor bays, red corner blade sign | 2944/5 · 2200/5 · 928/4 → 3184/5 · 2440/5 · 928/4 |
| Teatro Municipal Rivoli (44, 5.127) | Poster cases flanking the entrance screen, red canopy fascia, entrance threshold, sills under the upper foyer lights, pier capitals at the intermediate belt, fly-tower sill | 8462/6 · 6350/6 · 2954/6 → 9194/6 · 6554/6 · 3074/6 |
| Mosteiro de Arouca (47, 2.685) | Granite plinth course and corner quoins on the long convent fronts, sparse dentil course under the eaves belt, north portal threshold, belfry sill and string course on the church tower | 17748/8 · 10988/8 · 5725/8 → 19824/8 · 11564/8 · 6025/8 |
| Museu do Douro (52, 3.745) | Granite sills under the upper windows, lintels over the ground-floor openings, dressed thresholds at the river/street doors, corner quoins, dentil course under the eaves belt, sill course on the exhibition hall | 6562/6 · 4318/6 · 3490/6 → 8182/6 · 4978/6 · 3646/6 |
| Convento de São Francisco, Guimarães (53, 3.350) | Portal threshold, granite string course and oculus sill on the west front, plinth courses and dressed corner quoins on the convent ranges, belfry sill and corner strips on the tower | 13354/6 · 6518/6 · 4026/6 → 14350/6 · 7514/6 · 4110/6 |

Deterministic checks in
[ember-r5.test.js](../../../test/landmarks-norte/ember-r5.test.js)
(recorded High bases, +25% caps per tier, exact draw counts, anchor,
plan/height bounds, rebuild digest, camera distances). The eight
absolute-altitude [cameras](../../../tools/qa/cameras/ember-norte-r5.json)
(time 15, 2026-06-21) stand 30.9–35.5 m from their facade targets and
pass `tools/qa/pose-check.mjs` 8/8 with nothing between camera and
model. Focused runs, one file at a time: ember-r5 9/9, region index
192/192, w343-r3 185/185 (survey containment), w343 8/8, w286 17/17.
No browser, rebake, full suite or benchmark. Integrated visual
capture remains with the architect.

## Ember round 6

Selection reruns the Round 30 inventory scan on the current tree
(`node test/landmarks-norte/w343-r30-scan.mjs`, score
`log2(1 + triangles/plan_m²) + 0.15 × materials − unmappedFraction`,
with the audit's opening/trim/tower/roof counts from
`w343-audit.mjs`), following the Ember round 5 method. Screened out:
bridges, viaducts, dams, rail and road structures (including the
funicular, elevator and station buildings), natural and open
ensembles (`kind: set/structure` — Peneda, Palácio de Cristal,
Escadário dos Remédios, Avenida dos Aliados, Citânia, Feira castle,
aqueduct, walls — plus the stadium bowls, cruise terminal, pool and
garden), the contemporary buildings deferred in Round 30 (Serralves,
Côa, Boa Nova, Edifício Transparente, Leixões terminal), the ship
Gil Eannes, monuments under 10 m², every Ember round 1 and round 5
model, and the models pinned by the frozen exact-budget fixtures
(Round 27 exact counts, e.g. Castelo do Queijo at scan rank 61 and
Tibães' neighbour Travanca; Round 28 exact budgets, 42 models
including São Bento, Alfândega and Coliseu). The eight
lowest-scoring survivors are street-presenting buildings. All relief
stays on existing wall faces (recessed panels flush with the surveyed
line, or within the protrusion of the existing frontage bands),
reuses existing palette materials and adds no draw calls at any tier
or quality. Anchors, rotations, OSM footprints and registered
heights are unchanged; the only plan-bound movement is Tibães'
plinth strip (+0.053 m on the public facade, inside the Round 30
tolerance). Earlier polish detail is preserved; every pass only adds
panels and boxes to the existing builders. The largest triangle
increase is +16.6% (Mercado do Bom Sucesso middle tier); the far
tiers of Bom Sucesso, Tibães and the Bolsa are unchanged because
their Round 30/32 far-tier headroom is already nearly spent.

| Landmark (scan rank, triangles/m²) | Added detail | Triangles/draws near · middle · far, before → after |
| --- | --- | --- |
| Mercado do Bom Sucesso (18, 1.527) | White sills under the glazed bays of the long fronts (concrete lintels under the belt course at the near tier), glazed entrances with posts, threshold and projecting canopy fascia at the centre of each long front, concrete transom band across the glazed vault ends | 12910/6 · 6308/6 · 2624/6 → 14644/6 · 7356/6 · 2624/6 |
| Mosteiro de Tibães (26, 1.040) | Granite plinth course and ledge sills under the ground-floor lights of the long convent facade (ledge tops at the near tier), sills under the church upper lights, portal threshold step, frontispiece corner finials and granite chimney stacks with caps on the long convent ranges (near tier) | 6684/23 · 3887/23 · 1284/12 → 7146/23 · 4025/23 · 1284/12 |
| Mercado do Bolhão (30, 1.806) | Granite sills under every ground-floor bay, iron gates with granite thresholds and sign fascias closing the entrance bays, finial balls on the south frontispiece piers (near tier), granite ventilation stacks with caps on the two longitudinal roof ridges | 14214/11 · 8751/11 · 3761/9 → 15606/11 · 9903/11 · 3857/9 |
| Palácio da Bolsa (49, 3.515) | Granite pilaster strips and a plinth beam on the rusticated front, sills and lintels on the upper lights, lanterns under the portico arches (near/middle); dark windows with granite sills inside the side arch outlines and side string courses (near only) | 12589/18 · 4305/18 · 1022/11 → 14173/18 · 4905/18 · 1022/11 |
| Sé de Braga (55, 3.894) | Lancets with granite sills in the aisle walls, frontispiece pilasters, string course and window/oculus sills, slit lights with sills (and corner quoins at nearer tiers) on the belfry shafts, galilee pier plinths and entrance step (near) | 10286/21 · 4498/17 · 1165/15 → 10826/21 · 4930/17 · 1261/15 |
| Basílica de São Bento da Porta Aberta (66, 8.918) | Granite buttress strips on the side bay divisions and a granite plinth course on the side/east walls, granite thresholds under the three west portals, slit lights with granite sills on the bell tower shaft | 4966/7 · 3962/7 · 2670/7 → 5278/7 · 4274/7 · 2742/7 |
| Cine-Teatro de Fafe (69, 5.483) | Lioz sills under the arched front lights, ground-floor pilaster strips, poster cases flanking the entrance, entrance threshold and sign fascia, Juliet balusters under the upper front windows (near), lioz stage-house chimney with stone cap on the ridge | 5552/7 · 4708/7 · 2088/7 → 6164/7 · 5032/7 · 2112/7 |
| Theatro Circo (70, 5.518) | Granite sills under the ground-floor arches of the Avenida front, entrance threshold and poster cases on the entrance piers, dentil course under the pediment, granite pilaster strips on the side bay divisions, granite roof vent stacks with caps on the ridge | 10978/6 · 7438/6 · 1850/6 → 11686/6 · 8062/6 · 1898/6 |

Deterministic checks in
[ember-r6.test.js](../../../test/landmarks-norte/ember-r6.test.js)
(recorded High bases per tier, +25% caps per tier, exact draw counts,
anchor, per-tier plan/height bounds, rebuild digest, camera
distances). The eight absolute-altitude
[cameras](../../../tools/qa/cameras/ember-norte-r6.json)
(time 15, 2026-06-21) stand 31.3–35.5 m from their facade targets and
pass the pose check with nothing between camera and model (verified
against the final geometry). Focused runs, one file at a time:
ember-r6 9/9, region index 192/192, w343-r30 12/12, w343-r32 10/10,
w343-r3 185/185 (survey containment and attachment), ember-r5 9/9,
w343 8/8. No browser, rebake, full suite or benchmark. Integrated
visual capture remains with the architect.

## Ember round 7

Selection reruns the Round 30 inventory scan on the current tree
(`node test/landmarks-norte/w343-r30-scan.mjs`, score
`log2(1 + triangles/plan_m²) + 0.15 × materials − unmappedFraction`,
with the audit's opening/trim/tower/roof counts from
`w343-audit.mjs`), following the Ember round 5 and 6 method. Screened
out: bridges, viaducts, dams, rail and road structures (including the
funicular, elevator and station buildings), natural and open
ensembles (`kind: set/structure` — Peneda, Palácio de Cristal,
Escadário dos Remédios, Avenida dos Aliados, Citânia, Feira castle,
aqueduct, walls — plus the stadium bowls, cruise terminal, pool and
garden), the contemporary buildings deferred in Round 30 (Serralves
museum, Côa, Boa Nova, Edifício Transparente, Leixões terminal), the
ship Gil Eannes, monuments under 10 m², every Ember round 1, 5 and 6
model, and the models pinned by the frozen exact-budget fixtures
(Round 27 exact counts and Round 28 exact budgets). The eight
lowest-scoring survivors are street-presenting buildings. All relief
stays on existing wall faces (recessed panels flush with the surveyed
line, or inside the existing frontage envelope on the Vila Real town
hall), reuses existing palette materials and adds no draw calls at
any tier or quality. Anchors, rotations, OSM footprints, registered
heights and plan bounds are unchanged (measured bounds identical at
every tier). Earlier polish detail is preserved; every pass only adds
panels and boxes to the existing builders. The largest triangle
increase is +24.0% (Pombeiro near tier); the far tier of Carrancas is
unchanged because its street-range far tier already carries the full
plain elevation. Vila Real's middle tier is additionally capped by
the standing W264 per-tier budget (6400 triangles; now 6345), so its
middle tier keeps only the wing and centre sills while the near tier
carries the full pass, and it also stays inside its Round 32 caps.

| Landmark (scan rank, triangles/m²) | Added detail | Triangles/draws near · middle · far, before → after |
| --- | --- | --- |
| Casa de Serralves (67, 8.900) | Granite sills under every light (garden fronts at the far tier too), white lintels over the garden lights, granite pilasters on the ground-floor garden bay divisions, granite string course above the plinth and white dentils under the garden eave bands | 8646/4 · 6402/4 · 2322/4 → 10470/4 · 7482/4 · 2634/4 |
| Palácio dos Carrancas (73, 6.073) | Granite pilasters on the bay divisions of the low galleries and street fronts, granite thresholds at the street entries, plinth courses on both ranges, corner quoins on the long street-range edges and dentils under the cornice bands | 13808/6 · 7848/6 · 2912/6 → 16976/6 · 8580/6 · 2912/6 |
| Igreja Matriz de Vila do Conde (74, 5.389) | Granite sills and lintels for the nave lights with capitals on the pilaster strips, granite plinth course along the nave walls, threshold at the west door, front pilaster capitals and eave dentils, tower-light lintels and corner strips, belfry-arch sills, tower quoins and a sill under the clock dial | 6696/7 · 4560/7 · 3064/7 → 8220/7 · 5604/7 · 3244/7 |
| Câmara Municipal de Vila Real (76, 5.792) | Granite sills and lintels for the wing windows, thresholds at the ground-floor openings, pilaster strips between the wing bays, a dentil course under the eaves cornice, a front plinth course, sills under the centre and side windows (middle tier capped by the W264 budget) | 8103/10 · 6189/10 · 2561/10 → 9435/10 · 6345/10 · 2681/10 |
| Igrejas do Carmo e dos Carmelitas (77, 5.834) | Granite pilasters dividing the azulejo street wall, threshold at the Carmo door, capital blocks on the front pilasters, a sill under the lower Carmo arch and dentils under its cornice, convent thresholds and bay pilasters with cornice dentils and plinth, house sills, quoins and plinth | 5608/7 · 3812/7 · 2488/7 → 6280/7 · 4280/7 · 2536/7 |
| Mosteiro de Santa Maria de Pombeiro (81, 6.064) | Threshold and capitals at the west portal, lintels over the convent windows with pilasters on the bay divisions, plinth course and belt dentils on the long elevations, a sill under the west rose, lancet sills and belt dentils on the church, nave-light sills, belfry sills and tower quoins | 15714/7 · 12778/7 · 8138/7 → 19482/7 · 14974/7 · 8294/7 |
| Santuário do Sameiro (84, 6.240) | Granite threshold at the entry arch with cornice dentils, sills and lintels for the side arches, a plinth course around the podium walls, belfry-arch sills and corner quoins on both tower shafts | 9474/7 · 6030/7 · 4044/7 → 10902/7 · 7338/7 · 4320/7 |
| Reitoria da Universidade do Porto (88, 6.782) | Granite sills under the portico arches, deep lintel course over the upper sash windows of the outer fronts, plinth course at the foot of the walls, corner quoins on the outer fronts and dentils under the eaves band | 29738/7 · 7474/6 · 3354/6 → 36194/7 · 8926/6 · 3678/6 |

Deterministic checks in
[ember-r7.test.js](../../../test/landmarks-norte/ember-r7.test.js)
(recorded High bases per tier, +25% caps per tier plus the Round 32
caps for Vila Real, exact draw counts, anchor, per-tier plan/height
bounds, rebuild digest, camera distances). The eight
absolute-altitude
[cameras](../../../tools/qa/cameras/ember-norte-r7.json)
(time 15, 2026-06-21) stand about 34 m from their facade targets and
pass `tools/qa/pose-check.mjs` on both tiles-v10 and tiles-v11 with
nothing between camera and model; the Carmo pose views the azulejo
street wall on a south-east diagonal clear of the opposite frontage.
Focused runs, one file at a time: ember-r7 9/9, region index 192/192,
w343-r3 185/185 (survey containment and attachment), w343-r2 7/7,
w343-r32 10/10, w264 12/12, ember-r6 9/9. No browser, rebake, full
suite or benchmark. Integrated visual capture remains with the
architect.

## Ember round 8

Selection reruns the Round 30 inventory scan on the current tree
(`node test/landmarks-norte/w343-r30-scan.mjs`, score
`log2(1 + triangles/plan_m²) + 0.15 × materials − unmappedFraction`,
with the audit's opening/trim/tower/roof counts from
`w343-audit.mjs`), following the Ember round 5, 6 and 7 method.
Screened out: bridges, viaducts, dams, rail and road structures
(including the funicular, elevator and station buildings), natural
and open ensembles (`kind: set/structure` — Peneda sanctuary,
Palácio de Cristal, Escadário dos Remédios, Avenida dos Aliados,
Citânia, Feira castle, aqueduct, walls — plus the stadium bowls
(including Estádio do Dragão at scan rank 3), cruise terminal, pool
and garden), the contemporary buildings deferred in Round 30
(Serralves museum, Côa, Boa Nova, Edifício Transparente, Leixões
terminal), the ship Gil Eannes, monuments under 10 m², every Ember
round 1, 5, 6 and 7 model, and the models pinned by the frozen
exact-budget fixtures (Round 27 exact counts and Round 28 exact
budgets). The eight lowest-scoring survivors are street-presenting
buildings. All relief stays on existing wall faces (recessed panels
flush with the surveyed line, or inside the existing frontage
envelope on São Francisco and Lello), reuses existing palette
materials and adds no draw calls at any tier or quality. Anchors,
rotations, OSM footprints, registered heights and plan bounds are
unchanged (measured bounds identical at every tier). Earlier polish
detail is preserved; every pass only adds panels and boxes to the
existing builders. The largest triangle increase is +22.0%
(Kadoorie near tier); the far tiers of Lello, Vidago and São
Francisco are unchanged — Lello's far tier already sits inside its
Round 32 cap (now 414/425, with the middle tier at 1046/1117), and
Vidago's whole-model total is capped by the region index budget
(59,676 of 60,000 triangles across tiers, so its pass is limited to
the long east front plus nine chimney stacks on the lower mansard
plateaus).

| Landmark (scan rank, triangles/m²) | Added detail | Triangles/draws near · middle · far, before → after |
| --- | --- | --- |
| Livraria Lello (84, 12.183) | White cornice under the stepped crown, colonnettes flanking the central lancet, white sill ledge under the three lancets, dark sills under the side lancets, entrance threshold step, dentil row under the cornice and capital blocks on the front strips (near tier); far tier unchanged inside its Round 32 cap | 1768/17 · 962/7 · 414/7 → 1984/17 · 1046/7 · 414/7 |
| Mosteiro de Paço de Sousa (88, 6.954) | Granite sills under the church lancets, upper convent sash windows, nave lancets and crossing lights, hood lintels over the church and nave arches, granite plinth course and corner quoins on the church and convent fronts, dentils under the eaves band (near tier), sill ledge under the west rose window | 16230/7 · 12982/7 · 5906/7 → 19758/7 · 15346/7 · 7034/7 |
| Bom Jesus de Matosinhos (89, 7.687) | Granite sills under both west lights and the leaf sash windows, lintels over the upper west and leaf lights, threshold at each leaf door, dentils under the leaf door band, sills and lintels under the nave side windows; far tier gains the nave pilasters, plinth and string course | 10378/7 · 5886/7 · 2522/7 → 11230/7 · 6738/7 · 2906/7 |
| Vidago Palace Hotel (91, 13.659) | White sills under the undressed sashes of the two upper floors of the long east front, white lintels over the upper east-front sashes (near tier), nine white chimney stacks with iron caps on the lower mansard plateaus (near tier) | 26584/7 · 23076/7 · 8264/6 → 27904/7 · 23508/7 · 8264/6 |
| Sinagoga Kadoorie (93, 9.453) | Granite threshold step under the entrance arch, sills under the flanking front lights, dentils under the front granite band, granite pilasters on the side bay divisions, sills under the lower side lights, hood lintels over the side arches (nearer tiers), dentils under the side eaves belt (near tier), granite sill course under the turret drum lights | 4908/8 · 3800/8 · 2284/7 → 5988/8 · 4628/8 · 2620/7 |
| Congregados, Porto (101, 7.479) | Granite sills and lintels on the azulejo front lights (lower side, upper side and upper central), threshold at the central arch, plinth segments flanking the arch, dentils under the top granite band, sills and lintels under the flank sash windows, flank plinth course and dentils under the flank band | 4880/6 · 3428/6 · 1652/6 → 5612/6 · 4160/6 · 2000/6 |
| Igreja de São Francisco, Porto (103, 7.940) | Granite string course under the west gable, sill ledge under the rose window, portal threshold step, dentils under the portal entablature, buttress cap slabs at the nearer tiers, granite sills under the aisle and clerestory lancets (near tier), sills and lintels on the bell-tower annex windows | 10272/19 · 2108/16 · 576/10 → 10704/19 · 2444/16 · 576/10 |
| Santuário da Penha (104, 7.569) | Granite sills under the side and end lights and lintels over their lioz heads, granite plinth courses on the lower side fronts and the upper volume, dentils under the lower eaves (near tier), lintels over the upper side lights, threshold step at the west portal, lioz sill course under the belfry openings | 4624/5 · 3280/5 · 928/5 → 5500/5 · 3856/5 · 976/5 |

Deterministic checks in
[ember-r8.test.js](../../../test/landmarks-norte/ember-r8.test.js)
(recorded High bases per tier, +25% caps per tier plus the Round 32
caps for Lello and São Francisco, exact draw counts, anchor,
per-tier plan/height bounds, rebuild digest, camera distances). The
eight absolute-altitude
[cameras](../../../tools/qa/cameras/ember-norte-r8.json)
(time 15, 2026-06-21) stand 33.6–35.5 m from their facade targets
and pass `tools/qa/pose-check.mjs` 8/8 with nothing between camera
and model. Focused runs, one file at a time: ember-r8 9/9, region
index 192/192, w343-r3 185/185 (survey containment and attachment),
w343-r2 7/7, w343-r32 10/10, w236 8/8, ember-r5 9/9, ember-r6 9/9,
ember-r7 9/9. No browser, rebake, full suite or benchmark.
Integrated visual capture remains with the architect.

## Ember round 9

Selection reruns the Round 30 inventory scan on the current tree
(`node test/landmarks-norte/w343-r30-scan.mjs`, score
`log2(1 + triangles/plan_m²) + 0.15 × materials − unmappedFraction`,
with the audit's opening/trim/tower/roof counts from
`w343-audit.mjs`), following the Ember round 5, 6, 7 and 8 method.
Screened out: bridges, viaducts, dams, rail and road structures
(including the funicular, elevator and station buildings), natural
and open ensembles (`kind: set/structure` — Peneda sanctuary,
Palácio de Cristal, Escadário dos Remédios, Avenida dos Aliados,
Citânia, Feira castle, aqueduct, walls, Corpus Christi, Salzedas and
Grijo — plus the stadium bowls including Estádio do Dragão at scan
rank 3, cruise terminal, pool and garden), the natural rock house
Casa do Penedo, the contemporary buildings deferred in Round 30
(Serralves museum, Côa, Boa Nova, Edifício Transparente, Leixões
terminal), the ship Gil Eannes, monuments under 10 m², every Ember
round 1, 5, 6, 7 and 8 model, and the models pinned by the frozen
exact-budget fixtures (Round 27 exact counts and Round 28 exact
budgets). The eight lowest-scoring survivors are street-presenting
buildings. All relief stays on existing wall faces (recessed panels
flush with the surveyed line, or inside the existing frontage
envelope), reuses existing palette materials and adds no draw calls
at any tier or quality. Anchors, rotations, OSM footprints,
registered heights and plan bounds are unchanged (measured bounds
identical at every tier). Earlier polish detail is preserved; every
pass only adds panels and boxes to the existing builders. The
largest triangle increase is +22.9% (São Nicolau near tier).

| Landmark (scan rank, triangles/m²) | Added detail | Triangles/draws near · middle · far, before → after |
| --- | --- | --- |
| Casa-Museu de Camilo Castelo Branco (103, 15.313) | Red sill ledges under the north ground and upper lights, hood lintels over the upper sashes, thresholds at the north doors and pilaster strips on the north bay divisions (near/middle tiers), red plinth course on every wall, dormer sills and lintels, two red chimney stacks with caps on the south roof slope | 3368/5 · 2552/5 · 1112/5 → 3860/5 · 3044/5 · 1280/5 |
| São Miguel do Castelo, Guimarães (109, 9.398) | Granite threshold, pilasters, slit-light sill and gable string course at the west portal, sill under the east arch, lintels over the side slit lights, buttress strips on the nave sides (near tier), granite plinth courses on the body and choir walls, choir slit sill (near tier) | 1808/5 · 992/5 · 448/5 → 2132/5 · 1172/5 · 520/5 |
| Palácio da Brejoeira (110, 10.404) | Granite sill ledges under the ground sashes, hood lintels over the upper sashes and pilaster strips on the show-front bay divisions (near/middle tiers), plinth course, dentils under the belt band (near tier), sills and lintels on the corner-tower sashes, four granite chimney stacks with caps on the main roof slopes | 17042/6 · 10050/6 · 2386/6 → 20738/6 · 12282/6 · 2578/6 |
| Teatro Nacional São João (116, 9.984) | Granite threshold ledges under the front doors, poster cases on the piers between the doors, lioz sills and lintels on the attic lights, granite sill ledges under the side ground and middle sashes with lintels over the top sashes, lioz plinth courses and a near-tier dentil row under the top ledge | 14736/7 · 8058/7 · 2070/7 → 17256/7 · 9246/7 · 2106/7 |
| Igreja de São Nicolau, Porto (119, 9.616) | Granite sills under the azulejo-front lights and a lintel over the upper light, door threshold step, sills and lintels on the flanking and centre lights, sills and lintels on the side lights, granite plinth course, near-tier dentils under the top band and a sill course under the gable crown | 4300/6 · 2772/6 · 1436/6 → 5284/6 · 3372/6 · 1520/6 |
| Basílica de São Torcato (124, 11.036) | Lioz threshold steps at the front portals, lintels over the upper front openings and front lancets, pilaster strips between the portals, lioz plinth courses on the side and rear walls, sill course under the west rose, pilasters on the upper nave bay divisions and dentils under the upper nave band | 18362/6 · 14130/6 · 8962/6 → 20306/6 · 16074/6 · 9142/6 |
| Igreja dos Santos Passos, Guimarães (126, 11.106) | Granite door threshold and plinth course on the front, sill under the ground arch, sill under the rose, lintel over the upper arch and a front string course, slit lancets with granite frames in the two plain front bays, pediment sill course with dentils and corner lancets | 9858/7 · 5702/7 · 2338/7 → 10410/7 · 6254/7 · 2362/7 |
| Câmara Municipal do Porto (129, 12.597) | Lioz threshold steps under the front arches, sill ledges and lintels on the non-front ground sashes, pilasters on the non-front bay divisions (near tier), lintel course over the top sashes, plinth courses, near-tier dentils under the top band on the non-front walls, lintels over the belfry arches and a sill course under the clock dial | 28244/7 · 11816/7 · 5672/6 → 32336/7 · 14228/7 · 5924/6 |

Deterministic checks in
[ember-r9.test.js](../../../test/landmarks-norte/ember-r9.test.js)
(recorded High bases per tier, +25% caps per tier, exact draw
counts, anchor, per-tier plan/height bounds, rebuild digest, camera
distances). The eight absolute-altitude
[cameras](../../../tools/qa/cameras/ember-norte-r9.json)
(time 15, 2026-06-21), generated by
[ember-r9-cameras.mjs](../../../test/landmarks-norte/ember-r9-cameras.mjs),
stand 38–57 m from their facade targets and pass the round 33
unobstructed sight-line check (terrain, buildings, trees, water and
the model's own triangles) on both tiles-v10 and tiles-v11.
Focused runs, one file at a time: ember-r9 9/9, region index
192/192, w343-r3 185/185 (survey containment and attachment),
w343-r2 7/7, w343 8/8, w343-r27 38/38, w343-r28 6/6, w343-r29 3/3,
w343-r30 12/12, w343-r31 7/7, w343-r32 10/10, w343-r33 10/10,
w236 8/8, ember-r5 9/9, ember-r6 9/9, ember-r7 9/9, ember-r8 9/9.
No browser, rebake, full suite or benchmark. Integrated visual
capture remains with the architect.

## Ember round 10

Selection reruns the Round 30 inventory scan on the current tree
(`node test/landmarks-norte/w343-r30-scan.mjs`, score
`log2(1 + triangles/plan_m²) + 0.15 × materials − unmappedFraction`,
with the audit's opening/trim/tower/roof counts from
`w343-audit.mjs`), following the Ember round 5, 6, 7, 8 and 9
method. Screened out: bridges, viaducts, dams, rail and road
structures (including the funicular, elevator and station
buildings), natural and open ensembles (`kind: set/structure` —
Peneda sanctuary, Palácio de Cristal, Escadário dos Remédios,
Avenida dos Aliados, Citânia, Feira castle, aqueduct, walls,
Corpus Christi, Salzedas and Grijo — plus the stadium bowls
including Estádio do Dragão at scan rank 3, cruise terminal, pool
and garden), the natural rock house Casa do Penedo, the
contemporary buildings deferred in Round 30 (Serralves museum,
Côa, Boa Nova, Edifício Transparente, Leixões terminal), the ship
Gil Eannes, monuments under 10 m² (Farol de Regufe, 9 m²), every
Ember round 1, 5, 6, 7, 8 and 9 model, and the models pinned by
the frozen exact-budget fixtures (Round 27 exact counts and
Round 28 exact budgets). The eight lowest-scoring survivors are
street-presenting buildings. All relief stays inside the surveyed
plan (recessed panels flush with the surveyed line, or behind the
existing frontage envelope on Guimarães), reuses existing palette
materials and adds no draw calls at any tier or quality. Anchors,
rotations, OSM footprints, registered heights and plan bounds are
unchanged (measured bounds identical at every tier). Earlier
polish detail is preserved; every pass only adds panels and boxes
to the existing builders. The largest triangle increase is +21.8%
(Freixo middle tier). Guimarães also stays inside its Round 33
caps (5570/5957, 4094/4502, 1872/1980).

| Landmark (scan rank, triangles/m²) | Added detail | Triangles/draws near · middle · far, before → after |
| --- | --- | --- |
| Museu dos Biscainhos (130, 14.414) | Granite pilaster strips full height on the street bay divisions, hood lintels over the ground sashes, threshold step at the carriage arch, granite plinth course on the street fronts, dentil row under the first-floor string band (near/middle) and three granite chimney stacks with caps on the hip slopes | 13864/6 · 10580/6 · 3760/6 → 14968/6 · 11456/6 · 4060/6 |
| Palácio de Mateus (131, 14.079) | Granite sill ledges under the ground sashes, hood lintels over them, threshold at the central arch and pilaster strips on the bay divisions (near tier), dentil row under the first-floor string band (near/middle), granite plinth course on every wall and four chimney stacks with caps on the wing roof slopes | 21446/6 · 10220/6 · 2312/6 → 25910/6 · 11924/6 · 2588/6 |
| Igreja de Castro de Avelãs (134, 24.320) | Granite threshold step and hood course over the west portal, granite sills and lintels on the nave side lights, brick buttress strips on the side bay divisions, tile cornice course over the apse blind arcades, tile sill course under the upper blind arcade and lintel course over its crowns, granite plinth course | 7483/8 · 6027/8 · 4307/8 → 8719/8 · 7263/8 · 4763/8 |
| Palácio do Freixo (137, 15.692) | Granite threshold steps under the Douro arches, sill ledges under the ground-floor sashes, stone balconies on the Douro-front upper sashes, eaves cornice ledge and plinth course at the white storey base, granite sills and lintels on the corner-pavilion sashes and two chimney stacks with caps on the main roof slope | 12878/6 · 9046/6 · 4878/6 → 15350/6 · 11014/6 · 5310/6 |
| Café Majestic (138, 17.850) | Granite threshold ledge and lioz keystone at the entrance arch, lioz plinth course and corner quoins on the front, lioz pilasters between the upper front lights, corbels under the front balconies with hood lintels over the lower-row sashes, granite dentils under the top ledge (middle tier), and lioz sills, lintel, string course and pilasters on the side elevation (Majestic branch only; Pérola do Bolhão unchanged) | 3464/7 · 2366/7 · 466/7 → 3800/7 · 2810/7 · 502/7 |
| Torre Lidador (139, 29.582) | Iron corner fins full height on every facet end, sparser iron spandrel belts at the middle tier, two iron crown rails and crown-facet mullions (near tier), and an iron entrance canopy fascia with posts on the glazed end facets | 16440/7 · 9804/7 · 6168/7 → 18456/7 · 11916/7 · 6840/7 |
| Santuário de Santa Luzia (140, 17.947) | Granite threshold steps under the ground arches and pilaster strips on their bay divisions, granite string course over the ground arches, lioz sill under the rose windows, corner quoins, granite dentils under the lioz frieze (near tier), granite plinth courses, and granite sills, lintels and flanking pilasters on the high lancets of the plain walls | 15738/6 · 10318/6 · 3124/6 → 17526/6 · 11434/6 · 3304/6 |
| Antigos Paços de Guimarães (141, 18.826) | Granite pilaster strips with capitals between the upper windows, stacked corner quoins, pier-foot plinths at the internal arcade piers, dentil row under the eaves cornice (near tier) and corbels under the figure pedestal (Guimarães branch only; Viana unchanged) | 5030/8 · 3866/8 · 1836/4 → 5570/8 · 4094/8 · 1872/4 |

Deterministic checks in
[ember-r10.test.js](../../../test/landmarks-norte/ember-r10.test.js)
(recorded High bases per tier, +25% caps per tier, exact draw
counts, anchor, per-tier plan/height bounds, rebuild digest,
camera distances). The eight absolute-altitude
[cameras](../../../tools/qa/cameras/ember-norte-r10.json)
(time 15, 2026-06-21), generated by
[ember-r10-cameras.mjs](../../../test/landmarks-norte/ember-r10-cameras.mjs),
stand 38–48 m from their facade targets and pass the round 33
unobstructed sight-line check (terrain, buildings, trees, water
and the model's own triangles) on both tiles-v10 and tiles-v11.
Focused runs, one file at a time: ember-r10 9/9, region index
192/192, w343-r3 185/185 (survey containment and attachment),
w264 12/12, w343-r33 10/10 (including the Guimarães terrain
audit), ember-r9 9/9. No browser, rebake, full suite or
benchmark. Integrated visual capture remains with the architect.

## Ember round 11

Selection reruns the Round 30 inventory scan on the current tree
(`node test/landmarks-norte/w343-r30-scan.mjs`, score
`log2(1 + triangles/plan_m²) + 0.15 × materials − unmappedFraction`,
with the audit's opening/trim/tower/roof counts from
`w343-audit.mjs`), following the Ember round 5, 6, 7, 8, 9 and 10
method. Screened out: bridges, viaducts, dams, rail and road
structures (including the funicular, elevator and station
buildings), natural and open ensembles (`kind: set/structure` —
Peneda sanctuary, Palácio de Cristal, Escadário dos Remédios,
Avenida dos Aliados, Citânia, Feira castle, aqueduct, walls,
Corpus Christi, Salzedas and Grijo — plus the stadium bowls
including Estádio do Dragão at scan rank 3, cruise terminal, pool
and garden), the natural rock house Casa do Penedo, the
contemporary buildings deferred in Round 30 (Serralves museum,
Côa, Boa Nova, Edifício Transparente, Leixões terminal), the ship
Gil Eannes, monuments under 10 m² (Farol de Regufe, 9 m²), every
Ember round 1, 5, 6, 7, 8, 9 and 10 model, the models pinned by
the frozen exact-budget fixtures (Round 27 exact counts and
Round 28 exact budgets), and the models whose Round 30/32/33
budget baselines already bind their LOD totals. The eight
lowest-scoring survivors are street-presenting buildings. All
relief stays inside the surveyed plan (recessed panels flush with
the surveyed line, chimney stacks inside the mapped roof area),
reuses existing palette materials and adds no draw calls at any
tier or quality. Anchors, rotations, OSM footprints, registered
heights and plan and vertical bounds are unchanged (measured
bounds identical at every tier). Earlier polish detail is
preserved; every pass only adds panels and boxes to the existing
builders. The largest triangle increase is +24.2% (Graça middle
tier). The Graça far tier is unchanged because its instanced
granite batch is absent there at baseline, so a far-tier plinth
would add a draw call; the Domus middle tier gains only its
threshold steps and chimney, and the Pérola far tier only its
side string course, for the same budget reason. The Pérola pass
touches only its own branch of the shared shops builder; the
Café Majestic model's counts are identical before and after.

| Landmark (scan rank, triangles/m²) | Added detail | Triangles/draws near · middle · far, before → after |
| --- | --- | --- |
| Congregados, Braga (136, 16.682) | Granite thresholds under the three entrance arches, sills and lintels on the flanking sash windows, low lancet lights with granite sills in the blank lower side walls, sill ledges and lintels on the upper side sashes with pier capitals (near tier), plinth courses on the north and side walls, stacked corner quoins and dentils under the top band (near tier), sill ledge under the gable roundel with a string course, and three granite chimney stacks with caps on the roof ridges | 10716/7 · 6616/7 · 3392/7 → 13140/7 · 7600/7 · 3548/7 |
| Capela das Almas (146, 18.462) | Granite threshold step under the portal door and the return door, sill ledge under the front window arch with pier capitals, sill and lintel on the return sash window, sill ledges and lintels on the long-wall sashes with capital blocks on the bay strips (near tier), granite plinth courses on the azulejo walls, dentils under the top band (near tier), and two stone chimney stacks with caps on the nave roof ridge | 4050/6 · 2770/6 · 1330/6 → 4830/6 · 3226/6 · 1438/6 |
| Santuário de Nossa Senhora da Graça (147, 21.843) | Granite sill ledges and lintels on every body sash window, granite threshold step under the west portal arch, granite plinth courses at the foot of every wall (nearer tiers; far tier unchanged), granite sill under each octagon light, granite sill ledges under both bell arches and lioz pilaster strips flanking the tower openings | 3944/6 · 3324/6 · 2152/5 → 4748/6 · 4128/6 · 2152/5 |
| Igreja Românica de Cedofeita (148, 22.199) | Granite threshold step under the west portal, sill ledge under the gable light with pier capitals, plinth courses at the foot of the front and side walls, threshold under the side door arch, sills under the upper side lights, dentils under the front eaves ledge (near tier), sill ledges and a string course under the belfry openings, and a granite chimney stack with cap on the nave roof ridge | 5182/5 · 3328/5 · 2540/5 → 5770/5 · 3868/5 · 2756/5 |
| Hotel Dom Henrique (153, 33.552) | Concrete entrance piers at the lobby bay divisions with a projecting canopy fascia band on the wide facades, projecting concrete slab ledges under every fourth glazed floor band, iron shadow fins beside the concrete piers (near tier), an iron sill strip under the crown glazing with concrete dentil blocks under the crown band (near tier), and three iron ventilation stacks with concrete caps beside the roof plant prism | 10984/6 · 8296/6 · 5152/6 → 13156/6 · 9616/6 · 5224/6 |
| Capela de São Frutuoso (154, 26.023) | Granite plinth courses at the foot of the lower walls and a string course at the upper-storey foot, impost blocks at both blind-arcade springings (near tier), steps under the central slit lights, and dentil rows under both eaves courses on the wide walls (near tier) | 3030/4 · 2502/4 · 1974/4 → 3726/4 · 2670/4 · 2142/4 |
| Pérola do Bolhão (156, 47.902) | White threshold step and plinth course on the azulejo front, pilaster strips between the door and the ground windows, sills and lintels on the ground arched windows, white sills and lintels on both upper sash rows and the side sashes with pilasters on the side bay divisions (nearer tiers), and sparser white dentils under the top ledge at the middle tier (Pérola branch only; Café Majestic unchanged) | 3422/6 · 2678/6 · 462/6 → 3794/6 · 3158/6 · 474/6 |
| Domus Municipalis (161, 33.091) | Granite hood lintels over the upper arches, pilaster strips with dentil capitals on the bay divisions (near tier), granite threshold steps under the two ground arches, a plinth course below every opening (nearer tiers) with stacked corner quoins (near tier), and a granite chimney stack with cap on the pyramid roof | 4821/5 · 2304/5 · 1860/5 → 5985/5 · 2424/5 · 1884/5 |

Deterministic checks in
[ember-r11.test.js](../../../test/landmarks-norte/ember-r11.test.js)
(recorded High bases per tier, +25% caps per tier, exact draw
counts, anchor, per-tier plan/height bounds, rebuild digest,
camera distances). The eight absolute-altitude
[cameras](../../../tools/qa/cameras/ember-norte-r11.json)
(time 15, 2026-06-21), generated by
[ember-r11-cameras.mjs](../../../test/landmarks-norte/ember-r11-cameras.mjs),
stand 37.9–56.0 m from their facade targets and pass the round 33
unobstructed sight-line check (terrain, buildings, trees, water
and the model's own triangles) on tiles-v11. Focused runs, one
file at a time: ember-r11 9/9, region index 192/192, w343-r3
185/185 (survey containment and attachment), w343-r2 7/7,
ember-r10 9/9 (the shared shops builder's Café Majestic branch
is unchanged). No browser, rebake, full suite or benchmark.
Integrated visual capture remains with the architect.
