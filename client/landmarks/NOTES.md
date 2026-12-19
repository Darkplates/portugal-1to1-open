# W10 — National landmarks

The module contains 27 procedural landmarks in mainland Portugal. Repeated façades,
merlons, columns, stairs, trusses and cables use instancing. Canvas-generated lioz,
granite, azulejo and terracotta textures require no asset files. Every landmark uses
between two and four materials. The gallery shows a 1.8 m person, orbit controls,
day/night lighting, model height and the triangle count including instances.

## Public API

```js
// client/landmarks/registry.js — isomorphic, read-only data
export const LANDMARKS;
// [{ id, name, lat, lon, radius, match: { names }, mode, heightRef,
//    rotationDeg, heightM, notes }]

// client/landmarks/models.js — main thread
export function createLandmark(id, ctx); // returns THREE.Object3D
export function disposeLandmark(object); // returns undefined
```

`id` is a registry ID. `ctx.THREE` supplies the three.js namespace. The constructor also
accepts the shared `ctx.uniforms.uNight` object and uses `{ value: 0 }` when absent. The
root starts at the origin with no rotation and is owned by the caller. Unknown IDs throw
`RangeError`. Remove a root from the scene before calling `disposeLandmark`. Its geometry,
materials, textures and instancing buffers belong exclusively to that root.

Across the registry, `lat` and `lon` are decimal WGS84 degrees, `radius` and `heightM` are
metres, and `rotationDeg` is clockwise from local north. Place the root at the projected
anchor in the floating-origin frame and set `root.rotation.y = -rotationDeg * Math.PI / 180`.
Use terrain elevation at the anchor for `heightRef: 'ground'` and zero for `'sea'`.
The stairway anchor is near the middle of the ascent, so some staircase geometry has
negative local Y. The cable and arch bridges run along local X. Bridge models include
structural sub-deck geometry and leave road surfaces to W04/W06. The Camões monument
uses `structure` and stands independently in the square.

## Run

From the repository root:

```text
node --test test/landmarks/
python -m http.server 8080 --bind 127.0.0.1
```

Open `http://127.0.0.1:8080/client/landmarks/preview.html` with a browser that supports
WebGL 2 and can load the architecture's three.js 0.170.0 importmap. With the game server
from W09, the gallery path is `/landmarks/preview.html`. The Node suite runs offline with
an in-tree headless geometry adapter. To exercise a locally available three.js copy
with the same assertions, set `PT1TO1_TEST_THREE` to the absolute path of its ESM build
before running the Node command.

## Verification

- The Windows Node executable returned `0xc0000142` before starting, including on
  `node --version`; the prescribed Node command was attempted. Chrome and Edge
  headless startup also stopped at Crashpad with access denied. WebGL output and the
  pinned three.js r170 were unavailable in this run.
- Executed all 29 test cases in an available V8 isolate. The bundled adapter passed
  29/29 in 429 ms. A second 29/29 run used three.js r186 from an existing local copy,
  without installing or fetching it, and took 730 ms. Both runs exercised all 27
  models, transformed vertices, height tolerance, materials, triangle budgets and the
  shared night-uniform binding. The timings are single-run observations in that isolate.
  The longest measured model build with real three.js was `mosteiro-dos-jeronimos` at 82 ms.
- The gallery's JavaScript selected 27 of 27 models and handled both lighting transitions
  using a simulated DOM and renderer with real three.js geometry. The run requested
  29 frames and created 55 procedural canvases, including 47
  stone pixel uploads to the simulated canvas. Local HTTP returned status 200 for all
  11 gallery files and served 70,339 bytes identical to disk.
- No model exceeded 33,336 triangles, four materials or the 15% height tolerance. The
  25 de Abril model spans 2,277 m. The numbers below are from the r186 CPU geometry run.

| Landmark | Height (m) | Triangles | Materials | Meshes |
| --- | ---: | ---: | ---: | ---: |
| `torre-de-belem` | 29.99 | 4,432 | 3 | 16 |
| `mosteiro-dos-jeronimos` | 31.00 | 33,336 | 4 | 47 |
| `padrao-dos-descobrimentos` | 56.00 | 11,992 | 3 | 9 |
| `ponte-25-de-abril` | 190.47 | 22,200 | 3 | 3 |
| `cristo-rei` | 110.00 | 744 | 2 | 5 |
| `elevador-de-santa-justa` | 45.00 | 3,112 | 3 | 11 |
| `arco-da-rua-augusta` | 30.00 | 4,160 | 3 | 8 |
| `se-de-lisboa` | 36.00 | 3,760 | 4 | 21 |
| `aqueduto-das-aguas-livres` | 65.00 | 17,128 | 3 | 38 |
| `ponte-vasco-da-gama` | 150.00 | 2,784 | 2 | 2 |
| `torre-vasco-da-gama` | 145.32 | 1,412 | 3 | 7 |
| `monumento-a-luis-de-camoes` | 11.00 | 3,568 | 3 | 11 |
| `torre-dos-clerigos` | 75.60 | 4,848 | 4 | 14 |
| `ponte-dom-luis-i` | 62.00 | 13,260 | 2 | 3 |
| `ponte-da-arrabida` | 72.00 | 6,048 | 2 | 2 |
| `se-do-porto` | 39.00 | 5,876 | 4 | 49 |
| `casa-da-musica` | 37.00 | 274 | 3 | 17 |
| `palacio-da-pena` | 34.98 | 9,336 | 4 | 20 |
| `castelo-dos-mouros` | 30.00 | 8,760 | 2 | 2 |
| `convento-de-cristo-charola` | 25.00 | 1,400 | 4 | 8 |
| `mosteiro-da-batalha` | 36.00 | 7,376 | 4 | 32 |
| `templo-romano-de-evora` | 11.50 | 15,740 | 2 | 18 |
| `torre-da-universidade-de-coimbra` | 33.50 | 2,800 | 4 | 15 |
| `bom-jesus-do-monte` | 116.47 | 30,816 | 3 | 7 |
| `basilica-de-fatima` | 65.00 | 4,908 | 4 | 18 |
| `castelo-de-guimaraes` | 28.00 | 3,672 | 3 | 5 |
| `farol-do-cabo-de-sao-vicente` | 24.00 | 916 | 4 | 17 |

## Placement references and remaining checks

Each registry `notes` field identifies its monument operator or reference body and
states the working height and relevant features. Operator references include
Infraestruturas de Portugal and Lusoponte for bridge spans and tower heights, EPAL
for the Alcântara arcade, Património Cultural for the historic buildings, and their
respective sanctuaries for Cristo Rei and Fátima. Heights described as working or
estimated are modelling targets, especially where a monument sits on variable terrain.
Registry literals use candidate centres of the represented footprint or structure and
approximate alignments of façades, road axes or stair runs. The offline workspace held
no OSM extract or baked feature slice for independent landmark registration; the
approximately 10 m and 2° targets remain unverified.

Review the projected anchors and facades against the OSM data before baking and check
the named matching zones where a landmark stands close to other buildings. Check both
ends of the large bridge models against the baked deck grades. Castle ridge walls,
aqueduct pier bases and the Bom Jesus stairs use modelled relief. The land elevations
and its fit with the surrounding scene require a world integration pass. The Charola
represents the rotunda portion of the Convento de Cristo. The Alcântara and Vasco da
Gama models represent the crossing arcade and main cable-stayed unit respectively.

Enum requests: none.

## Wave 7

W72 audited all 547 landmarks from the national, Lisboa, Norte, Centro, Sul
and Ilhas registries. The audit used features-v4, tiles-v5, the checked-in
regional surveys and raw OSM PBF way 95408926 for the Alcântara arcade. The
[per-landmark audit](AUDIT-WAVE7.md) records the measurements, the authored
origin offsets, the ten largest moves with camera coordinates and the exact
L2 rebake list.

- Moved 17 national roots by more than 5 m. The first three were the Águas
  Livres arcade (507.3 m), Torre Vasco da Gama (157.2 m) and the Bom Jesus
  stairway (111.1 m). The audit keeps substructure origins such as the
  Batalha nave and the lighthouse tower offset from the whole-site centroid.
- Registered specific building IDs for modelled footprints and parts. The
  v5 comparison found 287 additions and 11 removals across 36 owning L2
  cells. The removals restore unrelated footprints previously matched by
  the legacy name or radius rule. Survey parts and authored geometry remain
  the placement evidence for the regional additions.
- Corrected the long-axis alignments of the Évora temple, the Padrão, the
  Gil Eannes hull and other surveyed models. The Gil Eannes grid error fell
  from 89.7° to 0.3°. Its initial survey was lengthwise along local X, while
  the ship builder lays the hull along local Z.
- Raised the Cabo Girão deck origin from 530.37 m to 584.75 m. The baked
  terrain at its landward edge is 584.13–584.66 m in tiles-v5. The registry
  keeps the sea datum for the model, with the deck at that absolute height.

### Interfaces and reproduction

`LANDMARKS`, `createLandmark(id, ctx)` and `disposeLandmark(object)` keep their
existing signatures. Reviewed regional entries may expose immutable
`reviewedBuildingIds: readonly number[]` alongside the existing replacement
IDs. Original `sourceIds` and `sourceRefs` still describe the parts used by
the corresponding model. Exact IDs remain signed and zone-scoped in the baker.

`client/landmarks/audit/measure.mjs` takes an output JSON path followed by an
optional `region/id` regular expression. Set `PT1TO1_TEST_THREE` to the path
of a local three.js ESM build for CPU mesh transforms. From repository root:

```text
node client/landmarks/audit/measure.mjs client/landmarks/audit/measurements.json
node --test test/landmarks/*.test.js test/landmarks-lisboa/ test/landmarks-norte/ test/landmarks-centro/ test/landmarks-sul/ test/landmarks-ilhas/ client/landmarks/lisboa/wave7-registry.test.mjs client/landmarks/sul/wave7.test.js
```

### Verification

- Node 24.19.0 and a local three.js r186 copy measured all 547 High-preset
  models in 28.77 s. The tools sampled actual meshes and L0 building data.
  The new regression checks all 547 anchor controls, nine corrected bearings,
  exact-ID resolution and the new regional parts in features-v4. The combined
  national and regional run passed all 657 tests in 13.704 s.
- The repository run of all 63 registered Node test files passed 1,374 tests
  in 69.941 s with no failures. The Copernicus raster check skipped because
  the raw TIFFs are absent. `node --test test/` returned `MODULE_NOT_FOUND`
  for the directory on this Node version. The unqualified discovery run was
  stopped after it kept traversing the data tree. The completed run explicitly
  supplied all files importing `node:test` under `test/` and `client/`.
- A scratch bake of `0/-11_-13` used features-v4, terrain-v4 and the current
  enrichment. It produced 274 tiles and 13,558,243 encoded bytes in 41.53 s,
  with 40,352 shared classifications and zero fallbacks. All 63 expected flag
  changes matched the decoded L0 results. The Torre Vasco da Gama matched all
  19 exact IDs at L0 and all 16 retained IDs at L1. The updated place index
  returned the corrected coordinates.
- The visual checks in the audit use the integrated client. Browser rendering
  and GPU performance were outside the CPU verification run. The Charola’s
  enclosing convent relation and the Águas Livres model’s straight approximation
  are listed as residual issues in the audit.

```text
node pipeline/bake/run.mjs --features data/features-v4 --terrain data/terrain-v4 --enrich data/enrich --out client/landmarks/audit/pilot --zone 0 --bbox -9.0914,38.7746,-9.0909,38.7749 --threads 1
```

### Integration requests

- Force a bake for the audit’s 36 L2 cells and publish the refreshed
  `places.json`. Check the ten camera views after the new flags are available.
- Preserve the unmodelled Convento de Cristo wings when resolving the generic
  parent outline through the Charola. The current building-ID replacement
  cannot retire only the intersecting part of the relation.

### Enum requests

None.

## Wave 12

The four rebuilt national models use the Wave 7 registration frame and the
existing exact replacements. In the v7 L0 tiles around the four anchors, all
21 claimed building IDs carried their expected landmark ID and flag. Tomar's
adjoining convent relation `-6826254` and part `462184108` still render from
the bake. The 628 Wave 9 survey controls reproduce byte for byte.

### National model audit

Torre de Belém (4,432 triangles) and Torre dos Clérigos (4,848) were the
benchmarks for layered masonry, readable openings and distinctive silhouettes.
Triangle count helped quantify the change after identifying the missing
features. The audit covered all nine secondary icons in `country.js`.

| Model | Before, triangles | Audit finding and disposition |
|---|---:|---|
| Castelo dos Mouros | 8,760 | The staggered ridge walls, five towers and steps already described the fortification. The ridge-to-terrain fit remains the largest visual variable. |
| Charola do Convento de Cristo | 1,400 | The drum lacked a belfry and had uniform windows. Rebuilt with sixteen faces, stepped buttresses, slit windows, a corbel table, two open bell arches and the south Manueline portal. |
| Mosteiro da Batalha | 7,376 | The nave, flying buttresses and roofless octagon already distinguished the monastery. Its Gothic tracery remains coarse. |
| Templo Romano de Évora | 15,740 | The open podium, fourteen separate columns, capitals and interrupted entablature already described the surviving ruin. |
| Torre da Universidade de Coimbra | 2,800 | One dial and a solid upper block omitted the defining bell tier and viewing terrace. Rebuilt with four open bell arches, high clock faces, actual bells, railings and corner pinnacles. The square base follows way `115574903` in the existing anchor frame. |
| Escadório do Bom Jesus do Monte | 30,816 | The model already formed stepped flights, landings, balustrades and fountains. Terrain integration dominates the read at site scale. |
| Basílica do Rosário de Fátima | 4,908 | The axial tower, corner pinnacles and golden crown already distinguish the basilica. Nearby colonnades retain separate OSM ownership. |
| Castelo de Guimarães | 3,012 | The model already traces the mapped curtain, interval towers and rotated keep. The granite masonry remains stylised. |
| Farol do Cabo de São Vicente | 916 | The lighthouse used a white shaft, simplified crown and two service boxes. The rebuild follows the mapped service ranges, models the exposed stone shaft, and adds a red lantern, glazed panels and a gallery railing. |

### Pena layout and evidence

The main programme uses a stepped granite foundation with faceted rock at
the exposed edges, a partly roofed red convent with two open courts, a
Manueline chapel with a lantern, an ochre west keep with a bulbous dome,
round bastions, the azulejo-clad wing, the Arco do Tritão, and stepped
terraces and ramparts. The gateway has a through opening and a sculpted
limestone relief with a shell, fish tail, arms and vines. The clock sits
on the red square tower above the convent. The operator's map and panorama
place the dark bulbous dome on the large ochre cylinder. Modelling those
as two distinct towers follows the documented silhouette in the briefing
view.

Sources and height evidence:

- **Pena.** Parques de Sintra's [labelled visitor plan](https://www.parquesdesintra.pt/media/y1ulum5c/a-p-pena-total-pt-a3plus_49b.pdf),
  [panoramic photograph, page 13](https://www.parquesdesintra.pt/media/ga0ljdot/parquessintra_eventos_20201217_hr_mv_comp2.pdf#page=13),
  [chapel](https://www.parquesdesintra.pt/pt/parques-monumentos/parque-e-palacio-nacional-da-pena/recantos/capela/)
  and [conservation notes on the Triton](https://www.parquesdesintra.pt/pt/sobre-nos/blog/por-que-razao-existe-um-tritao-assustador-no-palacio-da-pena/).
  Local features-v4 gives an approximately 96.7 m extent along the X axis of the
  model frame and a 14.2 m outer diameter for the large yellow tower
  (way `118487634`). The 35 m ridge-to-crown height is the existing
  survey-compatible modelling estimate, checked for proportion against the
  photographs. The sources did not provide a measured vertical section.
- **Charola.** NOVA's [plan and exterior photographs, figures 16 and 22–23](https://research.unl.pt/ws/portalfiles/portal/4111415/A_musica_no_convento_FINAL.pdf#page=109),
  IEM's [survey of the rotunda and belfry](https://medievalista.iem.fcsh.unl.pt/index.php/medievalista/article/download/392/385/503#page=11)
  and [the south-east elevation photograph](https://imaginoso.com/portugal/tomar/convent-christ-charola-southeast-elevation).
  The external dimensions come from way `462184109` (24.3 m mapped width).
  The 25.5 m bell-gable envelope uses the existing 25 m working estimate
  and photographic proportions. The article's 12 m measurement describes
  the two interior storeys, so the overall height remains an estimate.
- **Coimbra.** The University's [World Heritage nomination commentary on the raised clock and railed terrace](https://www.uc.pt/site/assets/files/2252590/3_textos_gerais.pdf#page=100),
  [Paço das Escolas photograph](https://www.uc.pt/site/assets/files/887340/brochura_pre-universitario_2023_vf_03042023-1.pdf#page=42)
  and [reference elevation at 34 m](https://student.dei.uc.pt/~jjborg/coimbra1942/relatorio.pdf#page=58).
  Way `115574903` supplies the 5.86 m-width footprint and a 33.5 m height tag.
- **Farol.** The Autoridade Marítima Nacional's [station specifications](https://www.amn.pt/DF/Paginas/FaroldoCabodeSVicente.aspx)
  and [2023 restoration photographs and 28 m height](https://www.amn.pt/Media/Paginas/DetalheNoticia.aspx?nid=4903).
  OSM node `199182482` independently carries the 28 m height tag. Two
  building ways provide the service-range axes and setbacks.

### Interface and verification

`createLandmark(id, ctx) → THREE.Object3D` retains the model factory contract.
For these four IDs, the returned root is a `THREE.LOD` with three children.
The [three.js LOD](https://threejs.org/docs/pages/LOD.html) uses camera distance
with 10% hysteresis and switches between a full exterior, reduced ornament
and a simplified silhouette. At High the Middle/Far distances are 350/950 m
for Pena, 180/520 m for Charola, 160/460 m for Coimbra and 180/580 m for the
lighthouse. Low, Medium and Ultra scale those distances by 0.60, 0.80 and
1.10 at creation. All tiers use the same four W76 floodlight materials and
world-space height datum. `disposeLandmark(object) → undefined` releases
every tier and deduplicates the shared materials. The gallery triangle
counter follows the rendered tier.

```text
node --test test/landmarks/*.test.js
node client/landmarks/audit/generate-survey.mjs --check
```

Node 24.19.0 passed 49 targeted tests. The standalone survey checker verified
628 controls. The table counts instance-expanded triangles and mesh draws
for one visible tier using the in-tree CPU geometry adapter; these are
geometry counts rather than whole-frame timings. The 33,336-triangle
Jerónimos model is the large national reference. Pena's far tier cuts the
close triangle count by 84.7%. Each model's three tiers stay within the same
height tolerance when the root is positioned inside a translated tile.

| Model | Near triangles / draws | Middle triangles / draws | Far triangles / draws | Above datum / reference |
|---|---:|---:|---:|---:|
| Pena | 37,984 / 52 | 25,224 / 52 | 5,828 / 31 | 34.76 / 35 m (estimated reference) |
| Charola | 11,644 / 17 | 4,780 / 17 | 2,840 / 10 | 25.49 / 25.5 m (estimated reference) |
| Coimbra | 7,704 / 17 | 5,176 / 17 | 2,296 / 10 | 33.41 / 33.5 m |
| Farol | 6,400 / 23 | 4,016 / 22 | 1,208 / 19 | 28.00 / 28 m |

At the 1.11 km ridge camera, CPU projection of the Far tier's transformed
vertices spans 100.07 × 41.26 px at 2560 × 1440 and 67° vertical FOV. This
measures the geometry envelope and excludes terrain, sky and occlusion.

Unqualified root discovery produced no test output after over two minutes
in the repository with the national data tree present. The explicit run
completed in 138.67 s. It passed 1,618 code tests and skipped one. An
initial file filter also passed five Markdown files to Node, whose file
errors are excluded from the code tally. The only code failure was the
waterfront performance group and its two subtests. The isolated file
passed all 18 tests in 34.48 s.

| v7 waterfront CPU batch p95, budget 30 ms | Full suite | Isolated |
|---|---:|---:|
| Ribeira | 31.33 ms | 26.00 ms |
| Ribeira das Naus | 33.83 ms | 28.67 ms |

Use the extension filter for explicit full-suite discovery in PowerShell.

```powershell
$suiteFiles = @(rg -l -g '*.js' -g '*.mjs' -g '*.cjs' 'node:test' test client | Sort-Object)
node --test --test-concurrency=2 @suiteFiles
```

The WAVE5 launcher failed before starting a browser because Windows denied
access to `Win32_Process`. GPU rendering, visual acceptance and frame timings
remain pending. The v7 lighthouse anchor sampled 17.03 m above sea level;
AMN separately lists 86 m station altitude. The 28 m model follows the
game's ground datum. Its absolute elevation needs a terrain review.

### Integrated cameras

Use the v7 integrated client at `/?manual=1`, clear weather and 4 December
2026 at 13:00 local time. Teleport exactly to the camera coordinates. For
poses over water, first teleport exactly to the monument's registry anchor,
then use `project(0, lon, lat)` to put the player at the camera coordinates.
Apply `{ mode: 'fly', e, n, h, yaw, pitch }` to `__game.player`, advance
frames with `__game.step(1, 0)` while tiles stream, and confirm the anchor
tile is visible. The v7 tile selector includes the owner L0 tile at each
listed preset. The same close Pena poses at `__game.setTime(21.5)` test
lighting falloff on the terraces, towers and relief.

| View | Preset | Camera lat, lon | h m | yaw | pitch |
|---|---|---|---:|---:|---:|
| Pena, brief's south-east view | High | 38.7865502, -9.3877044 | 560 | 1.1233 | -0.1200 |
| Pena, ridge at 1.11 km | Ultra | 38.7834872, -9.3788948 | 590 | 1.1233 | -0.0774 |
| Pena, Arco do Tritão and tiled frontage | High | 38.7874520, -9.3903502 | 501 | 0.7729 | -0.1374 |
| Charola, belfry and south portal | High | 39.6032322, -8.4185834 | 145 | 0.7086 | -0.2648 |
| Coimbra, from Paço das Escolas | High | 40.2075193, -8.4260339 | 119 | 0.8876 | -0.0205 |
| Farol, across the service ranges | High | 37.0232864, -8.9956054 | 57 | 2.0348 | -0.2461 |

### Integration requests

- Check the six cameras, including the near Pena views at 21:30. The
  engine ties national landmark visibility to the anchor L0 tile. If the
  far profile should remain visible after that tile leaves the scene,
  add a coarse anchor-tile fallback with a single active landmark root.
- Review the Copernicus-derived ground at the Cape St Vincent lighthouse
  against the operator's altitude and cliff profile.

### Enum requests

None.

## Wave 25 (W155)

The Tavira bridge now starts at the graded Praça da República approach and
rises to 6.10 m ASL. Its seven masonry bays, pale stone paving and continuous
stone parapets share the profile. The south ramp covers the last 7.52 m of
way 171894073, where the endpoint drape dropped into the channel. The bridge
surface and the collision strip use the same height controls. The v8
approach elevations with road lift are 4.40 m south and 4.19 m north. The
surface differs by at most 0.05 m from the adjacent baked road heights.
[Câmara Municipal de Tavira](https://cm-tavira.pt/site/descobrir/outro-patrimonio/)
documents the arches, cutwaters and parapets.

The same grade sampler supports Ponte de Lima, Ponte de Trajano and Ponte
Pedro e Inês. Lima's previous constant 8.22 m ended at a 6.94 m road on the
town side. Chaves' previous 350.30 m surface exceeded the two connected
approaches at 348.50 and 347.79 m. Its mapped visible crossing is 97.47 m.
The [heritage survey](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70611)
reports approximately 100 m of visible arches and a longer buried structure.
Pedro e Inês previously carried an extra 4.65 m at the banks because a
constant rise was added to the surveyed endpoint relief. The deck now meets
its 18.47 m and 18.95 m baked approach elevations within 0.05 m.

Oito Arcos already uses its documented baked slope and the Berlenga
causeway already follows its documented stepped route. These controls
retain their existing profiles.

```js
bridgeGradeProfile(id) // readonly [stationM, absoluteHeightM][] | undefined
bridgeDeckHeight(profile, stationM) // interpolated absolute height, clamped to endpoints
bridgeForLine(zone, signedWayId) // existing record, with optional profile and axis
```

Tavira's v8 regression checks the actual paving vertices and the worker
boarding strips against the connected approach ways to a 0.30 m tolerance.
The High model uses 1,672 triangles and four batches. The Northern
bridge model tests check finite surfaces and measured bounds against the
profile. The browser camera file and run instructions are linked from the
[character notes](../characters/NOTES.md#wave-25-w155).

### Integration requests

The current Ground builder uses baked elevations for fallback model
surfaces. In `bridgeRoadParts`, evaluate `bridgeDeckHeight(deck.profile,
station)` for vertices inside landmark coverage when a profile is
available. Use `bridgeStation(deck.axis, originX + x, originY + y)`,
subtract `ROAD_LIFT` before the road mesh lift, and preserve the ordinary
approach outside the coverage. The loaded procedural models and the deck
collision strips already share these heights.

Ponte de Santa Clara is a generic `ROAD.TERTIARY` bridge with no landmark
or `modelSurface` record. Its v8 ways 20001256 and 468418302 are 5.00 m
above the connected ways at both ends (22.11 versus 17.11 m south and
24.69 versus 19.69 m north). Apply the same grade-connection rule in
Ground or the bake, using the incident non-bridge endpoints and keeping
the interior clearance. The data and generic builder are outside W155.

### Enum requests

None.

## Wave 29 (W172)

The shared landmark material uses overlapping ground-light pools with centres 12 m
apart on a planar wall. For a stylised luminaire a few metres out from the wall,
the direct footprint reaches half power 3 m to either side. The overlap retains
16% low-level fill between centres. This is a short-throw façade profile shared across
models. The documented Óbidos arrangement has about 50 projectors around the circuit,
so its installation density should not be inferred from this shader. The horizontal
pattern uses the surface tangent and fades to its average as the pixel footprint grows.
A directional grazing weight gives adjoining faces and roofs different exposure.

The existing reach uniform sets the new half-power height at 32% of its value
(4.16 m for the regional default). Direct light uses approximate 2,870 K linear RGB
and multiplies the sampled albedo, including the Óbidos masonry finish. Softer fill
preserves stone details between pools. The shared sky `uNight` fades both components.
At zero night the branch contributes exactly zero radiance.

The draw hook binds the model origin in X, Y and Z. Horizontal rebases move both the
position and its datum by the same amount. Merged wall quads with vertical edges at
least 2.5 m high interpolate their lower edge if it falls below the model origin.
Upright instanced unit boxes use the lower edge from their instance transform under
the same height threshold. The Óbidos control has 10,860 vertices in merged wall
bays with a negative footing offset. At the close camera, v8 terrain is 50.02 m ASL versus
68.83 m at the castle root. This lets the pool fade along the local wall height at
Rua Direita. Other shapes use the common datum. There are zero new texture lookups,
lights, draw passes or site-specific settings. The shader approximates relief shading
with normal incidence. Occlusion from an intervening buttress or another building
would require an additional shadow representation. Regional materials with their
own emissive implementation, such as the Centro whitewash palette, keep that path.

### Lighting references

- The Óbidos municipal bulletin records approximately 50 projectors around the
  wall. The installer's night photograph shows warm light concentrating on the wall
  and adjacent returns. [Municipal bulletin, p. 6](https://www.cm-obidos.pt/cmobidos/uploads/document/file/2930/riojanfev2005.pdf#page=6)
  · [Ramos Ferreira lighting portfolio](https://www.ramosferreira.com/FileStorage/articles/files/documents/340b3e0d-71dc-4ed0-8ea6-8a329629fc46.pdf#page=12)
- Évora documents the Templo Romano projectors and lighting filters. The installer's
  project page identifies the decorative installation and includes its photographs.
  [Municipal activity report](https://www.cm-evora.pt/wp-content/uploads/2020/06/Relatorio_Atividades_2015.pdf#page=16)
  · [JJTOMÉ project page](https://www.jjtome.pt/project/templo-romano-de-evora/)

### Interfaces

```js
makeMaterials(THREE, palette, uNight = { value: 0 }, { reach = 13 } = {})
bindFloodlightOrigin(mesh, root) // updates the shared material datum at draw time
floodlightFalloff(height, reach = 13) // existing inverse-quadratic weight
floodlightWeights(station, height, normal, night, reach = 13, metresPerPixel = 0)
// station along the wall and height above the footing are in metres.
// normal is the unit world-space [x, y, z]. Returns { fill, direct } before albedo and flood strength.
FLOODLIGHT_FOOTING_ATTRIBUTE // 'aLandmarkFooting', shared with ModelBuilder
```

### Verification

The CPU fixture measured base weights of 1.000, 0.580, 0.160 and 1.000 at
stations 0, 3, 6 and 12 m, relative to the centre of one pool. At the centre,
heights 0, 6, 8 and 10 m measured 1.000, 0.325, 0.213 and 0.148. Both Cacela
cameras reach `uNight = 1` on 21 June 2026 with solar elevations of −9.20°
and −19.60°. The lioz fixture's added scene-linear luma is 0.115 at the
base under a pool, 0.020 midway between pools and 0.024 at 8 m. The existing
street-paving reference on asphalt at 2.55 m from a lamp adds 0.056. These
are pre-exposure reference values.

On ANGLE/D3D11 (RTX 5080), a 24 × 10 m patterned wall returned 1,024 identical
RGBA8 bytes at noon against `c87b005`. Its added night luma in 8-bit units at the
base centre, base midpoint, next base centre and 8.125 m up was
35.22 / 35.22 / 35.22 / 24.95 before and 28.22 / 4.71 / 29.36 / 4.85 after.
Render's existing three.js hook smoke test also linked seven shaders, including
the regular and instanced landmark variants. The wall readback exercises the actual
injected GLSL in a minimal shader body. The Heritage ANGLE smoke test linked the
Óbidos masonry chain and the generic wall shader.

The extended Render program audit includes the existing Sky, CSM and Óbidos
masonry patches. At High the five controls stayed at six unique signatures and
50 model draws combined. The audited vertex, index and transform buffers
also returned the same SHA-256 digest.

| Model | Draws, before and after | Triangles, before and after |
|---|---:|---:|
| Cacela church | 11 | 1,625 |
| Cacela fortress | 5 | 644 |
| Óbidos | 6 | 43,916 |
| Castelo de São Jorge | 10 | 22,284 |
| Templo Romano de Évora | 18 | 15,740 |

Paired High model construction and disposal used the in-tree geometry adapter
against `c87b005` in the same Node 24.19.0 process under workspace load.
24 measured batches alternated direction after three warm-ups. Each batch builds
24 Cacela models or six Óbidos models. Windows thread CPU time is coarse for
these batches. Ratios in parentheses are candidate divided by baseline.

| Model | Wall p50 ms | Wall p95 ms | CPU p50 ms | CPU p95 ms |
|---|---:|---:|---:|---:|
| Cacela church | 0.853 → 0.849 (1.00) | 0.956 → 1.052 (1.10) | 0.667 → 0.667 (1.00) | 1.333 → 1.292 (0.97) |
| Cacela fortress | 0.691 → 0.671 (0.97) | 0.779 → 0.767 (0.98) | 0.667 → 0.625 (0.94) | 1.292 → 0.667 (0.52) |
| Óbidos | 17.512 → 17.227 (0.98) | 18.691 → 19.343 (1.03) | 18.167 → 18.167 (1.00) | 20.833 → 18.333 (0.88) |

```powershell
node --test --test-concurrency=1 'test/landmarks{,-*}/*.test.js' 'test/render/*.{js,mjs}' 'test/sky/*.{js,mjs}'
node test/landmarks/floodlight-audit.mjs 'C:/Program Files/Mozilla Firefox'
node client/render/check-night-shaders.mjs 'C:/Program Files/Mozilla Firefox'
node test/heritage/wave27-shader.mjs 'C:/Program Files/Mozilla Firefox'
$suiteFiles = @(rg -l -g '*.js' -g '*.mjs' -g '*.cjs' 'node:test' test client | Sort-Object)
node --test --test-concurrency=1 --test-reporter=dot @suiteFiles
```

The focused suite passed 255 tests in 105.87 s. The ANGLE paths load the installed
DLLs directly. The serial full suite selected 153 files, emitted 2,070 result
markers and exited successfully with zero failures. The dot reporter combines
passes and skips in that count.

### Integration requests

Replay [the four Wave 29 cameras](../../tools/qa/cameras/wave29-W172.json) on the
browser-capable host with the isolated QA runner, tiles-v8 and High. Compare the
Cacela church and fortress at 21:45 and 23:00, the close Óbidos wall and the Alfama
tour pose. Check the texture through the pool centres and transitions, roof and
return contrast, and the balance with windows and nearby street lamps. The
integrated browser comparison and whole-frame GPU times are pending.

### Enum requests

None.

## Wave 29 (W176)

Centro's custom materials now use the same flood shader and draw-time origin as
the shared palette. This includes the whitewash used by the Nazaré sanctuary
and Sé de Aveiro. The shader uses the rendered albedo, including texture and
vertex colour, with 12 m wall pools and a 4.16 m half-power height at the
regional default reach. The material factories retain their colour, texture
and surface properties. Sul and Lisboa already used the shared shader when
they set their regional tints. Ilhas and Norte retain their wetness hooks.

Grazing incidence uses the absolute vertical normal component, so upward and
downward horizontal faces get 12% of the unattenuated incidence before the
directional factor. Roof finishes use that incidence as their upper bound,
including on steep pitches. Terracotta tiles, Centro slate and glazed or
brick roof finishes, and island thatch opt into the bound. Timber and masonry
aliases of the tile material retain orientation-based incidence. All finishes
use uniform values in the same shader source. The pool contribution is exactly
zero at noon.

### Interfaces

```js
patchLandmarkFloodlight(material, uNight, { reach = 13, roof = false } = {})
makeMaterials(THREE, palette, uNight = { value: 0 }, { reach = 13, roof } = {})
floodlightWeights(station, height, normal, night, reach = 13, metresPerPixel = 0, roof = false)
```

`patchLandmarkFloodlight` installs the hook before regional wetness, sky and
shadow hooks. `makeMaterials` uses the finish's roof setting unless the caller
supplies `roof`. `bindFloodlightOrigin(mesh, root)` keeps its existing API.

### Verification

The five regional Node fixtures compile through their respective factories and
use the model-bound datum. All fixtures measured a wall-gap scalar weight of
16% of the base peak, 21.3% at 8 m height, and 10.1% on a horizontal face for
the tested wall direction. Native ANGLE/D3D11 on an RTX 5080 compiled and
rendered the former and current Centro whitewash shaders on the same textured
wall fixture. All 1,024 noon RGBA8 bytes matched. Added night luma in 8-bit
units at the base peak, midpoint, next peak and 8.125 m up changed from
51.33 / 51.33 / 51.33 / 51.33 to 24.73 / 4.49 / 26.15 / 4.63. Added luma on
the horizontal fixture was 2.35.

The in-tree Render program audit includes Sky, CSM and Heritage hooks. At
High, the union of signatures fell from **10 to 8** against `0f82e2e`.
Position, normal, UV, colour, index and transform buffers had identical
SHA-256 digests. Draw and triangle counts also matched.

| Landmark | Draws | Triangles | Program signatures before → after |
|---|---:|---:|---:|
| Santuário de Nossa Senhora da Nazaré | 19 | 5,530 | 5 → 3 |
| Sé de Aveiro | 14 | 1,958 | 5 → 3 |
| Igreja Matriz de Cacela Velha | 11 | 1,625 | 4 → 4 |
| Sé de Angra | 18 | 2,498 | 4 → 4 |
| Campo Pequeno | 14 | 10,906 | 4 → 4 |
| São Bento | 21 | 2,566 | 3 → 3 |

Paired High Landmark construction/disposal alternated `0f82e2e` and the
candidate in Node 24.19.0, with 24 measured batches of 24 builds after three
warm-ups, under desktop load. Nazaré wall-clock p50/p95 were 2.388/2.715 →
2.324/2.642 ms (ratios 0.973/0.973), and thread CPU was 2.583/2.625 →
2.583/2.625 ms. Aveiro wall-clock was 2.104/2.285 → 2.160/2.505 ms
(1.027/1.096), and thread CPU was 1.958/2.625 → 1.958/2.625 ms. Windows
thread CPU reports at a coarse resolution. These measurements cover model
construction on the geometry adapter.

```powershell
node test/landmarks/floodlight-audit.mjs --regional 'C:/Program Files/Mozilla Firefox'
node --test --test-concurrency=1 'test/landmarks{,-*}/*.test.js' 'test/render/*.js' 'test/sky/*.js'
$suite = @(rg --files test -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$standalone = @(rg --files client pipeline shared tools server -g '*.test.js' -g '*.test.mjs' -g '*.test.cjs' -g 'test.js' -g 'test.mjs' -g 'test.cjs' | Sort-Object)
node --test --test-concurrency=1 @suite @standalone
```

The focused Landmark, Render and Sky suites passed all 259 tests, and all
13 night-lighting tests also passed after the final plaza curve adjustment.
The audit loads the installed ANGLE DLLs directly. Rossio's scene-linear
measurements are in the [Render notes](../render/NOTES.md#wave-29-w176).

Repository-root test discovery was stopped after six minutes scanning the
workspace. The explicit discovery command selects 201 files under `test/`
and the two standalone regional landmark test files, bypassing the national
data tree. The serial suite finished in 753.86 s with 2,255 passes, two skips
for absent raw Copernicus TIFFs, and two failures. Both failures are standalone
worker benchmarks, `measure-urban-infill.mjs` and `measure-urban-pool.mjs`,
which compare current payloads with historical worker payloads. Both
assertions reproduced on a reduced replay with every W176 runtime module
loaded from `0f82e2e` and the rest of the working tree held fixed.

### Integration requests

Replay [the five camera poses](../../tools/qa/cameras/wave29-W176.json) in the
integrated client, using tiles-v8 and High at 23:00 on 21 June 2026. Compare
the sanctuary's wall contrast and roof, the Rossio foreground and intervening
gaps, and the Aveiro, Cacela and Portas da Cidade controls. Full-frame noon
parity, the night views and GPU frame timings still require integrated capture.

### Enum requests

None.

## Wave 29 (W179)

The legacy lioz painter puts a single warped diagonal sine in its albedo
with an amplitude of 8 sRGB codes, beside seeded grain with a standard
deviation of about 4.9 codes. The sine accounts for about 57% of its
pre-filter variance. Tomar's main shell uses one UV repeat per 3 m. The
stripe already exists at level zero and survives ordinary box mips at
distance. Oblique minification can also undersample the surviving modes.
The texture audit holds the UVs and trilinear sampler fixed, isolating the
effect of the source and mip chain. The new shared lioz, granite and Centro
plaster maps distribute colour variation across independently phased
directions. Each level evaluates the same periodic field at its own texel
centres, with a radial taper from 0.24 to 0.40 cycles per mip texel.
Trilinear sampling and up to 8× anisotropy use the existing material path.
The latter is capped by r170 to the available hardware limit.
The main geometry and UVs keep their existing scale and the shared
floodlight still shades the sampled albedo. [r170 texture filtering](https://raw.githubusercontent.com/mrdoob/three.js/r170/src/renderers/webgl/WebGLTextures.js)

The photograph of the modern square shows a continuous light-and-dark
checker in the central panel. The previous 347 raised shapes occupied
425.3 of the surveyed 2,746.3 m² and exposed the generic diagonal bands
over 84.5% of the panel. Against the v8 terrain interpolant plus the
named-area lift, samples on those shapes were 0.010–0.106 m above the
base. This check supports a sparse overlay and mismatched relief as
contributors to the breakup. It found zero buried samples on the named
area itself. The dark material used roughness 0.82. The colour and
intensity of the blue sheen in the district screenshot remain unmeasured.
[Photograph by Jaimrsilva](https://commons.wikimedia.org/wiki/File:Tomar_-_Igreja_de_S%C3%A3o_Jo%C3%A3o_Baptista_and_Pra%C3%A7a_da_Rep%C3%BAblica.JPG)
[Field photograph and pattern study, pp. 90–91](https://zaguan.unizar.es/record/169873/files/TAZ-TFG-2025-4327.pdf#page=91)

The replacement uses diamonds with a 2.45 m diagonal and sRGB pigments
for matte limestone and basalt. Stone joints are painted into the 256 px
repeat, with linear-light box mips. One opaque surface covers the surveyed
ring where the streamed calçada exists. It clips the live indexed paving
faces to the ring and lifts the clipped faces 0.015 m, retaining the
source triangle heights and breaks. It receives the existing scene
lighting and shadows with roughness 0.98 and zero metalness. The planar
paving draw omits the raised-lozenge shadow. The town hall recesses and
statue share the paving material to keep the four-material budget. They
sample one texel whose albedo matches the former dark pigment, with
the original flood-strength uniform. The small southern fragment
joins the same mesh when its L0 tile becomes visible. The keys, rather
than floating-origin translation, determine the offset between tiles.
The standalone gallery uses the existing 2 m survey as its datum.

### Interfaces

```js
stoneMipmaps(kind, size = 128) // kind: 'lioz' | 'granite' | 'plaster', size: 64 | 128
// Returns shared { data: Uint8Array, width: number, height: number }[] from level zero to 1 px.
mipmappedLandmarkTexture(THREE, name, mipmaps, anisotropy = 8) // caller-owned DataTexture | CanvasTexture | null
clipPavingSurface(rings, surfaces, lift = 0.015) // nonindexed positions in landmark-local metres
// Each surface has positions, optional indices, optional edges (ribbon pairs), local(x,y,z), optional sourceBounds.
bindLandmarkPaving(THREE, root, mesh, rings, mapUV) // attaches the L0 scene lifecycle
setPavingGeometry(THREE, geometry, positions, mapUV) // updates the existing owned geometry
tomarPavingMipmaps() // linear-light filtered RGBA8 levels for the authored square pattern
```

### Measurements

The CPU Fourier test found at most 2.69 × 10⁻⁶ linear red-channel variance
at or above 0.40 cycles per mip texel across 31 levels. The threshold is
5 × 10⁻⁶, including sRGB quantisation. Full-resolution standard deviation
is 0.0557 for lioz, 0.1170 for granite and 0.0404 for plaster. The simulated
3 m/repeat lioz crop keeps near RMS contrast at 0.0501 → 0.0503 at 8 m.
At 60 m and 60° incidence it reduces RMS contrast from 0.0296 to 0.0078.
Mean linear red was 0.762 → 0.756 at 8 m and 0.762 → 0.757 at 60 m.
See the [CPU crops](../../logs/w179-lioz-crops.png), baseline on the left,
candidate on the right, with 8 m above 60 m. The crop is a trilinear
albedo replay with no lighting, anisotropy or tone mapping.

On each of v5, v6, v7 and v8, 68,785 probes on the baked plaza, including
743 in the next tile, measured 0.01500 m clearance against the top
calçada at the same horizontal position. Clipping is on each source
plane, so the 0.015 m lift also applies between those probes. Four sample
points fell within the survey ring but outside the tiled paving at its
centimetre-rounded edges. The skin follows the baked footprint there.
The two visible tile fragments produce 2,381 triangles in one draw.

The Node High census against `4323003` applied the Sky, CSM and Heritage
hooks to the standard material fixtures. Across the six models there
were 140 colour draws and four distinct program signatures before and
after. The square itself retains 13 draws and four materials and changes
from four to two signatures. The Tomar church and Jerónimos each have four. Estação do
Rossio, São Bento and the Nazaré sanctuary each have three. The model
signature census checks shader source and defines. The browser's linked
full-frame program count remains to be measured with `PROGRAMS=1`.

The paired construction/disposal probe alternated baseline and candidate
in the same Node process under load. It timed 24 batches of 12 High models
per version after warm-up, with the streamed context and geometry adapter.
The times exclude tile mounting and GPU uploads.

| Landmark | Wall p50 / p95, ms (candidate/baseline ratio) | Thread CPU p50 / p95, ms |
|---|---:|---:|
| Tomar church | 1.817 → 0.616 (0.34) / 2.112 → 0.838 (0.40) | 1.333 → 1.250 / 2.667 → 1.333 |
| Tomar square | 2.692 → 4.802 (1.78) / 2.965 → 5.131 (1.73) | 2.583 → 5.167 / 2.667 → 5.250 |

The square's larger one-time texture paint is part of its construction cost.

The first focused run passed 298 of 298 checks in 107.15 s on Node
24.19.0. The serial full suite then took 563.83 s across 158 source
files and reported 2,106 passes, two Copernicus TIFF skips and seven
failures. Two were Landmark regressions. Tomar exceeded the Centro
four-material limit and Lisboa's CanvasTexture-only adapter lacked a
stone map. Tomar now shares its original detail material, and the
adapter can paint the new level zero into a canvas with native mip
generation. Both failing checks passed the final targeted replay.
The remaining five failures were the Ground waterfront parent and four
of its leaves. Median thread CPU batch p95 was 33.83 ms at Ribeira,
31.17 ms at Ribeira das Naus, 33.83 ms at Cais do Sodré and 31.33 ms at
Aveiro against the 30 ms limit. The checked-out Ground changes belong
to W177. The final focused run covered the regional index suites as
well as the W172/W176 floodlight tests and the native ANGLE render
fixture. It passed 845 of 845 checks in 214.93 s across 26 files. The
full suite ran once. All five camera poses passed the complete capture
schema.

```powershell
$focusedFiles = @(rg -l 'node:test' test/landmarks test/landmarks-centro test/landmarks-lisboa test/landmarks-norte test/landmarks-ilhas test/landmarks-sul test/render test/sky client/landmarks -g '*.js' -g '*.mjs' | Sort-Object)
node --test --test-concurrency=1 @focusedFiles
$suiteFiles = @(rg -l 'node:test' test client pipeline shared tools server -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
node --test --test-concurrency=1 @suiteFiles
```

### Integration requests

Replay the [five camera poses](../../tools/qa/cameras/wave29-W179.json) on
tiles-v8 at High, Clear Nortada, 21 June 2026 at 10:30. Compare the texture
on the Tomar church, Jerónimos, Estação do Rossio and São Bento, and
inspect the continuous checker at street height and from 60 m above the
square. Check the program and draw counts using the Wave 5 isolated
launcher on the integration host.

### Streamed paving follow-up

The architect's day captures show the paving as a black stepped shape.
The mounted mesh has 7,143 positions and UVs. Before the follow-up, the
streamed mesh built its first normal attribute while its geometry was
empty. Each tile rebuild then replaced the positions and UVs. Three r170
reuses the existing normal attribute at its original length, so the
mounted draw could have 7,143 positions and zero normals. The rebuild now
allocates a matching normal buffer before computing the face normals.
The change is local to the paving geometry and retains the clipping,
1.5 cm lift, shared material, and authored mip chain.
[Three r170 BufferGeometry](https://github.com/mrdoob/three.js/blob/r170/src/core/BufferGeometry.js#L642-L723)

The tile lifecycle test checks the normal count on the empty geometry,
on the first tile, across the seam, and after the neighbour is removed.
The resumed Node run passed 245 checks in Landmarks, Centro, Render and
Sky. The v8 bake test measured 0.01500 m clearance at 68,785 samples,
including 743 across the seam.

The opt-in WebGL regression starts a local tiles-v8 server. It takes the
pose from `tomar-eye`, waits for the L0 stream, and raycasts from the
world-space mesh top and sampled faces to the mounted calçada. It checks
a 5 cm height tolerance and requires the square's mean display luma to
be 0.45–1.65 times the adjacent calçada at 10:30 and 23:00. It samples
the game's final canvas at screen positions projected onto both surfaces.

```powershell
node test/landmarks/tomar-paving-browser.mjs
node tools/qa/capture.mjs http://127.0.0.1:8179 tools/qa/cameras/wave29-W179.json logs/w179-resume/capture --png
```

The capture and WebGL regression both stopped at browser startup because
Windows denied access to `Win32_Process`. The isolated Chromium launch
also reported GPU process access denied (`0xC0000022`). The architect's
existing eye and aerial comparisons were inspected. The local no-map and
normal-material probe, new PNGs, visual cause and effect, and luma limits
still need verification on a browser-capable host.

### Browser regression follow-up

A Node replay rebuilt the two v8 L0 tiles with the worker's High road
and area meshes. Vertical rays at the browser test's 341 face centroids
reproduced the raw minimum of −0.17105 m. The seven offsets outside the
5 cm limit were along the plaza's local negative-X edge, from −18.69 m
to −17.05 m. The worst was face 917 at 39.6034884° N, 8.4148468° W.
All seven rays hit a raised sidewalk ribbon first and a single eligible
plaza face below it. Each upper triangle's edge distances add up to the
1.6 m sidewalk width. The positions were within 0.75 m of the rendered
kerbs along Praça da República. The checker was 0.01500 m above the
plaza face at each position.

The browser regression excludes a covered centroid when its highest hit
is a ribbon above the checker and a plaza face is present underneath.
It uses the same nonzero `aPavingEdges` test as the clipper. It reports
the raw minimum and the covered count. The 334 exposed samples in the
CPU replay cleared the existing 5 cm limit, with offsets of 0.00300 to
0.01500 m. The follow-up changes test sampling only.

The eye pose projects adjacent calçada into a thin strip straddling
the frame centre. The reference now samples the central 10% of frame
height at 2 px intervals across the width, accepting ground calçada
within 12 m of the paving bounds and within the existing 55 m ray reach
where the ray misses the checker. A CPU projection at 1280 × 720
reproduced the old 13 candidate positions and found 613 with the new
grid, spread over rows 352–372 and columns 315–1279. The browser test
requires at least 300 surrounding pixels and retains its day and night
luma limits.

`node --test test/landmarks/tomar-paving.test.js` covers the samples and
prints each v8 outlier's coordinates and its underlying clearance. The
no-argument browser replay stopped at Windows process discovery with
`Cannot read Win32_Process: Access denied`. WebGL pixel counts and
display luma at 10:30 and 23:00 remain to be verified on the integration
host.

### Enum requests

None.

## Wave 30 (W182)

Tomar's draped checker uses its own `landmark.tomar-paving` standard
material with `userData.streetSurface = true`. It keeps the checker map,
0.98 roughness and existing 1.5 cm lift. The recesses and statue use the
regular dark pigment. The town hall and plinth use lioz for both the main
stone and the trim, replacing the lighter marble trim to stay within the
four-material model budget. The streamed checker uses the street lamp
input. The standalone survey retains its small floodlight term.

The clipper interpolates each source face's normalized lamp weight at
the new vertices just as it interpolates height. It preserves fractional
weights in a float attribute, so the checker and its source share the
same lamp-weight field at the cut. In the v8 fixture each area fragment
inherits its tile's actual fixtures and lighting roll-off. The clipper
continues to exclude road and sidewalk ribbons. The mounted checker
refreshes when either tile gets its area weights, and removes its event
listeners when the anchor leaves the scene.

```js
clipPavingSurface(rings, surfaces, lift = 0.015, poolWeights?)
// Appends one optional output weight per returned vertex.
// A source can supply pavingPool with getX(index) returning normalized weights.
setPavingGeometry(THREE, geometry, positions, mapUV, poolWeights?)
// Omitting the weights yields a zero-filled aPavingPool attribute.
bindLandmarkPaving(THREE, root, mesh, rings, mapUV)
```

### Verification

The two v8 tiles produced 341 sampled faces, including 334 exposed
positions within 0.00300–0.01500 m of the visible calçada. The largest
disagreement with the source lamp field was 7.962e-8. Synthetic tests
covered normalization, interpolation, late lighting and removal and
replacement across the tile seam. All four v5–v8 bake fixtures retained
68,785 clearance probes each. The model still uses 13 draws and four
materials at High. The [Render census](../render/NOTES.md#wave-30-w182)
records one additional signature across the control set.

### Integration requests

The [three night cameras](../../tools/qa/cameras/wave30-W182.json) passed
the complete schema. The browser regression retains its 5 cm height
tolerance and 0.45–1.65 display-luma ratio at 10:30 and 23:00, and checks
for a populated pool attribute. The approved launcher was blocked at
Windows process discovery, leaving the two live luma checks pending.

### Enum requests

None.

## Wave 30 (W211)

Defect 141. The Batalha rebuild uses the projected church, Founder's Chapel,
Chapter House, Unfinished Chapels and the two cloister garths. The massing
has a raised clerestory and transept, nine pairs of flying buttresses,
stone terraces, pierced parapets, crocketed pinnacles, and a west portal
with six archivolt orders below a pointed tracery window. The Founder's
Chapel sits south-west and has a lower octagonal lantern. The Royal
Cloister to the north has open traceried bays, the lavabo and the Chapter
House. The Afonso V ranges keep two gallery tiers and the only terracotta.
The Unfinished Chapels have an open 20 m court, seven radial bay heads,
unfinished piers and a west portal. The masonry and coping use two
colours of the existing band-limited lioz texture.

Tomar has a separate Convento de Cristo replacement anchored on the
Charola's existing datum. It trims the enclosing relation around the
retained rotunda, adds the Manueline nave and lower choir, the carved
west window with an oculus, and the two-storey Great Cloister. The main
range follows the OSM outline and holes, with pitched roof strips and
plain repetitive openings. The ruined chapter house keeps its open
court. The Templar castle retains its existing ownership.

The Bom Jesus basilica has a granite columned portico, pediment, twin
open belfries with bulbous stone caps and crosses, a rendered cross-plan
body, tiled roofs and the front adro. The stair's existing anchor, yaw
and lower flights are retained. The final two sections use a 0.169 m
riser to meet the adro. The top landing is clear of the repeated shrine
geometry used on the earlier flights.

### Survey and working dimensions

- **Batalha.** The plans use features-v4 signed IDs, projected in the
  existing 88° registry frame. The 20 m Unfinished Chapels opening is
  measured from the inner ring of relation `-1632942`; the larger
  `444670163` way includes the radiating chapels and connecting vestibule.
  The Afonso V ranges have no explicit `roof:*` tags in the extract. The
  two stone tones, the Founder body and lantern at 20.25 m and 29.80 m,
  the 33.25 m nave terrace, the 25.50 m Chapter House terrace, the
  37.90 m pinnacle crest and the bay details are working exterior
  dimensions. The published 32.5 m measurement describes the interior
  vault. The lantern coping is 3.45 m below the central nave coping.
  [National inventory and south aerial references](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70099)
  [Marinha, architectural account and vault span](https://www.marinha.pt/conteudos_externos/Revista_Armada/PDF/2024/RA_599.pdf#page=22)
  [South elevation credited to the monastery](https://iconline.ipleiria.pt/server/api/core/bitstreams/33e68777-4171-4045-bded-aebec4bc7080/content#page=68)
- **Tomar.** The relation, Manueline nave, upper choir, unfinished
  chapter-house ruin and rotunda outlines come from features-v4. The
  Great Cloister is located on the south side of the choir based on the
  architectural plans. No closed Great Cloister hole is recorded in
  this relation, so its 21.6 × 22.5 m opening is drawn within the mapped
  wings as a working estimate. The seven mapped holes are preserved.
  The Chapter window opening is modelled at 1.63 × 3.15 m. The outer
  carving spans about 4.9 × 7.8 m including the cross, scaled by eye
  against the mapped 12.35 m choir frontage and the published
  elevation, with the oculus above. The masonry heights are also estimates.
  [Tomar municipal architectural guide](https://www.cm-tomar.pt/visitar/o-que-visitar/convento-de-cristo)
  [NOVA plan and exterior photographs](https://research.unl.pt/ws/portalfiles/portal/4111415/A_musica_no_convento_FINAL.pdf#page=109)
  [Tomar architectural inventory and plans](https://www.cm-tomar.pt/images/CMT/PDM_Discucao2020_Documentos/II.%20Elementos%20que%20acompanham%20o%20Plano/Relat%C3%B3rio%20de%20Fundamenta%C3%A7%C3%A3o/Anexo%20X.%20Estudo%20Patrim%C3%B3nio%20Arquitet%C3%B3nico.pdf#page=38)
- **Bom Jesus.** The anchor is the area centroid of `146373021`.
  The 81° axis and the mirrored façade placement follow its mapped
  west and side lines. Granite is used at the portico, pilasters,
  cornices, belfries and caps; the outer body has light plaster panels.
  The Confraria describes bulbous coruchéus and granite columns and
  provides photographs. The 38 m registry height is the brief's working
  value. The crosses reach 37.05 m above the model origin, or 40.15 m
  above the modelled threshold. A measured elevation is still needed
  to refine the tower heights.
  [Confraria, façade and belfry description](https://bomjesus.pt/bom-jesus/basilica/)
  [UNESCO, west-facing sanctuary](https://whc.unesco.org/en/list/1590/)

### Interfaces and reproduction

`LANDMARKS`, `createLandmark(id, ctx)` and `disposeLandmark(object)`
retain their signatures. The three enhanced records return
`THREE.LOD` roots with three shared-material tiers. The High distances
are 250/700 m at Batalha and Tomar, and 220/650 m at Bom Jesus.
`readLandmarkSurvey(featuresDir = 'data/features-v4')` returns the
unrounded, sourced zone coordinates, areas and owner cells.
`localSurvey(sites)` converts them to centimetre-rounded landmark-local
rings.

```powershell
node client/landmarks/audit/w211-data.mjs
node client/landmarks/audit/generate-survey.mjs --check
$landmarkFiles = @(rg --files test/landmarks -g '*.test.js' | Sort-Object)
node --test --test-concurrency=1 @landmarkFiles
node test/landmarks/elevations.mjs before
node test/landmarks/elevations.mjs after
node test/landmarks/elevations.mjs timing
```

The elevation CLI accepts a national landmark ID after the phase for a
single site. It uses the geometry adapter or a local ESM copy selected
with `PT1TO1_TEST_THREE`. The W211 evidence contains 32 four-pixels-per-metre
images, including the cut west elevation from the Tomar courtyard, with
matching frames, a 10 m grid and red OSM plan traces. The old Batalha is
built from `ab7ef71`. The two generic baselines use the v10 baked
footprints and wall/roof elevations as simplified prisms. The Charola is
present in both Tomar image sets and is counted separately from the
convent budget. [Images and measurement data](../../test/landmarks/evidence/w211)

### Verification

| Landmark | Near triangles / draws / p50 ms | Middle | Far |
|---|---:|---:|---:|
| Batalha | 56,840 / 37 / 11.63 | 13,424 / 34 / 2.27 | 2,936 / 29 / 1.01 |
| Convento de Cristo | 20,196 / 67 / 18.40 | 9,456 / 65 / 11.08 | 2,320 / 58 / 4.88 |
| Basílica do Bom Jesus | 5,692 / 33 / 0.83 | 3,032 / 29 / 0.65 | 1,216 / 26 / 0.32 |

These are CPU geometry construction timings under concurrent desktop and
test load, ten measured builds per tier after three warm-ups, excluding
material creation and GPU work. In a separate alternating, same-process
Batalha run (12 pairs of 80 builds), the old single-tier factory measured
wall 0.29/1.02 ms and thread CPU 0.39/0.59 ms p50/p95. The new three-tier
factory measured wall 5.93/13.09 ms and CPU 5.86/7.80 ms. The candidate to
baseline ratios were 20.21/12.87 on the wall clock and 15.13/13.28 for
thread CPU. The paired measurements include build and disposal.
[Timing measurements](../../test/landmarks/evidence/w211/timing.json)

The Batalha primary-massing footprints and Royal Garth raster measured
0.9914–1.0000 IoU with the OSM controls. The largest raster centroid
error was 1.9 cm at the Unfinished Chapels. This compares the traced primary
volumes, without the projections of ornamental trim. All nine double
flights had at least 2.08 m clear between their arch profiles at 55% of
the span. Fifty distinct pinnacle tips were projected at 4 px/m, of which
37 cleared every nearer silhouette bounding box in the south elevation.
The west opening is 2.88 times as tall as it is wide. Terracotta is used
only on the Afonso V roof.

Tomar's combined convent and rotunda have 0.921 plan IoU against the OSM
relation. All seven mapped court centres and the Great Cloister centre
are uncovered. The nave and the unmodified Charola wall plane agree
within 1 mm in the model. At Bom Jesus the tower centres are symmetric in
the model, and the façade bearing is 261°. Its threshold is 408.142 m
ASL vs 408.134 m in the v7 open ground field. The foundation extends
0.742 m below that terrain sample. The v10 stair deck and adro stand at
408.107 and 408.092 m ASL, a 0.015 m difference. [Geometry measurements](../../test/landmarks/evidence/w211/metrics-after.json)

Node 24.19.0 passed 79 of 79 national landmark tests with explicit
test-file arguments. The directory argument alone produced
`MODULE_NOT_FOUND`. The targeted model and fidelity replay after final
profile changes passed 42 of 42. The follow-up south-elevation occlusion
test passed all four W211 fidelity checks. The survey generator reproduced
all 630 rows and the 12 camera poses passed the complete QA schema. All
16 before/after image pairs decoded and matched dimensions.

The serial repository run selected 191 registered test files and exited
with five failing leaf tests outside W211 and two corresponding parent
failures. The Ground waterfront test at Ribeira reported 1.086× wall
time and 1.081× thread CPU against limits of 1.055× and 1.020×.
The Landscape pre-migration cliff buffer hashes differed at Marinha,
Benagil, Peniche and Piedade. The national landmark tests reported no
failures in that run.

```powershell
$suiteFiles = @(rg -l 'node:test' test client pipeline shared tools server -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
node --test --test-concurrency=1 --test-reporter=dot @suiteFiles
```

### Integration requests

The existing v10 bake continues to mount the models. Newly claimed
building rows will still draw their generic geometry until the matching
flag updates reach the relevant L0/L1 tiles. The owner cells below are
derived from the source bbox-centre, using the Wave 7 audit method.

| Registry record | Newly claimed OSM building IDs | Owning L2 cells |
|---|---|---|
| `mosteiro-da-batalha` | `444670166` | `0/-8/-1` |
| `convento-de-cristo` | `-6826254`, `946166088` | `0/-4/-1` |
| `convento-de-cristo` | `-6826253`, `462184108` | `0/-3/-1` |
| `basilica-do-bom-jesus` | `146373021` | `0/-3/25` |

The Charola keeps `462184109` and the stairs keep `1539539849`.
The [camera file](../../test/landmarks/evidence/w211/wave31-landmarks.json)
is in the owned evidence directory. It retains the eleven brief poses
and adds an elevation check from the Santa Bárbara court. Recheck the
Gothic depth, the Convento west window and the stair approach in the
integrated client after refreshing those four cells. This pass used
offline orthographic geometry and left streaming, texture appearance and
GPU timing for the architect's isolated browser captures.

### Upper stair and Unfinished Chapels follow-up

At `bomjesus-upper-stair-eye`, a vertical double-sided ray from 398.00 m
ASL missed both national models and the local v10 Ground and Buildings
geometry. The Ground faces under the origin were `gnd.terrain` at 396.282 m
and `gnd.sett` at 396.317 m. The pitched camera ray found the front edge
and underside of the last Baroque terrace about 3.5 m from the camera.
The underside was at 400.358 m ASL in the incoming model and 405.062 m ASL
at HEAD. The granite box was instance 1432 of the stairway batch from
`country.js`. The engine's nearest model entries were the two national
Bom Jesus landmarks.

The stair now uses the v10 ground profile to grade its landings, with
continuous masonry under its 573 treads and both branches of the Baroque
section. The last Baroque terrace sits at 398.098 m ASL. The top terrace
and adro tops meet at 408.092 m ASL. The adro has a masonry retaining
volume with both balustrades contained in the footprint. The regression
probes 359 positions per basilica LOD, with 2 m spacing on the flight
centrelines and additional landing probes. It also tests the capture
position at both eye heights.

At Batalha, the disconnected outer bands at local y = 18.5 m are removed
and the buttress stumps now start in the drum masonry. Their tops and the
open octagonal enclosure retain their dimensions.

The four-cell refresh was exercised in `logs/w211-v10-refresh` using the
production v10 enrichment directory, `data/enrich-v2`. The cell and
remote COS fingerprints match the existing receipts. All six building
claims switched to `BF.LANDMARK`, across five L0 files and four L1 files.
All 1,024 L0, 64 L1 and four L2 tiles are published by the forced command.
The L2 hashes match v10, so the existing L3 tiles are reusable. The three
parent tiles, four cell receipts and four aggregate metadata files are
included in `logs/w211-v10-backup-files.txt` for the architect.

### Enum requests

None.

## Wave 30 (W215)

Defect 146. The national factory builds three detail tiers for Jerónimos,
Cristo Rei and Castelo dos Mouros. The tiers share each site's original
registry origin and yaw. The High handoffs are 300/800 m, 400/1,500 m
and 250/700 m, respectively.

### Survey controls and working dimensions

**Jerónimos.** The church and monastery use the signed features-v4
relations `-11318402` and `-11318401`. The mapped church spans
95.49 m in local X, with a rectangular chancel beyond the transept.
The south chapel follows the deeper mapped transept projection. The
cloister sits within the monastery outline, with two arcades, lower
tracery screens and a setback at the upper tier. The OSM garth spans
41.63 × 41.76 m. The outer gallery line is tied to a working width of
about 55 m and the opening uses the exact chamfered ring. The separate
courtyard building `-11317880` retains its generic representation.

The study of the church gives about 24 m for the church body and
documents tiles above the nave vault. The model uses a low tiled
nave roof, stone parapet and terraces at the shoulders, and hipped
terracotta on the conventual wings. The documented south portal has
two leaves, a central figure, tympanum, upper window and canopied
figures. The geometry uses a 12 m × 32 m working envelope, centred
in the middle bay around local (76.4, 18.06). The 50 m registry
reference comes from the structural study of the bell tower. The
dome and lantern crown reach local y = 49.45 m and the cross y =
51.00 m, or 49.94 m to the cross from the modelled tower threshold.
The tower is centred on the brief's west-entrance waymark, local
(42.226, 12.215), supported by the church survey plan. The waymark
precision and the cupola details are working estimates. The
neo-Manueline museum pavilion sits on the 21.34 m mapped south
projection. The existing museum report records the shortened crown
after 1939. The model uses an estimated 35.8 m from the adjacent
pavement to its tip, with a clock, lantern and corner pinnacles.

[Monument operator and stone](https://mosteirojeronimos.torrebelem.gov.pt/mosteiro-dos-jeronimos) ·
[Church plan and nave roofing, Lourenço, Oliveira and Roque](https://bibliotecadigital.ipb.pt/server/api/core/bitstreams/6ad18bcf-0f1c-481f-b04a-4954ebc21f9d/content#page=4) ·
[50 m bell tower, structural assessment](https://bibliotecadigital.ipb.pt/server/api/core/bitstreams/08a28489-c017-49da-995b-2f70e0548fd5/content#page=2) ·
[Portals and aerial views, national inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70631) ·
[South elevation and portal, Revista da Armada](https://www.marinha.pt/conteudos_externos/Revista_Armada/PDF/2024/RA_598.pdf#page=23) ·
[Museum pavilion sequence](https://backend.museusemonumentos.pt/uploads/PROGRAMA_MUSEOLOGICO_MNA_8_21517c4b32.pdf#page=49)

Jerónimos uses the v10 L0 facets at the footprint perimeter, sampled
at most 2 m apart. The church centroid is 11.23 m ASL in v10 and
21.87 m in the v7 DSM. The façade follows the v10 plaza grade with
a 0.56 m skirt. Offline vertical rays into built Ground terrain,
roads and areas, 0.18 m out from the south façade segments, put the
top of the skirt 0.114–0.214 m above the surface over 154 samples.

**Cristo Rei.** The Sanctuary documents four porticoes, 82 m of
pedestal, a 28 m statue, a 28 m fingertip span, a 4.05 m head and
a 25 m base side. The mapped outline `87891338` spans 24.72 ×
24.61 m in the registry frame. The plinth is 24.80 × 24.80 m and
the 110 m height follows the Sanctuary's dimensions over the OSM
`height=103` tag. The corner legs taper around open slots with
rounded heads. Their opening profile, the chapel entrance and
guardrail construction are modelled from the Sanctuary's photographs
and visit, with working dimensions. The rendered v10 ground varies
from 116.08 to 119.14 m ASL at the plinth corners. The retaining band
uses the sampled perimeter, with its foot 0.30 m below those four
corners, and the entrance steps lead down to the plaza. The robe,
sleeves, head, hands and heart have sculpted geometry. The arm axis descends about 4°
towards the palms as a photographic estimate. The face is local +Z,
which the 180° registry yaw sends to grid north, approximately
359.35° true at the monument. The Sanctuary confirms the facing
towards Lisbon. [Official dimensions and exterior](https://cristorei.pt/o-santuario/o-monumento/exterior/) ·
[Sanctuary virtual visit](https://cristorei.pt/visitas/visita-virtual/)

**Castelo dos Mouros.** The 121 source vertices of inner curtain
`169389713` carry the exact centreline. The 1 m and 2 m profiles
are sampled in v7 and registered to the v10 terrain facets, with
separate elevations for both edges of the 1.6 m wall. This correction
is material at the summit and the keep. The foundation subtracts
0.60 m from the registered edge grades. The main gate uses the node
shared with building passage `423286836`. The Porta da Traição is
aligned with node `12780152863` and the mouth of connecting footway
`1380472395` on the curtain. Open arches preserve both passages.
Ten mapped tower and cubelo footprints seat on the same v10 facets.
The wall walk, 4.65 m working curtain height before parapet, heights
of individual towers, crenellation spacing and six granite outcrops
are visual estimates. Torre Real reaches 452.91 m ASL in the model
and is its highest masonry. [Operator's site plan and photographs](https://www.parquesdesintra.pt/media/k32p00j4/mouros_pt.pdf#page=2) ·
[Porta da Traição](https://www.parquesdesintra.pt/pt/parques-monumentos/castelo-dos-mouros/recantos/porta-traicao/) ·
[Torre Real and the enclosure](https://www.parquesdesintra.pt/pt/planear-a-visita/roteiros/1000-anos-de-sintra/)

| Ground control | v7 DSM (m ASL) | v10 decoded grid and built terrain (m ASL) |
|---|---:|---:|
| Torre Real centroid | 447.92 | 438.90 |
| Keep centroid | 432.64 | 423.81 |
| Main gate | 432.06 | 426.64 |

### Interfaces and verification

`createLandmark(id, ctx)` returns a `THREE.LOD` root for these
three IDs. `disposeLandmark(object)` disposes its levels and shared
materials. `readW215Survey(id, featuresDir = 'data/features-v4')`
resolves the typed OSM records, area centroids and L2 cell owners in
the registry frame. `collectW215Data()` also reads the v7 and v10
elevations and the baked feature bindings. The generated
`w215-plans.js` contains 64,679 bytes of outlines and elevation
stations, within an 80 KiB survey budget. Meshes are constructed
procedurally at runtime. Map data © OpenStreetMap contributors,
ODbL. [OpenStreetMap licence](https://www.openstreetmap.org/copyright)

```powershell
node client/landmarks/audit/w215-data.mjs --check
node client/landmarks/audit/generate-survey.mjs --check
node test/landmarks/elevations.mjs before w215
node test/landmarks/elevations.mjs after w215
node test/landmarks/elevations.mjs timing w215
$landmarkFiles = @(rg --files test/landmarks -g '*.test.js' | Sort-Object)
node --test --test-concurrency=1 @landmarkFiles
```

The 4 px/m plans and four elevations use the projected grid axes and
identical frames before and after. The red overlay is OSM. Baseline
captures were made before editing the three factories and replayed
through the shaded rasterizer from `ffcd59d`. Placement scores
compare surveyed primary massing to its projected mesh envelope.
The previous Jerónimos had 0.477 church and 0.181 monastery IoU,
with a 15.91 m error at the church centroid. The replacement scores
1.000 and 0.9996, with a coincident raster church centroid and a
garth 100% open to the sky. The bell tower centre meets the waymark
and the portal crown reaches local y = 34.85 m, above the 27.40 m
church roof. Cristo Rei measures 110.00 m tall and 28.00 m across
the arms. Its rail top is at 82.00 m and the portico centrelines
remain open for 82.9% of the pedestal height on all four faces.
The Mouros curtain deviates at most 0.64 mm from the source trace.
All ten primary tower volumes align within the 0.25 m raster
resolution. The wall underside lies 0.495–0.679 m below v10 terrain
at 1,221 centreline checkpoints outside the two gates.
[Plans, elevations and metric JSON](../../test/landmarks/evidence/w215/)

| Landmark | Near triangles / draws / p50 ms | Middle | Far |
|---|---:|---:|---:|
| Jerónimos | 41,064 / 46 / 3.75 | 14,880 / 40 / 1.96 | 2,844 / 17 / 0.78 |
| Cristo Rei | 5,968 / 35 / 0.68 | 2,608 / 23 / 0.36 | 792 / 17 / 0.15 |
| Castelo dos Mouros | 18,704 / 27 / 4.91 | 8,424 / 25 / 2.28 | 2,388 / 23 / 0.63 |

These are adapter triangle counts and CPU build timings from Node
24.19.0 under shared desktop load, after three warm-ups and ten
timed builds per tier. A separate twelve-pair run against `ffcd59d`
measured root build and disposal, including all three candidate
tiers. The paired wall p50 in ms was 1.259 → 4.208 at Jerónimos,
0.029 → 0.802 at Cristo Rei and 0.346 → 6.072 at Mouros, or
3.34×, 28.13× and 17.55× respectively. Thread CPU p50 was
1.313 → 4.542, 0.032 → 0.895 and 0.323 → 6.344 ms, respectively.
GPU timings and integrated appearance require the architect's
browser captures. [Paired timing data](../../test/landmarks/evidence/w215/timing.json)

### Test results

The final targeted run passed 100 tests in 22.19 s, including the
87 explicit national landmark tests and 13 night-lighting tests.
The geometry budgets, placement tolerances and equivalent Heritage
mask audit passed. The original 630 placement rows and W215 survey
data reproduce byte for byte. All 15 before/after image pairs decode
at matching dimensions.

The serial repository run selected 197 test entry points and reported
2,309 passes, six failures and two skips in 665.96 s. The three
Building failures were reference buffer hashes at Baixa, Funchal Sé
and Funchal Avenida Arriaga. Ground exceeded the paired waterfront
budget at Ribeira (1.073× wall, 1.056× CPU) and Gaia (1.108× wall,
1.077× CPU), and the parent benchmark was counted as failed. The
two skips were missing raw Copernicus TIFFs. The repository run
preceded the final extension of the Cristo Rei plinth into the
slope. The targeted tests and evidence were rerun with the
seated plinth.

```powershell
$suiteFiles = @(rg -l 'node:test' test client pipeline shared tools server -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
node --test --test-concurrency=1 @suiteFiles
```

### Integration requests

The existing v10 L0 tiles contain generic buildings at the six
Mouros tower IDs and generic wall ways `169389713`, `199880120`,
`1225443482` and `1225443483`. Only the inner curtain was verified
against the model geometry and is masked while its landmark root
is active. The outer circuit, fragments and ruined chapel retain
their generic treatment. The Mouros record moves from `structure`
to `replace` for `1380449231`, `170825489`, `170825487`,
`1380449229`, `1380449230` and `1380604532`, all in L2 owner
`0/-14/-12`. Generic tower meshes in the published tiles can overlap
the new model until a cell refresh assigns their landmark flags.
Jerónimos and Cristo Rei keep their existing claims in cell
`0/-12/-14`. No tile refresh was run.

Cristo Rei belongs to L0 tile `0/0/-177/-214`. The selector drops
the anchor tile at approximately 1,146 m flying toward Praça do
Comércio on High and 1,882 m on Ultra. Along grid north those
distances are 1,375 m and 2,015 m. This is a horizontal-distance
probe of the tile selector. The 1,500 m High far tier therefore
cannot keep the statue visible from Praça do Comércio. A separate
landmark stream or parent-level representation would let the skyline
tier survive the tile handoff.

The ten [integrated camera controls](../../tools/qa/cameras/wave31-landmarks-2.json)
are already present. The south portal, southwest bell tower and
aerial cloister poses inspect the church ornament and open garth.
The three Cristo Rei views cover both portico openings and the
river-facing statue. The Keep and Sintra and Pena aerial poses show
the main curtain and Torre Real. Use the existing camera dates,
heights, headings and weather when comparing screenshots.

### Enum requests

None.

## Wave 30 (W231)

### Wave 32 (W231) survey and models

The three national registry IDs keep their projected anchors and yaws. Each
factory returns an ordinary three.js LOD with shared palette materials and
the existing quality multipliers and hysteresis. No ground or terrain shader
samplers were added.

- **Torre de Belém.** The lioz plinth follows way `1386969006`. The
  polygonal bastion, open casemate lightwell, keep and upper gallery use
  signed relations `-19133567`, `-20078925`, `-20078782` and
  `-20078783`. The foundation runs from −0.85 to +1.58 m ASL and the
  top of the ribbed turrets reaches ≈29.7 m ASL. The four-storey keep's
  seven-bay south loggia looks over the Virgin's niche on the bastion
  terrace. The near tier adds the flared crosses and inset stone shields
  on the merlons, armillary spheres, rope moulding, sixteen casemate
  apertures and the north-west rhinoceros corbel. The six bastion turrets
  and four tower turrets keep their silhouette through all tiers. The
  anchor's v10 ground is 1.68 m ASL, so the model now uses the sea datum
  and reaches into the water. It uses the game's sea level.
  [National inventory and photographic survey](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=323060)
  [Património Cultural architectural account](https://www.patrimoniocultural.gov.pt/pat_mun/torre-de-belem/)
  [RTP archival exterior and interior survey](https://arquivos.rtp.pt/conteudos/torre-de-belem/).
- **Santuário de Fátima.** Way `1029122076` and relation `-13774232`
  describe the same Rosary basilica outline. Way `359248783` is the
  nave roof part. The curved colonnade controls are `359248784` and
  `359248785`; `359248786/787` trace the stair terraces and
  `159969941/943` trace the two returns. The open belfry sits above
  the stepped classical facade. A ribbed gilded-bronze crown and a cross
  with faces in the shared glass palette top out 65.00 m above the
  modelled threshold. The mapped belfry tag says 60 m. The
  threshold, bays, altars and cornices use working
  dimensions. The two arms have ≈200 columns and half-columns, fourteen
  altar panels and seventeen simplified statues in the near tier.
  The paved Recinto follows `-5341110` and its centre island. The
  Capelinha with its modern roof and the Trinity Basilica keep their
  independently streamed Centro entries for `159968550/1258380904`
  and `159968551`. The regional Trinity geometry provides the circular
  walls, entry and roof beams. The national model supplies the
  125 m circular roof surface at ≈368.75 m ASL, the top of the regional
  drum on v10. The shared roof primitive and shell remain at the same
  datum across the three national tiers.
  [Sanctuary architectural and photographic survey](https://www.fatima.pt/pt/pages/lugares-de-culto-e-oracao)
  [Ourém urban plan and chapel canopy history](https://www.ourem.pt/wp-content/uploads/2018/07/Relat%C3%B3rio-de-Plano-de-Urbaniza%C3%A7%C3%A3o-de-F%C3%A1tima.pdf#page=14).
- **Aqueduto das Águas Livres.** Raw PBF way `95408926` contains
  nodes `293280878`, `293280880` and `1106335230`. It measures
  942.09 m against the published 941 m. The gallery, patrol walks and
  parapets meet at the 597.14 m kink. The arcades have 14 pointed and
  21 semicircular openings. Estimated pier stations and widths are
  tied to the bend and reconstructed from the mapped alignment and
  v10 valley profile. The Arco Grande opening is 29.00 m wide and its
  intrados reaches ≈65.20 m above the lowest measured ground.
  Nine samples across each pier footing set its base 0.65 m below
  the lowest local v10 surface. The DEM lows around the Arco Grande
  agree to 0.014 m (33.448 m in v10 at station 382.5 m, versus
  33.434 m in the v7 DSM). At station 41 m the DSM is 1.86 m above
  v10. On the north-west shoulder (station 918.14 m) the v7 open
  field is 1.42 m below v10. At the north-west endpoint (942.09 m)
  v10 is 104.00 m, the v7 open field 102.03 m and the DSM 104.65 m.
  The last approach meets that hillside; the gallery roof ends at
  ≈102.85 m. The published overall length and central clear span
  guide the proportions. Individual springings and the shallow
  longitudinal grade still lack survey elevations.
  [Santa Isabel and Campolide parish description](https://www.jf-campolide.pt/patrimonio/)
  [EPAL historical gallery record](https://www.epal.pt/X-arqWeb/Result.aspx?id=131529&type=PCD)
  [EPAL architectural catalogue entry](https://baroqueart.museumwnf.org/database_item.php?id=monument%3Bbar%3Bpt%3Bmon11%3B27%3Bpt).

### Interfaces and verification

`LANDMARKS`, `createLandmark(id, ctx)` and `disposeLandmark(object)`
retain their signatures. The High handoffs are 180/520 m, 240/680 m
and 580/930 m, respectively. `alcantaraBays()` returns the 35 records
`{ from, to, start, end, rise, pointed }` in metres of stationing.
`bindLandmarkPaving(THREE, root, mesh, rings, mapUV, meshKey = 'gnd.calcada')`
accepts the source terrain key for the Recinto. The terrain path keeps
unclipped interior facets, clips boundary fragments in their existing
planes and updates the same geometry when source tiles arrive or leave.

```powershell
node test/landmarks/w231-survey.mjs
node test/landmarks/w231-survey.mjs --write
node --test --test-concurrency=1 test/landmarks/w231-fidelity.test.js
node test/landmarks/w231-evidence.mjs before
node test/landmarks/w231-evidence.mjs after
node test/landmarks/w231-evidence.mjs cameras
node test/landmarks/w231-evidence.mjs timing
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

The evidence harness compares the geometry at `2f7c368` with the candidate
in sixteen matched plan and elevation images (four pixels per metre).
The South Fátima elevation is clipped in front of the Trinity Basilica
to show the Rosary facade and colonnades. The campus plan and side
elevation retain both existing Centro landmarks. The before render
includes the overlapping generic v10 footprints for the newly claimed
IDs. These are CPU geometry renders. [Evidence, camera JSON and timings](../../test/landmarks/evidence/w231/)

The Belém plinth IoU is 0.99994, centroid error 0.001 m. Bastion IoU is
0.99980. The Rosary basilica outline and both colonnade roofs have IoUs of
0.9999, 0.9994 and 0.9995 and centroid errors of 0.003, 0.003 and 0.007 m.
Each audited footprint axis is within 2°. The aqueduct's segment bearings
are within 0.02° of both OSM legs and its measured centre is within 0.02 m.
The Recinto conforms to 6,706 terrain fragments covering 25,129 m² in two
tiles, raised 1.5 cm, with a residual below 0.01 mm at triangle centroids.
The Fátima and Trinity anchor elevations agree to the centimetre across
v5, v6, v7, v8 and v10. In a separate in-memory bake and codec check,
all 16 Belém parts (two owning L0 tiles) and all 20 Fátima parts (one
owning L0 tile) resolved to their intended landmark IDs and carried
`BF.LANDMARK` after encoding and decoding. The 36 real features
classified with zero fallbacks in 1.807 s of wall time for the check.

| Landmark | Near triangles / draws | Middle | Far |
|---|---:|---:|---:|
| Belém | 25,024 / 29 | 8,400 / 24 | 4,624 / 16 |
| Fátima, streamed | 37,571 / 46 | 26,815 / 43 | 12,211 / 34 |
| Águas Livres | 8,134 / 5 | 3,654 / 4 | 2,182 / 3 |

Fátima includes 6,706 Recinto triangles and one draw per tier once both
terrain tiles are visible. The previously streamed Centro models are
counted separately. No WebGL browser or GPU timing was run.

| Landmark | L0 thread CPU p50 before → after | L0 thread CPU p95 before → after | Factory thread CPU p50 before → after |
|---|---:|---:|---:|
| Belém | 20.83 → 20.83 ms | 26.00 → 23.50 ms | 0.37 → 5.25 ms |
| Fátima | 18.17 → 15.50 ms | 20.83 → 18.33 ms | 0.48 → 6.59 ms |
| Águas Livres | 26.00 → 26.00 ms | 28.67 → 31.17 ms | 2.93 → 3.54 ms |

These are paired Node measurements under desktop load. Each tile
variant used 108 freshly decoded v10 controls, including applicable
bake flags. Both variants used the same live worker builders for
terrain, roads, areas, water, buildings and buffer merging. The
separate factory comparison used 1,536 builds and disposals per
variant against `2f7c368`, including all three candidate tiers.
L0 CPU stays within +10% at both percentiles. The factory adds
4.88 ms, 6.11 ms and 0.61 ms at the median. Adding the measured
component medians indicates ≈23% and ≈18% higher combined CPU at
the Belém and Fátima anchors. The Fátima factory timing excludes
arrival-time Recinto clipping, which took 12.48 ms wall time for
the neighbouring tile arrivals in the final targeted run.

On Node 24.19.0, the final targeted landmark and Tomar paving run passed
59 of 59 tests in 4.579 s. The full command took 882.746 s and reported
2,499 passed, two failed and two skipped (2,503 total). Both failures
were the national placement fixture against the concurrent regional
registry additions:

- `placement-audit.test.js` — `Expected values to be strictly equal: 630 !== 642`.
- `survey-generation.test.js` — `Missing survey controls for` the three
  added Arrábida entries and nine added Sul entries (Elvas, Santa
  Catarina, Rocha, Três Irmãos, Belharucas, Acoteias, Falésia, Dona Ana
  and Arrifes).

### Cameras

```json
[
  {"name":"belem-waterfront-eye","lat":38.6920001,"lon":-9.2153698,"h":3.47,"yaw":2.2688,"pitch":0.1357,"time":15.5,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"belem-tower-aerial","lat":38.6907428,"lon":-9.2151845,"h":60,"yaw":0.5767,"pitch":-0.3944,"time":15.5,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"fatima-esplanade-eye","lat":39.6313755,"lon":-8.6729536,"h":343.16,"yaw":-0.8026,"pitch":0.3131,"time":15.5,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"fatima-sanctuary-aerial","lat":39.6304643,"lon":-8.6729445,"h":412.99,"yaw":-0.4109,"pitch":-0.2125,"time":15.5,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"fatima-recinto-and-trinity","lat":39.6337544,"lon":-8.6770228,"h":425.39,"yaw":-2.3545,"pitch":-0.1788,"time":15.5,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"alcantara-valley-floor","lat":38.7295526,"lon":-9.1692645,"h":40.75,"yaw":2.1591,"pitch":0.5057,"time":15.5,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"alcantara-arcade-aerial","lat":38.7309896,"lon":-9.1669472,"h":118.07,"yaw":1.9554,"pitch":-0.1375,"time":15.5,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"}
]
```

### Integration requests

- Rebake and publish L2 cells `0/-12/-14` and `0/-6/-1` before the
  integrated render check. The current v10 tiles have generic geometry
  for two newly claimed Belém parts and fourteen newly claimed Fátima
  parts. The exact ownership tests exercise the normal baker lookup.
  Trinity, the Capelinha and the unclaimed outdoor altar keep their
  separate ownership. The aqueduct is a structure with no replacement
  flags and has no tile bake dependency.
- Capture the seven poses against the refreshed tiles. The June
  aerial at Belém includes the river facade. The wider Fátima pose
  covers the entire Recinto with the low Trinity mass. The valley
  pose looks towards the centre of the Arco Grande.

### Enum requests

None.

## Wave 30 (W235)

### Wave 32 integration

The audit generator reproduces 642 placement controls from the legacy
snapshot and the local OSM features-v4 extract. The 630 existing rows are
byte-identical. The Lisboa controls use the W233 survey seeds with a 300 m
search radius in zone 0. Convento Novo and Convento Velho use polygon
centroids. Portinho uses node `5891840385` directly. The nine southern
controls come from `collectW234Controls(featuresDirectory)`. Belém, Fátima
and the Aqueduct retain their existing national rows. The national placement
and reproduction tests keep their original assertions.

Distances are from the projected registry origin to the centimetre-rounded
fixture control. The placement limit is 5 m. OSM data © OpenStreetMap
contributors, ODbL. [OSM attribution](https://www.openstreetmap.org/copyright)

| Registry ID | Primary OSM control | Origin offset (mm) |
|---|---|---:|
| `convento-da-arrabida` | `a/677923368` | 4.123 |
| `convento-velho-da-arrabida` | `b/677906804` | 2.079 |
| `portinho-da-arrabida` | `p/5891840385` | 0.547 |
| `muralhas-seiscentistas-de-elvas` | `l/741062184` | 3.067 |
| `fortaleza-de-santa-catarina` | `l/1144636066` | 3.355 |
| `rochedos-da-praia-da-rocha` | `a/1246173352` | 2.999 |
| `rochedos-dos-tres-irmaos` | `a/799801610` | 5.852 |
| `arribas-das-belharucas` | `a/129584051` | 4.468 |
| `arribas-da-falesia-acoteias` | `a/677024792` | 2.403 |
| `arribas-da-praia-da-falesia` | `a/675161585` | 4.755 |
| `rochedos-da-dona-ana` | `p/1904336139` | 0.349 |
| `leixoes-dos-arrifes` | `a/1252144318` | 5.835 |

Heritage assigns the 17 Elvas ways and the one Santa Catarina way to their
landmark-specific fallback batches. The Node regression test mounts and
removes the landmark roots on separate groups from their wall tiles. Its
Elvas, Santa Catarina and Monsaraz line counts are 18/2/2 before mounting,
1/2/2 with Elvas mounted, 1/1/2 with both mounted and 18/2/2 after removal.
It also verifies that L1 mounts and other zones do not activate the masks.

The read-only v10 probe exercised the wall builder with and without both
masks in every L0 tile intersected by the selected survey ways at each
site. The counts include clipped line records, so a way can contribute more
than once. Elvas was 200 → 163 across six tiles and Santa Catarina was
3 → 0 across two tiles. The two Monsaraz tiles stayed at 38 → 38.

The existing interfaces are `generateSurvey(featuresDirectory = defaultFeatures)`
returning a promise of fixture rows, `formatSurvey(controls)` returning JSON,
and `maskedLineIds(zone, activeLandmarks, level = 0)` returning a set of signed
OSM way IDs. The audit CLI accepts an alternate feature directory after
`--check`. The Heritage runtime continues to read the tile-local wall alias
and the active L0 root.

```powershell
node client/landmarks/audit/generate-survey.mjs --check
node --test --test-concurrency=1 "test/landmarks*/**/*.js" "test/heritage/**/*.js" client/landmarks/sul/wave7.test.js client/landmarks/lisboa/wave7-registry.test.mjs
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

Node 24.19.0 passed all 1,015 landmark and Heritage tests in 99.532 s.
The full serial suite took 788.080 s and reported 2,502 passes, zero
failures and two skips out of 2,504 tests. The standalone fixture check
verified 642 rows in 2.575 s. Verification uses decoded tiles and Node
geometry and lifecycle tests. For host replay, use the Elvas and Santa
Catarina eye-level poses in the southern camera list. [W234 cameras](sul/NOTES.md#wave-30-w234)

### Integration requests

The read-only audit resolved the exact claimed buildings from OSM,
calculated each bake owner from the shell's bounding-box centre and looked
up the signed IDs and `BF.LANDMARK` in the published v10 tiles. The L1
counts include shells of at least 40 m².

| Scheduled L2 cell | Site | Stale building rows in L0 / L1 |
|---|---|---:|
| `0/-12/-14` | Belém | 2 / 0 |
| `0/-6/-1` | Fátima | 14 / 14 |
| `0/-10/-17` | Convento Novo, Convento Velho and Portinho | 52 / 27 |
| `0/-5/-35` | Santa Catarina | 2 / 2 |

The four scheduled cells cover the replacement render changes. An
additional refresh of `0/10/-11` would publish Elvas line ownership
metadata. All 17 ways are already present there, and 37 L0 and 23 L1
records would gain `line.landmarkId`. The runtime wall aliases work on
the existing v10 records. Santa Catarina's scheduled refresh also picks
up the metadata for its three L0 records and one L1 record. The other new
southern entries are structure models. Refresh `places.json` with the
next publication. The v10 index contained zero of the 12 new landmark
rows. W235 made no tile, feature or place-index writes.

### Enum requests

None.

## Wave 30 (W245)

National LOD roots synchronously build the tier at the mounted camera distance. The
same r170 LOD thresholds, zoom and 10% return hysteresis select tiers thereafter.
The first render uses the original hysteresis state even if the camera moved while
the tile was staging. A selected missing tier is built and its world matrices are
updated before Three.js submits its children to the render list. The idle queue
attempts one complete tier per callback, with at least 4 ms of reported idle time
for middle and far tiers and 12 ms for near tiers. An individual synchronous
builder may take longer than the reported idle time. Hosts without
`requestIdleCallback` build on selection. Late streamed meshes receive the usual
landmark shadow flags and material registration. A disposal event from an
initially mounted, model-owned geometry covers the tile adapter's resource sweep
and releases subsequently created tiers and unused palette materials.
[Three.js r170 LOD](https://github.com/mrdoob/three.js/blob/r170/src/objects/LOD.js)
[Three.js r170 render traversal](https://github.com/mrdoob/three.js/blob/r170/src/renderers/WebGLRenderer.js#L1260-L1366)

The national palette shares lioz, granite, terracotta and azulejo maps across live
materials using the same Three.js implementation. A map key includes its kind,
pixel size and anisotropy. Each material releases its reference on disposal, and
the last reference releases the GPU texture. After all live references are
released, a later mount creates a new texture. Stone mip pixels remain cached.
Materials remain per model because the floodlight uniforms and datum belong to
the model. Regional palettes retain their existing ownership and filtering.

Instance batches grow typed matrix arrays and copy the used range in bulk. Matrix
composition retains the existing Three.js transform and normalisation order.
`finish()` merges compatible opaque sibling meshes after generating wall footing
attributes. It preserves primitive order within each batch, indexed winding, UVs,
normals and the local footing datum. The union bounding box constrains the batch
radius to the national registry radius or the shared builder's 160 m default.
Named parts and named geometries remain independently addressable. Transparent,
callback-driven, custom-state and incompatible attribute layouts retain their own
meshes.

### Interfaces

```js
createLandmark(id, ctx)                         // THREE.Group or THREE.LOD
prepareLandmarkLevels(object)                    // Same root with all national tiers materialised
disposeLandmark(object)                          // void
new ModelBuilder(THREE, materials, name, modelRadius = 160)
makeMaterials(THREE, palette, uNight, { reach, roof, sharedMaps = false } = {})
acquireLandmarkTexture(THREE, kind, size, anisotropy, create) // { texture, release() } or null
```

`ctx.landmarkDistance` optionally supplies the initial effective distance in
metres. Existing streamed calls derive it from `ctx.camera`, `ctx.origin`,
`ctx.e`, `ctx.n` and `ctx.groundZ`. Inspectors that require every tier call
`prepareLandmarkLevels` before traversing. Builder radii of zero disable plain
mesh merging. The shared material option expects the map settings to stay fixed
for the lifetime of the material.

### Measurements

Node 24.19.0 paired each candidate with the four baseline files from `ae94f48`
in the same process, using the rest of the same workspace for both. The mount
probe alternated nine runs per variant after nine warmups at 560 m on High.
Belém mounts Far at that distance. Fátima, Jerónimos and Pena mount Middle.
Values are wall milliseconds under desktop load, before browser draw or GPU upload.

| Landmark | Baseline p50 | Candidate p50 | Reduction |
|---|---:|---:|---:|
| Torre de Belém | 8.785 | 1.434 | 83.7% |
| Basílica de Fátima | 6.324 | 2.880 | 54.5% |
| Mosteiro dos Jerónimos | 9.340 | 3.697 | 60.4% |
| Palácio da Pena | 9.662 | 4.836 | 49.9% |

The geometry audit matched 54 models across the national and five regional
factories, with 87 tier or independent-surface digests. Both the in-tree adapter
and the local Three.js r186 geometry library matched the original matrix bytes
and plain triangle attributes in model space. The adapter represents some
primitive indices by counts, so the r186 audit is the full CPU topology check.
Its 649-model near-level sweep measured 6,482 to 5,123 draws and 2,996 to 1,637
plain meshes. The brief's material-only duplicate count fell from 1,671 to 312,
above the target of 100. That count includes named parts, distinct attribute
layouts and separate culling clusters. The adapter sweep measured 6,482 to 5,667
draws because it cannot merge primitives represented only by index counts.

The texture counter test recorded zero new textures on a second concurrent mount
of Jerónimos and Pena, after two and three textures on their first mounts,
respectively. Both released exactly their initial texture count after last
disposal. The test also checks that the tile adapter's direct disposal of a
shared map leaves live owners intact. GPU uploads and pixel equivalence await
integrated browser verification.

### Test results

The four new tests passed on Node 24.19.0. The combined national and regional
landmark run passed 1,042 of 1,045 in 522.70 s. The three failures were the
W240 survey replay, the national placement fixture row count and fixture
regeneration. The latter reported missing controls for the Pessegueiro and
Queimada forts. These checks compare survey and registry records.

Both isolated waterfront repetitions used 396 first builds per variant and
location against W181. Figures below give the paired wall p50 ratio and CPU ratio,
followed by the candidate wall p50 in milliseconds under desktop load.

| Site | Run 1 wall / CPU | Run 1 wall p50 | Run 2 wall / CPU | Run 2 wall p50 |
|---|---:|---:|---:|---:|
| Ribeira | 0.995 / 0.986 | 53.83 | 1.075 / 1.041 | 59.67 |
| Ribeira das Naus | 1.039 / 1.006 | 44.72 | 0.960 / 0.980 | 44.09 |
| Cais do Sodré | 0.998 / 1.004 | 45.49 | 1.020 / 1.037 | 48.01 |
| Gaia | 0.992 / 0.960 | 18.53 | 0.995 / 1.040 | 19.09 |
| Aveiro | 1.029 / 0.974 | 41.57 | 0.985 / 0.975 | 45.69 |

Run 1 passed all five locations and the parent test in 227.94 s. Run 2 took
246.65 s and failed at Ribeira, where both paired ratios exceeded the guard.
That also failed the parent test. The benchmark exercises the ground payload
builders, with no landmark model mounting or GPU rendering.

After the host interruption, the serial suite completed on `0b62b72` with the
shared working-tree changes and the 4,096 MiB heap limit. Node reported 2,582
passes, three failures and two skips out of 2,587 tests in 2,171.64 s. The skips
were for unavailable raw Copernicus TIFFs. The four W245 tests, the W240 survey
replay, the buildings benchmark and all five waterfront controls passed. The
waterfront wall p50 ratios were 0.935–1.042 and the CPU ratios were 0.919–1.027.

| Failed check | Diagnostic |
|---|---|
| National placement audit | The survey fixture has 647 entries for 649 registry records. |
| National placement fixture regeneration | Survey controls missing for `forte-de-santo-alberto-do-pessegueiro` and `forte-de-nossa-senhora-da-queimada`. |
| Cabo Girão High L0 cliff preparation | p95 58.09 ms against the 55 ms limit. |

```powershell
node --test test/landmarks/mount-cost.test.js
node test/landmarks/perf/w245.mjs
node test/landmarks/perf/w245.mjs --audit
# Optionally set PT1TO1_TEST_THREE to a local three.module.js for the full attribute audit.
node --test --test-concurrency=1 'test/landmarks*/**/*.js' client/landmarks/sul/wave7.test.js client/landmarks/lisboa/wave7-registry.test.mjs
node --test --test-name-pattern 'v7 waterfront terrain, roads and areas track' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

### Integration requests

Regional factory owners can opt into shared palette references after passing
their resolved anisotropy at acquisition and retaining fixed map settings.
Their eager LODs may adopt lazy construction once shared envelopes are prepared
independently of the near-level builder. Keep each level's datum and model
ownership intact. Regional factories already pick up the shared builder changes
through their existing constructors.

Capture these High views on v10 to compare against the original render. Fátima's
eye height is 341.513683 m ground plus 1.7 m from rendered-triangle interpolation
at the camera point in tile `0/0/-91/-8`.

```json
[
  {"name":"belem-landmarks-aerial","lat":38.6886,"lon":-9.2110,"h":260,"yaw":0.27,"pitch":-0.34,"time":15.5,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"pena-aerial","lat":38.7865502,"lon":-9.3877044,"h":560,"yaw":1.1233,"pitch":-0.12,"time":13,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"fatima-esplanade-eye","lat":39.6313755,"lon":-8.6729536,"h":343.213683,"yaw":-0.8026,"pitch":0.3131,"time":15.5,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"}
]
```

### Enum requests

None.

## Wave 30 (W306)

The bridge lighting runtime adds twin deck-edge rows to the 25 de Abril,
Vasco da Gama, Luiz I, Arrábida, Infante and Freixo. São João, a railway
bridge, uses dimmer deck-edge service lights. The shared sky night
factor controls every head. Each head has a soft bloom-ready core and a
faint halo with fog attenuation. Lisbon and Porto each use one instanced
batch, with two triangles per light and no additional scene lights or
shadow casters. The regional bridge lifecycle in `norte/plugin.js`
attaches the lighting to the integrated client.

The 25 de Abril cable lights follow the structural cable profile. Four
steady red top markers and eight intermediate markers sit on the
tower legs. Vasco da Gama has four pylon-top markers. The national
25 de Abril red steel, Vasco da Gama pylons, Luiz I iron arch and
Arrábida concrete arch use the shared landmark floodlight shader
with reaches of 190.47, 150, 65 and 72 m respectively. The shader
multiplies the painted albedo, retaining the red of the 25 de Abril.

The main renderer mounts bridge landmarks with their owner L0 tiles.
The owner is outside High at both 25 de Abril night cameras (1.80 and
1.70 km from the anchor), and outside even Ultra at `vdg-night` (5.12
km). The night runtime therefore owns the light heads independently
of streaming and temporarily draws the existing national structural
model when the normal root is absent. The normal root takes over when
its L0 loads. Both night layers disappear at zero night. Generic
coarse tile roads and piers remain under the existing streaming rules.
The change adds no bake field, tile-worker build pass or collision
surface.

### Interfaces

```js
bridgeLightPlan(id) // [{ kind: 'deck'|'rail'|'cable'|'aviation', x, y, z }] in model-local metres
april25CableHeight(station) // model-local cable height in metres
createBridgeNight(ctx) // { add(key, group), remove(key), update(), dispose() } | undefined
```

The runtime uses the shared `uNight` and `uFogDensity` uniform objects.
The installed lights participate in the existing scene-based planar
reflection and High/Ultra luminous-return path. Per-lamp analytic
reflections on Low/Medium use Ocean's separate lamp inventory.

### Survey and controls

| Bridge | Deck or service heads | Cable heads | Aviation heads |
|---|---:|---:|---:|
| 25 de Abril | 120 | 98 | 12 |
| Vasco da Gama | 588 | 0 | 4 |
| Luiz I | 34 | 0 | 0 |
| Arrábida | 24 | 0 | 0 |
| Infante | 20 | 0 | 0 |
| São João | 48 | 0 | 0 |
| Freixo | 34 | 0 | 0 |

- Signify and Lusoponte document 120 white LED luminaires for the 25 de Abril.
  Lusoponte gives a 1,013 m main span and 190 m towers.
  [LED installation](https://www.signify.com/pt-pt/our-company/news/press-releases/2019/20190826-better-efficiency-and-lighting-quality-on-the-emblematic-april-25-bridge)
  · [25 de Abril structure](https://www.lusoponte.pt/25-de-abril/projecto/tracado-e-construcao)
- The Vasco da Gama rows span approximately 12.35 km of structures. The
  centreline controls follow OSM contributors' ways from the local extract
  (ODbL), and grades outside the central model approximate the v10 deck.
  The baked viaduct spends several kilometres at 5 m ASL. Lusoponte
  documents about 14 m along most of the real central viaduct and
  higher navigation openings. The lamps follow the in-game grade.
  [Vasco da Gama dimensions](https://www.lusoponte.pt/vasco-da-gama/projecto/principais-caracteristicas)
  · [Vasco viaduct and pylon design](https://www.lusoponte.pt/vasco-da-gama/projecto/tracado-e-construcao)
- Infraestruturas de Portugal documents Luiz I's two decks and decorative
  lighting on 25 de Abril, Arrábida and Freixo. Placement on the Douro
  bridges, cable accent lights and intermediate aviation heads use
  procedural spacing and the project's model envelopes.
  [Luiz I structure](https://servicos.infraestruturasdeportugal.pt/pt-pt/a-descobrir/obras-de-arte/ponte-luiz-i)
  · [Decorative lighting](https://www.infraestruturasdeportugal.pt/pt-pt/hora-do-planeta-ip-desliga-luzes-em-pontes-e-estacoes)

### Validation

The national and Norte landmark suites passed 342 tests, including all 15
bridge-light tests. Four daytime structural buffer digests equal
`c4f4ae8`. Noon activates zero bridge-light draws and contributes zero
bridge flood emission. The shared uniform reaches full night without
reconstructing a batch. All 263 sampled Vasco da Gama cross-sections
have a midpoint at most 6.20 m from a decoded v10 carriageway centre.
The estimated lamp mount is within 0.50 m of the model or baked deck grade
plus the 8 m head height at 254 sections. The largest error was 2.20 m.
The handoff fixture exercises night staging, the owner tile, eviction,
sunrise, zone changes and floating-origin rebasing.

At 1280 × 720 and 67° vertical FOV, a CPU projection puts 120 deck heads,
98 cable heads and 12 aviation heads in frame at both 25 de Abril night
poses, before depth occlusion, including the recorded 202 m ASL aerial
pose. The stock `vdg-night` puts 238 deck heads
in frame and points away from the pylons. The extra pylon pose below
puts 118 deck heads and all four red markers in frame. The Lisbon batch
submits 1,644 lamp triangles and the Porto batch 320. The 25 de Abril
night fallback adds the existing three structural draws only while
the owner root is missing. In-game pixels, mirror output and the
+0.3 ms scene GPU budget require a browser-capable acceptance run.

```powershell
node --test --test-concurrency=1 'test/landmarks/*.test.js' 'test/landmarks-norte/*.test.js'
node --test --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

Both isolated waterfront benchmark runs passed 7 of 7 tests. Across the
five waterfront sites the paired wall-clock ratios were 0.931–1.020
and 0.953–1.051. At Ribeira the candidate's thread CPU batch p95 was
34.00 and 41.67 ms respectively, under desktop load. These tests run
the ground worker path and exclude the main-thread landmark runtime.

The full serial run reported 3,050 passed, zero failed and two skipped
(3,052 total, 1,739.984 s). Its waterfront wall/CPU ratios at Ribeira,
the slowest relative control, were 1.050/1.055. The full suite started
before the final Vasco da Gama grade adjustment. All 15 bridge tests
were rerun successfully on the final files.

The bridge builder was also paired against `c4f4ae8` in the same Node
24.19.0 process, using the headless geometry adapter with alternating
AB/BA batches. The longer run used 16 pairs, with 72, 320, 115 and
210 mounts per batch respectively. These are construction and disposal
times under desktop load. They exclude the rest of tile staging,
programme compilation and GPU upload.

| Model | Wall p50 ms, base → candidate | Wall p95 ms, base → candidate | Thread CPU mean ms, base → candidate |
|---|---:|---:|---:|
| 25 de Abril | 1.990 → 2.039 | 2.225 → 2.268 | 1.790 → 1.737 |
| Vasco da Gama | 0.214 → 0.225 | 0.273 → 0.267 | 0.190 → 0.201 |
| Luiz I | 1.165 → 1.241 | 1.686 → 1.479 | 1.096 → 1.062 |
| Arrábida | 0.425 → 0.461 | 0.652 → 0.825 | 0.418 → 0.428 |

The first, shorter run reversed the CPU mean direction for 25 de Abril
and Vasco da Gama. Differences at this scale are sensitive to batch
size and load. A whole-tile browser trace is still required to assess
the +5% CPU preparation target.

### Integration requests

Use the four brief poses in
[`tour-w45.json`](../../tools/qa/cameras/tour-w45.json) with v10, High,
21 June 2026 and `clear_nortada`. Verify main draws and planar reflections
on the night poses, the daytime pixel control, shader link diagnostics
and main-thread tile preparation and GPU deltas at
`ponte25-night-air`. The bridge mesh fallback uses
the existing geometry while its owner is absent, so check the
night/day boundary and the L0 takeover from the same camera. Try the
additional fixed-altitude views below for Vasco's pylons and the Douro.
Their framing was checked by projection before terrain occlusion.

```json
[
  {"name":"vasco-pylons-night","lat":38.7782773,"lon":-9.0782111,"h":65,"yaw":0.7854,"pitch":0,"time":23,"wait":30,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"luiz-i-night","lat":41.1397685,"lon":-8.6124796,"h":34,"yaw":-1.4121,"pitch":0,"time":23,"wait":30,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"arrabida-night","lat":41.1469274,"lon":-8.6444989,"h":60,"yaw":-1.4289,"pitch":0,"time":23,"wait":30,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"infante-night","lat":41.1398720,"lon":-8.6064299,"h":44,"yaw":-1.2566,"pitch":0,"time":23,"wait":30,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"freixo-night","lat":41.1393048,"lon":-8.5859788,"h":42,"yaw":-1.0617,"pitch":0,"time":23,"wait":30,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"sao-joao-night","lat":41.1351489,"lon":-8.6012594,"h":65,"yaw":-0.8622,"pitch":0,"time":23,"wait":30,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"}
]
```

If bridge head streaks are required at Low and Medium, Ocean can sample
visible fixtures from `bridgeLightPlan` via the bridge placement frame
and rank them alongside analytic shore lamps. High and Ultra already
capture scene emitters in the planar pass. A future corrective bake for
the Vasco da Gama viaduct should update both roadway and lighting grades.
This lighting change uses the published tiles directly.

### Enum requests

None.

## Wave 40 (W329)

### Diagnosis

The national registry radius (1,200 m) does not determine the lifetime of
the span. The engine indexes one L0 owner, `0/0/-178/-212`, at the projected
anchor. High subdivides its L1 parent within 560 m of the parent bounds.
At the W72 positions, `tileLeaves(selectTiles(..., 'high'))` contains that
owner at tower and Docas only. SE, Cristo Rei and Belém lose it. The bridge
has no separate national model distance switch. The camera far plane is
125 km. Previously the independent structure in bridge-night.js required
positive night intensity and had a 5.5 km range for this bridge. Approach
piers in other tiles could therefore survive alone during daylight.

### Implementation

The existing Norte plugin calls `createBridgeNight(ctx)` once. The returned
`{ add(key, group), remove(key), update(), dispose() }` API is unchanged.
The five structures now use individual horizontal distances to the active
photo or main camera in zone 0. They stay at full structural opacity through
15 km and fade to zero at 18 km. Lamp groups retain their night and region
gates. The fallback uses the same surveyed frame, follows floating-origin
changes, yields to a visible L0 model in the same update and is reused
after eviction. The handoff is an aligned geometry swap, without a temporal
crossfade. Fine lattice detail can still change at the boundary.

`april25(g, detail, ctx, distant = false)`, `vascoBridge(g, detail, ctx, distant = false)`,
`domLuis(g, detail, ctx, distant = false)` and `arrabida(g, detail, ctx, distant = false)`
preserve the original near path. `distantInfante(g)` follows the regional
arch profile. All five use instanced boxes and the scene sky material patch.
The 25 de Abril keeps both tower frames, the same red paint (0xb54b3d),
continuous chords and a translucent web. Cables use the original parabola
and a 1.35 pixel minimum cross-section at main drawing buffer resolution.
Hangers fade over 1.6–4.1 km and cables over 3.5–9.5 km. Secondary render
targets can have different pixel density. The Vasco model covers the
surveyed 826 m cable-stayed section. Approach geometry remains tile-owned.

### Measurements

Visible structural triangles before frustum culling, excluding light heads.
Each box instance contributes 12 triangles.

| Bridge | 1.5 km | 5 km | 12 km |
|---|---:|---:|---:|
| 25 de Abril | 2832 | 1464 | 600 |
| Vasco da Gama | 780 | 780 | 300 |
| Luiz I | 936 | 936 | 936 |
| Arrábida | 1236 | 1236 | 1236 |
| Infante | 420 | 420 | 420 |

Node 24.19.0, headless Three fixture. At Cristo Rei, 1,000 warmups and
10,000 timed calls to update() gave p95 0.0015 ms in the module run.
This covers steady-state CPU selection and updates only. It excludes
first construction, shader compilation, draw submission and GPU time.
The +0.2 ms frame budget and visual continuity at the five cameras require
the architect's capture pass. No browser launched by W329.

- `node --test "test/landmarks/**/*.js"` passed 121/121 in 50.214 s.
  Tests include near buffer digests, the five camera positions, tower
  colour and height, span length, sky and cable shader hooks, independent
  ranges, owner handoff, origin changes and disposal.
- `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
  ran twice before the full suite. First run 7/7 in 197.043 s.
  Paired wall p50 ratios in Ribeira, Ribeira das Naus, Cais do Sodré, Gaia
  and Aveiro order were 1.026, 0.985, 1.040, 0.955, 1.006. Candidate CPU
  p50 values were 31.33, 28.50, 31.17, 13.00, 31.17 ms. The gate checks
  paired ratios against a7d71b8, so a pass does not imply 30 ms everywhere.
  Second run 7/7 in 191.169 s. Wall ratios in the same order were
  0.963, 1.078, 1.026, 0.935, 1.014. Candidate CPU p50 values were
  31.33, 28.50, 28.67, 13.17, 28.67 ms. Ribeira das Naus passed on
  its paired CPU ratio of 1.007.
- Full run with `NODE_OPTIONS=--max-old-space-size=4096` and
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`:
  3,119 tests, 3,115 passed, 2 failed, 2 skipped, 0 cancelled in
  2,318.218 s. The waterfront gate passed and Cristo Rei update p95 was
  0.0013 ms. Both failures were in test/landmarks-ilhas (Santana budget
  and pre-W309 island buffer comparison). An isolated rerun with
  `--test-name-pattern="casas-de-santana builds|All 168 other island"`
  on index.js and piquinho.test.js passed 2/2 in 2.173 s after the
  concurrent W330 baseline update. This was a different working tree.
  The original full suite result remains recorded above.

### Integration requests

No tile rebake or enum changes. Check the five ponte25-far-w72 views,
a moving L0 boundary crossing and rendered frame p95 in the architect's
browser pass.

## Wave 40 (W341)

### National model audit

Ran `node test/landmarks/polish-audit.mjs` on all 29 top-level records before
editing (f5ea4f7) and again afterwards. The script prints sorted scores,
triangles, projected square metres, material count, inventory, box percentage
and local bounds. It uses the elevation adapter and the survey audit's
`modelFootprint` union raster, so open courts count only where covered.
Area includes overhangs, paving and decks. Resolution is 0.75 m or the
longest extent divided by 1400, whichever is larger.

Score = 10 log2(1 + triangles/m²) + 4 per material + 5 per baseline
feature + 10 × non-box part fraction. O = openings including arch spans,
R = shaped roof, M = mouldings, T = towers. The inventory is a manual
source review, held constant for comparisons. The generic proxy counts
eight-vertex instances including beams. It overstates genericity on trusses
and understates it on simple extrusions. Scores prioritise inspection.

| Lowest ten before work | Score | Triangles | m² | Materials | Features | Boxes |
|---|---:|---:|---:|---:|---|---:|
| Arrábida | 17.77 | 5292 | 13509 | 2 | O | 100% |
| Vasco da Gama bridge | 22.50 | 2796 | 26683 | 2 | T | 19% |
| 25 de Abril | 24.48 | 22224 | 67942 | 3 | T | 66% |
| Casa da Música | 24.82 | 274 | 1895 | 3 | OR | 91% |
| Dom Luís I | 34.13 | 13608 | 4461 | 2 | O | 91% |
| Guimarães | 37.50 | 3012 | 674 | 2 | T | 100% |
| Águas Livres | 39.49 | 8134 | 5910 | 3 | O | 0% |
| Vasco da Gama tower | 40.21 | 1412 | 1337 | 3 | ORT | 72% |
| Fátima | 47.67 | 30967 | 43167 | 4 | ORMT | 61% |
| Convento de Cristo | 51.87 | 20196 | 11736 | 4 | ORMT | 86% |

At river panorama distances the four bridges can retain simple sections.
Arch profiles, lattice, pylons and suspended spans carry their silhouettes.
Águas Livres has surveyed spans. Fátima includes the entire paved forecourt
and Tomar includes extensive convent ranges. Their low densities mask
existing facade work. Cristo Rei and Bom Jesus already have dedicated
sculpture and stepped terrain integration. Among the older street-facing
buildings I prioritised blank lateral elevations and missing reverse faces.
Mafra is in the separate Lisboa catalogue.

### Geometry and references

Plans and orientation use the existing registry, OSM replacement IDs,
wave7-controls and original model frames. The sources below informed
architectural motifs. Dimensions of ornament, clock hands, mullion counts
and minor reliefs are interpretations. No external assets are shipped.

- [OMA, Casa da Música](https://www.oma.com/projects/casa-da-musica).
  Folded glazing follows both sloping hall planes. Added door leaves,
  canopy, railings and crossbars. The old freestanding ribs are gone.
- [Museus e Monumentos de Portugal, Guimarães](https://www.museusemonumentos.pt/en/museus-e-monumentos/castelo-de-guimaraes).
  Keep merlons follow the 0.615 rad body. Raised doorway, slit openings,
  corbels and projecting sill leave the mapped curtain (346365692) intact.
- [Vasco da Gama Tower](https://www.vascodagamatower.com/en/faqs/).
  Continued the hotel grid round two faces, exposed the observation glazing
  outside the drum and tied the two sail ribs together.
- [Sé de Lisboa](https://www.sedelisboa.pt/edificio/).
  Nested portal orders, rose surround, corbel table, belfry returns,
  nave and aisle bays with raised stone hoods.
- [Porto municipal heritage guide, p. 26](https://visitporto.travel/storage/01HRF9REC89ZHSRD3F1M3SJ5B3.pdf#page=26).
  Closed the gap to the west pediment, added a cross, balcony balusters,
  tower courses, paired side belfry openings and cloister bays.
- [Turismo de Lisboa, Rua Augusta](https://www.visitlisboa.com/pt-pt/locais/arco-da-rua-augusta).
  Clock on the street side, stepped supports below the statues, radiating
  arch joints, square-facing shield and foliage. The inscription remains
  unlettered. The central passage remains open.

### Runtime and verification

Public API unchanged: `createLandmark(id, ctx) -> THREE.Object3D`,
`prepareLandmarkLevels(object) -> object`, `disposeLandmark(object) -> void`.
The six builders now take `(g, detail = 0)`. They use the existing lazy LOD
root, palettes, shared night uniform and disposal path. Dark openings are
recessed relative to their surrounds, with solid backing. No new shaders,
scene lights, plan data or dependencies.

| Camera / model | Score before → after | Near triangles / draws | Middle | Far | High switches (m) |
|---|---:|---:|---:|---:|---:|
| casa-da-musica | 24.82 → 27.71 | 852 / 5 | 444 / 5 | 172 / 4 | 190, 520 |
| castelo-de-guimaraes | 37.50 → 46.44 | 4464 / 3 | 3504 / 3 | 3012 / 2 | 190, 520 |
| torre-vasco-da-gama | 40.21 → 46.25 | 3568 / 7 | 2068 / 7 | 1468 / 7 | 400, 1050 |
| se-de-lisboa | 56.62 → 63.45 | 10240 / 14 | 4804 / 13 | 3760 / 12 | 190, 520 |
| se-do-porto | 60.67 → 64.32 | 11216 / 28 | 6712 / 27 | 5876 / 25 | 190, 520 |
| arco-da-rua-augusta | 69.03 → 70.71 | 5384 / 12 | 4828 / 11 | 4160 / 8 | 120, 350 |

Node 24.19.0, headless adapter, counts include instances. All tiers fit
60,000 triangles and four materials. `node --test test/landmarks/polish.test.js`
passed 6/6 in 1146.85 ms after adding f5ea4f7 footing hashes. Tests cover
repeat builds, signature probes, original ground vertices to the millimetre
across all tiers, height within 1 cm, projected
bounds within 25 cm and raster area within 2% of the original.
`node tools/qa/pose-check.mjs tools/qa/cameras/polish-w341.json` passed
6/6 on v10 including named target checks. The tower camera flies over water.

Waterfront command: `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`.
Two runs passed 7/7 in 113.052 and 117.381 s, 396 first builds per
variant per site against a7d71b8. Under load, the first run overlapped
the module retry after Node treated the directory argument as a file.

| Site | Wall p50 ratios | CPU ratios | Candidate CPU p95 ms |
|---|---|---|---|
| Ribeira | 1.047 / 1.030 | .998 / 1.026 | 36.50 / 36.50 |
| Ribeira das Naus | 1.022 / 1.017 | 1.041 / .990 | 31.33 / 31.33 |
| Cais do Sodré | 1.008 / .981 | .989 / .983 | 31.33 / 36.50 |
| Gaia | .953 / .960 | .944 / .958 | 15.67 / 15.67 |
| Aveiro | 1.003 / .996 | 1.015 / .999 | 33.83 / 33.83 |

Repeated once more without overlap with my other tests to replace the
overlapping sample. 7/7 passed in 141.198 s. In table order the paired
wall ratios were .984, 1.019, 1.027, .982, 1.000 and CPU ratios were
1.045, 1.011, 1.014, .922, .993. CPU p95 was 41.67, 33.83, 38.83,
18.17, 39.17 ms. The paired gate passed under load despite absolute
times above 30 ms.

`node test/landmarks/polish-angle.mjs` uses W344's
`test/landmarks-centro/AngleMill.cs` and installed native ANGLE DLLs.
At se-do-porto (largest near tier), 1920 × 1080 High on RTX 5080 D3D11,
100 alternating pairs of 16 draws of the model after ten warm-up pairs:
5876 triangles / 25 calls at f5ea4f7 versus 11216 / 28. Per-model
p50/p95 was 0.01795/0.02067 ms before and 0.02043/0.02287 ms after.
Paired delta p95 +0.00548 ms. This geometry control expands instances
and uses depth testing with a simple fragment shader. It excludes
surrounding tiles, shadows, full materials and browser overhead.

`node --test --test-concurrency=1 "test/landmarks/*.js"` initially
passed 126/127 in 41.280 s. The W231 combined Trinity plan measured
0.94788 IoU during concurrent Centro work (0.95202 with the original
regional builder). After W344 adjusted the portico the module passed
127/127 in 96.391 s. The test and threshold are unchanged.

One full run with NODE_OPTIONS=--max-old-space-size=4096 and
`node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
finished in 1844.795 s with 3193 tests, 3183 passed, 8 failed,
2 skipped and 0 cancelled. All eight failures passed on targeted reruns
in the evolving working tree: Fátima above, 31/31 in the four engine
files (stream-recovery, streaming, teleport, tile-instances) in 1.971 s,
and 3/3 in 5.493 s for marine supports, Baixa reference buffers and the
QA hand-off fixture. No second full run.

### Integration requests

No rebake or enum changes. Keep the W344 native test helper available
for the optional timing script. Capture the six named poses at 16:00
before and after, then check night lighting and the High LOD boundaries.
Inspect the folded glass, square-facing portals, keep alignment and
observation ring. Confirm the +0.2 ms whole-frame p95 limit on the
Porto cathedral camera. No browser launched here.

### Round 2

Eight further national models. The four bridges, Alcântara, Fátima and
Tomar were the seven remaining members of the original bottom ten. The
eighth is Santa Justa, where the original count largely reflected generic
cross braces and plain railings at a busy pedestrian viewpoint.

#### Geometry and sources

- [Lusoponte, 25 de Abril](https://www.lusoponte.pt/25-de-abril/projecto/tracado-e-construcao).
  Paired railway tracks, bearings, transverse floor beams at the original
  truss joints, diagonal struts, tower web stiffeners and saddle bands.
- [Lusoponte, Vasco da Gama](https://www.lusoponte.pt/vasco-da-gama/projecto/tracado-e-construcao).
  Anchorage shoes match all 13 stays per fan. Sloped ribs follow the
  shafts. Deck edge beams, cross ribs and tower collars clarify the joints.
- [Património Cultural, Luís I](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74503).
  Transverse bracing follows the two existing parabolic arch ribs. Added
  granite courses, deck bearings and ironwork on both rows of guardrails.
- [Património Cultural, Arrábida](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70797).
  Articulated the four lift pylons with tall recessed-looking panels,
  projecting surrounds, banding, stylised relief and stepped caps.
- [EPAL, Águas Livres](https://www.epal.pt/EPAL/menu/museu-da-%C3%A1gua/exposi%C3%A7%C3%A3o-permanente-patrim%C3%B3nio-associado/aqueduto-das-%C3%A1guas-livres).
  Dressed courses follow the springing heights of the tall central piers.
  The gallery apertures are shallow granite reliefs above the patrol walks.
- [Museus e Monumentos de Portugal, Tomar](https://www.museusemonumentos.pt/en/museus-e-monumentos/convento-de-cristo).
  The longest convent ranges gain paired jambs, transoms, headers, eaves
  brackets and a horizontal string course. Both the original openings and
  the new trim use the same measured wall frames and bay generator.
- [Sanctuary, facade description and illustration, p. 7](https://www.fatima.pt/files/upload/voz_da_fatima/vf12322025-05-13.pdf#page=7).
  Portico capitals, dentils, door divisions and handles, classical pediment,
  a cartouche with twelve gilded bosses for the open crown, tower courses
  and a bell yoke carried by the belfry piers. The inscription is omitted.
- [CARRIS](https://www.carris.pt/descubra/frota/elevador/) and
  [Património Cultural, Santa Justa](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70141).
  Paired Gothic arch heads, spandrel rings, collars and central uprights
  articulate the shaft. Smaller arches and diagonals follow the existing
  lookout and walkway posts.

Small dimensions and repetitions are procedural interpretations. The
registry, ground contact, plans, deck lines, finishes and lighting remain
unchanged. No external texture or mesh assets. No public API change.
`createLandmark(id, ctx)` now returns a lazy LOD for the four bridges and
Santa Justa too. Internal callbacks `(g, detail) -> void` append instances
before batching at detail 0 and 1. Detail 2 keeps the original geometry.
The separate distant bridge-night fallback is unchanged.

#### Measured geometry

High switches in metres. Counts are triangles / draws from the elevation
adapter for each tier, excluding the separate shared Recinto pavement.

| Camera | Near | Middle | Far | Switches |
|---|---:|---:|---:|---:|
| ponte-25-de-abril | 29076 / 4 | 24492 / 3 | 22224 / 3 | 820, 1450 |
| ponte-vasco-da-gama | 6408 / 3 | 4212 / 2 | 2796 / 2 | 540, 940 |
| ponte-dom-luis-i | 20988 / 3 | 14196 / 3 | 13608 / 3 | 340, 650 |
| ponte-da-arrabida | 9372 / 2 | 5556 / 2 | 5292 / 2 | 390, 750 |
| aqueduto-das-aguas-livres | 8758 / 6 | 3798 / 5 | 2182 / 3 | 580, 930 |
| convento-de-cristo | 32772 / 67 | 10680 / 65 | 2320 / 58 | 250, 700 |
| basilica-de-fatima | 32533 / 45 | 20409 / 42 | 5505 / 33 | 240, 680 |
| elevador-de-santa-justa | 18712 / 7 | 6616 / 7 | 3112 / 7 | 125, 320 |

#### Validation

- `node --test --test-concurrency=1 "test/landmarks/*.js"` passed 135/135
  in 97.103 s after the final geometry and test changes. The eight
  `test/landmarks/polish-r2.test.js` cases match original parts as a
  multiset, compare repeat builds, probe characteristic details and check
  decreasing budgets. For every added box or oriented beam, the tests
  subtract original projected triangles from its projected faces (residual
  below 1e-7 m² per part), check vertical bounds and require an intersection
  path back to a face of the same model using separating axes. No paving
  from other models is counted. Only the four changed bridge digests in
  `bridge-night.test.js` were updated. Material checks follow visible LOD meshes.
- `node test/landmarks/polish-angle.mjs --round2` used the Tomar camera
  and cee7981 builder. RTX 5080, D3D11 ANGLE High, 1920 × 1080, ten warm-up
  pairs then 100 alternating pairs of 16 renders. Before p50/p95
  0.03283/0.04212 ms, after 0.03465/0.04306 ms. Paired p95 increase
  **0.00994 ms**, within 0.2 ms. The stream had 20188 and 32764 triangles
  (eight fewer than the adapter counts on both sides) and 67 draws each.
  This measures projected geometry with a simple fragment shader, not a
  full browser frame.
- `node tools/qa/pose-check.mjs <temporary-input> --fix --out tools/qa/cameras/polish-w341-r2.json`
  checked eight explicit facade targets against v10. All eight passed with
  zero displacement. The requested W342 filename already held the Lisbon
  worker's six poses. The separate W341 file preserves those poses.
- `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
  passed 7/7 twice in 162.289 and 162.548 s under load. Across five sites,
  396 first builds per variant, paired wall p50 ratios against a7d71b8
  were 0.960–1.031 and 0.961–1.009. CPU ratios were 0.966–1.038 and
  0.946–1.039. Absolute CPU p95 ranged from 20.83 to 41.83 ms and
  18.33 to 44.33 ms.
- Full run once with `NODE_OPTIONS=--max-old-space-size=4096` and
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`.
  3338 tests in 2113.207 s, 3334 passed, 2 failed, 2 skipped, 0 cancelled.
  All eight Round 2 cases passed. Cabo Girão reported 91.75 ms p95 against
  55 ms and island fields reported Pasture L1. A targeted serial rerun
  of these two tests passed 2/2 in 2.271 s with 17.35 ms p95 at Cabo
  Girão and 4.95 ms median / 5.72 ms p90 at Pasture L1. The shared tree
  changed during the run. The cause of the original failures is unconfirmed.

#### Integration requests

Capture the eight W341 round 2 poses at 15:00 on both builds. Inspect
the lift lattice, tower crown, Tomar window rhythm, central arch courses
and bridge bearings at the listed switches. Check full-frame High p95
at Tomar. No browser launch, tile rebake, enum changes or commit here.

#### Round 2 fix — bridge paint and lazy material setup

The 15:00 ponte-25-de-abril pose in polish-w341-r2.json is 472.17 m
from the model origin, inside the 820 m High threshold. All three
levels already had red steel (0xb54b3d), with no map or vertex tint.
The concrete slab, footings and approach supports use concrete. The
suspension system and running rails use the grey cable finish.

Each later level called flood() on the same material. Replacing
onBeforeCompile discarded the installed sky and cascade hooks while
retaining their program key. It also replaced the flood origin binding
used by the first level. Both render services skip previously registered
materials. A fresh compile could therefore use different shader source
and uniforms for the same key. The pre-fix test lost the sky uniform on
25 de Abril red, Vasco da Gama concrete, Dom Luís I iron and Arrábida
concrete. Santa Justa, Águas Livres, Tomar and Fátima passed unchanged.

bridges.js now configures structural floodlighting once per material.
The separate distant translucent truss web uses the same 190.47 m reach
and 1.65 intensity as the red towers. Geometry, opacity fades, palettes,
distance thresholds, public interfaces and digest fixtures are unchanged.

The new paint-lod.test.js exercises actual sky and cascade wrappers with
the headless adapter, repeated compilation, all three levels and day/night.
It checks all mesh finishes, four tower legs and 576 truss diagonals per
level. bridge-night.test.js also checks both red fallback batches from
470 m to 16.5 km. Before the fix 4/8 model tests failed. Afterwards
`node --test --test-concurrency=1 "test/landmarks/*.js"` passed 144/144
in 51.659 s. No browser, rebake or commit. Recapture the named pose after
idle LOD construction and at night to confirm the final pixel colour.

### Round 3

I took the next seven untreated sites by the W341 audit and added Clérigos.
Its small plan gave it a high score despite six stacked square sections
with openings on just one elevation. The original builders still supply
all structural geometry. The decorators use the existing material batches
and local axes. The far level is the original model in each case.

| Site | Audit | Near tris / draws | Middle tris / draws | Far tris / draws | High transitions (m) |
|---|---:|---:|---:|---:|---:|
| Cristo Rei | 52.53 | 8224 / 35 | 3760 / 23 | 792 / 17 | 400, 1500 |
| Bom Jesus steps | 57.63 | 31372 / 9 | 30868 / 9 | 29944 / 8 | 260, 620 |
| Jerónimos | 58.32 | 43656 / 47 | 15888 / 41 | 2844 / 17 | 300, 800 |
| Bom Jesus basilica | 61.80 | 6736 / 20 | 3500 / 16 | 1216 / 13 | 220, 650 |
| Batalha | 63.91 | 57620 / 37 | 13796 / 34 | 2936 / 29 | 250, 700 |
| São Vicente | 64.86 | 6880 / 23 | 4352 / 22 | 1208 / 19 | 180, 580 |
| Padrão | 67.62 | 14044 / 10 | 12724 / 10 | 11992 / 9 | 160, 420 |
| Clérigos | 97.68 | 9744 / 15 | 8160 / 15 | 4848 / 14 | 180, 480 |

#### Architectural references

Details are low-poly interpretations. The surveyed frames and dimensions
come from the existing models. Ornament sizes and counts are approximate.

- [Cristo Rei exterior](https://cristorei.pt/o-santuario/o-monumento/exterior/).
  Casting ribs follow the eight taper stations on each portico. Brackets
  run up to the observation deck without crossing the open throat.
- [Bom Jesus, Fonte da Visão](https://bomjesus.pt/bom-jesus/fonte-da-visao/).
  Each downhill landing face gains a granite basin, water surface, spout,
  pediment and pilasters. The existing uphill figures stay in place.
- [Museus e Monumentos de Portugal, Jerónimos](https://www.museusemonumentos.pt/en/museus-e-monumentos/mosteiro-dos-jeronimos-e-capela-de-sao-jeronimo).
  Blind panels on the museum tower flank the existing arched windows.
  The upper returns gain paired lights and the long southern ranges have
  paired corbels at the original bay spacing.
- [Bom Jesus sanctuary, April 2025, p. 8](https://bomjesus.pt/wp-content/uploads/2025/05/Jornal-Bom-Jesus-Abril.pdf#page=8).
  Stone hoods and mullions mark the central and side lights. Yokes span
  the belfry corner posts and meet both bells.
- [Mosteiro da Batalha](https://mosteirobatalha.gov.pt/en/historia).
  Engaged shafts, pointed blind tracery and door straps pick out the west
  portal while preserving the original central opening.
- [National Maritime Authority, São Vicente](https://www.amn.pt/DF/Paginas/FaroldoCabodeSVicente.aspx).
  Radial brackets connect the tapered shaft to the gallery. White sills
  and lintels follow the three existing levels of arched lights.
- [Padrão dos Descobrimentos](https://padraodosdescobrimentos.pt/padrao-dos-descobrimentos/).
  Both flanks carry two stepped shields each with five escutcheons and
  close-range bosses. The sword continues up the north face.
- [Património Cultural, Clérigos](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70401).
  Three blank elevations now carry arched belfry recesses with dressed
  jambs, imposts and iron bars. Sills and cornice supports wrap all sides.

#### Verification and integration

- Extended `polish-r2.test.js` to compare each tier to a second independent
  build and the undecorated builder. It checks every addition for plan
  coverage, vertical bounds and contact with original faces or another
  supported part. Each near and middle level has a feature probe.
  The first pass caught a projecting Jerónimos corbel. Its projection was
  reduced. The first package run also caught a 7216-triangle lighthouse.
  Simplified the surrounds to fit the 7000-triangle ceiling.
- `paint-lod.test.js` passed all 16 models with day and night uniforms
  and streamed LOD preparation. The original far levels at Cristo Rei
  and Jerónimos omit dark openings. No digest fixtures changed.
  `node --test --test-concurrency=1 "test/landmarks/*.js"` passed 160/160
  in 61.197 s after the corrections and again in 49.732 s after adding
  the second pair of shields and probes for all four shields.
- `node test/landmarks/polish-angle.mjs --round3` compared Batalha against
  65e098d at High on RTX 5080, D3D11 ANGLE, 1920 × 1080. The projected
  geometry pass had 56660 then 57620 triangles, 37 draws each. Before
  p50/p95 were 0.02988/0.04001 ms, after 0.03103/0.06229 ms. Paired p95
  increased 0.03268 ms against 0.2 ms allowed. This measures a simple
  shader geometry pass only.
- `node tools/qa/pose-check.mjs <temporary-input> --fix --out tools/qa/cameras/polish-w341-r3.json`
  passed eight 15:00 poses on v10 with zero displacement. Padrão is viewed
  from over the river. The requested polish-w342-r2.json already contains
  six Lisboa poses and was preserved. Use the W341 round 3 file for captures.
- Pavilhão do Conhecimento belongs to W342 in
  `lisboa/wave4-waterfront.js`. The lower elevation has fourteen bays,
  a canopy and slit glazing with mullions. The upper block remains largely
  plain above the side strips. Review the upper faces in oblique captures
  with the Lisboa owner. No edits to that module, browser use, tile
  changes or rebake.

#### Round 3 validation after interruption

- Both isolated `v7 waterfront terrain` runs completed before interruption.
  Each passed 7/7 in 134.146 s and 118.090 s respectively. Paired wall p50
  ratios against a7d71b8 ranged from 0.954 to 1.042 and 0.968 to 1.036.
- The interrupted suite has no final totals. The regional coverage test
  reproduced a missing `centro/w344-round6.js` import while that module
  was being edited. After the file appeared, all four affected buildings
  files passed a targeted rerun (20/20 in 10.279 s).
- On resumption, the package passed 160/160 in 86.999 s. The eight
  Round 3 geometry tests passed, including all four Padrão probes.
  Moved the Bom Jesus steps camera closer to the first fountain, with
  about 11 m horizontal range to the target. Rechecked all eight poses
  with separate temporary input and output files. No adjustments needed.
- Full suite once after resumption with `NODE_OPTIONS=--max-old-space-size=4096`
  and `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`.
  3466 tests, 3462 passed, 2 failed, 2 skipped, 0 cancelled in 2511.268 s.
  All eight Round 3 cases passed. Ribeira and its parent waterfront test
  failed with paired wall p50 ratio 1.072 and CPU ratio 1.063 (limits
  1.055 and 1.020). In the isolated follow-up Ribeira passed at 1.021
  and 1.009, but Aveiro failed at 1.062 and 1.065 (5/7 passed, 197.066 s).
  The timed path builds terrain, roads and areas and merges tile meshes.
  It does not build these landmark models. Timing variability remains
  unresolved. No benchmark thresholds were changed.

### Round 4

The remaining seven national entries complete the 29-site W341 audit.
The working tree still contained Round 3 locally at d885414. Preserved
those files and used the existing builders as geometry controls. The new
decorators in `heritage-details.js` reuse each model's instanced boxes and
beams and leave every original part in place. Ornament is interpretive.

| Site | Prior score | Near tris / draws | Middle tris / draws | Far tris / draws | High transitions (m) |
|---|---:|---:|---:|---:|---:|
| Évora | 75.07 | 18044 / 18 | 16700 / 18 | 15740 / 18 | 140, 370 |
| Castelo dos Mouros | 75.19 | 22028 / 28 | 8796 / 26 | 2388 / 23 | 250, 700 |
| Pena | 77.49 | 38416 / 52 | 25512 / 52 | 5828 / 31 | 350, 950 |
| Belém | 81.07 | 25792 / 29 | 8856 / 24 | 4624 / 16 | 180, 520 |
| Camões | 81.98 | 5248 / 12 | 4288 / 12 | 3568 / 11 | 90, 230 |
| Charola | 83.06 | 12808 / 18 | 5536 / 18 | 2840 / 10 | 180, 520 |
| Coimbra | 111.57 | 8856 / 17 | 5656 / 17 | 2296 / 10 | 160, 460 |

#### References and details

- [Évora municipal photographic archive](https://arqm.cm-evora.pt/index.php/pt-afcme-aps-1017-294).
  Marble corner volutes, abacus bosses and base plates on the fourteen
  surviving columns. Stepped courses follow only existing architraves.
- [Parques de Sintra, Castelo dos Mouros](https://www.parquesdesintra.pt/pt/parques-monumentos/castelo-dos-mouros/).
  The royal tower and keep use individual footing elevations. Dressed
  arrow slits, staggered quoins and corbels follow the mapped tower sides.
  Only the royal tower retains this relief at middle distance.
- [Parques de Sintra, Triton](https://www.parquesdesintra.pt/pt/sobre-nos/blog/por-que-razao-existe-um-tritao-assustador-no-palacio-da-pena/).
  The gate has a stone hood, outer jambs and imposts. Granite pilasters
  and string courses mark the clock tower. Yellow accents face the dials.
- [Património Cultural, Belém](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=323060).
  Seven brackets support the river loggia. The three returns have stepped
  balcony supports, window dressings and hoods.
- [Lisbon municipal archive, Camões](https://arquivomunicipal.lisboa.pt/publicacoes/documento-do-mes/detalhe/os-balilla-e-a-homenagem-a-luis-de-camoes).
  The octagonal taper sets the position of each rib and moulding. Bronze
  laurel motifs on inset-colour panels are a stylisation of the dedication.
- [Património Cultural, Tomar](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70473).
  The sixteen-sided drum gains a string course and pointed surrounds on
  the alternating window bays. Both bells have yokes and clappers.
- [University of Coimbra, tower](https://www.uc.pt/site/assets/files/2252590/3_textos_gerais.pdf#page=100).
  Corner pilasters, pediments, belfry imposts and clock cornices follow
  the surveyed 21.2° alignment. Hangers connect the bells to their bearings.

#### Verification and integration

- `polish-r2.test.js` now tests all seven Round 4 sites at three levels.
  It compares duplicate builds and original parts, checks every projected
  addition against the original triangle union, checks vertical limits
  and verifies support and material probes. The first run exposed short
  Charola clappers inside the hollow bells. Extended them to the crowns.
  All seven passed. No digest fixtures changed.
- `paint-lod.test.js` covers 23 sites with day and night lighting. Retained
  the original omission of bronze at far Coimbra and dark slits at middle
  and far Mouros. All far levels reproduce their undecorated builders.
- `node test/landmarks/polish-angle.mjs --round4` compared the Pena view
  to d885414 on RTX 5080 D3D11 ANGLE High at 1920 × 1080. The projected
  stream counts 64 more triangles than the package adapter. Removed four
  small return accents to keep both counts within 38500. Final stream
  38048 to 38480 triangles, 52 draws each. Before p50/p95 0.04553/0.10648 ms,
  after 0.04533/0.12556 ms. Paired p95 increase 0.05502 ms against 0.2 ms
  allowed. This measures the geometry pass with a simple fragment shader.
- `node tools/qa/pose-check.mjs <temporary-input> --fix --out tools/qa/cameras/polish-w341-r4.json`
  passed all seven 15:00 poses on v10 without adjustments. The Belém
  position looks inland from the river. The requested W342 round 2 filename
  still contains that owner's six Lisbon views. Preserved it and used
  the separate W341 round 4 file for the architect's captures.
  No browser use, tile rebake or commit.

#### Seia regression investigation

The frame in `logs/regress-r6/beira-seia.png` shows the player altitude
(`client/engine/hud.js`, Math.round(player.h)). The renderer uses the same
height for camera Y in `client/main.js`. The W340 pose is over Quintela at
40.41570177, -7.71385105, on 0/0/69/162. Seia church is 1051.67 m away
on 0/0/71/163. Across low through ultra, the engine tile selector and
landmark index return just that Centro church. The closest national model
is 64.83 km away in Coimbra.

Replayed the final height assignment from the on-disk architect probe
`logs/w50-evidence/street-shot-x.mjs` with CollisionWorld, Player and the
original 111 m relative eye height. Before L0 admission, ground returns
null, so its optional height is undefined. Adding 111 produces NaN even
without any meshes. After admitting the decoded v10 tile, ground measures
511.643231742925 m and the same expression gives 622.643231742925 m.
The HUD rounds to 623 m as in the reference image. A stream timeout or
failed cell could explain a missing sample. Neither was observed directly.

In separate Node processes, substituted HEAD 961f4fd, Round 3 (current
models.js with Round 4 registrations removed) and current registrations
using module load hooks. The High tile selection, three church tiers and
SHA-256 of attributes, instance data and world matrices matched in all
three runs (075f28db502ec16d17d77e11947cebb1f84cc6c57f4e36739f4d0df55fadfdb7).
Each produced the same NaN before terrain admission and 623 afterwards.
This did not reproduce a national geometry regression.

The eighth W341 camera is a drop-in `beira-seia` pose with absolute h
computed offline from v10. This removes its dependency on asynchronous
ground availability. Same e/n, yaw, pitch, date, time and wait. The
standard validator requires clear_nortada in place of clear. All eight
passed pose-check with distinct input/output paths and no displacement.
For recapture, use the W341 round 4 pose. W340's input and the architect's
probe are outside this module. For other relative poses the capture owner
should wait for a finite sample from the requested L0 before assigning
player height and report the tile key on timeout.

`finite.test.js` covers the 29 complete national hierarchies (1523 meshes,
including independent Fátima paving), the Seia tile selection (12/9/6
meshes) and the resolved pose. It checks every emitted attribute and
instance matrix, world transforms, available native boxes and spheres,
and independently derives transformed bounds from every vertex. The
CPU adapter does not generate all Three.js normals or primitive UVs.
PT1TO1_TEST_THREE enables native checks when a local ESM build is present.
The extra catalogue sweep built 695 sites, 10286 meshes. Six regional
buffers outside Seia had zero positions, including three deferred paving
surfaces. They have no vertices for deriving bounds. All emitted numeric
attributes passed. No changes to geometry or shader logic for this issue.

#### Round 4 test results

- Before interruption, the package initially encountered a missing
  Centro round 7 import and later five file-level failures under load.
  The package rerun passed 174/174. Isolated waterfront terrain runs
  passed 7/7 then 5/7. In the latter, Ribeira exceeded both the wall
  and CPU limits (1.077 and 1.045) and its parent failed. The first
  full run was interrupted before totals were available.
- After the Seia investigation, with `NODE_OPTIONS=--max-old-space-size=4096`,
  `node --test --test-concurrency=1 "test/landmarks/*.js"` passed 177/177
  in 149.204 s, including the 23 paint checks and three finite-data tests.
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  completed once in 4165.565 s. Of 3542 tests, 3540 passed, 2 skipped,
  0 failed and 0 cancelled. Both waterfront controls, Seia and all seven
  Round 4 geometry tests passed. No threshold or digest changes.

### Round 5

#### Civil engineering inventory and scope

The national registry owns the four bridges below, Águas Livres and
the Vasco da Gama observation tower. The national bridge-night layer
also owns the remote Infante proxy. Norte supplies the full Infante,
Maria Pia, São João, Ponte de Lima and the Vila do Conde aqueduct.
Amoreira is in Sul. The national bridge placements and deck profiles
are shared metadata, not ownership of those regional models. No Coimbra
Santa Clara bridge or dam builder was found in the national registry.
Dam models belong to Norte, Centro and Sul. No changes to regional files,
traffic paths, lighting positions, road masks, survey anchors or tiles.

| National site | Near tris / draws | Middle tris / draws | Far tris / draws |
|---|---:|---:|---:|
| Vasco da Gama bridge | 9264 / 3 | 5820 / 3 | 3060 / 2 |
| Arrábida | 12012 / 2 | 7620 / 2 | 6396 / 2 |
| D. Luís I | 31212 / 3 | 18756 / 3 | 14736 / 3 |
| 25 de Abril | 31428 / 4 | 26004 / 3 | 22656 / 3 |
| Águas Livres | 8758 / 6 | 3966 / 6 | 2266 / 4 |
| Vasco da Gama tower | 4168 / 7 | 2308 / 7 | 1588 / 7 |

#### Sources and structural interpretation

- [Lusoponte, principal dimensions](https://www.lusoponte.pt/vasco-da-gama/projecto/principais-caracteristicas).
  The national main bridge is 826 m long. Retained the 420 m central
  span, added flared terminal heads, bearing blocks, tower haunches,
  underdeck beams and sleeves on 104 stays. The existing remote fan now
  samples every second stay. The separate approach viaducts would require
  extending the replacement footprint, so remain outside this model.
- [Arrábida heritage record](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70797).
  Paired ribs carry continuous outer fasciae, stepped springings,
  spandrel column heads and a deeper deck edge. Reduced to 28 arch
  segments in the remote proxy.
- [D. Luís I heritage record](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74503).
  Added a triangulated upper-deck web, counterdiagonals between the two
  parabolic chords, verticals and lower-deck hanger sockets. The upper
  web keeps 46 panels per side at distance and 92 up close.
- [Infraestruturas de Portugal, 25 de Abril](https://www.infraestruturasdeportugal.pt/sites/default/files/inline-files/A%20Gest%C3%A3o%20da%20Ponte%2025%20de%20Abril.pdf#page=16).
  Red approach crossheads, inclined supports, tower knee braces and
  joint plates. Hanger thickness varies with distance to preserve coverage.
  Reduced joint plates to one per four truss bays after timing the first
  pass. Kept the original tower red, grey hangers and concrete slab.
- [EPAL, Águas Livres](https://www.epal.pt/EPAL/menu/museu-da-%C3%A1gua/exposi%C3%A7%C3%A3o-permanente-patrim%C3%B3nio-associado/aqueduto-das-%C3%A1guas-livres).
  The 14 pointed openings keep their original circular arcs and crown
  levels. Replaced offset near-only bands with courses sharing vertices
  with the spandrel and soffit. The middle and far tiers retain both ring
  faces on all pointed bays. Short round arches use fewer samples.
- [Vasco da Gama tower](https://www.vascodagamatower.com/en/faqs/).
  Bow-to-mast ties follow the sail profile at five joints on each side.
  The hotel receives shallow horizontal shadow lines at close range.
- [Portuguese Geotechnical Society, Infante](https://spgeotecnia.pt/wp-content/uploads/2024/08/pdfiVvHjA.pdf#page=3).
  Remote deck edges and flared approach bearings tie into the concrete
  arch ends. The regional owner replaces this proxy once mounted.

Structural dimensions of minor details are schematic. New members use
opaque material batches. The original distant cable filter, truss web
and regional visibility fades remain in place. The paint regression now
includes the Vasco tower. Only the four changed daytime bridge buffer
digests were updated. The footprint tests caught outward projections at
approach beams, tower ties and truss plates during development. Corrected
the members and retained the original tolerances.

#### Headless proof

`node tools/qa/pose-check.mjs <temporary-input> --fix --out <separate-output>`
validated the nine v10 views in `tools/qa/cameras/polish-w341-r5.json`
without displacements. The eight distant views are 227–610 m from their
model origins. The street camera is 1.68 m above the D. Luís I lower deck.

`node test/landmarks/civil-pixels.mjs test/landmarks/civil-proof.png`
compares 374a5be to the current model in the same pose. Each row has
before, after and an amplified absolute difference. The depth-buffered
CPU pass clips at 0.1 m and samples 3 × 3 per 480 × 270 output pixel.
It uses material colours and simple directional shading, without terrain,
atmosphere or other scenery. The Infante comparison isolates the proxy.
Counts below use a change of at least three channel units in any channel.

| Row | View | Distance to origin | Changed pixels |
|---|---|---:|---:|
| 1 | Vasco main span | 497 m | 2993 |
| 2 | Arrábida | 295 m | 1223 |
| 3 | D. Luís I | 253 m | 1068 |
| 4 | 25 de Abril | 610 m | 1252 |
| 5 | Águas Livres | 277 m | 863 |
| 6 | Vasco tower | 227 m | 355 |
| 7 | Infante proxy | 384 m | 326 |
| 8 | Vasco terminal pier | 592 m | 3111 |
| 9 | D. Luís I lower deck | 36 m | 5810 |

#### Validation

The final `node --test --test-concurrency=1 "test/landmarks/*.js"` run
passed all 185 tests in 309.3 s, including paint across LODs, finite
geometry, repeatability, structural supports and arch rings. A previous
run had three import failures while Sul's w345-parishes.js was absent.
They cleared once that file became available.

The single serial repository run included the buildings benchmark. Of
3,661 tests, 3,645 passed, 14 failed and two were skipped (7,111.8 s).
All failures were outside the national landmark package. A focused serial
rerun passed 9 of 17. Remaining failures were the Évora facade timeout,
three waterfront timing checks and their parent, Cabo Girão L0 timing
and two simulated browser startup tests. The shared tree was changing
during the run.

The native 1080p ANGLE High geometry benchmark uses 25 de Abril, the
largest near mesh (29,076 to 31,428 triangles, four draws either way).
Run `node test/landmarks/polish-angle.mjs --round5` and add `--control`
for identical baseline buffers. The initial prototype measured +0.966 ms
at p95. After thinning the plates and revising the hangers, exploratory
p95 deltas were +0.333, +0.185 and +1.969 ms, with identical-buffer
controls of +0.791 and +0.551 ms for the latter two comparisons.

| Final pair | Control p95 (ms) | Changed p50 (ms) | Changed p95 (ms) |
|---|---:|---:|---:|
| 1 | +0.02214 | -0.00285 | +0.57807 |
| 2 | +0.37619 | +0.00065 | +0.24041 |
| 3 | +1.23036 | +0.00249 | +0.35202 |

All three final comparisons exceeded the +0.2 ms paired p95 limit.
Two identical-buffer controls also failed. The budget remains unverified
pending an idle-machine measurement. No threshold was relaxed. This
microbenchmark uses a simple shader and does not measure a game frame.

### Round 6

#### Eligibility and visibility

Matched the national registry by exact ID against the W341 camera sets
and checked the corresponding builder changes in eb9ba39, 387df9f and
0656525. Rounds 1–4 cover 6 + 8 + 8 + 7 distinct national records. The
extra Seia pose is a regional check. Round 5 covers six of those records
again and the separate remote Infante structure. No untreated national
model remains. São Jorge belongs to Lisboa. This round leaves the runtime,
geometry, palette, digest fixtures and Round 5 performance work intact.

The following seven examples use the architectural references in Rounds
3 and 4 above. The three columns show changed pixels relative to the
pre-Round 3 model registrations at 387df9f. These are measurements of
previous work, not new geometry. Distances are slant ranges to a fixed
architectural target, distinct from the runtime distance to the LOD root.

| Sheet row and target | 10 m | 50 m | 200 m |
|---|---:|---:|---:|
| Cristo Rei observation deck | 4008 | 727 | 106 |
| Jerónimos museum tower | 8220 | 1040 | 111 |
| Batalha west portal | 7203 | 802 | 64 |
| Padrão flank shields | 28716 | 1986 | 173 |
| Clérigos belfry | 4813 | 1411 | 171 |
| Belém river loggia | 2326 | 215 | 20 |
| Pena clock tower | 3298 | 239 | 19 |

Belém and Pena show the smallest projected changes at both 50 and
200 m. The existing relief has limited coverage in these two views.
Counts depend on projected area, contrast and orientation. They do
not measure architectural accuracy or whole-building quality.

#### Reproduction

All 21 absolute-altitude cameras in tools/qa/cameras/polish-w341-r6.json
passed pose-check against v10 with a separate output. The pixel test
checks the three ranges and renders each image twice independently.
Run `node test/landmarks/icon-pixels.mjs test/landmarks/icon-proof.png test/landmarks/icon-difference.png`
for current views and amplified differences. The shared CPU rasteriser
uses the Round 5 settings and threshold above. Reproduced civil-proof.png
byte for byte after extracting it. No browser captures or ANGLE timing.

#### Validation

The national package passed 186/186 in 297.2 s, including paint and
the new deterministic image check. The isolated waterfront runs passed
4/7 and 2/7 including the parent. Both failed Ribeira das Naus and Cais
do Sodré. The second also failed Ribeira and Gaia.

One full serial run with the buildings benchmark took 4,833.9 s. Of
3,764 tests, 3,751 passed, 11 failed and two were skipped. Failures
were Évora GLES, five waterfront sites and their parent, survey generation,
Cabo Girão L0, simulated CDP hand-off and dense tile timing. Survey
generation could not import Sul's w345-halls.js during that run. All
four cases passed in isolation once the file was present. No thresholds
or fixtures changed.

### Round 7

#### Distance readability

- [Património Cultural](https://www.patrimoniocultural.gov.pt/pat_mun/torre-de-belem/)
  and [e-cultura](https://www.e-cultura.pt/patrimonio_item/7650) informed
  the two masses at Belém. Exposed more of the six bastion sentry drums
  above the merlons, rounded all ten cupolas, widened recesses and loggia
  piers, and added opaque shadow courses below the terraces. The six
  lower caps rise 0.90 m within the original tower envelope. The keep,
  lightwell, waterline, seven loggia openings and surveyed rings remain.
- [Parques de Sintra panorama](https://www.parquesdesintra.pt/media/y1ulum5c/a-p-pena-total-pt-a3plus_49b.pdf#page=1)
  and [kitchen terrace](https://www.parquesdesintra.pt/media/ga0ljdot/parquessintra_eventos_20201217_hr_mv_comp2.pdf#page=13)
  informed the ochre upper wing, cooler stone base, red convent, broad
  grey dome and smaller onion profiles. Raised the merlons below the
  existing pinnacles, enlarged the clock surrounds and moved the stone belt
  clear of the dials. Ornament dimensions are interpretive.
- Colours are local to the two material sets, set once before lazy LOD
  construction. No change to shared textures, other sites, thresholds,
  positions, building IDs or lighting hooks. Day/night tests pin the new
  colour values separately from the original palette.

| Model | Near triangles / draws | Middle | Far | Max local Y |
|---|---:|---:|---:|---:|
| Belém | 25972 / 29 | 9036 / 24 | 4804 / 16 | 29.70 m |
| Pena | 37996 / 57 | 25476 / 57 | 6048 / 34 | 34.76 m |

#### Headless comparison

All eight absolute-altitude cameras in tools/qa/cameras/polish-w341-r7.json
passed pose-check against v10 with zero displacement and separate output.
Distances are to the loggia and clock face. The LOD uses the distance
to the registry origin. Run
`node test/landmarks/distance-pixels.mjs test/landmarks/distance-proof.png`.
Each row shows b56de75, current and amplified difference. This also
compares all six 3D bounding boxes against the original builders and
checks the projected union of every triangle on a 5 cm grid. The first
Pena prototype gained 233/219/121 cells. Restored window widths and
kept the dial and hand depths, placing the new surround behind them.
All six final plan comparisons have zero changed cells. The
480 × 270 CPU pass uses the Round 5 settings, without terrain, texture
maps or atmosphere. The test renders each pose twice independently.

| Target | 10 m | 50 m | 200 m | 500 m |
|---|---:|---:|---:|---:|
| Belém changed pixels | 85443 | 24195 | 972 | 164 |
| Belém sky coverage changes | 1386 | 230 | 11 | 1 |
| Pena changed pixels | 73124 | 26045 | 2929 | 485 |
| Pena sky coverage changes | 796 | 172 | 18 | 4 |

At 500 m most changes are colour and shading within the silhouette.
These are different viewing angles from Round 6, with a different
baseline. Absolute pixel counts between rounds are not comparable.

#### Performance

The first Pena trial exceeded the paired limit (+1.578 ms). Reduced
small dome tessellation to 20/16/12 segments, retaining the profile
and main dome resolution. The intermediate projected ANGLE stream went from
38,480 triangles / 52 draws before to 37,756 / 55 after. Stream totals
include explicit triangulation of holes unlike the package counter.
With `node test/landmarks/polish-angle.mjs --round7`, the interim 50 m
paired p95 deltas were +0.15479, +0.04737 and +1.43549 ms. Corresponding
`--control` identical-buffer deltas were +0.20001, +0.57535 and
+0.88388 ms. Two of three comparisons passed. The +0.2 ms limit remains
unconfirmed under load. No changes to the Round 5 models.

After the final footprint correction, the 50 m Pena stream had 38,060
triangles and 57 draws. Three further pairs after the full suite gave
the following results. All three controls and two comparisons failed
the paired p95 threshold. An idle-machine check is still needed.

| Pair | Control p95 (ms) | Change p50 (ms) | Change p95 (ms) |
|---|---:|---:|---:|
| 1 | +0.53850 | +0.00189 | +3.92656 |
| 2 | +0.44838 | +0.00369 | +0.05902 |
| 3 | +1.01369 | +0.00275 | +1.05509 |

#### Missing landmarks

[The national audit](../../briefs/missing-landmarks.md) identifies 40
named generic buildings using features-v4, all six registries, CAOP
municipal polygons and decoded v10 L0 building IDs. No regional edits.

#### Validation

The package passed 190/190 before the plan correction. The 13 focused
tests passed on the corrected models, including day/night materials,
geometry, footprint support, mesh budgets and deterministic images.
Both isolated waterfront benchmarks passed 4/7, failing Ribeira das
Naus, Cais do Sodré and the parent. One serial repository run on the
corrected models with the buildings benchmark took 6,113.1 s. Of 3,845
tests, 3,832 passed, 11 failed and two were skipped. Failures were four
GLES facade tests, Ribeira, Cais do Sodré and their parent, island field
budgets, two simulated browser startup tests and native v8 replay.
No national landmark tests failed. No browser, rebake or commit.

### Round 8

The audit found four national replacements, three Norte replacements and
two crossings with only the baked road structure. No change to deck masks,
OSM ownership, grades, rail alignment, lights or regional generators.

| Crossing | Near and middle distance (50 / 300 m) | Long view (1500 m) |
|---|---|---|
| 25 de Abril | Split the tower X bays to clear the road and railway, added gussets and stringers. Side cables now dip below the chord. | Stronger hangers and continuous lower edge in the existing 0xb54b3d paint. |
| Vasco da Gama | Strengthened the stay fans and tower yokes. | Kept the fan and added a continuous soffit with capped piers to the low viaduct. |
| Arrábida | Slimmer spandrels and side ribs open up the concrete arch. | Single arc remains dominant. |
| D. Luís I | More distinct lower deck, hangers and paired chords. | Open iron lattice and both deck lines. |
| Infante | Norte owns the close view. | Finer arch sampling and paired posts in the distant structure. |
| Maria Pia | Norte retains the close ironwork. | Added an iron arch with two chords under the rail line at 59.8 m. |
| São João | Norte retains the close concrete span. | Added the deepened haunches under the 64.8 m railway. |
| Edgar Cardoso | Road-only crossing gains two portals, edge girders and 48 stays. | Two lateral fans frame the 225 m opening. |
| Salgueiro Maia | Road-only crossing gains two central masts, underdeck beams and 72 stays. | Single axial stay plane across the 246 m opening. |

Edgar Cardoso follows ways 278456056 and 278457026, including the diverging
grades, over the 405 m main structure described by
[Infraestruturas de Portugal](https://www.infraestruturasdeportugal.pt/pt-pt/condicionamento-na-ponte-edgar-cardoso-na-figueira-da-foz-1).
Salgueiro Maia follows 77344939 and 132475576 over 570 m
([LNEC, figure 3](https://repositorio.lnec.pt/jspui/bitstream/123456789/1012614/2/Pontes_Estaiadas_Final.pdf#page=4)).
Tower dimensions are schematic. Both sets of carriageways remain visible
with their existing generic supports and low v10 grades. The Vasco viaduct
uses the lamp plan between stations 414 and 7235.7 above the estuary.
The baked 5 m datum and its step to the high crossing remain unchanged.

The bridge runtime shares the existing origin and visibility logic. The
three Norte proxies yield to visible regional meshes. Added road structures
have no light sprites and claim no road masks. Triangle / draw counts for
Edgar, Salgueiro, the viaduct, Maria Pia, São João and Infante respectively
are 1644/3, 1944/2, 2628/1, 2100/2, 384/1 and 852/1. Only the four changed
national bridge geometry snapshots were refreshed.

All 30 absolute-altitude poses in tools/qa/cameras/polish-w341-r8.json
passed pose-check with a separate output file. The three bridge-proof PNGs
in test/landmarks follow camera order, ten rows each, with before, after
and amplified difference columns. Reproduce with
`node --max-old-space-size=4096 test/landmarks/bridge-scene.mjs <pre-round-source-directory-or-revision> test/landmarks/bridge-proof`.
The comparison used a snapshot of the working builders including round 5.
The CPU raster uses High tile selection, forward L0/L1 tiles within the
target range plus 960 m, ground, water, buildings, roads, bridge masks,
near owners and distant structures. It samples 2x2 per 480x270 pixel.
Flat colours and directional shading omit production shaders, textures,
animated effects, props and traffic. The counts measure the entire frame,
including neighbouring crossings. Four unchanged views retain Norte meshes.

| Target | Tiles at 50 / 300 / 1500 m | Pixels changing by at least 3 in any channel |
|---|---|---|
| 25 de Abril | 15 / 18 / 45 | 2842 / 2212 / 834 |
| Vasco da Gama | 16 / 20 / 17 | 4599 / 828 / 434 |
| Arrábida | 14 / 19 / 27 | 2332 / 569 / 77 |
| D. Luís I | 16 / 20 / 26 | 11090 / 496 / 194 |
| Infante | 15 / 16 / 21 | 0 / 650 / 285 |
| Maria Pia | 15 / 20 / 33 | 0 / 0 / 95 |
| São João | 16 / 13 / 27 | 0 / 7 / 487 |
| Edgar Cardoso | 18 / 22 / 49 | 21371 / 3555 / 104 |
| Salgueiro Maia | 16 / 15 / 42 | 23101 / 4626 / 194 |
| Vasco viaduct | 14 / 18 / 30 | 430 / 133 / 471 |

The nine new tests cover measured camera distances, repeatable finite
instance matrices, opacity, owner handoff, disposal, cable counts, budgets
and triangle clearance at the two suspension portals and the four baked
carriageways. The selected Ground and Life tests passed 94/94.
No browser, rebake, commit, full suite or performance benchmarks.
Bridge and paint tests passed 63/63. The final top-level landmarks run
passed 197/199. Both failures concern survey coverage (695 controls for
720 entries and 25 missing regional controls on regeneration). None of
the missing entries is a bridge. No survey data was changed.

### Round 9

The regional registry audit excluded Freixo and the Vila do Conde Santa
Clara aqueduct (norte), the Guadiana crossing and Amoreira (sul), and
Pegões and the Óbidos aqueduct under aqueduto-da-usseira (centro).
No second Figueira da Foz crossing was identified for "Barra". The
[official renaming](https://diariodarepublica.pt/dr/detalhe/resolucao-conselho-ministros/130-2005-241788)
identifies the Mondego crossing as Edgar Cardoso. No round 8 model changed.

Four new visual structures in river-crossings.js use the existing floating
origin and day/night structure runtime. Dimensions are approximations fitted
to v10 centre lines and elevations in mainland metres. They claim no masks
or new traffic surfaces and leave the original supports in place. The
five new structures stay opaque through 3750 m and fade out by 4500 m.
Existing structures retain their 15000 to 18000 m fade.

- [Lezíria](https://www.engenhariacivil.com/ponte-da-leziria-sobre-o-rio-tejo)
  has twin variable-depth box girders and seven pairs of piers on ways
  346357916/917. The six central 130 m bays keep their spacing. Both end
  bays stop short where the A10 descends to floodplain level in v10.
  The model covers the river crossing only.
- [Valença–Tui](https://repositorio.lnec.pt/bitstream/123456789/1015189/2/2015_RPEE.pdf#page=2)
  uses a five-span iron lattice, stone cutwaters and upper stringers.
  Road ways 48258508/498946461 and railway ways 30641204/30641206
  converge at 5 m in the middle. The open upper frame follows the elevated
  path 951654071 and rises for approach clearance. Rail traffic still
  follows the baked grade, so the two operating levels remain unresolved.
- [Santa Clara](https://www.uf-santaclaracasteloviegas.pt/autarquia/noticias/1396-ponte_de_santa_clara)
  connects the independently draped footways visually with haunched beams,
  low iron rails and stone noses. The 190 m overlay covers the mapped
  road span of ways 20001256 and 468418302, excluding bank approaches.
- [Rainha Santa Isabel](https://repositorio.lnec.pt/jspui/bitstream/123456789/1015241/2/C2008_CLME.pdf#page=2)
  uses one inclined mast, 19 forward and nine backstay pairs above separate
  north and south profiles. The local irregularities around the banks
  remain in the original surfaces.
- [Águas Livres](https://www.epal.pt/EPAL/menu/museu-da-%C3%A1gua/exposi%C3%A7%C3%A3o-permanente-patrim%C3%B3nio-associado/aqueduto-das-%C3%A1guas-livres)
  retains all 35 openings, surveyed foundations and the gallery alignment.
  Wider limestone rings, granite edges and a recessed course under the
  gallery distinguish the covered channel from the walls. A coarse
  structure yields to the mounted national model when visible.

All 15 absolute poses in tools/qa/cameras/polish-w341-r9.json passed
pose-check with a separate output and zero position corrections.
The five sheets in test/landmarks/r9 use the round 8 CPU scene method
and limitations above, with 50, 300 and 1500 m rows in each sheet.
The columns show the pre-round working tree, revised scene and amplified
difference. Water can coincide with terrain in this simplified raster,
especially in the Tagus floodplain. Counts measure change, not quality.
Reproduce with `node --max-old-space-size=4096 test/landmarks/bridge-scene.mjs <pre-round-source-directory-or-revision> test/landmarks/r9/scene r9`.

| Sheet | Site | Tiles | Changed pixels | Structure triangles / draws |
|---|---|---|---|---|
| 1 | Lezíria | 14 / 20 / 46 | 4516 / 1385 / 94 | 936 / 2 |
| 2 | Valença–Tui | 14 / 22 / 49 | 16516 / 1759 / 81 | 7884 / 2 |
| 3 | Santa Clara | 14 / 19 / 23 | 7158 / 287 / 40 | 2040 / 3 |
| 4 | Rainha Santa Isabel | 16 / 19 / 27 | 31355 / 2161 / 118 | 2052 / 3 |
| 5 | Águas Livres | 13 / 18 / 24 | 5991 / 1200 / 306 | 2330 / 5 (fallback) |

New tests check the measured camera ranges, deterministic buffers,
finite vertices, opacity, budgets, owner handoff, the stay count and
triangle clearance at baked road, rail and Santa Clara footway samples.
The selected Ground and Life tests passed 94/94. No full suite, dense
or waterfront benchmark, browser, rebake or commit. GPU cost remains
for the architect to measure.

The top-level run passed 201/205 before corrections. The far granite
exception in paint-lod was removed because the stone course now persists
at all tiers. Splitting the actual pier faces and omitting buried and
covered faces brought the arcade to 8786 / 3994 / 2330 triangles with
6 / 6 / 5 draws, inside the original limits. Both failures passed on
retest. The other two failures were registry coverage and survey
regeneration (695 controls for 735 records at the time of the run).
No control data was edited. None of the 40 missing controls is a
round 9 crossing.

### Round 10

Light plans now distinguish neutral white, warm white and amber deck
lighting. They are visual approximations, not measured photometry.
[Signify](https://www.signify.com/pt-pt/our-company/news/press-releases/2019/20190826-better-efficiency-and-lighting-quality-on-the-emblematic-april-25-bridge)
documents 120 white LED heads on the 25 de Abril deck.
[APCAP](https://www.apcap.pt/wp-content/uploads/2023/09/APCAP_Newsletter_N38_agosto_2023.pdf#page=7)
confirms the Vasco da Gama LED conversion.
[Águas e Energia do Porto](https://aguasdoporto.pt/noticias/ponte-luis-i-passa-a-utilizar-iluminacao-led-e-reduz-consumo-energetico-municipal)
reports 66 LED luminaires for Luís I. The split between the decks is
estimated. Current lamp technology on the other seven crossings could
not be independently confirmed. The colour choices below are provisional.
Markers are tied to the modelled tower tops and do not claim to reproduce
a surveyed aviation or navigation installation.

| Sheet | Bridge | Deck appearance | Deck / aviation count | Changed dusk, night pixels at 300 m | At 1500 m |
|---|---|---|---|---|---|
| 1 | 25 de Abril | White | 120 / 12 | 464, 561 | 854, 1002 |
| 2 | Vasco da Gama | Muted white | 588 / 4 | 184, 216 | 460, 567 |
| 3 | Arrábida | Amber | 24 / 0 | 284, 338 | 206, 233 |
| 4 | D. Luís I | Warm white | 66 / 0 | 339, 381 | 403, 424 |
| 5 | Infante | Warm white | 20 / 0 | 886, 829 | 523, 505 |
| 6 | Lezíria | Amber | 42 / 0 | 128, 150 | 135, 149 |
| 7 | Edgar Cardoso | White | 22 / 4 | 76, 91 | 62, 72 |
| 8 | Salgueiro Maia | Amber | 30 / 2 | 82, 102 | 90, 101 |
| 9 | Santa Clara | Warm white | 14 / 0 | 49, 55 | 33, 41 |
| 10 | Rainha Santa Isabel | White | 20 / 1 | 66, 79 | 62, 72 |
| 11 | Maria Pia | No new lamps | 0 / 0 | 146, 178 | 309, 330 |
| 12 | São João | Existing inspection row | 48 / 0 | 233, 287 | 639, 664 |

The 25 de Abril adds 20 tower accents at cross-beam levels and moves
98 cable lights out to the visible side of the main cables. Eight cooler
accents mark the Vasco pylons. The existing additive sprite shader uses
a minimum angular size, fog transmission, twilight weighting and a smooth
range cutoff. Lighting remains independent of L0 loading. One draw per
active region, at most 850 heads in the Lisbon batch, no point lights or
additional shadow passes. No changes to grade profiles, routes or masks.

The Infante, Maria Pia and São João national proxies now use the same
structural generators as Norte, with hollow triangular sections on thin
members. The proxy checks visibility up the mounted parent chain and
yields to the near owner, with no overlapping fade meshes. Broadside
silhouette intersection over union on a 25 cm grid at High was 1.0000,
1.0000 and 0.99997 respectively. The corresponding triangle / draw
counts are 1524 / 2, 3396 / 3 and 2720 / 3. Oblique views can still
show small differences in thin sections and material shading.

Ocean already renders the visible scene, including these camera-facing
emitters, in its High and Ultra planar mirror. The mirror uses the active
view and projection matrices. River capture requires an eligible reach
and an eye less than 150 m above water, with 540 m for the ocean.
Reverse depth disables that pass. No ocean edits or duplicate reflected
sprites. For analytic streaks without a planar pass, Ocean would need
a source of world-space lamp heads with elevation, radiance and visibility
from the bridge runtime. Its current marina selector only consumes L0
street lamp instances below 21 m, unsuitable for these elevated sources.

The 48 cameras in tools/qa/cameras/polish-w341-r10.json use absolute
altitudes on 21 June 2026. Each sheet in test/landmarks/r10 contains
dusk (solar elevation -2.5 degrees) and night (23:45 local) at 300 m,
then the same pair at 1500 m. The columns are before, after and amplified
difference. Reproduce with
`node --max-old-space-size=4096 test/landmarks/bridge-scene.mjs <pre-round-source-directory-or-revision> test/landmarks/r10/scene r10`.
The baseline is the working tree including round 9. The round 8 static
CPU scene method now projects the actual instance buffers against scene
depth, including dusk, fog and additive halo coverage. It approximates
exposure and tone mapping and omits the GPU sky, local floodlight
shading, moving traffic and water reflections. Pixel counts cover the
entire view including other bridges and are not subject masks. No
browser, rebake, commit, full suite or performance benchmark. GPU p95
and mirror appearance remain for the architect's captures.

Pose-check wrote a separate output with zero position corrections.
The 83 bridge and paint tests and 94 selected Ground and Life tests
passed. The top-level national run reported 180 passes and four failures.
During memory pressure two polish test files failed to finish. Both
passed on serial retry (36/36). The two remaining failures concern
survey coverage (695 controls for 773 records) and regeneration of the
placement fixture. No registry or survey data was edited.

### Round 11

São João shares one dark soffit, drip edges and tapered haunches across
the ten bearings of the Norte and national profiles. The 25 de Abril
railway now has deeper red X panels, gussets, lateral bracing and a
stepped anchorage at the Almada cable ends. Remote views use 288 open
diagonals. End nodes sit 0.8 m inside each end to keep the plates within
2,277 m. Only this bridge's geometry digest changed.

Secondary spans follow the following v10 OSM axes. The existing surfaces
still own all traffic, masks and heights. Eiffel already belongs to Norte
and Lezíria already has the national A10 crossing.

- [Dom Luís, Santarém](https://www.visitesantarem.pt/lista/ponte-d-luis/)
  uses 156254222. Fifteen schematic lattice bays respect the railway
  approach and a web steps in to clear track 156254214.
- Interpreted Mosteiro as [Mosteirô](https://edgarcardoso.pt/wp-content/uploads/2020/01/bridges-tunnels.pdf#page=7)
  on the Douro at Porto Antigo, EN211, unnamed way 127631460.
- [New Hintze Ribeiro](https://arquivos.rtp.pt/conteudos/nova-ponte-hintze-ribeiro/)
  uses 119663154 with six schematic supports.
- [Old Portimão road bridge](https://pt.wikipedia.org/wiki/Ponte_Rodovi%C3%A1ria_de_Portim%C3%A3o)
  uses 251074962 with eight metal spans following the eastern grade.
- [Duarte Pacheco](https://11crp.crp.pt/wp-content/uploads/2025/06/11_CRP_paper_135.pdf#page=2)
  has three ribbed arch sections under elevated way 344362497 only.
  Northern ways 19730983, 19836059, 309999295 and 540287098 diverge
  vertically by up to 30.2 m in v10. A full-width structure would block
  traffic. Leave the low western ramp interval (-165 to -99 m) open.

One active tier per secondary span, measured to the closest station,
with 180/215 and 740/850 m hysteresis and 4,500 m range. Peak per
addition was 12,852 triangles in Santarém and four draws on São João.
Tests check deterministic rebuilds, single ownership, lane clearance
and all three tiers. The Douro profile overlap remained 1 for Infante
and Maria Pia and 0.99997 for São João.

All 24 absolute poses passed pose-check unchanged. The eight r11/scene
sheets compare pre-round, current and amplified difference at 50, 300
and 1,500 m. Order is São João, 25 de Abril railway, Almada anchorage,
then the five axes above. All views changed, including 1,518 pixels on
the railway view at 300 m. This CPU scene raster includes neighbouring
tiles but omits GPU lighting and water shaders. Generic supports remain
visible in places, especially at Hintze Ribeiro. Distant changes can be
small (22 pixels at Mosteirô and Portimão).

131 targeted bridge, paint and national model tests passed after the
end-node fix and matching pitch assertion. 94 selected Ground and Life
tests passed. The wider module checks also flagged the missing regional
survey controls and placement regeneration (695 controls for 843 entries).
No survey, tile or route changes. No browser, rebake, commit, full suite
or performance benchmarks. GPU timing remains unverified.

### Round 12 - shared placement integration

The national fixture now contains 855 controls. All 695 prior rows are
unchanged. New rows cover Lisboa 31, Norte 37, Centro 32, Sul 30 and
Ilhas 30. The Node audit discovers numbered w*-survey.mjs modules in
sorted order and consumes their surveySites arrays. Legacy rechecks
are excluded by module and ID. W233 uses an object catalogue.
W342, W344 and W346 expose regional building catalogues. Their seeds
locate features-v4 files and their signed IDs select the actual shapes.
Lisboa uses its interior strip anchor, Centro the outer vertex mean and
Ilhas the polygon centroid. The W345 collector supplies Sul offsets.
No registry coordinate is copied into a placement control.

The existing buildPlaces function was exposed in memory for this run
without running finalize or the level 3 pass. With 3,292 existing
receipts and the prior 695 IDs it reproduced the parsed local index.
The refreshed data/tiles-v10/places.json has 45,745 rows (45,666 before).
81 generic landmark matches were replaced and all 855 origins were
verified. No non-landmark rows were lost. The generated index is local
and outside version control. The integration queue lists 104 L2 cells
for 226 outstanding replacement keys, all checked against decoded L0.

Tests passed 226/226 national, including 8/8 placement and generation
checks, 329/329 Lisboa including wave7-registry, 318/318 Centro, 471/471
Sul and 358/358 Ilhas. The initial Norte run and two Lisboa files were
blocked by a temporarily missing w343-r22.js. The Lisboa total includes
17 passing tests from those two files on retry. Norte passed 625/626
on retry. No browser, rebake, commit, full suite or benchmark.

### Round 12 - regional issues

No duplicate registry IDs, repeated building claims or origin residuals
above 5 m across the 855 controls. Maximum residual was 4.774 m in Centro.
The Southern detail audit passed with the regional baseline as supplied.

Norte, elevador-do-bom-jesus, tile 0/0/-41/409. In
test/landmarks-norte/w286.test.js:366 the corridor hook leaves 3,024
of 19,662 gnd.kerb indices after masking the isolated funicular roads.
Both gnd.dirt and gnd.rail reach zero. Reproduced independently.
This concerns the Norte corridor mask and Ground geometry, outside the
placement generator. No regional code or test was edited.

### Round 13

[Quality review](../../briefs/quality-national.md) ranks the 29 national
registrations and separately lists the 14 other structural subjects,
with sources and pre-pass geometry counts. Rebuilt ranks 1–6. Belém and
Pena already have the characteristic detailing and masses from rounds
3 and 7. Left both and the reviewed Alcântara arcade intact.

- Casa da Música has an open cut in each end of the faceted shell.
  Folded glazing sits 0.52–0.94 m behind the lip. The broader hall end
  now occupies both front facets. Rooflights follow the roof triangle.
- Guimarães has a dark core behind the keep's masonry, a recessed raised
  door, deep loops on all seven interval towers, quoins and capped merlons.
- Vasco da Gama has a stepped hotel crown with a sloping roof, external
  lift glazing and paired rims with radial supports at the lookout.
- Lisbon and Porto cathedrals have single and paired bell chambers
  respectively, with 1.48 m reveals, suspended bells, traceried roses,
  sloping courses and capped hip ridges. Repeated arch heads share a mesh.
- Jerónimos has twisted shafts, armillaries, niche canopies and projecting
  jambs. Far views keep the two rows of openings and south entrance.
  The paint test now requires dark at all three ranges for this model.

The six builders opt into deterministic stone and render weathering on
individual box instances. Local coordinates, ledge height and proximity
to the plinth affect the tint. Shared materials, map leases, OSM claims,
origins, foundation levels, registered heights and LOD distances are
unchanged. Ornament, rooflights and the hotel screen are interpretive.

| Model | Near triangles / draws | Middle | Far | Changed pixels at 20 / 80 / 300 m |
|---|---:|---:|---:|---:|
| Casa da Música | 1854 / 6 | 954 / 6 | 378 / 5 | 13811 / 6330 / 372 |
| Guimarães | 10332 / 3 | 7224 / 3 | 6096 / 3 | 36206 / 4412 / 304 |
| Vasco da Gama | 6490 / 9 | 3958 / 9 | 2014 / 9 | 10060 / 2788 / 369 |
| Sé de Lisboa | 13836 / 15 | 6216 / 14 | 3620 / 14 | 28485 / 3069 / 415 |
| Sé do Porto | 14844 / 29 | 7940 / 28 | 5056 / 27 | 16720 / 1647 / 229 |
| Jerónimos | 53544 / 47 | 15936 / 41 | 3600 / 18 | 9342 / 3084 / 680 |

All 18 absolute camera poses in tools/qa/cameras/polish-w341-r13.json
passed pose-check with separate output and zero remaining adjustments.
Run `node test/landmarks/quality-pixels.mjs` to recreate the six sheets
under test/landmarks/r13. Each row compares 38f0d84 geometry with the
rebuild under the same current registration and shows amplified difference.
Counts use a maximum RGB channel delta of at least 3 in a 480 × 270
CPU raster with 3× linear supersampling. The raster uses local ground
for placement and approximates linear instance tint. It isolates the
subject and omits GPU lighting, textures, terrain and adjacent buildings.

The continuity checks compare the visible front silhouettes at both
switches, test hysteresis and compare tints for matching transforms.
Minimum silhouette IoU was 0.9919 on Vasco da Gama at 400 m. The draw
check counts just the active tier. No browser, rebake, commit, full suite
or performance benchmark. ANGLE High p95 awaits the architect.
Final serial national run passed 233/233 with zero skips, including the
placement, byte reproduction, paint, geometry and continuity checks.

### Round 14

Rebuilt ranks 7–12 in [the national review](../../briefs/quality-national.md).
The registered positions, heights, replacement IDs, thresholds and footing
plans remain unchanged. The new tests pin the six pre-pass near envelopes
to centimetres, compare active silhouettes in both directions across LOD
switches, and check deterministic weathering on shared instances. Far
Águas Livres uses indexed surfaces only. Character poses, minor relief,
bell cap ribs and gallery vent placement are interpretive.

- [Rua Augusta](https://www.visitlisboa.com/pt-pt/locais/arco-da-rua-augusta).
  Rebuilt the attic figures, Glory's outstretched arms and wreaths,
  column capitals, dentils and the coffered barrel intrados.
- [Camões](https://arquivomunicipal.lisboa.pt/publicacoes/documento-do-mes/detalhe/os-balilla-e-a-homenagem-a-luis-de-camoes).
  The bronze poet has a mantle, pages and laurels. Eight smaller stone
  figures turn outwards on the stepped octagon.
- [Padrão](https://padraodosdescobrimentos.pt/padrao-dos-descobrimentos/).
  The old procession ran inside the flanks. Both sets of sixteen figures
  now stand on the sloping ledges, with the Infante and miniature vessel
  at the prow. Cut a recessed central entrance into the landward end.
  The three monuments above share batched lofted heads and mantles.
- [Cristo Rei](https://www.cm-almada.pt/monumento-ao-cristo-rei).
  Retained the four open porticoes, 82 m model platform and 28 m statue.
  Revised the shoulder, beard, hair, robe folds and palms. Sleeve pleats
  no longer displace the fingers by more than their radius.
- [Águas Livres](https://www.epal.pt/EPAL/menu/museu-da-%C3%A1gua/exposi%C3%A7%C3%A3o-permanente-patrim%C3%B3nio-associado/aqueduto-das-%C3%A1guas-livres).
  Projecting arch rings share the intrados and springing vertices.
  Recessed pier panels, ashlar courses and real channel wall reveals fit
  under the original limits by omitting buried shoulder bottoms and using
  six segments on middle-tier round arches. Roof remains in the gallery
  batch, preserving the surveyed centreline at its bend.
- [Bom Jesus](https://bomjesus.pt/bom-jesus/basilica/).
  Four Evangelists stand above the portico columns. Added window returns,
  fluted detailing, pediment relief, ribbed bulbous caps and open far bells.

| Model | Near triangles / draws | Middle | Far | Changed pixels at 20 / 80 / 300 m |
|---|---:|---:|---:|---:|
| Rua Augusta | 10580 / 12 | 6850 / 11 | 3010 / 8 | 18822 / 1998 / 121 |
| Camões | 7484 / 10 | 4202 / 10 | 1858 / 8 | 1865 / 152 / 11 |
| Padrão | 20604 / 11 | 10818 / 11 | 5718 / 11 | 16351 / 2190 / 153 |
| Cristo Rei | 10620 / 36 | 3880 / 25 | 1000 / 18 | 14636 / 1994 / 277 |
| Águas Livres | 8998 / 6 | 3946 / 6 | 2310 / 5 | 6355 / 6273 / 1297 |
| Bom Jesus | 15112 / 23 | 6668 / 18 | 1492 / 13 | 18543 / 1898 / 135 |

All 18 absolute cameras in tools/qa/cameras/polish-w341-r14.json passed
pose-check with a separate output file. Four are intentionally over water.
Minimum frontal silhouette overlap across the twelve switches was 97.96%
at 230 m on Camões. Only 11 pixels changed there at 300 m in the CPU
proof. The six sheets under test/landmarks/r14 compare the saved working
tree immediately before this round, current geometry and amplified delta.
The same isolated 480 × 270 method and RGB threshold as round 13 apply.
Run `node test/landmarks/quality-pixels.mjs r14 <source-directory>` with
the prior lisbon.js, cristo-rei.js, alcantara-aqueduct.js and
basilica-bom-jesus.js, or supply a Git hash containing those versions.
No browser, rebake, commit, full suite or benchmark. GPU timing, terrain
occlusion in the live engine and final lighting await capture review.

The national module run passed 238 of 239 tests after the gallery fix.
The remaining Fátima check excluded the whole concrete batch when the
regional chapel floor shared it with taller details. W231 now selects
base triangles at the same cutoff with unchanged overlap and centroid
limits. All eight fidelity tests passed on rerun. No regional edits.

### Round 15

Ranks 13–18 in [the national review](../../briefs/quality-national.md).
Kept the survey polygons, ground references, heights, traffic surfaces,
LOD thresholds and material keys. The relief, glazing layout and weathering
are visual interpretations. The references do not provide measured sections
for every detail.

- [São Vicente](https://www.amn.pt/DF/Paginas/FaroldoCabodeSVicente.aspx).
  Cut windows and an entrance into the exposed station walls, with 29 cm
  returns, granite sills and timber divisions. Reused the roof pitches and
  reduced rotational subdivisions to stay below 7,000 near triangles.
- [Vasco da Gama](https://www.lusoponte.pt/vasco-da-gama/projecto/tracado-e-construcao).
  Paired stems with open centres replace the end blocks on the 826 m model.
  The remote proxy retains the openings. The slab now has transverse ribs
  at stay stations, bearing steps and a recessed line under the coping.
  The separate estuary viaduct and deck alignment are unchanged.
- [Arrábida](https://www.municipiosefreguesias.pt/ponto-de-interesse/6937/ponte-da-arrabida).
  Added soffit brackets at the spandrel stations, lift shaft returns,
  bearing pads and fascia joints. Only the two changed bridges have new
  buffer digests in bridge-night.test.js.
- [Tomar](https://portal.arquivos.pt/record%3Bjsessionid%3D1B414ADDB935D67129F84194D34ACD45?id=oai%3APT%2FAMVDG%3A111293&s=KILTq).
  Rebuilt the Chapter Window surround with a deep inset cross light,
  intertwined rope loops, stone knots and open armillary bands.
- [Bom Jesus](https://bomjesus.pt/bom-jesus/escadorio/).
  White string courses, granite baluster caps, volutes and basin rims.
  Thin out balusters and simplify sculpture at distance. All original
  treads and landing levels remain in the model.
- [Fátima](https://jmj2023.fatima.pt/files/upload/ficheiros_pdf/pt-itinerario-santuario.pdf).
  The chapel and clerestory openings share 42 cm deep reveals. The new
  chapel roof planes slope up to the nave. The original surveyed caps
  close the masonry volumes. The regional models remain independent.

| Model | Near triangles / draws | Middle | Far | Changed pixels at 20 / 80 / 300 m |
|---|---:|---:|---:|---|
| São Vicente | 6504 / 25 | 4520 / 24 | 1984 / 22 | 9476 / 1157 / 83 |
| Vasco da Gama | 12288 / 3 | 7500 / 3 | 3492 / 3 | 26697 / 6971 / 1227 |
| Arrábida | 14388 / 2 | 8988 / 2 | 7164 / 2 | 33350 / 10213 / 1654 |
| Tomar | 36864 / 67 | 11028 / 65 | 2452 / 58 | 5363 / 1853 / 228 |
| Bom Jesus | 45508 / 9 | 30116 / 7 | 26168 / 6 | 35490 / 8309 / 1496 |
| Fátima | 32553 / 44 | 19133 / 41 | 5957 / 34 | 18016 / 5161 / 254 |

The national module passed 245/245 tests, including placement, paint,
fidelity and walking clearance. The expanded quality file passed 25/25
separately, including six additional deterministic buffer and budget checks.
Each pane corner matches a reveal vertex on all three levels. Minimum
frontal overlap at the twelve transitions was 96.32% at 940 m on Vasco.
The ground lane-drape, life lane-surface and water-routes tests passed 16/16.

The 18 absolute-altitude cameras in tools/qa/cameras/polish-w341-r15.json
use 20, 80 and 300 m slant distances. Pose-check used a separate output.
Run `node test/landmarks/quality-pixels.mjs r15 <source-directory>` with
the pre-pass country.js, country-icons.js, bridges.js, convent.js and
fatima-sanctuary.js or their Git revision. The six sheets in
test/landmarks/r15 show before, after and amplified difference using
the round 13 isolated CPU method. The far lighthouse change is small.
GPU timing, terrain occlusion, lighting and in-engine captures remain
unverified. No browser, rebake, commit, full suite or benchmark.

### Round 16

Ranks 19–24 in [the national review](../../briefs/quality-national.md).
All six still had specific omissions. The registered heights, horizontal
envelopes, origins, deck levels, OSM replacement masks, material keys and
distance thresholds remain unchanged. The carving, ironwork and foundation
sections are interpretations within the surveyed plans.

- [Évora municipal inventory](https://www.cm-evora.pt/wp-content/uploads/2023/12/INVENTARIO_PATRIMONIO_ALTERACAO_PDME.pdf).
  Fourteen tapered granite shafts now have flutes, marble bases and folded
  acanthus leaves under the abaci. Batched faces replace the individual
  round ornaments. The distant temple drops from 15,740 to 1,404 triangles.
- [Castelo dos Mouros](https://www.parquesdesintra.pt/media/fxwab5ec/aconquistadocastelo_m-sousa.pdf).
  Recessed bedding below the walk, deep tower loops and a stepped royal
  crown. The distant curtain merges the solid fraction of the parapet into
  its height. Minimum frontal overlap at the 700 m switch rose from 90.40%
  to 95.22% in the working comparison, the lowest of the twelve switches.
- [Luís I inspection](https://www.utap.gov.pt/PPP%20Ferroviarias/Viaporto/Anexos%20ao%20Caderno%20de%20Encargos/Anexo%209%20-%20CE%20-%20Anexo%20IV%20Ap%C3%83%C2%AAndice%20K.pdf#page=11).
  Added transverse portal bracing, node plates, shoes, stepped skewbacks
  and upper cross beams on the 52-panel arch. Adjusted the bases of three
  shafts to the sampled quays while keeping their heads at 60 m.
- [25 de Abril construction photographs](https://static.publico.pt/infografia/Local/InfografiaPonte25Abril.pdf).
  The Lisbon end now has a stepped anchorage and steel saddles. Paired
  stems reach ground or water below the two anchorages and the northern
  approach. Uniform International Orange remains free of vertex and
  instance tint. Stepped concrete reveals provide shadow lines. Reduced
  the changes in cable thickness across tiers on both bridges. Only these
  two near buffer digests changed in the night fixture.
- [Tomar rotunda study](https://medievalista.iem.fcsh.unl.pt/index.php/medievalista/article/download/392/385/503).
  Eight pointed lancets cut through the sixteen-sided drum to inset backs
  62 cm behind its faces. Added radial roof hips and nested archivolts with
  bosses tied to the portal curve.
- [Santa Justa](https://www.e-cultura.pt/patrimonio_item/5753).
  Opened the observation platform to the sky. A helical stair runs through
  a well in the deck, with railings and gallery brackets. Both cars have
  inset glass on the outward side and vertical guides.

| Model | Near triangles / draws | Middle | Far | Changed pixels at 20 / 80 / 300 m |
|---|---:|---:|---:|---|
| Évora | 9524 / 5 | 4912 / 5 | 1404 / 5 | 18276 / 1679 / 109 |
| Mouros | 25598 / 29 | 8844 / 26 | 2484 / 25 | 2520 / 585 / 65 |
| Luís I | 36588 / 3 | 20244 / 3 | 15456 / 3 | 6240 / 3208 / 368 |
| 25 de Abril | 41640 / 4 | 36000 / 3 | 26172 / 3 | 48370 / 14455 / 2218 |
| Charola | 11212 / 19 | 5876 / 18 | 2900 / 10 | 7511 / 1016 / 66 |
| Santa Justa | 20380 / 7 | 7732 / 7 | 3940 / 7 | 3119 / 726 / 45 |

Pose-check returned a byte-identical separate output for the 18 absolute
altitudes in tools/qa/cameras/polish-w341-r16.json. The six CPU proof
sheets under test/landmarks/r16 use the same isolation, scale and RGB
threshold as round 13. At 300 m changes to Santa Justa, Mouros and the
Charola are subtle. Reproduce with
`node test/landmarks/quality-pixels.mjs r16 <source-directory>` and the
pre-pass country.js, country-icons.js, mouros.js, bridges.js and lisbon.js
or a Git revision containing those versions.

Tests compare repeated buffers, pre-pass envelopes, active LOD silhouettes,
paint, opening returns and both road and rail clearances. The new terrain
test samples 18 support axes on the two bridges at all three levels against
v10 elevation or sea level. The final national run passed 264/264 with no
skips. The 16 targeted ground and life tests passed.
No browser, rebake, commit, repository-wide test run or benchmark. Live
terrain occlusion, lighting and ANGLE timing await capture review.

### Round 17

#### Capture review fixes

- [Almada anchorage](https://www.ippatrimonio.pt/sites/default/files/inline-files/JPEE2022_IP_P25A_artigo_2.pdf#page=2).
  Two 16 × 12.7 × 2.4 m concrete boxes reached 83.5 m, cutting across
  the two red webs at station +982. The extra rail supports also extended
  above the crosshead. Six receding concrete courses now end at its
  underside at 69.71 m. Steel legs, spreaders and braces carry the cable
  saddles around the travel envelopes. Removed the paint test exception
  for concrete in the web. Updated only the 25 de Abril buffer digest.
  Both the main tiers and the independent proxy check the contact height.
- [Santa Iria da Ribeira de Santarém](https://www.visitesantarem.pt/roteiros-e-percursos-pedestres/).
  The near round 11 Santarém sheet in test/landmarks/r11/scene-4.png
  reproduces the dark block on sand. This identifies the view by visual
  match. The local span is the D. Luís road crossing, way 156254222,
  above the separate railway 156254214. The road centreline stays within
  6 mm of the overlay axis at the L0 vertices. Ground already generates
  the supports on a nominal 45 m interval. The extra 75 m set in the
  national truss placed dark blocks between those supports. Removed that
  duplicate set on all tiers, retaining the truss, rail clearance and
  the separate Portimão supports. Checked the bridge way in L0, L1 and L2.
  A regression test rejects overlay geometry below the chord or outside
  the deck strip. No ground or traffic data changed.

#### National review

Rebuilt ranks 25 and 26. The five remaining entries in the original
ranking included three already detailed models. Pena has its coloured
wings, domes, clock and open cloister. Belém retains the loggia, sentry
turrets, ropes and armillary spheres. Batalha already has a multi-order
portal, lantern, open chapels and buttress lines. No changes to those three.

- [Coimbra clock and bells](https://www.campeaoprovincias.pt/pdf/campeaodigital1447.pdf#page=6).
  Twelve 48 cm deep windows replace applied panels on the shaft. Added
  keystones, bronze dial rims, clappers and cornice relief. The four bells
  now survive the far switch, removing the old bronze palette exception.
- [Clérigos architectural reference](https://imprensanacional.pt/wp-content/uploads/2022/03/DGPC_RP4.pdf#page=99).
  Replaced six stacked solid boxes with three levels of deep round-headed
  windows, four clock faces and two open stages with bells, galleries,
  pilasters and ribs on the cap. The stone tones use deterministic
  instance weathering. The proportions of secondary mouldings and the
  support sections are interpretations within the original envelopes.

| Model | Near triangles / draws | Middle | Far | Changed pixels at 20 / 80 / 300 m |
|---|---:|---:|---:|---|
| Coimbra | 8916 / 18 | 4612 / 17 | 2344 / 12 | 5877 / 454 / 48 |
| Clérigos | 12020 / 19 | 6844 / 16 | 4484 / 15 | 12325 / 2153 / 192 |

Minimum frontal silhouette overlap at the four switches was 98.64%.
All nine absolute poses in tools/qa/cameras/polish-w341-r17.json passed
pose-check byte for byte with separate output. The last three are the
specified Cristo Rei coordinates aimed at the south anchorage, the r11
Almada close view and the r11 Santa Iria view. The heading at Cristo
Rei is inferred. The static scene sheet changed 35, 14,475 and 2,350
pixels respectively. Use the close view to judge the truss. The two
tower sheets use the same isolated CPU method as round 13.

Reproduce the three sheets with the pre-pass national source directory
or a Git revision containing it.

```text
node test/landmarks/quality-pixels.mjs r17 <baseline>
node test/landmarks/bridge-scene.mjs <baseline> test/landmarks/r17/scene r17
```

The national module passed 270/270 with no skips, including placement,
paint, clearance, determinism and all tower LOD transitions.
The 16 targeted Ground and Life tests passed. No browser, rebake,
commit, repository-wide suite or performance benchmark. Live lighting,
occlusion and ANGLE timing remain for the architect's capture review.

### Round 18

Architectural night lighting covers 17 national models, including both
Tomar volumes, both Bom Jesus models and the additional Rosary Basilica
in Fatima. The existing footing shader now has one opt-in program variant
with warm overlapping washes on the lower walls and upper stages. Bell
openings have soft masks in height and plan, centred on one or two towers
after applying the registry rotation. Material colour still modulates the
wash. All three LODs share the same profile. No new geometry, render pass,
texture, draw call or light object. Bridges and regional palettes retain
their existing behaviour.

The sky supplies dusk through uNight. The simulated Europe/Lisbon clock
is sampled once per minute per settings object, including time jumps.
The wash and the old footing light fade together from 00:50 to 01:00
and stay off through dawn. Clockless previews use the sky factor alone.

The 36 absolute-altitude cameras in tools/qa/cameras/polish-w341-r18.json
pair 21:30 and 23:45 for each model and repeat Belem and Clerigos at
14:30. Pose check used a separate output. Reproduce the 18 sheets with

```text
node test/landmarks/bridge-scene.mjs footing test/landmarks/r18/scene r18
```

Each row compares the prior footing wash, the revised lighting and an
amplified difference. The static CPU raster uses streamed tile meshes,
national landmark replacement IDs, terrain, water, buildings, nearby
bridges and national models with depth testing. It approximates the
shader with face normals and flat albedo, without live textures, sky
scattering, auto-exposure, bloom, traffic or dynamic shadows. The two
night times intentionally share full intensity. Between 1,644 and 55,612
pixels per night view changed by at least three channel units at 480x270.
Both daytime controls matched byte for byte.

The national module passed 289/289 with zero skips, including placement,
paint, all three LODs, camera pairs and the summer and winter curfew.
No browser, rebake, commit, full repository suite or dense benchmark.
Live shader compilation, exposure and Lisbon/Porto GPU timing remain
for the architect under the round override.

### Round 19

The Almada anchorage had six tiers, but the first two lateral setbacks
were only 5 and 15 cm per face. Its diagonal view consequently showed
one grey surface. Both anchorages retain their foundation envelopes
and top elevations. Tier ledges now project over recessed wall faces,
with lateral setbacks of 1 m or more and concrete buttress ribs. Dark
pour bands and rain tracks share the existing concrete batch through
linear instance colours. The near and middle tiers have actual rebates
for doors and small vents. The dimensions of these fittings and the
stain placement are inferred from the review, within the prior envelope.

The north and south crossheads start at their respective concrete
heights of 69.95 and 69.71 m and extend to the original 72.59 m. The
dark saddles enclose the cable ends at 84 m. The same beams and saddle
shoes are used in the national model and the bridge-night fallback.
Footings, pier shafts, bearings and cap ledges carry through the
viaduct approaches on both banks. Terrain conceals most of the
landward Almada support, so the visible work there is concentrated on
the tops of its two bearings. The road and rail surfaces remain at
82 and 73 m with their original masks, alignment and placement.
International Orange still covers the primary steelwork.

| National tier | Triangles | Draws | Triangle limit |
|---|---:|---:|---:|
| Near | 44,364 | 4 | 45,000 |
| Middle | 37,956 | 4 | 38,000 |
| Far | 27,000 | 4 | 27,000 |

The near tier uses four materials. The middle and far tiers each
gain one draw for the steel finish. The distant fallback keeps the
terraces, support bands and saddles and drops the service hardware.
No registry, survey, tile, road, rail or bridge-night light-plan update
is needed for integration.

All 11 absolute-altitude cameras passed pose-check without changes.
The supplied Cristo Rei coordinates and northeast heading are retained
as a context shot. The anchor is southwest of that point, so a second
view uses the same coordinates and altitude with the lens aimed at it.
The other nine views cover both anchorages and both approach viaducts,
including four views at 1.7 m above local ground.

```text
node test/landmarks/bridge-scene.mjs 47ad101 test/landmarks/r19/scene r19
```

The 11 static CPU sheets in test/landmarks/r19 show the previous model,
the new model and an amplified difference. At 480 by 270, the four
anchor views at 60–99 m change 2,917–4,715 pixels by at least three
channel values. The two Almada approach views change 741 and 271
pixels, and the two Alcantara approach views change 6,543 and 2,800.
The southwest Cristo Rei view changes 99 pixels at 823 m, while its
northeast context changes zero. The CPU raster includes tile geometry
and the instance colours. Near-plane clipping keeps the foreground
terrain in the approach views. It omits live textures and shadows.
The architect's real-client review should check the oblique Almada
views, daylight shadow lines, and the transition to distant fallback.

The national module passed 290/290 tests. The Ground deck and Life lane
continuity suites passed 8/8 together. There were no skips. Only the
April 25 Bridge reference digest was refreshed. The repository-wide
suite and dense GPU benchmarks remain with the architect.

### Round 20

Guimaraes and Batalha use wider, warmer overlapping uplight from the
footing. The castle profile lights the curtain walls through the tower
cornices and the keep above them. Batalha's larger reach raises the
west front and clerestory at both far review ranges. Both changes use
the existing emissive shader, curfew, material palette and mesh batches.
They add one shared uniform, with no geometry, draw calls or light objects.

#### Traffic diagnosis

The v10 road payload is independent of the landmark mesh. Ground calls
`bridgeRoadParts` in `client/ground/roads.js` to grade the replacement
pavement and its structure. Life builds traffic from the different
source in `client/life/build.js:cleanPaths`, reading raw `road.z`.
`LifeGraph.add` in `client/life/graph.js` disables the ordinary pavement
sampler on bridge, tunnel and non-zero layer edges. Cars and road buses
therefore interpolate the old elevations in `sampleLane`. Scheduled
vehicles are separate. `decodePath` and `collectTransit` in
`client/life/transit.js` sample the independent heights in
`routes.generated.js`. The client adds 0.067 m at model submission.

| Landmark deck | Model datum | v10 way vertices on the modelled interval |
|---|---:|---:|
| 25 de Abril road motorway | 82 m | 52.17–72.26 m |
| 25 de Abril railway | 73 m slab, 73.16 m railheads in Near | 26.37–72.14 m |
| Vasco da Gama cable-stayed motorway | 50 m | 5.00–10.60 m |
| Arrabida motorway | 70 m | 42.76–65.59 m |
| Dom Luis I upper light rail | 62.50 m | 55.30–57.44 m |
| Dom Luis I lower road | 10.50 m | 3.85–5.00 m |

The two Alfa-Sul paths sample heights of 26.54–71.79 m within the
25 de Abril span. Porto-D samples 56.05–62.50 m across the upper
deck. Lisbon 15E and 18E do not traverse the bridge. The 15E
track near Museu da Carris ends up in the north approach corridor
below the bridge, with 8.24–10.77 m on the identified crossing.
Porto Tram 1 and 18 likewise pass under Arrabida near station −124
m, with track levels well below 70 m. The Baked v10 motorway and
railway errors in the table are negative. The reported objects
10–30 m above the truss cannot be attributed to these vehicle paths
from this evidence. Capture the selected instance's model/route ID
or lane source way, zone, position, terrain and deck variant in the
client if the high traces persist.

#### Integration request for Ground and Life

The shared read-only adapter is in `client/landmarks/bridge-line-profile.js`.
It grades identified ways and inserts exact grade and mask boundary
vertices. Its transition lists use shared v10 way endpoints plus the
known scheduled service IDs. It retains original way IDs, layer and
flags. Approach-only rows deliberately carry no replacement owner.
The adapter is tested against Ground's existing splitter on all four
25 de Abril ways. These changes do not yet route production traffic
through it. Wire the following changes together.

1. In Ground's `buildRoads` loop, prefer
   `bridgeTrafficProfile(tile.zone, source.id)` over
   `bridgeLinesForTile(tile)?.get(source.id)`. Replace the existing
   `bridgeRoadParts` body with a wrapper delegating to
   `bridgeLineParts(tile, source, deck)`. Maintain the old record for
   every way without a round-20 grade. Pass the original
   `modelSurface` policy and use only the returned `owner` to mask
   structure. A connecting way keeps its procedural ribbon and
   supports. Preserve the graded height before `fitLaneToSlope` and
   `fitPavingProfile` for graded sections. Use the actual connector
   support intersections to seat piers, and retain tunnel hiding.
2. Before `cleanPaths` emits vertices, use the same
   `bridgeLineParts(tile, sourceRoad)` on matched ways, before
   direction normalization and graph edge construction. Pass through
   unmatched roads and keep the original ID, one-way flags, layer and
   live node keys. At `LifeGraph.add`, skip `laneSurface` on these
   authored grade ribbons even if a connecting way has layer 0.
   Life's existing cross-layer continuation can then use the shared
   endpoint heights without raising its 0.65 m join tolerance. For
   pose submission, use the actual top of pavement (existing Ground
   road lift 0.05 m where the paved ribbon is visible), or the slab
   datum on a masked replacement. Account for the 0.067 m model
   origin offset in `LifeModels.putVehicle` only at the contact
   submission, keeping graph and routing heights in physical metres.
3. Use `bridgeTransitDatum(zone, service.id, e, n, h, true)` in
   `collectTransit` for Alfa-Sul and Porto-D before culling and
   submissions. Keep XY, direction and timetable distance. Recompute
   carriage pitch with the corrected height at the two tangent
   samples (2 m for single vehicles and min(0.42 × carriage spacing,
   8 m) for consists). Keep the original hidden segment masks and
   the rail-to-tunnel portal. The bridge profile is the 25 de Abril
   slab plus 0.16 m in the modelled span, feathered through the
   approach. Procedural railheads are 0.175 m above the Ground rail
   datum, so apply their own contact offset outside the model and
   blend the two contact conventions before passing the train pose
   to `LifeModels.put`. On Dom Luis I the top of the landmark deck is
   62.5 m. Check each contact visibly and subtract the renderer's
   0.067 m from the submission height when the authored contact is
   used. Keep Lisbon and Porto tram routes on their separate paths.
4. Vasco's old boundaries connect motorway vertices near station
   −417 at 9.5 m and +417 at 5.0 m to a central slab at 50 m.
   Activating only Life would lift vehicles off the adjoining
   Ground viaduct. Build the Ground ramps through the
   600 m profile on either side first, with continuous supports.
   The existing far-only `estuary` overlay in `bridge-spans.js`
   is fixed low concrete. Trim its first segment at +1013 m
   (interpolate the crossing on the VASCO_VIADUCT segment), and
   use the corresponding profiled fallback Ground approach before
   that station. Keep the low overlay from +1013 m to +7235.7 m
   and leave its later baked grades in place. Update the lamp path
   across the same blended area together with the ramp geometry.
   No mask should discard the independently graded carriageways.

Client acceptance for the integration pass should compare rolling
wheel/rail contacts across both road and rail joins on all four
bridges. Check the south 25 de Abril tunnel portal and adjacent
layers and capture the Alcantara view with the source IDs if any
flying actors remain. The existing rail strips are a simplified
straight pair, so also check the transversal alignment of the
actual OSM tracks at the portal instead of laterally snapping
the lower city railways to the bridge.

#### Cameras and static evidence

The June 21 set has four afternoon views for each of the four
bridges and four 21:30 views. Batalha is shown at 450 and 760 m
horizontal range. Guimaraes is shown at 100 and 310 m. All 20
absolute-altitude cameras passed pose-check without corrections.
The three replaced round-19 poses are
`almada-anchorage-street-60m` → `almada-anchorage-slope-57m`,
`almada-approach-street-27m` → `almada-approach-slope-12m`, and
`almada-approach-ridge-59m` → `almada-approach-ridge-100m`.
They retain their subjects. The new sightlines were checked against
conservative trunk/canopy bounds from Props' v10 instance batches.
All 11 revised round-19 poses also passed pose-check unchanged. Both
checks wrote to separate files.

```text
node test/landmarks/bridge-scene.mjs 3349771 test/landmarks/r20/scene r20
```

The 20 PNGs show a static CPU scene with tiles, water, buildings,
national models and per-instance bridge tones at the actual LOD.
For traffic, the first panel uses stable checkpoints from the
current Life graph and decoded rail paths. The middle panel is
the proposed adapter's checkpoint height, not live traffic after
integration. Blue ribbons indicate proposed road approaches still
to be built by Ground. The old viaduct can remain visible below
them in the proof. The proofs use neutral vehicle silhouettes with
no trademarks or live schedules. The third panel amplifies pixel
differences. The night comparisons use the existing and new shader
profiles with approximate surface normals and dawn/dusk response.
Guimaraes changes 5,173 and 436 pixels at 100 and 310 m. Batalha
changes 695 and 151 at 450 and 760 m. Live exposure, exact foliage
silhouette and real client traffic rendering await integration and
client capture. No browser, rebake, commit or dense benchmark.

The national module passed 298/298. The directly relevant Ground
deck/drape and Life lane-contact tests passed 16/16. There were no
skips. The repository-wide suite and dense GPU benchmarks remain
with the architect.

### Round 21 — Vasco da Gama approach merge

The approved Ground ramps supply the approach pavement and piers
from station ±413 to ±1013 at L0, L1 and L2. The
separate low estuary fallback still began at +414 beneath the east ramp.
Its new first cross section is at +1013 m, with centre z
40.3066 m interpolated from the two neighbouring survey points.
The low viaduct continues through +7235.7 m at its original elevations.
Both caps follow exact station planes across the full width. Every
internal join shares the same cross section. No slab, footing or
crosshead from this fallback extends west of +1013 m. The trimmed
overlay is a single opaque batch of 2,372 triangles, including piers.

The night plan retains 600 light heads and all its original stations.
Only the 60 ramp heads change. Each ramp has 15 heads on the outer
shoulder of each carriageway. The heights use that carriageway's
v10 data, the same `profiledBridgeRoad` interpolation as Ground,
and the 0.05 m pavement lift. Each head is exactly 8 m above its
stored surface sample. Samples are rounded to the nearest millimetre.
The rest of the low viaduct lights, the cable-stayed deck lights and
pylon lighting match the prior plan, as do lights on the other bridges.
There is no tile reading in the night-light runtime.

Refresh the derived fixture if the Vasco approach profile changes.

```text
node test/landmarks/vasco-ramp-samples.mjs --write
```

The 12 original W354 r15 absolute-altitude cameras passed pose-check
and reproduce byte for byte in the separate output. For night evidence
the proof renderer repeats the three Vasco poses at 23:45.

```text
node test/landmarks/bridge-scene.mjs 701b4ee test/landmarks/r21/scene r21
```

The 15 CPU comparison sheets use the same integrated Ground in both
panels, and swap only the national span and light-plan modules. They
show the old rendering, the integrated result and the pixel difference.
The daylight east-join and estuary comparisons change 4,929 and 12,478
pixels by at least 3 channel values at 480 × 270. The low beige slab
under the east ramp is absent. The Ground piers remain visible and
reach the water. The west-join day view is unchanged. At night the
west-join, east-join and estuary comparisons change 114, 5,018 and
12,873 pixels. The Arrabida and Dom Luis I controls are unchanged.
The Almada control has eight changed horizon pixels with no change
to the April bridge geometry or lamps.

The geometry test checks the actual vertex bounds, full-width caps
and continuity in all three detail invocations. A separate test
resamples both v10 carriageways to verify the statically stored lamp
positions. The tested light plan checksum includes every untouched
head and the exact positions of all other bridge lights.

No update to deck masks, ground data, traffic APIs, tile bakes or
camera files is needed for this overlay and light integration.
The CPU renderer does not exercise live exposure or shadowing. Final
client capture can verify the east seam and both rows of ramp lights.

The final national module run passed 301/301 tests, and the directly
relevant Ground bridge-profile file passed 6/6. No skips in either run.
The repository-wide suite, browser captures and dense benchmarks
were not run.

### Round 22 — nine bridge spans and deck grades

| Crossing | Existing structural model | Baked way datum inside model | Runtime road or track datum |
|---|---|---:|---:|
| Infante | Norte concrete deck arch and a matching fallback | 64.67–71.50 m | 73.80 m |
| São João | Norte haunched box girder and matching fallback/soffit | 62.69–65.10 m | 64.80 m |
| Maria Pia | Norte iron lattice arch and matching fallback | No active way in v10 | 59.80 m reserved for mapped historic rail |
| Freixo | Norte twin box girders, formerly generic when unloaded | 1.04–22.01 m | 26.80 m |
| Edgar Cardoso | Two cable-stayed carriageways with structural edge girders | 3.10–9.99 m | 3.05–9.99 m, separate per-way knots |
| Salgueiro Maia | Single-plane cable stays and two concrete girders | 16.62–18.53 m | 16.61–18.58 m, separate crossfall |
| Marechal Carmona | Procedural OSM slab | 6.74–10.31 m | 6.73–8.18 m, continuous EN10 profile |
| Lezíria | Concrete multi-span floodplain and river viaduct | 4.97–5.13 m | 5.00 m over the modelled river bays |
| Guadiana | Sul two inverted-Y pylons and fan stays, formerly generic when unloaded | 5.00–14.81 m | 24.70 m |

The v10 probes identify water beneath every main crossing, with the
Douro approach valleys and Tagus floodplain intact. Maria Pia remains
a non-operating historic railway. The actual Norte registry places
Freixo from `BRIDGE_PLACEMENTS`, despite the older alternative coordinates
in `norte/placements.js`. The new fallback uses the actual registry
transform. Guadiana shares Sul's authored far generator and alignment.

Marechal Carmona is now a structural model on EN10 way 29103113, with
five 103.5 m steel spans, straight lower chords, parabolic upper
chords and concrete approaches. Its roadway centre follows the
curved v10 trace. The right-bank approach uses 460 m and the left-bank
approach extends to the end of the mapped way, about 241 m. The
approach pier rhythm is an interpretation within that plan. The
published layout and truss form come from the project engineer and
the constructor's historical account.

- [A2P Ponte Marechal Carmona](https://a2p.pt/projeto/ponte-marechal-carmona/)
- [Seth historical works, page 3](https://www.seth.pt/wp-content/uploads/2024/08/2024Rev01_Seth_Obras_Historicas_PT.pdf#page=3)

The independent cable-stayed decks now share their per-carriageway
profiles between pavement, soffits and the lamp rows. Lezíria's
concrete slab meets its 5 m datum. The bridge service hides tagged
Ground soffits and piers while the appropriate regional model or
national distance model is visible. Ground pavement and rails remain
separate. Profile boundaries leave approach structures outside the
main spans. The two new Douro footing supplements also seat the
previously raised regional pier feet. São João's additions are at
stations +225, +304 and +382 m. Freixo has 11 additions across its
two carriageways. The fallback includes the same feet in its own
concrete batch. No synthetic footing rests on an old low slab.

#### Integration

Ground's existing `profiledBridgeRoad` and the Life road graph already
consume the new data through `bridge-line-profile.js`. For W354, the
L0 structure batches must keep the original `aBridgeMask_*` attributes
on their soffits/piers only (the new records all use
`modelSurface: false`). Preserve the untagged pavement and rail
surfaces. At L1/L2 skip a part with a replacement `owner` only inside
its cut interval, keeping the graded approach parts, as in the
round-15 road builder. The current Ground profile tests exercise this
contract. No further Ground mesh edit is required for these records.
For passenger boarding or driving in the approach joins, route
`norte/build.js`'s collision proposal through `profiledBridgeRoad(tile,
line)` when available and use its corrected `parts`, retaining the
legacy `bridgeRoadParts` policy for unprofiled ways. Do not blanket
flatten connector ways or change their layer, length or way ID.

For W358, `bridgeTransitDatum` recognises the two São João catalogue
services. In `client/life/transit.js` add both `Alfa-Norte` and
`CP-Porto-Aveiro` to `bridgeServices` with
`{ profile: bridgeTrafficProfile(0,14262188), approachRailhead:.175 }`.
The existing tangent and carriage submission functions can then use
the graded slab plus its 0.175 m railhead. Current raw schedule
samples span 62.74–65.12 m. Keep Maria Pia outside the active services.
This change remains pending in Life.

#### Mesh counts

Cells show triangles/draws for geometry only. Norte uses one mounted
High-quality model per bridge. Its separate footprint supplements
are included where present. São João's existing soffit is included at
each tier. Fallbacks and mounted models are mutually exclusive.

| Crossing | Mounted or independent near | Middle | Far | National fallback without regional owner |
|---|---:|---:|---:|---:|
| Infante | 2,364/2 | 2,364/2 | 2,364/2 | 1,524/2 |
| São João | 7,530/8 | 7,290/8 | 5,562/8 | 5,202/7, 4,962/7, 3,234/7 incl. soffit |
| Maria Pia | 6,708/2 | 6,708/2 | 6,708/2 | 3,396/3 |
| Freixo | 3,652/4 | 3,652/4 | 3,652/4 | 2,212/3 |
| Edgar Cardoso | 1,884/4 | 1,884/4 | 1,308/4 | same structure |
| Salgueiro Maia | 1,968/3 | 1,968/3 | 1,104/3 | same structure |
| Marechal Carmona | 9,252/3 | 6,900/3 | 4,236/3 | same structure |
| Lezíria | 936/2 | 936/2 | 936/2 | same structure |
| Guadiana | 5,112/3 | 1,440/2 | 1,008/2 | 1,008/2 |

```text
node test/landmarks/bridge-r22-scene.mjs --budgets
node test/landmarks/bridge-r22-scene.mjs
```

The 18 absolute-altitude cameras passed pose-check unchanged in a
separate file. The daytime proof raster uses current v10 Ground,
water and city context plus the real model meshes. Near frames use
the regional model when one exists. Far frames exercise the national
fallback. Each scene is also rasterised with the target hidden to
measure pixels attributable to that bridge. The 18 views show
943–23,173 target pixels at 768 by 432. Carmona contributes 4,495
and 943 pixels. Lezíria contributes 5,677 and 1,366 pixels. Live
GPU, motion, shadowing and transit submission remain outside the
CPU proof.

The national module passed 316/316, the directly relevant Ground
bridge tests passed 6/6 and the headless Life bridge tests passed
3/3. There were no skips. No repository-wide suite, browser, rebake,
commit or dense benchmark was run.

### Round 23 — Marechal Carmona and Salgueiro Maia capture fixes

Marechal Carmona's r22 structure closed the full 10.2 m slab with
pale concrete. The 8 m L0 EN10 asphalt ribbon covers the middle at
the road datum plus 0.05 m, leaving the pale slab edges exposed. At
L1 and L2, Ground omits the owned part of EN10 and the full concrete
top was exposed. A dark, opaque pavement now closes the slab at the
same datum in all three model tiers. The fascia and soffit use a more
weathered stone grade. The five 103.5 m spans, structural limits,
pavement grade, Ground masks and lamp plan are unchanged.

The v10 scan runs along the entire registered station range and
samples the wet corridor at 119 stations and up to 24 m either side
of the road centre. It finds 329 L0 asphalt contacts at the specified
road lift and no competing surface at deck elevation. The parent
scans include the actual Ground approach buffers. They retain
low water and shoreline geometry but no second pavement across the
river. The CPU camera also contains a distant water/sky edge visible
with the bridge hidden. The samples behind the bridge resolve to
river water at 0.065 m at 1.4–1.75 km and sky beyond roughly 1.85 km
in the far view. The replay cannot reproduce any oversized airborne
plane or establish how that distant edge appears in the live shader.
Confirm Carmona's two views in the next live capture.

Salgueiro Maia's former pier centres at 195 and 266 m left a 71 m
unsupported gap on each approach. The open stayed back span now runs
78 m from each pylon to its first pier. The pier centres stand at
stations ±201, ±243 and ±283.5 m, preserving the 42 m and 40.5 m
structural spans and the joint at ±285 m. There was another gap
outboard of each joint because the first retained Ground piers only
begin around 377–380 m. Two pairs of lane-centred supports per bank
now sit under the existing approach soffits at ±325.5 and ±352 m.
Their first bay retains the 42 m rhythm and their two shorter spans
join the procedural supports without doubling the piers. Each footing
uses the v10 ground below its own carriageway. The test verifies
bearings, open back spans and the handoff to both lanes' procedural
piers in L0, L1 and L2. The remaining access viaducts retain their
procedural layouts and road elevations. No Ground, Life or bridge
profile API integration is required.

- [LNEC load tests, figure 1](https://repositorio.lnec.pt/bitstream/123456789/1012663/2/T3_14-SM.PDF#page=1)
- [NOVA Salgueiro Maia study, figure 3.2](https://www.dec.fct.unl.pt/sites/www.dec.fct.unl.pt/files/documentos/premios/2018/Ana_Joaquim.pdf#page=42)
- [Tribunal de Contas bridge and viaduct spans](https://erario.tcontas.pt/pt/actos/rel_auditoria/2004/rel028-2004-2s-anexos.pdf#page=98)

| Bridge | Near triangles/draws | Middle | Far | Changed pixels, near/far |
|---|---:|---:|---:|---:|
| Marechal Carmona | 9,252/4 | 6,900/4 | 4,236/4 | 718 / 314 |
| Salgueiro Maia | 2,208/3 | 2,208/3 | 1,344/3 | 428 / 100 |

The asphalt costs one opaque draw with the same triangle count as
r22. Salgueiro Maia adds 240 triangles with the existing draw count.
The four 768 × 432 CPU frames reuse the r22 cameras, under
`test/landmarks/r23/`. All 18 original poses passed pose-check
without moving. Pixel changes compare each r23 image with its r22
counterpart at a threshold of 5 levels in any of the three channels.
The four views have 4,495/943 and 13,302/1,485 visible target pixels
near/far, respectively. No live GPU timings, browser, rebake or
repository-wide suite were used.

The focused landmark tests passed 90/90, including paint and LOD
coverage. The grounded traffic checks passed 10/11 initially, and
the Life bridge checks passed 3/3. The remaining Ground case, the
Luiz I mounted replay, initially stopped because the archived Life
bundle imported `fitLowerLuizWheels` from a module that lacked that
export. The architect reran it separately after the Life update and
all 398 contacts passed, with a maximum residual of 0.224 m.

### Round 24 — approach collision and night lighting

Norte now admits L0 road ways with an authored Ground profile even
when they have no legacy bridge-deck entry. It sends the same
ownership runs to collision that the paved surface uses. Unowned
roads receive the 0.05 m pavement lift. Owned variable decks retain
their surveyed datum. Only legacy deck records contribute boarding
metadata. The builder still excludes tunnels, rails, unrelated ways
and malformed samples. The shared profile API, lane geometry and
streamed tile data are unchanged.

The collision regression reads the v10 fragments for 20 approach-only
ways at 10 crossings, including both banks where separately profiled
ways exist. It also checks native Carmona's ownership and boarding
datums and verifies walk and drive contacts through the mounted
collision service. The architect's supplementary scan covered 68
distinct mapped approach-only ways and 78 ownership runs.

| Bridge | Night treatment | Bridge light heads / triangles | Captured structure triangles / draws |
|---|---|---:|---:|
| Infante | Neutral-white central heads and low walkway lights, warm concrete arch | 47 / 94 | 2,364 / 2 |
| São João | Ambient and incident light only. No confirmed continuous inspection row in the railway records or v10 data | 0 / 0 | 7,290 / 8 |
| Maria Pia | Warm wash on the historic iron lattice. No road or railway fixture row | 0 / 0 | 6,708 / 2 |
| Freixo | Warm-white carriageway lighting following the approximate 32 m rhythm | 44 / 88 | 3,652 / 4 |
| Edgar Cardoso | Neutral-white road lights, 10 per side across the 405 m main bridge at 40.5 m pitch, with four retained obstruction markers | 24 / 48 | 1,884 / 4 |
| Salgueiro Maia | Two obstruction markers. The inspection source confirms the restriction on bridge lighting near the aerodrome | 2 / 4 | 2,208 / 3 |
| Marechal Carmona | 120 neutral-white heads, based on the documented inventory before the municipal renewal, distributed at roughly 20 m over the EN10 span | 120 / 240 | 6,900 / 4 |
| Lezíria | Existing warm road lighting, 42 heads on the modelled 864 m river section. The 42 m target pitch is an estimate based on the existing plan | 42 / 84 | 936 / 2 |
| Guadiana | Cool white pylon and cable wash. The documented works cover ornamental and fluvial signalling systems, and the sources and v10 data do not establish a deck fixture row | 0 / 0 | 5,112 / 3 |

Each active light region uses its existing single draw. The shared
Douro batch submits 181 quads (362 triangles), down from 192 quads.
The other active batches remain at one draw each. The lit surfaces
use the existing structure draws shown in the table. These are CPU
submission counts. ANGLE timing was outside the requested checks.

No v10 lamp point survey covers these nine decks. The Infante's
municipal works record identifies central separator and walkway
lighting. The plans estimate their 31.1 m and 23.8 m intervals,
respectively. Freixo uses the spacing seen in the nearby procedural
v10 fixtures as a reference. Colour temperatures are visual
estimates unless the source identifies the technology. The Edgar
Cardoso electrical survey reports 70 road heads across the crossing
and full viaduct approaches, so the national 405 m span uses the
corresponding 40.5 m rhythm. Carmona's 2022 municipal record reports
the renewal of its existing road lighting. The arches proposed in
the later rehabilitation are outside this modelled state.

Infante and Freixo use existing v10 Props lamps and Ground pavement
irradiance while those fixtures are mounted. The national additive
batch suppresses matching fallback heads by station, row and deck
elevation, then restores them when the relevant tile leaves the scene.
Fixtures on a lower road do not participate. Regional and national
bridge variants use the same local wash on the existing materials.
This preserves day geometry, depth and palette, needs no extra
structure draw, and requires no Ground or Life integration.

- [Infante municipal lighting works](https://www.cm-gaia.pt/fotos/editor2/documentos_financeiros/relatorio_conta/2009relatorioconta.pdf#page=94)
- [Infante central separator and walkway renewal](https://24noticias.sapo.pt/atualidade/artigos/iluminacao-na-ponte-do-infante-comeca-a-ser-substituida-terca-feira)
- [Infante night photograph from the contractor](https://fcdiegues.com/docs/apresentacao.pdf#page=27)
- [Águas do Porto report, Maria Pia scenic lighting](https://aguasdoporto.pt/files/uploads/cms/Relat%C3%B3rio%20e%20Contas%202022.pdf#page=49)
- [Freixo lighting poles, Infraestruturas de Portugal](https://www.infraestruturasdeportugal.pt/pt-pt/conclusao-de-empreitada-na-ponte-do-freixo)
- [Edgar Cardoso electrical inventory, section 6.9](https://comum.rcaap.pt/server/api/core/bitstreams/70c5ac8f-1062-477e-884f-9695701fb15f/content#page=132)
- [Salgueiro Maia inspection, Estrutovia](https://pt.linkedin.com/posts/estrutovia---consultores-de-engenharia-lda_ponte-salgueiro-maia-sobre-o-rio-tejo-em-activity-7187116966803869696-Myl3)
- [Carmona fixture inventory before renewal](https://omirante.pt/opiniao/2021-04-13-Ponte-Marechal-Carmona-tem-120-candeeiros-mas-mais-de-metade-estao-avariados-7bcf0a71)
- [Carmona municipal renewal and nighttime photograph, p. 14](https://www.cm-vfxira.pt/cmvfxira/uploads/document/file/4226/bm_45.pdf#page=14)
- [Night observation of the Lezíria crossing](https://www.academia.edu/38951899/Espa%C3%A7os_de_media%C3%A7%C3%A3o_infraestrutural_interpreta%C3%A7%C3%A3o_e_projecto_na_produ%C3%A7%C3%A3o_do_territ%C3%B3rio_metropolitano_de_Lisboa)
- [Guadiana rehabilitation, Infraestruturas de Portugal](https://www.infraestruturasdeportugal.pt/pt-pt/concluida-obra-na-ponte-internacional-do-guadiana)
- [Guadiana pylon and stay lighting photograph](https://www.huelvahoy.com/articulo/ayamonte/el-puente-del-guadiana-brilla-mas-que-nunca-con-la-nueva-iluminacion/20210528162727163568.html)

The nine absolute-altitude views in `polish-w341-r24.json` passed
pose-check without moving. Each depicts 22:00 at 222–421 m from its
aim point. The CPU proofs in `test/landmarks/r24/` replay static v10
terrain, water and bridge geometry. The relevant views show 3,451
Infante, 1,438 Maria Pia and 3,212 Guadiana pixels receiving the
local wash. The CPU replay does not run live exposure, traffic,
city light pools or reflection shaders. Fixture handoff against the
actual v10 lamp plans matched 34/47 authored Infante heads and 10/44
Freixo heads and verified restoration on unload.

The focused landmark run passed 111/111, including the regional and
national day/night shader-chain checks, bridge handoffs and paint/LOD
coverage. Five directly related Ground profile tests also passed.

### Round 25 — Carmona pale-water investigation

The reported pale trapezoid does not reproduce in the headless
comparisons against master `291e79b`. Both sides of the comparison
read the same v10 tiles through their own revision's actual worker
and Ground builders. The renderer replays the original near and far
cameras. No runtime bridge, water, exposure or lighting change was
made on this evidence. The reported live artifact remains open.

The CPU ablation compares 4,361 near and 2,276 far water samples
behind the centre of the crossing. With the national structure
present, 692 near and 76 far samples become steel pixels. The
samples behind the legitimate projected silhouette remain water.
Removing the Ground structure mask, pavement, soffit or piers
individually leaves the same count. Removing the steel batch alone
restores all 692 and 76 samples. Running candidate Ground without
any national model gives exactly the master water RGB and coverage.
The extra pixels follow the sparse steel bars in the proof, with
water retained in the open bays. The result does not establish that
the steel causes the reported live trapezoid.

The CPU regression uses 953 near and 1,613 far reference pixels,
including fixed open-bay witnesses inside the projected silhouette
and samples beyond the 19 m steel envelope. Both cameras match
master at 0/255 maximum channel difference. The samples beyond the
silhouette also match at 0/255 in ANGLE (947 near and 1,607 far),
with or without the steel batch. The native ANGLE
readback uses the production inland-water fragment shader and depth
testing with the same polygon offset as the client. It runs on
D3D11/RTX 5080, with indexed geometry expanded from the submitted
buffers, and does not start a browser. The proof holds camera and
lighting uniforms fixed and omits the streamed sky LUT, client
post-processing, Life and the Props draws. It is not a full client
capture.

The Carmona water is a native kind-1 `gnd.water` surface.
`riverReachForView` returns no reach at either eye, so ground water
has no planar river reflection. At the near camera the coast
distance is 512 m, outside the ocean surface's 240 m planar bound.
At the far camera the coast distance is about 86 m, where the ocean
can request a planar pass, but the river surface does not sample it.
The scene-only bridge meshes do not cast shadows. The mask is scoped
to the bridge's tagged Ground structural batch. It does not touch
the untagged water or running pavement. Mask and Ground asphalt
ablation leave the open-water comparison unchanged. The sampled
Props outside the deck are `dock-cleat` and `life-ring` instances
at 0.50–0.56 m on mapped pontoon ways 155218750 and 155218758.
Their model radii are 0.45 and 0.52 m, respectively.

The other eight round-22 bridges have the same native water-buffer
positions, normals, indices, UVs and `aWater` attributes as master
in the checked L0–L2 tile windows. The local water metadata and atlas
samples for the Carmona, Lezíria and Guadiana cameras also match.
The Douro L2 interpolated coastal field differs in some shared
Ground tiles, including `0/2/-6/18` near Infante. That field is a
separate shore-source change and it is not the Carmona mechanism.

```text
node test/landmarks/bridge-r25-ablation.mjs --write
node test/landmarks/bridge-r25-angle.mjs
```

The test-only live diagnostic in `test/landmarks/bridge-r25-visibility.mjs`
accepts the mounted scene and an existing capture callback. For
example, after positioning and settling the camera:

```js
const game = globalThis.__game;
const scene = [...game.world.adapter.visibleTiles()]
  .find(tile => tile.node?.parent).node.parent;
await withCarmonaCaptureVariant(scene, 'truss', captureCurrentPose);
```

Test each variant against an adjacent unmodified capture at the
same pose. The variant names are `model`, `truss`, `pavement`,
`soffit`, `piers`, `lights`, `restore-ground`, `ground-road`
and `dock-props`. The unmodified case calls the capture callback
directly. The bridge parts, lights and opt-out Ground/Props
variants use camera layer masks so a regular bridge visibility
update cannot undo the diagnostic. `restore-ground` shows only
the bridge-tagged original structural meshes. `ground-road`
suppresses asphalt batches in the tagged tiles, which may contain
other asphalt ribbons. The helper restores every modified layer or
visibility flag even if the capture throws. Keep the camera and
tile set fixed for one capture. Nothing imports this helper in the
runtime.

All 16 focused tests passed, including the round-24 night lighting
checks, 75 unchanged native water tiles, the two RGB regressions and
the diagnostic's restoration checks. Ten CPU and ANGLE proof PNGs
are under `test/landmarks/r25/`. No browser, rebake, commit or
repository-wide suite was run.

### Round 26 — regional bridge and dam contact

The scope is the eight W341 cases in W354's Round 19 top 25 plus both
Régua town crossings. Eiffel is tested separately for road and rail.
Eight primary way grades at seven sites now use the surveyed running
surfaces in the existing Ground/Life adapter. Arouca retains its
verified dedicated replacement. Two sites need regional model and
approach work. No regional model, placement, abutment, line ID,
footprint or registered height changed. The new data supersedes the
baked elevations only on listed ways and signed station intervals.
The knots preserve the outer junction heights. Only the sections
with a physical model acquire an owner. Unowned approach pavement,
supports and independent crossings remain available to Ground.

The four Portuguese National Committee on Large Dams records give
crest elevations of [139 m at Pocinho](https://cnpgb.apambiente.pt/content/pocinho),
[25.5 m at Crestuma-Lever](https://cnpgb.apambiente.pt/content/crestuma-lever),
[81 m at Régua](https://cnpgb.apambiente.pt/content/r%C3%A9gua) and
[163 m at Caniçada](https://cnpgb.apambiente.pt/content/cani%C3%A7ada).
The W274 model places its pavement at those elevations, including
the curved sections. Owned L0 procedural pavement is suppressed by
the existing bridge mask. The Norte dam mesh hook can still adjust
the road position by up to 5 cm at the crest, which matches the
existing Ground ribbon lift. Crest ownership ends before the road
peels away from the structure. For example, way
`1427393177` continues on the Pocinho model after `34509032` and
turns toward `208137691` off the end of the plate. Crestuma's
lock-side road grade joins the three mapped through ways. At
Caniçada, the western and eastern outer junctions meet their
connected ways `141790606` and `183404426`. No crossing is selected
by proximity alone.

At Arouca 516 the baked path is a straight vertical interpolation
between the abutments. The mounted grating has 23.4 m of sag over
127 sections. This matches the [2020 engineering account](https://iconline.ipleiria.pt/bitstream/10400.8/7371/4/CNME2020-Livro-proceedings-final_ISBN_DOI.pdf#page=60).
The existing Norte collision strips are already sagged at the
source vertices. They remain walk-only and their midpoints agree
with the grating to 5.55 mm. The national grade table exposes
that same 127-panel profile for comparisons. The regional
replacement still controls the runtime: the index hook uses the
baked elevations to locate and remove the procedural geometry.
Moving that geometry before the hook would leave an extra deck
in the scene. The raw datum reported by the generic W354 pass
continues to differ from the live collision strips at this site.

The [Eiffel heritage record](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70343)
places road traffic on the upper deck and railway traffic on the
lower deck. The mounted model has a 15.00 m road slab and a 10.80 m
rail floor. Ground builds a running head at 10.975 m on that floor.
The rail grade rejoins way `421326645` at station −399.626 m and
grade 7.71 m and way `225287839` at +478.423 m and grade 5.09 m.
The approaches are limited to 4.08% and 3.70% respectively. The
road grade rejoins the Viana junction at −375.605 m and 6.60 m
and the Darque surface at +506.654 m and 4.11 m. The road still
turns away from the ironwork west of −251 m and has a full-width
Ground pavement, including shoulders outside the narrow slab.
The engineering source gives a [7.50 m truss depth](https://spgeotecnia.pt/wp-content/uploads/2023/05/ESTRUTURAS-ESPECIAIS-DE-ACESSO-PARA-AS-OBRAS-DE-REABILITAAO-E-REFORAO-DOS-PILARES-E-FUNDAAAES-DA-PONTE-EIFFEL-EM-VIANA-DO-CASTELO_1.pdf#page=1).
The current regional model separates the two floors by 4.20 m.
These grades fit the mounted artwork. A survey of both actual
rail abutments and the road approaches is needed before changing
that separation and fitting the ten truss spans in Norte. No
scheduled Life route currently uses the Eiffel rail way.

The Roman Bridge at Tavira keeps the existing gently ramped
regional deck. The seven-metre step was between the different
layer elevations of the same node on `171894084` and `171894073`.
The connections now meet the original approaches west of
−57.768 m and east at +51.408 m. At the Régua road bridge the
72.85 m plate joins the short southern approach `46986280` and
the two branch ways `31567550` and `826459178`. The branch
ramps reduce their highest sampled grades from 20.84% and
22.38% to 12.11% and 8.69%. The steepest corrected native
approach segments at the west of Crestuma-Lever, north of the
Régua road bridge and east of Caniçada improve from 42.80% to
32.80%, 39.23% to 22.84% and 30.11% to 27.51% respectively.
The converging routes retain their endpoints. These ramps
remain steeper than ordinary carriageways.

**Regional integration requests**

- **Norte, São Gonçalo (`150016241`).** The [heritage record](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70622)
  documents a horizontal deck over the three arches. The rendered
  72.22 m plate sits well above the western square and above the
  eastern junction. Survey the two high-level plaza connections
  before fixing an absolute grade. The bridge nodes at local
  stations −34.397 and +34.392 m connect to `1241658640` and
  `1276613691` at baked 61.70 m and to `150016239` at 67.37 m.
  The latter reaches the junction at +38.372 m and 69.06 m with
  `119037765`, `150015947` and `252720462`. A ramp from the
  current model to that junction in 3.98 m would have a grade
  of about 79%. Confirm which western links share the upper
  square and preserve the independent quay and lower roads.
  Adapt the regional arch crowns and spandrels to the resulting
  flat plane. Once that datum is ready, register the deck only
  between the two bridge nodes and grade the matched approach
  IDs no farther than their first unaffected junction.
- **Norte, Régua footbridge (`93750325`).** The [rehabilitation](https://www.casais.pt/documentos/CN27%20-%20web.pdf#page=4)
  ties the historic iron bridge to high-level approaches. The
  regional 58.80 m deck is below both v10 meeting points
  (−149.297 m at 62.58 m and +149.303 m at 63.12 m). Verify a
  flat recalibrated running height near 62.90 m as a candidate.
  Raise the deck, trusses and parapets together and extend the
  existing pier heads. Preserve the abutments and five spans
  in plan. Use `1456577777` on the negative bank, with the
  `221123407` joint at −156.181 m and 65.39 m, and `221123411`
  on the positive bank, with the +156.969 m node at 63.35 m.
  Check access paths or steps at those controls before setting
  the grade. Lowering the existing approach to the old model
  would imply about 44% over the 22 m to the negative bank's
  street near `88499921`. Neither of these two sites receives
  a live height override in this round.

**Reproduction and results**

Run `node test/landmarks/bridge-contact-r26.mjs` for the scoped
W354 screen, physical probes and mounted triangle replay. The
bundled minimal way selection retains the original OpenStreetMap
geometry (© OpenStreetMap contributors, ODbL). It reads elevations,
flags and widths from the unchanged v10 tiles. The older W354 mesh
audit uses the raw Norte placement for Eiffel, 64.86 m in plan
from the mounted registry with 8.66 m of lateral displacement.
It consequently misses all 75 model centre samples after the
road grade change. The replay uses the actual registry transform
and finds 148 of 148 centre contacts on the upper slab. The Ground
rail test measures the heads and the mounted model test measures
their supporting floor. For Arouca the mounted replay takes its
contact heights from the same regional collision strips the
player uses.

| Site | W354 earlier model error | Running surface after | After maximum mounted error | Triangles / draws |
| --- | ---: | --- | ---: | --- |
| Pocinho | 30.365 m | 139.00 m crest | 0 mm | 3080/6, 1488/6, 868/6 |
| Crestuma-Lever | 17.445 m | 25.50 m crest | 0 mm | 3266/6, 1594/6, 934/6 |
| Arouca 516 | 14.470 m against the baked grade | 294.57–322.91 m on the existing collision strips | 18 mm across tiers | 4984/5, 2588/5, 1248/5 |
| Régua dam | 10.275 m | 81.00 m crest | 0 mm | 2494/6, 1122/6, 770/6 |
| Eiffel road | 10.000 m datum | 15.00 m | 0 mm centre, 43 mm Ground lanes | 9408/2, shared road and rail |
| Eiffel rail | absent from original W354 inventory | 10.80 m floor, 10.975 m rail head | <1 mm floor and head | same mesh as road |
| São Gonçalo | 7.480 m | 72.22 m model, unchanged | 7.510 m on the refined replay | 552/7, single model |
| Tavira | 1.501 m, with 7.000 m at the abutment | 4.19–6.10 m on the main model deck | 6 mm across tiers, 0.05 mm at the shared node | 2148/4, 1028/4, 664/4 |
| Caniçada | 6.075 m | 163.00 m crest | 0 mm | 2776/6, 1216/6, 520/6 |
| Régua road | 5.890 m | 72.85 m | <1 mm | 6576/2, single model |
| Régua footbridge | 4.645 m | 58.80 m model, unchanged | 5.038 m on the refined replay | 4860/2, single model |

Eiffel road improves from 597 missing Ground rays to 0/733.
Régua road improves from 270 to 0/270. Eiffel rail has 0/328
missing rail-head rays in the new scoped run. The two deferred
sites retain 60/60 and 219/228 missing Ground rays respectively.
The four dam tops, Tavira and Arouca are tested on their mounted
model faces and have zero misses in the running band across
all their tiers. The table counts only the landmark draws and
triangles. Eiffel, the two Régua town bridges and São Gonçalo
use a single existing regional mesh plus Ground's streamed
pavement where appropriate. No new model draw or triangle is
introduced. The existing GPU budget was left for architect capture.

Ten poses at 108–248 m in `tools/qa/cameras/polish-w341-r26.json`
passed `pose-check` unchanged, with output written separately.
`node test/landmarks/bridge-contact-r26.mjs --proofs` reproduces
the ten CPU whole-scene PNGs under `test/landmarks/r26/`. Comparing
against the same frame with the target hidden attributes at least
1,300 visible pixels to each model. These proofs use the worker
payload and the mounted landmark geometry with its bridge mask.
The Arouca scene applies its dedicated index mask. The live
surface-fit hook is tested separately on the dam crests.

All 45 selected national Landmarks tests passed, including
`paint-lod` and the Round 22 bridge checks. The directly affected
Ground and Life selection passed 21 tests. The selected Norte and
Sul dam, Arouca and Tavira regressions passed 16 tests, including
the test that removes every generic Arouca deck triangle.

### Round 27 — bridge lighting and contact review

The 22:00 September poses have solar elevations of −28.56° at
Salgueiro Maia and −30.33° at Guadiana. The runtime night uniform is
1 at both poses. Loading revision `291e79b` and the working tree
side by side with `node test/landmarks/bridge-night-r27.mjs` isolated
the following results from traffic, reflected light and the weather.

| Landmark light instances | Master | Before Round 27 | After Round 27 |
| --- | ---: | ---: | ---: |
| Salgueiro Maia road lamps | 30 | 0 | 30 |
| Salgueiro Maia aviation markers | 2 | 2 | 2 |
| Guadiana road lamps | 0 | 0 | 0 |

Round 24 removed the Salgueiro Maia deck plan entry. The restored
rows keep the original 38 m rhythm and linear RGB radiance
`[3.8, 1.72, 0.49]` with a 0.73 m halo parameter. Each head is
7 m above its carriageway's surveyed grade and 0.15 m inside the
slab edge. The two aviation heads retain `[5.6, 0.041, 0.013]`
and 0.89 m. All are in one existing draw with 64 triangles total.
The per-head fade begins at 2,567.5 m and reaches zero at
3,950 m. The batch is active within 4,500 m of the site at night.
Foreshortening, occlusion and fog affect on-screen visibility.
The two absolute-altitude 22:00 views in
`tools/qa/cameras/polish-w341-r27.json` passed pose-check. The
static CPU night replay under `test/landmarks/r27/` recorded
198 and 204 depth-tested halo samples. Run
`node test/landmarks/bridge-r24-scene.mjs --r27` to recreate them.

Guadiana still uses its pylon and stay wash. In a ±125 m strip
around the bridge axis extending 1,200 m past either end, the
v10 Props planner returns 21 fixtures on master and 18 in the
working tree. The missing fixtures sit at stations +832, +843
and +872 m on the road network east of the bridge. They project
left of the 420 m QA camera's frame at 67° vertical FOV and
16:9. The nine sampled fixtures at +332–613 m have matching
positions in both revisions. Restoring only the old motorway and
link eligibility rules in the current Props module in memory
recovers the three distant positions. The lamp-glass emission is
`[3.6, 2.088, 0.9] * vLampGlass` at full night in both revisions.
Those fixtures depend on Props tile residency, LOD and frustum.
They have no landmark sprite cutoff. The report of missing dots
in the architect's exact capture is still unresolved because
its pose and traffic state were unavailable. There is no
landmark-side lamp change at Guadiana in this round.

The national contact replay regenerated the inventory in memory
from features-v4. It processed 5,497 ways, 4,849 of 4,849 v10
tiles and 7,456 fragments. The W354 Round 19 cohort of 2,602
ways has 31 unmatched of 457,048 procedural probes, down from
1,177 of 458,186. The same 12 unrelated way IDs retain the
same 31 misses in zones 0, 1 and 4. Model-owned decks leave the
procedural cohort and were checked independently on the mounted
geometry. São Gonçalo has 0/60 misses at 68.35 m and maximum
vertical error of 0.001526 mm. The Régua footbridge has 0/228
at 63.17 m and maximum error of 0.001831 mm. The step at each
abutment is below 0.1 mm. The Régua terrain burial metric
remains 1.03 m. All 1,146 targeted misses are resolved across
the two rounds. The existing regional/shared grade handoff
requires no shared profile adjustment.

The Round 25 Carmona CPU ablation retains the master water
RGB values exactly across 947 distant pixels in the 246 m
view and 1,607 in the 654 m view. In the broader water window,
the iron truss accounts for all 692 and 76 occluded samples.
Isolating the ground asphalt, pavement, soffit, piers or
structure mask leaves those bounds unchanged. The Round 25
runtime helper also isolates the iron layer and restores it
on the currently mounted near, middle and far bridge meshes
in the headless harness. The real-client capture remains
needed to identify any discrepancy in that renderer.

Validation passed 9 Round 24 night tests, 3 Round 27 night and
Carmona runtime tests, 6 Round 26 contact regressions and both
Carmona water regressions. The latter confirmed a maximum
RGB difference of 0/255 across 953 and 1,613 samples including
the open truss bays.

### Round 28 — major bridge lighting and detail

The night audit exercised the bridge plans and runtime controls at
22:00. The deck light counts below describe the analytic plan before
visible Level 0 Props fixtures take over matching positions.

| Crossing | Deck and marker checks |
| --- | --- |
| 25 de Abril | 120 white deck heads, 98 cable heads, 20 tower heads and 12 aviation heads. Retained the national floodlight material and separate rail deck. |
| Vasco da Gama | 588 deck heads, 8 structural heads and 4 aviation heads. Preserved the two independently graded ramp rows. |
| Arrábida | 24 amber deck heads and the existing national floodlight material. Matching native fixtures take over the fallback heads while their Level 0 tiles are visible. |
| Infante | 13 median and 34 low walkway heads. The arch wash and Level 0 fixture reconciliation remain in service. |
| Dom Luís I | 46 upper and 20 lower heads. Moved the upper points from +5 m to +1.08 m at the guardrail, consistent with the upper deck design. Kept the lower lantern row at +4.5 m and the national floodlight material. |
| São João | Added 52 subdued railway service heads to the existing Douro batch, 1.1 m above the deck at the edge, with the track corridor clear. |
| Freixo | 44 deck heads with the existing Level 0 reconciliation. |
| Lezíria | 42 amber heads, matching the existing +5 m road datum and the two outside barriers. |
| Santa Clara | 14 heads at +5 m. The outer rows follow the same grade knots as the bridge, including its rising end. |
| Rainha Santa Isabel | 20 deck heads at +7 m over the correct carriageway and 1 aviation marker. Matching native fixtures take over while their Level 0 tiles are visible. |
| Guadiana | Added 40 low deck points and two obstruction markers while retaining the cool pylon and cable wash. |

[IP's Guadiana project](https://www.infraestruturasdeportugal.pt/pt-pt/node/4763)
and the [rehabilitation paper](https://www.ippatrimonio.pt/sites/default/files/inline-files/Artigo_JPEE2022_0.pdf#page=6)
identify road, decorative, and navigation lighting separately.
The [operator's roadway image](https://www.infraestruturasdeportugal.pt/pt-pt/principais-investimentos/ponte-internacional-sobre-o-rio-guadiana)
and a [2025 roadway image](https://www.huelvahoy.com/articulo/el-avispero/puente-internacional-guadiana-ayamonte-cumple-34-anos/20250902125625364346.html)
show a clear skyline without a row of tall lamp poles through the
stayed span. The [night image](https://www.huelvahoy.com/articulo/ayamonte/el-puente-del-guadiana-brilla-mas-que-nunca-con-la-nueva-iluminacion/20210528162727163568.html)
supports the existing tower and stay wash. With no fixture schedule
or station survey, the low white optical points approximate deck
illumination at the outer edges of the model. Their 33.3 m spacing,
0.86 m height and optics are model parameters. All 42 heads share a
local instanced batch with 84 triangles. The full-night additive
radiance is RGB [1.73, 1.68, 1.55] with halo parameter 0.29 m for
the deck. Fade begins at 2,567.5 m and reaches zero at 3,950 m per
head. The local batch requires night and a camera within 4,500 m.
No new structural draw or geometry is used for the lighting.

The bridge-specific projected wash applies to Infante, Maria Pia and
Guadiana. The separate national floodlight material remains active on
the major models with that existing hook, including 25 de Abril, Vasco da
Gama, Luís I and Arrábida. Counts in the table describe the simulation,
including layouts with no verified inventory.

- [ASECAP](https://www.asecap.com/images/publications/ASECAP_Sustainability_Report_2022.pdf#page=98)
  documents the two Tagus crossings' LED renewals. Their fixture
  counts and the existing pylon and cable treatment remain.
- [Infraestruturas de Portugal's public lighting note](https://www.infraestruturasdeportugal.pt/pt-pt/hora-do-planeta-ip-desliga-luzes-em-pontes-e-estacoes)
  identifies decorative lighting at 25 de Abril, Arrábida and Freixo.
  The Arrábida fixture handoff retains the existing fallback plan.
- [The upper deck design](https://www.barbararangel.com/_files/ugd/82909b_3e8008b062fd46c4a44938223c0220b4.pdf#page=12)
  specifies low illumination throughout the deck of Luís I.
  [The lower deck supplier](https://www.televes.com/pt/notas-de-imprensa/a-televes-ilumina-a-ponte-dom-luis-i-simbolo-iconico-da-cidade-do-porto-e-do-rio-douro)
  documents ornamental LED lanterns. The [municipal 66-LED programme](https://aguasdoporto.pt/noticias/ponte-luis-i-passa-a-utilizar-iluminacao-led-e-reduz-consumo-energetico-municipal)
  covers fixtures in several locations. It does not establish a count
  for either deck.
- [IP contract 15881734](https://www.base.gov.pt/Base4/pt/detalhe/?type=contratos&id=15881734)
  specifies replacement of existing São João deck and access lighting.
  The low edge positions and optics approximate these existing
  fixtures. The current contract record does not confirm the layout
  or completed replacement. The 52 heads add 104 triangles to the
  existing single Douro light draw.
- [Coimbra's Rainha Santa Isabel festival colours](https://www.coimbra.pt/2020/07/nao-ha-fogo-de-artificio-ponte-rainha-santa-isabel-e-iluminada/)
  are an event installation. The permanent street lamp plan follows
  the model carriageways instead of reproducing the festival effect.

**Day detail and budgets**

The four lowest-density candidates were selected using the L0
mounted triangle counts divided by the developed length of the
principal structure. The Freixo regional owner and its supplement
count together. The complete bridge approaches remain owned by
Ground. Each added feature uses an existing material draw.

| Bridge | Principal length (m) | Baseline triangles/m | L0 / L1 / L2 triangles before → after | Draws |
| --- | ---: | ---: | --- | ---: |
| Lezíria | 864 | 1.083 | 936 / 936 / 936 → 1,128 / 1,128 / 1,128 | 2 |
| Salgueiro Maia | 570 | 3.874 | 2,208 / 2,208 / 1,344 → 2,760 / 2,736 / 1,680 | 3 |
| Edgar Cardoso | 405 | 4.652 | 1,884 / 1,884 / 1,308 → 2,346 / 2,322 / 1,626 | 4 |
| Freixo | 705 | 5.180 | Mounted 3,652 → 4,084, fallback 2,212 → 2,644 all distances | 4 mounted, 3 fallback |

Lezíria adds concrete pier-head shoulders and coping following
its outside barrier. Salgueiro Maia expresses the documented
box section with diagonal soffit struts, paired bearings and
edge guards. Edgar Cardoso adds handrails, posts, joint side plates
and selected cable sleeves. Freixo gains the grey frame of the
protective fence and the joint side plates. Fine mesh wires are
omitted. Deck surfaces, OSM placement, and ownership are unchanged.
Sources include [Lezíria contractor](https://www.andradegutierrez.com/Projetos/PonteLeziria.aspx),
[Salgueiro Maia study, p. 42](https://www.dec.fct.unl.pt/sites/www.dec.fct.unl.pt/files/documentos/premios/2018/Ana_Joaquim.pdf#page=42),
[Edgar Cardoso rehabilitation, p. 8](https://www.infraestruturasdeportugal.pt/sites/default/files/inline-files/Apresenta%C3%A7%C3%A3o%20Ponte%20Edgar%20Cardoso.pdf#page=8)
and [Freixo project](https://www.infraestruturasdeportugal.pt/pt-pt/conclusao-de-empreitada-na-ponte-do-freixo).

**Evidence**

All 19 absolute-altitude cameras passed pose-check without
adjustment. The camera file contains 11 night views and eight day
views. The eleven static night CPU proofs are in
`test/landmarks/r28/` and can be recreated with
`node test/landmarks/bridge-r24-scene.mjs --r28 --all-night`. Guadiana,
Luís I, São João, Santa Clara and Rainha Santa Isabel show 127, 732,
124, 93 and 123 depth-tested halo samples, respectively. These
are fallback optics proofs without live Props, the national floodlight
shader, traffic or dynamic exposure. In a separate runtime test, native
v10 fixtures take over 24 of 24 fallback heads at Arrábida and 5 of
20 deck heads at Rainha Santa Isabel. The handoff leaves low-road and
coarser tile fixtures independent. All heads restore on Level 0 tile removal.
The eight day views show 5,677–52,869 target-visible pixels and
can be reproduced with `node test/landmarks/bridge-detail-r28.mjs`.

The night selection passed 57 tests across six files. Day geometry and
bridge tests passed 4 detail, 7 structure and 1 support tests. The
directly affected Ground profile and Life traffic files passed 13 and 3
tests, respectively. Each test file ran separately. The triangle and
draw figures are CPU counts. GPU timing was outside the requested checks.
