# W14 · Lisboa and the Tagus

The regional library contains 50 original procedural models. It covers all 46 requested entries and adds Casa da Cerca, Palácio de Seteais, Convento de Jesus and Mercado do Livramento. The composite entries combine surveyed pieces, including the three historic funiculars with two static cars each, the São Jorge citadel and outer walls, both Rossio fountains, and the palace, chapel, outbuildings and wells at Regaleira.

`RESEARCH.md` records sources, plan dimensions, height definitions and architectural decisions. The checked-in survey contains 215 unique local OSM features, including 182 building IDs. The main polygon's largest shell centroid anchors most models. The church shell anchors Carmo, and the route-centre calculation weights each funicular segment by length. The principal façade bearing is selected from the plan edges close to the researched frontage. Compound plans retain the individual points, rings, courtyard holes and paths, with coordinates rounded to centimetres in the landmark frame.

Geometry reuses W10's main-thread primitives, instancing, procedural materials and disposal. The region adds footprint-conforming surfaces, mapped detail placement and a procedural ceramic canvas for MAAT. Window batches, repeated ornament, silhouettes and curved detail respond to the four quality presets. Shadows and floodlighting use the renderer's standard material pipeline and shared `uNight` uniform. The registry imports only data modules and can run in a Web Worker.

## Public API

```js
// registry.js and index.js
export const LANDMARKS;
// Read-only [{ id, name, lat, lon, radius, rotationDeg, heightM,
//   match: { names }, mode, heightRef, osmIds: number[],
//   footprint: { width, depth }, notes }]

// index.js, main thread
export function createLandmark(id, ctx); // THREE.Group
export function disposeLandmark(root); // void

// plugin.js, W26 lifecycle and diagnostics
export default { id: 'landmarks-lisboa', order: 70, selftest(ctx) };
// selftest(ctx) -> { ok, entries, anchorTiles, modelChecks }

// generate-survey.mjs, Node-only
export async function collectSurvey(directory = 'data/features');
// -> Record<string, [latitude, longitude, rotationDeg, parts]>
// part: { id, type, role, at: [x,z], points: [x,z][][], name?, q?, h? }
```

`ctx.THREE` supplies three.js. `ctx.settings?.quality` accepts `low`, `medium`, `high` and `ultra`, with `high` as the default. `ctx.uniforms?.uNight` is the shared scalar uniform and defaults to daylight. `ctx.geographicElevation` opts into site relief, with a default of true for an engine caller supplying a numeric `ctx.groundZ`. The current relief correction applies to the Regaleira wells. Unknown IDs throw `RangeError`. A root begins at zero position and rotation, with +Z toward the selected façade. W26 places it at the projected anchor and uses `root.rotation.y = -rotationDeg * Math.PI / 180`. Longitude and latitude are WGS84. All lengths are metres. Remove each root from the scene before disposing it. Its resources are private to that instance.

W26 already discovers the regional `index.js` and attaches roots through its landmark tile adapter. The regional plugin exposes a diagnostic and relies on that adapter for placement, floating origin and cleanup.

## Run

```sh
node --test test/landmarks-lisboa/
node client/landmarks/lisboa/survey.mjs convento-do-carmo quinta-da-regaleira
node client/landmarks/lisboa/generate-survey.mjs
node server/server.mjs --port 8080 --tiles data/tiles-lisbon-flat
```

Open `http://localhost:8080/landmarks/lisboa/preview.html`. The gallery contains all 50 models, daylight and night controls, the preset selector, a 1.8 m person, bounds height and a triangle count including instances. The Regaleira control frames the Initiation Well. A static server started at repository root serves the same gallery at `/client/landmarks/lisboa/preview.html`. The preview uses the pinned three.js r170 importmap. `?tiles=1` loads the selected anchor's terrain elevation from the HTTP tile endpoint when available. `?selftest=1` renders five representative models by day and night, checks the WebGL context, and prints `SELFTEST OK` or the startup or shader error.

## Verification

Node v24.19.0 passed **56/56** W14 tests with zero skips in **3.460 s**. The suite exercised 200 model builds across all presets, finite vertices and transforms, the shared night binding, canvas painting and disposal, ±10% reference heights, Regaleira relief and W26 discovery. It reconstructed the survey from the national feature buckets and compared every recorded OSM feature, ring and ID with the checked-in data. Tests skip the source reconstruction when the national feature directory is absent.

| Preset | Maximum triangles in one model | Model |
|---|---:|---|
| Low | 14,772 | Castelo de São Jorge |
| Medium | 21,628 | Palácio de Mafra |
| High | 48,076 | Palácio de Mafra |
| Ultra | 48,556 | Palácio de Mafra |

Across all 200 builds, the measured ranges were 474–48,556 triangles, two to four materials and two to 39 renderable meshes per model. The slowest observed CPU construction was 3.72 ms on the reused W10 headless adapter, which approximates primitive tessellation and measures neither WebGL calls nor GPU time. Tests can use an existing local three.js ESM build via `PT1TO1_TEST_THREE`. The final combined W14, W10 and W26 engine run passed 126/126 tests in 3.580 s.

The W09 server returned HTTP 200 for eight gallery resources. Its flat Lisbon layer served Estrela's anchor tile `0/0/-175/-207` as gzip. The decoded tile had a 129 × 129 terrain grid and 590 buildings. A browser run, real r170 GPU compilation, visual fidelity in the streamed world and the RTX 4060 Ti frame-rate target remain unverified.

## Corrections to wave-1 registry

Compared all fourteen W10 regional entries with the local national OSM extract. The table gives projected observations and proposed registry changes for the architect. Latitude comes before longitude. `osmIds` lists building matches. A line, area or node used only for control is identified separately.

| Wave-1 entry | Local evidence and suggested change |
|---|---|
| Torre de Belém | `osmIds: [-19133566, -20078925]`. The outline centroid is `38.6915978, -9.2159221`, 5.1 m from the current origin. Long bastion edges are near 10.3°/190.2°. Try `rotationDeg: 10.3` for the model's river-facing +Z and retain the current radius of 36 m. |
| Mosteiro dos Jerónimos | The monastery and church are `-11318401` and `-11318402`. `675571483` is a small separately tagged feature at the entrance. Set `rotationDeg: -17.2` to align local X with the façade along 72.8°. Fit the origin against the church portal and south edge after rotating. The two large polygon centroids are `38.6978508, -9.2066463` and `38.6977733, -9.2054243`. |
| Padrão dos Descobrimentos | `osmIds: [152327819, 259346570]`. The main footprint centroid is `38.6936113, -9.2056985`, within 2.0 m of the existing anchor. Retain the origin and 34 m radius. |
| Ponte 25 de Abril | Road ways `22286596` and `10073105` contain 1,013.51 m and 1,013.37 m central segments. Their midpoint average is approximately `38.6895001, -9.1770847`, 115 m north along the bridge. Use `rotationDeg: 80.84` for the 170.84° local-X axis and keep the sea height reference. |
| Cristo Rei | `osmIds: [87891338]`. The monument outline places the pedestal at `38.6786025, -9.1713376`, 24.3 m from the registry coordinate. Preserve its north-facing +Z and the 40 m radius. The nearby `1296629769` is a different building. |
| Elevador de Santa Justa | The elevator relation `-19134074` and shaft part `1387007997` are centred within 1 m of the existing anchor. Add both IDs and retain the current placement. |
| Arco da Rua Augusta | Main monument `41683195` centres at `38.7084420, -9.1368150`. Add it and the immediate pillar parts `1046307664`–`1046307667`. Keep the 22 m radius. The similarly named `96313040` is an adjoining building. |
| Sé de Lisboa | Use `-19372558` and the cathedral building parts `1416113140`–`1416113147`, `1416113158`–`1416113162` and `1416407289` for exact matching. The full relation centroid at `38.7098406, -9.1325252` includes the rear complex. Check the west portal and transept against the simplified model before moving its origin. Exclude the neighbouring apartments named Sé de Lisboa, way `96595180`. |
| Aqueduto das Águas Livres | The named controls `9802143812`, `4416333692` and `13950436040` mark nearby places away from the arcade midpoint. The local feature whitelist yielded no suitable continuous crossing centreline in the anchor buckets. Placement and rotation remain unconfirmed. |
| Ponte Vasco da Gama | Ways `344085225` and `29104538` have a 134.11°/−45.89° alignment in the nearby central unit. The nearest carriageway is about 500 m from the current anchor. Use `rotationDeg: 44.11` for the surveyed axis after identifying the actual cable-span tower pair. The nearest road point alone is insufficient to fix the along-span origin. |
| Torre Vasco da Gama | `osmIds: [-19135703]`. The tower shell centroid is `38.7747401, -9.0912192`, 165.7 m from the current anchor. Move to that footprint and align the separate hotel block against the surrounding plan. |
| Monumento a Luís de Camões | The artwork point `5457851239` at `38.7105738, -9.1434784` is within mapped square `97306179`. Move the structure there. The separation from the existing anchor is 46 m. |
| Palácio da Pena | The surveyed cluster overlaps the working origin. Unnamed building pieces include `389974173`, `389974174`, `390376662` and `-5877463`. Fit the monastery, palace and gate separately before widening the radius or adding nearby visitor buildings. Name-match candidates hundreds of metres east refer to access points. |
| Castelo dos Mouros | The enceinte is surveyed as area `750508253` and the 526 m ridge wall as line `169389713`. The area centroid `38.7924336, -9.3892226` is about 20 m east of the working anchor. Overlay the wall polyline before changing the current centre, yaw or 155 m radius. |

## Integration requests

- Import each regional `registry.js` alongside the W10 registry in `pipeline/bake/inputs.js`. Build a `zone:id` lookup from the regional `osmIds`, match those entries exactly before the legacy W10 name-and-radius fallback, and include the regional entries in `places.json`. Explicit building IDs avoid suppressing similarly named or unnamed neighbours within wide ensemble radii. Rebake the affected cells so L0 buildings carry their replacement IDs. The current checked tiles still contain the original buildings.
- Cut the Regaleira terrain and its ground collision surface at the mapped well mouths. The principal clear opening is about 4.27 m in radius around OSM node `1520311696`. The second is about 2.49 m around `1520311687`. The gallery exposes both shafts. In terrain mode the regional model lifts their mouths by 63 m and 56 m relative to the palace, from the Copernicus open surface samples. The shaft interiors need a terrain aperture to be visible from above in the game.
- Preserve regional shadow choices when W26 mounts meshes. If a quality change should rebuild already cached landmarks, invalidate those roots through the tile adapter. Newly created roots read the current preset.

## Limits

The procedural models cover recognizable exteriors and the documented well shafts. High relief terraces, fine sculptures, interior routes, live cars, fountain simulation, stadium seats and complex roof junctions are represented at game distance. The W26 adapter uses one L0 anchor per ensemble. Very large model footprints and their underlying collision geometry need a game integration check across tile boundaries. Heritage heights lacking a published measurement are identified as estimates in the research, so the geometry tests establish conformance to the model references.

## Enum requests

None.

## Wave 4

W38 adds 42 Tier 2 landmarks for a Lisboa registry total of 92. The required sets include
the riverside halls and stations, all five Parque das Nações sites, the historic viewpoints
and public buildings, the Cascais and Estoril coast, the Ericeira cliff-front buildings,
Praça do Bocage in Setúbal, Fortaleza de Santiago and the Almada lift. Casa da Cerca was
already present. The additional choices cover river industry and transport, Parque Eduardo
VII, Oeiras, the Sesimbra skyline, the Peninha ridge and Madre de Deus.

The v2 survey reconstructs 175 unique OpenStreetMap features, including 130 exact building
IDs. Anchors are centroids of the selected polygon shell or length-weighted route centres.
Forward bearings are set from reference elevations and aligned to the surveyed edges.
The planar extents are derived from whole surveys. All 42 entries have an L0 tile in the
local `data/tiles-v2` store, across 37 different anchor tiles. The inherited engine adapter
places the assembled roots. Uses of sea level are explicit for Telecabine, Boca do Inferno
and the Almada lift. Ericeira, Peninha, Sesimbra Castle and several Lisboa terraces use
local terrain offsets in geographic mode.

The models use the same r170 construction and disposal paths as Tier 1. This update adds
footprint-triangulated gables with ridge splits, open arcades, deck soffits, a 0.20 m
suspended concrete canopy with exposed tendons, curved stadium and aquarium roofs, a
coastal rock arch and a static 1.23 km cableway. Repeated details use instances or a
material-group surface. All 42 entries appear in the existing gallery. `?tiles=1` supplies
the sampled base to the model constructor so geographic relief is visible there.

### Public API and run

`LANDMARKS`, `createLandmark(id, ctx)` and `disposeLandmark(root)` retain the signatures
above. The same registry is consumed by the browser and the bake.

```js
// generate-survey.mjs, Node only
export async function collectWave4Survey(directory = 'data/features-v2');
// -> Record<string, [latitude, longitude, rotationDeg, parts]>
// part: { id, type, role, at: [x,z], points: [x,z][][], name?, q?, h? }
```

```sh
node --test test/landmarks-lisboa/
node client/landmarks/lisboa/inspect-wave4.mjs portugal telecabine
node client/landmarks/lisboa/generate-survey.mjs --wave4
node server/server.mjs --port 8081 --tiles data/tiles-v2
```

The gallery is `/landmarks/lisboa/preview.html`. Use `?selftest=1` to render ten model
selections in daylight and at night. The W26 plugin also checks six representative CPU
geometry bounds. The catalogue and generated survey are data-only ES modules.

### Sources and model costs

[Wave 4 references](RESEARCH-WAVE4.md) record each landmark's construction period,
exterior evidence and height provenance. Published measurements include the arena's
38.40 m height, the canopy's approximately 65 × 50 m overall dimensions, the 28 m
Guia tower and the 50 m elevation change at Boca do Vento. Windows, ornament,
undocumented vertical dimensions and most complex roof junctions are estimates.
The project uses the mapped OSM outlines for horizontal placement. [SOM](https://www.som.com/projects/atlantico-pavilion/), [EXCA](https://www.exca.eu/projects/portuguese-national-pavilion/), [Autoridade Marítima Nacional](https://www.amn.pt/DF/Paginas/FaroldaGuia.aspx), [Almada municipality](https://www.cm-almada.pt/conhecer/natureza/elevador-panoramico-da-boca-do-vento)

`V2` in the table is the generic detail-1 building triangle count for the selected
replacement IDs in the existing bake. The next four columns count the complete
new procedural model, including instances. The plan is the OSM survey envelope,
rounded to 0.1 m in the model frame. The old and new counts cover the same selected
site, with new geometry for surveyed line and point features where applicable.

| Landmark ID | Plan (m) | Height ref. (m) | V2 | Low | Medium | High | Ultra | Replacement OSM IDs |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| `mercado-da-ribeira` | 88.3 ? 90.5 | 22 | 477 | 2,544 | 4,768 | 6,200 | 6,360 | 39729235, 961075426, 961075427, 1053898495, 1053898496, 1053900206, 1053900207, 1053900208 |
| `estacao-do-cais-do-sodre` | 74.0 ? 95.8 | 18 | 720 | 3,162 | 3,810 | 5,082 | 5,082 | 285355889, 636444743, 359074481, 359074480, 359074482 |
| `estacao-de-santa-apolonia` | 56.3 ? 156.2 | 15 | 499 | 2,496 | 4,752 | 9,168 | 9,168 | 9254766, 236583783, 236583769, 236583787, 236583770, 236583781, 236583784, 236583779 |
| `museu-nacional-dos-coches` | 204.1 ? 211.1 | 18 | 360 | 1,486 | 1,486 | 1,486 | 1,486 | -5363219, -14058784, 1053294275 |
| `museu-nacional-de-arte-antiga` | 159.6 ? 62.9 | 22 | 816 | 2,298 | 4,602 | 9,186 | 9,186 | -22231079, 1583722730, 1583722731, 1583709376, 1583722729 |
| `lx-factory` | 206.4 ? 91.8 | 29 | 284 | 626 | 4,586 | 11,690 | 11,690 | 433133807, 433133808, -13547608, -13547607, 222706920, 1306262857, 1306262855, 1306262851, 1306262852, 1306262854 |
| `oceanario-de-lisboa` | 77.1 ? 243.9 | 23 | 1,052 | 5,896 | 8,824 | 15,664 | 15,664 | -3084517, 1016189633, 1069604938, 1069604939, 1069604940, 1069604941, 34704812, 230062384 |
| `pavilhao-de-portugal` | 175.8 ? 85.8 | 15 | 288 | 1,684 | 1,748 | 2,676 | 2,740 | 39735031, -18097507, 440548709, 440548710 |
| `pavilhao-do-conhecimento` | 110.8 ? 55.9 | 22 | 124 | 224 | 224 | 224 | 224 | -3232954, 1016189625 |
| `altice-arena` | 150.2 ? 232.8 | 38.4 | 1,162 | 2,367 | 3,719 | 5,923 | 7,227 | 821784762, 821784760, 821784761 |
| `telecabine-lisboa` | 1247.8 ? 13.4 | 30 | 200 | 5,752 | 5,752 | 10,000 | 10,000 | 1270557594, 1270557595 |
| `igreja-e-miradouro-da-graca` | 92.8 ? 162.8 | 34 | 494 | 1,324 | 6,484 | 16,576 | 16,576 | 246085829, -3324508 |
| `miradouro-de-santa-luzia` | 78.8 ? 41.0 | 15 | 89 | 1,882 | 1,882 | 2,530 | 2,530 | 96758903 |
| `miradouro-de-sao-pedro-de-alcantara` | 151.0 ? 54.5 | 9 | 16 | 3,444 | 3,540 | 7,188 | 7,284 | 585944652 |
| `igreja-de-sao-domingos` | 86.0 ? 62.0 | 26 | 243 | 2,882 | 2,882 | 2,882 | 2,882 | 95408993 |
| `teatro-nacional-de-sao-carlos` | 35.9 ? 64.3 | 22 | 54 | 1,252 | 2,260 | 4,588 | 4,588 | 96321688 |
| `coliseu-dos-recreios` | 75.9 ? 92.6 | 29 | 292 | 1,992 | 4,312 | 4,472 | 4,632 | 96390844 |
| `palacio-foz` | 67.2 ? 83.4 | 24 | 82 | 2,716 | 4,012 | 7,000 | 7,000 | 96188746 |
| `cinema-sao-jorge` | 35.7 ? 47.9 | 21 | 82 | 312 | 312 | 312 | 312 | 96766860 |
| `tecnico-pavilhao-central` | 97.4 ? 56.0 | 14 | 310 | 424 | 1,504 | 2,224 | 2,224 | -1347832 |
| `mae-de-agua-das-amoreiras` | 49.7 ? 51.1 | 15 | 75 | 2,458 | 2,458 | 2,458 | 2,458 | 95408856 |
| `cemiterio-dos-prazeres` | 58.1 ? 134.9 | 17 | 211 | 2,342 | 2,510 | 2,810 | 2,810 | -16068546, -9345268, -9345269 |
| `casino-estoril` | 118.5 ? 165.6 | 28 | 278 | 644 | 644 | 644 | 644 | 28284553 |
| `boca-do-inferno` | 142.6 ? 107.3 | 15 | 0 | 654 | 654 | 918 | 918 | ? |
| `farol-da-guia` | 38.2 ? 30.8 | 28 | 165 | 1,038 | 1,194 | 1,650 | 1,650 | 556080730, 556079668 |
| `museu-condes-de-castro-guimaraes` | 46.1 ? 43.6 | 26 | 472 | 3,270 | 4,062 | 5,430 | 5,430 | -7943775 |
| `casa-das-historias-paula-rego` | 64.6 ? 46.9 | 17 | 187 | 134 | 134 | 134 | 134 | 556180535 |
| `ericeira-igreja-e-arriba` | 167.0 ? 238.9 | 22 | 758 | 2,084 | 3,464 | 4,112 | 4,112 | -18483203, 673935241, 871438159, 871438160, 871438161, 871438162, 871438164, 871438165, 871604017, 871604024, 871604031, 871604033, 871604035, 871604039 |
| `praca-do-bocage` | 155.4 ? 107.1 | 25 | 76 | 3,704 | 3,704 | 3,704 | 3,704 | 1112474192 |
| `fortaleza-de-santiago` | 109.5 ? 44.2 | 13 | 738 | 3,036 | 3,036 | 3,036 | 3,036 | 461848417, 450561792 |
| `elevador-da-boca-do-vento` | 12.6 ? 26.6 | 50 | 171 | 978 | 978 | 2,082 | 2,082 | 147055942, 1303958209 |
| `cordoaria-nacional` | 400.1 ? 66.9 | 16 | 429 | 2,482 | 8,962 | 21,730 | 21,730 | -3258277, 1334311193 |
| `central-tejo` | 122.0 ? 54.5 | 37 | 460 | 2,730 | 4,434 | 8,106 | 8,106 | 522306708, 245064565, 245064568, 245064561, 245064569, 245064562 |
| `fundacao-champalimaud` | 208.6 ? 194.8 | 20 | 772 | 3,732 | 4,908 | 5,580 | 5,580 | 155331041, -13053122, 970219547 |
| `estacao-fluvial-sul-e-sueste` | 60.0 ? 35.3 | 12 | 144 | 1,112 | 1,112 | 1,112 | 1,112 | 940031675, 1047528721 |
| `pavilhao-carlos-lopes` | 93.6 ? 87.7 | 23 | 26 | 692 | 932 | 1,052 | 1,052 | 33527519 |
| `aquario-vasco-da-gama` | 94.9 ? 26.8 | 16 | 796 | 622 | 1,246 | 2,158 | 2,158 | 144636459 |
| `palacio-marques-de-pombal-oeiras` | 101.8 ? 73.3 | 17 | 147 | 1,390 | 2,398 | 4,558 | 4,558 | -12422065 |
| `forte-de-sao-bruno` | 61.8 ? 64.9 | 8 | 226 | 1,020 | 1,020 | 1,020 | 1,020 | -6329088 |
| `castelo-de-sesimbra` | 379.6 ? 144.5 | 14 | 184 | 6,988 | 6,988 | 9,280 | 9,280 | 461850862, 734176469, 461850860, 1583984130, 734176483, 734176484 |
| `santuario-da-peninha` | 106.6 ? 55.1 | 16 | 238 | 816 | 1,176 | 1,392 | 1,392 | 757252837, -13262274, -13262273, -13262310, 199744199 |
| `museu-nacional-do-azulejo` | 66.5 ? 71.3 | 17 | 294 | 2,348 | 3,140 | 4,796 | 4,796 | 1451054089, -19845102, 248100211, 248100208, 248100206, 248100195 |

### Verification

- Node 24.19.0 passed **101/101** Lisboa tests, with zero skips, in **8.446 s**. The suite
  exercised all 92 landmarks at four presets, finite geometry, the ±10% reference-height
  tolerance, night-uniform binding, disposal and exact v2 footprint replacement. It
  also checked the relief variants, Telecabine's nine controls and the lift's vertical
  scale. The national-landmark, engine and bake combination passed **201/201** in
  **19.964 s**, with zero skips.
- The new models peak at **6,988 / 8,962 / 21,730 / 21,730** triangles at low, medium,
  high and ultra, respectively. All use at most four materials. The high/ultra peak is
  the 400 m Cordoaria. The baseline counts the building builder's index buffers.
  The replacement uses the Node geometry adapter to count triangles without hardware
  rendering. Across the 68 decoded Lisboa-region L0 tiles
  examined on 2026-12-04 at 15:18 UTC, all 130 exact IDs were present. The selected
  generic records emitted **14,491** triangles. The full 42-model high set emitted
  **212,833** triangles. This total sums sites across the region.
- A six-site CPU sample at Lisboa on 2026-12-04 at 15:12 UTC used 5 warmups and 25
  measurements per build. The replacement variant used the high preset in geographic
  mode and `uNight = 0`. The generic variant used L0 detail 1. Medians were 0.493 →
  0.555 ms at Mercado da Ribeira, 0.248 → 0.242 ms at Pavilhão de Portugal, 0.945 →
  0.973 ms at MEO Arena, 0.083 → 0.044 ms at Pavilhão do Conhecimento, 0.709 →
  1.038 ms at Oceanário and 0.154 → 0.661 ms at Telecabine. The test excluded texture
  painting, GPU submission and streaming. Other waves were running on the workstation.
- The local game server returned HTTP 200 for 12 gallery and Wave 4 resources. Pavilhão
  de Portugal's tile `0/0/-164/-195` was served with gzip and decoded to a 129 × 129
  terrain grid. WebGL rendering, photographic comparison, integrated day/night appearance,
  shadowing and the RTX 4060 Ti frame target require the browser pass.

### Corrections to wave-1 registry

The 13 OSM controls noted above for the national models were located again in the
v2 extract. In particular, Torre Vasco da Gama's shell is still 165.7 m from its
registry anchor, Camões' statue point is 46.0 m away and Cristo Rei's monument
footprint is 24.3 m away. The 25 de Abril and Vasco da Gama ways still need
span-specific control rather than a whole-way centre. The only similarly named
nearby linear Aqueduto feature checked in v2 is the Rua do Aqueduto das Águas Livres
road, 709.9 m from the current origin at its closest point. See the Tier 1 section
above for the proposed edits to the national entries.

### Limits

The visible exteriors are game-scale interpretations. The panels at Santa Luzia
use original tile patterns, and the basins, cabins and lift car are static. The
Ericeira contribution selects the frontage near Praia dos Pescadores. Extended
viewpoint and castle grades use the current national terrain or fixed relative data.
The existing engine's collision still follows baked footprints and terrain. Very
large models follow the lifetime of their single L0 anchor. The Boca do Inferno
mesh contains an arch opening, which the underlying terrain or sea mesh can obscure.

### Integration requests

- Rebake the affected cells with the existing W27 regional registry loader. The v2
  comparison tiles still carry the 130 generic building IDs. The new landmark tags
  and place entries are generated through the normal bake.
- At Boca do Inferno, inspect the coastline and terrain through the modelled opening.
  At the Almada lift and fortress viewpoints, check walkable levels against the
  staged terrain. The gallery verifies geometry independently of terrain collision.

### Enum requests

None.

## Wave 7

The Lisboa catalogue now has 104 entries. Twelve original exteriors add the Cacilhas
frigate, two Sintra residences, the Estufa Fria, riverfront institutions, Estoril and
Cascais sites, Setúbal's cathedral and two buildings at Campo Grande. The [research
and inventory](wave7-research.md) records the existing national and regional entries,
the rank of the new selection and its architectural sources.

The survey resolves 18 signed OSM features from `data/features-v3`, including 15
building replacements and three fort wall ways. It records exact rings, placement
tiles and member grades. `data/terrain-v3` supplies the waterfront-adjusted open
elevation, while the v4 tile and the engine's triangle sampler establish the rendering
datum. The Estufa Fria uses a local 8 m terrain grid for its slat spans and supports.
Each model uses W10 geometry and regional materials with the shared night uniform.

### Interfaces and commands

- `registry.js` extends the existing worker-safe `LANDMARKS` array. The new entries
  expose `groundM`, `terrainM`, `anchorTile`, `cells`, `sourceIds` and `lineIds` as
  well as the existing placement fields. `osmIds` contains only building IDs.
- `createLandmark(id, ctx)` returns a new unplaced `THREE.Group`. The current engine
  supplies `ctx.THREE`, `ctx.settings.quality`, `ctx.uniforms.uNight` and
  `ctx.groundZ`. The caller releases the group using `disposeLandmark(root)`.
- `collectWave7Survey(sites, { featuresDir, terrainDir, tilesDir } = {})` returns a
  promise of survey rows. Defaults are the v3 features, v3 terrain and v4 tiles.

```sh
node client/landmarks/lisboa/wave7-survey.mjs --generate
node --test client/landmarks/lisboa/wave7-registry.test.mjs
node --test test/landmarks-lisboa/ test/landmarks-centro/
node --test
```

Use `/landmarks/lisboa/preview.html?landmark=fragata-dom-fernando-ii-e-gloria`
against the game server. The Wave 7 group shows all twelve new entries.
`?tiles=1` enables geographic grade and `?selftest=1` draws each new entry in
day and night modes.

### Measurements

Node v24.19.0 decoded 48 distinct v3 and v4 anchor tiles across the two
regions and reproduced all 43 source geometries. The 39 exact building matches
resolve through the live bake index. Every old footprint appears in the
expected v4 L0 tile and the existing building builder suppresses its geometry
when the bake sets the landmark flag. On the v4 baseline the 15 selected Lisboa
building IDs emit 1,975 generic detail-1 triangles. The full Wave 7 Lisboa
collection at High emits 63,418 triangles, including all instances and the
additional structure. Each individual build fits the 12,000 / 20,000 / 32,000 /
44,000 triangle budget for Low / Medium / High / Ultra. The largest model is
the Estufa Fria at 9,680 / 14,924 / 21,668 / 27,716 triangles in geographic mode.
These are Node-side topology counts on the shared headless Three adapter.

The Wave 7 suite passed 28/28. The combined regional run passed 239/241 in
10.11 s. Both failures are the earlier tests' fixed registry counts. The
Fátima cell was also baked in memory against v3 features and terrain. It
produced 273 tiles in 1.744 s, with zero classifier fallbacks. All three
new Fátima building IDs survived a codec round trip and suppressed their
generic detail-1 geometry. The pilot ran without the optional enrichment.

The repository run of all registered Node tests passed 1,305 of 1,322 in
76.85 s, with one skip. The two regional registry-count assertions and
fourteen checks in the Sul and Ilhas suites failed on the concurrent tree.
An earlier run including standalone diagnostics also reported a ground-build
p95 of 31.65 ms against a 30 ms limit. The ground check passed in the
registered-test run. On this Node version `node --test test/` treats the root
directory as a module to load. The registered run enumerated source files
that import `node:test` under `test/` and added the owned Wave 7 suite.

The regional HTTP smoke test returned 200 for ten gallery and module resources
and two v4 binary anchors. The isolated browser self-check stopped at the Windows
process-discovery permission check with `Cannot read Win32_Process: Access denied`.
Visual alignment, WebGL drawing and GPU frame rate still need an integrated check.

### Integrated verification

Use High, 21 June 2026 in the date control, 15:00 local and clear weather.
Start at the coordinates below with `await __game.teleport(lat, lon, { exact: true })`.
For each entry, the bearing is the clockwise grid bearing from the anchor to
the fly camera. Set the camera at the specified distance and height above the
anchor ground. Aim at the landmark. The first-person controller can reproduce
the view with the following console commands after substituting the table values.
The same method applies to the [Centro camera table](../centro/NOTES.md).

```js
const { project } = await import('/shared/geo.js');
const game = window.__game;
await game.teleport(lat, lon, { exact: true });
game.setTime(15);
const [anchorE, anchorN] = project(0, lon, lat);
const angle = bearing * Math.PI / 180;
const de = Math.sin(angle) * distance;
const dn = Math.cos(angle) * distance;
Object.assign(game.player, {
  mode: 'fly', e: anchorE + de, n: anchorN + dn, h: groundM + cameraRise,
  yaw: Math.atan2(de, -dn), pitch: Math.atan2(aimRise - cameraRise, distance),
});
game.step(1, 1 / 60);
```

With `?manual=1`, keep stepping with a short wall-clock wait between batches
until the L0 rings are visible. `groundM` is the v4 anchor ground in metres above
sea level. The L2 column lists the rebake cell as `zone/bx/by`.

| Landmark ID | Teleport lat, lon | Bearing | Distance m | Ground m | Camera rise m | Aim rise m | L2 |
|---|---|---:|---:|---:|---:|---:|---|
| fragata-dom-fernando-ii-e-gloria | 38.68656996, -9.14616321 | 35° | 108 | 1.83 | 29 | 15 | `0/-11/-14` |
| palacio-biester | 38.79386393, -9.39429456 | 225° | 72 | 271.73 | 39 | 11 | `0/-14/-12` |
| chalet-da-condessa-d-edla | 38.78510362, -9.39910605 | 232° | 44 | 409.19 | 18 | 5 | `0/-14/-12` |
| estufa-fria-de-lisboa | 38.72927326, -9.15515304 | 136° | 158 | 88.58 | 70 | 8 | `0/-11/-13` |
| museu-do-oriente | 38.70290130, -9.17056283 | 155° | 110 | 5.51 | 34 | 9 | `0/-12/-14` |
| hotel-palacio-estoril | 38.70484167, -9.39671226 | 207° | 142 | 12.96 | 36 | 12 | `0/-14/-13` |
| casa-de-santa-maria-cascais | 38.69109723, -9.42136330 | 67° | 75 | 8.90 | 22 | 6 | `0/-14/-14` |
| se-de-setubal | 38.52442177, -8.88806125 | 270° | 58 | 12.91 | 35 | 11 | `0/-9/-16` |
| biblioteca-nacional-de-portugal | 38.75103363, -9.15246725 | 59° | 164 | 82.98 | 48 | 13 | `0/-11/-13` |
| forte-de-santo-antonio-da-barra | 38.69842203, -9.38399639 | 163° | 112 | 18.34 | 43 | 5 | `0/-14/-14` |
| gare-maritima-de-alcantara | 38.69928987, -9.17419443 | 153° | 97 | 4.79 | 26 | 8 | `0/-12/-14` |
| palacio-pimenta | 38.75847057, -9.15663163 | 146° | 86 | 81.20 | 24 | 6 | `0/-11/-13` |

### Limits

Rigging and plant structures are static. Heights without published measurements
are approximations. Detailed roof junctions and architectural trim are
simplified. Existing L0 footprints still serve collision and each model
retains the lifetime of its L0 anchor.

## Integration requests

- Rebake mainland L2 cells `0/-11/-14`, `0/-14/-12`, `0/-11/-13`,
  `0/-12/-14`, `0/-14/-13`, `0/-14/-14`, `0/-9/-16` and publish the
  updated place index. These are the union of the L0 anchors and L0/L1 building
  owners. The current v3 and v4 tiles predate the new building flags.
- Add the three Forte de Santo António da Barra ways `27857986`, `475078315`
  and `475078316` to the heritage visibility mask for that landmark. The new
  registry exposes those IDs as `lineIds` for the baker. The current heritage
  plugin uses its own static mask for v3/v4 tiles. Keep the low battery way
  `1453189661` visible.
- Update the pre-Wave-7 assertions in `test/landmarks-lisboa/index.js` to include
  the twelve new entries in its 92-entry count and exact ID assertion. Update
  the equivalent Centro round-count and source-revision fixtures. Both files
  are outside W66 ownership.

## Enum requests

None.

## Wave 8

Fifteen new exteriors bring the regional registry to 119 entries. The existing
Castelo de São Jorge, Regaleira and the other original candidates remain in the
catalogue. The new selection and its architectural and dimensional references are
in [wave8-research.md](wave8-research.md). The survey covers 29 source geometries
and 28 exact building replacements. It uses features-v4 for placement and v6
triangle terrain for elevations. The Cabo Raso tower uses the mapped lighthouse
point inside the fort and its navigation datum.

The shared roof builder projects the surveyed outline onto strips cut at plan
vertices and ridges. The strips preserve concave corners, courtyards and separate
buildings. Façade bays, roofs and ornament reuse procedural material and geometry
resources with the shared night uniform.

### Interfaces and commands

- `LANDMARKS` remains an immutable, data-only registry. The new records expose
  `osmIds`, `sourceIds`, `lineIds`, `cells`, `anchorTile` and `groundM`.
- `createLandmark(id, ctx)` returns a new, unplaced `THREE.Group`.
  `ctx.THREE` supplies the renderer API. `ctx.settings.quality` selects detail,
  `ctx.uniforms.uNight` supplies the night transition, and a numeric
  `ctx.groundZ` enables geographic grade. `disposeLandmark(root)` releases the
  model's resources.
- `collectWave8Survey(sites, { featuresDir = 'data/features-v4', tilesDir = 'data/tiles-v6' } = {})`
  returns a promise of surveyed rows. The primary control is the first source
  in the site definition. The generator keeps polygon anchors inside the
  footprint and translates all surveyed rings into the same local frame.

```text
node client/landmarks/lisboa/wave8-survey.mjs
node --test test/landmarks-lisboa/ test/landmarks-centro/ client/landmarks/lisboa/wave7-registry.test.mjs test/landmarks-lisboa/wave8.test.js
```

The regional gallery has a Wave 8 group and accepts
`/landmarks/lisboa/preview.html?landmark=farol-do-cabo-raso`.
Add `&tiles=1` for geographic grade or `&selftest=1` for the gallery's
day and night rendering checks.

### Verification

Node 24.19.0 passed **277/277** regional and survey checks in **10.47 s**.
The new tests reproduced all 60 source geometries across Lisboa and Centro,
checked every anchor and exact replacement, and built 240 models including all
four presets in both gallery and geographic modes. They used the shared headless
Three adapter. All gallery heights fit the 15% tolerance of their documented
references, and at most four materials are used per model. The Lisbon peak is
the Convento do Beato at **2,601 / 5,373 / 10,305 / 11,169** triangles. The full
Lisboa additions use **46,255** triangles at High. Across both regions, the 57
legacy building IDs account for **4,254** generic detail-1 triangles in 26 L0
tiles in each of v5 and v6. The 30 new High models account for **90,070**
triangles in total.

The sequential repository run enumerated 70 Node test files. It passed
**1,520 of 1,522** tests in **267.85 s**. The Copernicus raster check skipped
because raw TIFFs were absent. The national placement test compared the 547
Wave 7 control rows with 627 entries in the concurrent Wave 8 worktree and
failed its count assertion. The exact replacement and bearing tests in the
same national audit passed.

The published or OSM-tagged heights are distinguished from height estimates in
the research table. The other heights were checked against their model references.
WebGL rendering, image comparison and GPU frame rate remain for integrated QA.

### Integrated verification

Use the rebaked data, High, clear weather, **21 June 2026 at 15:00 local**.
The table gives `teleport(lat, lon, { exact: true })` targets and a fly pose.
`ΔE` and `ΔN` are grid metres relative to the anchor. `h` is elevation above
sea level and angles are radians.

| Landmark | Teleport lat, lon | ΔE | ΔN | h | yaw | pitch |
|---|---|---:|---:|---:|---:|---:|
| Museu do Fado | 38.71103715, -9.12770886 | -32.79 | 36.41 | 22 | -2.4086 | -0.2013 |
| Museu Militar de Lisboa | 38.71305512, -9.12429084 | 71.55 | -74.09 | 43 | 0.7679 | -0.2473 |
| Convento do Beato | 38.73510792, -9.10638091 | 57.60 | -85.39 | 47 | 0.5934 | -0.2197 |
| Farol do Cabo Raso | 38.70947667, -9.48576226 | -42.82 | -47.56 | 34 | -0.7330 | -0.2596 |

Set the date in the HUD. With `?manual=1`, step the game between worker
turns until the destination L0 tiles are visible. Assign the pose after streaming.
The [Centro camera table](../centro/NOTES.md#wave-8) uses the same procedure.

```js
const { project } = await import('/shared/geo.js');
const game = window.__game;
await game.teleport(lat, lon, { exact: true });
game.setTime(15);
// Wait for the anchor tile while calling game.step(1, 0) between worker turns.
const [anchorE, anchorN] = project(0, lon, lat);
Object.assign(game.player, { mode: 'fly', e: anchorE + de, n: anchorN + dn, h, yaw, pitch });
game.step(1, 0);
```

### Integration requests

Rebake the five mainland L2 jobs in the table and refresh `places.json`.
The 28 matching records are present in v5 and v6 with their current generic
appearance. The bake supplies the exact L0 replacement tags through the
existing registry loader.

| L2 job (zone/bx/by) | Signed OSM replacement IDs |
|---|---|
| `0/-11/-13` | `1101604733, 1101604732, 96497160, 242835539, 242835540, 242835541, 242835549, 242835560, 242835561, 242835562, 242835563, 242835564, 242835565, 242835570, -5834249, 96322148, 96319771, 97476164, 416644495, 317549565, -20308167, 1487349805, 96715411` |
| `0/-12/-13` | `-7552754, 155012586` |
| `0/-12/-14` | `522488972` |
| `0/-10/-10` | `312056467` |
| `0/-15/-13` | `559152001` |

Inspect the attachment of Cabo Raso's masonry platform against the coarse
coastal terrain.

Extend `test/landmarks/survey-centres.json` for Wave 8 or scope its Wave 7
placement test to the landmarks covered by the snapshot. The new Lisboa and
Centro survey data and tests supply their own interior anchors. The national
fixture is outside W79's paths.

### Enum requests

None.

## Wave 30 (W233)

### Wave 32 audit

The Lisboa catalogue now contains 122 entries. Regaleira and the Cabo da Roca
lighthouse keep their anchors and exact building claims. Convento Novo, Convento
Velho and Portinho have separate roots so their placement and streaming follow
their own L0 tiles. The footprint survey was extracted from features-v4, with
footings sampled from the v10 triangle terrain at intervals of at most 2 m.
`w233-data.js` contains 17,745 bytes of outlines, survey stations and signed
source IDs, within a 24 KiB budget for these sites. Model geometry is
constructed procedurally. Map data © OpenStreetMap contributors.
[Open Database Licence](https://www.openstreetmap.org/copyright)

| Ensemble | Survey and model dimensions |
|---|---|
| Quinta da Regaleira | Palace 138591899, chapel 138591907, four garden buildings and well nodes 1520311696 and 1520311687. The garden elevation follows the west edges with an octagonal turret, carved tracery, pinnacles and a projecting balcony. The chapel has an independent Gothic front, bell turret and flank openings. The palace crown is ≈23 m. The documented main descent is 27 m, with an ≈4.27 m clear radius. The smaller well is ≈9 m deep with an ≈2.49 m clear radius. The rendered rims sit at 287.884 and 281.364 m ASL in v10. |
| Cabo da Roca | Keeper compound -6768086, square tower 457873402, three annexes, memorial node 5151570737 and mapped wall way 298743096. The tower is 22 m from its mapped v10 ground to the red lantern finial. The keeper ranges are ≈4–6 m. The tapered stone memorial and cross reach ≈5.4 m, with a pale plaque and the Camões inscription in relief. The wall is ≈0.9 m above its local grade. |
| Arrábida convents | Area 677923368 anchors the Convento Novo. Its 26 roofs and footings follow the mapped church, ranges, small cells and outlying buildings. The Convento Velho uses ten mapped pieces around 677906804, with white chapels and small domed oratories stepping down the hillside. Range eaves are ≈2.85–5.85 m and the conical refectory chimney is ≈7.5 m. The roles of unnamed buildings and individual roof profiles are visual estimates. |
| Portinho | Node 5891840385 anchors the cove group. The bastion follows 184279842 around the museum node 1990495853. The rectangular interior range lies in the seaward end with a tiled roof, a raised terrace, a low curtain and a sentry turret. The main roof crest is ≈7.45 m above its footprint centroid. Fifteen houses and restaurants use their mapped individual outlines and one- or two-storey working heights. |

Regaleira source controls and references. [National inventory and elevations](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71688) · [Sintra municipal heritage catalogue](https://paisagemcultural.sintra.pt/conheca-o-nosso-patrimonio/quinta-da-regaleira.html) · [Cultursintra site plan and well depth](https://www.regaleira.pt/media/1004/folhetoen.pdf#page=2) · [Cultursintra well photograph](https://www.regaleira.pt/media/8945/2018-relatorio-atividades-vfinal.pdf#page=44)

Cabo da Roca source controls and references. [AMN tower dimensions](https://www.amn.pt/DF/Paginas/FaroldoCabodaRoca.aspx) · [Sintra lighthouse and keeper annexes](https://paisagemcultural.sintra.pt/patrimonio/zona-especial-de-protecao/arquitetura-publica/farol-do-cabo-da-roca.html) · [Sintra memorial, plaque and walled viewpoint](https://paisagemcultural.sintra.pt/patrimonio/zona-especial-de-protecao/arquitetura-publica/cruzeiro-do-cabo-da-roca.html)

Arrábida and Portinho source controls and references. [National inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74296) · [Fundação Oriente convent and exterior views](https://www.foriente.pt/a-fundacao/convento-arrabida) · [RTP survey footage](https://arquivos.rtp.pt/conteudos/arrabida-e-o-seu-convento/) · [Instituto Superior Técnico survey of Convento Velho](https://fenix.tecnico.ulisboa.pt/downloadFile/2252194950677587/Dissertacao_Ines_Borges_97237.pdf#page=32) · [Museum exterior](https://arrabidaparquemarinho.ualg.pt/informacoes-uteis/)

### Interfaces

`createLandmark(id, ctx, tier?)` returns the usual unplaced Three.js root.
For the five models above it returns a `THREE.LOD` unless a tier from 0 to 2
is supplied. High handoffs are 245/585 m, 265/650 m, 290/680 m, 275/630 m
and 285/690 m respectively. Low, Medium and Ultra scale those distances
by 0.60, 0.80 and 1.10. The tiers share their footprint-conforming
walls and roofs, with 10% return hysteresis. `ctx.groundZ` opts into relief
unless `ctx.geographicElevation` overrides it. `disposeLandmark(root)`
releases each unique geometry and material once.

The regional plugin subtracts two 24-sided apertures from the live Regaleira
L0 terrain by interpolating the existing vertex attributes at the polygon
edges. The apertures affect rendering. Collision still follows the decoded
terrain and the shafts are intended for viewing from above. The original
geometry is restored on hide. All buildings use the existing material
palettes and the apertures consume zero new sampler slots.

### Geometry and replay

The palace and chapel thresholds stand 14 and 12 cm above the nearby v10
terrain samples, at 230.447 and 234.913 m ASL. This keeps both portals
visible on the garden slope. The independent mesh contours match the five
primary OSM shells within 0.17 mm of their centroids and 0.01° of their axes
at the precision of the generated survey. The L0 aperture test casts ten vertical probes through the
two openings, verifies eight exterior heights agree within 0.2 mm, then
checks geometry restoration and disposal. The spiral floor has 24 triangles
and covers the shaft base beneath the eight-point compass motif.

| Ensemble | Near triangles / draws | Middle | Far |
|---|---:|---:|---:|
| Regaleira | 7,312 / 17 | 2,580 / 15 | 1,408 / 14 |
| Cabo da Roca | 5,032 / 16 | 3,136 / 16 | 1,060 / 13 |
| Convento Novo | 3,002 / 8 | 1,370 / 7 | 770 / 5 |
| Convento Velho | 1,256 / 9 | 1,160 / 9 | 1,016 / 7 |
| Portinho | 2,500 / 10 | 724 / 10 | 520 / 7 |

The side-by-side comparisons use orthographic CPU rasterisation at 4 px/m
with red OSM guides. The Regaleira and Roca baseline uses the original factory
at `2f7c368`. The Arrábida baseline uses the v10 generics as simplified
footprint envelopes at their baked wall and roof heights. The 15 pairs decode
at matching dimensions. [Plans, elevations and camera file](../../../test/landmarks-lisboa/evidence/w233/)

```powershell
node client/landmarks/lisboa/w233-survey.mjs --check
node test/landmarks-lisboa/w233-evidence.mjs
node test/landmarks-lisboa/w233-evidence.mjs --timing
node test/landmarks-lisboa/w233-evidence.mjs --timing --worker-only
node --test --test-concurrency=1 "test/landmarks-lisboa/**/*.js" client/landmarks/lisboa/wave7-registry.test.mjs
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

Use the following High camera poses with tiles v10 and the usual weather warm-up.
Offshore poses can use capture PNG mode. The sandbox run used Node and offline
geometry, so integrated WebGL appearance and GPU timings await the architect.

```json
[
  {"name":"regaleira-garden-eye","lat":38.79608078,"lon":-9.39642545,"h":238.877,"yaw":-0.85419,"pitch":-0.10109,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"regaleira-garden-60m-fog","lat":38.79556367,"lon":-9.39676508,"h":310.527,"yaw":-0.71465,"pitch":-0.67804,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"fog_sintra"},
  {"name":"regaleira-chapel-eye","lat":38.79595636,"lon":-9.39626902,"h":237.009,"yaw":-2.66095,"pitch":0.09517,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"regaleira-well-overhead","lat":38.79452377,"lon":-9.39689692,"h":346.351,"yaw":0.56673,"pitch":-1.55009,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"regaleira-well-close","lat":38.79450507,"lon":-9.39687702,"h":295.893,"yaw":0.6435,"pitch":-1.26129,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"roca-padrao-eye","lat":38.78054531,"lon":-9.49875306,"h":126.266,"yaw":2.14144,"pitch":0.22406,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"roca-landward-60m","lat":38.78032133,"lon":-9.49709882,"h":184.674,"yaw":0.64965,"pitch":-0.35709,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"roca-from-sea","lat":38.77920415,"lon":-9.50039449,"h":198,"yaw":-0.76237,"pitch":-0.19273,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"arrabida-en379-1-eye","lat":38.47438422,"lon":-8.99570867,"h":267.209,"yaw":-1.86712,"pitch":-0.38639,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"convento-novo-60m","lat":38.47472173,"lon":-8.99571367,"h":338.968,"yaw":-2.26216,"pitch":-0.83615,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"convento-velho-eye","lat":38.47336994,"lon":-8.997352,"h":291.925,"yaw":2.25911,"pitch":0.30653,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"convento-velho-60m","lat":38.47386669,"lon":-8.99694787,"h":340.757,"yaw":2.74903,"pitch":-0.4336,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"portinho-fort-road-eye","lat":38.47339455,"lon":-8.98326419,"h":27.34,"yaw":-1.08227,"pitch":-0.0465,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"portinho-fort-60m","lat":38.47418799,"lon":-8.98254699,"h":60,"yaw":1.86786,"pitch":-0.70384,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"},
  {"name":"arrabida-from-sea-200m","lat":38.46741798,"lon":-8.99263384,"h":200,"yaw":0.20487,"pitch":0.07036,"time":14.5,"date":"2026-06-21","mode":"fly","wait":50,"weather":"clear_nortada"}
]
```

### Timing and verification

Node 24.19.0 measured first L0 payload construction plus landmark generation
and disposal. The Regaleira total includes cutting the two apertures. The paired
harness reused the input tiles and alternated the original factory with this
factory in one process. It exercised the Ground, Buildings, Props, Landscape
and Ocean base-stage builders. The candidate applies the new Arrábida claims
in memory to approximate a refreshed publication. Numbers are milliseconds per
build, measured under desktop load. Three warm-up pairs preceded twelve measured
pairs with 24 builds per batch. These timings exclude native textures and
GPU rendering. [Timing data](../../../test/landmarks-lisboa/evidence/w233/timing.json)

| Ensemble | Thread CPU p50/p95 before → after | Wall p50/p95 before → after | CPU p50 ratio |
|---|---:|---:|---:|
| Regaleira | 24.71/25.42 → 28.00/28.67 | 25.04/25.47 → 28.31/28.99 | 1.133 |
| Cabo da Roca | 28.04/29.96 → 29.92/31.25 | 28.98/29.87 → 30.36/31.29 | 1.067 |
| Convento Novo | 9.75/10.42 → 9.75/10.42 | 9.92/10.38 → 9.75/10.21 | 1.000 |
| Convento Velho | 4.58/5.21 → 5.21/5.88 | 4.99/5.48 → 5.41/5.65 | 1.136 |
| Portinho | 11.08/13.67 → 11.08/14.33 | 12.51/72.04 → 11.65/31.69 | 1.000 |

Regaleira and Convento Velho exceed +10% when landmark mounting is included.
The combined CPU median increased by 3.29 ms at Regaleira and 0.63 ms at
Convento Velho. Sharing Regaleira roofs and walls across tiers and batching
the tracery reduced its near geometry from 10,348 triangles and 32 draws to
7,312 triangles and 17 draws. Portinho's wall p95 varied with desktop load.

The paired worker-only CPU median ratios were 0.972 (Regaleira), 0.976
(Roca), 0.796 (Convento Novo), 0.880 (Convento Velho) and 0.928 (Portinho).
The worker-only p95 held or fell at four sites, and moved from 5.88 to
7.83 ms at Convento Velho. The original Regaleira and Roca worker inputs
are identical across the pair. [Worker timing data](../../../test/landmarks-lisboa/evidence/w233/timing-worker.json)

The final focused Lisboa run passed 175 tests in 18.72 s. All five anchors
decoded under v5, v6 and v7, and their grades agree with v10 within 5 mm.
An in-memory bake for `0/-10/-17` emitted
125 L0, 10 L1 and one L2 tile in 1.63 s, using features-v4, terrain-v7 and
the enrich-v2 sidecars. PTT1 round trips carry all 52 new building claims in
L0 and 27 eligible claims in L1. The classifier reported zero fallbacks.

The serial repository run reported 2,499 passes, two failures and two skips
in 827.97 s. The national placement test compared 630 fixture rows with
642 registry entries. The fixture regeneration test reported missing OSM
survey controls for the three new Lisboa entries and nine concurrent Sul
entries. Those national fixture and generator paths are outside W233.

### Integration requests

Publish the L0/L1 replacements in cell `0/-10/-17` and refresh `places.json`.
The current v10 publication has zero of the 52 new Arrábida claims, so generic
building meshes can overlap the new roots until a cell refresh. The Regaleira
and Roca tiles already carry all eleven exact building claims. The mapped
Roca viewpoint wall is ordinary `ROAD.WALL` and has no Heritage curtain match.
The worker did not publish data files.

Add the three entries to `client/landmarks/audit/survey-controls.mjs` with
region `lisboa`, zone 0 and radius 300 m. Use method `centroid` with
`a/677923368` and `b/677906804` for the two convents, and method `point` with
`p/5891840385` for Portinho. The three seeds are in `w233-survey.mjs`.
Regenerate `test/landmarks/survey-centres.json` once the other pending
catalogue controls are in place. The scoped Lisboa tests verify these
placements individually.

```json
[
  ["convento-da-arrabida", 0, -75093.51, -132159.19],
  ["convento-velho-da-arrabida", 0, -75432.52, -132310.15],
  ["portinho-da-arrabida", 0, -74282.94, -132089.05]
]
```

### Enum requests

None.

## Wave 30 (W241)

### Wave 32 landmark audit

The Sintra and Monserrate exteriors use the existing Lisboa materials and
three distance tiers. The 122 catalogue entries and the W233 placements
retain their IDs, anchors and rotations. All footprint measurements use
the local features-v4 extract (© OpenStreetMap contributors, ODbL). The
published tiles-v10 triangle terrain supplies the elevations. The two
palace anchors and the three audit anchors agree to 1 mm in v5, v6 and v7.
The checked-in supplement is 2,225 bytes against an 8 KiB survey budget.

| Site | Survey and model result |
|---|---|
| Palácio Nacional de Sintra | Retains the outline `-1633002` and flues `172718755`, `172718756`. Both flues rise 33 m above the working kitchen datum, with a plan separation of 9.21 m. The fitted shell preserves the open courtyards, adds stepped tiled ranges, a Sala dos Cisnes block with a ≈18.45 m ridge, a four-arch entrance with five mullioned openings above it and the east Manueline wing with ogee tracery. The roof divisions, window sizes and kitchen floor offset are working estimates. |
| Palácio de Monserrate | Retains `146132549` and directly models the four previously reviewed parts `175811091/093/095/097`. The two terminal towers and the raised central drum use their own mapped outlines and terracotta domes. The working finial crowns are ≈14.38 m, ≈14.54 m and ≈19.93 m respectively. The lawn-side portico uses the mapped roof `760409018` and an open colonnade. The adjacent double-curved lawn follows the existing terrain. In a 2 m grid inside OSM grass area `175811898`, 2,131 of 2,137 v10 samples are `PARK` and six are `WATER`. |
| Convento dos Capuchos | Existing friary and barn models retained, 2,846 triangles. The model already includes the low stepped roofline, granite boulders and dark openings. Cork is represented at the openings by the existing dark material. The small outlying chapels remain generic. |
| Palácio Nacional de Mafra | Existing model retained. Its plaza-facing projection spans 222.31 m. The bell towers are 43.01 m apart in plan, with their own crowns and a central dome behind the front. The simplified bell apertures and uncoloured wings omit the real elevation's carved detail and yellow wall fields. The dome uses the published 65 m as the height from the registry anchor. Since the anchor terrain is ≈7.3 m above the crossing, a ground-relative reading over the crossing is ≈72.3 m. The western plaza views show the overall wing and dome composition. |
| Ericeira | Existing church, fort and 12 cliff-front houses retained. The v10 vector coast at Praia dos Pescadores is precise and its area is baked as `BEACH`. In a 4 m grid on the fort polygon the raw terrain spans 12.22–15.65 m ASL, around a model base of 13.59 m. The nearby wall area spans 6.14–11.25 m around a wall base of 8.24 m, so some exposed masonry and uphill burial can remain. The decoded ground under the two mapped breakwaters (`490740039`, `1342511936`) includes sea-class cells, with the breakwaters represented in the v10 landcover. This is a coastal ground follow-up. |

[Sintra inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69856) ·
[Sintra municipal elevation description](https://paisagemcultural.sintra.pt/conheca-o-nosso-patrimonio/palacio-nacional-de-sintra.html) ·
[Sintra municipal room layout](https://paisagemcultural.sintra.pt/depoimentos/custodio-vieira-da-silva.html) ·
[Operator plan and 33 m chimney measurement](https://www.parquesdesintra.pt/media/m5kbj21j/sintra_pt.pdf#page=2)

[Monserrate exterior and plan](https://www.parquesdesintra.pt/media/dgceqnkx/monserrate_pt.pdf#page=1) ·
[Monserrate lawn](https://www.parquesdesintra.pt/pt/parques-monumentos/parque-e-palacio-de-monserrate/recantos/relvado/)

[Capuchos inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=72838) ·
[Capuchos operator history](https://www.parquesdesintra.pt/pt/parques-monumentos/convento-dos-capuchos/historia/) ·
[Mafra basilica dimensions](https://www.pnmafra.gov.pt/basilica/) ·
[Mafra municipal façade survey](https://www.cm-mafra.pt/cmmafra/uploads/writer_file/document/5534/percurso_historico_na_urbe_de_mafra_pt.pdf#page=1) ·
[Ericeira fishing port breakwater](https://www.cm-mafra.pt/pages/1323?news_id=6888)

### Runtime and evidence

`createLandmark(id, ctx, tier?)` returns the unplaced Lisboa root. For the two
palaces, omit `tier` for `THREE.LOD` or pass 0, 1 or 2 for an individual level.
High handoffs are 225/590 m at Sintra and 200/520 m at Monserrate. Low,
Medium and Ultra scale those distances by 0.60, 0.80 and 1.10, with 10%
hysteresis. `ctx.groundZ` enables geographic elevations unless
`ctx.geographicElevation` overrides it. `disposeLandmark(root)` releases
each unique geometry and material.

The existing Lisboa plugin mounts a single far Sintra root on L1
`0/1/-54/-47` when that tile is visible. L0 `0/0/-214/-188` takes
precedence during a handoff. This supplies the silhouette at the
Pena viewpoint, ≈1.09 km away, where High chooses L1. Both chimney crowns
clear the decoded terrain along the ray. The axial probe with 199 samples
had ≈34 m minimum terrain clearance. The tip axes are ≈3.4 m apart in
that camera's horizontal projection. The new path uses the existing
landmark materials, with zero new terrain samplers.

The paired CPU-rendered plan and elevation images use a common box at
4 px/m and traced OSM guides. The reference factory uses `bc1b95b` with
the same shared geometry adapter. All 13 pairs decode at matching sizes.
Seven pairs for Capuchos, Mafra and Ericeira are byte-identical.
The standalone pre-edit counts in `baseline.json` used the shared builder
as it stood at the start of the wave. The table uses the paired rerender
after the shared batching changes present in the validation tree.
[Evidence, camera file and timings](../../../test/landmarks-lisboa/evidence/w241/)

| Palace | Before triangles / draws | Near | Middle | Far | Plan IoU | Centroid error | Façade axis |
|---|---:|---:|---:|---:|---:|---:|---:|
| Sintra | 12,294 / 9 | 5,449 / 8 | 4,243 / 8 | 3,406 / 5 | 0.984 | 0.491 m | < 0.01° |
| Monserrate | 17,118 / 13 | 4,959 / 8 | 1,718 / 8 | 1,334 / 7 | 0.961 | 0.036 m | < 0.01° |

Node 24.19.0 passed 182 of 182 regional tests in 61.03 s. The paired
High L0 measurements used fresh decodes, the same base worker builders
and alternating `bc1b95b` and candidate landmark factories with
construction and disposal on the main thread. The candidate applies the
new Monserrate replacement in memory. Twelve measured pairs of 24
builds followed three warm-up pairs. Timings are milliseconds per build
under desktop load. Native material texture uploads, GPU rendering and
standalone L1 CPU timings remain unmeasured.

| Anchor | Thread CPU p50/p95 before → after | CPU p50 change | Wall p50/p95 before → after |
|---|---:|---:|---:|
| Sintra `0/0/-214/-188` | 54.67/60.54 → 57.29/61.25 | +4.8% | 90.32/104.18 → 94.09/113.59 |
| Monserrate `0/0/-219/-188` | 24.75/28.63 → 25.38/29.96 | +2.5% | 43.79/55.98 → 47.39/63.10 |

[Paired timing results](../../../test/landmarks-lisboa/evidence/w241/timing.json)

The interrupted repository run's W181 waterfront gate passed Ribeira, Ribeira das
Naus, Cais do Sodré, Gaia and Aveiro. Paired wall p50 ratios were
1.050, 1.072, 0.992, 0.989 and 1.033. Pooled CPU ratios were
1.034, 0.982, 0.999, 0.986 and 0.992, respectively. Absolute candidate
CPU batch p95 ranged from 23.33 to 49.50 ms under concurrent desktop load.

The completed repository run on Node 24.19.0 reported 2,587 tests, with
2,580 passes, five failures and two skips in 2,133.96 s. Both skips
required raw Copernicus TIFFs. The W241 tests passed within that run.
The failures were outside the two W241 paths:

- `test/buildings/benchmark.mjs`: `test failed`, with the diagnostic
  `failures: ["timing"]`. The wall ratio was 1.0617 against a limit of
  1.055. The CPU ratio was 1.0626 against a floor of 1.02.
- `test/ground/waterfront.test.js`: `Ribeira: paired wall p50 ratio
  1.059 exceeds 1.055 with CPU ratio 1.047 above 1.02`. Node counted
  the Ribeira subtest and its W181 gate parent as two failures. Ribeira
  das Naus, Cais do Sodré, Gaia and Aveiro passed.
- `test/landmarks/placement-audit.test.js`: `Expected values to be
  strictly equal: 647 !== 649`.
- `test/landmarks/survey-generation.test.js`: `Missing survey controls
  for forte-de-santo-alberto-do-pessegueiro,
  forte-de-nossa-senhora-da-queimada`.

The isolated timing checks passed after the repository run. Ribeira
recorded a paired wall p50 ratio of 0.966 and a pooled CPU ratio of
0.986 in the W181 gate (396 first builds per variant). The dense
buildings benchmark recorded ratios of 1.0108 and 1.0280, respectively
(128 builds per variant, `failures: []`). The results distinguish the
timing failures in the full run from the missing survey controls.

```powershell
node client/landmarks/lisboa/w241-survey.mjs --check
node test/landmarks-lisboa/w241-evidence.mjs
node test/landmarks-lisboa/w241-timing.mjs
node --test --test-concurrency=1 "test/landmarks-lisboa/**/*.js" client/landmarks/lisboa/wave7-registry.test.mjs
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
node --test --test-concurrency=1 --test-name-pattern '^v7 waterfront terrain, roads and areas track the 30 ms L0 budget against W181$' --test-skip-pattern '(Ribeira das Naus|Cais do Sodre|Gaia|Aveiro)$' test/ground/waterfront.test.js
node --test --test-concurrency=1 test/buildings/benchmark.mjs
```

### Cameras

High, tiles-v10, 4 px/m evidence above and separate capture poses below.
The eye poses use the v10 ground plus 1.7 m. The aerial offsets are
55–75 m, except the offshore Ericeira pose, which uses 65 m ASL.
Waterfront aerials use PNG capture mode. The poses were checked against
the terrain and baked building footprints in Node. Browser replay and
GPU timing remain an integration check.

```json
[
  {"name":"sintra-palace-square-eye","lat":38.79748369,"lon":-9.39005013,"h":207.59,"yaw":0.97419,"pitch":0.4285,"time":15,"wait":50,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"sintra-palace-town-aerial","lat":38.79712414,"lon":-9.38933171,"h":250.946,"yaw":1.00173,"pitch":-0.19844,"time":15,"wait":50,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"sintra-palace-from-pena","lat":38.78838,"lon":-9.39377,"h":478.235,"yaw":-0.28229,"pitch":-0.22277,"time":15,"wait":50,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"monserrate-lawn-eye","lat":38.79382428,"lon":-9.42092699,"h":155.87,"yaw":-0.44566,"pitch":0.38671,"time":15,"wait":50,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"monserrate-lawn-aerial","lat":38.79319589,"lon":-9.42100444,"h":206.146,"yaw":-0.06687,"pitch":-0.34991,"time":15,"wait":50,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"capuchos-forecourt-eye","lat":38.78439758,"lon":-9.43794741,"h":330.302,"yaw":1.8057,"pitch":0.27615,"time":15,"wait":50,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"capuchos-forest-aerial","lat":38.78444952,"lon":-9.43760461,"h":381.699,"yaw":1.74219,"pitch":-0.70993,"time":15,"wait":50,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"mafra-plaza-eye","lat":38.93657774,"lon":-9.32764485,"h":230.819,"yaw":-1.2126,"pitch":0.32776,"time":15,"wait":50,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"mafra-plaza-aerial","lat":38.93614475,"lon":-9.32862973,"h":292.604,"yaw":-1.13098,"pitch":-0.19418,"time":15,"wait":50,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"ericeira-pescadores-eye","lat":38.96452265,"lon":-9.4187698,"h":5.384,"yaw":0.43851,"pitch":0.12296,"time":15,"wait":50,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"},
  {"name":"ericeira-pescadores-aerial","lat":38.96476301,"lon":-9.42068642,"h":65,"yaw":-1.05808,"pitch":-0.26099,"time":15,"wait":50,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"}
]
```

### Integration requests

- Rebake L2 cell `0/-14/-12` from the v10 inputs before publishing the new
  Monserrate portico. Its way `760409018` is the only new replacement
  assignment, in L0 `0/0/-219/-188`. The current publication has its
  generic roof. All original Sintra and Monserrate claims already resolve
  to the correct owners in v10. The coastal and Mafra checks need no rebake.
- The new source-control import in `audit/survey-controls.mjs` is
  `import { surveySites as lisboaW241 } from '../lisboa/w241-survey.mjs';`.
  The four palace and friary rows below are already present in the Wave 7
  snapshot. If migrating them to the live audit list, append the four
  entries from `lisboaW241` and filter the same IDs from the legacy
  input before the audit merge. Keep the existing Ericeira row for the
  principal church shell. The centroid of the entire relation is
  `[-111284.88, -77107.64]`.
- The rebuilt geometry replaces no mapped Heritage walls or churches.
  Keep the existing wall masks. The Ericeira follow-up is the current
  terrain and breakwater representation.

```json
[
  ["convento-dos-capuchos", 0, -113398.33, -97323.48],
  ["ericeira-igreja-e-arriba", 0, -111293.44, -77107.23],
  ["palacio-de-mafra", 0, -103418.64, -80517.57],
  ["palacio-de-monserrate", 0, -111861.55, -96244.91],
  ["palacio-nacional-de-sintra", 0, -109249.09, -95891.32]
]
```

### Enum requests

None.

## Wave 30 (W252)

The Regaleira tile reuses its two-well cut by the identity of the source
`BufferGeometry`. Showing the tile attaches the cut and hiding restores the
source. On source disposal a one-shot listener drops the weak cache entry
and disposes the cut. The tile adapter still owns the original terrain and
its eviction. One copy of the cut buffers stays resident with the source
while the tile is hidden. Landscape and Ocean run before Lisboa and provide the live
geometry at show time. The Pico lajido overlay attaches afterward and borrows
that geometry. A combined synthetic payload exercised both hooks through
ten show/hide cycles, an extension, eviction and a replacement at the same
tile key. The source index was read once by the clipping algorithm and each
cut was disposed once. The existing v10 check still finds both wells clear,
with the sampled surrounding ground within 0.2 mm of the original.

The two Lisboa-specific canvas maps, raised ceramic and polychrome tiles,
use W245's shared texture leases with Lisboa keys. The plugin holds a lease
for each map painted during its runtime, so eviction and later remounts
reuse both the canvas and the texture. The maps are acquired on demand.
Plugin shutdown releases the warm leases. Live material leases continue
to protect the maps until the last material releases them. Standalone
models share maps across concurrent mounts and release them when the last
model closes. The base stone and tile textures now use the national shared
palette option with its normal last-material lifetime.

```js
createLandmark(id, ctx, tier?)             // THREE.Group or THREE.LOD
disposeLandmark(root)                     // void
regionalMaterials(THREE, palette, uNight) // Record<string, THREE.MeshStandardMaterial>
retainRegionalTextures(THREE)             // () => void, owned by the Lisboa plugin
```

### Measurements

The Node 24.19.0 replay used the engine tile adapter with the headless
geometry fixture and the decoded High terrain from v10 tile
`0/0/-215/-188`. It alternated the `eef27dc` Lisboa plugin and W252 in
one process under shared desktop load. Figures are CPU-side wall time
for `adapter.show(tile, true)`, including the Lisboa hook and the
adapter's bounds pass. Each variant contributed 50 measured first
shows and 500 repeated shows after ten warm-up cycles. The probe covers
the terrain and the Lisboa hook. Full-scene cost, GPU uploads and pixel
comparisons require the integrated client.

| Show | Baseline p50 / p95, ms | W252 p50 / p95, ms |
|---|---:|---:|
| First, run 1 | 1.169 / 1.776 | 1.293 / 2.628 |
| Repeated, run 1 | 1.276 / 1.934 | 0.002 / 0.008 |
| First, run 2 | 1.317 / 2.138 | 1.356 / 2.244 |
| Repeated, run 2 | 1.340 / 2.137 | 0.002 / 0.008 |

The Regaleira and Sintra Palace High near, middle and far geometry digests
match `eef27dc`. They cover
mesh order, attributes, index data where available, transforms, instance
matrices, material keys and shadow flags. The texture test counts zero
new textures for a second simultaneous MAAT root and zero new Lisboa
maps on sequential remounts of ceramic and polychrome. It also checks
one disposal per map after the last lease.

### Validation

```powershell
node --test --test-concurrency=1 'test/landmarks-lisboa/**/*.js' client/landmarks/lisboa/wave7-registry.test.mjs
node test/landmarks-lisboa/w252-timing.mjs
node --test --test-name-pattern 'v7 waterfront terrain, roads and areas track the 30 ms L0 budget against W181' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The Lisboa suite passed 185 of 185 tests in 32.70 s. The two isolated
waterfront runs used 396 first builds per variant and site against W181
under shared desktop load. Run 1 passed 6 of 6 in 197.22 s. Run 2
passed 4 of 6 in 209.94 s. Ribeira exceeded both the 1.055 wall and
1.020 CPU thresholds, which also failed its parent test. These runs
exercise the ground worker builders. The Lisboa main-thread paths are
outside the benchmark workload.

| Site | Run 1 wall / CPU ratio | Run 1 wall p50, ms | Run 2 wall / CPU ratio | Run 2 wall p50, ms |
|---|---:|---:|---:|---:|
| Ribeira | 1.004 / 1.049 | 36.33 | 1.077 / 1.054 | 54.29 |
| Ribeira das Naus | 0.992 / 0.980 | 33.34 | 0.990 / 1.058 | 49.01 |
| Cais do Sodré | 1.017 / 1.072 | 48.02 | 1.000 / 0.981 | 47.80 |
| Gaia | 0.920 / 0.940 | 21.20 | 0.914 / 1.003 | 17.39 |
| Aveiro | 0.976 / 1.007 | 51.40 | 1.008 / 0.991 | 37.22 |

The serial repository run with a 4,096 MiB Node heap completed in
1,253.08 s. It reported 2,637 passes, three failures and two skips
out of 2,642. Both skips require raw Copernicus TIFFs. The W252 tests
and all five waterfront controls passed. The full-suite waterfront
wall ratios were 0.908–1.035, with CPU ratios of 0.953–1.035.

| Failing check outside Lisboa | Diagnostic |
|---|---|
| `test/buildings/benchmark.mjs` | Paired wall p50 ratio 1.1222 and pooled CPU ratio 1.0507 against limits of 1.055 and 1.02. |
| `test/landmarks/placement-audit.test.js` | The checked-in fixture has 649 survey rows for 655 registry entries in the shared tree. A read-only count identified Peneda, Caldeiras da Lagoa das Furnas, Biscoitos and three Machico records without fixture rows. |
| `test/landmarks/survey-generation.test.js` | A read-only replay reproduced missing survey controls for `caldeiras-da-lagoa-das-furnas`, `piscinas-naturais-dos-biscoitos`, `baia-de-machico`, `capela-dos-milagres-machico` and `forte-de-nossa-senhora-do-amparo`. |

### Architect cameras

Use the existing High v10 poses `regaleira-well-overhead` and
`regaleira-garden-60m-fog` in
[W233 cameras](../../../test/landmarks-lisboa/evidence/w233/cameras.json),
and `sintra-palace-town-aerial` in
[W241 cameras](../../../test/landmarks-lisboa/evidence/w241/cameras.json).
Compare the two well mouths and the palace roofs across an L0 hide/show
cycle. The Node validation used no browser.

### Integration requests

The existing poses cover the integrated appearance checks. The patch uses
the current tile format and requires no bake.

### Enum requests

None.

## Wave 40 (W342)

### Audit and selection

Run `node test/landmarks-lisboa/w342-audit.mjs` to rank all 122 entries at High, nearest visible level. The table records the pre-edit run at 22cf4f5. The script measures the current geometry on each run. Its manual architectural inventory is keyed to the registry order tested by index.js. Review the inventory when adding or reordering sites.

Score = 10 log10(1 + 10D) + M + O + R + C + T − 2B. D is instanced triangles divided by the registered footprint rectangle in square metres. M counts distinct materials. O/R/C/T are binary judgements for openings, shaped roof, mouldings or courses, and tower or vertical crown. B is the fraction of triangles from generic box primitives. Both the rectangular denominator and the box proxy penalise scattered complexes, tracks and modernist architecture. These are screening scores, not measurements of visual fidelity.

|Rank|Original model|D|M|ORCT|B|Score|
|---|---|---:|---:|---|---:|---:|
|1|Museu Nacional dos Coches|.034|3|1000|.94|3.41|
|2|Casino Estoril|.033|3|1000|.88|3.48|
|3|Pavilhão do Conhecimento|.036|3|1000|.86|3.63|
|4|Boca do Inferno|.060|3|0000|.65|3.73|
|5|Gulbenkian|.161|3|1000|.98|6.21|
|6|Elevador da Glória|.076|4|1100|1|6.45|
|7|Forte de São Julião da Barra|.038|4|1011|.93|6.54|
|8|Casa das Histórias Paula Rego|.044|3|1101|.45|6.70|
|9|Portinho da Arrábida|.041|4|1110|.79|6.89|
|10|Fundação Champalimaud|.137|4|1000|.82|7.11|

I prioritised visitor-facing buildings with fewer than 1,500 initial triangles. Cinema São Jorge (#12, 7.66) and Carlos Lopes (#17, 8.17) have prominent fronts on central Lisbon routes. Boca do Inferno is a landscape, Glória is a linear transport site and the Portinho ensemble already uses the newer distance tiers. The fort's ramparts remain basic but sufficient for offshore views. The broad Gulbenkian and Champalimaud compositions are reasonable from across their gardens and riverfront paths. These are model-based assessments pending captures.

### Geometry and references

|Site|Original triangles|High near|Far|High switch (m)|Near materials|
|---|---:|---:|---:|---:|---:|
|Coches|1486|3733|1549|340|3|
|Casino|644|3222|694|330|3|
|Conhecimento|224|1991|263|260|3|
|Paula Rego|134|682|190|175|3|
|São Jorge|312|1450|322|145|4|
|Carlos Lopes|1052|1327|955|280|4|

- [Coches architect statement, plans and photographs](https://www.archdaily.com/637271/museu-dos-coches-paulo-mendes-da-rocha-mmbb-arquitetos-bak-gordon-arquitectos). Kept the elevated blank volumes, added bearings, transverse beams, entrance mullions, a service core and bridge framing.
- [Cascais architectural route](https://cultura.cascais.pt/sites/default/files/anexos/gerais/new/2022_patrimonio_rota_arquitetura_modernista_estoril_1.pdf#page=5) and [casino operator on the revolving entrance](https://casino-estoril.pt/assets/PRESS%20RELEASES/2026/Fevereiro/ceclanonovochines.pdf#page=1). Added a static glass drum and metal stiles, canopy ribs, parapet and two scales of glazing.
- [Ciência Viva](https://www.pavconhecimento.pt/visite-nos/informacoes-gerais/) and [ISCTE architectural record](https://repositorio.iscte-iul.pt/server/api/core/bitstreams/7972ae99-b235-4c6e-9875-bc837282b9b9/content#page=88). Preserved the courtyard. Re-centred the canopy on the long survey edge and separated the upper strip from the entrance glazing.
- [Fundação D. Luís I](https://www.fdl.pt/paula-rego/building) and [Souto de Moura project drawings and photos](https://www.archdaily.com/103106/casa-das-historias-paula-rego-eduardo-souto-de-moura). Both truncated pyramids have a concrete lip, dark shaft and recessed glazing. Projecting jambs frame the lower openings.
- [Cinema façade photograph](https://cinemasaojorge.pt/wp-content/uploads/2024/07/Materiais-Divulgacao-julho-2024-1.pdf#page=1) and [venue technical rider](https://cinemasaojorge.pt/wp-content/uploads/2024/06/rider_csj_24_v2.pdf#page=5). Aligned the marquee with the sloping street edge, added stylised channel letters, door divisions and vertical reveals.
- [Lisbon restoration](https://www.lisboa.pt/cidade-informa/noticias/detalhe/pavilhao-carlos-lopes-devolvido-a-lisboa) and [four tile panels](https://rr.pt/noticia/pais/2026/04/20/pavilhao-carlos-lopes-fica-sem-painel-de-azulejos-mas-so-durante-o-restauro/467641/). The old fallback placed the portico on the bounding rectangle. The rebuilt portico, five shadowed bays, four framed panels, pilasters, gables and ridge follow the diagonal hall. Panels use the common ceramic pattern. The individual scenes are omitted.

The references guide composition. Small dimensions, counts of glazing divisions, lettering and colours are interpretations. The surveyed coordinates, replacement IDs, elevations and reference heights are unchanged. Only the reviewed builders adapt nested survey rings to the flat coordinate arrays required by the ground triangulator. Without this conversion, walls were present but caps and soffits were empty. A package-wide conversion also changed locked W241 controls, so other sites retain their existing behaviour.

### API and checks

`createLandmark(id, ctx, tier)` retains its existing call contract. Omit tier for these six. Low builds a single reduced model. Medium, High and Ultra use THREE.LOD with 10% hysteresis and switch multipliers 0.8, 1 and 1.1. Both levels share the regional materials and night uniform. The package limit is 60,000 triangles and four materials for these sites. No additional shader or texture is needed.

- Node 24.19.0, `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs` passed 191/191 in 27.335 s, zero skips. W342 checks repeatability, signature geometry, survey registration, vertical and horizontal bounds, projected coverage above 94% for large rings and less than 3% courtyard intrusion at both levels, using the audit raster.
- `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w342.json` returned six clear v10 poses. No browser launched. The geometry counts do not measure frame time.
- Two isolated runs of `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js` each passed 7/7 in 126.745 and 119.549 s under load. Candidate CPU batch p95 in ms per build for Ribeira, Ribeira das Naus, Cais do Sodré, Gaia and Aveiro respectively was 38.83/31.33/36.50/18.17/33.83 and 39.00/31.33/36.50/15.67/36.50. The paired checks passed despite absolute results over 30 ms. Paired wall p50 ratios ranged from 0.953 to 1.037.
- Full suite once with `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs` took 1,898.130 s. Of 3,208 tests, 3,204 passed, two skipped and two failed. Waterfront passed. The file-level failure in `test/buildings/shop-lighting.test.js` and the Fátima OSM check at `test/landmarks/w231-fidelity.test.js:82` did not recur. Both entire files passed together (14/14 in 4.262 s) with the same memory and concurrency settings. Cause undetermined. No changes were made to either file.

### Integration requests

Capture [the six poses](../../../tools/qa/cameras/polish-w342.json) before and after at High. Check the lettering, the diagonal portico, courtyard and skylights, then compare night response and walk through each switch distance. Measure paired ANGLE High frame p95 at Coches, the largest near mesh here. The +0.2 ms limit remains unverified. Review the same nested-ring issue separately on older sites before changing locked triangle fixtures. No rebake or enum changes required.

### Round 2

Re-ran the 122-site audit at 5554ef9. Among the remaining candidates, I prioritised large buildings and visitor routes with exposed elevations. Boca do Inferno is principally a landscape, Glória and Lavra are vehicles on tracks, and the Arrábida complexes already have three distance levels. The six selected sites use the existing registry, placement, survey contours and height references. No digest fixtures changed.

|Site|Initial score|Previous High triangles|High near / far|Near / far draws|Switch at High|
|---|---:|---:|---:|---:|---:|
|Gulbenkian|6.21|8680|12730 / 4246|4 / 4|370 m|
|São Julião da Barra|6.54|3352|9601 / 4653|10 / 9|385 m|
|Champalimaud|7.11|5580|7691 / 2843|5 / 5|345 m|
|José Alvalade|7.57|6288|17760 / 7124|8 / 7|430 m|
|Luz|7.67|6672|20938 / 7906|7 / 7|450 m|
|Centro Cultural de Belém|9.20|11080|31685 / 13717|4 / 4|380 m|

**Design and references**

- [Gulbenkian building archive](https://gulbenkian.pt/jardim/arquivo-digital/do-projeto-de-execucao-a-obra-1963-1969/) and [Foundation report, page 19](https://gulbenkian.pt/wp-content/uploads/2025/05/FCG_Relatorio-e-Contas-2024_PT.pdf#page=19). Replaced the disconnected upper strips with concrete piers, timber divisions and recessed glazed bands. The CAM engawa is interpreted as two runs of recessed glazing with a sloping timber soffit and white ceramic edge inside the measured southern faces. The real canopy projection is constrained here by the survey.
- [Portuguese lighthouse authority](https://www.amn.pt/DF/Paginas/FaroldeSJuliao.aspx) and [heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74730). Tapered stone walks follow the bastions. The tiled barracks have pitched roofs and recessed surrounds. The lantern gallery rail follows the shaft's actual corners.
- [Charles Correa Foundation photographs and plans, page 19](https://charlescorreafoundation.org/wp-content/uploads/2020/05/newsletter_volume-1-3.pdf#page=19). Glazing follows the changing clinic wall direction. The auditorium oculus is a recessed disk with an annular reveal cut into one wall. Omitted duplicate faces of the enclosed lower block.
- [Sporting venue](https://backoffice.sporting.pt/pt/clube/infraestruturas/estadio-jose-alvalade/historia) and [entrance photographs](https://www.sporting.pt/pt/noticias/clube/noticias/2024-04-17/estadio-jose-alvalade-com-nova-porta). Layered concourse openings, green and yellow cladding, four leaning masts and diagonal stays.
- [Populous stadium photograph, page 24](https://populous.com/uploads/2021/09/Populous-Italia-Brochure.pdf#page=24) and [Benfica history](https://www.slbenfica.pt/instituicao/clube/historia/estadios/estadio-slb). Four red roof arches spring from the canopy with radial ties. Both stadia use a continuous deck, recessed entry bays, a stepped bowl and a roof with the surveyed inner aperture. Supports use intersections with the outer ring. The deck spans to that perimeter rather than extrapolating decorative trusses from the bounding rectangle.
- [CCB architects](https://www.risco.org/pt/projectos/cultura/centro-cultural-de-belem) and [institution](https://www.ccb.pt/sobreoccb/). Articulated stone courses, deep glazed entrances, smaller recessed lights and parapet bands follow the individual base, wings and upper modules. All 19 raised module anchors fall in a ground-level support polygon.

The API and quality multipliers are unchanged. The near mesh cuts reveals into wall strips and the far mesh collapses most reveals to flush openings. Both retain roof outlines and share night-responsive materials. Bay counts, trim dimensions, strut placement and colour patterns are procedural interpretations. No tile or enum changes are needed.

**Verification**

- `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs` passed 197/197 in 34.319 s. The six new tests compare two builds, both tiers, triangle limits, signature material heights, unchanged placement, and transformed vertices grouped by triangle or instance. Footprint tolerance is 1 mm. The stadium check uses the outer envelope including the pitch. The fort check excludes the broad site as a substitute for the lighthouse and barracks above the curtain. Measured tops are within 3 mm of all six references. Vertex tests do not establish structural connectivity or visibility under every camera.
- `node tools/qa/pose-check.mjs <input> --fix --out tools/qa/cameras/polish-w342-r2.json` used a separate temporary input. All six [flight poses](../../../tools/qa/cameras/polish-w342-r2.json) passed with zero displacement and passed a second read-only check on v10. Three look inland from over water. Compare at High and then at night, particularly along the CAM soffit, the auditorium opening, stadium roof edges and CCB terraces. No browser or rebake was used.
- `node test/landmarks-lisboa/w342-angle.mjs` uses the existing W344 EGL runner and W341 projection method at the CCB camera, High, 1920 × 1080, ANGLE D3D11 on an RTX 5080. The baseline loads the local 5554ef9 CCB builder. Across 100 alternating pairs of 16 draws per variant after warm-up, the before/after p95 was 0.01499/0.02067 ms and the p95 of paired differences was **+0.00814 ms**, below +0.2 ms. The two streams were 11,080 triangles in 3 calls and 31,685 in 4. This controls isolated geometry cost with a common test shader. The integrated scene, full materials and visual transitions still require architect captures.
- Two isolated `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js` runs each passed 7/7 in 112.033 and 122.758 s. Under load Cais do Sodré CPU batch p95 was 33.83 and 36.50 ms/build, above 30 ms, with paired CPU ratios 1.032 and 1.029.
- Full suite once with `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`: 3,298 tests, 3,296 passed, two skipped, zero failures or cancellations in 1,622.169 s.

### Round 3

The local checkout at cee7981 contained the working Round 2 models and tests outside the local commit history. I kept them in place. The renewed audit excluded all twelve previous choices and prioritised older architectural models over natural sites, funicular cars and newer multi-tier ensembles. The survey, registry, placement, reference heights, night uniforms and public API remain unchanged. No digest fixtures were changed.

|Model|Audit score|Before High|High near / far triangles|Near / far draws|High switch|
|---|---:|---:|---:|---:|---:|
|Fortaleza de São Filipe|8.11|2766|3235 / 2163|4 / 4|325 m|
|Gare do Oriente|8.38|15232|19916 / 12236|7 / 7|420 m|
|Forte de São Bruno|9.65|1020|1576 / 872|4 / 4|210 m|
|Torres das Amoreiras|10.02|9864|20955 / 3097|7 / 6|430 m|
|Pavilhão de Portugal|10.03|2676|4492 / 1896|6 / 6|315 m|
|Técnico central pavilion|10.13|2224|6015 / 1899|6 / 4|265 m|

**Design and supporting sources**

- [Setúbal municipality](https://noticias.mun-setubal.pt/turismo/forte-s-filipe-reabre-em-festa/) and [regional heritage record](https://redepatrimoniofids.amrs.pt/forte-de-sao-filipe/). Both perimeter walks taper inside the surveyed corners. São Filipe's gateway and smaller chapel arches use recessed returns in their own wall coordinates. The lodge has a tiled pitched roof and framed bays. The belfry runs down through the lodge and the old detached staircase is gone.
- [Calatrava's station project and gallery](https://www.prod.calatrava.com/projects/oriente-station-lisboa.html). Four platform axes carry eight adjoining bays each, using their measured spacing of approximately 17 m in both directions. The trees have forked branches, purlins and perimeter beams. Added concourse glazing, end bearings and platform soffits. The western bus roof now follows six separate strips within the comb-shaped survey. All 32 trunk centres were checked against their respective platform polygons.
- [São Bruno heritage inventory](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=74116). Retained both courtyard openings and moved the old free-standing gate onto the inland wall. White stone arch, recessed entrance, crest, parapet and two low tiled ranges sit on the masonry.
- [Amoreiras operator](https://amoreiras.com/shopping-tour/) and [Lisbon planning documentation](https://www.lisboa.pt/fileadmin/portal/temas/urbanismo/planos_pormenor/amoreiras/alteracao/proposta_suspensao/pp_amoreiras_alteracao_relatorio_suspensao.pdf#page=2). The three mapped tower shells have individual glazing strips, concrete courses, pink shoulders, diagonal braces and paired blue crowns. The retail podium has two different opening rhythms.
- [University of Lisbon](https://www.ulisboa.pt/unidade-organica/pavilhao-de-portugal) and [Balmond Studio](https://www.balmondstudio.com/work/portuguese-national-pavilion.php). The concrete sheet follows the shared surveyed edges with short exposed steel links that terminate at the support planes. Added tiled pier faces, courtyard reveals and a supported portico with an underside.
- [Técnico campus tour](https://tecnico.ulisboa.pt/pt/noticias/campus-e-comunidade/a-descoberta-da-historia-e-dos-espacos-do-tecnico/) and [façade restoration photographs](https://stb.pt/portfolio/ist-pavilhao-central-fachadas/). Stepped entrance recesses, tall pilasters, divided windows, raised lettering and an upper block follow the Alameda frontage. The steps are recessed to stay inside the measured footprint.

Trim dimensions, tower profiles, lettering, roof subdivisions and small openings are interpreted at game scale. Medium and higher retain both levels with the existing hysteresis. Low builds only the reduced mesh. The distant models simplify the reveals, small ribs and mullions without dropping the signature roofs.

**Verification**

- `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs` passed 203/203 in 34.759 s. The new tests compare two builds and both levels, checking every transformed triangle's vertices and edge midpoints against a single survey polygon including holes (1 mm boundary tolerance). High tower and fort elements must fit the appropriate upper plan. Tests also check all parts represented, signature materials at specific elevations, heights, positions, switch distances and combined mesh budgets. The greatest height deviation measured was 8.2 mm at Oriente's ridge. These samples do not prove watertightness or every physical contact.
- `node tools/qa/pose-check.mjs <temporary-input> --fix --out tools/qa/cameras/polish-w342-r3.json` used distinct input and output files. All six [flight poses](../../../tools/qa/cameras/polish-w342-r3.json) passed on v10 without displacement and passed a second read-only check. Only the Portugal Pavilion view is over water. Compare at High by day and night, including the lettering, tower shoulders, platform roof, arch returns and canopy ends. No browser, tile rebake or enum changes.
- `node test/landmarks-lisboa/w342-angle.mjs --round-3` measured Amoreiras, the largest near mesh in this round, against the local cee7981 builder. High geometry at the new camera, ANGLE D3D11 on an RTX 5080, 1920 × 1080, 100 alternating pairs of 16 frames. Before and after p95 were 0.20257 and 0.18936 ms under load. The p95 of the paired differences was **+0.10826 ms** against the +0.2 ms limit. The benchmark uses a common shader and projected geometry. Full materials, surrounding tiles and in-game p95 remain unmeasured.
- Two isolated `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js` runs passed 7/7 each in 136.603 and 175.065 s. Paired checks passed despite absolute CPU p95 above 30 ms at four sites in each run. At Ribeira, CPU p95 was 39.00 and 46.83 ms per build with CPU ratios 1.058 and 1.032.
- Full suite once with `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`: 3,338 tests, 3,333 passed, three failed, two skipped in 2,126.051 s. All failures were the waterfront budget parent and two subtests at `test/ground/waterfront.test.js:407`. Ribeira wall/CPU ratios were 1.077/1.098 and Cais do Sodré 1.057/1.034 against 1.055/1.02. These compare ground builders without running the Lisboa models. The reason for the difference from the two isolated runs is undetermined. No ground code or thresholds were changed.

### Round 4

The next six public buildings on visitor routes came from the Wave 7 and 8 survey sets. The scores and preview triangle counts below precede this pass. This selection excludes the earlier rounds, landscape features and vehicles. All near/far figures are High with geographic elevation, counting each level independently.

| Site | Score | Old preview | Near / far triangles | Draws | Switch (m) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Forte de Santo António da Barra | 8.79 | 1,038 | 4,430 / 2,182 | 10 / 9 | 300 |
| Museu do Neo-Realismo | 9.42 | 364 | 1,194 / 538 | 4 / 4 | 170 |
| Biblioteca Nacional de Portugal | 9.88 | 8,160 | 12,768 / 4,402 | 4 / 4 | 350 |
| Gare Marítima de Alcântara | 10.09 | 1,182 | 4,590 / 1,876 | 3 / 3 | 285 |
| Museu Nacional de Etnologia | 10.37 | 2,766 | 8,544 / 2,674 | 4 / 3 | 245 |
| Estufa Fria de Lisboa | 10.55 | 6,558 | 18,853 / 6,965 | 5 / 4 | 310 |

**References and interpretation**

- [Cascais](https://cultura.cascais.pt/list/patrimonio/forte-de-santo-antonio-da-barra-ou-forte-velho) and the [heritage record](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=72759) inform the irregular stone perimeter, round garitas with tapered caps on the coping and tiled white inner ranges. The raised room fits the west range. The coping turns inward at each surveyed corner.
- [Museum gallery](https://www.museudoneorealismo.pt/o-museu/galeria-63) and [FIMS façade study](https://arquivofims.up.pt/index.php/esquisso-de-fachada-17) inform the dark folded screen, narrow glazing slots, tall side light and contrasting entrance at Vila Franca. The folds return to a recessed backing.
- [Pardal Monteiro's library](https://pardalmonteiro.com/portfolio_page/biblioteca-nacional-lisboa/) informs the contrast between the broad public rooms and tall book stack. Five ribbons express the exposed upper storeys above the reading rooms. Stone piers sit inside the entrance cut.
- [Port of Lisbon](https://www.portodelisboa.pt/espacos-historicos) and the [Alcântara listing](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=330115) inform the river loggia, white spandrels, horizontal glazing and raised hall with a rounded return.
- [Museum history](https://museudeetnologia.pt/about/) and [municipal photograph, p. 45](https://www.agendalx.pt/content/uploads/2026/11/ACL_dez26.pdf#page=45) inform the concrete galleries, sheltered entry and MUSEU DE ETNOLOGIA lettering embedded in the recessed fascia. Courtyard walls follow the interior rings.
- [Estufa Fria](https://estufafria.lisboa.pt/explorar/estufa-fria) and [Open House Lisboa](https://www.trienaldelisboa.com/ohl/espaco/estufa-fria/) inform the open timber shade roof on braced steel frames. Each span intersects the quarry outline across its entire width. Posts follow the sampled terrain and crossheads overlap the slats. Hall and ticket office use their own plans.

Bay counts, inset depths and upper volumes are interpretations within the existing surveys. Low uses the distant mesh only. Distance removes reveal depth, fine metalwork, folds and lettering and reduces frame density. The largest combined totals on terrain are 6,965 / 19,938 / 25,818 / 29,322 triangles for Low through Ultra. No survey, lighting, tile, registry ID or digest fixture changes.

**Verification**

- `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs` passed 209/209 in 58.397 s. Six new tests hash repeated High builds on flat and geographic ground, check signature materials and elevations, LOD distances and budgets, and require every surveyed part to be represented. For each transformed triangle, all vertices, edge midpoints and the centroid must fit one survey polygon including its holes with 1 mm boundary tolerance. Sampling does not prove watertightness or every physical contact. Both preview levels reach the surveyed heights from zero.
- `node tools/qa/pose-check.mjs <temporary-input> --fix --out tools/qa/cameras/polish-w342-r4.json` wrote a separate output. All six [poses](../../../tools/qa/cameras/polish-w342-r4.json) passed without adjustment and passed a second read-only check on v10. The coastal fort camera is over water. No browser captures or tile rebake.
- Two isolated `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js` runs gave 5/7 in 217.533 s and 7/7 in 252.788 s. Ribeira and its parent failed on the first run. Ribeira wall/CPU ratios were 1.084/1.084 and 1.046/1.063 respectively, with CPU p95 of 46.83 ms per build in both runs. These checks compare ground builders without loading the Lisboa models. No ground code or thresholds changed.
- `node test/landmarks-lisboa/w342-angle.mjs --round-4` compared the largest near mesh, Estufa Fria, with 613ad58 at its new camera. High with geographic terrain used 21,668 triangles / 4 draws before (the old roof subdivides on terrain) and 18,853 / 5 after. ANGLE D3D11 on RTX 5080, 1920 × 1080, 100 alternating pairs of 16 frames. Before/after p95 was 0.08961/0.08145 ms. Paired difference p95 was **+0.05336 ms** against +0.2 ms. This isolates projected geometry with a common shader. Full scene performance with production materials remains unmeasured.
- Full suite once with `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs` completed in 2,250.988 s. Of 3,378 tests, 3,374 passed, two failed and two were skipped. The failures were Ribeira das Naus at `test/ground/waterfront.test.js:407` (paired wall p50 ratio 1.056 against 1.055 and CPU ratio 1.083 against 1.02) and its parent. This was a different site from the failure in the first isolated run. The cause of the variation is undetermined.

### Round 5

The next group favours visible buildings with repetitive box construction or very low detail density. The ranking below excludes the first four passes. Vehicle routes, the cemetery, natural features and the separately tiered hillside ensembles are outside this group. Scores and old triangle counts are from the pre-change High audit. New counts are per visible level at High.

| Place | Score | Old | Near / far triangles | Draws | Switch (m) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Praça do Bocage and São Julião | 9.87 | 3,704 | 2,608 / 1,438 | 12 / 12 | 210 |
| MEO Arena | 10.39 | 5,923 | 15,176 / 5,054 | 4 / 4 | 455 |
| Museu da Carris, Núcleo II | 11.29 | 1,982 | 3,323 / 1,087 | 4 / 4 | 240 |
| Estação Fluvial Sul e Sueste | 11.55 | 1,112 | 3,670 / 1,526 | 8 / 7 | 220 |
| LX Factory | 12.61 | 11,690 | 21,373 / 6,233 | 7 / 7 | 340 |
| Cordoaria Nacional | 12.65 | 21,730 | 16,501 / 6,229 | 4 / 4 | 390 |

**Design and references**

- [São Julião heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70219) and [Setúbal municipality](https://www.mun-setubal.pt/patrimonio-/). The principal and side entrances have ogee heads. An undulating stone pediment follows the nave, with a cross bedded into the crest. The tiled belfry sits inside the west return. The column and figure retain the dedicated void in the paving and a continuous capital connects them.
- [SOM's MEO Arena](https://www.som.com/projects/atlantico-pavilion/) and [venue](https://arena.meo.pt/meo-arena/). The asymmetric zinc skin uses folded courses integrated into the dome mesh. Recessed glazing and a deep shadow band separate it from the low concrete podium. The separate hall starts at the podium roof.
- [Museu da Carris](https://museu.carris.pt/nucleos/) and [depot plan, p. 7](https://museu.carris.pt/wp-content/uploads/2021/09/Programa-Aniversarios-2021.pdf#page=7). Brick workshop, tall arched vehicle doors with transoms, stone jambs, high clerestory and tiled ridge. The plinth extends down to the low corner in geographic mode.
- [Sul e Sueste rehabilitation](https://www.a2p.pt/projeto/cais-sul-e-sueste/) and [municipal project presentation](https://informacoeseservicos.lisboa.pt/fileadmin/informacoes_servicos/dossiers/resiliencia_urbana/resist/EstacaoFluvialSul_e_Sueste_DuarteRamos.pdf). Five narrow entrance bays, a stepped upper hall, inset SUL E SUESTE lettering and a stone-edged river canopy on capped supports.
- [LX Factory, Open House Lisboa](https://www.trienaldelisboa.com/ohl/espaco/lx-factory-2/) and [textile works inventory](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=71938). Repeated brick arches with inset glazing and pale string courses distinguish the multi-storey mills from the sheds. The stack keeps its former position in the eastern shed with collars intersecting the tapered shaft.
- [Cordoaria heritage record](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70634) and [EGEAC façade photograph](https://egeac.pt/espacos/torreao-nascente-da-cordoaria-nacional/). Two registers of recessed windows, pale masonry bands and paired dressed arches at the raised central block. The wing roof stops behind the projecting ends of that block. All three courtyards are retained.

Opening counts, colours and moulding profiles are interpretations of the references within the supplied survey. Low uses just the distant geometry. The distant level removes returns, fine glazing bars, letters, chimney bands and roof seams while keeping the main portals, gables and upper volumes. No survey, registry, night shader, tile or digest fixture changes.

**Verification**

- `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs` passed 215/215 in 51.252 s. The six additional tests compare repeated High mesh hashes in preview and geographic mode. Both levels check every transformed triangle at vertices, edge midpoints and centroid against one surveyed building polygon with holes (1 mm boundary tolerance). The LX site boundary cannot mask a misplaced building. The Bocage monument uses the first exclusion in the square. Tests also check coverage of each part, signatures at specific elevations, heights, distances and triangle counts. Sampling does not establish watertightness or prove every contact.
- `node tools/qa/pose-check.mjs <temporary-input> --fix --out tools/qa/cameras/polish-w342-r5.json` used distinct files. All six [poses](../../../tools/qa/cameras/polish-w342-r5.json) passed on v10 with zero displacement and passed a second read-only check. No browser or rebake.
- The largest combined totals were LX Factory at 6,233 / 19,430 / 27,606 / 30,486 triangles on Low through Ultra. No draw count increase at this site.
- Two isolated `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js` runs passed 7/7 each in 143.243 and 139.254 s. Ribeira wall/CPU ratios were 1.033/1.018 and 1.070/1.014 with CPU p95 of 36.50 and 41.67 ms per build. Four sites exceeded 30 ms CPU p95 in each run.
- Full suite once with `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs` completed in 2,512.608 s. Of 3,412 tests, 3,410 passed, zero failed and two were skipped. The waterfront budget test passed.
- `node test/landmarks-lisboa/w342-angle.mjs --round-5` compared LX Factory at the new camera with e99bde5. High geometry, ANGLE D3D11 on RTX 5080, 1920 × 1080, 100 alternating pairs of 16 frames per run. During the full suite, before/after p95 was 0.54516/0.62946 ms and paired p95 **+0.22196 ms**, exceeding +0.2 ms. After the suite, three consecutive runs on the same geometry passed. Before/after p95 was 0.17628/0.12776, 0.19236/0.19700 and 0.04141/0.04146 ms. Paired p95 was **+0.04232, +0.11459 and +0.01843 ms** respectively. Timing varied substantially, including on the baseline. This common-shader comparison measures projected geometry only. Full scene performance with production materials remains unmeasured.

### Round 6

The next six architectural sites are drawn from the remaining low scores after the first 30 upgrades. This group favours distinct elevations visible from the river, gardens, visitor squares and hill approaches. Landscape features, transport, the cemetery and separately tiered terrain models are excluded. Scores and old triangle counts are from the pre-change High audit. New counts are per visible High level.

| Site | Score | Old | Near / far triangles | Draws | Switch (m) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cidadela de Cascais | 10.26 | 8,134 | 14,447 / 6,337 | 6 / 6 | 360 |
| MAAT Gallery | 10.95 | 3,096 | 15,323 / 5,133 | 4 / 4 | 330 |
| Santuário do Cabo Espichel | 11.62 | 6,448 | 15,716 / 5,832 | 6 / 6 | 315 |
| Palácio Nacional de Queluz | 12.03 | 13,510 | 16,235 / 6,517 | 4 / 4 | 350 |
| Santuário da Peninha | 12.16 | 1,392 | 2,588 / 1,296 | 4 / 4 | 195 |
| Palácio do Marquês de Pombal, Oeiras | 12.77 | 4,558 | 4,933 / 2,053 | 4 / 4 | 255 |

**References and model decisions**

- [Cascais cultural inventory](https://cultura.cascais.pt/list/patrimonio/cidadela-de-cascais-incluindo-fortaleza-de-nossa-senhora-da-luz-e-torre-fortificada). The enceinte returns inward along the surveyed perimeter. The coastal stronghold closes the shared section. The palace, chapel, bell stage and tiled barracks use their own building plans. A dressed entrance breaks the long landward elevation.
- [Fundação EDP project](https://www.fundacaoedp.pt/pt/noticias/amanda-levete-assina-projeto-arquitetonico-do-maat) and [MAAT architecture](https://www.maat.pt/pt/event/visita-de-arquitetura-maat-gallery-e-maat-central). A shallow folded ceramic skin rises over the dark glazed strip. The gallery and terrace use different contours and share longitudinal cuts across every roof triangle. The underside overlaps the gallery by 6 cm where the plans meet. The wave section simplifies the transverse curvature. The old steps beyond the building perimeter are omitted.
- [Visit Sesimbra](https://visitsesimbra.pt/pt/to-visit/62/cabo-espichel-sanctuary). Paired bell stages, curved central crest and three arches face the terreiro. Only the inward long elevations of the guest wings receive the deep arcade, with a matching row of upper rooms. The ruin, house and Ermida da Memória retain separate outlines.
- [Parques de Sintra guide](https://www.parquesdesintra.pt/media/senibekh/queluz_pt.pdf). The garden front uses pale stone window surrounds, pink panels and curved pediments. The Throne Room hip follows its actual skewed quadrilateral, with a five-bay elevation. The former freestanding ring of posts and approximate stair do not fit the surveyed building faces and are omitted.
- [Parques de Sintra](https://www.parquesdesintra.pt/pt/parques-monumentos/santuario-da-peninha/). The white chapel and lodges contrast with granite masonry, close-set upper lights, a castellated parapet and a steep roof on the revivalist palace. The separate São Saturnino hermitage preserves its geographic base of −16.03 m. The site boundary is excluded from the building checks.
- [Oeiras estate guide](https://www.oeiras.pt/documents/20124/156697/FLYER_JardimPalacio_port-ing.pdf#page=1) and [municipal description](https://diariodarepublica.pt/dr/detalhe/regulamento/750-2016-75045494). Ochre panels alternate with stone piers and framed windows. The central triangular pediment and two recessed balcony fronts follow the local wall axes. Each baluster meets the sill and handrail.

Profiles, colours, window counts and recess depths are interpretations within the survey. Low uses the distant mesh only. Distance simplifies arches, removes reveals and balcony bars, and reduces MAAT to a continuous ceramic band. The largest combined totals were 6,517 / 20,492 / 22,752 / 23,724 triangles for Low through Ultra. No survey, registry, night shader, tile or digest fixture changes.

**Verification**

- Six new tests hash repeated meshes at Medium, High and Ultra on terrain and High in preview. Both levels check every triangle's transformed vertices, edge midpoints and centroid against one plan, including holes (1 mm boundary tolerance). They also check coverage of all parts, upper volumes, signature elevations, height, placement, switch distances and combined counts. The first run exposed a ceramic fold crossing the MAAT corner and an incorrect Peninha part offset. Both were corrected in the builders. Sampling does not prove complete contact or watertightness.
- `node tools/qa/pose-check.mjs <temporary-input> --fix --out tools/qa/cameras/polish-w342-r6.json` used distinct input and output files. All six [poses](../../../tools/qa/cameras/polish-w342-r6.json) passed without displacement on v10. A second check after resuming wrote a separate temporary file and confirmed exact JSON equality. Only MAAT is over water. No browser captures or rebake.
- After resuming, `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs` passed 221/221 in 66.805 s. The MAAT texture lifetime test now verifies that both levels share the ceramic material while separate mounts share only its texture. Existing release checks are unchanged.
- Both isolated `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js` runs passed 7/7 in 164.669 and 192.248 s. Ribeira wall/CPU ratios were 1.020/1.068 and 1.051/1.052 with CPU p95 of 44.33 and 49.50 ms per build. Four sites exceeded 30 ms CPU p95 in each run.
- Full suite once after resuming with `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs` completed in 2,467.797 s. Of 3,466 tests, 3,463 passed, one failed and two were skipped. The waterfront comparison passed. The single-frame Monsanto cloud check failed at `test/sky/horizon.test.js:23`. A separate `node --test --test-name-pattern="Monsanto cloud band" test/sky/horizon.test.js` passed 1/1 in 10.561 s. The cause remains undetermined. No sky files changed.
- `node test/landmarks-lisboa/w342-angle.mjs --round-6` measured the busiest High near level, Queluz, against 680a412 at the new camera after the suite. ANGLE D3D11 on RTX 5080, 1920 × 1080, 100 alternating pairs of 16 frames. Before/after geometry was 13,510 / 16,235 triangles and 10 / 4 draws. Before/after p95 was 0.02856 / 0.03507 ms. Paired difference p95 was **+0.01567 ms** against the +0.2 ms limit. The benchmark isolates projected geometry with a common shader. Full-scene p95 and visual integration remain unverified.

### Round 7

These six visible buildings follow the first 36 upgrades in the High audit. This selection favours complete buildings on the waterfront and in the central squares. It excludes routes, landscape features, the cemetery, ruins, grade-sensitive castle ensembles and sites with separately reviewed terrain tiers. The first two numeric columns are the scores and triangle counts before the pass. New counts are per visible High level.

| Site | Score | Old | Near / far triangles | Draws | Switch (m) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Oceanário de Lisboa | 12.84 | 15,664 | 15,746 / 8,166 | 8 / 8 | 395 |
| Farol de Santa Marta | 12.92 | 2,266 | 4,979 / 2,647 | 9 / 8 | 205 |
| Igreja de São Nicolau | 12.96 | 1,179 | 1,664 / 534 | 4 / 4 | 205 |
| Igreja de São Domingos | 13.27 | 2,882 | 2,052 / 1,116 | 5 / 5 | 245 |
| Fortaleza de Santiago | 13.30 | 3,036 | 3,656 / 2,098 | 8 / 8 | 295 |
| Museu do Oriente | 13.54 | 2,872 | 6,060 / 2,768 | 4 / 4 | 285 |

**Design and references**

- [PROMONTORIO photographs and description](https://promontorio.net/work/project/oceanario-de-lisboa/pdf/#page=1) and [Oceanário history](https://oceanario.pt/en/about-us/history/). Four stepped metal roofs follow the cut corners around the drum. Paired piers carry the walkway. The mainland volumes have separate soffits and supports. The two repeated rings of the relation use the named bridge and Sea Building records once each.
- [Cascais photograph, p. 16](https://www.cascais.pt/sites/default/files/anexos/jornal/jornal_c_85_net.pdf#page=16) and [AMN](https://www.amn.pt/DF/Paginas/FaroldeSMarta.aspx). The square tiled shaft retains five blue bands. Recessed lights turn up its faces to a railed gallery and red lantern. The service houses have tiled ridges clipped to their individual outlines.
- [Inventário de Lisboa, p. 42](https://hemerotecadigital.cm-lisboa.pt/Periodicos/InventariodeLisboa/Fasc10/Fasc10_master/InventariodeLisboa_Fasc10.pdf#page=42). São Nicolau has six pilasters across the three entrance bays, inset medallions, framed upper windows and a triangular pediment with an oculus. The principal elevation uses the north-facing survey edge.
- [São Domingos heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70368) and [e-Cultura](https://www.e-cultura.pt/patrimonio_item/6831). The west-facing pink front has a larger arched centre light, stone piers and a cross set into the crest. Both churches use a roof cut behind the pediment. The ends of the coping taper inside the splayed corners.
- [Sesimbra municipality](https://www.visitsesimbra.pt/pt/to-visit/4/fortaleza-de-santiago) and [archaeology](https://www.sesimbra.pt/viver/cultura/patrimonio/patrimonio-edificado/fortaleza-de-santiago/acompanhamento-arqueologico). The two rounded projections in the sea wall support the turrets. The landward range carries a dressed arched portal and two levels of openings, leaving the central court open.
- [Former cold store inventory](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=12569400). The horizontal bays, deeply recessed entrance and raised white piers distinguish the riverside warehouse. Folded wave reliefs are a simplified interpretation of the maritime decoration. The entrance soffit stays inside the building line.

Window counts, recess depths and relief motifs are interpretations. The distant level reduces arch segments, glazing bars, lantern hardware and rail density. Low uses this level alone. The maximum combined totals are 8,166 / 21,340 / 23,912 / 23,912 triangles on Low through Ultra. No survey, registry, night shader, tile or digest fixture changes.

**Verification**

- Six new tests compare two builds at Medium, High and Ultra on terrain and High in preview, including the distant levels. They check material signatures, height, placement, budgets and level distances. Every transformed triangle is sampled at its vertices, edge midpoints and centroid against one plan, with a 1 mm boundary tolerance. Upper parts have additional height restrictions. The first checks caught two projecting pediment corners and an over-height rail. Both were corrected. Sampling does not prove watertightness or every physical contact.
- `node tools/qa/pose-check.mjs <temporary-input> --fix --out tools/qa/cameras/polish-w342-r7.json` used distinct files. The Oceanário view was turned towards the long side to keep the mainland end of the model in front of the benchmark camera. Rechecking the final [six poses](../../../tools/qa/cameras/polish-w342-r7.json) on v10 with a separate temporary output confirmed exact JSON equality and zero displacement. Oceanário and Santiago are over water. No browser captures or rebake.
- The initial package run ended early in `index.js`. Its 131 tests passed separately. The repeated `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs` passed 227/227 in 112.400 s.
- Two isolated `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js` runs gave 7/7 in 295.825 s and 5/7 in 280.172 s. Cais do Sodré and its parent failed in the second run. Paired wall/CPU ratios there were 0.966/0.982 then 1.117/1.037 against 1.055/1.02, with CPU p95 of 44.33 ms per build in both runs. These compare ground builders without loading the Lisboa models. No ground code or thresholds changed.
- Full suite once with `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs` completed in 5,105.385 s. Of 3,533 tests, 3,522 passed, nine failed and two were skipped. All reported failures were outside the Lisboa package.
  - Dense ground CPU p95 was 31.50 ms against 30 ms (`test/ground/index.js:362`). Ribeira wall/CPU ratios were 1.094/1.033 against 1.055/1.02 (`test/ground/waterfront.test.js:418`), failing that subtest and its parent. Cais do Sodré passed in this run.
  - Four fake-browser startup tests failed in `test/qa/index.js` at lines 374, 400, 416 and 460. Two reported failure to verify the Windows UserDataDir policy and two did not match the expected startup error. No browser session or policy changes were made for this work.
  - The native v8 replay in `test/render/exposure.test.js:68` timed out after about 90 s. Dense tile decode p95 was 18.204 ms in `test/shared/index.js:502`. The causes of these failures remain undetermined.
- `node test/landmarks-lisboa/w342-angle.mjs --round-7` measured Oceanário, the largest near level, against d885414 at the new camera after the suite. High geometry on ANGLE D3D11, RTX 5080, 1920 × 1080, 100 alternating pairs of 16 frames. Before/after geometry was 15,664 / 15,746 triangles and 7 / 8 draws. Before/after p95 was 0.20040 / 0.09491 ms. Paired difference p95 was **+0.02254 ms** against +0.2 ms. The benchmark isolates projected geometry with a common shader. Full-scene p95 and visual integration remain unverified.

### Round 8

**Round 7 capture corrections**

- The [Rossio photograph](https://www.portugalvisitor.com/images/content_images/sao-domingos-3.jpg) shows pale masonry at São Domingos. The plaster now uses the existing warm white finish. The portal and surrounds keep their lioz. A regression test requires both finishes and checks for the absence of the saturated pink tint at both levels.
- The [São Nicolau camera](../../../tools/qa/cameras/polish-w342-r7.json) moved from the line of trees to a lateral view. Candidates were checked against mapped tree centres on v10 and the building and terrain checks. The new centre ray has 6.48 m horizontal clearance from the nearest mapped tree centre. Minimum clearance across five rays spanning 14 m of the façade is 4.16 m. The revised pose passes the checker. Tree centres are a proxy for crown clearance, pending visual confirmation.

**Next tier**

The audit excludes all 42 previous upgrades. These six visible buildings follow the remaining grade-sensitive castle ensembles, viewpoints, burial grounds, transport routes, landscape features and separately reviewed terrain tiers. Old scores and triangles precede the pass. Near and far numbers are per visible High level.

| Site | Score | Old | Near / far triangles | Draws | Switch (m) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Convento do Carmo | 13.49 | 3,496 | 10,266 / 4,970 | 11 / 9 | 305 |
| Palácio Fronteira | 14.12 | 6,352 | 7,624 / 2,046 | 6 / 4 | 295 |
| Aquário Vasco da Gama | 14.19 | 2,158 | 3,781 / 2,623 | 4 / 4 | 260 |
| Museu Nacional de Arte Antiga | 14.21 | 9,186 | 9,387 / 3,271 | 4 / 4 | 335 |
| Palácio Pimenta | 14.25 | 2,126 | 4,911 / 1,531 | 4 / 4 | 255 |
| Estação do Cais do Sodré | 14.46 | 5,082 | 5,431 / 2,411 | 5 / 5 | 325 |

**References and interpretation**

- [Museu Arqueológico do Carmo](https://www.museuarqueologicodocarmo.pt/qr_codes/igrejadocarmo.html) and [museum guide](https://mail.museuarqueologicodocarmo.pt/publicacoes/outras_publicacoes/guia_pt.pdf#page=41). The roofless nave has transverse and longitudinal pointed ribs meeting the clustered piers at their capitals. The recessed portal mouldings and circular light use the two edges meeting at the centre of the west front.
- [Fundação das Casas de Fronteira e Alorna](https://fronteira-alorna.pt/palacio-fronteira/). The palace and the separate garden gallery retain their own outlines. Twelve tiled niches follow the tank-facing wall, with simplified busts on plinths inside the recesses.
- [Portuguese Navy](https://cultura.marinha.pt/pt/aquariovgama/sobrenos/oaquario) and [Dafundo façade photograph](https://www.regiaonline.pt/l/aquario-vasco-da-gama-classificado-como-monumento-de-interesse-publico/). Pale yellow plaster, stone piers and three arched upper lights beneath the raised pediment distinguish the entrance from the lower wings.
- [Janelas Verdes heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73649) and [façade photograph](https://cascalenses.blogs.sapo.pt/9244.html). The older palace uses pale ochre render and a dressed entrance. The chapel, stair and extension keep their different heights and clipped roof ridges. Only the four building parts are used to verify containment, excluding the broader museum relation and garden.
- [Visit Portugal](https://www.visitportugal.com/en/node/138023) and [Open House Lisboa](https://www.trienaldelisboa.com/ohl/espaco/museu-de-lisboa-palacio-pimenta/). Framed windows and two entrance compositions with curved crests follow the summer palace and its courtyard. The relief skirt extends to the low corner.
- [IP Património](https://www.ippatrimonio.pt/pt-pt/node/187). The diagonal Art Deco hall uses a single elliptical fanlight sampled by cumulative distance over six survey edges. The recessed doors share a metal soffit. Braced rows of columns shorten towards the waiting hall under the platform canopy.

Opening counts, colours and moulding profiles are interpretations. The distant level simplifies arches, removes busts, minor shafts, braces and fine glazing, and keeps the principal rooflines. Low uses the distant mesh alone. The maximum combined totals are 4,970 / 15,108 / 15,236 / 15,236 triangles for Low through Ultra. No registry, survey, tile or digest fixture changes.

**Verification**

- Six geometry tests compare repeated builds at Medium, High and Ultra on terrain and High in preview. Both levels check the transformed vertices, edge midpoints and centroid of every triangle against one plan with 1 mm boundary tolerance. Tests also check all parts represented, signature materials at specific elevations, heights, placement, distances and triangle counts. The first run exposed a projecting portal return and bust shoulders. The portal now tapers and the shoulders align along the gallery wall. Sampling cannot prove every physical contact or watertightness.
- `node tools/qa/pose-check.mjs <temporary-input> --fix --out tools/qa/cameras/polish-w342-r8.json` used distinct files. All [eight cameras](../../../tools/qa/cameras/polish-w342-r8.json) passed without adjustment and passed a second read-only check. The extra views cover the Carmo nave and Fronteira gallery. Candidate selection included mapped tree proximity. No browser captures or rebake.
- `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs` passed 234/234 in 78.337 s.
- Two isolated `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js` runs gave 5/7 in 179.519 s and 4/7 in 184.115 s. Ribeira and the parent failed twice, Cais do Sodré only on the second run. Ribeira paired wall/CPU ratios were 1.075/1.033 and 1.074/1.064, Cais do Sodré 1.028/1.042 and 1.093/1.046 against 1.055/1.02. These tests compare the ground builders without constructing the station model. No ground files or thresholds changed.
- Full suite once with `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs` completed in 3,055.508 s. Of 3,584 tests, 3,570 passed, 12 failed and two were skipped. All failures were in `test/ground/waterfront.test.js`. Eight street and waterfront payload comparisons failed (Ribeira, Ribeira das Naus, Cais do Sodré, Aveiro, Baixa, Rossio, Setúbal and Faro), plus their parent. A subsequent isolated `node --test --test-name-pattern="street and waterfront payloads" test/ground/waterfront.test.js` passed 10/10. Line positions in that file had changed by the time of the recheck. The cause of the earlier discrepancies is unconfirmed. The remaining three failures were the budget parent and Ribeira and Cais do Sodré with wall/CPU ratios of 1.096/1.043 and 1.063/1.076 respectively.
- `node test/landmarks-lisboa/w342-angle.mjs --round-8` compared Carmo, the largest near level, with 9df454e at the portal view. High geometry on ANGLE D3D11, RTX 5080, 1920 × 1080, 100 alternating pairs of 16 frames. Before/after geometry was 3,496 / 10,266 triangles and 8 / 11 draws. Before/after p95 was 0.10836 / 0.07991 ms. Paired difference p95 was **+0.05646 ms** against +0.2 ms. The common-shader comparison isolates projected geometry. Full-scene p95 and visual integration remain unverified.

### Round 9

The next six eligible buildings in the visibility and simplicity audit, excluding the previous 48 sites and non-building or terrain work. Counts use the High setting. The original column includes all levels.

| Site | Audit score | Original triangles | Near | Far | Draws near / far | Switch (m) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Palácio de São Bento | 14.48 | 15,568 | 16,150 | 7,190 | 10 / 10 | 370 |
| Mãe de Água das Amoreiras | 14.54 | 2,458 | 909 | 479 | 3 / 3 | 215 |
| Museu Nacional do Traje | 14.56 | 4,438 | 4,383 | 1,565 | 5 / 4 | 265 |
| Museu do Fado | 14.61 | 1,999 | 2,782 | 1,084 | 5 / 4 | 190 |
| Coliseu dos Recreios | 14.63 | 4,472 | 7,656 | 2,706 | 8 / 7 | 310 |
| Mercado do Livramento | 14.64 | 3,582 | 3,412 | 1,122 | 5 / 5 | 275 |

**References and construction**

- [Parliament's façade tour](https://app.parlamento.pt/visita/fachada/index.html) informs the five arches, thirteen shafts with flared capitals, paired lion plinths, triangular pediment and alternating window heads. Both loggias and the entrance flight cut into the surveyed frontage. The lions and capitals are simplified volumes.
- [Reservoir description](https://www.guiadacidade.pt/es/poi-reservatorio-da-mae-d-agua-das-amoreiras-281580) informs the two opposing runs of steps along the wall, arched opening over the shared landing and parapet around the terrace.
- [Museu Nacional do Traje](https://360.patrimoniocultural.gov.pt/en/heritage-sites/museu-nacional-do-traje) and [façade view](https://upload.wikimedia.org/wikipedia/commons/f/f8/Museu_do_Traje_8404_%28cropped%29.jpg) inform the salmon render, dressed surrounds and iron upper balconies. The rails meet the returns inside the openings.
- [Heritage record](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=70947) and [RTP archive](https://arquivos.rtp.pt/conteudos/museu-do-fado-no-bairro-de-alfama/) inform the former pumping station's arches and plaster. The FADO lettering sits in the sign recess. The annex retains its own grade and lower roof.
- [Coliseu history](https://coliseulisboa.com/o-coliseu/historia/) informs the metal dome and theatre frontage. The 25 m radius fits at local (10.25, −3.25), with 0.41 m minimum clearance to the plan boundary. Raised seams share the dome mesh. The lantern overlaps the crown and the sign sits in the street wall.
- [Market account](https://culinarybackstreets.com/stories/lisbon/market-watch-mercado-do-livramento-in-setubal) and [Setúbal guide](https://visitsetubal.com/wp-content/uploads/2021/08/Paginacao_Setubal-57ING_BAIXA.pdf#page=2) inform the pink and green palette, central clock and tile accents. The gable steps back behind the clock on a closed roof strip.

Dimensions and ornament are approximations within the existing plans and height limits. The distant levels retain the roof profiles and opening rhythms, with flatter glazing, fewer curve segments and no small lettering. No survey, digest fixture, tile or integration change required.

**Verification**

- `w342-r9.test.js` passed 6/6. Repeated Medium, High and Ultra terrain builds and High previews check mesh digests, material landmarks, height, position, distance, triangle budgets and coverage of each part. Every triangle's transformed corners, edge midpoints and centroid must fit one survey part including its holes, with 1 mm boundary tolerance. Sampling does not prove watertightness or every physical contact.
- [Seven poses](../../../tools/qa/cameras/polish-w342-r9.json) include separate street and roof views at the Coliseu. Candidate selection accounted for mapped trees. `node tools/qa/pose-check.mjs <temporary-input> --fix --out tools/qa/cameras/polish-w342-r9.json` used distinct files. A second read-only check passed all seven. No browser captures or rebake.
- `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs` passed 240/240 in 208.253 s.
- Two isolated `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js` runs passed 3/7 in 377.918 s and 5/7 in 330.064 s. In the first run Ribeira (1.134/1.098), Ribeira das Naus (1.069/1.086), Cais do Sodré (1.077/1.054) and the parent failed. In the second only Cais do Sodré (1.069/1.066) and the parent failed. Ratios are paired wall/CPU against limits of 1.055/1.02. These ground comparisons do not build the six landmarks. No ground or threshold edits.
- Full suite once with `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs` completed in 6,842.689 s. Of 3,658 tests, 3,646 passed, 10 failed and two were skipped. The waterfront budget passed in this run. Failures were the Funchal Sé and Avenida Arriaga reference buffers, Évora GLES (PowerShell timeout), closed roller GLES, Cabo Girão cliff preparation (118.82 ms p95 vs 55 ms), Belém lamp selection and four fake-browser startup tests (including Windows UserDataDir policy checks). None were in the Lisbon landmark package. No reference changes for those failures.
- `node test/landmarks-lisboa/w342-angle.mjs --round-9` compared São Bento, the busiest near level, with 7c13c34 at the façade camera. High geometry on ANGLE D3D11, RTX 5080, 1920 × 1080, 100 alternating pairs of 16 frames. Before/after geometry was 15,568 / 16,150 triangles and 12 / 10 draws. Before/after p95 was 0.16066 / 0.19506 ms. Paired difference p95 was **+0.14512 ms** against +0.2 ms. This isolates projected geometry with a common shader. Full-scene p95 and visual integration remain unverified.

### Round 10

Next six eligible building models by the W342 simplicity audit after Round 9. The 54 previously reviewed sites, route and terrain features, separately surveyed models and the ship are excluded. Round 9 already has its own camera file and section. Both are preserved. High counts below separate the two new levels.

| Site | Score | Original triangles | Near | Far | Draws near / far | Switch (m) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| São Vicente de Fora | 14.71 | 6,498 | 10,539 | 4,585 | 6 / 6 | 360 |
| Igreja de Benfica | 14.71 | 630 | 1,871 | 765 | 6 / 6 | 215 |
| Mercado de Campo de Ourique | 14.81 | 2,644 | 6,350 | 2,458 | 7 / 7 | 230 |
| Museu Nacional do Azulejo | 15.28 | 4,796 | 6,422 | 2,524 | 4 / 4 | 265 |
| Museu Militar de Lisboa | 15.63 | 5,496 | 8,158 | 3,876 | 5 / 4 | 280 |
| Estação de Santa Apolónia | 15.74 | 9,168 | 9,154 | 3,678 | 5 / 4 | 345 |

**References and construction**

- [Cultura Portugal](https://culturaportugal.gov.pt/pt/conhecer/local/_lvt/igreja-de-sao-vicente-de-fora/) informs the Mannerist façade at São Vicente. The three entrance arches and aligned upper windows span the survey split. Twin belfries rise from the abbey roof, with stone surrounds, inset louvres and tapered crowns. The abbey and wing roofs preserve their courtyard holes.
- [Parish chronology](https://www.paroquia-benfica.pt/paroquia.php) identifies Benfica's eastern tower. A curved pediment and a single belfry share the tiled nave roof. The 15 m height constrains the bell stage.
- [Lisbon municipal accessibility plan, p. 69](https://www.lisboa.pt/fileadmin/portal/temas/mobilidade/plano_acessibilidade_pedonal/Plano_Acessibilidade_Vol_3_Equipamentos_Municipais.pdf#page=69) describes the four round corner towers. They share the market deck with a central roof lantern. Two arcaded faces follow the skewed outline.
- [Museu Nacional do Azulejo's portal description](https://artsandculture.google.com/asset/madre-de-deus-convent-main-entrance/QAFxCHwyZMPIeg?hl=pt-pt) locates the offset portal on the south wall. A simplified pointed arch and ceramic panels stand in for carved ornament. The ridge follows the diagonal nave. Arcade returns face the cloister.
- [Visit Portugal](https://www.visitportugal.com/pt-pt/content/museu-militar-de-lisboa) identifies the prominent eastern pediment. The portal wing has recessed paired columns and an arched entry. The relief is simplified to the stone pediment. Individual wings follow their local grades without a duplicate parent envelope.
- [Santa Apolónia photographic record](https://emcadaesquina.app/lugares/santa-apolonia) informs the central clock and pediment, repeated windows and stone bands. The clock face sits in a reveal beneath the pediment. The station retains the existing powder blue palette. The shed rests on continuous glazed bays and the service platform has a closed base.

The distant levels retain the roof profiles, tower positions and main openings with fewer segments and flatter reveals. No survey, digest fixture, terrain or tile changes.

**Verification**

- `w342-r10.test.js` passed 6/6. Medium, High and Ultra terrain builds and High previews check repeated mesh digests, registration, height, bottom, signature materials, switch distances, part coverage and triangle limits. Each triangle's transformed corners, edge midpoints and centroid must fit one survey part including holes with 1 mm boundary tolerance. The initial check caught a splayed return on the museum portal wing. The corrected jamb tapers inward. The station plinth is checked against its parent plan and the rest against the individual buildings. Sampling cannot prove every physical contact or watertightness.
- [Seven poses](../../../tools/qa/cameras/polish-w342-r10.json) include an extra view of São Vicente's cloisters. Candidate selection accounted for mapped trees. `node tools/qa/pose-check.mjs <temporary-input> --fix --out tools/qa/cameras/polish-w342-r10.json` used distinct files. A second read-only check passed all seven. No browser captures or rebake.
- `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs` passed 246/246 in 208.005 s.
- Two isolated `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js` runs passed 4/7 in 236.532 s and 3/7 in 208.450 s. Ribeira (1.101/1.072 and 1.085/1.063), Ribeira das Naus (1.057/1.035 and 1.083/1.057) and the parent failed twice. Aveiro (1.089/1.058) also failed on the second run. Paired wall/CPU limits are 1.055/1.02. These ground comparisons do not build the six landmarks.
- Full suite once with `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs` completed in 4,496.611 s. Of 3,728 tests, 3,722 passed, four failed and two were skipped. Failures were Guimarães colours and eaves, Cais do Sodré (1.058/1.047) and its waterfront budget parent, and Cabo Girão cliff preparation (241.55 ms p95 against 55 ms). None were in the Lisbon landmark package. No thresholds or unrelated fixtures changed.
- `node test/landmarks-lisboa/w342-angle.mjs --round-10` compared São Vicente, the largest near level, with 3454675 at the façade camera. High geometry on ANGLE D3D11, RTX 5080, 1920 × 1080, 100 alternating pairs of 16 frames. Before/after geometry was 6,498 / 10,539 triangles and 11 / 6 draws. Before/after p95 was 0.03916 / 0.06054 ms. Paired difference p95 was **+0.03688 ms** against +0.2 ms. This isolates projected geometry with a common shader. Full-scene p95 and visual integration remain unverified.

### Round 11

Next six eligible buildings after the 60 sites reviewed through Round 10. The separately surveyed Sintra palace keeps its existing three levels. Round 9 already has its own poses and notes, so the new files use the Round 11 suffix. Counts below use High.

| Site | Audit score | Original triangles | Near | Far | Draws near / far | Switch (m) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Palácio Foz | 15.74 | 7,000 | 6,240 | 2,208 | 4 / 4 | 310 |
| Palácio da Ajuda | 15.95 | 20,060 | 13,760 | 5,830 | 7 / 7 | 405 |
| Mercado da Ribeira | 16.13 | 6,200 | 12,094 | 3,798 | 8 / 7 | 340 |
| Casa da Cerca | 16.51 | 2,518 | 1,861 | 769 | 4 / 4 | 205 |
| Hotel Palácio Estoril | 16.63 | 15,088 | 14,624 | 4,944 | 4 / 4 | 345 |
| Central Tejo | 16.67 | 8,106 | 10,602 | 3,658 | 9 / 9 | 365 |

**References and construction**

- [Palácio Foz heritage record](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=71825) describes the two flanking pediments and mansard. The salmon render, light surrounds and recessed balcony openings separate the three sections. Broken slopes run along the oblique frontage.
- [Lisbon inventory](https://hemerotecadigital.cm-lisboa.pt/Periodicos/InventariodeLisboa/Fasc03/Fasc03_master/InventariodeLisboa_Fasc03.pdf#page=39) informs the triple portico at Ajuda. A single opening sequence spans four survey edges. The columns stand between the recessed slab and soffit at both distances. The corner roofs rise above the lower wings. The west range keeps its own flat roof and the courtyard holes remain open.
- [Mercado da Ribeira photograph](https://bairrobenfica.pt/wp-content/uploads/2022/11/guia_gestao_manutencao_equipamentos.pdf#page=1) informs the light entrance arch, large clock, white dome and dark lantern. The dome rises from the mapped drum perimeter. Twin monitors overlap the two pitched aisle roofs.
- [Almada archive](https://apps.cm-almada.pt/arquivohistorico/report/?ID=99047&Locale=pt&f=3&p=%2FArcheevo6%2FFrontOffice%2FPublic%2FMiscellaneous%2FDescriptionItemPublicReport#page=1) informs the Casa da Cerca entrance. Three hipped roofs follow the arms of the courtyard plan. A stone portal and balcony mark the centre of the white elevation.
- [Hotel Palácio Estoril garden view](https://repositorio.iscte-iul.pt/bitstream/10071/32708/1/maste_joana_vieira_cruz.pdf#page=109) informs the dark balcony rails and pale façade. Deep reveals follow the stepped wings. The roof breaks into separate volumes around the open court.
- [EDP Foundation](https://www.fundacaoedp.pt/pt/conteudo/central) and [municipal archive drawings](https://cadernosarquivo.cm-lisboa.pt/index.php/am/article/download/58/39#page=13) inform the industrial brick and metal contrast, tall arched glazing and four stacks on the boiler house. The stack bases intersect the roof below its lowest pitch. Heights step down to the adjacent halls.

The 50–200 m views favour broad shadow lines, roof shapes and material contrast. The far level keeps the silhouettes while simplifying the curves, window recesses, rails and transoms. Ornament and opening counts are approximations. No survey, digest fixture, terrain or tile changes.

**Verification**

- `w342-r11.test.js` checks repeated mesh digests at Medium, High and Ultra on terrain and High in preview, registration, height, bottom, signature materials, switch distances, part coverage, budget and four separate stack positions. Each triangle's transformed corners, edge midpoints and centroid must fit one survey part including holes with 1 mm boundary tolerance. Central Tejo uses the individual halls instead of the aggregate site. The market sub-volumes have separate height limits. Sampling does not prove watertightness or every physical contact.
- [Eight poses](../../../tools/qa/cameras/polish-w342-r11.json) include additional views over the Ajuda courtyard and Central Tejo boiler house. Heights are absolute, derived from the site datum or decoded ground. Candidate selection accounted for mapped trees. `node tools/qa/pose-check.mjs <temporary-input> --fix --out tools/qa/cameras/polish-w342-r11.json` used distinct files. All eight passed a second read-only check, including the river view over water. No browser captures or rebake.
- `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs` passed 252/252 in 304.520 s.
- Two isolated `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js` runs each passed 3/7 in 414.934 s and 456.279 s. Ribeira das Naus (1.138/1.156 and 1.640/1.185), Cais do Sodré (1.515/1.311 and 1.402/1.208), Gaia (1.874/1.063 and 1.070/1.132) and their parent failed. Paired wall/CPU limits are 1.055/1.02. These ground comparisons do not build the six landmarks.
- Full suite once with `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs` completed in 7,344.828 s. Of 3,795 tests, 3,779 passed, 14 failed and two were skipped. Failures were modern block street codes, closed rollers GLES (PowerShell timeout), the waterfront budget parent and four locations (Ribeira, Ribeira das Naus, Cais do Sodré and Gaia), Douro crop readback, Cabo Girão cliff preparation, pasture L0, three fake-browser startup tests and dense tile decode. None were in the Lisbon landmark package.
- The initial Central Tejo ANGLE paired p95 was +0.28466 ms. After the full suite, removing hidden windows along shared boiler and hall walls reduced the near level from 18,220 to 10,602 triangles. The package passed again, 252/252 in 227.501 s. The full suite was not repeated.
- **ANGLE budget unresolved.** `node test/landmarks-lisboa/w342-angle.mjs --round-11` compares the now busiest model, Hotel Palácio Estoril, with c4ae0b1. Add `--tejo` for Central Tejo. High geometry on ANGLE D3D11, RTX 5080, 1920 × 1080, 100 alternating pairs of 16 frames. Hotel projected geometry went from 15,148 triangles and six draws to 14,624 and four. Paired p95 differences were +0.63168, +0.98093, +0.30745 and +0.83662 ms against +0.2 ms. Central Tejo went from 8,106 triangles and seven draws to 10,602 and nine, with +0.84392, +0.74404, +0.79906 and +0.15844 ms. Only the last Central Tejo run passed.
- A separate in-memory A/A diagnostic fed the same original hotel mesh to both streams. Even identical input exceeded +0.2 ms (+0.55403, +1.16609, +1.45908 and +0.96847 ms). CPU utilisation sampled over two waiting windows stayed above 90%. No A/A run met the diagnostic target of +0.1 ms for another comparison. These results cannot separate the cost of the new geometry from system load. Repeat on an idle host before performance sign-off. The benchmark uses a common shader. Visual integration and full-scene timing remain unverified.

### Round 12

**Seven dedicated additions**

All seven primary IDs resolve to the requested building names and Wikidata IDs in features-v4. The v10 L0 records had positive generic heights and empty landmark keys. No candidate was rejected. The supplied coordinates are search seeds. The Wave 8 survey routine locates an interior anchor and converts the original [OSM contributors' geometry](https://www.openstreetmap.org/copyright) (ODbL) to local metres, preserving the holes. The survey uses tiles-v10 terrain at the anchor and perimeter. The Lisbon registry now has 129 entries. The seven additions use three independently buildable levels with shared materials, the existing night uniforms and the existing per-quality distance scaling.

| Building | Primary OSM ID | Height above anchor (m) | High middle / far (m) | Triangles near / middle / far |
| --- | ---: | ---: | ---: | ---: |
| Palácio das Necessidades | -12988834 | 28 estimated | 245 / 615 | 12,819 / 6,059 / 1,801 |
| Mesquita Central de Lisboa | -12687531 | 35 estimated | 235 / 595 | 10,158 / 5,641 / 2,258 |
| Mosteiro de Odivelas | -6032573 | 22 estimated | 265 / 670 | 16,040 / 7,736 / 2,844 |
| Museu Nacional de História Natural e da Ciência | -1396247 | 18 estimated | 245 / 570 | 5,024 / 2,360 / 628 |
| Palácio do Grilo | -3239629 | 16 estimated | 215 / 515 | 3,434 / 1,866 / 710 |
| Gare Marítima da Rocha do Conde de Óbidos | 155614402 | 20.16 published | 255 / 620 | 3,703 / 2,239 / 1,207 |
| Teatro da Trindade | 96592820 | 18 estimated | 175 / 430 | 3,399 / 2,051 / 911 |

**Height limits and references**

None of the primary OSM buildings carries a height tag. The generic v10 heights are unsuitable for measuring roof peaks and towers. Only the terminal has a published overall figure in the sources located. The other six peak values are model estimates from massing, storeys and roof proportions. Surveyed ground elevations and building heights are separate quantities.

- [Lisbon municipal inventory](https://hemerotecadigital.cm-lisboa.pt/Periodicos/InventariodeLisboa/Fasc03/Fasc03_master/InventariodeLisboa_Fasc03.pdf#page=30) and [heritage record](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74982) inform the three-part pink front, 24 balcony openings, projecting chapel and belfry. The Largo is about 7.65 m below the model datum. The convent ranges step up behind the palace.
- [Campolide parish](https://www.jf-campolide.pt/patrimonio/) describes the ochre brick and four levels. The [acoustic study](https://sigarra.up.pt/fpceup/pt/pub_geral.show_file?pi_doc_id=9557#page=2) describes the prayer space. Its 15.4 m figure does not establish the minaret peak. Three domes follow their own OSM rings. The minaret sits on the surveyed tower footprint. Turquoise unifies the roof colours at distance.
- [Odivelas rehabilitation study](https://recipp.ipp.pt/server/api/core/bitstreams/66c79567-b13f-4bbf-9e08-25068597ac67/content#page=76) describes the southern church and a nave exceeding 16 m internally. A raised nave and belfry distinguish the church from two arcaded cloisters and the long lower ranges.
- The [former Escola Politécnica](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=155704) has a central entrance, paired stone bays, tiled ranges and three open courts. [Palácio do Grilo](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69969) has a stepped street plinth, pale walls, balcony openings and separate roofs around the court.
- The [port authority](https://www.portodelisboa.pt/pt/gare-maritima-da-rocha-conde-de-obidos) and [APA appraisal, p. 56](https://siaia.apambiente.pt/AIADOC/AIA2236/ParecerCA.pdf#page=56) inform the terminal, its passenger floor above quay services and the 20.16 m height. Glazed strips and a raised vestibule distinguish the long river elevation.
- [Lisbon theatre photograph](https://commons.wikimedia.org/wiki/File%3ATeatro_da_Trindade_-_Lisboa_-_Portugal_%2850019501802%29.jpg) and the [INATEL guide](https://turismo.inatel.pt/www_cli_78/image/brochura_inatel_pt_en.pdf#page=12) inform the pink elevation, stone surrounds and curved attic. The primary elevation faces Largo da Trindade. The similarly named Buarcos theatre was excluded from the references.

**Integration requests**

The existing generic buildings remain in the unmodified v10 payloads. The four L2 cells below need the architect's integration pass for the 18 replacement IDs. No tiles were regenerated. The local test decodes each owner tile, checks the primary name and exact ID mapping, and verifies that the generic builder produces no meshes after applying the corresponding landmark flags to in-memory copies.

| L2 cell | Owner L0 tile | Replacement IDs |
| --- | --- | --- |
| 0/-12/-13 | 0/0/-177/-208 | -12988834, -12988833 |
| 0/-11/-13 | 0/0/-175/-202 | -12687531, 940705830, 1240194497, 1367318284, 1420989246, 1420989247, 1420989248, 1420989250, 1420989251, 1420989252, 1420989255 |
| 0/-12/-12 | 0/0/-179/-190 | -6032573 |
| 0/-11/-13 | 0/0/-173/-206 | -1396247 |
| 0/-11/-13 | 0/0/-166/-203 | -3239629 |
| 0/-11/-14 | 0/0/-175/-209 | 155614402 |
| 0/-11/-13 | 0/0/-172/-207 | 96592820 |

**Older buildings**

Six further eligible sites after Round 11. Mafra already has a detailed 48,076-triangle palace and basilica. Graça has a separate viewpoint outside the church footprint. Both retain their previous models. The six revisions retain the existing registration and height, with openings cut into the surveyed edges, solid roof decks, and lower-cost distant levels.

| Building | Audit score | High near / far triangles | Switch (m) | Main changes |
| --- | ---: | ---: | ---: | --- |
| [Basílica dos Mártires](https://www.snpcultura.org/tvb_basilica_martires.html) | 16.75 | 2,398 / 522 | 235 | Rua Garrett portals, pediment, rear belfry and cross |
| [Convento de Jesus](https://run.unl.pt/bitstreams/0cc915c8-6c9d-40a6-964c-56236ad72442/download#page=22) | 16.77 | 7,159 / 1,871 | 255 | Buttresses, pinnacles, pointed portal, cloister arcade and bell stage |
| [Campo Pequeno](https://www.e-cultura.pt/efemeride/892) | 17.05 | 19,809 / 6,819 | 390 | Four shaped domes over the projecting entrances, red arcades and open arena |
| [Museu da Marioneta](https://www.museudamarioneta.pt/pt/museu/) | 17.11 | 4,882 / 876 | 255 | Rua da Esperança arches, balcony bays, cloister openings and tiled roof |
| [Teatro Nacional de São Carlos](https://encomenda.oasrs.org/media/2022/09/caderno-de-encargos.pdf#page=1) | 17.40 | 2,616 / 244 | 245 | Recessed triple loggia facing the Largo, stone balcony rail, clock and pediment |
| [Palácio de Belém](https://jorgesampaio.arquivo.presidencia.pt/pt/palacio/historia/historia.html) | 17.48 | 3,765 / 811 | 315 | Five staggered riverfront roof volumes, balcony rhythm and central arches |

**Verification**

- [Eight new-site cameras](../../../tools/qa/cameras/polish-w342-r12.json) and [six older-site cameras](../../../tools/qa/cameras/polish-w342-r12-older.json) use absolute elevations. The Round 9 camera file and section already exist and were preserved. Both sets passed `node tools/qa/pose-check.mjs <temporary-input> --fix --out <camera-file>` with distinct paths and a second read-only check. The terminal approach is intentionally over water.
- `w342-r12.test.js` passed 8/8 and `w342-r12-older.test.js` passed 6/6. Checks include deterministic repeated meshes, independent tier builds for new sites, the full survey reconstruction, terrain and preview builds, peak materials, distances and footprint containment. Triangle vertices, edge midpoints and centroids are checked with 1 mm boundary tolerance including courtyard holes. An initial failure exposed a roof corner at Grilo, which was moved inside its wing. Sampling cannot prove every physical contact or watertightness.
- Lisbon module tests passed 273/273 in 168.256 s. No digest fixtures changed. No browser, national suite, waterfront or dense benchmarks, or ANGLE timing run. The architect can use `node test/landmarks-lisboa/w342-angle.mjs --round-12` to compare Campo Pequeno, the busiest revised building, with 23e0b84. The +0.2 ms High paired p95 budget and visual integration are unverified.
- After removing the superseded Campo Pequeno helpers, the final module run passed 273/273 with zero skips in 211.839 s using `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs`. The optional ANGLE entry point passed `node --check`.

### Round 13

**Regional audit and selection**

[Regional shortlist](../../../briefs/missing-lisboa-2.md) records the pre-addition audit of the 18 metropolitan municipalities, 910 matches and 12 ranked sites. Six additions bring the regional registry from 129 to 135. The two individually mapped Oriente towers share a builder. The seventh-ranked Panorâmico was preferred over Torre de Monsanto, whose tagged 120 m height needs checking against the proportions and floor count on the [owner's site](https://www.torremonsanto.pt/about).

**Geometry and references**

| Landmark | Height m | High middle / far m | High near / middle / far triangles |
| --- | ---: | ---: | ---: |
| Torre São Rafael | 110 | 320 / 840 | 16,196 / 7,922 / 2,238 |
| Torre São Gabriel | 110 | 320 / 840 | 16,196 / 7,922 / 2,238 |
| Armazéns do Chiado | 24 | 235 / 540 | 13,631 / 8,287 / 1,777 |
| Arquivo Nacional da Torre do Tombo | 21 | 270 / 660 | 3,479 / 1,967 / 1,455 |
| Torre VTS de Algés | 38 | 215 / 580 | 702 / 682 / 322 |
| Restaurante Panorâmico de Monsanto | 13 | 205 / 530 | 2,731 / 2,251 / 1,291 |

- [A2P](https://www.a2p.pt/projeto/torres-sao-gabriel-sao-rafael/) and [Instituto Superior Técnico](https://fenix.tecnico.ulisboa.pt/downloadFile/1407770020547223/Tese%20VF.pdf#page=72) inform the pair above the Vasco da Gama centre. The two 52-point plans carry 24 storeys, alternating glazing and balcony ribbons and open sail frames. OSM gives 110 m, about one metre below the thesis figure including the metalwork.
- [Engexpor](https://www.engexpor.com/projeto/armazens-do-chiado/) describes the preserved street elevations and entrance facing Rua Garrett. The central block uses the separate mapped part above the tiled wings. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=15326946) informs the archive's stone mass, recessed entrance and eight abstract coping figures. The upper footprint preserves the central notch and projecting bays.
- [Visit Portugal](https://www.visitportugal.com/pt-pt/content/torre-de-controlo-do-tr%C3%A1fego-mar%C3%ADtimo) gives 38 m for VTS against the 36 m OSM tag. Used the published height and [A2P's nine floors and three glazed upper levels](https://www.a2p.pt/projeto/torre-vts-do-porto-de-lisboa/). The inclined prism advances inside the plan, with narrower floors to avoid any overhang beyond the boundary. The adjacent 1348456434 shares an edge only and stays generic.
- [Lisbon Municipal Archive](https://arquivomunicipal3.cm-lisboa.pt/X-arqWEB/Result.aspx?id=3749622&type=PCD) documents the circular Panorâmico. Recessed gallery bands trace the stepped arc. The cut-back rear wall and masonry spandrels retain contrast at distance. Heights other than VTS follow the OSM height tags. Internal level splits, truss profiles, coping figures and colours are interpretations.

**Integration**

The [OSM contributors' geometry](https://www.openstreetmap.org/copyright) (ODbL) was reconstructed with collectWave8Survey using features-v4 and tiles-v10. Suppress eight generic buildings in the architect's next integration pass, including the two nested parts. The current payloads remain unchanged.

| L2 cell | Owner L0 | IDs |
| --- | --- | --- |
| 0/-11/-13 | 0/0/-164/-195 | 240817325, 1015870543 |
| 0/-11/-13 | 0/0/-171/-207 | 96321698, 902462748 |
| 0/-11/-13 | 0/0/-174/-198 | 54753984, 1491913344 |
| 0/-12/-14 | 0/0/-188/-211 | 98742837 |
| 0/-12/-13 | 0/0/-179/-203 | 171140206 |

**Checks**

[Eight absolute-altitude cameras](../../../tools/qa/cameras/polish-w342-r13.json) passed pose-check with a separate input and --fix --out followed by read-only verification. The VTS view is over water. Round 9 already exists and is preserved. Extended the Round 12 survey tests to check the six new entries, tile replacements, deterministic independent tiers, material at the peak, terrain and preview builds and sampled footprint containment. These checks do not prove watertightness or guarantee unobstructed vegetation. No browser, tile rebuild, national suite, dense or waterfront benchmark, or ANGLE measurement. Visual review and the +0.2 ms p95 High budget remain with the architect.

The first targeted run found a missing recess binding in the shared sail facade. After correction, `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs` passed 285/285, zero skips, in 311.975 s. No digest fixtures changed. The older-building pass was deferred. Seteais and Beato remain the next building candidates at 17.50 and 17.56.

### Round 14

**Remaining regional gaps**

Completed ranks 6 and 8–12 of [the regional audit](../../../briefs/missing-lisboa-2.md). All twelve now have dedicated models in the working tree. Six additions bring the Lisbon registry to 141. Each has three independent meshes with shared materials, the existing High switch scaling and terrain footings. The source geometry comes from [OSM contributors](https://www.openstreetmap.org/copyright) (ODbL), features-v4 and tiles-v10. The original signed IDs and Portuguese names were checked on the primary buildings. The separately mapped Planetário roof has no name. It is included in the replacement set.

| Model | Height above anchor m | High middle / far m | High near / middle / far triangles |
| --- | ---: | ---: | ---: |
| Torre de Monsanto | 120 tagged | 300 / 810 | 8,217 / 3,433 / 857 |
| Paços do Concelho de Sintra | 35 estimated | 235 / 590 | 4,054 / 2,454 / 1,254 |
| Planetário de Marinha | 20 estimated | 225 / 540 | 1,450 / 702 / 534 |
| Chalet Barros | 24 estimated | 235 / 580 | 8,280 / 4,816 / 2,716 |
| Casino Lisboa | 22 original pavilion | 270 / 660 | 5,913 / 3,281 / 1,041 |
| Igreja da Memória | 36 estimated | 240 / 610 | 5,077 / 3,009 / 1,703 |

**Design evidence and limits**

- [Torre Monsanto](https://www.torremonsanto.pt/about) lists sixteen office floors. The [IPL wind study, section 4.4](https://repositorio.ipl.pt/server/api/core/bitstreams/af2915ae-c3a4-4f8a-8397-6c5fb1fcb569/content#page=65) gives a north-pointing parabolic plan and a height of 100 m. OSM gives 120 m overall, 17 levels and a 20 m single-pitch roof falling south. The model uses a lobby and sixteen office bands under a slope from 100 to 120 m. Treat that reconciliation as an interpretation. The study does not independently confirm the height of the roof or the occupied floors.
- [Sintra municipality](https://paisagemcultural.sintra.pt/conheca-o-nosso-patrimonio/edificio-dos-pacos-do-concelho.html) identifies the high pediment and polychrome roof. The courtyard hole survives all three tiers. The corner tower carries an octagonal spire, coloured courses, corner pinnacles and battlements. The 35 m estimate includes the spire.
- The [Navy's history](https://www.marinha.pt/conteudos_externos/Revista_Armada/PDF/2023/RA_586.pdf#page=28) describes a 23.5 m dome. The model rises 12 m from the 8 m podium using the concentric 19-vertex OSM ring, about 25 m across externally. The overall height is inferred from this section.
- [Cascais Cultura](https://cultura.cascais.pt/list/patrimonio/chalet-barros) informs the paired sea turrets, lower arcade, noble floor and taller square tower. The estimated 24 m peak includes the upper merlons. [The classification order](https://diariodarepublica.pt/dr/detalhe/portaria/251-2023-213868812) includes the garden, which remains outside the building replacement.
- [The Expo pavilion account](https://memoriavirtual.net/2008/05/09/expo%E2%80%9998-viii-2/) gives 22 m and a central cylinder. The post-conversion [OMF portfolio](https://omf.pt/wp-content/uploads/2021/02/OMF_portfolio.pdf#page=16) shows dark glazing with white lettering. The sign replaces glass cells along the straight street elevation. The present roof height still needs confirmation.
- [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70253) documents the west front, crossing dome and eastern end. The attached rear bell stage, drum lights, dome and cross use a 36 m estimated maximum above the anchor. Four of the six primary heights lack an independently verified total. Roof profiles, colours and secondary dimensions are schematic.

**Integration needs**

The architect's integration pass needs seven generic replacements in five L2 cells. The table gives owner L0 tiles. The existing tiles were left unchanged.

| L2 cell | Owner L0 | IDs |
| --- | --- | --- |
| 0/-12/-13 | 0/0/-185/-206 | 193025303 |
| 0/-14/-12 | 0/0/-213/-188 | -18903368 |
| 0/-12/-14 | 0/0/-183/-210 | 156207910, 661321335 |
| 0/-14/-13 | 0/0/-215/-208 | 544203194 |
| 0/-11/-13 | 0/0/-164/-196 | 39735035 |
| 0/-12/-14 | 0/0/-182/-209 | 375312003 |

**Verification**

- Seven focused tests passed. The expanded w342-r12.test.js reconstructs the survey, checks signed matches and in-memory generic suppression, and tests deterministic geometry, independent LOD builds, peak materials and heights, terrain and preview builds. Vertices, edge midpoints and centroids were checked to 1 mm against the footprint including the courtyard hole. Sampling does not prove complete contact or watertightness.
- [Eight absolute-altitude cameras](../../../tools/qa/cameras/polish-w342-r14.json) passed pose-check with a separate temporary input, --fix --out and a second read-only check. The sea approach at Tamariz is intentional. The existing Round 9 cameras and notes were preserved.
- No digest baselines changed. No browser, tile rebake, national suite, waterfront or dense benchmark, or ANGLE run. The architect retains capture review and the +0.2 ms p95 High check.
- Module validation covered 297 passing tests with zero skips across two invocations. The serial module run passed 241 tests before counting seven failed file launches during system memory exhaustion (spawn UNKNOWN and Node allocation failures). Retried precisely w342-r11, w342-r12-older, w342-r12 and w342-r2 through w342-r5 with node --test --test-isolation=none --test-concurrency=1. All 56 passed in 24.254 s. The optional older-site pass was deferred during the memory contention.

### Round 15

**Third metropolitan audit**

[Third shortlist](../../../briefs/missing-lisboa-3.md) ranks twelve previously unmodelled buildings. Reran the features-v4, tiles-v10 and CAOP screen with all six registries in the working tree including Lisbon rounds 12–14. The scan found 891 eligible named buildings across the 18 municipalities. The first six additions bring Lisbon to 147 entries. The ranking is a snapshot from before registration. Nearby members of this batch have separate footprints and addresses.

**Buildings and sources**

All six use the [OSM contributors' geometry](https://www.openstreetmap.org/copyright) (ODbL), local ground and signed building IDs. Five heights come from the primary building tags. The Sheraton uses its separately mapped tower height. Three independent levels share the regional material palette. Switch distances below are for High.

| Landmark | Height m | Middle / far m | Near / middle / far triangles |
| --- | ---: | ---: | ---: |
| Infinity | 80 | 285 / 735 | 13,311 / 7,631 / 1,959 |
| Sheraton Lisboa Hotel & Spa | 91 | 300 / 780 | 13,469 / 5,413 / 1,277 |
| Torre da Galp | 90 | 255 / 730 | 2,520 / 2,184 / 696 |
| FPM41 | 70 | 275 / 685 | 12,898 / 3,826 / 820 |
| Monumental | 48.4 | 265 / 645 | 11,762 / 4,694 / 922 |
| Atrium Saldanha | 44.1 | 270 / 660 | 13,242 / 6,410 / 2,258 |

- [Martifer](https://martifer.pt/pt/projects/infinity) corroborates 80 m and 26 storeys. [Vanguard](https://www.vangproperties.com/pt/lisboa-real-estate/infinity/) describes three residential wings around the central core. Continuous white slab edges, recessed balcony strips, a pool deck and two upper levels keep the three-wing plan legible. The pool position and upper setbacks are interpretations.
- [Sheraton and FPM41 skyline comparison](https://bananas.pt/por-do-sol-entre-o-sheraton-e-o-fpm41-paisagem-para-reflexoes/) gives 92 m for the hotel. Retained the 91 m and 25 levels tagged on part 96749134. The main relation also includes a low wing. The glazed panoramic storey sits under a recessed service roof. The 10.2 m podium height and the division between room bands are estimates.
- [Lisbon Municipal Archive, p. 16](https://arquivomunicipal.lisboa.pt/fileadmin/arquivo_municipal/servicos/servico_educativo/explorar_a_cidade/parque_das_nacoes_sul_impressao.pdf#page=16) shows the former refinery tower and its platforms. Tapered open steelwork, braces and five decks stay inside the square base. The crossing walkway outside the mapped footprint is excluded. Deck intervals and mast proportions are schematic.
- [University of Minho](https://www.uminho.pt/PT/siga-a-uminho/Paginas/Detalhe-do-evento.aspx?Codigo=54854) and [Gyptec, p. 6](https://gyptec.eu/documentos/JornalGyptec_N5.pdf#page=6) inform the FPM41 pleats. The two glass faces of each module return to the original boundary with a warm metal strip and continuous sill and head.
- [Monumental renovation](https://www.diarioimobiliario.pt/Actualidade/Lisboa-Edificio-Monumental-vai-para-obras) informs the transparent curtain wall. The glass follows the individual curved corner segments, above a tall retail base with a contrasting crown. [ASSIMAGRA case study, p. 145](https://assimagra.pt/wp-content/uploads/CASE_STUDIES_INTERSTONE-17-18_PT.pdf#page=145) documents Atrium Saldanha's curved glass and pale marble. White courses and stone piers distinguish the opposite corner. Roof screens and the glazed roof ridge are simplified.

**Integration needs**

All eight replacement IDs are in one L2 cell, **0/-11/-13**. The four owner tiles remain unmodified. Integration should include both Sheraton parts along with their parent relation. The neighbouring Imaviz building stays generic.

| Owner L0 | IDs |
| --- | --- |
| 0/0/-176/-201 | 1054302774 |
| 0/0/-173/-203 | -18448365, 96749134, 96749136, 551527646 |
| 0/0/-164/-197 | 151780623 |
| 0/0/-172/-202 | 96884728, 97280706 |

**Verification**

- [Eight absolute-altitude cameras](../../../tools/qa/cameras/polish-w342-r15.json) passed pose-check using a separate temporary input, --fix --out and a second read-only check. The previous Round 9 section and camera file were preserved.
- Extended w342-r12.test.js to reconstruct the six surveys, check the eight IDs and simulate generic suppression. Repeated and independent builds exercise all three distances in preview and on terrain. Tests check materials at the peaks, height, triangle budgets, vertices, midpoints and centroids against the parent plans within 1 mm. Added checks for the upper hotel footprint and the outward winding of both Atrium roof slopes. Sampling cannot guarantee watertightness or every physical contact.
- No digest baselines changed. No browser, tile rebake, national suite, dense or waterfront benchmark, or ANGLE timing. The architect retains capture review and the +0.2 ms p95 High budget check.
- Focused tests passed 7/7. The serial Lisbon module run passed 264 checks and reported seven failed file imports plus two Wave 8 failures while Norte referenced a then-missing w343-r21.js. Once available, the seven affected w342-r3 through w342-r9 files and wave8.test.js passed 49/49 with zero skips using node --test --test-isolation=none --test-concurrency=1. These totals overlap. All eight IDs had a single matching owner across the six registries. git diff --check passed. The optional older-site pass remains deferred.

### Round 16

**Completing the third regional audit**

All twelve sites from [the third Lisbon shortlist](../../../briefs/missing-lisboa-3.md) now have dedicated models in the working tree. Ranks 7–12 add six entries to the Lisbon registry, bringing it to 153. No new lettering, company marks or logos. The six primary names and signed building IDs match features-v4 and their L0 records. The station canopy has a separate unnamed roof polygon. [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.

**Heights and distance tiers**

None of the six primary OSM buildings has a height tag in features-v4. The v10 generic extrusions do not describe the towers or upper stages. All six maximum heights below are estimates above local anchor ground, inferred from the surveyed widths, architectural references, storey counts and roof forms. They are subject to review against surveyed elevations. The independently built tiers share the regional materials and existing quality scaling.

| Model | Estimated height m | High middle / far m | High near / middle / far triangles |
| --- | ---: | ---: | ---: |
| Palácio Seixas | 22 | 225 / 565 | 4,160 / 2,260 / 1,104 |
| Vila Sassetti | 19 | 210 / 505 | 3,262 / 1,994 / 1,070 |
| Fábrica das Palavras | 25 | 255 / 600 | 1,392 / 624 / 412 |
| Estação Ferroviária de Sintra | 13 | 225 / 535 | 4,777 / 3,057 / 1,401 |
| Cineteatro Capitólio – Teatro Raúl Solnado | 18 | 240 / 565 | 1,652 / 992 / 608 |
| Praça de Toiros Palha Blanco | 15 | 295 / 680 | 9,999 / 5,915 / 1,883 |

**Reference decisions**

- [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=21439782) describes the beach terrace, arches, balcony bays and spired loggia at Palácio Seixas. The upper volumes sit on the stepped waterfront plan. The main storeys reach 10.64 m and the tower arcade reaches 17.13 m beneath the tiled cap and finial.
- [Parques de Sintra](https://www.parquesdesintra.pt/pt/parques-monumentos/vila-sassetti/) identifies Vila Sassetti's round Lombard Romanesque tower and terracotta palette. The masonry plinth follows the changing street grade. Twelve linked arched openings form the upper drum, with the conical roof sharing its vertices.
- [Municipal library](https://bmvfx.cm-vfxira.pt/fabrica/espacos/edificio) and [project account](https://www.engenhariaeconstrucao.com/2015/08/fabrica-das-palavras-biblioteca.html) inform the seven-level Fábrica das Palavras. Two tapered glazed openings span the reading floors. The lower landing has a separate roof against the higher block. The bridge beyond the footprint is excluded.
- [Infraestruturas de Portugal](https://www.ippatrimonio.pt/pt-pt/conservacao-e-beneficiacao-da-estacao-de-sintra) identifies passenger-building stonework, the entrance roof and ceramic panels. The simplified blue and white bands, platform arches and higher central roof keep the building readable at distance. The adjoining canopy uses the decoded 3.28–3.50 m interval. The three detached neighbouring records 146142036, 146142042 and 1136982072 are outside this model.
- [FCSH+Lisboa](https://maislisboa.fcsh.unl.pt/cinemas-de-lisboa/) gives an 11 m terrace at the Capitólio. [University of Lisbon drawings and description](https://repositorio.ulisboa.pt/bitstream/10400.5/15332/1/Documento%20definitivo.pdf#page=175) inform the large glazed sides, stepped access volumes and vertical entrance feature. The upper fin height is inferred.
- [Municipal Museum](https://www.museumunicipalvfxira.pt/poi-286/praca-de-touros-palha-blanco) and [municipal inventory, p. 59](https://www.cm-vfxira.pt/uploads/document/file/771/6.pdf#page=59) inform the yellow render, brick-red courses and white surrounds. The 34-point inner opening stays clear. Radial seating rises to the annular deck in 14, 7 and 3 steps respectively. Opposed covered boxes sit on that deck.

**Integration needs**

The seven IDs have one owner each across all six registries. They still have empty landmark keys in the unchanged v10 tiles. The architect's integration pass needs four L2 cells and six owner tiles. Include the mapped entrance roof with the station to avoid overlapping geometry.

| L2 cell | Owner L0 | IDs |
| --- | --- | --- |
| 0/-14/-14 | 0/0/-219/-209 | 147322725 |
| 0/-14/-12 | 0/0/-214/-189 | 638603584 |
| 0/-10/-10 | 0/0/-145/-155 | 508440914 |
| 0/-14/-12 | 0/0/-213/-187 | 515660351, 1136982075 |
| 0/-11/-13 | 0/0/-173/-205 | -18129628 |
| 0/-10/-10 | 0/0/-146/-156 | -2085920 |

**Verification**

- [Eight absolute-altitude cameras](../../../tools/qa/cameras/polish-w342-r16.json) passed pose-check using a separate temporary input, --fix --out and a second read-only check. The two Cascais approaches and library approach are intentionally over water. A local check for mapped tree points near the initial sightlines found none intersecting the estimated crowns. The existing Round 9 files were preserved.
- The focused survey and six geometry tests passed. Repeated and independent builds cover all three distances in terrain and preview mode. The station requires a complete triangle to belong to one mapped part, with only geometry up to 3.5 m eligible for the adjoining roof. Tests verify canopy coverage and the upward-facing seat rows. The initial tread test also selected downward-facing white window heads and was narrowed to the actual seating radius. Containment checks sample vertices, midpoints and centroids at 1 mm tolerance including the arena hole. These checks do not prove watertightness or every physical contact.
- No digest baselines changed. No browser, tile rebuild, national suite, waterfront or dense benchmark, or ANGLE timing. Capture review and the +0.2 ms p95 High budget remain with the architect.
- Lisbon module validation passed 321/321 with no skips in 159.312 s using `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs`. The optional older-site pass remains deferred.

### Round 17

The [quality audit](../../../briefs/quality-lisboa.md) ranks all 153 local entries before reconstruction. Its geometry indicators support visual triage, with the selection restricted to recognisable compact buildings still using one level and untouched in earlier passes. These eight also cover the routine older-site pass. The original Round 9 notes and cameras remain intact.

| Design reference | Reconstruction within existing survey | Previous triangles | Near / middle / far | High switches (m) |
| --- | --- | ---: | --- | --- |
| [Bugio](https://www.amn.pt/DF/Paginas/FaroldoBugio.aspx) | Open annular fort, inward arches, separate shaft, gallery and red lantern | 1276 | 4197 / 2867 / 1571 | 255 / 665 |
| [Guia](https://www.amn.pt/DF/Paginas/FaroldaGuia.aspx) | Tapered white octagon, glazed head, hipped keeper range | 1650 | 3899 / 1545 / 725 | 250 / 660 |
| [Biester](https://www.biester.pt/Palacio_Biester_PT.pdf#page=2) | Diagonal slate roofs and two raised belvederes with pointed reveals | 1844 | 4670 / 3694 / 1382 | 225 / 560 |
| [Sé de Setúbal](https://diocese-setubal.pt/a-se-de-setubal/) | Recessed Serlian porch, terrace band, pediment and two bell stages | 1730 | 2599 / 1535 / 799 | 255 / 625 |
| [Cabo Raso](https://www.amn.pt/df/paginas/faroldocaboraso.aspx) | Red shaft on the light node, gallery and keeper house on the fort deck | 1724 | 1688 / 1126 / 444 | 195 / 510 |
| [Seteais](https://paisagemcultural.sintra.pt/patrimonio/area-classificada/arquitetura-aulica/palacio-de-seteais.html) | Paired wings and open arch with stone soffit inside the compact mapped envelope | 2420 | 5119 / 2791 / 1459 | 255 / 630 |
| [Madalena](https://hemerotecadigital.cm-lisboa.pt/obras/lisboarevm/N17/N17_master/N17.pdf#page=47) | Three portals, pointed centre, three upper lights and a recessed clock face | 1233 | 2001 / 1249 / 577 | 205 / 515 |
| [Santo António](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=70503) | Tripartite front, curved crest and profiled crossing dome | 3144 | 1786 / 1178 / 488 | 215 / 535 |

- Integration uses the existing surveyed builder for all eight legacy IDs in index.js. Include w342-beacons.js, w342-palatial.js and w342-parishes.js alongside the updated original model modules. No anchor, registry, placement, height, suppression, tile or digest fixture changes are needed. Cabo Raso retains the existing +4.73 m terrain correction. The roof proportions and façade detail are interpretive. No branding was added.
- [Eight absolute-altitude cameras](../../../tools/qa/cameras/polish-w342-r17.json) passed pose-check with --fix --out from a separate input and a second read-only check. No flags. The architect still needs to check framing, foliage, visual transitions and the +0.2 ms High p95 ANGLE budget. No browser, tile rebuild, national suite or performance benchmarks ran here.
- All eight focused tests passed. They compare repeated geometry digests and standalone tier builds in preview and geographic elevation modes, check registered poses, heights, decreasing triangle counts and a combined 12,000 triangle ceiling. Every triangle must have its vertices, edge midpoints and centroid in the same surveyed building polygon including hole exclusion, with 1 mm boundary tolerance. Sampling cannot prove every physical contact or exclude every small concavity crossing.
- Lisbon module validation passed 329/329 with no skips in 101.562 s using `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs`. The audit contains 153 distinct IDs with complete registry coverage.

### Round 18

- The [quality ranking](../../../briefs/quality-lisboa.md#round-18) marks eight more inherited one-level buildings, with design references, triangle counts and switch distances. This pass includes larger compact buildings above the first pass threshold. It covers the routine older-site work too. The original measurements and Round 9 artefacts remain intact.
- Integrate w342-cupolas.js (Panteão, Estrela, São Roque), w342-courtyard-roofs.js (Condes, Beato, Aljube) and w342-baixa.js (Paços and Rossio) with the updated w342-parishes.js frontage helper, index.js, churches.js, modern.js, palaces.js, wave4-coast.js and wave8-models.js. All eight use the existing independent surveyed levels. No registry, tile, anchor, suppression, material library or digest fixture changes are needed. Beato uses the dark palette slot for both glazing and recessed openings and keeps its −1.25 m geographic datum. Aljube extends the stone footing down to cover the sloping street. The modelled roofs and façade proportions are interpretive. No branding was added.
- The new tests check pose, signed IDs, registered height, deterministic repeated geometry, independent tiers and a 12,000 triangle aggregate ceiling. Each triangle's vertices, edge midpoints and centroid must fit one survey part within 1 mm, accounting for courtyard holes and nested dome polygons. Initial failures exposed a roof corner at Condes and reveals bridging slight wall bends at Rossio and São Roque. The roofs were trimmed and the horizontal returns split at survey vertices. These samples do not prove every surface contact.
- All eight focused tests passed. Lisbon module validation passed 337/337 with no skips in 103.355 s using `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs`.
- [Eight absolute-altitude cameras](../../../tools/qa/cameras/polish-w342-r18.json) passed pose-check using a separate input and --fix --out followed by read-only verification. Reframing São Roque kept the façade centred without automatic movement. The architect still needs to check visual framing, foliage, transitions and the +0.2 ms High p95 ANGLE budget. No browser, tile rebuild, national suite or performance benchmarks ran here.

### Round 19

- The [quality ranking](../../../briefs/quality-lisboa.md#round-19) marks the next eight inherited single-level buildings, including the palace and convent compounds. It lists references, design choices, per-level counts and High switch distances. This also covers the routine pass over previously untouched buildings. The existing Round 9 notes and cameras remain intact.
- Integrate w342-mafra.js, w342-retreats.js (Capuchos, Santa Maria and Edla), w342-rossio-ribeira.js (D. Maria II and Casa dos Bicos) and w342-portals.js (Shaaré Tikvá and Conceição Velha) together with index.js, palaces.js, churches.js, wave7-models.js and wave8-models.js. The eight existing IDs now use independently buildable surveyed tiers. No anchor, registry, suppression, tile, material library or digest fixture changes are needed. No branding was added.
- Mafra retains the ten palace courtyard contours, separate basilica, crossing, dome, paired bells and end pavilions. Secondary elevations and distant crowns were simplified to keep the three levels within 12,000 triangles combined. The W241 test updates only the aggregate triangle counts for Mafra (11,946) and Capuchos (3,887), retaining the tower positions, front span and Ericeira checks. The theatre portico, chalet gallery and Bicos masonry relief are inset into their own walls. Architectural detailing is interpretive.
- All eight focused tests passed. They check repeated geometry digests and standalone tier equivalence, signed IDs, placement, peak heights, decreasing costs and survey containment in preview and geographic elevation modes. Vertices, edge midpoints and the centroid of each triangle must fit the same polygon with 1 mm boundary tolerance. Nested footprints are checked smallest first. Sampling cannot prove all physical contacts or rule out every small concavity crossing.
- Lisbon module validation passed 345/345 with no skips in 99.198 s using `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs`.
- [Eight absolute-altitude cameras](../../../tools/qa/cameras/polish-w342-r19.json) passed pose-check using separate input and --fix --out followed by read-only verification. Santa Maria intentionally looks in from over water. Candidate views also cleared the terrain and building check towards the lower façade. Visual framing, foliage around the Sintra sites, LOD transitions and the +0.2 ms High p95 ANGLE budget await architect review. No browser, tile rebuild, national suite or performance benchmarks ran here.

### Round 20

- The [quality ranking](../../../briefs/quality-lisboa.md#round-20) marks eight remaining one-level built ensembles. It records references, changes, counts and High switch distances. These eight also cover the routine older-site pass. The original Round 9 notes and cameras remain intact.
- Integrate w342-hilltowns.js (Sesimbra, Palmela and São Jorge), w342-belvederes.js (Ericeira, Santa Luzia and Graça) and w342-entrances.js (Prazeres and Boca do Vento) with index.js, structures.js, wave4-civic.js, wave4-coast.js, wave4-models.js and w342-industrial.js. The last file accepts an optional segmented sill for the slight bend across the chapel portal. Ericeira now uses the dark slot for recessed openings. No registry, tile, material library, placement, suppression or digest fixture changes are needed. No branding was added.
- The eight focused tests cover repeated geometry digests, independent levels, decreasing triangle counts, 12,000 combined triangles per ensemble, signed building IDs, placement and heights in preview and geographic elevation modes. Polygon tests sample vertices, edge midpoints and centroids at 1 mm boundary tolerance. They treat both São Pedro contours as exteriors. The line features retain the existing wall and bridge corridors. The Prazeres gate and Graça railing use the existing spans at their mapped points. These checks do not prove every physical contact or exclude every narrow crossing. The W241 test changes only the Ericeira aggregate count from 4,112 to 8,844.
- Lisbon module validation passed 353/353 with no skips in 112.369 s using `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs`.
- [Eight absolute-altitude cameras](../../../tools/qa/cameras/polish-w342-r20.json) passed pose-check using separate input and --fix --out followed by a read-only check. The Almada camera intentionally looks from over water towards the upper landing. The current L0 terrain at the shaft centre measures about 37.93 m and blocks the lower shaft in the sightline test. The model still spans the original 1.6–51.6 m above sea level. Review cliff terrain separately before evaluating full shaft visibility. The architect still needs to check framing, site grades, foliage, visual transitions and the +0.2 ms High p95 ANGLE budget. No browser, tile rebuild, national suite or performance benchmarks ran here.

### Round 21

- The [quality ranking](../../../briefs/quality-lisboa.md#round-21) marks eight weak single-level entries in score order. This includes the rock arch, three funiculars, two monuments, a terraced garden and the museum ship. All eight qualified, so the conditional five-site surroundings pass was unnecessary. The routine pass and the priority pass cover the same sites. Existing Round 9 artefacts remain intact.
- Integrate w342-ascensores.js, w342-frigate.js, w342-monuments.js and w342-terraces.js with index.js, modern.js, structures.js, wave4-civic.js, wave4-coast.js and wave7-models.js. They use the existing independent surveyed levels. No registry, tile, anchor, height, suppression, material library or digest fixture changes are needed. No branding was added.
- The three rail pairs keep the OSM curves. Preview spans remain 49, 49 and 46 m. In geographic mode the old linear vertical profile placed cars above or below the terrain. The new relative grades use the current v10 L0 terrain at each original vertex and equal subdivisions up to 3 m, ordered uphill, including both Bica tunnel continuations. Recheck these samples if the source terrain changes. São Pedro retains the six individual bust grades. Each pedestal reaches down to the shared foundation.
- The focused tests cover deterministic repeated geometry, independent LOD construction, decreasing counts and a combined 12,000 triangle ceiling in both elevation modes. Signed IDs, poses, heights and bust elevations are checked. Triangle vertices, midpoints and centroids are tested against the mapped polygons or buffered alignments for rails and the lookout. Sampling cannot prove every physical contact or exclude every narrow crossing.
- [Eight absolute-altitude cameras](../../../tools/qa/cameras/polish-w342-r21.json) passed pose-check using --fix --out with separate paths and a second read-only check. Explicit targets frame the carriages and seaward side of the arch. The arch and ship views intentionally look inland from water. A headless centre-ray check hit each near mesh without intervening sampled terrain after aiming at the main mast. The terrain at the arch centre reaches 15.14 m against the registered 15 m, so parts may remain hidden. Review the coastline terrain separately. Foliage, visual transitions and the +0.2 ms High p95 ANGLE budget remain for the architect. No browser, tile rebuild, national suite or performance benchmarks ran here.
- Final Lisbon module validation passed 361/361 with no skips in 117.355 s using `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs`.

### Round 22

- The [quality ranking](../../../briefs/quality-lisboa.md#round-22) records the three remaining weak single-level entries, the rationale for leaving the seven other legacy models intact, references, counts and five entrance upgrades. The existing Round 9 notes and views remain intact.
- Integrate w342-cableway.js with wave4-coast.js and index.js for the two surveyed cable runs. Each grip shares a sample with its cable and all tiers keep the same cabins. Include structures.js and w342-monuments.js for the Rossio column and basins and D. José I. OSM placements, heights, IDs, suppression and materials are unchanged. No registry update, tile work, branding or digest updates are required.
- Include w342-courts.js and w342-parishes.js with w342-cupolas.js, w342-baixa.js and w342-rossio-ribeira.js. The Panteão, Estrela, Paços and theatre flights replace plinth surfaces inside the existing walls. The station retains level thresholds with inlaid paving and guards. These are stylised approaches limited to the surveyed entrances. Public squares and adjacent roads remain untouched.
- The Lisbon module passed 369/369 with no skips in 94.69 s using `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs`. Include w342-r22.test.js alongside the R18/R19 checks. Tests cover tread and threshold areas, deterministic independent tiers, registered spans, decreasing triangle counts, combined totals below 12,000 and sampled triangle containment. The route has no polygon, so cabin and cable samples use a 0.78 m corridor per run and the point supports allow crossheads up to 1.51 by 3.33 m in half-extents. Sampling cannot prove every contact.
- [Eight absolute-altitude cameras](../../../tools/qa/cameras/polish-w342-r22.json) passed pose-check with separate input and --fix --out paths and a second read-only check. Centre rays intersected all eight near meshes in a separate headless check. The terminal approach intentionally views the station from over the water. Check foliage, ground intersections at the entrances, thin cables and transitions in capture review. The architect retains the +0.2 ms p95 ANGLE High check. No browser, national suite or performance benchmark ran here.

### Round 23

**Third shortlist reconciliation**

All [ranks 7–12](../../../briefs/missing-lisboa-3.md) already had dedicated models from Round 16. All six merit retention. The six signed primary IDs and names matched the local OSM-derived data and v10 L0 records. The additional unnamed station canopy remains part of the same model. The shortlist now distinguishes built status from tile integration. No duplicate entries, logos or trademarks were introduced. The Round 22 audit found no further genuinely weak untouched models.

**Revised geometry**

| Rank | Site | Registered m | High near / middle / far triangles | Change |
| ---: | --- | ---: | --- | --- |
| 7 | Palácio Seixas | 22 | 4388 / 2392 / 1236 | Returning balustrade on the sea terrace |
| 8 | Vila Sassetti | 19 | 3286 / 2018 / 1094 | Projecting stone string course under the round tower arcade |
| 9 | Fábrica das Palavras | 25 | 1440 / 672 / 412 | Six floor edges inside each tapered glazed opening |
| 10 | Estação Ferroviária de Sintra | 13 | 4897 / 3177 / 1401 | Braced canopy on the mapped entrance roof posts |
| 11 | Cineteatro Capitólio | 18 | 1700 / 1040 / 656 | Two capped parapets along the rooftop cinema terrace |
| 12 | Praça de Toiros Palha Blanco | 15 | 9985 / 5957 / 1925 | Deeper gates with contrasting brick surrounds and white piers |

The [Round 16 references](#round-16) remain applicable. See also the [library description](https://bmvfx.cm-vfxira.pt/fabrica/espacos/edificio), [theatre terrace programme](https://teatrovariedades-capitolio.pt/evento/cinecapitolio-rooftop-2/) and [arena façade inventory](https://www.cm-vfxira.pt/uploads/document/file/771/6.pdf#page=59). Details are architectural interpretations. The registered heights remain estimates, since the source buildings lack measured heights. Anchors, rotation, survey points, distance thresholds and materials remain unchanged.

**Integration and checks**

- Include w342-civic-gaps.js and the six new material and position checks in test/landmarks-lisboa/w342-r12.test.js with the existing Round 16 survey and registry. No digest fixtures changed. The seven L0 landmark keys are still empty. The architect's tile integration still needs the six owner tiles in the four L2 cells listed in Round 16, including 1136982075 with 515660351. Check that the generic extrusions disappear after integration.
- The survey reconstruction and all six geometry checks passed. The tests compare independent deterministic tiers in both elevation modes and sample triangle vertices, midpoints and centroids against their owning plans, including the arena void and separate canopy. This does not prove every surface contact.
- [Six new absolute-altitude cameras](../../../tools/qa/cameras/polish-w342-r23.json) passed pose-check using --fix --out with separate paths and a second read-only check. Centre rays hit the intended near meshes. The Cascais, library and arena views are over water. Existing Round 9 artefacts are preserved. No browser, tile rebuild, national suite or performance benchmark ran here. Visual review, vegetation clearance and the +0.2 ms p95 ANGLE High limit remain with the architect.
- Lisbon module validation passed 369/369 with no skips in 163.93 s using `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs`.

### Round 24

**Street-level masonry audit**

Screened the 153 registered Lisbon sites by name and surveyed role, then
read the builders for defensive ensembles, waterworks, crenellated
revival buildings and bordering cases. Castelo dos Mouros, Torre de
Belém, Sé de Lisboa, Palácio da Pena and the Alcântara crossing of the
Aqueduto das Águas Livres have national models and are outside the Lisbon
factory. The aqueduct terminal Mãe d’Água belongs here. Lisbon's
surveyed town wall segments are part of the Castelo de São Jorge model.

The old oblique UV axis compressed the stone pattern on some wall
orientations. Instanced blocks could also stretch one repeat across a
large scarp. The new atlas uses staggered, subtly irregular horizontal
beds, regional palettes and linear-light mips. Average block sizes are
0.77 × 0.40 m for cream limestone, 1.07 × 0.52 m for dressed lioz,
0.78 × 0.36 m for Arrábida and Setúbal limestone, 0.80 × 0.40 m for the
breccia-coloured finish and 0.82 × 0.38 m for Sintra's grey masonry.
These are representative sizes and colours. The same normal-derived
metre projection handles plaster-free surfaces and instanced stone.
The wall V axis is elevation. Nearly horizontal caps use plan metres.
The inherited floodlight origin stabilises both projections across a
landmark. The material disposer holds a separate lease for the atlas.

The three medieval curtain builders put existing merlons on the
exterior face and leave the crown behind them available as an adarve.
Near curtains retain simplified merlon faces and tower crowns retain
their existing volumetric caps. Distant silhouettes use the existing
geometry levels. Bastion walks and lower parapets remain on the surveyed
walls. The Sintra stone profile represents the local granite and syenite
range. No crenellation was inferred for fortifications that use low
angular parapets. [Norte technique](../norte/NOTES.md#approach-masonry-audit),
[local surveys](RESEARCH.md), [Wave 4 references](RESEARCH-WAVE4.md),
[Wave 7 references](wave7-research.md), [Wave 8 references](wave8-research.md),
[Castelo de São Jorge and Lisbon walls](https://projetos.dhlab.fcsh.unl.pt/s/fortificacoes-de-portugal/item/60863),
[Sintra geology](https://docbase.lneg.pt/docs/NoticiasExplicativas/SintraCascais.pdf#page=45).

**Changed models**

Counts are geographic High triangles/draws for each level, with
instanced triangles included. The before/after comparison also matched
at every quality and in both elevation modes. A dash indicates a
builder with only near and far tiers.

| Landmark | Near before → after | Middle before → after | Far before → after | Treatment |
| --- | --- | --- | --- | --- |
| Castelo de São Jorge | 6372/4 → 6372/4 | 3382/4 → 3382/4 | 1442/3 → 1442/3 | Cream limestone and dressed lioz. Repositioned outer curtain merlons beside the walk. Includes the mapped town wall lengths. |
| Castelo de Palmela | 5107/4 → 5107/4 | 3263/4 → 3263/4 | 1885/3 → 1885/3 | Warm limestone and breccia-coloured dressings. Moved existing curtain merlons to the outer edge. Keep and tower decks retained. |
| Castelo de Sesimbra | 2748/4 → 2748/4 | 1610/4 → 1610/4 | 972/4 → 972/4 | Arrábida limestone. Moved curtain merlons to the exterior of the crown. Kept the reconstructed enceinte and open walk. |
| Cidadela de Cascais | 14447/6 → 14447/6 | — | 6337/6 → 6337/6 | Cream limestone on the enclosure and the fortified tower. Kept the white trim and inward wall top. |
| Forte de São Julião da Barra | 9601/10 → 9601/10 | — | 4653/9 → 4653/9 | Cream limestone bastions and lioz coping. Kept the rampart walk, outwork, barracks and lighthouse. |
| Farol e Forte do Bugio | 4197/5 → 4197/5 | 2867/5 → 2867/5 | 1571/4 → 1571/4 | Cream limestone annulus and tower, dressed lioz bands. Kept open court and walk behind the low rim. |
| Fortaleza de São Filipe | 3235/4 → 3235/4 | — | 2163/4 → 2163/4 | Setúbal limestone with breccia-coloured dressings. Kept the sloped gate approach and bastion walks. |
| Fortaleza de Santiago | 3656/8 → 3656/8 | — | 2098/8 → 2098/8 | Warm limestone on exposed parts. Preserved limewashed walls, corner sentry boxes and inner court. |
| Forte de São Bruno | 1576/4 → 1576/4 | — | 872/4 → 872/4 | Cream limestone wall faces. Preserved the limewashed parapet, portal trim and open courts. |
| Forte de Santo António da Barra | 4430/10 → 4430/10 | — | 2182/9 → 2182/9 | Cream limestone and dressed lioz. Preserved bastion walks and sentry boxes. |
| Farol do Cabo Raso and Forte de São Brás | 1688/5 → 1688/5 | 1126/5 → 1126/5 | 444/4 → 444/4 | Cream limestone on the São Brás platform. The red lighthouse and white buildings retain their finishes. |
| Portinho da Arrábida and Forte de Santa Maria | 2500/10 → 2500/10 | 724/10 → 724/10 | 520/7 → 520/7 | Arrábida limestone for the surveyed Santa Maria fort deck and dressings. Kept the low white parapet. |
| Ericeira church and cliff ensemble | 4488/5 → 4488/5 | 2908/5 → 2908/5 | 1448/5 → 1448/5 | Warm limestone on the cliff fort and wall. Retained the white church and houses. |
| Mãe d’Água das Amoreiras | 909/3 → 909/3 | — | 479/3 → 479/3 | Cream limestone and lioz for the reservoir and its existing terrace. The Alcântara aqueduct crossing has a separate national model. |
| Santuário da Peninha | 2588/4 → 2588/4 | — | 1296/4 → 1296/4 | Syeno-granitic grey masonry for the revivalist palace and lower hermitage. Preserved white chapel surfaces and the existing castellated deck. |
| Museu Condes de Castro Guimarães | 4931/9 → 4931/9 | 3171/9 → 3171/9 | 1993/9 → 1993/9 | Cream limestone and lioz on the revivalist fortified palace. Retained the upper walk and turret silhouette. |
| Chalet Barros | 8280/4 → 8280/4 | 4816/4 → 4816/4 | 2716/4 → 2716/4 | Cream limestone and lioz on the seafront residence, turrets and crenellated parapets. |

**Checked and retained**

These are the relevant borderline models examined after the registry
screen. Before and after counts match at all listed tiers.

| Landmark | High near · middle · far triangles/draws | Reason |
| --- | --- | --- |
| Farol de Santa Marta | 4979/9 · — · 2647/8 | The fort wall is limewashed with a painted blue coping. The lighthouse is also painted. |
| Farol da Guia | 3899/5 · 1545/5 · 725/4 | Lighthouse and keeper’s quarters. The pale dressings and painted body remain distinct. |
| Farol do Cabo da Roca | 5032/16 · 3136/16 · 1060/13 | Lighthouse, inscription and small visitor safety walls. The walls share the granite memorial batch and are outside the defensive and town wall pass. |
| Quinta da Regaleira | 7312/15 · 2580/13 · 1408/12 | Ornamental garden tower and well, with carved palace and chapel stonework. |
| Convento dos Capuchos | 1803/5 · 1435/5 · 649/5 | Friary with rock and rough masonry. The surveyed parts are convent ranges. |
| Convento da Arrábida | 3002/8 · 1370/7 · 770/5 | White convent ranges and isolated oratories. Santa Maria fort has its own Portinho model. |
| Convento Velho da Arrábida | 1256/9 · 1160/9 · 1016/7 | Upper chapel and monastic ruins. No defensive curtain in the survey. |
| Sé de Setúbal | 2599/5 · 1535/5 · 799/5 | Church façade, tiled doors and bell towers. No defensive wall or adarve in the model. |
| Convento de Jesus de Setúbal | 7159/6 · — · 1871/6 | Manueline church and cloister. Breccia columns and sculptures are architectural dressings. |
| Mosteiro de Odivelas | 16040/5 · 7736/5 · 2844/5 | Gothic monastery, nave and cloister. Dedicated fabric has no defensive wall. |
| Convento do Carmo | 10266/11 · — · 4970/9 | Church ruin, nave arches and pillars. Open roof and dressed stone remain. |
| Santuário do Cabo Espichel | 15716/6 · — · 5832/6 | Pilgrim ranges, chapel and lodge ruin. Limewashed elevations and dressings remain. |
| Casa da Cerca | 1861/4 · — · 769/4 | Manor and garden. The registered model is the house envelope. |
| Miradouro de Santa Luzia | 3350/10 · 2330/10 · 1850/10 | Garden railing and tiled church wall. Keep the scenic blue and white panels. |
| Igreja e Miradouro da Graça | 6560/6 · 3472/6 · 1220/6 | Convent frontage and metal railing at the viewpoint. |
| Miradouro de São Pedro de Alcântara | 3337/10 · 2763/10 · 2279/10 | Landscape terrace, stairs, fountain and iron railing. No defensive enclosure. |
| Vila Sassetti | 3286/4 · 2018/4 · 1094/4 | Lombard revival domestic tower with terracotta banding. No defensive parapet. |
| Palácio Nacional de Mafra | 7236/5 · 3118/5 · 1592/5 | Palace and convent with dressed façades and basilica. No defensive curtain. |
| Museu do Aljube | 2122/4 · 1242/4 · 362/4 | Former prison frontage with dressed openings. The registered envelope has no curtain. |
| Museu Militar de Lisboa | 8158/5 · — · 3876/4 | Museum building with dressed portal. The registry does not include fortress works here. |
| Chalet da Condessa d’Edla | 1333/6 · 765/6 · 321/6 | Alpine chalet with bark trim and tiled gables. |
| Palácio Nacional de Sintra | 5449/8 · 4243/8 · 3406/5 | Palace and paired chimneys. Render and masonry dressings remain. |
| Palácio de Monserrate | 4959/8 · 1718/8 · 1334/7 | Decorative galleries, domes and stone trim. No defensive curtain. |
| Campo Pequeno | 19809/4 · — · 6819/4 | Arena with neo-Mudéjar brick towers. |
| Praça de Toiros Palha Blanco | 9985/4 · 5957/4 · 1925/4 | Arena with ochre render and brick surrounds. |

**Integration and verification**

- Integrate the Lisbon-only coursed-stone.js with materials.js, index.js,
  wave7-geometry.js and w342-hilltowns.js. Anchors, suppressions,
  footprints, heights and tier distances remain as registered.
- New deterministic coverage in w342-r24.test.js compares the 17
  geographic High budgets and repeated mesh digests. It verifies
  material assignment per tier, horizontal mortar beds, shifted
  vertical joints, full mip chains, floodlight composition and shared
  texture release. The Lisbon module passed 388/388 with no skips in
  257.713 s using `node --test --test-concurrency=1 "test/landmarks-lisboa/*.js" client/landmarks/lisboa/wave7-registry.test.mjs`.
- All 17 approach cameras passed pose-check using a separate input and
  output, followed by a read-only check on v10. They use absolute
  altitude, 1.65 m above sampled terrain or the water surface for Bugio.
  Centre rays hit the intended coursed mesh. The São Jorge pose was
  moved away from a mapped tree. Cabo Raso targets the stone platform
  edge and Peninha targets the upper palacete. [Round 24 cameras](../../../tools/qa/cameras/polish-w342-r24.json).
- Visual review of stone at street level, vegetation occlusion and
  production shader timing remain for the architecture capture pass.
  Browser use, a tile rebuild, national tests and performance benchmarks
  were outside this round.

### Round 25

The deterministic audit mounts all 153 Lisbon records at the engine's
projected axes and v10 L0 elevation. It checks every High level and
retains a list of raw wall and ordinary façade candidates independently
of the builder's footing callback. The footing check samples each
4 m terrain cell and diagonal intersection along each fitted span.
Profiles are generated from the existing tiles with
`node test/landmarks-lisboa/w342-r25-terrain.mjs --write`.

The new walls stop at the survey endpoints and use the local grade at
both skins and returns. In Sesimbra, way 139772291 is open. The old
closing chord across its approximately 15 m gap is gone. In São Jorge,
the Arco de São Jorge, lower tower and stone range along the Cerca
Fernandina retain their individual heights from local ground. In
Palmela and Cascais the supported ranges retain their plan and roof
forms. Fort walls keep their walks, low parapets or gates where
appropriate. The Santa Marta museum outline remains an approximate
limit for the inherited platform. The Portinho foundation follows the
bank beneath a closed cap on the original surveyed outline.

The independent façade pass searches actual vertical triangles within
two metres of a surveyed exterior face. It checks nearby upward-facing
decks for physical bearing and keeps raw candidates visible. Models
with confirmed low feet use local terrain profiles on the ground-level
plinths. The corrected cases include Estrela, Bicos, Mártires, Ajuda,
Fronteira and São Domingos. The correction preserves the upper tiers
and works on late frontage segments such as the principal entrances at
the Panteão and Rossio. It also restores a physical base at the ruin in
Sesimbra. Rail bridges, canopies and other deliberate open lower
structures keep their voids.

The CLI reports every edge over 80 m, regardless of aspect. A triangle
is treated as a near-collinear sliver when the ratio of its shortest
altitude to its longest edge is below 0.0001. Six builders had such
triangles. Their coplanar internal diagonals are repaired without
moving surveyed points or adding faces. Narrow bands and other
intentional long elements remain in the audit.

The four raw peak exceptions are attributable to uphill features.
Their registered heights still apply at the local part. The heights in
the following table are metres above the placement anchor.

| Landmark | Registered | Peak | Grade at peak | Rise above local grade |
| --- | ---: | ---: | ---: | ---: |
| Quinta da Regaleira | 50 | 61.87 | 59.79 | 2.08 |
| Estufa Fria | 9 | 19.05 | 10.65 | 8.40 |
| Convento Novo da Arrábida | 8 | 26.45 | 21.51 | 4.94 |
| Portinho da Arrábida | 8 | 27.90 | 20.97 | 6.93 |

The mesh audit and the exception list can be reproduced with
`node test/landmarks-lisboa/w342-r25-audit.mjs`.

**Changed models and High geometry**

The cells give triangles/draws before → after. A dash indicates a
builder with two tiers. Across all 387 High levels, geographic meshes
went from 1,595,301 to 1,583,943 triangles and from 2295 to
2295 draws. Each level stayed within its original count.
There are 10,255 profiled footing segments, including the repeated
independent levels. The deterministic audit measures the full set.

| Landmark | Near before → after | Middle before → after | Far before → after | Treatment |
| --- | --- | --- | --- | --- |
| basilica-da-estrela | 5852/10 → 5804/10 | 2940/9 → 2892/9 | 1524/9 → 1484/9 | Continued the stepped entry and stone plinth to the ground on the exposed south approaches. |
| panteao-nacional | 6944/7 → 6740/7 | 3256/6 → 3052/6 | 1280/5 → 1280/5 | Grounded the surveyed façade plinth and preserved the upper façade. |
| sao-vicente-de-fora | 10539/6 → 10494/6 | — | 4585/6 → 4540/6 | Grounded the abbey plinth and repaired the nearly collinear pitched wing triangulation. |
| convento-do-carmo | 10266/11 → 10226/11 | — | 4970/9 → 4930/9 | Grounded the masonry of the ruined nave where the site slopes below the anchor. |
| casa-dos-bicos | 4731/4 → 4705/4 | 2599/4 → 2573/4 | 721/4 → 663/4 | Extended the marble plinth to the lower street while retaining the masonry bays. |
| conceicao-velha | 1370/5 → 1358/5 | 1066/5 → 1054/5 | 372/5 → 350/5 | Grounded the surveyed façade plinth and preserved the upper façade. |
| basilica-dos-martires | 2398/5 → 2380/5 | — | 522/5 → 484/5 | Grounded the marble lower wall along the sharply sloping side street. |
| teatro-d-maria-ii | 5229/10 → 5195/10 | 2757/10 → 2723/10 | 1253/10 → 1205/10 | Grounded the surveyed façade plinth and preserved the upper façade. |
| palacio-de-sao-bento | 16150/10 → 15994/10 | — | 7190/10 → 7030/10 | Grounded the main palace plinth and replaced the long near-collinear roof diagonal. |
| palacio-da-ajuda | 13760/7 → 13580/7 | — | 5830/7 → 5650/7 | Grounded the palace and the west building plinths. The portico retains its floor and galleries. |
| palacio-fronteira | 7624/6 → 7518/6 | — | 2046/4 → 1940/4 | Grounded the palace and Kings’ Gallery. Preserved the tiled recesses and tank-side openings. |
| estacao-do-rossio | 6916/9 → 6850/9 | 3486/8 → 3420/8 | 1548/7 → 1510/7 | Grounded the surveyed façade plinth and preserved the upper façade. |
| gare-do-oriente | 19916/7 → 19916/7 | — | 12236/7 → 12236/7 | Grounded the surveyed façade plinth and preserved the upper façade. |
| castelo-de-sao-jorge | 6372/4 → 6020/4 | 3382/4 → 3184/4 | 1442/3 → 1408/3 | Fit the four city wall ways and three ramparts to the projected terrain. Placed the Arco de São Jorge and lower defensive towers at their own ground levels. Interpreted the narrow 10 m range as stone with a slope-following crown. Fitted the museum base. |
| centro-cultural-de-belem | 31685/4 → 31329/4 | — | 13717/4 → 13361/4 | Grounded the low exterior walls of the cultural centre and combined co-planar panels. |
| torres-das-amoreiras | 20955/7 → 20939/7 | — | 3097/6 → 3081/6 | Grounded the shopping centre pedestal. Retained the towers on their authored podium. |
| campo-pequeno | 19809/4 → 19805/4 | — | 6819/4 → 6815/4 | Grounded the surveyed façade plinth and preserved the upper façade. |
| estadio-da-luz | 20938/7 → 20658/7 | — | 7906/7 → 7626/7 | Grounded the surveyed façade plinth and preserved the upper façade. |
| convento-dos-capuchos | 1803/5 → 1643/5 | 1435/5 → 1275/5 | 649/5 → 537/5 | Grounded the surveyed façade plinth and preserved the upper façade. |
| palacio-de-queluz | 16235/4 → 16217/4 | — | 6517/4 → 6499/4 | Grounded the surveyed façade plinth and preserved the upper façade. |
| palacio-de-mafra | 7236/5 → 7201/5 | 3118/5 → 3098/5 | 1592/5 → 1558/5 | Grounded the convent plinth. The basilica, pavilion and bell stages remain raised on the palace walls and roofs. |
| cidadela-de-cascais | 14447/6 → 14275/6 | — | 6337/6 → 6165/6 | Grounded the surveyed façade plinth and preserved the upper façade. |
| farol-de-santa-marta | 4979/9 → 4961/9 | — | 2647/8 → 2629/8 | Grounded the base of the modelled white platform. The museum outline remains an approximate limit for the inherited walls, and the blue coping stays in place. |
| forte-de-sao-juliao-da-barra | 9601/10 → 8169/10 | — | 4653/9 → 4069/9 | Grounded the surveyed façade plinth and preserved the upper façade. |
| farol-do-bugio | 4197/5 → 4115/5 | 2867/5 → 2785/5 | 1571/4 → 1489/4 | Clipped the lower exposed course against the island terrain. Kept the annular court, the sea datum and the higher lighthouse. |
| castelo-de-palmela | 5107/4 → 4979/4 | 3263/4 → 3139/4 | 1885/3 → 1767/3 | Grounded the mapped curtains and ramparts without closing the open way. Placed four ranges, the church and three secondary towers at local levels. Removed an internal cap under the rampart coping. |
| fortaleza-de-sao-filipe | 3235/4 → 3005/4 | — | 2163/4 → 1933/4 | Grounded the surveyed façade plinth and preserved the upper façade. |
| santuario-do-cabo-espichel | 15716/6 → 15696/6 | — | 5832/6 → 5812/6 | Grounded the surveyed façade plinth and preserved the upper façade. |
| casa-da-cerca | 1861/4 → 1799/4 | — | 769/4 → 707/4 | Grounded the surveyed façade plinth and preserved the upper façade. |
| palacio-de-seteais | 5119/6 → 5097/6 | 2791/6 → 2769/6 | 1459/6 → 1437/6 | Grounded both detached surveyed wings below the open triumphal arch. |
| estacao-de-santa-apolonia | 9154/5 → 9066/5 | — | 3678/4 → 3590/4 | Grounded the passenger ranges and the silver plinth of the train shed. Repaired coplanar slivers in the long shed roof. |
| museu-nacional-dos-coches | 3733/6 → 3733/6 | — | 1549/6 → 1549/6 | Grounded the exterior annex and repaired opposed gallery roof and soffit diagonals. The gallery keeps its elevated clearance. |
| museu-nacional-de-arte-antiga | 9387/4 → 9013/4 | — | 3271/4 → 2897/4 | Grounded the surveyed façade plinth and preserved the upper façade. |
| lx-factory | 21373/7 → 21365/7 | — | 6233/7 → 6225/7 | Grounded the surveyed façade plinth and preserved the upper façade. |
| pavilhao-de-portugal | 4492/6 → 4478/6 | — | 1896/6 → 1882/6 | Grounded the surveyed façade plinth and preserved the upper façade. |
| pavilhao-do-conhecimento | 1991/5 → 1991/5 | — | 263/5 → 263/5 | Grounded the hall. The elevated volume retains its separate support. |
| altice-arena | 15176/4 → 15176/4 | — | 5054/4 → 5054/4 | Grounded the arena podium and improved the adjacent deck diagonals. |
| igreja-e-miradouro-da-graca | 6560/6 → 6362/6 | 3472/6 → 3330/6 | 1220/6 → 1190/6 | Grounded the surveyed façade plinth and preserved the upper façade. |
| miradouro-de-santa-luzia | 3350/10 → 3336/10 | 2330/10 → 2316/10 | 1850/10 → 1836/10 | Bedded the low masonry of the garden overlook. The independent railing and tiled church remain. |
| igreja-de-sao-domingos | 2052/5 → 1994/5 | — | 1116/5 → 1054/5 | Grounded the exposed pale masonry at the lower end of the church. |
| coliseu-dos-recreios | 7656/8 → 7356/8 | — | 2706/7 → 2406/7 | Grounded the surveyed façade plinth and preserved the upper façade. |
| palacio-foz | 6240/4 → 6228/4 | — | 2208/4 → 2196/4 | Grounded the surveyed façade plinth and preserved the upper façade. |
| mae-de-agua-das-amoreiras | 909/3 → 889/3 | — | 479/3 → 459/3 | Grounded the reservoir west and south plinths below their previous flat plane. Kept the recessed double stair and raised central landing. |
| casino-estoril | 3222/7 → 3222/7 | — | 694/5 → 694/5 | Continued the main hall envelope down the slope. The entrance stairs keep their original upper levels. |
| museu-condes-de-castro-guimaraes | 4931/9 → 4775/9 | 3171/9 → 3015/9 | 1993/9 → 1939/9 | Grounded the surveyed façade plinth and preserved the upper façade. |
| ericeira-igreja-e-arriba | 4488/5 → 4472/5 | 2908/5 → 2892/5 | 1448/5 → 1432/5 | Grounded the seaward fort plinth and the separate retaining wall below the church. Kept the fixed coping above the footing. |
| praca-do-bocage | 2608/12 → 2599/12 | — | 1438/12 → 1429/12 | Grounded the surveyed façade plinth and preserved the upper façade. |
| fortaleza-de-santiago | 3656/8 → 3609/8 | — | 2098/8 → 2051/8 | Grounded the bottom of the fort skin, sea-wall turrets and bastion in front of the rising town grades. |
| fundacao-champalimaud | 7691/5 → 7643/5 | — | 2843/5 → 2795/5 | Grounded the surveyed façade plinth and preserved the upper façade. |
| palacio-marques-de-pombal-oeiras | 4933/4 → 4927/4 | — | 2053/4 → 2047/4 | Grounded the surveyed façade plinth and preserved the upper façade. |
| forte-de-sao-bruno | 1576/4 → 1576/4 | — | 872/4 → 872/4 | Sampled the rampart plinth on the bastions and court. The approach opening remains open. |
| castelo-de-sesimbra | 2748/4 → 2748/4 | 1610/4 → 1610/4 | 972/4 → 972/4 | Removed a false 15.0 m closing chord on open way 139772291. Grounded the walls and reset the hillside houses and western ruin at their local elevations. |
| museu-nacional-do-azulejo | 6422/4 → 6350/4 | — | 2524/4 → 2452/4 | Grounded the surveyed façade plinth and preserved the upper façade. |
| forte-de-santo-antonio-da-barra | 4430/10 → 4374/10 | — | 2182/9 → 2126/9 | Replaced the single base per face with matched terrain profiles on both sides and the returns. Retained the sentry boxes and deck. |
| portinho-da-arrabida | 2500/10 → 2489/10 | 724/10 → 713/10 | 520/7 → 509/7 | Grounded the footing on the upper fort terrace. Rebuilt the platform cap on its exact outline so partially buried sections retain a closed deck. |

São Jorge's corrected gate is `-19072287`, the low defensive tower is
`591833135`, and the shallow masonry range beside the Cerca Fernandina
is `-19072295`. The latter keeps its 10 m nominal height along the
steep envelope and has a stone crown. The museum plinth
`168984058` also follows the terrain. The Palmela houses are
`1098963326`, `1098963327`, `1098963366` and `1098963369`. Cascais
includes the seaward ranges `723921540`, `556173664`, `556173661`,
`556173659` and `556173695`. The corrected defensive run keeps the
corridor up to the doorway rather than stretching the old height into
the hillside.

**Approach checks**

[All 55 cameras](../../../tools/qa/cameras/polish-w342-r25.json)
passed both `pose-check --fix --out` with separate paths and the
read-only check. The first intersection with each landmark’s near mesh is 15.017 to
28.421 m from its camera in three-dimensional distance. The castle
views pass after the house and gate elevations were corrected.
Altitude is absolute. Most views sit near the ground while some rise
above street obstacles and narrow courtyards. The Bugio view is 1.65 m above sea level.

**Long edges and candidate review**

In the original High audit, eleven near-level slivers were present across
the six coplanar repairs. The final scan counts every triangle over 80 m
and finds no remaining near-collinear slivers. The following counts are
near / middle / far, including accepted intentional long geometry.

| Landmark | All triangles with an edge over 80 m | Surfaces |
| --- | --- | --- |
| sao-vicente-de-fora | 34 / — / 34 | Monastery roof planes and masonry bands |
| palacio-de-sao-bento | 36 / — / 36 | Palace roof and horizontal courses |
| palacio-da-ajuda | 22 / — / 22 | Roof runs and broad palace faces |
| gulbenkian | 27 / — / 27 | Low roofs and soffits |
| gare-do-oriente | 394 / — / 394 | Platform slabs, soffits and longitudinal beams |
| centro-cultural-de-belem | 30 / — / 30 | Terraces and large rectangular volumes |
| torres-das-amoreiras | 40 / — / 40 | Shopping centre podium and roof slabs |
| estadio-da-luz | 94 / — / 94 | Concourse, stadium envelope and roof strips |
| estadio-jose-alvalade | 118 / — / 118 | Stadium courses and roof envelope |
| palacio-de-mafra | 78 / 50 / 50 | Main convent decks and palace façade spans |
| cidadela-de-cascais | 59 / — / 59 | Ranges and long roof runs |
| forte-de-sao-juliao-da-barra | 10 / — / 10 | Bastion and outwork deck faces |
| fortaleza-de-sao-filipe | 9 / — / 9 | Fort terrace and defensive wall panels |
| santuario-do-cabo-espichel | 32 / — / 32 | Pilgrim ranges and roofs |
| mercado-do-livramento | 11 / — / 11 | Market roof wings |
| mercado-da-ribeira | 8 / — / 8 | Market hall roof and envelope faces |
| estacao-do-cais-do-sodre | 2 / — / 2 | Long passenger building panels |
| estacao-de-santa-apolonia | 94 / — / 94 | Station shed, long façade bands and plinth cap |
| museu-nacional-dos-coches | 30 / — / 22 | Elevated gallery roof and soffit |
| lx-factory | 31 / — / 31 | Warehouse courses and roofs |
| oceanario-de-lisboa | 52 / — / 36 | Decks and tank enclosure bands |
| pavilhao-de-portugal | 7 / — / 7 | Span of the canopy and the hall roof |
| pavilhao-do-conhecimento | 2 / — / 2 | Roof over the large exhibition hall |
| altice-arena | 53 / — / 53 | Podium and stadium roof skin |
| igreja-e-miradouro-da-graca | 6 / 6 / 6 | Convent roof and long range wall |
| miradouro-de-sao-pedro-de-alcantara | 31 / 31 / 31 | Paved platform and its retaining surfaces |
| coliseu-dos-recreios | 2 / — / 2 | Large auditorium shell |
| tecnico-pavilhao-central | 2 / — / 2 | Long institutional roof |
| casino-estoril | 112 / — / 112 | Large building envelope and façade courses |
| boca-do-inferno | 2 / 2 / 2 | Rock apron and cliff volumes |
| cordoaria-nacional | 194 / — / 194 | Ropeworks roof runs and long eave courses |
| fundacao-champalimaud | 22 / — / 22 | Large waterfront halls and broad roof panels |
| pavilhao-carlos-lopes | 56 / — / 56 | Main hall and roof faces |
| aquario-vasco-da-gama | 2 / — / 2 | Main roof panel |
| museu-do-oriente | 8 / — / 8 | Warehouse wall and roof spans |
| biblioteca-nacional-de-portugal | 2 / — / 2 | Library block roof |
| gare-maritima-de-alcantara | 27 / — / 23 | Promenade and terminal roof faces |
| palacio-das-necessidades | 12 / 12 / 12 | Main court roofs and range walls |
| mosteiro-de-odivelas | 29 / 29 / 21 | Long monastery roof planes |
| museu-nacional-de-historia-natural-e-da-ciencia | 21 / 21 / 13 | Museum courtyard range roofs |
| gare-maritima-da-rocha-do-conde-de-obidos | 4 / 4 / 4 | Terminal shell and deck |
| torre-sao-rafael | 4 / 4 / 4 | Residential podium and tower sides |
| torre-sao-gabriel | 4 / 4 / 4 | Residential podium and tower sides |
| arquivo-nacional-da-torre-do-tombo | 10 / 10 / 10 | Long raised wings and underside |
| casino-lisboa | 7 / 7 / 7 | Hall and entrance roof planes |
| torre-da-galp | 72 / 56 / 48 | Tall industrial shell and bands |
| atrium-saldanha | 2 / 2 / 2 | Long glass and podium planes |

All 10,255 fitted structural span records meet the threshold at exact
terrain crossings. The wall scan retains explicit source/ring/edge
exceptions for arch heads, buried courses and overlapping returns.
There are no unreviewed defensive-wall flags. The supplementary near
façade screen inspected 7,711 surveyed edges with mesh matches and
recorded 1,134 raised candidates. A nearby deck supports some or all
samples on 692 edges. Of the 514 edges with at least one unsupported
sample, 28 had at least three raised samples near the nominal datum.
The screen reports these matches by source and edge. It cannot certify
contact throughout an envelope or resolve all overlaps from geometry
alone. The remaining near-datum candidates warrant visual inspection.

| Landmark | Candidates | Relevant model structure |
| --- | ---: | --- |
| gare-do-oriente | 6 | Open railway viaduct, deck and discrete columns |
| torres-das-amoreiras | 8 | Tower survey boundaries overlap the supporting mall podium |
| estadio-da-luz | 6 | Inner bowl and pitch, with two survey boundaries matching the same returns |
| pavilhao-de-portugal | 7 | Open lower canopy, deck and piers |
| fundacao-champalimaud | 1 | Lower block overlaps the auditorium envelope |


The generator uses the existing L0 tiles and original OSM sources.
The compiled profiles, cadastral assignments and builder changes
are local to Lisbon. Anchor locations, rotation, model keys and
distance thresholds have been retained. No browser, tile rebuild,
national suite or performance benchmark ran for this pass.

The Lisbon tests passed 395 distinct cases with no skipped cases. The module
was run one file at a time after the restart. The Round 5 footing checks
were rerun after adjusting their geographic tolerance to the new surveyed
foundations. After fitting the Santa Apolónia train shed plinth, the Round 10
and Round 25 test files were repeated. The entire registry audit then
reported zero slivers, zero failing fitted spans and zero unreviewed
defensive wall candidates. Capture review remains pending.

### Round 26

**Fort capture follow-up**

The [architect’s Round 24 follow-up](../../../briefs/followup-W342.md)
reports a white São Julião frame and a sea-only Santo António frame.
Using each original absolute pose, projected v10 L0 elevation and
front-face ray intersections, São Julião hits the sandstone curtain at
28.875 m and Santo António at 18.620 m. At each pose six of nine rays
hit front-facing masonry. The eye is 1.650 m above the local ground and
the v10 collider reports no obstruction. The Round 24 geometry can be
rebuilt from the repository parent’s `structures.js` and
`w342-barra.js` with the surveyed parts, geographic elevation and High
detail. This reproduces the Round 24 counts (9,601/10 and 4,430/10,
triangles/draws) and the same centre distances. The original image
failure cannot be reproduced from geometry or collision at the recorded
poses. Rasterization, exposure and the actual camera state of the
reported capture remain unverified.

A distinct issue affects the later Round 25 Santo António pose. Its
local eye (-22.279, -0.254, -5.633) lies within the occupied footprint
and elevation range of barrack 475078315, despite passing the baked
tile collision test. Its first intersection at 15.434 m is the back
of the recessed opening on edge 5. The first visible front face is the
confined inner curtain at 25.794 m. The ninth entry in the new camera
file restores the safe Round 24 position for capture. Its eye is
outside both barracks and its first impact is the inner curtain.
The fort geometry and the two earlier camera files retain their
existing contents.

**Review of the 28 near-datum candidates**

| Site | Round 25 candidates | Decision |
| --- | ---: | --- |
| Gare do Oriente | 6 | Main station ring -18097447, edges 54, 73, 75, 94, 96 and 115. The sampled boundary crosses the deliberately open viaduct. The 38 deck columns already begin within 0.849 m of the terrain on the low side. Grounding the deck continuously would close the documented platform opening. |
| Torres das Amoreiras | 8 | All three flagged edges on tower 96502775 and three of the five on tower 96502765 sit above the enclosed mall podium. Tower 96502765 edge 0 and the outside portion of edge 1 run beyond the podium with ground down to -6.66 m. Clip the lower façade to the exposed segments and extend those concrete plinths to the sampled terrain. The upper towers stay fixed. |
| Estádio da Luz | 6 | The stadium ring -9143921 and canopy ring -16349886 repeat pitch-side edges 17–19. At those edges the seating bowl rests above the lowered terrain beside the surveyed pitch, outside the turf rectangle. The last riser follows local grade around the bowl, with the original upper line and pitch held fixed. |
| Pavilhão de Portugal | 7 | The raised canopy, piers and portico produce boundary overlaps. The open space is intentional. Twelve of 27 load-bearing columns nevertheless had feet more than 2 m above local ground. Extended the piers and glazed tile base returns to the terrain while retaining the free opening and carrying planes. |
| Fundação Champalimaud | 1 | Edge 10 on lower block 970219547 overlaps the auditorium. The model omits the redundant lower footprint and the audit matches an adjacent occupied façade along that edge. No added basement. |

The updated deterministic scanner reports seven nominal candidates, all
in the two documented overlap/open-deck cases above. The review fits
the confirmed supports using the same v10-derived height profiles as
Round 25. Portugal’s 35 separate box components include eight tile
facings on the 27 supports. At their tested corners the feet now sit
0.160–1.638 m below terrain and their soffits remain at 7.90 or 10.20 m.
The full wall audit samples 10,577 emitted spans and passes across
the 153-record registry. Near/far triangles and draws are
20,939/7 → 20,859/7 and 3,081/6 → 3,001/6 at Amoreiras;
20,658/7 → 20,560/7 and 7,626/7 → 7,528/7 at Luz;
4,478/6 and 1,882/6 unchanged at Pavilhão de Portugal.

**Selection and architecture**

Run `node test/landmarks-lisboa/w342-r26-scan.mjs` to enumerate the
registry. The scan counts High near triangles including each instance
and divides by the registered footprint bounding rectangle in square
metres. A scattered site or long transport footprint therefore scores
low even when each part has appropriate detail. Material count means
distinct active material keys. The untextured percentage is the share
of near triangles using materials without a colour map. Headless stubs
preserve the distinction for procedural and canvas-backed maps.
The initial rank sorts by geometry density, then material count, then
the untextured fraction and ID. From that ranking, the eight selected
buildings had actionable documented gaps in roofs, portals, glazing,
structural details or material. Recently surveyed ramparts, cliff
ensembles, moving transport and structures with deliberately extensive
open plans were set aside. The adjacent Praça do Bocage, Gulbenkian,
Champalimaud and Mãe d’Água already express their main composition.
The archive’s sculptural crest and the pavilion’s panoramic slit
offered clearer gaps to address.

| Density rank | Site | Before tri/m² | Before materials | Near untextured before → after | High before → after, each tier triangles/draws | Specific changes and references |
| ---: | --- | ---: | ---: | ---: | --- | --- |
| 1 | Convento Velho da Arrábida | 0.031 | 4 | 88.9% → 9.4% | 1,256/9 · 1,160/9 · 1,016/7 → 1,280/6 · 1,184/6 · 1,040/4 | Limewash grain, recessed chapel arches and doors, and adjoining ring courses on the rounded Passion oratory roofs. The known ruin retains its low broken cap. [Heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74296), [RTP survey](https://arquivos.rtp.pt/conteudos/arrabida-e-o-seu-convento/) |
| 2 | Convento Novo da Arrábida | 0.034 | 4 | 53.0% → 36.2% | 3,002/8 · 1,370/7 · 770/5 → 3,048/8 · 1,416/7 · 816/5 | Deep whitewashed church entry with stone threshold and the existing niche and bell group. The adjacent beehive-like kitchen roof and cells retain their distinct proportions. [Heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74296), [RTP survey](https://arquivos.rtp.pt/conteudos/arrabida-e-o-seu-convento/) |
| 7 | Museu Nacional dos Coches | 0.087 | 3 | 17.3% → 8.8% | 3,733/6 · 1,549/6 → 3,223/6 · 1,039/6 | Mineral grain on the suspended white concrete boxes and deep continuous perimeter joints above the existing structural bearings and recessed glass. The seams replace overlapping bands. The large soffits and the undercroft remain open as authored. [Museum](https://www.mncoches.gov.pt/), [Architects’ account and plans](https://www.archdaily.com/637271/museu-dos-coches-paulo-mendes-da-rocha-mmbb-arquitetos-bak-gordon-arquitectos) |
| 14 | Pavilhão Carlos Lopes | 0.162 | 4 | 4.5% → 5.9% | 1,327/6 · 955/6 → 1,415/6 · 1,043/6 | Two tiled end pavilions rise behind the park frontage with narrow recessed windows. The central pediment, columns and four blue and white tile panels retain their places. [Museum inventory](https://raiz.museusemonumentos.pt/DetalhesObra/Index/236921?tipo=OBJ), [Elevation and history](https://repositorio.ulisboa.pt/bitstream/10451/41703/1/2019_RevistaRossio_8PavCarlosLopes1.pdf#page=8) |
| 15 | Casino Estoril | 0.164 | 3 | 100.0% → 93.8% | 3,222/7 · 694/5 → 3,246/7 · 718/5 | Recessed and metal-lined full-width upper glazed screen under a continuous canopy, with white mineral grain on the walls. The garden entrance retains the glazed revolving door and the dark canopy has no lettering. [Renovation contractor](https://engenharia.mota-engil.pt/projetos/casino-de-estoril), [Owner’s photographic record, p. 31](https://www.estoril-solsgps.com/wp-content/uploads/2021/08/ESTORILSOL_RELATORIOCONTAS_2020-extracompactado.pdf#page=31) |
| 19 | Casa das Histórias Paula Rego | 0.225 | 3 | 20.5% → 20.5% | 682/6 · 190/6 → 682/6 · 202/6 | A deep, framed entrance cut into the surveyed pigmented concrete wall between the two truncated pyramids. The threshold and reveals join the recess and the two hollow light wells remain legible above the gallery roofs. [Souto de Moura’s project](https://www.archdaily.com/103106/casa-das-historias-paula-rego-eduardo-souto-de-moura) |
| 22 | Arquivo Nacional da Torre do Tombo | 0.268 | 3 | 20.4% → 20.0% | 3,479/3 · 1,967/3 · 1,455/3 → 3,587/3 · 2,063/3 · 1,543/3 | A recessed public opening under the closed storage wings and eight individual limestone guardian silhouettes with stepped shoulders on the roof. The sculptural forms are simplified at every visual tier. [National archive](https://antt.dglab.gov.pt/exposicoes-virtuais-2/o-edificio-da-torre-do-tombo-ja-tem-20-anos-2/), [Heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=15326946) |
| 27 | Pavilhão do Conhecimento | 0.321 | 3 | 12.6% → 10.1% | 1,991/5 · 263/5 → 2,019/5 · 291/5 | A true recessed horizontal window with concrete heads and jambs, the retreated mullions and mineral grain on the white cast concrete. The large open underside and upper projecting mass remain visible. [Architect interview and facade](https://repositorio.iscte-iul.pt/server/api/core/bitstreams/ab7d1b73-29c2-49ae-982e-5791199abdf3/content#page=165), [Architectural study](https://scielo.pt/scielo.php?pid=S2182-30302021000400085&script=sci_arttext) |

All tiers retain their previous draw cap and remain below the
25 percent triangle limit. The largest increase is 10.65 percent
on the distant Pavilhão do Conhecimento tier. The Round 25 historical
cost table is unchanged. The shared regression check switches only
these eight model IDs to the Round 26 limits, keeping the height,
terrain, wall and sliver checks in place. OSM positions and source
rings still drive the models.

**Approaches and validation**

[Round 26 cameras](../../../tools/qa/cameras/polish-w342-r26.json):
eight new approaches with absolute altitude and a ninth diagnostic for
Santo António. The centre rays of the approaches hit the first visible
front faces between 22.845 and 36.343 m. No closer back face or terrain
intersection was accepted. The diagnostic impact is at 18.620 m.
`pose-check --fix --out` and the read-only validation both give zero
flags and zero sent-back poses. The deterministic choice of approach is
available through `node test/landmarks-lisboa/w342-r26-approaches.mjs`.
The camera audit does not render vegetation, lighting or post-processing.

All 401 distinct Lisbon tests passed with no skips, using one file at
a time. The Round 26 file was repeated after the diagnostic camera was
added. Round 24 coverage remained at 19/19 and Round 25 at 7/7.
Only Lisbon module tests ran. The generated height profile can be
reproduced with `node test/landmarks-lisboa/w342-r25-terrain.mjs --write`
against the existing L0 tiles. Capture and runtime timing remain with
the architecture review.

### Round 27

**Second architectural polish pass**

Reused the Round 26 High-density scan before and after the edits.
The eight previously polished Round 26 sites are excluded. The next
eligible candidates retain the original density order. Portinho, the
castle and fort ensembles including the Cidadela, and the cliff
landscapes rank low in part because their extended surveyed footprints
include open ground. They retain their recent geometry and masonry
work. Oriente, Glória, Lavra and the Telecabine are transport
ensembles. Regaleira and Cabo da Roca already have dedicated
multi-part architectural treatments. Prazeres and the São Pedro
miradouro retain their recent landscape and monument rebuilds. This
pass addresses the concrete architectural features documented below.

| Density rank before → after | Site | High near tri/m² | Material keys | Near triangles without a colour map | High triangles/draws by tier before → after | Work and references |
| ---: | --- | ---: | ---: | ---: | --- | --- |
| 12 → 12 | Palácio Nacional de Mafra | 0.155 → 0.155 | 4 | 17.7% → 17.6% | 7201/5 · 3098/5 · 1558/5 → 7187/5 · 3147/5 · 1558/5 | Buff palace fields contrast with pale stone dressings. The plaza wings have a recessed horizontal stone course between the window registers. The tighter dome sampling preserves the profile and pays for the wing detail. [Heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69940), [façade photograph](https://www.lneg.pt/wp-content/uploads/2026/05/20260519_Acao-Formacao-FEEnERT_LNEG_Aljustrel_JC.pdf#page=30) |
| 13 → 13 | Praça do Bocage and São Julião | 0.156 → 0.159 | 4 | 33.1% → 32.4% | 2599/12 · 1429/12 → 2655/12 · 1437/12 | The Manueline entrance and lateral door are now flanked by limestone panels with inset reveals and continuous plinths. The cross, curved pediment and bell tower retain their silhouette. [Heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70219), [municipal photograph](https://www.mun-setubal.pt/wp-content/uploads/2021/04/GUIA-DE-TURISMO-ACESSIVEL.pdf#page=44) |
| 16 → 17 | Fundação Champalimaud | 0.188 → 0.190 | 4 | 45.2% → 23.0% | 7643/5 · 2795/5 → 7739/5 · 2827/5 | Honed limestone now reads across the pale walls. The circular auditorium window has a deeper opening with a stepped stone rim, splay and glass at the back. [Open House Lisboa](https://www.trienaldelisboa.com/ohl/en/espaco/fundacao-champalimaud/), [architectural survey](https://www.usmodernist.org/AJ/A-2011-04.pdf#page=96) |
| 20 → 20 | Gulbenkian | 0.236 → 0.240 | 4 | 24.6% → 24.1% | 12730/4 · 4246/4 → 12962/4 · 4478/4 | A three-section soffit follows the eased slope of the CAM timber engawa, returns into both ends and meets the recessed glazing. Its leading edge remains inside the survey. [CAM building and garden](https://gulbenkian.pt/cam/en/building-and-garden/) |
| 25 → 25 | Pavilhão de Portugal | 0.297 → 0.298 | 4 | 53.9% → 53.9% | 4478/6 · 1882/6 → 4492/6 · 1896/6 | Deeper vertical openings sit beneath a shadow joint on the tiled façade. The tile tint shifts toward the project's green ceramic. The hanging concrete roof and open forecourt retain the Round 26 supports. [Visit Portugal](https://www.visitportugal.com/pt-pt/content/pavilhao-de-portugal), [tile supplier](https://www.viuvalamego.com/pt/projetos/pavilhao-portugal/308/), [architectural study](https://repositorio.unb.br/bitstream/10482/1800/1/2007_CarlosFelipeADantas_atecap2.pdf#page=36) |
| 28 → 29 | Mãe d’Água das Amoreiras | 0.350 → 0.358 | 3 | 14.2% → 13.9% | 889/3 · 459/3 → 909/3 · 479/3 | The stone portal is flanked by dressed bands. A continuous recessed cornice frames the projection above the two existing parallel stair flights. [EPAL archive](https://www.epal.pt/X-arqWeb/Result.aspx?id=104228&type=PCD), [building description](https://www.e-cultura.pt/patrimonio_item/7056) |
| 31 → 31 | Igreja de São Domingos | 0.374 → 0.368 | 4 | 46.3% → 45.8% | 1994/5 · 1054/5 → 1964/5 · 1108/5 | Paired relief escutcheons fill the recessed Baroque tympanum between the raking stone courses. Pale plaster and the entry and upper light remain. [Lisbon Municipal Archive study and elevation](https://cadernosarquivo.cm-lisboa.pt/index.php/am/article/download/354/308/368#page=8) |
| 32 → 35 | Estádio José Alvalade | 0.391 → 0.409 | 4 | 56.0% → 57.9% | 17760/8 · 7124/7 → 18576/8 · 7940/7 | Dark recessed joints give depth and a regular rhythm to the outer green cladding, centred on the openings. The yellow roof supports, canopy and terrace remain within their existing outline. [University of Porto exterior photograph](https://repositorio-aberto.up.pt/server/api/core/bitstreams/a935f032-05de-4007-ae5d-31d69445a440/content#page=17) |

All draw counts remained flat. The largest triangle increase was
11.45 percent on distant Alvalade. The estimated building heights,
survey rings, geographical anchors and LOD switches remain as
registered. The old Round 25 budgets remain historical. Only the eight
IDs above use their own Round 27 pre-polish caps in the reusable audit,
which still checks the same footing, wall, height and sliver rules.

**Tail of the regional scan**

| High near measure across 153 records | Before | After |
| --- | ---: | ---: |
| Mean density of the lowest 30 ranks | 0.186292 | 0.186910 |
| Density at rank 15 | 0.172375 | 0.172375 |
| Records below 0.35 triangles/m² | 27 | 27 |
| Mean density of the same eight polished records | 0.268441 | 0.272301 |
| Mean untextured share of the same eight records | 36.37% | 33.59% |

The lowest 30 gained 0.33 percent on the density measure. Three
polished landmarks moved out of their original rank without crossing
the 0.35 threshold. Mafra and São Domingos replace redundant geometry
or move detail into deeper features, so their near densities fell
slightly. The scanner measures triangle and map allocation over the
registered bounding rectangle. It cannot score visual fidelity in the
renderer. `node test/landmarks-lisboa/w342-r26-scan.mjs` reproduces the
current ranking.

**Approaches and validation**

All eight approaches use absolute altitude and target the worked
facade, material and local feature. The centre ray must reach the
first visible front face 15–40 m from the camera, near its registered
target, without a nearer back face or terrain intersection.
The separate `pose-check --fix --out` pass and the read-only run
returned zero flags and zero adjustments. The eight measured centre-ray
hits range from 22.858 to 38.488 m. Capture review remains
necessary for vegetation, shadowing and the rendered finish.
[Round 27 cameras](../../../tools/qa/cameras/polish-w342-r27.json).

The geometry, survey, budget, camera and terrain tests for the changed
Lisbon models ran one file at a time. All 86 distinct cases passed with
no skips. Round 25 covered the complete 153-site registry. No browser, tile rebuild,
national suite or performance benchmark ran.

### Round 28

**Third architectural polish pass**

Used the Round 26 scanner against the current 153-record registry before
and after the edits. Rounds 26 and 27 are excluded, along with sites with
earlier architectural polish or dedicated heritage treatments. The Round
12 to 16 new-site models remained eligible unless a later round had
already refined them. Round 25 footing changes alone did not disqualify a
site. Portinho, Regaleira and the Cabo da Roca have separate treatments
and extensive associated terrain. The Sintra palace also has a dedicated
Wave 241 heritage treatment. The Monsanto restaurant is less suited to
the pedestrian street priority than the next low-density untreated
frontage at Saldanha. Capitólio and Fábrica das Palavras were already
refined in Round 23.

| Density rank before → after | Site | High near tri/m² | Material keys | High triangles/draws by tier before → after | Exterior treatment and evidence |
| ---: | --- | ---: | ---: | --- | --- |
| 41 → 41 | Palácio das Necessidades | 0.470 → 0.483 | 4 | 8195/5 · 4195/5 · 1677/5 → 8433/5 · 4403/5 · 1865/5 | Mineral lime grain on the pink render, a deeper stone arch, a terraced pórtico with a low balustrade and a continuous profiled cornice on the Largo front. The rail sits on the existing roof deck and within the survey. [Municipal inventory](https://hemerotecadigital.cm-lisboa.pt/Periodicos/InventariodeLisboa/Fasc03/Fasc03_master/InventariodeLisboa_Fasc03.pdf#page=30), [historical view](https://commons.wikimedia.org/wiki/File%3AFa%C3%A7ade_of_the_Palace_of_Necessidades_and_its_portico_%28c._1850-1854%29.png) |
| 44 → 44 | Mosteiro de Odivelas | 0.584 → 0.586 | 4 | 16040/5 · 7736/5 · 2844/5 → 16100/5 · 7844/5 · 2884/5 | A pointed stone doorway interrupts the south range arcade, with a deeper reveal and stone band above. A matching course finishes the raised nave. Mineral limewash distinguishes the white rendered ranges from the lioz surrounds. The pointed doorway is a simplified interpretation of the surviving medieval work. [Heritage inventory and photographs](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70250) |
| 45 → 45 | Museu Nacional de História Natural e da Ciência | 0.590 → 0.597 | 4 | 5024/4 · 2360/4 · 628/4 → 5088/4 · 2424/4 · 692/4 | A deeper pair of public access bays and stepped limestone bands define the base and head of the central stone front. Warm plaster grain separates the façade fields from dressed surrounds. The open courts and tiled wings keep their original silhouettes. [Former Polytechnic School inventory and photographs](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=155704) |
| 55 → 63 | Planetário de Marinha | 0.734 → 0.855 | 4 | 1450/4 · 702/4 · 534/4 → 1690/4 · 790/4 · 606/4 | Paired recessed door lights and concrete transoms distinguish the entrance. A deep horizontal line wraps the podium below the domed volume. The dome retains its peak and has an inset lower rim. [Navy archive photographs and design history](https://www.marinha.pt/conteudos_externos/Revista_Armada/PDF/2025/RA_608.pdf#page=17), [Open House Lisboa](https://www.trienaldelisboa.com/ohl/espaco/planetario-de-marinha/) |
| 68 → 72 | Casino Lisboa | 0.961 → 1.015 | 4 | 5913/4 · 3281/4 · 1041/4 → 6249/4 · 3617/4 · 1185/4 | The curved former Expo pavilion frontage has recessed curtain glazing, a divided canopy edge and a continuous recessed metal header above the existing regular letter cells. The exposed vertical planes retain their metal and glass palette. [Conversion contractor](https://engenharia.mota-engil.pt/projetos/casino-de-lisboa), [designer project photos](https://omf.pt/portfolio/casino-lisboa/) |
| 72 → 73 | Palácio do Grilo | 0.996 → 1.028 | 4 | 3434/4 · 1866/4 · 710/4 → 3546/4 · 1978/4 · 822/4 | Recut lioz base beneath the old carriage doors, deeper arched returns, balcony lintels picked out in pale stone and a recessed cornice below the hipped roof. Straw lime render sets off the dressed ground floor. [Palace exterior photographic inventory](https://palaciogrilo.com/livre?cap=fotografias), [heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69969) |
| 73 → 78 | Gare Marítima da Rocha do Conde de Óbidos | 0.999 → 1.052 | 4 | 3703/4 · 2239/4 · 1207/4 → 3901/4 · 2413/4 · 1361/4 | The north vestibule has paired glazed fields flanking a stone-coloured pier, a recessed continuous deck edge and a round porthole. The quay strip has deeper glazing. The camera approaches from the landward side. The curved mass and barrel maintain the surveyed 20.16 m peak. [Heritage inventory and north elevation photographs](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=330140), [Port of Lisbon](https://www.portodelisboa.pt/web/guest/gare-maritima-da-rocha-conde-de-obidos) |
| 100 → 102 | Atrium Saldanha | 1.591 → 1.653 | 4 | 13242/4 · 6410/4 · 2258/4 → 13754/4 · 6858/4 · 2578/4 | The curved public base has two recessed glass registers between pale stone piers and a continuous metal transom. A capped groove separates the base and office façades. Mineral grain on the pale fields evokes the white Estremoz marble. The glazed roof and registered height stay intact. [ASSIMAGRA case study and exterior photograph](https://assimagra.pt/wp-content/uploads/CASE_STUDIES_INTERSTONE-17-18_PT.pdf#page=22) |

Per-tier draw counts are flat. The largest triangle increase is 16.55%
for the Planetário near tier. Registered placements, OSM rings, height
and tier distances are preserved. The reusable Round 25 audit changes
only the budget lookup for these eight IDs. It retains the full footing,
wall, height and sliver checks.

| High near scan metric | Before | After |
| --- | ---: | ---: |
| Mean density of the lowest 30 ranks | 0.186910 | 0.186910 |
| Mean density of the lowest 60 ranks | 0.380582 | 0.382754 |
| Mean density of the eight selected models | 0.865381 | 0.908726 |
| Mean untextured share of the eight selected models | 66.37% | 44.40% |

Density divides High triangles by the registered footprint bounding
rectangle. It does not measure rendered fidelity. The bottom 30 did not
change because this round excluded sites with earlier polish and
prioritised urban approaches. Run
`node test/landmarks-lisboa/w342-r26-scan.mjs` to reproduce the ranking.

**Approaches and validation**

[Round 28 cameras](../../../tools/qa/cameras/polish-w342-r28.json) use
absolute altitude. The first front-facing rays hit the treated features
between 15.211 m and 37.638 m. The 3×3 centre grid hits the landmark on
seven to nine rays per camera. No ray in those grids intersects
neighbouring building colliders before the landmark. Five views are
elevated 5 to 24 m above terrain to clear obstructions or read the upper
façade. This is a geometric framing check. It cannot determine
vegetation or the rendered composition at the edge of the capture.
Read-only and `--fix --out` pose checks passed without changes.
The deterministic approach search is
`node test/landmarks-lisboa/w342-r28-approaches.mjs`.

The changed Lisbon scope passed 49 distinct tests, with no skips,
executed one file at a time. Round 12 covered the surveyed geometry,
open courts and registered heights, Round 25 checked the complete
registry, and Rounds 26–28 checked the polish regressions and approaches.
No tile, browser, commit, national-suite or benchmark run. Renderer
capture and performance review remain with the architect.

### Round 29

**Fourth architectural polish pass**

Selected the next eight untreated public-facing models in the Round 28
density ranking. The R12 to R15 first builds established their OSM
plans and elevations. They had no separate architectural polish pass.
Previously treated landmarks including the Round 23 group and the
Round 26 to 28 batches were excluded. Monsanto (rank 99) retains its previous model. The best park approach still put real tree triangles in front of three sightlines, so the next street-visible candidate, Infinity, takes its place. The VTS camera uses an unobstructed view from above the estuary.

| Density rank | Site | Registered m | OSM IDs | High triangles/draws before → after | Treatment and evidence |
| ---: | --- | ---: | --- | --- | --- |
| 118 → 119 | Teatro da Trindade | 18 | 96592820 | 3399/4 · 2051/4 · 911/4 → 3549/4 · 2201/4 · 1061/4 | Recut lioz courses accent the layered render and balcony registers on the Largo front. The tall arched entrances have deeper jambs. Mineral grain distinguishes the pink render, with the original curved crest and tiled wings preserved. [Heritage photographs](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=3754729), [Municipal façade archive](https://arquivomunicipal3.cm-lisboa.pt/X-arqWEB/Result.aspx?id=59827&type=PCD) |
| 120 → 121 | Torre VTS de Algés | 38 | 98742837 | 702/4 · 682/4 · 322/3 → 722/4 · 702/4 · 342/3 | A narrow blue observation level sill, differentiated metal bands and two-stage roof rim bring out the cabinet at the top of the inclined concrete shaft. The distant level uses its existing material batches. [A2P engineering project](https://www.a2p.pt/projeto/torre-vts-do-porto-de-lisboa/), [Visit Portugal](https://www.visitportugal.com/pt-pt/content/torre-de-controlo-do-tr%C3%A1fego-mar%C3%ADtimo) |
| 121 → 122 | Monumental | 48.4 | 96884728 | 11762/4 · 4694/4 · 922/4 → 11916/4 · 4848/4 · 1076/4 | The commercial base has a recessed dark transom under the curved curtain wall. The upper glass reads in depth between its existing metal edges. [Façade redevelopment](https://www.diarioimobiliario.pt/Actualidade/Lisboa-Edificio-Monumental-vai-para-obras), [Project rendering](https://www.timeout.pt/lisboa/pt/noticias/o-monumental-vai-mudar-completamente-em-2020-sera-assim-052119) |
| 123 → 123 | Armazéns do Chiado | 24 | 96321698, 902462748 | 13631/4 · 8287/4 · 1777/4 → 13663/4 · 8319/4 · 1809/4 | Deepened the Rua Garrett access arches and added a stepped shadow course beneath the upper windows. Warm plaster shows subtle grain beside the lioz front and the separate tiled upper block. [Restoration project](https://www.engexpor.com/projeto/armazens-do-chiado/) |
| 124 → 125 | Paços do Concelho de Sintra | 35 | -18903368 | 4054/4 · 2454/4 · 1254/4 → 4068/4 · 2468/4 · 1268/4 | Deeper two-storey arches and a profiled sill articulate the entrance beneath the ornamented pediment, without projecting beyond the plan. The polychrome roof, turrets and open courtyard retain the original silhouettes. [Municipal heritage inventory](https://paisagemcultural.sintra.pt/conheca-o-nosso-patrimonio/edificio-dos-pacos-do-concelho.html) |
| 125 → 124 | Mesquita Central de Lisboa | 35 | -12687531 and ten mapped components | 10158/9 · 5641/9 · 2258/9 → 9974/9 · 5665/9 · 2214/9 | Gave the two faces above the stair a larger, pointed opening in a pale surround. The ochre fields use fine mineral grain as an approximation of the brick texture. The stairs, rooftop domes and minaret remain in their registered positions. [Entrance photograph](https://www.ctt.pt/contentAsset/raw-data/ec5be0dd-2705-4b90-b3c9-ab5fc32a13c0/ficheiro/e0e82e7e-e571-48b2-9c36-c6aa40ba1dd8/export/portugal%20e%20as%20relegioes%20apresentacao%20livro.pdf#page=14), [Campolide heritage](https://www.jf-campolide.pt/patrimonio/) |
| 131 → 131 | Infinity | 80 | 1054302774 | 13311/4 · 7631/4 · 1959/4 → 13647/4 · 7967/4 · 2127/4 | Recessed ground-level glazing and selected slab undersides bring out the continuous white ribbons in the documented tower. Light mineral grain distinguishes plaster from glass. [Martifer project](https://martifer.pt/pt/projects/infinity), [Vanguard project](https://www.vangproperties.com/pt/lisboa-real-estate/infinity/) |
| 139 → 139 | Igreja da Memória | 36 | 375312003 | 5077/5 · 3009/5 · 1703/5 → 5153/5 · 3085/5 · 1731/5 | A row of alternating metopes and recessed spaces now articulates the stone entablature on both halves of the main façade. The deeper doorway, triangular crest and dome maintain their relationship to the existing crossing footprint. [Heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70253), [Façade description](https://www.e-cultura.pt/patrimonio_item/6397) |

OSM rings, survey heights and LOD switch distances remain registered as
before. Every tier keeps its previous draw count. The largest triangle
increase is 16.70% at the distant Monumental tier. The Round 25 terrain
audit uses new ceilings for only these eight treated IDs. The previously
treated models and their original audit rules retain their values.

The 153-entry High density scan still averages 0.382754 triangles/m²
over the lowest 60 entries. This group sits above that tail after
excluding earlier polish. Density decreases at the mosque where two larger openings replace repeated bays. It measures the registered
bounding rectangle and is independent of visual quality.


The eight approaches in `tools/qa/cameras/polish-w342-r29.json` use
absolute camera altitude. The first mesh hit is 30.80–60.51 m away.
All above-terrain vertices fit a 67° vertical, 16:9 frame. At least
seven rays in the central 3×3 grid hit the landmark. A 7×7 screen-space
grid over each projected silhouette found no nearer neighbouring tile
building or tree bounds. The check uses v10 L0 tree instances from the
prop builder and transformed species bounds expanded by 0.38 m. Some
poses are elevated to clear the surrounding buildings. At the tower in
Algés the camera hovers over the estuary.

Headless pose-check found eight valid poses and applied zero corrections.
The 51 local regression tests for rounds 12 and 25–29 passed. They cover survey
footprints, height, deterministic geometry, budgets, tile terrain
contact and camera clearance. Architect capture and runtime timings
remain pending. No changes to the tile data or landmark registration
are required for integration.

### Ember round 1

The eight Round 12–16 additions that had no later architectural polish
Round 26–29 pass in the tables above. The dedicated W233/W241 ensembles
(Portinho, Regaleira, Cabo da Roca, Sintra and Monserrate) keep their
separate treatments, as in Rounds 26–28. Counts are geographic High
triangles/draws per level, before → after. Draw calls are unchanged at
every level and no level exceeds +25% triangles. Survey rings, anchors,
heights, materials and switch distances are unchanged.

| Site | Near | Middle | Far | Work |
| --- | --- | --- | --- | --- |
| Torre da Galp | 2520/6 → 3122/6 | 2184/6 → 2458/6 | 696/6 → 802/6 | Recessed plinth doors, stack collars at the lower platforms, radial spokes and guardrail diagonals on the two lowest platforms. |
| Restaurante Panorâmico | 2731/4 → 3357/4 | 2251/4 → 2251/4 | 1291/4 → 1291/4 | Recessed entrance in the cut-back rear wall, finer mullions and deeper recesses in the top panoramic band, shadow courses between the middle floors. |
| Sheraton Lisboa | 13469/4 → 14817/4 | 5413/4 → 5749/4 | 1277/4 → 1277/4 | Deeper podium glazing with narrower bays, recessed string courses at 5.6 m and 9.7 m, framed slot windows on the tower ends and finer top-floor mullions. |
| Torre de Monsanto | 8217/4 → 9117/4 | 3433/4 → 3467/4 | 857/4 → 891/4 | Recessed plinth course, deeper lobby glazing, shadow joint under every sixth blue spandrel and deeper office recesses. |
| FPM41 | 12898/4 → 14810/4 | 3826/4 → 4106/4 | 820/4 → 820/4 | Narrower (2.15 m) and deeper (0.58 m) pleats at near level, recessed gold courses at the pleat sill and parapet, deeper ground-floor glazing. |
| Torre São Rafael | 16196/4 → 17920/4 | 7922/4 → 7954/4 | 2238/4 → 2238/4 | Deeper lobby recesses, slab-edge shadow courses on long faces every fourth floor, a course on the spine base and diagonal ties in the sail truss. |
| Torre São Gabriel | 16196/4 → 17920/4 | 7922/4 → 7954/4 | 2238/4 → 2238/4 | Same shared sail builder as São Rafael, on its own surveyed plan and ground. |
| Chalet Barros | 8280/4 → 8750/4 | 4816/4 → 5100/4 | 2716/4 → 2716/4 | Recessed lioz courses at the main cornice, arcade band and turret heads, iron balcony rails with balusters in the upper recessed openings, louvre slats in the campanile belfry and a deeper upper arcade recess. |

References are those recorded for these sites in Rounds 13–15 above:
the Lisbon Municipal Archive refinery-tower plates for Galp, the
municipal archive record for the Panorâmico, the Sheraton/FPM41 skyline
comparison and University of Minho/Gyptec pleat studies, the Torre de
Monsanto owner and IPL wind study (sixteen office floors under the
100–120 m single-pitch roof), the A2P/IST twin-tower studies for São
Rafael and São Gabriel, and the Cascais cultural inventory with the
classification order for Chalet Barros. Counts, recess depths and
ornament are interpretations within the surveyed plans.

`ember-lisboa-r1.test.js` checks deterministic repeated builds,
triangle budgets against `ember-lisboa-r1-budget.mjs`, unchanged draw
calls, registered heights and footprint containment at every level.
The Round 25 audit now reads the Ember ceilings for these eight IDs
only, retaining its footing, wall, height and sliver checks. The eight
absolute-altitude poses in `tools/qa/cameras/ember-lisboa-r1.json`
(30–80 m to the worked face, 15:00, 2026-06-21) all pass headless
`pose-check` on v10 with no flags. No browser, tile rebuild or
benchmark ran in this round; capture review and GPU timing remain
with the architect.

### Ember round 2

The next eight street frontages in the Round 26 density ranking with
no architectural polish pass (Rounds 23, 26–29) and no Ember round.
Dedicated W233/W241 ensembles, transport and rail structures,
landscapes, fort and castle precincts worked in Rounds 24–25, and
the stadium/arena bowls were set aside as in Rounds 26–29; dispersed
complexes whose worked face cannot be framed from 30–60 m (Queluz
gardens, Espichel terreiro, the Biblioteca block, the 400 m
Cordoaria, the Amoreiras towers) gave way to the next compact
frontage, following the Round 29 Monsanto precedent. Counts are
geographic High triangles/draws per level, before → after. Draw
calls are unchanged at every level; every level stays inside its
Round 25 ceiling, so the Round 25 audit needs no new budget entry.
Survey rings, anchors, heights, materials and switch distances are
unchanged. References are those recorded for these sites in Rounds
6–9, 12, 18 and 20 above; recess depths, chimney positions and bay
rhythms are interpretations within the surveyed plans.

| Site | Near | Middle | Far | Work |
| --- | --- | --- | --- | --- |
| Cemitério dos Prazeres | 2805/8 → 2781/8 | 1669/8 → 1645/8 | 961/8 → 961/8 | Chapel portal and upper lights deepened to 1.15 m and 0.68 m, lodge doors to 0.92 m, a capped chimney on each lodge roof, gate bars respaced to pay for them. |
| Igreja e Miradouro da Graça | 6362/6 → 6444/6 | 3330/6 → 3412/6 | 1190/6 → 1190/6 | Galilee upper lights deepened to 0.92 m, bell-chamber openings to 0.88 m, convent middle-floor bays to 0.52 m, and a recessed lioz string course between the church storeys on the long faces. |
| Santuário da Peninha | 2588/4 → 2574/4 | 1296/4 → 1282/4 | — | Granite palace and lodge recesses deepened (doors 0.85 m), two granite chimneys with white caps breaking the pyramid roof, merlon spacing widened to 2.2 m to pay for them. |
| Igreja de São Roque | 718/5 → 656/5 | 502/5 → 482/5 | 308/5 → 308/5 | Hooded portal ledges deepened to 0.9 m, threshold steps inside the central portal, a recessed string course on the long nave sides at near level; side bay rhythm widened from 6 m to 9 m to pay for them. |
| Mercado do Livramento | 3412/5 → 3388/5 | 1122/5 → 1122/5 | — | Sage windows deepened to 0.5 m, entrance arches to 0.95 m, azulejo panels to 0.32 m and the clock panel to 1.2 m (20-segment dial pays), two pink chimneys with lioz caps on the hall roof. |
| Igreja de São Nicolau | 1664/4 → 1592/4 | 534/4 → 534/4 | — | Side bays deepened to 0.52 m, portal arches to 0.95 m, upper sashes to 0.5 m, medallions and pediment oculus recessed to 0.38 m with deeper rims, and the eave course stepped back (20-segment roundels pay). |
| Palácio Fronteira | 7518/6 → 7570/6 | 1940/4 → 1940/4 | — | Palace doors deepened to 1.0 m, ground bays to 0.52 m and noble sashes to 0.5 m, an iron rail across the central noble window, gallery tile panels deepened to 0.38 m, and two white chimneys with azulejo caps behind the principal facade. |
| Palácio de Belém | 3765/4 → 3469/4 | 811/4 → 811/4 | — | Riverfront doors deepened to 1.15 m, a recessed lioz course between the floors on the five river bays, and pink chimneys with lioz caps on the rear wing ridges; side bay rhythm widened from 5 m to 5.6 m to pay for them. |

`ember-lisboa-r2.test.js` checks deterministic repeated builds,
triangle budgets against `ember-lisboa-r2-budget.mjs`, unchanged draw
calls, registered heights and footprint containment at every level,
with the established gate and viewpoint-rail corridors of Round 20.
The eight absolute-altitude poses in
`tools/qa/cameras/ember-lisboa-r2.json` (32–45 m to the worked face,
15:00, 2026-06-21) all pass headless `pose-check` on v10 with no
flags. Module tests ran one file at a time: Rounds 6 (6/6), 7 (6/6),
8 (7/7), 9 (6/6), 12-older (6/6), 18 (8/8) and 20 (8/8), Round 25
(7/7), Ember round 1 (9/9) and `index.js` (162/162). No browser,
tile rebuild, national suite or performance benchmark ran in this
round; capture review and GPU timing remain with the architect.

### Ember round 3

The next eight street frontages in the Round 26 density ranking with
no architectural polish pass (Rounds 23, 26–29) and no Ember round,
following the Ember round 2 selection. Dedicated W233/W241 ensembles,
transport and rail structures, landscapes, fort and castle precincts
worked in Rounds 24–25, and the stadium/arena bowls were set aside;
dispersed complexes whose worked face cannot be framed from 30–60 m
(the Cais do Sodré station, the Oceanário and CCB long complexes, the
Rossio monument square and the Cabo Raso fort) gave way to the next
compact frontage. Counts are geographic High triangles/draws per
level, before → after. Draw calls are unchanged at every level;
every level stays inside its Round 25 ceiling, so the Round 25 audit
needs no new budget entry. Survey rings, anchors, heights, materials
and switch distances are unchanged. References are those recorded
for these sites in Rounds 1, 5, 6, 8, 9, 11 and 12-older above;
recess depths, chimney positions and bay rhythms are interpretations
within the surveyed plans.

| Site | Near | Far | Work |
| --- | --- | --- | --- |
| Palácio do Marquês de Pombal (Oeiras) | 4927/4 → 4815/4 | 2047/4 → 1907/4 | Yellow chimneys with lioz caps behind the central front, the centre arch deepened to 1.05 m, balcony recess to 1.18 m, sash depth to 0.44 m and a recessed lioz course on the main fronts; side bay rhythm widened from 4.5 m to 5.3 m to pay for them. |
| Museu da Carris · Núcleo II | 3323/4 → 2841/4 | 1087/4 → 941/4 | Brick chimneys with lioz caps on the shed roof, workshop arches deepened to 0.78 m, a recessed lioz course on the workshop fronts and deeper side bays; side bay rhythm widened from 4.35 m to 5.2 m to pay for them. |
| Museu Nacional do Traje | 4383/5 → 4115/5 | 1565/4 → 1465/4 | Rose chimneys with lioz caps behind the Lumiar front, portal arch deepened to 0.92 m, balcony recesses to 0.98 m, front sashes to 0.44 m and a recessed string course; side bay rhythm widened from 4.35 m to 5.15 m to pay for them. |
| Casa da Cerca | 1799/4 → 1631/4 | 707/4 → 635/4 | White chimneys with lioz caps behind the garden front, centre arcade arch to 1.3 m, balcony rail recess to 1.12 m, deeper front sashes and a recessed eave course; ordinary bay rhythm widened from 4.8 m to 5.8 m to pay for them. |
| Cinema São Jorge | 1450/5 → 1426/5 | 322/5 → 274/5 | Stepped central lioz pylon with dark slots and cap on the Avenida front, continuous string bands above the marquee and fin band, and wider divided upper glazing; bay rhythm narrowed from five bays to four to pay for them. |
| Museu Nacional de Arte Antiga | 9013/4 → 7769/4 | 2897/4 → 2571/4 | Straw palace chimneys and lioz chapel chimneys with contrasting caps, palace entrance arch deepened to 0.95 m with deeper sashes, chapel doors to 0.75 m and bays to 0.6 m, recessed courses on the palace front and eaves; row rhythm widened from 4.55 m to 5.4 m to pay for them. |
| Palácio da Ajuda | 13580/7 → 12684/7 | 5650/7 → 5302/7 | Lioz chimneys with marble caps on the roof deck, front and portico arcade arches deepened to 1.35 m, front sashes to 0.85 m and 0.6 m, a recessed eave course and deeper west-wing slots; ordinary rhythm widened from 5.71 m to 6.5 m and the west wing from 3.41 m to 4.3 m to pay for them. |
| Museu da Marioneta | 4882/4 → 4356/4 | 876/4 → 842/4 | Rose chimneys with lioz caps behind the principal front, noble sashes deepened to 0.68 m and balcony recesses to 1.02 m, a recessed eave course and inner doors to 0.75 m; side storey rhythm widened from 5 m to 6.3 m to pay for them. |

`ember-lisboa-r3.test.js` checks deterministic repeated builds,
triangle budgets against `ember-lisboa-r3-budget.mjs` (125% of the
recorded base and the Round 25 ceilings), unchanged draw calls,
unchanged peaks and footprint containment at every level (the
Cinema São Jorge solid keeps the Round 1 bounding-allowance check
for its applied marquee and bay boxes). The eight absolute-altitude
poses in `tools/qa/cameras/ember-lisboa-r3.json` (30–46 m to the
worked face, 15:00, 2026-06-21) all pass headless `pose-check` on
v10 with no flags. Module tests ran one file at a time: Round 1
(6/6), Rounds 5 and 6 (6/6 each), Round 8 (7/7), Round 9 (6/6),
Round 11 (6/6), Round 12-older (6/6), Round 19 (8/8), Rounds 26
(6/6) and 27 (2/2), Round 25 (7/7), Wave 8 (6/6), Ember rounds 1
and 2 (9/9 each), Ember round 3 (9/9) and `index.js` (162/162).
No browser, tile rebuild, national suite or performance benchmark
ran in this round; capture review and GPU timing remain with the
architect.

### Ember round 4

The next eight street frontages in the Round 26 density ranking with
no architectural polish pass (Rounds 23, 26–29) and no Ember round,
following the Ember round 3 selection. Dedicated W233/W241 ensembles,
transport and rail structures, landscapes, fort and castle precincts
worked in Rounds 24–25, and the stadium/arena bowls were set aside;
dispersed complexes whose worked face cannot be framed from 30–60 m
(the Estufa Fria glasshouse, the Santa Apolónia and Rossio stations,
the Santa Luzia viewpoint, the Santa Marta fort precinct, the MAAT
long complex, the São Vicente monastery complex, LX Factory and the
Capuchos landscape friary) gave way to the next compact frontage.
Counts are geographic High triangles/draws per level, before → after.
Draw calls are unchanged at every level; every level stays inside its
Round 25 ceiling, so the Round 25 audit needs no new budget entry.
Survey rings, anchors, heights, materials and switch distances are
unchanged. References are those recorded for these sites in Rounds 3,
4, 18 and 20 above and in RESEARCH.md and the Wave 4 references;
recess depths, chimney positions and bay rhythms are interpretations
within the surveyed plans.

| Site | Near | Far | Work |
| --- | --- | --- | --- |
| Palácio de São Bento | 15994/10 → 14794/10 | 7030/10 → 6500/10 | Lioz chimneys with marble caps behind the portico, portico doors deepened to 0.85 m and 0.62 m, parliamentary bays deepened to 0.8 m and 0.42 m with a recessed lioz course at 9.84–10.78 m; bay rhythm widened from 4.52 m to 5.3 m to pay for them. |
| Convento do Beato | 6081/4 → 5761/4 | 619/4 → 619/4 | White chimneys with lioz caps behind the principal front, front doors deepened to 1.05 m, near bays to 0.62 m and a recessed course on the front storey bands; bay rhythm widened from 6.1 m to 7.4 m to pay for them. Middle level 2073/4 → 1881/4. |
| Coliseu dos Recreios | 7356/8 → 6918/8 | 2406/7 → 2244/7 | Entrance arches deepened to 0.85 m, the upper recess to 0.95 m, front bays to 0.82 m and the sign recess to 0.3 m, dome rib relief raised to 0.3 m and a recessed rose-plaster course on the front; side rhythm widened from 4.6 m to 5.3 m to pay for them. |
| Museu do Neo-Realismo | 1194/4 → 950/4 | 538/4 → 418/4 | Folded iron screen deepened from 0.18 m to 0.45 m with wider folds, entrance recess to 1.5 m, tall glass to 0.65 m, deeper side bays and two concrete roof vents with iron caps; side rhythm widened from 5 m to 7 m to pay for them. |
| Técnico Pavilhão Central | 6015/6 → 5931/6 | 1899/4 → 1751/4 | Entrance porch deepened from 2.8 m to 3.4 m, hall bays to 0.42 m and upper bays to 0.62 m, with a recessed concrete course at the parapet band; rhythms widened from 4.3 m to 5.1 m and from 4.5 m to 5.3 m to pay for them. |
| Palácio Foz | 6228/4 → 5540/4 | 2196/4 → 1940/4 | Rose chimneys with lioz caps behind the Restauradores front, arcade deepened to 1.35 m, balcony rail recess to 1.18 m, sashes to 0.8 m and 0.55 m and a recessed eave course; ordinary rhythm widened from 4.8 m to 5.9 m to pay for them. |
| Teatro Nacional de São Carlos | 2616/5 → 2286/5 | 244/4 → 244/4 | White chimneys with lioz caps on the hip ridge, noble sashes deepened to 0.68 m and balcony recesses to 1.05 m, porch doors to 1.75 m and a recessed course above the noble floor; storey rhythm widened from 5 m to 6.1 m to pay for them. |
| Basílica dos Mártires | 2380/5 → 2320/5 | 484/5 → 484/5 | Lioz chimneys with marble caps on the nave hips, front doors deepened to 1.08 m and 0.78 m, tower doors to 0.98 m and a recessed marble course on the front; storey rhythm widened from 5.9 m to 6.9 m to pay for them. |

`ember-r4.test.js` checks deterministic repeated builds, triangle
budgets against `ember-r4-budget.mjs` (125% of the recorded base and
the Round 25 ceilings), unchanged draw calls, unchanged peaks and
footprint containment at every level. The eight absolute-altitude
poses in `tools/qa/cameras/ember-lisboa-r4.json` (32–52 m to the
worked face, 15:00, 2026-06-21) all pass headless `pose-check` on
v10 with no flags. Module tests ran one file at a time: Round 3
(6/6), Round 4 (6/6), Round 9 (6/6), Round 11 (6/6), Round 12-older
(6/6), Round 18 (8/8), Round 25 (7/7), Ember rounds 2 and 3 (9/9
each), Ember round 4 (9/9) and `index.js` (162/162). No browser,
tile rebuild, national suite or performance benchmark ran in this
round; capture review and GPU timing remain with the architect.

### Ember round 5

The next eight street frontages in the Round 26 density ranking (High
near triangles over the registered footprint rectangle) with no
architectural polish pass (Rounds 23, 26–29) and no Ember round,
following the Ember round 4 selection. Dedicated W233/W241 ensembles,
transport and rail structures, landscapes, fort and castle precincts
worked in Rounds 24–25, and the stadium/arena bowls were set aside;
dispersed complexes whose worked face cannot be framed from 30–60 m
(the Biblioteca block, the 400 m Cordoaria, the Amoreiras towers, the
Oceanário and CCB long complexes, the Estufa Fria, the MAAT long
complex, the São Vicente monastery, LX Factory and the stations)
gave way to the next compact frontage. Counts are geographic High
triangles/draws per level, before → after. Draw calls are unchanged
at every level and every level stays inside its Round 25 ceiling, so
the Round 25 audit needs no new budget entry. Survey rings, anchors,
heights, materials and switch distances are unchanged. References are
those recorded for these sites in Rounds 4, 8, 9, 10, 11 and 17 above
and in RESEARCH.md and the Wave 4 references; recess depths, chimney
positions and bay rhythms are interpretations within the surveyed
plans.

| Site | Near | Far | Work |
| --- | --- | --- | --- |
| Museu do Fado | 2782/5 → 2634/5 | 1084/4 → 1024/4 | Alfama arches deepened to 0.92 m and sashes to 0.5 m, the FADO sign recess to 0.32 m with letters on its back, side bays to 0.52 m / 0.5 m; rose chimneys with lioz caps behind the front. Side rhythm widened from 4.5 m to 5.3 m to pay for them. |
| Museu Nacional do Azulejo | 6350/4 → 6070/4 | 2452/4 → 2344/4 | Azulejo portal panels deepened to 0.38 m, church bays to 0.78 m and wing/cloister bays to 0.55 m, a recessed lioz course under the eave on the south church front, and lioz chimneys with tile caps behind that front. Wing rhythm widened from 4.5 m to 5.3 m to pay for them. |
| Museu Militar de Lisboa | 8158/5 → 7172/5 | 3876/4 → 3556/4 | Wing bays deepened to 0.55 m, portal sashes to 0.48 m, the portal arch to 1.2 m and the recess above it to 0.5 m; rose chimneys with lioz caps on the portal-wing roof deck. Wing rhythm widened from 5.27 m to 6.2 m to pay for them. |
| Aquário Vasco da Gama | 3781/4 → 3457/4 | 2623/4 → 2519/4 | South arched lights deepened to 0.85 m and doors to 0.75 m, other bays to 0.5 m, a recessed lioz course on the south string band, and straw chimneys with lioz caps behind the south front. Side rhythm widened from 4.51 m to 5.4 m to pay for them. |
| Mercado da Ribeira | 12094/8 → 11652/8 | 3798/7 → 3636/7 | Hall arch lights deepened to 1.02 m, upper bays to 0.5 m, aisle bays to 0.55 m and monitor bays to 0.5 m, entrance and rose recesses to 0.6 m, and a recessed lioz course on the hall front band. Rhythms widened from 4.94 m to 5.6 m, 4.17 m to 4.9 m and 3.82 m to 4.5 m to pay for them. |
| Gare Marítima de Alcântara | 4590/3 → 4118/3 | 1876/3 → 1632/3 | River loggia deepened to 3.6 m, lower and upper bays to 0.55 m and clerestory bays to 0.45 m, with a recessed concrete course on the outer faces at the 4.95–5.38 m band. Rhythms widened from 4.4 m to 5.2 m, 3.47 m to 4.2 m and 2.2 m to 3 m to pay for it. |
| Sé de Setúbal | 2599/5 → 2495/5 | 799/5 → 799/5 | Side storey bays deepened to 0.52 m, side sashes to 0.5 m, side doors to 0.8 m and front doors to 0.95 m, the Serliana recess and arch to 1.5 m / 1.45 m, and recessed sandstone courses on the frontage and side faces. Storey rhythm widened from 6.9 m to 7.8 m to pay for them. Middle level 1535/5 → 1527/5. |
| Central Tejo | 10602/9 → 9454/9 | 3658/9 → 3358/9 | Lower bays deepened to 0.75 m and hall arch lights to 1.02 m with their steel transoms retained, and prouder lioz collars on the four stacks. Bay rhythm widened from 5.25 m to 6.1 m and light counts from 8.11 m to 9.4 m (boilers) and 5.85 m to 6.8 m (halls) to pay for them. |

`ember-r5.test.js` checks deterministic repeated builds, triangle
budgets against `ember-r5-budget.mjs` (125% of the recorded base and
the Round 25 ceilings), unchanged draw calls, unchanged peaks and
footprint containment at every level. The eight absolute-altitude
poses in `tools/qa/cameras/ember-lisboa-r5.json` (45 m to the worked
face, 15:00, 2026-06-21) all pass headless `pose-check` on v10 with
no flags, and their centre rays plus a 3×3 grid hit the near mesh on
nine of nine rays in the generation search. Module tests ran one file
at a time: Round 4 (6/6), Round 8 (7/7), Round 9 (6/6), Round 10
(6/6), Round 11 (6/6), Round 17 (8/8), Round 25 (7/7), Ember round 4
(9/9), Ember round 5 (9/9) and `index.js` (162/162). No browser, tile
rebuild, national suite or performance benchmark ran in this round;
capture review and GPU timing remain with the architect.

### Ember round 6

The next eight street frontages in the Round 26 density ranking (High
near triangles over the registered footprint rectangle) with no
architectural polish pass (Rounds 23, 26–29) and no Ember round,
following the Ember round 5 selection. Dedicated W233/W241 ensembles,
transport and rail structures, landscapes, fort and castle precincts
worked in Rounds 24–25, and the stadium/arena bowls were set aside;
dispersed complexes whose worked face cannot be framed from 30–60 m
(Queluz, the Biblioteca block, the Cordoaria, the Amoreiras towers,
the Oceanário and CCB long complexes, the Estufa Fria, MAAT, São
Vicente, LX Factory and the stations) gave way to the next compact
frontage. Counts are geographic High triangles/draws per level,
before → after. Draw calls are unchanged at every level and every
level stays inside its Round 25 ceiling, so the Round 25 audit needs
no new budget entry. Survey rings, anchors, heights, materials and
switch distances are unchanged. References are those recorded for
these sites in Rounds 4, 5, 7, 10, 11, 12-older and 18 above and in
RESEARCH.md and the Wave 4 references; recess depths, chimney
positions and bay rhythms are interpretations within the surveyed
plans.

| Site | Near | Far | Work |
| --- | --- | --- | --- |
| Igreja de Benfica | 1871/6 → 1859/6 | 765/6 → 753/6 | Front doorway arches deepened to 0.85 m and belfry louvres to 0.5 m, recessed lioz courses between the floors and under the eave on the west front, side windows deepened to 0.58 m. Side rhythm widened from 6.11 m to 7.4 m to pay for them. |
| Hotel Palácio Estoril | 14624/4 → 14210/4 | 4944/4 → 4784/4 | Ground arcade deepened to 1.45 m, balcony rails to 1.25 m and top sashes to 0.6 m, recessed lioz courses at the storey band and eave, white chimneys with lioz caps behind the north front. Ordinary rhythm widened from 5.36 m to 5.9 m to pay for them. |
| Museu do Oriente | 6060/4 → 5796/4 | 2768/4 → 2626/4 | Ground recesses deepened to 0.55 m and upper recesses to 0.62 m, the wave reliefs on the entrance piers to 0.42 m, and concrete cold-store vents with oxidized caps on the roof behind the river front. Bay step widened from 4.61 m to 4.9 m to pay for them. |
| Convento de Jesus de Setúbal | 7159/6 → 6875/6 | 1871/6 → 1871/6 | Church and cloister storeys deepened to 0.55 m, cloister doors to 0.7 m, Manueline arches to 1.2 m and bell doors to 0.85 m, a recessed sandstone course under the church eave, and sandstone chimneys with lioz caps on the museum wing. Rhythms widened from 5.17 m to 5.9 m and from 6.19 m to 7.1 m to pay for them. |
| Estação Fluvial Sul e Sueste | 3670/8 → 3454/8 | 1526/7 → 1418/7 | Lower bays deepened to 0.85 m, upper bays to 0.55 m and the stepped hall glazing to 0.55 m, the SUL E SUESTE sign recess to 0.35 m with the lettering moved onto its panel, and a recessed lioz course below the parapet. Rhythms widened from 4.52/4 m to 5.2/4.6 m and the hall rhythm from 2.52 m to 2.9 m to pay for them. |
| Museu Nacional de Etnologia | 8544/4 → 8104/4 | 2674/3 → 2222/3 | Ground bays deepened to 0.5 m, upper front bays to 0.85 m and other upper bays to 0.55 m, the letter fascia recess to 0.3 m with the MUSEU DE ETNOLOGIA lettering moved onto its panel, and recessed silver bands over the upper rows. Rhythms widened from 6 m to 7 m at ground level and from 4.17 m to 5.3 m above. |
| Mercado de Campo de Ourique | 6350/7 → 5998/7 | 2458/7 → 2374/7 | Principal upper bays deepened to 0.6 m, side windows to 0.55 m and side upper bays to 0.5 m, the roof lantern glazing to 0.45 m, and a recessed lioz course on the arcaded faces. Rhythms widened from 5.13 m to 5.5 m on the principal faces, from 4.42 m to 5.2 m on the sides and from 3.54 m to 4.2 m on the lantern. |
| Paços do Concelho de Lisboa | 4152/7 → 3870/7 | 1330/7 → 1330/7 | Entrance approach deepened to 1.6 m, loggia balcony recesses to 1.05 m (0.85 m on the side panels), storeys to 0.55 m, and a recessed marble course at the cornice band on the front. Rhythms widened from 4.99 m to 5.8 m on the front and from 5.4 m to 6.3 m on the sides. Middle level 2424/7 → 2346/7. |

`ember-r6.test.js` checks deterministic repeated builds, triangle
budgets against `ember-r6-budget.mjs` (125% of the recorded base and
the Round 25 ceilings), unchanged draw calls, unchanged peaks and
footprint containment at every level. The eight absolute-altitude
poses in `tools/qa/cameras/ember-lisboa-r6.json` (41.5–48.4 m to the
worked face, 15:00, 2026-06-21) all pass headless `pose-check` on v10
with no flags. Module tests ran one file at a time: Round 4 (6/6),
Round 5 (6/6), Round 7 (6/6), Round 10 (6/6), Round 11 (6/6), Round
12-older (6/6), Round 18 (8/8), Round 22 (8/8), Round 25 (7/7), Ember
round 6 (9/9) and `index.js` (162/162). No browser, tile rebuild,
national suite or performance benchmark ran in this round; capture
review and GPU timing remain with the architect.

### Ember round 7

The next eight street frontages in the Round 26 density ranking (High
near triangles over the registered footprint rectangle) with no
architectural polish pass (Rounds 23, 26–29) and no Ember round,
following the Ember round 6 selection. Dedicated W233/W241 ensembles,
transport and rail structures, landscapes, fort and castle precincts
worked in Rounds 24–25, and the stadium/arena bowls were set aside;
dispersed complexes whose worked face cannot be framed from 30–60 m
(Queluz, the Biblioteca block, the Cordoaria, the Amoreiras towers,
the Oceanário and CCB long complexes, the Estufa Fria, MAAT, São
Vicente, LX Factory, Campo Pequeno and the stations) gave way to the
next compact frontage, and Praça de Toiros Palha Blanco (Round 23)
was passed over in density order. Counts are geographic High
triangles/draws per level, before → after. Draw calls are unchanged
at every level and every level stays inside its Round 25 ceiling, so
the Round 25 audit needs no new budget entry. Survey rings, anchors,
heights, materials and switch distances are unchanged. References are
those recorded for these sites in Rounds 8, 17, 18, 19 and 22 above;
recess depths, chimney positions and bay rhythms are interpretations
within the surveyed plans.

| Site | Near | Far | Work |
| --- | --- | --- | --- |
| Palácio Pimenta | 4957/4 → 4787/4 | 1577/4 → 1469/4 | Entrance arch deepened to 0.95 m, sashes to 0.5 m and the centre sash to 0.75 m, a recessed lioz course under the eave, and white chimneys with lioz caps behind the entrance front. Row rhythm widened from 3.8 m to 4.6 m to pay for them. |
| Igreja de Santo António | 1786/6 → 1756/6 | 488/6 → 488/6 | Marble portal arch deepened to 1.45 m, front doors to 0.85 m and the upper sash to 0.85 m, a recessed marble course under the cornice on the front, and marble chimneys with lioz caps behind the portal front. Side rhythms widened from 6.1 m to 9 m and from 5.4 m to 8.2 m, with side bays deepened to 0.5 m. Middle level 1178/6 → 1150/6. |
| Basílica da Estrela | 5804/10 → 5630/10 | 1484/9 → 1484/9 | Front doors deepened to 1.0 m and tower belfry doors to 1.3 m, side bays to 0.48 m, the cupola drum doors to 1.05 m with wider dome ribs, a recessed marble course under the eave on the front, and marble chimneys with lioz caps behind the front. Side rhythms widened from 6 m to 7.2 m and from 5 m to 6 m to pay for them. Middle level 2892/9 → 2816/9. |
| Convento do Carmo | 10226/11 → 9906/11 | 4930/9 → 4930/9 | West portal mouldings deepened to 1.5 m and the rose reveal to 0.6 m, side arches to 0.95d, wider pointed ribs and clustered pier shafts, and a recessed sandstone course under the wall heads on the long faces. Rib sampling reduced from 20 to 16 stations to pay for the course. No chimneys: the church is a roofless ruin. |
| Museu Condes de Castro Guimarães | 4775/9 → 4847/9 | 1939/9 → 1939/9 | Outer doors deepened to 1.05 m and tower doors to 1.0 m, storeys to 0.5 m, a recessed sandstone course under the eave on the outer faces, and sandstone chimneys with lioz caps behind the principal front. Rhythms widened from 4 m to 5.6 m, from 3.98 m to 5.5 m and from 4 m to 5.6 m on the tower to pay for them. Middle level 3015/9 → 2899/9. |
| Panteão Nacional | 6740/7 → 6708/7 | 1280/5 → 1280/5 | Doors deepened to 1.25 m, upper storeys to 0.5 m and side bays to 0.8 m, the cupola drum doors to 1.05 m with wider dome ribs, a recessed lioz course at 33–34.4 m on the long faces, and deeper corner-block bays. Storey rhythm widened from 5 m to 6 m and corner-block rhythm from 4 m to 4.8 m to pay for them. |
| Igreja da Conceição Velha | 1358/5 → 1296/5 | 350/5 → 350/5 | Paired door arches deepened to 1.45 m, the tympanum arch to 0.7 m and the side arches to 0.9 m, the carved boss brought forward to 0.35 m, side bays to 0.48 m, a recessed marble course under the eave on the front, and marble chimneys with lioz caps behind the front. Side rhythms widened from 5 m to 6 m to pay for them. Middle level 1054/5 → 1018/5. |
| Teatro Nacional D. Maria II | 5195/10 → 5059/10 | 1205/10 → 1205/10 | Portico doors deepened to 0.9 m and 0.65 m and side doors to 0.9 m, storeys to 0.5 m, a recessed marble course at the entablature band on the front and long faces, and marble chimneys with lioz caps behind the portico front. Rhythms widened from 5 m to 5.9 m and from 4.3 m to 5.1 m to pay for them. Middle level 2723/10 → 2639/10. |

`ember-r7.test.js` checks deterministic repeated builds, triangle
budgets against `ember-r7-budget.mjs` (125% of the recorded base and
the Round 25 ceilings), unchanged draw calls, unchanged peaks and
footprint containment at every level. The eight absolute-altitude
poses in `tools/qa/cameras/ember-lisboa-r7.json` (33.3–44.4 m to the
worked face, 15:00, 2026-06-21) all pass headless `pose-check` on v10
with no flags. Module tests ran one file at a time: Rounds 8 (7/7),
17 (8/8), 18 (8/8), 19 (8/8) and 22 (8/8), Ember round 7 (9/9) and
`index.js` (162/162). No browser, tile rebuild, national suite or
performance benchmark ran in this round; capture review and GPU
timing remain with the architect.

### Ember round 8

The next eight street frontages in the Round 26 density ranking (High
near triangles over the registered footprint rectangle) with no
architectural polish pass (Rounds 23, 26–29) and no Ember round,
following the Ember round 7 selection. Dedicated W233/W241 ensembles,
transport and rail structures, landscapes, fort and castle precincts
worked in Rounds 24–25, and the stadium/arena bowls were set aside;
dispersed complexes whose worked face cannot be framed from 30–60 m
(Queluz, the Biblioteca block, the Cordoaria, the Amoreiras towers,
the Oceanário and CCB long complexes, the Estufa Fria, MAAT, São
Vicente, LX Factory, Campo Pequeno and the stations) gave way to the
next compact frontage, and the museum frigate (Round 21 transport)
was passed over in density order. Counts are geographic High
triangles/draws per level, before → after. Draw calls are unchanged
at every level and every level stays inside its Round 25 ceiling, so
the Round 25 audit needs no new budget entry. Survey rings, anchors,
heights, materials and switch distances are unchanged. References are
those recorded for these sites in Rounds 17, 18 and 19 above;
recess depths, chimney positions and bay rhythms are interpretations
within the surveyed plans.

| Site | Near | Far | Work |
| --- | --- | --- | --- |
| Farol da Guia | 3899/5 → 3617/5 | 725/4 → 695/4 | Keeper doors deepened to 0.85 m and bays to 0.52 m, a recessed lioz course under the keeper eave, white chimneys with lioz caps behind the longest house front, and shaft panes deepened to 0.62 m for this tower only. Door rhythm widened from 4.2 m to 5.4 m and bay rhythm from 3.9 m to 4.9 m to pay for them. Middle level 1545/5 → 1467/5. |
| Chalet da Condessa d'Edla | 1333/6 → 1309/6 | 321/6 → 321/6 | Doors deepened to 0.95 m and the balcony recess to 1.35 m, storeys to 0.5 m, the attic light to 0.52 m, a recessed wood course under the eave on the door faces, and a second wood chimney with a tile cap at near level. Storey rhythm widened from 3.6 m to 4.4 m to pay for them. Middle level 765/6 → 741/6. |
| Palácio Biester | 4670/4 → 4480/4 | 1382/4 → 1302/4 | Doors deepened to 0.92 m, upper arches to 0.68 m with lioz rails and belvedere arches to 1.0 m with rails, storeys to 0.5 m, a recessed lioz course at the eave on the principal edges, and brick chimneys with lioz caps through two slate ridges at near level. Door rhythm widened from 4.6 m to 5.6 m and storey rhythm from 3.8 m to 4.6 m to pay for them. Middle level 3694/4 → 3498/4. |
| Palácio de Seteais | 5097/6 → 4661/6 | 1437/6 → 1293/6 | Doors deepened to 0.8 m, the noble balcony recess to 1.15 m, storeys to 0.5 m, a recessed lioz course at the eave on the outer faces, and straw chimneys with lioz caps on the two wing ridges. Door rhythm widened from 4.5 m to 5.5 m and storey rhythm from 5 m to 6 m to pay for them. Middle level 2769/6 → 2453/6. |
| Casa de Santa Maria (Cascais) | 3624/6 → 3382/6 | 930/6 → 886/6 | Doors deepened to 1.18 m and the balcony recess to 1.35 m, storeys to 0.5 m, lookout doors to 0.85 m, a recessed lioz course at the eave, and a third white chimney with a tile cap on the roof deck. Door rhythm widened from 4 m to 4.8 m, storey rhythms to 5–5.2 m and the lookout rhythm from 3.5 m to 4.3 m to pay for them. Middle level 1976/6 → 1810/6. |
| Museu do Aljube | 2122/4 → 1822/4 | 362/4 → 362/4 | Entrance recess deepened to 1.05 m and side recesses to 0.78 m, upper bays to 0.55 m at a wider 0.46 fraction, and a recessed lioz course on the top-floor front band. The front rhythm is kept; the side rhythm widened from 4.3 m to 5.2 m to pay for them. Middle level 1242/4 → 1074/4. No chimneys: the prison block peaks on its tile hips. |
| Igreja da Madalena | 2001/5 → 1963/5 | 577/5 → 577/5 | Flanking arches deepened to 0.82 m, the central pointed arch to 1.55 m and the upper doors to 0.68 m, a recessed lioz course at the front eave, and white chimneys with lioz caps behind the principal front. Side rhythms widened from 6 m to 8 m and from 5.7 m to 7.6 m, with side storeys deepened to 0.5 m, to pay for them. Middle level 1249/5 → 1225/5. |
| Sinagoga Shaaré Tikvá | 3102/5 → 2810/5 | 864/5 → 796/5 | Front doors deepened to 1.15 m, the rose recess to 0.58 m, side tall doors to 0.75 m, storeys to 0.5 m, a recessed lioz course at the top of the principal front, and white chimneys with lioz caps behind that front. Side door count reduced from seven to six and the storey rhythm widened from 4 m to 5 m to pay for them. Middle level 1718/5 → 1552/5. |

`ember-r8.test.js` checks deterministic repeated builds, triangle
budgets against `ember-r8-budget.mjs` (125% of the recorded base and
the Round 25 ceilings), unchanged draw calls, unchanged peaks and
footprint containment at every level. The eight absolute-altitude
poses in `tools/qa/cameras/ember-lisboa-r8.json` (34.3–38.6 m to the
worked face, 15:00, 2026-06-21) all pass headless `pose-check` on v10
with no flags; centre rays are clear of trees and neighbouring
buildings, and the Edla grid hits the chalet on six of nine rays with
park trees on the other three. Module tests ran one file at a time:
Rounds 17, 18 and 19 (8/8 each), Round 25 (7/7), Ember round 7 (9/9),
Ember round 8 (9/9) and `index.js` (162/162). No browser, tile
rebuild, national suite or performance benchmark ran in this round;
capture review and GPU timing remain with the architect.
